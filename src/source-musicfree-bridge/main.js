/// <reference path="../sdk-types/index.d.ts" />
/* MusicFree 音源桥接
 *
 * 背景：MusicFree 插件（*.plugin.js）是标准 CommonJS 模块，导出
 *   { platform, version, search, getTopLists, getTopListDetail, getAlbumInfo,
 *     getMediaSource, getLyric, importMusicItem }
 * 它们几乎只依赖 require('axios')（少数还要 cheerio / crypto-js，本插件不支持那类）。
 * 本插件在 Sollin 内提供 axios / fetch 垫片，把 MusicFree 的能力映射成 Sollin 钩子。
 */
(function () {
  'use strict';

  const SOURCE = 'mf';
  const PAGE_REV = '20261226A';
  const KV_SCRIPTS = 'mf.scripts.v1';
  // MusicFree 脚本的 platform 名 → Sollin 音源 id。
  // 这样每个音源在宿主里是独立的一项，而不是全部挤在 mf 下。
  const PLATFORM_SOURCES = {
    'cctv': 'cctv',
    'lizi': 'lizhi',
    'lizhi': 'lizhi',
    'qingting': 'qingting',
    'fanqie': 'fanqie',
    'fanqie-audio': 'fanqie_audio',
    'lrts': 'lrts',
    'bookan': 'bookan',
    '猫耳FM': 'missevan',
    'missevan': 'missevan',
    'ximalaya': 'ximalaya',
    'neteaseradio': 'netease_radio',
    '相声评书': 'xiangsheng'
  };
  function sourceOf(script) {
    const plat = str(script && (script.platform || script.name));
    return PLATFORM_SOURCES[plat] || SOURCE;
  }
  const QUALITY_ORDER = ['highest', '320k', '128k', '64k'];
  const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const LOAD_TIMEOUT_MS = 20000;
  const CALL_TIMEOUT_MS = 25000;

  // ---------------------------------------------------------------------------
  // 通用小工具
  // ---------------------------------------------------------------------------
  function log(level, msg) {
    try { host.log(level, String(msg)); } catch (_) {}
  }
  function str(v, dflt) {
    if (v === undefined || v === null) return dflt || '';
    return String(v);
  }
  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  function plainText(v) {
    return str(v).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  }
  function hashId(s) {
    let h = 5381;
    const t = str(s);
    for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    return Math.abs(h).toString(36);
  }
  function withTimeout(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      let done = false;
      const timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error((label || '操作') + '超时'));
      }, Math.max(1000, ms));
      Promise.resolve(promise).then(
        function (v) { if (done) return; done = true; clearTimeout(timer); resolve(v); },
        function (e) { if (done) return; done = true; clearTimeout(timer); reject(e); }
      );
    });
  }

  // ---------------------------------------------------------------------------
  // 存储
  // ---------------------------------------------------------------------------
  async function kvGetJson(key, fallback) {
    try {
      const raw = await host.storage.kvGet(key);
      if (!raw) return fallback;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (_) { return fallback; }
  }
  async function kvSetJson(key, value) {
    try { await host.storage.kvSet(key, JSON.stringify(value)); } catch (_) {}
  }

  // scripts: [{ id, platform, version, name, author, url, enabled, importedAt, error, deps }]
  let scriptsCache = null;
  async function readScripts() {
    if (scriptsCache) return scriptsCache;
    const list = await kvGetJson(KV_SCRIPTS, []);
    scriptsCache = Array.isArray(list) ? list : [];
    return scriptsCache;
  }
  async function writeScripts(list) {
    scriptsCache = list;
    await kvSetJson(KV_SCRIPTS, list);
  }
  async function findScript(id) {
    const list = await readScripts();
    return list.filter(function (s) { return s.id === id; })[0] || null;
  }

  // ---------------------------------------------------------------------------
  // axios 垫片：全部走 host.net.request
  // ---------------------------------------------------------------------------
  function buildUrlWithParams(url, params) {
    if (!params) return url;
    const pairs = [];
    for (const k of Object.keys(params)) {
      const v = params[k];
      if (v === undefined || v === null) continue;
      pairs.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    if (!pairs.length) return url;
    return url + (url.indexOf('?') === -1 ? '?' : '&') + pairs.join('&');
  }

  // MusicFree 取流脚本常用 responseType:'arraybuffer' 做音频头校验，
  // 需要给它们一个带 length/byteLength 的字节视图（宿主可能只给 bodyText 字符串）。
  function toBytes(raw) {
    if (raw === null || raw === undefined) return new Uint8Array(0);
    if (typeof raw === 'object' && typeof raw.length === 'number') return raw;
    const t = String(raw);
    const out = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i) & 0xff;
    return out;
  }

  function makeAxios(scriptId) {
    async function request(config) {
      const cfg = typeof config === 'string' ? { url: config } : Object.assign({}, config || {});
      let url = str(cfg.url);
      if (!/^https?:\/\//i.test(url) && cfg.baseURL) {
        url = str(cfg.baseURL).replace(/\/+$/, '') + '/' + url.replace(/^\/+/, '');
      }
      if (!/^https?:\/\//i.test(url)) throw new Error('axios: 非法 URL ' + url);
      url = buildUrlWithParams(url, cfg.params);

      const method = str(cfg.method, 'GET').toUpperCase();
      const headers = Object.assign({ 'User-Agent': UA, Accept: '*/*' }, cfg.headers || {});
      const req = { url: url, method: method, headers: headers, timeoutMs: num(cfg.timeout) || 20000 };

      if (cfg.data !== undefined && cfg.data !== null && method !== 'GET' && method !== 'HEAD') {
        if (typeof cfg.data === 'string') {
          req.body = cfg.data;
        } else if (typeof cfg.data === 'object' && !(cfg.data instanceof ArrayBuffer)) {
          const ct = str(headers['Content-Type'] || headers['content-type']).toLowerCase();
          if (ct.indexOf('x-www-form-urlencoded') !== -1) {
            const pairs = [];
            for (const k of Object.keys(cfg.data)) {
              pairs.push(encodeURIComponent(k) + '=' + encodeURIComponent(str(cfg.data[k])));
            }
            req.body = pairs.join('&');
          } else {
            req.body = JSON.stringify(cfg.data);
            if (!ct) headers['Content-Type'] = 'application/json';
          }
        } else {
          req.body = cfg.data;
        }
      }

      let resp;
      try {
        resp = await withTimeout(host.net.request(req), num(cfg.timeout) || 20000, '请求');
      } catch (error) {
        const e = new Error('Network Error: ' + str(error && error.message || error));
        e.isAxiosError = true;
        throw e;
      }

      const status = num(resp && (resp.statusCode || resp.status));
      const rawBody = resp ? resp.body : null;
      const text = resp ? str(resp.bodyText || resp.text || '') : '';
      let data = rawBody;
      const rt = str(cfg.responseType).toLowerCase();
      if (rt === 'arraybuffer' || rt === 'buffer') {
        data = toBytes(rawBody !== null && rawBody !== undefined ? rawBody : text);
      } else if (rawBody === null || rawBody === undefined || typeof rawBody !== 'object') {
        const t = text || str(rawBody);
        try { data = JSON.parse(t); } catch (_) { data = t; }
      }

      const out = {
        data: data,
        status: status,
        statusText: String(status),
        headers: (resp && resp.headers) || {},
        config: cfg,
        request: req
      };
      const validate = cfg.validateStatus;
      const ok = typeof validate === 'function'
        ? validate(status)
        : (status >= 200 && status < 300);
      if (!ok) {
        const err = new Error('Request failed with status code ' + status);
        err.isAxiosError = true;
        err.response = out;
        err.config = cfg;
        throw err;
      }
      return out;
    }

    function instance() {
      const a = function (config) { return request(config); };
      a.request = request;
      a.get = function (url, config) { return request(Object.assign({}, config || {}, { url: url, method: 'GET' })); };
      a.delete = function (url, config) { return request(Object.assign({}, config || {}, { url: url, method: 'DELETE' })); };
      a.head = function (url, config) { return request(Object.assign({}, config || {}, { url: url, method: 'HEAD' })); };
      a.options = function (url, config) { return request(Object.assign({}, config || {}, { url: url, method: 'OPTIONS' })); };
      a.post = function (url, data, config) { return request(Object.assign({}, config || {}, { url: url, data: data, method: 'POST' })); };
      a.put = function (url, data, config) { return request(Object.assign({}, config || {}, { url: url, data: data, method: 'PUT' })); };
      a.patch = function (url, data, config) { return request(Object.assign({}, config || {}, { url: url, data: data, method: 'PATCH' })); };
      a.defaults = { headers: { common: {} }, timeout: 0 };
      a.interceptors = {
        request: { use: function () {}, eject: function () {} },
        response: { use: function () {}, eject: function () {} }
      };
      a.create = function () { return instance(); };
      return a;
    }
    return instance();
  }

  function makeFetch(scriptId) {
    return async function fetchShim(input, init) {
      const cfg = init || {};
      const url = typeof input === 'string' ? input : str(input && input.url);
      const resp = await makeAxios(scriptId)({
        url: url,
        method: str(cfg.method, 'GET').toUpperCase(),
        headers: cfg.headers || {},
        data: cfg.body
      });
      const text = typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data);
      return {
        ok: resp.status >= 200 && resp.status < 300,
        status: resp.status,
        headers: {
          get: function (k) {
            const key = str(k).toLowerCase();
            const hs = resp.headers || {};
            for (const h of Object.keys(hs)) if (h.toLowerCase() === key) return hs[h];
            return null;
          }
        },
        text: async function () { return text; },
        json: async function () { return JSON.parse(text); }
      };
    };
  }

  // ---------------------------------------------------------------------------
  // 脚本实例化：new Function + require 垫片
  // ---------------------------------------------------------------------------
  const loaded = Object.create(null); // id -> { ok, mod, error, deps }
  const scriptSource = Object.create(null); // id -> source text

  function instantiate(sourceText, scriptId) {
    const deps = [];
    const mod = { exports: {} };
    const quietConsole = {
      log: function () {}, info: function () {}, warn: function () {}, error: function () {}, debug: function () {}
    };
    function fakeModule(name) {
      const fn = function () {};
      return new Proxy(fn, {
        get: function (t, k) {
          if (k === 'then') return undefined;
          if (k === Symbol.toPrimitive) return function () { return ''; };
          return fakeModule(name + '.' + String(k));
        },
        apply: function () { return fakeModule(name + '()'); },
        construct: function () { return fakeModule('new ' + name); },
        set: function () { return true; }
      });
    }
    const axiosInst = makeAxios(scriptId);
    const fetchInst = makeFetch(scriptId);
    // 宿主可能没有 AbortController/AbortSignal；MusicFree 脚本常用 AbortSignal.timeout()
    // 做请求超时，这里给一个「永不过期」的最小实现（真正的超时由 axios 垫片负责）。
    const AbortControllerImpl = (typeof AbortController === 'function') ? AbortController : function AbortControllerPolyfill() {
      const listeners = [];
      this.signal = {
        aborted: false,
        reason: null,
        onabort: null,
        addEventListener: function (name, fn) { if (name === 'abort' && typeof fn === 'function') listeners.push(fn); },
        removeEventListener: function (name, fn) {
          if (name !== 'abort') return;
          const i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        }
      };
      this.abort = function () {
        if (this.signal.aborted) return;
        this.signal.aborted = true;
        if (typeof this.signal.onabort === 'function') { try { this.signal.onabort(); } catch (_) {} }
        for (const fn of listeners) { try { fn(); } catch (_) {} }
      };
    };
    const AbortSignalImpl = (typeof AbortSignal !== 'undefined' && AbortSignal && typeof AbortSignal.timeout === 'function')
      ? AbortSignal
      : {
        timeout: function () { return new AbortControllerImpl().signal; },
        abort: function () { const c = new AbortControllerImpl(); c.abort(); return c.signal; }
      };
    const requireShim = function (name) {
      deps.push(name);
      if (name === 'axios') return axiosInst;
      if (name === 'crypto-js' || name === 'qs' || name === 'big-integer' || name === 'cheerio') {
        return fakeModule(name);
      }
      return fakeModule(name);
    };
    const processShim = { env: {}, platform: 'sollin', versions: {} };

    const factory = new Function(
      'module', 'exports', 'require', 'console', 'axios', 'fetch', 'process',
      'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
      'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder',
      'AbortController', 'AbortSignal', 'atob', 'btoa', 'performance',
      sourceText
    );
    factory(
      mod, mod.exports, requireShim, quietConsole, axiosInst, fetchInst, processShim,
      setTimeout, clearTimeout, setInterval, clearInterval,
      URL, URLSearchParams, TextEncoder, TextDecoder,
      AbortControllerImpl,
      AbortSignalImpl,
      typeof atob === 'function' ? atob : undefined,
      typeof btoa === 'function' ? btoa : undefined,
      (typeof performance !== 'undefined' ? performance : undefined)
    );
    let exported = mod.exports;
    if (exported && typeof exported === 'object' && exported.default && typeof exported.default === 'object') {
      exported = exported.default;
    }
    if (!exported || typeof exported !== 'object') throw new Error('脚本没有导出模块');
    if (!exported.platform) throw new Error('脚本缺少 platform 字段，不是 MusicFree 插件');
    const realDeps = deps.filter(function (d, i) { return deps.indexOf(d) === i; });
    return { mod: exported, deps: realDeps };
  }

  async function loadScript(script) {
    if (loaded[script.id] && loaded[script.id].ok) return loaded[script.id];
    let sourceText = scriptSource[script.id];
    if (!sourceText) {
      if (script.url) {
        try {
          const res = await fetchText(script.url);
          sourceText = res.text;
          scriptSource[script.id] = sourceText;
        } catch (error) {
          loaded[script.id] = { ok: false, error: '拉取脚本失败：' + str(error && error.message || error) };
          return loaded[script.id];
        }
      } else {
        loaded[script.id] = { ok: false, error: '脚本源码缺失，请重新导入' };
        return loaded[script.id];
      }
    }
    try {
      const r = instantiate(sourceText, script.id);
      loaded[script.id] = { ok: true, mod: r.mod, deps: r.deps };
      script.deps = r.deps;
      script.platform = str(r.mod.platform || script.platform);
      script.version = str(r.mod.version || script.version);
      log('info', 'MF 音源就绪：' + script.platform + ' v' + script.version + '  依赖=' + r.deps.join(','));
    } catch (error) {
      loaded[script.id] = { ok: false, error: '脚本加载失败：' + str(error && error.message || error) };
      log('warn', 'MF 音源加载失败：' + script.id + ' ' + loaded[script.id].error);
    }
    return loaded[script.id];
  }

  async function activeScripts() {
    const list = await readScripts();
    const out = [];
    for (const s of list) {
      if (s.enabled === false) continue;
      const st = await loadScript(s);
      if (st.ok) out.push({ script: s, mod: st.mod });
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // 网络抓取（导入用）
  // ---------------------------------------------------------------------------
  async function fetchText(url) {
    const resp = await withTimeout(
      host.net.request({
        url: url,
        method: 'GET',
        headers: { 'User-Agent': UA, Accept: '*/*' },
        timeoutMs: LOAD_TIMEOUT_MS,
        followRedirects: true
      }),
      LOAD_TIMEOUT_MS,
      '拉取脚本'
    );
    const status = num(resp && (resp.statusCode || resp.status));
    if (status < 200 || status >= 300) throw new Error('HTTP ' + status);
    const text = str((resp && (resp.bodyText || resp.text)) || '') ||
      (resp && resp.body && typeof resp.body === 'string' ? resp.body : '');
    if (!text) throw new Error('响应为空');
    return { text: text, finalUrl: str((resp && (resp.finalUrl || resp.url)) || url) };
  }

  function isSubscriptionJson(text) {
    const t = str(text).trim();
    if (!t || (t.charAt(0) !== '{' && t.charAt(0) !== '[')) return null;
    let json;
    try { json = JSON.parse(t); } catch (_) { return null; }
    const list = Array.isArray(json) ? json : (json.plugins || json.sources || json.list || null);
    if (!Array.isArray(list)) return null;
    const entries = list.filter(function (it) { return it && (it.url || it.srcUrl); });
    if (!entries.length) return null;
    return entries.map(function (it) {
      return { name: str(it.name || it.title || ''), url: str(it.url || it.srcUrl), version: str(it.version) };
    });
  }

  async function importFromUrl(url) {
    const target = str(url).trim();
    if (!/^https?:\/\//i.test(target)) return { ok: false, error: '请输入 http/https 地址' };
    let fetched;
    try {
      fetched = await fetchText(target);
    } catch (error) {
      return { ok: false, error: '拉取失败：' + str(error && error.message || error) };
    }
    const sub = isSubscriptionJson(fetched.text);
    if (sub) {
      let ok = 0;
      const fails = [];
      for (const entry of sub) {
        const r = await importSingle(entry.url, entry.name);
        if (r.ok) ok++;
        else fails.push((entry.name || entry.url) + '：' + r.error);
      }
      return { ok: ok > 0, subscription: true, total: sub.length, imported: ok, fails: fails };
    }
    return importSingle(fetched.finalUrl || target, '');
  }

  async function importSingle(url, hintName) {
    const target = str(url).trim();
    if (!/^https?:\/\//i.test(target)) return { ok: false, error: '非法地址' };
    let fetched;
    try {
      fetched = await fetchText(target);
    } catch (error) {
      return { ok: false, error: '拉取失败：' + str(error && error.message || error) };
    }
    if (isSubscriptionJson(fetched.text)) return { ok: false, error: '这是订阅 JSON，不是单个脚本' };
    const id = 'mf_' + hashId(target);
    let result;
    try {
      result = instantiate(fetched.text, id);
    } catch (error) {
      return { ok: false, error: str(error && error.message || error) };
    }
    const badDeps = result.deps.filter(function (d) {
      return ['cheerio', 'crypto-js', 'qs', 'big-integer', 'lodash', 'jsdom'].indexOf(d) !== -1;
    });
    const list = await readScripts();
    const existing = list.filter(function (s) { return s.id === id; })[0];
    const entry = {
      id: id,
      platform: str(result.mod.platform || hintName || id),
      version: str(result.mod.version || ''),
      author: str(result.mod.author || ''),
      name: str(result.mod.name || result.mod.platform || hintName || id),
      url: fetched.finalUrl || target,
      enabled: existing ? existing.enabled !== false : true,
      importedAt: Date.now(),
      deps: result.deps,
      unsupportedDeps: badDeps
    };
    if (existing) {
      for (let i = 0; i < list.length; i++) if (list[i].id === id) list[i] = entry;
    } else {
      list.push(entry);
    }
    scriptSource[id] = fetched.text;
    loaded[id] = { ok: true, mod: result.mod, deps: result.deps };
    await writeScripts(list);
    log('info', 'MF 音源已导入：' + entry.platform + ' v' + entry.version);
    return {
      ok: true,
      script: entry,
      warning: badDeps.length ? ('依赖 ' + badDeps.join('/') + '，本插件只提供 axios 垫片，可能无法取流') : ''
    };
  }

  // ---------------------------------------------------------------------------
  // MusicFree item → Sollin 模型
  // ---------------------------------------------------------------------------
  function scriptById(id) {
    const list = scriptsCache || [];
    return list.filter(function (s) { return s.id === id; })[0] || null;
  }

  function trackFromItem(item, scriptId) {
    const it = item || {};
    const id = str(it.id);
    if (!id) return null;
    const durationSec = num(it.duration);
    const src = sourceOf(scriptById(scriptId));
    return {
      id: src + ':' + scriptId + ':' + hashId(id),
      sourceId: src,
      title: plainText(it.title || it.name || ''),
      artist: plainText(it.artist || it.singer || ''),
      durationMs: durationSec > 0 ? durationSec * 1000 : 0,
      coverUrl: str(it.artwork || it.coverImg || it.cover || '') || undefined,
      pluginExtra: {
        mfScript: scriptId,
        mfId: id,
        mfTitle: plainText(it.title || it.name || ''),
        mfArtist: plainText(it.artist || it.singer || ''),
        mfArtwork: str(it.artwork || ''),
        // MusicFree 的 getMediaSource 往往依赖原始条目的完整字段（如 url / album / extra），
        // 这里把原对象一并留存，取流时原样回传。
        mfItem: it
      }
    };
  }

  function albumFromItem(item, scriptId) {
    const it = item || {};
    const id = str(it.id);
    if (!id) return null;
    const src = sourceOf(scriptById(scriptId));
    return {
      albumId: src + '_album_' + hashId(scriptId + id),
      sourceId: src,
      title: plainText(it.title || it.name || ''),
      cover: str(it.artwork || it.coverImg || ''),
      anchorName: plainText(it.artist || ''),
      trackCount: 0,
      playCount: 0,
      intro: plainText(it.description || ''),
      pluginExtra: { mfScript: scriptId, mfId: id, mfTitle: plainText(it.title || ''), mfItem: it }
    };
  }
  function albumItemOf(extra, fallback) {
    const src = (extra && extra.mfItem && typeof extra.mfItem === 'object') ? extra.mfItem : {};
    return Object.assign({}, src, fallback || {});
  }

  function pickQuality(mod, preferred) {
    const list = Array.isArray(mod && mod.supportedQualities) ? mod.supportedQualities.slice() : [];
    if (!list.length) return preferred || '64k';
    const prefs = [preferred].concat(QUALITY_ORDER).filter(Boolean);
    for (const q of prefs) {
      if (list.indexOf(q) !== -1) return q;
    }
    return list[0];
  }

  // ---------------------------------------------------------------------------
  // UI 块
  // ---------------------------------------------------------------------------
  function chipsBar(id, chips, title) {
    const b = { id: id, type: 'chips_bar', chips: chips };
    if (title) b.title = title;
    return b;
  }
  function mediaList(id, title, items) {
    return { id: id, type: 'media_list', title: title, items: items };
  }
  function emptyState(id, title, subtitle) {
    return {
      id: id,
      type: 'layout',
      root: {
        type: 'column', gap: 8, padding: 20, radius: 16, background: '#1A1A1E',
        children: [
          { type: 'text', text: title, color: '#FFFFFF', fontSize: 16, bold: true },
          { type: 'text', text: subtitle, color: '#9AA0A6', fontSize: 13 }
        ]
      }
    };
  }

  async function buildManagePage() {
    const list = await readScripts();
    const blocks = [];
    blocks.push({
      id: 'mf_import',
      type: 'prompt_input',
      title: '导入 MusicFree 订阅或脚本',
      placeholder: 'radio.json 订阅地址，或单个 xxx.plugin.js 直链',
      submitActionId: 'mfImport',
      submitLabel: '导入'
    });
    blocks.push(chipsBar('mf_manage_tools', [
      { id: 'mf_refresh', label: '刷新状态', selected: false, actionId: 'mfRefresh', payload: {} }
    ]));
    if (!list.length) {
      blocks.push(emptyState('mf_empty', '还没有导入任何 MusicFree 音源',
        '粘贴订阅 JSON 可一次导入全部；单个 *.plugin.js 只导入一个。仅支持只依赖 axios 的脚本。'));
    } else {
      blocks.push(mediaList('mf_scripts', '已导入音源（' + list.length + ' 个）',
        list.map(function (s) {
          const st = loaded[s.id];
          const state = s.enabled === false ? '已停用' : (st && st.ok ? '可用' : (st && st.error ? '加载失败' : '未加载'));
          const parts = [s.version ? 'v' + s.version : '', state];
          if (s.unsupportedDeps && s.unsupportedDeps.length) parts.push('依赖 ' + s.unsupportedDeps.join('/'));
          return {
            id: 'mf_row_' + s.id,
            title: s.platform || s.name || s.id,
            subtitle: parts.filter(Boolean).join(' · '),
            actionId: 'mfToggle',
            payload: { id: s.id }
          };
        })
      ));
      blocks.push(chipsBar('mf_script_ops', [
        { id: 'mf_update_all', label: '全部更新', selected: false, actionId: 'mfUpdateAll', payload: {} },
        { id: 'mf_delete_all', label: '全部删除', selected: false, actionId: 'mfDeleteAll', payload: {} }
      ]));
    }
    return {
      id: 'mf_manage_' + PAGE_REV,
      title: 'MusicFree 音源',
      subtitle: list.length ? (list.length + ' 个音源') : '未导入',
      currentPath: '/mf',
      blocks: blocks
    };
  }

  async function buildAlbumPage(scriptId, mfAlbumId, title, cover, mfItem) {
    const script = await findScript(scriptId);
    if (!script) return emptyState('mf_album_missing', '音源不存在', '请回管理页重新导入');
    const st = await loadScript(script);
    if (!st.ok) return emptyState('mf_album_err', '音源加载失败', st.error || '');
    const mod = st.mod;
    if (typeof mod.getAlbumInfo !== 'function') {
      return emptyState('mf_album_na', '该音源不支持专辑', script.platform || '');
    }
    let res;
    try {
      const albumArg = albumItemOf({ mfItem: mfItem }, { id: mfAlbumId, title: title || '', artwork: cover || '' });
      res = await withTimeout(mod.getAlbumInfo(albumArg, 1), CALL_TIMEOUT_MS, '拉取专辑');
    } catch (error) {
      return emptyState('mf_album_err', '拉取专辑失败', str(error && error.message || error));
    }
    const list = (res && (res.musicList || res.data)) || [];
    const items = [];
    for (const it of list) {
      const t = trackFromItem(it, scriptId);
      if (!t) continue;
      items.push({
        id: t.id, title: t.title, subtitle: t.artist, coverUrl: t.coverUrl,
        track: t, actionId: 'mfPlay', payload: { track: t }
      });
    }
    return {
      id: 'mf_album_' + hashId(scriptId + mfAlbumId) + '_' + PAGE_REV,
      title: plainText(title || '专辑'),
      subtitle: (script.platform || '') + ' · ' + items.length + ' 首',
      currentPath: '/mf/album/' + hashId(scriptId + mfAlbumId),
      headerActions: [{ id: 'mf_back', actionId: 'mfManage', label: '返回', iconName: 'back', payload: {} }],
      blocks: items.length ? [mediaList('mf_album_list', plainText(title || ''), items)] : [emptyState('mf_album_empty', '专辑为空', '该音源没有返回曲目')]
    };
  }

  async function buildTopListPage(scriptId, listId, listTitle, page) {
    const script = await findScript(scriptId);
    if (!script) return emptyState('mf_top_missing', '音源不存在', '');
    const st = await loadScript(script);
    if (!st.ok) return emptyState('mf_top_err', '音源加载失败', st.error || '');
    const mod = st.mod;
    if (typeof mod.getTopListDetail !== 'function') return emptyState('mf_top_na', '该音源不支持榜单', script.platform || '');
    let res;
    try {
      res = await withTimeout(mod.getTopListDetail({ id: listId, title: listTitle || '' }, page || 1), CALL_TIMEOUT_MS, '拉取榜单');
    } catch (error) {
      return emptyState('mf_top_err', '拉取榜单失败', str(error && error.message || error));
    }
    const list = (res && (res.musicList || res.data)) || [];
    const items = [];
    for (const it of list) {
      const t = trackFromItem(it, scriptId);
      if (!t) continue;
      items.push({ id: t.id, title: t.title, subtitle: t.artist, coverUrl: t.coverUrl, track: t, actionId: 'mfPlay', payload: { track: t } });
    }
    return {
      id: 'mf_top_' + hashId(scriptId + listId) + '_' + PAGE_REV,
      title: plainText(listTitle || '榜单'),
      subtitle: (script.platform || '') + ' · ' + items.length + ' 首',
      currentPath: '/mf/top/' + hashId(scriptId + listId),
      headerActions: [{ id: 'mf_back', actionId: 'mfManage', label: '返回', iconName: 'back', payload: {} }],
      blocks: items.length ? [mediaList('mf_top_list', plainText(listTitle || ''), items)] : [emptyState('mf_top_empty', '榜单为空', '')]
    };
  }

  // ---------------------------------------------------------------------------
  // 插件对象
  // ---------------------------------------------------------------------------
  const plugin = {
    async onActivate() {
      try {
        const list = await readScripts();
        log('info', 'MusicFree 音源桥接已加载，已导入 ' + list.length + ' 个音源');
      } catch (_) {}
      return { ok: true };
    },

    async onSettingsChanged() {},

    async testConnection() {
      const active = await activeScripts();
      if (!active.length) return { ok: false, message: '还没有可用音源，请先在「MF 音源」页导入' };
      return { ok: true, message: '已加载 ' + active.length + ' 个 MusicFree 音源：' + active.map(function (a) { return a.script.platform; }).join('、') };
    },

    async getSupportedQualities() {
      return QUALITY_ORDER.slice();
    },

    async getHomeSections() {
      const active = await activeScripts();
      if (!active.length) {
        return [emptyState('mf_home_empty', 'MusicFree 音源未就绪',
          '在「MF 音源」库页粘贴订阅地址（如 radio.json）即可一次导入多个音源')];
      }
      const blocks = [];
      for (const entry of active.slice(0, 6)) {
        const mod = entry.mod;
        if (typeof mod.getTopLists !== 'function') continue;
        let lists;
        try {
          lists = await withTimeout(mod.getTopLists(), 15000, '拉取榜单目录');
        } catch (_) { continue; }
        const flat = [];
        for (const group of (lists || [])) {
          const data = (group && group.data) || [];
          for (const it of data.slice(0, 8)) {
            flat.push({ group: plainText(group && group.title || ''), item: it });
          }
        }
        if (!flat.length) continue;
        blocks.push(chipsBar('mf_tops_' + entry.script.id, flat.map(function (x, i) {
          return {
            id: 'mf_top_chip_' + hashId(entry.script.id + str(x.item && x.item.id)) + '_' + i,
            label: plainText(x.item && x.item.title || '榜单'),
            selected: false,
            actionId: 'mfOpenTop',
            payload: { scriptId: entry.script.id, listId: str(x.item && x.item.id), title: plainText(x.item && x.item.title || '') }
          };
        }), entry.script.platform || '榜单'));
      }
      if (!blocks.length) {
        blocks.push(emptyState('mf_home_empty', '音源没有提供榜单', '仍可直接搜索使用'));
      }
      return blocks;
    },

    async getLibraryPage(args) {
      const path = str(args && args.path);
      if (path.indexOf('/mf/album/') === 0) {
        const parts = path.split('/');
        const sid = str(args && args.scriptId);
        return buildManagePage();
      }
      return buildManagePage();
    },

    async getHotSearch() {
      return { words: [] };
    },

    async getSearchTips(args) {
      return { tips: [] };
    },

    async search(args) {
      const query = str(args && args.query).trim();
      const rawType = str(args && args.type, 'album').toLowerCase();
      const type = (rawType === 'song' || rawType === 'track' || rawType === 'music') ? 'music' : 'album';
      const page = Math.max(1, num(args && args.page) || 1);
      // 宿主按音源调用时会带 source/sourceId，只在该音源内搜
      const wantSource = str(args && (args.source || args.sourceId || args.platform));
      const empty = { tracks: [], albums: [], artists: [], playlists: [], total: 0, hasMore: false };
      if (!query) return empty;

      const active = await activeScripts();
      if (!active.length) return empty;

      const tracks = [];
      const albums = [];
      let anyMore = false;
      for (const entry of active) {
        const mod = entry.mod;
        if (typeof mod.search !== 'function') continue;
        if (wantSource && wantSource !== SOURCE && sourceOf(entry.script) !== wantSource) continue;
        const supported = Array.isArray(mod.supportedSearchType) ? mod.supportedSearchType : ['music'];
        const useType = supported.indexOf(type) !== -1 ? type : supported[0];
        let res;
        try {
          res = await withTimeout(mod.search(query, page, useType), CALL_TIMEOUT_MS, '搜索');
        } catch (error) {
          log('warn', 'MF 搜索失败 ' + entry.script.platform + '：' + str(error && error.message || error));
          continue;
        }
        const data = (res && (res.data || res.musicList)) || [];
        if (res && res.isEnd === false) anyMore = true;
        for (const it of data) {
          if (useType === 'album') {
            const a = albumFromItem(it, entry.script.id);
            if (a) albums.push(a);
          } else {
            const t = trackFromItem(it, entry.script.id);
            if (t) tracks.push(t);
          }
        }
      }
      const total = tracks.length + albums.length;
      return {
        tracks: tracks,
        albums: albums,
        artists: [],
        playlists: albums.slice(),
        total: total,
        hasMore: anyMore
      };
    },

    async resolveStream(args) {
      const track = args && args.track;
      if (!track) return null;
      const extra = track.pluginExtra || {};
      let scriptId = str(extra.mfScript);
      const mfId = str(extra.mfId);
      if (!scriptId) {
        // 老曲目可能没带 mfScript，按 sourceId 反查
        const want = str(track.sourceId);
        const list = await readScripts();
        const hit = list.filter(function (s) { return sourceOf(s) === want; })[0];
        scriptId = hit ? hit.id : '';
      }
      if (!scriptId || !mfId) return null;
      const script = await findScript(scriptId);
      if (!script) return null;
      const st = await loadScript(script);
      if (!st.ok) return null;
      const mod = st.mod;
      if (typeof mod.getMediaSource !== 'function') return null;

      const mediaItem = Object.assign(
        {},
        (extra.mfItem && typeof extra.mfItem === 'object') ? extra.mfItem : {},
        {
          id: mfId,
          title: str(extra.mfTitle || track.title),
          artist: str(extra.mfArtist || track.artist),
          artwork: str(extra.mfArtwork || track.coverUrl)
        }
      );
      const tried = [];
      let url = '';
      const qualities = [];
      const pref = pickQuality(mod, 'highest');
      qualities.push(pref);
      for (const q of QUALITY_ORDER) if (qualities.indexOf(q) === -1) qualities.push(q);
      for (const q of qualities) {
        try {
          const r = await withTimeout(mod.getMediaSource(mediaItem, q), CALL_TIMEOUT_MS, '取流');
          const candidate = typeof r === 'string' ? r : (r && (r.url || (r.data && r.data.url)));
          if (candidate && /^https?:\/\//i.test(str(candidate))) { url = str(candidate); break; }
          tried.push(q + ':空');
        } catch (error) {
          tried.push(q + ':' + str(error && error.message || error).slice(0, 40));
        }
      }
      if (!url) {
        log('warn', 'MF 取流失败 ' + script.platform + '：' + tried.join(' | '));
        return null;
      }
      const clean = url.split('#')[0];
      const ext = /\.m3u8(\?|$)/i.test(clean) ? 'm3u8' : (/\.m4a(\?|$)/i.test(clean) ? 'm4a' : (/\.flac(\?|$)/i.test(clean) ? 'flac' : 'mp3'));
      const mime = ext === 'm3u8' ? 'application/vnd.apple.mpegurl' : (ext === 'm4a' ? 'audio/mp4' : (ext === 'flac' ? 'audio/flac' : 'audio/mpeg'));
      return {
        url: clean,
        quality: 'standard',
        requestedQuality: pref,
        mimeType: mime,
        fileExtension: ext,
        downloadUrl: clean,
        expiresAtMs: Date.now() + 30 * 60 * 1000,
        cacheKey: 'mf_' + scriptId + '_' + hashId(mfId)
      };
    },

    async getLyrics(args) {
      const track = args && args.track;
      if (!track) return null;
      const extra = track.pluginExtra || {};
      const scriptId = str(extra.mfScript);
      const mfId = str(extra.mfId);
      if (!scriptId || !mfId) return null;
      const script = await findScript(scriptId);
      if (!script) return null;
      const st = await loadScript(script);
      if (!st.ok || typeof st.mod.getLyric !== 'function') return null;
      try {
        const lyric = await withTimeout(
          st.mod.getLyric({ id: mfId, title: str(extra.mfTitle), artist: str(extra.mfArtist) }),
          15000, '拉取歌词'
        );
        if (!lyric) return null;
        const text = typeof lyric === 'string' ? lyric : str(lyric.rawLrc || lyric.lyric || lyric.lrc || '');
        if (!text) return null;
        return { rawLrc: text, lrc: text };
      } catch (_) { return null; }
    },

    async invokeAction(args) {
      const actionId = str(args && args.actionId);
      const payload = (args && args.payload) || {};

      if (actionId === 'mfImport') {
        const url = str(payload.query || payload.text || payload.value || payload.input || payload.url).trim();
        if (!url) return { toast: '请输入订阅地址或脚本直链' };
        const res = await importFromUrl(url);
        if (res.subscription) {
          const msg = '订阅导入完成：成功 ' + res.imported + ' / ' + res.total +
            (res.fails && res.fails.length ? '，失败 ' + res.fails.length : '');
          return { toast: msg, page: await buildManagePage() };
        }
        if (!res.ok) return { toast: '导入失败：' + res.error, page: await buildManagePage() };
        return {
          toast: '已导入 ' + res.script.platform + ' v' + res.script.version + (res.warning ? '（' + res.warning + '）' : ''),
          page: await buildManagePage()
        };
      }

      if (actionId === 'mfManage' || actionId === 'mfRefresh') {
        return { page: await buildManagePage() };
      }

      if (actionId === 'mfToggle') {
        const id = str(payload.id);
        const list = await readScripts();
        let changed = null;
        for (const s of list) {
          if (s.id === id) { s.enabled = s.enabled === false; changed = s; }
        }
        await writeScripts(list);
        return {
          toast: changed ? ((changed.platform || id) + (changed.enabled === false ? ' 已停用' : ' 已启用')) : '音源不存在',
          page: await buildManagePage()
        };
      }

      if (actionId === 'mfUpdateAll') {
        const list = await readScripts();
        let ok = 0;
        const fails = [];
        for (const s of list) {
          if (!s.url) { fails.push((s.platform || s.id) + '：无来源地址'); continue; }
          const r = await importSingle(s.url, s.platform);
          if (r.ok) ok++; else fails.push((s.platform || s.id) + '：' + r.error);
        }
        return {
          toast: '更新完成：成功 ' + ok + (fails.length ? '，失败 ' + fails.length : ''),
          page: await buildManagePage()
        };
      }

      if (actionId === 'mfDeleteAll') {
        const list = await readScripts();
        for (const s of list) {
          delete loaded[s.id];
          delete scriptSource[s.id];
        }
        await writeScripts([]);
        return { toast: '已清空全部音源', page: await buildManagePage() };
      }

      if (actionId === 'mfOpenTop') {
        return { page: await buildTopListPage(str(payload.scriptId), str(payload.listId), str(payload.title), num(payload.page) || 1) };
      }

      if (actionId === 'mfOpenAlbum') {
        return { page: await buildAlbumPage(str(payload.scriptId), str(payload.mfId), str(payload.title), str(payload.cover), payload.mfItem) };
      }

      if (actionId === 'mfPlay') {
        const track = payload.track;
        if (!track) return { toast: '缺少曲目信息' };
        return { playTracks: [track], startIndex: 0 };
      }

      return { toast: '未知操作：' + actionId };
    }
  };

  globalThis.sollinPlugin = plugin;

  // ---------------------------------------------------------------------------
  // NAV-FLAT：页面栈收敛 + 稳定 page.id
  // ---------------------------------------------------------------------------
  (function () {
    const p = globalThis.sollinPlugin;
    if (!p || p.__navFlat) return;
    function stabilize(page) {
      if (!page || typeof page !== 'object') return page;
      if (typeof page.id === 'string') page.id = page.id.replace(/_\d{10,13}$/, '');
      if (typeof page.currentPath === 'string') page.currentPath = page.currentPath.replace(/\/\d{10,13}$/, '');
      return page;
    }
    if (typeof p.getLibraryPage === 'function') {
      const rawLib = p.getLibraryPage.bind(p);
      p.getLibraryPage = async function () {
        const page = stabilize(await rawLib.apply(p, arguments));
        return page;
      };
    }
    if (typeof p.invokeAction === 'function') {
      const rawAct = p.invokeAction.bind(p);
      p.invokeAction = async function () {
        const res = await rawAct.apply(p, arguments);
        if (res && res.page) {
          stabilize(res.page);
          if (res.replacePage === undefined) res.replacePage = true;
        }
        return res;
      };
    }
    p.__navFlat = true;
  })();
})();
