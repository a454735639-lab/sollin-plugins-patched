(function () {
  const SOURCE_ID = 'am';
  const APPLE_ORIGIN = 'https://music.apple.com';
  const API_ORIGIN = 'https://amp-api.music.apple.com';
  const DEFAULT_API_ORIGIN = 'https://source.shiqianjiang.cn';
  const DEFAULT_STOREFRONT = 'cn';
  const DEFAULT_LOCALE = 'zh-CN';
  const TOKEN_TTL_MS = 45 * 60 * 1000;
  const STOREFRONTS = [
    { id: 'cn', label: '中国大陆' },
    { id: 'hk', label: '香港' },
    { id: 'tw', label: '台湾' },
    { id: 'us', label: '美国' },
    { id: 'jp', label: '日本' },
    { id: 'kr', label: '韩国' },
    { id: 'sg', label: '新加坡' },
    { id: 'gb', label: '英国' },
    { id: 'ca', label: '加拿大' },
    { id: 'au', label: '澳大利亚' },
    { id: 'de', label: '德国' },
    { id: 'fr', label: '法国' }
  ];
  const FEATURED_CHART_REGIONS = [
    { id: 'cn', label: '中国大陆' },
    { id: 'hk', label: '香港' },
    { id: 'tw', label: '台湾' },
    { id: 'us', label: '美国' },
    { id: 'jp', label: '日本' },
    { id: 'kr', label: '韩国' },
    { id: 'gb', label: '英国' },
    { id: 'sg', label: '新加坡' }
  ];
  const PLAYLIST_THEMES = [
    { id: 'all', label: '精选推荐', term: '' },
    { id: 'theme:华语', label: '华语', term: '华语' },
    { id: 'theme:粤语', label: '粤语', term: '粤语' },
    { id: 'theme:K-Pop', label: 'K-Pop', term: 'K-Pop' },
    { id: 'theme:日语', label: '日语', term: '日语' },
    { id: 'theme:欧美', label: '欧美', term: '欧美' },
    { id: 'theme:爵士', label: '爵士', term: '爵士' },
    { id: 'theme:古典', label: '古典', term: '古典' },
    { id: 'theme:电子', label: '电子', term: '电子' },
    { id: 'theme:嘻哈', label: '嘻哈', term: '嘻哈' },
    { id: 'theme:Lo-Fi', label: 'Lo-Fi', term: 'Lo-Fi' },
    { id: 'theme:健身', label: '健身', term: '健身' },
    { id: 'theme:睡眠', label: '睡眠', term: '睡眠' },
    { id: 'theme:学习', label: '学习', term: '学习' },
    { id: 'theme:儿歌', label: '儿歌', term: '儿歌' },
    { id: 'theme:圣诞', label: '圣诞', term: '圣诞' }
  ];
  const KV_PLAYLIST_THEME = 'am_playlist_theme_v1';

  const KV_STOREFRONT = 'storefront';
  const KV_TOKEN_CACHE = 'am_token_cache_v1';
  const KV_API_ORIGIN = 'apiOrigin';
  const SECRET_API_KEY = 'apiKey';
  const ACCOUNT_SECRET_KEY = 'am_account_cred';

  const LOGIN_METHODS = [
    { id: 'web', label: 'Apple Music 网页登录', kind: 'web', subtitle: '在网页中登录 Apple ID 自动提取 media-user-token' },
    { id: 'cookie', label: '导入 Token / Cookie', kind: 'cookie', subtitle: '手动粘贴 media-user-token 或完整 Cookie' }
  ];

  const cachedLibraryCollections = Object.create(null);

  function maskId(id) {
    const s = String(id || '').trim();
    if (!s) return '';
    if (s.length <= 8) return s;
    return s.slice(0, 4) + '…' + s.slice(-4);
  }

  function parseCookieMap(raw) {
    const out = {};
    const str = String(raw || '').trim();
    if (!str) return out;
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        const obj = JSON.parse(str);
        if (obj && typeof obj === 'object') {
          for (const k of Object.keys(obj)) {
            if (obj[k] != null && obj[k] !== '') out[k] = String(obj[k]);
          }
          return out;
        }
      } catch (_) {}
    }
    for (const part of str.split(/[;\n]+/)) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k && v) out[k] = v;
    }
    return out;
  }

  async function loadAccountCred() {
    if (!host.storage || !host.storage.secretGet) return null;
    try {
      const raw = await host.storage.secretGet(ACCOUNT_SECRET_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.mediaUserToken) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function saveAccountCred(cred) {
    if (!host.storage || !host.storage.secretSet) return;
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
  }

  async function clearAccountCred() {
    if (host.storage && host.storage.secretDelete) {
      await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
    }
  }

  const BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

  let tokenCache = null;
  let tokenInFlight = null;
  const cache = {
    playlists: Object.create(null),
    themePlaylists: Object.create(null),
    playlistDetails: Object.create(null),
    playlistStorefronts: Object.create(null),
    genres: Object.create(null),
    charts: Object.create(null),
    chartTracks: Object.create(null),
    albums: Object.create(null),
    artists: Object.create(null)
  };

  function getRegionLabel(sf) {
    for (let i = 0; i < STOREFRONTS.length; i++) {
      if (STOREFRONTS[i].id === sf) return STOREFRONTS[i].label;
    }
    return String(sf || 'cn').toUpperCase();
  }

  // 宿主 KV 为异步：模块加载即预读种子，sync 读取走 memo。
  let amThemeMemo = null;
  let amStorefrontMemo = null;
  Promise.resolve()
    .then(() => host.storage.kvGet(KV_PLAYLIST_THEME))
    .then((raw) => { amThemeMemo = String(raw || 'all').trim(); })
    .catch(() => { amThemeMemo = 'all'; });
  Promise.resolve()
    .then(() => host.storage.kvGet(KV_STOREFRONT))
    .then((raw) => {
      const clean = String(raw || '').trim().toLowerCase();
      amStorefrontMemo = isValidStorefront(clean) ? clean : DEFAULT_STOREFRONT;
    })
    .catch(() => { amStorefrontMemo = DEFAULT_STOREFRONT; });

  function getSelectedTheme() {
    const raw = amThemeMemo !== null ? amThemeMemo : 'all';
    for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
      if (PLAYLIST_THEMES[i].id === raw) return raw;
    }
    return 'all';
  }

  function setSelectedTheme(themeId) {
    const raw = String(themeId || 'all').trim();
    for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
      if (PLAYLIST_THEMES[i].id === raw) {
        amThemeMemo = raw;
        host.storage.kvSet(KV_PLAYLIST_THEME, raw);
        return raw;
      }
    }
    return getSelectedTheme();
  }

  function isValidStorefront(sf) {
    return /^[a-z]{2}$/.test(String(sf || '').trim().toLowerCase());
  }

  function getStorefront() {
    if (amStorefrontMemo !== null) return amStorefrontMemo;
    return DEFAULT_STOREFRONT;
  }

  function setStorefront(sf) {
    const clean = String(sf || '').trim().toLowerCase();
    if (isValidStorefront(clean)) {
      amStorefrontMemo = clean;
      host.storage.kvSet(KV_STOREFRONT, clean);
      return clean;
    }
    return getStorefront();
  }

  function buildQuery(params) {
    if (!params || typeof params !== 'object') return '';
    const parts = [];
    const keys = Object.keys(params);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = params[k];
      if (v === undefined || v === null || v === '') continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.join('&');
  }

  function decodeBase64UrlJson(segment) {
    try {
      let b64 = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4 !== 0) b64 += '=';
      const bytes = host.utils.buffer.from(b64, 'base64');
      const text = host.utils.buffer.bufToString(bytes, 'utf8');
      return JSON.parse(text);
    } catch (_) {
      return null;
    }
  }

  function extractMainScriptUrl(html) {
    const match = /<script[^>]+src="(\/assets\/index[^"]+\.js)"/.exec(String(html || ''));
    if (!match || !match[1]) return null;
    const path = match[1].startsWith('/') ? match[1] : '/' + match[1];
    return APPLE_ORIGIN + path;
  }

  function extractDeveloperToken(scriptText) {
    const tokens = String(scriptText || '').match(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g);
    if (!tokens || !tokens.length) return null;
    for (let i = 0; i < tokens.length; i++) {
      const parts = tokens[i].split('.');
      if (parts.length !== 3) continue;
      const payload = decodeBase64UrlJson(parts[1]);
      if (payload && payload.iss === 'AMPWebPlay') {
        return tokens[i];
      }
    }
    return tokens[0];
  }

  async function loadPersistedToken(sf) {
    if (tokenCache && tokenCache.storefront === sf && tokenCache.expiresAt > Date.now()) {
      return tokenCache;
    }
    try {
      const raw = await host.storage.kvGet(KV_TOKEN_CACHE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.token && parsed.storefront === sf && Number(parsed.expiresAt || 0) > Date.now()) {
        tokenCache = parsed;
        return tokenCache;
      }
    } catch (_) {}
    return null;
  }

  function invalidateToken() {
    tokenCache = null;
    try {
      host.storage.kvDelete(KV_TOKEN_CACHE);
    } catch (_) {}
  }

  async function fetchDeveloperToken(sf) {
    const htmlResp = await host.net.request({
      url: APPLE_ORIGIN + '/' + sf + '/browse',
      method: 'GET',
      timeoutMs: 20000,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/javascript,*/*'
      }
    });
    if (htmlResp.statusCode >= 400 || !htmlResp.bodyText) {
      throw new Error('Apple Music 网页请求失败 (' + htmlResp.statusCode + ')');
    }
    const scriptUrl = extractMainScriptUrl(htmlResp.bodyText);
    if (!scriptUrl) {
      throw new Error('无法定位 Apple Music 网页主脚本');
    }
    const jsResp = await host.net.request({
      url: scriptUrl,
      method: 'GET',
      timeoutMs: 30000,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/javascript,*/*'
      }
    });
    if (jsResp.statusCode >= 400 || !jsResp.bodyText) {
      throw new Error('Apple Music 主脚本加载失败 (' + jsResp.statusCode + ')');
    }
    const token = extractDeveloperToken(jsResp.bodyText);
    if (!token) {
      throw new Error('无法从 Apple Music 网页脚本提取开发者令牌');
    }
    const entry = {
      token,
      storefront: sf,
      expiresAt: Date.now() + TOKEN_TTL_MS
    };
    tokenCache = entry;
    try {
      host.storage.kvSet(KV_TOKEN_CACHE, JSON.stringify(entry));
    } catch (_) {}
    return entry;
  }

  async function ensureToken(sf, forceRefresh) {
    if (!forceRefresh) {
      const existing = await loadPersistedToken(sf);
      if (existing) return existing.token;
    }
    if (tokenInFlight && tokenInFlight.storefront === sf) {
      const entry = await tokenInFlight.promise;
      return entry.token;
    }
    const promise = fetchDeveloperToken(sf).finally(function () {
      if (tokenInFlight && tokenInFlight.promise === promise) {
        tokenInFlight = null;
      }
    });
    tokenInFlight = { storefront: sf, promise };
    const entry = await promise;
    return entry.token;
  }

  async function catalogGet(sf, path, query, retry) {
    const token = await ensureToken(sf, Boolean(retry));
    const qs = buildQuery(query);
    const url = API_ORIGIN + path + (qs ? '?' + qs : '');
    const resp = await host.net.request({
      url,
      method: 'GET',
      timeoutMs: 20000,
      headers: {
        Authorization: 'Bearer ' + token,
        Origin: APPLE_ORIGIN,
        Referer: APPLE_ORIGIN + '/',
        'User-Agent': BROWSER_UA,
        Accept: 'application/json'
      }
    });
    if ((resp.statusCode === 401 || resp.statusCode === 403) && !retry) {
      invalidateToken();
      return catalogGet(sf, path, query, true);
    }
    if (resp.statusCode === 404) {
      throw new Error('Apple Music 未找到该内容 (404)');
    }
    if (resp.statusCode >= 400) {
      throw new Error('Apple Music 接口请求失败 (' + resp.statusCode + ')');
    }
    if (resp.body && typeof resp.body === 'object') return resp.body;
    try {
      return JSON.parse(resp.bodyText || '{}');
    } catch (_) {
      throw new Error('Apple Music 返回了无效的 JSON 响应');
    }
  }

  async function userApiRequest(method, path, query, bodyObj, credOverride, retry) {
    const cred = credOverride || (await loadAccountCred());
    if (!cred || !cred.mediaUserToken) {
      throw new Error('请先登录 Apple Music 账号');
    }
    const sf = (cred.storefront && isValidStorefront(cred.storefront)) ? cred.storefront : getStorefront();
    const devToken = await ensureToken(sf, Boolean(retry));
    const qs = buildQuery(query);
    const fullUrl = path.startsWith('http') ? path : (API_ORIGIN + path + (qs ? (path.indexOf('?') >= 0 ? '&' : '?') + qs : ''));
    const headers = {
      Authorization: 'Bearer ' + devToken,
      'Music-User-Token': cred.mediaUserToken,
      Origin: APPLE_ORIGIN,
      Referer: APPLE_ORIGIN + '/',
      'User-Agent': BROWSER_UA,
      Accept: 'application/json'
    };
    if (cred.cookie) headers.Cookie = cred.cookie;
    if (bodyObj !== undefined && bodyObj !== null) headers['Content-Type'] = 'application/json';
    const resp = await host.net.request({
      url: fullUrl,
      method: method || 'GET',
      timeoutMs: 25000,
      headers,
      body: bodyObj !== undefined && bodyObj !== null ? bodyObj : undefined
    });
    if ((resp.statusCode === 401 || resp.statusCode === 403) && !retry) {
      invalidateToken();
      return userApiRequest(method, path, query, bodyObj, cred, true);
    }
    if (resp.statusCode === 401 || resp.statusCode === 403) {
      const err = new Error('Apple Music 登录凭证已失效 (' + resp.statusCode + ')');
      err.statusCode = resp.statusCode;
      throw err;
    }
    if (resp.statusCode >= 400) {
      const err = new Error('Apple Music 接口请求失败 (' + resp.statusCode + ')');
      err.statusCode = resp.statusCode;
      throw err;
    }
    if (resp.body && typeof resp.body === 'object') return resp.body;
    if (!resp.bodyText || !resp.bodyText.trim()) return {};
    try {
      return JSON.parse(resp.bodyText);
    } catch (_) {
      return {};
    }
  }

  async function fetchAppleAccountMeta(cred) {
    const out = { storefront: cred.storefront || '', storefrontName: '', nickname: cred.nickname || '', subscription: cred.subscription || '' };
    try {
      const sfResp = await userApiRequest('GET', '/v1/me/storefront', null, null, cred, false);
      const item = sfResp && sfResp.data && sfResp.data[0];
      if (item && item.id) {
        out.storefront = String(item.id).toLowerCase();
        out.storefrontName = String((item.attributes && item.attributes.name) || out.storefront.toUpperCase());
      }
    } catch (_) {}

    const devToken = await ensureToken(out.storefront || getStorefront(), false).catch(() => '');
    const webHeaders = {
      Authorization: devToken ? ('Bearer ' + devToken) : '',
      'Music-User-Token': cred.mediaUserToken,
      Origin: APPLE_ORIGIN + '/',
      Referer: APPLE_ORIGIN + '/',
      'User-Agent': BROWSER_UA,
      Accept: 'application/json'
    };
    if (cred.cookie) webHeaders.Cookie = cred.cookie;

    function formatPersonName(first, last) {
      const f = String(first || '').trim();
      const l = String(last || '').trim();
      if (!f && !l) return '';
      if (/[\u4e00-\u9fff]/.test(f + l)) return l + f;
      return (f + ' ' + l).trim();
    }

    const profileUrls = [
      'https://buy.music.apple.com/account/web/info',
      'https://amp-account.itunes.apple.com/account/v1/simpleProfile/info'
    ];
    for (let i = 0; i < profileUrls.length && !out.nickname; i++) {
      try {
        const r = await host.net.request({ url: profileUrls[i], method: 'GET', timeoutMs: 10000, headers: webHeaders });
        const b = (r.body && typeof r.body === 'object') ? r.body : null;
        if (!b) continue;
        const person = b.sponsor || b;
        const full = formatPersonName(person.firstName, person.lastName) || String(person.email || person.appleId || '').trim();
        if (full) out.nickname = full;
      } catch (_) {}
    }

    try {
      const subResp = await host.net.request({
        url: 'https://buy.itunes.apple.com/WebObjects/MZFinance.woa/wa/getSubscriptionInfoSrv?detail=lite&subscriptionType=music',
        method: 'GET',
        timeoutMs: 10000,
        headers: webHeaders
      });
      const sb = (subResp.body && typeof subResp.body === 'object') ? subResp.body : null;
      if (sb) {
        const sub = sb.subscription || sb;
        if (sub.active || sub.isSubscribed) {
          out.subscription = String(sub.subscriberType || 'Apple Music 订阅会员');
        }
      }
    } catch (_) {}
    return out;
  }

  function buildAccountSummary(cred) {
    if (!cred || !cred.mediaUserToken) {
      return {
        pluginName: 'Apple Music (AM)',
        loggedIn: false,
        status: 'loggedOut',
        description: '登录 Apple Music 账号后可浏览专属推荐、个人资料库歌单/歌曲/专辑/歌手与最近添加',
        supportsRenewal: true,
        canRenew: false,
        loginMethods: LOGIN_METHODS
      };
    }
    const details = {};
    if (cred.storefront) details['账号地区'] = (cred.storefrontName || getRegionLabel(cred.storefront)) + ' (' + cred.storefront.toUpperCase() + ')';
    if (cred.subscription) details['订阅状态'] = cred.subscription;
    details['凭证'] = maskId(cred.mediaUserToken);
    return {
      pluginName: 'Apple Music (AM)',
      loggedIn: true,
      status: cred.status || 'healthy',
      accountIdMasked: maskId(cred.mediaUserToken),
      nickname: cred.nickname || ('Apple Music · ' + String(cred.storefront || getStorefront()).toUpperCase()),
      avatarUrl: null,
      description: cred.subscription ? ('订阅状态：' + cred.subscription) : '已连接 Apple Music 个人资料库',
      details,
      supportsRenewal: true,
      canRenew: true,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      loginMethods: LOGIN_METHODS
    };
  }

  async function hydrateAndSaveAppleAccount(mediaUserToken, cookieStr) {
    const cleanTok = String(mediaUserToken || '').trim();
    const base = {
      mediaUserToken: cleanTok,
      cookie: String(cookieStr || ('media-user-token=' + cleanTok)).trim(),
      storefront: getStorefront(),
      storefrontName: '',
      nickname: '',
      subscription: '',
      status: 'healthy',
      lastVerifiedAt: Math.floor(Date.now() / 1000)
    };
    await userApiRequest('GET', '/v1/me/library/songs', { limit: 1 }, null, base, false);
    const meta = await fetchAppleAccountMeta(base);
    if (meta.storefront) {
      base.storefront = meta.storefront;
      base.storefrontName = meta.storefrontName || getRegionLabel(meta.storefront);
    }
    if (meta.nickname) base.nickname = meta.nickname;
    if (meta.subscription) base.subscription = meta.subscription;
    await saveAccountCred(base);
    return base;
  }

  function startLoginFlow(method) {
    const m = String(method || 'web').trim().toLowerCase();
    if (m === 'cookie') {
      return {
        formAuth: {
          sessionId: 'am_cookie_' + Date.now(),
          title: '导入 Apple Music Token / Cookie',
          subtitle: '粘贴 media-user-token 原文，或包含 media-user-token=... 的完整 Cookie',
          helperText: '在桌面浏览器登录 music.apple.com 后，可在开发者工具 Application → Cookies 中复制 media-user-token',
          allowPasteFieldKey: 'cookie',
          submitActionId: 'completeCookieLogin',
          submitLabel: '验证并保存',
          fields: [
            { key: 'cookie', label: 'media-user-token 或 Cookie', placeholder: 'media-user-token=... 或直接粘贴 token', multiline: true }
          ]
        }
      };
    }
    return {
      webAuth: {
        sessionId: 'am_web_' + Date.now(),
        title: 'Apple Music 网页登录',
        url: APPLE_ORIGIN + '/',
        userAgent: BROWSER_UA,
        desktopMode: true,
        captureDomains: ['https://music.apple.com/', 'https://amp-api.music.apple.com/', 'https://buy.music.apple.com/'],
        requiredCookies: ['media-user-token'],
        helperText: '请在 Apple Music 网页中完成 Apple ID 登录后点击右上角「完成登录」',
        completeActionId: 'completeWebLogin'
      }
    };
  }

  const accountApi = {
    async getSummary() {
      const cred = await loadAccountCred();
      return buildAccountSummary(cred);
    },
    async startLogin(args) {
      return startLoginFlow(args && args.method);
    },
    async checkHealth() {
      const cred = await loadAccountCred();
      if (!cred) return { outcome: 'needsLogin', message: '尚未登录 Apple Music 账号', summary: buildAccountSummary(null) };
      try {
        await userApiRequest('GET', '/v1/me/library/songs', { limit: 1 }, null, cred, false);
        const meta = await fetchAppleAccountMeta(cred);
        if (meta.storefront) cred.storefront = meta.storefront;
        if (meta.storefrontName) cred.storefrontName = meta.storefrontName;
        if (meta.nickname) cred.nickname = meta.nickname;
        if (meta.subscription) cred.subscription = meta.subscription;
        cred.status = 'healthy';
        cred.lastVerifiedAt = Math.floor(Date.now() / 1000);
        await saveAccountCred(cred);
        return { outcome: 'success', message: 'Apple Music 资料库连接正常', summary: buildAccountSummary(cred) };
      } catch (e) {
        if (e && (e.statusCode === 401 || e.statusCode === 403)) {
          cred.status = 'expired';
          await saveAccountCred(cred);
          return { outcome: 'needsLogin', message: 'media-user-token 已失效，请重新网页登录', summary: buildAccountSummary(cred) };
        }
        cred.status = 'degraded';
        await saveAccountCred(cred);
        return { outcome: 'failed', message: '校验失败：' + String(e), summary: buildAccountSummary(cred) };
      }
    },
    async renew() {
      const cred = await loadAccountCred();
      if (!cred) return { outcome: 'needsLogin', message: '尚未登录 Apple Music 账号', summary: buildAccountSummary(null) };
      try {
        invalidateToken();
        await ensureToken(cred.storefront || getStorefront(), true);
        await userApiRequest('GET', '/v1/me/library/songs', { limit: 1 }, null, cred, false);
        cred.status = 'healthy';
        cred.lastVerifiedAt = Math.floor(Date.now() / 1000);
        await saveAccountCred(cred);
        return { outcome: 'renewed', message: '已刷新 Apple Music 开发者令牌并校验通过', summary: buildAccountSummary(cred) };
      } catch (e) {
        return { outcome: 'failed', message: '令牌刷新失败：' + String(e), summary: buildAccountSummary(cred) };
      }
    },
    async logout() {
      await clearAccountCred();
      return { outcome: 'success', message: '已退出 Apple Music 账号', summary: buildAccountSummary(null) };
    }
  };

  async function fetchLibraryPaginated(path, maxPages, query) {
    const out = [];
    let nextPath = path;
    let first = true;
    const cap = Math.max(1, Number(maxPages || 5));
    for (let i = 0; i < cap && nextPath; i++) {
      const resp = await userApiRequest('GET', nextPath, first ? query : null, null, null, false);
      first = false;
      const rows = Array.isArray(resp && resp.data) ? resp.data : [];
      for (let j = 0; j < rows.length; j++) out.push(rows[j]);
      nextPath = resp && resp.next ? String(resp.next) : '';
    }
    return out;
  }

  function mapLibrarySong(song, sf) {
    const mapped = mapSong(song, sf);
    const attrs = (song && song.attributes) || {};
    const playParams = attrs.playParams || {};
    const catalogId = String(playParams.catalogId || '').trim();
    mapped.pluginExtra.librarySongId = String((song && song.id) || '');
    if (catalogId) {
      mapped.id = SOURCE_ID + ':' + catalogId;
      mapped.pluginExtra.id = catalogId;
      mapped.pluginExtra.songmid = catalogId;
      mapped.pluginExtra.songId = catalogId;
      mapped.pluginExtra.trackId = catalogId;
      mapped.pluginExtra.track_id = catalogId;
    }
    return mapped;
  }

  async function fetchUserRecommendations() {
    const resp = await userApiRequest('GET', '/v1/me/recommendations', null, null, null, false);
    const groups = Array.isArray(resp && resp.data) ? resp.data : [];
    const playlists = [];
    const seen = Object.create(null);
    const sf = getStorefront();
    for (let i = 0; i < groups.length; i++) {
      const rel = groups[i] && groups[i].relationships;
      const contents = (rel && rel.contents && rel.contents.data) || (rel && rel.playlists && rel.playlists.data) || [];
      for (let j = 0; j < contents.length; j++) {
        const item = contents[j];
        if (!item || !item.id || seen[item.id]) continue;
        if (item.type === 'playlists' || item.type === 'library-playlists') {
          seen[item.id] = true;
          playlists.push(mapPlaylist(item, sf));
        }
      }
    }
    return playlists;
  }

  function artworkUrl(artwork, size) {
    if (!artwork || !artwork.url) return null;
    const s = String(Math.max(Number(size || 0), 1200));
    const crop = String(artwork.cropStyle || 'sr').trim() || 'sr';
    let url = String(artwork.url)
      .replace(/\{w\}/g, s)
      .replace(/\{h\}/g, s)
      .replace(/\{c\}/g, crop)
      .replace(/\{f\}/g, 'jpg');
    const qIdx = url.indexOf('?l=');
    if (qIdx > 0) url = url.slice(0, qIdx);
    return url;
  }

  // AM-QUALITY-CHIP: attributes.audioTraits（真网络实测：catalog 搜索/榜单曲目均带）
  // 判定该曲支持的最高音质档位，与其他平台一致显示音质 chip；无 audioTraits 回落「AM」。
  function amQualityOf(song) {
    const traits = (song && song.attributes && song.attributes.audioTraits) || [];
    if (traits.indexOf('hi-res-lossless') >= 0) return 'Hi-Res';
    if (traits.indexOf('lossless') >= 0) return 'FLAC';
    if (traits.indexOf('atmos') >= 0 || traits.indexOf('spatial') >= 0) return 'Atmos';
    if (traits.indexOf('lossy-stereo') >= 0) return 'AAC';
    return '';
  }

  function mapSong(song, sf) {
    const attrs = (song && song.attributes) || {};
    const id = String((song && song.id) || '');
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(attrs.name || '未知歌曲'),
      artist: String(attrs.artistName || '未知歌手'),
      album: String(attrs.albumName || ''),
      durationMs: Number(attrs.durationInMillis || 0),
      coverUrl: artworkUrl(attrs.artwork, 600),
      quality: 'flac',
      pluginExtra: {
        id: id,
        songmid: id,
        songId: id,
        trackId: id,
        track_id: id,
        storefront: sf || getStorefront(),
        isrc: attrs.isrc || '',
        albumName: attrs.albumName || '',
        qualityLabel: amQualityOf(song)
      }
    };
  }

  function mapAlbum(album) {
    const attrs = (album && album.attributes) || {};
    const id = String((album && album.id) || '');
    const name = String(attrs.name || '未知专辑');
    const artist = String(attrs.artistName || '');
    const coverUrl = artworkUrl(attrs.artwork, 600);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      artist,
      coverUrl,
      songCount: Number(attrs.trackCount || 0) || null,
      publishTime: attrs.releaseDate || null,
      actionId: 'openAlbum',
      actionPayload: { albumId: id, name, artist, coverUrl }
    };
  }

  function mapArtist(artist) {
    const attrs = (artist && artist.attributes) || {};
    const id = String((artist && artist.id) || '');
    const name = String(attrs.name || '未知歌手');
    const coverUrl = artworkUrl(attrs.artwork, 600);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      coverUrl,
      actionId: 'openArtist',
      actionPayload: { artistId: id, name, coverUrl }
    };
  }

  function mapPlaylist(pl, sf) {
    const attrs = (pl && pl.attributes) || {};
    const id = String((pl && pl.id) || '');
    const storefront = sf || getStorefront();
    if (id && storefront) {
      cache.playlistStorefronts[id] = storefront;
    }
    const name = String(attrs.name || '未命名歌单');
    const coverUrl = artworkUrl(attrs.artwork, 600);
    const author = String(attrs.curatorName || 'Apple Music');
    const desc = (attrs.description && (attrs.description.standard || attrs.description.short)) || '';
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author,
      coverUrl,
      trackCount: Number(attrs.trackCount || 0) || null,
      description: desc || null,
      actionId: 'openPlaylist',
      actionPayload: { playlistId: id, storefront, name, coverUrl, author, description: desc }
    };
  }

  async function fetchFeaturedPlaylists(sf) {
    if (cache.playlists[sf] && cache.playlists[sf].expiresAt > Date.now()) {
      return cache.playlists[sf].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/charts', {
      types: 'playlists',
      limit: 30,
      l: DEFAULT_LOCALE
    });
    const groups = (body.results && body.results.playlists) || [];
    const items = [];
    const seen = Object.create(null);
    for (let i = 0; i < groups.length; i++) {
      const list = (groups[i] && groups[i].data) || [];
      for (let j = 0; j < list.length; j++) {
        const pl = mapPlaylist(list[j], sf);
        if (!pl.id || seen[pl.id]) continue;
        seen[pl.id] = true;
        items.push(pl);
      }
    }
    if (items.length) cache.playlists[sf] = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchThemePlaylists(sf, themeId) {
    if (!themeId || themeId === 'all') {
      return fetchFeaturedPlaylists(sf);
    }
    const term = String(themeId).replace(/^theme:/, '').trim();
    if (!term) return fetchFeaturedPlaylists(sf);
    const key = sf + ':' + term;
    if (cache.themePlaylists[key] && cache.themePlaylists[key].expiresAt > Date.now()) {
      return cache.themePlaylists[key].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/search', {
      term,
      types: 'playlists',
      limit: 25,
      l: DEFAULT_LOCALE
    });
    const list = (body.results && body.results.playlists && body.results.playlists.data) || [];
    const items = [];
    const seen = Object.create(null);
    for (let i = 0; i < list.length; i++) {
      const pl = mapPlaylist(list[i], sf);
      if (!pl.id || seen[pl.id]) continue;
      seen[pl.id] = true;
      items.push(pl);
    }
    if (items.length) cache.themePlaylists[key] = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchGenres(sf) {
    if (cache.genres[sf] && cache.genres[sf].expiresAt > Date.now()) {
      return cache.genres[sf].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/genres', {
      limit: 50,
      l: DEFAULT_LOCALE
    });
    const rows = Array.isArray(body && body.data) ? body.data : [];
    const items = [];
    for (let i = 0; i < rows.length; i++) {
      const g = rows[i];
      const id = String((g && g.id) || '').trim();
      const name = String((g && g.attributes && g.attributes.name) || '').trim();
      // Genre 34 is the root "Music" genre equivalent to overall chart
      if (!id || id === '34' || !name) continue;
      items.push({ id, name });
    }
    if (items.length) cache.genres[sf] = { items, expiresAt: Date.now() + 30 * 60 * 1000 };
    return items;
  }

  async function fetchPlaylistDetail(sf, playlistId, metaHint) {
    let rawId = String(playlistId || '').trim();
    let explicitSf = '';
    if (rawId.length > 3 && rawId[2] === ':' && isValidStorefront(rawId.slice(0, 2))) {
      explicitSf = rawId.slice(0, 2).toLowerCase();
      rawId = rawId.slice(3).trim();
    }
    const primarySf = explicitSf || cache.playlistStorefronts[rawId] || sf || getStorefront();
    const key = primarySf + ':' + rawId;
    if (cache.playlistDetails[key] && cache.playlistDetails[key].expiresAt > Date.now()) {
      return cache.playlistDetails[key].data;
    }
    async function loadFor(targetSf) {
      if (rawId.startsWith('p.')) {
        const metaResp = await userApiRequest('GET', '/v1/me/library/playlists/' + encodeURIComponent(rawId), { include: 'tracks' }, null, null, false);
        const rawMeta = metaResp && metaResp.data && metaResp.data[0];
        const attrs = (rawMeta && rawMeta.attributes) || {};
        const relTracks = rawMeta && rawMeta.relationships && rawMeta.relationships.tracks;
        const rawTracks = (relTracks && Array.isArray(relTracks.data)) ? relTracks.data.slice() : [];
        let nextHref = relTracks && relTracks.next ? String(relTracks.next) : '';
        for (let p = 0; p < 5 && nextHref; p++) {
          const more = await userApiRequest('GET', nextHref, null, null, null, false).catch(() => null);
          const rows = Array.isArray(more && more.data) ? more.data : [];
          for (let j = 0; j < rows.length; j++) rawTracks.push(rows[j]);
          nextHref = more && more.next ? String(more.next) : '';
        }
        return {
          id: rawId,
          name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 资料库歌单'),
          author: '我的 Apple Music',
          description: String((attrs.description && (attrs.description.standard || attrs.description.short)) || ''),
          coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
          tracks: rawTracks.map(function (song) { return mapLibrarySong(song, targetSf); })
        };
      }
      const [metaResp, tracksResp] = await Promise.all([
        catalogGet(targetSf, '/v1/catalog/' + targetSf + '/playlists/' + encodeURIComponent(rawId), {
          l: DEFAULT_LOCALE
        }).catch(function () {
          return null;
        }),
        catalogGet(targetSf, '/v1/catalog/' + targetSf + '/playlists/' + encodeURIComponent(rawId) + '/tracks', {
          offset: 0,
          limit: 100,
          l: DEFAULT_LOCALE
        })
      ]);
      const rawMeta = metaResp && metaResp.data && metaResp.data[0];
      const attrs = (rawMeta && rawMeta.attributes) || {};
      const rawTracks = (tracksResp && tracksResp.data) || [];
      const tracks = rawTracks.map(function (song) { return mapSong(song, targetSf); });
      return {
        id: rawId,
        name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 歌单'),
        author: String(attrs.curatorName || (metaHint && metaHint.author) || 'Apple Music'),
        description: String((attrs.description && (attrs.description.standard || attrs.description.short)) || (metaHint && metaHint.description) || ''),
        coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
        tracks
      };
    }
    let data;
    try {
      data = await loadFor(primarySf);
    } catch (err) {
      if (primarySf !== 'us' && String(err && err.message || '').indexOf('404') >= 0) {
        data = await loadFor('us');
      } else {
        throw err;
      }
    }
    if (data.tracks && data.tracks.length) cache.playlistDetails[key] = { data, expiresAt: Date.now() + 10 * 60 * 1000 };
    return data;
  }

  async function fetchCharts(sf) {
    if (cache.charts[sf] && cache.charts[sf].expiresAt > Date.now()) {
      return cache.charts[sf].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/charts', {
      types: 'songs',
      chart: 'most-played',
      limit: 50,
      l: DEFAULT_LOCALE
    });
    const groups = (body.results && body.results.songs) || [];
    const items = [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (!g || !Array.isArray(g.data) || !g.data.length) continue;
      const chartId = String(g.chart || 'most-played');
      const tracks = g.data.map(function (song) { return mapSong(song, sf); });
      cache.chartTracks[sf + ':' + chartId + ':'] = {
        name: String(g.name || chartId),
        tracks,
        expiresAt: Date.now() + 10 * 60 * 1000
      };
      items.push({
        chartId,
        name: String(g.name || chartId),
        coverUrl: tracks[0] ? tracks[0].coverUrl : null,
        tracks
      });
    }
    if (items.length) cache.charts[sf] = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchChartTracks(sf, chartId, genreId) {
    const cleanGenre = String(genreId || '').trim();
    const cleanChart = String(chartId || 'most-played').trim() || 'most-played';
    const key = sf + ':' + cleanChart + ':' + cleanGenre;
    if (cache.chartTracks[key] && cache.chartTracks[key].expiresAt > Date.now()) {
      return cache.chartTracks[key];
    }
    const query = {
      types: 'songs',
      chart: cleanChart,
      limit: 100,
      l: DEFAULT_LOCALE
    };
    if (cleanGenre) query.genre = cleanGenre;
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/charts', query);
    const groups = (body.results && body.results.songs) || [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g && Array.isArray(g.data) && g.data.length) {
        const res = {
          name: String(g.name || cleanChart),
          tracks: g.data.map(function (song) { return mapSong(song, sf); }),
          expiresAt: Date.now() + 10 * 60 * 1000
        };
        cache.chartTracks[key] = res;
        return res;
      }
    }
    return { name: cleanChart, tracks: [] };
  }

  async function fetchAlbumDetail(sf, albumId, metaHint) {
    const key = sf + ':' + albumId;
    if (cache.albums[key] && cache.albums[key].expiresAt > Date.now()) {
      return cache.albums[key].data;
    }
    const isLibrary = String(albumId || '').startsWith('l.');
    const body = isLibrary
      ? await userApiRequest('GET', '/v1/me/library/albums/' + encodeURIComponent(albumId), { include: 'tracks' }, null, null, false)
      : await catalogGet(sf, '/v1/catalog/' + sf + '/albums/' + encodeURIComponent(albumId), { include: 'tracks' });
    const rawAlbum = body && body.data && body.data[0];
    const attrs = (rawAlbum && rawAlbum.attributes) || {};
    const rawTracks = (rawAlbum && rawAlbum.relationships && rawAlbum.relationships.tracks && rawAlbum.relationships.tracks.data) ||
      (body.relationships && body.relationships.tracks && body.relationships.tracks.data) || [];
    const tracks = rawTracks.map(function (song) { return isLibrary ? mapLibrarySong(song, sf) : mapSong(song, sf); });
    const data = {
      id: albumId,
      name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 专辑'),
      artist: String(attrs.artistName || (metaHint && metaHint.artist) || ''),
      coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
      tracks
    };
    if (tracks.length) cache.albums[key] = { data, expiresAt: Date.now() + 10 * 60 * 1000 };
    return data;
  }

  async function fetchArtistDetail(sf, artistId, metaHint) {
    const key = sf + ':' + artistId;
    if (cache.artists[key] && cache.artists[key].expiresAt > Date.now()) {
      return cache.artists[key].data;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/artists/' + encodeURIComponent(artistId), {
      include: 'songs',
      limit: 30
    });
    const rawArtist = body && body.data && body.data[0];
    const attrs = (rawArtist && rawArtist.attributes) || {};
    const rawSongs = (rawArtist && rawArtist.relationships && rawArtist.relationships.songs && rawArtist.relationships.songs.data) ||
      (body.relationships && body.relationships.songs && body.relationships.songs.data) || [];
    const tracks = rawSongs.map(function (song) { return mapSong(song, sf); });
    const data = {
      id: artistId,
      name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 歌手'),
      coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
      tracks
    };
    if (tracks.length) cache.artists[key] = { data, expiresAt: Date.now() + 10 * 60 * 1000 };
    return data;
  }

  // ---------------------------------------------------------------------------
  // TTML -> LRC / LXLYRIC Parser (via host.utils.xml.parse)
  // ---------------------------------------------------------------------------

  function localName(tag) {
    const s = String(tag || '');
    const idx = s.indexOf(':');
    return (idx >= 0 ? s.slice(idx + 1) : s).toLowerCase();
  }

  function getAttr(node, name) {
    if (!node || !node.attributes) return undefined;
    if (Object.prototype.hasOwnProperty.call(node.attributes, name)) {
      return node.attributes[name];
    }
    const target = localName(name);
    const keys = Object.keys(node.attributes);
    for (let i = 0; i < keys.length; i++) {
      if (localName(keys[i]) === target) return node.attributes[keys[i]];
    }
    return undefined;
  }

  function collectText(node) {
    if (!node) return '';
    let out = node.text ? String(node.text) : '';
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      out += collectText(children[i]);
    }
    return out;
  }

  function nodeLocalName(node) {
    return localName((node && (node.name || node.tag)) || '');
  }

  function findDescendants(node, targetLocalName, out) {
    const list = out || [];
    if (!node) return list;
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (nodeLocalName(child) === targetLocalName) {
        list.push(child);
      }
      findDescendants(child, targetLocalName, list);
    }
    return list;
  }

  function parseTtmlTimeMs(raw) {
    if (raw === undefined || raw === null) return null;
    const val = String(raw).trim();
    if (!val) return null;
    const clock = /^(?:(\d+):)?(\d+):([0-5]?\d(?:\.\d+)?)$/.exec(val);
    if (clock) {
      const h = Number(clock[1] || 0);
      const m = Number(clock[2]);
      const s = Number(clock[3]);
      return Math.round((h * 3600 + m * 60 + s) * 1000);
    }
    const offset = /^(\d+(?:\.\d+)?|\.\d+)(ms|s|m|h)?$/.exec(val);
    if (offset) {
      const num = Number(offset[1]);
      const unit = offset[2] || 's';
      const mult = unit === 'ms' ? 1 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 1000;
      return Math.round(num * mult);
    }
    return null;
  }

  function formatLrcTag(ms) {
    const totalMs = Math.max(0, Math.round(ms));
    const min = Math.floor(totalMs / 60000);
    const sec = Math.floor((totalMs % 60000) / 1000);
    const cs = Math.floor((totalMs % 1000) / 10);
    const mm = min < 10 ? '0' + min : String(min);
    const ss = sec < 10 ? '0' + sec : String(sec);
    const xx = cs < 10 ? '0' + cs : String(cs);
    return '[' + mm + ':' + ss + '.' + xx + ']';
  }

  function parseTtmlToPayload(ttmlText) {
    const input = String(ttmlText || '').replace(/^\uFEFF/, '').trim();
    if (!input) return null;
    let root;
    try {
      root = host.utils.xml.parse(input);
    } catch (_) {
      return null;
    }
    if (!root) return null;

    const transByKey = Object.create(null);
    const romanByKey = Object.create(null);

    const translationsNodes = findDescendants(root, 'translations');
    for (let i = 0; i < translationsNodes.length; i++) {
      const textNodes = findDescendants(translationsNodes[i], 'text');
      for (let j = 0; j < textNodes.length; j++) {
        const key = getAttr(textNodes[j], 'for');
        const txt = collectText(textNodes[j]).trim();
        if (key && txt && !transByKey[key]) transByKey[key] = txt;
      }
    }

    const translitNodes = findDescendants(root, 'transliterations');
    for (let i = 0; i < translitNodes.length; i++) {
      const textNodes = findDescendants(translitNodes[i], 'text');
      for (let j = 0; j < textNodes.length; j++) {
        const key = getAttr(textNodes[j], 'for');
        const txt = collectText(textNodes[j]).trim();
        if (key && txt && !romanByKey[key]) romanByKey[key] = txt;
      }
    }

    const paragraphs = findDescendants(root, 'p');
    if (!paragraphs.length) return null;

    const lrcLines = [];
    const tLrcLines = [];
    const rLrcLines = [];
    const lxLines = [];
    let hasWordSync = false;

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      const pKey = getAttr(p, 'key');
      const pBegin = parseTtmlTimeMs(getAttr(p, 'begin'));
      const pEnd = parseTtmlTimeMs(getAttr(p, 'end'));

      const spans = p.children || [];
      const wordSpans = [];
      let inlineTrans = '';
      let inlineRoman = '';

      for (let j = 0; j < spans.length; j++) {
        const sp = spans[j];
        if (nodeLocalName(sp) !== 'span') continue;
        const role = getAttr(sp, 'role');
        if (role === 'x-translation') {
          const t = collectText(sp).trim();
          if (t) inlineTrans = t;
          continue;
        }
        if (role === 'x-roman') {
          const r = collectText(sp).trim();
          if (r) inlineRoman = r;
          continue;
        }
        if (role === 'x-bg') continue;
        const wBegin = parseTtmlTimeMs(getAttr(sp, 'begin'));
        const wEnd = parseTtmlTimeMs(getAttr(sp, 'end'));
        const wText = collectText(sp);
        if (wBegin !== null && wText) {
          wordSpans.push({
            text: wText,
            begin: wBegin,
            end: wEnd !== null && wEnd >= wBegin ? wEnd : null
          });
        }
      }

      const lineStart = pBegin !== null ? pBegin : (wordSpans.length ? wordSpans[0].begin : null);
      if (lineStart === null) {
        const plain = collectText(p).trim();
        if (plain) lrcLines.push('[00:00.00]' + plain);
        continue;
      }

      let lineText = '';
      if (wordSpans.length) {
        lineText = wordSpans.map(function (w) { return w.text; }).join('').trim();
      } else {
        lineText = (p.text ? String(p.text) : collectText(p)).trim();
      }
      if (!lineText) continue;

      const tag = formatLrcTag(lineStart);
      lrcLines.push(tag + lineText);

      const trans = inlineTrans || (pKey && transByKey[pKey]) || '';
      if (trans) tLrcLines.push(tag + trans);

      const roman = inlineRoman || (pKey && romanByKey[pKey]) || '';
      if (roman) rLrcLines.push(tag + roman);

      if (wordSpans.length > 1) {
        hasWordSync = true;
        const lastEnd = wordSpans[wordSpans.length - 1].end;
        const lineEnd = pEnd !== null ? pEnd : (lastEnd !== null ? lastEnd : lineStart + 1000);
        const lineDur = Math.max(100, lineEnd - lineStart);
        let lx = '[' + lineStart + ',' + lineDur + ']';
        for (let k = 0; k < wordSpans.length; k++) {
          const w = wordSpans[k];
          const nextBegin = k + 1 < wordSpans.length ? wordSpans[k + 1].begin : lineEnd;
          const wEnd = w.end !== null ? w.end : Math.max(w.begin + 100, nextBegin);
          const relOffset = Math.max(0, w.begin - lineStart);
          const wDur = Math.max(20, wEnd - w.begin);
          lx += '<' + relOffset + ',' + wDur + ',0>' + w.text;
        }
        lxLines.push(lx);
      }
    }

    if (!lrcLines.length) return null;
    const out = { lyric: lrcLines.join('\n') };
    if (tLrcLines.length) out.tlyric = tLrcLines.join('\n');
    if (rLrcLines.length) out.rlyric = rLrcLines.join('\n');
    if (hasWordSync && lxLines.length) out.lxlyric = lxLines.join('\n');
    return out;
  }

  async function fetchCardLyricFallback(songId) {
    let apiKey = '';
    try {
      apiKey = String((await host.storage.secretGet(SECRET_API_KEY)) || '').trim();
    } catch (_) {}
    if (!apiKey) return null;

    const rawOrigin = String((await host.storage.kvGet(KV_API_ORIGIN)) || DEFAULT_API_ORIGIN).trim();
    const origin = rawOrigin.replace(/\/+$/, '');
    try {
      const resp = await host.net.request({
        url: origin + '/api/music/lyric',
        method: 'POST',
        timeoutMs: 30000,
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'x-api-key': apiKey
        },
        body: { source: 'am', musicId: songId }
      });
      if (resp.statusCode >= 400) return null;
      const envelope = (resp.body && typeof resp.body === 'object') ? resp.body : JSON.parse(resp.bodyText || '{}');
      if (envelope.code !== undefined && envelope.code !== 200) return null;
      const ttml = envelope.data && (envelope.data.lyric || envelope.data.ttml);
      return typeof ttml === 'string' && ttml.trim() ? ttml : null;
    } catch (_) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // SDUI Page Builders
  // ---------------------------------------------------------------------------

  function buildTrackCollectionPage(id, title, subtitle, tracks, playActionId, extraPayload) {
    return {
      id,
      title,
      subtitle,
      headerActions: tracks.length
        ? [
            {
              id: playActionId,
              label: '播放全部',
              iconName: 'play_fill',
              isPrimary: true,
              payload: Object.assign({ index: 0 }, extraPayload || {})
            }
          ]
        : [],
      blocks: tracks.length
        ? [
            {
              id: id + '_list',
              type: 'media_list',
              items: tracks.map(function (t, idx) {
                return {
                  id: t.id,
                  title: t.title,
                  subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                  coverUrl: t.coverUrl,
                  actionId: playActionId,
                  payload: Object.assign({ index: idx }, extraPayload || {}),
                  presentation: {
                    rank: idx + 1,
                    badges: [{ text: (t.pluginExtra && t.pluginExtra.qualityLabel) || 'AM' }]
                  }
                };
              })
            }
          ]
        : [
            {
              id: id + '_empty',
              type: 'empty_state',
              title: '暂无曲目',
              subtitle: '当前列表没有可展示的歌曲'
            }
          ]
    };
  }

  function buildLibraryRootPage(sf, themeId, playlists, charts, genres) {
    const sfChips = STOREFRONTS.map(function (item) {
      return {
        id: item.id,
        label: item.label + ' (' + item.id.toUpperCase() + ')',
        selected: item.id === sf,
        actionId: 'switchStorefront',
        payload: { storefront: item.id }
      };
    });

    const themeChips = PLAYLIST_THEMES.map(function (item) {
      return {
        id: item.id,
        label: item.label,
        selected: item.id === themeId,
        actionId: 'switchTheme',
        payload: { storefront: sf, themeId: item.id }
      };
    });

    const blocks = [
      {
        id: 'am_storefront_chips',
        type: 'chips_bar',
        title: '曲库地区 (' + getRegionLabel(sf) + ')',
        chips: sfChips
      },
      {
        id: 'am_theme_chips',
        type: 'chips_bar',
        title: '歌单广场主题',
        chips: themeChips
      }
    ];

    if (playlists && playlists.length) {
      let themeLabel = '精选歌单';
      for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
        if (PLAYLIST_THEMES[i].id === themeId) {
          themeLabel = themeId === 'all'
            ? (getRegionLabel(sf) + ' · 精选歌单')
            : ('歌单广场 · ' + PLAYLIST_THEMES[i].label);
          break;
        }
      }
      blocks.push({
        id: 'am_featured_playlists',
        type: 'horizontal_shelf',
        title: themeLabel,
        items: playlists.slice(0, 12).map(function (pl) {
          return {
            id: 'pl_' + pl.id,
            title: pl.name,
            subtitle: pl.author || 'Apple Music',
            coverUrl: pl.coverUrl,
            actionId: 'openPlaylist',
            payload: pl.actionPayload,
            presentation: { badges: [{ text: '歌单' }] }
          };
        })
      });
    }

    const regionBoardItems = FEATURED_CHART_REGIONS.map(function (r) {
      const matchedCover = r.id === sf && charts && charts[0] ? charts[0].coverUrl : null;
      return {
        id: 'am_region_board_' + r.id,
        title: r.id === sf ? (r.label + '热门歌曲榜') : (r.label + '热门歌曲'),
        subtitle: 'Apple Music ' + r.id.toUpperCase() + ' Top 100',
        coverUrl: matchedCover,
        actionId: 'openBoard',
        payload: {
          storefront: r.id,
          chartId: 'most-played',
          name: r.label + '热门歌曲榜'
        },
        presentation: { badges: [{ text: r.id.toUpperCase() }] }
      };
    });

    blocks.push({
      id: 'am_regional_boards',
      type: 'grouped_cards',
      title: '全球地区热门榜',
      columns: 3,
      items: regionBoardItems
    });

    if (genres && genres.length) {
      blocks.push({
      id: 'am_genre_boards',
      type: 'grouped_cards',
      title: getRegionLabel(sf) + ' · 官方流派排行榜',
      columns: 3,
      items: genres.slice(0, 12).map(function (g) {
          return {
            id: 'am_genre_' + sf + '_' + g.id,
            title: g.name + '榜',
            subtitle: getRegionLabel(sf) + '官方分类榜',
            actionId: 'openBoard',
            payload: {
              storefront: sf,
              chartId: 'most-played',
              genreId: g.id,
              name: g.name + '榜'
            },
            presentation: { badges: [{ text: '流派榜' }] }
          };
        })
      });
    } else if (charts && charts.length) {
      blocks.push({
        id: 'am_charts_grid',
        type: 'grouped_cards',
        title: '官方排行榜',
        columns: 2,
        items: charts.map(function (ch) {
          return {
            id: 'chart_' + ch.chartId,
            title: ch.name,
            subtitle: '共 ' + ch.tracks.length + ' 首',
            coverUrl: ch.coverUrl,
            actionId: 'openBoard',
            payload: { storefront: sf, chartId: ch.chartId, name: ch.name },
            presentation: { badges: [{ text: '榜单' }] }
          };
        })
      });
    }

    return {
      id: 'am_library_' + sf + '_' + themeId,
      title: 'Apple Music',
      subtitle: getRegionLabel(sf) + ' (' + sf.toUpperCase() + ')',
      headerActions: [
        { id: 'openMine', label: '我的资料库', iconName: 'music_note', isPrimary: false },
        { id: 'openAccountPanel', label: '账号', iconName: 'account', isPrimary: false }
      ],
      blocks
    };
  }

  async function buildMinePage() {
    const cred = await loadAccountCred();
    if (!cred) {
      return {
        id: 'am_mine_guest',
        title: 'Apple Music · 我的资料库',
        subtitle: '登录后同步 Apple Music 资料库与专属推荐',
        headerActions: [{ id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }],
        blocks: [
          {
            id: 'am_login_guide',
            type: 'empty_state',
            title: '尚未登录 Apple Music 账号',
            subtitle: '通过 Apple ID 网页登录或导入 media-user-token 后，可访问专属推荐、资料库歌单/歌曲/专辑/歌手与最近添加'
          },
          {
            id: 'am_login_methods',
            type: 'chips_bar',
            title: '选择登录方式',
            chips: LOGIN_METHODS.map(function (m) {
              return { id: 'am_login_' + m.id, label: m.label, selected: false, actionId: 'startLogin', payload: { method: m.id } };
            })
          }
        ]
      };
    }

    const sf = cred.storefront || getStorefront();
    const results = await Promise.all([
      fetchUserRecommendations().catch(function () { return []; }),
      fetchLibraryPaginated('/v1/me/library/playlists', 3, { limit: 100 }).catch(function () { return []; }),
      fetchLibraryPaginated('/v1/me/library/albums', 2, { limit: 50 }).catch(function () { return []; }),
      fetchLibraryPaginated('/v1/me/library/artists', 2, { limit: 50 }).catch(function () { return []; })
    ]);
    const recs = results[0];
    const playlists = results[1].map(function (p) { return mapPlaylist(p, sf); });
    const albums = results[2].map(mapAlbum);
    const artists = results[3].map(mapArtist);

    const blocks = [
      {
        id: 'am_user_hero',
        type: 'hero_banner',
        items: [{
          id: 'am_me',
          title: cred.nickname || ('Apple Music (' + sf.toUpperCase() + ')'),
          subtitle: (cred.subscription || '已连接个人资料库') + ' · 歌单 ' + playlists.length + ' · 专辑 ' + albums.length + ' · 歌手 ' + artists.length,
          actionId: 'openAccountPanel',
          payload: {},
          presentation: { coverShape: 'circle', badges: [{ text: sf.toUpperCase() }] }
        }]
      },
      {
        id: 'am_mine_quick',
        type: 'chips_bar',
        title: '资料库入口',
        chips: [
          { id: 'am_lib_songs', label: '资料库歌曲', selected: false, actionId: 'openLibrarySongs', payload: {} },
          { id: 'am_lib_recent', label: '最近添加', selected: false, actionId: 'openRecentlyAdded', payload: {} }
        ]
      }
    ];

    if (recs.length) {
      blocks.push({
        id: 'am_me_recs',
        type: 'horizontal_shelf',
        title: '为你推荐',
        items: recs.slice(0, 16).map(function (pl) {
          return {
            id: 'rec_' + pl.id,
            title: pl.name,
            subtitle: pl.author || 'Apple Music',
            coverUrl: pl.coverUrl,
            actionId: 'openPlaylist',
            payload: pl.actionPayload
          };
        })
      });
    }
    if (playlists.length) {
      blocks.push({
        id: 'am_me_playlists',
        type: 'dial_grid',
        title: '我的资料库歌单（' + playlists.length + '）',
        columns: 2,
        items: playlists.slice(0, 30).map(function (pl) {
          return {
            id: 'lib_pl_' + pl.id,
            title: pl.name,
            subtitle: pl.trackCount ? pl.trackCount + ' 首' : '资料库歌单',
            coverUrl: pl.coverUrl,
            actionId: 'openPlaylist',
            payload: pl.actionPayload
          };
        })
      });
    }
    if (albums.length) {
      blocks.push({
        id: 'am_me_albums',
        type: 'horizontal_shelf',
        title: '收藏的专辑（' + albums.length + '）',
        items: albums.slice(0, 20).map(function (a) {
          return {
            id: 'lib_alb_' + a.id,
            title: a.name,
            subtitle: a.artist,
            coverUrl: a.coverUrl,
            actionId: 'openAlbum',
            payload: a.actionPayload
          };
        })
      });
    }
    if (artists.length) {
      blocks.push({
        id: 'am_me_artists',
        type: 'horizontal_shelf',
        title: '资料库歌手（' + artists.length + '）',
        items: artists.slice(0, 20).map(function (ar) {
          return {
            id: 'lib_art_' + ar.id,
            title: ar.name,
            subtitle: '资料库歌手',
            coverUrl: ar.coverUrl,
            actionId: 'openArtist',
            payload: ar.actionPayload,
            presentation: { coverShape: 'circle' }
          };
        })
      });
    }

    return {
      id: 'am_mine_authed',
      title: 'Apple Music · 我的资料库',
      subtitle: (cred.nickname || getRegionLabel(sf)) + ' (' + sf.toUpperCase() + ')',
      headerActions: [{ id: 'openAccountPanel', label: '账号管理', iconName: 'account' }],
      blocks
    };
  }

  async function resolveStreamViaCardKey(args) {
    let apiKey = '';
    try {
      apiKey = String((await host.storage.secretGet(SECRET_API_KEY)) || '').trim();
    } catch (_) {}
    if (!apiKey) return null;

    const origin = String((await host.storage.kvGet(KV_API_ORIGIN)) || DEFAULT_API_ORIGIN)
      .trim()
      .replace(/\/+$/, '');
    const track = (args && args.track) || {};
    const extra = track.pluginExtra || {};
    const songId = String(
      (args && args.songId) ||
        extra.songmid ||
        extra.songId ||
        extra.trackId ||
        track.songId ||
        track.id ||
        ''
    )
      .replace(/^am:/i, '')
      .trim();
    if (!songId) return null;

    const qualityOrder = ['hires', 'flac24bit', 'flac', '320k', '128k'];
    const reqQ = String((args && args.quality) || 'flac').trim().toLowerCase();
    const explicitQuality = Boolean(args && args.explicitQuality);
    const backgroundMode = Boolean(args && args.backgroundMode);
    const candidates = [];
    if (explicitQuality || backgroundMode) {
      candidates.push(reqQ);
    } else {
      const idx = qualityOrder.indexOf(reqQ);
      if (idx >= 0) {
        for (let i = idx; i < qualityOrder.length; i++) candidates.push(qualityOrder[i]);
      } else {
        candidates.push(reqQ, ...qualityOrder);
      }
    }

    for (let i = 0; i < candidates.length; i++) {
      const q = candidates[i];
      const reqUrl =
        origin +
        '/api/music/url?source=am&songId=' +
        encodeURIComponent(songId) +
        '&quality=' +
        encodeURIComponent(q) +
        '&key=' +
        encodeURIComponent(apiKey);
      try {
        const resp = await host.net.request({
          url: reqUrl,
          method: 'GET',
          timeoutMs: backgroundMode ? 6000 : 15000,
          headers: {
            Accept: 'application/json',
            'x-api-key': apiKey
          }
        });
        if (resp.statusCode < 200 || resp.statusCode >= 300) {
          if (resp.statusCode === 401 || resp.statusCode === 403) return null;
          continue;
        }
        let body = resp.body;
        if (!body || typeof body !== 'object') {
          try { body = JSON.parse(resp.bodyText || '{}'); } catch (_) { body = null; }
        }
        if (!body || (body.code !== undefined && Number(body.code) >= 400)) continue;
        const payload = body.data && typeof body.data === 'object' ? body.data : body;
        const playUrl = String(
          typeof body.data === 'string'
            ? body.data
            : (payload.url || payload.hlsPlaylistUrl || payload.m3u8 || '')
        ).trim();
        if (!/^https?:\/\//i.test(playUrl)) continue;
        const keyEndpoint = String(
          payload.keyEndpoint || payload.key_endpoint || ''
        ).trim();
        const isHls =
          String(payload.kind || '').toLowerCase() === 'hls' ||
          /\.m3u8(\?|$)/i.test(playUrl) ||
          Boolean(keyEndpoint);
        const out = {
          url: playUrl,
          headers: payload.headers && typeof payload.headers === 'object' ? payload.headers : {},
          quality: String(payload.quality || q),
          requestedQuality: reqQ,
          wasQualityFallback: String(payload.quality || q).toLowerCase() !== reqQ,
          cacheKey: 'am_' + songId + '_' + q
        };
        if (isHls) {
          out.encryption = {
            scheme: 'apple-hls',
            adamId: String(payload.adamId || payload.adam_id || songId),
            keyEndpoint: keyEndpoint || (origin + '/api/music/key'),
            apiKey,
            codec: String(payload.codec || (q === '320k' || q === '128k' ? 'aac' : 'alac'))
          };
        }
        return out;
      } catch (_) {}
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Exported Plugin Hooks
  // ---------------------------------------------------------------------------

  globalThis.sollinPlugin = {
    account: accountApi,

    async onToggleFavorite(args) {
      const cred = await loadAccountCred();
      if (!cred) return null;
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: 'Apple Music 登录凭证已失效，无法同步收藏，请重新登录' };
      }
      const track = (args && args.track) || {};
      const extra = track.pluginExtra || {};
      const isFav = Boolean(args && args.isFavorite);
      const libId = String(extra.librarySongId || '').trim();
      const songId = String(extra.songmid || extra.songId || track.id || '').replace(/^am:/i, '').trim();
      const targetPath = libId
        ? ('/v1/me/ratings/library-songs/' + encodeURIComponent(libId))
        : (songId ? ('/v1/me/ratings/songs/' + encodeURIComponent(songId)) : '');
      if (!targetPath) return { ok: false, message: '缺少 Apple Music 曲目 ID' };
      try {
        await userApiRequest('PUT', targetPath, null, { attributes: { value: isFav ? 1 : -1 } }, cred, false);
        return { ok: true };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        if (/401|403|unauthorized|invalid|expired|登录.*失效/i.test(msg)) {
          cred.status = 'expired';
          await saveAccountCred(cred).catch(() => {});
          return { ok: false, cookieExpired: true, message: 'Apple Music 登录凭证已失效，无法同步收藏，请重新登录' };
        }
        return { ok: false, message: 'Apple Music 收藏同步失败：' + msg };
      }
    },

    async onSettingsChanged(values) {
      if (values && typeof values.storefront === 'string') {
        setStorefront(values.storefront);
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Math.min(25, Number((args && args.limit) || 25)));
      if (!q) {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }
      const sf = getStorefront();
      const offset = (page - 1) * limit;

      if (searchType === 'mv' || searchType === 'video') {
        return { mvs: [], total: 0, hasMore: false };
      }

      const apiType =
        searchType === 'album'
          ? 'albums'
          : searchType === 'artist' || searchType === 'singer'
            ? 'artists'
            : searchType === 'playlist' || searchType === 'songlist'
              ? 'playlists'
              : 'songs';

      const body = await catalogGet(sf, '/v1/catalog/' + sf + '/search', {
        term: q,
        types: apiType,
        limit,
        offset
      });

      const group = (body.results && body.results[apiType]) || {};
      const list = Array.isArray(group.data) ? group.data : [];
      const hasMore = Boolean(group.next);

      if (apiType === 'albums') {
        return { albums: list.map(mapAlbum), hasMore };
      }
      if (apiType === 'artists') {
        return { artists: list.map(mapArtist), hasMore };
      }
      if (apiType === 'playlists') {
        return { playlists: list.map(mapPlaylist), hasMore };
      }
      return {
        tracks: list.map(function (song) { return mapSong(song, sf); }),
        hasMore
      };
    },

    async getHotSearch() {
      try {
        const sf = getStorefront();
        const charts = await fetchCharts(sf);
        const first = charts[0];
        if (!first || !first.tracks.length) return { words: [] };
        const words = first.tracks.slice(0, 15).map(function (t, idx) {
          return {
            keyword: t.title,
            subtitle: t.artist,
            badge: idx < 3 ? 'TOP ' + (idx + 1) : undefined
          };
        });
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const sf = getStorefront();
        const body = await catalogGet(sf, '/v1/catalog/' + sf + '/search/suggestions', {
          term: q,
          kinds: 'terms',
          limit: 10
        });
        const raw = (body.results && body.results.suggestions) || [];
        const tips = [];
        for (let i = 0; i < raw.length; i++) {
          const term = String((raw[i] && (raw[i].searchTerm || raw[i].displayTerm)) || '').trim();
          if (term) tips.push(term);
        }
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sf = getStorefront();
      const sections = [];
      try {
        const playlists = await fetchFeaturedPlaylists(sf);
        if (playlists.length) {
          sections.push({
            id: 'am.playlists',
            type: 'horizontal_shelf',
            title: 'Apple Music · 精选歌单',
            items: playlists.slice(0, 10).map(function (pl) {
              return {
                id: 'pl_' + pl.id,
                title: pl.name,
                subtitle: pl.author || 'Apple Music',
                coverUrl: pl.coverUrl,
                actionId: 'openPlaylist',
                payload: pl.actionPayload,
                presentation: { badges: [{ text: 'AM 歌单' }] }
              };
            })
          });
        }
      } catch (_) {}

      try {
        const charts = await fetchCharts(sf);
        const top = charts[0];
        if (top && top.tracks.length) {
          sections.push({
            id: 'am.charts',
            type: 'horizontal_shelf',
            title: 'Apple Music · ' + top.name,
            items: top.tracks.slice(0, 10).map(function (t, idx) {
              return {
                id: t.id,
                title: t.title,
                subtitle: t.artist,
                coverUrl: t.coverUrl,
                actionId: 'playChartTrack',
                payload: { storefront: sf, chartId: top.chartId, index: idx },
                presentation: { badges: [{ text: (t.pluginExtra && t.pluginExtra.qualityLabel) || 'AM' }] }
              };
            })
          });
        }
      } catch (_) {}
      return sections;
    },

    async getSupportedQualities() {
      let apiKey = '';
      try {
        apiKey = String((await host.storage.secretGet(SECRET_API_KEY)) || '').trim();
      } catch (_) {}
      if (!apiKey) return { bySource: {} };
      return {
        activeScriptName: 'Apple Music 直解',
        bySource: {
          am: ['hires', 'flac24bit', 'flac', '320k', '128k']
        }
      };
    },

    async resolveStream(args) {
      return resolveStreamViaCardKey(args);
    },

    async getLibraryPage(args) {
      let sf = getStorefront();
      let themeId = getSelectedTheme();
      if (args && args.filterChipId) {
        if (isValidStorefront(args.filterChipId)) {
          sf = setStorefront(args.filterChipId);
        } else if (String(args.filterChipId).startsWith('theme:') || args.filterChipId === 'all') {
          themeId = setSelectedTheme(args.filterChipId);
        }
      }
      const results = await Promise.all([
        fetchThemePlaylists(sf, themeId).catch(function () { return []; }),
        fetchCharts(sf).catch(function () { return []; }),
        fetchGenres(sf).catch(function () { return []; })
      ]);
      return buildLibraryRootPage(sf, themeId, results[0], results[1], results[2]);
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const songId = String(extra.songmid || extra.songId || (track && track.id) || '').replace(/^am:/, '').trim();
      if (!songId) return null;

      const sf = isValidStorefront(extra.storefront) ? String(extra.storefront) : getStorefront();
      let ttml = null;
      try {
        const cred = await loadAccountCred();
        const body = cred
          ? await userApiRequest('GET', '/v1/catalog/' + sf + '/songs/' + encodeURIComponent(songId), { include: 'lyrics' }, null, cred, false)
          : await catalogGet(sf, '/v1/catalog/' + sf + '/songs/' + encodeURIComponent(songId), { include: 'lyrics' });
        const song = body && body.data && body.data[0];
        const lyrData = song && song.relationships && song.relationships.lyrics && song.relationships.lyrics.data;
        if (Array.isArray(lyrData) && lyrData[0] && lyrData[0].attributes && lyrData[0].attributes.ttml) {
          ttml = String(lyrData[0].attributes.ttml);
        }
      } catch (_) {}

      if (!ttml) {
        ttml = await fetchCardLyricFallback(songId);
      }
      if (!ttml) return null;
      return parseTtmlToPayload(ttml);
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      const sf = isValidStorefront(payload.storefront) ? String(payload.storefront) : getStorefront();

      if (actionId === 'openAccountPanel') {
        return { openAccountPanel: true };
      }
      if (actionId === 'startLogin') {
        return startLoginFlow(payload.method || 'web');
      }
      if (actionId === 'completeWebLogin') {
        const map = Object.assign({}, parseCookieMap(payload.cookie || ''), payload.cookies && typeof payload.cookies === 'object' ? payload.cookies : {});
        const token = String(map['media-user-token'] || map.mediaUserToken || '').trim();
        if (!token) {
          return { toast: '未检测到 media-user-token，请确认已在网页中完成 Apple ID 登录' };
        }
        try {
          const saved = await hydrateAndSaveAppleAccount(token, String(payload.cookie || ''));
          return { accountChanged: true, refreshView: true, toast: 'Apple Music 登录成功：' + (saved.nickname || saved.storefront.toUpperCase()) };
        } catch (e) {
          return { toast: '登录验证失败：' + String(e) };
        }
      }
      if (actionId === 'completeCookieLogin') {
        const raw = String(payload.cookie || '').trim();
        if (!raw) return { toast: '请输入 media-user-token 或完整 Cookie' };
        const map = parseCookieMap(raw);
        const token = String(map['media-user-token'] || map.mediaUserToken || (raw.indexOf('=') === -1 ? raw : '')).trim();
        if (!token) return { toast: '未找到 media-user-token，请检查格式' };
        try {
          const saved = await hydrateAndSaveAppleAccount(token, raw.indexOf('=') >= 0 ? raw : ('media-user-token=' + token));
          return { accountChanged: true, refreshView: true, toast: 'Apple Music 凭证已保存：' + (saved.nickname || saved.storefront.toUpperCase()) };
        } catch (e) {
          return { toast: 'Token 校验失败：' + String(e) };
        }
      }
      if (actionId === 'openMine') {
        return { page: await buildMinePage() };
      }
      if (actionId === 'openLibrarySongs') {
        const cred = await loadAccountCred();
        if (!cred) return { toast: '请先登录 Apple Music 账号', openAccountPanel: true };
        const rows = await fetchLibraryPaginated('/v1/me/library/songs', 5, { limit: 100 });
        const tracks = rows.map(function (s) { return mapLibrarySong(s, cred.storefront || sf); });
        cachedLibraryCollections.songs = tracks;
        return {
          page: buildTrackCollectionPage(
            'am_lib_songs_page',
            'Apple Music · 资料库歌曲',
            '共 ' + tracks.length + ' 首',
            tracks,
            'playLibraryCollection',
            { key: 'songs' }
          )
        };
      }
      if (actionId === 'openRecentlyAdded') {
        const cred = await loadAccountCred();
        if (!cred) return { toast: '请先登录 Apple Music 账号', openAccountPanel: true };
        const resp = await userApiRequest('GET', '/v1/me/library/recently-added', { limit: 50 }, null, cred, false);
        const rows = Array.isArray(resp && resp.data) ? resp.data : [];
        const tracks = [];
        for (let i = 0; i < rows.length; i++) {
          const item = rows[i];
          if (!item) continue;
          if (item.type === 'library-songs' || item.type === 'songs') {
            tracks.push(mapLibrarySong(item, cred.storefront || sf));
          }
        }
        cachedLibraryCollections.recent = tracks;
        return {
          page: buildTrackCollectionPage(
            'am_lib_recent_page',
            'Apple Music · 最近添加',
            '最近添加的资料库歌曲 · 共 ' + tracks.length + ' 首',
            tracks,
            'playLibraryCollection',
            { key: 'recent' }
          )
        };
      }
      if (actionId === 'playLibraryCollection') {
        const list = cachedLibraryCollections[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'switchStorefront') {
        const nextSf = setStorefront(payload.storefront);
        const themeId = getSelectedTheme();
        const results = await Promise.all([
          fetchThemePlaylists(nextSf, themeId).catch(function () { return []; }),
          fetchCharts(nextSf).catch(function () { return []; }),
          fetchGenres(nextSf).catch(function () { return []; })
        ]);
        return {
          page: buildLibraryRootPage(nextSf, themeId, results[0], results[1], results[2]),
          replacePage: true
        };
      }

      if (actionId === 'switchTheme') {
        const nextTheme = setSelectedTheme(payload.themeId);
        const results = await Promise.all([
          fetchThemePlaylists(sf, nextTheme).catch(function () { return []; }),
          fetchCharts(sf).catch(function () { return []; }),
          fetchGenres(sf).catch(function () { return []; })
        ]);
        return {
          page: buildLibraryRootPage(sf, nextTheme, results[0], results[1], results[2]),
          replacePage: true
        };
      }

      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || payload.id || '');
        if (!playlistId) return {};
        const detail = await fetchPlaylistDetail(sf, playlistId, payload);
        return {
          page: buildTrackCollectionPage(
            'am_pl_' + playlistId,
            detail.name,
            detail.author + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playPlaylistTrack',
            { storefront: sf, playlistId }
          )
        };
      }

      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const detail = await fetchPlaylistDetail(sf, playlistId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openBoard') {
        const chartId = String(payload.chartId || 'most-played');
        const genreId = String(payload.genreId || '');
        const detail = await fetchChartTracks(sf, chartId, genreId);
        return {
          page: buildTrackCollectionPage(
            'am_chart_' + sf + '_' + chartId + (genreId ? '_' + genreId : ''),
            String(payload.name || detail.name || 'Apple Music 榜单'),
            'Apple Music ' + getRegionLabel(sf) + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playChartTrack',
            { storefront: sf, chartId, genreId }
          )
        };
      }

      if (actionId === 'playChartTrack') {
        const chartId = String(payload.chartId || 'most-played');
        const genreId = String(payload.genreId || '');
        const detail = await fetchChartTracks(sf, chartId, genreId);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        const detail = await fetchAlbumDetail(sf, albumId, payload);
        return {
          page: buildTrackCollectionPage(
            'am_album_' + albumId,
            detail.name,
            (detail.artist || 'Apple Music 专辑') + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playAlbumTrack',
            { storefront: sf, albumId }
          )
        };
      }

      if (actionId === 'playAlbumTrack') {
        const albumId = String(payload.albumId || '');
        const detail = await fetchAlbumDetail(sf, albumId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || payload.id || '');
        if (!artistId) return {};
        const detail = await fetchArtistDetail(sf, artistId, payload);
        return {
          page: buildTrackCollectionPage(
            'am_artist_' + artistId,
            detail.name,
            'Apple Music 热门单曲 · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playArtistTrack',
            { storefront: sf, artistId }
          )
        };
      }

      if (actionId === 'playArtistTrack') {
        const artistId = String(payload.artistId || '');
        const detail = await fetchArtistDetail(sf, artistId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      const count = (res && res.tracks && res.tracks.length) || 0;
      return {
        ok: count > 0,
        message: count > 0
          ? 'Apple Music 接口连通正常：已返回「' + res.tracks[0].title + '」'
          : 'Apple Music 搜索未返回结果'
      };
    }
  };
})();
;/* V3-UI (3.x 改版 UI 线): 官方风格首页头图（不含快捷入口）.
   Append-only patch: wraps the exported plugin object, never edits author business code.
   V10 (action error feedback) / V16 (page cache) intentionally NOT restored. */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p) return;
  var BRAND = {
  "id": "am.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "am_brand_item",
      "title": "Apple Music · 听见好音乐",
      "subtitle": "主题歌单 · 官方榜单 · 资料库",
      "actionId": "openBoard",
      "payload": {
        "chartId": "most-played"
      },
      "presentation": {
        "badges": [
          {
            "text": "Apple Music"
          }
        ]
      }
    }
  ]
};

  /* L1: official-style home header (quick-entry chips intentionally removed) */
  if (typeof p.getHomeSections === 'function' && !p.__v3HomeUi) {
    var rawHome = p.getHomeSections.bind(p);
    p.getHomeSections = async function () {
      var sections = await rawHome.apply(p, arguments);
      if (!Array.isArray(sections)) return sections;
      if (!sections.some(function (b) { return b && b.id === BRAND.id; })) {
        sections.unshift(BRAND);
      }
      return sections;
    };
    p.__v3HomeUi = true;
  }
})();

