(function () {
  const SOURCE_ID = 'yt';
  const YTM_ORIGIN = 'https://music.youtube.com';
  const WEB_ORIGIN = 'https://www.youtube.com';
  const GUEST_API = 'https://youtubei.googleapis.com';
  const ACCOUNT_SECRET_KEY = 'yt_account_cred';
  const VISITOR_KV_KEY = 'yt_visitor_data_v1';
  const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const IOS_UA = 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
  const ANDROID_MUSIC_UA = 'com.google.android.apps.youtube.music/7.21.50 (Linux; U; Android 14)';

  const COOKIE_PAIRS = [
    ['SAPISID', 'SID'],
    ['__Secure-3PAPISID', '__Secure-3PSID'],
    ['__Secure-1PAPISID', '__Secure-1PSID']
  ];
  const ALLOWED_COOKIES = [
    'SAPISID', 'SID', '__Secure-3PAPISID', '__Secure-3PSID', '__Secure-1PAPISID', '__Secure-1PSID',
    'HSID', 'SSID', 'APISID', 'SIDCC',
    '__Secure-1PSIDTS', '__Secure-3PSIDTS', '__Secure-1PSIDCC', '__Secure-3PSIDCC'
  ];

  const SEARCH_PARAMS = {
    song: 'EgWKAQIIAWoMEA4QChADEAQQCRAF',
    mv: 'EgWKAQIQAWoMEA4QChADEAQQCRAF',
    album: 'EgWKAQIYAWoMEA4QChADEAQQCRAF',
    artist: 'EgWKAQIgAWoMEA4QChADEAQQCRAF',
    playlist: 'Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D'
  };

  const LOGIN_METHODS = [
    { id: 'web', label: 'Google / YT Music 网页登录', kind: 'web', subtitle: '登录 Google 账号后自动提取 YouTube Music 会话 Cookie' },
    { id: 'cookie', label: '手动导入 Cookie', kind: 'cookie', subtitle: '粘贴来自 music.youtube.com 包含 SAPISID 与 SID 的 Cookie' }
  ];

  let observedRemixVersion = '1.20260707.12.00';
  let observedSts = 20796;
  const cachedYtCollections = Object.create(null);
  const cachedPlaybackUrls = Object.create(null);

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function todayYmd() {
    const d = new Date();
    return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
  }

  function randomCpn() {
    const bytes = host.utils.crypto.randomBytes(12);
    return host.utils.buffer.bufToString(bytes, 'base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '').slice(0, 16);
  }

  function maskId(val) {
    const s = String(val || '').trim();
    if (!s) return '';
    if (s.length <= 6) return s;
    return s.slice(0, 3) + '…' + s.slice(-3);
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

  function extractAuthFromCookies(rawCookies) {
    let secret = '';
    for (const pair of COOKIE_PAIRS) {
      if (rawCookies[pair[0]] && rawCookies[pair[1]]) {
        secret = String(rawCookies[pair[0]]);
        break;
      }
    }
    if (!secret) return null;
    const filtered = [];
    for (const key of ALLOWED_COOKIES) {
      if (rawCookies[key]) filtered.push(key + '=' + rawCookies[key]);
    }
    if (!filtered.length) return null;
    return { secret, cookie: filtered.join('; ') };
  }

  async function loadAccount() {
    if (!host.storage || !host.storage.secretGet) return null;
    try {
      const raw = await host.storage.secretGet(ACCOUNT_SECRET_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.cookie || !parsed.secret) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function saveAccount(cred) {
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
  }

  async function clearAccount() {
    await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
  }

  async function getVisitorData(cred) {
    if (cred && cred.visitorData) return cred.visitorData;
    try {
      return String((await host.storage.kvGet(VISITOR_KV_KEY)) || '').trim();
    } catch (_) {
      return '';
    }
  }

  function setVisitorData(val) {
    const clean = String(val || '').trim();
    if (!clean || !/^[A-Za-z0-9_.%+=/-]{1,2048}$/.test(clean)) return;
    try { host.storage.kvSet(VISITOR_KV_KEY, clean); } catch (_) {}
  }

  function sapisidHashHeader(secret, site) {
    const t = nowSec();
    const digest = host.utils.crypto.sha1(t + ' ' + secret + ' ' + site);
    return 'SAPISIDHASH ' + t + '_' + digest;
  }

  async function bootstrapYtCfg(cookieStr) {
    const out = { authUser: '0', visitorData: '', datasyncId: '' };
    try {
      const resp = await host.net.request({
        url: YTM_ORIGIN + '/',
        method: 'GET',
        timeoutMs: 12000,
        headers: { 'User-Agent': DESKTOP_UA, Cookie: cookieStr }
      });
      const html = String(resp.bodyText || '').slice(0, 1024 * 1024);
      const re = /(?:^|;)\s*(?:window\.)?ytcfg\.set\s*\(\s*(\{[\s\S]*?\})\s*\)\s*;/g;
      let m;
      while ((m = re.exec(html)) !== null) {
        try {
          const cfg = JSON.parse(m[1]);
          if (cfg && cfg.LOGGED_IN === false) continue;
          if (cfg.SESSION_INDEX !== undefined && /^[0-9]$/.test(String(cfg.SESSION_INDEX))) {
            out.authUser = String(cfg.SESSION_INDEX);
          }
          if (cfg.VISITOR_DATA) out.visitorData = String(cfg.VISITOR_DATA);
          if (cfg.DATASYNC_ID) out.datasyncId = String(cfg.DATASYNC_ID);
        } catch (_) {}
      }
    } catch (_) {}
    return out;
  }

  async function innertube(path, bodyObj, opts) {
    const o = opts || {};
    const cred = o.anon ? null : (o.cred !== undefined ? o.cred : (await loadAccount()));
    const clientMode = o.client || 'WEB_REMIX';
    const isAuthed = Boolean(cred && cred.cookie && cred.secret) && clientMode !== 'ANDROID_MUSIC' && clientMode !== 'IOS';
    const target = !isAuthed
      ? GUEST_API
      : ((path === 'account/accounts_list' || clientMode === 'WEB') ? WEB_ORIGIN : YTM_ORIGIN);
    const site = target === WEB_ORIGIN ? WEB_ORIGIN : YTM_ORIGIN;
    const realPath = path === 'web-player' ? 'player' : path;

    let clientName = 'WEB_REMIX';
    let clientIdHeader = '67';
    let clientVersion = observedRemixVersion;
    let ua = DESKTOP_UA;
    if (clientMode === 'WEB') {
      clientName = 'WEB';
      clientIdHeader = '1';
      clientVersion = '2.' + todayYmd() + '.00.00';
    } else if (clientMode === 'ANDROID_MUSIC') {
      clientName = 'ANDROID_MUSIC';
      clientIdHeader = '21';
      clientVersion = '7.21.50';
      ua = ANDROID_MUSIC_UA;
    } else if (clientMode === 'IOS') {
      clientName = 'IOS';
      clientIdHeader = '5';
      clientVersion = '19.45.4';
      ua = IOS_UA;
    }

    const visitor = (clientMode === 'WEB_REMIX') ? (await getVisitorData(cred)) : '';
    const clientCtx = {
      clientName,
      clientVersion,
      hl: 'zh-CN'
    };
    if (clientMode === 'IOS') {
      clientCtx.deviceMake = 'Apple';
      clientCtx.deviceModel = 'iPhone16,2';
      clientCtx.osName = 'iPhone';
      clientCtx.osVersion = '18.1.0';
    }
    if (visitor) clientCtx.visitorData = visitor;

    const payload = Object.assign({}, bodyObj || {}, {
      context: Object.assign({ client: clientCtx }, isAuthed ? { user: {} } : {})
    });

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': ua,
      Origin: site,
      Referer: site + '/',
      'X-YouTube-Client-Name': clientIdHeader,
      'X-YouTube-Client-Version': clientVersion
    };
    if (visitor) headers['X-Goog-Visitor-Id'] = visitor;
    if (isAuthed) {
      headers.Authorization = sapisidHashHeader(cred.secret, site);
      headers.Cookie = cred.cookie;
      headers['X-Goog-AuthUser'] = String(cred.authUser || '0');
      headers['X-Origin'] = site;
      headers['X-Goog-Api-Format-Version'] = '1';
    }

    let url = target + '/youtubei/v1/' + realPath + '?prettyPrint=false';
    if (o.cursor) {
      const enc = String(o.cursor).replace(/\+/g, '%2B');
      url += '&ctoken=' + enc + '&continuation=' + enc;
    }

    const resp = await host.net.request({
      url,
      method: 'POST',
      timeoutMs: o.timeoutMs || 22000,
      headers,
      body: payload
    });
    if (resp.statusCode >= 400) {
      const err = new Error('YouTube Music 接口错误 (' + resp.statusCode + ')');
      err.statusCode = resp.statusCode;
      throw err;
    }
    const data = (resp.body && typeof resp.body === 'object') ? resp.body : JSON.parse(resp.bodyText || '{}');
    if (clientMode === 'WEB_REMIX' && data && data.responseContext) {
      if (data.responseContext.visitorData) setVisitorData(data.responseContext.visitorData);
      const stp = data.responseContext.serviceTrackingParams;
      if (Array.isArray(stp)) {
        for (const s of stp) {
          if (s && s.service === 'CSI' && Array.isArray(s.params)) {
            const cver = s.params.find(p => p && p.key === 'cver');
            if (cver && /^1\.\d{8}\.\d+\.\d+$/.test(String(cver.value))) {
              observedRemixVersion = String(cver.value);
            }
          }
        }
      }
      const ytCfg = data.responseContext.webResponseContextExtensionData && data.responseContext.webResponseContextExtensionData.ytConfigData;
      if (ytCfg && Number(ytCfg.sts) > 0) observedSts = Number(ytCfg.sts);
    }
    return data;
  }

  // ---------------------------------------------------------------------------
  // InnerTube Tree Traversal & Item Parsing
  // ---------------------------------------------------------------------------

  function rows(v) {
    return Array.isArray(v) ? v : [];
  }

  function labelOf(v) {
    if (!v) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v.simpleText === 'string') return v.simpleText.trim();
    if (typeof v.content === 'string') return v.content.trim();
    if (Array.isArray(v.runs)) return v.runs.map(r => (r && r.text) || '').join('').trim();
    return '';
  }

  function coverOf(v) {
    if (!v) return null;
    const node = v.thumbnailRenderer || v.thumbnail || v.thumbnails || v;
    const list = (node && node.musicThumbnailRenderer && node.musicThumbnailRenderer.thumbnail && node.musicThumbnailRenderer.thumbnail.thumbnails) ||
      (node && node.thumbnails) ||
      (Array.isArray(node) ? node : []);
    if (!Array.isArray(list) || !list.length) return null;
    let best = null;
    let bestW = -1;
    for (const t of list) {
      if (!t || !t.url) continue;
      let u = String(t.url).trim();
      if (u.startsWith('//')) u = 'https:' + u;
      if (!/^https:\/\//i.test(u)) continue;
      const w = Number(t.width || 0);
      if (w >= bestW) { bestW = w; best = u; }
    }
    return best;
  }

  function findAll(root, keys) {
    const out = [];
    const target = Object.create(null);
    for (const k of keys) target[k] = true;
    function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 28) return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
        return;
      }
      const ks = Object.keys(node);
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i];
        const v = node[k];
        if (target[k] && v && typeof v === 'object') out.push(v);
        walk(v, depth + 1);
      }
    }
    walk(root, 0);
    return out;
  }

  function findFirst(root, keys) {
    const list = findAll(root, keys);
    return list.length ? list[0] : null;
  }

  function pageTypeOf(ep) {
    return String(
      (ep && ep.browseEndpointContextSupportedConfigs &&
        ep.browseEndpointContextSupportedConfigs.browseEndpointContextMusicConfig &&
        ep.browseEndpointContextSupportedConfigs.browseEndpointContextMusicConfig.pageType) || ''
    );
  }

  function parseDurationMs(str) {
    const m = /^(\d{1,2}:)?(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
    if (!m) return 0;
    const h = m[1] ? parseInt(m[1], 10) : 0;
    const min = parseInt(m[2], 10);
    const sec = parseInt(m[3], 10);
    return (h * 3600 + min * 60 + sec) * 1000;
  }

  function parseItems(root, libraryKind) {
    const songs = [];
    const albums = [];
    const artists = [];
    const playlists = [];
    const seenSong = Object.create(null);
    const seenAlb = Object.create(null);
    const seenArt = Object.create(null);
    const seenPl = Object.create(null);

    const nodes = findAll(root, ['musicResponsiveListItemRenderer', 'musicTwoRowItemRenderer', 'playlistPanelVideoRenderer']);
    for (const r of nodes) {
      const flex = rows(r.flexColumns).map(c => c && c.musicResponsiveListItemFlexColumnRenderer && c.musicResponsiveListItemFlexColumnRenderer.text);
      const heading = flex[0] || r.title;
      const title = labelOf(heading);
      if (!title) continue;

      const headingRun0 = heading && Array.isArray(heading.runs) ? heading.runs[0] : null;
      const endpoint = r.navigationEndpoint || (headingRun0 && headingRun0.navigationEndpoint) || null;
      const browse = (endpoint && endpoint.browseEndpoint) || (headingRun0 && headingRun0.navigationEndpoint && headingRun0.navigationEndpoint.browseEndpoint) || null;
      const watch = (endpoint && endpoint.watchEndpoint) || (headingRun0 && headingRun0.navigationEndpoint && headingRun0.navigationEndpoint.watchEndpoint) || null;
      const watchPl = endpoint && endpoint.watchPlaylistEndpoint;
      const overlayWatch = r.overlay && r.overlay.musicItemThumbnailOverlayRenderer && r.overlay.musicItemThumbnailOverlayRenderer.content &&
        r.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer &&
        r.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint &&
        r.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint.watchEndpoint;

      const browseId = String((browse && browse.browseId) || '').trim();
      const type = pageTypeOf(browse);
      const vid = String(
        (r.playlistItemData && r.playlistItemData.videoId) ||
        r.videoId ||
        (watch && watch.videoId) ||
        (!browseId && !watchPl && overlayWatch && overlayWatch.videoId) || ''
      ).trim();

      const infoBlocks = flex.slice(1).concat([r.longBylineText, r.shortBylineText, r.subtitle]).filter(Boolean);
      const allRuns = [];
      for (const blk of infoBlocks) {
        if (blk && Array.isArray(blk.runs)) {
          for (const run of blk.runs) allRuns.push(run);
        }
      }

      const itemArtists = [];
      let itemAlbum = '';
      let itemAlbumId = '';
      let durMs = 0;

      for (const run of allRuns) {
        if (!run || !run.text) continue;
        const txt = String(run.text).trim();
        const b = run.navigationEndpoint && run.navigationEndpoint.browseEndpoint;
        const bid = String((b && b.browseId) || '');
        const pt = pageTypeOf(b);
        if (bid && (pt.endsWith('_ARTIST') || /^UC/.test(bid))) {
          if (itemArtists.indexOf(txt) === -1) itemArtists.push(txt);
        } else if (bid && (pt.endsWith('_ALBUM') || bid.startsWith('MPRE'))) {
          if (!itemAlbum) { itemAlbum = txt; itemAlbumId = bid; }
        } else if (!durMs && /^\d{1,2}:\d{2}(:\d{2})?$/.test(txt)) {
          durMs = parseDurationMs(txt);
        }
      }
      if (!durMs && r.lengthText) durMs = parseDurationMs(labelOf(r.lengthText));
      if (!durMs && Array.isArray(r.fixedColumns)) {
        for (const fc of r.fixedColumns) {
          const d = parseDurationMs(labelOf(fc && fc.musicResponsiveListItemFixedColumnRenderer && fc.musicResponsiveListItemFixedColumnRenderer.text));
          if (d > 0) { durMs = d; break; }
        }
      }
      if (!durMs && Number(r.lengthSeconds) > 0) durMs = Number(r.lengthSeconds) * 1000;

      if (!itemArtists.length && infoBlocks.length) {
        const subParts = labelOf(infoBlocks[0]).split(/\s*[•·]\s*/).map(s => s.trim()).filter(Boolean);
        for (const sp of subParts) {
          if (/^\d{1,2}:\d{2}/.test(sp) || /^(Song|Video|歌曲|视频|Single|Album|EP|Playlist|播放|次观看|views|plays)/i.test(sp)) continue;
          itemArtists.push(sp);
          break;
        }
      }

      const coverUrl = coverOf(r.thumbnailRenderer || r.thumbnail);

      // Classify
      if (browseId && (type.endsWith('_ALBUM') || browseId.startsWith('MPRE'))) {
        if (!seenAlb[browseId]) {
          seenAlb[browseId] = true;
          albums.push({
            id: browseId,
            sourceId: SOURCE_ID,
            name: title,
            artist: itemArtists.join('、'),
            coverUrl,
            actionId: 'openAlbum',
            actionPayload: { albumId: browseId, name: title, artist: itemArtists.join('、'), coverUrl }
          });
        }
        continue;
      }

      if (browseId && (type.endsWith('_ARTIST') || (/^UC/.test(browseId) && (type.indexOf('USER') === -1 || libraryKind === 'artists')))) {
        if (!seenArt[browseId]) {
          seenArt[browseId] = true;
          artists.push({
            id: browseId,
            sourceId: SOURCE_ID,
            name: title,
            coverUrl,
            actionId: 'openArtist',
            actionPayload: { artistId: browseId, name: title, coverUrl }
          });
        }
        continue;
      }

      const plIdRaw = browseId.startsWith('VL') || type.endsWith('_PLAYLIST')
        ? browseId
        : (watchPl && watchPl.playlistId) || (!vid && watch && watch.playlistId) || '';
      if (plIdRaw) {
        const pid = plIdRaw.replace(/^VL/, '');
        if (pid && pid !== 'SE' && !seenPl[pid]) {
          seenPl[pid] = true;
          playlists.push({
            id: pid,
            sourceId: SOURCE_ID,
            name: title,
            author: itemArtists.join('、') || 'YouTube Music',
            coverUrl,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: pid, params: (browse && browse.params) || '', name: title, coverUrl }
          });
        }
        continue;
      }

      if (/^[A-Za-z0-9_-]{11}$/.test(vid) && type.indexOf('PODCAST') === -1) {
        if (!seenSong[vid]) {
          seenSong[vid] = true;
          songs.push({
            id: SOURCE_ID + ':' + vid,
            sourceId: SOURCE_ID,
            title,
            artist: itemArtists.join('、') || 'YouTube Music',
            album: itemAlbum,
            durationMs: durMs,
            coverUrl: coverUrl || ('https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg'),
            quality: '320k',
            pluginExtra: {
              id: vid,
              videoId: vid,
              songmid: vid,
              songId: vid,
              albumId: itemAlbumId,
              setVideoId: String((r.playlistItemData && r.playlistItemData.playlistSetVideoId) || r.playlistSetVideoId || ''),
              playerParams: String((watch && watch.params) || '')
            }
          });
        }
      }
    }
    return { songs, albums, artists, playlists };
  }

  // ---------------------------------------------------------------------------
  // Account & Profile
  // ---------------------------------------------------------------------------

  async function fetchYtAccountProfile(cred) {
    const data = await innertube('account/account_menu', {}, { cred });
    const header = findFirst(data, ['activeAccountHeaderRenderer']);
    let nickname = header ? labelOf(header.accountName) : '';
    let avatarUrl = header ? coverOf(header.accountPhoto) : null;
    let handle = header ? labelOf(header.channelHandle).replace(/[\u200e\u200f\u2066-\u2069]/g, '') : '';
    const isPremium = Boolean(
      (data.responseContext && data.responseContext.mainAppWebResponseContext && data.responseContext.mainAppWebResponseContext.isPremium) ||
      (data.responseContext && data.responseContext.webResponseContextExtensionData && data.responseContext.webResponseContextExtensionData.ytConfigData && data.responseContext.webResponseContextExtensionData.ytConfigData.isPremium)
    );
    const loggedOut = data.responseContext && data.responseContext.mainAppWebResponseContext && data.responseContext.mainAppWebResponseContext.loggedOut;
    if (loggedOut === true || loggedOut === 'true') {
      return { ok: false, expired: true };
    }
    if (!nickname && !handle) {
      try {
        const listData = await innertube('account/accounts_list', {
          requestType: 'ACCOUNTS_LIST_REQUEST_TYPE_CHANNEL_SWITCHER',
          callCircumstance: 'SWITCHING_USERS_FULL'
        }, { cred, client: 'WEB' });
        const items = findAll(listData, ['accountItem', 'accountItemRenderer']);
        const sel = items.find(i => i && (i.isSelected === true || i.isSelected === 'true')) || items[0];
        if (sel) {
          nickname = labelOf(sel.accountName) || nickname;
          avatarUrl = coverOf(sel.accountPhoto) || avatarUrl;
          handle = labelOf(sel.channelHandle || sel.accountByline) || handle;
        }
      } catch (_) {}
    }
    if (!nickname && !handle) return { ok: false, expired: false };
    return { ok: true, nickname: nickname || handle || 'YouTube Music 用户', avatarUrl, handle, isPremium };
  }

  function buildSummary(cred) {
    if (!cred || !cred.cookie || !cred.secret) {
      return {
        pluginName: 'YouTube Music (YT)',
        loggedIn: false,
        status: 'loggedOut',
        description: '登录 Google / YouTube Music 后可同步个人歌单、喜欢的音乐、收藏专辑、关注歌手与听歌历史',
        supportsRenewal: false,
        canRenew: false,
        loginMethods: LOGIN_METHODS
      };
    }
    const details = {};
    if (cred.handle) details['账号'] = cred.handle;
    details['会员状态'] = cred.isPremium ? 'YouTube Premium' : '免费账号';
    details['认证方式'] = 'SAPISIDHASH Cookie';
    return {
      pluginName: 'YouTube Music (YT)',
      loggedIn: true,
      status: cred.status || 'healthy',
      accountIdMasked: cred.handle || maskId(cred.secret),
      nickname: cred.nickname || 'YouTube Music 用户',
      avatarUrl: cred.avatarUrl || null,
      description: cred.isPremium ? 'YouTube Music Premium 会员' : '已连接 YouTube Music 个人资料库',
      details,
      supportsRenewal: false,
      canRenew: false,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      loginMethods: LOGIN_METHODS
    };
  }

  function startLoginFlow(method) {
    const m = String(method || 'web').toLowerCase();
    if (m === 'cookie') {
      return {
        formAuth: {
          sessionId: 'yt_cookie_' + Date.now(),
          title: '导入 YouTube Music Cookie',
          subtitle: '粘贴来自 music.youtube.com 包含 SAPISID 与 SID（或 __Secure-3PAPISID 与 __Secure-3PSID）的 Cookie',
          allowPasteFieldKey: 'cookie',
          submitActionId: 'completeCookieLogin',
          submitLabel: '验证并保存',
          fields: [
            { key: 'cookie', label: 'YouTube Cookie', placeholder: 'SAPISID=...; SID=...; ...', multiline: true }
          ]
        }
      };
    }
    return {
      webAuth: {
        sessionId: 'yt_web_' + Date.now(),
        title: 'YouTube Music 网页登录',
        url: 'https://accounts.google.com/ServiceLogin?continue=' + encodeURIComponent('https://music.youtube.com/'),
        userAgent: DESKTOP_UA,
        desktopMode: true,
        captureDomains: ['https://music.youtube.com/', 'https://www.youtube.com/', 'https://youtube.com/'],
        requiredCookies: ['SAPISID', '__Secure-3PAPISID', '__Secure-1PAPISID'],
        completeActionId: 'completeWebLogin',
        helperText: '请完成 Google 账号登录并进入 YouTube Music 首页后，点击右上角「完成登录」'
      }
    };
  }

  async function hydrateAndSaveYtAccount(cookieMap) {
    const auth = extractAuthFromCookies(cookieMap);
    if (!auth) throw new Error('Cookie 中缺少必需的 SAPISID/SID 鉴权对');
    const cfg = await bootstrapYtCfg(auth.cookie);
    const cred = {
      cookie: auth.cookie,
      secret: auth.secret,
      authUser: cfg.authUser || '0',
      visitorData: cfg.visitorData || '',
      nickname: '',
      avatarUrl: null,
      handle: '',
      isPremium: false,
      status: 'healthy',
      lastVerifiedAt: nowSec()
    };
    const prof = await fetchYtAccountProfile(cred);
    if (prof.expired) throw new Error('YouTube 登录态已失效，请重新登录');
    if (prof.ok) {
      cred.nickname = prof.nickname;
      cred.avatarUrl = prof.avatarUrl;
      cred.handle = prof.handle;
      cred.isPremium = prof.isPremium;
    }
    await saveAccount(cred);
    return cred;
  }

  const accountApi = {
    async getSummary() {
      const cred = await loadAccount();
      return buildSummary(cred);
    },
    async startLogin(args) {
      return startLoginFlow(args && args.method);
    },
    async checkHealth() {
      const cred = await loadAccount();
      if (!cred) return { outcome: 'needsLogin', message: '尚未登录 YouTube Music 账号', summary: buildSummary(null) };
      try {
        const prof = await fetchYtAccountProfile(cred);
        if (prof.ok) {
          cred.nickname = prof.nickname || cred.nickname;
          cred.avatarUrl = prof.avatarUrl || cred.avatarUrl;
          cred.handle = prof.handle || cred.handle;
          cred.isPremium = prof.isPremium;
          cred.status = 'healthy';
          cred.lastVerifiedAt = nowSec();
          await saveAccount(cred);
          return { outcome: 'success', message: 'YouTube Music 登录态正常', summary: buildSummary(cred) };
        }
        if (prof.expired) {
          cred.status = 'expired';
          await saveAccount(cred);
          return { outcome: 'needsLogin', message: 'YouTube Music 登录已失效，请重新登录', summary: buildSummary(cred) };
        }
        cred.status = 'degraded';
        await saveAccount(cred);
        return { outcome: 'failed', message: '未获取到完整账号信息', summary: buildSummary(cred) };
      } catch (e) {
        cred.status = 'degraded';
        await saveAccount(cred);
        return { outcome: 'failed', message: '校验异常：' + String(e), summary: buildSummary(cred) };
      }
    },
    async logout() {
      await clearAccount();
      return { outcome: 'success', message: '已退出 YouTube Music 账号', summary: buildSummary(null) };
    }
  };

  // ---------------------------------------------------------------------------
  // Direct Audio Stream Resolution (`player`)
  // ---------------------------------------------------------------------------

  function decodeCodaSignature20796(sig) {
    const s = String(sig || '');
    if (s.length !== 101 && s.length !== 105 && s.length !== 109) return null;
    const arr = s.split('');
    function swap(a, b) { const t = arr[a]; arr[a] = arr[b]; arr[b] = t; }
    swap(0, 22);
    arr.reverse();
    swap(0, 34);
    swap(2, 13);
    return arr.slice(2, -3).join('');
  }

  function parseCipherUrl(cipherStr) {
    const out = {};
    for (const part of String(cipherStr || '').split('&')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      out[decodeURIComponent(part.slice(0, idx))] = decodeURIComponent(part.slice(idx + 1).replace(/\+/g, ' '));
    }
    if (!out.url || !out.s) return '';
    const dec = decodeCodaSignature20796(out.s);
    if (!dec) return '';
    const sp = out.sp || 'sig';
    return out.url + (out.url.indexOf('?') >= 0 ? '&' : '?') + encodeURIComponent(sp) + '=' + encodeURIComponent(dec);
  }

  function pickAudioFormat(data, requestedQuality) {
    const ps = data && data.playabilityStatus;
    if (!ps || ps.status !== 'OK') return null;
    const vd = data.videoDetails || {};
    if (vd.isLive || vd.isLiveContent || vd.isUpcoming) return null;
    const sd = data.streamingData || {};
    const all = rows(sd.adaptiveFormats).concat(rows(sd.formats));
    const candidates = [];
    for (const f of all) {
      if (!f || typeof f !== 'object') continue;
      const mime = String(f.mimeType || '').toLowerCase();
      const isAudioOnly = mime.startsWith('audio/');
      const isMuxed = mime.startsWith('video/mp4');
      if (!isAudioOnly && !isMuxed) continue;
      if (f.drmFamilies || f.licenseInfo) continue;
      let url = String(f.url || '').trim();
      if (!url && (f.signatureCipher || f.cipher)) {
        url = parseCipherUrl(f.signatureCipher || f.cipher);
      }
      if (!url || !/^https:\/\/[^/]*googlevideo\.com\//i.test(url)) continue;
      if (/[?&](?:sabr|ump|live|otf)=1/i.test(url)) continue;
      const itag = Number(f.itag || 0);
      const bitrate = Number(f.averageBitrate || f.bitrate || 0);
      const isAac = mime.indexOf('audio/mp4') !== -1 || itag === 141 || itag === 140 || itag === 139;
      const isOpus = mime.indexOf('audio/webm') !== -1 || itag === 251 || itag === 250 || itag === 249;
      const isDrc = Boolean(f.isDrc) || (String(f.xtags || '').indexOf('drc=1') !== -1);
      const quality = (String(f.audioQuality || '') === 'AUDIO_QUALITY_HIGH' || bitrate >= 200000)
        ? '320k'
        : ((String(f.audioQuality || '') === 'AUDIO_QUALITY_MEDIUM' || bitrate >= 96000) ? '192k' : '128k');
      candidates.push({ url, itag, bitrate, isAudioOnly, isAac, isOpus, isDrc, quality, mime });
    }
    if (!candidates.length) return null;
    const want128 = String(requestedQuality || '').toLowerCase() === '128k';
    candidates.sort((a, b) => {
      if (a.isAudioOnly !== b.isAudioOnly) return a.isAudioOnly ? -1 : 1;
      if (a.isDrc !== b.isDrc) return a.isDrc ? 1 : -1;
      if (a.isAac !== b.isAac) return a.isAac ? -1 : 1; // prefer m4a/AAC for iOS & Android compatibility
      if (want128) return a.bitrate - b.bitrate;
      return b.bitrate - a.bitrate;
    });
    const best = candidates[0];
    const expMatch = /[?&]expire=(\d+)/.exec(best.url);
    const urlExpMs = expMatch ? Number(expMatch[1]) * 1000 : 0;
    const sdExpMs = Number(sd.expiresInSeconds) > 0 ? Date.now() + Number(sd.expiresInSeconds) * 1000 : 0;
    const expiresAt = urlExpMs && sdExpMs ? Math.min(urlExpMs, sdExpMs) : (urlExpMs || sdExpMs || undefined);
    return {
      url: best.url,
      quality: best.quality,
      mimeType: best.isAac ? 'audio/mp4' : (best.isOpus ? 'audio/webm' : 'audio/mp4'),
      expiresAt,
      playbackBaseUrl: data.playbackTracking && data.playbackTracking.videostatsPlaybackUrl && data.playbackTracking.videostatsPlaybackUrl.baseUrl,
      watchtimeBaseUrl: data.playbackTracking && data.playbackTracking.videostatsWatchtimeUrl && data.playbackTracking.videostatsWatchtimeUrl.baseUrl
    };
  }

  async function resolveYtStream(args) {
    const track = (args && args.track) || {};
    const extra = track.pluginExtra || {};
    const vid = String((args && args.songId) || extra.videoId || extra.songmid || track.id || '').replace(/^(yt|ytm):/i, '').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return null;
    const reqQ = String((args && args.quality) || '320k').toLowerCase();

    const attempts = [
      { client: 'IOS', path: 'player', body: { videoId: vid, contentCheckOk: true, racyCheckOk: true } },
      { client: 'WEB_REMIX', path: 'player', body: { videoId: vid, isAudioOnly: true, playbackContext: { contentPlaybackContext: { signatureTimestamp: observedSts } } } },
      { client: 'ANDROID_MUSIC', path: 'player', body: { videoId: vid, contentCheckOk: true, racyCheckOk: true } },
      { client: 'WEB', path: 'web-player', body: { videoId: vid, isAudioOnly: true } }
    ];

    for (const att of attempts) {
      try {
        const data = await innertube(att.path, att.body, { client: att.client, timeoutMs: 12000 });
        const picked = pickAudioFormat(data, reqQ);
        if (picked && picked.url) {
          if (picked.playbackBaseUrl && /^https:\/\/(?:music|s)\.youtube\.com\/api\/stats\/playback\?/.test(picked.playbackBaseUrl)) {
            cachedPlaybackUrls[vid] = {
              baseUrl: picked.playbackBaseUrl,
              watchtimeUrl: (picked.watchtimeBaseUrl && /^https:\/\/(?:music|s)\.youtube\.com\/api\/stats\/watchtime\?/.test(picked.watchtimeBaseUrl))
                ? picked.watchtimeBaseUrl
                : '',
              cpn: randomCpn(),
              savedAt: Date.now()
            };
          }
          return {
            url: picked.url,
            headers: {}, // Never leak YouTube cookies/Authorization to googlevideo.com
            quality: picked.quality,
            mimeType: picked.mimeType,
            requestedQuality: reqQ,
            wasQualityFallback: picked.quality !== reqQ,
            cacheKey: 'yt_' + vid + '_' + picked.quality,
            ...(picked.expiresAt ? { expiresAt: picked.expiresAt } : {})
          };
        }
      } catch (_) {}
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // SDUI Page Builders
  // ---------------------------------------------------------------------------

  function buildTrackPage(id, title, subtitle, tracks, playActionId, payloadBase, opts) {
    const backAction = (opts && opts.backActionId) || 'openHome';
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: backAction, label: '返回', iconName: 'back', payload: {} },
        ...(tracks.length
          ? [{ id: playActionId, label: '播放全部（' + tracks.length + '首）', iconName: 'play', isPrimary: true, payload: Object.assign({ index: 0 }, payloadBase || {}) }]
          : [])
      ],
      blocks: tracks.length
        ? [{
            id: id + '_tracks',
            type: 'media_list',
            title: title + '（共 ' + tracks.length + ' 首）',
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: playActionId,
              payload: Object.assign({ index: i }, payloadBase || {}),
              presentation: { badges: [{ text: 'YT' }] }
            }))
          }]
        : [{ id: id + '_empty', type: 'empty_state', title: '暂无曲目', subtitle: '请稍后重试' }]
    };
  }

  function buildModeChips(mode) {
    return {
      id: 'yt_mode_chips',
      type: 'chips_bar',
      chips: [
        { id: 'yt_m_home', label: '首页推荐', selected: mode === 'home', actionId: 'openHome', payload: {} },
        { id: 'yt_m_charts', label: '排行榜', selected: mode === 'charts', actionId: 'openCharts', payload: {} },
        { id: 'yt_m_new', label: '新碟上架', selected: mode === 'new', actionId: 'openNewReleases', payload: {} },
        { id: 'yt_m_mine', label: '我的资料库', selected: mode === 'mine', actionId: 'openMine', payload: {} }
      ]
    };
  }

  async function buildHomePage() {
    const data = await innertube('browse', { browseId: 'FEmusic_home' });
    const parsed = parseItems(data.contents);
    cachedYtCollections.home_songs = parsed.songs;
    const blocks = [buildModeChips('home')];
    if (parsed.playlists.length) {
      blocks.push({
        id: 'yt_home_playlists',
        type: 'horizontal_shelf',
        title: '精选推荐歌单',
        items: parsed.playlists.slice(0, 16).map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author,
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: pl.actionPayload
        }))
      });
    }
    if (parsed.albums.length) {
      blocks.push({
        id: 'yt_home_albums',
        type: 'horizontal_shelf',
        title: '推荐专辑',
        items: parsed.albums.slice(0, 14).map(a => ({
          id: 'alb_' + a.id,
          title: a.name,
          subtitle: a.artist,
          coverUrl: a.coverUrl,
          actionId: 'openAlbum',
          payload: a.actionPayload
        }))
      });
    }
    if (parsed.songs.length) {
      blocks.push({
        id: 'yt_home_songs',
        type: 'media_list',
        title: '快速选歌（' + parsed.songs.length + ' 首）',
        items: parsed.songs.slice(0, 30).map((t, i) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl,
          actionId: 'playCachedYt',
          payload: { key: 'home_songs', index: i },
          presentation: { badges: [{ text: 'YT' }] }
        }))
      });
    }
    return {
      id: 'yt_home_page',
      title: 'YouTube Music',
      subtitle: '全球曲库与个性化推荐',
      headerActions: [{ id: 'openAccountPanel', label: '账号', iconName: 'account' }],
      blocks
    };
  }

  async function buildMinePage() {
    const cred = await loadAccount();
    const blocks = [buildModeChips('mine')];
    if (!cred) {
      blocks.push({
        id: 'yt_login_guide',
        type: 'empty_state',
        title: '尚未登录 YouTube Music 账号',
        subtitle: '登录 Google 账号后可同步我的歌单、喜欢的音乐、收藏专辑、关注歌手与听歌历史'
      });
      blocks.push({
        id: 'yt_login_methods',
        type: 'chips_bar',
        title: '选择登录方式',
        chips: LOGIN_METHODS.map(m => ({ id: 'yt_l_' + m.id, label: m.label, selected: false, actionId: 'startLogin', payload: { method: m.id } }))
      });
      return {
        id: 'yt_mine_guest',
        title: 'YouTube Music · 我的资料库',
        subtitle: '未登录',
        headerActions: [{ id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }],
        blocks
      };
    }

    const [plData, albData, artData] = await Promise.all([
      innertube('browse', { browseId: 'FEmusic_liked_playlists' }, { cred }).catch(() => ({})),
      innertube('browse', { browseId: 'FEmusic_liked_albums' }, { cred }).catch(() => ({})),
      innertube('browse', { browseId: 'FEmusic_library_corpus_artists' }, { cred }).catch(() => ({}))
    ]);
    const playlists = parseItems(plData.contents, 'playlists').playlists;
    const albums = parseItems(albData.contents, 'albums').albums;
    const artists = parseItems(artData.contents, 'artists').artists;

    blocks.push({
      id: 'yt_user_hero',
      type: 'hero_banner',
      items: [{
        id: 'yt_me',
        title: cred.nickname || 'YouTube Music 用户',
        subtitle: (cred.isPremium ? 'YouTube Premium' : '已登录') + ' · 歌单 ' + playlists.length + ' · 专辑 ' + albums.length + ' · 歌手 ' + artists.length,
        coverUrl: cred.avatarUrl || null,
        actionId: 'openAccountPanel',
        payload: {},
        presentation: { coverShape: 'circle', badges: [{ text: cred.isPremium ? 'Premium' : 'YT' }] }
      }]
    });
    blocks.push({
      id: 'yt_mine_quick',
      type: 'chips_bar',
      title: '快捷入口',
      chips: [
        { id: 'yt_liked', label: '喜欢的音乐', selected: false, actionId: 'openPlaylist', payload: { playlistId: 'LM', name: '喜欢的音乐' } },
        { id: 'yt_history', label: '听歌历史', selected: false, actionId: 'openHistory', payload: {} }
      ]
    });
    if (playlists.length) {
      blocks.push({
        id: 'yt_my_playlists',
        type: 'dial_grid',
        title: '我的歌单（' + playlists.length + '）',
        columns: 2,
        items: playlists.slice(0, 30).map(pl => ({
          id: 'my_pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author,
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: pl.actionPayload
        }))
      });
    }
    if (albums.length) {
      blocks.push({
        id: 'yt_my_albums',
        type: 'horizontal_shelf',
        title: '收藏专辑（' + albums.length + '）',
        items: albums.slice(0, 20).map(a => ({
          id: 'my_alb_' + a.id,
          title: a.name,
          subtitle: a.artist,
          coverUrl: a.coverUrl,
          actionId: 'openAlbum',
          payload: a.actionPayload
        }))
      });
    }
    if (artists.length) {
      blocks.push({
        id: 'yt_my_artists',
        type: 'horizontal_shelf',
        title: '关注歌手（' + artists.length + '）',
        items: artists.slice(0, 20).map(ar => ({
          id: 'my_art_' + ar.id,
          title: ar.name,
          subtitle: 'YouTube Music 歌手',
          coverUrl: ar.coverUrl,
          actionId: 'openArtist',
          payload: ar.actionPayload,
          presentation: { coverShape: 'circle' }
        }))
      });
    }
    return {
      id: 'yt_mine_authed',
      title: 'YouTube Music · 我的资料库',
      subtitle: cred.nickname || '已登录',
      headerActions: [{ id: 'openAccountPanel', label: '账号管理', iconName: 'account' }],
      blocks
    };
  }

  // Exported Plugin Hooks
  globalThis.sollinPlugin = {
    account: accountApi,

    async getSupportedQualities() {
      return {
        activeScriptName: 'YouTube Music 原生',
        bySource: {
          yt: ['320k', '192k', '128k'],
          ytm: ['320k', '192k', '128k']
        }
      };
    },

    async resolveStream(args) {
      return resolveYtStream(args);
    },

    async onToggleFavorite(args) {
      const cred = await loadAccount();
      if (!cred) return null;
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: 'YouTube Music Cookie 已失效，无法同步收藏，请重新登录' };
      }
      const track = (args && args.track) || {};
      const vid = String((track.pluginExtra && track.pluginExtra.videoId) || track.id || '').replace(/^(yt|ytm):/i, '').trim();
      if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return { ok: false, message: '缺少 YouTube 视频 ID' };
      try {
        await innertube(args && args.isFavorite ? 'like/like' : 'like/removelike', { target: { videoId: vid } }, { cred });
        return { ok: true };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        if (/401|403|unauthenticated|登录.*失效|cookie/i.test(msg)) {
          cred.status = 'expired';
          await saveAccount(cred).catch(() => {});
          return { ok: false, cookieExpired: true, message: 'YouTube Music Cookie 已失效，无法同步收藏，请重新登录' };
        }
        return { ok: false, message: 'YouTube Music 收藏同步失败：' + msg };
      }
    },

    async onScrobble(args) {
      const cred = await loadAccount();
      if (!cred || !args || !args.track) return null;
      const event = args.event ? String(args.event).toLowerCase() : '';
      if (event === 'progress') return { ok: true, skipped: true };
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: 'YouTube Music Cookie 已失效，播放记录无法回传，请重新登录' };
      }
      const vid = String((args.track.pluginExtra && args.track.pluginExtra.videoId) || args.track.id || '').replace(/^(yt|ytm):/i, '').trim();
      const entry = cachedPlaybackUrls[vid];
      if (!entry || Date.now() - entry.savedAt > 10 * 60 * 1000) return null;
      const headers = { Origin: YTM_ORIGIN, Referer: YTM_ORIGIN + '/', Cookie: cred.cookie };
      try {
        if (event === 'end' && entry.watchtimeUrl) {
          const playedSec = Math.max(0, Number(args.playedMs || 0) / 1000);
          if (playedSec <= 0) return { ok: true, skipped: true };
          const durSec = Math.max(playedSec, Number(args.durationMs || args.track.durationMs || 0) / 1000);
          const state = String(args.reason || '').toLowerCase() === 'pause' ? 'paused' : 'playing';
          const resp = await host.net.request({
            url: entry.watchtimeUrl +
              '&cpn=' + encodeURIComponent(entry.cpn) +
              '&st=0&et=' + encodeURIComponent(playedSec.toFixed(3)) +
              '&cmt=' + encodeURIComponent(playedSec.toFixed(3)) +
              '&len=' + encodeURIComponent(durSec.toFixed(3)) +
              '&state=' + state + '&c=WEB_REMIX&ver=2',
            method: 'GET',
            headers
          });
          if (resp.statusCode === 401 || resp.statusCode === 403) {
            cred.status = 'expired';
            await saveAccount(cred).catch(() => {});
            return { ok: false, cookieExpired: true, message: 'YouTube Music Cookie 已失效，播放记录无法回传，请重新登录' };
          }
          return { ok: resp.statusCode >= 200 && resp.statusCode < 400 };
        }
        const resp = await host.net.request({
          url: entry.baseUrl + '&cpn=' + encodeURIComponent(entry.cpn) + '&c=WEB_REMIX&ver=2',
          method: 'GET',
          headers
        });
        if (resp.statusCode === 401 || resp.statusCode === 403) {
          cred.status = 'expired';
          await saveAccount(cred).catch(() => {});
          return { ok: false, cookieExpired: true, message: 'YouTube Music Cookie 已失效，播放记录无法回传，请重新登录' };
        }
        return { ok: resp.statusCode >= 200 && resp.statusCode < 400 };
      } catch (_) {
        return { ok: false };
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      const paramKey = searchType === 'album'
        ? 'album'
        : (searchType === 'artist' || searchType === 'singer')
          ? 'artist'
          : (searchType === 'playlist' || searchType === 'songlist')
            ? 'playlist'
            : (searchType === 'mv' || searchType === 'video')
              ? 'mv'
              : 'song';
      const data = await innertube('search', { query: q, params: SEARCH_PARAMS[paramKey] });
      const parsed = parseItems(data.contents);
      if (paramKey === 'album') return { albums: parsed.albums, hasMore: false };
      if (paramKey === 'artist') return { artists: parsed.artists, hasMore: false };
      if (paramKey === 'playlist') return { playlists: parsed.playlists, hasMore: false };
      if (paramKey === 'mv') {
        return {
          mvs: parsed.songs.map(s => ({
            id: s.pluginExtra.videoId,
            sourceId: SOURCE_ID,
            title: s.title,
            artist: s.artist,
            coverUrl: s.coverUrl,
            durationMs: s.durationMs,
            videoId: s.pluginExtra.videoId
          })),
          hasMore: false
        };
      }
      return { tracks: parsed.songs, hasMore: false };
    },

    async getHotSearch() {
      try {
        const data = await innertube('browse', { browseId: 'FEmusic_charts' });
        const parsed = parseItems(data.contents);
        const words = parsed.songs.slice(0, 12).map((s, idx) => ({
          keyword: s.title,
          subtitle: s.artist,
          badge: idx < 3 ? 'TOP ' + (idx + 1) : undefined
        }));
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const data = await innertube('music/get_search_suggestions', { input: q });
        const nodes = findAll(data.contents, ['searchSuggestionRenderer', 'historySuggestionRenderer']);
        const tips = [];
        for (const n of nodes) {
          const text = String((n.navigationEndpoint && n.navigationEndpoint.searchEndpoint && n.navigationEndpoint.searchEndpoint.query) || labelOf(n.suggestion) || '').trim();
          if (text && tips.indexOf(text) === -1) tips.push(text);
        }
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getLyrics(args) {
      const track = (args && args.track) || {};
      const vid = String((track.pluginExtra && track.pluginExtra.videoId) || track.id || '').replace(/^(yt|ytm):/i, '').trim();
      if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return null;
      try {
        const nextData = await innertube('next', { videoId: vid, playlistId: 'RDAMVM' + vid, isAudioOnly: true });
        const tabs = findAll(nextData, ['tabRenderer']);
        let lyricsBrowseId = '';
        for (const t of tabs) {
          const ep = t && t.endpoint && t.endpoint.browseEndpoint;
          if (ep && pageTypeOf(ep) === 'MUSIC_PAGE_TYPE_TRACK_LYRICS' && ep.browseId) {
            lyricsBrowseId = String(ep.browseId);
            break;
          }
        }
        if (!lyricsBrowseId) return null;

        // Primary: unauthenticated ANDROID_MUSIC timed lyrics
        try {
          const mobile = await innertube('browse', { browseId: lyricsBrowseId }, { client: 'ANDROID_MUSIC', anon: true });
          const model = findFirst(mobile.contents, ['timedLyricsModel']);
          const timedRows = rows(model && model.lyricsData && model.lyricsData.timedLyricsData);
          if (timedRows.length) {
            const lines = [];
            let prevMs = -1;
            let valid = true;
            for (const r of timedRows) {
              const ms = Number(r && r.cueRange && r.cueRange.startTimeMilliseconds);
              const text = String((r && r.lyricLine) || '').replace(/[\r\n]+/g, ' ').trim();
              if (isNaN(ms) || ms < 0 || ms < prevMs) { valid = false; break; }
              prevMs = ms;
              if (!text) continue;
              const mm = String(Math.floor(ms / 60000)).padStart(2, '0');
              const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
              const mmm = String(ms % 1000).padStart(3, '0');
              lines.push('[' + mm + ':' + ss + '.' + mmm + ']' + text);
            }
            if (valid && lines.length) return { lyric: lines.join('\n') };
          }
        } catch (_) {}

        // Fallback: WEB_REMIX plain lyrics
        const web = await innertube('browse', { browseId: lyricsBrowseId });
        const shelf = findFirst(web.contents, ['musicDescriptionShelfRenderer']);
        const plain = shelf ? labelOf(shelf.description) : '';
        return plain ? { lyric: plain } : null;
      } catch (_) {
        return null;
      }
    },

    async getHomeSections() {
      const sections = [];
      try {
        const home = await innertube('browse', { browseId: 'FEmusic_home' });
        const parsed = parseItems(home.contents);
        if (parsed.playlists.length) {
          sections.push({
            id: 'yt.home',
            type: 'horizontal_shelf',
            title: 'YouTube Music · 精选推荐',
            items: parsed.playlists.slice(0, 10).map(pl => ({
              id: 'yt_h_' + pl.id,
              title: pl.name,
              subtitle: pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: pl.actionPayload,
              presentation: { badges: [{ text: 'YT' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const charts = await innertube('browse', { browseId: 'FEmusic_charts' });
        const parsed = parseItems(charts.contents);
        if (parsed.playlists.length) {
          sections.push({
            id: 'yt.charts',
            type: 'horizontal_shelf',
            title: 'YouTube Music · 全球榜单',
            items: parsed.playlists.slice(0, 10).map(pl => ({
              id: 'yt_c_' + pl.id,
              title: pl.name,
              subtitle: pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: pl.actionPayload,
              presentation: { badges: [{ text: '榜单' }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage() {
      return buildHomePage();
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      if (actionId === 'openAccountPanel') return { openAccountPanel: true };
      if (actionId === 'startLogin') return startLoginFlow(payload.method || 'web');
      if (actionId === 'completeWebLogin' || actionId === 'completeCookieLogin') {
        const map = Object.assign({}, parseCookieMap(payload.cookie || ''), payload.cookies && typeof payload.cookies === 'object' ? payload.cookies : {});
        try {
          const saved = await hydrateAndSaveYtAccount(map);
          return { accountChanged: true, refreshView: true, toast: 'YouTube Music 登录成功：' + saved.nickname };
        } catch (e) {
          return { toast: 'YouTube Music 登录验证失败：' + String(e) };
        }
      }
      if (actionId === 'openHome') return { page: await buildHomePage() };
      if (actionId === 'openMine') return { page: await buildMinePage() };
      if (actionId === 'openCharts') {
        const data = await innertube('browse', { browseId: 'FEmusic_charts' });
        const parsed = parseItems(data.contents);
        return {
          page: {
            id: 'yt_charts_page',
            title: 'YouTube Music · 排行榜',
            subtitle: '全球热门榜单与歌手',
            blocks: [
              buildModeChips('charts'),
              parsed.playlists.length
                ? {
                    id: 'yt_charts_grid',
                    type: 'dial_grid',
                    title: '官方排行榜',
                    columns: 2,
                    items: parsed.playlists.slice(0, 24).map(pl => ({
                      id: 'ch_' + pl.id,
                      title: pl.name,
                      subtitle: pl.author,
                      coverUrl: pl.coverUrl,
                      actionId: 'openPlaylist',
                      payload: pl.actionPayload
                    }))
                  }
                : { id: 'yt_ch_empty', type: 'empty_state', title: '排行榜加载失败', subtitle: '请稍后重试' }
            ]
          }
        };
      }
      if (actionId === 'openNewReleases') {
        const data = await innertube('browse', { browseId: 'FEmusic_new_releases_albums' });
        const parsed = parseItems(data.contents);
        return {
          page: {
            id: 'yt_new_releases',
            title: 'YouTube Music · 新碟上架',
            subtitle: '最新发行专辑',
            blocks: [
              buildModeChips('new'),
              parsed.albums.length
                ? {
                    id: 'yt_new_alb_grid',
                    type: 'dial_grid',
                    title: '新碟上架',
                    columns: 2,
                    items: parsed.albums.slice(0, 30).map(a => ({
                      id: 'na_' + a.id,
                      title: a.name,
                      subtitle: a.artist,
                      coverUrl: a.coverUrl,
                      actionId: 'openAlbum',
                      payload: a.actionPayload
                    }))
                  }
                : { id: 'yt_na_empty', type: 'empty_state', title: '暂无新碟', subtitle: '请稍后重试' }
            ]
          }
        };
      }
      if (actionId === 'openHistory') {
        const cred = await loadAccount();
        if (!cred) return { openAccountPanel: true, toast: '请先登录 YouTube Music 账号' };
        const data = await innertube('browse', { browseId: 'FEmusic_history' }, { cred });
        const tracks = parseItems(data.contents).songs;
        cachedYtCollections.history = tracks;
        return { page: buildTrackPage('yt_history', 'YouTube Music · 听歌历史', '共 ' + tracks.length + ' 首', tracks, 'playCachedYt', { key: 'history' }, { backActionId: 'openMine' }) };
      }
      if (actionId === 'openPlaylist') {
        const pid = String(payload.playlistId || payload.id || '').replace(/^VL/, '').trim();
        if (!pid) return {};
        const reqBody = { browseId: 'VL' + pid };
        if (payload.params) reqBody.params = String(payload.params);
        const data = await innertube('browse', reqBody);
        const tracks = parseItems(data.contents).songs;
        const header = findFirst(data, ['musicResponsiveHeaderRenderer', 'musicDetailHeaderRenderer', 'musicHeaderRenderer']);
        const title = (header && labelOf(header.title)) || String(payload.name || 'YouTube Music 歌单');
        cachedYtCollections['pl_' + pid] = tracks;
        return { page: buildTrackPage('yt_pl_' + pid, title, '共 ' + tracks.length + ' 首', tracks, 'playCachedYt', { key: 'pl_' + pid }) };
      }
      if (actionId === 'openAlbum') {
        const aid = String(payload.albumId || payload.id || '').trim();
        if (!aid) return {};
        const data = await innertube('browse', { browseId: aid });
        const tracks = parseItems(data.contents).songs;
        const header = findFirst(data, ['musicResponsiveHeaderRenderer', 'musicDetailHeaderRenderer']);
        const title = (header && labelOf(header.title)) || String(payload.name || 'YouTube Music 专辑');
        cachedYtCollections['alb_' + aid] = tracks;
        return { page: buildTrackPage('yt_alb_' + aid, title, (payload.artist || 'YouTube Music 专辑') + ' · 共 ' + tracks.length + ' 首', tracks, 'playCachedYt', { key: 'alb_' + aid }) };
      }
      if (actionId === 'openArtist') {
        const arid = String(payload.artistId || payload.id || '').trim();
        if (!arid) return {};
        const data = await innertube('browse', { browseId: arid });
        const tracks = parseItems(data.contents).songs;
        const header = findFirst(data, ['musicImmersiveHeaderRenderer', 'musicVisualHeaderRenderer', 'musicHeaderRenderer']);
        const title = (header && labelOf(header.title)) || String(payload.name || 'YouTube Music 歌手');
        cachedYtCollections['art_' + arid] = tracks;
        return { page: buildTrackPage('yt_art_' + arid, title, '热门单曲 · 共 ' + tracks.length + ' 首', tracks, 'playCachedYt', { key: 'art_' + arid }) };
      }
      if (actionId === 'playCachedYt') {
        const list = cachedYtCollections[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: 'Jay Chou', limit: 1 });
      const ok = (res.tracks || []).length > 0;
      return {
        ok,
        message: ok ? ('YouTube Music 接口连通正常：已返回「' + res.tracks[0].title + '」') : 'YouTube Music 搜索未返回结果'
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
  "id": "yt.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "yt_brand_item",
      "title": "YouTube Music · 听见好音乐",
      "subtitle": "首页推荐 · 排行榜 · 新碟上架 · 我的资料库",
      "actionId": "openMine",
      "payload": {},
      "presentation": {
        "badges": [
          {
            "text": "YouTube Music"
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
