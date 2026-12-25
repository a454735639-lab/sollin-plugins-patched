/// <reference path="../sdk-types/index.d.ts" />
(function () {
  const SOURCE = 'bd';
  const PLUGIN_VERSION = '1.0.7'; // 与 manifest.json 的 version 保持一致，由打包脚本同步
  const API = 'https://bd-api.kuwo.cn';
  const LYRIC_API = 'https://mlyric.kuwo.cn';
  const UA = 'Dart/3.3 (dart:io)';
  const ACCOUNT_SECRET_KEY = 'bd_account_cred_v1';
  const DEVICE_KV_KEY = 'bd_device_id_v1';
  const QR_LIFETIME_MS = 5 * 60 * 1000;

  const CATEGORIES = [
    { id: 'recommended', label: '推荐歌单' },
    { id: '88', label: '流行' },
    { id: '77', label: '网红' },
    { id: '84', label: '动漫' },
    { id: '79', label: '古风' },
    { id: '86', label: '金曲' },
    { id: '90', label: '民谣' },
    { id: '89', label: '摇滚' },
    { id: '122', label: '电音' },
    { id: '91', label: '嘻哈' },
    { id: '85', label: '老歌' }
  ];

  const cachedKids = Object.create(null);
  let kidsState = { mode: 'hot', page: 1 };
  const LIB_MODES = [
    { id: 'discover', label: '推荐首页' },
    { id: 'daily', label: '潮趣日推' },
    { id: 'fm', label: '私人 FM' },
    { id: 'charts', label: '排行榜' },
    { id: 'kids', label: '儿童专区' },
    { id: 'explore', label: '歌单广场' },
    { id: 'mine', label: '我的音乐' }
  ];

  const LOGIN_METHODS = [
    { id: 'qr', label: '波点音乐 App 扫码登录', kind: 'qr', subtitle: '打开波点音乐 App 扫一扫确认登录' },
    { id: 'cookie', label: '导入账号凭证 (UID / Token)', kind: 'cookie', subtitle: '粘贴 JSON 或 uid=...; token=... 凭证' }
  ];

  const HOME_SLOTS = {
    3: 'encounterSongs',
    4: 'personalPlaylists',
    5: 'treasurePlaylists',
    10: 'similarSongs',
    11: 'themePlaylists'
  };

  let deviceIdCache = null;
  let credCache = undefined;
  let favoritesCache = { uid: '', id: '' };
  const qrSessions = Object.create(null);
  const cachedPages = Object.create(null);
  let homeFeedCache = null;
  let libState = { mode: 'discover', categoryId: 'recommended', page: 1 };

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  function log(level, message) {
    try {
      host.log(level, String(message), 'bd');
    } catch (_) {}
  }

  function str(v) {
    return typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '';
  }

  function intVal(v) {
    if (typeof v === 'number' && isFinite(v)) return Math.trunc(v);
    if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) return parseInt(v, 10);
    return null;
  }

  function idString(v) {
    if (typeof v === 'number' && !Number.isInteger(v)) return '';
    const text = str(v).trim();
    return /^[1-9]\d{0,19}$/.test(text) ? text : '';
  }

  function fixCover(v) {
    let text = str(v).trim();
    if (!text) return '';
    if (/^http:\/\/[\w-]+\.kuwo\.cn\//i.test(text)) {
      text = 'https://' + text.slice('http://'.length);
    } else if (text.indexOf('//') === 0) {
      text = 'https:' + text;
    }
    return /^https?:\/\//i.test(text) ? text : '';
  }

  function formatDuration(ms) {
    const sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (!sec) return '';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function formatPlayCount(n) {
    const num = Number(n) || 0;
    if (num <= 0) return '';
    if (num >= 100000000) return (num / 100000000).toFixed(1) + '亿';
    if (num >= 10000) return (num / 10000).toFixed(1) + '万';
    return String(num);
  }

  function maskId(id) {
    const s = str(id).trim();
    if (!s) return '';
    if (s.length <= 4) return s;
    return s.slice(0, 2) + '****' + s.slice(-2);
  }

  function parseSizeBytes(value) {
    if (typeof value === 'number' && isFinite(value) && value > 0) return Math.round(value);
    const text = str(value).trim();
    const m = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/i.exec(text);
    if (!m) return 0;
    const n = parseFloat(m[1]);
    if (!isFinite(n) || n <= 0) return 0;
    const unit = (m[2] || 'b').toLowerCase();
    const scale = unit === 'gb' ? 1024 * 1024 * 1024 : unit === 'mb' ? 1024 * 1024 : unit === 'kb' ? 1024 : 1;
    return Math.round(n * scale);
  }

  function chinaTime(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?$/.exec(str(text).trim());
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) - 8 * 3600 * 1000;
  }

  async function getDeviceId() {
    if (deviceIdCache && /^[0-9a-f]{32}$/.test(deviceIdCache)) return deviceIdCache;
    try {
      const saved = await host.storage.kvGet(DEVICE_KV_KEY);
      if (typeof saved === 'string' && /^[0-9a-f]{32}$/.test(saved)) {
        deviceIdCache = saved;
        return saved;
      }
    } catch (_) {}
    let generated = '';
    try {
      const bytes = host.utils.crypto.randomBytes(16);
      generated = host.utils.buffer.bufToString(bytes, 'hex').slice(0, 32).toLowerCase();
    } catch (_) {
      for (let i = 0; i < 32; i++) generated += Math.floor(Math.random() * 16).toString(16);
    }
    deviceIdCache = generated;
    try { host.storage.kvSet(DEVICE_KV_KEY, generated); } catch (_) {}
    return generated;
  }

  // ---------------------------------------------------------------------------
  // Bodian Request Signing & Transport
  // ---------------------------------------------------------------------------

  function bdEncode(value) {
    return encodeURIComponent(String(value))
      .replace(/[!'()~]/g, function (c) {
        return '%' + c.charCodeAt(0).toString(16).toUpperCase();
      })
      .replace(/%20/g, '+');
  }

  function formEncode(pairs) {
    return pairs
      .map(function (p) {
        return bdEncode(p[0]) + '=' + bdEncode(p[1]);
      })
      .join('&');
  }

  function sortedJSON(value) {
    if (Array.isArray(value)) {
      return '[' + value.map(sortedJSON).join(',') + ']';
    }
    if (value && typeof value === 'object') {
      return (
        '{' +
        Object.keys(value)
          .sort()
          .map(function (k) {
            return JSON.stringify(k) + ':' + sortedJSON(value[k]);
          })
          .join(',') +
        '}'
      );
    }
    return JSON.stringify(value);
  }

  function md5Hex(text) {
    return String(host.utils.crypto.md5(String(text || ''))).toLowerCase();
  }

  function signRequest(path, query, body) {
    let seed =
      'kuwotest' +
      String(query || '')
        .replace(/[^A-Za-z0-9]/g, '')
        .split('')
        .sort()
        .join('');
    if (body) seed += md5Hex(body + 'kuwotest');
    return md5Hex(seed + path);
  }

  function validCred(c) {
    return (
      !!c &&
      !!idString(c.userid) &&
      typeof c.token === 'string' &&
      c.token.length > 0 &&
      c.token.length <= 4096 &&
      !/[\s\x00-\x1f\x7f]/.test(c.token)
    );
  }

  async function loadAccountCred() {
    if (credCache !== undefined) return credCache;
    try {
      const raw = await host.storage.secretGet(ACCOUNT_SECRET_KEY);
      if (!raw) {
        credCache = null;
        return null;
      }
      const parsed = JSON.parse(raw);
      if (validCred(parsed)) {
        credCache = {
          userid: idString(parsed.userid),
          token: String(parsed.token),
          nickname: str(parsed.nickname),
          avatar: fixCover(parsed.avatar)
        };
        return credCache;
      }
    } catch (_) {}
    credCache = null;
    return null;
  }

  async function saveAccountCred(cred) {
    if (!validCred(cred)) return;
    const clean = {
      userid: idString(cred.userid),
      token: String(cred.token),
      nickname: str(cred.nickname),
      avatar: fixCover(cred.avatar)
    };
    credCache = clean;
    favoritesCache = { uid: '', id: '' };
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(clean));
  }

  async function clearAccountCred() {
    credCache = null;
    favoritesCache = { uid: '', id: '' };
    try { await host.storage.secretDelete(ACCOUNT_SECRET_KEY); } catch (_) {}
  }

  async function buildHeaders(account, platform) {
    const dev = await getDeviceId();
    const h = {
      plat: platform || 'win',
      channel: 'W1',
      ver: '1.1.7',
      svrver: '13',
      'api-ver': 'application/json',
      brand: 'Windows',
      net: 'wifi',
      devid: dev,
      qimei36: dev,
      'Content-Type': 'application/json',
      'User-Agent': UA
    };
    if (account && validCred(account)) {
      h.uid = account.userid;
      h.token = account.token;
    }
    return h;
  }

  function makeApiError(code, message, extra) {
    const err = new Error(message || '波点音乐请求失败');
    err.bdCode = code;
    if (extra && typeof extra === 'object') {
      Object.assign(err, extra);
    }
    return err;
  }

  function checkApiJson(json) {
    const code = intVal(json && json.code);
    if (code === 200) return;
    if (code === 407) {
      const msg = str(json && (json.msg || json.message)).trim();
      throw makeApiError('region-blocked', (msg || '由于版权保护，该资源仅限中国大陆地区使用') + '，请检查网络环境', { code: code });
    }
    if (code === 11012 || code === -101) {
      throw makeApiError('auth-required', '波点音乐登录已失效，请使用波点音乐 App 重新扫码', { code: code, authExpired: true });
    }
    if (code === 20018) {
      throw makeApiError('no-stream', '波点音乐暂无此歌曲的播放权限', { code: code });
    }
    throw makeApiError('rejected', '波点音乐请求被拒绝（' + (code == null ? -1 : code) + '）', { code: code });
  }

  async function bdCall(path, options) {
    options = options || {};
    if (path.charAt(0) !== '/' || path.indexOf('..') >= 0) {
      throw makeApiError('invalid', '无效的接口路径');
    }
    const method = options.method || 'GET';
    const account = options.anonymous ? null : options.account || (await loadAccountCred());
    const used = validCred(account) ? account : null;
    const query = (options.params || []).concat([
      ['uid', used ? used.userid : '-1'],
      ['token', used ? used.token : '']
    ]);
    const bodyStr = options.body && method !== 'GET' ? sortedJSON(options.body) : '';
    if (options.signed) {
      query.push(['timestamp', String(Date.now())]);
      query.push(['sign', signRequest(path, formEncode(query), bodyStr)]);
    }
    const base = options.lyric ? LYRIC_API : API;
    const url = base + path + '?' + formEncode(query);
    const req = {
      url: url,
      method: method,
      headers: await buildHeaders(used, options.platform),
      timeoutMs: options.timeoutMs || 10000
    };
    if (bodyStr) req.body = bodyStr;

    let resp;
    try {
      resp = await host.net.request(req);
    } catch (_) {
      req.timeoutMs = 15000;
      resp = await host.net.request(req);
    }

    if (!resp) throw makeApiError('network', '波点音乐网络无响应');
    if (resp.statusCode === 401) {
      throw makeApiError('auth-required', '波点音乐登录已失效，请使用波点音乐 App 重新扫码', { httpStatus: 401, authExpired: true });
    }
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      throw makeApiError('network', '波点音乐服务器响应异常（' + resp.statusCode + '）', { httpStatus: resp.statusCode });
    }

    let json = resp.body;
    if (!json || typeof json !== 'object') {
      try {
        json = JSON.parse(resp.bodyText || '{}');
      } catch (_) {
        throw makeApiError('invalid-response', '波点音乐返回了无法识别的数据');
      }
    }
    checkApiJson(json);
    return json;
  }

  async function bdData(path, params, options) {
    const json = await bdCall('/api/' + path, Object.assign({ params: params || [] }, options || {}));
    return json.data && typeof json.data === 'object' && !Array.isArray(json.data) ? json.data : {};
  }

  function pageParams(limit, offset, firstPage) {
    const size = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const pn = Math.floor(Math.max(0, Number(offset) || 0) / size) + firstPage;
    return [
      ['pn', String(pn)],
      ['rn', String(size)]
    ];
  }

  async function fetchAllPages(path, extra, field, firstPage, maxItems) {
    const limitMax = maxItems || 1000;
    let rows = [];
    let pn = firstPage;
    while (rows.length < limitMax) {
      const d = await bdData(path, (extra || []).concat([['pn', String(pn)], ['rn', '100']]));
      const batch = Array.isArray(d.resultList) ? d.resultList : Array.isArray(d[field]) ? d[field] : [];
      rows = rows.concat(batch);
      const total = intVal(d.total);
      const fetched = (pn - firstPage + 1) * 100;
      if (!batch.length || !(total != null ? fetched < total : batch.length === 100)) break;
      pn += 1;
    }
    return rows.slice(0, limitMax);
  }

  // ---------------------------------------------------------------------------
  // Entity Mapping (Bodian -> Host Track / Playlist / Album / Artist)
  // ---------------------------------------------------------------------------

  function mapAudioSizes(audios) {
    if (!Array.isArray(audios) || !audios.length) return null;
    const out = {};
    for (let i = 0; i < audios.length; i++) {
      const row = audios[i];
      if (!row || typeof row !== 'object') continue;
      const fmt = str(row.format).toLowerCase();
      const br = intVal(row.bitrate) || 0;
      let tier = '';
      if (fmt === 'mp3' && br === 128) tier = '128k';
      else if (fmt === 'mp3' && br === 320) tier = '320k';
      else if (fmt === 'flac' && br === 2000) tier = 'flac';
      else if (fmt === 'flac' && br === 4000) tier = 'flac24bit';
      if (!tier) continue;
      const bytes = parseSizeBytes(row.size);
      if (!(tier in out) || bytes > out[tier]) out[tier] = bytes;
    }
    return Object.keys(out).length ? out : null;
  }

  function mapArtistsList(item) {
    const rows = Array.isArray(item && item.artists)
      ? item.artists
      : [{ id: item && item.artistId, name: item && item.artist }];
    const list = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const name = str(row && row.name).trim();
      if (!name) continue;
      const id = idString(row && row.id);
      list.push(id ? { id: id, name: name } : { name: name });
    }
    return list;
  }

  function mapTrack(item) {
    if (!item || typeof item !== 'object') return null;
    const musicId = idString(item.id);
    if (!musicId) return null;
    const title = str(item.songName) || str(item.name);
    if (!title) return null;
    const artistObjs = mapArtistsList(item);
    const artistName = artistObjs.length
      ? artistObjs.map(function (a) { return a.name; }).join(' / ')
      : (str(item.artist).trim() || '未知歌手');
    const albumName = str(item.album).trim();
    const albumId = idString(item.albumId);
    const freeSign = str(item.freeSign) || str(item.fsig);
    const coverUrl = fixCover(item.albumPic);
    const durationMs = Math.max(0, intVal(item.duration) || 0) * 1000;
    const audioSizes = mapAudioSizes(item.audios);

    const extra = {
      musicId: musicId,
      songmid: musicId
    };
    if (freeSign) extra.freeSign = freeSign.slice(0, 4096);
    if (albumId) extra.albumId = albumId;
    if (artistObjs[0] && artistObjs[0].id) extra.artistId = artistObjs[0].id;
    if (audioSizes) extra.audioSizes = audioSizes;

    return {
      id: SOURCE + ':' + musicId,
      sourceId: SOURCE,
      title: title,
      artist: artistName,
      album: albumName || undefined,
      durationMs: durationMs || undefined,
      coverUrl: coverUrl || undefined,
      pluginExtra: extra
    };
  }

  function mapTracks(rows) {
    if (!Array.isArray(rows)) return [];
    const seen = Object.create(null);
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const t = mapTrack(rows[i]);
      if (!t || seen[t.id]) continue;
      seen[t.id] = true;
      out.push(t);
    }
    return out;
  }

  function mapPlaylist(item, sourceOverride, ownerOverride) {
    if (!item || typeof item !== 'object') return null;
    const id = idString(item.id);
    if (!id) return null;
    const resolvedSource =
      sourceOverride != null
        ? sourceOverride
        : intVal(item.sourceType) != null
          ? intVal(item.sourceType)
          : intVal(item.source) != null
            ? intVal(item.source)
            : 4;
    const trackCount =
      intVal(item.musicCount) != null
        ? intVal(item.musicCount)
        : intVal(item.musicCnt) != null
          ? intVal(item.musicCnt)
          : intVal(item.musicnum) || 0;
    const creator = str(item.creatorName || item.creator_name).trim();
    const playCount = intVal(item.playNum != null ? item.playNum : item.playnum) || 0;
    return {
      id: 'pl:' + id + ':' + resolvedSource,
      rawId: id,
      source: resolvedSource,
      title: str(item.name) || '波点歌单',
      coverUrl: fixCover(item.pic),
      trackCount: trackCount,
      creatorName: creator,
      ownerId: ownerOverride || idString(item.creatorId || item.creator_id),
      playCount: playCount,
      description: str(item.description).trim()
    };
  }

  function mapAiPlaylists(groups) {
    const out = [];
    const list = Array.isArray(groups) ? groups : [];
    for (let i = 0; i < list.length; i++) {
      const group = list[i];
      if (!group) continue;
      const preview = mapTracks(group.songs);
      const title = str(group.title) || str(group.passRecName);
      if (!preview.length || !title) continue;
      const passRecName = str(group.passRecName);
      out.push({
        id: 'ai:' + i + ':' + passRecName,
        aiIndex: i,
        passRecName: passRecName,
        title: title,
        coverUrl: preview[0].coverUrl || '',
        trackCount: 30,
        isDaily: i === 0
      });
    }
    return out;
  }

  function mapAlbum(item) {
    if (!item || typeof item !== 'object') return null;
    const id = idString(item.albumId) || idString(item.id);
    if (!id) return null;
    const artistObjs = mapArtistsList(item);
    const artistName = artistObjs.length
      ? artistObjs.map(function (a) { return a.name; }).join(' / ')
      : str(item.artist).trim();
    return {
      id: id,
      title: str(item.name) || '波点专辑',
      artist: artistName || '未知歌手',
      coverUrl: fixCover(item.pic),
      trackCount: intVal(item.musicCount) || 0,
      releaseDate: chinaTime(item.showtime),
      releaseDateText: str(item.showtime).trim()
    };
  }

  function mapArtist(item, idKey) {
    if (!item || typeof item !== 'object') return null;
    const id = idString(idKey ? item[idKey] || item.id : item.id);
    if (!id) return null;
    return {
      id: id,
      name: str(item.name) || '未知歌手',
      coverUrl: fixCover(item.pic),
      songCount: intVal(item.musicCnt || item.musicCount) || 0,
      albumCount: intVal(item.albumCnt || item.albumCount) || 0
    };
  }

  function extractSongRef(track) {
    if (!track || typeof track !== 'object') return { musicId: '', freeSign: '' };
    const extra = track.pluginExtra || {};
    const rawId = extra.musicId || extra.songmid || str(track.id).replace(/^(?:bd|bodian):/i, '');
    return {
      musicId: idString(rawId),
      freeSign: str(extra.freeSign).slice(0, 4096)
    };
  }

  // ---------------------------------------------------------------------------
  // Account & Auth
  // ---------------------------------------------------------------------------

  async function verifyAccountCred(cred) {
    if (!validCred(cred)) {
      throw makeApiError('auth-required', '波点音乐登录凭证无效', { authExpired: true });
    }
    const uid = cred.userid;
    // playlist/userCreate rejects dead tokens with -101, unlike playlist/fond.
    await bdData('service/playlist/userCreate', [['userId', uid], ['fromUid', uid]], { account: cred });
  }

  function parseMembershipLabel(payInfo) {
    if (!payInfo || typeof payInfo !== 'object') return '普通账号';
    const num = function (k) { return intVal(payInfo[k]) || 0; };
    const flag = function (k) { return payInfo[k] === true; };
    const isMember =
      flag('isVipBoolean') ||
      num('isVip') > 0 ||
      flag('isPayVipBoolean') ||
      flag('isBigVipBoolean') ||
      flag('isActVipBoolean') ||
      flag('isBigPayVipBoolean') ||
      flag('isCtVipBoolean') ||
      num('vipType') > 0 ||
      num('payVipType') > 0 ||
      num('actVipType') > 0;
    if (!isMember) return '非会员';
    const expiries = ['expireDate', 'payExpireDate', 'bigExpireDate', 'bigPayExpireDate', 'ctExpireDate', 'ctPayExpireDate', 'actExpireDate']
      .map(num)
      .filter(function (v) { return v > 0 && v < 4102444800000; });
    if (expiries.length && Math.max.apply(null, expiries) <= Date.now()) return '非会员';
    if (num('vipType') === 1 && num('payVipType') === 2) return '波点会员';
    return '波点大会员';
  }

  async function fetchMembershipInfo(cred) {
    if (!validCred(cred)) return { label: '未知', nickname: '', avatar: '' };
    try {
      const d = await bdData('ucenter/users/pub/' + cred.userid, [], { account: cred, signed: true });
      const user = d.userInfo || d.user || d;
      return {
        label: parseMembershipLabel(d.payInfo),
        nickname: str(user && user.nickname),
        avatar: fixCover(user && (user.headImg || user.avatarUrl))
      };
    } catch (_) {
      return { label: '已登录', nickname: cred.nickname || '', avatar: cred.avatar || '' };
    }
  }

  function parseManualCredInput(raw) {
    const text = str(raw).trim();
    if (!text) return null;
    if (text.charAt(0) === '{') {
      try {
        const obj = JSON.parse(text);
        const uid = idString(obj.userid || obj.uid || obj.userId || obj.id);
        const token = str(obj.token || obj.sid).trim();
        if (uid && token) {
          return {
            userid: uid,
            token: token,
            nickname: str(obj.nickname),
            avatar: fixCover(obj.avatar || obj.headImg)
          };
        }
      } catch (_) {}
    }
    const map = {};
    const parts = text.split(/[;\n&]+/);
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i].trim();
      const eq = seg.indexOf('=');
      if (eq <= 0) continue;
      const k = seg.slice(0, eq).trim().toLowerCase();
      const v = seg.slice(eq + 1).trim();
      if (k && v) map[k] = v;
    }
    const uid = idString(map.userid || map.uid || map.user_id);
    const token = str(map.token || map.sid).trim();
    if (uid && token) {
      return { userid: uid, token: token, nickname: str(map.nickname), avatar: '' };
    }
    return null;
  }

  async function buildAccountSummary(verifyOnline) {
    const cred = await loadAccountCred();
    if (!validCred(cred)) {
      return {
        loggedIn: false,
        status: 'loggedOut',
        description: '扫码或导入凭证登录后解锁潮趣日推、个人音乐库、无损播放、最近播放回传与我喜欢同步',
        supportsRenewal: false,
        canRenew: false,
        renewBeforeHours: 24,
        revision: '',
        loginMethods: LOGIN_METHODS
      };
    }
    let status = 'healthy';
    let vipLabel = '已登录';
    let nickname = cred.nickname || '波点音乐用户';
    let avatar = cred.avatar || null;
    if (verifyOnline) {
      try {
        await verifyAccountCred(cred);
        const pub = await fetchMembershipInfo(cred);
        vipLabel = pub.label || vipLabel;
        if (pub.nickname) nickname = pub.nickname;
        if (pub.avatar) avatar = pub.avatar;
      } catch (e) {
        if (e && (e.authExpired || e.bdCode === 'auth-required')) {
          status = 'expired';
        }
      }
    }
    const masked = maskId(cred.userid);
    return {
      loggedIn: status !== 'expired',
      status: status,
      accountIdMasked: masked,
      nickname: nickname,
      avatarUrl: avatar,
      description: status === 'expired'
        ? '波点音乐登录凭证已失效，请重新扫码登录'
        : (vipLabel + ' · 支持个人歌单同步、播放记录回传与红心收藏'),
      details: {
        '账号 UID': masked || '-',
        '会员状态': vipLabel,
        '同步能力': '播放历史回传 / 我喜欢红心同步'
      },
      supportsRenewal: false,
      canRenew: false,
      expiresAt: null,
      lastVerifiedAt: Math.round(Date.now() / 1000),
      renewBeforeHours: 24,
      loginMethods: LOGIN_METHODS
    };
  }

  async function startLoginFlow(method) {
    const m = str(method || 'qr').toLowerCase();
    const sid = 'bd_' + Date.now() + '_' + Math.floor(Math.random() * 10000);

    if (m === 'cookie') {
      return {
        formAuth: {
          sessionId: sid,
          title: '导入波点音乐凭证',
          subtitle: '支持 JSON {"userid":"...","token":"..."} 或 uid=...; token=...',
          helperText: '凭据仅加密保存在本机，用于解锁个人歌单、最近播放回传与红心同步。',
          submitActionId: 'completeCookieLogin',
          submitLabel: '验证并登录',
          allowPasteFieldKey: 'cookie',
          fields: [
            {
              key: 'cookie',
              label: 'UID 与 Token',
              placeholder: 'uid=123456; token=...',
              multiline: true
            }
          ]
        }
      };
    }

    const now = Date.now();
    Object.keys(qrSessions).forEach(function (k) {
      if (qrSessions[k].expiresAt <= now) delete qrSessions[k];
    });
    const json = await bdCall('/api/ucenter/login/qrCode', { signed: true, anonymous: true });
    const key = json.data && str(json.data.qrCode);
    if (!key) {
      return { toast: '获取波点登录二维码失败，请稍后重试' };
    }
    qrSessions[sid] = { key: key, expiresAt: now + QR_LIFETIME_MS };
    const qrUrl = 'https://bodian-oia.kuwo.cn/bodian/download.html?pageName=login_pc&pt=3&id=' + encodeURIComponent(key);
    return {
      qrAuth: {
        sessionId: sid,
        title: '波点音乐扫码登录',
        subtitle: '请使用波点音乐 App 扫一扫并确认登录',
        qrData: qrUrl,
        pollActionId: 'account.pollLogin'
      }
    };
  }

  const accountApi = {
    async getSummary() {
      return buildAccountSummary(false);
    },

    async startLogin(args) {
      return startLoginFlow(args && args.method);
    },

    async pollLogin(args) {
      const sid = str(args && args.sessionId);
      const pending = qrSessions[sid];
      if (!pending || !pending.key || pending.expiresAt <= Date.now()) {
        delete qrSessions[sid];
        return { status: 'expired', message: '二维码已过期，请刷新重试' };
      }
      const statusJson = await bdCall('/api/ucenter/login/qrCodeStatus', {
        params: [['qrCode', pending.key]],
        signed: true,
        anonymous: true
      });
      const st = intVal(statusJson.data && statusJson.data.status);
      if (st === 1) return { status: 'waiting', message: '请使用波点音乐 App 扫码登录…' };
      if (st === 2) {
        delete qrSessions[sid];
        return { status: 'expired', message: '二维码已过期，请刷新重试' };
      }
      if (st !== 3) {
        return { status: 'waiting', message: '等待手机端响应…' };
      }

      let loginData = {};
      try {
        const loginJson = await bdCall('/api/ucenter/users/login', {
          method: 'POST',
          body: { authType: 10, qrCode: pending.key },
          signed: true,
          anonymous: true
        });
        loginData = (loginJson && loginJson.data) || {};
      } catch (e) {
        if (e && e.code === 11027) {
          return { status: 'scanned', message: '已扫码，请在波点音乐 App 上点击确认' };
        }
        return { status: 'error', message: str(e && e.message) || '扫码登录失败' };
      }

      const user = loginData.userInfo || loginData.user || {};
      const uid = idString(loginData.id) || idString(loginData.uid) || idString(user.id) || idString(user.uid);
      const token = str(loginData.token).trim();
      delete qrSessions[sid];
      if (!uid || !token) {
        return { status: 'error', message: '登录成功但未返回有效凭证，请重试' };
      }
      const cred = {
        userid: uid,
        token: token,
        nickname: str(user.nickname) || '波点音乐用户',
        avatar: fixCover(user.headImg || user.avatarUrl)
      };
      await saveAccountCred(cred);
      return {
        status: 'authenticated',
        accountChanged: true,
        message: '已登录波点音乐：' + cred.nickname
      };
    },

    async checkHealth() {
      const cred = await loadAccountCred();
      if (!validCred(cred)) {
        return {
          outcome: 'unavailable',
          message: '尚未登录波点音乐账号',
          summary: await buildAccountSummary(false)
        };
      }
      try {
        await verifyAccountCred(cred);
        const pub = await fetchMembershipInfo(cred);
        if ((pub.nickname && pub.nickname !== cred.nickname) || (pub.avatar && pub.avatar !== cred.avatar)) {
          await saveAccountCred({
            userid: cred.userid,
            token: cred.token,
            nickname: pub.nickname || cred.nickname,
            avatar: pub.avatar || cred.avatar
          });
        }
        const summary = await buildAccountSummary(true);
        return {
          outcome: 'success',
          message: '波点音乐登录态正常（' + (summary.nickname || '已登录') + '）',
          summary: summary
        };
      } catch (e) {
        if (e && (e.authExpired || e.bdCode === 'auth-required')) {
          return {
            outcome: 'needsLogin',
            message: '波点音乐登录已失效，请重新扫码登录',
            summary: await buildAccountSummary(false)
          };
        }
        return {
          outcome: 'failed',
          message: '网络异常，未能校验登录态：' + str(e && e.message),
          summary: await buildAccountSummary(false)
        };
      }
    },

    async logout() {
      await clearAccountCred();
      Object.keys(qrSessions).forEach(function (k) { delete qrSessions[k]; });
      return { outcome: 'success', message: '已退出波点音乐账号' };
    }
  };

  // ---------------------------------------------------------------------------
  // Catalog, Home, Explore, Charts, Library, Detail Fetchers
  // ---------------------------------------------------------------------------

  async function fetchFavoritesPlaylist(cred) {
    const account = cred || (await loadAccountCred());
    if (!validCred(account)) {
      throw makeApiError('auth-required', '波点音乐登录已失效，请重新扫码登录', { authExpired: true });
    }
    const uid = account.userid;
    const d = await bdData('service/playlist/fond', [['userId', uid], ['fromUid', uid]], { account: account });
    if (d.id == null) return null;
    const pl = mapPlaylist(d, 5, uid);
    if (!pl) return null;
    pl.isLiked = true;
    pl.isOwned = true;
    favoritesCache = { uid: uid, id: pl.rawId };
    return pl;
  }

  async function resolveFavoritesId(cred) {
    const account = cred || (await loadAccountCred());
    if (!validCred(account)) return '';
    if (favoritesCache.uid === account.userid && favoritesCache.id) return favoritesCache.id;
    const pl = await fetchFavoritesPlaylist(account);
    return pl ? pl.rawId : '';
  }

  async function fetchAiPlaylistDetail(index, passRecName) {
    const d = await bdData('service/home/aiPlaylistDetail', [
      ['index', String(index)],
      ['passRecName', str(passRecName)]
    ]);
    return {
      title: str(d.title) || (Number(index) === 0 ? '潮趣日推' : '个性化歌单'),
      tracks: mapTracks(d.musicList)
    };
  }

  async function fetchPersonalFmTracks() {
    const d = await bdData('service/music/recommendList');
    return mapTracks(d.musicList);
  }

  async function fetchHomeFeed() {
    const index = await bdData('service/home/index');
    const modules = (Array.isArray(index.moduleList) ? index.moduleList : [])
      .map(function (row) { return { id: intVal(row && row.id), type: intVal(row && row.type) }; })
      .filter(function (m) { return m.id != null && HOME_SLOTS[m.type]; });

    const results = await Promise.all(
      modules.map(function (m) {
        return bdData('service/home/module', [['moduleId', String(m.id)]])
          .then(function (d) { return { m: m, d: d }; })
          .catch(function () { return null; });
      })
    );
    const feed = {};
    for (let i = 0; i < results.length; i++) {
      const res = results[i];
      if (!res) continue;
      const slot = HOME_SLOTS[res.m.type];
      if (feed[slot]) continue;
      let content = [];
      if (res.m.type === 3 || res.m.type === 10) {
        content = mapTracks(res.d.musicList);
      } else if (res.m.type === 5) {
        content = (Array.isArray(res.d.songList) ? res.d.songList : []).map(function (r) { return mapPlaylist(r); }).filter(Boolean);
      } else {
        content = mapAiPlaylists(res.d.songList);
      }
      if (content.length) feed[slot] = content;
    }
    homeFeedCache = feed;
    return feed;
  }

  async function fetchCharts() {
    const json = await bdCall('/api/service/home/bangNew');
    const groups = Array.isArray(json.data) ? json.data : [];
    const seen = Object.create(null);
    const charts = [];
    for (let i = 0; i < groups.length; i++) {
      const bangList = Array.isArray(groups[i] && groups[i].bangList) ? groups[i].bangList : [];
      for (let j = 0; j < bangList.length; j++) {
        const row = bangList[j];
        const id = idString(row && row.id);
        if (!id || seen[id]) continue;
        seen[id] = true;
        charts.push({
          id: 'chart:' + id,
          rawId: id,
          title: str(row.name) || '波点榜单',
          coverUrl: fixCover(row.pic),
          trackCount: intVal(row.total) || 0,
          previewTracks: mapTracks(row.musics)
        });
      }
    }
    return charts;
  }

  async function fetchExplorePlaylists(categoryId, page) {
    if (!categoryId || categoryId === 'recommended') {
      const d = await bdData('service/finds/playlist');
      const seen = Object.create(null);
      const list = [];
      const groups = Array.isArray(d.lists) ? d.lists : [];
      for (let i = 0; i < groups.length; i++) {
        const pls = Array.isArray(groups[i] && groups[i].playLists) ? groups[i].playLists : [];
        for (let j = 0; j < pls.length; j++) {
          const item = mapPlaylist(pls[j]);
          if (item && !seen[item.rawId]) {
            seen[item.rawId] = true;
            list.push(item);
          }
        }
      }
      return { items: list, hasMore: false };
    }
    const size = 30;
    const offset = (Math.max(1, Number(page) || 1) - 1) * size;
    const d = await bdData('service/category/' + categoryId + '/playlist', pageParams(size, offset, 1));
    const rows = Array.isArray(d.playLists) ? d.playLists : [];
    const items = rows.map(function (r) { return mapPlaylist(r); }).filter(Boolean);
    const total = intVal(d.total);
    const hasMore = rows.length > 0 && (total != null ? offset + size < total : rows.length >= size);
    return { items: items, hasMore: hasMore };
  }

  async function fetchCollectionDetail(collectionId, titleHint) {
    const cid = str(collectionId).trim();
    if (cid.indexOf('ai:') === 0) {
      const rest = cid.slice(3);
      const sep = rest.indexOf(':');
      const idx = sep >= 0 ? rest.slice(0, sep) : rest;
      const passRecName = sep >= 0 ? rest.slice(sep + 1) : '';
      const detail = await fetchAiPlaylistDetail(intVal(idx) || 0, passRecName);
      return {
        title: detail.title || titleHint || '个性化歌单',
        subtitle: '波点 AI 推荐歌单',
        coverUrl: (detail.tracks[0] && detail.tracks[0].coverUrl) || '',
        tracks: detail.tracks
      };
    }
    if (cid.indexOf('chart:') === 0) {
      const bangId = idString(cid.slice(6));
      if (!bangId) return { title: titleHint || '波点榜单', subtitle: '', coverUrl: '', tracks: [] };
      const rows = await fetchAllPages('service/bang/' + bangId + '/musics', [], 'musics', 1, 300);
      const tracks = mapTracks(rows);
      return {
        title: titleHint || '波点排行榜',
        subtitle: '官方榜单 · 共 ' + tracks.length + ' 首',
        coverUrl: (tracks[0] && tracks[0].coverUrl) || '',
        tracks: tracks
      };
    }
    if (cid.indexOf('recent') === 0) {
      const d = await bdData('playlist/history/page', [['sourceType', '1'], ['pn', '1'], ['rn', '200']], { signed: true });
      const tracks = mapTracks(d.list);
      return {
        title: '波点最近播放',
        subtitle: '云端最近播放记录 · 共 ' + tracks.length + ' 首',
        coverUrl: (tracks[0] && tracks[0].coverUrl) || '',
        tracks: tracks
      };
    }
    let rawId = cid;
    let source = 4;
    if (cid.indexOf('pl:') === 0) {
      const parts = cid.split(':');
      rawId = idString(parts[1]);
      source = intVal(parts[2]) != null ? intVal(parts[2]) : 4;
    } else {
      rawId = idString(cid);
    }
    if (!rawId) return { title: titleHint || '波点歌单', subtitle: '', coverUrl: '', tracks: [] };
    const [info, rows] = await Promise.all([
      bdData('service/playlist/info/' + rawId, [['source', String(source)]]).catch(function () { return null; }),
      fetchAllPages('service/playlist/' + rawId + '/musicList', [['source', String(source)]], 'list', 1, 1000)
    ]);
    const meta = info ? mapPlaylist(info, source) : null;
    const tracks = mapTracks(rows);
    return {
      title: (meta && meta.title) || titleHint || '波点歌单',
      subtitle: ((meta && meta.creatorName) ? meta.creatorName + ' · ' : '') + '共 ' + tracks.length + ' 首',
      coverUrl: (meta && meta.coverUrl) || (tracks[0] && tracks[0].coverUrl) || '',
      tracks: tracks
    };
  }

  async function fetchAlbumDetail(albumId, titleHint) {
    const id = idString(albumId);
    if (!id) return { title: titleHint || '波点专辑', subtitle: '', coverUrl: '', tracks: [] };
    const [info, rows] = await Promise.all([
      bdData('service/album/' + id).catch(function () { return null; }),
      fetchAllPages('service/album/music/' + id, [], 'resultList', 0, 500)
    ]);
    const metaObj = (info && (info.albumInfo || info)) || null;
    const meta = metaObj ? mapAlbum(metaObj) : null;
    const tracks = mapTracks(rows);
    return {
      title: (meta && meta.title) || titleHint || '波点专辑',
      subtitle: ((meta && meta.artist) ? meta.artist + ' · ' : '') + '共 ' + tracks.length + ' 首',
      coverUrl: (meta && meta.coverUrl) || (tracks[0] && tracks[0].coverUrl) || '',
      tracks: tracks
    };
  }

  async function fetchArtistDetail(artistId, nameHint) {
    const id = idString(artistId);
    if (!id) return { name: nameHint || '波点歌手', description: '', coverUrl: '', tracks: [], albums: [] };
    const [info, songData, albumData] = await Promise.all([
      bdData('service/artist/' + id).catch(function () { return null; }),
      bdData('service/artist/music/' + id, pageParams(100, 0, 0)).catch(function () { return {}; }),
      bdData('service/artist/album/' + id, pageParams(30, 0, 0)).catch(function () { return {}; })
    ]);
    const metaObj = info && info.artistInfo;
    const meta = metaObj ? mapArtist(metaObj) : null;
    const tracks = mapTracks(songData.resultList);
    const albums = (Array.isArray(albumData.resultList) ? albumData.resultList : []).map(mapAlbum).filter(Boolean);
    return {
      name: (meta && meta.name) || nameHint || '波点歌手',
      description: str(metaObj && metaObj.desc).trim(),
      coverUrl: (meta && meta.coverUrl) || (tracks[0] && tracks[0].coverUrl) || '',
      tracks: tracks,
      albums: albums
    };
  }

  // ---------------------------------------------------------------------------
  // Playback Stream Resolver (Unencrypted native FLAC / MP3 ladder)
  // ---------------------------------------------------------------------------

  function buildQualityLadder(requested) {
    const q = str(requested || 'flac').toLowerCase();
    const ladder = [];
    const push = function (fmt, br) {
      if (!ladder.some(function (x) { return x[0] === fmt && x[1] === br; })) {
        ladder.push([fmt, br]);
      }
    };
    if (q === 'flac24bit' || q === 'hires' || q === 'master' || q === 'jymaster' || q === 'sky' || q === 'jyeffect') {
      push('flac', '4000kflac');
      push('flac', '2000kflac');
      push('mp3', '320kmp3');
      push('mp3', '128kmp3');
    } else if (q === 'flac' || q === 'lossless') {
      push('flac', '2000kflac');
      push('mp3', '320kmp3');
      push('mp3', '128kmp3');
    } else if (q === '320k' || q === '192k' || q === 'exhigh' || q === 'higher') {
      push('mp3', '320kmp3');
      push('mp3', '128kmp3');
    } else {
      push('mp3', '128kmp3');
    }
    return ladder;
  }

  async function resolveBodianStream(track, requestedQuality) {
    const ref = extractSongRef(track);
    if (!ref.musicId) return null;

    const rightJson = await bdCall('/api/play/music/v2/checkRight', {
      params: [
        ['musicId', ref.musicId],
        ['freeSign', ref.freeSign]
      ],
      signed: true
    });
    const status = intVal(rightJson.data && rightJson.data.status);
    if (status === 3) {
      log('warn', '波点音乐此曲仅支持试听（musicId=' + ref.musicId + '）');
      return null;
    }
    if (status === 7 || status == null) {
      log('warn', '波点音乐无播放权限（musicId=' + ref.musicId + '）');
      return null;
    }

    const devId = await getDeviceId();
    const ladder = buildQualityLadder(requestedQuality);
    for (let i = 0; i < ladder.length; i++) {
      const reqFormat = ladder[i][0];
      const reqBr = ladder[i][1];
      let audio = null;
      try {
        const res = await bdCall('/api/play/music/v2/audioUrl', {
          params: [
            ['devId', devId],
            ['musicId', ref.musicId],
            ['format', reqFormat],
            ['br', reqBr],
            ['freeSign', ref.freeSign]
          ],
          signed: true
        });
        audio = (res && res.data) || {};
      } catch (e) {
        if (e && (e.authExpired || e.bdCode === 'auth-required')) throw e;
        continue;
      }

      const url = str(audio.audioHttpsUrl) || str(audio.audioUrl);
      if (!/^https?:\/\/[^@/]+\//.test(url)) continue;
      const fmt = str(audio.format).toLowerCase();
      // Skip formats unsupported by native decoder (mflac / mgg / ogg)
      if (
        fmt === 'mflac' ||
        fmt === 'mgg' ||
        fmt === 'ogg' ||
        /\.(mflac\d?|mgg\d?|ogg)(?:[?#]|$)/i.test(url)
      ) {
        continue;
      }

      const br = intVal(audio.bitrate) || 0;
      let servedQuality = '128k';
      if (br >= 4000) servedQuality = 'flac24bit';
      else if (fmt === 'flac' || br >= 1000) servedQuality = 'flac';
      else if (br >= 320) servedQuality = '320k';

      const mimeType = fmt === 'flac' ? 'audio/flac' : 'audio/mpeg';
      const byteSize = parseSizeBytes(audio.size) || 0;
      return {
        url: url,
        headers: { 'User-Agent': UA },
        quality: servedQuality,
        requestedQuality: str(requestedQuality || 'flac'),
        wasQualityFallback: servedQuality !== str(requestedQuality || 'flac').toLowerCase(),
        mimeType: mimeType,
        size: byteSize || undefined,
        expiresAtMs: Date.now() + 25 * 60 * 1000,
        cacheKey: 'bd_' + ref.musicId + '_' + servedQuality
      };
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Lyrics (mlyric.kuwo.cn lrcx)
  // ---------------------------------------------------------------------------

  async function fetchBodianLyrics(track) {
    const ref = extractSongRef(track);
    if (!ref.musicId) return null;
    const qPlain =
      'type=lyric&req=2&lrcx=1&rid=' +
      encodeURIComponent(ref.musicId) +
      '&songname=&artist=&corp=kuwo&fromchannel=bodian';
    const qB64 = host.utils.buffer.bufToString(host.utils.buffer.from(qPlain, 'utf8'), 'base64');
    const json = await bdCall('/mobi.s', {
      params: [
        ['f', 'bodian'],
        ['q', qB64]
      ],
      anonymous: true,
      lyric: true
    });
    const contentB64 = json && json.data && json.data.content;
    if (typeof contentB64 !== 'string' || !contentB64) return null;
    let decoded = '';
    try {
      decoded = host.utils.buffer.bufToString(host.utils.buffer.from(contentB64, 'base64'), 'utf8').trim();
    } catch (_) {
      return null;
    }
    if (!decoded || decoded.indexOf('[') === -1) return null;
    const cleaned = decoded.replace(/<\d+,\d+>/g, '');
    return {
      lyric: cleaned,
      lxlyric: decoded !== cleaned ? decoded : undefined
    };
  }

  // ---------------------------------------------------------------------------
  // SDUI Builders
  // ---------------------------------------------------------------------------

  function modeChipsBar(activeMode) {
    return {
      id: 'bd_mode_chips',
      type: 'chips_bar',
      chips: LIB_MODES.map(function (m) {
        return {
          id: 'bd_m_' + m.id,
          label: m.label,
          selected: activeMode === m.id,
          actionId: 'libSelect',
          payload: { mode: m.id, page: 1 }
        };
      })
    };
  }

  function buildTrackListItems(tracks, actionId, basePayload, isRank) {
    return tracks.map(function (t, i) {
      return {
        id: t.id,
        title: t.title,
        subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
        coverUrl: t.coverUrl,
        actionId: actionId,
        payload: Object.assign({ index: i }, basePayload || {}),
        presentation: {
          rank: isRank ? i + 1 : undefined,
          badges: [{ text: '波点' }],
          metadataLine: t.durationMs ? formatDuration(t.durationMs) : ''
        }
      };
    });
  }

  function buildCollectionDetailPage(collectionId, detail) {
    const tracks = (detail && detail.tracks) || [];
    const cacheKey = 'col_' + collectionId;
    cachedPages[cacheKey] = tracks;
    return {
      id: 'bd_col_' + collectionId,
      title: (detail && detail.title) || '波点歌单',
      subtitle: (detail && detail.subtitle) || ('共 ' + tracks.length + ' 首'),
      headerActions: tracks.length
        ? [{ id: 'playCached', label: '播放全部', iconName: 'play', isPrimary: true, payload: { key: cacheKey, index: 0 } }]
        : [],
      blocks: tracks.length
        ? [{
            id: 'bd_col_tracks',
            type: 'media_list',
            title: '曲目列表（' + tracks.length + ' 首）',
            items: buildTrackListItems(tracks, 'playCached', { key: cacheKey }, false)
          }]
        : [{ id: 'bd_col_empty', type: 'empty_state', title: '列表为空', subtitle: '当前歌单暂无可播放曲目' }]
    };
  }

  async function buildMinePage() {
    const blocks = [modeChipsBar('mine')];
    const cred = await loadAccountCred();
    if (!validCred(cred)) {
      blocks.push({
        id: 'bd_mine_guest',
        type: 'empty_state',
        title: '登录波点音乐账号',
        subtitle: '使用波点音乐 App 扫码或导入凭证，解锁我喜欢、自建与收藏歌单、最近播放回传与红心收藏同步'
      });
      blocks.push({
        id: 'bd_mine_login_chips',
        type: 'chips_bar',
        title: '选择登录方式',
        chips: LOGIN_METHODS.map(function (m) {
          return {
            id: 'bd_login_' + m.id,
            label: m.label,
            selected: m.id === 'qr',
            actionId: 'startLogin',
            payload: { method: m.id }
          };
        })
      });
      return {
        id: 'bd_mine_guest_page',
        title: '波点音乐 · 我的音乐',
        subtitle: '未登录',
        headerActions: [{ id: 'openAccountPanel', label: '登录账号', iconName: 'person', isPrimary: true }],
        blocks: blocks
      };
    }

    const uid = cred.userid;
    const userParam = [['userId', uid], ['fromUid', uid]];
    const [ownData, likedPl, collectedRows, followedRows] = await Promise.all([
      bdData('service/playlist/userCreate', userParam).catch(function () { return {}; }),
      fetchFavoritesPlaylist(cred).catch(function () { return null; }),
      fetchAllPages('service/collect/4/list', userParam, 'playLists', 1, 200).catch(function () { return []; }),
      fetchAllPages('service/collect/7/list', userParam, 'artistList', 1, 200).catch(function () { return []; })
    ]);

    const ownLists = [];
    if (likedPl) ownLists.push(likedPl);
    const createdRows = Array.isArray(ownData.playLists) ? ownData.playLists : [];
    for (let i = 0; i < createdRows.length; i++) {
      const pl = mapPlaylist(createdRows[i], 5, uid);
      if (pl && (!likedPl || pl.rawId !== likedPl.rawId)) ownLists.push(pl);
    }

    const collectedPlaylists = [];
    const collectedAlbums = [];
    const ownSet = Object.create(null);
    ownLists.forEach(function (p) { ownSet[p.rawId] = true; });
    for (let i = 0; i < collectedRows.length; i++) {
      const row = collectedRows[i];
      if (intVal(row && row.sourceType) === 6) {
        const alb = mapAlbum(row);
        if (alb) collectedAlbums.push(alb);
      } else {
        const pl = mapPlaylist(row);
        if (pl && !ownSet[pl.rawId]) collectedPlaylists.push(pl);
      }
    }
    const followedArtists = followedRows.map(function (r) { return mapArtist(r); }).filter(Boolean);

    blocks.push({
      id: 'bd_mine_shortcuts',
      type: 'chips_bar',
      title: '快捷入口',
      chips: [
        { id: 'bd_recent_shortcut', label: '云端最近播放', selected: false, actionId: 'openCollection', payload: { collectionId: 'recent', title: '波点最近播放' } },
        { id: 'bd_daily_shortcut', label: '潮趣日推', selected: false, actionId: 'libSelect', payload: { mode: 'daily', page: 1 } },
        { id: 'bd_fm_shortcut', label: '私人 FM', selected: false, actionId: 'playFm', payload: {} }
      ]
    });

    if (ownLists.length) {
      blocks.push({
        id: 'bd_mine_own',
        type: 'dial_grid',
        title: '我的歌单（' + ownLists.length + '）',
        columns: 3,
        items: ownLists.map(function (p) {
          return {
            id: p.id,
            title: p.isLiked ? (p.title || '我喜欢') : p.title,
            subtitle: (p.isLiked ? '红心收藏 · ' : '') + p.trackCount + ' 首',
            coverUrl: p.coverUrl,
            actionId: 'openCollection',
            payload: { collectionId: p.id, title: p.title }
          };
        })
      });
    }

    if (collectedPlaylists.length) {
      blocks.push({
        id: 'bd_mine_sub',
        type: 'dial_grid',
        title: '收藏的歌单（' + collectedPlaylists.length + '）',
        columns: 3,
        items: collectedPlaylists.map(function (p) {
          return {
            id: p.id,
            title: p.title,
            subtitle: (p.creatorName ? p.creatorName + ' · ' : '') + p.trackCount + ' 首',
            coverUrl: p.coverUrl,
            actionId: 'openCollection',
            payload: { collectionId: p.id, title: p.title }
          };
        })
      });
    }

    if (collectedAlbums.length) {
      blocks.push({
        id: 'bd_mine_albums',
        type: 'horizontal_shelf',
        title: '收藏的专辑（' + collectedAlbums.length + '）',
        items: collectedAlbums.map(function (a) {
          return {
            id: 'alb_' + a.id,
            title: a.title,
            subtitle: a.artist,
            coverUrl: a.coverUrl,
            actionId: 'openAlbum',
            payload: { albumId: a.id, title: a.title }
          };
        })
      });
    }

    if (followedArtists.length) {
      blocks.push({
        id: 'bd_mine_artists',
        type: 'horizontal_shelf',
        title: '关注的歌手（' + followedArtists.length + '）',
        items: followedArtists.map(function (a) {
          return {
            id: 'art_' + a.id,
            title: a.name,
            subtitle: '波点歌手',
            coverUrl: a.coverUrl,
            actionId: 'openArtist',
            payload: { artistId: a.id, name: a.name },
            presentation: { coverShape: 'circle' }
          };
        })
      });
    }

    return {
      id: 'bd_mine_page',
      title: '波点音乐 · ' + (cred.nickname || '我的音乐'),
      subtitle: '歌单 ' + (ownLists.length + collectedPlaylists.length) + ' · 专辑 ' + collectedAlbums.length + ' · 歌手 ' + followedArtists.length,
      headerActions: [
        { id: 'openAccountPanel', label: '账号管理', iconName: 'person' },
        { id: 'libRefresh', label: '刷新', iconName: 'refresh' }
      ],
      blocks: blocks
    };
  }

  async function buildLibraryPage(mode, categoryId, page) {
    const validModes = ['discover', 'daily', 'fm', 'charts', 'explore', 'mine'];
    const nextMode = validModes.indexOf(mode) !== -1 ? mode : 'discover';
    const nextCat = categoryId || libState.categoryId || 'recommended';
    const nextPage = Math.max(1, Number(page) || 1);
    libState = { mode: nextMode, categoryId: nextCat, page: nextPage };

    if (nextMode === 'mine') {
      return buildMinePage();
    }

    const blocks = [modeChipsBar(nextMode)];
    const headerActions = [
      { id: 'openAccountPanel', label: '账号', iconName: 'person' },
      { id: 'libRefresh', label: '刷新', iconName: 'refresh' }
    ];

    try {
      if (nextMode === 'daily') {
        const daily = await fetchAiPlaylistDetail(0, '');
        cachedPages.daily = daily.tracks;
        if (daily.tracks.length) {
          headerActions.unshift({ id: 'playCached', label: '播放全部', iconName: 'play', isPrimary: true, payload: { key: 'daily', index: 0 } });
          blocks.push({
            id: 'bd_daily_tracks',
            type: 'media_list',
            title: (daily.title || '潮趣日推') + '（' + daily.tracks.length + ' 首）',
            items: buildTrackListItems(daily.tracks, 'playCached', { key: 'daily' }, false)
          });
        } else {
          blocks.push({ id: 'bd_daily_empty', type: 'empty_state', title: '暂无日推曲目', subtitle: '请检查网络或登录后刷新重试' });
        }
        return {
          id: 'bd_lib_daily',
          title: '波点音乐 · ' + (daily.title || '潮趣日推'),
          subtitle: '每日个性化精选推荐',
          headerActions: headerActions,
          blocks: blocks
        };
      }

      if (nextMode === 'fm') {
        const fmTracks = await fetchPersonalFmTracks();
        cachedPages.fm = fmTracks;
        if (fmTracks.length) {
          headerActions.unshift({ id: 'playFm', label: '开启私人 FM', iconName: 'radio', isPrimary: true, payload: { index: 0 } });
          blocks.push({
            id: 'bd_fm_tracks',
            type: 'media_list',
            title: '私人 FM 推荐（支持无限续播）',
            items: buildTrackListItems(fmTracks, 'playFm', {}, false)
          });
        } else {
          blocks.push({ id: 'bd_fm_empty', type: 'empty_state', title: '私人 FM 加载失败', subtitle: '请点击刷新重试' });
        }
        return {
          id: 'bd_lib_fm',
          title: '波点音乐 · 私人 FM',
          subtitle: '随心漫游 · 自动续播下一批推荐',
          headerActions: headerActions,
          blocks: blocks
        };
      }

      if (nextMode === 'charts') {
        const charts = await fetchCharts();
        if (charts.length) {
          blocks.push({
            id: 'bd_charts_grid',
            type: 'dial_grid',
            title: '官方排行榜（' + charts.length + ' 个）',
            columns: 3,
            items: charts.map(function (c) {
              return {
                id: c.id,
                title: c.title,
                subtitle: c.trackCount ? c.trackCount + ' 首' : '官方榜单',
                coverUrl: c.coverUrl,
                actionId: 'openCollection',
                payload: { collectionId: c.id, title: c.title }
              };
            })
          });
        } else {
          blocks.push({ id: 'bd_charts_empty', type: 'empty_state', title: '暂未加载到排行榜', subtitle: '请检查网络后刷新' });
        }
        return {
          id: 'bd_lib_charts',
          title: '波点音乐 · 排行榜',
          subtitle: '官方热度与分类榜单',
          headerActions: headerActions,
          blocks: blocks
        };
      }

      if (nextMode === 'explore') {
        blocks.push({
          id: 'bd_explore_cats',
          type: 'chips_bar',
          title: '分类歌单',
          chips: CATEGORIES.map(function (c) {
            return {
              id: 'bd_cat_' + c.id,
              label: c.label,
              selected: nextCat === c.id,
              actionId: 'libCategory',
              payload: { categoryId: c.id, page: 1 }
            };
          })
        });
        const res = await fetchExplorePlaylists(nextCat, nextPage);
        if (res.items.length) {
          blocks.push({
            id: 'bd_explore_grid',
            type: 'dial_grid',
            title: '歌单广场（第 ' + nextPage + ' 页）',
            columns: 3,
            items: res.items.map(function (p) {
              return {
                id: p.id,
                title: p.title,
                subtitle: (p.playCount ? formatPlayCount(p.playCount) + ' 播放 · ' : '') + (p.trackCount ? p.trackCount + ' 首' : '精选歌单'),
                coverUrl: p.coverUrl,
                actionId: 'openCollection',
                payload: { collectionId: p.id, title: p.title }
              };
            })
          });
          if (nextCat !== 'recommended') {
            const pagerChips = [];
            if (nextPage > 1) {
              pagerChips.push({ id: 'prev', label: '上一页', selected: false, actionId: 'libCategory', payload: { categoryId: nextCat, page: nextPage - 1 } });
            }
            pagerChips.push({ id: 'cur', label: '第 ' + nextPage + ' 页', selected: true, actionId: 'libCategory', payload: { categoryId: nextCat, page: nextPage } });
            if (res.hasMore) {
              pagerChips.push({ id: 'next', label: '下一页', selected: false, actionId: 'libCategory', payload: { categoryId: nextCat, page: nextPage + 1 } });
            }
            blocks.push({ id: 'bd_explore_pager', type: 'chips_bar', chips: pagerChips });
          }
        } else {
          blocks.push({ id: 'bd_explore_empty', type: 'empty_state', title: '暂无歌单', subtitle: '请切换其他分类或刷新重试' });
        }
        return {
          id: 'bd_lib_explore_' + nextCat + '_' + nextPage,
          title: '波点音乐 · 歌单广场',
          subtitle: '按曲风探索精选歌单',
          headerActions: headerActions,
          blocks: blocks
        };
      }

      // Default: discover
      const feed = await fetchHomeFeed();
      if (Array.isArray(feed.personalPlaylists) && feed.personalPlaylists.length) {
        blocks.push({
          id: 'bd_disc_personal',
          type: 'horizontal_shelf',
          title: '个性化歌单',
          items: feed.personalPlaylists.map(function (p) {
            return {
              id: p.id,
              title: p.title,
              subtitle: p.isDaily ? '每日推荐' : 'AI 推荐歌单',
              coverUrl: p.coverUrl,
              actionId: 'openCollection',
              payload: { collectionId: p.id, title: p.title }
            };
          })
        });
      }
      if (Array.isArray(feed.encounterSongs) && feed.encounterSongs.length) {
        cachedPages.encounter = feed.encounterSongs;
        blocks.push({
          id: 'bd_disc_encounter',
          type: 'media_list',
          title: '偶遇心动单曲',
          items: buildTrackListItems(feed.encounterSongs.slice(0, 12), 'playCached', { key: 'encounter' }, false)
        });
      }
      if (Array.isArray(feed.treasurePlaylists) && feed.treasurePlaylists.length) {
        blocks.push({
          id: 'bd_disc_treasure',
          type: 'dial_grid',
          title: '宝藏歌单库',
          columns: 3,
          items: feed.treasurePlaylists.slice(0, 12).map(function (p) {
            return {
              id: p.id,
              title: p.title,
              subtitle: p.trackCount ? p.trackCount + ' 首' : '宝藏歌单',
              coverUrl: p.coverUrl,
              actionId: 'openCollection',
              payload: { collectionId: p.id, title: p.title }
            };
          })
        });
      }
      if (Array.isArray(feed.similarSongs) && feed.similarSongs.length) {
        cachedPages.similar = feed.similarSongs;
        blocks.push({
          id: 'bd_disc_similar',
          type: 'media_list',
          title: '心动收藏相似推荐',
          items: buildTrackListItems(feed.similarSongs.slice(0, 10), 'playCached', { key: 'similar' }, false)
        });
      }
      if (Array.isArray(feed.themePlaylists) && feed.themePlaylists.length) {
        blocks.push({
          id: 'bd_disc_theme',
          type: 'horizontal_shelf',
          title: '你的主题歌单',
          items: feed.themePlaylists.map(function (p) {
            return {
              id: p.id,
              title: p.title,
              subtitle: '主题推荐',
              coverUrl: p.coverUrl,
              actionId: 'openCollection',
              payload: { collectionId: p.id, title: p.title }
            };
          })
        });
      }
    } catch (e) {
      blocks.push({
        id: 'bd_lib_err',
        type: 'empty_state',
        title: '内容加载失败',
        subtitle: str(e && e.message) || '请检查网络连接后刷新重试'
      });
    }

    return {
      id: 'bd_lib_discover',
      title: '波点音乐',
      subtitle: '个性化首页 · 潮趣日推 · 私人 FM',
      headerActions: headerActions,
      blocks: blocks
    };
  }

  // ---------------------------------------------------------------------------
  // Exported Plugin
  // ---------------------------------------------------------------------------

  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const bd_KIDS_PAGE_SIZE = 20;
  const bd_KIDS_SPECS = {
    hot: { type: 'playlist', query: '儿歌' },
    new: { type: 'playlist', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌' }
  };

  const BD_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
  async function bd_kidsTrend(page, items) {
    try {
      if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
      const now = Date.now();
      const key = 'bd_kids_trend_' + page;
      let prev = null;
      try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
      if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= BD_KIDS_TREND_INTERVAL_MS) {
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

  async function bd_kidsFetch(mode, page) {
    const spec = bd_KIDS_SPECS[mode] || bd_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: bd_KIDS_PAGE_SIZE }).catch(() => ({}));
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
    if (out.list && out.list.length && out.rawTracks && out.rawTracks.length) await bd_kidsTrend(page, out.list);
    cachedKids[cacheKey] = out;
    return out;
  }

  function bd_buildKidsPage(mode, page, data) {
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
      id: 'bd_kids_sort_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_hot', label: '最热专辑', selected: kidsState.mode === 'hot', actionId: 'openKids', payload: { mode: 'hot', page: 1 } },
        { id: 'kids_new', label: '最新专辑', selected: kidsState.mode === 'new', actionId: 'openKids', payload: { mode: 'new', page: 1 } },
        { id: 'kids_songs', label: '儿歌榜', selected: kidsState.mode === 'songs', actionId: 'openKids', payload: { mode: 'songs', page: 1 } }
      ]
    };
    const blocks = [
    {
      id: 'bd_kids_mode_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_home', label: '推荐首页', selected: false, actionId: 'libSelect', payload: { mode: 'discover', page: 1 } },
        { id: 'kids_cur', label: '儿童专区', selected: true, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page } },
        { id: 'kids_charts', label: '排行榜', selected: false, actionId: 'libSelect', payload: { mode: 'charts', page: 1 } }
      ]
    },
      sortChips
    ];
    if (list.length) {
      if (isSong) {
        blocks.push({
          id: 'bd_kids_songs',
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
          id: 'bd_kids_grid',
          type: 'dial_grid',
          title: modeLabel + '（第 ' + kidsState.page + ' 页）',
          columns: 3,
          items: list.map((p) => ({
            id: 'kpl_' + p.id,
            title: p.title,
            subtitle: p.playCount ? ('▶ ' + p.playCount) : p.artist,
            coverUrl: p.coverUrl,
            actionId: 'openCollection',
            payload: { collectionId: p.id, title: p.title },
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
      blocks.push({ id: 'bd_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'bd_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'bd_kids_' + kidsState.mode + '_' + kidsState.page,
      title: '波点音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }
  globalThis.sollinPlugin = {
    account: accountApi,

    async onActivate() {
      await getDeviceId();
      log('info', '波点音乐插件 v' + PLUGIN_VERSION + ' 已加载');
      return { ok: true };
    },

    async onSettingsChanged() {
      credCache = undefined;
    },

    async onScrobble(args) {
      if (!args || !args.track) return null;
      const event = args.event ? str(args.event).toLowerCase() : '';
      if (event === 'progress' || event === 'start' || (!event && args.submission === false)) {
        return { ok: true, skipped: true };
      }
      const playedMs = Math.max(0, Number(args.playedMs || 0));
      const reason = str(args.reason).toLowerCase();
      if (event === 'end' && (playedMs <= 0 || (reason === 'pause' && playedMs < 5000))) {
        return { ok: true, skipped: true };
      }

      const cred = await loadAccountCred();
      if (!validCred(cred)) return null;

      const ref = extractSongRef(args.track);
      const idNum = Number(ref.musicId);
      if (!ref.musicId || !Number.isSafeInteger(idNum) || idNum <= 0) {
        return { ok: true, skipped: true };
      }

      try {
        await bdCall('/api/playlist/history/add', {
          method: 'POST',
          body: { sourceType: 1, items: [{ sourceId: idNum }] },
          signed: true,
          account: cred
        });
        return { ok: true };
      } catch (e) {
        if (e && (e.authExpired || e.bdCode === 'auth-required' || e.httpStatus === 401)) {
          return {
            ok: false,
            cookieExpired: true,
            message: '波点音乐登录凭证已失效，无法回传播放记录，请重新扫码登录'
          };
        }
        return { ok: false, message: str(e && e.message) || '波点播放记录回传失败' };
      }
    },

    async onToggleFavorite(args) {
      if (!args || !args.track) return null;
      const cred = await loadAccountCred();
      if (!validCred(cred)) return null;

      const ref = extractSongRef(args.track);
      const idNum = Number(ref.musicId);
      if (!ref.musicId || !Number.isSafeInteger(idNum) || idNum <= 0) {
        return { ok: false, message: '缺少波点歌曲 ID，无法同步收藏' };
      }

      try {
        const favId = await resolveFavoritesId(cred);
        const listNum = Number(favId);
        if (!favId || !Number.isSafeInteger(listNum) || listNum <= 0) {
          return { ok: false, message: '未找到波点音乐「我喜欢」歌单' };
        }
        const isFav = Boolean(args.isFavorite);
        await bdCall('/api/service/playlist/music' + (isFav ? '' : '/delete'), {
          method: 'POST',
          body: { playListId: listNum, musicIdList: [idNum] },
          signed: true,
          account: cred
        });
        return { ok: true };
      } catch (e) {
        if (e && (e.authExpired || e.bdCode === 'auth-required' || e.httpStatus === 401)) {
          return {
            ok: false,
            cookieExpired: true,
            message: '波点音乐登录凭证已失效，无法同步我喜欢，请重新扫码登录'
          };
        }
        return { ok: false, message: '波点音乐收藏同步失败：' + str(e && e.message) };
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      if (!track) return null;
      try {
        return await fetchBodianLyrics(track);
      } catch (_) {
        return null;
      }
    },

    async getHotSearch() {
      try {
        const d = await bdData('search/topic/word/list');
        const rows = (Array.isArray(d.hotWord) ? d.hotWord : [])
          .slice()
          .sort(function (a, b) { return (intVal(a && a.sort) || 0) - (intVal(b && b.sort) || 0); });
        return {
          words: rows
            .map(function (r, idx) {
              const kw = str(r && r.key).trim();
              if (!kw) return null;
              return { keyword: kw, badge: idx < 3 ? 'HOT' : undefined };
            })
            .filter(Boolean)
        };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = str(args && args.query).trim();
      if (!q) return { tips: [] };
      try {
        const d = await bdData('search/tip/v2/list', [['keyword', q]]);
        const rows = Array.isArray(d.resultList) ? d.resultList : [];
        return {
          tips: rows
            .map(function (r) { return str(r && r.relword).trim(); })
            .filter(Boolean)
            .slice(0, 10)
        };
      } catch (_) {
        return { tips: [] };
      }
    },

    async search(args) {
      const q = str(args && args.query).trim();
      const type = str((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Math.min(50, Number((args && args.limit) || 30)));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      const offset = (page - 1) * limit;

      if (type === 'album') {
        const d = await bdData('search/album/list', [['keyword', q]].concat(pageParams(limit, offset, 0)));
        const rows = Array.isArray(d.resultList) ? d.resultList : [];
        const albums = rows
          .map(mapAlbum)
          .filter(Boolean)
          .map(function (a) {
            return {
              id: a.id,
              sourceId: SOURCE,
              name: a.title,
              artist: a.artist,
              coverUrl: a.coverUrl,
              songCount: a.trackCount || undefined,
              publishTime: a.releaseDateText || undefined,
              actionId: 'openAlbum',
              actionPayload: { albumId: a.id, title: a.title }
            };
          });
        const total = intVal(d.total) || albums.length;
        return { albums: albums, tracks: [], total: total, hasMore: rows.length > 0 && offset + limit < total };
      }

      if (type === 'artist' || type === 'singer') {
        const d = await bdData('search/artist/list', [['keyword', q]].concat(pageParams(limit, offset, 0)));
        const rows = Array.isArray(d.resultList) ? d.resultList : [];
        const artists = rows
          .map(function (r) { return mapArtist(r, 'artistId'); })
          .filter(Boolean)
          .map(function (a) {
            return {
              id: a.id,
              sourceId: SOURCE,
              name: a.name,
              coverUrl: a.coverUrl,
              songCount: a.songCount || undefined,
              albumCount: a.albumCount || undefined,
              actionId: 'openArtist',
              actionPayload: { artistId: a.id, name: a.name }
            };
          });
        const total = intVal(d.total) || artists.length;
        return { artists: artists, tracks: [], total: total, hasMore: rows.length > 0 && offset + limit < total };
      }

      if (type === 'playlist') {
        const d = await bdData('search/playlist/list', [['keyword', q]].concat(pageParams(limit, offset, 0)));
        const rows = Array.isArray(d.resultList) ? d.resultList : [];
        const playlists = rows
          .map(function (row) {
            return mapPlaylist(row, intVal(row && row.source) != null ? intVal(row.source) : 4);
          })
          .filter(Boolean)
          .map(function (p) {
            return {
              id: p.id,
              sourceId: SOURCE,
              name: p.title,
              author: p.creatorName || '波点音乐',
              coverUrl: p.coverUrl,
              trackCount: p.trackCount || undefined,
              songCount: p.trackCount || undefined,
              playCount: p.playCount || undefined,
              actionId: 'openCollection',
              actionPayload: { collectionId: p.id, title: p.title }
            };
          });
        const total = intVal(d.total) || playlists.length;
        return { playlists: playlists, tracks: [], total: total, hasMore: rows.length > 0 && offset + limit < total };
      }

      const d = await bdData('search/music/list', [['keyword', q], ['correct', '1']].concat(pageParams(limit, offset, 0)));
      const rows = Array.isArray(d.resultList) ? d.resultList : [];
      const tracks = mapTracks(rows);
      const total = intVal(d.total) || tracks.length;
      return { tracks: tracks, total: total, hasMore: rows.length > 0 && offset + limit < total };
    },

    async getSupportedQualities() {
      return {
        activeScriptName: '波点音乐官方直链',
        platformPreferences: { bd: 'flac', bodian: 'flac' },
        bySource: {
          bd: [
            { id: 'flac24bit', label: 'Hi-Res 无损 (FLAC)' },
            { id: 'flac', label: '无损音质 (FLAC)' },
            { id: '320k', label: '极高音质 (320K)' },
            { id: '128k', label: '标准音质 (128K)' }
          ]
        }
      };
    },

    async resolveStream(args) {
      const track = args && args.track;
      if (!track) return null;
      const quality = str((args && args.quality) || 'flac');
      try {
        return await resolveBodianStream(track, quality);
      } catch (e) {
        log('warn', '波点取流失败：' + str(e && e.message));
        return null;
      }
    },

    async getHomeSections() {
      let feed = {};
      try {
        feed = await fetchHomeFeed();
      } catch (_) {
        feed = homeFeedCache || {};
      }
      const blocks = [
        {
          id: 'bd.home.hero',
          type: 'hero_banner',
          title: '波点音乐',
          subtitle: '潮趣日推、偶遇心动单曲与私人 FM 无限漫游',
          actions: [
            { id: 'playDaily', label: '播放潮趣日推', isPrimary: true, payload: {} },
            { id: 'playFm', label: '开启私人 FM', payload: {} }
          ]
        }
      ];

      if (Array.isArray(feed.personalPlaylists) && feed.personalPlaylists.length) {
        blocks.push({
          id: 'bd.home.personal',
          type: 'horizontal_shelf',
          title: '波点 · 个性化歌单',
          items: feed.personalPlaylists.slice(0, 10).map(function (p) {
            return {
              id: p.id,
              title: p.title,
              subtitle: p.isDaily ? '潮趣日推' : '个性推荐',
              coverUrl: p.coverUrl,
              actionId: 'openCollection',
              payload: { collectionId: p.id, title: p.title }
            };
          })
        });
      }

      if (Array.isArray(feed.encounterSongs) && feed.encounterSongs.length) {
        cachedPages.home_encounter = feed.encounterSongs;
        blocks.push({
          id: 'bd.home.encounter',
          type: 'horizontal_shelf',
          title: '波点 · 偶遇心动单曲',
          items: feed.encounterSongs.slice(0, 12).map(function (t, i) {
            return {
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playCached',
              payload: { key: 'home_encounter', index: i }
            };
          })
        });
      }

      if (Array.isArray(feed.treasurePlaylists) && feed.treasurePlaylists.length) {
        blocks.push({
          id: 'bd.home.treasure',
          type: 'horizontal_shelf',
          title: '波点 · 宝藏歌单库',
          items: feed.treasurePlaylists.slice(0, 12).map(function (p) {
            return {
              id: p.id,
              title: p.title,
              subtitle: p.trackCount ? p.trackCount + ' 首' : '精选歌单',
              coverUrl: p.coverUrl,
              actionId: 'openCollection',
              payload: { collectionId: p.id, title: p.title }
            };
          })
        });
      }

      return blocks;
    },

    async getLibraryPage(args) {
      const chip = args && args.filterChipId ? str(args.filterChipId) : '';
      if (chip) {
        const hit = LIB_MODES.find(function (m) { return 'bd_m_' + m.id === chip || m.id === chip; });
        if (hit && hit.id === 'kids') {
          const d = await bd_kidsFetch('hot', 1);
          return bd_buildKidsPage('hot', 1, d);
        }
        if (hit) return buildLibraryPage(hit.id, libState.categoryId, 1);
      }
      return buildLibraryPage(libState.mode, libState.categoryId, libState.page);
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};

      if (actionId === 'openAccountPanel') return { openAccountPanel: true };
      if (actionId === 'startLogin') return startLoginFlow(payload.method || 'qr');
      if (actionId === 'completeCookieLogin') {
        const parsed = parseManualCredInput(payload.cookie || '');
        if (!parsed) {
          return { toast: '未能识别有效的 UID 与 Token，请检查格式' };
        }
        try {
          await verifyAccountCred(parsed);
          const pub = await fetchMembershipInfo(parsed);
          parsed.nickname = pub.nickname || parsed.nickname || '波点音乐用户';
          parsed.avatar = pub.avatar || parsed.avatar || '';
          await saveAccountCred(parsed);
          return { toast: '已登录波点音乐：' + parsed.nickname, accountChanged: true, refreshView: true };
        } catch (e) {
          return { toast: str(e && e.message) || '波点凭证无效或已过期' };
        }
      }

      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await bd_kidsFetch(mode, page);
        return { page: bd_buildKidsPage(mode, page, data), replacePage: true };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const d = cachedKids['kids:songs:' + page];
        const tracks = (d && d.rawTracks) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'libSelect') {
        return { page: await buildLibraryPage(payload.mode, libState.categoryId, payload.page || 1), replacePage: true };
      }
      if (actionId === 'libCategory') {
        return { page: await buildLibraryPage('explore', payload.categoryId, payload.page || 1), replacePage: true };
      }
      if (actionId === 'libRefresh') {
        return { page: await buildLibraryPage(libState.mode, libState.categoryId, libState.page), replacePage: true, toast: '已刷新' };
      }

      if (actionId === 'playDaily') {
        const daily = await fetchAiPlaylistDetail(0, '').catch(function () { return { tracks: [] }; });
        if (!daily.tracks.length) return { toast: '潮趣日推加载失败' };
        return { playTracks: daily.tracks, startIndex: 0 };
      }
      if (actionId === 'playFm') {
        const tracks = cachedPages.fm && cachedPages.fm.length && payload.index != null
          ? cachedPages.fm
          : await fetchPersonalFmTracks().catch(function () { return []; });
        if (!tracks.length) return { toast: '私人 FM 加载失败' };
        cachedPages.fm = tracks;
        const startIdx = Math.min(Math.max(0, Number(payload.index) || 0), tracks.length - 1);
        return {
          playTracks: tracks,
          startIndex: startIdx,
          queueContinuation: {
            sessionId: 'bd_fm_' + Date.now(),
            label: '波点音乐 · 私人 FM',
            nextBatchActionId: 'nextFmBatch',
            payload: {}
          }
        };
      }
      if (actionId === 'nextFmBatch') {
        const nextTracks = await fetchPersonalFmTracks().catch(function () { return []; });
        return { playTracks: nextTracks };
      }

      if (actionId === 'playCached') {
        const list = cachedPages[str(payload.key)] || [];
        if (!list.length) return { toast: '当前列表为空' };
        return {
          playTracks: list,
          startIndex: Math.min(Math.max(0, Number(payload.index) || 0), list.length - 1)
        };
      }

      if (actionId === 'openCollection' || actionId === 'openPlaylist') {
        const cid = str(payload.collectionId || payload.playlistId || payload.id);
        if (!cid) return {};
        const detail = await fetchCollectionDetail(cid, str(payload.title));
        return { page: buildCollectionDetailPage(cid, detail) };
      }

      if (actionId === 'openAlbum') {
        const aid = str(payload.albumId || payload.id);
        if (!aid) return {};
        const detail = await fetchAlbumDetail(aid, str(payload.title));
        return { page: buildCollectionDetailPage('alb_' + aid, detail) };
      }

      if (actionId === 'openArtist') {
        const aid = str(payload.artistId || payload.id);
        if (!aid) return {};
        const detail = await fetchArtistDetail(aid, str(payload.name));
        const cacheKey = 'art_' + aid;
        cachedPages[cacheKey] = detail.tracks;
        const blocks = [];
        if (detail.albums.length) {
          blocks.push({
            id: 'bd_art_albums_' + aid,
            type: 'horizontal_shelf',
            title: '专辑（' + detail.albums.length + '）',
            items: detail.albums.map(function (a) {
              return {
                id: 'alb_' + a.id,
                title: a.title,
                subtitle: a.releaseDateText || (a.trackCount ? a.trackCount + ' 首' : '专辑'),
                coverUrl: a.coverUrl,
                actionId: 'openAlbum',
                payload: { albumId: a.id, title: a.title }
              };
            })
          });
        }
        if (detail.tracks.length) {
          blocks.push({
            id: 'bd_art_tracks_' + aid,
            type: 'media_list',
            title: '热门歌曲（' + detail.tracks.length + '）',
            items: buildTrackListItems(detail.tracks, 'playCached', { key: cacheKey }, false)
          });
        } else {
          blocks.push({ id: 'bd_art_empty', type: 'empty_state', title: '暂无歌曲', subtitle: detail.description || '' });
        }
        return {
          page: {
            id: 'bd_art_' + aid,
            title: detail.name,
            subtitle: detail.description || '波点音乐歌手',
            headerActions: detail.tracks.length
              ? [{ id: 'playCached', label: '播放全部', iconName: 'play', isPrimary: true, payload: { key: cacheKey, index: 0 } }]
              : [],
            blocks: blocks
          }
        };
      }

      return null;
    },

    async testConnection() {
      try {
        const charts = await fetchCharts();
        return { ok: charts.length > 0, message: '波点音乐接口连通正常，已拉取 ' + charts.length + ' 个官方榜单' };
      } catch (e) {
        return { ok: false, message: '波点音乐连接失败：' + str(e && e.message) };
      }
    }
  };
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
