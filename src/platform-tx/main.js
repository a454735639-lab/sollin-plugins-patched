(function() {
  const PART_1 = [23, 14, 6, 36, 16, 40, 7, 19];
  const PART_2 = [16, 1, 32, 12, 19, 27, 8, 5];
  const SCRAMBLE = [89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179];

  const ACCOUNT_SECRET_KEY = 'account_cred';
  const DESKTOP_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const MOBILE_UA = 'QQMusic 14090508(android 12)';

  const LOGIN_METHODS = [
    { id: 'web', label: '网页登录', kind: 'web', subtitle: '通过 QQ 音乐官方网页登录并提取凭证' },
    { id: 'cookie', label: '导入 Cookie / JSON', kind: 'cookie', subtitle: '支持浏览器 Cookie 或完整 JSON 续期凭证' }
  ];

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
  const TRACK_PAGE_SIZE = 500;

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
  let squareState = { sortId: '-1', tagId: '', tagName: '', page: 1 };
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
    if (url.startsWith('//')) return 'https:' + url;
    return url.replace(/^http:\/\//i, 'https://');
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

  function getRenewBeforeHours() {
    try {
      const raw = host.storage.kvGet('renewBeforeHours');
      const n = parseInt(String(raw || '24'), 10);
      if (!isNaN(n)) return Math.min(72, Math.max(1, n));
    } catch (_) {}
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
      '登录方式': Number(cred.loginType) === 1 ? '微信 (W_X)' : 'QQ 登录',
      '续期能力': canRenew
        ? ('支持自动续期（提前 ' + renewBeforeHours + ' 小时）')
        : (blockedReason || '当前凭证缺少 refresh_token，仅支持健康检查')
    };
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

    const resp = await netReq({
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
      const resp = await netReq({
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
        return {
          nickname: nick ? decodeHtml(nick) : null,
          avatarUrl: normalizeCover(avatar)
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
    const resp = await netReq({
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
    const resp = await netReq({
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
      coverUrl = 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + albumMid + '.jpg';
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
      const resp = await netReq({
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
        const resp = await netReq({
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

  async function fetchMineData(force) {
    if (!force && cachedMine) return cachedMine;
    const { cred } = await loadAccountWithRev();
    if (!cred) return { loggedIn: false };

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
    if (cred.encryptUin) {
      const data = await signedAuthedModule(
        cred,
        'music.srfDissInfo.DissInfo',
        'CgiGetDiss',
        {
          disstid: 0,
          dirid: 201,
          tag: true,
          song_begin: 0,
          song_num: 500,
          userinfo: true,
          orderlist: true,
          enc_host_uin: cred.encryptUin
        }
      );
      const raw = (data && Array.isArray(data.songlist)) ? data.songlist : [];
      cachedLikedTracks = raw.map(mapSong);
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
            badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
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
        type: 'dial_grid',
        columns: 3,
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
        type: 'media_list',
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

  function buildSquarePage(sortId, tagId, tagName, page, squareData, tagData, loadError) {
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
    } else if (loadError) {
      blocks.push({
        id: 'tx_square_load_error',
        type: 'empty_state',
        title: '歌单加载失败',
        subtitle: '接口请求未成功，可能是网络波动或平台暂时不可用。点击下方重试。'
      });
      blocks.push({
        id: 'tx_square_retry',
        type: 'chips_bar',
        chips: [{
          id: 'tx_square_retry_action',
          label: '重新加载',
          selected: false,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        }]
      });
    } else {
      blocks.push({
        id: 'tx_square_empty',
        type: 'empty_state',
        title: '这里暂时没有歌单',
        subtitle: '当前分类没有返回歌单，可以切换分类或稍后再看。'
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
                badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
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
                  badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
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

    if (!cred.nickname) {
      const profile = await fetchQqProfile(cred);
      if (profile) {
        if (profile.nickname) cred.nickname = profile.nickname;
        if (profile.avatarUrl) cred.avatarUrl = profile.avatarUrl;
      }
    }

    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
    clearPersonalCaches();
    return { ok: true, cred };
  }

  function startLoginFlow(method) {
    const m = String(method || 'web').toLowerCase();
    const sid = 'tx_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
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
        helperText: '若包含 psrf_qqopenid + psrf_qqrefresh_token，客户端将在到期前自动静默续期。',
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
        if (!next.nickname) {
          const profile = await fetchQqProfile(next);
          if (profile) {
            if (profile.nickname) next.nickname = profile.nickname;
            if (profile.avatarUrl) next.avatarUrl = profile.avatarUrl;
          }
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
          coverUrl: albumMid ? ('https://y.gtimg.cn/music/photo_new/T002R500x500M000' + albumMid + '.jpg') : null,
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
      coverUrl: 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + mid + '.jpg',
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
    const guid = host.utils.crypto.md5('ext_mv_' + Date.now()).slice(0, 16);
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

  globalThis.sollinPlugin = {
    account: accountApi,

    async onToggleFavorite(args) {
      const { cred } = await loadAccountWithRev();
      if (!cred) return null;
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
        } catch (_) {}
      }
      if (!numericId) return { ok: false };
      const mine = await fetchMineData(false);
      if (!mine || !mine.favorite) return { ok: false };
      await signedAuthedModule(
        cred,
        'music.musicasset.PlaylistDetailWrite',
        (args && args.isFavorite) ? 'AddSonglist' : 'DelSonglist',
        {
          dirId: mine.favorite.dirId || 201,
          tid: mine.favorite.tid,
          bFmtUtf8: true,
          v_songInfo: [{ songId: numericId, songType: 13 }]
        }
      );
      cachedLikedTracks = null;
      return { ok: true };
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
            item.pic || (mid ? ('https://y.gtimg.cn/music/photo_new/T002R500x500M000' + mid + '.jpg') : '')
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
          const resp = await netReq({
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
        const resp = await netReq({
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
      const loggedIn = Boolean(cred && cred.musickey);

      // 顶部品牌位：模仿 QQ 音乐「音乐馆」首页头图。
      sections.push({
        id: 'tx.brand',
        type: 'hero_banner',
        items: [
          {
            id: 'tx_brand_item',
            title: 'QQ 音乐 · 听见好音乐',
            subtitle: loggedIn ? '猜你喜欢 · 每日推荐 · 专属歌单' : '歌单广场与热歌榜免登录可逛',
            actionId: 'openSquare',
            payload: {},
            presentation: { badges: [{ text: 'QQ 音乐' }] }
          }
        ]
      });

      // 官方音乐馆金刚区：常用入口一行直达，actionId 全部沿用现有能力。
      sections.push({
        id: 'tx.quick',
        type: 'chips_bar',
        chips: [
          { id: 'tx_q_daily', label: '每日推荐', selected: false, actionId: 'openDailyRecommend', payload: {} },
          { id: 'tx_q_guess', label: '猜你喜欢', selected: false, actionId: 'startGuessRadio', payload: {} },
          { id: 'tx_q_square', label: '歌单广场', selected: false, actionId: 'openSquare', payload: {} },
          { id: 'tx_q_board', label: '巅峰榜', selected: false, actionId: 'selectBoard', payload: { topId: 26 } }
        ]
      });

      if (loggedIn) {
        const [dailySongs, recPlaylists] = await Promise.all([
          fetchDailyTracks(false).catch(() => []),
          fetchRecommendPlaylists(false).catch(() => [])
        ]);
        if (dailySongs.length) {
          sections.push({
            id: 'tx.daily',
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
            id: 'tx.recommend_playlists',
            type: 'dial_grid',
            columns: 3,
            title: '为你推荐 · 精选歌单',
            items: mergedPlaylists.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, origin: 'recommend' },
              presentation: { badges: [{ text: '推荐歌单' }] }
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
        const tracks = await fetchBoardTracks(26);
        if (tracks.length) {
          sections.push({
            id: 'tx.toplist',
            type: 'media_list',
            title: '巅峰榜 · 热歌榜',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { topId: 26, index: i },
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
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.tagName, squareState.page, { list: [], hasMore: false }, null, true);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const songmid = (track && track.pluginExtra && track.pluginExtra.songmid) || String((track && track.id) || '').replace(/^tx:/, '');
      if (!songmid) return null;
      const resp = await netReq({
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
        try {
          const [squareData, tagData] = await Promise.all([
            fetchSongListSquare(sortId, tagId, page),
            fetchTags()
          ]);
          return { page: buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) };
        } catch (_) {
          return { page: buildSquarePage(sortId, tagId, tagName, page, { list: [], hasMore: false }, null, true) };
        }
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
      return {};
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

// ---------------------------------------------------------------------------
// 页内返回条：宿主页面头部没有渲染 headerActions 里的返回按钮，这里在由
// invokeAction 返回的每个子页顶部插入一条「← 返回」chips_bar。
// 返回目标由本插件内的小型页面栈决定；栈空时调用 getLibraryPage() 回到主页。
// 不改动原有 actionId 与页面内容，只在 blocks 头部追加返回条。
// ---------------------------------------------------------------------------
;(function () {
  var plugin = globalThis.sollinPlugin;
  if (!plugin || typeof plugin.invokeAction !== 'function') return;
  var PREFIX = 'tx';
  var ROOT_PREFIXES = ["tx_recommend_page", "tx_recommend_guest", "tx_square_"];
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
 var original=p.getLibraryPage.bind(p); var actions=["openRecommend", "openDailyRecommend", "openNewSongs", "openRecommendPlaylists"]; var labels=["为你推荐", "每日推荐", "新歌速递", "推荐歌单"]; var prefix="tx";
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
