(function() {
  const EAPI_KEY = 'e82ckenh8dichen8';
  const WEAPI_IV = '0102030405060708';
  const WEAPI_PRESET_KEY = '0CoJUm6Qyw8W8jud';
  const LINUXAPI_KEY = 'rFgB&h#%2?^eDg:Q';
  const BASE62 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const WEAPI_PUBLIC_KEY =
    '-----BEGIN PUBLIC KEY-----\n' +
    'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDgtQn2JZ34ZC28NWYpAUd98iZ37BUrX/aKzmFbt7clFSs6sXqHauqKWqdtLkF2KexO40H1YTX8z2lSgBBOAxLsvaklV8k4cBFK9snQXE9/DDaFt6Rr7iVZMldczhC0JNgTz+SHXT6CBHuX3e9SdB1Ua44oncaTWz7OBGLbCiK45wIDAQAB\n' +
    '-----END PUBLIC KEY-----';

  const ACCOUNT_SECRET_KEY = 'account_cred';
  const LEGACY_COOKIE_KEY = 'cookie';
  const DESKTOP_UA =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  const MOBILE_UA =
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

  const YIDUN_TOUCH_PATCH =
    '(function(){if(window.__extNeteaseLoginTouchPatch)return true;window.__extNeteaseLoginTouchPatch=true;' +
    'var orig=EventTarget.prototype.addEventListener;' +
    'EventTarget.prototype.addEventListener=function(type,listener,options){' +
    'var cap=options===true||!!(options&&options.capture);' +
    'if(type==="touchmove"&&cap&&(this===document||this===document.body)&&typeof listener==="function"){' +
    'var wrapped=function(ev){var y=document.querySelector(".yidun");if(y&&!y.contains(ev.target))return;return listener.call(this,ev);};' +
    'return orig.call(this,type,wrapped,options);}return orig.call(this,type,listener,options);};' +
    'var sx=0,sy=0;document.addEventListener("touchstart",function(e){if(!e.touches||e.touches.length!==1)return;sx=e.touches[0].clientX;sy=e.touches[0].clientY;},true);' +
    'document.addEventListener("touchend",function(e){if(!e.changedTouches||e.changedTouches.length!==1)return;var t=e.changedTouches[0];' +
    'if(Math.abs(t.clientX-sx)>8||Math.abs(t.clientY-sy)>8)return;var target=e.target;if(!target||!target.closest)return;' +
    'if(target.closest("a[href*=\\"official-terms\\"]"))return;var c=target.closest("span,label");if(!c)return;var p=c.parentElement;' +
    'if(!p||!p.textContent||p.textContent.indexOf("同意")===-1||!p.querySelector("a[href*=\\"official-terms\\"]"))return;' +
    'e.preventDefault();e.stopPropagation();c.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true,view:window}));},true);return true;})();';

  const LOGIN_METHODS = [
    { id: 'qr', label: '扫码登录', kind: 'qr', subtitle: '使用网易云音乐 App 扫码授权' },
    { id: 'web', label: '网页登录', kind: 'web', subtitle: '通过官方移动端网页完成登录' },
    { id: 'cookie', label: '粘贴 Cookie', kind: 'cookie', subtitle: '导入 MUSIC_U 或完整 Cookie' }
  ];

  const COOKIE_ATTRS = {
    path: true,
    domain: true,
    expires: true,
    'max-age': true,
    httponly: true,
    secure: true,
    samesite: true,
    priority: true,
    version: true
  };

  const SORT_LIST = [
    { id: 'hot', name: '最热' },
    { id: 'new', name: '最新' }
  ];

  const BOARDS = [
    { id: '19723756', name: '飙升榜' },
    { id: '3778678', name: '热歌榜' },
    { id: '3779629', name: '新歌榜' },
    { id: '2884035', name: '原创榜' },
    { id: '991319590', name: '说唱榜' },
    { id: '71384707', name: '古典榜' },
    { id: '1978921795', name: '电音榜' },
    { id: '5453912201', name: '黑胶VIP爱听榜' },
    { id: '71385702', name: 'ACG榜' },
    { id: '745956260', name: '韩语榜' },
    { id: '10520166', name: '国电榜' },
    { id: '180106', name: 'UK排行榜周榜' },
    { id: '60198', name: '美国Billboard榜' },
    { id: '3812895', name: 'Beatport电音榜' },
    { id: '21845217', name: 'KTV唛榜' },
    { id: '60131', name: '日本Oricon榜' },
    { id: '2809513713', name: '欧美热歌榜' },
    { id: '2809577409', name: '欧美新歌榜' },
    { id: '5059644681', name: '日语榜' },
    { id: '5059633707', name: '摇滚榜' },
    { id: '5059642708', name: '国风榜' },
    { id: '5059661515', name: '民谣榜' },
    { id: '6723173524', name: '网络热歌榜' },
    { id: '6886768100', name: '中文DJ榜' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '华语', name: '华语' },
    { id: '流行', name: '流行' },
    { id: '摇滚', name: '摇滚' },
    { id: '民谣', name: '民谣' },
    { id: '电子', name: '电子' },
    { id: '轻音乐', name: '轻音乐' },
    { id: '说唱', name: '说唱' },
    { id: '古风', name: '古风' },
    { id: '欧美', name: '欧美' },
    { id: '日语', name: '日语' },
    { id: '韩语', name: '韩语' },
    { id: 'ACG', name: 'ACG' }
  ];

  const TRACK_PAGE_SIZE = 300;
  const SONG_DETAIL_CHUNK = 200;
  const PRIVATE_RADAR_FALLBACK_ID = '3136952023';

  const STYLIZED_CATEGORIES = [
    {
      id: 1000,
      name: '曲风',
      tags: [
        { name: '华语流行', id: 10001 },
        { name: '欧美流行', id: 10002 },
        { name: '电音', id: 10004 },
        { name: '嘻哈/说唱', id: 10005 },
        { name: '爵士', id: 10008 },
        { name: '古典', id: 10009 },
        { name: '民谣', id: 10010 },
        { name: 'R&B', id: 10013 },
        { name: '二次元', id: 10015 },
        { name: '国风', id: 10016 },
        { name: '轻音乐', id: 10017 },
        { name: '日系流行', id: 10020 },
        { name: '摇滚', id: 10021 }
      ]
    },
    {
      id: 2000,
      name: '语种',
      tags: [
        { name: '华语', id: 20001 },
        { name: '英语', id: 20002 },
        { name: '日语', id: 20003 },
        { name: '韩语', id: 20004 },
        { name: '粤语', id: 20005 },
        { name: '纯音乐', id: 20006 }
      ]
    },
    {
      id: 3000,
      name: '情感',
      tags: [
        { name: '伤感', id: 30001 },
        { name: '放松', id: 30002 },
        { name: '欢快', id: 30004 },
        { name: '浪漫', id: 30005 },
        { name: '抒情', id: 30008 },
        { name: '治愈', id: 30011 }
      ]
    },
    {
      id: 5000,
      name: '场景',
      tags: [
        { name: '学习', id: 50001 },
        { name: '助眠', id: 50002 },
        { name: '运动', id: 50003 },
        { name: '咖啡厅', id: 50005 },
        { name: '微醺', id: 50007 }
      ]
    }
  ];

  // 统一网络层：所有 host.net.request 都走这里，缺省 15s 超时兜底，
  // 慢网/接口挂起时快速失败走既有 catch 分支，不再无限挂起。
  function netReq(opts) {
    const o = opts || {};
    if (o.timeoutMs == null) o.timeoutMs = 15000;
    const method = String(o.method || 'GET').toUpperCase();
    if (method !== 'GET') return host.net.request(o);
    // 合并同一时刻完全相同的只读请求；不缓存响应，结束后立即释放。
    const key = JSON.stringify([o.url || '', o.headers || {}, o.timeoutMs]);
    if (netReq._inflight[key]) return netReq._inflight[key];
    let request;
    try { request = Promise.resolve(host.net.request(o)); }
    catch (error) { return Promise.reject(error); }
    netReq._inflight[key] = request;
    request.then(
      function () { if (netReq._inflight[key] === request) delete netReq._inflight[key]; },
      function () { if (netReq._inflight[key] === request) delete netReq._inflight[key]; }
    );
    return request;
  }
  netReq._inflight = Object.create(null);

  let cachedTags = null;
  const cachedPlaylistMeta = {};
  const cachedPlaylistPages = {};
  const cachedSquares = {};
  let cachedMine = null;
  let cachedDailyTracks = null;
  let cachedFmTracks = null;
  let cachedRecommendPlaylists = null;
  let cachedRadarPlaylists = null;
  let cachedNewSongs = null;
  let cachedRecentSongs = null;
  let cachedRecentPlaylists = null;
  const cachedRecordSongs = {};
  let cachedCloudSongs = null;
  let cachedSubArtists = null;
  let cachedSubAlbums = null;
  const cachedArtistSongs = {};
  const cachedAlbumDetail = {};
  let cachedStylized = { categoryId: 1000, tagId: 10001, tracks: [] };
  let heartbeatSession = null;
  const qrSessions = {};
  let squareState = { sortId: 'hot', tagId: '', page: 1 };
  let lastPlaylistOrigin = 'recommend';

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function maskId(val) {
    const s = String(val || '').trim();
    if (!s) return null;
    if (s.length <= 4) return 'UID ' + s;
    return 'UID ' + s.slice(0, 3) + '***' + s.slice(-2);
  }

  function normalizeCover(raw, size) {
    if (!raw) return null;
    let url = String(raw).trim();
    if (!url) return null;
    if (url.startsWith('//')) url = 'https:' + url;
    else url = url.replace(/^http:\/\//i, 'https://');
    const base = url.split('?')[0];
    if (/music\.126\.net\//i.test(base)) {
      const sz = size || 400;
      return base + '?param=' + sz + 'y' + sz;
    }
    return url;
  }

  function formatPlayCount(num) {
    const n = Number(num) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return n > 0 ? String(n) : '';
  }

  // ---------------------------------------------------------------------------
  // Cookie & Credential Helpers
  // ---------------------------------------------------------------------------

  function parseCookieString(raw) {
    const map = {};
    const str = String(raw || '').trim();
    if (!str) return map;
    if (str.indexOf('=') === -1 && str.indexOf(';') === -1 && str.length >= 24) {
      map.MUSIC_U = str;
      return map;
    }
    for (const part of str.split(/;\s*|\r?\n/)) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (!k || COOKIE_ATTRS[k.toLowerCase()]) continue;
      if (v) map[k] = v;
    }
    return map;
  }

  function applySetCookies(map, setCookies) {
    if (!Array.isArray(setCookies)) return false;
    let changed = false;
    for (const line of setCookies) {
      const firstSeg = String(line || '').split(';')[0];
      const idx = firstSeg.indexOf('=');
      if (idx <= 0) continue;
      const k = firstSeg.slice(0, idx).trim();
      const v = firstSeg.slice(idx + 1).trim();
      if (!k || COOKIE_ATTRS[k.toLowerCase()]) continue;
      if (v && map[k] !== v) {
        map[k] = v;
        changed = true;
      }
    }
    return changed;
  }

  function serializeCookieMap(map) {
    const parts = [];
    for (const k of Object.keys(map)) {
      if (map[k] != null && String(map[k]).length > 0) {
        parts.push(k + '=' + map[k]);
      }
    }
    return parts.join('; ');
  }

  function buildNormalizedCredential(rawInput, extras) {
    const map = Object.assign({}, parseCookieString(rawInput));
    if (extras && extras.cookies && typeof extras.cookies === 'object') {
      for (const k of Object.keys(extras.cookies)) {
        const v = String(extras.cookies[k] || '').trim();
        if (k && v && !COOKIE_ATTRS[k.toLowerCase()]) map[k] = v;
      }
    }
    if (extras && Array.isArray(extras.setCookies)) {
      applySetCookies(map, extras.setCookies);
    }
    const musicU = String(map.MUSIC_U || '').trim();
    if (!musicU) return null;
    if (!map.os) map.os = 'pc';
    if (!map.appver) map.appver = '8.9.70';
    const deviceId =
      (extras && extras.deviceId) ||
      'app_' + host.utils.crypto.sha256(musicU).slice(0, 32);
    const cookie = serializeCookieMap(map);
    const ts = nowSec();
    return {
      cookie,
      musicU,
      csrf: String(map.__csrf || ''),
      deviceId,
      uid: (extras && extras.uid) || null,
      nickname: (extras && extras.nickname) || null,
      avatarUrl: (extras && extras.avatarUrl) || null,
      status: (extras && extras.status) || 'degraded',
      lastCheckedAt: (extras && extras.lastCheckedAt) || ts,
      lastVerifiedAt: (extras && extras.lastVerifiedAt) || null,
      failReason: (extras && extras.failReason) || null
    };
  }

  async function loadAccountWithRev() {
    try {
      const entry = await host.storage.secretGetWithRev(ACCOUNT_SECRET_KEY);
      if (entry && entry.value) {
        const parsed = JSON.parse(entry.value);
        if (parsed && parsed.cookie) {
          return { cred: parsed, revision: entry.revision || '' };
        }
      }
    } catch (_) {}

    // Fallback to legacy 'cookie' secret key from settings schema
    try {
      const legacy = await host.storage.secretGet(LEGACY_COOKIE_KEY);
      if (legacy && String(legacy).trim()) {
        const normalized = buildNormalizedCredential(legacy);
        if (normalized) {
          await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(normalized));
          const entry = await host.storage.secretGetWithRev(ACCOUNT_SECRET_KEY);
          return { cred: normalized, revision: (entry && entry.revision) || '' };
        }
      }
    } catch (_) {}

    return { cred: null, revision: '' };
  }

  async function saveAccountCredential(cred) {
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
    try {
      await host.storage.secretSet(LEGACY_COOKIE_KEY, cred.cookie);
    } catch (_) {}
    clearPersonalCaches();
  }

  function clearPersonalCaches() {
    cachedMine = null;
    cachedDailyTracks = null;
    cachedFmTracks = null;
    cachedRecommendPlaylists = null;
    cachedRadarPlaylists = null;
    cachedNewSongs = null;
    cachedRecentSongs = null;
    cachedRecentPlaylists = null;
    for (const k of Object.keys(cachedRecordSongs)) delete cachedRecordSongs[k];
    cachedCloudSongs = null;
    cachedSubArtists = null;
    cachedSubAlbums = null;
    heartbeatSession = null;
    for (const k of Object.keys(cachedPlaylistMeta)) delete cachedPlaylistMeta[k];
    for (const k of Object.keys(cachedPlaylistPages)) delete cachedPlaylistPages[k];
  }

  function buildSummary(cred, revision) {
    if (!cred || !cred.musicU) {
      return {
        loggedIn: false,
        status: 'loggedOut',
        description: '登录网易云账号后可查看个人歌单、我喜欢的音乐与每日推荐',
        supportsRenewal: false,
        canRenew: false,
        renewBeforeHours: 24,
        revision: revision || '',
        loginMethods: LOGIN_METHODS
      };
    }
    const details = {};
    if (cred.uid) details['账号 UID'] = maskId(cred.uid) || String(cred.uid);
    if (cred.failReason) details['状态说明'] = cred.failReason;
    details['登录态维护'] = '自动健康检查（网易云不提供静默续期）';
    return {
      loggedIn: true,
      status: cred.status || 'degraded',
      accountIdMasked: cred.uid ? maskId(cred.uid) : ('MUSIC_U ' + cred.musicU.slice(0, 6) + '…'),
      nickname: cred.nickname || '网易云用户',
      avatarUrl: cred.avatarUrl || null,
      description: cred.failReason || (cred.status === 'healthy' ? '登录态正常，可访问私人歌单与日推' : '已保存登录凭证'),
      details,
      supportsRenewal: false,
      canRenew: false,
      expiresAt: null,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      lastRenewedAt: null,
      renewBeforeHours: 24,
      revision: revision || '',
      loginMethods: LOGIN_METHODS
    };
  }

  // ---------------------------------------------------------------------------
  // Crypto & HTTP Helpers
  // ---------------------------------------------------------------------------

  function eapiParams(url, obj) {
    const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
    const msg = 'nobody' + url + 'use' + text + 'md5forencrypt';
    const digest = host.utils.crypto.md5(msg);
    const data = url + '-36cd479b6b5-' + text + '-36cd479b6b5-' + digest;
    const encrypted = host.utils.crypto.aesEncrypt(data, 'aes-128-ecb', EAPI_KEY, null);
    return { params: host.utils.buffer.bufToString(encrypted, 'hex').toUpperCase() };
  }

  function weapiParams(obj) {
    const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
    const rand = host.utils.crypto.randomBytes(16);
    const secretKey = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      secretKey[i] = BASE62.charCodeAt(rand[i] % 62);
    }
    const firstEnc = host.utils.crypto.aesEncrypt(text, 'aes-128-cbc', WEAPI_PRESET_KEY, WEAPI_IV);
    const firstB64 = host.utils.buffer.bufToString(firstEnc, 'base64');
    const secondEnc = host.utils.crypto.aesEncrypt(firstB64, 'aes-128-cbc', secretKey, WEAPI_IV);
    const params = host.utils.buffer.bufToString(secondEnc, 'base64');
    const revKey = new Uint8Array(16);
    for (let i = 0; i < 16; i++) revKey[i] = secretKey[15 - i];
    const encSecBytes = host.utils.crypto.rsaEncrypt(revKey, WEAPI_PUBLIC_KEY, 'left_zero');
    const encSecKey = host.utils.buffer.bufToString(encSecBytes, 'hex');
    return { params, encSecKey };
  }

  function linuxapiParams(obj) {
    const text = JSON.stringify(obj);
    const encrypted = host.utils.crypto.aesEncrypt(text, 'aes-128-ecb', LINUXAPI_KEY, null);
    return { eparams: host.utils.buffer.bufToString(encrypted, 'hex').toUpperCase() };
  }

  async function buildHeaders(cookieOverride) {
    const headers = {
      'User-Agent': DESKTOP_UA,
      Origin: 'https://music.163.com',
      Referer: 'https://music.163.com/'
    };
    if (cookieOverride !== undefined) {
      if (cookieOverride) headers.Cookie = cookieOverride;
      return headers;
    }
    const { cred } = await loadAccountWithRev();
    if (cred && cred.cookie) {
      headers.Cookie = cred.cookie;
    }
    return headers;
  }

  async function eapiPost(endpoint, apiPath, payload) {
    const headers = await buildHeaders();
    const resp = await netReq({
      url: endpoint,
      method: 'POST',
      headers,
      form: eapiParams(apiPath, payload)
    });
    return resp.body;
  }

  async function weapiRequest(url, payload, opts) {
    const cookieOverride = opts && Object.prototype.hasOwnProperty.call(opts, 'cookie')
      ? opts.cookie
      : undefined;
    const headers = await buildHeaders(cookieOverride);
    const resp = await netReq({
      url,
      method: 'POST',
      headers,
      form: weapiParams(payload || {})
    });
    return resp;
  }

  async function weapiPost(url, payload, opts) {
    const resp = await weapiRequest(url, payload, opts);
    return resp.body;
  }

  // ---------------------------------------------------------------------------
  // Account Verification (matching V2 neteaseHealthUpdate)
  // ---------------------------------------------------------------------------

  function evaluateHealthResponse(body, seconds) {
    if (!body || typeof body !== 'object') {
      return {
        outcome: 'failed',
        status: 'degraded',
        failReason: '响应格式异常，未判定登录失效',
        message: '响应格式异常，原登录信息已保留'
      };
    }
    const code = Number(body.code);
    const acct = body.account;
    const profile = body.profile;
    const acctUid = acct && typeof acct === 'object' ? Number(acct.id) : 0;
    const profUid = profile && typeof profile === 'object' ? Number(profile.userId) : 0;
    const uid = profUid > 0 ? profUid : (acctUid > 0 ? acctUid : 0);

    if (code === 200 && uid > 0) {
      return {
        outcome: 'success',
        status: 'healthy',
        uid: String(uid),
        nickname: (profile && profile.nickname) ? String(profile.nickname) : null,
        avatarUrl: normalizeCover(profile && profile.avatarUrl, 300),
        lastVerifiedAt: seconds,
        failReason: null,
        message: '网易云登录态正常'
      };
    }
    const explicitExpired =
      code === 301 ||
      (code === 200 && Object.prototype.hasOwnProperty.call(body, 'account') && !acct && !profile);
    if (explicitExpired) {
      return {
        outcome: 'needsLogin',
        status: 'expired',
        failReason: '网易云明确返回未登录，请重新登录',
        message: '网易云登录态已失效，请重新登录'
      };
    }
    return {
      outcome: 'failed',
      status: 'degraded',
      failReason: '账号校验未成功，未判定登录失效',
      message: '账号校验未成功，原登录信息已保留'
    };
  }

  async function verifyAndSaveCredential(rawCookie, extras) {
    const cred = buildNormalizedCredential(rawCookie, extras);
    if (!cred) {
      return { ok: false, message: '未检测到有效的 MUSIC_U 登录凭证' };
    }
    const ts = nowSec();
    try {
      const resp = await weapiRequest(
        'https://music.163.com/weapi/nuser/account/get',
        { csrf_token: cred.csrf || '' },
        { cookie: cred.cookie }
      );
      const mergedMap = parseCookieString(cred.cookie);
      if (applySetCookies(mergedMap, resp.setCookies)) {
        cred.cookie = serializeCookieMap(mergedMap);
        cred.musicU = mergedMap.MUSIC_U || cred.musicU;
        cred.csrf = mergedMap.__csrf || cred.csrf;
      }
      const verdict = evaluateHealthResponse(resp.body, ts);
      if (verdict.outcome === 'needsLogin') {
        return { ok: false, message: '该 Cookie 未处于有效登录状态，请重新获取' };
      }
      if (verdict.status === 'healthy') {
        cred.status = 'healthy';
        cred.uid = verdict.uid || cred.uid;
        cred.nickname = verdict.nickname || cred.nickname;
        cred.avatarUrl = verdict.avatarUrl || cred.avatarUrl;
        cred.lastVerifiedAt = ts;
        cred.lastCheckedAt = ts;
        cred.failReason = null;
      }
    } catch (_) {
      // Keep credential as degraded on transient network failure during import
      cred.status = 'degraded';
      cred.lastCheckedAt = ts;
    }
    await saveAccountCredential(cred);
    return { ok: true, cred };
  }

  // ---------------------------------------------------------------------------
  // Song & Catalog Helpers
  // ---------------------------------------------------------------------------

  function mapSong(item, privOverride) {
    const ar = (item.ar || item.artists || []).map(a => a.name).filter(Boolean).join('、') ||
      (item.pc && item.pc.ar) || '未知歌手';
    const al = item.al || item.album || {};
    const priv = privOverride || item.privilege || {};
    const types = [];
    const _types = {};
    if (priv.maxBrLevel === 'hires' || item.hr) {
      types.push({ type: 'flac24bit', size: '' });
      _types.flac24bit = { size: '' };
    }
    if ((priv.maxbr || 0) >= 999000 || item.sq) {
      types.push({ type: 'flac', size: '' });
      _types.flac = { size: '' };
    }
    if ((priv.maxbr || 0) >= 320000 || item.h) {
      types.push({ type: '320k', size: '' });
      _types['320k'] = { size: '' };
    }
    types.push({ type: '128k', size: '' });
    _types['128k'] = { size: '' };

    const coverUrl = normalizeCover(al.picUrl || item.picUrl, 500);
    const topQuality = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));
    return {
      id: 'wy:' + String(item.id),
      sourceId: 'wy',
      title: item.name || (item.pc && item.pc.sn) || '未知歌曲',
      artist: ar,
      album: al.name || (item.pc && item.pc.alb) || '',
      durationMs: Number(item.dt || item.duration || 0),
      coverUrl,
      quality: topQuality,
      pluginExtra: {
        songmid: String(item.id),
        albumId: al.id != null ? String(al.id) : '',
        types,
        _types
      }
    };
  }

  function convertYrcToLxLyric(yrc) {
    if (!yrc) return null;
    const out = [];
    for (const raw of String(yrc).split(/\r?\n/)) {
      const m = /^\[(\d+),(\d+)\](.*)$/.exec(raw.trim());
      if (!m) continue;
      const lineStart = parseInt(m[1], 10);
      const lineDur = parseInt(m[2], 10);
      const body = m[3].replace(/\((\d+),(\d+),\d+\)/g, (_, s, d) => {
        const off = Math.max(0, parseInt(s, 10) - lineStart);
        return '<' + off + ',' + d + ',0>';
      });
      out.push('[' + lineStart + ',' + lineDur + ']' + body);
    }
    return out.length ? out.join('\n') : null;
  }

  async function fetchSongsByIds(ids) {
    if (!ids || !ids.length) return [];
    const chunks = [];
    for (let i = 0; i < ids.length; i += SONG_DETAIL_CHUNK) {
      chunks.push(ids.slice(i, i + SONG_DETAIL_CHUNK));
    }
    const results = await Promise.all(
      chunks.map(async slice => {
        try {
          const body = await weapiPost('https://music.163.com/weapi/v3/song/detail', {
            c: '[' + slice.map(id => '{"id":' + id + '}').join(',') + ']',
            ids: '[' + slice.join(',') + ']'
          });
          const songs = (body && body.songs) || [];
          const privs = (body && body.privileges) || [];
          const privMap = {};
          for (const p of privs) {
            if (p && p.id != null) privMap[String(p.id)] = p;
          }
          return songs.map(s => mapSong(s, privMap[String(s.id)]));
        } catch (_) {
          return [];
        }
      })
    );
    const merged = [];
    for (const part of results) {
      for (const s of part) merged.push(s);
    }
    return merged;
  }

  async function fetchPlaylistMeta(playlistId, force) {
    const idStr = String(playlistId);
    if (!force && cachedPlaylistMeta[idStr]) return cachedPlaylistMeta[idStr];

    let body = null;
    try {
      const res = await weapiPost('https://music.163.com/weapi/v3/playlist/detail', {
        id: idStr,
        n: 1000,
        p: 1
      });
      if (res && res.code === 200 && res.playlist) body = res;
    } catch (_) {}

    if (!body) {
      try {
        const headers = await buildHeaders();
        const resp = await netReq({
          url: 'https://music.163.com/api/linux/forward',
          method: 'POST',
          headers,
          form: linuxapiParams({
            method: 'POST',
            url: 'https://music.163.com/api/v3/playlist/detail',
            params: { id: idStr, n: 1000, s: 8 }
          })
        });
        if (resp.body && resp.body.code === 200 && resp.body.playlist) {
          body = resp.body;
        }
      } catch (_) {}
    }

    if (!body) {
      const headers = await buildHeaders();
      const resp = await netReq({
        url: 'https://music.163.com/api/v6/playlist/detail?id=' + encodeURIComponent(idStr) + '&n=1000',
        method: 'GET',
        headers
      });
      if (resp.body && resp.body.playlist) body = resp.body;
    }

    const pl = (body && body.playlist) || {};
    const rawTracks = pl.tracks || [];
    const trackIds = (pl.trackIds || []).map(x => x && x.id).filter(Boolean);
    const privs = (body && body.privileges) || [];
    const privMap = {};
    for (const p of privs) {
      if (p && p.id != null) privMap[String(p.id)] = p;
    }

    const rawTrackMap = {};
    const fallbackTracks = [];
    for (const s of rawTracks) {
      if (!s || s.id == null) continue;
      const mapped = mapSong(s, privMap[String(s.id)]);
      rawTrackMap[String(s.id)] = mapped;
      fallbackTracks.push(mapped);
    }

    const total = trackIds.length || fallbackTracks.length || Number(pl.trackCount || 0);
    const meta = {
      info: {
        id: idStr,
        name: pl.name || '网易云歌单',
        coverUrl: normalizeCover(pl.coverImgUrl, 500),
        author: (pl.creator && pl.creator.nickname) || '',
        playCount: formatPlayCount(pl.playCount),
        desc: String(pl.description || '').replace(/\s+/g, ' ').trim(),
        total
      },
      trackIds,
      rawTrackMap,
      fallbackTracks
    };
    if (trackIds.length || fallbackTracks.length) {
      cachedPlaylistMeta[idStr] = meta;
    }
    return meta;
  }

  async function fetchPlaylistDetailPage(playlistId, page, customLimit, force) {
    const idStr = String(playlistId);
    const pg = Math.max(1, Number(page) || 1);
    const limit = customLimit || TRACK_PAGE_SIZE;
    const cacheKey = idStr + '|' + pg;
    if (!force && !customLimit && cachedPlaylistPages[cacheKey] && cachedPlaylistPages[cacheKey].tracks.length) {
      return cachedPlaylistPages[cacheKey];
    }

    const meta = await fetchPlaylistMeta(idStr, force);
    const start = (pg - 1) * limit;
    let tracks = [];
    let total = 0;

    if (meta.trackIds.length > 0) {
      total = meta.trackIds.length;
      const pageIds = meta.trackIds.slice(start, start + limit);
      const missingIds = pageIds.filter(id => !meta.rawTrackMap[String(id)]);
      if (missingIds.length > 0) {
        const fetched = await fetchSongsByIds(missingIds);
        for (const t of fetched) {
          const rawId = String((t.pluginExtra && t.pluginExtra.songmid) || t.id.replace(/^wy:/, ''));
          meta.rawTrackMap[rawId] = t;
        }
      }
      for (const id of pageIds) {
        const mapped = meta.rawTrackMap[String(id)];
        if (mapped) tracks.push(mapped);
      }
    } else {
      total = meta.fallbackTracks.length;
      tracks = meta.fallbackTracks.slice(start, start + limit);
    }

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const detail = {
      info: Object.assign({}, meta.info, { total: total || tracks.length }),
      tracks,
      total: total || tracks.length,
      page: pg,
      pageSize: limit,
      startOffset: start,
      totalPages
    };
    if (!customLimit && tracks.length) cachedPlaylistPages[cacheKey] = detail;
    return detail;
  }

  async function fetchBoardPage(boardId, page) {
    return fetchPlaylistDetailPage(String(boardId || '3778678'), page || 1);
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const [hotRes, catRes] = await Promise.all([
        weapiPost('https://music.163.com/weapi/playlist/hottags', {}).catch(() => null),
        weapiPost('https://music.163.com/weapi/playlist/catalogue', {}).catch(() => null)
      ]);
      if (hotRes && hotRes.code === 200 && Array.isArray(hotRes.tags) && hotRes.tags.length) {
        hotTag = hotRes.tags.map(t => ({
          id: (t.playlistTag && t.playlistTag.name) || t.name,
          name: (t.playlistTag && t.playlistTag.name) || t.name
        })).filter(t => t.id);
      }
      if (catRes && catRes.code === 200 && catRes.categories && Array.isArray(catRes.sub)) {
        const byCat = {};
        for (const item of catRes.sub) {
          const k = String(item.category);
          if (!byCat[k]) byCat[k] = [];
          byCat[k].push({ id: item.name, name: item.name });
        }
        groups = Object.keys(catRes.categories).map(k => ({
          name: catRes.categories[k],
          list: byCat[k] || []
        })).filter(g => g.list.length > 0);
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  async function fetchSongListSquare(sortId, tagId, page) {
    const sId = sortId || 'hot';
    const tId = tagId || '';
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = sId + '|' + tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const limit = 24;
    let body = null;
    try {
      const res = await weapiPost('https://music.163.com/weapi/playlist/list', {
        cat: tId || '全部',
        order: sId,
        limit,
        offset: limit * (pg - 1),
        total: true
      });
      if (res && res.code === 200 && Array.isArray(res.playlists)) body = res;
    } catch (_) {}

    if (!body) {
      const headers = await buildHeaders();
      const resp = await netReq({
        url: 'https://music.163.com/api/playlist/list?cat=' + encodeURIComponent(tId || '全部') +
          '&order=' + encodeURIComponent(sId) + '&limit=' + limit + '&offset=' + (limit * (pg - 1)) + '&total=true',
        method: 'GET',
        headers
      });
      if (resp.body && Array.isArray(resp.body.playlists)) body = resp.body;
    }

    const rawList = (body && body.playlists) || [];
    const list = rawList.map(item => ({
      id: String(item.id),
      name: item.name || '未命名歌单',
      author: (item.creator && item.creator.nickname) || '',
      playCount: formatPlayCount(item.playCount),
      coverUrl: normalizeCover(item.coverImgUrl, 500),
      total: Number(item.trackCount || 0)
    }));
    const result = {
      list,
      page: pg,
      hasMore: list.length >= limit || (body && Number(body.total || 0) > pg * limit)
    };
    if (list.length) cachedSquares[cacheKey] = result;
    return result;
  }

  // ---------------------------------------------------------------------------
  // Personal Library Fetchers (User Playlists, Daily Recommend, Personal FM)
  // ---------------------------------------------------------------------------

  async function ensureAccountProfile(cred) {
    if (!cred) return null;
    if (cred.uid) return cred;
    const resp = await weapiRequest(
      'https://music.163.com/weapi/nuser/account/get',
      { csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const verdict = evaluateHealthResponse(resp.body, nowSec());
    if (verdict.status === 'healthy' && verdict.uid) {
      cred.uid = verdict.uid;
      cred.nickname = verdict.nickname || cred.nickname;
      cred.avatarUrl = verdict.avatarUrl || cred.avatarUrl;
      cred.status = 'healthy';
      cred.lastVerifiedAt = nowSec();
      await saveAccountCredential(cred);
      return cred;
    }
    return cred;
  }

  async function fetchMineData(force) {
    if (!force && cachedMine) return cachedMine;
    const { cred: rawCred } = await loadAccountWithRev();
    if (!rawCred) return { loggedIn: false };
    const cred = await ensureAccountProfile(rawCred);
    if (!cred || !cred.uid) {
      return { loggedIn: true, cred, error: '无法读取账号信息，请检查登录态或重新登录', liked: null, created: [], collected: [] };
    }
    const body = await weapiPost(
      'https://music.163.com/weapi/user/playlist',
      {
        uid: Number(cred.uid),
        limit: 1000,
        offset: 0,
        includeVideo: true,
        csrf_token: cred.csrf || ''
      },
      { cookie: cred.cookie }
    );
    if (!body || body.code !== 200 || !Array.isArray(body.playlist)) {
      return { loggedIn: true, cred, error: '拉取个人歌单失败，请稍后重试', liked: null, created: [], collected: [] };
    }
    let liked = null;
    const created = [];
    const collected = [];
    for (const pl of body.playlist) {
      const mapped = {
        id: String(pl.id),
        name: pl.name || '未命名歌单',
        author: (pl.creator && pl.creator.nickname) || '',
        playCount: formatPlayCount(pl.playCount),
        coverUrl: normalizeCover(pl.coverImgUrl, 500),
        total: Number(pl.trackCount || 0),
        specialType: Number(pl.specialType || 0)
      };
      const creatorId = pl.creator && pl.creator.userId != null ? String(pl.creator.userId) : String(pl.userId || '');
      if (creatorId === String(cred.uid)) {
        if (!liked && (mapped.specialType === 5 || mapped.name.endsWith('喜欢的音乐'))) {
          liked = mapped;
        } else {
          created.push(mapped);
        }
      } else {
        collected.push(mapped);
      }
    }
    cachedMine = { loggedIn: true, cred, liked, created, collected };
    return cachedMine;
  }

  async function fetchDailyRecommendTracks(force) {
    if (!force && cachedDailyTracks && cachedDailyTracks.length) return cachedDailyTracks;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/v3/discovery/recommend/songs',
      { afresh: false, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const list = (body && body.data && body.data.dailySongs) || [];
    cachedDailyTracks = list.map(s => mapSong(s));
    return cachedDailyTracks;
  }

  async function fetchPersonalFmTracks() {
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/v1/radio/get',
      { csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const list = (body && Array.isArray(body.data) && body.data) || [];
    cachedFmTracks = list.map(s => mapSong(s));
    return cachedFmTracks;
  }

  function mapRecommendPlaylist(item) {
    if (!item || item.id == null) return null;
    const creator = item.creator && typeof item.creator === 'object' ? item.creator : {};
    return {
      id: String(item.id),
      name: String(item.name || '推荐歌单'),
      author: String(creator.nickname || item.copywriter || ''),
      playCount: formatPlayCount(item.playcount != null ? item.playcount : item.playCount),
      coverUrl: normalizeCover(item.picUrl || item.coverImgUrl, 500),
      total: Number(item.trackCount || 0),
      desc: String(item.copywriter || item.description || '')
    };
  }

  async function fetchRecommendPlaylists(force) {
    if (!force && cachedRecommendPlaylists && cachedRecommendPlaylists.length) {
      return cachedRecommendPlaylists;
    }
    const { cred } = await loadAccountWithRev();
    const out = [];
    const seen = new Set();
    function absorb(arr) {
      for (const raw of (arr || [])) {
        const mapped = raw && raw.id && raw.name && raw.coverUrl !== undefined && !raw.picUrl
          ? raw
          : mapRecommendPlaylist(raw);
        if (!mapped || !mapped.id || seen.has(mapped.id)) continue;
        seen.add(mapped.id);
        out.push(mapped);
      }
    }
    if (cred) {
      try {
        const body = await weapiPost(
          'https://music.163.com/weapi/v1/discovery/recommend/resource',
          { csrf_token: cred.csrf || '' },
          { cookie: cred.cookie }
        );
        if (body && body.code === 200 && Array.isArray(body.recommend)) {
          absorb(body.recommend);
        }
      } catch (_) {}
    }
    if (out.length < 10) {
      try {
        const body = await weapiPost(
          'https://music.163.com/weapi/personalized/playlist',
          { limit: 24, total: true, n: 24, offset: 0 },
          cred ? { cookie: cred.cookie } : undefined
        );
        if (body && Array.isArray(body.result)) {
          absorb(body.result);
        }
      } catch (_) {}
    }
    if (out.length) cachedRecommendPlaylists = out;
    return out;
  }

  async function fetchRadarPlaylists(force) {
    if (!force && cachedRadarPlaylists && cachedRadarPlaylists.length) {
      return cachedRadarPlaylists;
    }
    const { cred } = await loadAccountWithRev();
    const radars = [];
    const seen = new Set();
    if (cred) {
      try {
        const body = await weapiPost(
          'https://music.163.com/weapi/homepage/block/page',
          { refresh: Boolean(force), cursor: null, csrf_token: cred.csrf || '' },
          { cookie: cred.cookie }
        );
        const blocks = (body && body.data && Array.isArray(body.data.blocks)) ? body.data.blocks : [];
        for (const blk of blocks) {
          const code = String((blk && blk.blockCode) || '');
          const blkTitle = String((blk && blk.uiElement && blk.uiElement.subTitle && blk.uiElement.subTitle.title) || '');
          const isRadarBlock = code.indexOf('MGC_PLAYLIST') !== -1 || blkTitle.indexOf('雷达') !== -1;
          const creatives = (blk && Array.isArray(blk.creatives)) ? blk.creatives : [];
          for (const c of creatives) {
            const resources = (c && Array.isArray(c.resources)) ? c.resources : [];
            for (const res of resources) {
              const id = String((res && res.resourceId) || '');
              const ui = (res && res.uiElement) || {};
              const name = String((ui.mainTitle && ui.mainTitle.title) || (res && res.name) || '');
              if (!id || seen.has(id)) continue;
              if (isRadarBlock || name.indexOf('雷达') !== -1) {
                seen.add(id);
                const ext = (res && res.resourceExtInfo) || {};
                radars.push({
                  id,
                  name: name || '私人雷达',
                  author: '网易云专属雷达',
                  playCount: formatPlayCount(ext.playCount),
                  coverUrl: normalizeCover(ui.image && ui.image.imageUrl, 500),
                  total: Number(ext.songCount || 0)
                });
              }
            }
          }
        }
      } catch (_) {}
    }
    const recPls = await fetchRecommendPlaylists(false).catch(() => []);
    for (const pl of recPls) {
      if (pl && pl.name && pl.name.indexOf('雷达') !== -1 && !seen.has(pl.id)) {
        seen.add(pl.id);
        radars.push(pl);
      }
    }
    if (!seen.has(PRIVATE_RADAR_FALLBACK_ID) && !radars.some(p => p.name.indexOf('私人雷达') !== -1)) {
      radars.unshift({
        id: PRIVATE_RADAR_FALLBACK_ID,
        name: '私人雷达',
        author: '网易云专属个性推荐',
        playCount: '',
        coverUrl: null,
        total: 0
      });
    }
    cachedRadarPlaylists = radars;
    return radars;
  }

  async function resolvePrivateRadarId(force) {
    const radars = await fetchRadarPlaylists(force);
    const exact = radars.find(p => p.name && p.name.indexOf('私人雷达') !== -1);
    return (exact && exact.id) || (radars[0] && radars[0].id) || PRIVATE_RADAR_FALLBACK_ID;
  }

  async function fetchPersonalizedNewSongs(force) {
    if (!force && cachedNewSongs && cachedNewSongs.length) return cachedNewSongs;
    const body = await weapiPost('https://music.163.com/weapi/personalized/newsong', {
      type: 'recommend',
      limit: 20,
      areaId: 0
    });
    const raw = (body && Array.isArray(body.result)) ? body.result : [];
    cachedNewSongs = raw
      .map(item => mapSong((item && item.song) || item))
      .filter(Boolean);
    return cachedNewSongs;
  }

  async function fetchIntelligenceBatch(cred, playlistId, seedId, count) {
    const csrf = cred.csrf || '';
    const query = csrf ? ('?csrf_token=' + encodeURIComponent(csrf)) : '';
    const body = await weapiPost(
      'https://music.163.com/weapi/playmode/intelligence/list' + query,
      {
        songId: Number(seedId),
        type: 'fromPlayOne',
        playlistId: Number(playlistId),
        startMusicId: Number(seedId),
        count: String(count || 150),
        csrf_token: csrf
      },
      { cookie: cred.cookie }
    );
    if (!body || Number(body.code) !== 200) {
      throw new Error((body && (body.message || body.msg)) || '心动模式拉取失败');
    }
    const items = Array.isArray(body.data) ? body.data : (Array.isArray(body.list) ? body.list : []);
    const ids = [];
    const seenIds = new Set();
    const fallbacks = {};
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const songInfo = item.songInfo || item.song || null;
      const rawId = item.id != null ? item.id : (songInfo && songInfo.id);
      const idNum = Number(rawId);
      if (!idNum || isNaN(idNum) || idNum <= 0) continue;
      const idStr = String(idNum);
      if (seenIds.has(idStr)) continue;
      seenIds.add(idStr);
      ids.push(idNum);
      fallbacks[idStr] = mapSong(songInfo || item);
    }
    if (!ids.length) return [];
    const hydrated = await fetchSongsByIds(ids);
    const byId = {};
    for (const t of hydrated) {
      const sid = String((t.pluginExtra && t.pluginExtra.songmid) || t.id.replace(/^wy:/, ''));
      byId[sid] = t;
    }
    const out = [];
    const seenKeys = new Set();
    for (const idNum of ids) {
      const k = String(idNum);
      const track = byId[k] || fallbacks[k];
      if (track && !seenKeys.has(track.id)) {
        seenKeys.add(track.id);
        out.push(track);
      }
    }
    return out;
  }

  async function startHeartbeatFlow(currentTrackId) {
    const { cred: rawCred } = await loadAccountWithRev();
    if (!rawCred || !rawCred.musicU) {
      return { openAccountPanel: true, toast: '请先登录网易云账号后开启心动模式' };
    }
    const cred = await ensureAccountProfile(rawCred);
    if (!cred || !cred.uid) {
      return { toast: '网易云账号信息不可用，请重新登录' };
    }
    const mine = await fetchMineData(false);
    if (!mine || !mine.liked || !mine.liked.id) {
      return { toast: '未找到“我喜欢的音乐”歌单' };
    }
    const favPlaylistId = Number(mine.liked.id);
    const meta = await fetchPlaylistMeta(mine.liked.id, false);
    let likedIds = (meta && Array.isArray(meta.trackIds) ? meta.trackIds : [])
      .map(Number)
      .filter(n => n > 0 && !isNaN(n));
    if (!likedIds.length) {
      try {
        const likeBody = await weapiPost(
          'https://music.163.com/weapi/song/like/get',
          { uid: Number(cred.uid), csrf_token: cred.csrf || '' },
          { cookie: cred.cookie }
        );
        if (likeBody && Array.isArray(likeBody.ids)) {
          likedIds = likeBody.ids.map(Number).filter(n => n > 0 && !isNaN(n));
        }
      } catch (_) {}
    }
    if (!likedIds.length) {
      return { toast: '你的“我喜欢的音乐”还是空的，先红心几首歌吧' };
    }

    let seedId = 0;
    let usedCurrentSeed = false;
    if (currentTrackId && String(currentTrackId).startsWith('wy:')) {
      const curNum = Number(String(currentTrackId).slice(3));
      if (curNum > 0 && likedIds.indexOf(curNum) !== -1) {
        seedId = curNum;
        usedCurrentSeed = true;
      }
    }
    if (!seedId) {
      seedId = likedIds[Math.floor(Math.random() * likedIds.length)];
    }

    const recommendations = await fetchIntelligenceBatch(cred, favPlaylistId, seedId, 150);
    if (!recommendations.length) {
      return { toast: '网易云心动模式返回了空列表，请稍后再试' };
    }

    let seedTrack = (meta && meta.rawTrackMap && meta.rawTrackMap[String(seedId)]) || null;
    if (!seedTrack) {
      const fetchedSeed = await fetchSongsByIds([seedId]);
      seedTrack = fetchedSeed[0] || null;
    }

    const queue = [];
    const seen = new Set();
    if (seedTrack) {
      queue.push(seedTrack);
      seen.add(seedTrack.id);
    }
    for (const t of recommendations) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        queue.push(t);
      }
    }

    heartbeatSession = {
      playlistId: favPlaylistId,
      likedIds,
      lastSeedId: seedId,
      recentIds: queue.map(t => t.id)
    };

    return {
      playTracks: queue,
      startIndex: 0,
      toast: usedCurrentSeed ? '已从当前歌曲开启心动模式' : '已使用“我喜欢的音乐”开启心动模式',
      queueContinuation: {
        sessionId: 'wy_heartbeat_' + Date.now(),
        label: '网易云 · 心动模式',
        nextBatchActionId: 'nextHeartbeatBatch',
        payload: { playlistId: favPlaylistId }
      }
    };
  }

  async function nextHeartbeatBatchFlow() {
    const { cred } = await loadAccountWithRev();
    if (!cred || !cred.musicU) return { playTracks: [] };
    if (!heartbeatSession || !heartbeatSession.likedIds || !heartbeatSession.likedIds.length) {
      const started = await startHeartbeatFlow(null);
      return { playTracks: started.playTracks || [] };
    }
    const candidates = heartbeatSession.likedIds.filter(id => id !== heartbeatSession.lastSeedId);
    const pool = candidates.length ? candidates : heartbeatSession.likedIds;
    const nextSeedId = pool[Math.floor(Math.random() * pool.length)];
    heartbeatSession.lastSeedId = nextSeedId;
    const nextSongs = await fetchIntelligenceBatch(cred, heartbeatSession.playlistId, nextSeedId, 150);
    if (!nextSongs.length) return { playTracks: [] };
    const recentSet = new Set(heartbeatSession.recentIds || []);
    const fresh = nextSongs.filter(t => !recentSet.has(t.id));
    const batch = fresh.length ? fresh : nextSongs;
    heartbeatSession.recentIds = batch.map(t => t.id);
    return { playTracks: batch };
  }

  async function fetchRecentSongs(force) {
    if (!force && cachedRecentSongs && cachedRecentSongs.length) return cachedRecentSongs;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/play-record/song/list',
      { limit: 100, total: true, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const list = (body && body.data && Array.isArray(body.data.list))
      ? body.data.list
      : (Array.isArray(body && body.data) ? body.data : []);
    cachedRecentSongs = list
      .map(row => mapSong((row && (row.data || row.song)) || row))
      .filter(Boolean);
    return cachedRecentSongs;
  }

  async function fetchRecentPlaylists(force) {
    if (!force && cachedRecentPlaylists && cachedRecentPlaylists.length) return cachedRecentPlaylists;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/play-record/playlist/list',
      { limit: 60, total: true, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const list = (body && body.data && Array.isArray(body.data.list)) ? body.data.list : [];
    cachedRecentPlaylists = list
      .map(row => mapRecommendPlaylist((row && (row.data || row.playlist)) || row))
      .filter(Boolean);
    return cachedRecentPlaylists;
  }

  async function fetchRecordSongs(type, force) {
    const t = Number(type) === 1 ? 1 : 0;
    if (!force && cachedRecordSongs[t] && cachedRecordSongs[t].length) return cachedRecordSongs[t];
    const { cred: rawCred } = await loadAccountWithRev();
    if (!rawCred) return [];
    const cred = await ensureAccountProfile(rawCred);
    if (!cred || !cred.uid) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/v1/play/record',
      { uid: Number(cred.uid), type: t, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const key = t === 1 ? 'weekData' : 'allData';
    const rows = (body && Array.isArray(body[key])) ? body[key] : [];
    cachedRecordSongs[t] = rows
      .map(row => mapSong((row && row.song) || row))
      .filter(Boolean);
    return cachedRecordSongs[t];
  }

  async function fetchCloudDiskSongs(force) {
    if (!force && cachedCloudSongs && cachedCloudSongs.length) return cachedCloudSongs;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/v1/cloud/get',
      { limit: 100, offset: 0, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const rows = (body && Array.isArray(body.data)) ? body.data : [];
    cachedCloudSongs = rows
      .map(row => {
        const simple = (row && row.simpleSong) || row || {};
        const merged = Object.assign({}, simple, {
          id: (row && row.songId) || simple.id,
          name: simple.name || (row && row.songName) || '云盘歌曲'
        });
        return mapSong(merged);
      })
      .filter(Boolean);
    return cachedCloudSongs;
  }

  async function fetchSubArtists(force) {
    if (!force && cachedSubArtists && cachedSubArtists.length) return cachedSubArtists;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/artist/sublist',
      { limit: 100, offset: 0, total: true, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const rows = (body && Array.isArray(body.data)) ? body.data : [];
    cachedSubArtists = rows.map(a => ({
      id: String(a.id),
      name: String(a.name || '歌手'),
      subtitle: a.musicSize ? (a.musicSize + ' 首歌曲') : '网易云歌手',
      coverUrl: normalizeCover(a.picUrl || a.img1v1Url, 500)
    })).filter(a => a.id);
    return cachedSubArtists;
  }

  async function fetchArtistTopSongs(artistId) {
    const idStr = String(artistId);
    if (cachedArtistSongs[idStr] && cachedArtistSongs[idStr].length) return cachedArtistSongs[idStr];
    const headers = await buildHeaders();
    const resp = await netReq({
      url: 'https://music.163.com/api/artist/top/song?id=' + encodeURIComponent(idStr),
      method: 'GET',
      headers
    });
    const list = (resp.body && Array.isArray(resp.body.songs)) ? resp.body.songs : [];
    const tracks = list.map(s => mapSong(s));
    if (tracks.length) cachedArtistSongs[idStr] = tracks;
    return tracks;
  }

  async function fetchSubAlbums(force) {
    if (!force && cachedSubAlbums && cachedSubAlbums.length) return cachedSubAlbums;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const body = await weapiPost(
      'https://music.163.com/weapi/album/sublist',
      { limit: 100, offset: 0, total: true, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const rows = (body && Array.isArray(body.data)) ? body.data : [];
    cachedSubAlbums = rows.map(al => {
      const artists = Array.isArray(al.artists) ? al.artists.map(a => a.name).filter(Boolean).join('、') : '';
      return {
        id: String(al.id),
        name: String(al.name || '专辑'),
        subtitle: (artists ? artists + ' · ' : '') + (al.size ? al.size + '首' : ''),
        coverUrl: normalizeCover(al.picUrl, 500)
      };
    }).filter(a => a.id);
    return cachedSubAlbums;
  }

  async function fetchAlbumSongs(albumId) {
    const idStr = String(albumId);
    if (cachedAlbumDetail[idStr] && cachedAlbumDetail[idStr].tracks.length) return cachedAlbumDetail[idStr];
    const headers = await buildHeaders();
    const resp = await netReq({
      url: 'https://music.163.com/api/v1/album/' + encodeURIComponent(idStr),
      method: 'GET',
      headers
    });
    const al = (resp.body && resp.body.album) || {};
    const songs = (resp.body && Array.isArray(resp.body.songs)) ? resp.body.songs : [];
    const detail = {
      name: String(al.name || '专辑'),
      artist: (al.artist && al.artist.name) || '',
      coverUrl: normalizeCover(al.picUrl, 500),
      tracks: songs.map(s => mapSong(s))
    };
    if (detail.tracks.length) cachedAlbumDetail[idStr] = detail;
    return detail;
  }

  async function fetchArtistAlbums(artistId, limit) {
    const idStr = String(artistId || '');
    if (!idStr) return [];
    try {
      const body = await weapiPost(
        'https://music.163.com/weapi/artist/albums/' + encodeURIComponent(idStr),
        { limit: limit || 12, offset: 0, total: true }
      );
      const list = (body && Array.isArray(body.hotAlbums)) ? body.hotAlbums : [];
      return list.map(al => ({
        id: String(al.id),
        name: String(al.name || '未知专辑'),
        artist: (al.artist && al.artist.name) || '',
        coverUrl: normalizeCover(al.picUrl, 500),
        songCount: Number(al.size || 0) || 0,
        publishTime: al.publishTime || null
      })).filter(a => a.id);
    } catch (_) {
      return [];
    }
  }

  async function cloudSearch(q, typeNum, page, limit) {
    try {
      const body = await eapiPost(
        'https://interface.music.163.com/eapi/batch',
        '/api/cloudsearch/pc',
        {
          s: q,
          type: typeNum,
          limit,
          total: page === 1,
          offset: limit * (page - 1)
        }
      );
      if (body && body.code === 200 && body.result) return body.result;
    } catch (_) {}
    const headers = await buildHeaders();
    const fallback = await netReq({
      url: 'https://music.163.com/api/cloudsearch/pc',
      method: 'POST',
      headers,
      form: {
        s: q,
        type: String(typeNum),
        limit: String(limit),
        offset: String(limit * (page - 1))
      }
    });
    return (fallback.body && fallback.body.result) || {};
  }

  async function resolveWyMvUrl(mvId, preferredRes) {
    const idStr = String(mvId || '').trim();
    if (!idStr) throw new Error('MV ID 无效');
    const order = [Number(preferredRes) || 1080, 1080, 720, 480, 240];
    const tried = {};
    for (const r of order) {
      if (tried[r]) continue;
      tried[r] = true;
      try {
        const body = await weapiPost(
          'https://music.163.com/weapi/song/enhance/play/mv/url',
          { id: idStr, r }
        );
        if (body && body.code === 200 && body.data && body.data.url) {
          return {
            url: String(body.data.url).replace(/^http:\/\//i, 'https://'),
            resolution: Number(body.data.r || r) || r,
            availableResolutions: [1080, 720, 480, 240]
          };
        }
      } catch (_) {}
    }
    throw new Error('网易云 MV 暂无可用播放链接');
  }

  async function fetchStylizedSongs(categoryId, tagId) {
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const catId = Number(categoryId) || cachedStylized.categoryId || 1000;
    const tId = Number(tagId) || cachedStylized.tagId || 10001;
    try {
      await weapiPost(
        'https://music.163.com/weapi/homepage/daily/song/tag/save',
        {
          tags: JSON.stringify({ categoryId: catId, tagIds: [tId] }),
          csrf_token: cred.csrf || ''
        },
        { cookie: cred.cookie }
      );
    } catch (_) {}
    const body = await weapiPost(
      'https://music.163.com/weapi/homepage/category/daily/song/list',
      { csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    const list = (body && body.data && Array.isArray(body.data.dailySongs)) ? body.data.dailySongs : [];
    const tracks = list.map(s => mapSong(s));
    cachedStylized = { categoryId: catId, tagId: tId, tracks };
    return tracks;
  }

  // ---------------------------------------------------------------------------
  // SDUI Builders
  // ---------------------------------------------------------------------------

  function buildModeChips(mode) {
    return {
      id: 'wy_mode_chips',
      type: 'chips_bar',
      chips: [
        {
          id: 'mode_recommend',
          label: '为你推荐',
          selected: mode === 'recommend',
          actionId: 'openRecommend',
          payload: {}
        },
        {
          id: 'mode_square',
          label: '歌单广场',
          selected: mode === 'square',
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: 1 }
        },
        {
          id: 'mode_boards',
          label: '官方排行榜',
          selected: mode === 'boards',
          actionId: 'selectBoard',
          payload: { boardId: '3778678' }
        },
        {
          id: 'mode_mine',
          label: '我的歌单',
          selected: mode === 'mine',
          actionId: 'openMine',
          payload: {}
        }
      ]
    };
  }

  async function buildRecommendPage(force) {
    const { cred } = await loadAccountWithRev();
    const loggedIn = Boolean(cred && cred.musicU);
    const blocks = [buildModeChips('recommend')];

    if (!loggedIn) {
      const [recPlaylists, newSongs] = await Promise.all([
        fetchRecommendPlaylists(force).catch(() => []),
        fetchPersonalizedNewSongs(force).catch(() => [])
      ]);
      blocks.push({
        id: 'wy_rec_login_banner',
        type: 'grouped_cards',
        title: '登录解锁专属推荐',
        items: [
          {
            id: 'wy_rec_login_btn',
            title: '登录网易云音乐账号',
            subtitle: '解锁每日推荐、私人 FM、心动模式、私人雷达、每日推荐歌单、风格化推荐与个人曲库',
            actionId: 'openAccountPanel',
            payload: {},
            presentation: { badges: [{ text: '立即登录' }] }
          }
        ]
      });
      if (recPlaylists.length) {
        blocks.push({
          id: 'wy_pub_rec_pls',
          type: 'dial_grid',
          title: '推荐歌单',
          columns: 3,
          items: recPlaylists.slice(0, 12).map(pl => ({
            id: 'pl_' + pl.id,
            title: pl.name,
            subtitle: pl.author || (pl.total ? pl.total + '首' : ''),
            coverUrl: pl.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
            presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
          }))
        });
      }
      if (newSongs.length) {
        blocks.push({
          id: 'wy_pub_new_songs',
          type: 'media_list',
          title: '新歌速递（共 ' + newSongs.length + ' 首）',
          items: newSongs.slice(0, 10).map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
            coverUrl: t.coverUrl,
            actionId: 'playNewSongTrack',
            payload: { index: i },
            presentation: { badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] }
          }))
        });
      }
      return {
        id: 'wy_recommend_guest',
        title: '网易云音乐 · 为你推荐',
        subtitle: '登录后开启每日推荐、私人 FM、心动模式与私人雷达',
        headerActions: [
          { id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }
        ],
        blocks
      };
    }

    const [dailySongs, recPlaylists, radarPlaylists, newSongs] = await Promise.all([
      fetchDailyRecommendTracks(force).catch(() => []),
      fetchRecommendPlaylists(force).catch(() => []),
      fetchRadarPlaylists(force).catch(() => []),
      fetchPersonalizedNewSongs(force).catch(() => [])
    ]);

    const privateRadar = radarPlaylists.find(p => p.name && p.name.indexOf('私人雷达') !== -1) || radarPlaylists[0] || null;
    const radarCover = (privateRadar && privateRadar.coverUrl) || (dailySongs[0] && dailySongs[0].coverUrl) || null;

    blocks.push({
      id: 'wy_rec_radios',
      type: 'grouped_cards',
      title: '随心电台 · 点击即放',
      items: [
        {
          id: 'wy_radio_fm',
          title: '私人 FM',
          subtitle: '点击直接播放，放完自动加载下一批专属电台歌曲',
          coverUrl: (dailySongs[0] && dailySongs[0].coverUrl) || cred.avatarUrl || null,
          actionId: 'startPersonalFm',
          payload: {},
          presentation: {
            badges: [{ text: '点击即放 · 无限续播' }],
            trailingValue: 'play'
          }
        },
        {
          id: 'wy_radio_heartbeat',
          title: '心动模式',
          subtitle: '以「我喜欢的音乐」为种子智能漫游，自动加载下一批',
          coverUrl: (dailySongs[1] && dailySongs[1].coverUrl) || (dailySongs[0] && dailySongs[0].coverUrl) || null,
          actionId: 'startHeartbeatMode',
          payload: {},
          presentation: {
            badges: [{ text: '点击即放 · 无限续播' }],
            trailingValue: 'play'
          }
        },
        {
          id: 'wy_radio_radar',
          title: '私人雷达',
          subtitle: '根据你的听歌基因定制的每日雷达歌单',
          coverUrl: radarCover,
          actionId: 'openPrivateRadar',
          payload: { origin: 'recommend' },
          presentation: {
            badges: [{ text: '专属雷达' }]
          }
        }
      ]
    });

    blocks.push({
      id: 'wy_rec_entries',
      type: 'chips_bar',
      title: '专属功能入口',
      chips: [
        { id: 'ent_daily', label: '每日推荐' + (dailySongs.length ? ' (' + dailySongs.length + ')' : ''), selected: false, actionId: 'openDailySongs', payload: {} },
        { id: 'ent_radar', label: '私人雷达', selected: false, actionId: 'openPrivateRadar', payload: { origin: 'recommend' } },
        { id: 'ent_rec_pl', label: '每日推荐歌单', selected: false, actionId: 'openRecommendPlaylists', payload: {} },
        { id: 'ent_stylized', label: '风格化推荐', selected: false, actionId: 'openStylizedRecommend', payload: {} },
        { id: 'ent_recent', label: '最近播放', selected: false, actionId: 'openRecentSongs', payload: {} },
        { id: 'ent_record', label: '听歌排行', selected: false, actionId: 'openRecordSongs', payload: { type: 1 } },
        { id: 'ent_cloud', label: '我的云盘', selected: false, actionId: 'openCloudDisk', payload: {} },
        { id: 'ent_recent_pl', label: '最近歌单', selected: false, actionId: 'openRecentPlaylists', payload: {} },
        { id: 'ent_artists', label: '收藏歌手', selected: false, actionId: 'openSubArtists', payload: {} },
        { id: 'ent_albums', label: '收藏专辑', selected: false, actionId: 'openSubAlbums', payload: {} }
      ]
    });

    if (dailySongs.length) {
      blocks.push({
        id: 'wy_rec_daily_preview',
        type: 'media_list',
        title: '每日推荐歌曲（共 ' + dailySongs.length + ' 首）',
        items: dailySongs.slice(0, 8).map((t, i) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl,
          actionId: 'playDailyTrack',
          payload: { index: i },
          presentation: {
            badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
          }
        }))
      });
      if (dailySongs.length > 8) {
        blocks.push({
          id: 'wy_rec_daily_more',
          type: 'chips_bar',
          chips: [
            { id: 'daily_play_all', label: '▶ 播放全部日推 (' + dailySongs.length + '首)', selected: true, actionId: 'playDailyTrack', payload: { index: 0 } },
            { id: 'daily_view_all', label: '查看全部每日推荐 →', selected: false, actionId: 'openDailySongs', payload: {} }
          ]
        });
      }
    }

    if (radarPlaylists.length > 1) {
      blocks.push({
        id: 'wy_rec_radars_shelf',
        type: 'dial_grid',
        columns: 3,
        title: '你的专属雷达歌单',
        items: radarPlaylists.slice(0, 10).map(pl => ({
          id: 'radar_' + pl.id,
          title: pl.name,
          subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend', force: true },
          presentation: { badges: [{ text: '雷达' }] }
        }))
      });
    }

    if (recPlaylists.length) {
      blocks.push({
        id: 'wy_rec_playlists_grid',
        type: 'dial_grid',
        title: '每日推荐歌单（' + recPlaylists.length + '）',
        columns: 3,
        items: recPlaylists.slice(0, 12).map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author || (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
          presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
        }))
      });
    }

    if (newSongs.length) {
      blocks.push({
        id: 'wy_rec_newsongs_shelf',
        type: 'media_list',
        title: '新歌速递',
        items: newSongs.slice(0, 12).map((t, i) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist,
          coverUrl: t.coverUrl,
          actionId: 'playNewSongTrack',
          payload: { index: i },
          presentation: { badges: [{ text: '新歌' }] }
        }))
      });
    }

    return {
      id: 'wy_recommend_page',
      title: '网易云音乐 · 为你推荐',
      subtitle: (cred.nickname ? cred.nickname + ' 的专属推荐' : '已登录'),
      headerActions: [
        { id: 'startPersonalFm', label: '私人 FM', iconName: 'radio', isPrimary: true, payload: {} },
        { id: 'startHeartbeatMode', label: '心动模式', iconName: 'heart', payload: {} },
        { id: 'openRecommend', label: '刷新', iconName: 'refresh', payload: { force: true } }
      ],
      blocks
    };
  }

  function buildMinePage(mine) {
    const blocks = [buildModeChips('mine')];
    if (!mine || !mine.loggedIn) {
      blocks.push({
        id: 'wy_mine_login_prompt',
        type: 'empty_state',
        title: '登录网易云音乐账号',
        subtitle: '登录后可浏览我喜欢的音乐、自建歌单、收藏歌单、每日推荐、私人 FM、心动模式与私人雷达'
      });
      blocks.push({
        id: 'wy_mine_login_actions',
        type: 'chips_bar',
        title: '选择登录方式',
        chips: LOGIN_METHODS.map(m => ({
          id: 'login_' + m.id,
          label: m.label,
          selected: m.id === 'qr',
          actionId: 'startAccountLogin',
          payload: { method: m.id }
        }))
      });
      return {
        id: 'wy_mine_logged_out',
        title: '网易云音乐 · 我的歌单',
        subtitle: '未登录',
        headerActions: [
          { id: 'openAccountPanel', label: '账号管理', iconName: 'person', isPrimary: true }
        ],
        blocks
      };
    }

    const cred = mine.cred || {};
    blocks.push({
      id: 'wy_mine_hero',
      type: 'hero_banner',
      items: [
        {
          id: 'wy_account_card',
          title: cred.nickname || '网易云音乐用户',
          subtitle: (cred.uid ? maskId(cred.uid) + ' · ' : '') +
            '自建 ' + ((mine.created && mine.created.length) || 0) +
            ' · 收藏 ' + ((mine.collected && mine.collected.length) || 0),
          coverUrl: cred.avatarUrl || (mine.liked && mine.liked.coverUrl) || null,
          actionId: 'openAccountPanel',
          payload: {},
          presentation: {
            badges: [{ text: cred.status === 'healthy' ? '登录正常' : (cred.status === 'expired' ? '登录已失效' : '待校验') }]
          }
        }
      ]
    });

    const quickChips = [
      { id: 'wy_daily', label: '每日推荐', selected: false, actionId: 'openDailySongs', payload: {} },
      { id: 'wy_fm', label: '私人 FM (即放)', selected: false, actionId: 'startPersonalFm', payload: {} },
      { id: 'wy_heartbeat', label: '心动模式 (即放)', selected: false, actionId: 'startHeartbeatMode', payload: {} },
      { id: 'wy_radar', label: '私人雷达', selected: false, actionId: 'openPrivateRadar', payload: { origin: 'mine' } },
      { id: 'wy_rec_pl', label: '推荐歌单', selected: false, actionId: 'openRecommendPlaylists', payload: {} },
      { id: 'wy_recent', label: '最近播放', selected: false, actionId: 'openRecentSongs', payload: {} },
      { id: 'wy_record', label: '听歌排行', selected: false, actionId: 'openRecordSongs', payload: { type: 1 } },
      { id: 'wy_cloud', label: '我的云盘', selected: false, actionId: 'openCloudDisk', payload: {} },
      { id: 'wy_artists', label: '收藏歌手', selected: false, actionId: 'openSubArtists', payload: {} },
      { id: 'wy_albums', label: '收藏专辑', selected: false, actionId: 'openSubAlbums', payload: {} }
    ];
    if (mine.liked) {
      quickChips.unshift({
        id: 'wy_liked',
        label: '我喜欢的音乐 (' + mine.liked.total + ')',
        selected: true,
        actionId: 'openPlaylist',
        payload: { playlistId: mine.liked.id, origin: 'mine' }
      });
    }
    quickChips.push({
      id: 'wy_mine_refresh',
      label: '刷新歌单',
      selected: false,
      actionId: 'openMine',
      payload: { force: true }
    });
    blocks.push({
      id: 'wy_mine_quick',
      type: 'chips_bar',
      title: '快捷入口',
      chips: quickChips
    });

    if (mine.error) {
      blocks.push({
        id: 'wy_mine_error',
        type: 'empty_state',
        title: '个人歌单加载异常',
        subtitle: mine.error
      });
    }

    if (mine.created && mine.created.length) {
      blocks.push({
        id: 'wy_mine_created',
        type: 'dial_grid',
        title: '自建歌单（' + mine.created.length + '）',
        columns: 3,
        items: mine.created.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + '首' : '自建歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, origin: 'mine' },
          presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
        }))
      });
    }

    if (mine.collected && mine.collected.length) {
      blocks.push({
        id: 'wy_mine_collected',
        type: 'dial_grid',
        title: '收藏歌单（' + mine.collected.length + '）',
        columns: 3,
        items: mine.collected.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: (pl.author ? pl.author + ' · ' : '') + (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, origin: 'mine' },
          presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
        }))
      });
    }

    return {
      id: 'wy_mine_page',
      title: '网易云音乐 · 我的歌单',
      subtitle: cred.nickname || '已登录',
      headerActions: [
        { id: 'openAccountPanel', label: '账号管理', iconName: 'person' }
      ],
      blocks
    };
  }

  function buildTrackCollectionPage(id, title, subtitle, tracks, playActionId, opts) {
    const backActionId = (opts && opts.backActionId) || 'openRecommend';
    const backLabel = (opts && opts.backLabel) || '返回推荐';
    const extraBlocks = (opts && opts.extraBlocks) || [];
    const extraHeaderActions = (opts && opts.extraHeaderActions) || [];
    const playPayloadBase = (opts && opts.playPayloadBase) || {};
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: backActionId, label: backLabel, iconName: 'back', payload: {} },
        ...extraHeaderActions,
        ...(tracks.length
          ? [{
              id: playActionId,
              label: '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: Object.assign({}, playPayloadBase, { index: 0 })
            }]
          : [])
      ],
      blocks: [
        ...extraBlocks,
        tracks.length
          ? {
              id: id + '_tracks',
              type: 'media_list',
              title: title + '（共 ' + tracks.length + ' 首）',
              items: tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: playActionId,
                payload: Object.assign({}, playPayloadBase, { index: i }),
                presentation: {
                  badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
                }
              }))
            }
          : {
              id: id + '_empty',
              type: 'empty_state',
              title: '暂无曲目',
              subtitle: '请确认网易云登录态有效后重试'
            }
      ]
    };
  }

  function buildPlaylistCollectionPage(id, title, subtitle, playlists, origin) {
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} }
      ],
      blocks: [
        playlists.length
          ? {
              id: id + '_grid',
              type: 'dial_grid',
              title: title + '（共 ' + playlists.length + ' 个）',
              columns: 3,
              items: playlists.map(pl => ({
                id: 'pl_' + pl.id,
                title: pl.name,
                subtitle: pl.author || (pl.total ? pl.total + '首' : ''),
                coverUrl: pl.coverUrl,
                actionId: 'openPlaylist',
                payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: origin || 'recommend' },
                presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
              }))
            }
          : {
              id: id + '_empty',
              type: 'empty_state',
              title: '暂无歌单',
              subtitle: '请确认网易云登录态有效后重试'
            }
      ]
    };
  }

  function buildStylizedPage(categoryId, tagId, tracks) {
    const activeCat = STYLIZED_CATEGORIES.find(c => c.id === Number(categoryId)) || STYLIZED_CATEGORIES[0];
    const activeTag = activeCat.tags.find(t => t.id === Number(tagId)) || activeCat.tags[0];
    return buildTrackCollectionPage(
      'wy_stylized_' + activeCat.id + '_' + activeTag.id,
      '网易云 · 风格化推荐',
      activeCat.name + ' · ' + activeTag.name,
      tracks,
      'playStylizedTrack',
      {
        backActionId: 'openRecommend',
        backLabel: '返回推荐',
        extraBlocks: [
          {
            id: 'wy_stylized_cats',
            type: 'chips_bar',
            title: '推荐维度',
            chips: STYLIZED_CATEGORIES.map(c => ({
              id: 'scat_' + c.id,
              label: c.name,
              selected: c.id === activeCat.id,
              actionId: 'openStylizedRecommend',
              payload: { categoryId: c.id, tagId: c.tags[0].id }
            }))
          },
          {
            id: 'wy_stylized_tags',
            type: 'chips_bar',
            title: activeCat.name + '标签',
            chips: activeCat.tags.map(t => ({
              id: 'stag_' + t.id,
              label: t.name,
              selected: t.id === activeTag.id,
              actionId: 'openStylizedRecommend',
              payload: { categoryId: activeCat.id, tagId: t.id }
            }))
          }
        ]
      }
    );
  }

  function buildSquarePage(sortId, tagId, page, squareData, tagData, loadError) {
    squareState = { sortId: sortId || 'hot', tagId: tagId || '', page: page || 1 };
    const hotTags = (tagData && tagData.hotTag) || DEFAULT_HOT_TAGS;
    const tagChips = [
      {
        id: 'tag_all',
        label: '全部',
        selected: !squareState.tagId,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: '', page: 1 }
      }
    ];
    let hasActiveInHot = !squareState.tagId;
    for (const t of hotTags.slice(0, 12)) {
      if (t.id === squareState.tagId) hasActiveInHot = true;
      tagChips.push({
        id: 'tag_' + t.id,
        label: t.name,
        selected: t.id === squareState.tagId,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: t.id, page: 1 }
      });
    }
    if (!hasActiveInHot && squareState.tagId) {
      tagChips.splice(1, 0, {
        id: 'tag_cur_' + squareState.tagId,
        label: squareState.tagId,
        selected: true,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: 1 }
      });
    }
    if (tagData && tagData.groups && tagData.groups.length) {
      tagChips.push({
        id: 'tag_more',
        label: '全部分类 ▾',
        selected: false,
        actionId: 'openTags',
        payload: {}
      });
    }

    const blocks = [
      buildModeChips('square'),
      {
        id: 'wy_sort_chips',
        type: 'chips_bar',
        chips: SORT_LIST.map(s => ({
          id: 'sort_' + s.id,
          label: s.name,
          selected: s.id === squareState.sortId,
          actionId: 'openSquare',
          payload: { sortId: s.id, tagId: squareState.tagId, page: 1 }
        }))
      },
      {
        id: 'wy_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'wy_square_grid',
        type: 'dial_grid',
        title: (squareState.tagId || '全部') + ' · 歌单广场（第 ' + squareState.page + ' 页）',
        columns: 3,
        items: list.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author ? pl.author + (pl.total ? ' · ' + pl.total + '首' : '') : (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'square' },
          presentation: {
            badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : []
          }
        }))
      });
      const pagerChips = [];
      if (squareState.page > 1) {
        pagerChips.push({
          id: 'prev_page',
          label: '← 上一页',
          selected: false,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: squareState.page - 1 }
        });
      }
      pagerChips.push({
        id: 'cur_page',
        label: '第 ' + squareState.page + ' 页',
        selected: true,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: squareState.page }
      });
      if (squareData.hasMore) {
        pagerChips.push({
          id: 'next_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: squareState.page + 1 }
        });
      }
      blocks.push({ id: 'wy_pager', type: 'chips_bar', chips: pagerChips });
    } else if (loadError) {
      blocks.push({
        id: 'wy_square_load_error',
        type: 'empty_state',
        title: '歌单加载失败',
        subtitle: '接口请求未成功，可能是网络波动或平台暂时不可用。点击下方重试。'
      });
      blocks.push({
        id: 'wy_square_retry',
        type: 'chips_bar',
        chips: [{
          id: 'wy_square_retry_action',
          label: '重新加载',
          selected: false,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: squareState.page }
        }]
      });
    } else {
      blocks.push({
        id: 'wy_square_empty',
        type: 'empty_state',
        title: '这里暂时没有歌单',
        subtitle: '当前分类没有返回歌单，可以切换分类或稍后再看。'
      });
    }

    return {
      id: 'wy_square_' + squareState.sortId + '_' + (squareState.tagId || 'all') + '_' + squareState.page,
      title: '网易云音乐 · 歌单广场',
      subtitle: (squareState.tagId || '全部分类') + ' · ' + (squareState.sortId === 'new' ? '最新' : '最热'),
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [
      {
        id: 'wy_tags_hot',
        type: 'chips_bar',
        title: '热门分类',
        chips: [
          {
            id: 'all',
            label: '全部歌单',
            selected: !squareState.tagId,
            actionId: 'openSquare',
            payload: { sortId: squareState.sortId, tagId: '', page: 1 }
          }
        ].concat(((tagData && tagData.hotTag) || DEFAULT_HOT_TAGS).map(t => ({
          id: 'hot_' + t.id,
          label: t.name,
          selected: t.id === squareState.tagId,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: t.id, page: 1 }
        })))
      }
    ];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'wy_cat_' + g.name,
        type: 'chips_bar',
        title: g.name,
        chips: g.list.map(t => ({
          id: 'cat_' + t.id,
          label: t.name,
          selected: t.id === squareState.tagId,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: t.id, page: 1 }
        }))
      });
    }
    return {
      id: 'wy_tags_page',
      title: '网易云 · 全部歌单分类',
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: squareState.page }
        }
      ],
      blocks
    };
  }

  function buildTrackPagerBlock(blockId, actionId, basePayload, page, totalPages) {
    if (totalPages <= 1) return null;
    const chips = [];
    if (page > 1) {
      chips.push({
        id: 'prev_track_page',
        label: '← 上一页',
        selected: false,
        actionId,
        payload: Object.assign({}, basePayload, { page: page - 1 })
      });
    }
    chips.push({
      id: 'cur_track_page',
      label: '第 ' + page + ' / ' + totalPages + ' 页',
      selected: true,
      actionId,
      payload: Object.assign({}, basePayload, { page })
    });
    if (page < totalPages) {
      chips.push({
        id: 'next_track_page',
        label: '下一页 →',
        selected: false,
        actionId,
        payload: Object.assign({}, basePayload, { page: page + 1 })
      });
    }
    return { id: blockId, type: 'chips_bar', chips };
  }

  function buildPlaylistDetailPage(detail, origin) {
    const info = detail.info || {};
    const tracks = detail.tracks || [];
    const total = detail.total || info.total || tracks.length;
    const page = detail.page || 1;
    const totalPages = detail.totalPages || 1;
    const startOffset = detail.startOffset || 0;
    const resolvedOrigin = origin || lastPlaylistOrigin || 'recommend';
    const backAction = resolvedOrigin === 'mine'
      ? { id: 'openMine', label: '返回我的', iconName: 'back', payload: {} }
      : (resolvedOrigin === 'recommend'
          ? { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} }
          : {
              id: 'openSquare',
              label: '返回广场',
              iconName: 'back',
              payload: { sortId: squareState.sortId, tagId: squareState.tagId, page: squareState.page }
            });
    const metaParts = [];
    if (info.author) metaParts.push(info.author);
    if (info.playCount) metaParts.push(info.playCount + '播放');
    if (total) metaParts.push('共 ' + total + ' 首');

    const rangeLabel = totalPages > 1
      ? '歌曲列表（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 首）'
      : '歌曲列表（共 ' + tracks.length + ' 首）';

    const blocks = [
      {
        id: 'wy_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || '网易云歌单',
            subtitle: info.desc || metaParts.join(' · '),
            actionId: tracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, page, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : '网易云歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'wy_pl_tracks',
            type: 'media_list',
            title: rangeLabel,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playPlaylistTrack',
              payload: { playlistId: info.id, page, index: i },
              presentation: {
                badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
              }
            }))
          }
        : {
            id: 'wy_pl_empty',
            type: 'empty_state',
            title: '歌单曲目为空',
            subtitle: '请稍后重试或登录网易云账号后访问私密歌单'
          }
    ];

    const pager = buildTrackPagerBlock('wy_pl_pager', 'openPlaylist', { playlistId: info.id, origin: resolvedOrigin }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'wy_pl_' + info.id + '_p' + page,
      title: info.name || '歌单详情',
      subtitle: metaParts.join(' · '),
      headerActions: [
        backAction,
        ...(tracks.length
          ? [{
              id: 'playPlaylistTrack',
              label: totalPages > 1 ? '播放本页（' + tracks.length + '首）' : '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: { playlistId: info.id, page, index: 0 }
            }]
          : [])
      ],
      blocks
    };
  }

  function buildBoardPage(boardId, detail) {
    const activeBoard = BOARDS.find(b => b.id === String(boardId)) || BOARDS[0];
    const tracks = (detail && detail.tracks) || [];
    const total = (detail && detail.total) || tracks.length;
    const page = (detail && detail.page) || 1;
    const totalPages = (detail && detail.totalPages) || 1;
    const startOffset = (detail && detail.startOffset) || 0;

    const listTitle = totalPages > 1
      ? activeBoard.name + '（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 位）'
      : activeBoard.name + '（共 ' + tracks.length + ' 首）';

    const blocks = [
      buildModeChips('boards'),
      {
        id: 'wy_board_chips',
        type: 'chips_bar',
        chips: BOARDS.map(b => ({
          id: b.id,
          label: b.name,
          selected: b.id === activeBoard.id,
          actionId: 'selectBoard',
          payload: { boardId: b.id, page: 1 }
        }))
      },
      tracks.length
        ? {
            id: 'wy_board_list',
            type: 'ranked_list',
            title: listTitle,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { boardId: activeBoard.id, page, index: i },
              presentation: {
                rank: startOffset + i + 1,
                badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
              }
            }))
          }
        : {
            id: 'wy_empty',
            type: 'empty_state',
            title: '榜单加载受限',
            subtitle: '请检查网络或登录网易云账号后重试'
          }
    ];

    const pager = buildTrackPagerBlock('wy_board_pager', 'selectBoard', { boardId: activeBoard.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'wy_board_' + activeBoard.id + '_p' + page,
      title: '网易云音乐 · ' + activeBoard.name,
      subtitle: '共 ' + BOARDS.length + ' 个官方榜单' + (total ? ' · 本榜共 ' + total + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { boardId: activeBoard.id, page, index: 0 }
          }]
        : [],
      blocks
    };
  }

  // ---------------------------------------------------------------------------
  // Account Capability Implementation
  // ---------------------------------------------------------------------------

  async function startLoginFlow(method) {
    const m = String(method || 'qr').toLowerCase();
    const sid = 'wy_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
    if (m === 'qr') {
      const resp = await weapiRequest(
        'https://music.163.com/weapi/login/qrcode/unikey',
        { type: 3 },
        { cookie: '' }
      );
      const body = resp.body || {};
      const unikey = (body.data && body.data.unikey) || body.unikey || body.key || '';
      if (!unikey) {
        return { toast: '获取网易云登录二维码失败，请稍后重试' };
      }
      qrSessions[sid] = { unikey: String(unikey), createdAt: nowSec() };
      return {
        qrAuth: {
          sessionId: sid,
          title: '网易云音乐扫码登录',
          subtitle: '请打开网易云音乐 App 扫一扫确认授权',
          qrData: 'https://music.163.com/login?codekey=' + encodeURIComponent(String(unikey)),
          pollActionId: 'account.pollLogin'
        }
      };
    }
    if (m === 'web') {
      return {
        webAuth: {
          sessionId: sid,
          title: '网易云音乐网页登录',
          url: 'https://music.163.com/m/login',
          userAgent: MOBILE_UA,
          desktopMode: false,
          captureDomains: [
            'https://music.163.com/',
            'https://interface.music.163.com/'
          ],
          requiredCookies: ['MUSIC_U'],
          completeActionId: 'completeWebLogin',
          injectScript: YIDUN_TOUCH_PATCH,
          helperText: '请在下方网页完成登录后，点击右上角「完成登录」'
        }
      };
    }
    return {
      formAuth: {
        sessionId: sid,
        title: '导入网易云 Cookie',
        subtitle: '支持完整 Cookie 字符串或纯 MUSIC_U 值',
        helperText: '凭据仅加密保存在本机密钥链中，用于拉取个人歌单与日推。',
        submitActionId: 'completeCookieLogin',
        submitLabel: '验证并登录',
        allowPasteFieldKey: 'cookie',
        fields: [
          {
            key: 'cookie',
            label: 'Cookie / MUSIC_U',
            placeholder: '粘贴 MUSIC_U=... 或浏览器完整 Cookie',
            multiline: true
          }
        ]
      }
    };
  }

  const accountApi = {
    async getSummary() {
      const { cred, revision } = await loadAccountWithRev();
      return buildSummary(cred, revision);
    },

    async startLogin(args) {
      return startLoginFlow(args && args.method);
    },

    async pollLogin(args) {
      const sid = String((args && args.sessionId) || '');
      const session = qrSessions[sid];
      const unikey = (session && session.unikey) || sid;
      if (!unikey) {
        return { status: 'error', message: '二维码会话无效，请刷新重试' };
      }
      const resp = await weapiRequest(
        'https://music.163.com/weapi/login/qrcode/client/login',
        { key: unikey, type: 3 },
        { cookie: '' }
      );
      const body = resp.body || {};
      const code = Number(body.code || 0);
      if (code === 800) {
        delete qrSessions[sid];
        return { status: 'expired', message: '二维码已过期，请刷新二维码' };
      }
      if (code === 801) {
        return { status: 'waiting', message: '等待网易云音乐 App 扫码…' };
      }
      if (code === 802) {
        const who = body.nickname ? String(body.nickname) + ' 已扫码，' : '';
        return { status: 'scanned', message: who + '请在手机端确认登录' };
      }
      if (code === 803) {
        delete qrSessions[sid];
        const saved = await verifyAndSaveCredential(body.cookie || '', {
          setCookies: resp.setCookies || [],
          nickname: body.nickname || null,
          avatarUrl: normalizeCover(body.avatarUrl, 300)
        });
        if (!saved.ok) {
          return { status: 'error', message: saved.message || '扫码完成但未提取到有效 Cookie' };
        }
        return {
          status: 'authenticated',
          accountChanged: true,
          message: '网易云扫码登录成功'
        };
      }
      return {
        status: 'waiting',
        message: body.message || body.msg || '等待扫码授权…'
      };
    },

    async checkHealth() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred) {
        return {
          outcome: 'unavailable',
          message: '尚未登录网易云音乐账号',
          summary: buildSummary(null, '')
        };
      }
      const ts = nowSec();
      try {
        const resp = await weapiRequest(
          'https://music.163.com/weapi/nuser/account/get',
          { csrf_token: cred.csrf || '' },
          { cookie: cred.cookie }
        );
        const verdict = evaluateHealthResponse(resp.body, ts);
        const mergedMap = parseCookieString(cred.cookie);
        applySetCookies(mergedMap, resp.setCookies);
        const nextCred = Object.assign({}, cred, {
          cookie: serializeCookieMap(mergedMap),
          musicU: mergedMap.MUSIC_U || cred.musicU,
          csrf: mergedMap.__csrf || cred.csrf,
          uid: verdict.uid || cred.uid,
          nickname: verdict.nickname || cred.nickname,
          avatarUrl: verdict.avatarUrl || cred.avatarUrl,
          status: verdict.status === 'degraded' && cred.status === 'expired' ? 'expired' : verdict.status,
          lastCheckedAt: ts,
          lastVerifiedAt: verdict.lastVerifiedAt || cred.lastVerifiedAt,
          failReason: verdict.failReason
        });
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(nextCred));
        if (!cas || !cas.ok) {
          return { outcome: 'stale', message: '账号凭证已变更，已忽略旧检查结果' };
        }
        if (nextCred.cookie !== cred.cookie) {
          try { await host.storage.secretSet(LEGACY_COOKIE_KEY, nextCred.cookie); } catch (_) {}
        }
        return {
          outcome: verdict.outcome,
          message: verdict.message,
          retryAfterSec: verdict.outcome === 'success' ? 6 * 3600 : 300,
          summary: buildSummary(nextCred, cas.revision)
        };
      } catch (_) {
        const nextCred = Object.assign({}, cred, {
          status: cred.status === 'expired' ? 'expired' : 'degraded',
          lastCheckedAt: ts,
          failReason: cred.status === 'expired' ? cred.failReason : '网络异常，未判定登录失效'
        });
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(nextCred));
        return {
          outcome: 'failed',
          message: '网络异常，原网易云登录凭证已保留',
          retryAfterSec: 300,
          summary: buildSummary(nextCred, (cas && cas.revision) || revision)
        };
      }
    },

    async logout() {
      await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
      try { await host.storage.secretDelete(LEGACY_COOKIE_KEY); } catch (_) {}
      clearPersonalCaches();
      return { outcome: 'success', message: '已退出网易云音乐登录' };
    }
  };

  globalThis.sollinPlugin = {
    account: accountApi,

    async onSettingsChanged(values) {
      if (!values || !Object.prototype.hasOwnProperty.call(values, LEGACY_COOKIE_KEY)) return;
      const raw = String(values.cookie || '').trim();
      if (!raw) {
        await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
        clearPersonalCaches();
        return;
      }
      await verifyAndSaveCredential(raw);
    },

    async onToggleFavorite(args) {
      const { cred } = await loadAccountWithRev();
      if (!cred) return null;
      const track = args && args.track;
      const songmid =
        (track && track.pluginExtra && track.pluginExtra.songmid) ||
        String((track && track.id) || '').replace(/^wy:/, '');
      if (!songmid) return null;
      const body = await weapiPost(
        'https://music.163.com/weapi/song/like',
        {
          alg: 'itembased',
          trackId: songmid,
          like: Boolean(args && args.isFavorite),
          time: 3,
          csrf_token: cred.csrf || ''
        },
        { cookie: cred.cookie }
      );
      if (body && body.code === 200) {
        clearPersonalCaches();
        return { ok: true };
      }
      return { ok: false };
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'artist' || searchType === 'singer') {
        const result = await cloudSearch(q, 100, page, limit);
        const raw = Array.isArray(result.artists) ? result.artists : [];
        const artists = raw.map(item => ({
          id: String(item.id || ''),
          sourceId: 'wy',
          name: String(item.name || '未知歌手'),
          coverUrl: normalizeCover(item.picUrl || item.img1v1Url, 500),
          alias: Array.isArray(item.alias) ? item.alias.map(String) : [],
          songCount: Number(item.musicSize || 0) || null,
          albumCount: Number(item.albumSize || 0) || null,
          actionId: 'openArtist',
          actionPayload: {
            artistId: String(item.id || ''),
            name: String(item.name || ''),
            coverUrl: normalizeCover(item.picUrl || item.img1v1Url, 500)
          }
        })).filter(a => a.id);
        const total = Number(result.artistCount || 0) || null;
        const hasMore = total ? (page * limit < total && artists.length > 0) : artists.length >= limit;
        return { artists, total, hasMore };
      }

      if (searchType === 'album') {
        const result = await cloudSearch(q, 10, page, limit);
        const raw = Array.isArray(result.albums) ? result.albums : [];
        const albums = raw.map(item => ({
          id: String(item.id || ''),
          sourceId: 'wy',
          name: String(item.name || '未知专辑'),
          artist: (item.artist && item.artist.name) || (Array.isArray(item.artists) ? item.artists.map(a => a.name).join('、') : ''),
          artistId: item.artist && item.artist.id ? String(item.artist.id) : null,
          coverUrl: normalizeCover(item.picUrl, 500),
          songCount: Number(item.size || 0) || null,
          publishTime: item.publishTime || null,
          actionId: 'openAlbum',
          actionPayload: {
            albumId: String(item.id || ''),
            name: String(item.name || ''),
            coverUrl: normalizeCover(item.picUrl, 500)
          }
        })).filter(a => a.id);
        const total = Number(result.albumCount || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : albums.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'playlist' || searchType === 'songlist') {
        const result = await cloudSearch(q, 1000, page, limit);
        const raw = Array.isArray(result.playlists) ? result.playlists : [];
        const playlists = raw.map(item => ({
          id: String(item.id || ''),
          sourceId: 'wy',
          name: String(item.name || '未知歌单'),
          author: (item.creator && item.creator.nickname) || '',
          coverUrl: normalizeCover(item.coverImgUrl, 500),
          playCount: item.playCount ? formatPlayCount(item.playCount) : null,
          trackCount: Number(item.trackCount || 0) || null,
          description: item.description ? String(item.description) : null,
          actionId: 'openPlaylist',
          actionPayload: {
            playlistId: String(item.id || ''),
            name: String(item.name || ''),
            coverUrl: normalizeCover(item.coverImgUrl, 500)
          }
        })).filter(p => p.id);
        const total = Number(result.playlistCount || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        const result = await cloudSearch(q, 1004, page, limit);
        const raw = Array.isArray(result.mvs) ? result.mvs : [];
        const mvs = raw.map(item => {
          const mvId = String(item.id || item.mvid || '');
          const cover = normalizeCover(item.cover || item.coverUrl || item.imgurl, 640);
          const artist = item.artistName || (item.artist && item.artist.name) ||
            (Array.isArray(item.artists) ? item.artists.map(a => a.name).join('、') : '');
          return {
            id: mvId,
            sourceId: 'wy',
            title: String(item.name || item.mvName || '未知 MV'),
            artist: String(artist || ''),
            coverUrl: cover,
            durationMs: Number(item.duration || 0) || null,
            playCount: item.playCount ? formatPlayCount(item.playCount) : null,
            videoId: mvId,
            actionId: 'resolveMv',
            actionPayload: {
              mvId,
              title: String(item.name || item.mvName || '未知 MV'),
              artist: String(artist || ''),
              coverUrl: cover
            }
          };
        }).filter(m => m.id);
        const total = Number(result.mvCount || 0) || null;
        const hasMore = total ? (page * limit < total && mvs.length > 0) : mvs.length >= limit;
        return { mvs, total, hasMore };
      }

      try {
        const body = await eapiPost(
          'https://interface.music.163.com/eapi/batch',
          '/api/search/song/list/page',
          {
            keyword: q,
            needCorrect: '1',
            channel: 'typing',
            offset: limit * (page - 1),
            scene: 'normal',
            total: page === 1,
            limit
          }
        );
        const resources = body && body.data && body.data.resources;
        if (Array.isArray(resources) && resources.length) {
          const tracks = resources
            .filter(r => r && r.baseInfo && r.baseInfo.simpleSongData)
            .map(r => mapSong(r.baseInfo.simpleSongData));
          const totalCount = Number((body.data && (body.data.totalCount || body.data.songCount)) || 0) || null;
          const hasMore = typeof (body.data && body.data.more) === 'boolean'
            ? body.data.more
            : (totalCount ? page * limit < totalCount : resources.length >= limit);
          return { tracks, total: totalCount, hasMore };
        }
      } catch (_) {}

      const result = await cloudSearch(q, 1, page, limit);
      const songs = result.songs || [];
      const totalCount = Number(result.songCount || 0) || null;
      const hasMore = totalCount ? page * limit < totalCount : songs.length >= limit;
      return { tracks: songs.map(s => mapSong(s)), total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const body = await weapiPost('https://music.163.com/weapi/hotsearchlist/get', {});
        const raw = (body && Array.isArray(body.data)) ? body.data : [];
        const words = raw.map(item => {
          const iconType = Number(item.iconType || 0);
          const badge = iconType === 1 ? '热' : (iconType === 5 ? '飙升' : (iconType === 2 ? '新' : null));
          return {
            keyword: String(item.searchWord || '').trim(),
            subtitle: item.content ? String(item.content).trim() : null,
            badge,
            score: Number(item.score || 0) || null
          };
        }).filter(w => w.keyword);
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      const tips = [];
      const seen = {};
      const pushTip = (val) => {
        const s = String(val || '').trim();
        const k = s.toLowerCase();
        if (s && !seen[k]) {
          seen[k] = true;
          tips.push(s);
        }
      };
      try {
        const body = await weapiPost('https://music.163.com/weapi/search/suggest/keyword', { s: q });
        const matches = (body && body.result && Array.isArray(body.result.allMatch)) ? body.result.allMatch : [];
        for (const m of matches) {
          if (m && m.keyword) pushTip(m.keyword);
        }
      } catch (_) {}
      if (!tips.length) {
        try {
          const body = await weapiPost('https://music.163.com/weapi/search/suggest/web', { s: q, limit: '8' });
          const res = (body && body.result) || {};
          for (const ar of (res.artists || [])) pushTip(ar && ar.name);
          for (const s of (res.songs || [])) {
            const artist = s && Array.isArray(s.artists) && s.artists[0] ? s.artists[0].name : '';
            pushTip(s && s.name ? (artist ? s.name + ' ' + artist : s.name) : '');
          }
          for (const al of (res.albums || [])) pushTip(al && al.name);
        } catch (_) {}
      }
      return { tips: tips.slice(0, 10) };
    },

    async getHomeSections() {
      const sections = [];
      const { cred } = await loadAccountWithRev();
      const loggedIn = Boolean(cred && cred.musicU);

      // 顶部品牌位：模仿网易云「发现」页头图，点击进官方歌单广场。
      sections.push({
        id: 'wy.brand',
        type: 'hero_banner',
        items: [
          {
            id: 'wy_brand_item',
            title: '网易云音乐 · 发现好音乐',
            subtitle: loggedIn ? '私人 FM · 每日推荐 · 专属歌单' : '歌单广场与热歌榜免登录可逛',
            actionId: 'openSquare',
            payload: { sortId: 1, tagId: '', page: 1 },
            presentation: { badges: [{ text: '网易云音乐' }] }
          }
        ]
      });

      // 官方首页金刚区：常用入口一行直达，actionId 全部沿用现有能力。
      sections.push({
        id: 'wy.quick',
        type: 'chips_bar',
        chips: [
          { id: 'wy_q_daily', label: '每日推荐', selected: false, actionId: 'openDailySongs', payload: {} },
          { id: 'wy_q_fm', label: '私人FM', selected: false, actionId: 'startPersonalFm', payload: {} },
          { id: 'wy_q_square', label: '歌单广场', selected: false, actionId: 'openSquare', payload: { sortId: 1, tagId: '', page: 1 } },
          { id: 'wy_q_board', label: '排行榜', selected: false, actionId: 'selectBoard', payload: { boardId: '3778678' } }
        ]
      });

      if (loggedIn) {
        const [dailySongs, recPlaylists] = await Promise.all([
          fetchDailyRecommendTracks(false).catch(() => []),
          fetchRecommendPlaylists(false).catch(() => [])
        ]);
        if (dailySongs.length) {
          sections.push({
            id: 'wy.daily',
            type: 'media_list',
            title: '每日推荐 · 为你精选',
            items: dailySongs.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playDailyTrack',
              payload: { index: i },
              presentation: { badges: [{ text: '每日推荐' }] }
            }))
          });
        }
        const mergedPlaylists = [];
        const seenPl = new Set();
        for (const pl of recPlaylists) {
          if (!pl || !pl.id || seenPl.has(pl.id)) continue;
          seenPl.add(pl.id);
          mergedPlaylists.push(pl);
        }
        if (mergedPlaylists.length) {
          sections.push({
            id: 'wy.recommend_playlists',
            type: 'dial_grid',
            columns: 3,
            title: '推荐歌单 · 每日更新',
            items: mergedPlaylists.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
              presentation: { badges: [{ text: pl.name.indexOf('雷达') !== -1 ? '私人雷达' : '推荐歌单' }] }
            }))
          });
        }
        return sections;
      }

      try {
        const sq = await fetchSongListSquare('hot', '', 1);
        if (sq.list && sq.list.length) {
          sections.push({
            id: 'wy.songlist',
            type: 'dial_grid',
            columns: 3,
            title: '歌单广场 · 热门歌单',
            items: sq.list.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'square' },
              presentation: { badges: [{ text: '歌单广场' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const preview = await fetchPlaylistDetailPage('3778678', 1, 10);
        const tracks = preview.tracks || [];
        if (tracks.length) {
          sections.push({
            id: 'wy.toplist',
            type: 'media_list',
            title: '官方排行榜 · 热歌榜',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { boardId: '3778678', page: 1, index: i },
              presentation: { badges: [{ text: '热歌榜 TOP ' + (i + 1) }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      if (args && args.filterChipId === 'recommend') {
        return buildRecommendPage(false);
      }
      if (args && args.filterChipId === 'mine') {
        const mine = await fetchMineData(false);
        return buildMinePage(mine);
      }
      if (args && args.filterChipId && BOARDS.some(b => b.id === String(args.filterChipId))) {
        const boardId = String(args.filterChipId);
        try {
          const detail = await fetchBoardPage(boardId, 1);
          return buildBoardPage(boardId, detail);
        } catch (_) {
          return buildBoardPage(boardId, { tracks: [], total: 0, page: 1, totalPages: 1 });
        }
      }
      const { cred } = await loadAccountWithRev();
      if (cred && cred.musicU && (!args || !args.filterChipId)) {
        try {
          return await buildRecommendPage(false);
        } catch (_) {}
      }
      try {
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(squareState.sortId, squareState.tagId, squareState.page),
          fetchTags()
        ]);
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.page, squareData, tagData);
      } catch (_) {
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.page, { list: [], hasMore: false }, null, true);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const songmid = (track && track.pluginExtra && track.pluginExtra.songmid) || String((track && track.id) || '').replace(/^wy:/, '');
      if (!songmid) return null;
      const body = await eapiPost(
        'https://interface3.music.163.com/eapi/song/lyric/v1',
        '/api/song/lyric/v1',
        { id: songmid, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0 }
      );
      if (!body || body.code !== 200) return null;
      const rawYrc = (body.yrc && body.yrc.lyric) || '';
      const hasYrc = Boolean(rawYrc && rawYrc.trim());
      return {
        lyric: (body.lrc && body.lrc.lyric) || '',
        tlyric: (hasYrc && body.ytlrc && body.ytlrc.lyric) || (body.tlyric && body.tlyric.lyric) || null,
        rlyric: (hasYrc && body.yromalrc && body.yromalrc.lyric) || (body.romalrc && body.romalrc.lyric) || null,
        lxlyric: hasYrc ? rawYrc : null
      };
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};

      if (actionId === 'openAccountPanel') {
        return { openAccountPanel: true };
      }
      if (actionId === 'openAccount' || actionId === 'openRecommend') {
        return { page: await buildRecommendPage(Boolean(payload.force)) };
      }
      if (actionId === 'startAccountLogin') {
        return startLoginFlow(payload.method || 'qr');
      }
      if (actionId === 'completeWebLogin') {
        const saved = await verifyAndSaveCredential(payload.cookie || '', {
          cookies: payload.cookies || null
        });
        if (!saved.ok) {
          return { toast: saved.message || '未检测到网易云登录凭证' };
        }
        return { accountChanged: true, refreshView: true, toast: '网易云网页登录成功' };
      }
      if (actionId === 'completeCookieLogin') {
        const saved = await verifyAndSaveCredential(payload.cookie || '');
        if (!saved.ok) {
          return { toast: saved.message || 'Cookie 无效，请检查是否包含 MUSIC_U' };
        }
        return { accountChanged: true, refreshView: true, toast: '网易云 Cookie 已验证并保存' };
      }
      if (actionId === 'openMine') {
        const mine = await fetchMineData(Boolean(payload.force));
        return { page: buildMinePage(mine) };
      }
      if (actionId === 'openDailySongs') {
        const tracks = await fetchDailyRecommendTracks(Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'wy_daily_songs',
            '网易云 · 每日推荐',
            '根据你的听歌口味每日更新',
            tracks,
            'playDailyTrack',
            {
              extraHeaderActions: [
                { id: 'openDailySongs', label: '刷新', iconName: 'refresh', payload: { force: true } }
              ]
            }
          )
        };
      }
      if (actionId === 'playDailyTrack') {
        const tracks = await fetchDailyRecommendTracks(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'startPersonalFm' || actionId === 'openPersonalFm') {
        const { cred } = await loadAccountWithRev();
        if (!cred || !cred.musicU) {
          return { openAccountPanel: true, toast: '请先登录网易云账号后开启私人 FM' };
        }
        const tracks = await fetchPersonalFmTracks();
        if (!tracks.length) {
          return { toast: '暂未获取到私人 FM 歌曲，请确认网易云登录态有效' };
        }
        return {
          playTracks: tracks,
          startIndex: 0,
          toast: '网易云私人 FM 已开始播放',
          queueContinuation: {
            sessionId: 'wy_personal_fm_' + Date.now(),
            label: '网易云 · 私人 FM',
            nextBatchActionId: 'nextPersonalFmBatch',
            payload: {}
          }
        };
      }
      if (actionId === 'nextPersonalFmBatch') {
        const tracks = await fetchPersonalFmTracks();
        return { playTracks: tracks };
      }
      if (actionId === 'playFmTrack') {
        const tracks = cachedFmTracks || (await fetchPersonalFmTracks());
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'startHeartbeatMode') {
        try {
          return await startHeartbeatFlow(payload.currentTrackId || null);
        } catch (e) {
          return { toast: '心动模式开启失败：' + String((e && e.message) || e) };
        }
      }
      if (actionId === 'nextHeartbeatBatch') {
        try {
          return await nextHeartbeatBatchFlow();
        } catch (_) {
          return { playTracks: [] };
        }
      }
      if (actionId === 'openPrivateRadar') {
        const { cred } = await loadAccountWithRev();
        if (!cred || !cred.musicU) {
          return { openAccountPanel: true, toast: '请先登录网易云账号查看私人雷达' };
        }
        const force = Boolean(payload.force);
        const radarId = await resolvePrivateRadarId(force);
        lastPlaylistOrigin = String(payload.origin || 'recommend');
        const detail = await fetchPlaylistDetailPage(radarId, 1, null, force);
        if (!detail.info.name || detail.info.name === '网易云歌单') {
          detail.info.name = '私人雷达';
        }
        const pageObj = buildPlaylistDetailPage(detail, lastPlaylistOrigin);
        pageObj.headerActions.splice(1, 0, {
          id: 'openPrivateRadar',
          label: '刷新雷达',
          iconName: 'refresh',
          payload: { force: true, origin: lastPlaylistOrigin }
        });
        return { page: pageObj };
      }
      if (actionId === 'playPrivateRadar') {
        const radarId = await resolvePrivateRadarId(false);
        const detail = await fetchPlaylistDetailPage(radarId, 1, null, false);
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecommendPlaylists') {
        const pls = await fetchRecommendPlaylists(Boolean(payload.force));
        return {
          page: buildPlaylistCollectionPage(
            'wy_rec_playlists',
            '网易云 · 每日推荐歌单',
            '根据你的口味定制',
            pls,
            'recommend'
          )
        };
      }
      if (actionId === 'playNewSongTrack') {
        const tracks = await fetchPersonalizedNewSongs(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openStylizedRecommend') {
        const { cred } = await loadAccountWithRev();
        if (!cred || !cred.musicU) {
          return { openAccountPanel: true, toast: '请先登录网易云账号后使用风格化推荐' };
        }
        const catId = Number(payload.categoryId || cachedStylized.categoryId || 1000);
        const tagId = Number(payload.tagId || cachedStylized.tagId || 10001);
        const tracks = await fetchStylizedSongs(catId, tagId);
        return { page: buildStylizedPage(catId, tagId, tracks) };
      }
      if (actionId === 'playStylizedTrack') {
        const tracks = cachedStylized.tracks && cachedStylized.tracks.length
          ? cachedStylized.tracks
          : await fetchStylizedSongs(cachedStylized.categoryId, cachedStylized.tagId);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecentSongs') {
        const tracks = await fetchRecentSongs(Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'wy_recent_songs',
            '网易云 · 最近播放',
            '最近听过的云端单曲记录',
            tracks,
            'playRecentTrack'
          )
        };
      }
      if (actionId === 'playRecentTrack') {
        const tracks = await fetchRecentSongs(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecentPlaylists') {
        const pls = await fetchRecentPlaylists(Boolean(payload.force));
        return {
          page: buildPlaylistCollectionPage(
            'wy_recent_playlists',
            '网易云 · 最近歌单',
            '最近收听过的歌单',
            pls,
            'recommend'
          )
        };
      }
      if (actionId === 'openRecordSongs') {
        const type = Number(payload.type) === 0 ? 0 : 1;
        const tracks = await fetchRecordSongs(type, Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'wy_record_' + type,
            '网易云 · 听歌排行',
            type === 1 ? '最近一周听歌排行' : '所有时间听歌排行',
            tracks,
            'playRecordTrack',
            {
              playPayloadBase: { type },
              extraBlocks: [
                {
                  id: 'wy_record_type_chips',
                  type: 'chips_bar',
                  chips: [
                    { id: 'rec_week', label: '最近一周', selected: type === 1, actionId: 'openRecordSongs', payload: { type: 1 } },
                    { id: 'rec_all', label: '所有时间', selected: type === 0, actionId: 'openRecordSongs', payload: { type: 0 } }
                  ]
                }
              ]
            }
          )
        };
      }
      if (actionId === 'playRecordTrack') {
        const type = Number(payload.type) === 0 ? 0 : 1;
        const tracks = await fetchRecordSongs(type, false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openCloudDisk') {
        const tracks = await fetchCloudDiskSongs(Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'wy_cloud_disk',
            '网易云 · 我的云盘',
            '私人音乐云盘曲目',
            tracks,
            'playCloudTrack'
          )
        };
      }
      if (actionId === 'playCloudTrack') {
        const tracks = await fetchCloudDiskSongs(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openSubArtists') {
        const artists = await fetchSubArtists(Boolean(payload.force));
        return {
          page: {
            id: 'wy_sub_artists',
            title: '网易云 · 收藏歌手',
            subtitle: '共 ' + artists.length + ' 位',
            headerActions: [{ id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} }],
            blocks: [
              artists.length
                ? {
                    id: 'wy_sub_artists_grid',
                    type: 'dial_grid',
                    title: '收藏的歌手',
                    columns: 3,
                    items: artists.map(a => ({
                      id: 'ar_' + a.id,
                      title: a.name,
                      subtitle: a.subtitle,
                      coverUrl: a.coverUrl,
                      actionId: 'openArtistSongs',
                      payload: { artistId: a.id, name: a.name },
                      presentation: { coverShape: 'circle' }
                    }))
                  }
                : { id: 'wy_sub_artists_empty', type: 'empty_state', title: '暂无收藏歌手', subtitle: '请确认网易云登录态有效' }
            ]
          }
        };
      }
      if (actionId === 'openArtist' || actionId === 'openArtistSongs') {
        const artistId = String(payload.artistId || payload.id || '');
        const [tracks, albums] = await Promise.all([
          fetchArtistTopSongs(artistId),
          fetchArtistAlbums(artistId, 12)
        ]);
        const extraBlocks = [];
        if (albums.length) {
          extraBlocks.push({
            id: 'wy_artist_albums_' + artistId,
            type: 'horizontal_shelf',
            title: '热门专辑',
            items: albums.map(al => ({
              id: 'al_' + al.id,
              title: al.name,
              subtitle: al.songCount ? al.songCount + '首' : al.artist,
              coverUrl: al.coverUrl,
              actionId: 'openAlbum',
              payload: { albumId: al.id, name: al.name, coverUrl: al.coverUrl }
            }))
          });
        }
        return {
          page: buildTrackCollectionPage(
            'wy_artist_' + artistId,
            String(payload.name || '歌手热门歌曲'),
            '热门单曲 Top ' + tracks.length + (albums.length ? ' · ' + albums.length + ' 张专辑' : ''),
            tracks,
            'playArtistTrack',
            {
              backActionId: 'openSubArtists',
              backLabel: '返回歌手',
              playPayloadBase: { artistId },
              extraBlocks
            }
          )
        };
      }
      if (actionId === 'playArtistTrack') {
        const tracks = await fetchArtistTopSongs(String(payload.artistId || ''));
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openSubAlbums') {
        const albums = await fetchSubAlbums(Boolean(payload.force));
        return {
          page: {
            id: 'wy_sub_albums',
            title: '网易云 · 收藏专辑',
            subtitle: '共 ' + albums.length + ' 张',
            headerActions: [{ id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} }],
            blocks: [
              albums.length
                ? {
                    id: 'wy_sub_albums_grid',
                    type: 'dial_grid',
                    title: '收藏的专辑',
                    columns: 2,
                    items: albums.map(al => ({
                      id: 'al_' + al.id,
                      title: al.name,
                      subtitle: al.subtitle,
                      coverUrl: al.coverUrl,
                      actionId: 'openAlbum',
                      payload: { albumId: al.id, name: al.name, coverUrl: al.coverUrl }
                    }))
                  }
                : { id: 'wy_sub_albums_empty', type: 'empty_state', title: '暂无收藏专辑', subtitle: '请确认网易云登录态有效' }
            ]
          }
        };
      }
      if (actionId === 'openAlbum' || actionId === 'openAlbumSongs') {
        const albumId = String(payload.albumId || payload.id || '');
        const detail = await fetchAlbumSongs(albumId);
        return {
          page: buildTrackCollectionPage(
            'wy_album_' + albumId,
            detail.name || String(payload.name || '专辑详情'),
            detail.artist || '网易云专辑',
            detail.tracks,
            'playAlbumTrack',
            { backActionId: 'openSubAlbums', backLabel: '返回专辑', playPayloadBase: { albumId } }
          )
        };
      }
      if (actionId === 'playAlbumTrack') {
        const detail = await fetchAlbumSongs(String(payload.albumId || ''));
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'resolveMv') {
        try {
          const mvId = String(payload.mvId || payload.videoId || payload.id || '');
          const resolved = await resolveWyMvUrl(mvId, payload.resolution || 1080);
          return {
            mvStream: {
              url: resolved.url,
              resolution: resolved.resolution,
              availableResolutions: resolved.availableResolutions,
              title: String(payload.title || payload.name || ''),
              artist: String(payload.artist || payload.singer || ''),
              coverUrl: payload.coverUrl || null,
              headers: {
                Referer: 'https://music.163.com/',
                'User-Agent': DESKTOP_UA
              },
              sourceId: 'wy',
              mvId
            }
          };
        } catch (e) {
          return { toast: String((e && e.message) || '获取网易云 MV 链接失败') };
        }
      }
      if (actionId === 'openSquare') {
        const sortId = String(payload.sortId || 'hot');
        const tagId = String(payload.tagId || '');
        const page = Number(payload.page || 1);
        try {
          const [squareData, tagData] = await Promise.all([
            fetchSongListSquare(sortId, tagId, page),
            fetchTags()
          ]);
          return { page: buildSquarePage(sortId, tagId, page, squareData, tagData) };
        } catch (_) {
          return { page: buildSquarePage(sortId, tagId, page, { list: [], hasMore: false }, null, true) };
        }
      }
      if (actionId === 'openTags') {
        const tagData = await fetchTags();
        return { page: buildTagsPage(tagData) };
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || '');
        if (!playlistId) return {};
        if (payload.origin) lastPlaylistOrigin = String(payload.origin);
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page, null, Boolean(payload.force));
        return { page: buildPlaylistDetailPage(detail, payload.origin) };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'selectBoard') {
        const boardId = String(payload.boardId || '3778678');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(boardId, page);
        return { page: buildBoardPage(boardId, detail) };
      }
      if (actionId === 'playBoardTrack') {
        const boardId = String(payload.boardId || '3778678');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(boardId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? '网易云接口连通正常：已返回「' + res.tracks[0].title + '」'
          : '网易云搜索未返回结果，请检查网络'
      };
    }
  };
})();

// ---------------------------------------------------------------------------
// 页内返回条：宿主页面头部没有渲染 headerActions 里的返回按钮，这里在由
// invokeAction 返回的每个子页顶部插入一条「← 返回」chips_bar。
// 返回目标由本插件内的小型页面栈决定；栈空时调用 getLibraryPage() 回到主页。
// 不改动原有 actionId 与页面内容，只在 blocks 头部追加返回条。
// ---------------------------------------------------------------------------
;(function () {
  var plugin = globalThis.sollinPlugin;
  if (!plugin || typeof plugin.invokeAction !== 'function') return;
  var PREFIX = 'wy';
  var ROOT_PREFIXES = ["wy_recommend_page", "wy_recommend_guest", "wy_square_"];
  var BACK_ACTION = PREFIX + '_navBack';
  var rawInvoke = plugin.invokeAction.bind(plugin);
  var rawLibrary = typeof plugin.getLibraryPage === 'function' ? plugin.getLibraryPage.bind(plugin) : null;
  var stack = [];
  var current = null;
  var knownRoots = {};
  var marked = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var depth = 0;

  function keyOf(page) {
    if (!page) return '';
    return String(page.id || page.title || '');
  }
  function isRootPage(page) {
    var k = keyOf(page);
    if (!k) return false;
    if (knownRoots[k]) return true;
    for (var i = 0; i < ROOT_PREFIXES.length; i++) {
      if (k.indexOf(ROOT_PREFIXES[i]) === 0) return true;
    }
    return false;
  }
  function alreadyHasBack(page) {
    var blocks = page && Array.isArray(page.blocks) ? page.blocks : [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b || b.type !== 'chips_bar' || !Array.isArray(b.chips)) continue;
      if (/(^|[-_])back/i.test(String(b.id || ''))) return true;
      for (var j = 0; j < b.chips.length; j++) {
        var c = b.chips[j] || {};
        var label = String(c.label || '');
        if (label.indexOf('返回') !== -1 || label.indexOf('←') !== -1) return true;
      }
    }
    return false;
  }
  function trimText(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function decorate(page) {
    if (!page || typeof page !== 'object' || !Array.isArray(page.blocks)) return page;
    if (marked && marked.has(page)) return page;
    if (isRootPage(page) || alreadyHasBack(page)) return page;
    var label = '返回首页';
    if (stack.length) {
      var prev = stack[stack.length - 1];
      var t = trimText(prev && (prev.title || prev.id), 10);
      label = t ? ('返回 ' + t) : '返回上一页';
    }
    try {
      page.blocks.unshift({
        id: PREFIX + '_back_bar',
        type: 'chips_bar',
        chips: [{
          id: PREFIX + '_back_chip',
          label: '← ' + label,
          selected: false,
          actionId: BACK_ACTION,
          payload: {}
        }]
      });
      if (marked) marked.add(page);
    } catch (_) {}
    return page;
  }
  async function homePage() {
    if (!rawLibrary) return null;
    try {
      var p = await rawLibrary({});
      if (p && typeof p === 'object' && Array.isArray(p.blocks)) {
        knownRoots[keyOf(p)] = true;
        return p;
      }
    } catch (_) {}
    return null;
  }

  plugin.invokeAction = async function (args) {
    var actionId = args && args.actionId;
    if (actionId === BACK_ACTION) {
      if (stack.length) {
        current = stack.pop();
        return { page: current, replacePage: true };
      }
      var home = await homePage();
      if (home) {
        current = home;
        return { page: home, replacePage: true };
      }
      return { toast: '已到最上层' };
    }
    if (depth > 0) return rawInvoke(args);
    depth++;
    var res;
    try {
      res = await rawInvoke(args);
    } finally {
      depth--;
    }
    var page = res && res.page;
    if (page && typeof page === 'object' && Array.isArray(page.blocks)) {
      var k = keyOf(page);
      var curKey = current ? keyOf(current) : '';
      if (!current) {
        current = page;
      } else if (k && k === curKey) {
        current = page;
      } else if (isRootPage(page)) {
        current = page;
        stack.length = 0;
      } else {
        stack.push(current);
        if (stack.length > 20) stack.shift();
        current = page;
      }
      decorate(page);
    }
    return res;
  };
})();

;/* V3 official-style home quick navigation: generated without changing platform APIs. */
(function(){
 var p=globalThis.sollinPlugin; if(!p||typeof p.getLibraryPage!=="function") return;
 var original=p.getLibraryPage.bind(p); var actions=["openRecommend", "openDailySongs", "openPersonalFm", "openMine"]; var labels=["为你推荐", "每日推荐", "私人 FM", "我的音乐"]; var prefix="wy";
 p.getLibraryPage=async function(args){
  var page=await original(args); if(!page||!Array.isArray(page.blocks)) return page;
  var chip=args&&args.filterChipId!=null?String(args.filterChipId):"";
  var isRoot=!chip||chip==="default";
  if(!isRoot) return page;
  if(page.blocks.some(function(b){return b&&b.id===prefix+"_v4_home_quick";})) return page;
  page.blocks.forEach(function(b){
   if(!b||typeof b!=="object") return;
   
   if(b.type==="grouped_cards") b.columns=2;
  });
  var items=actions.map(function(a,i){return {id:prefix+"_v4_quick_"+i,title:labels[i],subtitle:"快速进入",actionId:a,payload:{}};});
  page.blocks.unshift({id:prefix+"_v4_home_quick",type:"grouped_cards",title:"快捷入口",columns:2,items:items});
  return page;
 };
})();

;/* V7 album layout: album collections use a consistent three-column grid. */
(function(){
 var p=globalThis.sollinPlugin; if(!p) return;
 function normalize(page){
  if(!page||!Array.isArray(page.blocks)) return page;
  page.blocks.forEach(function(b){
   if(!b||typeof b!=="object") return;
   var title=String(b.title||""); var id=String(b.id||"");
   var items=Array.isArray(b.items)?b.items:[];
   var albumLike=/专辑|album/i.test(title+" "+id) || items.some(function(it){return it&&(/openAlbum/i.test(String(it.actionId||"")) || /^al_/.test(String(it.id||"")));});
   if(albumLike){
    if(b.type==="horizontal_shelf") b.type="dial_grid";
    if(b.type==="dial_grid") b.columns=3;
   }
  });
  return page;
 }
 if(typeof p.getLibraryPage==="function"){
  var get=p.getLibraryPage.bind(p);
  p.getLibraryPage=async function(args){return normalize(await get(args));};
 }
 if(typeof p.invokeAction==="function"){
  var invoke=p.invokeAction.bind(p);
  p.invokeAction=async function(args){var result=await invoke(args); if(result&&result.page) result.page=normalize(result.page); return result;};
 }
})();

;/* V10 action error feedback: convert uncaught action failures into a safe user-facing toast. */
(function(){
 var p=globalThis.sollinPlugin; if(!p||p.__v10ActionErrorFeedback||typeof p.invokeAction!=="function") return;
 p.__v10ActionErrorFeedback=true;
 var invoke=p.invokeAction.bind(p);
 p.invokeAction=async function(args){
  try { return await invoke(args); }
  catch(err) {
   return {toast:"操作暂时失败，请检查网络连接或稍后重试。"};
  }
 };
})();

;/* V16 page cache: short-lived, bounded, in-memory only. */
(function(){
  var p=globalThis.sollinPlugin;
  if(!p||p.__v16PageCache||typeof p.getLibraryPage!=='function') return;
  p.__v16PageCache=true;
  var store=new Map(), totalBytes=0, MAX_ENTRIES=40, MAX_BYTES=4*1024*1024;
  function stable(v){
    if(v===null||typeof v!=='object') return JSON.stringify(v);
    if(Array.isArray(v)) return '['+v.map(stable).join(',')+']';
    return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+stable(v[k]);}).join(',')+'}';
  }
  function ttl(args, actionId){
    var a=args||{}, q=String(a.query||a.q||a.keyword||a.searchQuery|| (a.payload&&(a.payload.query||a.payload.keyword)) || '').trim();
    var path=String(a.path||'');
    var act=String(actionId||a.actionId||'').toLowerCase();
    if(a.force===true||(a.payload&&a.payload.force===true)||/refresh|reload|force|retry|clearcache/.test(act)) return 0;
    if(q||/search/i.test(path)||/search/i.test(act)) return 60*1000;
    if(/mine|history|recent|favorite|fav|starred|account|profile/i.test(path+' '+act)) return 90*1000;
    if(/album|podcast|book|course|artist|playlist|detail/i.test(path+' '+act)) return 5*60*1000;
    return 3*60*1000;
  }
  function read(key){
    var x=store.get(key); if(!x) return null;
    if(x.expires<=Date.now()){store.delete(key);totalBytes-=x.bytes;return null;}
    store.delete(key);store.set(key,x);return x.value;
  }
  function write(key,value,life){
    if(!life||!value) return;
    var copy, raw;
    try{raw=JSON.stringify(value);if(!raw||raw.length>MAX_BYTES)return;copy=JSON.parse(raw);}catch(_){return;}
    var bytes=raw.length;
    if(store.has(key)){totalBytes-=store.get(key).bytes;store.delete(key);}
    while(store.size>=MAX_ENTRIES||totalBytes+bytes>MAX_BYTES){var first=store.keys().next().value;if(first===undefined)break;totalBytes-=store.get(first).bytes;store.delete(first);}
    store.set(key,{value:copy,bytes:bytes,expires:Date.now()+life});totalBytes+=bytes;
  }
  function clear(){store.clear();totalBytes=0;}
  function isMutation(action){return /^(?:toggle|like|unlike|favorite|unfavorite|collect|uncollect|save|delete|remove|add|create|edit|update|login|logout|complete|switch|follow|unfollow|subscribe|unsubscribe|mark|clear|renew|refresh|reload|retry)/i.test(String(action||''));}
  var originalPage=p.getLibraryPage.bind(p);
  p.getLibraryPage=async function(args){
    var life=ttl(args,'');
    if(!life)return await originalPage(args);
    var key='library:'+stable(args||{}), cached=read(key);
    if(cached)return cached;
    var result=await originalPage(args);
    write(key,result,life);
    return result;
  };
  if(typeof p.invokeAction==='function'){
    var originalAction=p.invokeAction.bind(p);
    p.invokeAction=async function(args){
      var action=String(args&&(args.actionId||args.id)||''), payload=(args&&args.payload)||{};
      if(isMutation(action))clear();
      var life=ttl(args,action), key='action:'+action+':'+stable(payload);
      if(life){var cached=read(key);if(cached)return cached;}
      var result=await originalAction(args);
      if(result&&result.page&&life)write(key,result,life);
      if(result&&(result.accountChanged||result.refreshView||result.refreshLibrary||result.invalidateCache))clear();
      return result;
    };
  }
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