;/* V3-UI-POLISH: 专辑/歌单封面统一三列中卡片 + 超过 50 条的列表自动换页.
   换页由内置动作 v3uiPage 完成（仅改写返回的展示页，不改作者业务代码与原始索引）。 */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__v3UiPolish) return;
  var PAGE_SIZE = 50;
  var PAGE_ACTION = 'v3uiPage';
  var MAX_ENTRIES = 24;
  var pageCache = new Map();
  var pageSeq = 0;

  function isCoverItem(it) {
    if (!it || typeof it !== 'object') return false;
    var a = String(it.actionId || '');
    if (/^open(?:Sub)?(?:Album|Playlist)s?$/i.test(a)) return true;
    var pl = it.payload && typeof it.payload === 'object' ? it.payload : null;
    if (pl && pl.index == null && /(?:album|playlist)/i.test(a) && (pl.albumId || pl.playlistId)) return true;
    return false;
  }
  function isCoverBlock(b) {
    var t = String(b.type || '');
    if (t !== 'dial_grid' && t !== 'horizontal_shelf' && t !== 'grouped_cards') return false;
    var items = Array.isArray(b.items) ? b.items : [];
    if (items.length) {
      var hits = 0;
      for (var i = 0; i < items.length; i++) if (isCoverItem(items[i])) hits++;
      if (hits >= Math.max(1, Math.ceil(items.length * 0.6))) return true;
    }
    if (t === 'dial_grid' && items.some(function (x) { return x && (x.coverUrl || x.cover); })) return true;
    var label = String(b.id || '') + ' ' + String(b.title || '');
    return /(?:专辑|歌单)/.test(label) || /(?:album|playlist)/i.test(label);
  }
  function normalizeBlock(b) {
    if (!b || typeof b !== 'object') return b;
    var t = String(b.type || '');
    if (t === 'dial_grid') {
      b.columns = 3;
    } else if ((t === 'horizontal_shelf' || t === 'grouped_cards') && isCoverBlock(b)) {
      b.type = 'dial_grid';
      b.columns = 3;
    }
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
