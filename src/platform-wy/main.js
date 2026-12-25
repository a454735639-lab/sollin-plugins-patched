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
    '(function(){if(window.__sollinNeteaseLoginTouchPatch)return true;window.__sollinNeteaseLoginTouchPatch=true;' +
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
    { id: 'phone_sms', label: '手机号短信登录', kind: 'form', subtitle: '输入手机号与短信验证码登录' },
    { id: 'web', label: '网页登录', kind: 'web', subtitle: '通过官方移动端网页完成登录' },
    { id: 'cookie', label: '粘贴 Cookie', kind: 'cookie', subtitle: '导入 MUSIC_U 或完整 Cookie' }
  ];

  const DEVICE_ID_KV_KEY = 'wy_device_id_v1';
  const EAPI_UA = 'NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)';
  const SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  const LOG_UA = 'Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Chrome/91.0.4472.164 NeteaseMusicDesktop/3.1.25.205293';
  const smsSessions = {};
  let cachedCloudQuota = null;

  let wyDeviceIdMemo = null;
  async function getOrCreateDeviceId() {
    if (wyDeviceIdMemo && wyDeviceIdMemo.length === 52) return wyDeviceIdMemo;
    try {
      const existing = await host.storage.kvGet(DEVICE_ID_KV_KEY);
      if (existing && existing.length === 52) {
        wyDeviceIdMemo = existing;
        return existing;
      }
    } catch (_) {}
    const bytes = host.utils.crypto.randomBytes(26);
    const id = host.utils.buffer.bufToString(bytes, 'hex').toUpperCase().slice(0, 52);
    wyDeviceIdMemo = id;
    try { host.storage.kvSet(DEVICE_ID_KV_KEY, id); } catch (_) {}
    return id;
  }

  function formatWyDate(ms) {
    const n = Number(ms) || 0;
    if (n <= 0) return '';
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function formatBytesWy(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }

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

  const TRACK_PAGE_SIZE = 50;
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
  const cachedKids = {};
  let kidsState = { mode: 'hot', page: 1 };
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
      if (size && size < 400) {
        return base + '?param=' + size + 'y' + size;
      }
      return base;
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
        description: '登录网易云账号后可查看个人歌单、我喜欢的音乐、每日推荐与听歌上报',
        supportsRenewal: true,
        canRenew: false,
        renewBeforeHours: 24,
        revision: revision || '',
        loginMethods: LOGIN_METHODS
      };
    }
    const details = {};
    if (cred.uid) details['账号 UID'] = maskId(cred.uid) || String(cred.uid);
    if (cred.vipLabel) details['会员状态'] = cred.vipLabel + (cred.vipExpire ? '（至 ' + cred.vipExpire + '）' : '');
    if (cred.level) details['等级 / 听歌'] = 'Lv.' + cred.level + (cred.listenSongs ? ' · ' + cred.listenSongs + ' 首' : '');
    if (cred.failReason) details['状态说明'] = cred.failReason;
    details['登录态维护'] = '支持每日令牌刷新与健康检查';
    return {
      loggedIn: true,
      status: cred.status || 'degraded',
      accountIdMasked: cred.uid ? maskId(cred.uid) : ('MUSIC_U ' + cred.musicU.slice(0, 6) + '…'),
      nickname: cred.nickname || '网易云用户',
      avatarUrl: cred.avatarUrl || null,
      description: cred.failReason || (cred.vipLabel ? ('当前会员：' + cred.vipLabel) : (cred.status === 'healthy' ? '登录态正常，可访问私人歌单与日推' : '已保存登录凭证')),
      details,
      supportsRenewal: true,
      canRenew: true,
      expiresAt: null,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      lastRenewedAt: cred.lastRenewedAt || null,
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

  async function eapiAuthedRequest(path, payload, credOverride) {
    const cred = credOverride || (await loadAccountWithRev()).cred;
    const cookies = parseCookieString((cred && cred.cookie) || '');
    const now = Date.now();
    const deviceId = await getOrCreateDeviceId();
    const header = {
      os: 'pc',
      appver: '3.1.17.204416',
      osver: 'Microsoft-Windows-10-Professional-build-19045-64bit',
      deviceId,
      versioncode: '140',
      mobilename: '',
      buildver: String(Math.floor(now / 1000)),
      resolution: '1920x1080',
      channel: 'netease',
      requestId: now + '_' + String(Math.floor(Math.random() * 10000)).padStart(4, '0'),
      __csrf: cookies.__csrf || ''
    };
    if (cookies.MUSIC_U) header.MUSIC_U = cookies.MUSIC_U;
    if (cookies.NMTID) header.NMTID = cookies.NMTID;
    const bodyPayload = Object.assign({}, payload || {}, { header, e_r: false });
    const cookieHeaderMap = Object.assign({}, header, cookies);
    const resp = await host.net.request({
      url: 'https://interface.music.163.com/eapi' + path,
      method: 'POST',
      headers: {
        'User-Agent': EAPI_UA,
        Referer: 'https://music.163.com',
        Cookie: serializeCookieMap(cookieHeaderMap)
      },
      form: eapiParams('/api' + path, bodyPayload)
    });
    return resp;
  }

  async function enrichWyVipAndStats(cred) {
    if (!cred || !cred.musicU || !cred.uid) return;
    try {
      const vipResp = await eapiAuthedRequest('/music-vip-membership/client/vip/info', { userId: String(cred.uid) }, cred);
      const d = vipResp && vipResp.body && vipResp.body.data;
      if (d && typeof d === 'object') {
        const now = Date.now();
        if (d.redplus && Number(d.redplus.expireTime) > now) {
          cred.vipLabel = '黑胶 SVIP';
          cred.vipExpire = formatWyDate(d.redplus.expireTime);
        } else if (d.associator && Number(d.associator.expireTime) > now) {
          cred.vipLabel = '黑胶 VIP';
          cred.vipExpire = formatWyDate(d.associator.expireTime);
        } else if (d.musicPackage && Number(d.musicPackage.expireTime) > now) {
          cred.vipLabel = '音乐包';
          cred.vipExpire = formatWyDate(d.musicPackage.expireTime);
        } else {
          cred.vipLabel = '非会员';
          cred.vipExpire = '';
        }
      }
    } catch (_) {}
    try {
      const detResp = await eapiAuthedRequest('/v1/user/detail/' + encodeURIComponent(String(cred.uid)), {}, cred);
      const b = detResp && detResp.body;
      if (b && Number(b.code) === 200) {
        if (b.level) cred.level = Number(b.level);
        if (b.listenSongs) cred.listenSongs = Number(b.listenSongs);
      }
    } catch (_) {}
  }

  async function eapiPost(endpoint, apiPath, payload) {
    const headers = await buildHeaders();
    const resp = await host.net.request({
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
    const resp = await host.net.request({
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

    const coverUrl = normalizeCover(al.picUrl || item.picUrl, 400);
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
        // VIP-BADGE: fee 1=VIP 曲目、8=仅低音质免费（仍需会员听全音质）
        vip: Number(item.fee) === 1 || Number(item.fee) === 8,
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
        const resp = await host.net.request({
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
      const resp = await host.net.request({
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
      const resp = await host.net.request({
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
      coverUrl: normalizeCover(item.coverImgUrl, 400),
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
        coverUrl: normalizeCover(pl.coverImgUrl, 400),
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
      coverUrl: normalizeCover(item.picUrl || item.coverImgUrl, 400),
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
                  coverUrl: normalizeCover(ui.image && ui.image.imageUrl, 400),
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
      { limit: 1000, offset: 0, csrf_token: cred.csrf || '' },
      { cookie: cred.cookie }
    );
    if (body && (body.size !== undefined || body.maxSize !== undefined)) {
      cachedCloudQuota = { size: Number(body.size || 0), maxSize: Number(body.maxSize || 0) };
    }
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
    const all = [];
    const seen = new Set();
    for (let offset = 0; offset < 2000; offset += 200) {
      const body = await weapiPost(
        'https://music.163.com/weapi/artist/sublist',
        { limit: 200, offset, total: true, csrf_token: cred.csrf || '' },
        { cookie: cred.cookie }
      );
      const rows = (body && Array.isArray(body.data)) ? body.data : [];
      for (const a of rows) {
        const id = String(a.id || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        all.push({
          id,
          name: String(a.name || '歌手'),
          subtitle: a.musicSize ? (a.musicSize + ' 首歌曲') : '网易云歌手',
          coverUrl: normalizeCover(a.picUrl || a.img1v1Url, 400)
        });
      }
      if (!body || !body.hasMore || rows.length < 200) break;
    }
    cachedSubArtists = all;
    return cachedSubArtists;
  }

  async function fetchArtistTopSongs(artistId) {
    const idStr = String(artistId);
    if (cachedArtistSongs[idStr] && cachedArtistSongs[idStr].length) return cachedArtistSongs[idStr];
    const headers = await buildHeaders();
    const resp = await host.net.request({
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
    const all = [];
    const seen = new Set();
    for (let offset = 0; offset < 2000; offset += 200) {
      const body = await weapiPost(
        'https://music.163.com/weapi/album/sublist',
        { limit: 200, offset, total: true, csrf_token: cred.csrf || '' },
        { cookie: cred.cookie }
      );
      const rows = (body && Array.isArray(body.data)) ? body.data : [];
      for (const al of rows) {
        const id = String(al.id || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const artists = Array.isArray(al.artists) ? al.artists.map(a => a.name).filter(Boolean).join('、') : '';
        all.push({
          id,
          name: String(al.name || '专辑'),
          subtitle: (artists ? artists + ' · ' : '') + (al.size ? al.size + '首' : ''),
          coverUrl: normalizeCover(al.picUrl, 400)
        });
      }
      if (!body || !body.hasMore || rows.length < 200) break;
    }
    cachedSubAlbums = all;
    return cachedSubAlbums;
  }

  async function fetchAlbumSongs(albumId) {
    const idStr = String(albumId);
    if (cachedAlbumDetail[idStr] && cachedAlbumDetail[idStr].tracks.length) return cachedAlbumDetail[idStr];
    const headers = await buildHeaders();
    const resp = await host.net.request({
      url: 'https://music.163.com/api/v1/album/' + encodeURIComponent(idStr),
      method: 'GET',
      headers
    });
    const al = (resp.body && resp.body.album) || {};
    const songs = (resp.body && Array.isArray(resp.body.songs)) ? resp.body.songs : [];
    const detail = {
      name: String(al.name || '专辑'),
      artist: (al.artist && al.artist.name) || '',
      coverUrl: normalizeCover(al.picUrl, 400),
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
        coverUrl: normalizeCover(al.picUrl, 400),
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
    const fallback = await host.net.request({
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
          id: 'mode_kids',
          label: '儿童专区',
          selected: mode === 'kids',
          actionId: 'openKids',
          payload: { mode: 'hot', page: 1 }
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
            presentation: { badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : [] }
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
            badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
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
        type: 'horizontal_shelf',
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
        type: 'horizontal_shelf',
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
                  badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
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
  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const wy_KIDS_PAGE_SIZE = 20;
  const wy_KIDS_SPECS = {
    hot: { type: 'playlist', query: '儿歌' },
    new: { type: 'playlist', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌' }
  };

  const WY_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
  async function wy_kidsTrend(page, items) {
    try {
      if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
      const now = Date.now();
      const key = 'wy_kids_trend_' + page;
      let prev = null;
      try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
      if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= WY_KIDS_TREND_INTERVAL_MS) {
        const idx = Object.create(null);
        for (let i = 0; i < prev.ids.length; i++) {
          if (idx[prev.ids[i]] === undefined) idx[prev.ids[i]] = i;
        }
        for (let i = 0; i < items.length; i++) {
          const old = idx[String(items[i].id)];
          if (old === undefined) items[i].trend = '\u65b0';
          else if (i < old) items[i].trend = '\u2191' + (old - i);
          else if (i > old) items[i].trend = '\u2193' + (i - old);
        }
      }
      try {
        host.storage.kvSet(key, JSON.stringify({ ts: now, ids: items.map(t => String(t.id)).slice(0, 60) }));
      } catch (_) {}
    } catch (_) {}
  }

  async function wy_kidsFetch(mode, page) {
    const spec = wy_KIDS_SPECS[mode] || wy_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: wy_KIDS_PAGE_SIZE }).catch(() => ({}));
      const isSong = spec.type === 'song';
      const raw = isSong ? ((res && res.tracks) || []) : ((res && res.playlists) || []);
      const list = isSong
        ? raw.map((t, i) => ({
            id: t.id, title: t.title, artist: t.artist, album: t.album,
            coverUrl: t.coverUrl, quality: t.quality,
            actionId: 'playKidsTrack', payload: { page: page, index: i }
          }))
        : raw.map((p) => ({
            id: p.id, title: p.name, artist: p.author, playCount: p.playCount,
            coverUrl: p.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: p.id, name: p.name, coverUrl: p.coverUrl, origin: 'kids' }
          }));
      out = {
        list: list,
        rawTracks: isSong ? raw : [],
        hasMore: !!(res && res.hasMore)
      };
    } catch (_) {}
    if (out.list && out.list.length && out.rawTracks && out.rawTracks.length) await wy_kidsTrend(page, out.list);
    cachedKids[cacheKey] = out;
    return out;
  }

  function wy_buildKidsPage(mode, page, data) {
    kidsState = { mode: mode || 'hot', page: Number(page || 1) };
    const list = (data && data.list) || [];
    const hasMore = !!(data && data.hasMore);
    const isSong = kidsState.mode === 'songs';
    const labels = { hot: '最热专辑', new: '最新专辑', songs: '儿歌榜' };
    const modeLabel = labels[kidsState.mode] || labels.hot;
    // 快照趋势需间隔 6 小时以上的两次拉取才有基准：首次进入（无任何趋势徽章）时给出说明，避免误判为功能失效。
    const trendHint = kidsState.mode === 'songs' && !list.some((t) => t && t.trend)
      ? modeLabel + ' · 趋势徽章需隔 6 小时以上再次进入后显示'
      : modeLabel;
    const sortChips = {
      id: 'wy_kids_sort_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_hot', label: '最热专辑', selected: kidsState.mode === 'hot', actionId: 'openKids', payload: { mode: 'hot', page: 1 } },
        { id: 'kids_new', label: '最新专辑', selected: kidsState.mode === 'new', actionId: 'openKids', payload: { mode: 'new', page: 1 } },
        { id: 'kids_songs', label: '儿歌榜', selected: kidsState.mode === 'songs', actionId: 'openKids', payload: { mode: 'songs', page: 1 } }
      ]
    };
    const blocks = [buildModeChips('kids'), sortChips];
    if (list.length) {
      if (isSong) {
        blocks.push({
          id: 'wy_kids_songs',
          type: 'ranked_list',
          title: modeLabel + '（第 ' + kidsState.page + ' 页）',
          items: list.map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
            coverUrl: t.coverUrl,
            actionId: 'playKidsTrack',
            payload: { page: kidsState.page, index: i },
            presentation: {
              rank: (kidsState.page - 1) * 20 + i + 1,
              badges: [].concat(
                t.trend ? [{ text: t.trend }] : [],
                t.quality ? [{ text: String(t.quality).toUpperCase() }] : []
              )
            }
          }))
        });
      } else {
        blocks.push({
          id: 'wy_kids_grid',
          type: 'dial_grid',
          title: modeLabel + '（第 ' + kidsState.page + ' 页）',
          columns: 3,
          items: list.map((p) => ({
            id: 'kpl_' + p.id,
            title: p.title,
            subtitle: p.playCount ? ('▶ ' + p.playCount) : p.artist,
            coverUrl: p.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: p.id, name: p.title, coverUrl: p.coverUrl, origin: 'kids' },
            presentation: { badges: p.playCount ? [{ text: '▶ ' + p.playCount }] : [] }
          }))
        });
      }
      const pager = [];
      if (kidsState.page > 1) {
        pager.push({ id: 'kids_prev', label: '← 上一页', selected: false, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page - 1 } });
      }
      pager.push({ id: 'kids_cur', label: '第 ' + kidsState.page + ' 页', selected: true, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page } });
      if (hasMore) {
        pager.push({ id: 'kids_next', label: '下一页 →', selected: false, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page + 1 } });
      }
      blocks.push({ id: 'wy_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'wy_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'wy_kids_' + kidsState.mode + '_' + kidsState.page,
      title: '网易云音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }

  function buildSquarePage(sortId, tagId, page, squareData, tagData) {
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
    } else {
      blocks.push({
        id: 'wy_square_empty',
        type: 'empty_state',
        title: '歌单广场加载受限',
        subtitle: '请检查网络后下拉刷新或切换分类重试'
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
            coverUrl: info.coverUrl,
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
                badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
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
                badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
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
      const qrJar = {};
      applySetCookies(qrJar, resp.setCookies);
      qrSessions[sid] = { unikey: String(unikey), jar: qrJar, createdAt: nowSec() };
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
    if (m === 'phone_sms') {
      smsSessions[sid] = { jar: { os: 'pc' }, createdAt: nowSec() };
      return {
        formAuth: {
          sessionId: sid,
          title: '网易云手机号短信登录',
          subtitle: '输入手机号并点击「发送验证码」，收到短信后填写登录',
          helperText: '如触发网易云风控拦截（-460/-462），请切换使用「扫码登录」或「网页登录」。',
          submitActionId: 'submitWySmsLogin',
          submitLabel: '确认登录',
          extraActions: [
            { id: 'send_wy_sms', label: '发送验证码', actionId: 'sendWySmsCode', isPrimary: false }
          ],
          fields: [
            { key: 'countryCode', label: '国家区号', placeholder: '86', defaultValue: '86', keyboardType: 'number' },
            { key: 'phone', label: '手机号', placeholder: '请输入手机号', keyboardType: 'phone' },
            { key: 'captcha', label: '短信验证码', placeholder: '请输入收到的短信验证码', keyboardType: 'number' }
          ]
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
        { cookie: session && session.jar ? serializeCookieMap(session.jar) : '' }
      );
      if (session && session.jar) applySetCookies(session.jar, resp.setCookies);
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
        if (verdict.status === 'healthy') {
          await enrichWyVipAndStats(nextCred);
        }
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

    async renew() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred || !cred.musicU) {
        return { outcome: 'unavailable', message: '尚未登录网易云音乐账号', summary: buildSummary(null, '') };
      }
      const ts = nowSec();
      try {
        const resp = await eapiAuthedRequest('/login/token/refresh', {}, cred);
        const body = resp.body || {};
        const code = Number(body.code || 0);
        if (code === 301 || code === 302) {
          const expiredCred = Object.assign({}, cred, { status: 'expired', failReason: '登录态已失效，请重新登录' });
          const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(expiredCred));
          return { outcome: 'needsLogin', message: '网易云登录态已失效，请重新登录', summary: buildSummary(expiredCred, (cas && cas.revision) || revision) };
        }
        if (code !== 200) {
          return { outcome: 'failed', message: String(body.message || body.msg || '刷新失败（code=' + code + '）'), summary: buildSummary(cred, revision) };
        }
        const mergedMap = parseCookieString(cred.cookie);
        applySetCookies(mergedMap, resp.setCookies);
        const nextCred = Object.assign({}, cred, {
          cookie: serializeCookieMap(mergedMap),
          musicU: mergedMap.MUSIC_U || cred.musicU,
          csrf: mergedMap.__csrf || cred.csrf,
          status: 'healthy',
          lastRenewedAt: ts,
          lastVerifiedAt: ts,
          failReason: ''
        });
        await enrichWyVipAndStats(nextCred);
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(nextCred));
        if (!cas || !cas.ok) return { outcome: 'stale', message: '账号凭证已变更，已忽略旧刷新结果' };
        if (nextCred.cookie !== cred.cookie) {
          try { await host.storage.secretSet(LEGACY_COOKIE_KEY, nextCred.cookie); } catch (_) {}
        }
        return { outcome: 'renewed', message: '网易云登录令牌刷新成功', retryAfterSec: 24 * 3600, summary: buildSummary(nextCred, cas.revision) };
      } catch (e) {
        return { outcome: 'failed', message: '刷新异常：' + String(e), summary: buildSummary(cred, revision) };
      }
    },

    async logout() {
      const { cred } = await loadAccountWithRev();
      if (cred && cred.musicU) {
        try { await eapiAuthedRequest('/logout', {}, cred); } catch (_) {}
      }
      await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
      try { await host.storage.secretDelete(LEGACY_COOKIE_KEY); } catch (_) {}
      clearPersonalCaches();
      return { outcome: 'success', message: '已退出网易云音乐登录' };
    }
  };

  // ---------------------------------------------------------------------------
  // NCBL Play-History Scrobble Reporting (ChaCha20 + RSA + Zstd Raw Frame)
  // ---------------------------------------------------------------------------
  function ncblLe16(v) { return new Uint8Array([v & 255, (v >>> 8) & 255]); }
  function ncblLe32(v) { return new Uint8Array([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]); }
  function ncblRead32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function ncblConcat(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }
  function ncblSortedJson(obj) {
    const keys = Object.keys(obj).sort();
    const out = {};
    for (const k of keys) out[k] = obj[k];
    return JSON.stringify(out);
  }
  function ncblChaCha20(data, key, nonce, counter) {
    const out = new Uint8Array(data.length);
    const state = new Uint32Array(16);
    const work = new Uint32Array(16);
    const rot = (v, n) => ((v << n) | (v >>> (32 - n))) >>> 0;
    function q(s, a, b, c, d) {
      s[a] = s[a] + s[b]; s[d] = rot(s[d] ^ s[a], 16);
      s[c] = s[c] + s[d]; s[b] = rot(s[b] ^ s[c], 12);
      s[a] = s[a] + s[b]; s[d] = rot(s[d] ^ s[a], 8);
      s[c] = s[c] + s[d]; s[b] = rot(s[b] ^ s[c], 7);
    }
    for (let offset = 0; offset < data.length; offset += 64) {
      state[0] = 0x61707865; state[1] = 0x3320646e; state[2] = 0x79622d32; state[3] = 0x6b206574;
      for (let i = 0; i < 8; i++) state[4 + i] = ncblRead32(key, i * 4);
      state[12] = (counter + offset / 64) >>> 0;
      state[13] = ncblRead32(nonce, 0); state[14] = ncblRead32(nonce, 4); state[15] = ncblRead32(nonce, 8);
      work.set(state);
      for (let r = 0; r < 10; r++) {
        q(work, 0, 4, 8, 12); q(work, 1, 5, 9, 13); q(work, 2, 6, 10, 14); q(work, 3, 7, 11, 15);
        q(work, 0, 5, 10, 15); q(work, 1, 6, 11, 12); q(work, 2, 7, 8, 13); q(work, 3, 4, 9, 14);
      }
      const end = Math.min(64, data.length - offset);
      for (let i = 0; i < end; i++) {
        const w = (work[i >> 2] + state[i >> 2]) >>> 0;
        out[offset + i] = data[offset + i] ^ ((w >>> ((i & 3) * 8)) & 255);
      }
    }
    return out;
  }
  const NCBL_MOD = BigInt('0xfd90bd466ff9bc8a3fec2fbcf263b90d5c564879fa5d7aab89b31c1d5cb4139d');
  function ncblRsaWrap(keyBytes) {
    let base = BigInt('0x' + host.utils.buffer.bufToString(keyBytes, 'hex')) % NCBL_MOD;
    let exp = 65537n;
    let res = 1n;
    while (exp > 0n) {
      if (exp & 1n) res = (res * base) % NCBL_MOD;
      base = (base * base) % NCBL_MOD;
      exp >>= 1n;
    }
    return host.utils.buffer.from(res.toString(16).padStart(64, '0'), 'hex');
  }
  function ncblZstdRaw(data) {
    const parts = [new Uint8Array([0x28, 0xb5, 0x2f, 0xfd, 0xa0]), ncblLe32(data.length)];
    let offset = 0;
    do {
      const count = Math.min(128 * 1024, data.length - offset);
      const last = offset + count === data.length;
      const blk = (count << 3) | (last ? 1 : 0);
      parts.push(new Uint8Array([blk & 255, (blk >>> 8) & 255, (blk >>> 16) & 255]));
      parts.push(data.subarray(offset, offset + count));
      offset += count;
      if (last) break;
    } while (offset < data.length);
    return ncblConcat(parts);
  }
  async function uploadWyScrobble(cred, track, submission) {
    const songId = String((track && track.pluginExtra && track.pluginExtra.songmid) || (track && track.id) || '').replace(/^wy:/, '');
    if (!/^\d+$/.test(songId)) return false;
    const cookies = parseCookieString(cred.cookie || '');
    if (!cookies.MUSIC_U) return false;
    const now = Date.now();
    const device = await getOrCreateDeviceId();
    const durationSec = Math.max(0, Math.round(Number(track.durationMs || 0) / 1000));
    const metadata = {
      'JSESSIONID-WYYY': cookies['JSESSIONID-WYYY'] || '',
      MUSIC_U: cookies.MUSIC_U,
      __csrf: cookies.__csrf || '',
      NMTID: cookies.NMTID || '',
      WEVNSM: '1.0.0',
      WNMCID: cookies.WNMCID || (device.slice(0, 6).toLowerCase() + '.' + now + '.01.0'),
      _iuqxldmzr_: '33',
      _ntes_nnid: cookies._ntes_nnid || ',',
      _ntes_nuid: cookies._ntes_nuid || '',
      appver: '3.1.25.205293',
      channel: 'netease',
      clientSign: cookies.clientSign || '',
      deviceId: device,
      mode: '',
      ntes_kaola_ad: '1',
      os: 'pc',
      osver: 'Microsoft-Windows-10-Professional-build-19045-64bit'
    };
    const event = submission ? '_pld' : '_plv';
    const fields = {
      mode: 'circulation', download: 0, alg: '', status: 'front', id: songId, type: 'song', is_listentogether: 0,
      source: 'list', is_heart: 0, resource_ratio: '', resource_time: durationSec, musiceffect_id: '',
      app_mode: submission ? 1 : 2, vipType: cookies.vipType || '', fee: 0, file: 4, rightSource: 0,
      sourceId: '', sourcetype: 'track', libra_abt: '', channel: 'netease', curStartChannel: ''
    };
    if (submission) {
      fields.time = durationSec;
      fields.realtime = durationSec;
      fields.end = 'playend';
    }
    const metaBytes = host.utils.buffer.from(ncblSortedJson(metadata), 'utf8');
    const recBytes = host.utils.buffer.from(Math.floor(now / 1000) + '\u0001' + event + '\u0001' + ncblSortedJson(fields), 'utf8');
    const key = host.utils.crypto.randomBytes(32);
    if (key[0] >= 0xa3) key[0] = 0xa2;
    const identifier = host.utils.crypto.randomBytes(16);
    identifier[6] = (identifier[6] & 0x0f) | 0x40;
    identifier[8] = (identifier[8] & 0x3f) | 0x80;
    const base = ncblRead32(host.utils.crypto.randomBytes(4), 0) & 0xffff;
    const wrapped = ncblRsaWrap(key);
    const counter = ncblRead32(identifier, 12) >>> 2;
    const nonce = identifier.subarray(0, 12);
    const encMeta = ncblChaCha20(metaBytes, wrapped, nonce, counter);
    const comp = ncblZstdRaw(recBytes);
    const frames = [];
    let count = 0;
    for (let off = 0; off < comp.length; off += 0x8000) {
      const cipher = ncblChaCha20(comp.subarray(off, Math.min(off + 0x8000, comp.length)), key, nonce, counter);
      frames.push(ncblLe16(cipher.length), ncblLe32(base + count), cipher);
      count++;
    }
    const frameBytes = ncblConcat(frames);
    const packet = ncblConcat([
      host.utils.buffer.from('NCBL', 'utf8'), ncblLe32(3), ncblLe16(74 + metaBytes.length), identifier, wrapped,
      ncblLe32(base), ncblLe32(base + count - 1), ncblLe32(frameBytes.length), ncblLe16(0x4343), ncblLe16(encMeta.length),
      encMeta, frameBytes
    ]);
    const filename = 'op_' + (10000 + Math.floor(Math.random() * 90000)) + '_0_' + (1 + Math.floor(Math.random() * 4294967294));
    const boundary = host.utils.buffer.bufToString(host.utils.crypto.randomBytes(16), 'hex');
    const multipart = ncblConcat([
      host.utils.buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="' + filename + '"\r\nContent-Type: multipart/form-data\r\n\r\n', 'utf8'),
      packet,
      host.utils.buffer.from('\r\n--' + boundary + '--\r\n', 'utf8')
    ]);
    const headerCookies = Object.assign({}, metadata, { __remember_me: 'true' });
    const reqOpts = {
      method: 'POST',
      timeoutMs: 12000,
      headers: {
        'User-Agent': LOG_UA,
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
        Referer: 'https://music.163.com/di',
        Cookie: Object.keys(headerCookies).sort().map(k => k + '=' + headerCookies[k]).join('; ')
      },
      bodyBase64: host.utils.buffer.bufToString(multipart, 'base64')
    };
    try {
      await host.net.request(Object.assign({ url: 'https://clientlog3.music.163.com/api/clientlog/encrypt/upload?multiupload=true' }, reqOpts));
    } catch (_) {
      await host.net.request(Object.assign({ url: 'https://music.163.com/api/clientlog/encrypt/upload?multiupload=true' }, reqOpts));
    }
    return true;
  }

  const WY_WEBLOG_URL = 'https://clientlog.music.163.com/eapi/feedback/weblog';
  const WY_WEBLOG_API_PATH = '/api/feedback/weblog';
  const WY_WEBLOG_MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  let lastWyScrobbleAuthCheckAt = 0;

  async function markWyCredExpired(cred, reason) {
    try {
      const next = Object.assign({}, cred, {
        status: 'expired',
        failReason: reason || '网易云 Cookie 已失效，请重新登录',
        lastCheckedAt: nowSec()
      });
      await saveAccountCredential(next);
    } catch (_) {}
  }

  async function verifyWyCookieFreshIfNeeded(cred) {
    if (!cred || !cred.musicU) return { ok: false, expired: false };
    if (cred.status === 'expired') {
      return { ok: false, expired: true, message: '网易云音乐 Cookie 已失效，播放记录无法回传，请重新登录' };
    }
    const now = Date.now();
    const lastVerifiedMs = Number(cred.lastVerifiedAt || 0) * 1000;
    const stale = now - lastWyScrobbleAuthCheckAt > 30 * 60 * 1000 &&
      (lastVerifiedMs === 0 || now - lastVerifiedMs > 30 * 60 * 1000);
    if (!stale) return { ok: true, expired: false };
    lastWyScrobbleAuthCheckAt = now;
    try {
      const resp = await weapiRequest(
        'https://music.163.com/weapi/nuser/account/get',
        { csrf_token: cred.csrf || '' },
        { cookie: cred.cookie }
      );
      const verdict = evaluateHealthResponse(resp.body, nowSec());
      if (verdict.outcome === 'needsLogin') {
        await markWyCredExpired(cred, verdict.failReason);
        return { ok: false, expired: true, message: '网易云音乐 Cookie 已失效，播放记录无法回传，请重新登录' };
      }
      if (verdict.status === 'healthy') {
        try {
          await saveAccountCredential(Object.assign({}, cred, {
            status: 'healthy',
            lastVerifiedAt: nowSec(),
            lastCheckedAt: nowSec(),
            failReason: null
          }));
        } catch (_) {}
      }
    } catch (_) {
      // Transient network error: do not falsely mark cookie expired.
    }
    return { ok: true, expired: false };
  }

  async function sendWyWeblog(cred, action, fields) {
    const cookies = parseCookieString(cred.cookie || '');
    const musicU = cookies.MUSIC_U || cred.musicU || '';
    if (!musicU) return { ok: false, expired: false };
    const deviceId = cookies.deviceId || (await getOrCreateDeviceId());
    const header = {
      osver: '10.15.7',
      deviceId: deviceId,
      os: 'osx',
      appver: '3.1.10.5100',
      versioncode: '140',
      mobilename: '',
      buildver: String(Math.floor(Date.now() / 1000)),
      resolution: '1920x1080',
      __csrf: cookies.__csrf || cred.csrf || '',
      channel: 'netease',
      requestId: String(Date.now()) + String(1000 + Math.floor(Math.random() * 9000)),
      MUSIC_U: musicU
    };
    if (cookies.MUSIC_A) header.MUSIC_A = cookies.MUSIC_A;
    const payload = {
      logs: JSON.stringify([{ action: action, json: fields }]),
      e_r: false,
      header: header
    };
    const headerCookie = Object.keys(header)
      .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(header[k])))
      .join('; ');
    const resp = await host.net.request({
      url: WY_WEBLOG_URL,
      method: 'POST',
      timeoutMs: 12000,
      headers: {
        'User-Agent': WY_WEBLOG_MAC_UA,
        Referer: 'https://music.163.com/',
        Cookie: headerCookie
      },
      form: eapiParams(WY_WEBLOG_API_PATH, payload)
    });
    const body = resp && resp.body && typeof resp.body === 'object' ? resp.body : {};
    const code = Number(body.code || resp.statusCode || 0);
    if (code === 301 || resp.statusCode === 401) {
      await markWyCredExpired(cred, '网易云播放上报返回未登录（301）');
      return { ok: false, expired: true, message: '网易云音乐 Cookie 已失效，播放记录无法回传，请重新登录' };
    }
    return { ok: resp.statusCode >= 200 && resp.statusCode < 400 && (code === 0 || code === 200), expired: false };
  }

  globalThis.sollinPlugin = {
    account: accountApi,

    async onScrobble(args) {
      const { cred } = await loadAccountWithRev();
      if (!cred || !cred.musicU || !args || !args.track) return null;
      const track = args.track;
      const songId = String((track.pluginExtra && track.pluginExtra.songmid) || track.id || '').replace(/^wy:/, '');
      if (!/^\d+$/.test(songId)) return null;

      const event = args.event ? String(args.event).toLowerCase() : '';
      if (event === 'progress') {
        return { ok: true, skipped: true };
      }

      const authCheck = await verifyWyCookieFreshIfNeeded(cred);
      if (authCheck.expired) {
        return { ok: false, cookieExpired: true, message: authCheck.message };
      }

      const reason = String(args.reason || '').toLowerCase();
      const durationMs = Math.max(0, Number(args.durationMs || track.durationMs || 0));
      const playedMs = Math.max(0, Number(args.playedMs || 0));

      try {
        if (event === 'start') {
          const res = await sendWyWeblog(cred, 'startplay', {
            id: songId,
            type: 'song',
            mainsite: '1',
            mainsiteWeb: '1',
            content: 'id='
          });
          if (res.expired) return { ok: false, cookieExpired: true, message: res.message };
          return { ok: res.ok };
        }

        if (event === 'end') {
          const substantial = reason === 'finished' || (durationMs > 0 && playedMs >= Math.floor(durationMs * 4 / 5));
          if (!substantial) {
            return { ok: true, skipped: true };
          }
          const playedSec = Math.max(1, Math.floor((playedMs || durationMs) / 1000));
          const res = await sendWyWeblog(cred, 'play', {
            download: 0,
            end: reason === 'finished' ? 'playend' : 'interrupt',
            id: songId,
            sourceId: '',
            time: playedSec,
            type: 'song',
            wifi: 0,
            source: 'list',
            mainsite: '1',
            mainsiteWeb: '1',
            content: 'id='
          });
          if (res.expired) return { ok: false, cookieExpired: true, message: res.message };
          if (!res.ok) {
            const fallbackOk = await uploadWyScrobble(cred, track, true).catch(() => false);
            return { ok: fallbackOk };
          }
          return { ok: true };
        }

        // Legacy call without explicit `event`: send weblog + fallback to NCBL.
        const isSub = Boolean(args.submission);
        const res = isSub
          ? await sendWyWeblog(cred, 'play', {
              download: 0,
              end: 'playend',
              id: songId,
              sourceId: '',
              time: Math.max(1, Math.floor((playedMs || durationMs || 1000) / 1000)),
              type: 'song',
              wifi: 0,
              source: 'list',
              mainsite: '1',
              mainsiteWeb: '1',
              content: 'id='
            })
          : await sendWyWeblog(cred, 'startplay', {
              id: songId,
              type: 'song',
              mainsite: '1',
              mainsiteWeb: '1',
              content: 'id='
            });
        if (res.expired) return { ok: false, cookieExpired: true, message: res.message };
        if (res.ok) return { ok: true };
        const ok = await uploadWyScrobble(cred, track, isSub);
        return { ok };
      } catch (_) {
        try {
          const ok = await uploadWyScrobble(cred, track, event === 'end' || Boolean(args.submission));
          return { ok };
        } catch (__) {
          return { ok: false };
        }
      }
    },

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
      const { cred: rawCred } = await loadAccountWithRev();
      if (!rawCred || !rawCred.musicU) return null;
      if (rawCred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: '网易云音乐 Cookie 已失效，无法同步收藏，请重新登录' };
      }
      const track = args && args.track;
      const songmid = String(
        (track && track.pluginExtra && track.pluginExtra.songmid) ||
        String((track && track.id) || '').replace(/^wy:/, '')
      ).trim();
      if (!/^\d+$/.test(songmid)) return { ok: false, message: '缺少网易云歌曲 ID' };

      const isFav = Boolean(args && args.isFavorite);
      const cred = (await ensureAccountProfile(rawCred).catch(() => null)) || rawCred;
      const uid = Number(cred.uid || 0) || 0;
      const cookies = parseCookieString(cred.cookie || '');
      const musicU = cookies.MUSIC_U || cred.musicU || '';
      const now = Date.now();
      const iosHeader = {
        osver: '16.2',
        deviceId: cookies.deviceId || (await getOrCreateDeviceId()),
        os: 'iphone',
        appver: '9.0.90',
        versioncode: '140',
        mobilename: '',
        buildver: String(Math.floor(now / 1000)),
        resolution: '1920x1080',
        __csrf: cookies.__csrf || cred.csrf || '',
        channel: 'distribution',
        requestId: String(now),
        MUSIC_U: musicU
      };
      if (cookies.MUSIC_A) iosHeader.MUSIC_A = cookies.MUSIC_A;
      if (cookies.NMTID) iosHeader.NMTID = cookies.NMTID;
      if (cookies.__remember_me) iosHeader.__remember_me = cookies.__remember_me;

      const SONG_LIKE_IOS_UA = 'NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)';

      async function sendIosEapi(path, payloadObj) {
        const bodyPayload = Object.assign({}, payloadObj, { e_r: false, header: iosHeader });
        return host.net.request({
          url: 'https://interface.music.163.com/eapi' + path,
          method: 'POST',
          timeoutMs: 12000,
          headers: {
            'User-Agent': SONG_LIKE_IOS_UA,
            Referer: 'https://music.163.com/',
            Cookie: cred.cookie || ('MUSIC_U=' + musicU + '; __remember_me=true')
          },
          form: eapiParams('/api' + path, bodyPayload)
        });
      }

      try {
        // Primary: mobile EAPI /eapi/song/like (avoids Web /weapi/song/like risk control "环境异常").
        const resp = await sendIosEapi('/song/like', {
          trackId: songmid,
          userid: uid,
          like: isFav
        });
        const body = (resp && resp.body && typeof resp.body === 'object') ? resp.body : {};
        const code = Number(body.code || resp.statusCode || 0);
        if (code === 301 || resp.statusCode === 301 || resp.statusCode === 401) {
          await markWyCredExpired(cred, '网易云收藏同步返回未登录（301）');
          return { ok: false, cookieExpired: true, message: '网易云音乐 Cookie 已失效，无法同步收藏，请重新登录' };
        }
        if (code === 200) {
          clearPersonalCaches();
          return { ok: true };
        }

        const primaryMsg = String(body.message || body.msg || ('网易云收藏接口返回 code=' + code));
        const isRiskOrReject =
          code === 405 ||
          code === -462 ||
          code === 400 ||
          code === 403 ||
          /环境异常|风控|频繁|操作异常|风险/.test(primaryMsg);

        // Fallback: manipulate the user's liked playlist directly via EAPI /eapi/playlist/manipulate/tracks.
        if (isRiskOrReject && uid > 0) {
          try {
            const mine = await fetchMineData(false);
            const likedPid = mine && mine.liked && mine.liked.id;
            if (likedPid) {
              const fbResp = await sendIosEapi('/playlist/manipulate/tracks', {
                op: isFav ? 'add' : 'del',
                pid: String(likedPid),
                trackIds: '[' + songmid + ']',
                imme: 'true'
              });
              const fbBody = (fbResp && fbResp.body && typeof fbResp.body === 'object') ? fbResp.body : {};
              const fbCode = Number(fbBody.code || fbResp.statusCode || 0);
              if (fbCode === 301 || fbResp.statusCode === 301 || fbResp.statusCode === 401) {
                await markWyCredExpired(cred, '网易云收藏同步返回未登录（301）');
                return { ok: false, cookieExpired: true, message: '网易云音乐 Cookie 已失效，无法同步收藏，请重新登录' };
              }
              if (fbCode === 200 || (isFav && fbCode === 502)) {
                clearPersonalCaches();
                return { ok: true };
              }
              return { ok: false, message: String(fbBody.message || fbBody.msg || primaryMsg) };
            }
          } catch (_) {}
        }

        return { ok: false, message: primaryMsg };
      } catch (e) {
        return { ok: false, message: '网易云收藏同步失败：' + String((e && e.message) || e) };
      }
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
          coverUrl: normalizeCover(item.picUrl || item.img1v1Url, 400),
          alias: Array.isArray(item.alias) ? item.alias.map(String) : [],
          songCount: Number(item.musicSize || 0) || null,
          albumCount: Number(item.albumSize || 0) || null,
          actionId: 'openArtist',
          actionPayload: {
            artistId: String(item.id || ''),
            name: String(item.name || ''),
            coverUrl: normalizeCover(item.picUrl || item.img1v1Url, 400)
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
          coverUrl: normalizeCover(item.picUrl, 400),
          songCount: Number(item.size || 0) || null,
          publishTime: item.publishTime || null,
          actionId: 'openAlbum',
          actionPayload: {
            albumId: String(item.id || ''),
            name: String(item.name || ''),
            coverUrl: normalizeCover(item.picUrl, 400)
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
          coverUrl: normalizeCover(item.coverImgUrl, 400),
          playCount: item.playCount ? formatPlayCount(item.playCount) : null,
          trackCount: Number(item.trackCount || 0) || null,
          description: item.description ? String(item.description) : null,
          actionId: 'openPlaylist',
          actionPayload: {
            playlistId: String(item.id || ''),
            name: String(item.name || ''),
            coverUrl: normalizeCover(item.coverImgUrl, 400)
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
      if (cred && cred.musicU) {
        const [dailySongs, recPlaylists, radarPlaylists] = await Promise.all([
          fetchDailyRecommendTracks(false).catch(() => []),
          fetchRecommendPlaylists(false).catch(() => []),
          fetchRadarPlaylists(false).catch(() => [])
        ]);
        const privateRadar = radarPlaylists.find(p => p.name && p.name.indexOf('私人雷达') !== -1) || radarPlaylists[0] || null;
        sections.push({
          id: 'wy.radios',
          type: 'grouped_cards',
          title: '网易云 · 随心电台与私人雷达',
          items: [
            {
              id: 'wy_home_fm',
              title: '网易云 · 私人 FM',
              subtitle: '点击即放，放完自动加载下一批',
              coverUrl: (dailySongs[0] && dailySongs[0].coverUrl) || cred.avatarUrl || null,
              actionId: 'startPersonalFm',
              payload: {},
              presentation: { badges: [{ text: '点击即放' }], trailingValue: 'play' }
            },
            {
              id: 'wy_home_heartbeat',
              title: '网易云 · 心动模式',
              subtitle: '基于我喜欢的音乐无限智能续播',
              coverUrl: (dailySongs[1] && dailySongs[1].coverUrl) || (dailySongs[0] && dailySongs[0].coverUrl) || null,
              actionId: 'startHeartbeatMode',
              payload: {},
              presentation: { badges: [{ text: '点击即放' }], trailingValue: 'play' }
            },
            {
              id: 'wy_home_radar',
              title: '网易云 · 私人雷达',
              subtitle: '为你实时更新的专属雷达歌单',
              coverUrl: (privateRadar && privateRadar.coverUrl) || (dailySongs[2] && dailySongs[2].coverUrl) || null,
              actionId: 'openPrivateRadar',
              payload: { origin: 'recommend' },
              presentation: { badges: [{ text: '私人雷达' }] }
            }
          ]
        });
        if (dailySongs.length) {
          sections.push({
            id: 'wy.daily',
            type: 'horizontal_shelf',
            title: '网易云 · 每日推荐',
            items: dailySongs.slice(0, 12).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playDailyTrack',
              payload: { index: i },
              presentation: { badges: [{ text: 'WY 日推' }] }
            }))
          });
        }
        const mergedPlaylists = [];
        const seenPl = new Set();
        for (const pl of radarPlaylists.concat(recPlaylists)) {
          if (!pl || !pl.id || seenPl.has(pl.id)) continue;
          seenPl.add(pl.id);
          mergedPlaylists.push(pl);
        }
        if (mergedPlaylists.length) {
          sections.push({
            id: 'wy.recommend_playlists',
            type: 'horizontal_shelf',
            title: '网易云 · 每日推荐歌单',
            items: mergedPlaylists.slice(0, 12).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
              presentation: { badges: [{ text: pl.name.indexOf('雷达') !== -1 ? 'WY 雷达' : 'WY 推荐' }] }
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
            type: 'horizontal_shelf',
            title: '网易云 · 歌单精选',
            items: sq.list.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'square' },
              presentation: { badges: [{ text: 'WY 歌单' }] }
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
            type: 'horizontal_shelf',
            title: '网易云 · 热歌速递',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { boardId: '3778678', page: 1, index: i },
              presentation: { badges: [{ text: 'WY' }] }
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
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.page, { list: [], hasMore: false }, null);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const songmid = (track && track.pluginExtra && track.pluginExtra.songmid) || String((track && track.id) || '').replace(/^wy:/, '');
      if (!songmid) return null;
      let body = null;
      try {
        body = await eapiPost(
          'https://interface3.music.163.com/eapi/song/lyric/v1',
          '/api/song/lyric/v1',
          { id: songmid, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0 }
        );
      } catch (_) {}
      if (!body || body.code !== 200 || (!(body.yrc && body.yrc.lyric) && !(body.lrc && body.lrc.lyric))) {
        try {
          const resp = await host.net.request({
            url: 'https://music.163.com/api/song/lyric?id=' + encodeURIComponent(songmid) + '&lv=-1&kv=-1&tv=-1&rv=-1&yv=-1',
            method: 'GET',
            headers: { Referer: 'https://music.163.com/' }
          });
          if (resp.body && resp.body.code === 200) body = resp.body;
        } catch (_) {}
      }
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
      if (actionId === 'sendWySmsCode') {
        const sid = String(payload.sessionId || '');
        const phone = String(payload.phone || '').trim();
        const ctcode = String(payload.countryCode || '86').replace(/^\+/, '').trim() || '86';
        if (!/^\d{5,15}$/.test(phone)) return { toast: '请输入有效的手机号' };
        const sess = smsSessions[sid] || (smsSessions[sid] = { jar: { os: 'pc' }, createdAt: nowSec() });
        try {
          const resp = await host.net.request({
            url: 'https://music.163.com/api/sms/captcha/sent',
            method: 'POST',
            headers: {
              'User-Agent': SAFARI_UA,
              Referer: 'https://music.163.com/',
              Cookie: serializeCookieMap(sess.jar)
            },
            form: { ctcode, cellphone: phone, secrete: 'music_middleuser_pclogin' }
          });
          applySetCookies(sess.jar, resp.setCookies);
          const body = resp.body || {};
          const code = Number(body.code || 0);
          if (code === 200) return { toast: '短信验证码已发送，请查收短信' };
          if (code === -460 || code === -462) {
            return { toast: '触发网易云风控（' + code + '），建议改用「扫码登录」或「网页登录」' };
          }
          return { toast: String(body.message || body.msg || '发送验证码失败（code=' + code + '）') };
        } catch (e) {
          return { toast: '发送验证码失败：' + String(e) };
        }
      }
      if (actionId === 'submitWySmsLogin') {
        const sid = String(payload.sessionId || '');
        const phone = String(payload.phone || '').trim();
        const ctcode = String(payload.countryCode || '86').replace(/^\+/, '').trim() || '86';
        const captcha = String(payload.captcha || '').replace(/\s+/g, '');
        if (!/^\d{5,15}$/.test(phone)) return { toast: '请输入有效的手机号' };
        if (!captcha) return { toast: '请输入短信验证码' };
        const sess = smsSessions[sid] || { jar: { os: 'pc' } };
        try {
          const resp = await host.net.request({
            url: 'https://music.163.com/api/w/login/cellphone',
            method: 'POST',
            headers: {
              'User-Agent': SAFARI_UA,
              Referer: 'https://music.163.com/',
              Cookie: serializeCookieMap(sess.jar)
            },
            form: { type: '1', https: 'true', phone, countrycode: ctcode, captcha, remember: 'true' }
          });
          applySetCookies(sess.jar, resp.setCookies);
          const body = resp.body || {};
          const code = Number(body.code || 0);
          if (code === -460 || code === -462) {
            return { toast: '触发网易云风控（' + code + '），请改用「扫码登录」或「网页登录」' };
          }
          if (code !== 200) {
            return { toast: String(body.message || body.msg || '短信登录失败（code=' + code + '）') };
          }
          delete smsSessions[sid];
          const saved = await verifyAndSaveCredential(body.cookie || serializeCookieMap(sess.jar), {
            setCookies: resp.setCookies || [],
            cookies: sess.jar
          });
          if (!saved.ok) return { toast: saved.message || '短信登录成功但未提取到有效 Cookie' };
          return { accountChanged: true, refreshView: true, toast: '网易云手机号登录成功' };
        } catch (e) {
          return { toast: '手机号登录异常：' + String(e) };
        }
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
        const quotaSub = cachedCloudQuota && cachedCloudQuota.maxSize > 0
          ? ('已用 ' + formatBytesWy(cachedCloudQuota.size) + ' / ' + formatBytesWy(cachedCloudQuota.maxSize) + ' · 共 ' + tracks.length + ' 首')
          : ('私人音乐云盘曲目 · 共 ' + tracks.length + ' 首');
        return {
          page: buildTrackCollectionPage(
            'wy_cloud_disk',
            '网易云 · 我的云盘',
            quotaSub,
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
                    columns: 3,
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
      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await wy_kidsFetch(mode, page);
        return { page: wy_buildKidsPage(mode, page, data) };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const d = cachedKids['kids:songs:' + page];
        const tracks = (d && d.rawTracks) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openSquare') {
        const sortId = String(payload.sortId || 'hot');
        const tagId = String(payload.tagId || '');
        const page = Number(payload.page || 1);
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(sortId, tagId, page),
          fetchTags()
        ]);
        return { page: buildSquarePage(sortId, tagId, page, squareData, tagData) };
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
;/* V3-UI (3.x 改版 UI 线): 官方风格首页头图（不含快捷入口）.
   Append-only patch: wraps the exported plugin object, never edits author business code.
   V10 (action error feedback) / V16 (page cache) intentionally NOT restored. */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p) return;
  var BRAND = {
  "id": "wy.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "wy_brand_item",
      "title": "网易云音乐 · 发现好音乐",
      "subtitle": "私人 FM · 每日推荐 · 专属歌单",
      "actionId": "openSquare",
      "payload": {
        "sortId": 1,
        "tagId": "",
        "page": 1
      },
      "presentation": {
        "badges": [
          {
            "text": "网易云音乐"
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
