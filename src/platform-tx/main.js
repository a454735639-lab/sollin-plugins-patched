(function() {
  const PART_1 = [23, 14, 6, 36, 16, 40, 7, 19];
  const PART_2 = [16, 1, 32, 12, 19, 27, 8, 5];
  const SCRAMBLE = [89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179];

  const ACCOUNT_SECRET_KEY = 'account_cred';
  const DESKTOP_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const MOBILE_UA = 'QQMusic 14090508(android 12)';

  const LOGIN_METHODS = [
    { id: 'qq_qr', label: 'QQ 扫码登录', kind: 'qr', subtitle: '手机 QQ 扫码登录，直接获取可自动续期凭证' },
    { id: 'wx_qr', label: '微信扫码登录', kind: 'qr', subtitle: '微信扫码登录，直接获取可自动续期凭证' },
    { id: 'phone_sms', label: '手机号短信登录', kind: 'form', subtitle: '使用 QQ 音乐绑定手机号验证码登录' },
    { id: 'web', label: '网页登录', kind: 'web', subtitle: '通过 QQ 音乐官方网页登录并提取凭证' },
    { id: 'cookie', label: '导入 Cookie / JSON', kind: 'cookie', subtitle: '支持浏览器 Cookie 或完整 JSON 续期凭证' }
  ];

  const QIMEI_KV_KEY = 'tx_qimei_device_v1';
  const QIMEI_RSA_DER_B64 = 'MIGJAoGBAMQjGDCi61/CgnFwZB552A/sUb2poi5LSrN9HyBaSuRNkozaJYefZqNCkFFmMxKhJ/r4oka9qvY5GEF+kNfJW1kIqmotD4UuSmdwKUpUisHC/o8fJS+4JvSshquaAOfOR9ACpW58S1HriJrMYMpq28n3LoH00xsd10ZIBSZFMKsdAgMBAAE=';
  const ANDROID_QIMEI_UA = 'QQMusic 14090008(android 10)';
  const qrSessions = {};
  const cachedTxExtras = {};

  function randomHexTx(len) {
    try {
      return host.utils.buffer.bufToString(host.utils.crypto.randomBytes(Math.ceil(len / 2)), 'hex').slice(0, len);
    } catch (_) {
      let s = '';
      for (let i = 0; i < len; i++) s += Math.floor(Math.random() * 16).toString(16);
      return s;
    }
  }

  function randomDigitsTx(len) {
    let s = '';
    for (let i = 0; i < len; i++) s += String(Math.floor(Math.random() * 10));
    return s;
  }

  function generateLuhnImei() {
    let base = '86' + randomDigitsTx(12);
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      let d = parseInt(base[i], 10);
      if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return base + String((10 - (sum % 10)) % 10);
  }

  function formatTxDate(val) {
    const s = String(val || '').trim();
    if (!s || s === '0' || s === '0000-00-00') return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const n = Number(s);
    if (n > 1000000000) {
      const d = new Date(n < 1e12 ? n * 1000 : n);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    return '';
  }

  async function ensureQimeiDevice() {
    let dev = null;
    try {
      const raw = await host.storage.kvGet(QIMEI_KV_KEY);
      if (raw) dev = JSON.parse(raw);
    } catch (_) {}
    if (!dev || !dev.openID) {
      dev = {
        openID: randomHexTx(32),
        androidID: randomHexTx(16),
        imei: generateLuhnImei(),
        fingerprint: 'xiaomi/iarim/sagit:10/eomam.200122.001/' + (1000000 + Math.floor(Math.random() * 8999999)) + ':user/release-keys',
        kernel: 'Linux 5.4.0-54-generic-' + randomHexTx(8) + ' (android-build@google.com)',
        qimei: '',
        qimei36: '',
        uid: '',
        sid: '',
        updatedAt: 0
      };
    }
    const now = nowSec();
    if (!dev.qimei36 || (now - Number(dev.updatedAt || 0)) > 24 * 3600) {
      try {
        const ts = now;
        const key = randomHexTx(16);
        const nonce = randomHexTx(16);
        const extra = '{"appKey":"0AND0HD6FE4HY80F"}';
        const wrappedBytes = host.utils.crypto.rsaEncrypt(key, QIMEI_RSA_DER_B64, 'pkcs1');
        const wrappedKey = host.utils.buffer.bufToString(wrappedBytes, 'base64');
        const beaconIdSrc = 'k1:' + ts + ';k2:' + dev.openID + ';k3:' + dev.androidID + ';k4:' + randomHexTx(16);
        const payload = JSON.stringify({
          androidId: dev.androidID,
          platformId: 1,
          appKey: '0AND0HD6FE4HY80F',
          appVersion: '14.9.0.8',
          beaconIdSrc,
          brand: 'Xiaomi',
          channelId: '10003505',
          cid: '',
          imei: dev.imei,
          imsi: '',
          mac: '',
          model: 'MI 6',
          networkType: 'unknown',
          oaid: '',
          osVersion: 'Android 10.0,level 29',
          qimei: dev.qimei || '',
          qimei36: dev.qimei36 || '',
          sdkVersion: '1.2.13.6',
          targetSdkVersion: '33',
          audit: '',
          userId: '{}',
          packageId: 'com.tencent.qqmusic',
          deviceType: 'Phone',
          sdkName: '',
          reserved: JSON.stringify({
            harmony: '0', clone: '0', containe: '', oz: 'UhYmelwouA+V2nPWbOvLTgN2/m8jwGB+yUB5v9tysQg=',
            oo: 'Xecjt+9S1+f8DST2VBfWnWptyjsbqhkiQwcqGpq=+y=', kelong: '0', uptimes: '2026-01-01 00:00:00',
            multiUser: '0', bod: 'Xiaomi', dv: 'MI 6', firstLevel: '', manufacture: 'Xiaomi', name: 'MI 6',
            host: 'se.infra', kernel: dev.kernel
          })
        });
        const encBytes = host.utils.crypto.aesEncrypt(payload, 'aes-128-cbc', key, key);
        const paramsB64 = host.utils.buffer.bufToString(encBytes, 'base64');
        const resp = await host.net.request({
          url: 'https://api.tencentmusic.com/tme/trpc/proxy',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            method: 'GetQimei',
            service: 'trpc.tme_datasvr.qimeiproxy.QimeiProxy',
            appid: 'qimei_qq_android',
            sign: host.utils.crypto.md5('qimei_qq_androidpzAuCmaFAaFaHrdakPjLIEqKrGnSOOvH' + ts),
            'User-Agent': 'QQMusic',
            timestamp: String(ts)
          },
          body: {
            app: 0,
            os: 1,
            qimeiParams: {
              key: wrappedKey,
              params: paramsB64,
              time: String(ts),
              nonce,
              sign: host.utils.crypto.md5(wrappedKey + paramsB64 + String(ts * 1000) + nonce + 'ZdJqM15EeO2zWc08' + extra),
              extra
            }
          }
        });
        let outer = resp.body;
        if (outer && typeof outer.data === 'string') {
          try { outer = JSON.parse(outer.data); } catch (_) {}
        }
        const d = (outer && outer.data && outer.data.data) || (outer && outer.data) || {};
        if (d.q16) dev.qimei = String(d.q16);
        if (d.q36) dev.qimei36 = String(d.q36);
        dev.updatedAt = now;
      } catch (_) {}
      try {
        const sessResp = await host.net.request({
          url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': ANDROID_QIMEI_UA },
          body: {
            comm: {
              ct: 11, cv: 14090008, v: 14090008, chid: '10003505', tmeAppID: 'qqmusic',
              QIMEI: dev.qimei || '', QIMEI36: dev.qimei36 || '',
              OpenUDID: dev.openID, udid: dev.openID, OpenUDID2: dev.openID,
              aid: dev.androidID, os_ver: '10', phonetype: 'MI 6',
              devicelevel: '29', newdevicelevel: '29', rom: dev.fingerprint
            },
            req_0: { module: 'music.getSession.session', method: 'GetSession', param: { uid: dev.uid || '', vkey: 0, caller: 0 } }
          }
        });
        const s = sessResp && sessResp.body && sessResp.body.req_0 && sessResp.body.req_0.data && sessResp.body.req_0.data.session;
        if (s && s.uid) dev.uid = String(s.uid);
        if (s && s.sid) dev.sid = String(s.sid);
      } catch (_) {}
      try { host.storage.kvSet(QIMEI_KV_KEY, JSON.stringify(dev)); } catch (_) {}
    }
    return dev;
  }

  async function qimeiRpc(cred, module, method, param, commOverrides) {
    const dev = await ensureQimeiDevice();
    const comm = Object.assign({
      ct: 11, cv: 14090008, v: 14090008, chid: '10003505', tmeAppID: 'qqmusic',
      QIMEI: dev.qimei || '', QIMEI36: dev.qimei36 || '',
      OpenUDID: dev.openID, udid: dev.openID, OpenUDID2: dev.openID,
      aid: dev.androidID, os_ver: '10', phonetype: 'MI 6',
      devicelevel: '29', newdevicelevel: '29', rom: dev.fingerprint,
      uid: dev.uid || '0', sid: dev.sid || '0'
    }, commOverrides || {});
    const headers = { 'Content-Type': 'application/json', 'User-Agent': ANDROID_QIMEI_UA, Referer: 'https://y.qq.com/' };
    if (cred && cred.musickey) {
      const idStr = cred.musicid > 0 ? String(cred.musicid) : (cred.str_musicid || cred.encryptUin || '0');
      comm.qq = idStr;
      comm.authst = cred.musickey;
      comm.tmeLoginType = commOverrides && commOverrides.tmeLoginType !== undefined ? commOverrides.tmeLoginType : Number(cred.loginType || 2);
      headers.Cookie = buildQqCookie(cred);
    }
    const resp = await host.net.request({
      url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
      method: 'POST',
      headers,
      body: { comm, req_0: { module, method, param: param || {} } }
    });
    const body = resp.body || {};
    const item = body.req_0 || {};
    return { code: Number(item.code !== undefined ? item.code : -1), data: item.data || {}, raw: item, setCookies: resp.setCookies || [] };
  }

  function mergeDomainCookies(jar, setCookies) {
    const next = Object.assign({}, jar || {});
    if (!Array.isArray(setCookies)) return next;
    for (const line of setCookies) {
      const first = String(line || '').split(';')[0];
      const idx = first.indexOf('=');
      if (idx <= 0) continue;
      const k = first.slice(0, idx).trim();
      const v = first.slice(idx + 1).trim();
      if (k && v && v !== 'deleted') next[k] = v;
    }
    return next;
  }

  function serializeJar(jar) {
    return Object.keys(jar || {}).filter(k => jar[k]).map(k => k + '=' + jar[k]).join('; ');
  }

  function hash33Qr(t) {
    let e = 0;
    for (let i = 0; i < t.length; i++) e += (e << 5) + t.charCodeAt(i);
    return 2147483647 & e;
  }

  async function fetchQqVipInfo(cred) {
    if (!cred || !cred.musickey) return null;
    try {
      const uin = cred.musicid > 0 ? String(cred.musicid) : (cred.encryptUin || '0');
      const resp = await host.net.request({
        url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Referer: 'https://y.qq.com/',
          'User-Agent': DESKTOP_UA,
          Cookie: buildQqCookie(cred)
        },
        body: {
          comm: { ct: 24, cv: 0, uin, format: 'json' },
          req_0: { module: 'VipLogin.VipLoginInter', method: 'vip_login_base', param: {} }
        }
      });
      const id = resp && resp.body && resp.body.req_0 && resp.body.req_0.data && resp.body.req_0.data.identity;
      if (!id || typeof id !== 'object') return null;
      if (Number(id.HugeVip) > 0) return { vipLabel: '超级会员', vipExpire: formatTxDate(id.HugeVipEnd) };
      if (Number(id.LMFlag) > 0) return { vipLabel: '超级会员', vipExpire: formatTxDate(id.LMEnd) };
      if (Number(id.svip) > 0) return { vipLabel: '豪华绿钻', vipExpire: formatTxDate(id.overdate) };
      if (Number(id.vip) > 0) return { vipLabel: '绿钻会员', vipExpire: formatTxDate(id.overdate) };
      return { vipLabel: '非会员', vipExpire: '' };
    } catch (_) {
      return null;
    }
  }

  const QQ_EXPIRED_CODES = { 1000: true, 104400: true, 104401: true };
  const QQ_BLOCKED_RENEWAL_CODES = {
    20261: 'QQ 音乐续期参数异常，请重新导入完整凭证',
    20272: 'QQ 音乐账号绑定异常，请重新登录',
    20274: 'QQ 音乐账号绑定异常，请重新登录',
    20277: 'QQ 音乐账号受限，已停止自动续期',
    20278: 'QQ 音乐账号受限，已停止自动续期',
    20279: 'QQ 音乐登录设备超限，请在官方平台解绑设备',
    20450: 'QQ 音乐账号已封禁，已停止自动续期'
  };

  const QQ_ALIASES = {
    openid: ['openid', 'openId', 'psrf_qqopenid'],
    refresh_token: ['refresh_token', 'refreshToken', 'psrf_qqrefresh_token'],
    access_token: ['access_token', 'accessToken', 'psrf_qqaccess_token'],
    expired_at: ['expired_at', 'expired_in', 'expiredAt', 'expiredIn', 'psrf_access_token_expiresAt'],
    musicid: ['musicid', 'musicId', 'uin', 'UIN', 'qqmusic_uin', 'wxUin', 'wxuin'],
    musickey: ['musickey', 'musicKey', 'qqmusic_key', 'qm_keyst'],
    unionid: ['unionid', 'unionId'],
    str_musicid: ['str_musicid', 'strMusicid'],
    refresh_key: ['refresh_key', 'refreshKey'],
    musickeyCreateTime: ['musickeyCreateTime', 'psrf_musickey_createtime', 'musickey_createtime'],
    keyExpiresIn: ['keyExpiresIn', 'key_expires_in'],
    first_login: ['first_login', 'firstLogin'],
    loginType: ['loginType', 'login_type', 'tmeLoginType'],
    bindAccountType: ['bindAccountType'],
    needRefreshKeyIn: ['needRefreshKeyIn'],
    encryptUin: ['encryptUin', 'euin'],
    updatedAt: ['updatedAt'],
    lastRefreshedAt: ['lastRefreshedAt'],
    lastVerifiedAt: ['lastVerifiedAt'],
    status: ['status'],
    failReason: ['failReason'],
    renewalBlockedCode: ['renewalBlockedCode'],
    nickname: ['nickname', 'nick'],
    avatarUrl: ['avatarUrl', 'avatar']
  };

  const QQ_NUM_FIELDS = {
    musicid: true,
    expired_at: true,
    musickeyCreateTime: true,
    keyExpiresIn: true,
    first_login: true,
    bindAccountType: true,
    needRefreshKeyIn: true,
    loginType: true,
    updatedAt: true,
    lastRefreshedAt: true,
    lastVerifiedAt: true,
    renewalBlockedCode: true
  };

  const SORT_LIST = [
    { id: '-1', name: '推荐' },
    { id: '3', name: '最热' },
    { id: '2', name: '最新' }
  ];

  const BOARDS = [
    { id: 26, name: '热歌榜' },
    { id: 4, name: '流行指数榜' },
    { id: 27, name: '新歌榜' },
    { id: 62, name: '飙升榜' },
    { id: 58, name: '说唱榜' },
    { id: 57, name: '喜力电音榜' },
    { id: 28, name: '网络歌曲榜' },
    { id: 5, name: '内地榜' },
    { id: 3, name: '欧美榜' },
    { id: 59, name: '香港地区榜' },
    { id: 16, name: '韩国榜' },
    { id: 60, name: '抖快榜' },
    { id: 29, name: '影视金曲榜' },
    { id: 17, name: '日本榜' },
    { id: 52, name: '腾讯音乐人原创榜' },
    { id: 36, name: 'K歌金曲榜' },
    { id: 61, name: '台湾地区榜' },
    { id: 63, name: 'DJ舞曲榜' },
    { id: 64, name: '综艺新歌榜' },
    { id: 65, name: '国风热歌榜' },
    { id: 67, name: '听歌识曲榜' },
    { id: 72, name: '动漫音乐榜' },
    { id: 73, name: '游戏音乐榜' },
    { id: 75, name: '有声榜' },
    { id: 131, name: '校园音乐人榜' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '3317', name: '官方歌单' },
    { id: '59', name: '经典' },
    { id: '71', name: '情歌' },
    { id: '3056', name: '网络歌曲' },
    { id: '64', name: 'KTV热歌' },
    { id: '15', name: '轻音乐' },
    { id: '165', name: '国语' },
    { id: '166', name: '粤语' },
    { id: '167', name: '英语' }
  ];

  const BOARD_LIMIT = 300;
  const TRACK_PAGE_SIZE = 50;

  let cachedTags = null;
  const cachedBoards = {};
  const cachedPlaylists = {};
  const cachedSquares = {};
  let cachedMine = null;
  let cachedLikedTracks = null;
  let cachedDailyTracks = null;
  const cachedRadarPages = {};
  let cachedNewSongs = null;
  let cachedRecommendPlaylists = null;
  let cachedHomeFeedPlaylists = null;
  const cachedKidsSongs = {};
  let squareState = { sortId: '-1', tagId: '', tagName: '', page: 1 };
  let kidsState = { mode: 'hot' }; // hot | new | songs
  let lastPlaylistOrigin = 'recommend';

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function toInt(val) {
    if (typeof val === 'number' && isFinite(val)) return Math.trunc(val);
    const n = parseInt(String(val == null ? '' : val).trim(), 10);
    return isNaN(n) ? 0 : n;
  }

  function maskId(val) {
    const s = String(val || '').trim();
    if (!s) return null;
    if (s.length <= 4) return s;
    return s.slice(0, 3) + '***' + s.slice(-2);
  }

  function decodeHtml(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/<br\s*\/?>/gi, ' ');
  }

  function normalizeCover(raw) {
    if (!raw) return null;
    let url = String(raw).trim();
    if (!url) return null;
    if (url.startsWith('//')) url = 'https:' + url;
    else url = url.replace(/^http:\/\//i, 'https://');
    url = url.replace(/T00([123])R(?:150|300|500)x(?:150|300|500)M000/i, 'T00$1R800x800M000');
    return url;
  }

  function formatPlayCount(num) {
    const n = Number(num) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return n > 0 ? String(n) : '';
  }

  function zzcSign(text) {
    const hash = host.utils.crypto.sha1(text).toUpperCase();
    const p1 = PART_1.map(i => hash[i] || '').join('');
    const p2 = PART_2.map(i => hash[i] || '').join('');
    const bytes = SCRAMBLE.map((v, i) => v ^ parseInt(hash.slice(i * 2, i * 2 + 2), 16));
    const b64 = host.utils.buffer.bufToString(new Uint8Array(bytes), 'base64').replace(/[\\/+=]/g, '');
    return ('zzc' + p1 + b64 + p2).toLowerCase();
  }

  function qqHash33(value, seed) {
    let acc = BigInt(seed == null ? 5381 : seed);
    const s = String(value || '');
    for (let i = 0; i < s.length; i++) {
      const cp = s.codePointAt(i);
      if (cp > 0xffff) i++;
      acc = ((acc << 5n) + acc + BigInt(cp)) & 0x7fffffffn;
    }
    return Number(acc);
  }

  // ---------------------------------------------------------------------------
  // QQ Credential Parsing, Serialization & Protocol (Ported from V2)
  // ---------------------------------------------------------------------------

  function parseCookiePairs(raw) {
    const out = {};
    for (const part of String(raw || '').split(/;\s*|\r?\n/)) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k && v) out[k] = v;
    }
    return out;
  }

  function getKnownAliasSet() {
    const set = {};
    for (const k of Object.keys(QQ_ALIASES)) {
      for (const alias of QQ_ALIASES[k]) set[alias] = true;
    }
    return set;
  }

  const KNOWN_QQ_ALIAS_SET = getKnownAliasSet();

  function parseQqCredentialObject(json) {
    const sources = [];
    const extras = {};

    function addCookies(map) {
      sources.push(map);
      for (const k of Object.keys(map)) {
        if (!KNOWN_QQ_ALIAS_SET[k] && typeof map[k] === 'string' && map[k]) {
          extras[k] = map[k];
        }
      }
    }

    function collect(obj) {
      if (!obj || typeof obj !== 'object') return;
      sources.push(obj);
      if (obj.data && typeof obj.data === 'object') collect(obj.data);
      if (obj.record && typeof obj.record === 'object') collect(obj.record);
      if (obj.req_0 && typeof obj.req_0 === 'object') collect(obj.req_0);
      if (typeof obj.cookie === 'string') {
        addCookies(parseCookiePairs(obj.cookie));
      } else if (Array.isArray(obj.cookie)) {
        for (const item of obj.cookie) {
          if (typeof item === 'string') addCookies(parseCookiePairs(item));
          else if (item && typeof item === 'object') {
            if (item.name && item.value != null) {
              const single = {};
              single[String(item.name)] = String(item.value);
              addCookies(single);
            } else {
              collect(item);
            }
          }
        }
      }
      if (obj.cookies && typeof obj.cookies === 'object' && !Array.isArray(obj.cookies)) {
        addCookies(obj.cookies);
      }
      if (obj.extraCookies && typeof obj.extraCookies === 'object') {
        for (const k of Object.keys(obj.extraCookies)) {
          if (obj.extraCookies[k] != null) extras[k] = String(obj.extraCookies[k]);
        }
      }
    }

    collect(json);

    const fields = {};
    for (const fieldName of Object.keys(QQ_ALIASES)) {
      const aliasList = QQ_ALIASES[fieldName];
      let found = null;
      for (const src of sources) {
        for (const alias of aliasList) {
          const val = src[alias];
          if (val !== undefined && val !== null && String(val) !== '' && String(val) !== '0') {
            found = val;
            break;
          }
        }
        if (found !== null) break;
      }
      fields[fieldName] = QQ_NUM_FIELDS[fieldName] ? toInt(found) : (found == null ? '' : String(found));
    }

    let numericIdentity = '0';
    for (const src of sources) {
      const idKeys = QQ_ALIASES.musicid.concat(QQ_ALIASES.str_musicid);
      for (const key of idKeys) {
        const val = src[key];
        if (val != null && /^o?\d+$/.test(String(val).trim())) {
          numericIdentity = String(val).trim();
          break;
        }
      }
      if (numericIdentity !== '0') break;
    }

    fields.musicid = toInt(numericIdentity.replace(/^o/, ''));
    fields.str_musicid = fields.musicid > 0 ? String(fields.musicid) : (fields.str_musicid || '');

    if (!fields.loginType) {
      fields.loginType = String(fields.musickey || '').startsWith('W_X') ? 1 : 2;
    }
    if (fields.loginType !== 1 && fields.loginType !== 2) {
      fields.loginType = 2;
    }

    const rawStatus = String(fields.status || '').toLowerCase();
    fields.status = rawStatus === 'healthy' || rawStatus === 'expired' || rawStatus === 'degraded'
      ? rawStatus
      : 'degraded';

    if (fields.musicid === 0) {
      for (const key of ['uin', 'wxUin', 'wxuin']) {
        for (const src of sources) {
          if (typeof src[key] === 'string' && src[key]) extras[key] = src[key];
        }
      }
    }

    const accountId = fields.musicid > 0
      ? String(fields.musicid)
      : (fields.encryptUin || extras.wxUin || extras.wxuin || extras.uin || '');
    if (!accountId || accountId === '0') {
      throw new Error('QQ 音乐凭证中缺少有效账号标识（uin / musicid / euin）');
    }
    if (!fields.musickey) {
      throw new Error('QQ 音乐凭证中缺少 qqmusic_key / qm_keyst / musickey');
    }

    fields.extraCookies = extras;
    return fields;
  }

  function parseQqInput(rawInput, extrasObj) {
    const trimmed = String(rawInput || '').trim();
    if (trimmed.startsWith('{')) {
      let decoded;
      try {
        decoded = JSON.parse(trimmed);
      } catch (_) {
        throw new Error('QQ 登录凭证 JSON 格式无效');
      }
      if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
        throw new Error('QQ 登录凭证必须是 JSON 对象');
      }
      if (extrasObj && extrasObj.cookies) decoded.cookies = extrasObj.cookies;
      return parseQqCredentialObject(decoded);
    }
    return parseQqCredentialObject({
      cookie: trimmed,
      cookies: (extrasObj && extrasObj.cookies) || undefined
    });
  }

  function buildQqCookie(cred) {
    const map = Object.assign({}, cred.extraCookies || {});
    if (cred.musicid > 0) map.uin = String(cred.musicid);
    if (cred.encryptUin) map.euin = cred.encryptUin;
    if (cred.musickey) {
      map.qqmusic_key = cred.musickey;
      map.qm_keyst = cred.musickey;
    }
    if (cred.openid) map.psrf_qqopenid = cred.openid;
    if (cred.access_token) map.psrf_qqaccess_token = cred.access_token;
    if (cred.refresh_token) map.psrf_qqrefresh_token = cred.refresh_token;
    if (cred.refresh_key) map.refresh_key = cred.refresh_key;
    if (cred.musickeyCreateTime > 0) map.psrf_musickey_createtime = String(cred.musickeyCreateTime);
    if (cred.keyExpiresIn > 0) map.keyExpiresIn = String(cred.keyExpiresIn);

    const parts = [];
    for (const k of Object.keys(map)) {
      if (map[k] != null && String(map[k]).length > 0) {
        parts.push(k + '=' + map[k]);
      }
    }
    return parts.join('; ');
  }

  function canQqRefresh(cred) {
    if (!cred) return false;
    return Boolean(
      cred.openid &&
      cred.refresh_token &&
      (Number(cred.loginType) === 1 || cred.access_token)
    );
  }

  function qqExpiresAt(cred) {
    if (!cred) return null;
    const created = Number(cred.musickeyCreateTime || 0);
    const expiresIn = Number(cred.keyExpiresIn || 0);
    if (created > 0 && expiresIn > 0) return created + expiresIn;
    return null;
  }

  // 宿主 KV 为异步：模块加载即预读种子，sync 读取走 memo。
  let txRenewMemo = null;
  const txRenewSeed = Promise.resolve()
    .then(() => host.storage.kvGet('renewBeforeHours'))
    .then((raw) => {
      const n = parseInt(String(raw || '24'), 10);
      txRenewMemo = isNaN(n) ? 24 : Math.min(72, Math.max(1, n));
    })
    .catch(() => { txRenewMemo = 24; });

  function getRenewBeforeHours() {
    if (txRenewMemo !== null) return txRenewMemo;
    return 24;
  }

  async function loadAccountWithRev() {
    try {
      const entry = await host.storage.secretGetWithRev(ACCOUNT_SECRET_KEY);
      if (entry && entry.value) {
        const parsed = JSON.parse(entry.value);
        if (parsed && parsed.musickey) {
          return { cred: parsed, revision: entry.revision || '' };
        }
      }
    } catch (_) {}
    return { cred: null, revision: '' };
  }

  function clearPersonalCaches() {
    cachedMine = null;
    cachedLikedTracks = null;
    cachedDailyTracks = null;
    for (const k of Object.keys(cachedRadarPages)) delete cachedRadarPages[k];
    cachedNewSongs = null;
    cachedRecommendPlaylists = null;
    cachedHomeFeedPlaylists = null;
    for (const k of Object.keys(cachedPlaylists)) delete cachedPlaylists[k];
  }

  function buildSummary(cred, revision) {
    const renewBeforeHours = getRenewBeforeHours();
    if (!cred || !cred.musickey) {
      return {
        loggedIn: false,
        status: 'loggedOut',
        description: '登录 QQ 音乐后可同步个人歌单、我喜欢与每日推荐，支持自动续期',
        supportsRenewal: true,
        canRenew: false,
        renewBeforeHours,
        revision: revision || '',
        loginMethods: LOGIN_METHODS
      };
    }
    const accountId = cred.musicid > 0
      ? String(cred.musicid)
      : (cred.encryptUin || (cred.extraCookies && cred.extraCookies.wxUin) || '');
    const blockedCode = Number(cred.renewalBlockedCode || 0);
    const blockedReason = blockedCode > 0
      ? (QQ_BLOCKED_RENEWAL_CODES[blockedCode] || ('QQ 音乐续期受限（错误码 ' + blockedCode + '）'))
      : null;
    const canRenew = canQqRefresh(cred) && !blockedReason;
    const details = {
      '登录方式': Number(cred.loginType) === 1 ? '微信 (W_X)' : (Number(cred.loginType) === 0 ? '手机号登录' : 'QQ 登录'),
      '续期能力': canRenew
        ? ('支持自动续期（提前 ' + renewBeforeHours + ' 小时）')
        : (blockedReason || '当前凭证缺少 refresh_token，仅支持健康检查')
    };
    if (cred.vipLabel) details['会员状态'] = cred.vipLabel + (cred.vipExpire ? '（至 ' + cred.vipExpire + '）' : '');
    if (cred.failReason) details['状态说明'] = cred.failReason;

    return {
      loggedIn: true,
      status: cred.status || 'degraded',
      accountIdMasked: maskId(accountId),
      nickname: cred.nickname || 'QQ 音乐用户',
      avatarUrl: normalizeCover(cred.avatarUrl),
      description: cred.failReason || (cred.status === 'healthy' ? 'QQ 音乐登录态正常' : '已保存登录凭证'),
      details,
      supportsRenewal: true,
      canRenew,
      renewalBlockedReason: blockedReason,
      expiresAt: qqExpiresAt(cred),
      lastVerifiedAt: cred.lastVerifiedAt > 0 ? cred.lastVerifiedAt : null,
      lastRenewedAt: cred.lastRefreshedAt > 0 ? cred.lastRefreshedAt : null,
      renewBeforeHours,
      revision: revision || '',
      loginMethods: LOGIN_METHODS
    };
  }

  async function qqProtocolCall(cred, module, method, param, renewing) {
    const tokenHash = qqHash33(cred.musickey, 5381);
    const rawUin = cred.musicid > 0 ? String(cred.musicid) : (cred.encryptUin || '0');
    const comm = {
      ct: 24,
      cv: 4747474,
      platform: 'yqq.json',
      chid: '0',
      format: 'json',
      inCharset: 'utf-8',
      outCharset: 'utf-8',
      notice: 0,
      need_new_code: 1,
      uin: cred.musicid > 0 ? cred.musicid : rawUin,
      qq: rawUin,
      g_tk: tokenHash,
      g_tk_new_20200303: tokenHash,
      authst: cred.musickey,
      tmeLoginType: Number(cred.loginType || 2)
    };
    if (renewing) comm.tmeLoginType = Number(cred.loginType || 2);

    const resp = await host.net.request({
      url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: 'https://y.qq.com',
        Referer: 'https://y.qq.com/',
        'User-Agent': DESKTOP_UA,
        Cookie: buildQqCookie(cred)
      },
      body: {
        comm,
        req_0: { module, method, param: param || {} }
      }
    });

    if (resp.statusCode !== 200) {
      const err = new Error('QQ 音乐网络异常（HTTP ' + resp.statusCode + '）');
      err.kind = 'network';
      throw err;
    }
    const json = resp.body;
    if (!json || typeof json !== 'object') {
      const err = new Error('QQ 音乐响应格式异常');
      err.kind = 'parse';
      throw err;
    }
    if (Number(json.code) !== 0) {
      const err = new Error('QQ 音乐网关返回异常（code=' + json.code + '）');
      err.kind = 'network';
      throw err;
    }
    const item = json.req_0;
    if (!item || typeof item !== 'object' || item.code === undefined || item.code === null) {
      const err = new Error('QQ 音乐响应缺少 req_0');
      err.kind = 'parse';
      throw err;
    }
    const code = Number(item.code);
    if (code !== 0) {
      const err = new Error(
        QQ_EXPIRED_CODES[code]
          ? 'QQ 音乐明确返回登录失效，请重新登录'
          : (QQ_BLOCKED_RENEWAL_CODES[code] ||
              (code === 104604 ? 'QQ 音乐请求过于频繁，请稍后重试' : 'QQ 音乐接口返回错误（' + code + '）'))
      );
      err.kind = QQ_EXPIRED_CODES[code] ? 'auth' : 'biz';
      err.bizCode = code;
      throw err;
    }
    const merged = Object.assign({}, item);
    delete merged.data;
    return Object.assign({}, (item.data && typeof item.data === 'object') ? item.data : {}, merged);
  }

  function qqRefreshParams(cred) {
    const type = Number(cred.loginType || 2);
    const param = {
      openid: cred.openid || '',
      refresh_token: cred.refresh_token || '',
      musickey: cred.musickey || '',
      refresh_key: cred.refresh_key || '',
      loginMode: 2
    };
    if (type !== 1) {
      param.access_token = cred.access_token || '';
      param.expired_in = Number(cred.expired_at || 0);
      param.musicid = Number(cred.musicid || 0);
    }
    if (type !== 2) {
      param.str_musicid = cred.str_musicid || '';
      param.unionid = cred.unionid || '';
    }
    return param;
  }

  function mergeQqRenewal(previous, response, ts) {
    let next;
    try {
      next = parseQqCredentialObject(response);
    } catch (_) {
      next = parseQqCredentialObject({
        musicid: previous.musicid,
        str_musicid: previous.str_musicid,
        encryptUin: previous.encryptUin,
        extraCookies: previous.extraCookies,
        record: response
      });
    }
    if (!next.musickey || (previous.musicid > 0 && next.musicid > 0 && next.musicid !== previous.musicid)) {
      const err = new Error('QQ 音乐续期响应缺少新凭证或账号不匹配');
      err.kind = 'parse';
      throw err;
    }
    const skip = {
      extraCookies: true,
      status: true,
      failReason: true,
      updatedAt: true,
      lastVerifiedAt: true,
      lastRefreshedAt: true,
      loginType: true
    };
    const merged = Object.assign({}, previous);
    for (const k of Object.keys(next)) {
      if (skip[k]) continue;
      const v = next[k];
      if (v !== '' && v !== 0 && v !== null && v !== undefined) {
        merged[k] = v;
      }
    }
    merged.extraCookies = Object.assign({}, previous.extraCookies || {}, next.extraCookies || {});
    merged.loginType = previous.loginType;
    merged.lastRefreshedAt = ts;
    merged.lastVerifiedAt = ts;
    merged.updatedAt = ts;
    merged.status = 'healthy';
    merged.failReason = '';
    merged.renewalBlockedCode = 0;
    return merged;
  }

  async function fetchQqProfile(cred) {
    const uin = cred.musicid > 0 ? String(cred.musicid) : (cred.encryptUin || '');
    if (!uin) return null;
    try {
      const resp = await host.net.request({
        url: 'https://c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg',
        method: 'POST',
        headers: {
          'User-Agent': DESKTOP_UA,
          Referer: 'https://y.qq.com/',
          Accept: 'application/json',
          Cookie: buildQqCookie(cred)
        },
        form: { cid: '205360838', userid: uin, reqfrom: '1' }
      });
      const data = resp.body && resp.body.data;
      if (data && typeof data === 'object') {
        const nick = data.nick || data.name || (data.creator && data.creator.nick) || '';
        const avatar = data.avatarUrl || data.avatar || (data.creator && data.creator.headpic) || '';
        const encUin = (data.creator && data.creator.encrypt_uin) || data.encrypt_uin || '';
        return {
          nickname: nick ? decodeHtml(nick) : null,
          avatarUrl: normalizeCover(avatar),
          encryptUin: encUin ? String(encUin) : null
        };
      }
    } catch (_) {}
    return null;
  }

  // ---------------------------------------------------------------------------
  // Catalog, Search & Personal Requests
  // ---------------------------------------------------------------------------

  async function signedRequest(payload, cookieOverride) {
    const bodyStr = JSON.stringify(payload);
    const sign = zzcSign(bodyStr);
    const headers = {
      'User-Agent': MOBILE_UA,
      'Content-Type': 'application/json',
      Referer: 'https://y.qq.com/'
    };
    if (cookieOverride) headers.Cookie = cookieOverride;
    const resp = await host.net.request({
      url: 'https://u.y.qq.com/cgi-bin/musics.fcg?sign=' + sign,
      method: 'POST',
      headers,
      body: bodyStr
    });
    return resp.body;
  }

  async function signedAuthedModule(cred, module, method, param) {
    const body = await signedRequest(
      {
        comm: { ct: 24, cv: 1800 },
        req_0: { module, method, param }
      },
      buildQqCookie(cred)
    );
    const req = body && body.req_0;
    if (!req || (req.code != null && Number(req.code) !== 0)) {
      throw new Error(module + '.' + method + ' 失败（' + (req ? req.code : 'empty') + '）');
    }
    return req.data || {};
  }

  async function musicuGet(dataObj) {
    const url = 'https://u.y.qq.com/cgi-bin/musicu.fcg?loginUin=0&hostUin=0&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=wk_v15.json&needNewCode=0&data=' +
      encodeURIComponent(JSON.stringify(dataObj));
    const resp = await host.net.request({
      url,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      }
    });
    return resp.body;
  }

  function mapSong(item) {
    const song = (item && (item.track || item.Track)) || item || {};
    const file = song.file || {};
    const singerArr = Array.isArray(song.singer) ? song.singer : [];
    const singers = singerArr.map(s => s.name).filter(Boolean).join('、') || '未知歌手';
    const album = song.album || {};
    const albumMid = album.mid || song.albummid || song.albumMid || '';
    const albumName = album.name || song.albumname || '';
    const types = [];
    const _types = {};
    if (file.size_128mp3 || song.size128) { types.push({ type: '128k', size: '' }); _types['128k'] = { size: '' }; }
    if (file.size_320mp3 || song.size320) { types.push({ type: '320k', size: '' }); _types['320k'] = { size: '' }; }
    if (file.size_flac || song.sizeflac) { types.push({ type: 'flac', size: '' }); _types.flac = { size: '' }; }
    if (file.size_hires) { types.push({ type: 'flac24bit', size: '' }); _types.flac24bit = { size: '' }; }
    if (!types.length) { types.push({ type: '128k', size: '' }); _types['128k'] = { size: '' }; }
    const topQ = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));

    let coverUrl = null;
    if (albumMid && albumName !== '空') {
      coverUrl = 'https://y.gtimg.cn/music/photo_new/T002R800x800M000' + albumMid + '.jpg';
    } else if (singerArr.length && singerArr[0].mid) {
      coverUrl = 'https://y.gtimg.cn/music/photo_new/T001R500x500M000' + singerArr[0].mid + '.jpg';
    }

    const songMid = String(song.mid || song.songmid || song.id || '');
    const songId = song.id != null ? String(song.id) : (song.songid != null ? String(song.songid) : '');
    return {
      id: 'tx:' + songMid,
      sourceId: 'tx',
      title: decodeHtml(song.name || song.title || song.songname || '未知歌曲'),
      artist: decodeHtml(singers),
      album: decodeHtml(albumName),
      durationMs: Number(song.interval || 0) * 1000,
      coverUrl,
      quality: topQ,
      pluginExtra: {
        songmid: songMid,
        songId,
        strMediaMid: String(file.media_mid || song.strMediaMid || songMid),
        albumMid,
        // VIP-BADGE: pay.payplay=1 表示需要绿钻/付费
        vip: Boolean(song.pay && Number(song.pay.payplay) === 1),
        types,
        _types
      }
    };
  }

  async function fetchBoardTracks(topId) {
    const idNum = Number(topId) || 26;
    if (cachedBoards[idNum] && cachedBoards[idNum].length) return cachedBoards[idNum];
    const data = await signedRequest({
      comm: { ct: 24, cv: 0 },
      toplist: {
        module: 'musicToplist.ToplistInfoServer',
        method: 'GetDetail',
        param: { topId: idNum, offset: 0, num: BOARD_LIMIT }
      }
    });
    const list = (data && data.toplist && data.toplist.data && data.toplist.data.songInfoList) || [];
    const mapped = list.map(mapSong);
    if (mapped.length) cachedBoards[idNum] = mapped;
    return mapped;
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const body = await musicuGet({
        tags: {
          method: 'get_all_categories',
          param: { qq: '' },
          module: 'playlist.PlaylistAllCategoriesServer'
        }
      });
      const vGroups = (body && body.tags && body.tags.data && body.tags.data.v_group) || [];
      groups = vGroups.map(g => ({
        name: g.group_name || '分类',
        list: (g.v_item || []).map(item => ({
          id: String(item.id),
          name: decodeHtml(item.name)
        }))
      })).filter(g => g.list.length > 0);
      if (groups.length && groups[0].list.length) {
        hotTag = groups[0].list.slice(0, 12);
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  async function fetchSongListSquare(sortId, tagId, page) {
    const sId = String(sortId || '-1');
    const tId = String(tagId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = sId + '|' + tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const limit = 24;
    let list = [];
    let hasMore = false;

    if (!tId && sId === '-1') {
      const body = await musicuGet({
        comm: { cv: 1602, ct: 20 },
        playlist: {
          module: 'music.playlist.PlaylistSquare',
          method: 'GetRecommendWhole',
          param: {
            IsReqFeed: true,
            FeedReq: { From: (pg - 1) * limit, Size: limit }
          }
        }
      });
      const feed = (body && body.playlist && body.playlist.data && body.playlist.data.FeedRsp) || {};
      const raw = feed.List || [];
      list = raw.map(entry => {
        const basic = (entry && entry.Playlist && entry.Playlist.basic) || {};
        return {
          id: String(basic.tid || ''),
          name: decodeHtml(basic.title || '未命名歌单'),
          author: decodeHtml((basic.creator && basic.creator.nick) || ''),
          playCount: formatPlayCount(basic.play_cnt),
          coverUrl: normalizeCover((basic.cover && (basic.cover.medium_url || basic.cover.default_url)) || ''),
          total: Number(basic.song_cnt || 0)
        };
      }).filter(x => x.id);
      hasMore = list.length > 0 && Number(feed.FromLimit || 200) > pg * limit;
    } else {
      const catId = parseInt(tId || sId, 10) || 3;
      const body = await musicuGet({
        comm: { cv: 1602, ct: 20 },
        playlist: {
          method: 'get_category_content',
          param: {
            titleid: catId,
            caller: '0',
            category_id: catId,
            size: limit,
            page: pg - 1,
            use_page: 1
          },
          module: 'playlist.PlayListCategoryServer'
        }
      });
      const content = (body && body.playlist && body.playlist.data && body.playlist.data.content) || {};
      const raw = content.v_item || [];
      list = raw.map(entry => {
        const basic = (entry && entry.basic) || {};
        return {
          id: String(basic.tid || ''),
          name: decodeHtml(basic.title || '未命名歌单'),
          author: decodeHtml((basic.creator && basic.creator.nick) || ''),
          playCount: formatPlayCount(basic.play_cnt),
          coverUrl: normalizeCover((basic.cover && (basic.cover.medium_url || basic.cover.default_url)) || ''),
          total: Number(basic.song_cnt || 0)
        };
      }).filter(x => x.id);
      hasMore = Number(content.total_cnt || 0) > pg * limit || list.length >= limit;
    }

    const result = { list, page: pg, hasMore };
    if (list.length) cachedSquares[cacheKey] = result;
    return result;
  }

  async function fetchPlaylistDetail(playlistId, fallbackMeta) {
    const idStr = String(playlistId);
    if (cachedPlaylists[idStr] && cachedPlaylists[idStr].tracks.length) {
      return cachedPlaylists[idStr];
    }

    const { cred } = await loadAccountWithRev();
    const cookieHeader = cred ? buildQqCookie(cred) : '';

    let info = {
      id: idStr,
      name: (fallbackMeta && fallbackMeta.name) || 'QQ 音乐歌单',
      coverUrl: normalizeCover(fallbackMeta && fallbackMeta.coverUrl),
      author: '',
      playCount: '',
      desc: '',
      total: 0
    };
    let tracks = [];

    try {
      const headers = {
        Origin: 'https://y.qq.com',
        Referer: 'https://y.qq.com/n/yqq/playsquare/' + idStr + '.html'
      };
      if (cookieHeader) headers.Cookie = cookieHeader;
      const resp = await host.net.request({
        url: 'https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=' +
          encodeURIComponent(idStr) + '&loginUin=0&hostUin=0&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0',
        method: 'GET',
        headers
      });
      const cd = resp.body && resp.body.cdlist && resp.body.cdlist[0];
      if (cd && Array.isArray(cd.songlist) && cd.songlist.length) {
        tracks = cd.songlist.map(mapSong);
        info = {
          id: idStr,
          name: decodeHtml(cd.dissname || info.name),
          coverUrl: normalizeCover(cd.logo) || info.coverUrl,
          author: decodeHtml(cd.nickname || ''),
          playCount: formatPlayCount(cd.visitnum),
          desc: decodeHtml(cd.desc || '').replace(/\s+/g, ' ').trim(),
          total: cd.songlist.length
        };
      }
    } catch (_) {}

    if (!tracks.length) {
      try {
        const headers = {
          Origin: 'https://y.qq.com',
          Referer: 'https://y.qq.com/n/yqq/playsquare/' + idStr + '.html',
          'Content-Type': 'application/json'
        };
        if (cookieHeader) headers.Cookie = cookieHeader;
        const resp = await host.net.request({
          url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
          method: 'POST',
          headers,
          body: {
            comm: { cv: 4747474, ct: 24, format: 'json', inCharset: 'utf-8', outCharset: 'utf-8', platform: 'yqq.json', needNewCode: 1, uin: (cred && cred.musicid) || 0 },
            req_1: {
              module: 'music.srfDissInfo.aiDissInfo',
              method: 'uniform_get_Dissinfo',
              param: {
                disstid: parseInt(idStr, 10),
                userinfo: 1,
                tag: 1,
                orderlist: 1,
                song_begin: 0,
                song_num: 1000,
                onlysonglist: 0,
                enc_host_uin: (cred && cred.encryptUin) || ''
              }
            }
          }
        });
        const data = resp.body && resp.body.req_1 && resp.body.req_1.data;
        if (data && Array.isArray(data.songlist)) {
          tracks = data.songlist.map(mapSong);
          const dir = data.dirinfo || {};
          info = {
            id: idStr,
            name: decodeHtml(dir.title || info.name),
            coverUrl: normalizeCover(dir.picurl) || info.coverUrl,
            author: decodeHtml(dir.host_nick || ''),
            playCount: formatPlayCount(dir.listennum),
            desc: decodeHtml(dir.desc || '').replace(/\s+/g, ' ').trim(),
            total: Number(data.total_song_num || tracks.length)
          };
        }
      } catch (_) {}
    }

    const detail = { info, tracks };
    if (tracks.length) cachedPlaylists[idStr] = detail;
    return detail;
  }

  // ---------------------------------------------------------------------------
  // Personal Library Fetchers (Mine / Liked / Daily Recommend)
  // ---------------------------------------------------------------------------

  async function ensureEncryptUin(cred) {
    if (!cred) return '';
    if (cred.encryptUin) return cred.encryptUin;
    const prof = await fetchQqProfile(cred).catch(() => null);
    if (prof && prof.encryptUin) {
      cred.encryptUin = prof.encryptUin;
      try { await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred)); } catch (_) {}
      return cred.encryptUin;
    }
    return '';
  }

  async function fetchMineData(force) {
    if (!force && cachedMine) return cachedMine;
    const { cred } = await loadAccountWithRev();
    if (!cred) return { loggedIn: false };

    await ensureEncryptUin(cred);
    const uin = cred.musicid > 0 ? String(cred.musicid) : (cred.encryptUin || '');
    let favorite = null;
    const created = [];
    const collected = [];
    let errorMsg = null;

    try {
      const createdData = await signedAuthedModule(
        cred,
        'music.musicasset.PlaylistBaseRead',
        'GetPlaylistByUin',
        { uin }
      );
      const rawCreated = (createdData && Array.isArray(createdData.v_playlist)) ? createdData.v_playlist : [];
      for (const item of rawCreated) {
        const tid = toInt(item.tid);
        const dirId = toInt(item.dirId);
        if (!tid && !dirId) continue;
        if (dirId === 202 || dirId === 205 || dirId === 206) continue;
        const pl = {
          id: String(tid),
          tid,
          dirId,
          name: decodeHtml(item.dirName || 'QQ歌单'),
          coverUrl: normalizeCover(item.picUrl || item.bigpicUrl),
          total: toInt(item.songNum),
          isFavorites: dirId === 201
        };
        if (pl.isFavorites) favorite = pl;
        else created.push(pl);
      }

      if (cred.encryptUin) {
        try {
          const collectedData = await signedAuthedModule(
            cred,
            'music.musicasset.PlaylistFavRead',
            'CgiGetPlaylistFavInfo',
            { uin: cred.encryptUin, offset: 0, size: 1000 }
          );
          const rawCollected = (collectedData && Array.isArray(collectedData.v_list)) ? collectedData.v_list : [];
          for (const item of rawCollected) {
            const tid = toInt(item.tid);
            if (!tid) continue;
            collected.push({
              id: String(tid),
              tid,
              dirId: toInt(item.dirId),
              name: decodeHtml(item.name || 'QQ歌单'),
              coverUrl: normalizeCover(item.logo || item.albumPicUrl),
              total: toInt(item.songnum),
              author: decodeHtml(item.nickname || '')
            });
          }
        } catch (_) {}
      }
    } catch (e) {
      errorMsg = String(e && e.message || e);
    }

    cachedMine = { loggedIn: true, cred, favorite, created, collected, error: errorMsg };
    return cachedMine;
  }

  async function fetchLikedTracks(force) {
    if (!force && cachedLikedTracks && cachedLikedTracks.length) return cachedLikedTracks;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const encUin = await ensureEncryptUin(cred);
    if (encUin) {
      const all = [];
      const seen = new Set();
      let begin = 0;
      for (let page = 0; page < 10; page++) {
        const data = await signedAuthedModule(
          cred,
          'music.srfDissInfo.DissInfo',
          'CgiGetDiss',
          {
            disstid: 0,
            dirid: 201,
            tag: true,
            song_begin: begin,
            song_num: 100,
            userinfo: page === 0,
            orderlist: true,
            enc_host_uin: encUin
          }
        );
        const raw = (data && Array.isArray(data.songlist)) ? data.songlist : [];
        for (const item of raw) {
          const mapped = mapSong(item);
          if (!mapped || !mapped.id || seen.has(mapped.id)) continue;
          seen.add(mapped.id);
          all.push(mapped);
        }
        const total = toInt(data && data.total_song_num);
        if (raw.length < 100 || (total > 0 && begin + raw.length >= total)) break;
        begin += raw.length;
      }
      cachedLikedTracks = all;
      return cachedLikedTracks;
    }
    const mine = await fetchMineData(false);
    if (mine && mine.favorite && mine.favorite.id) {
      const detail = await fetchPlaylistDetail(mine.favorite.id);
      cachedLikedTracks = detail.tracks || [];
      return cachedLikedTracks;
    }
    return [];
  }

  async function fetchCollectedAlbums(cred) {
    if (!cred) return [];
    const uin = cred.musicid > 0 ? String(cred.musicid) : (cred.encryptUin || '');
    const out = [];
    for (let offset = 0; offset < 300; offset += 100) {
      const resp = await host.net.request({
        url: 'https://c.y.qq.com/fav/fcgi-bin/fcg_get_profile_order_asset.fcg?ct=20&cid=205360956&userid=' + encodeURIComponent(uin) + '&reqtype=2&sin=' + offset + '&ein=' + (offset + 99) + '&format=json',
        method: 'GET',
        headers: { Referer: 'https://y.qq.com/', 'User-Agent': DESKTOP_UA, Cookie: buildQqCookie(cred) }
      });
      const d = (resp.body && resp.body.data) || {};
      const list = Array.isArray(d.albumlist) ? d.albumlist : [];
      for (const a of list) {
        const mid = String(a.albummid || a.albumMid || '').trim();
        if (!mid) continue;
        out.push({
          id: mid,
          name: decodeHtml(a.albumname || a.albumName || '未知专辑'),
          artist: decodeHtml(a.singername || (Array.isArray(a.singer) ? a.singer.map(s => s.name).join('、') : '')),
          coverUrl: 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + mid + '.jpg'
        });
      }
      if (!d.has_more || list.length < 100) break;
    }
    return out;
  }

  async function fetchFollowedArtists(cred) {
    if (!cred) return [];
    const encUin = await ensureEncryptUin(cred);
    const out = [];
    for (let from = 0; from < 300; from += 100) {
      const res = await qimeiRpc(cred, 'music.concern.RelationList', 'GetFollowSingerList', {
        HostUin: encUin || String(cred.musicid || ''),
        From: from,
        Size: 100
      });
      const list = Array.isArray(res.data && res.data.List) ? res.data.List : [];
      for (const item of list) {
        const mid = String(item.MID || item.Mid || '').trim();
        if (!mid) continue;
        out.push({
          id: mid,
          name: decodeHtml(item.Name || '未知歌手'),
          coverUrl: 'https://y.gtimg.cn/music/photo_new/T001R500x500M000' + mid + '.jpg'
        });
      }
      if (!res.data || !res.data.HasMore || list.length < 100) break;
    }
    return out;
  }

  async function fetchWeiyunCloudTracks(cred) {
    if (!cred) return [];
    const uin = cred.musicid > 0 ? String(cred.musicid) : (cred.str_musicid || cred.encryptUin || '');
    const res = await qimeiRpc(cred, 'music.WeiyunMusic.WeiyunMusicRead', 'GetMatchAudio', {
      uin,
      file_id: '',
      page_no: 1,
      page_size: 200
    });
    const list = Array.isArray(res.data && res.data.info_list) ? res.data.info_list : [];
    const tracks = [];
    for (const item of list) {
      if (item && item.song_info && item.song_info.mid) {
        const mapped = mapSong(item.song_info);
        if (mapped) {
          mapped.pluginExtra = Object.assign({}, mapped.pluginExtra, { weiyunFileId: String(item.file_id || '') });
          tracks.push(mapped);
        }
      } else if (item && item.file_id) {
        let fname = '微云音频';
        try {
          if (item.filename) fname = host.utils.buffer.bufToString(host.utils.buffer.from(String(item.filename), 'base64'), 'utf8');
        } catch (_) {}
        tracks.push({
          id: 'tx:wy_' + String(item.file_id),
          sourceId: 'tx',
          title: fname.replace(/\.[^.]+$/, ''),
          artist: '微云音乐云盘',
          album: '微云云盘',
          durationMs: 0,
          quality: '320k',
          pluginExtra: { songmid: '', weiyunFileId: String(item.file_id) }
        });
      }
    }
    return tracks;
  }

  async function fetchListenRank(cred, rankType) {
    if (!cred) return [];
    const res = await qimeiRpc(cred, 'music.individuation.ListenReportSvr', 'GetRank', {
      type: Number(rankType || 2),
      uin: '',
      version: 'v2',
      token: ''
    });
    const list = Array.isArray(res.data && res.data.rank) ? res.data.rank : [];
    const out = [];
    for (const row of list) {
      const tr = row && (row.track || row.songInfo || row);
      if (!tr) continue;
      const mapped = mapSong(tr);
      if (mapped) {
        mapped._listenCnt = Number(row.listenCnt || row.cnt || 0);
        out.push(mapped);
      }
    }
    return out;
  }

  async function fetchQqRadioStations(cred) {
    const uin = (cred && cred.musicid > 0) ? String(cred.musicid) : '0';
    const res = await qimeiRpc(cred, 'pf.radiosvr', 'GetRadiolist', { uin });
    const groups = Array.isArray(res.data && res.data.radio_list) ? res.data.radio_list : [];
    const out = [];
    const seen = new Set();
    for (const g of groups) {
      const items = Array.isArray(g && g.list) ? g.list : [];
      for (const r of items) {
        const id = String(r.id || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({
          id,
          name: decodeHtml(r.title || 'QQ 电台'),
          coverUrl: normalizeCover(r.pic_url || r.pic),
          groupName: decodeHtml((g && g.name) || '精选电台'),
          listenNum: formatPlayCount(r.listenNum)
        });
      }
    }
    return out;
  }

  async function fetchQqRadioTracks(cred, radioId) {
    const res = await qimeiRpc(cred, 'pf.radiosvr', 'GetRadiosonglist', {
      id: Number(radioId || 99),
      firstplay: 0,
      num: 15
    });
    const list = Array.isArray(res.data && res.data.track_list) ? res.data.track_list : [];
    return list.map(mapSong).filter(t => t && t.pluginExtra && t.pluginExtra.songmid);
  }

  async function fetchGuessTracks(num) {
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const data = await qqProtocolCall(
      cred,
      'music.radioProxy.MbTrackRadioSvr',
      'get_radio_track',
      {
        id: 99,
        num: Number(num || 5),
        from: 0,
        scene: 0,
        song_ids: []
      },
      false
    );
    const raw =
      (Array.isArray(data.tracks) && data.tracks.length && data.tracks) ||
      (Array.isArray(data.songlist) && data.songlist.length && data.songlist) ||
      (Array.isArray(data.songs) && data.songs.length && data.songs) ||
      (Array.isArray(data.list) && data.list.length && data.list) ||
      [];
    return raw.map(mapSong).filter(t => t && t.pluginExtra && t.pluginExtra.songmid);
  }

  async function fetchRadarTracks(page, force) {
    const pg = Math.max(1, Number(page) || 1);
    if (!force && cachedRadarPages[pg] && cachedRadarPages[pg].length) {
      return cachedRadarPages[pg];
    }
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const data = await qqProtocolCall(
      cred,
      'music.recommend.TrackRelationServer',
      'GetRadarSong',
      { Page: pg, ReqType: 0, FavSongs: [], EntranceSongs: [] },
      false
    );
    const vecSongs = Array.isArray(data.VecSongs) ? data.VecSongs : [];
    const raw = vecSongs.length
      ? vecSongs.map(item => (item && (item.Track || item.track)) || item)
      : (Array.isArray(data.songs) ? data.songs : (Array.isArray(data.songlist) ? data.songlist : []));
    const mapped = raw.map(mapSong).filter(t => t && t.pluginExtra && t.pluginExtra.songmid);
    if (mapped.length) cachedRadarPages[pg] = mapped;
    return mapped;
  }

  async function fetchNewSongs(force) {
    if (!force && cachedNewSongs && cachedNewSongs.length) return cachedNewSongs;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const data = await qqProtocolCall(
      cred,
      'newsong.NewSongServer',
      'get_new_song_info',
      { type: 5 },
      false
    );
    const raw = (Array.isArray(data.songlist) && data.songlist) ||
      (Array.isArray(data.songs) && data.songs) ||
      [];
    const mapped = raw.map(mapSong).filter(t => t && t.pluginExtra && t.pluginExtra.songmid);
    if (mapped.length) cachedNewSongs = mapped;
    return mapped;
  }

  async function fetchHomeFeedPlaylists(force) {
    if (!force && cachedHomeFeedPlaylists && cachedHomeFeedPlaylists.length) {
      return cachedHomeFeedPlaylists;
    }
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const data = await qqProtocolCall(
      cred,
      'music.recommend.RecommendFeed',
      'get_recommend_feed',
      { direction: 0, page: 1, s_num: 0, v_cache: [] },
      false
    );
    const out = [];
    const seen = new Set();
    for (const shelf of (data.v_shelf || [])) {
      for (const niche of (shelf.v_niche || [])) {
        for (const card of (niche.v_card || [])) {
          const type = toInt(card && card.type);
          if (type !== 500 && type !== 700) continue;
          const id = String((card && card.id) || '').trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          out.push({
            id,
            name: decodeHtml((card && card.title) || 'QQ 个性歌单'),
            coverUrl: normalizeCover(card && card.cover),
            playCount: formatPlayCount(card && card.cnt),
            author: 'QQ 个性首页',
            total: 0
          });
        }
      }
    }
    if (out.length) cachedHomeFeedPlaylists = out;
    return out;
  }

  async function fetchRecommendPlaylists(force) {
    if (!force && cachedRecommendPlaylists && cachedRecommendPlaylists.length) {
      return cachedRecommendPlaylists;
    }
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const data = await qqProtocolCall(
      cred,
      'music.playlist.PlaylistSquare',
      'GetRecommendFeed',
      { From: 0, Size: 24 },
      false
    );
    const rows = (Array.isArray(data.List) && data.List.length)
      ? data.List
      : (Array.isArray(data.v_playlist) ? data.v_playlist : []);
    const out = [];
    const seen = new Set();
    for (const raw of rows) {
      const pl = (raw && raw.Playlist) || raw || {};
      const basic = (pl && pl.basic) || pl || {};
      const cover = (basic && basic.cover) || {};
      const creator = (basic && (basic.creator || basic.creator_info)) || {};
      const id = String(basic.id || basic.tid || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: decodeHtml(basic.title || basic.name || '推荐歌单'),
        author: decodeHtml(creator.nick || creator.nickname || ''),
        coverUrl: normalizeCover(
          cover.medium_url || cover.default_url || cover.big_url || cover.url ||
          basic.cover_url_medium || basic.coverUrl || ''
        ),
        total: toInt(basic.song_cnt),
        playCount: formatPlayCount(basic.play_cnt || basic.access_num)
      });
    }
    if (out.length) cachedRecommendPlaylists = out;
    return out;
  }

  async function fetchDailyTracks(force) {
    if (!force && cachedDailyTracks && cachedDailyTracks.length) return cachedDailyTracks;
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    // Primary: direct AI Daily 30 Songs (dirid: 202)
    try {
      const aiRes = await qimeiRpc(cred, 'music.srfDissInfo.aiDissInfo', 'uniform_get_Dissinfo', {
        dirid: 202,
        optype: 3,
        tag: 1,
        userinfo: 0,
        pic_dpi: 300
      });
      const aiSongs = Array.isArray(aiRes.data && aiRes.data.songlist) ? aiRes.data.songlist : [];
      if (aiSongs.length) {
        cachedDailyTracks = aiSongs.map(mapSong).filter(t => t && t.pluginExtra && t.pluginExtra.songmid);
        if (cachedDailyTracks.length) return cachedDailyTracks;
      }
    } catch (_) {}
    try {
      const data = await qqProtocolCall(
        cred,
        'music.recommend.RecommendFeed',
        'get_recommend_feed',
        { direction: 0, page: 1, s_num: 0, v_cache: [] },
        false
      );
      let dailyTid = 0;
      let fallbackTitleTid = 0;
      for (const shelf of (data.v_shelf || [])) {
        for (const niche of (shelf.v_niche || [])) {
          for (const card of (niche.v_card || [])) {
            const idStr = String((card && card.id) || '').trim();
            if (!/^\d+$/.test(idStr)) continue;
            const idNum = toInt(idStr);
            if (idNum <= 0) continue;
            if (toInt(card.subtype) === 510) {
              dailyTid = idNum;
              break;
            }
            const title = String(card.title || '');
            if (!fallbackTitleTid && (title.indexOf('每日30首') !== -1 || title.indexOf('每日推荐') !== -1 || Number(card.type) === 700)) {
              fallbackTitleTid = idNum;
            }
          }
          if (dailyTid) break;
        }
        if (dailyTid) break;
      }
      const targetTid = dailyTid || fallbackTitleTid;
      if (targetTid > 0) {
        const dissParam = {
          disstid: targetTid,
          dirid: 0,
          tag: true,
          song_begin: 0,
          song_num: 60,
          userinfo: true,
          orderlist: true,
          onlysonglist: false
        };
        try {
          const diss = await qqProtocolCall(cred, 'music.srfDissInfo.DissInfo', 'CgiGetDiss', dissParam, false);
          const raw = (diss && Array.isArray(diss.songlist)) ? diss.songlist : [];
          if (raw.length) {
            cachedDailyTracks = raw.map(mapSong);
            return cachedDailyTracks;
          }
        } catch (_) {}
        try {
          const diss = await signedAuthedModule(cred, 'music.srfDissInfo.DissInfo', 'CgiGetDiss', dissParam);
          const raw = (diss && Array.isArray(diss.songlist)) ? diss.songlist : [];
          if (raw.length) {
            cachedDailyTracks = raw.map(mapSong);
            return cachedDailyTracks;
          }
        } catch (_) {}
      }
    } catch (_) {}
    try {
      const radar = await fetchRadarTracks(1, force);
      if (radar.length) {
        cachedDailyTracks = radar;
        return cachedDailyTracks;
      }
    } catch (_) {}
    return [];
  }

  // ---------------------------------------------------------------------------
  // SDUI Builders
  // ---------------------------------------------------------------------------

  function buildModeChips(mode) {
    return {
      id: 'tx_mode_chips',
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
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
        },
        {
          id: 'mode_boards',
          label: '巅峰排行榜',
          selected: mode === 'boards',
          actionId: 'selectBoard',
          payload: { topId: 26 }
        },
        {
          id: 'mode_kids',
          label: '儿童专区',
          selected: mode === 'kids',
          actionId: 'openKids',
          payload: { mode: 'hot' }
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
    const loggedIn = Boolean(cred && cred.musickey);
    const blocks = [buildModeChips('recommend')];

    if (!loggedIn) {
      const sq = await fetchSongListSquare('-1', '', 1).catch(() => ({ list: [] }));
      blocks.push({
        id: 'tx_rec_login_banner',
        type: 'grouped_cards',
        title: '登录解锁 QQ 音乐专属推荐',
        items: [
          {
            id: 'tx_rec_login_btn',
            title: '登录 QQ 音乐账号',
            subtitle: '解锁猜你喜欢无限电台、每日30首、雷达推荐、新歌推荐、个性首页与推荐歌单',
            actionId: 'openAccountPanel',
            payload: {},
            presentation: { badges: [{ text: '立即登录' }] }
          }
        ]
      });
      if (sq.list && sq.list.length) {
        blocks.push({
          id: 'tx_pub_rec_grid',
          type: 'dial_grid',
          title: '热门歌单推荐',
          columns: 3,
          items: sq.list.slice(0, 12).map(pl => ({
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
      return {
        id: 'tx_recommend_guest',
        title: 'QQ 音乐 · 为你推荐',
        subtitle: '登录后解锁猜你喜欢、每日推荐与雷达推荐',
        headerActions: [
          { id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }
        ],
        blocks
      };
    }

    const [dailySongs, homeFeed, recPlaylists, radarSongs, newSongs] = await Promise.all([
      fetchDailyTracks(force).catch(() => []),
      fetchHomeFeedPlaylists(force).catch(() => []),
      fetchRecommendPlaylists(force).catch(() => []),
      fetchRadarTracks(1, force).catch(() => []),
      fetchNewSongs(force).catch(() => [])
    ]);

    blocks.push({
      id: 'tx_rec_radios',
      type: 'grouped_cards',
      title: '随心电台 · 点击即放',
      items: [
        {
          id: 'tx_radio_guess',
          title: '猜你喜欢',
          subtitle: '点击直接播放，放完一批自动加载下一批推荐歌曲',
          coverUrl: (dailySongs[0] && dailySongs[0].coverUrl) || normalizeCover(cred.avatarUrl) || null,
          actionId: 'startGuessRadio',
          payload: {},
          presentation: {
            badges: [{ text: '点击即放 · 无限续播' }],
            trailingValue: 'play'
          }
        },
        {
          id: 'tx_radio_radar',
          title: '雷达推荐',
          subtitle: '根据近期收听口味实时捕捉宝藏新曲',
          coverUrl: (radarSongs[0] && radarSongs[0].coverUrl) || (dailySongs[1] && dailySongs[1].coverUrl) || null,
          actionId: 'openRadarSongs',
          payload: { page: 1 },
          presentation: {
            badges: [{ text: radarSongs.length ? radarSongs.length + ' 首' : '雷达' }]
          }
        }
      ]
    });

    blocks.push({
      id: 'tx_rec_entries',
      type: 'chips_bar',
      title: '专属功能入口',
      chips: [
        { id: 'ent_daily', label: '每日推荐' + (dailySongs.length ? ' (' + dailySongs.length + ')' : ''), selected: false, actionId: 'openDailyRecommend', payload: {} },
        { id: 'ent_guess', label: '猜你喜欢 (即放)', selected: false, actionId: 'startGuessRadio', payload: {} },
        { id: 'ent_radar', label: '雷达推荐', selected: false, actionId: 'openRadarSongs', payload: { page: 1 } },
        { id: 'ent_new', label: '新歌推荐', selected: false, actionId: 'openNewSongs', payload: {} },
        { id: 'ent_rec_pl', label: '推荐歌单', selected: false, actionId: 'openRecommendPlaylists', payload: {} },
        { id: 'ent_home_feed', label: '个性首页', selected: false, actionId: 'openHomeFeed', payload: {} },
        { id: 'ent_liked', label: '我喜欢的音乐', selected: false, actionId: 'openLikedSongs', payload: {} }
      ]
    });

    if (dailySongs.length) {
      blocks.push({
        id: 'tx_rec_daily_preview',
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
          id: 'tx_rec_daily_more',
          type: 'chips_bar',
          chips: [
            { id: 'daily_play_all', label: '▶ 播放全部日推 (' + dailySongs.length + '首)', selected: true, actionId: 'playDailyTrack', payload: { index: 0 } },
            { id: 'daily_view_all', label: '查看全部每日推荐 →', selected: false, actionId: 'openDailyRecommend', payload: {} }
          ]
        });
      }
    }

    if (homeFeed.length) {
      blocks.push({
        id: 'tx_rec_home_feed',
        type: 'horizontal_shelf',
        title: '个性首页歌单',
        items: homeFeed.slice(0, 12).map(pl => ({
          id: 'hf_' + pl.id,
          title: pl.name,
          subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
          presentation: { badges: [{ text: '个性首页' }] }
        }))
      });
    }

    if (recPlaylists.length) {
      blocks.push({
        id: 'tx_rec_playlists_grid',
        type: 'dial_grid',
        title: '为你推荐歌单（' + recPlaylists.length + '）',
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
        id: 'tx_rec_newsongs_shelf',
        type: 'horizontal_shelf',
        title: '新歌推荐',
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
      id: 'tx_recommend_page',
      title: 'QQ 音乐 · 为你推荐',
      subtitle: (cred.nickname ? cred.nickname + ' 的专属推荐' : '已登录'),
      headerActions: [
        { id: 'startGuessRadio', label: '猜你喜欢', iconName: 'radio', isPrimary: true, payload: {} },
        { id: 'openRecommend', label: '刷新', iconName: 'refresh', payload: { force: true } }
      ],
      blocks
    };
  }

  function buildMinePage(mine) {
    const blocks = [buildModeChips('mine')];
    if (!mine || !mine.loggedIn) {
      blocks.push({
        id: 'tx_mine_login_prompt',
        type: 'empty_state',
        title: '登录 QQ 音乐账号',
        subtitle: '登录后可同步我喜欢的音乐、自建歌单、收藏歌单、猜你喜欢、每日推荐与雷达推荐'
      });
      blocks.push({
        id: 'tx_mine_login_actions',
        type: 'chips_bar',
        title: '选择登录方式',
        chips: LOGIN_METHODS.map(m => ({
          id: 'login_' + m.id,
          label: m.label,
          selected: m.id === 'web',
          actionId: 'startAccountLogin',
          payload: { method: m.id }
        }))
      });
      return {
        id: 'tx_mine_logged_out',
        title: 'QQ 音乐 · 我的歌单',
        subtitle: '未登录',
        headerActions: [
          { id: 'openAccountPanel', label: '账号管理', iconName: 'person', isPrimary: true }
        ],
        blocks
      };
    }

    const cred = mine.cred || {};
    const idLabel = cred.musicid > 0 ? maskId(cred.musicid) : maskId(cred.encryptUin);
    blocks.push({
      id: 'tx_mine_hero',
      type: 'hero_banner',
      items: [
        {
          id: 'tx_account_card',
          title: cred.nickname || 'QQ 音乐用户',
          subtitle: (idLabel ? 'UIN ' + idLabel + ' · ' : '') +
            '自建 ' + ((mine.created && mine.created.length) || 0) +
            ' · 收藏 ' + ((mine.collected && mine.collected.length) || 0),
          coverUrl: normalizeCover(cred.avatarUrl) || (mine.favorite && mine.favorite.coverUrl) || null,
          actionId: 'openAccountPanel',
          payload: {},
          presentation: {
            badges: [{
              text: cred.status === 'healthy'
                ? (canQqRefresh(cred) ? '正常 · 自动续期' : '登录正常')
                : (cred.status === 'expired' ? '登录已失效' : '待校验')
            }]
          }
        }
      ]
    });

    const quickChips = [
      {
        id: 'tx_liked',
        label: '我喜欢的音乐' + (mine.favorite && mine.favorite.total ? ' (' + mine.favorite.total + ')' : ''),
        selected: true,
        actionId: 'openLikedSongs',
        payload: {}
      },
      { id: 'tx_guess', label: '猜你喜欢 (即放)', selected: false, actionId: 'startGuessRadio', payload: {} },
      { id: 'tx_daily', label: '每日推荐', selected: false, actionId: 'openDailyRecommend', payload: {} },
      { id: 'tx_radar', label: '雷达推荐', selected: false, actionId: 'openRadarSongs', payload: { page: 1 } },
      { id: 'tx_rank', label: '听歌排行', selected: false, actionId: 'openListenRank', payload: { rankType: 2 } },
      { id: 'tx_col_albums', label: '收藏专辑', selected: false, actionId: 'openCollectedAlbums', payload: {} },
      { id: 'tx_fol_artists', label: '关注歌手', selected: false, actionId: 'openFollowedArtists', payload: {} },
      { id: 'tx_weiyun', label: '微云云盘', selected: false, actionId: 'openWeiyunCloud', payload: {} },
      { id: 'tx_radios', label: '音乐电台', selected: false, actionId: 'openRadios', payload: {} },
      { id: 'tx_new', label: '新歌推荐', selected: false, actionId: 'openNewSongs', payload: {} },
      { id: 'tx_rec_pl', label: '推荐歌单', selected: false, actionId: 'openRecommendPlaylists', payload: {} },
      { id: 'tx_home_feed', label: '个性首页', selected: false, actionId: 'openHomeFeed', payload: {} },
      { id: 'tx_mine_refresh', label: '刷新歌单', selected: false, actionId: 'openMine', payload: { force: true } }
    ];
    blocks.push({ id: 'tx_mine_quick', type: 'chips_bar', title: '快捷入口', chips: quickChips });

    if (mine.error) {
      blocks.push({
        id: 'tx_mine_error',
        type: 'empty_state',
        title: '个人歌单加载受限',
        subtitle: mine.error
      });
    }

    if (mine.created && mine.created.length) {
      blocks.push({
        id: 'tx_mine_created',
        type: 'dial_grid',
        title: '自建歌单（' + mine.created.length + '）',
        columns: 3,
        items: mine.created.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + '首' : '自建歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'mine' }
        }))
      });
    }

    if (mine.collected && mine.collected.length) {
      blocks.push({
        id: 'tx_mine_collected',
        type: 'dial_grid',
        title: '收藏歌单（' + mine.collected.length + '）',
        columns: 3,
        items: mine.collected.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: (pl.author ? pl.author + ' · ' : '') + (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'mine' }
        }))
      });
    }

    return {
      id: 'tx_mine_page',
      title: 'QQ 音乐 · 我的歌单',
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
    const extraHeaderActions = (opts && opts.extraHeaderActions) || [];
    const playPayloadBase = (opts && opts.playPayloadBase) || {};
    const extraBlocks = (opts && opts.extraBlocks) || [];
    const hideBack = Boolean(opts && opts.hideBack);
    return {
      id,
      title,
      subtitle,
      headerActions: [
        ...(hideBack ? [] : [{ id: backActionId, label: backLabel, iconName: 'back', payload: {} }]),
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
              subtitle: '请检查 QQ 音乐登录态或稍后重试'
            }
      ]
    };
  }

  function buildPlaylistCollectionPage(id, title, subtitle, playlists) {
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
                payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
                presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
              }))
            }
          : {
              id: id + '_empty',
              type: 'empty_state',
              title: '暂无推荐歌单',
              subtitle: '请检查 QQ 音乐登录态后重试'
            }
      ]
    };
  }

  function buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) {
    squareState = {
      sortId: String(sortId || '-1'),
      tagId: String(tagId || ''),
      tagName: String(tagName || ''),
      page: Number(page || 1)
    };
    const hotTags = (tagData && tagData.hotTag) || DEFAULT_HOT_TAGS;
    const tagChips = [
      {
        id: 'tag_all',
        label: '全部',
        selected: !squareState.tagId,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: '', tagName: '', page: 1 }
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
        payload: { sortId: squareState.sortId, tagId: t.id, tagName: t.name, page: 1 }
      });
    }
    if (!hasActiveInHot && squareState.tagId) {
      tagChips.splice(1, 0, {
        id: 'tag_cur_' + squareState.tagId,
        label: squareState.tagName || '已选分类',
        selected: true,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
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

    const activeSort = SORT_LIST.find(s => s.id === squareState.sortId) || SORT_LIST[0];
    const blocks = [
      buildModeChips('square'),
      {
        id: 'tx_sort_chips',
        type: 'chips_bar',
        chips: SORT_LIST.map(s => ({
          id: 'sort_' + s.id,
          label: s.name,
          selected: !squareState.tagId && s.id === squareState.sortId,
          actionId: 'openSquare',
          payload: { sortId: s.id, tagId: '', tagName: '', page: 1 }
        }))
      },
      {
        id: 'tx_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'tx_square_grid',
        type: 'dial_grid',
        title: (squareState.tagName || activeSort.name) + ' · 歌单广场（第 ' + squareState.page + ' 页）',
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
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page - 1 }
        });
      }
      pagerChips.push({
        id: 'cur_page',
        label: '第 ' + squareState.page + ' 页',
        selected: true,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
      });
      if (squareData.hasMore) {
        pagerChips.push({
          id: 'next_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page + 1 }
        });
      }
      blocks.push({ id: 'tx_pager', type: 'chips_bar', chips: pagerChips });
    } else {
      blocks.push({
        id: 'tx_square_empty',
        type: 'empty_state',
        title: '歌单广场暂不可用',
        subtitle: '请检查网络后刷新重试'
      });
    }

    return {
      id: 'tx_square_' + squareState.sortId + '_' + (squareState.tagId || 'all') + '_' + squareState.page,
      title: 'QQ 音乐 · 歌单广场',
      subtitle: squareState.tagName ? '分类：' + squareState.tagName : activeSort.name + '歌单',
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'tx_cat_' + g.name,
        type: 'chips_bar',
        title: g.name,
        chips: g.list.map(t => ({
          id: 'cat_' + t.id,
          label: t.name,
          selected: t.id === squareState.tagId,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: t.id, tagName: t.name, page: 1 }
        }))
      });
    }
    return {
      id: 'tx_tags_page',
      title: 'QQ 音乐 · 全部歌单分类',
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        }
      ],
      blocks
    };
  }

  function buildPlaylistDetailPage(detail, page, origin) {
    const info = detail.info || {};
    const allTracks = detail.tracks || [];
    const total = Math.max(Number(info.total || 0), allTracks.length);
    const totalPages = Math.max(1, Math.ceil(allTracks.length / TRACK_PAGE_SIZE));
    const pg = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const startOffset = (pg - 1) * TRACK_PAGE_SIZE;
    const tracks = allTracks.slice(startOffset, startOffset + TRACK_PAGE_SIZE);
    const resolvedOrigin = origin || lastPlaylistOrigin || 'recommend';
    const backAction = resolvedOrigin === 'mine'
      ? { id: 'openMine', label: '返回我的', iconName: 'back', payload: {} }
      : (resolvedOrigin === 'recommend'
          ? { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} }
          : {
              id: 'openSquare',
              label: '返回广场',
              iconName: 'back',
              payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
            });

    const metaParts = [];
    if (info.author) metaParts.push(info.author);
    if (info.playCount) metaParts.push(info.playCount + '播放');
    if (total) metaParts.push('共 ' + total + ' 首');

    const listTitle = totalPages > 1
      ? '歌曲列表（共 ' + allTracks.length + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 首）'
      : '歌曲列表（共 ' + allTracks.length + ' 首）';

    const blocks = [
      {
        id: 'tx_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || 'QQ 音乐歌单',
            subtitle: info.desc || metaParts.join(' · '),
            coverUrl: info.coverUrl,
            actionId: allTracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : 'QQ 歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'tx_pl_tracks',
            type: 'media_list',
            title: listTitle,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playPlaylistTrack',
              payload: { playlistId: info.id, index: startOffset + i },
              presentation: {
                badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
              }
            }))
          }
        : {
            id: 'tx_pl_empty',
            type: 'empty_state',
            title: '歌单加载失败',
            subtitle: '请稍后重试或登录 QQ 音乐账号后重试'
          }
    ];

    if (totalPages > 1) {
      const chips = [];
      if (pg > 1) {
        chips.push({
          id: 'prev_track_page',
          label: '← 上一页',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: info.id, page: pg - 1, origin: resolvedOrigin }
        });
      }
      chips.push({
        id: 'cur_track_page',
        label: '第 ' + pg + ' / ' + totalPages + ' 页',
        selected: true,
        actionId: 'openPlaylist',
        payload: { playlistId: info.id, page: pg, origin: resolvedOrigin }
      });
      if (pg < totalPages) {
        chips.push({
          id: 'next_track_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: info.id, page: pg + 1, origin: resolvedOrigin }
        });
      }
      blocks.push({ id: 'tx_pl_pager', type: 'chips_bar', chips });
    }

    return {
      id: 'tx_pl_' + info.id + '_p' + pg,
      title: info.name || '歌单详情',
      subtitle: metaParts.join(' · '),
      headerActions: [
        backAction,
        ...(allTracks.length
          ? [{
              id: 'playPlaylistTrack',
              label: '播放全部（' + allTracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: { playlistId: info.id, index: 0 }
            }]
          : [])
      ],
      blocks
    };
  }

  function buildBoardPage(topId, tracks) {
    const active = BOARDS.find(b => b.id === Number(topId)) || BOARDS[0];
    return {
      id: 'tx_board_' + active.id,
      title: 'QQ 音乐 · ' + active.name,
      subtitle: '共 ' + BOARDS.length + ' 个巅峰榜单' + (tracks.length ? ' · 本榜共 ' + tracks.length + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { topId: active.id, index: 0 }
          }]
        : [],
      blocks: [
        buildModeChips('boards'),
        {
          id: 'tx_chips',
          type: 'chips_bar',
          chips: BOARDS.map(b => ({
            id: String(b.id),
            label: b.name,
            selected: b.id === active.id,
            actionId: 'selectBoard',
            payload: { topId: b.id }
          }))
        },
        tracks.length
          ? {
              id: 'tx_ranked',
              type: 'ranked_list',
              title: active.name + '（共 ' + tracks.length + ' 首）',
              items: tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: 'playBoardTrack',
                payload: { topId: active.id, index: i },
                presentation: {
                  rank: i + 1,
                  badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
                }
              }))
            }
          : {
              id: 'tx_empty',
              type: 'empty_state',
              title: '榜单暂不可用',
              subtitle: '请检查网络连接后下拉刷新'
            }
      ]
    };
  }

  // ---------------------------------------------------------------------------
  // Account Capability Implementation
  // ---------------------------------------------------------------------------

  async function importAndVerifyQq(rawInput, extras) {
    let cred;
    try {
      cred = parseQqInput(rawInput, extras);
    } catch (e) {
      return { ok: false, message: String(e && e.message || e) };
    }
    const ts = nowSec();
    cred.updatedAt = ts;
    cred.renewalBlockedCode = 0;

    try {
      const info = await qqProtocolCall(
        cred,
        'music.UserInfo.userInfoServer',
        'GetLoginUserInfo',
        {},
        false
      );
      cred.status = 'healthy';
      cred.lastVerifiedAt = ts;
      cred.failReason = '';
      if (info && info.nick) cred.nickname = decodeHtml(info.nick);
      if (info && info.headpic) cred.avatarUrl = normalizeCover(info.headpic);
    } catch (e) {
      if (e && e.kind === 'auth') {
        return { ok: false, message: e.message || '该 QQ 音乐凭证已失效，请重新获取' };
      }
      cred.status = 'degraded';
      cred.failReason = '已保存凭证，待网络恢复后校验';
    }

    if (!cred.nickname || !cred.encryptUin) {
      const profile = await fetchQqProfile(cred);
      if (profile) {
        if (!cred.nickname && profile.nickname) cred.nickname = profile.nickname;
        if (!cred.avatarUrl && profile.avatarUrl) cred.avatarUrl = profile.avatarUrl;
        if (!cred.encryptUin && profile.encryptUin) cred.encryptUin = profile.encryptUin;
      }
    }
    const vip = await fetchQqVipInfo(cred).catch(() => null);
    if (vip) {
      cred.vipLabel = vip.vipLabel;
      cred.vipExpire = vip.vipExpire;
    }

    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
    clearPersonalCaches();
    return { ok: true, cred };
  }

  async function startQqQrLogin() {
    const xloginResp = await host.net.request({
      url: 'https://xui.ptlogin2.qq.com/cgi-bin/xlogin?appid=716027609&daid=383&style=33&login_text=%E7%99%BB%E5%BD%95&hide_title_bar=1&hide_border=1&target=self&s_url=https%3A%2F%2Fgraph.qq.com%2Foauth2.0%2Flogin_jump&pt_3rd_aid=100497308&theme=2&verify_theme=',
      method: 'GET',
      headers: { 'User-Agent': DESKTOP_UA }
    });
    let jar = mergeDomainCookies({}, xloginResp.setCookies);
    const loginSig = jar.pt_login_sig || '';
    const qrResp = await host.net.request({
      url: 'https://ssl.ptlogin2.qq.com/ptqrshow?appid=716027609&e=2&l=M&s=3&d=72&v=4&t=' + Math.random().toFixed(6) + '&daid=383&pt_3rd_aid=100497308',
      method: 'GET',
      headers: { 'User-Agent': DESKTOP_UA, Referer: 'https://xui.ptlogin2.qq.com/' }
    });
    jar = mergeDomainCookies(jar, qrResp.setCookies);
    const qrsig = jar.qrsig || '';
    const qrBase64 = String(qrResp.bodyBase64 || '').trim();
    if (!qrsig || !qrBase64) return { toast: '获取 QQ 登录二维码失败，请稍后重试' };
    const sid = 'tx_qqqr_' + Date.now() + '_' + randomHexTx(6);
    qrSessions[sid] = { kind: 'qq', qrsig, loginSig, jar, createdAt: Date.now() };
    return {
      qrAuth: {
        title: 'QQ 扫码登录 QQ 音乐',
        subtitle: '使用手机 QQ 扫描二维码确认授权（获取完整可续期凭证）',
        sessionId: sid,
        qrImageBase64: qrBase64,
        qrData: '',
        pollActionId: 'account.pollLogin'
      }
    };
  }

  async function startWxQrLogin() {
    const pageUrl = 'https://open.weixin.qq.com/connect/qrconnect?appid=wx48db31d50e334801&redirect_uri=https%3A%2F%2Fy.qq.com%2Fportal%2Fwx_redirect.html%3Flogin_type%3D2%26surl%3Dhttps%3A%2F%2Fy.qq.com%2F&response_type=code&scope=snsapi_login&state=STATE&href=https%3A%2F%2Fy.qq.com%2Fmediastyle%2Fmusic_v17%2Fsrc%2Fcss%2Fpopup_wechat.css%23wechat_redirect';
    const pageResp = await host.net.request({ url: pageUrl, method: 'GET', headers: { 'User-Agent': DESKTOP_UA } });
    const m = String(pageResp.bodyText || '').match(/uuid=([A-Za-z0-9_-]+)/);
    const uuid = m && m[1];
    if (!uuid) return { toast: '获取微信登录二维码失败，请稍后重试' };
    const imgResp = await host.net.request({
      url: 'https://open.weixin.qq.com/connect/qrcode/' + encodeURIComponent(uuid),
      method: 'GET',
      headers: { 'User-Agent': DESKTOP_UA, Referer: pageUrl }
    });
    const qrBase64 = String(imgResp.bodyBase64 || '').trim();
    if (!qrBase64) return { toast: '微信二维码图片加载失败，请稍后重试' };
    const sid = 'tx_wxqr_' + Date.now() + '_' + randomHexTx(6);
    qrSessions[sid] = { kind: 'wx', uuid, scanned: false, createdAt: Date.now() };
    return {
      qrAuth: {
        title: '微信扫码登录 QQ 音乐',
        subtitle: '使用手机微信扫描二维码确认授权（获取完整可续期凭证）',
        sessionId: sid,
        qrImageBase64: qrBase64,
        qrData: '',
        pollActionId: 'account.pollLogin'
      }
    };
  }

  async function exchangeQqQrRedirect(redirectUrl, initialJar) {
    let jar = Object.assign({}, initialJar || {});
    let target = String(redirectUrl || '');
    let referer = 'https://xui.ptlogin2.qq.com/';
    for (let hop = 0; hop < 6 && target; hop++) {
      const resp = await host.net.request({
        url: target,
        method: 'GET',
        followRedirects: false,
        headers: { 'User-Agent': DESKTOP_UA, Referer: referer, Cookie: serializeJar(jar) }
      });
      jar = mergeDomainCookies(jar, resp.setCookies);
      const loc = resp.headers && (resp.headers.location || resp.headers.Location);
      if (loc && resp.statusCode >= 300 && resp.statusCode < 400) {
        referer = target;
        target = String(loc);
        continue;
      }
      break;
    }
    const gtk = qqHash33(jar.p_skey || jar.skey || '', 5381);
    const authResp = await host.net.request({
      url: 'https://graph.qq.com/oauth2.0/authorize',
      method: 'POST',
      followRedirects: false,
      headers: {
        'User-Agent': DESKTOP_UA,
        Referer: 'https://graph.qq.com/',
        Origin: 'https://graph.qq.com',
        Cookie: serializeJar(jar)
      },
      form: {
        response_type: 'code',
        client_id: '100497308',
        redirect_uri: 'https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=https://y.qq.com/',
        scope: 'all',
        state: 'state',
        switch: '',
        from_ptlogin: '1',
        src: '1',
        update_auth: '1',
        openapi: '80901010_1030',
        g_tk: String(gtk),
        auth_time: String(Date.now()),
        ui: 'DFEC5395-9E69-4D3E-96A6-300BB770874D'
      }
    });
    const loc = String((authResp.headers && (authResp.headers.location || authResp.headers.Location)) || '');
    const codeMatch = loc.match(/[?&]code=([^&#]+)/);
    const code = codeMatch && decodeURIComponent(codeMatch[1]);
    if (!code) throw new Error('QQ 授权未返回 code');
    const loginResp = await host.net.request({
      url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/', 'User-Agent': DESKTOP_UA },
      body: {
        comm: { g_tk: 5381, platform: 'yqq', ct: 24, cv: 0 },
        req: { module: 'QQConnectLogin.LoginServer', method: 'QQLogin', param: { code } }
      }
    });
    const loginData = loginResp && loginResp.body && loginResp.body.req && loginResp.body.req.data;
    if (!loginData || !loginData.musickey) throw new Error('QQ 音乐换取登录凭证失败');
    return importAndVerifyQq(JSON.stringify(loginData), { cookies: mergeDomainCookies({}, loginResp.setCookies) });
  }

  async function startLoginFlow(method) {
    const m = String(method || 'web').toLowerCase();
    const sid = 'tx_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
    if (m === 'qq_qr') return startQqQrLogin();
    if (m === 'wx_qr') return startWxQrLogin();
    if (m === 'phone_sms') {
      return {
        formAuth: {
          sessionId: sid,
          title: 'QQ 音乐手机号短信登录',
          subtitle: '获取完整可自动续期凭证（若触发滑块验证将自动弹出验证页）',
          submitActionId: 'submitTxSmsLogin',
          submitLabel: '确认登录',
          extraActions: [
            { id: 'send_tx_sms', label: '发送验证码', actionId: 'sendTxSmsCode', isPrimary: false }
          ],
          fields: [
            { key: 'phone', label: '手机号', placeholder: '请输入 11 位手机号', keyboardType: 'phone' },
            { key: 'code', label: '短信验证码', placeholder: '收到短信后填写', keyboardType: 'number' }
          ]
        }
      };
    }
    if (m === 'web') {
      return {
        webAuth: {
          sessionId: sid,
          title: 'QQ 音乐网页登录',
          url: 'https://y.qq.com/n/ryqq/login',
          userAgent: DESKTOP_UA,
          desktopMode: true,
          captureDomains: ['https://y.qq.com/', 'https://qq.com/'],
          requiredCookies: ['qqmusic_key', 'qm_keyst', 'uin'],
          completeActionId: 'completeWebLogin',
          helperText: '请在网页完成 QQ / 微信登录后，点击右上角「完成登录」'
        }
      };
    }
    return {
      formAuth: {
        sessionId: sid,
        title: '导入 QQ 音乐凭证',
        subtitle: '支持浏览器 Cookie 字符串或含 refresh_token 的完整 JSON',
        helperText: '若包含 psrf_qqopenid + psrf_qqrefresh_token，将在到期前自动静默续期。',
        submitActionId: 'completeCookieLogin',
        submitLabel: '验证并保存',
        allowPasteFieldKey: 'credential',
        fields: [
          {
            key: 'credential',
            label: 'Cookie 或 JSON 凭证',
            placeholder: '粘贴 uin=...; qqmusic_key=... 或 {"musicid":...,"musickey":...}',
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
      const sessionId = String((args && args.sessionId) || '');
      const sess = qrSessions[sessionId];
      if (!sess) return { status: 'expired', message: '二维码会话已失效，请刷新' };
      try {
        if (sess.kind === 'qq') {
          const resp = await host.net.request({
            url: 'https://ssl.ptlogin2.qq.com/ptqrlogin?u1=https%3A%2F%2Fgraph.qq.com%2Foauth2.0%2Flogin_jump&ptqrtoken=' +
              hash33Qr(sess.qrsig) +
              '&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052&action=0-0-' + Date.now() +
              '&js_ver=22080914&js_type=1&login_sig=' + encodeURIComponent(sess.loginSig || '') +
              '&pt_uistyle=40&aid=716027609&daid=383&pt_3rd_aid=100497308&o1vId=49283d5cbb01a744d46314da4608d929',
            method: 'GET',
            headers: {
              'User-Agent': DESKTOP_UA,
              Referer: 'https://xui.ptlogin2.qq.com/',
              Cookie: serializeJar(sess.jar)
            }
          });
          sess.jar = mergeDomainCookies(sess.jar, resp.setCookies);
          const text = String(resp.bodyText || '');
          const argsMatch = text.match(/ptuiCB\((.*)\)/);
          if (!argsMatch) return { status: 'waiting', message: '等待扫码…' };
          const parts = [];
          const re = /'([^']*)'/g;
          let pm;
          while ((pm = re.exec(argsMatch[1])) !== null) parts.push(pm[1]);
          const code = parts[0] || '';
          if (code === '65' || code === '68') {
            delete qrSessions[sessionId];
            return { status: 'expired', message: parts[4] || '二维码已过期，请刷新重试' };
          }
          if (code === '67') return { status: 'scanned', message: '已扫码，请在手机 QQ 上点击确认' };
          if (code === '0') {
            const redirectUrl = parts.find(p => /^https?:\/\//i.test(p)) || '';
            delete qrSessions[sessionId];
            const res = await exchangeQqQrRedirect(redirectUrl, sess.jar);
            if (!res.ok) return { status: 'error', message: res.message || 'QQ 登录换取凭证失败' };
            return { status: 'authenticated', accountChanged: true, message: 'QQ 扫码登录成功：' + ((res.cred && res.cred.nickname) || 'QQ 音乐用户') };
          }
          return { status: 'waiting', message: '请使用手机 QQ 扫码登录' };
        }
        if (sess.kind === 'wx') {
          const resp = await host.net.request({
            url: 'https://lp.open.weixin.qq.com/connect/l/qrconnect?uuid=' + encodeURIComponent(sess.uuid) + '&_=' + Date.now() + (sess.scanned ? '&last=404' : ''),
            method: 'GET',
            timeoutMs: 16000,
            headers: { 'User-Agent': DESKTOP_UA, Referer: 'https://open.weixin.qq.com/' }
          });
          const text = String(resp.bodyText || '');
          const m = text.match(/window\.wx_errcode\s*=\s*(\d+);\s*window\.wx_code\s*=\s*'([^']*)'/);
          if (!m) return { status: 'waiting', message: '请使用微信扫码登录' };
          const errCode = Number(m[1]);
          const wxCode = m[2] || '';
          if (errCode === 404) {
            sess.scanned = true;
            return { status: 'scanned', message: '已扫码，请在微信上点击确认登录' };
          }
          if (errCode === 402 || errCode === 403) {
            delete qrSessions[sessionId];
            return { status: 'expired', message: errCode === 403 ? '已取消微信登录' : '二维码已过期，请刷新重试' };
          }
          if (errCode === 405 && wxCode) {
            delete qrSessions[sessionId];
            const rpc = await qimeiRpc(null, 'music.login.LoginServer', 'Login', {
              code: wxCode,
              strAppid: 'wx48db31d50e334801'
            }, { tmeLoginType: 1 });
            if (rpc.code !== 0 || !rpc.data || !rpc.data.musickey) {
              return { status: 'error', message: '微信登录换取凭证失败（code=' + rpc.code + '）' };
            }
            const merged = Object.assign({ loginType: 1 }, rpc.data);
            const res = await importAndVerifyQq(JSON.stringify(merged), { cookies: mergeDomainCookies({}, rpc.setCookies) });
            if (!res.ok) return { status: 'error', message: res.message || '微信凭证校验失败' };
            return { status: 'authenticated', accountChanged: true, message: '微信扫码登录成功：' + ((res.cred && res.cred.nickname) || 'QQ 音乐用户') };
          }
          return { status: 'waiting', message: '请使用微信扫码登录' };
        }
        return { status: 'expired', message: '未知二维码会话' };
      } catch (e) {
        return { status: 'error', message: '状态检测失败：' + String(e) };
      }
    },

    async checkHealth() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred) {
        return {
          outcome: 'unavailable',
          message: '尚未登录 QQ 音乐账号',
          summary: buildSummary(null, '')
        };
      }
      const ts = nowSec();
      try {
        const info = await qqProtocolCall(
          cred,
          'music.UserInfo.userInfoServer',
          'GetLoginUserInfo',
          {},
          false
        );
        const next = Object.assign({}, cred, {
          status: 'healthy',
          lastVerifiedAt: ts,
          failReason: ''
        });
        if (info && info.nick) next.nickname = decodeHtml(info.nick);
        if (info && info.headpic) next.avatarUrl = normalizeCover(info.headpic);
        if (!next.nickname || !next.encryptUin) {
          const profile = await fetchQqProfile(next);
          if (profile) {
            if (!next.nickname && profile.nickname) next.nickname = profile.nickname;
            if (!next.avatarUrl && profile.avatarUrl) next.avatarUrl = profile.avatarUrl;
            if (!next.encryptUin && profile.encryptUin) next.encryptUin = profile.encryptUin;
          }
        }
        const vip = await fetchQqVipInfo(next).catch(() => null);
        if (vip) {
          next.vipLabel = vip.vipLabel;
          next.vipExpire = vip.vipExpire;
        }
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
        if (!cas || !cas.ok) {
          return { outcome: 'stale', message: '账号凭证已变更，已忽略旧检查结果' };
        }
        return {
          outcome: 'success',
          message: 'QQ 音乐登录态正常',
          retryAfterSec: 6 * 3600,
          summary: buildSummary(next, cas.revision)
        };
      } catch (e) {
        const isExpired = e && e.kind === 'auth';
        const next = Object.assign({}, cred, {
          status: isExpired ? 'expired' : (cred.status === 'expired' ? 'expired' : 'degraded'),
          failReason: isExpired ? (e.message || '登录已失效') : (cred.status === 'expired' ? cred.failReason : String(e && e.message || '网络异常'))
        });
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
        return {
          outcome: isExpired ? 'needsLogin' : 'failed',
          message: String(e && e.message || '检查登录态失败，原凭证已保留'),
          retryAfterSec: isExpired ? 6 * 3600 : 300,
          summary: buildSummary(next, (cas && cas.revision) || revision)
        };
      }
    },

    async renew(args) {
      const force = Boolean(args && args.force);
      const { cred, revision } = await loadAccountWithRev();
      if (!cred) {
        return { outcome: 'unavailable', message: '尚未登录 QQ 音乐账号', summary: buildSummary(null, '') };
      }
      if (!canQqRefresh(cred)) {
        return {
          outcome: 'unavailable',
          message: '当前凭证缺少 refresh_token / openid，无法自动续期，请重新登录或导入完整 JSON',
          summary: buildSummary(cred, revision)
        };
      }
      if (!force && Number(cred.renewalBlockedCode || 0) > 0) {
        const reason = QQ_BLOCKED_RENEWAL_CODES[cred.renewalBlockedCode] || 'QQ 音乐账号续期受限';
        return { outcome: 'blocked', message: reason, summary: buildSummary(cred, revision) };
      }
      const ts = nowSec();
      try {
        const res = await qqProtocolCall(
          cred,
          'music.login.LoginServer',
          'Login',
          qqRefreshParams(cred),
          true
        );
        const merged = mergeQqRenewal(cred, res, ts);
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(merged));
        if (!cas || !cas.ok) {
          return { outcome: 'stale', message: '账号凭证已变更，已忽略旧续期结果' };
        }
        clearPersonalCaches();
        return {
          outcome: 'renewed',
          message: 'QQ 音乐登录凭证续期成功',
          retryAfterSec: 300,
          summary: buildSummary(merged, cas.revision)
        };
      } catch (e) {
        const bizCode = Number((e && e.bizCode) || 0);
        if (e && e.kind === 'auth') {
          const next = Object.assign({}, cred, { status: 'expired', failReason: e.message || '登录态已失效' });
          const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
          return {
            outcome: 'needsLogin',
            message: e.message || 'QQ 音乐登录态已失效，请重新登录',
            retryAfterSec: 6 * 3600,
            summary: buildSummary(next, (cas && cas.revision) || revision)
          };
        }
        if (bizCode && QQ_BLOCKED_RENEWAL_CODES[bizCode]) {
          const reason = QQ_BLOCKED_RENEWAL_CODES[bizCode];
          const next = Object.assign({}, cred, {
            renewalBlockedCode: bizCode,
            failReason: reason
          });
          const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
          return {
            outcome: 'blocked',
            message: reason,
            retryAfterSec: 6 * 3600,
            summary: buildSummary(next, (cas && cas.revision) || revision)
          };
        }
        return {
          outcome: 'failed',
          message: String(e && e.message || 'QQ 音乐续期失败，原凭证已保留'),
          retryAfterSec: bizCode === 104604 ? 1800 : 300,
          summary: buildSummary(cred, revision)
        };
      }
    },

    async logout() {
      await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
      clearPersonalCaches();
      return { outcome: 'success', message: '已退出 QQ 音乐登录' };
    }
  };

  const cachedTxArtistSongs = {};
  const cachedTxAlbumDetail = {};

  function stripEm(str) {
    return decodeHtml(String(str || '').replace(/<\/?em>/gi, ''));
  }

  function txMobileComm() {
    return {
      ct: '11',
      cv: '14090508',
      v: '14090508',
      tmeAppID: 'qqmusic',
      phonetype: 'EBG-AN10',
      os_ver: '12',
      OpenUDID: '0',
      QIMEI36: '0',
      udid: '0',
      chid: '0',
      aid: '0',
      oaid: '0',
      taid: '0',
      tid: '0',
      wid: '0',
      uid: '0',
      sid: '0',
      modeSwitch: '6',
      teenMode: '0',
      ui_mode: '2',
      nettype: '1020',
      v4ip: ''
    };
  }

  async function txMobileSearch(q, page, limit, searchType) {
    const body = await signedRequest({
      comm: txMobileComm(),
      req: {
        module: 'music.search.SearchCgiService',
        method: 'DoSearchForQQMusicMobile',
        param: {
          search_type: searchType,
          searchid: String(Date.now()) + String(Math.floor(Math.random() * 100000)),
          query: q,
          page_num: page,
          num_per_page: limit,
          highlight: 0,
          nqc_flag: 0,
          multi_zhida: 0,
          cat: 2,
          grp: 1,
          sin: 0,
          sem: 0
        }
      }
    });
    const req = body && (body.req || body['music.search.SearchCgiService']);
    if (!body || !req || Number(body.code) !== 0 || Number(req.code) !== 0) {
      return { body: {}, meta: {} };
    }
    return req.data || { body: {}, meta: {} };
  }

  async function fetchTxArtistSongs(artistMid) {
    const mid = String(artistMid || '').trim();
    if (!mid) return [];
    if (cachedTxArtistSongs[mid] && cachedTxArtistSongs[mid].length) {
      return cachedTxArtistSongs[mid];
    }
    const body = await signedRequest({
      comm: txMobileComm(),
      req: {
        module: 'musichall.song_list_server',
        method: 'GetSingerSongList',
        param: { singerMid: mid, begin: 0, num: 50, order: 1 }
      }
    });
    const rawList = (body && body.req && body.req.data && (body.req.data.songList || body.req.data.list)) || [];
    const tracks = rawList
      .map(item => (item && (item.songInfo || item)))
      .filter(s => s && s.file && s.file.media_mid)
      .map(mapSong);
    if (tracks.length) cachedTxArtistSongs[mid] = tracks;
    return tracks;
  }

  async function fetchTxArtistAlbums(artistMid) {
    const mid = String(artistMid || '').trim();
    if (!mid) return [];
    try {
      const body = await signedRequest({
        comm: txMobileComm(),
        req: {
          module: 'music.musichallAlbum.AlbumListServer',
          method: 'GetAlbumList',
          param: { singerMid: mid, begin: 0, num: 12 }
        }
      });
      const list = (body && body.req && body.req.data && (body.req.data.albumList || body.req.data.list)) || [];
      return list.map(al => {
        const albumMid = String(al.albumMid || al.mid || '');
        return {
          id: albumMid,
          name: stripEm(al.albumName || al.name || '未知专辑'),
          artist: stripEm(al.singerName || al.singer_name || ''),
          coverUrl: albumMid ? ('https://y.gtimg.cn/music/photo_new/T002R800x800M000' + albumMid + '.jpg') : null,
          songCount: Number(al.totalNum || al.song_num || al.songNum || 0) || 0
        };
      }).filter(a => a.id);
    } catch (_) {
      return [];
    }
  }

  async function fetchTxAlbumDetail(albumMid, fallbackMeta) {
    const mid = String(albumMid || '').trim();
    if (!mid) return { name: '专辑详情', artist: '', coverUrl: null, tracks: [] };
    if (cachedTxAlbumDetail[mid] && cachedTxAlbumDetail[mid].tracks.length) {
      return cachedTxAlbumDetail[mid];
    }
    const [songBody, infoBody] = await Promise.all([
      signedRequest({
        comm: txMobileComm(),
        req: {
          module: 'music.musichallAlbum.AlbumSongList',
          method: 'GetAlbumSongList',
          param: { albumMid: mid, begin: 0, num: 100 }
        }
      }).catch(() => null),
      signedRequest({
        comm: txMobileComm(),
        req: {
          module: 'music.musichallAlbum.AlbumInfoServer',
          method: 'GetAlbumDetail',
          param: { albumMId: mid }
        }
      }).catch(() => null)
    ]);
    const rawList = (songBody && songBody.req && songBody.req.data && (songBody.req.data.songList || songBody.req.data.list)) || [];
    const tracks = rawList
      .map(item => (item && (item.songInfo || item)))
      .filter(s => s && s.file && s.file.media_mid)
      .map(mapSong);
    const infoData = (infoBody && infoBody.req && infoBody.req.data) || {};
    const basic = infoData.basicInfo || infoData.album || {};
    const singers = infoData.singers || (infoData.singer && infoData.singer.singerList) || [];
    const artistName = singers.length
      ? singers.map(s => s.name || s.singerName).filter(Boolean).join('、')
      : ((tracks[0] && tracks[0].artist) || '');
    const detail = {
      name: stripEm(basic.albumName || (fallbackMeta && fallbackMeta.name) || (tracks[0] && tracks[0].album) || '专辑详情'),
      artist: stripEm(artistName),
      coverUrl: 'https://y.gtimg.cn/music/photo_new/T002R800x800M000' + mid + '.jpg',
      tracks
    };
    if (tracks.length) cachedTxAlbumDetail[mid] = detail;
    return detail;
  }

  async function resolveTxMvUrl(vid, preferredRes) {
    const cleanVid = String(vid || '').trim();
    if (!cleanVid) throw new Error('MV ID 无效');
    const { cred } = await loadAccountWithRev();
    const cookieStr = cred ? buildQqCookie(cred) : '';
    const guid = host.utils.crypto.md5('sollin_mv_' + Date.now()).slice(0, 16);
    const body = await signedRequest(
      {
        comm: { ct: 24, cv: 1800 },
        req_0: {
          module: 'music.stream.MvUrlProxy',
          method: 'GetMvUrls',
          param: {
            vids: [cleanVid],
            request_type: 10003,
            guid,
            videoformat: 1,
            format: 265,
            dolby: 1,
            use_new_domain: 1,
            use_ipv6: 1
          }
        }
      },
      cookieStr || undefined
    );
    const req0 = body && body.req_0;
    const mvData = req0 && req0.data && req0.data[cleanVid];
    const mp4List = (mvData && Array.isArray(mvData.mp4)) ? mvData.mp4 : [];
    const available = mp4List.filter(item => item && Number(item.code) === 0 && Array.isArray(item.freeflow_url) && item.freeflow_url.length > 0);
    if (!available.length) {
      if (!cookieStr) {
        throw new Error('QQ 音乐 MV 播放需要先登录账号（配置 QQ Cookie）');
      }
      throw new Error('该 QQ 音乐 MV 暂无可用播放链接');
    }
    const resNum = Number(preferredRes) || 1080;
    const targetFileType = resNum >= 1080 ? 30 : (resNum >= 720 ? 20 : 10);
    const matched = available
      .filter(item => Number(item.filetype || 0) <= targetFileType)
      .sort((a, b) => Number(b.filetype || 0) - Number(a.filetype || 0))[0]
      || available.sort((a, b) => Number(a.filetype || 0) - Number(b.filetype || 0))[0];
    const pickedUrl = matched.freeflow_url.find(u => typeof u === 'string' && u.indexOf('https://') === 0) || matched.freeflow_url[0];
    const resolvedRes = Number(matched.filetype || 0) >= 30 ? 1080 : (Number(matched.filetype || 0) >= 20 ? 720 : 480);
    return {
      url: String(pickedUrl).replace(/^http:\/\//i, 'https://'),
      resolution: resolvedRes,
      availableResolutions: [1080, 720, 480]
    };
  }

  const TX_WEB_REPORT_URL = 'https://stat6.y.qq.com/pc/fcgi-bin/cgi_music_webreport.fcg';
  const TX_SDK_REPORT_URL = 'https://stat6.y.qq.com/sdk/fcgi-bin/sdk.fcg';
  const TX_REPORT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const TX_GUID_KV_KEY = 'tx_play_report_guid_v1';
  const txSongIdCache = Object.create(null);
  const txPlayStartBySong = Object.create(null);
  const txRecentReportedAt = Object.create(null);
  let lastTxScrobbleAuthCheckAt = 0;

  async function markTxCredExpiredForReport(cred, revision, reason) {
    if (!cred) return;
    const next = Object.assign({}, cred, {
      status: 'expired',
      failReason: reason || 'QQ 音乐登录态已失效，请重新登录'
    });
    try {
      if (revision) await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
      else await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  function isTxAuthErrorCode(code, msg) {
    const c = Number(code);
    if (c === 1000 || c === 2000 || c === 100001 || c === 100002 || c === 20200) return true;
    return /未登录|登录.*失效|登录.*过期|authst|musickey|not\s*login/i.test(String(msg || ''));
  }

  async function reportTxPlayRecently(cred, revision, songId, songMid, reportSec) {
    if (!cred || !cred.musickey) {
      return { ok: false, unauthenticated: true, message: '未登录 QQ 音乐' };
    }
    const item = {
      id: String(songId),
      type: 2,
      lastTime: Math.max(1, Math.floor(Number(reportSec) || (Date.now() / 1000))),
      listenCnt: 1
    };
    if (songMid && !/^\d+$/.test(songMid)) {
      item.auxillaryID = String(songMid);
    }
    const param = { data: [item] };

    // 1. Primary: signed authenticated musicu.fcg RPC (same channel as PlaylistDetailWrite).
    let primaryErr = '';
    try {
      const data = await signedAuthedModule(
        cred,
        'music.musicasset.PlayRecentlyWrite',
        'ReportPlayRecentlyInfo',
        param
      );
      const ret = Number(data && data.ret != null ? data.ret : 0);
      if (ret === 0) return { ok: true };
      primaryErr = 'ReportPlayRecentlyInfo ret=' + ret;
      if (isTxAuthErrorCode(ret, data && data.msg)) {
        await markTxCredExpiredForReport(cred, revision, 'QQ 音乐最近播放上报返回登录态失效（ret=' + ret + '）');
        return { ok: false, cookieExpired: true, message: 'QQ 音乐登录态已失效，播放记录无法同步至最近播放，请重新登录' };
      }
    } catch (e) {
      primaryErr = String((e && e.message) || e || '');
      if ((e && e.kind === 'auth') || isTxAuthErrorCode(e && e.code, primaryErr)) {
        await markTxCredExpiredForReport(cred, revision, 'QQ 音乐最近播放上报返回登录态失效');
        return { ok: false, cookieExpired: true, message: 'QQ 音乐登录态已失效，播放记录无法同步至最近播放，请重新登录' };
      }
    }

    // 2. Fallback: Android mobile QIMEI musicu.fcg RPC (ct=11, cv=14090008).
    try {
      const rpc = await qimeiRpc(
        cred,
        'music.musicasset.PlayRecentlyWrite',
        'ReportPlayRecentlyInfo',
        param
      );
      const ret = Number(rpc && rpc.data && rpc.data.ret != null ? rpc.data.ret : 0);
      if (rpc && rpc.code === 0 && ret === 0) return { ok: true };
      const errCode = (rpc && rpc.code !== 0) ? rpc.code : ret;
      if (isTxAuthErrorCode(errCode, rpc && rpc.data && rpc.data.msg)) {
        await markTxCredExpiredForReport(cred, revision, 'QQ 音乐最近播放上报返回登录态失效（' + errCode + '）');
        return { ok: false, cookieExpired: true, message: 'QQ 音乐登录态已失效，播放记录无法同步至最近播放，请重新登录' };
      }
      return { ok: false, message: 'QQ 音乐最近播放上报失败（code=' + errCode + '）' };
    } catch (e) {
      return { ok: false, message: primaryErr || ('QQ 音乐最近播放上报失败：' + String((e && e.message) || e)) };
    }
  }

  let txGuidMemo = null;
  async function getOrCreateTxReportGuid() {
    if (txGuidMemo && txGuidMemo.length >= 16) return txGuidMemo;
    try {
      const saved = host.storage && host.storage.kvGet ? String((await host.storage.kvGet(TX_GUID_KV_KEY)) || '').trim() : '';
      if (saved && saved.length >= 16) {
        txGuidMemo = saved;
        return saved;
      }
    } catch (_) {}
    let guid = '';
    try {
      guid = host.utils.buffer.bufToString(host.utils.crypto.randomBytes(16), 'hex');
    } catch (_) {
      guid = String(Date.now()) + String(Math.floor(Math.random() * 1e9));
    }
    txGuidMemo = guid;
    try {
      if (host.storage && host.storage.kvSet) host.storage.kvSet(TX_GUID_KV_KEY, guid);
    } catch (_) {}
    return guid;
  }

  function extractTxReportUin(cred) {
    if (!cred) return '0';
    const candidates = [
      cred.uin,
      cred.musicid,
      cred.cookies && cred.cookies.uin,
      cred.cookies && cred.cookies.p_uin,
      cred.cookies && cred.cookies.wxuin
    ];
    for (const raw of candidates) {
      const s = String(raw || '').trim().replace(/^o/i, '').replace(/\D+/g, '');
      if (s && s.length < 14) return s;
    }
    return '0';
  }

  async function resolveTxNumericSongId(track) {
    const extra = (track && track.pluginExtra) || {};
    const direct = String(extra.songId || extra.song_id || '').trim();
    if (/^\d+$/.test(direct)) return direct;
    const mid = String(extra.songmid || (track && track.id) || '').replace(/^tx:/i, '').trim();
    if (/^\d+$/.test(mid)) return mid;
    if (!mid) return '';
    if (txSongIdCache[mid]) return txSongIdCache[mid];
    try {
      const data = await signedRequest({
        comm: { ct: 24, cv: 0 },
        detail: {
          module: 'music.pf_song_detail_svr',
          method: 'get_song_detail_yqq',
          param: { song_mid: mid, song_type: 0 }
        }
      });
      const id = String((data && data.detail && data.detail.data && data.detail.data.track_info && data.detail.data.track_info.id) || '').trim();
      if (/^\d+$/.test(id)) {
        txSongIdCache[mid] = id;
        return id;
      }
    } catch (_) {}
    return '';
  }

  async function checkTxCookieExpiryForScrobble(cred) {
    if (!cred) return { expired: false };
    if (cred.status === 'expired') {
      return { expired: true, message: 'QQ 音乐登录态已失效，播放记录无法绑定到个人账号，请重新登录' };
    }
    const now = Date.now();
    const expiredAtSec = Number(cred.expired_at || 0);
    const pastExpiry = expiredAtSec > 0 && expiredAtSec < nowSec();
    const lastVerifiedMs = Number(cred.lastVerifiedAt || 0) * 1000;
    const stale = pastExpiry || (now - lastTxScrobbleAuthCheckAt > 30 * 60 * 1000 &&
      (lastVerifiedMs === 0 || now - lastVerifiedMs > 30 * 60 * 1000));
    if (!stale) return { expired: false };
    lastTxScrobbleAuthCheckAt = now;
    try {
      const health = await accountApi.checkHealth();
      if (health && (health.outcome === 'needsLogin' || (health.summary && health.summary.status === 'expired'))) {
        return { expired: true, message: 'QQ 音乐 Cookie / 登录态已失效，播放记录无法绑定到个人账号，请重新登录' };
      }
    } catch (_) {}
    return { expired: false };
  }

  globalThis.sollinPlugin = {
    account: accountApi,

    async onScrobble(args) {
      if (!args || !args.track) return null;
      const event = args.event ? String(args.event).toLowerCase() : '';
      if (event === 'progress') return { ok: true, skipped: true };

      const { cred, revision } = await loadAccountWithRev();
      const expiry = await checkTxCookieExpiryForScrobble(cred);
      if (expiry.expired) {
        return { ok: false, cookieExpired: true, message: expiry.message };
      }

      const songId = await resolveTxNumericSongId(args.track);
      if (!songId) return { ok: true, skipped: true };
      const extra = (args.track && args.track.pluginExtra) || {};
      const songMid = String(extra.songmid || (args.track && args.track.id) || '').replace(/^tx:/i, '').trim();

      const uin = extractTxReportUin(cred);
      const guid = await getOrCreateTxReportGuid();
      const nowEpochSec = Math.floor(Date.now() / 1000);
      const hasAccount = Boolean(cred && cred.musickey);

      try {
        if (event === 'start' || (!event && args.submission === false)) {
          const startedAtSec = Math.floor((Number(args.startedAtMs || Date.now())) / 1000);
          txPlayStartBySong[songId] = startedAtSec;
          let recentRes = null;
          if (hasAccount) {
            recentRes = await reportTxPlayRecently(cred, revision, songId, songMid, startedAtSec);
            if (recentRes && recentRes.cookieExpired) {
              return { ok: false, cookieExpired: true, message: recentRes.message };
            }
            if (recentRes && recentRes.ok) {
              txRecentReportedAt[songId] = Date.now();
            }
          }
          const traceId = String(Date.now()) + String(100000000 + Math.floor(Math.random() * 900000000));
          const sdkPayload = {
            common: {
              _appid: 'qqmusic',
              _uid: uin,
              _platform: 11,
              _account_source: '0',
              _channelid: '',
              _os: 'pc',
              _app: 'pc',
              _opertime: nowEpochSec,
              _network_type: ''
            },
            items: [{
              cmd: '25',
              int1: 3,
              str1: '',
              int2: Number(songId),
              str2: 'PC',
              int3: 0,
              str3: 'other',
              int4: 0,
              str5: '',
              str6: traceId,
              str7: '',
              str8: '',
              str9: '',
              str10: ''
            }]
          };
          const resp = await host.net.request({
            url: TX_SDK_REPORT_URL,
            method: 'POST',
            timeoutMs: 10000,
            headers: {
              'User-Agent': TX_REPORT_UA,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(sdkPayload)
          }).catch(() => null);
          const sdkOk = Boolean(resp && resp.statusCode >= 200 && resp.statusCode < 400);
          if (hasAccount) {
            return {
              ok: Boolean((recentRes && recentRes.ok) || sdkOk),
              ...(recentRes && !recentRes.ok && recentRes.message ? { message: recentRes.message } : {})
            };
          }
          return { ok: sdkOk };
        }

        const reason = String(args.reason || '').toLowerCase();
        const playedMs = Math.max(0, Number(args.playedMs || 0));
        if (event === 'end' && reason === 'pause' && playedMs < 5000) {
          return { ok: true, skipped: true };
        }
        const playSeconds = Math.max(0, Math.floor((playedMs || Number(args.durationMs || args.track.durationMs || 0)) / 1000));
        const startedAtSec = args.startedAtMs
          ? Math.floor(Number(args.startedAtMs) / 1000)
          : (txPlayStartBySong[songId] || Math.max(0, nowEpochSec - playSeconds));

        let recentRes = null;
        if (hasAccount) {
          const explicitBackfillTs = args.timestampMs != null && Number(args.timestampMs) > 0;
          const recentlySynced = !explicitBackfillTs && (Date.now() - (txRecentReportedAt[songId] || 0) < 30000);
          if (recentlySynced) {
            recentRes = { ok: true };
          } else {
            const reportSec = explicitBackfillTs ? Math.floor(Number(args.timestampMs) / 1000) : nowEpochSec;
            recentRes = await reportTxPlayRecently(cred, revision, songId, songMid, reportSec);
            if (recentRes && recentRes.cookieExpired) {
              return { ok: false, cookieExpired: true, message: recentRes.message };
            }
            if (recentRes && recentRes.ok) {
              txRecentReportedAt[songId] = Date.now();
            }
          }
        }

        const reportUrl = TX_WEB_REPORT_URL +
          '?Count=1' +
          '&Fqq=' + encodeURIComponent(uin) +
          '&Fguid=' + encodeURIComponent(guid) +
          '&Ffromtag1=10050' +
          '&Ffromtag2=' + encodeURIComponent(songId) +
          '&Fsong_id=' + encodeURIComponent(songId) +
          '&Fplay_time=' + encodeURIComponent(String(playSeconds)) +
          '&Fstart_time=' + encodeURIComponent(String(startedAtSec)) +
          '&Ftype=3&Fversion=1&Fid1=0';
        const resp = await host.net.request({
          url: reportUrl,
          method: 'GET',
          timeoutMs: 10000,
          headers: { 'User-Agent': TX_REPORT_UA }
        }).catch(() => null);
        const webOk = Boolean(resp && resp.statusCode >= 200 && resp.statusCode < 400);
        if (hasAccount) {
          if (recentRes && recentRes.ok) return { ok: true };
          return { ok: false, message: (recentRes && recentRes.message) || 'QQ 音乐最近播放上报失败' };
        }
        return { ok: webOk };
      } catch (e) {
        return { ok: false, message: 'QQ 音乐播放上报失败：' + String((e && e.message) || e) };
      }
    },

    async onToggleFavorite(args) {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred) return null;
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: 'QQ 音乐登录态已失效，无法同步收藏，请重新登录' };
      }
      const track = args && args.track;
      const songIdStr = (track && track.pluginExtra && track.pluginExtra.songId) || '';
      const songMid = (track && track.pluginExtra && track.pluginExtra.songmid) ||
        String((track && track.id) || '').replace(/^tx:/, '');
      let numericId = toInt(songIdStr);
      if (!numericId && songMid) {
        try {
          const detail = await qqProtocolCall(
            cred,
            'music.pf_song_detail_svr',
            'get_song_detail_yqq',
            { song_type: 0, song_mid: songMid },
            false
          );
          numericId = toInt(detail && detail.track_info && detail.track_info.id);
        } catch (e) {
          if (e && e.kind === 'auth') {
            const next = Object.assign({}, cred, { status: 'expired', failReason: e.message || 'QQ 音乐登录已失效' });
            try {
              if (revision) await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
              else await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(next));
            } catch (_) {}
            return { ok: false, cookieExpired: true, message: 'QQ 音乐登录态已失效，无法同步收藏，请重新登录' };
          }
        }
      }
      if (!numericId) return { ok: false, message: '缺少 QQ 音乐数字歌曲 ID' };
      try {
        const mine = await fetchMineData(false);
        if (!mine || !mine.favorite) return { ok: false, message: '未能获取 QQ 音乐「我喜欢」歌单' };
        await signedAuthedModule(
          cred,
          'music.musicasset.PlaylistDetailWrite',
          (args && args.isFavorite) ? 'AddSonglist' : 'DelSonglist',
          {
            dirId: mine.favorite.dirId || 201,
            tid: mine.favorite.tid,
            bFmtUtf8: true,
            v_songInfo: [{ songId: numericId, songType: 0 }]
          }
        );
        cachedLikedTracks = null;
        return { ok: true };
      } catch (e) {
        if (e && e.kind === 'auth') {
          const next = Object.assign({}, cred, { status: 'expired', failReason: e.message || 'QQ 音乐登录已失效' });
          try {
            if (revision) await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
            else await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(next));
          } catch (_) {}
          return { ok: false, cookieExpired: true, message: 'QQ 音乐登录态已失效，无法同步收藏，请重新登录' };
        }
        return { ok: false, message: 'QQ 音乐收藏同步失败：' + String((e && e.message) || e) };
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'artist' || searchType === 'singer') {
        const data = await txMobileSearch(q, page, limit, 1);
        const body = data.body || {};
        const meta = data.meta || {};
        const rawList = body.item_singer || body.singer || [];
        const artists = rawList.map(item => {
          let mid = String(item.mid || item.singerMID || '');
          if (!mid && item.singerPic) {
            const m = String(item.singerPic).match(/M000([A-Za-z0-9]+)/);
            if (m) mid = m[1];
          }
          if (!mid) mid = String(item.id || item.singerID || '');
          const rawPic = item.singerPic || (mid ? ('https://y.gtimg.cn/music/photo_new/T001R500x500M000' + mid + '.jpg') : '');
          const coverUrl = normalizeCover(
            String(rawPic).replace(/R\d+x\d+M000/, 'R500x500M000').replace(/_\d+\.jpg$/, '_1.jpg')
          );
          const name = stripEm(item.name || item.singer_name || item.singerName || '未知歌手');
          return {
            id: mid,
            sourceId: 'tx',
            name,
            coverUrl,
            songCount: Number(item.songNum || item.song_num || 0) || null,
            albumCount: Number(item.albumNum || item.album_size || 0) || null,
            actionId: 'openArtist',
            actionPayload: { artistMid: mid, artistId: mid, name, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(meta.estimate_sum || meta.sum || 0) || null;
        const hasMore = total ? (page * limit < total && artists.length > 0) : artists.length >= limit;
        return { artists, total, hasMore };
      }

      if (searchType === 'album') {
        const data = await txMobileSearch(q, page, limit, 2);
        const body = data.body || {};
        const meta = data.meta || {};
        const rawList = body.item_album || body.album || [];
        const albums = rawList.map(item => {
          const mid = String(item.mid || item.albummid || item.albumMID || '');
          const name = stripEm(item.name || item.albumName || '未知专辑');
          const artistName = (Array.isArray(item.singer_list) && item.singer_list.length)
            ? item.singer_list.map(s => stripEm(s.name)).filter(Boolean).join('、')
            : stripEm(item.singerName || '');
          const coverUrl = normalizeCover(
            item.pic || (mid ? ('https://y.gtimg.cn/music/photo_new/T002R800x800M000' + mid + '.jpg') : '')
          );
          return {
            id: mid || String(item.id || ''),
            sourceId: 'tx',
            name,
            artist: artistName,
            artistId: (item.singer_list && item.singer_list[0] && String(item.singer_list[0].mid || item.singer_list[0].id || '')) || null,
            coverUrl,
            songCount: Number(item.song_num || item.songNum || item.total_num || item.totalNum || item.num || 0) || null,
            publishTime: item.time_public ? String(item.time_public) : null,
            actionId: 'openAlbum',
            actionPayload: { albumMid: mid, albumId: mid, name, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(meta.estimate_sum || meta.sum || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : albums.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'playlist' || searchType === 'songlist') {
        try {
          const resp = await host.net.request({
            url: 'https://c.y.qq.com/soso/fcgi-bin/client_music_search_songlist?page_no=' + (page - 1) +
              '&num_per_page=' + limit + '&format=json&query=' + encodeURIComponent(q) +
              '&remoteplace=txt.yqq.playlist&inCharset=utf8&outCharset=utf-8',
            method: 'GET',
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; WOW64; Trident/5.0)',
              Referer: 'https://y.qq.com/portal/search.html'
            }
          });
          const body = resp.body || {};
          const rawList = (body.data && Array.isArray(body.data.list)) ? body.data.list : [];
          if (rawList.length) {
            const playlists = rawList.map(item => {
              const id = String(item.dissid || '');
              const name = stripEm(item.dissname || '未知歌单');
              const coverUrl = normalizeCover(item.imgurl || '');
              return {
                id,
                sourceId: 'tx',
                name,
                author: stripEm((item.creator && item.creator.name) || ''),
                coverUrl,
                playCount: item.listennum ? formatPlayCount(item.listennum) : null,
                trackCount: Number(item.song_count || 0) || null,
                description: item.introduction ? stripEm(item.introduction).replace(/<br\s*\/?>/gi, '\n') : null,
                actionId: 'openPlaylist',
                actionPayload: { playlistId: id, name, coverUrl }
              };
            }).filter(p => p.id);
            const total = Number((body.data && body.data.sum) || 0) || null;
            const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
            return { playlists, total, hasMore };
          }
        } catch (_) {}

        const data = await txMobileSearch(q, page, limit, 3);
        const rawList = (data.body && (data.body.item_songlist || data.body.songlist)) || [];
        const playlists = rawList.map(item => {
          const id = String(item.dissid || item.tid || '');
          const name = stripEm(item.dissname || item.title || '未知歌单');
          const coverUrl = normalizeCover(item.imgurl || item.cover || '');
          return {
            id,
            sourceId: 'tx',
            name,
            author: stripEm((item.creator && item.creator.name) || item.nickname || ''),
            coverUrl,
            playCount: item.listennum ? formatPlayCount(item.listennum) : null,
            trackCount: Number(item.song_count || item.songnum || 0) || null,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: id, name, coverUrl }
          };
        }).filter(p => p.id);
        const total = Number((data.meta && (data.meta.estimate_sum || data.meta.sum)) || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        const data = await txMobileSearch(q, page, limit, 4);
        const body = data.body || {};
        const meta = data.meta || {};
        const rawList = body.item_mv || body.mv || [];
        const mvs = rawList.map(item => {
          const vid = String(item.vid || item.mv_id || item.id || '');
          const coverUrl = normalizeCover(item.pic || item.picurl || item.cover_pic || item.cover || '');
          const singers = Array.isArray(item.singer) ? item.singer
            : (Array.isArray(item.singers) ? item.singers
              : (Array.isArray(item.singer_list) ? item.singer_list : []));
          const artist = singers.length
            ? singers.map(s => stripEm(s.name || s.singerName)).filter(Boolean).join('、')
            : stripEm(item.singername || item.singer_name || '');
          const title = stripEm(item.name || item.title || item.mv_name || item.mvname || '未知 MV');
          return {
            id: vid,
            sourceId: 'tx',
            title,
            artist,
            coverUrl,
            duration: item.duration || item.interval || null,
            playCount: (item.playcnt || item.play_count) ? formatPlayCount(item.playcnt || item.play_count) : null,
            videoId: vid,
            actionId: 'resolveMv',
            actionPayload: { vid, mvId: vid, title, artist, coverUrl }
          };
        }).filter(m => m.id);
        const total = Number(meta.estimate_sum || body.mv_num || 0) || null;
        const hasMore = total ? (page * limit < total && mvs.length > 0) : mvs.length >= limit;
        return { mvs, total, hasMore };
      }

      const searchId = host.utils.crypto.md5(q + Date.now()).toUpperCase() + '00001';
      const body = await signedRequest({
        comm: {
          ct: '19',
          cv: '2151',
          tmeAppID: 'qqmusic',
          uin: '0'
        },
        'music.search.SearchCgiService': {
          module: 'music.search.SearchCgiService',
          method: 'DoSearchForQQMusicDesktop',
          param: {
            grp: 1,
            num_per_page: limit,
            page_num: page,
            query: q,
            remoteplace: 'txt.newclient.top',
            search_type: 0,
            searchid: searchId
          }
        }
      });
      const req = body && (body['music.search.SearchCgiService'] || body.req);
      const rawList = (req && req.data && req.data.body && req.data.body.song && req.data.body.song.list) || [];
      const totalCount = Number((req && req.data && req.data.meta && (req.data.meta.sum || req.data.meta.estimate_sum)) || 0) || null;
      const tracks = rawList.filter(i => i && i.file && i.file.media_mid).map(mapSong);
      const hasMore = totalCount ? (page * limit < totalCount && rawList.length > 0) : rawList.length >= limit;
      return { tracks, total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const body = await signedRequest({
          comm: txMobileComm(),
          req: {
            module: 'music.musicsearch.HotkeyService',
            method: 'GetHotkeyForQQMusicMobile',
            param: { search_id: String(Date.now()) }
          }
        });
        const list = (body && body.req && body.req.data && Array.isArray(body.req.data.vec_hotkey))
          ? body.req.data.vec_hotkey
          : [];
        const words = list.map(item => {
          const kw = stripEm(item.query || item.title || '').trim();
          const hotType = Number(item.hot_type || 0);
          const badge = hotType === 1 ? '热' : (hotType === 2 ? '新' : null);
          return {
            keyword: kw,
            subtitle: item.description ? stripEm(item.description) : null,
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
      try {
        const resp = await host.net.request({
          url: 'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?is_xml=0&key=' +
            encodeURIComponent(q) +
            '&g_tk=5381&loginUin=0&hostUin=0&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0',
          method: 'GET',
          headers: { Referer: 'https://y.qq.com/' }
        });
        const data = (resp.body && resp.body.data) || {};
        const tips = [];
        const seen = {};
        const pushTip = (val) => {
          const s = stripEm(val).trim();
          const k = s.toLowerCase();
          if (s && !seen[k]) {
            seen[k] = true;
            tips.push(s);
          }
        };
        const singers = (data.singer && Array.isArray(data.singer.itemlist)) ? data.singer.itemlist : [];
        const songs = (data.song && Array.isArray(data.song.itemlist)) ? data.song.itemlist : [];
        const albums = (data.album && Array.isArray(data.album.itemlist)) ? data.album.itemlist : [];
        for (const ar of singers) pushTip(ar && ar.name);
        for (const s of songs) {
          if (s && s.name) pushTip(s.singer ? (s.name + ' ' + s.singer) : s.name);
        }
        for (const al of albums) pushTip(al && al.name);
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sections = [];
      const { cred } = await loadAccountWithRev();
      if (cred && cred.musickey) {
        const [dailySongs, homeFeed, recPlaylists] = await Promise.all([
          fetchDailyTracks(false).catch(() => []),
          fetchHomeFeedPlaylists(false).catch(() => []),
          fetchRecommendPlaylists(false).catch(() => [])
        ]);
        sections.push({
          id: 'tx.radios',
          type: 'grouped_cards',
          title: 'QQ 音乐 · 猜你喜欢与每日精选',
          items: [
            {
              id: 'tx_home_guess',
              title: 'QQ 音乐 · 猜你喜欢',
              subtitle: '点击即放，放完自动加载下一批',
              coverUrl: (dailySongs[0] && dailySongs[0].coverUrl) || normalizeCover(cred.avatarUrl) || null,
              actionId: 'startGuessRadio',
              payload: {},
              presentation: { badges: [{ text: '点击即放' }], trailingValue: 'play' }
            },
            {
              id: 'tx_home_radar',
              title: 'QQ 音乐 · 雷达推荐',
              subtitle: '按听歌偏好发掘更多好歌',
              coverUrl: (dailySongs[1] && dailySongs[1].coverUrl) || (dailySongs[0] && dailySongs[0].coverUrl) || null,
              actionId: 'openRadarSongs',
              payload: { page: 1 },
              presentation: { badges: [{ text: '雷达推荐' }] }
            }
          ]
        });
        if (dailySongs.length) {
          sections.push({
            id: 'tx.daily',
            type: 'horizontal_shelf',
            title: 'QQ 音乐 · 每日推荐',
            items: dailySongs.slice(0, 12).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playDailyTrack',
              payload: { index: i },
              presentation: { badges: [{ text: 'TX 日推' }] }
            }))
          });
        }
        const mergedPlaylists = [];
        const seenPl = new Set();
        for (const pl of homeFeed.concat(recPlaylists)) {
          if (!pl || !pl.id || seenPl.has(pl.id)) continue;
          seenPl.add(pl.id);
          mergedPlaylists.push(pl);
        }
        if (mergedPlaylists.length) {
          sections.push({
            id: 'tx.recommend_playlists',
            type: 'horizontal_shelf',
            title: 'QQ 音乐 · 为你推荐歌单',
            items: mergedPlaylists.slice(0, 12).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
              presentation: { badges: [{ text: 'TX 推荐' }] }
            }))
          });
        }
        return sections;
      }

      try {
        const sq = await fetchSongListSquare('-1', '', 1);
        if (sq.list && sq.list.length) {
          sections.push({
            id: 'tx.songlist',
            type: 'horizontal_shelf',
            title: 'QQ 音乐 · 歌单精选',
            items: sq.list.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'square' },
              presentation: { badges: [{ text: 'TX 歌单' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const tracks = await fetchBoardTracks(26);
        if (tracks.length) {
          sections.push({
            id: 'tx.toplist',
            type: 'horizontal_shelf',
            title: 'QQ 音乐 · 热歌榜',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { topId: 26, index: i },
              presentation: { badges: [{ text: 'TX' }] }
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
      if (args && args.filterChipId && BOARDS.some(b => String(b.id) === String(args.filterChipId))) {
        const topId = Number(args.filterChipId);
        try {
          const tracks = await fetchBoardTracks(topId);
          return buildBoardPage(topId, tracks);
        } catch (_) {
          return buildBoardPage(topId, []);
        }
      }
      const { cred } = await loadAccountWithRev();
      if (cred && cred.musickey && (!args || !args.filterChipId)) {
        try {
          return await buildRecommendPage(false);
        } catch (_) {}
      }
      try {
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(squareState.sortId, squareState.tagId, squareState.page),
          fetchTags()
        ]);
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.tagName, squareState.page, squareData, tagData);
      } catch (_) {
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.tagName, squareState.page, { list: [], hasMore: false }, null);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const songmid = String(extra.songmid || (track && track.id) || '').replace(/^tx:/, '').trim();
      if (!songmid) return null;

      // QQ Music custom Triple-DES + zlib QRC verbatim lyric decoder
      const QRC_KEY = '!@#)(*$%123ZXC!@!@#)(NHL';
      const DES_SBOX = [
        [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
        [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,15,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
        [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
        [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,10,13,8,9,4,5,11,12,7,2,14],
        [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
        [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
        [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
        [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
      ];
      const KEY_ROUND_SHIFT = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
      const KEY_PERM_C = [56,48,40,32,24,16,8,0,57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35];
      const KEY_PERM_D = [62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,60,52,44,36,28,20,12,4,27,19,11,3];
      const KEY_COMP = [13,16,10,23,0,4,2,27,14,5,20,9,22,18,11,3,25,7,15,6,26,19,12,1,40,51,30,36,46,54,29,39,50,44,32,47,43,48,38,55,33,52,45,41,49,35,28,31];
      const IP_S0 = [57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
      const IP_S1 = [56,48,40,32,24,16,8,0,58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6];
      const P_PERM = [15,6,19,20,28,11,27,16,0,14,22,25,4,17,30,9,1,7,23,13,31,26,2,8,18,12,29,5,21,10,3,24];
      const FP_ROW = [
        [3, 7], [2, 6], [1, 5], [0, 4], [7, 3], [6, 2], [5, 1], [4, 0]
      ];

      function bitnum(bytes, bitIdx, shift) {
        const byteIdx = Math.floor(bitIdx / 32) * 4 + 3 - Math.floor((bitIdx % 32) / 8);
        if (byteIdx < 0 || byteIdx >= bytes.length) return 0;
        return (((bytes[byteIdx] >>> (7 - (bitIdx % 8))) & 1) << shift) >>> 0;
      }
      function bitnumIntr(val, bitIdx, shift) {
        return (((val >>> (31 - bitIdx)) & 1) << shift) >>> 0;
      }
      function bitnumIntl(val, bitIdx, shift) {
        return ((((val << bitIdx) & 0x80000000) >>> 0) >>> shift) >>> 0;
      }
      function sboxBit(v) {
        return (v & 32) | ((v & 31) >>> 1) | ((v & 1) << 4);
      }
      function desKeySchedule(key8, isDecrypt) {
        const schedule = [];
        for (let i = 0; i < 16; i++) schedule.push([0, 0, 0, 0, 0, 0]);
        let c = 0;
        let d = 0;
        for (let i = 0; i < 28; i++) c = (c | bitnum(key8, KEY_PERM_C[i], 31 - i)) >>> 0;
        for (let i = 0; i < 28; i++) d = (d | bitnum(key8, KEY_PERM_D[i], 31 - i)) >>> 0;
        for (let i = 0; i < 16; i++) {
          const sh = KEY_ROUND_SHIFT[i];
          c = (((c << sh) | (c >>> (28 - sh))) & 0xfffffff0) >>> 0;
          d = (((d << sh) | (d >>> (28 - sh))) & 0xfffffff0) >>> 0;
          const target = isDecrypt ? 15 - i : i;
          for (let j = 0; j < 24; j++) {
            schedule[target][j >> 3] |= bitnumIntr(c, KEY_COMP[j], 7 - (j & 7));
          }
          for (let j = 24; j < 48; j++) {
            schedule[target][j >> 3] |= bitnumIntr(d, KEY_COMP[j] - 27, 7 - (j & 7));
          }
        }
        return schedule;
      }
      function desF(state, rk) {
        const s = state >>> 0;
        const t1 = (
          bitnumIntl(s, 31, 0) | ((s & 0xf0000000) >>> 1) |
          bitnumIntl(s, 4, 5) | bitnumIntl(s, 3, 6) | ((s & 0x0f000000) >>> 3) |
          bitnumIntl(s, 8, 11) | bitnumIntl(s, 7, 12) | ((s & 0x00f00000) >>> 5) |
          bitnumIntl(s, 12, 17) | bitnumIntl(s, 11, 18) | ((s & 0x000f0000) >>> 7) |
          bitnumIntl(s, 16, 23)
        ) >>> 0;
        const t2 = (
          bitnumIntl(s, 15, 0) | ((s & 0x0000f000) << 15) |
          bitnumIntl(s, 20, 5) | bitnumIntl(s, 19, 6) | ((s & 0x00000f00) << 13) |
          bitnumIntl(s, 24, 11) | bitnumIntl(s, 23, 12) | ((s & 0x000000f0) << 11) |
          bitnumIntl(s, 28, 17) | bitnumIntl(s, 27, 18) | ((s & 0x0000000f) << 9) |
          bitnumIntl(s, 0, 23)
        ) >>> 0;
        const e0 = ((t1 >>> 24) & 0xff) ^ rk[0];
        const e1 = ((t1 >>> 16) & 0xff) ^ rk[1];
        const e2 = ((t1 >>> 8) & 0xff) ^ rk[2];
        const e3 = ((t2 >>> 24) & 0xff) ^ rk[3];
        const e4 = ((t2 >>> 16) & 0xff) ^ rk[4];
        const e5 = ((t2 >>> 8) & 0xff) ^ rk[5];
        const res = (
          (DES_SBOX[0][sboxBit(e0 >>> 2)] << 28) |
          (DES_SBOX[1][sboxBit(((e0 & 0x03) << 4) | (e1 >>> 4))] << 24) |
          (DES_SBOX[2][sboxBit(((e1 & 0x0f) << 2) | (e2 >>> 6))] << 20) |
          (DES_SBOX[3][sboxBit(e2 & 0x3f)] << 16) |
          (DES_SBOX[4][sboxBit(e3 >>> 2)] << 12) |
          (DES_SBOX[5][sboxBit(((e3 & 0x03) << 4) | (e4 >>> 4))] << 8) |
          (DES_SBOX[6][sboxBit(((e4 & 0x0f) << 2) | (e5 >>> 6))] << 4) |
          DES_SBOX[7][sboxBit(e5 & 0x3f)]
        ) >>> 0;
        let out = 0;
        for (let i = 0; i < 32; i++) out = (out | bitnumIntl(res, P_PERM[i], i)) >>> 0;
        return out;
      }
      function desCryptBlock(blk, schedule) {
        let s0 = 0;
        let s1 = 0;
        for (let i = 0; i < 32; i++) {
          s0 = (s0 | bitnum(blk, IP_S0[i], 31 - i)) >>> 0;
          s1 = (s1 | bitnum(blk, IP_S1[i], 31 - i)) >>> 0;
        }
        for (let r = 0; r < 15; r++) {
          const prev = s1;
          s1 = (desF(s1, schedule[r]) ^ s0) >>> 0;
          s0 = prev;
        }
        s0 = (desF(s1, schedule[15]) ^ s0) >>> 0;
        const out = new Uint8Array(8);
        for (let i = 0; i < 8; i++) {
          const dst = FP_ROW[i][0];
          const base = FP_ROW[i][1];
          out[dst] = (
            bitnumIntr(s1, base, 7) | bitnumIntr(s0, base, 6) |
            bitnumIntr(s1, base + 8, 5) | bitnumIntr(s0, base + 8, 4) |
            bitnumIntr(s1, base + 16, 3) | bitnumIntr(s0, base + 16, 2) |
            bitnumIntr(s1, base + 24, 1) | bitnumIntr(s0, base + 24, 0)
          ) & 0xff;
        }
        return out;
      }
      async function decryptQrcHex(rawHex) {
        try {
          const hex = String(rawHex || '').replace(/[^0-9A-Fa-f]/g, '');
          if (!hex || (hex.length & 1) || (hex.length / 2) % 8 !== 0) return '';
          const enc = new Uint8Array(hex.length / 2);
          for (let i = 0; i < enc.length; i++) {
            enc[i] = parseInt(hex.substr(i * 2, 2), 16);
          }
          const keyBytes = host.utils.buffer.from(QRC_KEY, 'utf8');
          const schedules = [
            desKeySchedule(keyBytes.subarray(16, 24), true),
            desKeySchedule(keyBytes.subarray(8, 16), false),
            desKeySchedule(keyBytes.subarray(0, 8), true)
          ];
          const dec = new Uint8Array(enc.length);
          for (let off = 0; off + 8 <= enc.length; off += 8) {
            let blk = enc.subarray(off, off + 8);
            blk = desCryptBlock(blk, schedules[0]);
            blk = desCryptBlock(blk, schedules[1]);
            blk = desCryptBlock(blk, schedules[2]);
            dec.set(blk, off);
          }
          const inflated = await host.utils.zlib.inflate(dec);
          return host.utils.buffer.bufToString(inflated, 'utf8');
        } catch (_) {
          return '';
        }
      }
      function extractQrcContent(text) {
        const m = /<Lyric_1\s+LyricType="1"\s+LyricContent="([\s\S]*?)"\s*\/>/.exec(String(text || ''));
        if (!m) return String(text || '');
        return m[1]
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&#10;/g, '\n')
          .replace(/&#xA;/gi, '\n');
      }
      function formatLrcTime(ms) {
        const safe = Math.max(0, Math.round(Number(ms) || 0));
        const m = String(Math.floor(safe / 60000)).padStart(2, '0');
        const s = String(Math.floor((safe % 60000) / 1000)).padStart(2, '0');
        const rem = String(safe % 1000).padStart(3, '0');
        return m + ':' + s + '.' + rem;
      }
      function qrcToLrc(qrcText, wordSep) {
        const content = extractQrcContent(qrcText);
        const lines = content.replace(/\r/g, '').split('\n');
        const out = [];
        const sep = wordSep || '';
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line || /^\[\w+:[^\]]*\]$/.test(line)) continue;
          const lm = /^\[(\d+),(\d+)\](.*)$/.exec(line);
          if (!lm) continue;
          const startMs = parseInt(lm[1], 10) || 0;
          const body = lm[3] || '';
          const words = [];
          const wr = /(.*?)\((\d+),(\d+)\)/g;
          let wm;
          while ((wm = wr.exec(body)) !== null) {
            if (wm[1]) words.push(wm[1]);
          }
          const txt = (words.length ? words.join(sep) : body.replace(/\(\d+,\d+\)/g, '')).trim();
          if (!txt) continue;
          out.push('[' + formatLrcTime(startMs) + ']' + txt);
        }
        return out.join('\n');
      }
      function qrcOrLrcToLrc(raw, wordSep) {
        const text = String(raw || '').trim();
        if (!text) return null;
        if (text.indexOf('<Lyric_1') !== -1 || /^\[\d+,\d+\]/m.test(text)) {
          const converted = qrcToLrc(text, wordSep).trim();
          return converted || null;
        }
        return text;
      }

      // 1. Primary path: GetPlayLyricInfo (QRC verbatim + translation + romanization)
      try {
        let numericId = parseInt(String(extra.songid || extra.songId || extra.id || ''), 10);
        if (!numericId || isNaN(numericId)) {
          if (/^\d+$/.test(songmid)) {
            numericId = parseInt(songmid, 10);
          } else {
            const detailResp = await host.net.request({
              url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
              method: 'POST',
              headers: {
                'User-Agent': 'okhttp/3.14.9',
                Referer: 'https://y.qq.com/',
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                comm: { uin: '0', format: 'json', ct: 24, cv: 0 },
                req_1: {
                  module: 'music.pf_song_detail_svr',
                  method: 'get_song_detail_yqq',
                  param: { song_mid: songmid, song_id: 0, song_type: 0 }
                }
              })
            });
            const req1 = detailResp.body && detailResp.body.req_1;
            const tid = req1 && req1.data && req1.data.track_info && req1.data.track_info.id;
            if (tid) numericId = parseInt(String(tid), 10);
          }
        }

        if (numericId > 0) {
          const qrcResp = await host.net.request({
            url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
            method: 'POST',
            headers: {
              'User-Agent': 'okhttp/3.14.9',
              Referer: 'https://y.qq.com/',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              comm: {
                ct: '11',
                cv: '1003006',
                v: '1003006',
                os_ver: '15',
                phonetype: '24122RKC7C',
                tmeAppID: 'qqmusiclight',
                nettype: 'NETWORK_WIFI'
              },
              req_0: {
                method: 'GetPlayLyricInfo',
                module: 'music.musichallSong.PlayLyricInfo',
                param: {
                  songID: numericId,
                  crypt: 1,
                  qrc: 1,
                  trans: 1,
                  roma: 1,
                  cv: 2111,
                  ct: 19,
                  lrc_t: 0,
                  qrc_t: 0,
                  roma_t: 0,
                  trans_t: 0,
                  type: -1,
                  interval: 0
                }
              }
            })
          });
          const req0 = qrcResp.body && qrcResp.body.req_0;
          const data = req0 && (req0.code === 0 || req0.code == null) ? req0.data : null;
          if (data) {
            const qrcRaw = data.lyric ? await decryptQrcHex(data.lyric) : '';
            const transRaw = data.trans ? await decryptQrcHex(data.trans) : '';
            const romaRaw = data.roma ? await decryptQrcHex(data.roma) : '';
            const qrcContent = extractQrcContent(qrcRaw).trim();
            const isVerbatimQrc = Boolean(qrcContent && /\(\d+,\d+\)/.test(qrcContent));
            const lrc = isVerbatimQrc ? qrcToLrc(qrcContent, '').trim() : qrcContent;
            const tlyric = qrcOrLrcToLrc(transRaw, '');
            const rlyric = qrcOrLrcToLrc(romaRaw, ' ');
            if (lrc || isVerbatimQrc) {
              return {
                lyric: lrc || qrcContent,
                ...(tlyric ? { tlyric } : {}),
                ...(rlyric ? { rlyric } : {}),
                ...(isVerbatimQrc ? { lxlyric: qrcContent } : {})
              };
            }
          }
        }
      } catch (_) {}

      // 2. Fallback: legacy fcg_query_lyric_new.fcg (line-synced LRC + translation)
      const resp = await host.net.request({
        url: 'https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=' + encodeURIComponent(songmid) + '&format=json&nobase64=0',
        method: 'GET',
        headers: { Referer: 'https://y.qq.com/' }
      });
      const body = resp.body || {};
      if (!body.lyric) return null;
      const lyric = host.utils.buffer.bufToString(host.utils.buffer.from(body.lyric, 'base64'), 'utf8');
      const tlyric = body.trans
        ? host.utils.buffer.bufToString(host.utils.buffer.from(body.trans, 'base64'), 'utf8')
        : null;
      return { lyric, tlyric };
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
        return startLoginFlow(payload.method || 'web');
      }
      if (actionId === 'completeWebLogin') {
        const res = await importAndVerifyQq(payload.cookie || '', { cookies: payload.cookies || null });
        if (!res.ok) return { toast: res.message || '未提取到有效 QQ 音乐登录凭证' };
        return { accountChanged: true, refreshView: true, toast: 'QQ 音乐网页登录成功' };
      }
      if (actionId === 'completeCookieLogin') {
        const res = await importAndVerifyQq(payload.credential || payload.cookie || '');
        if (!res.ok) return { toast: res.message || '凭证格式无效' };
        return { accountChanged: true, refreshView: true, toast: 'QQ 音乐登录凭证已保存' };
      }
      if (actionId === 'sendTxSmsCode') {
        const phone = String(payload.phone || '').trim();
        if (!/^1\d{10}$/.test(phone)) return { toast: '请输入 11 位有效手机号' };
        try {
          const rpc = await qimeiRpc(null, 'music.login.LoginServer', 'SendPhoneAuthCode', {
            tmeAppid: 'qqmusic',
            areaCode: '86',
            phoneNo: phone
          }, { tmeLoginMethod: 3 });
          if (rpc.code === 0) return { toast: '短信验证码已发送，请查收短信' };
          const secUrl = String((rpc.data && (rpc.data.securityURL || rpc.data.securityUrl)) || '').trim();
          if (rpc.code === 20276 && /^https:\/\/[^/]*(?:qq\.com|tencentmusic\.com)\//i.test(secUrl)) {
            return {
              webAuth: {
                sessionId: 'tx_sec_' + Date.now(),
                title: 'QQ 音乐安全验证',
                url: secUrl,
                userAgent: ANDROID_QIMEI_UA,
                desktopMode: false,
                captureDomains: ['https://y.qq.com/'],
                requiredCookies: [],
                completeActionId: 'completeTxSecurityCheck',
                helperText: '请完成滑块安全验证后点击右上角「完成登录」，再重新点击发送验证码'
              }
            };
          }
          return { toast: '发送短信失败（错误码 ' + rpc.code + '），可改用 QQ/微信扫码登录' };
        } catch (e) {
          return { toast: '发送短信异常：' + String(e) };
        }
      }
      if (actionId === 'completeTxSecurityCheck') {
        return { refreshView: true, toast: '安全验证完成，请再次点击「发送验证码」' };
      }
      if (actionId === 'submitTxSmsLogin') {
        const phone = String(payload.phone || '').trim();
        const code = String(payload.code || '').replace(/\s+/g, '');
        if (!/^1\d{10}$/.test(phone)) return { toast: '请输入 11 位有效手机号' };
        if (!code) return { toast: '请输入短信验证码' };
        try {
          const rpc = await qimeiRpc(null, 'music.login.LoginServer', 'Login', {
            phoneNo: phone,
            code,
            loginMode: 1
          }, { tmeLoginMethod: 3, tmeLoginType: 0 });
          if (rpc.code !== 0 || !rpc.data || !rpc.data.musickey) {
            return { toast: '短信登录失败（错误码 ' + rpc.code + '），请检查验证码' };
          }
          const merged = Object.assign({ loginType: 0 }, rpc.data);
          const res = await importAndVerifyQq(JSON.stringify(merged), { cookies: mergeDomainCookies({}, rpc.setCookies) });
          if (!res.ok) return { toast: res.message || '凭证校验失败' };
          return { accountChanged: true, refreshView: true, toast: 'QQ 音乐手机号登录成功' };
        } catch (e) {
          return { toast: '手机号登录异常：' + String(e) };
        }
      }
      if (actionId === 'openCollectedAlbums') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录 QQ 音乐账号' };
        const albums = await fetchCollectedAlbums(cred).catch(() => []);
        return {
          page: {
            id: 'tx_collected_albums',
            title: 'QQ 音乐 · 收藏专辑',
            subtitle: '共 ' + albums.length + ' 张收藏专辑',
            headerActions: [{ id: 'openMine', label: '返回我的', iconName: 'back' }],
            blocks: [
              albums.length
                ? {
                    id: 'tx_col_albums_grid',
                    type: 'dial_grid',
                    title: '收藏的专辑（' + albums.length + '）',
                    columns: 3,
                    items: albums.map(a => ({
                      id: 'alb_' + a.id,
                      title: a.name,
                      subtitle: a.artist,
                      coverUrl: a.coverUrl,
                      actionId: 'openAlbum',
                      payload: { albumMid: a.id, name: a.name, artist: a.artist, coverUrl: a.coverUrl }
                    }))
                  }
                : { id: 'tx_col_albums_empty', type: 'empty_state', title: '暂无收藏专辑', subtitle: '收藏专辑后会同步显示在此处' }
            ]
          }
        };
      }
      if (actionId === 'openFollowedArtists') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录 QQ 音乐账号' };
        const artists = await fetchFollowedArtists(cred).catch(() => []);
        return {
          page: {
            id: 'tx_followed_artists',
            title: 'QQ 音乐 · 关注歌手',
            subtitle: '共关注 ' + artists.length + ' 位歌手',
            headerActions: [{ id: 'openMine', label: '返回我的', iconName: 'back' }],
            blocks: [
              artists.length
                ? {
                    id: 'tx_fol_artists_grid',
                    type: 'dial_grid',
                    title: '关注的歌手（' + artists.length + '）',
                    columns: 3,
                    items: artists.map(ar => ({
                      id: 'art_' + ar.id,
                      title: ar.name,
                      subtitle: 'QQ 音乐歌手',
                      coverUrl: ar.coverUrl,
                      actionId: 'openArtist',
                      payload: { artistMid: ar.id, name: ar.name, coverUrl: ar.coverUrl },
                      presentation: { coverShape: 'circle' }
                    }))
                  }
                : { id: 'tx_fol_artists_empty', type: 'empty_state', title: '暂无关注歌手', subtitle: '关注歌手后会同步显示在此处' }
            ]
          }
        };
      }
      if (actionId === 'openWeiyunCloud') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录 QQ 音乐账号' };
        const tracks = await fetchWeiyunCloudTracks(cred).catch(() => []);
        cachedTxExtras.weiyun = tracks;
        return {
          page: buildTrackCollectionPage(
            'tx_weiyun_cloud',
            'QQ 音乐 · 微云云盘',
            '共 ' + tracks.length + ' 首微云音乐',
            tracks,
            'playCachedTxExtra',
            { backActionId: 'openMine', backLabel: '返回我的', playPayloadBase: { key: 'weiyun' } }
          )
        };
      }
      if (actionId === 'openListenRank') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录 QQ 音乐账号' };
        const rankType = Number(payload.rankType || 2);
        const tracks = await fetchListenRank(cred, rankType).catch(() => []);
        const cacheKey = 'rank_' + rankType;
        cachedTxExtras[cacheKey] = tracks;
        const tabs = [
          { type: 1, label: '今日' },
          { type: 2, label: '近一周' },
          { type: 3, label: '近一月' },
          { type: 4, label: '本年' }
        ];
        return {
          page: buildTrackCollectionPage(
            'tx_listen_rank_' + rankType,
            'QQ 音乐 · 听歌排行',
            '共 ' + tracks.length + ' 首听歌记录',
            tracks,
            'playCachedTxExtra',
            {
              backActionId: 'openMine',
              backLabel: '返回我的',
              playPayloadBase: { key: cacheKey },
              extraBlocks: [{
                id: 'tx_rank_period_chips',
                type: 'chips_bar',
                chips: tabs.map(tb => ({
                  id: 'rank_t_' + tb.type,
                  label: tb.label,
                  selected: tb.type === rankType,
                  actionId: 'openListenRank',
                  payload: { rankType: tb.type }
                }))
              }]
            }
          )
        };
      }
      if (actionId === 'openRadios') {
        const { cred } = await loadAccountWithRev();
        const stations = await fetchQqRadioStations(cred).catch(() => []);
        return {
          page: {
            id: 'tx_radios_page',
            title: 'QQ 音乐 · 音乐电台',
            subtitle: '共 ' + stations.length + ' 个电台',
            headerActions: [{ id: 'openMine', label: '返回我的', iconName: 'back' }],
            blocks: [
              stations.length
                ? {
                    id: 'tx_radios_grid',
                    type: 'dial_grid',
                    title: '精选电台',
                    columns: 3,
                    items: stations.slice(0, 40).map(st => ({
                      id: 'rad_' + st.id,
                      title: st.name,
                      subtitle: st.groupName + (st.listenNum ? ' · ' + st.listenNum : ''),
                      coverUrl: st.coverUrl,
                      actionId: 'playRadioStation',
                      payload: { radioId: st.id, name: st.name }
                    }))
                  }
                : { id: 'tx_radios_empty', type: 'empty_state', title: '电台加载失败', subtitle: '请稍后重试' }
            ]
          }
        };
      }
      if (actionId === 'playRadioStation') {
        const { cred } = await loadAccountWithRev();
        const tracks = await fetchQqRadioTracks(cred, payload.radioId).catch(() => []);
        if (!tracks.length) return { toast: '暂未获取到该电台曲目' };
        return { playTracks: tracks, startIndex: 0, toast: '正在播放电台：' + String(payload.name || 'QQ 电台') };
      }
      if (actionId === 'playCachedTxExtra') {
        const list = cachedTxExtras[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openMine') {
        const mine = await fetchMineData(Boolean(payload.force));
        return { page: buildMinePage(mine) };
      }
      if (actionId === 'startGuessRadio') {
        const { cred } = await loadAccountWithRev();
        if (!cred || !cred.musickey) {
          return { openAccountPanel: true, toast: '请先登录 QQ 音乐账号后开启猜你喜欢' };
        }
        try {
          const tracks = await fetchGuessTracks(5);
          if (!tracks.length) {
            return { toast: '暂未获取到猜你喜欢歌曲，请确认 QQ 音乐登录态有效' };
          }
          return {
            playTracks: tracks,
            startIndex: 0,
            toast: 'QQ 音乐猜你喜欢已开始播放',
            queueContinuation: {
              sessionId: 'tx_guess_' + Date.now(),
              label: 'QQ 音乐 · 猜你喜欢',
              nextBatchActionId: 'nextGuessBatch',
              payload: {}
            }
          };
        } catch (e) {
          return { toast: '猜你喜欢开启失败：' + String((e && e.message) || e) };
        }
      }
      if (actionId === 'nextGuessBatch') {
        try {
          const tracks = await fetchGuessTracks(5);
          return { playTracks: tracks };
        } catch (_) {
          return { playTracks: [] };
        }
      }
      if (actionId === 'openLikedSongs') {
        const tracks = await fetchLikedTracks(Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'tx_liked_songs',
            'QQ 音乐 · 我喜欢的音乐',
            '同步自你的 QQ 音乐红心歌单',
            tracks,
            'playLikedTrack',
            { backActionId: 'openMine', backLabel: '返回我的' }
          )
        };
      }
      if (actionId === 'playLikedTrack') {
        const tracks = await fetchLikedTracks(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openDailyRecommend') {
        const tracks = await fetchDailyTracks(Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'tx_daily_recommend',
            'QQ 音乐 · 每日推荐',
            '根据你的 QQ 音乐听歌记录生成',
            tracks,
            'playDailyTrack',
            {
              extraHeaderActions: [
                { id: 'openDailyRecommend', label: '刷新', iconName: 'refresh', payload: { force: true } }
              ]
            }
          )
        };
      }
      if (actionId === 'playDailyTrack') {
        const tracks = await fetchDailyTracks(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRadarSongs') {
        const page = Math.max(1, Number(payload.page || 1));
        const tracks = await fetchRadarTracks(page, Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'tx_radar_' + page,
            'QQ 音乐 · 雷达推荐',
            '为你挖掘相似品味好歌（第 ' + page + ' 批）',
            tracks,
            'playRadarTrack',
            {
              playPayloadBase: { page },
              extraHeaderActions: [
                { id: 'openRadarSongs', label: '换一批', iconName: 'refresh', payload: { page: page + 1, force: true } }
              ]
            }
          )
        };
      }
      if (actionId === 'playRadarTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const tracks = await fetchRadarTracks(page, false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openNewSongs') {
        const tracks = await fetchNewSongs(Boolean(payload.force));
        return {
          page: buildTrackCollectionPage(
            'tx_new_songs',
            'QQ 音乐 · 新歌推荐',
            '最新发行精选单曲',
            tracks,
            'playNewSongTrack'
          )
        };
      }
      if (actionId === 'playNewSongTrack') {
        const tracks = await fetchNewSongs(false);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecommendPlaylists') {
        const pls = await fetchRecommendPlaylists(Boolean(payload.force));
        return {
          page: buildPlaylistCollectionPage(
            'tx_rec_playlists',
            'QQ 音乐 · 推荐歌单',
            '根据你的口味定制推荐',
            pls
          )
        };
      }
      if (actionId === 'openHomeFeed') {
        const pls = await fetchHomeFeedPlaylists(Boolean(payload.force));
        return {
          page: buildPlaylistCollectionPage(
            'tx_home_feed',
            'QQ 音乐 · 个性首页',
            '同步自 QQ 音乐个性化首页流',
            pls
          )
        };
      }
      if (actionId === 'openSquare') {
        const sortId = String(payload.sortId != null ? payload.sortId : '-1');
        const tagId = String(payload.tagId || '');
        const tagName = String(payload.tagName || '');
        const page = Number(payload.page || 1);
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(sortId, tagId, page),
          fetchTags()
        ]);
        return { page: buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) };
      }
      if (actionId === 'openTags') {
        const tagData = await fetchTags();
        return { page: buildTagsPage(tagData) };
      }
      if (actionId === 'openArtist') {
        const artistMid = String(payload.artistMid || payload.artistId || payload.id || '');
        if (!artistMid) return {};
        const [tracks, albums] = await Promise.all([
          fetchTxArtistSongs(artistMid),
          fetchTxArtistAlbums(artistMid)
        ]);
        const extraBlocks = [];
        if (albums.length) {
          extraBlocks.push({
            id: 'tx_artist_albums_' + artistMid,
            type: 'horizontal_shelf',
            title: '热门专辑',
            items: albums.map(al => ({
              id: 'al_' + al.id,
              title: al.name,
              subtitle: al.songCount ? al.songCount + '首' : al.artist,
              coverUrl: al.coverUrl,
              actionId: 'openAlbum',
              payload: { albumMid: al.id, albumId: al.id, name: al.name, coverUrl: al.coverUrl }
            }))
          });
        }
        return {
          page: buildTrackCollectionPage(
            'tx_artist_' + artistMid,
            String(payload.name || '歌手热门歌曲'),
            '热门单曲 ' + tracks.length + ' 首' + (albums.length ? ' · ' + albums.length + ' 张专辑' : ''),
            tracks,
            'playArtistTrack',
            { playPayloadBase: { artistMid }, extraBlocks }
          )
        };
      }
      if (actionId === 'playArtistTrack') {
        const tracks = await fetchTxArtistSongs(String(payload.artistMid || payload.artistId || ''));
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openAlbum') {
        const albumMid = String(payload.albumMid || payload.albumId || payload.id || '');
        if (!albumMid) return {};
        const detail = await fetchTxAlbumDetail(albumMid, payload);
        return {
          page: buildTrackCollectionPage(
            'tx_album_' + albumMid,
            detail.name,
            detail.artist || 'QQ 音乐专辑',
            detail.tracks,
            'playAlbumTrack',
            { playPayloadBase: { albumMid } }
          )
        };
      }
      if (actionId === 'playAlbumTrack') {
        const detail = await fetchTxAlbumDetail(String(payload.albumMid || payload.albumId || ''));
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'resolveMv') {
        try {
          const vid = String(payload.vid || payload.mvId || payload.videoId || payload.id || '');
          const resolved = await resolveTxMvUrl(vid, payload.resolution || 1080);
          return {
            mvStream: {
              url: resolved.url,
              resolution: resolved.resolution,
              availableResolutions: resolved.availableResolutions,
              title: String(payload.title || payload.name || ''),
              artist: String(payload.artist || payload.singer || ''),
              coverUrl: payload.coverUrl || null,
              headers: { Referer: 'https://y.qq.com/' },
              sourceId: 'tx',
              mvId: vid
            }
          };
        } catch (e) {
          return { toast: String((e && e.message) || '获取 QQ 音乐 MV 链接失败') };
        }
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || '');
        if (!playlistId) return {};
        if (payload.origin) lastPlaylistOrigin = String(payload.origin);
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetail(playlistId, payload);
        return { page: buildPlaylistDetailPage(detail, page, payload.origin) };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const detail = await fetchPlaylistDetail(playlistId);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'selectBoard') {
        const topId = Number(payload.topId || 26);
        const tracks = await fetchBoardTracks(topId);
        return { page: buildBoardPage(topId, tracks) };
      }
      if (actionId === 'playBoardTrack') {
        const topId = Number(payload.topId || 26);
        const tracks = await fetchBoardTracks(topId);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      // ====== 儿歌：完全仿「歌单广场」buildSquarePage 模式 ======
      // 官方「儿歌」歌单分类 categoryId=131；sortId: 2=最新 3=最热
      // 交互与歌单广场同构：顶部 buildModeChips + 排序 chips + 单一内容区 + 分页 chips，
      // 所有 chips 的 actionId 均为 openKids，靠 payload{mode,page} 切换，page.id 动态拼接。
      const KIDS_PAGE_SIZE = 20;

      async function kidsFetchPls(sortId, page) {
        const sin = (page - 1) * KIDS_PAGE_SIZE;
        const cacheKey = 'kidspl:' + sortId + ':' + page;
        const cached = cachedKidsSongs[cacheKey];
        if (cached) return cached;
        let out = { list: [], hasMore: false };
        try {
          const resp = await host.net.request({
            url: 'https://c.y.qq.com/splcloud/fcgi-bin/fcg_get_diss_by_tag.fcg?picmid=1&rnd=0.1&g_tk=5381&loginUin=0&hostUin=0&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0&categoryId=131&sortId=' + sortId + '&sin=' + sin + '&ein=' + (sin + KIDS_PAGE_SIZE - 1),
            method: 'GET',
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Referer: 'https://y.qq.com/' }
          });
          const body = (resp && resp.body) || {};
          const rawList = (body.data && body.data.list) || [];
          const pls = rawList.map(x => ({
            id: String(x.dissid || ''),
            name: decodeHtml(x.dissname || '儿童专区歌单'),
            author: decodeHtml((x.creator && x.creator.name) || ''),
            coverUrl: normalizeCover(x.imgurl || ''),
            playCount: x.listennum ? formatPlayCount(x.listennum) : ''
          })).filter(p => p.id);
          out = { list: pls, hasMore: rawList.length >= KIDS_PAGE_SIZE };
        } catch (_) {}
        cachedKidsSongs[cacheKey] = out;
        return out;
      }

      const TX_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
      async function tx_kidsTrend(page, items) {
        try {
          if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
          const now = Date.now();
          const key = 'tx_kids_trend_' + page;
          let prev = null;
          try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
          if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= TX_KIDS_TREND_INTERVAL_MS) {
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

      async function kidsFetchSongs(page) {
        const cacheKey = 'kids:songs:' + page;
        const cached = cachedKidsSongs[cacheKey];
        if (cached) return cached;
        const res = await globalThis.sollinPlugin.search({ query: '儿歌', type: 'song', page: page, limit: KIDS_PAGE_SIZE }).catch(() => ({ tracks: [] }));
        const tracks = (res && res.tracks) || [];
        const out = { list: tracks, hasMore: !!(res && res.hasMore) || tracks.length >= KIDS_PAGE_SIZE };
        await tx_kidsTrend(page, out.list);
        cachedKidsSongs[cacheKey] = out;
        return out;
      }

      function buildKidsPage(mode, page, data) {
        kidsState = { mode: String(mode || 'hot'), page: Number(page || 1) };
        const list = (data && data.list) || [];
        const hasMore = !!(data && data.hasMore);
        const modeLabel = kidsState.mode === 'hot' ? '最热专辑' : (kidsState.mode === 'new' ? '最新专辑' : '儿歌榜');
    // 快照趋势需间隔 6 小时以上的两次拉取才有基准：首次进入（无任何趋势徽章）时给出说明，避免误判为功能失效。
    const trendHint = kidsState.mode === 'songs' && !list.some((t) => t && t.trend)
      ? modeLabel + ' · 趋势徽章需隔 6 小时以上再次进入后显示'
      : modeLabel;

        const sortChips = {
          id: 'tx_kids_sort_chips',
          type: 'chips_bar',
          chips: [
            { id: 'kids_hot', label: '最热专辑', selected: kidsState.mode === 'hot', actionId: 'openKids', payload: { mode: 'hot', page: 1 } },
            { id: 'kids_new', label: '最新专辑', selected: kidsState.mode === 'new', actionId: 'openKids', payload: { mode: 'new', page: 1 } },
            { id: 'kids_songs', label: '儿歌榜', selected: kidsState.mode === 'songs', actionId: 'openKids', payload: { mode: 'songs', page: 1 } }
          ]
        };

        const blocks = [buildModeChips('kids'), sortChips];
        if (list.length) {
          if (kidsState.mode === 'songs') {
            blocks.push({
              id: 'tx_kids_songs',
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
                    t.quality ? [{ text: t.quality.toUpperCase() }] : []
                  )
                }
              }))
            });
          } else {
            blocks.push({
              id: 'tx_kids_grid',
              type: 'dial_grid',
              title: modeLabel + '（第 ' + kidsState.page + ' 页）',
              columns: 3,
              items: list.map(p => ({
                id: 'kpl_' + p.id,
                title: p.name,
                subtitle: p.playCount ? ('▶ ' + p.playCount) : p.author,
                coverUrl: p.coverUrl,
                actionId: 'openPlaylist',
                payload: { playlistId: p.id, name: p.name, coverUrl: p.coverUrl, origin: 'kids' },
                presentation: { badges: p.playCount ? [{ text: '▶ ' + p.playCount }] : [] }
              }))
            });
          }
          const pagerChips = [];
          if (kidsState.page > 1) {
            pagerChips.push({ id: 'kids_prev', label: '← 上一页', selected: false, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page - 1 } });
          }
          pagerChips.push({ id: 'kids_cur', label: '第 ' + kidsState.page + ' 页', selected: true, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page } });
          if (hasMore) {
            pagerChips.push({ id: 'kids_next', label: '下一页 →', selected: false, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page + 1 } });
          }
          blocks.push({ id: 'tx_kids_pager', type: 'chips_bar', chips: pagerChips });
        } else {
          blocks.push({ id: 'tx_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
        }

        return {
          id: 'tx_kids_' + kidsState.mode + '_' + kidsState.page,
          title: 'QQ 音乐 · 儿童专区',
          subtitle: trendHint,
          blocks: blocks
        };
      }

      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = mode === 'songs'
          ? await kidsFetchSongs(page)
          : await kidsFetchPls(mode === 'new' ? 2 : 3, page);
        return { page: buildKidsPage(mode, page, data) };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const data = cachedKidsSongs['kids:songs:' + page];
        const tracks = (data && data.list) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? 'QQ 音乐 zzcSign 接口连通正常：已返回「' + res.tracks[0].title + '」'
          : 'QQ 音乐搜索未返回结果'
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
  "id": "tx.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "tx_brand_item",
      "title": "QQ 音乐 · 听见好音乐",
      "subtitle": "猜你喜欢 · 每日推荐 · 专属歌单",
      "actionId": "openSquare",
      "payload": {},
      "presentation": {
        "badges": [
          {
            "text": "QQ 音乐"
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
