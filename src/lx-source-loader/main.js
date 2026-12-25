(function() {
  const STORE_KEY = 'lx_scripts_v1';
  const ACTIVE_KEY = 'lx_active_script_id';
  const PLATFORM_PREFS_KEY = 'lx_platform_quality_prefs_v1';
  const SCRIPT_PRIORITY_KEY = 'lx_script_priority_v1';
  const PLATFORM_ROUTES_KEY = 'lx_platform_routes_v1';
  const LAST_SUCCESS_KEY = 'lx_platform_last_success_v1';
  const SKIP_LX_SENTINEL = '__skip_lx__';
  const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
  const MAX_URL_LENGTH = 2048;
  const PLUGIN_VERSION = '2.2.5'; // 与 manifest.json 的 version 保持一致，由打包脚本同步

  // 宿主 KV 为异步：种子预读 + memo。同步代码一律读 memo，写走 lxKvSetMemo 同步更新。
  const LX_KV_KEYS = [STORE_KEY, ACTIVE_KEY, PLATFORM_PREFS_KEY, SCRIPT_PRIORITY_KEY, PLATFORM_ROUTES_KEY, LAST_SUCCESS_KEY,
    'preferredQuality', 'autoQualityFallback', 'fallbackStrategy', 'verifyStreamPlayable', 'rememberSwitchResult',
    'qualityFallbackMode', 'scriptImportUrl'];
  const lxKvMemo = Object.create(null);
  function lxKvGetMemo(key) {
    const v = lxKvMemo[key];
    return v === undefined ? null : v;
  }
  function lxKvSetMemo(key, val) {
    lxKvMemo[key] = String(val);
    try { host.storage.kvSet(key, val); } catch (_) {}
  }
  function lxKvDeleteMemo(key) {
    lxKvMemo[key] = null;
    try { host.storage.kvDelete(key); } catch (_) {}
  }
  const lxKvSeed = Promise.all(
    LX_KV_KEYS.map((k) =>
      Promise.resolve()
        .then(() => host.storage.kvGet(k))
        .then((v) => { if (v !== undefined && v !== null && v !== '') lxKvMemo[k] = v; })
        .catch(() => {}),
    ),
  );

  const PLATFORM_NAMES = {
    wy: '网易云音乐 (WY)',
    tx: 'QQ 音乐 (TX)',
    kg: '酷狗音乐 (KG)',
    kw: '酷我音乐 (KW)',
    mg: '咪咕音乐 (MG)',
    sd: '汽水音乐 (SD)',
    qs: '汽水音乐 (QS)',
    am: 'Apple Music (AM)',
    bili: '哔哩哔哩 (BILI)',
    bd: '波点音乐 (BD)',
    jo: 'JOOX (JO)',
    js: 'JioSaavn (JS)'
  };

  const QUALITY_META = {
    master:      { label: '臻品母带',       description: '母带级 24bit/192kHz 极清无损', rank: 1000, mime: 'audio/flac' },
    jymaster:    { label: '超清母带',       description: '网易云超清母带 24bit/192kHz', rank: 990,  mime: 'audio/flac' },
    viper_tape:  { label: '蝰蛇母带',       description: '酷狗蝰蛇母带级模拟音质',      rank: 980,  mime: 'audio/flac' },
    atmos_plus:  { label: '臻品全景声',     description: '空间音频增强多声道沉浸声场',  rank: 920,  mime: 'audio/flac' },
    atmos_2:     { label: '臻品全景声 2.0', description: 'QQ 音乐臻品全景声 2.0',      rank: 910,  mime: 'audio/flac' },
    atmos:       { label: '杜比全景声',     description: 'Dolby Atmos 空间环绕音效',    rank: 880,  mime: 'audio/mp4'  },
    dolby:       { label: '杜比全景声',     description: '杜比全景声立体空间声场',      rank: 870,  mime: 'audio/mp4'  },
    sky:         { label: '沉浸环绕声',     description: '网易云沉浸式空间环绕声',      rank: 860,  mime: 'audio/flac' },
    viper_atmos: { label: '蝰蛇全景声',     description: '酷狗蝰蛇全景声环绕声场',      rank: 850,  mime: 'audio/flac' },
    jyeffect:    { label: '高清臻音',       description: '网易云高清空间环绕臻音',      rank: 820,  mime: 'audio/flac' },
    viper_clear: { label: '蝰蛇超清',       description: '酷狗蝰蛇超清高解析音质',      rank: 810,  mime: 'audio/flac' },
    flac24bit:   { label: 'Hi-Res 24bit',   description: '24bit 高解析度无损音质',      rank: 760,  mime: 'audio/flac' },
    hires:       { label: 'Hi-Res 无损',    description: '高解析度无损音频',            rank: 750,  mime: 'audio/flac' },
    flac:        { label: 'FLAC 无损',      description: 'CD 级 16bit 无损音质',        rank: 600,  mime: 'audio/flac' },
    wav:         { label: 'WAV 无损',       description: '未压缩 PCM 无损音频',         rank: 590,  mime: 'audio/wav'  },
    ape:         { label: 'APE 无损',       description: 'APE 无损压缩音频',            rank: 580,  mime: 'audio/ape'  },
    '320k':      { label: 'HQ 320k',        description: '极高码率 320kbps 压缩音频',   rank: 400,  mime: 'audio/mpeg' },
    '256k':      { label: 'HQ 256k',        description: '高码率 256kbps 音频',         rank: 350,  mime: 'audio/mpeg' },
    '192k':      { label: 'HQ 192k',        description: '较高码率 192kbps 音频',       rank: 300,  mime: 'audio/mpeg' },
    ogg:         { label: 'OGG 品质',       description: 'Ogg Vorbis 音频流',           rank: 260,  mime: 'audio/ogg'  },
    aac:         { label: 'AAC 品质',       description: 'AAC 编码音频流',              rank: 250,  mime: 'audio/aac'  },
    m4a:         { label: 'M4A 品质',       description: 'MPEG-4 音频流',               rank: 240,  mime: 'audio/mp4'  },
    '160k':      { label: 'SQ 160k',        description: '标准 160kbps 压缩音频',       rank: 230,  mime: 'audio/mpeg' },
    '128k':      { label: 'SQ 128k',        description: '标准流畅音质（省流量）',      rank: 200,  mime: 'audio/mpeg' },
    '96k':       { label: 'LQ 96k',         description: '省流量 96kbps 音频',          rank: 150,  mime: 'audio/mpeg' }
  };

  const QUALITY_ALIASES = {
    master:      ['master', 'jymaster', 'viper_tape'],
    jymaster:    ['jymaster', 'master', 'viper_tape'],
    viper_tape:  ['viper_tape', 'master', 'jymaster'],
    atmos_plus:  ['atmos_plus', 'atmos_2', 'atmos', 'dolby', 'sky', 'viper_atmos'],
    atmos_2:     ['atmos_2', 'atmos_plus', 'atmos', 'dolby'],
    atmos:       ['atmos', 'dolby', 'atmos_plus', 'sky', 'viper_atmos', 'jyeffect'],
    dolby:       ['dolby', 'atmos', 'atmos_plus', 'sky', 'viper_atmos'],
    sky:         ['sky', 'atmos', 'dolby', 'jyeffect', 'viper_atmos'],
    viper_atmos: ['viper_atmos', 'atmos', 'dolby', 'sky'],
    jyeffect:    ['jyeffect', 'viper_clear', 'sky', 'atmos'],
    viper_clear: ['viper_clear', 'jyeffect', 'flac24bit', 'hires'],
    flac24bit:   ['flac24bit', 'hires'],
    hires:       ['hires', 'flac24bit'],
    flac:        ['flac', 'wav', 'ape'],
    '320k':      ['320k', '192k'],
    '192k':      ['192k', '320k', '128k'],
    '128k':      ['128k']
  };

  const SCRIPT_COOLDOWN_MS = 60000;
  const SCRIPT_RATE_LIMIT_DEFAULT_MS = 30000;
  const SCRIPT_RATE_LIMIT_MIN_MS = 5000;
  const SCRIPT_RATE_LIMIT_MAX_MS = 120000;
  const SOURCE_ID_RE = /^[a-z0-9_.-]{1,32}$/i;
  const ACTION_RE = /^[a-z]{1,24}$/i;
  const QUALITY_RE = /^[a-z0-9_+.-]{1,24}$/i;

  let scripts = [];
  let activeScriptId = null;
  let scriptPriorityOrder = []; // ordered list of scriptIds (#1, #2, ...)
  let platformRoutes = {};      // platformSourceId -> { preferredScriptId, customSourceKeys, strictScriptOnly }
  let lastSuccessByPlatform = {}; // platformSourceId -> { scriptId, scriptName, scriptSourceKey, quality, updatedAtMs }
  let loadedState = {};       // scriptId -> { ok, error, sources }
  let platformPrefs = {};     // sourceId -> exact quality wire string
  let scriptHealth = {};      // scriptId -> { okCount, failCount, consecutiveFails, cooldownUntil, rateLimitedUntil, rateLimitReason }
  let latestResolveGenByScope = {}; // scope -> latest generation number
  let selectedPlatform = 'all';

  function log(level, message, tag) {
    try {
      host.log(level, message, tag || 'lx_loader');
    } catch (_) {}
  }

  function platformLabel(src) {
    const key = String(src || '').trim().toLowerCase();
    return PLATFORM_NAMES[key] || key.toUpperCase();
  }

  function isScriptEnabled(entry) {
    return !!(entry && entry.enabled !== false);
  }

  function computeSha256(text) {
    try {
      if (host && host.utils && host.utils.crypto && typeof host.utils.crypto.sha256 === 'function') {
        return String(host.utils.crypto.sha256(text));
      }
    } catch (_) {}
    return String(host.utils.crypto.md5(text));
  }

  function utf8ByteLength(str) {
    const s = String(str || '');
    let bytes = 0;
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    }
    return bytes;
  }

  function looksLikeHtmlDocument(text) {
    const trimmed = String(text || '').trimStart();
    return /^(<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(trimmed);
  }

  function isValidMusicUrl(v) {
    return typeof v === 'string' && v.length > 0 && v.length <= MAX_URL_LENGTH && /^https?:\/\/\S+$/i.test(v);
  }

  function describeQuality(code) {
    const raw = String(code || '').trim();
    const key = raw.toLowerCase();
    const known = QUALITY_META[key];
    if (known) {
      return {
        id: raw,
        label: known.label,
        description: known.description,
        rank: known.rank,
        mime: known.mime
      };
    }
    let rank = 500;
    let mime;
    if (key.includes('master')) { rank = 950; mime = 'audio/flac'; }
    else if (key.includes('atmos') || key.includes('dolby')) { rank = 840; mime = 'audio/mp4'; }
    else if (key.includes('hires') || key.includes('24bit')) { rank = 740; mime = 'audio/flac'; }
    else if (key.includes('flac') || key.includes('lossless')) { rank = 600; mime = 'audio/flac'; }
    else if (key.includes('wav')) { rank = 590; mime = 'audio/wav'; }
    else if (key.includes('320')) { rank = 400; mime = 'audio/mpeg'; }
    else if (key.includes('256')) { rank = 350; mime = 'audio/mpeg'; }
    else if (key.includes('192')) { rank = 300; mime = 'audio/mpeg'; }
    else if (key.includes('160')) { rank = 230; mime = 'audio/mpeg'; }
    else if (key.includes('128')) { rank = 200; mime = 'audio/mpeg'; }
    else if (/^\d{2,3}k$/i.test(key)) {
      const kbps = parseInt(key, 10);
      rank = Number.isFinite(kbps) ? Math.max(50, Math.min(450, Math.round(kbps * 1.25))) : 200;
      mime = 'audio/mpeg';
    }
    return {
      id: raw,
      label: raw ? raw.toUpperCase() : 'AUTO',
      description: '脚本自声明音质 (' + raw + ')',
      rank,
      mime
    };
  }

  function normalizeDeclaredQualities(rawQualities) {
    const src = Array.isArray(rawQualities) && rawQualities.length
      ? rawQualities
      : ['128k', '320k', 'flac', 'flac24bit'];
    const seen = new Set();
    const out = [];
    for (const item of src) {
      const code = String(item || '').trim();
      if (!code || !QUALITY_RE.test(code)) continue;
      const lower = code.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(code);
    }
    out.sort((a, b) => describeQuality(b).rank - describeQuality(a).rank);
    return out;
  }

  function normalizeSourcesMap(rawSources) {
    const sources = {};
    if (!rawSources || typeof rawSources !== 'object') return sources;
    for (const [k, v] of Object.entries(rawSources)) {
      const srcKey = String(k || '').trim().toLowerCase();
      if (!srcKey || srcKey === 'local' || !SOURCE_ID_RE.test(srcKey)) continue;
      const metaObj = v && typeof v === 'object' ? v : {};
      if (metaObj.type && metaObj.type !== 'music') continue;
      const rawActions = Array.isArray(metaObj.actions) && metaObj.actions.length
        ? metaObj.actions
        : ['musicUrl'];
      const actions = [];
      for (const a of rawActions) {
        const cleanA = String(a || '').trim();
        if (cleanA && ACTION_RE.test(cleanA) && !actions.includes(cleanA)) {
          actions.push(cleanA);
        }
      }
      if (!actions.length) continue;
      const qualitys = normalizeDeclaredQualities(metaObj.qualitys);
      if (!qualitys.length) continue;
      sources[srcKey] = {
        type: 'music',
        actions,
        qualitys
      };
    }
    return sources;
  }

  function normalizeCustomSourceKeys(raw) {
    let items = [];
    if (Array.isArray(raw)) {
      items = raw;
    } else if (typeof raw === 'string') {
      items = raw.split(/[\s,，;；/]+/);
    }
    const out = [];
    const seen = new Set();
    for (const item of items) {
      const k = String(item || '').trim().toLowerCase();
      if (!k || k === 'local' || !SOURCE_ID_RE.test(k)) continue;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(k);
    }
    return out;
  }

  function normalizePlatformRoute(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const preferredScriptId = String(raw.preferredScriptId || '').trim();
    const customSourceKeys = normalizeCustomSourceKeys(raw.customSourceKeys);
    const strictScriptOnly = Boolean(
      raw.strictScriptOnly &&
      preferredScriptId &&
      preferredScriptId !== SKIP_LX_SENTINEL
    );
    if (!preferredScriptId && !customSourceKeys.length && !strictScriptOnly) {
      return null;
    }
    return {
      preferredScriptId,
      customSourceKeys,
      strictScriptOnly
    };
  }

  function resolveEffectiveQualityFallbackMode() {
    const raw = String(lxKvGetMemo('qualityFallbackMode') || '').trim().toLowerCase();
    if (raw === 'step_by_step' || raw === 'direct_128k' || raw === 'off') {
      return raw;
    }
    return lxKvGetMemo('autoQualityFallback') === 'false' ? 'off' : 'step_by_step';
  }

  function isRememberSwitchResultEnabled() {
    return lxKvGetMemo('rememberSwitchResult') === 'true';
  }

  function reconcileScriptPriorityOrder() {
    const byId = new Map();
    for (const s of scripts) {
      if (s && s.id) byId.set(s.id, s);
    }
    const ordered = [];
    const seen = new Set();
    for (const id of scriptPriorityOrder) {
      const clean = String(id || '').trim();
      if (clean && byId.has(clean) && !seen.has(clean)) {
        seen.add(clean);
        ordered.push(clean);
      }
    }
    for (const s of scripts) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        ordered.push(s.id);
      }
    }
    scriptPriorityOrder = ordered;
    scripts = ordered.map(id => byId.get(id)).filter(Boolean);
  }

  function promoteScriptInPriority(scriptId) {
    const id = String(scriptId || '').trim();
    if (!id) return;
    scriptPriorityOrder = [id].concat(scriptPriorityOrder.filter(x => x !== id));
    reconcileScriptPriorityOrder();
  }

  function persistScriptPriorityOrder() {
    lxKvSetMemo(SCRIPT_PRIORITY_KEY, JSON.stringify(scriptPriorityOrder));
  }

  function persistPlatformRoutes() {
    lxKvSetMemo(PLATFORM_ROUTES_KEY, JSON.stringify(platformRoutes));
  }

  function persistLastSuccessByPlatform() {
    lxKvSetMemo(LAST_SUCCESS_KEY, JSON.stringify(lastSuccessByPlatform));
  }

  function clearRememberedPlatformEntries(sourceId) {
    const clean = String(sourceId || '').trim().toLowerCase();
    if (clean) {
      if (lastSuccessByPlatform[clean]) {
        delete lastSuccessByPlatform[clean];
        persistLastSuccessByPlatform();
      }
    } else if (Object.keys(lastSuccessByPlatform).length > 0) {
      lastSuccessByPlatform = {};
      persistLastSuccessByPlatform();
    }
  }

  function reconcileActiveScriptId() {
    reconcileScriptPriorityOrder();
    const enabledList = scripts.filter(isScriptEnabled);
    if (!enabledList.length) {
      activeScriptId = null;
      return;
    }
    if (activeScriptId && enabledList.some(s => s.id === activeScriptId)) {
      return;
    }
    const firstReady = enabledList.find(s => loadedState[s.id] && loadedState[s.id].ok);
    activeScriptId = (firstReady || enabledList[0]).id;
  }

  function loadStoredState() {
    try {
      const raw = lxKvGetMemo(STORE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      scripts = Array.isArray(parsed) ? parsed.map(item => {
        if (!item || typeof item !== 'object') return null;
        const rawScript = String(item.rawScript || '');
        if (!rawScript.trim()) return null;
        return {
          id: String(item.id || ('lx_' + computeSha256(rawScript).slice(0, 12))),
          name: String(item.name || item.id || '未命名音源'),
          version: String(item.version || '1.0.0'),
          author: String(item.author || ''),
          description: String(item.description || ''),
          homepage: String(item.homepage || ''),
          sourceUrl: item.sourceUrl ? String(item.sourceUrl) : '',
          sha256: item.sha256 ? String(item.sha256) : computeSha256(rawScript),
          rawScript,
          enabled: item.enabled !== false,
          capabilities: (item.capabilities && typeof item.capabilities === 'object')
            ? item.capabilities
            : {},
          importedAtMs: Number(item.importedAtMs) || Date.now(),
          updatedAtMs: Number(item.updatedAtMs) || Date.now()
        };
      }).filter(Boolean) : [];
    } catch (_) {
      scripts = [];
    }

    try {
      const rawPrio = lxKvGetMemo(SCRIPT_PRIORITY_KEY);
      const parsedPrio = rawPrio ? JSON.parse(rawPrio) : [];
      scriptPriorityOrder = Array.isArray(parsedPrio)
        ? parsedPrio.map(id => String(id || '').trim()).filter(Boolean)
        : [];
    } catch (_) {
      scriptPriorityOrder = [];
    }

    const savedActive = lxKvGetMemo(ACTIVE_KEY);
    if (!scriptPriorityOrder.length && savedActive && scripts.some(s => s.id === savedActive)) {
      scriptPriorityOrder = [savedActive].concat(
        scripts.map(s => s.id).filter(id => id !== savedActive)
      );
    }
    reconcileScriptPriorityOrder();

    const enabledList = scripts.filter(isScriptEnabled);
    if (savedActive && enabledList.some(s => s.id === savedActive)) {
      activeScriptId = savedActive;
    } else if (enabledList.length > 0) {
      activeScriptId = enabledList[0].id;
    } else {
      activeScriptId = null;
    }

    try {
      const rawPrefs = lxKvGetMemo(PLATFORM_PREFS_KEY);
      const parsed = rawPrefs ? JSON.parse(rawPrefs) : {};
      platformPrefs = parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      platformPrefs = {};
    }

    try {
      const rawRoutes = lxKvGetMemo(PLATFORM_ROUTES_KEY);
      const parsedRoutes = rawRoutes ? JSON.parse(rawRoutes) : {};
      platformRoutes = {};
      if (parsedRoutes && typeof parsedRoutes === 'object') {
        for (const [k, v] of Object.entries(parsedRoutes)) {
          const srcKey = String(k || '').trim().toLowerCase();
          if (!srcKey || !SOURCE_ID_RE.test(srcKey)) continue;
          const norm = normalizePlatformRoute(v);
          if (norm) platformRoutes[srcKey] = norm;
        }
      }
    } catch (_) {
      platformRoutes = {};
    }

    try {
      const rawLast = lxKvGetMemo(LAST_SUCCESS_KEY);
      const parsedLast = rawLast ? JSON.parse(rawLast) : {};
      lastSuccessByPlatform = {};
      if (parsedLast && typeof parsedLast === 'object') {
        for (const [k, v] of Object.entries(parsedLast)) {
          const srcKey = String(k || '').trim().toLowerCase();
          if (!srcKey || !v || typeof v !== 'object') continue;
          const sid = String(v.scriptId || '').trim();
          if (!sid || !scripts.some(s => s.id === sid)) continue;
          lastSuccessByPlatform[srcKey] = {
            scriptId: sid,
            scriptName: String(v.scriptName || ''),
            scriptSourceKey: String(v.scriptSourceKey || srcKey),
            quality: String(v.quality || ''),
            updatedAtMs: Number(v.updatedAtMs) || 0
          };
        }
      }
    } catch (_) {
      lastSuccessByPlatform = {};
    }
  }

  function persistScripts() {
    reconcileScriptPriorityOrder();
    lxKvSetMemo(STORE_KEY, JSON.stringify(scripts));
    persistScriptPriorityOrder();
    if (activeScriptId) {
      lxKvSetMemo(ACTIVE_KEY, activeScriptId);
    } else {
      lxKvDeleteMemo(ACTIVE_KEY);
    }
  }

  function persistPlatformPrefs() {
    lxKvSetMemo(PLATFORM_PREFS_KEY, JSON.stringify(platformPrefs));
  }

  function formatDeclaredSummary(sourcesObj) {
    const entries = Object.entries(sourcesObj || {}).filter(([k]) => k !== 'local');
    if (!entries.length) return '未声明平台';
    return entries.map(([src, meta]) => {
      const qs = normalizeDeclaredQualities(meta && meta.qualitys);
      return src.toUpperCase() + '[' + qs.join('/') + ']';
    }).join(' · ');
  }

  function formatCompactPlatformSummary(sourcesObj) {
    const entries = Object.entries(sourcesObj || {}).filter(([k]) => k !== 'local');
    if (!entries.length) return '暂无平台';
    return entries.map(([src, meta]) => {
      const qs = normalizeDeclaredQualities(meta && meta.qualitys);
      return src.toUpperCase() + '(' + qs.length + '档)';
    }).join(' · ');
  }

  function ensureHealth(scriptId) {
    if (!scriptHealth[scriptId]) {
      scriptHealth[scriptId] = {
        okCount: 0,
        failCount: 0,
        consecutiveFails: 0,
        cooldownUntil: 0,
        rateLimitedUntil: 0,
        rateLimitReason: ''
      };
    }
    return scriptHealth[scriptId];
  }

  function summarizeErrorMessage(err) {
    const raw = String((err && err.message) || err || '').trim();
    if (!raw) return '未知错误';
    const firstLine = raw.split(/\r?\n/)[0].trim();
    return firstLine
      .replace(/^(?:Error:\s*|Bad state:\s*|StateError:\s*)+/i, '')
      .trim() || firstLine;
  }

  function isRateLimitError(errText) {
    const text = String(errText || '');
    if (!text) return false;
    // 有些脚本把“播放地址无效/音源无结果”错误包装成 [HTTP 429]，
    // 但它并非真正的频控。若文本明确是这类非频控语义，只按普通失败处理，
    // 避免误触发全局 30s 熔断、连累后续无关歌曲。
    const NON_RATE_LIMIT = /(?:无效的?播放地址|播放地址无效|地址无效|链接无效|无效的?链接|音源无效|无有效地址|invalid\s*(?:play(?:back)?\s*)?(?:url|address|link)|no\s+valid\s*(?:url|address|link))/i;
    if (NON_RATE_LIMIT.test(text)) return false;
    return /(?:\[HTTP\s*429\]|\bHTTP\s*429\b|\bstatus(?:Code)?\s*[:=]\s*429\b|\bcode\s*[:=]\s*429\b|\b429\b|too\s+many\s+requests|rate[\s-]*limit|请求过于频繁|请求太频繁|访问过于频繁|操作过于频繁|频率限制|触发频控|频控|限流)/i.test(text);
  }

  function extractRateLimitRetryMs(errText) {
    const text = String(errText || '');
    const patterns = [
      /retryAfter\s*=\s*(\d{1,4})\s*s?/i,
      /(?:约|至少|等待|后|retry[^0-9]{0,12})\s*(\d{1,4})\s*(?:秒|s\b|sec)/i,
      /(\d{1,4})\s*秒后/i
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        const sec = parseInt(m[1], 10);
        if (Number.isFinite(sec) && sec > 0) {
          return Math.min(
            SCRIPT_RATE_LIMIT_MAX_MS,
            Math.max(SCRIPT_RATE_LIMIT_MIN_MS, (sec + 1) * 1000)
          );
        }
      }
    }
    return SCRIPT_RATE_LIMIT_DEFAULT_MS;
  }

  function markScriptSuccess(scriptId) {
    const h = ensureHealth(scriptId);
    h.okCount++;
    h.consecutiveFails = 0;
    h.cooldownUntil = 0;
    h.rateLimitedUntil = 0;
    h.rateLimitReason = '';
  }

  function markScriptFailure(scriptId) {
    const h = ensureHealth(scriptId);
    h.failCount++;
    h.consecutiveFails++;
    if (h.consecutiveFails >= 3) {
      h.cooldownUntil = Date.now() + SCRIPT_COOLDOWN_MS;
    }
  }

  function markScriptRateLimited(scriptId, errText) {
    const h = ensureHealth(scriptId);
    const retryAfterMs = extractRateLimitRetryMs(errText);
    const until = Date.now() + retryAfterMs;
    const reason = summarizeErrorMessage(errText);
    h.failCount++;
    h.consecutiveFails++;
    h.rateLimitedUntil = Math.max(h.rateLimitedUntil || 0, until);
    h.cooldownUntil = Math.max(h.cooldownUntil || 0, h.rateLimitedUntil);
    h.rateLimitReason = reason;
    return { retryAfterMs, until, reason };
  }

  async function disposeScriptSandbox(scriptId) {
    delete loadedState[scriptId];
    try {
      await host.subSandbox.dispose(scriptId);
    } catch (_) {}
  }

  // Compatibility prelude injected into child LX sandboxes so scripts using
  // `clearTimeout` / `setInterval` / 2-arg `lx.request(url, cb)` / `resp.raw`
  // work reliably even on older host builds whose QuickJS runtime only exposed
  // a minimal `setTimeout`.
  const LX_CHILD_COMPAT_SHIM =
    '/*__SOLLIN_LX_SHIM_START__*/' +
    ';(function(){' +
      'var g=globalThis;' +
      'if(g.lx&&g.lx.currentScriptInfo&&typeof g.lx.currentScriptInfo.rawScript==="string"){' +
        'g.lx.currentScriptInfo.rawScript=g.lx.currentScriptInfo.rawScript.replace(/\\/\\*__SOLLIN_LX_SHIM_START__\\*\\/[\\s\\S]*?\\/\\*__SOLLIN_LX_SHIM_END__\\*\\/\\r?\\n?/,"");' +
      '}' +
      'if(typeof g.clearTimeout!=="function"){' +
        'var _ot=typeof g.setTimeout==="function"?g.setTimeout:null;' +
        'var _tid=1,_act=Object.create(null);' +
        'g.setTimeout=function(fn,d){' +
          'var id=_tid++,a=Array.prototype.slice.call(arguments,2),cb=typeof fn==="function"?fn:function(){};' +
          '_act[id]=true;' +
          'if(_ot){_ot(function(){if(!_act[id])return;delete _act[id];cb.apply(null,a);},Math.max(0,Number(d)||0));}' +
          'return id;' +
        '};' +
        'g.clearTimeout=function(id){if(id!=null)delete _act[id];};' +
      '}' +
      'if(typeof g.setInterval!=="function"){' +
        'var _iid=1,_ivs=Object.create(null);' +
        'g.setInterval=function(fn,d){' +
          'var id=_iid++,a=Array.prototype.slice.call(arguments,2),cb=typeof fn==="function"?fn:function(){},ms=Math.max(4,Number(d)||0);' +
          '_ivs[id]=true;' +
          'function tick(){if(!_ivs[id])return;try{cb.apply(null,a);}finally{if(_ivs[id])_ivs[id]=g.setTimeout(tick,ms);}}' +
          '_ivs[id]=g.setTimeout(tick,ms);' +
          'return id;' +
        '};' +
        'g.clearInterval=function(id){if(id==null)return;var t=_ivs[id];delete _ivs[id];if(t&&typeof g.clearTimeout==="function")g.clearTimeout(t);};' +
      '}' +
      'if(g.lx&&typeof g.lx.request==="function"&&!g.lx.__sollinReqCompat){' +
        'var _or=g.lx.request;' +
        'g.lx.request=function(url,opts,cb){' +
          'if(typeof opts==="function"){cb=opts;opts={};}' +
          'opts=opts||{};' +
          'var fn=typeof cb==="function"?cb:function(){},cancelled=false;' +
          'var cancel=_or.call(g.lx,url,opts,function(err,resp,body){' +
            'if(cancelled)return;' +
            'if(resp&&typeof resp==="object"&&resp.raw===undefined){' +
              'try{resp.raw=typeof resp.body==="string"?resp.body:(resp.body!=null?JSON.stringify(resp.body):"");}catch(_){}' +
            '}' +
            'fn(err,resp,body);' +
          '});' +
          'return function(){cancelled=true;if(typeof cancel==="function")try{cancel();}catch(_){}};' +
        '};' +
        'g.lx.__sollinReqCompat=true;' +
      '}' +
    '})();' +
    '/*__SOLLIN_LX_SHIM_END__*/\n';

  function prepareExecutableLxScript(rawScript) {
    const src = String(rawScript || '').replace(/^\uFEFF/, '');
    // Preserve leading whitespace, comments (including JSDoc metadata header),
    // and any leading "use strict" directive before injecting the compat shim.
    const prefixRe = /^(?:(?:\s+|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*\r?\n?)*(?:['"]use strict['"]\s*;?\s*)?)/;
    const match = src.match(prefixRe);
    const insertAt = match ? match[0].length : 0;
    return src.slice(0, insertAt) + LX_CHILD_COMPAT_SHIM + src.slice(insertAt);
  }

  // Settings and playback can request the same cold script concurrently.
  // 设置页与播放可能同时请求同一个冷脚本：按脚本 id 复用同一次加载，避免重复 boot 与状态互相覆盖。
  const pendingBoots = new Map();
  function bootScript(entry) {
    if (!pendingBoots.has(entry.id)) {
      pendingBoots.set(entry.id, loadScriptSandbox(entry).finally(() => pendingBoots.delete(entry.id)));
    }
    return pendingBoots.get(entry.id);
  }

  async function loadScriptSandbox(entry) {
    try {
      const res = await host.subSandbox.loadLxScript(entry.id, prepareExecutableLxScript(entry.rawScript));
      const rawSources = (res && res.inited && res.inited.sources) || {};
      const sources = normalizeSourcesMap(rawSources);
      if (!Object.keys(sources).length) {
        await disposeScriptSandbox(entry.id);
        loadedState[entry.id] = { ok: false, error: '脚本没有声明任何可用平台', sources: {} };
        log('error', '加载 LX 脚本「' + (entry.name || entry.id) + '」失败：未声明任何可用平台', 'script');
        return loadedState[entry.id];
      }
      const meta = (res && res.meta) || {};
      entry.name = meta.name || entry.name || entry.id;
      entry.version = meta.version || entry.version || '1.0.0';
      entry.author = meta.author || entry.author || '社区作者';
      entry.description = meta.description || entry.description || '';
      entry.homepage = meta.homepage || entry.homepage || '';
      entry.capabilities = sources;
      loadedState[entry.id] = { ok: true, error: null, sources };
      ensureHealth(entry.id);
      log(
        'info',
        '加载 LX 脚本「' + entry.name + '」v' + entry.version + ' 成功：' + formatDeclaredSummary(sources),
        'script'
      );
      return loadedState[entry.id];
    } catch (err) {
      loadedState[entry.id] = { ok: false, error: String(err), sources: {} };
      log('error', '加载 LX 脚本「' + (entry.name || entry.id) + '」失败：' + err, 'script');
      return loadedState[entry.id];
    }
  }

  function buildMusicInfo(track, targetQuality, declaredQualities, overrideSource) {
    const extra = (track && track.pluginExtra) || {};
    const existingTypes = Array.isArray(extra.types) ? extra.types.slice() : [];
    const existingMap = (extra._types && typeof extra._types === 'object')
      ? Object.assign({}, extra._types)
      : {};

    const toEnsure = [];
    if (targetQuality) toEnsure.push(targetQuality);
    if (Array.isArray(declaredQualities)) {
      for (const q of declaredQualities) toEnsure.push(q);
    }
    for (const q of ['128k', '320k', 'flac', 'flac24bit']) {
      toEnsure.push(q);
    }

    const typeSet = new Set(existingTypes.map(t => t && t.type ? String(t.type) : ''));
    for (const q of toEnsure) {
      if (!q) continue;
      if (!existingMap[q]) {
        existingMap[q] = extra.hash ? { size: '', hash: extra.hash } : { size: '' };
      }
      if (!typeSet.has(q)) {
        typeSet.add(q);
        existingTypes.push(
          extra.hash ? { type: q, size: '', hash: extra.hash } : { type: q, size: '' }
        );
      }
    }

    const rawSource = overrideSource || (track && track.sourceId) || '';
    const cleanId = String((track && track.songId) || (track && track.id) || '')
      .replace(/^[a-z0-9_-]+:/i, '')
      .trim();
    const resolvedSongmid = extra.songmid != null && String(extra.songmid).trim() !== ''
      ? extra.songmid
      : cleanId;
    return {
      id: extra.id != null && String(extra.id).trim() !== '' ? extra.id : resolvedSongmid,
      name: (track && track.title) || '',
      singer: (track && track.artist) || '',
      albumName: (track && track.album) || '',
      source: rawSource,
      songmid: resolvedSongmid,
      songId: extra.songId || resolvedSongmid,
      musicrid: extra.musicrid || undefined,
      hash: extra.hash || undefined,
      copyrightId: extra.copyrightId || undefined,
      strMediaMid: extra.strMediaMid || extra.songmid || undefined,
      trackId: extra.trackId || resolvedSongmid,
      track_id: extra.track_id || resolvedSongmid,
      bvid: extra.bvid || undefined,
      aid: extra.aid || undefined,
      sid: extra.sid || undefined,
      albumId: extra.albumId || undefined,
      albumMid: extra.albumMid || undefined,
      types: existingTypes,
      _types: existingMap
    };
  }

  function inferMimeType(url, quality, probeContentType, detectedFormat) {
    const formatMimeMap = {
      flac: 'audio/flac',
      mp3: 'audio/mpeg',
      m4a: 'audio/mp4',
      aac: 'audio/aac',
      ogg: 'audio/ogg',
      wav: 'audio/wav',
      ape: 'audio/ape',
      wv: 'audio/wavpack',
      aiff: 'audio/aiff'
    };
    if (detectedFormat && formatMimeMap[detectedFormat]) {
      return formatMimeMap[detectedFormat];
    }
    const cleanProbeMime = String(probeContentType || '').split(';')[0].trim().toLowerCase();
    if (cleanProbeMime.startsWith('audio/')) {
      return cleanProbeMime;
    }
    const cleanPath = String(url || '').split('?')[0].split('#')[0].toLowerCase();
    if (cleanPath.endsWith('.flac')) return 'audio/flac';
    if (cleanPath.endsWith('.mp3')) return 'audio/mpeg';
    if (cleanPath.endsWith('.m4a') || cleanPath.endsWith('.mp4')) return 'audio/mp4';
    if (cleanPath.endsWith('.aac')) return 'audio/aac';
    if (cleanPath.endsWith('.ogg') || cleanPath.endsWith('.oga')) return 'audio/ogg';
    if (cleanPath.endsWith('.opus')) return 'audio/opus';
    if (cleanPath.endsWith('.wav')) return 'audio/wav';
    if (cleanPath.endsWith('.ape')) return 'audio/ape';
    return describeQuality(quality).mime;
  }

  function resolveDirectOrAlias(targetQuality, supported) {
    const targetLower = String(targetQuality || '').trim().toLowerCase();
    const byLower = new Map();
    for (const q of supported) {
      byLower.set(q.toLowerCase(), q);
    }
    if (byLower.has(targetLower)) return byLower.get(targetLower);
    const aliases = QUALITY_ALIASES[targetLower] || [];
    for (const alias of aliases) {
      if (byLower.has(alias)) return byLower.get(alias);
    }
    return null;
  }

  function buildQualityChainForScript(requestedQuality, supportedQualities, autoFallback, qualityFallbackMode) {
    const supported = normalizeDeclaredQualities(supportedQualities);
    if (!supported.length) return [];

    const pref = String(requestedQuality || lxKvGetMemo('preferredQuality') || 'flac').trim();
    const targetRank = describeQuality(pref).rank;
    const directMatch = resolveDirectOrAlias(pref, supported);
    const directWithinTarget = directMatch && describeQuality(directMatch).rank <= targetRank
      ? directMatch
      : null;

    const effectiveMode = !autoFallback
      ? 'off'
      : (qualityFallbackMode === 'direct_128k' || qualityFallbackMode === 'off'
          ? qualityFallbackMode
          : 'step_by_step');

    const belowOrEqual = supported.filter(q => describeQuality(q).rank <= targetRank);
    const primaryQuality = directWithinTarget || (belowOrEqual.length ? belowOrEqual[0] : null);

    if (effectiveMode === 'off') {
      return primaryQuality ? [primaryQuality] : [];
    }

    if (effectiveMode === 'direct_128k') {
      if (!primaryQuality) return [];
      const chain = [primaryQuality];
      const rank128 = describeQuality('128k').rank;
      const primaryRank = describeQuality(primaryQuality).rank;
      if (primaryRank > rank128) {
        const exact128 = supported.find(q => q.toLowerCase() === '128k');
        if (exact128 && exact128.toLowerCase() !== primaryQuality.toLowerCase()) {
          chain.push(exact128);
        } else {
          const atOrBelow128 = supported.filter(q => describeQuality(q).rank <= rank128);
          const fallbackLow = atOrBelow128.length
            ? atOrBelow128[0]
            : (belowOrEqual.length > 1 ? belowOrEqual[belowOrEqual.length - 1] : null);
          if (fallbackLow && fallbackLow.toLowerCase() !== primaryQuality.toLowerCase()) {
            chain.push(fallbackLow);
          }
        }
      }
      return chain;
    }

    // Strict step-by-step downgrade chain: only include qualities with rank <= targetRank
    // (never upgrade above the requested quality).
    const chain = [];
    const added = new Set();
    const pushUnique = (q) => {
      if (!q) return;
      const k = q.toLowerCase();
      if (added.has(k)) return;
      added.add(k);
      chain.push(q);
    };

    if (directWithinTarget) pushUnique(directWithinTarget);
    for (const q of supported) {
      if (describeQuality(q).rank <= targetRank) {
        pushUnique(q);
      }
    }
    return chain;
  }

  function sourceAliasCandidates(sourceId) {
    const src = String(sourceId || '').trim().toLowerCase();
    if (!src) return [];
    const out = [];
    const seen = new Set();
    const add = (k) => {
      const clean = String(k || '').trim().toLowerCase();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push(clean);
    };

    // 1. User-configured custom platform identifiers take top priority.
    const route = platformRoutes[src];
    if (route && Array.isArray(route.customSourceKeys)) {
      for (const customKey of route.customSourceKeys) {
        add(customKey);
      }
    }

    // 2. Exact source identifier.
    add(src);

    // 3. Built-in well-known cross-script platform identifier aliases.
    const builtinAliases = {
      sd: ['qs', 'qishui', 'soda'],
      qs: ['sd', 'qishui', 'soda'],
      qishui: ['qs', 'sd', 'soda'],
      soda: ['sd', 'qs', 'qishui'],
      jo: ['joox'],
      joox: ['jo'],
      am: ['apple', 'applemusic', 'apple_music'],
      apple: ['am', 'applemusic', 'apple_music'],
      applemusic: ['am', 'apple', 'apple_music'],
      apple_music: ['am', 'apple', 'applemusic'],
      wy: ['netease', 'ncm', 'wyy'],
      netease: ['wy', 'ncm'],
      tx: ['qq', 'qqmusic'],
      qq: ['tx', 'qqmusic'],
      kg: ['kugou'],
      kugou: ['kg'],
      kw: ['kuwo'],
      kuwo: ['kw'],
      mg: ['migu'],
      migu: ['mg'],
      bili: ['bilibili'],
      bilibili: ['bili']
    };
    const aliases = builtinAliases[src] || [];
    for (const a of aliases) add(a);
    return out;
  }

  function resolveScriptSourceKey(sourcesObj, sourceId) {
    if (!sourcesObj || typeof sourcesObj !== 'object') return null;
    const candidates = sourceAliasCandidates(sourceId);
    for (const key of candidates) {
      const meta = sourcesObj[key];
      if (!meta) continue;
      const actions = (meta && meta.actions) || ['musicUrl'];
      if (actions.includes('musicUrl')) return key;
    }
    return null;
  }

  function extractShiqianjiangConfig(script) {
    if (!script) return null;
    let origin = '';
    let apiKey = '';
    const srcUrl = String(script.sourceUrl || '').trim();
    if (srcUrl) {
      const mOrigin = /^(https?:\/\/[^/]+)/i.exec(srcUrl);
      const mKey = /[?&]key=([^&#]+)/i.exec(srcUrl);
      if (mOrigin && /shiqianjiang\.cn/i.test(mOrigin[1])) {
        origin = mOrigin[1];
        if (mKey && mKey[1]) {
          try { apiKey = decodeURIComponent(mKey[1]); } catch (_) { apiKey = mKey[1]; }
        }
      }
    }
    const raw = String(script.rawScript || '');
    if (!origin || !apiKey) {
      const mApiUrl = /API_URL\s*=\s*['"](https?:\/\/[^'"]+)['"]/i.exec(raw);
      const mApiKey = /API_KEY\s*=\s*['"]([^'"]+)['"]/i.exec(raw);
      if (mApiUrl && /shiqianjiang\.cn/i.test(mApiUrl[1])) {
        const mHost = /^(https?:\/\/[^/]+)/i.exec(mApiUrl[1]);
        if (mHost) origin = origin || mHost[1];
      }
      if (mApiKey && mApiKey[1]) {
        apiKey = apiKey || mApiKey[1].trim();
      }
    }
    if (!origin || !apiKey) return null;
    return { origin, apiKey, script };
  }

  async function resolveAppleMusicViaShiqianjiang({
    track,
    targetQuality,
    explicitQuality,
    backgroundMode,
    excludeAttempts,
    enabledScripts,
    isResolveCancelled
  }) {
    const configs = [];
    const seenKeys = new Set();
    const active = enabledScripts.find(s => s.id === activeScriptId);
    const ordered = active
      ? [active].concat(enabledScripts.filter(s => s.id !== active.id))
      : enabledScripts;
    for (const s of ordered) {
      const cfg = extractShiqianjiangConfig(s);
      if (!cfg) continue;
      const dedupe = cfg.origin + '|' + cfg.apiKey;
      if (seenKeys.has(dedupe)) continue;
      seenKeys.add(dedupe);
      configs.push(cfg);
    }
    if (!configs.length) return null;

    const extra = (track && track.pluginExtra) || {};
    const adamId = String(
      extra.songmid || extra.songId || extra.trackId || track.songId || track.id || ''
    ).replace(/^am:/i, '').trim();
    if (!adamId) return null;

    const qualityOrder = ['hires', 'flac24bit', 'flac', '320k', '128k'];
    const reqQ = String(targetQuality || 'flac').trim().toLowerCase();
    const qualityFallbackMode = resolveEffectiveQualityFallbackMode();
    const candidates = [];
    if (explicitQuality || backgroundMode || qualityFallbackMode === 'off') {
      candidates.push(reqQ);
    } else if (qualityFallbackMode === 'direct_128k') {
      candidates.push(reqQ);
      if (reqQ !== '128k') candidates.push('128k');
    } else {
      const start = qualityOrder.indexOf(reqQ);
      if (start >= 0) {
        for (let i = start; i < qualityOrder.length; i++) candidates.push(qualityOrder[i]);
      } else {
        candidates.push(reqQ, ...qualityOrder);
      }
    }

    for (const cfg of configs) {
      for (const q of candidates) {
        if (isResolveCancelled()) return null;
        if (isExcludedAttempt(excludeAttempts, 'am', cfg.script.id, q, null)) continue;
        const reqUrl = cfg.origin + '/api/music/url?source=am&songId=' +
          encodeURIComponent(adamId) + '&quality=' + encodeURIComponent(q) +
          '&key=' + encodeURIComponent(cfg.apiKey);
        try {
          const resp = await host.net.request({
            url: reqUrl,
            method: 'GET',
            timeoutMs: backgroundMode ? 6000 : 15000,
            headers: {
              Accept: 'application/json',
              'x-api-key': cfg.apiKey
            }
          });
          if (isResolveCancelled()) return null;
          if (resp.statusCode < 200 || resp.statusCode >= 300) continue;
          let body = resp.body;
          if (!body || typeof body !== 'object') {
            try { body = JSON.parse(resp.bodyText || '{}'); } catch (_) { body = null; }
          }
          if (!body || (body.code !== undefined && Number(body.code) >= 400)) continue;
          const payload = (body.data && typeof body.data === 'object') ? body.data : body;
          const playUrl = String(
            typeof body.data === 'string'
              ? body.data
              : (payload.url || payload.hlsPlaylistUrl || payload.m3u8 || '')
          ).trim();
          if (!isValidMusicUrl(playUrl)) continue;
          if (isExcludedAttempt(excludeAttempts, 'am', cfg.script.id, q, playUrl)) continue;

          const keyEndpoint = String(payload.keyEndpoint || payload.key_endpoint || '').trim();
          const isHls = String(payload.kind || '').toLowerCase() === 'hls' ||
            /\.m3u8(\?|$)/i.test(playUrl) || Boolean(keyEndpoint);
          const resolvedAdamId = String(payload.adamId || payload.adam_id || adamId).trim();
          const codec = String(payload.codec || (q === '320k' || q === '128k' ? 'aac' : 'alac')).trim();
          const out = {
            url: playUrl,
            quality: String(payload.quality || q),
            headers: (payload.headers && typeof payload.headers === 'object') ? payload.headers : {},
            cacheKey: 'lx_am_' + adamId + '_' + q,
            resolvedByScriptId: cfg.script.id,
            resolvedByScriptName: cfg.script.name,
            requestedQuality: targetQuality,
            wasQualityFallback: String(payload.quality || q).toLowerCase() !== reqQ,
            wasScriptFallback: false
          };
          if (isHls && keyEndpoint) {
            out.encryption = {
              scheme: 'apple-hls',
              adamId: resolvedAdamId,
              keyEndpoint,
              apiKey: cfg.apiKey,
              codec
            };
          }
          log(
            'info',
            'Apple Music 扩展解析成功 [' + q + (isHls ? ' · HLS/' + codec.toUpperCase() : '') + ']：脚本「' + cfg.script.name + '」',
            'resolve'
          );
          return out;
        } catch (err) {
          log('warn', 'Apple Music 扩展解析异常 (' + q + '): ' + summarizeErrorMessage(err), 'resolve');
        }
      }
    }
    return null;
  }

  function getPriorityOrderedEnabledScripts() {
    reconcileScriptPriorityOrder();
    const enabledScripts = scripts.filter(isScriptEnabled);
    if (!enabledScripts.length) return [];
    const active = enabledScripts.find(s => s.id === activeScriptId);
    if (!active) return enabledScripts;
    // Keep active script first only if it's already first or no explicit priority order exists;
    // since setScriptPriorityOrder & selectActiveScript keep activeScriptId aligned with the
    // top enabled script, `enabledScripts` is already in exact priority order.
    if (enabledScripts[0].id === active.id) return enabledScripts;
    return [active].concat(enabledScripts.filter(s => s.id !== active.id));
  }

  function getOrderedCandidateScriptsWithState(sourceId, allowCrossScript, rememberSwitchResult) {
    const src = String(sourceId || '').trim().toLowerCase();
    const route = platformRoutes[src] || null;
    if (route && route.preferredScriptId === SKIP_LX_SENTINEL) {
      log(
        'info',
        '平台 [' + src.toUpperCase() + '] 已配置跳过 LX 音源脚本，交由平台内置或其他解析插件处理',
        'resolve'
      );
      return {
        candidates: [],
        rateLimitedScripts: [],
        skippedByRoute: true,
        defaultPrimaryScriptId: null,
        rememberedScriptId: null
      };
    }

    const enabledScripts = getPriorityOrderedEnabledScripts();
    if (!enabledScripts.length) {
      return {
        candidates: [],
        rateLimitedScripts: [],
        skippedByRoute: false,
        defaultPrimaryScriptId: null,
        rememberedScriptId: null
      };
    }

    const byId = new Map(enabledScripts.map(s => [s.id, s]));
    const designatedScript = (route && route.preferredScriptId && byId.has(route.preferredScriptId))
      ? byId.get(route.preferredScriptId)
      : null;
    const strictOnly = Boolean(designatedScript && route && route.strictScriptOnly);
    const rememberedEntry = rememberSwitchResult ? lastSuccessByPlatform[src] : null;
    const rememberedScript = (rememberedEntry && byId.has(rememberedEntry.scriptId))
      ? byId.get(rememberedEntry.scriptId)
      : null;

    // Default first script without remembered override (used to determine if switching occurred).
    const defaultPrimary = designatedScript || enabledScripts[0] || null;

    const rawList = [];
    const pushed = new Set();
    const pushScript = (s) => {
      if (!s || pushed.has(s.id)) return;
      pushed.add(s.id);
      rawList.push(s);
    };

    if (strictOnly) {
      pushScript(designatedScript);
    } else {
      if (rememberedScript) pushScript(rememberedScript);
      if (designatedScript) pushScript(designatedScript);
      if (allowCrossScript) {
        for (const s of enabledScripts) {
          pushScript(s);
        }
      } else if (!rawList.length && enabledScripts.length > 0) {
        pushScript(enabledScripts[0]);
      }
    }

    const now = Date.now();
    const healthy = [];
    const cooling = [];
    const rateLimitedScripts = [];
    for (const s of rawList) {
      const st = loadedState[s.id];
      if (!st || !st.ok) continue;
      const matchedSrcKey = resolveScriptSourceKey(st.sources, src);
      if (!matchedSrcKey) continue;
      const meta = st.sources[matchedSrcKey];
      const actions = meta.actions || ['musicUrl'];
      if (!actions.includes('musicUrl')) continue;
      const h = ensureHealth(s.id);
      if (h.rateLimitedUntil > now) {
        rateLimitedScripts.push({
          script: s,
          remainingMs: h.rateLimitedUntil - now,
          reason: h.rateLimitReason || '请求过于频繁，请稍后重试'
        });
      } else if (h.cooldownUntil > now) {
        cooling.push(s);
      } else {
        healthy.push(s);
      }
    }
    if (rateLimitedScripts.length && (healthy.length || cooling.length)) {
      log(
        'warn',
        '以下脚本处于 429 限流熔断期，已硬跳过：' + rateLimitedScripts.map(x => '「' + x.script.name + '」').join('、'),
        'fallback'
      );
    }
    if (cooling.length && healthy.length) {
      log(
        'warn',
        '以下脚本近期连续失败，已暂缓优先级：' + cooling.map(s => '「' + s.name + '」').join('、'),
        'fallback'
      );
    }
    return {
      candidates: healthy.concat(cooling),
      rateLimitedScripts,
      skippedByRoute: false,
      defaultPrimaryScriptId: defaultPrimary ? defaultPrimary.id : null,
      rememberedScriptId: rememberedScript ? rememberedScript.id : null
    };
  }

  function buildAttemptPlan(candidates, sourceId, targetQuality, autoQualityFallback, strategy, qualityFallbackMode) {
    const perScriptChains = candidates.map(script => {
      const sourcesObj = loadedState[script.id].sources;
      const matchedSrcKey = resolveScriptSourceKey(sourcesObj, sourceId);
      const meta = matchedSrcKey ? sourcesObj[matchedSrcKey] : null;
      const declared = normalizeDeclaredQualities(meta && meta.qualitys);
      const chain = buildQualityChainForScript(
        targetQuality,
        declared,
        autoQualityFallback,
        qualityFallbackMode
      );
      return { script, scriptSourceKey: matchedSrcKey || sourceId, declared, chain };
    }).filter(item => item.chain.length > 0);

    const attempts = [];
    const seen = new Set();
    const addAttempt = (script, scriptSourceKey, q, declared) => {
      const key = script.id + '::' + q.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      attempts.push({ script, scriptSourceKey, quality: q, declared });
    };

    if (strategy === 'script_then_downgrade' && perScriptChains.length > 1) {
      const allRanksSet = new Set();
      for (const item of perScriptChains) {
        for (const q of item.chain) {
          allRanksSet.add(describeQuality(q).rank);
        }
      }
      const sortedRanks = Array.from(allRanksSet).sort((a, b) => b - a);
      for (const rank of sortedRanks) {
        for (const item of perScriptChains) {
          for (const q of item.chain) {
            if (describeQuality(q).rank === rank) {
              addAttempt(item.script, item.scriptSourceKey, q, item.declared);
            }
          }
        }
      }
      for (const item of perScriptChains) {
        for (const q of item.chain) {
          addAttempt(item.script, item.scriptSourceKey, q, item.declared);
        }
      }
    } else {
      for (const item of perScriptChains) {
        for (const q of item.chain) {
          addAttempt(item.script, item.scriptSourceKey, q, item.declared);
        }
      }
    }
    return attempts;
  }

  function isExcludedAttempt(excludeAttempts, sourceId, scriptId, quality, url) {
    if (!Array.isArray(excludeAttempts) || !excludeAttempts.length) return false;
    const srcLower = String(sourceId || '').trim().toLowerCase();
    const qLower = String(quality || '').toLowerCase();
    for (const ex of excludeAttempts) {
      if (!ex || typeof ex !== 'object') continue;
      if (url && ex.url && String(ex.url) === String(url)) {
        return true;
      }
      if (!url && ex.scriptId && String(ex.scriptId) === String(scriptId) &&
          ex.quality && String(ex.quality).toLowerCase() === qLower) {
        const exSrc = ex.sourceId ? String(ex.sourceId).trim().toLowerCase() : '';
        if (exSrc && srcLower && exSrc !== srcLower) {
          continue;
        }
        return true;
      }
    }
    return false;
  }

  function collectDeclaredQualitiesBySource(filterSourceId) {
    const filterKey = filterSourceId ? String(filterSourceId).trim().toLowerCase() : null;
    const orderedScripts = getPriorityOrderedEnabledScripts();
    const active = orderedScripts.find(s => s.id === activeScriptId) || orderedScripts[0] || null;

    const bySourceMap = {};
    const addQualities = (targetKey, declared, scriptName) => {
      if (!targetKey || targetKey === 'local') return;
      if (filterKey && targetKey !== filterKey) return;
      if (!bySourceMap[targetKey]) bySourceMap[targetKey] = new Map();
      const bucket = bySourceMap[targetKey];
      for (const code of declared) {
        const lower = code.toLowerCase();
        const info = describeQuality(code);
        if (!bucket.has(lower)) {
          bucket.set(lower, {
            id: code,
            label: info.label,
            description: info.description,
            rank: info.rank,
            providerScripts: [scriptName]
          });
        } else {
          const existing = bucket.get(lower);
          if (!existing.providerScripts.includes(scriptName)) {
            existing.providerScripts.push(scriptName);
          }
        }
      }
    };

    for (const script of orderedScripts) {
      const st = loadedState[script.id];
      if (!st || !st.ok || !st.sources) continue;
      for (const [src, meta] of Object.entries(st.sources)) {
        const srcKey = String(src || '').trim().toLowerCase();
        if (!srcKey || srcKey === 'local') continue;
        const actions = (meta && meta.actions) || ['musicUrl'];
        if (!actions.includes('musicUrl')) continue;
        const declared = normalizeDeclaredQualities(meta && meta.qualitys);
        addQualities(srcKey, declared, script.name);
      }
      // Also project qualities for any custom-mapped platform routes.
      for (const [platKey, route] of Object.entries(platformRoutes)) {
        if (!route || route.preferredScriptId === SKIP_LX_SENTINEL) continue;
        if (route.strictScriptOnly && route.preferredScriptId && route.preferredScriptId !== script.id) {
          continue;
        }
        const matchedKey = resolveScriptSourceKey(st.sources, platKey);
        if (!matchedKey || matchedKey === platKey) continue;
        const meta = st.sources[matchedKey];
        const declared = normalizeDeclaredQualities(meta && meta.qualitys);
        addQualities(platKey, declared, script.name);
      }
    }

    const bySource = {};
    for (const [srcKey, map] of Object.entries(bySourceMap)) {
      const list = Array.from(map.values());
      list.sort((a, b) => b.rank - a.rank);
      bySource[srcKey] = list;
    }
    return {
      bySource,
      platformPreferences: Object.assign({}, platformPrefs),
      activeScriptName: active ? active.name : null
    };
  }

  function formatBytesShort(bytes) {
    if (typeof bytes !== 'number' || bytes <= 0) return '';
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return bytes + ' B';
  }

  function normalizeExplicitAudioMime(value) {
    const mime = String(value || '').split(';')[0].trim().toLowerCase();
    if (/^audio\/[a-z0-9.+-]+$/.test(mime)) return mime;
    if (mime === 'application/vnd.apple.mpegurl' ||
        mime === 'application/x-mpegurl' ||
        mime === 'application/octet-stream') return mime;
    return undefined;
  }

  function extractUrlFromResult(rawResult) {
    let url = '';
    let extraHeaders = {};
    let explicitMime;
    let encryption = null;
    if (typeof rawResult === 'string') {
      url = rawResult.trim();
    } else if (rawResult && typeof rawResult === 'object') {
      url = String(rawResult.url || rawResult.src || rawResult.hlsPlaylistUrl || '').trim();
      if (rawResult.headers && typeof rawResult.headers === 'object') {
        extraHeaders = Object.assign({}, rawResult.headers);
      }
      if (typeof rawResult.mimeType === 'string') {
        explicitMime = normalizeExplicitAudioMime(rawResult.mimeType);
      }
      if (rawResult.encryption && typeof rawResult.encryption === 'object') {
        encryption = Object.assign({}, rawResult.encryption);
      } else {
        const spadeA = rawResult.spadeA || rawResult.spade_a || rawResult.spade || '';
        const keyEndpoint = rawResult.keyEndpoint || rawResult.key_endpoint || '';
        if (spadeA) {
          encryption = {
            scheme: 'qishui-cenc',
            spadeA: String(spadeA).trim(),
            ...(rawResult.keyId || rawResult.key_id ? { keyId: String(rawResult.keyId || rawResult.key_id) } : {})
          };
        } else if (keyEndpoint) {
          encryption = {
            scheme: 'apple-hls',
            keyEndpoint: String(keyEndpoint).trim(),
            ...(rawResult.adamId || rawResult.adam_id ? { adamId: String(rawResult.adamId || rawResult.adam_id) } : {}),
            ...(rawResult.apiKey || rawResult.api_key ? { apiKey: String(rawResult.apiKey || rawResult.api_key) } : {}),
            ...(rawResult.codec ? { codec: String(rawResult.codec) } : {})
          };
        }
      }
    }
    return { url, extraHeaders, explicitMime, encryption };
  }

  async function fetchRemoteScriptText(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!url || url.length > MAX_URL_LENGTH || !/^https?:\/\//i.test(url)) {
      throw new Error('请输入有效的 http/https 脚本直链 URL');
    }
    log('info', '开始从直链拉取 LX 脚本：' + url, 'script');
    const resp = await host.net.request({
      url,
      method: 'GET',
      timeoutMs: 25000,
      headers: {
        Accept: 'application/javascript, text/javascript, text/plain, */*'
      }
    });
    if (resp.statusCode < 200 || resp.statusCode >= 300 || !resp.bodyText) {
      throw new Error('下载 LX 脚本失败 (HTTP ' + resp.statusCode + ')');
    }
    const text = String(resp.bodyText).replace(/^\uFEFF/, '');
    if (!text.trim()) {
      throw new Error('下载的音源脚本内容为空');
    }
    if (utf8ByteLength(text) > MAX_SCRIPT_BYTES) {
      throw new Error('音源脚本超过 2 MB 上限');
    }
    if (looksLikeHtmlDocument(text)) {
      throw new Error('该地址返回的是网页而非音源脚本，请检查脚本直链');
    }
    const cleanPath = url.split('?')[0].split('#')[0];
    const fallbackName = cleanPath.split('/').filter(Boolean).pop() || 'remote-lx.js';
    return { scriptText: text, fileName: fallbackName, finalUrl: url };
  }

  async function importSingleScript(opts) {
    const rawScript = String((opts && opts.rawScript) || '').replace(/^\uFEFF/, '');
    const fileName = String((opts && opts.fileName) || '').trim();
    const sourceUrl = String((opts && opts.sourceUrl) || '').trim();
    const explicitId = opts && opts.scriptId ? String(opts.scriptId) : '';
    const activate = opts && opts.activate !== undefined ? Boolean(opts.activate) : true;

    if (!rawScript.trim()) {
      log('warn', '尝试导入空白 LX 脚本', 'script');
      return { ok: false, error: '脚本内容为空' };
    }
    if (utf8ByteLength(rawScript) > MAX_SCRIPT_BYTES) {
      return { ok: false, error: '音源脚本超过 2 MB 上限' };
    }
    if (looksLikeHtmlDocument(rawScript)) {
      return { ok: false, error: '脚本内容是 HTML 网页而非有效的 LX JS 脚本' };
    }

    const sha256 = computeSha256(rawScript);
    const existingByHash = scripts.find(s => s.sha256 === sha256 && (!explicitId || s.id !== explicitId));
    if (existingByHash) {
      if (sourceUrl && !existingByHash.sourceUrl) {
        existingByHash.sourceUrl = sourceUrl;
        persistScripts();
      }
      log('info', '跳过重复 LX 脚本，与「' + existingByHash.name + '」内容一致', 'script');
      return {
        ok: false,
        duplicate: true,
        scriptId: existingByHash.id,
        name: existingByHash.name,
        error: '脚本内容与已导入音源「' + existingByHash.name + '」相同'
      };
    }

    const id = explicitId || ('lx_' + sha256.slice(0, 12));
    const now = Date.now();
    const entry = {
      id,
      name: fileName || id,
      version: '1.0.0',
      author: '',
      description: '',
      homepage: '',
      sourceUrl,
      sha256,
      rawScript,
      enabled: true,
      capabilities: {},
      importedAtMs: now,
      updatedAtMs: now
    };

    const st = await bootScript(entry);
    if (!st.ok) {
      return { ok: false, error: 'LX 脚本初始化失败：' + st.error };
    }

    const idx = scripts.findIndex(s => s.id === id);
    if (idx >= 0) {
      entry.importedAtMs = scripts[idx].importedAtMs || now;
      scripts[idx] = entry;
    } else if (activate) {
      scripts.unshift(entry);
      scriptPriorityOrder = [id].concat(scriptPriorityOrder.filter(x => x !== id));
    } else {
      scripts.push(entry);
      if (!scriptPriorityOrder.includes(id)) {
        scriptPriorityOrder.push(id);
      }
    }

    if (activate || !activeScriptId) {
      activeScriptId = id;
      promoteScriptInPriority(id);
    } else {
      reconcileScriptPriorityOrder();
    }
    persistScripts();
    const supported = Object.keys(st.sources || {}).join('/').toUpperCase();
    return {
      ok: true,
      scriptId: entry.id,
      name: entry.name,
      version: entry.version,
      supported,
      sources: st.sources
    };
  }

  async function importScriptsBatch(items, activateLast) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) {
      return {
        ok: false,
        importedCount: 0,
        duplicateCount: 0,
        failedCount: 0,
        results: [],
        toast: '未选择任何音源脚本'
      };
    }
    const results = [];
    let importedCount = 0;
    let duplicateCount = 0;
    let failedCount = 0;
    let lastImportedId = null;

    for (const item of list) {
      const res = await importSingleScript({
        rawScript: item && item.rawScript,
        fileName: item && item.fileName,
        sourceUrl: item && item.sourceUrl,
        activate: false
      });
      results.push({
        fileName: (item && item.fileName) || (item && item.sourceUrl) || '',
        ok: Boolean(res.ok),
        duplicate: Boolean(res.duplicate),
        scriptId: res.scriptId || null,
        name: res.name || '',
        version: res.version || '',
        supported: res.supported || '',
        error: res.error || null
      });
      if (res.ok) {
        importedCount++;
        lastImportedId = res.scriptId;
      } else if (res.duplicate) {
        duplicateCount++;
      } else {
        failedCount++;
      }
    }

    if (lastImportedId && (activateLast !== false || !activeScriptId)) {
      activeScriptId = lastImportedId;
      promoteScriptInPriority(lastImportedId);
      persistScripts();
    }

    const parts = [];
    if (importedCount > 0) parts.push('成功导入 ' + importedCount + ' 个');
    if (duplicateCount > 0) parts.push('跳过重复 ' + duplicateCount + ' 个');
    if (failedCount > 0) parts.push('失败 ' + failedCount + ' 个');
    const toast = parts.length ? ('批量导入完成：' + parts.join('，')) : '未导入任何脚本';

    return {
      ok: importedCount > 0 || (duplicateCount > 0 && failedCount === 0),
      importedCount,
      duplicateCount,
      failedCount,
      results,
      toast
    };
  }

  async function updateScriptFromUrl(scriptId, overrideUrl) {
    const idx = scripts.findIndex(s => s.id === scriptId);
    if (idx < 0) {
      return { ok: false, error: '音源脚本不存在' };
    }
    const existing = scripts[idx];
    const targetUrl = String(overrideUrl || existing.sourceUrl || '').trim();
    if (!targetUrl) {
      return { ok: false, error: '该音源未记录来源 URL，无法在线更新' };
    }

    let fetched;
    try {
      fetched = await fetchRemoteScriptText(targetUrl);
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }

    const nextSha = computeSha256(fetched.scriptText);
    if (nextSha === existing.sha256) {
      return {
        ok: false,
        unchanged: true,
        error: '远程脚本与当前版本内容完全一致，无需更新'
      };
    }
    const dupOther = scripts.find(s => s.id !== existing.id && s.sha256 === nextSha);
    if (dupOther) {
      return {
        ok: false,
        duplicate: true,
        error: '更新失败：脚本内容与已有音源「' + dupOther.name + '」相同'
      };
    }

    // Validate in a temporary sandbox first so a broken update never clobbers the live script.
    const tempId = '__upd_' + existing.id + '_' + Date.now();
    let validatedSources = {};
    let validatedMeta = {};
    try {
      const res = await host.subSandbox.loadLxScript(tempId, prepareExecutableLxScript(fetched.scriptText));
      validatedSources = normalizeSourcesMap((res && res.inited && res.inited.sources) || {});
      validatedMeta = (res && res.meta) || {};
      if (!Object.keys(validatedSources).length) {
        throw new Error('新版本脚本未声明任何可用平台');
      }
    } catch (err) {
      return { ok: false, error: '新脚本验证失败，已保留原版本：' + String(err.message || err) };
    } finally {
      try { await host.subSandbox.dispose(tempId); } catch (_) {}
    }

    existing.rawScript = fetched.scriptText;
    existing.sha256 = nextSha;
    existing.sourceUrl = fetched.finalUrl;
    existing.name = validatedMeta.name || existing.name;
    existing.version = validatedMeta.version || existing.version;
    existing.author = validatedMeta.author || existing.author;
    existing.description = validatedMeta.description || existing.description;
    existing.homepage = validatedMeta.homepage || existing.homepage;
    existing.capabilities = validatedSources;
    existing.updatedAtMs = Date.now();

    if (isScriptEnabled(existing)) {
      await bootScript(existing);
    }
    persistScripts();
    log('info', '已更新 LX 音源「' + existing.name + '」至 v' + existing.version, 'script');
    return {
      ok: true,
      scriptId: existing.id,
      name: existing.name,
      version: existing.version,
      toast: '音源「' + existing.name + '」已更新至 v' + existing.version
    };
  }

  function buildManagerSnapshot() {
    reconcileScriptPriorityOrder();
    const declaredSnap = collectDeclaredQualitiesBySource(null);
    const enabledCount = scripts.filter(isScriptEnabled).length;
    const readyCount = scripts.filter(s => isScriptEnabled(s) && loadedState[s.id] && loadedState[s.id].ok).length;
    const qualityFallbackMode = resolveEffectiveQualityFallbackMode();
    const rememberSwitchResult = isRememberSwitchResultEnabled();

    return {
      activeScriptId,
      totalCount: scripts.length,
      enabledCount,
      readyCount,
      settings: {
        preferredQuality: lxKvGetMemo('preferredQuality') || 'flac',
        autoQualityFallback: qualityFallbackMode !== 'off',
        qualityFallbackMode,
        autoScriptFallback: lxKvGetMemo('autoScriptFallback') !== 'false',
        fallbackStrategy: lxKvGetMemo('fallbackStrategy') || 'downgrade_then_script',
        verifyStreamPlayable: lxKvGetMemo('verifyStreamPlayable') !== 'false',
        rememberSwitchResult
      },
      scriptPriorityOrder: scriptPriorityOrder.slice(),
      platformRoutes: Object.assign({}, platformRoutes),
      rememberedPlatformScripts: Object.assign({}, lastSuccessByPlatform),
      platformPreferences: Object.assign({}, platformPrefs),
      declaredQualitiesBySource: declaredSnap.bySource,
      scripts: scripts.map((s, idx) => {
        const enabled = isScriptEnabled(s);
        const st = loadedState[s.id] || null;
        const h = ensureHealth(s.id);
        const effectiveCaps = (st && st.ok && st.sources && Object.keys(st.sources).length)
          ? st.sources
          : (s.capabilities || {});
        return {
          id: s.id,
          name: s.name,
          version: s.version || '1.0.0',
          author: s.author || '',
          description: s.description || '',
          homepage: s.homepage || '',
          sourceUrl: s.sourceUrl || '',
          enabled,
          isActive: enabled && s.id === activeScriptId,
          priorityIndex: idx,
          loaded: Boolean(enabled && st && st.ok),
          error: enabled && st && !st.ok ? String(st.error || '加载失败') : null,
          capabilities: effectiveCaps,
          health: {
            okCount: h.okCount,
            failCount: h.failCount,
            consecutiveFails: h.consecutiveFails,
            coolingDown: h.cooldownUntil > Date.now() || h.rateLimitedUntil > Date.now(),
            rateLimited: h.rateLimitedUntil > Date.now(),
            rateLimitRemainingMs: Math.max(0, (h.rateLimitedUntil || 0) - Date.now())
          },
          importedAtMs: s.importedAtMs || 0,
          updatedAtMs: s.updatedAtMs || 0
        };
      })
    };
  }

  function buildManagementPage() {
    const enabledScripts = scripts.filter(isScriptEnabled);
    const active = enabledScripts.find(s => s.id === activeScriptId) || null;
    const declaredSnap = collectDeclaredQualitiesBySource(null);
    const platformKeys = Object.keys(declaredSnap.bySource);
    const preferredGlobal = lxKvGetMemo('preferredQuality') || 'flac';
    const autoQ = lxKvGetMemo('autoQualityFallback') !== 'false';
    const autoS = lxKvGetMemo('autoScriptFallback') !== 'false';
    const probeOn = lxKvGetMemo('verifyStreamPlayable') !== 'false';
    const strategy = lxKvGetMemo('fallbackStrategy') || 'downgrade_then_script';

    if (selectedPlatform !== 'all' && !platformKeys.includes(selectedPlatform)) {
      selectedPlatform = 'all';
    }

    const smartFlags = [
      autoQ ? '降级' : null,
      autoS ? '跨脚本' : null,
      probeOn ? '探测' : null
    ].filter(Boolean).join('+') || '已关闭';

    const blocks = [
      {
        id: 'lx_stats',
        type: 'kv_stats',
        title: 'LX 多脚本音源状态（v2.0.0 协议）',
        items: [
          { id: 'st_cnt', title: enabledScripts.length + ' / ' + scripts.length, subtitle: '已启用 / 总脚本' },
          { id: 'st_act', title: active ? active.name : (scripts.length ? '全部已停用' : '未导入'), subtitle: '当前主用脚本' },
          {
            id: 'st_src',
            title: platformKeys.length ? platformKeys.join('/').toUpperCase() : '暂无',
            subtitle: '当前覆盖平台'
          },
          { id: 'st_smart', title: smartFlags, subtitle: '智能换源策略' }
        ]
      }
    ];

    if (scripts.length > 0) {
      const allEnabled = enabledScripts.length === scripts.length;
      const noneEnabled = enabledScripts.length === 0;
      blocks.push({
        id: 'lx_quick_controls',
        type: 'action_group',
        title: '一键启停控制',
        columns: 2,
        actions: [
          {
            id: 'setAllScriptsEnabled',
            label: noneEnabled ? '一键全部启用' : '一键全部停用',
            subtitle: noneEnabled
              ? ('重新启动全部 ' + scripts.length + ' 个脚本')
              : ('立即释放全部子沙箱，暂停 LX 解析'),
            isPrimary: noneEnabled,
            isDestructive: !noneEnabled,
            payload: { enabled: noneEnabled }
          },
          {
            id: 'setAllScriptsEnabled_all',
            label: allEnabled ? '全部脚本运行中' : '启用剩余停用脚本',
            subtitle: allEnabled
              ? ('共 ' + scripts.length + ' 个脚本已就绪')
              : ('还有 ' + (scripts.length - enabledScripts.length) + ' 个脚本已停用'),
            disabled: allEnabled,
            payload: { enabled: true }
          }
        ]
      });
    }

    blocks.push({
      id: 'lx_url_import_input',
      type: 'prompt_input',
      title: '从直链 URL 导入音源脚本',
      subtitle: '支持输入单条或多条 https://...js 直链（空格或换行分隔）',
      placeholder: 'https://example.com/lx-music-source.js',
      submitActionId: 'importFromUrlPrompt',
      submitLabel: 'URL 导入'
    });

    if (platformKeys.length > 0) {
      const platformChips = [
        {
          id: 'plat_all',
          label: '全部平台 (' + platformKeys.length + ')',
          selected: selectedPlatform === 'all',
          actionId: 'selectPlatform',
          payload: { sourceId: 'all' }
        }
      ].concat(platformKeys.map(src => ({
        id: 'plat_' + src,
        label: src.toUpperCase() + ' · ' + declaredSnap.bySource[src].length + '档',
        selected: selectedPlatform === src,
        actionId: 'selectPlatform',
        payload: { sourceId: src }
      })));

      blocks.push({
        id: 'lx_platform_chips',
        type: 'chips_bar',
        title: '各平台脚本自声明音质',
        subtitle: '点击平台查看已启用脚本实际声明的音质档位并单独指定优先音质',
        chips: platformChips
      });

      if (selectedPlatform === 'all') {
        blocks.push({
          id: 'lx_platform_overview',
          type: 'grouped_cards',
          title: '平台音质声明总览（按已启用脚本实时聚合）',
          subtitle: '全局默认：' + describeQuality(preferredGlobal).label + ' · ' +
            (strategy === 'script_then_downgrade' ? '跨脚本保音质优先' : '同脚本降级优先'),
          items: platformKeys.map(src => {
            const opts = declaredSnap.bySource[src] || [];
            const prefCode = platformPrefs[src];
            const prefLabel = prefCode
              ? ('优先 ' + describeQuality(prefCode).label)
              : '跟随全局';
            const qualityLine = opts
              .map(o => o.label === o.id.toUpperCase() ? o.id : (o.label + '(' + o.id + ')'))
              .join(' · ');
            return {
              id: 'plat_card_' + src,
              title: platformLabel(src),
              subtitle: '共 ' + opts.length + ' 档：' + qualityLine,
              actionId: 'selectPlatform',
              payload: { sourceId: src },
              presentation: {
                badges: [{ text: prefLabel }],
                trailingValue: '配置音质'
              }
            };
          })
        });
      } else {
        const opts = declaredSnap.bySource[selectedPlatform] || [];
        const currentPref = platformPrefs[selectedPlatform] || '';
        const qChips = [
          {
            id: 'q_auto',
            label: '跟随全局 (' + describeQuality(preferredGlobal).label + ')',
            selected: !currentPref,
            actionId: 'setPlatformQuality',
            payload: { sourceId: selectedPlatform, quality: '' }
          }
        ].concat(opts.map(o => ({
          id: 'q_' + o.id,
          label: o.label === o.id.toUpperCase() ? o.id : (o.label + ' · ' + o.id),
          selected: currentPref.toLowerCase() === o.id.toLowerCase(),
          actionId: 'setPlatformQuality',
          payload: { sourceId: selectedPlatform, quality: o.id }
        })));

        blocks.push({
          id: 'lx_platform_quality_picker',
          type: 'chips_bar',
          title: platformLabel(selectedPlatform) + ' — 选择优先音质',
          subtitle: '仅展示已启用脚本对该平台实际声明的音质档位',
          chips: qChips
        });
      }
    }

    if (scripts.length === 0) {
      blocks.push({
        id: 'lx_empty',
        type: 'empty_state',
        title: '尚未导入任何 LX 自定义音源脚本',
        subtitle: '可导入多个本地 .js 脚本或粘贴脚本直链 URL，支持一键启停与可用性检测'
      });
    } else {
      blocks.push({
        id: 'lx_list',
        type: 'grouped_cards',
        title: '已导入的 LX 音源脚本（点击一键启停）',
        items: scripts.map(s => {
          const enabled = isScriptEnabled(s);
          const st = loadedState[s.id];
          const h = ensureHealth(s.id);
          const isCurrent = enabled && s.id === activeScriptId;
          const caps = (st && st.ok && st.sources) ? st.sources : (s.capabilities || {});
          const compactSrcs = formatCompactPlatformSummary(caps);
          const healthNote = (h.okCount > 0 || h.failCount > 0)
            ? (' · 成功' + h.okCount + '/失败' + h.failCount)
            : '';
          const status = !enabled
            ? ('已停用 · ' + compactSrcs)
            : !st
            ? '未加载'
            : st.ok
            ? ((isCurrent ? '主用 · ' : '已启用(备用) · ') + compactSrcs + healthNote)
            : '初始化失败：' + st.error;
          return {
            id: s.id,
            title: s.name + '  v' + (s.version || '1.0'),
            subtitle: (s.author ? s.author + ' · ' : '') + status,
            actionId: 'toggleScriptEnabled',
            payload: { scriptId: s.id, enabled: !enabled },
            presentation: {
              badges: !enabled
                ? [{ text: '已停用' }]
                : isCurrent
                ? [{ text: '主用' }]
                : (st && st.ok ? [{ text: '已启用' }] : [{ text: '异常' }]),
              trailingValue: enabled ? '点击停用' : '点击启用'
            }
          };
        })
      });
    }

    const headerActions = [
      {
        id: 'openSettings',
        label: '换源参数',
        iconName: 'settings',
        isPrimary: true,
        payload: {}
      },
      {
        id: 'openLogs',
        label: '运行日志',
        iconName: 'logs',
        payload: {}
      }
    ];
    if (active) {
      headerActions.push({
        id: 'removeScript',
        label: '移除主用脚本',
        iconName: 'trash',
        isDestructive: true,
        payload: { scriptId: active.id }
      });
    }

    return {
      id: 'lx_loader_page',
      title: 'LX 自定义音源管理',
      subtitle: active
        ? ('当前主用：' + active.name + '（已启用 ' + enabledScripts.length + '/' + scripts.length + '）')
        : (scripts.length > 0
          ? ('已导入 ' + scripts.length + ' 个脚本（全部已停用）')
          : '支持批量导入本地 .js 脚本或远程 URL 直链'),
      headerActions,
      blocks
    };
  }

  globalThis.sollinPlugin = {
    async onActivate() {
      await lxKvSeed;
      loadStoredState();
      const enabledScripts = scripts.filter(isScriptEnabled);
      log(
        'info',
        'LX 音源加载器 v' + PLUGIN_VERSION + ' 启动：共 ' + scripts.length + ' 个脚本，开始加载 ' + enabledScripts.length + ' 个已启用脚本',
        'lifecycle'
      );
      for (const entry of enabledScripts) {
        await bootScript(entry);
      }
      reconcileActiveScriptId();
      persistScripts();
      return { loaded: enabledScripts.length, total: scripts.length };
    },

    async onDeactivate() {
      for (const entry of scripts) {
        await disposeScriptSandbox(entry.id);
      }
      loadedState = {};
      log('info', 'LX 音源加载器已停用，所有子沙箱已释放', 'lifecycle');
      return { ok: true };
    },

    getLibraryPage() {
      return buildManagementPage();
    },

    getManagerSnapshot() {
      return buildManagerSnapshot();
    },

    getSupportedQualities(args) {
      const sourceId = args && args.sourceId ? String(args.sourceId) : null;
      return collectDeclaredQualitiesBySource(sourceId);
    },

    async prepareCheckSandbox(args) {
      const scriptId = String((args && args.scriptId) || '').trim();
      const entry = scripts.find(s => s.id === scriptId);
      if (!entry) {
        return { ok: false, error: '音源脚本不存在' };
      }
      const existingState = loadedState[entry.id];
      if (isScriptEnabled(entry) && existingState && existingState.ok) {
        return {
          ok: true,
          scriptId: entry.id,
          scriptName: entry.name,
          scriptVersion: entry.version || '1.0.0',
          sandboxId: entry.id,
          temporary: false,
          sources: existingState.sources
        };
      }

      const tempId = '__chk_' + entry.id + '_' + Date.now();
      try {
        const res = await host.subSandbox.loadLxScript(tempId, prepareExecutableLxScript(entry.rawScript));
        const sources = normalizeSourcesMap((res && res.inited && res.inited.sources) || {});
        if (!Object.keys(sources).length) {
          try { await host.subSandbox.dispose(tempId); } catch (_) {}
          return { ok: false, scriptId: entry.id, scriptName: entry.name, error: '脚本没有声明任何可用平台' };
        }
        entry.capabilities = sources;
        persistScripts();
        return {
          ok: true,
          scriptId: entry.id,
          scriptName: entry.name,
          scriptVersion: entry.version || '1.0.0',
          sandboxId: tempId,
          temporary: true,
          sources
        };
      } catch (err) {
        try { await host.subSandbox.dispose(tempId); } catch (_) {}
        return {
          ok: false,
          scriptId: entry.id,
          scriptName: entry.name,
          error: String(err.message || err)
        };
      }
    },

    async probeRawMusicUrl(args) {
      const scriptId = String((args && args.scriptId) || '').trim();
      const sandboxId = String((args && args.sandboxId) || scriptId).trim();
      const source = String((args && args.source) || '').trim().toLowerCase();
      const quality = String((args && args.quality) || '').trim();
      const track = (args && args.track) || {};
      const shouldProbe = !(args && args.probeStream === false);
      const probeTimeoutMs = Number((args && args.probeTimeoutMs) || 10000);

      if (!sandboxId || !source || !quality) {
        return { ok: false, error: '参数不完整' };
      }

      const started = Date.now();
      const musicInfo = buildMusicInfo(track, quality, [quality], source);
      try {
        const rawResult = await host.subSandbox.invokeLxRequest(
          sandboxId,
          source,
          'musicUrl',
          { type: quality, musicInfo }
        );
        const { url, extraHeaders } = extractUrlFromResult(rawResult);
        if (!isValidMusicUrl(url)) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            error: '音源返回的不是有效的 http(s) 地址'
          };
        }

        if (shouldProbe && host.net && typeof host.net.probeStream === 'function') {
          const probe = await host.net.probeStream({
            url,
            headers: extraHeaders,
            timeoutMs: probeTimeoutMs
          });
          const elapsed = Date.now() - started;
          if (!probe || !probe.playable) {
            const statusText = probe && probe.statusCode ? ('HTTP ' + probe.statusCode) : '连接失败';
            const reason = (probe && probe.reason) || statusText;
            return {
              ok: false,
              url,
              statusCode: (probe && probe.statusCode) || 0,
              latencyMs: elapsed,
              error: reason
            };
          }
          return {
            ok: true,
            url,
            sizeBytes: typeof probe.totalBytes === 'number' ? probe.totalBytes : null,
            detectedFormat: probe.detectedFormat || null,
            contentType: probe.contentType || null,
            statusCode: probe.statusCode || 200,
            latencyMs: elapsed
          };
        }

        return {
          ok: true,
          url,
          sizeBytes: null,
          latencyMs: Date.now() - started
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: String((err && err.message) || err)
        };
      }
    },

    async releaseCheckSandbox(args) {
      const sandboxId = String((args && args.sandboxId) || '').trim();
      if (sandboxId.startsWith('__chk_')) {
        try {
          await host.subSandbox.dispose(sandboxId);
        } catch (_) {}
      }
      return { ok: true };
    },

    async resolveStream(args) {
      const track = args && args.track;
      if (!track || !track.sourceId) return null;

      const sourceId = String(track.sourceId).trim().toLowerCase();
      const backgroundMode = Boolean(args && args.backgroundMode);
      const resolveToken = String((args && args.resolveToken) || '').trim();
      const resolveScope = String((args && args.resolveScope) || '').trim();
      const resolveGeneration = Number((args && args.resolveGeneration) || 0) || 0;

      if (resolveScope && resolveGeneration > 0) {
        const prevGen = latestResolveGenByScope[resolveScope] || 0;
        if (prevGen > resolveGeneration) {
          log('debug', '跳过已过期的解析请求 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」', 'resolve');
          return null;
        }
        latestResolveGenByScope[resolveScope] = resolveGeneration;
      }

      const isResolveCancelled = () => {
        if (resolveScope && resolveGeneration > 0) {
          if ((latestResolveGenByScope[resolveScope] || 0) > resolveGeneration) {
            return true;
          }
        }
        if (resolveToken && host.runtime && typeof host.runtime.isCancelled === 'function') {
          if (host.runtime.isCancelled(resolveToken)) {
            return true;
          }
        }
        return false;
      };

      if (isResolveCancelled()) {
        return null;
      }

      const qualityFallbackMode = resolveEffectiveQualityFallbackMode();
      const autoQualityFallback = qualityFallbackMode !== 'off';
      const autoScriptFallback = !backgroundMode && lxKvGetMemo('autoScriptFallback') !== 'false';
      const verifyPlayable = !backgroundMode && lxKvGetMemo('verifyStreamPlayable') !== 'false';
      const strategy = lxKvGetMemo('fallbackStrategy') || 'downgrade_then_script';
      const rememberSwitchResult = isRememberSwitchResultEnabled();
      const excludeAttempts = Array.isArray(args && args.excludeAttempts) ? args.excludeAttempts : [];

      const globalPref = lxKvGetMemo('preferredQuality') || 'flac';
      const platformPref = platformPrefs[sourceId] || '';
      const explicitQuality = Boolean(args && args.explicitQuality);
      const targetQuality = String(
        (explicitQuality && args && args.quality) ||
          platformPref ||
          (args && args.quality) ||
          globalPref ||
          'flac'
      ).trim();

      // Only lazily boot enabled scripts — never boot user-disabled scripts.
      const enabledScripts = getPriorityOrderedEnabledScripts();
      if (!enabledScripts.length) {
        log('info', '所有 LX 音源脚本均已停用，跳过解析', 'resolve');
        return null;
      }
      for (const s of enabledScripts) {
        if (isResolveCancelled()) return null;
        if (!loadedState[s.id]) {
          await bootScript(s);
        }
      }
      if (isResolveCancelled()) return null;

      const {
        candidates: rawCandidates,
        rateLimitedScripts,
        skippedByRoute,
        defaultPrimaryScriptId,
        rememberedScriptId
      } = getOrderedCandidateScriptsWithState(
        sourceId,
        autoScriptFallback,
        rememberSwitchResult
      );
      if (skippedByRoute) {
        return null;
      }
      const candidates = backgroundMode ? rawCandidates.slice(0, 1) : rawCandidates;
      if (!candidates.length) {
        if (sourceId === 'am') {
          const amExtended = await resolveAppleMusicViaShiqianjiang({
            track,
            targetQuality,
            explicitQuality,
            backgroundMode,
            excludeAttempts,
            enabledScripts,
            isResolveCancelled
          });
          if (amExtended) return amExtended;
        }
        if (rateLimitedScripts.length > 0) {
          let shortest = rateLimitedScripts[0];
          for (const item of rateLimitedScripts) {
            if (item.remainingMs < shortest.remainingMs) shortest = item;
          }
          const retrySec = Math.max(1, Math.ceil(shortest.remainingMs / 1000));
          const msg = '音源请求过于频繁（429），请约 ' + retrySec + ' 秒后再试';
          log(
            'warn',
            '熔断拦截 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」：' +
              msg + '（脚本「' + shortest.script.name + '」冷却中）',
            'resolve'
          );
          return {
            __sollinRateLimited: true,
            rateLimited: true,
            retryAfterMs: shortest.remainingMs,
            scriptName: shortest.script.name,
            message: msg
          };
        }
        log(
          'warn',
          '没有支持平台 [' + sourceId.toUpperCase() + '] 的已启用就绪 LX 脚本（曲目「' + (track.title || '') + '」）',
          'resolve'
        );
        return null;
      }

      const fullAttempts = buildAttemptPlan(
        candidates,
        sourceId,
        targetQuality,
        autoQualityFallback,
        strategy,
        qualityFallbackMode
      );
      const attempts = backgroundMode ? fullAttempts.slice(0, 3) : fullAttempts;

      const qualityModeLabel = qualityFallbackMode === 'direct_128k'
        ? '直降128k'
        : qualityFallbackMode === 'off'
          ? '不降级'
          : '逐级降级';
      log(
        'info',
        '开始解析 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + ' - ' + (track.artist || '') +
          '」目标音质: ' + targetQuality + '（候选 ' + attempts.length + ' 项，降级: ' + qualityModeLabel + '，策略: ' +
          (backgroundMode
            ? '后台低延迟模式'
            : (strategy === 'script_then_downgrade' ? '跨脚本保音质' : '同脚本优先降级')) +
          (rememberedScriptId ? '，命中记忆音源' : '') +
          (verifyPlayable ? '，已开启流探测' : '') + '）',
        'resolve'
      );

      const expectedPrimaryId = defaultPrimaryScriptId || (enabledScripts[0] && enabledScripts[0].id) || null;
      const failedUrlsThisResolve = new Set();
      const failureReasons = [];
      const rateLimitedHits = [];
      let triedCount = 0;

      for (const attempt of attempts) {
        if (isResolveCancelled()) {
          log('info', '解析已取消（切歌或新任务抢占）[' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」', 'resolve');
          return null;
        }
        const script = attempt.script;
        const q = attempt.quality;
        const scriptState = ensureHealth(script.id);
        if (scriptState.rateLimitedUntil > Date.now()) {
          log('debug', '跳过 429 熔断中脚本：脚本「' + script.name + '」音质 ' + q, 'fallback');
          continue;
        }
        if (isExcludedAttempt(excludeAttempts, sourceId, script.id, q, null)) {
          log('debug', '跳过已排除候选：脚本「' + script.name + '」音质 ' + q, 'fallback');
          continue;
        }
        triedCount++;
        const invokeSource = attempt.scriptSourceKey || sourceId;
        const musicInfo = buildMusicInfo(track, q, attempt.declared, invokeSource);
        // 记录本次脚本已经给出的 URL；后续探测/处理抛错时也必须排除它，
        // 避免下一候选反复返回同一条已知故障地址。
        let attemptedUrl = '';

        try {
          const rawResult = await host.subSandbox.invokeLxRequest(
            script.id,
            invokeSource,
            'musicUrl',
            { type: q, musicInfo }
          );

          if (isResolveCancelled()) {
            log('info', '解析已取消（切歌或新任务抢占）[' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」', 'resolve');
            return null;
          }

          const { url, extraHeaders, explicitMime, encryption } = extractUrlFromResult(rawResult);
          attemptedUrl = isValidMusicUrl(url) ? url : '';

          if (!isValidMusicUrl(url)) {
            const reason = '脚本「' + script.name + '」(' + q + ') 返回空或非 HTTP 链接';
            failureReasons.push(reason);
            markScriptFailure(script.id);
            log('warn', reason + '，继续智能换源', 'fallback');
            continue;
          }

          if (failedUrlsThisResolve.has(url) || isExcludedAttempt(excludeAttempts, sourceId, script.id, q, url)) {
            const reason = '脚本「' + script.name + '」(' + q + ') 返回重复的不可播链接';
            failureReasons.push(reason);
            log('warn', reason + '，跳过并继续降级/换源', 'fallback');
            continue;
          }

          let probeInfo = null;
          const skipProbeForEncrypted = Boolean(encryption) || /\.m3u8(\?|$)/i.test(url);
          if (verifyPlayable && !skipProbeForEncrypted && host.net && typeof host.net.probeStream === 'function') {
            probeInfo = await host.net.probeStream({
              url,
              headers: extraHeaders,
              timeoutMs: 5000
            });
            if (isResolveCancelled()) {
              log('info', '解析已取消（切歌或新任务抢占）[' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」', 'resolve');
              return null;
            }
            if (!probeInfo || !probeInfo.playable) {
              const probeReason = (probeInfo && probeInfo.reason) || '未知探测失败';
              const statusText = probeInfo && probeInfo.statusCode ? ('HTTP ' + probeInfo.statusCode) : '连接失败';
              const reason = '脚本「' + script.name + '」(' + q + ') 探测不可播: ' + statusText + ' / ' + probeReason;
              failureReasons.push(reason);
              failedUrlsThisResolve.add(url);
              markScriptFailure(script.id);
              log('warn', reason + '，自动降级音质或跨脚本换源', 'probe');
              continue;
            }
            const sizeText = formatBytesShort(probeInfo.totalBytes);
            log(
              'info',
              '流探测通过：脚本「' + script.name + '」(' + q + ') HTTP ' + probeInfo.statusCode +
                (probeInfo.detectedFormat ? (' · ' + probeInfo.detectedFormat.toUpperCase()) : '') +
                (sizeText ? (' · ' + sizeText) : '') +
                ' (' + (probeInfo.latencyMs || 0) + 'ms)',
              'probe'
            );
          }

          markScriptSuccess(script.id);
          const wasQualityFallback = q.toLowerCase() !== targetQuality.toLowerCase();
          const wasScriptFallback = !!(expectedPrimaryId && script.id !== expectedPrimaryId);

          if (!backgroundMode && rememberSwitchResult) {
            if (wasScriptFallback) {
              const prev = lastSuccessByPlatform[sourceId];
              if (!prev || prev.scriptId !== script.id || prev.scriptSourceKey !== invokeSource) {
                lastSuccessByPlatform[sourceId] = {
                  scriptId: script.id,
                  scriptName: script.name,
                  scriptSourceKey: invokeSource,
                  quality: q,
                  updatedAtMs: Date.now()
                };
                persistLastSuccessByPlatform();
                log(
                  'info',
                  '已记住平台 [' + sourceId.toUpperCase() + '] 换源成功脚本「' + script.name +
                    '」(标识 ' + invokeSource + ')，下次播放此平台将优先使用',
                  'fallback'
                );
              }
            } else if (lastSuccessByPlatform[sourceId] && lastSuccessByPlatform[sourceId].scriptId !== script.id) {
              delete lastSuccessByPlatform[sourceId];
              persistLastSuccessByPlatform();
              log(
                'info',
                '平台 [' + sourceId.toUpperCase() + '] 已恢复默认首选脚本「' + script.name + '」，清除旧换源记忆',
                'fallback'
              );
            }
          }
          const mimeType = explicitMime || inferMimeType(
            url,
            q,
            probeInfo && probeInfo.contentType,
            probeInfo && probeInfo.detectedFormat
          );

          if (wasQualityFallback || wasScriptFallback) {
            const parts = [];
            if (wasScriptFallback) parts.push('跨脚本→「' + script.name + '」');
            if (wasQualityFallback) parts.push('音质降级 ' + targetQuality + '→' + q);
            const fallbackSummary = parts.join('，');
            log(
              'info',
              '智能换源成功 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」：' +
                fallbackSummary + (failureReasons.length ? ('（前置失败 ' + failureReasons.length + ' 次）') : ''),
              'fallback'
            );
            return {
              url,
              quality: q,
              headers: extraHeaders,
              ...(mimeType ? { mimeType } : {}),
              ...(encryption ? { encryption } : {}),
              cacheKey: 'lx_' + sourceId + '_' + musicInfo.songmid + '_' + q,
              resolvedByScriptId: script.id,
              resolvedByScriptName: script.name,
              requestedQuality: targetQuality,
              wasQualityFallback,
              wasScriptFallback,
              fallbackReason: fallbackSummary
            };
          }

          log(
            'info',
            '解析成功 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」：脚本「' +
              script.name + '」音质 ' + q,
            'resolve'
          );
          return {
            url,
            quality: q,
            headers: extraHeaders,
            ...(mimeType ? { mimeType } : {}),
            ...(encryption ? { encryption } : {}),
            cacheKey: 'lx_' + sourceId + '_' + musicInfo.songmid + '_' + q,
            resolvedByScriptId: script.id,
            resolvedByScriptName: script.name,
            requestedQuality: targetQuality,
            wasQualityFallback: false,
            wasScriptFallback: false
          };
        } catch (err) {
          if (isResolveCancelled()) {
            log('info', '解析已取消（切歌或新任务抢占）[' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」', 'resolve');
            return null;
          }
          const errText = String((err && err.message) || err || '');
          const cleanErr = summarizeErrorMessage(err);
          if (attemptedUrl) failedUrlsThisResolve.add(attemptedUrl);
          if (isRateLimitError(errText)) {
            const rl = markScriptRateLimited(script.id, errText);
            const retrySec = Math.max(1, Math.ceil(rl.retryAfterMs / 1000));
            const reason = '脚本「' + script.name + '」(' + q + ') 触发 429 限流熔断（冷却约 ' + retrySec + ' 秒）：' + rl.reason;
            failureReasons.push(reason);
            rateLimitedHits.push({
              scriptName: script.name,
              retryAfterMs: rl.retryAfterMs,
              reason: rl.reason
            });
            log('warn', reason + '，已跳过该脚本剩余音质', 'fallback');
            continue;
          }
          const reason = '脚本「' + script.name + '」(' + q + ') 调用失败: ' + cleanErr;
          failureReasons.push(reason);
          markScriptFailure(script.id);
          log('warn', reason + '，尝试下一候选', 'fallback');
        }
      }

      if (isResolveCancelled()) return null;

      if (sourceId === 'am') {
        const amExtended = await resolveAppleMusicViaShiqianjiang({
          track,
          targetQuality,
          explicitQuality,
          backgroundMode,
          excludeAttempts,
          enabledScripts,
          isResolveCancelled
        });
        if (amExtended) return amExtended;
      }

      const nowAfter = Date.now();
      const allCandidatesRateLimited = (rateLimitedHits.length > 0 || rateLimitedScripts.length > 0) &&
        candidates.every(s => (ensureHealth(s.id).rateLimitedUntil || 0) > nowAfter);
      if (allCandidatesRateLimited) {
        const remainingList = candidates.map(s => ({
          scriptName: s.name,
          remainingMs: Math.max(1000, (ensureHealth(s.id).rateLimitedUntil || 0) - nowAfter)
        })).concat(rateLimitedScripts.map(x => ({
          scriptName: x.script.name,
          remainingMs: Math.max(1000, x.remainingMs)
        })));
        let shortest = remainingList[0];
        for (const item of remainingList) {
          if (item.remainingMs < shortest.remainingMs) shortest = item;
        }
        const retrySec = Math.max(1, Math.ceil(shortest.remainingMs / 1000));
        const msg = '音源请求过于频繁（429），请约 ' + retrySec + ' 秒后再试';
        log(
          'error',
          '解析熔断 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」（共尝试 ' +
            triedCount + ' 次）：' + msg,
          'resolve'
        );
        return {
          __sollinRateLimited: true,
          rateLimited: true,
          retryAfterMs: shortest.remainingMs,
          scriptName: shortest.scriptName,
          message: msg
        };
      }

      log(
        'error',
        '解析彻底失败 [' + sourceId.toUpperCase() + ']「' + (track.title || '') + '」（共尝试 ' +
          triedCount + ' 次）：' + (failureReasons.slice(-3).join(' | ') || '无可用候选'),
        'resolve'
      );
      return null;
    },

    async importScriptsBatch(args) {
      const items = (args && args.items) || [];
      const activateLast = args && args.activateLast;
      const summary = await importScriptsBatch(items, activateLast);
      return Object.assign({}, summary, { snapshot: buildManagerSnapshot() });
    },

    async importFromUrls(args) {
      const rawUrls = Array.isArray(args && args.urls) ? args.urls : [];
      const urls = rawUrls.map(u => String(u || '').trim()).filter(Boolean);
      if (!urls.length) {
        return {
          ok: false,
          importedCount: 0,
          duplicateCount: 0,
          failedCount: 0,
          results: [],
          toast: '请输入有效的 http/https 脚本直链 URL',
          snapshot: buildManagerSnapshot()
        };
      }
      const results = [];
      let importedCount = 0;
      let duplicateCount = 0;
      let failedCount = 0;
      let lastImportedId = null;

      for (const u of urls) {
        try {
          const fetched = await fetchRemoteScriptText(u);
          const res = await importSingleScript({
            rawScript: fetched.scriptText,
            fileName: fetched.fileName,
            sourceUrl: fetched.finalUrl,
            activate: false
          });
          results.push({
            fileName: fetched.fileName,
            sourceUrl: fetched.finalUrl,
            ok: Boolean(res.ok),
            duplicate: Boolean(res.duplicate),
            scriptId: res.scriptId || null,
            name: res.name || '',
            version: res.version || '',
            supported: res.supported || '',
            error: res.error || null
          });
          if (res.ok) {
            importedCount++;
            lastImportedId = res.scriptId;
          } else if (res.duplicate) {
            duplicateCount++;
          } else {
            failedCount++;
          }
        } catch (err) {
          failedCount++;
          const msg = String((err && err.message) || err);
          log('error', '直链拉取 LX 脚本失败：' + msg + ' (' + u + ')', 'script');
          results.push({
            fileName: u,
            sourceUrl: u,
            ok: false,
            duplicate: false,
            scriptId: null,
            name: '',
            version: '',
            supported: '',
            error: msg
          });
        }
      }

      if (lastImportedId && (args.activateLast !== false || !activeScriptId)) {
        activeScriptId = lastImportedId;
        promoteScriptInPriority(lastImportedId);
        persistScripts();
      }

      const parts = [];
      if (importedCount > 0) parts.push('成功导入 ' + importedCount + ' 个');
      if (duplicateCount > 0) parts.push('跳过重复 ' + duplicateCount + ' 个');
      if (failedCount > 0) parts.push('失败 ' + failedCount + ' 个');
      const toast = urls.length === 1 && results[0]
        ? (results[0].ok
          ? ('已加载 LX 音源「' + results[0].name + '」（支持 ' + results[0].supported + '）')
          : (results[0].error || '导入失败'))
        : ('URL 导入完成：' + parts.join('，'));

      return {
        ok: importedCount > 0 || (duplicateCount > 0 && failedCount === 0),
        importedCount,
        duplicateCount,
        failedCount,
        results,
        toast,
        snapshot: buildManagerSnapshot()
      };
    },

    async updateScriptFromUrl(args) {
      const scriptId = String((args && args.scriptId) || '').trim();
      const url = args && args.url ? String(args.url).trim() : '';
      const res = await updateScriptFromUrl(scriptId, url);
      return Object.assign({}, res, { snapshot: buildManagerSnapshot() });
    },

    async setScriptPriorityOrder(args) {
      const incoming = Array.isArray(args && args.scriptIds) ? args.scriptIds : [];
      const cleaned = incoming.map(id => String(id || '').trim()).filter(Boolean);
      scriptPriorityOrder = cleaned;
      reconcileScriptPriorityOrder();
      const firstEnabled = scripts.find(isScriptEnabled);
      if (firstEnabled) {
        activeScriptId = firstEnabled.id;
      }
      clearRememberedPlatformEntries('');
      persistScripts();
      log(
        'info',
        '已更新换源脚本优先级顺序：' + scripts.map((s, i) => '#' + (i + 1) + ' ' + s.name).join(' → '),
        'settings'
      );
      return {
        ok: true,
        toast: '已更新换源脚本优先级顺序',
        snapshot: buildManagerSnapshot()
      };
    },

    async setPlatformRoute(args) {
      const srcKey = String((args && args.sourceId) || '').trim().toLowerCase();
      if (!srcKey || !SOURCE_ID_RE.test(srcKey)) {
        return { ok: false, error: '无效的平台标识', snapshot: buildManagerSnapshot() };
      }
      const normalized = normalizePlatformRoute({
        preferredScriptId: args && args.preferredScriptId,
        customSourceKeys: args && args.customSourceKeys,
        strictScriptOnly: args && args.strictScriptOnly
      });
      if (!normalized) {
        delete platformRoutes[srcKey];
      } else {
        platformRoutes[srcKey] = normalized;
      }
      persistPlatformRoutes();
      clearRememberedPlatformEntries(srcKey);
      const boundScript = normalized && normalized.preferredScriptId
        ? (normalized.preferredScriptId === SKIP_LX_SENTINEL
            ? '跳过 LX（交由平台内置/其他解析器）'
            : ((scripts.find(s => s.id === normalized.preferredScriptId) || {}).name || normalized.preferredScriptId))
        : '跟随优先级顺序';
      const aliasDesc = normalized && normalized.customSourceKeys.length
        ? ('，自定义标识=' + normalized.customSourceKeys.join('/'))
        : '';
      log(
        'info',
        '已更新平台 [' + srcKey.toUpperCase() + '] 音源路由：' + boundScript + aliasDesc,
        'settings'
      );
      return {
        ok: true,
        toast: platformLabel(srcKey) + ' 音源路由已保存',
        snapshot: buildManagerSnapshot()
      };
    },

    async clearPlatformRoute(args) {
      const srcKey = String((args && args.sourceId) || '').trim().toLowerCase();
      if (srcKey) {
        delete platformRoutes[srcKey];
        clearRememberedPlatformEntries(srcKey);
      } else {
        platformRoutes = {};
        clearRememberedPlatformEntries('');
      }
      persistPlatformRoutes();
      return {
        ok: true,
        toast: srcKey ? (platformLabel(srcKey) + ' 已恢复默认音源路由') : '已重置所有平台音源路由',
        snapshot: buildManagerSnapshot()
      };
    },

    async clearRememberedSources(args) {
      const srcKey = String((args && args.sourceId) || '').trim().toLowerCase();
      clearRememberedPlatformEntries(srcKey);
      log(
        'info',
        srcKey
          ? ('已清除平台 [' + srcKey.toUpperCase() + '] 的换源记忆')
          : '已清除所有平台的换源记忆',
        'fallback'
      );
      return {
        ok: true,
        toast: srcKey ? (platformLabel(srcKey) + ' 换源记忆已清除') : '已清除所有换源记忆',
        snapshot: buildManagerSnapshot()
      };
    },

    async updateSmartFallbackSettings(args) {
      const opts = args && typeof args === 'object' ? args : {};
      if (opts.preferredQuality !== undefined && String(opts.preferredQuality).trim()) {
        lxKvSetMemo('preferredQuality', String(opts.preferredQuality).trim());
      }
      if (opts.qualityFallbackMode !== undefined) {
        const mode = String(opts.qualityFallbackMode).trim().toLowerCase();
        if (mode === 'step_by_step' || mode === 'direct_128k' || mode === 'off') {
          lxKvSetMemo('qualityFallbackMode', mode);
          lxKvSetMemo('autoQualityFallback', mode !== 'off' ? 'true' : 'false');
        }
      } else if (opts.autoQualityFallback !== undefined) {
        const enabled = Boolean(opts.autoQualityFallback);
        lxKvSetMemo('autoQualityFallback', enabled ? 'true' : 'false');
        const curMode = resolveEffectiveQualityFallbackMode();
        if (!enabled) {
          lxKvSetMemo('qualityFallbackMode', 'off');
        } else if (curMode === 'off') {
          lxKvSetMemo('qualityFallbackMode', 'step_by_step');
        }
      }
      if (opts.autoScriptFallback !== undefined) {
        lxKvSetMemo('autoScriptFallback', Boolean(opts.autoScriptFallback) ? 'true' : 'false');
      }
      if (opts.fallbackStrategy !== undefined) {
        const st = String(opts.fallbackStrategy).trim();
        if (st === 'downgrade_then_script' || st === 'script_then_downgrade') {
          lxKvSetMemo('fallbackStrategy', st);
        }
      }
      if (opts.verifyStreamPlayable !== undefined) {
        lxKvSetMemo('verifyStreamPlayable', Boolean(opts.verifyStreamPlayable) ? 'true' : 'false');
      }
      if (opts.rememberSwitchResult !== undefined) {
        const rem = Boolean(opts.rememberSwitchResult);
        lxKvSetMemo('rememberSwitchResult', rem ? 'true' : 'false');
      }
      const mode = resolveEffectiveQualityFallbackMode();
      log(
        'info',
        '已更新智能换源参数：音质降级=' + mode +
          '，跨脚本=' + (lxKvGetMemo('autoScriptFallback') !== 'false') +
          '，保留换源结果=' + isRememberSwitchResultEnabled() +
          '，策略=' + (lxKvGetMemo('fallbackStrategy') || 'downgrade_then_script') +
          '，流探测=' + (lxKvGetMemo('verifyStreamPlayable') !== 'false'),
        'settings'
      );
      return {
        ok: true,
        toast: '智能换源配置已保存',
        snapshot: buildManagerSnapshot()
      };
    },

    async toggleScriptEnabled(args) {
      const scriptId = String((args && args.scriptId) || '').trim();
      const entry = scripts.find(s => s.id === scriptId);
      if (!entry) {
        return { ok: false, error: '音源脚本不存在', snapshot: buildManagerSnapshot() };
      }
      const nextEnabled = typeof (args && args.enabled) === 'boolean'
        ? args.enabled
        : !isScriptEnabled(entry);

      if (nextEnabled) {
        entry.enabled = true;
        const st = await bootScript(entry);
        if (!activeScriptId && st.ok) {
          activeScriptId = entry.id;
        }
        reconcileActiveScriptId();
        persistScripts();
        const msg = st.ok
          ? ('已启用 LX 音源「' + entry.name + '」')
          : ('启用「' + entry.name + '」失败：' + st.error);
        log(st.ok ? 'info' : 'error', msg, 'script');
        return { ok: st.ok, toast: msg, error: st.ok ? null : st.error, snapshot: buildManagerSnapshot() };
      } else {
        entry.enabled = false;
        await disposeScriptSandbox(entry.id);
        if (activeScriptId === entry.id) {
          activeScriptId = null;
        }
        reconcileActiveScriptId();
        persistScripts();
        const msg = '已停用 LX 音源「' + entry.name + '」';
        log('info', msg, 'script');
        return { ok: true, toast: msg, snapshot: buildManagerSnapshot() };
      }
    },

    async setAllScriptsEnabled(args) {
      const enabled = Boolean(args && args.enabled);
      if (!scripts.length) {
        return { ok: true, toast: '暂无已导入脚本', snapshot: buildManagerSnapshot() };
      }
      if (!enabled) {
        for (const entry of scripts) {
          entry.enabled = false;
          await disposeScriptSandbox(entry.id);
        }
        activeScriptId = null;
        persistScripts();
        const msg = '已一键停用全部 ' + scripts.length + ' 个 LX 音源脚本';
        log('info', msg, 'script');
        return { ok: true, toast: msg, snapshot: buildManagerSnapshot() };
      } else {
        let readyCount = 0;
        for (const entry of scripts) {
          entry.enabled = true;
          const st = (loadedState[entry.id] && loadedState[entry.id].ok)
            ? loadedState[entry.id]
            : await bootScript(entry);
          if (st && st.ok) readyCount++;
        }
        reconcileActiveScriptId();
        persistScripts();
        const msg = '已一键启用 ' + readyCount + '/' + scripts.length + ' 个 LX 音源脚本';
        log('info', msg, 'script');
        return { ok: readyCount > 0, toast: msg, snapshot: buildManagerSnapshot() };
      }
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};

      if (actionId === 'openSettings') {
        return { openSettings: true };
      }

      if (actionId === 'openLogs') {
        return { openLogs: true };
      }

      if (actionId === 'selectPlatform') {
        selectedPlatform = String(payload.sourceId || 'all').trim().toLowerCase() || 'all';
        return { page: buildManagementPage() };
      }

      if (actionId === 'setPlatformQuality') {
        const srcKey = String(payload.sourceId || '').trim().toLowerCase();
        const qualityCode = String(payload.quality || '').trim();
        if (!srcKey) {
          return { ok: false, toast: '平台标识为空', page: buildManagementPage() };
        }
        if (!qualityCode || qualityCode === 'auto') {
          delete platformPrefs[srcKey];
          persistPlatformPrefs();
          log('info', '平台 [' + srcKey.toUpperCase() + '] 音质偏好已重置为跟随全局默认', 'quality');
          return {
            ok: true,
            toast: platformLabel(srcKey) + ' 已恢复跟随全局默认音质',
            page: buildManagementPage(),
            refreshView: true
          };
        }
        platformPrefs[srcKey] = qualityCode;
        persistPlatformPrefs();
        const desc = describeQuality(qualityCode);
        log('info', '平台 [' + srcKey.toUpperCase() + '] 优先音质已设为 ' + desc.label + ' (' + qualityCode + ')', 'quality');
        return {
          ok: true,
          toast: platformLabel(srcKey) + ' 优先音质已设为 ' + desc.label + ' (' + qualityCode + ')',
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'importScript') {
        const res = await importSingleScript({
          rawScript: payload.rawScript,
          fileName: payload.fileName,
          sourceUrl: payload.sourceUrl,
          scriptId: payload.scriptId,
          activate: payload.activate !== false
        });
        if (!res.ok) {
          return { ok: false, toast: res.error || '导入失败', page: buildManagementPage() };
        }
        return {
          ok: true,
          toast: '已加载 LX 音源「' + res.name + '」（支持 ' + res.supported + '）',
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'importScriptsBatch') {
        const summary = await importScriptsBatch(payload.items || [], payload.activateLast);
        return {
          ok: summary.ok,
          toast: summary.toast,
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'importFromUrl' || actionId === 'importFromUrlPrompt') {
        const rawInput = String(
          payload.text || payload.url || lxKvGetMemo('scriptImportUrl') || ''
        ).trim();
        const urls = rawInput.split(/[\s\r\n]+/).map(s => s.trim()).filter(Boolean);
        const res = await globalThis.sollinPlugin.importFromUrls({ urls, activateLast: true });
        return {
          ok: res.ok,
          toast: res.toast,
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'toggleScriptEnabled') {
        const res = await globalThis.sollinPlugin.toggleScriptEnabled({
          scriptId: payload.scriptId,
          enabled: payload.enabled
        });
        return {
          ok: res.ok,
          toast: res.toast || res.error,
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'setAllScriptsEnabled' || actionId === 'setAllScriptsEnabled_all') {
        const res = await globalThis.sollinPlugin.setAllScriptsEnabled({
          enabled: Boolean(payload.enabled)
        });
        return {
          ok: res.ok,
          toast: res.toast,
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'selectActiveScript') {
        const targetId = payload.scriptId;
        const chosen = scripts.find(s => s.id === targetId);
        if (chosen) {
          if (!isScriptEnabled(chosen)) {
            chosen.enabled = true;
            const st = await bootScript(chosen);
            if (!st.ok) {
              persistScripts();
              return {
                ok: false,
                toast: '启用并设为主用失败：' + st.error,
                page: buildManagementPage(),
                refreshView: true
              };
            }
          }
          activeScriptId = targetId;
          promoteScriptInPriority(targetId);
          clearRememberedPlatformEntries('');
          persistScripts();
          log('info', '主用 LX 音源切换为「' + chosen.name + '」', 'script');
          return {
            ok: true,
            toast: '已切换主用 LX 音源为「' + chosen.name + '」',
            page: buildManagementPage(),
            refreshView: true
          };
        }
      }

      if (actionId === 'updateScriptFromUrl') {
        const res = await updateScriptFromUrl(payload.scriptId, payload.url);
        return {
          ok: res.ok,
          toast: res.toast || res.error,
          page: buildManagementPage(),
          refreshView: true
        };
      }

      if (actionId === 'removeScript') {
        const targetId = payload.scriptId;
        const removed = scripts.find(s => s.id === targetId);
        scripts = scripts.filter(s => s.id !== targetId);
        scriptPriorityOrder = scriptPriorityOrder.filter(id => id !== targetId);
        delete scriptHealth[targetId];
        let routesChanged = false;
        for (const [plat, route] of Object.entries(platformRoutes)) {
          if (route && route.preferredScriptId === targetId) {
            route.preferredScriptId = '';
            route.strictScriptOnly = false;
            const norm = normalizePlatformRoute(route);
            if (!norm) delete platformRoutes[plat];
            else platformRoutes[plat] = norm;
            routesChanged = true;
          }
        }
        if (routesChanged) persistPlatformRoutes();
        let lastChanged = false;
        for (const [plat, entry] of Object.entries(lastSuccessByPlatform)) {
          if (entry && entry.scriptId === targetId) {
            delete lastSuccessByPlatform[plat];
            lastChanged = true;
          }
        }
        if (lastChanged) persistLastSuccessByPlatform();
        await disposeScriptSandbox(targetId);
        if (activeScriptId === targetId) {
          activeScriptId = null;
        }
        reconcileActiveScriptId();
        persistScripts();
        log('info', '已移除 LX 音源脚本「' + (removed ? removed.name : targetId) + '」', 'script');
        return {
          ok: true,
          toast: '已移除 LX 音源脚本',
          page: buildManagementPage(),
          refreshView: true
        };
      }

      return { page: buildManagementPage() };
    },

    async onSettingsChanged(values) {
      if (values && typeof values === 'object') {
        const hasMode = values.qualityFallbackMode !== undefined &&
          String(values.qualityFallbackMode).trim() !== '';
        const hasToggle = values.autoQualityFallback !== undefined;
        if (hasMode) {
          const mode = String(values.qualityFallbackMode).trim().toLowerCase();
          if (mode === 'step_by_step' || mode === 'direct_128k' || mode === 'off') {
            lxKvSetMemo('qualityFallbackMode', mode);
            lxKvSetMemo('autoQualityFallback', mode !== 'off' ? 'true' : 'false');
          }
        } else if (hasToggle) {
          const on = values.autoQualityFallback === true || values.autoQualityFallback === 'true';
          lxKvSetMemo('autoQualityFallback', on ? 'true' : 'false');
          const curMode = resolveEffectiveQualityFallbackMode();
          if (!on) {
            lxKvSetMemo('qualityFallbackMode', 'off');
          } else if (curMode === 'off') {
            lxKvSetMemo('qualityFallbackMode', 'step_by_step');
          }
        }
      }
      const modeNow = resolveEffectiveQualityFallbackMode();
      log(
        'info',
        '更新换源配置：默认音质=' + (lxKvGetMemo('preferredQuality') || 'flac') +
          '，音质降级=' + modeNow +
          '，跨脚本=' + (lxKvGetMemo('autoScriptFallback') !== 'false') +
          '，保留换源结果=' + isRememberSwitchResultEnabled() +
          '，流探测=' + (lxKvGetMemo('verifyStreamPlayable') !== 'false') +
          '，策略=' + (lxKvGetMemo('fallbackStrategy') || 'downgrade_then_script'),
        'settings'
      );
      const importUrl = String(
        (values && values.scriptImportUrl != null
          ? values.scriptImportUrl
          : lxKvGetMemo('scriptImportUrl')) || ''
      ).trim();
      if (importUrl) {
        // Clear persisted URL immediately so later settings updates do not re-fetch it.
        try { lxKvDeleteMemo('scriptImportUrl'); } catch (_) {}
        const res = await globalThis.sollinPlugin.invokeAction({
          actionId: 'importFromUrl',
          payload: { url: importUrl }
        });
        return {
          ok: res.ok !== false && !String(res.toast || '').includes('失败'),
          message: res.toast || 'LX 脚本直链导入完成'
        };
      }
      const enabledCount = scripts.filter(isScriptEnabled).length;
      const readyCount = scripts.filter(s => isScriptEnabled(s) && loadedState[s.id] && loadedState[s.id].ok).length;
      return {
        ok: true,
        message: '配置已保存（当前已启用 ' + readyCount + '/' + enabledCount + ' 个，共导入 ' + scripts.length + ' 个脚本）'
      };
    },

    async testConnection() {
      const importUrl = (lxKvGetMemo('scriptImportUrl') || '').trim();
      if (importUrl) {
        try { lxKvDeleteMemo('scriptImportUrl'); } catch (_) {}
        const res = await globalThis.sollinPlugin.invokeAction({
          actionId: 'importFromUrl',
          payload: { url: importUrl }
        });
        return {
          ok: res.ok !== false && !String(res.toast || '').includes('失败'),
          message: res.toast || '导入完成'
        };
      }
      const enabledCount = scripts.filter(isScriptEnabled).length;
      const readyCount = scripts.filter(s => isScriptEnabled(s) && loadedState[s.id] && loadedState[s.id].ok).length;
      const snap = collectDeclaredQualitiesBySource(null);
      const platforms = Object.keys(snap.bySource).map(k => k.toUpperCase()).join('/');
      return {
        ok: true,
        message: 'LX 加载器运行正常：已启用 ' + readyCount + '/' + enabledCount +
          ' 个（总导入 ' + scripts.length + ' 个）' + (platforms ? ('，覆盖 ' + platforms) : '')
      };
    }
  };
})();

;/* P1 net deadline: race host.net.request against a JS timer.
   The host may ignore opts.timeoutMs and leave the promise pending forever;
   every await in getHomeSections() then hangs and the home page stays blank. */
(function () {
  var h = (typeof host !== 'undefined' && host) ||
          (typeof globalThis !== 'undefined' && globalThis.host);
  if (!h || !h.net || typeof h.net.request !== 'function' || h.net.__sollinNetDeadline) return;
  var raw = h.net.request;
  function deadline(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error('请求超时(' + (label || 'net') + ' ' + ms + 'ms)'));
      }, Math.max(1000, Number(ms) || 12000));
      Promise.resolve(promise).then(
        function (v) {
          if (done) return;
          done = true;
          if (typeof clearTimeout === 'function') clearTimeout(timer);
          resolve(v);
        },
        function (e) {
          if (done) return;
          done = true;
          if (typeof clearTimeout === 'function') clearTimeout(timer);
          reject(e);
        }
      );
    });
  }
  var wrapped = function (opts) {
    var ms = Number(opts && opts.timeoutMs) || 15000;
    var p;
    try { p = raw.call(h.net, opts); } catch (e) { return Promise.reject(e); }
    return deadline(p, ms + 2000, 'net');
  };
  try {
    h.net.request = wrapped;
    if (h.net.request !== wrapped) return;
    h.net.__sollinNetDeadline = true;
  } catch (e) { /* host.net is frozen: keep original behaviour */ }

  /* A home page may await several requests in series; 17s each still adds up
     to a blank screen. Give getHomeSections() one overall deadline and let the
     host render its empty state instead of hanging forever. */
  var p = (typeof globalThis !== 'undefined' && globalThis.sollinPlugin) ||
          (typeof sollinPlugin !== 'undefined' && sollinPlugin);
  if (!p || typeof p.getHomeSections !== 'function' || p.__sollinHomeDeadline) return;
  var home = p.getHomeSections;
  p.getHomeSections = function () {
    var args = arguments;
    return deadline(
      Promise.resolve().then(function () { return home.apply(p, args); }),
      10000, 'home'
    ).catch(function (e) {
      if (e && String(e && e.message || '').indexOf('请求超时') !== -1) return [];
      throw e;
    });
  };
  try { p.__sollinHomeDeadline = true; } catch (e) { /* frozen export */ }
})();
;/* LX-RESOLVE-CACHE: resolveStream() 短时结果缓存（纯内存、有界、可失效）。
   同一首歌 + 同一目标音质在 TTL 内直接命中，跳过脚本握手重试与流探测。
   换源(excludeAttempts)/后台预取/强制刷新均绕过；登录态与脚本变更自动清空。 */
(function () {
  var p = (typeof globalThis !== 'undefined' && globalThis.sollinPlugin) ||
          (typeof sollinPlugin !== 'undefined' && sollinPlugin);
  if (!p || typeof p.resolveStream !== 'function' || p.__sollinResolveCache) return;
  var TTL = 5 * 60 * 1000;           // 5 分钟：足够覆盖一次播放会话，又不至于缓存过期链接
  var MAX = 64;                       // 有界，防止长时间运行内存增长
  var cache = new Map();              // key -> { v, exp }
  var h = (typeof host !== 'undefined' && host) ||
          (typeof globalThis !== 'undefined' && globalThis.host);
  var seq = 0;

  function log(msg) {
    try {
      if (h && typeof h.log === 'function') {
        // 与加载器内部 log(level, message, tag) 保持一致，确保导出日志可见
        try { h.log('INFO', '[LX-CACHE] ' + msg, 'lx_cache'); }
        catch (_) { h.log('[LX-CACHE] ' + msg); }
      }
    } catch (_) {}
  }
  function clean(v) {
    if (v === null || typeof v !== 'object') return v;
    try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; }
  }
  function hashKey(str) {
    var x = 5381, i;
    for (i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0;
    return (x >>> 0).toString(36);
  }
  function trackId(t) {
    if (!t || typeof t !== 'object') return '';
    return String(t.songId || t.id || t.songmid || t.mid || '') ||
           (String(t.title || '') + '|' + String(t.artist || ''));
  }
  function bypass(args) {
    if (!args) return false;
    if (args.force || args.noCache || args.refresh) return true;
    if (Array.isArray(args.excludeAttempts) && args.excludeAttempts.length) return true;   // 换源：必须重新解析
    return false;
  }
  // 平台音质偏好实际存于 lx_platform_quality_prefs_v1（JSON: {"sd":"flac",...}）。
  // 旧缓存键读 'lx_platform_quality_'+src 这个从不写入的键，platPref 恒为空，
  // 用户给单平台设的优先音质没进 key，换音质设置后可能命中旧音质缓存。
  function platformQuality(src) {
    if (!src) return '';
    src = String(src).toLowerCase();
    try {
      var raw = (h && h.storage && h.storage.kvGet('lx_platform_quality_prefs_v1')) || '';
      var prefs = raw ? JSON.parse(raw) : null;
      if (prefs && typeof prefs === 'object' && prefs[src]) return String(prefs[src]);
    } catch (_) {}
    try { return String((h && h.storage && h.storage.kvGet('lx_platform_quality_' + src)) || ''); } catch (_) {}
    return '';
  }
  function makeKey(args) {
    var t = args && args.track;
    var src = String((t && t.sourceId) || args.sourceId || '').toLowerCase();
    var q = String((args && args.quality) || '');
    var pref = '';
    try { pref = String((h && h.storage && h.storage.kvGet('preferredQuality')) || ''); } catch (_) {}
    var platPref = platformQuality(src);
    return hashKey(src + '|' + trackId(t) + '|' + q + '|' + pref + '|' + platPref);
  }
  function get(key) {
    var e = cache.get(key);
    if (!e) return null;
    if (e.exp <= Date.now()) { cache.delete(key); return null; }
    return e.v;
  }
  function put(key, value) {
    if (cache.has(key)) cache.delete(key);          // 重新插到末尾，实现 LRU
    while (cache.size >= MAX) {
      var first = cache.keys().next().value;
      if (first === undefined) break;
      cache.delete(first);
    }
    cache.set(key, { v: clean(value), exp: Date.now() + TTL });
  }
  function clear() { cache.clear(); log('缓存已清空（登录态/脚本/设置变更）'); }

  // 账号变动、脚本增删改、换源设置、音质设置变化 -> 清空，避免拿到失效链接或旧音质
  var rawInvoke = p.invokeAction;
  if (typeof rawInvoke === 'function' && !p.__sollinCacheInvoke) {
    p.invokeAction = function (args) {
      var res = rawInvoke.apply(p, arguments);
      var id = String((args && (args.actionId || args.id)) || '');
      var willClear = /login|logout|switchAccount|accountChanged|import|toggleScript|setAllScripts|deleteScript|removeScript|clearScripts|updateScript|setPreferredQuality|setQuality|setFallback|setPlatformQuality|setRoute/i.test(id);
      if (willClear) clear();
      if (res && typeof res.then === 'function') {
        return res.then(function (r) {
          if (r && (r.accountChanged || r.scriptsChanged || r.refreshView)) clear();
          return r;
        });
      }
      return res;
    };
    p.__sollinCacheInvoke = true;
  }

  var rawResolve = p.resolveStream.bind(p);
  p.resolveStream = function (args) {
    if (bypass(args)) return rawResolve(args);
    var t = args && args.track;
    if (!t || !t.sourceId) return rawResolve(args);
    var key = makeKey(args);
    var hit = get(key);
    if (hit) { log('命中缓存 ' + String(t.sourceId).toUpperCase() + ' 「' + String(t.title || '') + '」'); return Promise.resolve(clean(hit)); }
    var started = Date.now();
    return Promise.resolve(rawResolve(args)).then(function (r) {
      // 只缓存成功拿到可播放链接的结果；失败/限流/取消一律不缓存
      if (r && typeof r === 'object' && r.url && !r.__sollinRateLimited && !r.rateLimited) {
        put(key, r);
        log('已缓存 ' + String(t.sourceId).toUpperCase() + ' 「' + String(t.title || '') + '」(' + (Date.now() - started) + 'ms)');
      }
      return r;
    });
  };
  p.__sollinResolveCache = true;
})();

;/* V3-UI-PAGER: 长列表就地换页（与 platform-wy 同一实现，逐字节同源）。
   任何 block 的 items 超过 PAGE_SIZE 时自动切片，并在其后插入 chips_bar 翻页条
   （← 上一页 / 第 n / m 页 / 下一页 →）；翻页走内置动作 v3uiPage，直接从 pageCache
   重渲染同一页（page.id 带 _v3p<n> 后缀），不发网络请求、不压新页面栈——
   因此不需要为每一页新增返回按钮。作者业务代码零改动。 */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__v3UiPolish) return;
  var PAGE_SIZE = 30;
  var PAGE_ACTION = 'v3uiPage';
  var MAX_ENTRIES = 24;
  var pageCache = new Map();
  var pageSeq = 0;

  // 本插件不改写既有版式（网易云的「封面 3 列网格」只在音乐平台启用）
  function normalizeBlock(b) {
    return b;
  }
  function cloneBlock(b) {
    var c = {};
    for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) c[k] = b[k];
    return c;
  }
  function unitOf(b) {
    var t = String(b.type || '');
    if (t === 'media_list' || t === 'ranked_list') return ' 首';
    if (t === 'dial_grid') return ' 个';
    return ' 项';
  }
  function buildPager(key, cur, totalPages, total, unit, token) {
    var chips = [];
    if (cur > 1) chips.push({ id: key + '_prev', label: '← 上一页', selected: false, actionId: PAGE_ACTION, payload: { token: token, key: key, page: cur - 1 } });
    chips.push({ id: key + '_cur', label: '第 ' + cur + ' / ' + totalPages + ' 页（共 ' + total + unit + '）', selected: true, actionId: PAGE_ACTION, payload: { token: token, key: key, page: cur } });
    if (cur < totalPages) chips.push({ id: key + '_next', label: '下一页 →', selected: false, actionId: PAGE_ACTION, payload: { token: token, key: key, page: cur + 1 } });
    return { id: key + '_v3pager', type: 'chips_bar', chips: chips };
  }
  function renderPage(entry, token, target) {
    if (target && target.key) entry.pages[target.key] = Math.max(1, Number(target.page) || 1);
    var base = entry.base || {};
    var page = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) page[k] = base[k];
    var blocks = Array.isArray(base.blocks) ? base.blocks : [];
    var out = [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b || typeof b !== 'object') { out.push(b); continue; }
      var nb = normalizeBlock(cloneBlock(b));
      if (Array.isArray(nb.items) && nb.items.length > PAGE_SIZE) {
        var key = String(b.id || ('block' + i));
        var total = nb.items.length;
        var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        var cur = Math.min(Math.max(1, Number(entry.pages[key]) || 1), totalPages);
        entry.pages[key] = cur;
        var start = (cur - 1) * PAGE_SIZE;
        nb.items = nb.items.slice(start, start + PAGE_SIZE);
        out.push(nb);
        out.push(buildPager(key, cur, totalPages, total, unitOf(b), token));
      } else {
        out.push(nb);
      }
    }
    page.blocks = out;
    if (target) {
      page.id = String(page.id || 'page') + '_v3p' + (Number(target.page) || 1);
    }
    return page;
  }
  function decoratePage(page) {
    if (!page || !Array.isArray(page.blocks)) return page;
    var token = 'v3p' + (++pageSeq) + '_' + Date.now();
    var entry = { base: page, pages: {} };
    pageCache.set(token, entry);
    while (pageCache.size > MAX_ENTRIES) {
      var first = pageCache.keys().next().value;
      if (first === undefined) break;
      pageCache.delete(first);
    }
    return renderPage(entry, token, null);
  }
  function decorateHome(sections) {
    if (!Array.isArray(sections)) return sections;
    var out = [];
    for (var i = 0; i < sections.length; i++) {
      var b = sections[i];
      out.push(b && typeof b === 'object' ? normalizeBlock(cloneBlock(b)) : b);
    }
    return out;
  }

  if (typeof p.getHomeSections === 'function' && !p.__v3PolishHome) {
    var rawHome = p.getHomeSections.bind(p);
    p.getHomeSections = async function () {
      return decorateHome(await rawHome.apply(p, arguments));
    };
    p.__v3PolishHome = true;
  }
  if (typeof p.getLibraryPage === 'function' && !p.__v3PolishLib) {
    var rawLib = p.getLibraryPage.bind(p);
    p.getLibraryPage = async function (args) {
      return decoratePage(await rawLib(args));
    };
    p.__v3PolishLib = true;
  }
  if (typeof p.invokeAction === 'function' && !p.__v3PolishAct) {
    var rawAct = p.invokeAction.bind(p);
    p.invokeAction = async function (args) {
      if (args && args.actionId === PAGE_ACTION) {
        var pl = args.payload || {};
        var token = String(pl.token || '');
        var entry = pageCache.get(token);
        if (!entry) return { toast: '列表已刷新，请重新打开页面' };
        return { page: renderPage(entry, token, { key: String(pl.key || ''), page: Number(pl.page) || 1 }) };
      }
      var result = await rawAct(args);
      if (result && result.page) result.page = decoratePage(result.page);
      return result;
    };
    p.__v3PolishAct = true;
  }
  p.__v3UiPolish = true;
})();

// NAV-FLAT（通用版）：页面栈收敛 + 稳定 page.id
// 追加到插件 main.js 末尾，业务代码零改动。
// 1) invokeAction 返回 {page} 时统一补 replacePage: true（不覆盖显式值）——
//    宿主不再累积页面栈，点小标题/切 tab/换页就地替换当前页（与酷我一致）。
//    插件自带的页内返回条 / navigationStack / podGoBack 不受影响，仍可逐级返回。
// 2) 稳定 page.id / currentPath：去掉尾部 10~13 位 Date.now 时间戳，
//    使同一页面刷新/换页/重进时宿主按 id 复用当前页。
// 3) getLibraryPage 返回页同样做 id 稳定化。
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__navFlat) return;

  function stabilize(page) {
    if (!page || typeof page !== 'object') return page;
    if (typeof page.id === 'string') page.id = page.id.replace(/_\d{10,13}$/, '');
    if (typeof page.currentPath === 'string') {
      page.currentPath = page.currentPath.replace(/\/\d{10,13}$/, '');
    }
    return page;
  }

  if (typeof p.getLibraryPage === 'function') {
    var rawLib = p.getLibraryPage.bind(p);
    p.getLibraryPage = async function () {
      return stabilize(await rawLib.apply(p, arguments));
    };
  }
  if (typeof p.invokeAction === 'function') {
    var rawAct = p.invokeAction.bind(p);
    p.invokeAction = async function () {
      var res = await rawAct.apply(p, arguments);
      if (res && res.page) {
        stabilize(res.page);
        if (res.replacePage === undefined) res.replacePage = true;
      }
      return res;
    };
  }
  p.__navFlat = true;
})();
