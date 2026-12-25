(function() {
  const ACCOUNT_SECRET_KEY = 'account_cred';
  const KG_APPID = '1005';
  const KG_CLIENTVER = '20489';
  const KG_SALT = 'OIlwieks28dk2k092lksi2UIkp';
  const KG_TOKEN_KEY = '90b8382a1bb4ccdcf063102053fd75b8';
  const KG_TOKEN_IV = 'f063102053fd75b8';
  const KG_UA = 'Android15-1070-11083-46-0-DiscoveryDRADProtocol-wifi';
  const KG_RENEW_TTL_SEC = 7 * 24 * 3600;
  /* 明文 HTTP 保留清单（服务端证书主机名不匹配，HTTPS 校验必然失败，非插件可修）：
     mobilecdnbj.kugou.com / www2.kugou.kugou.com（返回 CDN 默认证书 default.chinanetcenter.com）、
     everydayrec.service.kugou.com / login.user.kugou.com（证书仅 *.kugou.com，不覆盖三级域名）。
     其余 endpoint 已全部走 HTTPS；如需变更请先用真实请求验证证书链。 */

  const KG_LOGIN_PUBLIC_KEY =
    '-----BEGIN PUBLIC KEY-----\n' +
    'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDIAG7QOELSYoIJvTFJhMpe1s/gbjDJX51HBNnEl5HXqTW6lQ7LC8jr9fWZTwusknp+sVGzwd40MwP6U5yDE27M/X1+UR4tvOGOqp94TJtQ1EPnWGWXngpeIW5GxoQGao1rmYWAu6oi1z9XkChrsUdC6DJE5E221wf/4WLFxwAtRQIDAQAB\n' +
    '-----END PUBLIC KEY-----';

  const KG_SSA_PUBLIC_KEY =
    '-----BEGIN PUBLIC KEY-----\n' +
    'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAoW2+Ylo8ALePSQTP0xBF\n' +
    'lFmEOHvBD9tS+s7DBlfKEu3RzzvZTaX1JtYbX4+AVUqj6ARz8IM+CKByqGFvbHN/\n' +
    'W64XxNI+q7z36ajCL3VTJ2W5G9MCJitc6oGbire4NQfhaEq0nC+hxBWQvCbIFflA\n' +
    '2ItrLUbSU7z1bHA/a+jlQm4OWvY+IKnTryOJTPuT1yNOVjbJ8wBLKy2DgQr9pPqW\n' +
    'PmEQtGpR5IM9V8Kao6PaSdKYOWGbX3i2+RzIKhvZUxxtJwdVbqPlDPlW9h4/xIBc\n' +
    '56Lgvr4aIl8nFtwbj4UJVUTFuGrs0tY9H/tXvZ22dUCKuGxW/gW7ZF+gXz6vHtYa\n' +
    'rQIDAQAB\n' +
    '-----END PUBLIC KEY-----';

  const LOGIN_METHODS = [
    { id: 'qr', label: '酷狗 App 扫码登录', kind: 'qr', subtitle: '使用酷狗音乐 / 概念版 App 扫码确认登录' },
    { id: 'phone_sms', label: '手机号验证码登录', kind: 'form', subtitle: '支持酷狗官方短信验证码与安全验证' },
    { id: 'cookie', label: '导入 Cookie', kind: 'cookie', subtitle: '导入包含 userid 与 token 的酷狗 Cookie' }
  ];

  const CONCEPT_APPID = '3116';
  const CONCEPT_CLIENTVER = '11440';
  const CONCEPT_FM_CLIENTVER = '11621';
  const CONCEPT_SIGN_KEY = 'LnT6xpN3khm36zse0QzvmgTZ3waWdRSA';
  const WEB_SIGN_KEY = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';
  const CONCEPT_ANDROID_UA = 'Android15-1070-11440-46-0-DiscoveryDRADProtocol-wifi';
  const CONCEPT_BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
  const KG_FM_U_INFO_KEY = '269b560a2955ee7c8aeeeefaafe136da';
  const KG_FM_U_INFO_IV = '6a74a4b145d6a017';
  const KG_FM_FAKEM = 'ca981cfc583a4c37f28d2d49000013c16a0a';
  const KG_FM_PREFS_KV_KEY = 'kg_personal_fm_prefs_v1';

  const KG_FM_MODES = [
    { id: 'normal', label: '发现 / 红心', subtitle: '综合红心与日常听歌口味' },
    { id: 'small', label: '小众', subtitle: '挖掘冷门与小众宝藏' },
    { id: 'peak', label: '30s 高潮', subtitle: '偏副歌与快节奏切歌发现' },
    { id: 'radio', label: '电台', subtitle: '连贯氛围流式电台' }
  ];

  const KG_FM_POOLS = [
    { id: 0, label: 'Alpha · 口味相似', subtitle: '按个人历史红心与听歌口味推荐' },
    { id: 1, label: 'Beta · 风格相似', subtitle: '按曲风、编曲与听感相近度推荐' },
    { id: 2, label: 'Gamma · 探索混合', subtitle: '跨风格与新鲜探索混合推荐' }
  ];

  const CONCEPT_RSA_PUBLIC_KEY =
    '-----BEGIN PUBLIC KEY-----\n' +
    'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDECi0Np2UR87scwrvTr72L6oO01rBbbBPriSDFPxr3Z5syug0O24QyQO8bg27+0+4kBzTBTBOZ/WWU0WryL1JSXRTXLgFVxtzIY41Pe7lPOgsfTCn5kZcvKhYKJesKnnJDNr5/abvTGf+rHG3YRwsCHcQ08/q6ifSioBszvb3QiwIDAQAB\n' +
    '-----END PUBLIC KEY-----';

  const qrSessions = {};
  const cachedKgExtras = {};
  let cachedKgScenes = null;
  const fmSession = {
    lastTrack: null,
    curMark: '',
    markList: '',
    syncPoint: 0,
    tracks: [],
    recentIds: [],
    isSceneEnd: false
  };

  function sortedJsonKg(val) {
    if (val === null || typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) return '[' + val.map(sortedJsonKg).join(',') + ']';
    const keys = Object.keys(val).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + sortedJsonKg(val[k])).join(',') + '}';
  }

  function kugouSignWithSalt(salt, params, bodyStr) {
    const keys = Object.keys(params || {}).sort();
    const joined = keys.map(k => k + '=' + String(params[k])).join('');
    return host.utils.crypto.md5(salt + joined + String(bodyStr || '') + salt);
  }

  function conceptRsaRawHex(str) {
    const enc = host.utils.crypto.rsaEncrypt(String(str), CONCEPT_RSA_PUBLIC_KEY, 'right_zero');
    return host.utils.buffer.bufToString(enc, 'hex').toUpperCase();
  }

  function conceptRsaPkcs1Hex(str) {
    const enc = host.utils.crypto.rsaEncrypt(String(str), CONCEPT_RSA_PUBLIC_KEY, 'pkcs1');
    return host.utils.buffer.bufToString(enc, 'hex');
  }

  function conceptAes128EncryptBytes(plainStr, password) {
    const digest = host.utils.crypto.md5(String(password));
    return host.utils.crypto.aesEncrypt(String(plainStr), 'aes-128-cbc', digest.slice(0, 16), digest.slice(16, 32));
  }

  function conceptAes128DecryptBytes(cipherBytes, password) {
    const digest = host.utils.crypto.md5(String(password));
    const plain = host.utils.crypto.aesDecrypt(cipherBytes, 'aes-128-cbc', digest.slice(0, 16), digest.slice(16, 32));
    return host.utils.buffer.bufToString(plain, 'utf8');
  }

  function formatKgBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }

  function formatKgDate(val) {
    const s = String(val || '').trim();
    if (!s || s === '0') return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const n = Number(s);
    if (n > 1000000000) {
      const d = new Date(n < 1e12 ? n * 1000 : n);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    return '';
  }

  async function conceptRequest(method, url, cred, extraParams, bodyObj, extraHeaders, useSortedBody) {
    const ts = String(nowSec());
    const params = Object.assign({
      appid: CONCEPT_APPID,
      clientver: CONCEPT_CLIENTVER,
      uuid: '-',
      clienttime: ts,
      mid: (cred && cred.mid) || newDevice().mid,
      dfid: (cred && cred.dfid) || '-',
      userid: String((cred && cred.userId) || '0'),
      token: String((cred && cred.token) || '')
    }, extraParams || {});
    const bodyStr = bodyObj === undefined || bodyObj === null
      ? ''
      : (typeof bodyObj === 'string' ? bodyObj : (useSortedBody ? sortedJsonKg(bodyObj) : JSON.stringify(bodyObj)));
    params.signature = kugouSignWithSalt(CONCEPT_SIGN_KEY, params, bodyStr);
    const headers = Object.assign({
      'User-Agent': CONCEPT_ANDROID_UA,
      mid: params.mid,
      dfid: params.dfid,
      Cookie: 'userid=' + params.userid + '; token=' + params.token + '; KUGOU_API_MID=' + params.mid + '; dfid=' + params.dfid
    }, extraHeaders || {});
    if (bodyStr) headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    return host.net.request({
      url: url + '?' + buildQuery(params),
      method: method || 'GET',
      headers,
      body: bodyStr || undefined
    });
  }

  async function registerRealDfid(cred) {
    if (!cred || !cred.userId || !cred.token) return null;
    try {
      const password = randomChars(6, 'abcdefghijklmnopqrstuvwxyz0123456789');
      const guid = randomChars(32, '0123456789abcdef');
      const devInfo = {
        availableRamSize: 4983533568, availableRomSize: 48114719, availableSDSize: 48114717,
        basebandVer: '', batteryLevel: 100, batteryStatus: 3, brand: 'Redmi', buildSerial: 'unknown',
        device: 'marble', imei: guid, imsi: '', manufacturer: 'Xiaomi', uuid: guid,
        accelerometer: false, gyroscope: false
      };
      const bodyB64 = host.utils.buffer.bufToString(conceptAes128EncryptBytes(JSON.stringify(devInfo), password), 'base64');
      const pHex = conceptRsaPkcs1Hex(JSON.stringify({ aes: password, uid: Number(cred.userId) || 0, token: cred.token }));
      const resp = await conceptRequest(
        'POST',
        'https://userservice.kugou.com/risk/v2/r_register_dev',
        Object.assign({}, cred, { dfid: '-' }),
        { dfid: '-', part: '1', platid: '1', p: pHex },
        bodyB64,
        { 'x-router': 'userservice.kugou.com', 'Content-Type': 'application/json' },
        false
      );
      let parsed = resp.body && typeof resp.body === 'object' ? resp.body : null;
      if (!parsed && resp.bodyBase64) {
        try {
          const dec = conceptAes128DecryptBytes(host.utils.buffer.from(resp.bodyBase64, 'base64'), password);
          parsed = JSON.parse(dec);
        } catch (_) {}
      }
      const dfid = parsed && parsed.data && parsed.data.dfid;
      return dfid ? String(dfid) : null;
    } catch (_) {
      return null;
    }
  }

  async function fetchKgUnionVip(cred) {
    if (!cred || !cred.userId || !cred.token) return null;
    try {
      const resp = await conceptRequest('GET', 'https://kugouvip.kugou.com/v1/get_union_vip', cred, {
        busi_type: 'concept',
        product_type: 'svip',
        opt_product_types: 'dvip,qvip'
      });
      const root = resp.body || {};
      const d = root.data;
      if (Number(root.status) === 1 && d && typeof d === 'object') {
        const vt = Number(d.vip_type || 0);
        const label = d.vip_name || (vt === 6 ? '超级 VIP' : (vt === 11 ? '豪华 VIP' : (vt > 0 ? 'VIP 会员' : '非会员')));
        const expire = formatKgDate(d.expire_time || d.vip_end_time || '');
        return { vipType: vt, vipLabel: String(label), vipExpire: expire };
      }
    } catch (_) {}
    return null;
  }

  const cachedKgListVer = Object.create(null);
  const kgMixMetaCache = Object.create(null);

  async function fetchPrivatePlaylistTracks(cred, listId, page) {
    const pg = Math.max(1, Number(page) || 1);
    const resp = await conceptRequest(
      'POST',
      'https://gateway.kugou.com/v4/get_list_all_file',
      cred,
      { listid: String(listId), page: String(pg), pagesize: '200' },
      {
        listid: String(listId),
        page: pg,
        pagesize: 200,
        area_code: 1,
        show_relate_goods: 0,
        allplatform: 1,
        show_cover: 1,
        type: 0,
        userid: Number(cred.userId) || 0,
        token: cred.token
      },
      { 'x-router': 'cloudlist.service.kugou.com' },
      false
    );
    const root = resp.body || {};
    if (root.data && root.data.list_ver != null) {
      cachedKgListVer[String(listId)] = Number(root.data.list_ver) || 0;
    }
    const list = (root.data && (Array.isArray(root.data.songs) ? root.data.songs : (Array.isArray(root.data.info) ? root.data.info : []))) || [];
    return list;
  }

  function normalizeKgFmPrefs(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const validModes = new Set(KG_FM_MODES.map(m => m.id));
    const mode = validModes.has(String(src.mode || '')) ? String(src.mode) : 'normal';
    const poolRaw = Number(src.songPoolId != null ? src.songPoolId : (src.song_pool_id != null ? src.song_pool_id : 0));
    const songPoolId = (poolRaw === 1 || poolRaw === 2) ? poolRaw : 0;
    const tagRaw = Number(src.sceneTagId != null ? src.sceneTagId : (src.tagid != null ? src.tagid : 0));
    const sceneTagId = (Number.isFinite(tagRaw) && tagRaw > 0) ? Math.floor(tagRaw) : 0;
    const sceneName = sceneTagId > 0 ? String(src.sceneName || '').trim() : '';
    return { mode, songPoolId, sceneTagId, sceneName };
  }

  // 宿主 KV 为异步：模块加载即预读种子，sync 读取走 memo。
  const KG_FM_PREFS_DEFAULT = { mode: 'normal', songPoolId: 0, sceneTagId: 0, sceneName: '' };
  let kgFmPrefsMemo = null;
  const kgFmPrefsSeed = Promise.resolve()
    .then(() => (host.storage && host.storage.kvGet ? host.storage.kvGet(KG_FM_PREFS_KV_KEY) : null))
    .then((raw) => { kgFmPrefsMemo = raw ? normalizeKgFmPrefs(JSON.parse(raw)) : KG_FM_PREFS_DEFAULT; })
    .catch(() => { kgFmPrefsMemo = KG_FM_PREFS_DEFAULT; });

  function loadKgFmPrefs() {
    return kgFmPrefsMemo || KG_FM_PREFS_DEFAULT;
  }

  function saveKgFmPrefs(prefs) {
    const norm = normalizeKgFmPrefs(prefs);
    kgFmPrefsMemo = norm;
    try {
      if (host.storage && host.storage.kvSet) {
        host.storage.kvSet(KG_FM_PREFS_KV_KEY, JSON.stringify(norm));
      }
    } catch (_) {}
    return norm;
  }

  function formatKgFmPreferenceLabel(prefs) {
    const p = normalizeKgFmPrefs(prefs);
    if (p.sceneTagId > 0) {
      return '场景电台 · ' + (p.sceneName || ('场景 #' + p.sceneTagId));
    }
    const modeObj = KG_FM_MODES.find(m => m.id === p.mode) || KG_FM_MODES[0];
    const poolObj = KG_FM_POOLS.find(x => x.id === p.songPoolId) || KG_FM_POOLS[0];
    return modeObj.label + ' · ' + poolObj.label;
  }

  function buildKgFmUInfo(token) {
    if (!token) return '';
    try {
      const cipher = host.utils.crypto.aesEncrypt(
        JSON.stringify({ token: String(token) }),
        'aes-256-cbc',
        KG_FM_U_INFO_KEY,
        KG_FM_U_INFO_IV
      );
      return host.utils.buffer.bufToString(cipher, 'hex');
    } catch (_) {
      return '';
    }
  }

  function recordKgFmTracks(tracks, resetRecent) {
    if (resetRecent) fmSession.recentIds = [];
    if (Array.isArray(tracks) && tracks.length) {
      fmSession.lastTrack = tracks[tracks.length - 1];
      for (const t of tracks) {
        if (t && t.id && fmSession.recentIds.indexOf(t.id) === -1) {
          fmSession.recentIds.push(t.id);
        }
      }
      if (fmSession.recentIds.length > 80) {
        fmSession.recentIds = fmSession.recentIds.slice(-80);
      }
    }
  }

  async function fetchKgSceneRadioConfig(cred, force) {
    if (!force && cachedKgScenes && cachedKgScenes.expiresAt > Date.now()) {
      return cachedKgScenes.items;
    }
    const device = { dfid: (cred && cred.dfid) || '-', mid: (cred && cred.mid) || newDevice().mid };
    const ts = String(nowSec());
    const query = {
      dfid: device.dfid,
      mid: device.mid,
      uuid: '-',
      appid: CONCEPT_APPID,
      clientver: CONCEPT_FM_CLIENTVER,
      clienttime: ts
    };
    query.signature = kugouSignWithSalt(CONCEPT_SIGN_KEY, query, '');
    try {
      const resp = await host.net.request({
        url: 'https://gateway.kugou.com/concepts/v1/scene_radio/config?' + buildQuery(query),
        method: 'GET',
        timeoutMs: 10000,
        headers: {
          'User-Agent': 'Android16-1070-' + CONCEPT_FM_CLIENTVER + '-130-0-GetSceneRadioConfigProtocol',
          mid: device.mid,
          dfid: device.dfid,
          ...(cred ? { Cookie: buildKgCookie(cred) } : {})
        }
      });
      const raw = (resp && resp.body && resp.body.data && Array.isArray(resp.body.data.scenes))
        ? resp.body.data.scenes
        : [];
      const items = raw
        .filter(s => s && Number(s.tagid) > 0 && String(s.scene_name || '').trim())
        .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
        .map(s => ({
          sceneId: String(s.scene_id || s.tagid),
          name: decodeHtml(String(s.scene_name || '').trim()),
          tagId: Math.floor(Number(s.tagid)),
          iconUrl: normalizeCover(s.icon_url || s.home_icon_url, 240)
        }));
      if (items.length) cachedKgScenes = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
      return items;
    } catch (_) {
      return (cachedKgScenes && cachedKgScenes.items) || [];
    }
  }

  async function fetchKgSceneRadioSongs(cred, tagId, pageSize) {
    const tid = Math.floor(Number(tagId || 0));
    if (tid <= 0) return { tracks: [], isEnd: true };
    const device = { dfid: (cred && cred.dfid) || '-', mid: (cred && cred.mid) || newDevice().mid };
    const ts = String(nowSec());
    const bodyObj = {
      recall_type: 'song',
      pagesize: Math.max(1, Math.min(20, Number(pageSize) || 6)),
      filter_list: []
    };
    const bodyStr = JSON.stringify(bodyObj);
    const query = {
      dfid: device.dfid,
      mid: device.mid,
      uuid: '-',
      appid: CONCEPT_APPID,
      clientver: CONCEPT_FM_CLIENTVER,
      clienttime: ts,
      tagid: String(tid),
      userid: String((cred && cred.userId) || '0'),
      token: String((cred && cred.token) || '')
    };
    query.signature = kugouSignWithSalt(CONCEPT_SIGN_KEY, query, bodyStr);
    const resp = await host.net.request({
      url: 'https://gateway.kugou.com/concepts/v1/scene/concept_scene_song?' + buildQuery(query),
      method: 'POST',
      timeoutMs: 12000,
      headers: {
        'User-Agent': 'Android16-1070-' + CONCEPT_FM_CLIENTVER + '-130-0-GetSceneRadioRecommendProtocol',
        'Content-Type': 'application/json; charset=utf-8',
        mid: device.mid,
        dfid: device.dfid,
        ...(cred ? { Cookie: buildKgCookie(cred) } : {})
      },
      body: bodyStr
    });
    const d = (resp && resp.body && resp.body.data) || {};
    const rows = Array.isArray(d.list) ? d.list : [];
    const tracks = rows.map(mapRecSong).filter(Boolean);
    if (d.cur_mark) fmSession.curMark = String(d.cur_mark);
    fmSession.isSceneEnd = Number(d.is_end) === 1;
    recordKgFmTracks(tracks, false);
    return { tracks, isEnd: fmSession.isSceneEnd };
  }

  async function fetchKgPersonalFm(cred, optsOrLastTrack) {
    const opts = (optsOrLastTrack && typeof optsOrLastTrack === 'object' && !optsOrLastTrack.pluginExtra && !optsOrLastTrack.sourceId)
      ? optsOrLastTrack
      : { lastTrack: optsOrLastTrack || null };
    const prefs = normalizeKgFmPrefs(opts.prefs || opts);
    const action = String(opts.action || (opts.lastTrack ? 'play' : 'login'));
    const lastTrack = opts.lastTrack || null;
    const device = { dfid: (cred && cred.dfid) || '-', mid: (cred && cred.mid) || newDevice().mid };
    const uidNum = Number((cred && cred.userId) || 0);
    const tokenStr = String((cred && cred.token) || '');
    const vipTypeNum = Number((cred && cred.vipType) || 0);
    const remainSongCnt = Math.max(0, Number(opts.remainSongCnt != null ? opts.remainSongCnt : 0));
    const curMark = String(opts.curMark || fmSession.curMark || '');
    const markList = String(opts.markList != null ? opts.markList : (fmSession.markList || ''));
    const syncPoint = Number(opts.syncPoint || fmSession.syncPoint || 0);

    function extractTracksAndState(resp) {
      const root = (resp && resp.body && typeof resp.body === 'object') ? resp.body : {};
      const d = (root.data && typeof root.data === 'object') ? root.data : {};
      const rows = Array.isArray(d.song_list)
        ? d.song_list
        : (Array.isArray(d.songs) ? d.songs : (Array.isArray(d.list) ? d.list : []));
      const tracks = rows.map(mapRecSong).filter(Boolean);
      if (d.cur_mark) fmSession.curMark = String(d.cur_mark);
      if (typeof d.mark_list === 'string') fmSession.markList = d.mark_list;
      if (Number(d.sync_point) > 0) fmSession.syncPoint = Number(d.sync_point);
      return tracks;
    }

    let tracks = [];
    try {
      const tsSec = String(nowSec());
      const conceptBody = {
        userid: uidNum,
        appid: CONCEPT_APPID,
        clienttime: tsSec,
        mid: device.mid,
        action,
        recommend_source_locked: 0,
        song_pool_id: prefs.songPoolId,
        callerid: 0,
        m_type: 0,
        platform: 'android',
        area_code: 1,
        mode: prefs.mode,
        playlist_ver: 2,
        vip_type: vipTypeNum,
        vip_flags: 0,
        remain_songcnt: remainSongCnt,
        clientver: CONCEPT_FM_CLIENTVER,
        key: host.utils.crypto.md5(CONCEPT_APPID + CONCEPT_SIGN_KEY + CONCEPT_FM_CLIENTVER + tsSec),
        fakem: KG_FM_FAKEM
      };
      if (tokenStr) conceptBody.token = tokenStr;
      if (curMark) conceptBody.cur_mark = curMark;
      if (markList) conceptBody.mark_list = markList;
      if (action === 'login' && syncPoint > 0) conceptBody.new_sync_point = syncPoint;
      if (lastTrack && lastTrack.pluginExtra && lastTrack.pluginExtra.hash) {
        conceptBody.hash = String(lastTrack.pluginExtra.hash).toLowerCase();
        if (lastTrack.pluginExtra.albumAudioId) conceptBody.songid = String(lastTrack.pluginExtra.albumAudioId);
        if (lastTrack.durationMs) conceptBody.playtime = Math.round(lastTrack.durationMs / 1000);
        if (opts.isOverplay !== false) conceptBody.is_overplay = 1;
      }
      const conceptBodyStr = JSON.stringify(conceptBody);
      const conceptQuery = {
        dfid: device.dfid,
        mid: device.mid,
        uuid: '-',
        appid: CONCEPT_APPID,
        clientver: CONCEPT_FM_CLIENTVER,
        clienttime: tsSec
      };
      conceptQuery.signature = kugouSignWithSalt(CONCEPT_SIGN_KEY, conceptQuery, conceptBodyStr);
      const conceptResp = await host.net.request({
        url: 'https://gateway.kugou.com/persnfm.service/v2/personal_recommend?' + buildQuery(conceptQuery),
        method: 'POST',
        timeoutMs: 12000,
        headers: {
          'User-Agent': 'Android16-1070-' + CONCEPT_FM_CLIENTVER + '-130-0-b',
          'Content-Type': 'application/json; charset=utf-8',
          mid: device.mid,
          dfid: device.dfid,
          ...(cred ? { Cookie: buildKgCookie(cred) } : {})
        },
        body: conceptBodyStr
      });
      tracks = extractTracksAndState(conceptResp);
    } catch (_) {
      tracks = [];
    }

    if (!tracks.length) {
      const nowMs = Date.now();
      const uInfo = buildKgFmUInfo(tokenStr);
      const stdBody = {
        appid: KG_APPID,
        clienttime: nowMs,
        mid: device.mid,
        action,
        recommend_source_locked: 0,
        song_pool_id: prefs.songPoolId,
        callerid: 0,
        m_type: 1,
        platform: 'android',
        area_code: 1,
        remain_songcnt: remainSongCnt,
        clientver: KG_CLIENTVER,
        is_overplay: lastTrack && opts.isOverplay !== false ? 1 : 0,
        mode: prefs.mode,
        playlist_ver: 2,
        fakem: KG_FM_FAKEM,
        key: host.utils.crypto.md5(KG_APPID + KG_SALT + KG_CLIENTVER + nowMs),
        userid: uidNum,
        kguid: uidNum,
        token: tokenStr,
        vip_type: vipTypeNum
      };
      if (uInfo) stdBody.u_info = uInfo;
      if (curMark) stdBody.cur_mark = curMark;
      if (markList) stdBody.mark_list = markList;
      if (action === 'login' && syncPoint > 0) stdBody.new_sync_point = syncPoint;
      if (lastTrack && lastTrack.pluginExtra && lastTrack.pluginExtra.hash) {
        stdBody.hash = String(lastTrack.pluginExtra.hash).toLowerCase();
        if (lastTrack.pluginExtra.albumAudioId) stdBody.songid = Number(lastTrack.pluginExtra.albumAudioId) || 0;
        if (lastTrack.durationMs) stdBody.playtime = Math.round(lastTrack.durationMs / 1000);
      }
      const stdResp = await kgSignedPost(
        'https://gateway.kugou.com/v2/personal_recommend',
        device,
        stdBody,
        {},
        { 'x-router': 'persnfm.service.kugou.com', Cookie: cred ? buildKgCookie(cred) : '' }
      );
      tracks = extractTracksAndState(stdResp);
    }

    if (!tracks.length && (action === 'change_song_pool' || action === 'garbage') && !opts._retriedLogin) {
      return fetchKgPersonalFm(cred, Object.assign({}, opts, {
        action: 'login',
        lastTrack: null,
        _retriedLogin: true
      }));
    }

    recordKgFmTracks(tracks, action === 'login' || action === 'change_song_pool');
    return tracks;
  }

  async function fetchKgFmBatchByPrefs(cred, prefs, opts) {
    const p = normalizeKgFmPrefs(prefs);
    const options = opts || {};
    if (p.sceneTagId > 0) {
      const res = await fetchKgSceneRadioSongs(cred, p.sceneTagId, options.pageSize || 6);
      return res.tracks || [];
    }
    return fetchKgPersonalFm(cred, Object.assign({ prefs: p }, options));
  }

  async function fetchKgRecentHistory(cred) {
    const resp = await conceptRequest(
      'POST',
      'https://gateway.kugou.com/playhistory/v1/get_songs',
      cred,
      {},
      { userid: Number(cred.userId) || 0, token: cred.token, source_classify: 'app', to_subdivide_sr: 1 },
      {},
      true
    );
    const rows = (resp.body && resp.body.data && Array.isArray(resp.body.data.songs)) ? resp.body.data.songs : [];
    return rows.map(r => mapCloudPlaylistSong((r && r.info) || r)).filter(Boolean);
  }

  async function fetchKgListenRank(cred, week) {
    const ts = nowSec();
    const pHex = conceptRsaRawHex(sortedJsonKg({ clienttime: ts, token: cred.token }));
    const resp = await conceptRequest(
      'POST',
      'https://listenservice.kugou.com/v2/get_list',
      cred,
      { plat: '0' },
      { t_userid: String(cred.userId), userid: String(cred.userId), list_type: week ? 0 : 1, area_code: 1, cover: 2, p: pHex },
      {},
      true
    );
    const rows = (resp.body && resp.body.data && Array.isArray(resp.body.data.lists)) ? resp.body.data.lists : [];
    return rows.map(mapCloudPlaylistSong).filter(Boolean);
  }

  async function fetchKgFollowedArtists(cred) {
    const ts = nowSec();
    const pHex = conceptRsaRawHex(sortedJsonKg({ clienttime: ts, token: cred.token }));
    const resp = await conceptRequest(
      'POST',
      'https://gateway.kugou.com/v4/follow_list',
      cred,
      { plat: '1' },
      { merge: 2, need_iden_type: 1, ext_params: 'k_pic,jumptype,singerid,score', userid: String(cred.userId), type: 0, id_type: 0, p: pHex },
      { 'x-router': 'relationuser.kugou.com' },
      true
    );
    const rows = (resp.body && resp.body.data && Array.isArray(resp.body.data.lists)) ? resp.body.data.lists : [];
    return rows.map(a => ({
      id: String(a.singerid || a.id || ''),
      name: decodeHtml(a.singername || a.nickname || '酷狗歌手'),
      coverUrl: normalizeCover(a.k_pic || a.pic, 400)
    })).filter(a => a.id);
  }

  async function fetchKgCloudDisk(cred) {
    const ts = String(nowSec());
    const password = randomChars(6, 'abcdefghijklmnopqrstuvwxyz0123456789');
    const encBytes = conceptAes128EncryptBytes(JSON.stringify({ page: 1, pagesize: 100, getkmr: 1 }), password);
    const pHex = conceptRsaPkcs1Hex(JSON.stringify({ aes: password, uid: Number(cred.userId) || 0, token: cred.token })).toUpperCase();
    const key = host.utils.crypto.md5(CONCEPT_APPID + CONCEPT_SIGN_KEY + CONCEPT_CLIENTVER + ts);
    const resp = await host.net.request({
      url: 'https://mcloudservice.kugou.com/v1/get_list?clienttime=' + ts + '&mid=' + encodeURIComponent(cred.mid || '') + '&key=' + key + '&clientver=' + CONCEPT_CLIENTVER + '&appid=' + CONCEPT_APPID + '&p=' + pHex,
      method: 'POST',
      headers: { 'User-Agent': CONCEPT_ANDROID_UA, 'Content-Type': 'application/octet-stream' },
      bodyBase64: host.utils.buffer.bufToString(encBytes, 'base64')
    });
    let parsed = (resp.body && typeof resp.body === 'object') ? resp.body : null;
    if (!parsed && resp.bodyBase64) {
      try {
        const plain = conceptAes128DecryptBytes(host.utils.buffer.from(resp.bodyBase64, 'base64'), password);
        parsed = JSON.parse(plain);
      } catch (_) {}
    }
    const d = (parsed && parsed.data) || {};
    const rows = Array.isArray(d.list) ? d.list : [];
    const tracks = rows.map(item => {
      const hash = String(item.hash || item.hash_std || '').toLowerCase();
      const fullName = decodeHtml(item.name || '云盘歌曲');
      const parts = fullName.split(' - ');
      const artist = Array.isArray(item.authors) && item.authors.length
        ? item.authors.map(a => a.author_name || a.name).filter(Boolean).join('、')
        : (parts.length > 1 ? parts[0] : '酷狗云盘');
      const title = parts.length > 1 ? parts.slice(1).join(' - ') : fullName;
      return {
        id: 'kg:' + (hash || String(item.audio_id || item.kv_id || '')),
        sourceId: 'kg',
        title,
        artist,
        album: decodeHtml((item.album_info && item.album_info.album_name) || '酷狗云盘'),
        durationMs: Number(item.timelen || item.duration || 0),
        coverUrl: normalizeCover(item.album_info && item.album_info.sizable_cover, 400),
        quality: '320k',
        pluginExtra: { hash, songmid: hash, kvId: String(item.kv_id || ''), audioId: String(item.audio_id || '') }
      };
    });
    return { tracks, usedBytes: Number(d.used_size || 0), maxBytes: Number(d.max_size || 0) };
  }

  const SORT_LIST = [
    { id: '5', name: '推荐' },
    { id: '6', name: '最热' },
    { id: '7', name: '最新' },
    { id: '3', name: '热藏' },
    { id: '8', name: '飙升' }
  ];

  const BOARDS = [
    { id: '8888', name: 'TOP500' },
    { id: '6666', name: '飙升榜' },
    { id: '59703', name: '蜂鸟流行音乐榜' },
    { id: '52144', name: '抖音热歌榜' },
    { id: '52767', name: '快手热歌榜' },
    { id: '24971', name: 'DJ热歌榜' },
    { id: '23784', name: '网络红歌榜' },
    { id: '44412', name: '说唱先锋榜' },
    { id: '31308', name: '内地榜' },
    { id: '33160', name: '电音榜' },
    { id: '31313', name: '香港地区榜' },
    { id: '51341', name: '民谣榜' },
    { id: '54848', name: '台湾地区榜' },
    { id: '31310', name: '欧美榜' },
    { id: '33162', name: 'ACG新歌榜' },
    { id: '31311', name: '韩国榜' },
    { id: '31312', name: '日本榜' },
    { id: '33165', name: '粤语金曲榜' },
    { id: '33166', name: '欧美金曲榜' },
    { id: '33163', name: '影视金曲榜' },
    { id: '51340', name: '伤感榜' },
    { id: '37361', name: '雷达榜' },
    { id: '21101', name: '分享榜' },
    { id: '33161', name: '古风新歌榜' },
    { id: '59896', name: '摇滚榜' },
    { id: '59895', name: 'R&B榜' },
    { id: '59900', name: '纯音乐榜' },
    { id: '4681', name: '美国BillBoard榜' },
    { id: '4680', name: '英国单曲榜' },
    { id: '38623', name: '韩国Melon榜' },
    { id: '4673', name: '日本公信榜' },
    { id: '225085', name: '儿童专区' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '12', name: '经典' },
    { id: '1084', name: '精选' },
    { id: '9', name: '网络' },
    { id: '68', name: 'DJ' },
    { id: '84', name: '国语' },
    { id: '20', name: '粤语' },
    { id: '27', name: '欧美' }
  ];

  const KG_API_LIMIT = 50;
  const KG_VIEW_PAGES = 1;
  const KG_VIEW_SIZE = KG_API_LIMIT * KG_VIEW_PAGES;

  let cachedTags = null;
  const cachedBoards = {};
  const cachedPlaylistInfo = {};
  const cachedPlaylists = {};
  const cachedSquares = {};
  let cachedMine = null;
  const cachedUserPlaylists = {};
  let cachedDailyTracks = null;
  let cachedNewSongs = null;
  let cachedRecommendPlaylists = null;
  let pendingDevice = null;
  const cachedKids = {};
  let kidsState = { mode: 'hot', page: 1 };
  let squareState = { sortId: '5', tagId: '', tagName: '', page: 1 };

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function maskId(val) {
    const s = String(val || '').trim();
    if (!s) return null;
    if (s.length <= 4) return 'ID ' + s;
    return 'ID ' + s.slice(0, 3) + '***' + s.slice(-2);
  }

  function decodeHtml(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function formatPlayCount(num) {
    if (typeof num === 'string' && /[万亿]/.test(num)) return num;
    const n = Number(num) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return n > 0 ? String(n) : '';
  }

  function normalizeCover(raw, size) {
    if (!raw) return null;
    let url = String(raw).trim();
    if (!url || url === 'null' || url === 'undefined') return null;
    const sz = String(size && size < 400 ? size : 480);
    url = url.replace(/\{size_?\}/g, sz);
    url = url.replace(/\/(?:150|160|240|320|400)\//g, '/' + sz + '/');
    if (url.startsWith('//')) url = 'https:' + url;
    else url = url.replace(/^http:\/\//i, 'https://');
    return url;
  }

  // ---------------------------------------------------------------------------
  // Kugou V2 Crypto & Signed Transport
  // ---------------------------------------------------------------------------

  function randomChars(len, alphabet) {
    const chars = alphabet || '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const bytes = host.utils.crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  }

  function newDevice() {
    return {
      dfid: randomChars(24),
      mid: host.utils.crypto.md5(randomChars(32))
    };
  }

  function defaultDeviceParams(device) {
    return {
      dfid: device.dfid,
      mid: device.mid,
      uuid: '-',
      appid: KG_APPID,
      clientver: KG_CLIENTVER,
      clienttime: nowSec()
    };
  }

  function kugouAndroidSignature(params, dataStr) {
    const keys = Object.keys(params).sort();
    const joined = keys.map(k => {
      const v = params[k];
      return k + '=' + (v && typeof v === 'object' ? JSON.stringify(v) : String(v));
    }).join('');
    return host.utils.crypto.md5(KG_SALT + joined + (dataStr || '') + KG_SALT);
  }

  function kugouAesEncrypt(data) {
    const tempKey = randomChars(16).toLowerCase();
    const digest = host.utils.crypto.md5(tempKey);
    const plain = typeof data === 'string' ? data : JSON.stringify(data);
    const enc = host.utils.crypto.aesEncrypt(plain, 'aes-256-cbc', digest, digest.slice(16));
    return {
      key: tempKey,
      cipherText: host.utils.buffer.bufToString(enc, 'hex')
    };
  }

  function kugouAesDecrypt(hexCipherText, tempKey) {
    const digest = host.utils.crypto.md5(tempKey);
    const cipherBytes = host.utils.buffer.from(String(hexCipherText), 'hex');
    const dec = host.utils.crypto.aesDecrypt(cipherBytes, 'aes-256-cbc', digest, digest.slice(16));
    return host.utils.buffer.bufToString(dec, 'utf8');
  }

  function kugouFixedAesEncrypt(data, key, iv) {
    const plain = typeof data === 'string' ? data : JSON.stringify(data);
    const enc = host.utils.crypto.aesEncrypt(plain, 'aes-256-cbc', key, iv);
    return host.utils.buffer.bufToString(enc, 'hex');
  }

  function kugouRsaRawEncrypt(data) {
    const plain = typeof data === 'string' ? data : JSON.stringify(data);
    const enc = host.utils.crypto.rsaEncrypt(plain, KG_LOGIN_PUBLIC_KEY, 'right_zero');
    return host.utils.buffer.bufToString(enc, 'hex');
  }

  function kugouGenerateSidEdt(mid, userId, dfid) {
    const key = host.utils.crypto.md5(randomChars(16)).slice(0, 16);
    const ri = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
    const sentinel = 0xffffffff - ri(0, 19);
    const points = ri(30, 55);
    const startX = ri(200, 600);
    const startY = ri(200, 500);
    const endX = ri(500, 700);
    const endY = ri(80, 150);
    const entries = ['5,0,0', '5,' + sentinel + ',0', '5,0,0', '5,' + sentinel + ',0'];
    let ts = ri(5, 20);
    let evIdx = 0;
    entries.push('6,' + ts + ',' + evIdx + ',750,500', '6,' + sentinel + ',' + evIdx + ',750,500');
    evIdx++;
    for (let i = 0; i < 3; i++) {
      ts += ri(80, 600);
      entries.push('5,' + ts + ',' + evIdx, '5,' + sentinel + ',' + evIdx);
      evIdx++;
    }
    const c1x = startX + (endX - startX) * 0.3 + ri(-80, 80);
    const c1y = startY + (endY - startY) * 0.2 + ri(-60, 60);
    const c2x = startX + (endX - startX) * 0.7 + ri(-60, 60);
    const c2y = startY + (endY - startY) * 0.8 + ri(-40, 40);
    let seq = 0;
    for (let i = 0; i <= points; i++) {
      const t = i / points;
      const u = 1 - t;
      const jitter = Math.max(0.5, 3 - t * 2.5);
      const x = Math.round(u * u * u * startX + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * endX + (Math.random() - 0.5) * jitter);
      const y = Math.round(u * u * u * startY + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * endY + (Math.random() - 0.5) * jitter);
      ts += ri(8, 50);
      entries.push('3,' + ts + ',' + seq + ',' + x + ',' + y, '3,' + sentinel + ',' + seq + ',' + x + ',' + y);
      if (i > 0 && i % 12 === 0) {
        ts += ri(20, 60);
        entries.push('5,' + ts + ',' + evIdx, '5,' + sentinel + ',' + evIdx);
        evIdx++;
      }
      seq = (seq + 1) % 2;
    }
    ts += ri(5, 30);
    entries.push('3,' + ts + ',1,' + (endX + ri(-5, 5)) + ',' + (endY + ri(-5, 5)), '3,' + sentinel + ',1,' + endX + ',' + endY);
    const webgl = String(Math.floor(Math.random() * 9e15) + 1e15);
    const plain = 'mid=' + mid + ';userid=' + userId + ';dfid=' + dfid + ';webgl=' + webgl + ';webdriver=0;ts=' + Date.now() + ';data=' + entries.join(':');
    const edtBytes = host.utils.crypto.aesEncrypt(plain, 'aes-128-cbc', key, 'kugousecurity123');
    const edt = host.utils.buffer.bufToString(edtBytes, 'base64');
    const sidBytes = host.utils.crypto.rsaEncrypt(key, KG_SSA_PUBLIC_KEY, 'oaep_sha256');
    const sid = host.utils.buffer.bufToString(sidBytes, 'base64');
    return { sid, edt };
  }

  function buildQuery(params) {
    return Object.keys(params)
      .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])))
      .join('&');
  }

  function kgHeaders(device, isJson, extra) {
    const h = {
      'User-Agent': KG_UA,
      dfid: device.dfid,
      mid: device.mid,
      clienttime: String(nowSec()),
      'kg-rc': '1',
      'kg-thash': '5d816a0',
      'kg-rec': '1',
      'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F',
      Cookie: 'mid=' + device.mid
    };
    if (isJson) h['Content-Type'] = 'application/json';
    if (extra) {
      for (const k of Object.keys(extra)) h[k] = extra[k];
    }
    return h;
  }

  async function kgSignedPost(baseUrl, device, bodyObj, extraParams, extraHeaders) {
    const params = Object.assign(defaultDeviceParams(device), extraParams || {});
    const bodyStr = bodyObj == null ? '' : JSON.stringify(bodyObj);
    const signed = Object.assign({}, params, {
      signature: kugouAndroidSignature(params, bodyStr)
    });
    const url = baseUrl + (baseUrl.indexOf('?') === -1 ? '?' : '&') + buildQuery(signed);
    return host.net.request({
      url,
      method: 'POST',
      headers: kgHeaders(device, true, extraHeaders),
      body: bodyStr
    });
  }

  async function kgSignedPostExact(baseUrl, device, exactParams, bodyObj, signBody, extraHeaders) {
    const bodyStr = bodyObj == null ? '' : JSON.stringify(bodyObj);
    const sigData = signBody ? bodyStr : '';
    const signed = Object.assign({}, exactParams, {
      signature: kugouAndroidSignature(exactParams, sigData)
    });
    const url = baseUrl + (baseUrl.indexOf('?') === -1 ? '?' : '&') + buildQuery(signed);
    return host.net.request({
      url,
      method: 'POST',
      headers: kgHeaders(device, bodyObj != null, extraHeaders),
      body: bodyStr
    });
  }

  async function kgSignedGet(baseUrl, device, params) {
    const signed = Object.assign({}, params, {
      signature: kugouAndroidSignature(params, '')
    });
    const url = baseUrl + (baseUrl.indexOf('?') === -1 ? '?' : '&') + buildQuery(signed);
    return host.net.request({
      url,
      method: 'GET',
      headers: kgHeaders(device, false)
    });
  }

  function kgIsOk(body) {
    if (!body || typeof body !== 'object') return false;
    return Number(body.status) === 1 || Number(body.error_code) === 0;
  }

  function kgErrMsg(body, fallback) {
    if (!body || typeof body !== 'object') return fallback;
    if (body.msg) return String(body.msg);
    if (body.error) return String(body.error);
    if (typeof body.data === 'string' && body.data) return body.data;
    if (body.error_code != null) return fallback + '（' + body.error_code + '）';
    return fallback;
  }

  // ---------------------------------------------------------------------------
  // Credential Storage & Summary
  // ---------------------------------------------------------------------------

  function buildKgCookie(cred) {
    const parts = [
      'KugooID=' + cred.userId,
      'userid=' + cred.userId,
      't=' + cred.token,
      'token=' + cred.token
    ];
    if (cred.t1) parts.push('t1=' + cred.t1);
    if (cred.dfid) parts.push('dfid=' + cred.dfid);
    if (cred.mid) parts.push('mid=' + cred.mid);
    if (cred.vipType != null) parts.push('vip_type=' + cred.vipType);
    if (cred.vipToken) parts.push('vip_token=' + cred.vipToken);
    return parts.join('; ');
  }

  function parseKgCookieInput(raw) {
    const map = {};
    for (const part of String(raw || '').split(/;\s*|\r?\n/)) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k && v) map[k] = v;
    }
    const userId = map.userid || map.KugooID || map.userId || '';
    const token = map.token || map.t || '';
    if (!userId || !token) {
      throw new Error('酷狗 Cookie 中缺少 userid 或 token');
    }
    const dev = newDevice();
    const ts = nowSec();
    return {
      userId,
      token,
      t1: map.t1 || '',
      dfid: map.dfid || dev.dfid,
      mid: map.mid || dev.mid,
      vipType: map.vip_type != null ? Number(map.vip_type) : null,
      vipToken: map.vip_token || '',
      nickname: map.nickname || null,
      avatarUrl: null,
      status: 'degraded',
      lastVerifiedAt: null,
      lastRenewedAt: null,
      expiresAt: ts + KG_RENEW_TTL_SEC,
      failReason: null
    };
  }

  let kgRenewMemo = null;
  const kgRenewSeed = Promise.resolve()
    .then(() => host.storage.kvGet('renewBeforeHours'))
    .then((raw) => {
      const n = parseInt(String(raw || '24'), 10);
      kgRenewMemo = isNaN(n) ? 24 : Math.min(72, Math.max(1, n));
    })
    .catch(() => { kgRenewMemo = 24; });

  function getRenewBeforeHours() {
    if (kgRenewMemo !== null) return kgRenewMemo;
    return 24;
  }

  async function loadAccountWithRev() {
    try {
      const entry = await host.storage.secretGetWithRev(ACCOUNT_SECRET_KEY);
      if (entry && entry.value) {
        const parsed = JSON.parse(entry.value);
        if (parsed && parsed.userId && parsed.token) {
          return { cred: parsed, revision: entry.revision || '' };
        }
      }
    } catch (_) {}
    return { cred: null, revision: '' };
  }

  function clearPersonalCaches() {
    cachedMine = null;
    cachedDailyTracks = null;
    cachedNewSongs = null;
    cachedRecommendPlaylists = null;
    for (const k of Object.keys(cachedUserPlaylists)) delete cachedUserPlaylists[k];
  }

  function buildSummary(cred, revision) {
    const renewBeforeHours = getRenewBeforeHours();
    if (!cred || !cred.userId || !cred.token) {
      return {
        loggedIn: false,
        status: 'loggedOut',
        description: '登录酷狗账号后可查看每日推荐、新歌速递、推荐歌单、我喜欢与个人歌单，并支持自动续期',
        supportsRenewal: true,
        canRenew: false,
        renewBeforeHours,
        revision: revision || '',
        loginMethods: LOGIN_METHODS
      };
    }
    const details = {
      '酷狗账号': maskId(cred.userId) || cred.userId,
      '续期能力': '支持 v5/login_by_token 自动续期（提前 ' + renewBeforeHours + ' 小时）'
    };
    if (cred.vipLabel) details['会员状态'] = cred.vipLabel + (cred.vipExpire ? '（至 ' + cred.vipExpire + '）' : '');
    else if (cred.vipType) details['VIP 类型'] = 'VIP ' + cred.vipType;
    if (cred.failReason) details['状态说明'] = cred.failReason;

    return {
      loggedIn: true,
      status: cred.status || 'degraded',
      accountIdMasked: maskId(cred.userId),
      nickname: cred.nickname || '酷狗用户',
      avatarUrl: normalizeCover(cred.avatarUrl, 300),
      description: cred.failReason || (cred.status === 'healthy' ? '酷狗登录态正常，可访问每日推荐、新歌速递与个人歌单' : '已保存登录凭证'),
      details,
      supportsRenewal: true,
      canRenew: true,
      expiresAt: cred.expiresAt || null,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      lastRenewedAt: cred.lastRenewedAt || null,
      renewBeforeHours,
      revision: revision || '',
      loginMethods: LOGIN_METHODS
    };
  }

  // ---------------------------------------------------------------------------
  // Song Mappers & Public Catalog
  // ---------------------------------------------------------------------------

  function mapSearchItem(item) {
    const types = [];
    const _types = {};
    if (item.FileSize) {
      types.push({ type: '128k', size: '', hash: item.FileHash });
      _types['128k'] = { size: '', hash: item.FileHash };
    }
    if (item.HQFileSize && item.HQFileHash) {
      types.push({ type: '320k', size: '', hash: item.HQFileHash });
      _types['320k'] = { size: '', hash: item.HQFileHash };
    }
    if (item.SQFileSize && item.SQFileHash) {
      types.push({ type: 'flac', size: '', hash: item.SQFileHash });
      _types.flac = { size: '', hash: item.SQFileHash };
    }
    if (item.ResFileSize && item.ResFileHash) {
      types.push({ type: 'flac24bit', size: '', hash: item.ResFileHash });
      _types.flac24bit = { size: '', hash: item.ResFileHash };
    }
    if (!types.length && (item.FileHash || item.hash)) {
      const h = item.FileHash || item.hash;
      types.push({ type: '128k', size: '', hash: h });
      _types['128k'] = { size: '', hash: h };
    }

    const singers = Array.isArray(item.Singers) && item.Singers.length
      ? item.Singers.map(s => s.name).filter(Boolean).join('、')
      : (item.SingerName || '未知歌手');
    const title = item.OriSongName
      ? (item.OriSongName + (item.Suffix ? ' ' + item.Suffix : ''))
      : (item.SongName || item.filename || '未知歌曲');
    const hash = item.FileHash || item.hash || '';
    const topQ = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));

    const rawPic = item.Image ||
      item.album_sizable_cover ||
      (item.trans_param && item.trans_param.union_cover) ||
      null;

    return {
      id: 'kg:' + String(item.Audioid || hash),
      sourceId: 'kg',
      title: decodeHtml(title),
      artist: decodeHtml(singers),
      album: decodeHtml(item.AlbumName || ''),
      durationMs: Number(item.Duration || item.duration || 0) * 1000,
      coverUrl: normalizeCover(rawPic, 400),
      quality: topQ,
      pluginExtra: {
        songmid: String(item.Audioid || hash),
        hash,
        albumId: String(item.AlbumID || item.album_id || ''),
        albumAudioId: String(item.MixSongID || ''),
        types,
        _types
      }
    };
  }

  function mapMobileSong(item) {
    const parts = String(item.filename || '').split(' - ');
    const authors = Array.isArray(item.authors)
      ? item.authors.map(a => a.author_name).filter(Boolean).join('、')
      : '';
    const singer = authors || (parts.length > 1 ? parts[0] : '未知歌手');
    const title = item.songname || (parts.length > 1 ? parts.slice(1).join(' - ') : item.filename) || '未知歌曲';
    const rawCover = item.album_sizable_cover ||
      (item.trans_param && item.trans_param.union_cover) ||
      (Array.isArray(item.authors) && item.authors[0] && item.authors[0].sizable_avatar) ||
      null;
    return mapSearchItem({
      Audioid: item.audio_id,
      MixSongID: item.album_audio_id,
      AlbumID: item.album_id,
      AlbumName: item.remark || '',
      SingerName: singer,
      SongName: title,
      Duration: item.duration,
      FileHash: item.hash,
      FileSize: item.filesize,
      HQFileHash: item['320hash'],
      HQFileSize: item['320filesize'],
      SQFileHash: item.sqhash,
      SQFileSize: item.sqfilesize,
      ResFileHash: item.hash_high,
      ResFileSize: item.filesize_high,
      Image: rawCover
    });
  }

  function mapCloudPlaylistSong(item) {
    const audio = (item && item.audio_info) || item || {};
    const rawName = String(item.name || item.filename || '');
    const parts = rawName.split(' - ');
    const singerArr = Array.isArray(item.singerinfo) ? item.singerinfo : [];
    const singer = singerArr.map(s => s.name).filter(Boolean).join('、') ||
      item.author_name ||
      (parts.length > 1 ? parts[0] : '未知歌手');
    const title = item.songname || (parts.length > 1 ? parts.slice(1).join(' - ') : rawName) || '未知歌曲';
    const albumInfo = item.albuminfo || {};
    const cover = item.cover ||
      (item.trans_param && item.trans_param.union_cover) ||
      albumInfo.sizable_cover ||
      null;
    const rawDur = Number(item.timelen || audio.timelength || item.duration || 0);
    const durSec = rawDur > 10000 ? Math.round(rawDur / 1000) : rawDur;
    return mapSearchItem({
      Audioid: item.audio_id || audio.audio_id || item.hash || audio.hash,
      MixSongID: item.mixsongid || item.album_audio_id || '',
      AlbumID: item.album_id || albumInfo.id || '',
      AlbumName: albumInfo.name || item.album_name || '',
      SingerName: singer,
      SongName: title,
      Duration: durSec,
      FileHash: item.hash || audio.hash || '',
      FileSize: Number(item.size || audio.filesize || 1),
      HQFileHash: item['320hash'] || audio.hash_320 || '',
      HQFileSize: Number(item['320filesize'] || audio.filesize_320 || 0),
      SQFileHash: item.sqhash || audio.hash_flac || '',
      SQFileSize: Number(item.sqfilesize || audio.filesize_flac || 0),
      ResFileHash: item.hash_high || audio.hash_high || '',
      ResFileSize: Number(item.filesize_high || audio.filesize_high || 0),
      Image: cover
    });
  }

  function mapRecSong(item) {
    if (!item || typeof item !== 'object') return null;
    const audio = (item.audio_info && typeof item.audio_info === 'object') ? item.audio_info : item;
    const albumInfo = (item.album_info && typeof item.album_info === 'object')
      ? item.album_info
      : ((item.albuminfo && typeof item.albuminfo === 'object') ? item.albuminfo : {});

    function pickHash(keys) {
      for (const src of [item, audio]) {
        for (const k of keys) {
          const v = String((src && src[k]) || '').trim();
          if (v && v !== '0') return v.toUpperCase();
        }
      }
      return '';
    }
    function pickSize(keys) {
      for (const src of [item, audio]) {
        for (const k of keys) {
          const n = Number(src && src[k]);
          if (n > 0) return n;
        }
      }
      return 0;
    }

    let h128 = pickHash(['hash', 'hash_128', 'FileHash', 'fileHash']);
    let s128 = pickSize(['filesize', 'filesize_128', 'size_128', 'FileSize', 'fileSize']);
    let h320 = pickHash(['hash_320', '320hash', 'hqhash', 'HQFileHash', 'hqFileHash']);
    let s320 = pickSize(['filesize_320', '320filesize', 'hqfilesize', 'HQFileSize', 'hqFileSize']);
    let hFlac = pickHash(['hash_flac', 'sqhash', 'SQFileHash', 'sqFileHash', 'flac_hash']);
    let sFlac = pickSize(['filesize_flac', 'sqfilesize', 'SQFileSize', 'sqFileSize']);
    let hHigh = pickHash(['hash_high', 'ResFileHash', 'resFileHash', 'high_hash']);
    let sHigh = pickSize(['filesize_high', 'ResFileSize', 'resFileSize']);

    // Check nested HQ/SQ/Res objects & relate_goods array if present
    const hqObj = item.HQ || audio.HQ || item.hq || audio.hq;
    if (!h320 && hqObj && typeof hqObj === 'object' && hqObj.hash) {
      h320 = String(hqObj.hash).toUpperCase();
      s320 = Number(hqObj.filesize || hqObj.size || 1);
    }
    const sqObj = item.SQ || audio.SQ || item.sq || audio.sq;
    if (!hFlac && sqObj && typeof sqObj === 'object' && sqObj.hash) {
      hFlac = String(sqObj.hash).toUpperCase();
      sFlac = Number(sqObj.filesize || sqObj.size || 1);
    }
    const resObj = item.Res || audio.Res || item.res || audio.res;
    if (!hHigh && resObj && typeof resObj === 'object' && resObj.hash) {
      hHigh = String(resObj.hash).toUpperCase();
      sHigh = Number(resObj.filesize || resObj.size || 1);
    }
    const relateGoods = Array.isArray(item.relate_goods)
      ? item.relate_goods
      : (Array.isArray(audio.relate_goods) ? audio.relate_goods : []);
    for (const g of relateGoods) {
      if (!g || typeof g !== 'object' || !g.hash) continue;
      const lvl = Number(g.level || g.quality || 0);
      const gh = String(g.hash).toUpperCase();
      const gs = Number(g.size || g.filesize || 1);
      if (lvl === 2 && !h128) { h128 = gh; s128 = gs; }
      else if (lvl === 4 && !h320) { h320 = gh; s320 = gs; }
      else if (lvl === 5 && !hFlac) { hFlac = gh; sFlac = gs; }
      else if (lvl >= 6 && !hHigh) { hHigh = gh; sHigh = gs; }
    }

    const baseHash = h128 || h320 || hFlac || hHigh;
    const audioId = String(item.audio_id || audio.audio_id || item.mixsongid || audio.mixsongid || baseHash || '').trim();
    if (!audioId) return null;

    const rawName = String(item.filename || item.name || '');
    const parts = rawName.split(' - ');
    const authorsArr = Array.isArray(item.authors) ? item.authors : (Array.isArray(item.singerinfo) ? item.singerinfo : []);
    const authorsJoined = authorsArr.map(a => a && (a.author_name || a.name)).filter(Boolean).join('、');
    const singer = item.author_name || item.singer_name || item.singername || audio.singername || authorsJoined || (parts.length > 1 ? parts[0] : '未知歌手');
    const title = item.songname || audio.songname || item.ori_audio_name || (parts.length > 1 ? parts.slice(1).join(' - ') : rawName) || '未知歌曲';
    const albumName = item.album_name || audio.album_name || albumInfo.album_name || albumInfo.name || '';
    const rawDur = Number(item.time_length || item.timelength || item.timelen || item.duration || audio.timelength || audio.duration || 0);
    const durSec = rawDur > 10000 ? Math.round(rawDur / 1000) : rawDur;
    const rawCover = item.sizable_cover ||
      item.cover ||
      item.image ||
      audio.image ||
      item.album_sizable_cover ||
      albumInfo.sizable_cover ||
      (item.trans_param && item.trans_param.union_cover) ||
      (audio.trans_param && audio.trans_param.union_cover) ||
      null;

    return mapSearchItem({
      Audioid: audioId,
      MixSongID: item.album_audio_id || audio.album_audio_id || item.mixsongid || audio.mixsongid || '',
      AlbumID: item.album_id || audio.album_id || albumInfo.album_id || albumInfo.id || '',
      AlbumName: albumName,
      SingerName: singer,
      SongName: title,
      Duration: durSec,
      FileHash: baseHash,
      FileSize: s128 || (baseHash ? 1 : 0),
      HQFileHash: h320,
      HQFileSize: s320 || (h320 ? 1 : 0),
      SQFileHash: hFlac,
      SQFileSize: sFlac || (hFlac ? 1 : 0),
      ResFileHash: hHigh,
      ResFileSize: sHigh || (hHigh ? 1 : 0),
      Image: rawCover
    });
  }

  async function fetchRankChunk(rankId, apiPage, pageSize) {
    const resp = await host.net.request({
      url: 'http://mobilecdnbj.kugou.com/api/v3/rank/song?version=9108&ranktype=1&plat=0&pagesize=' + (pageSize || KG_API_LIMIT) + '&area_code=1&page=' + apiPage + '&rankid=' + encodeURIComponent(rankId) + '&with_res_tag=0&show_portrait_mv=1',
      method: 'GET'
    });
    const data = (resp.body && resp.body.data) || {};
    const list = (data.info || []).map(mapMobileSong);
    return { list, total: Number(data.total || 0) };
  }

  async function fetchBoardPreview(rankId, count) {
    const idStr = String(rankId || '8888');
    const cached = cachedBoards[idStr + '|1'];
    if (cached && cached.tracks.length) return cached.tracks.slice(0, count || 10);
    const chunk = await fetchRankChunk(idStr, 1, count || 10);
    return chunk.list;
  }

  async function fetchBoardPage(rankId, page) {
    const idStr = String(rankId || '8888');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = idStr + '|' + pg;
    if (cachedBoards[cacheKey] && cachedBoards[cacheKey].tracks.length) {
      return cachedBoards[cacheKey];
    }

    const firstApiPage = (pg - 1) * KG_VIEW_PAGES + 1;
    const startOffset = (pg - 1) * KG_VIEW_SIZE;
    const first = await fetchRankChunk(idStr, firstApiPage, KG_API_LIMIT);
    const tracks = first.list.slice();
    const total = Math.max(first.total, startOffset + tracks.length);
    const totalApiPages = Math.ceil(total / KG_API_LIMIT);
    const lastApiPage = Math.min(totalApiPages, firstApiPage + KG_VIEW_PAGES - 1);

    if (lastApiPage > firstApiPage && first.list.length >= KG_API_LIMIT) {
      const extraPages = [];
      for (let p = firstApiPage + 1; p <= lastApiPage; p++) extraPages.push(p);
      const extraChunks = await Promise.all(
        extraPages.map(p => fetchRankChunk(idStr, p, KG_API_LIMIT).catch(() => ({ list: [], total: 0 })))
      );
      for (const chunk of extraChunks) {
        for (const t of chunk.list) tracks.push(t);
      }
    }

    const totalPages = Math.max(1, Math.ceil(total / KG_VIEW_SIZE));
    const detail = { tracks, total: Math.max(total, startOffset + tracks.length), page: pg, startOffset, totalPages };
    if (tracks.length) cachedBoards[cacheKey] = detail;
    return detail;
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const resp = await host.net.request({
        url: 'http://www2.kugou.kugou.com/yueku/v9/special/getSpecial?is_smarty=1&',
        method: 'GET'
      });
      const data = resp.body && resp.body.status === 1 && resp.body.data;
      if (data) {
        if (data.hotTag && data.hotTag.status === 1 && data.hotTag.data) {
          const parsedHot = [];
          for (const k of Object.keys(data.hotTag.data)) {
            const t = data.hotTag.data[k];
            if (t && t.special_id && t.special_name) {
              parsedHot.push({ id: String(t.special_id), name: decodeHtml(t.special_name) });
            }
          }
          if (parsedHot.length) hotTag = parsedHot;
        }
        if (data.tagids && typeof data.tagids === 'object') {
          for (const groupName of Object.keys(data.tagids)) {
            const items = (data.tagids[groupName] && data.tagids[groupName].data) || [];
            if (!items.length) continue;
            groups.push({
              name: decodeHtml(groupName),
              list: items.map(t => ({
                id: String(t.id),
                name: decodeHtml(t.name)
              }))
            });
          }
        }
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  function mapSpecialEntry(item) {
    return {
      id: String(item.specialid),
      name: decodeHtml(item.specialname || '未命名歌单'),
      author: decodeHtml(item.nickname || ''),
      playCount: formatPlayCount(item.total_play_count || item.play_count || item.playcount),
      coverUrl: normalizeCover(item.img || item.imgurl, 400),
      total: Number(item.songcount || 0),
      desc: decodeHtml(item.intro || '')
    };
  }

  async function fetchSongListSquare(sortId, tagId, page) {
    const sId = String(sortId || '5');
    const tId = String(tagId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = sId + '|' + tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const listReq = host.net.request({
      url: 'http://www2.kugou.kugou.com/yueku/v9/special/getSpecial?is_ajax=1&cdn=cdn&t=' + encodeURIComponent(sId) + '&c=' + encodeURIComponent(tId) + '&p=' + pg,
      method: 'GET'
    });

    const recReq = (!tId && pg === 1 && sId === '5')
      ? host.net.request({
          url: 'http://everydayrec.service.kugou.com/guess_special_recommend',
          method: 'POST',
          headers: {
            'User-Agent': 'KuGou2012-8275-web_browser_event_handler',
            'Content-Type': 'application/json'
          },
          body: {
            appid: 1001,
            clienttime: 1566798337219,
            clientver: 8275,
            key: 'f1f93580115bb106680d2375f8032d96',
            mid: '21511157a05844bd085308bc76ef3343',
            platform: 'pc',
            userid: '262643156',
            return_min: 6,
            return_max: 10
          }
        }).catch(() => null)
      : Promise.resolve(null);

    const [listResp, recResp] = await Promise.all([listReq, recReq]);
    const list = [];
    const seen = new Set();

    const recList = (recResp && recResp.body && recResp.body.status === 1 && recResp.body.data && recResp.body.data.special_list) || [];
    for (const item of recList) {
      if (!item || !item.specialid || seen.has(String(item.specialid))) continue;
      seen.add(String(item.specialid));
      list.push(mapSpecialEntry(item));
    }

    const rawList = (listResp && listResp.body && listResp.body.special_db) || [];
    for (const item of rawList) {
      if (!item || !item.specialid || seen.has(String(item.specialid))) continue;
      seen.add(String(item.specialid));
      list.push(mapSpecialEntry(item));
    }

    const result = { list, page: pg, hasMore: rawList.length >= 20 };
    if (list.length) cachedSquares[cacheKey] = result;
    return result;
  }

  async function fetchGatewayMusicInfos(hashes) {
    if (!hashes.length) return [];
    const chunks = [];
    for (let i = 0; i < hashes.length; i += 100) {
      chunks.push(hashes.slice(i, i + 100));
    }
    const batchResults = await Promise.all(
      chunks.map(async slice => {
        try {
          const resp = await host.net.request({
            url: 'https://gateway.kugou.com/v2/album_audio/audio',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'KG-THash': '13a3164',
              'KG-RC': '1',
              'KG-Fake': '0',
              'KG-RF': '00869891',
              'User-Agent': 'Android712-AndroidPhone-11451-376-0-FeeCacheUpdate-wifi',
              'x-router': 'kmr.service.kugou.com'
            },
            body: {
              area_code: '1',
              show_privilege: 1,
              show_album_info: '1',
              is_publish: '',
              appid: 1005,
              clientver: 11451,
              mid: '1',
              dfid: '-',
              clienttime: Date.now(),
              key: KG_SALT,
              fields: 'album_info,author_name,audio_info,ori_audio_name,base,songname',
              data: slice.map(h => ({ hash: h }))
            }
          });
          const rows = (resp.body && resp.body.data) || [];
          const out = [];
          for (const row of rows) {
            const item = Array.isArray(row) ? row[0] : row;
            if (!item || !item.audio_info) continue;
            const ai = item.audio_info;
            const al = item.album_info || {};
            out.push(mapSearchItem({
              Audioid: ai.audio_id,
              MixSongID: ai.audio_group_id,
              AlbumID: al.album_id,
              AlbumName: al.album_name || '',
              SingerName: item.author_name || '未知歌手',
              SongName: item.songname || item.ori_audio_name || '未知歌曲',
              Duration: Math.round(Number(ai.timelength || 0) / 1000),
              FileHash: ai.hash,
              FileSize: Number(ai.filesize || 0),
              HQFileHash: ai.hash_320,
              HQFileSize: Number(ai.filesize_320 || 0),
              SQFileHash: ai.hash_flac,
              SQFileSize: Number(ai.filesize_flac || 0),
              ResFileHash: ai.hash_high,
              ResFileSize: Number(ai.filesize_high || 0),
              Image: al.sizable_cover || null
            }));
          }
          return out;
        } catch (_) {
          return [];
        }
      })
    );
    const tracks = [];
    for (const part of batchResults) {
      for (const t of part) tracks.push(t);
    }
    return tracks;
  }

  async function fetchSpecialSongChunk(sid, apiPage) {
    const resp = await host.net.request({
      url: 'http://mobilecdnbj.kugou.com/api/v3/special/song?plat=0&page=' + apiPage + '&pagesize=' + KG_API_LIMIT + '&version=9108&specialid=' + encodeURIComponent(sid) + '&with_res_tag=0',
      method: 'GET'
    });
    const data = (resp.body && resp.body.data) || {};
    return {
      list: (data.info || []).map(mapMobileSong),
      total: Number(data.total || 0)
    };
  }

  async function fetchPlaylistDetailPage(specialId, page, fallbackMeta) {
    const sid = String(specialId).replace(/^id_/, '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = sid + '|' + pg;
    if (cachedPlaylists[cacheKey] && cachedPlaylists[cacheKey].tracks.length) {
      return cachedPlaylists[cacheKey];
    }

    let info = cachedPlaylistInfo[sid] || {
      id: sid,
      name: (fallbackMeta && fallbackMeta.name) || '酷狗歌单',
      coverUrl: normalizeCover(fallbackMeta && fallbackMeta.coverUrl, 400),
      author: (fallbackMeta && fallbackMeta.author) || '',
      playCount: (fallbackMeta && fallbackMeta.playCount) || '',
      desc: (fallbackMeta && fallbackMeta.desc) || '',
      total: 0
    };
    let tracks = [];
    const firstApiPage = (pg - 1) * KG_VIEW_PAGES + 1;
    const startOffset = (pg - 1) * KG_VIEW_SIZE;
    let total = 0;

    try {
      const [firstChunk, infoResp] = await Promise.all([
        fetchSpecialSongChunk(sid, firstApiPage),
        cachedPlaylistInfo[sid]
          ? Promise.resolve(null)
          : host.net.request({
              url: 'http://mobilecdnbj.kugou.com/api/v5/special/info?specialid=' + encodeURIComponent(sid),
              method: 'GET'
            }).catch(() => null)
      ]);
      const spInfo = infoResp && infoResp.body && infoResp.body.data;
      if (spInfo) {
        info = {
          id: sid,
          name: decodeHtml(spInfo.specialname || info.name),
          coverUrl: normalizeCover(spInfo.imgurl, 400) || info.coverUrl,
          author: decodeHtml(spInfo.nickname || info.author),
          playCount: formatPlayCount(spInfo.playcount) || info.playCount,
          desc: decodeHtml(spInfo.intro || info.desc).replace(/\s+/g, ' ').trim(),
          total: Number(spInfo.songcount || 0)
        };
        cachedPlaylistInfo[sid] = info;
      }

      if (firstChunk.list.length) {
        tracks = firstChunk.list.slice();
        total = Math.max(firstChunk.total, info.total || 0, startOffset + tracks.length);
        const totalApiPages = Math.ceil(total / KG_API_LIMIT);
        const lastApiPage = Math.min(totalApiPages, firstApiPage + KG_VIEW_PAGES - 1);
        if (lastApiPage > firstApiPage && firstChunk.list.length >= KG_API_LIMIT) {
          const extraPages = [];
          for (let p = firstApiPage + 1; p <= lastApiPage; p++) extraPages.push(p);
          const extraChunks = await Promise.all(
            extraPages.map(p => fetchSpecialSongChunk(sid, p).catch(() => ({ list: [], total: 0 })))
          );
          for (const chunk of extraChunks) {
            for (const t of chunk.list) tracks.push(t);
          }
        }
      }
    } catch (_) {}

    if (!tracks.length) {
      try {
        const htmlResp = await host.net.request({
          url: 'http://www2.kugou.kugou.com/yueku/v9/special/single/' + encodeURIComponent(sid) + '-5-9999.html',
          method: 'GET'
        });
        const html = htmlResp.bodyText || '';
        const m = /global\.data = (\[.+\]);/.exec(html);
        if (m) {
          const parsed = JSON.parse(m[1]);
          const allHashes = parsed.map(x => x && x.hash).filter(Boolean);
          total = allHashes.length;
          const pageHashes = allHashes.slice(startOffset, startOffset + KG_VIEW_SIZE);
          if (pageHashes.length) {
            tracks = await fetchGatewayMusicInfos(pageHashes);
          }
        }
      } catch (_) {}
    }

    total = Math.max(total, info.total || 0, startOffset + tracks.length);
    info = Object.assign({}, info, { total });
    const totalPages = Math.max(1, Math.ceil(total / KG_VIEW_SIZE));
    const detail = { info, tracks, total, page: pg, startOffset, totalPages };
    if (tracks.length) cachedPlaylists[cacheKey] = detail;
    return detail;
  }

  // ---------------------------------------------------------------------------
  // Personal Library Fetchers (v7/get_all_list + pubsongs/v2)
  // ---------------------------------------------------------------------------

  async function fetchUserPlaylistGroups(cred) {
    const device = { dfid: cred.dfid, mid: cred.mid };
    const resp = await kgSignedPost(
      'https://gateway.kugou.com/v7/get_all_list',
      device,
      {
        userid: cred.userId,
        token: cred.token,
        total_ver: 979,
        type: 2,
        page: 1,
        pagesize: 100
      },
      {
        plat: 1,
        userid: isNaN(Number(cred.userId)) ? cred.userId : Number(cred.userId),
        token: cred.token
      },
      { 'x-router': 'cloudlist.service.kugou.com' }
    );
    const root = resp.body || {};
    if (!kgIsOk(root)) {
      const err = new Error(kgErrMsg(root, '读取酷狗个人歌单失败'));
      err.errorCode = root.error_code;
      throw err;
    }
    const rawInfo = (root.data && Array.isArray(root.data.info)) ? root.data.info : [];
    const myUid = String(cred.userId);
    let favorite = null;
    const created = [];
    const collected = [];
    for (const item of rawInfo) {
      const listId = Number(item.listid || 0);
      const creatorUid = String(item.list_create_userid || '');
      const gid = String(item.global_collection_id || listId || '');
      if (!gid) continue;
      const listVer = Number(item.list_ver || 0);
      if (listId) cachedKgListVer[String(listId)] = listVer;
      const isFav = Number(item.is_def) === 2;
      const isCol = (creatorUid && creatorUid !== '0' && creatorUid !== myUid) || Number(item.type) === 1;
      const pl = {
        id: gid,
        globalCollectionId: gid,
        listId,
        listVer,
        name: decodeHtml(item.name || '酷狗歌单'),
        coverUrl: normalizeCover(item.pic, 400),
        total: Number(item.count || 0),
        desc: decodeHtml(item.intro || ''),
        isFavorites: isFav,
        isCollected: isCol
      };
      if (isFav) favorite = pl;
      else if (isCol) collected.push(pl);
      else created.push(pl);
    }
    if (!favorite) {
      favorite = created.find(p => p.listId === 2 || p.name === '我喜欢') || null;
    }
    return { favorite, created, collected };
  }

  async function fetchMineData(force) {
    if (!force && cachedMine) return cachedMine;
    const { cred } = await loadAccountWithRev();
    if (!cred) return { loggedIn: false };
    try {
      const groups = await fetchUserPlaylistGroups(cred);
      cachedMine = {
        loggedIn: true,
        cred,
        favorite: groups.favorite,
        created: groups.created,
        collected: groups.collected,
        error: null
      };
    } catch (e) {
      cachedMine = {
        loggedIn: true,
        cred,
        favorite: null,
        created: [],
        collected: [],
        error: String(e && e.message || e)
      };
    }
    return cachedMine;
  }

  async function fetchUserPlaylistSongs(globalCollectionId, page, fallbackMeta) {
    const gid = String(globalCollectionId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = gid + '|' + pg;
    if (cachedUserPlaylists[cacheKey] && cachedUserPlaylists[cacheKey].tracks.length) {
      return cachedUserPlaylists[cacheKey];
    }
    const { cred } = await loadAccountWithRev();
    if (!cred) return { info: fallbackMeta || { id: gid, name: '酷狗歌单' }, tracks: [], page: pg };
    const device = { dfid: cred.dfid, mid: cred.mid };
    let tracks = [];
    // If we have a numeric listId for an owned/private list, try Concept v4/get_list_all_file when public lookup fails or is private
    const listIdNum = Number((fallbackMeta && fallbackMeta.listId) || 0);
    try {
      const pageSize = 500;
      const params = Object.assign(defaultDeviceParams(device), {
        area_code: 1,
        begin_idx: (pg - 1) * pageSize,
        plat: 1,
        type: 1,
        mode: 1,
        personal_switch: 1,
        extend_fields: 'abtags,hot_cmt,popularization',
        pagesize: pageSize,
        global_collection_id: gid
      });
      const resp = await kgSignedGet(
        'https://gateway.kugou.com/pubsongs/v2/get_other_list_file_nofilt',
        device,
        params
      );
      const root = resp.body || {};
      const songs = (root.data && Array.isArray(root.data.songs)) ? root.data.songs : [];
      tracks = songs.map(mapCloudPlaylistSong);
    } catch (_) {}
    if (!tracks.length && listIdNum > 0) {
      try {
        const privRows = await fetchPrivatePlaylistTracks(cred, listIdNum, pg);
        tracks = privRows.map(mapCloudPlaylistSong);
      } catch (_) {}
    }
    const detail = {
      info: {
        id: gid,
        name: (fallbackMeta && fallbackMeta.name) || '酷狗歌单',
        coverUrl: normalizeCover(fallbackMeta && fallbackMeta.coverUrl, 400),
        total: tracks.length
      },
      tracks,
      page: pg
    };
    if (tracks.length) cachedUserPlaylists[cacheKey] = detail;
    return detail;
  }

  // ---------------------------------------------------------------------------
  // Logged-In Recommendations (Daily Recommend, New Songs, Recommend Playlists)
  // ---------------------------------------------------------------------------

  async function fetchDailyTracks(force) {
    if (!force && cachedDailyTracks && cachedDailyTracks.length) {
      return cachedDailyTracks;
    }
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const device = { dfid: cred.dfid, mid: cred.mid };
    const ts = nowSec();
    const uid = Number(cred.userId) || 0;
    const params = {
      dfid: cred.dfid,
      mid: cred.mid,
      uuid: '-',
      appid: KG_APPID,
      clientver: KG_CLIENTVER,
      clienttime: ts,
      platform: 'ios',
      userid: uid
    };
    const resp = await kgSignedPostExact(
      'https://gateway.kugou.com/everyday_song_recommend',
      device,
      params,
      null,
      false,
      {
        'x-router': 'everydayrec.service.kugou.com',
        dfid: cred.dfid,
        mid: cred.mid,
        clienttime: String(ts),
        Cookie: buildKgCookie(cred)
      }
    );
    const root = resp.body || {};
    if (!kgIsOk(root)) return [];
    const data = (root.data && typeof root.data === 'object') ? root.data : {};
    const raw =
      (Array.isArray(data.song_list) && data.song_list) ||
      (Array.isArray(data.songs) && data.songs) ||
      (Array.isArray(data.list) && data.list) ||
      [];
    const mapped = raw.map(mapRecSong).filter(Boolean);
    if (mapped.length) cachedDailyTracks = mapped;
    return mapped;
  }

  async function fetchNewSongs(force) {
    if (!force && cachedNewSongs && cachedNewSongs.length) {
      return cachedNewSongs;
    }
    const { cred } = await loadAccountWithRev();
    if (!cred) return [];
    const device = { dfid: cred.dfid, mid: cred.mid };
    const uid = Number(cred.userId) || 0;
    const params = Object.assign(defaultDeviceParams(device), {
      token: cred.token,
      userid: uid
    });
    const body = {
      rank_id: 21608,
      userid: uid,
      page: 1,
      pagesize: 30,
      tags: []
    };
    const resp = await kgSignedPostExact(
      'https://gateway.kugou.com/musicadservice/container/v1/newsong_publish',
      device,
      params,
      body,
      true,
      { Cookie: buildKgCookie(cred) }
    );
    const root = resp.body || {};
    if (!kgIsOk(root)) return [];
    const data = root.data;
    const raw = Array.isArray(data)
      ? data
      : ((data && Array.isArray(data.songs) && data.songs) ||
         (data && Array.isArray(data.song_list) && data.song_list) ||
         []);
    const mapped = raw.map(mapRecSong).filter(Boolean);
    if (mapped.length) cachedNewSongs = mapped;
    return mapped;
  }

  async function fetchRecommendPlaylists(force) {
    if (!force && cachedRecommendPlaylists && cachedRecommendPlaylists.length) {
      return cachedRecommendPlaylists;
    }
    const { cred } = await loadAccountWithRev();
    const uid = (cred && cred.userId) ? String(cred.userId) : '262643156';
    const mid = (cred && cred.mid) ? String(cred.mid) : '21511157a05844bd085308bc76ef3343';

    const recReq = host.net.request({
      url: 'http://everydayrec.service.kugou.com/guess_special_recommend',
      method: 'POST',
      headers: {
        'User-Agent': 'KuGou2012-8275-web_browser_event_handler',
        'Content-Type': 'application/json',
        ...(cred ? { Cookie: buildKgCookie(cred) } : {})
      },
      body: {
        appid: 1001,
        clienttime: Date.now(),
        clientver: 8275,
        key: 'f1f93580115bb106680d2375f8032d96',
        mid,
        platform: 'pc',
        userid: uid,
        return_min: 10,
        return_max: 16
      }
    }).catch(() => null);

    const sqReq = host.net.request({
      url: 'http://www2.kugou.kugou.com/yueku/v9/special/getSpecial?is_ajax=1&cdn=cdn&t=5&c=&p=1',
      method: 'GET'
    }).catch(() => null);

    const [recResp, sqResp] = await Promise.all([recReq, sqReq]);
    const list = [];
    const seen = new Set();

    const recList = (recResp && recResp.body && recResp.body.status === 1 && recResp.body.data && recResp.body.data.special_list) || [];
    for (const item of recList) {
      if (!item || !item.specialid || seen.has(String(item.specialid))) continue;
      seen.add(String(item.specialid));
      list.push(mapSpecialEntry(item));
    }
    const rawList = (sqResp && sqResp.body && sqResp.body.special_db) || [];
    for (const item of rawList) {
      if (!item || !item.specialid || seen.has(String(item.specialid))) continue;
      seen.add(String(item.specialid));
      list.push(mapSpecialEntry(item));
      if (list.length >= 24) break;
    }
    if (list.length) cachedRecommendPlaylists = list;
    return list;
  }

  // ---------------------------------------------------------------------------
  // SDUI Builders
  // ---------------------------------------------------------------------------

  function buildModeChips(mode) {
    return {
      id: 'kg_mode_chips',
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
          id: 'mode_fm',
          label: '私人 FM',
          selected: mode === 'fm',
          actionId: 'openPersonalFm',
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
          label: '官方排行榜',
          selected: mode === 'boards',
          actionId: 'selectBoard',
          payload: { rankId: '8888' }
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
    const loggedIn = Boolean(cred && cred.userId && cred.token);
    const blocks = [buildModeChips('recommend')];

    if (!loggedIn) {
      const recPlaylists = await fetchRecommendPlaylists(force).catch(() => []);
      blocks.push({
        id: 'kg_rec_login_banner',
        type: 'grouped_cards',
        title: '登录解锁酷狗音乐专属推荐',
        items: [
          {
            id: 'kg_rec_login_btn',
            title: '登录酷狗音乐账号',
            subtitle: '解锁每日推荐歌曲、新歌速递、个性化推荐歌单、我喜欢与自建歌单同步',
            actionId: 'openAccountPanel',
            payload: {},
            presentation: { badges: [{ text: '立即登录' }] }
          }
        ]
      });
      if (recPlaylists.length) {
        blocks.push({
          id: 'kg_pub_rec_grid',
          type: 'dial_grid',
          title: '热门歌单推荐',
          columns: 3,
          items: recPlaylists.slice(0, 12).map(pl => ({
            id: 'pl_' + pl.id,
            title: pl.name,
            subtitle: pl.author || (pl.total ? pl.total + '首' : ''),
            coverUrl: pl.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, author: pl.author, playCount: pl.playCount, desc: pl.desc, origin: 'recommend' },
            presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
          }))
        });
      }
      return {
        id: 'kg_recommend_guest',
        title: '酷狗音乐 · 为你推荐',
        subtitle: '登录后解锁每日推荐与新歌速递',
        headerActions: [
          { id: 'openAccountPanel', label: '登录账号', iconName: 'person', isPrimary: true }
        ],
        blocks
      };
    }

    const [dailySongs, newSongs, recPlaylists] = await Promise.all([
      fetchDailyTracks(force).catch(() => []),
      fetchNewSongs(force).catch(() => []),
      fetchRecommendPlaylists(force).catch(() => [])
    ]);

    blocks.push({
      id: 'kg_rec_entries',
      type: 'chips_bar',
      title: '专属功能入口',
      chips: [
        { id: 'ent_fm', label: '私人 FM · ' + formatKgFmPreferenceLabel(loadKgFmPrefs()), selected: false, actionId: 'openPersonalFm', payload: {} },
        { id: 'ent_daily', label: '每日推荐' + (dailySongs.length ? ' (' + dailySongs.length + ')' : ''), selected: false, actionId: 'openDailyRecommend', payload: {} },
        { id: 'ent_new', label: '新歌速递' + (newSongs.length ? ' (' + newSongs.length + ')' : ''), selected: false, actionId: 'openNewSongs', payload: {} },
        { id: 'ent_rec_pl', label: '推荐歌单', selected: false, actionId: 'openRecommendPlaylists', payload: {} },
        { id: 'ent_mine', label: '我的歌单', selected: false, actionId: 'openMine', payload: {} }
      ]
    });

    if (dailySongs.length) {
      blocks.push({
        id: 'kg_rec_daily_preview',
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
          id: 'kg_rec_daily_more',
          type: 'chips_bar',
          chips: [
            { id: 'daily_play_all', label: '▶ 播放全部日推 (' + dailySongs.length + '首)', selected: true, actionId: 'playDailyTrack', payload: { index: 0 } },
            { id: 'daily_view_all', label: '查看全部每日推荐 →', selected: false, actionId: 'openDailyRecommend', payload: {} }
          ]
        });
      }
    }

    if (recPlaylists.length) {
      blocks.push({
        id: 'kg_rec_playlists_grid',
        type: 'dial_grid',
        title: '为你推荐歌单（' + recPlaylists.length + '）',
        columns: 3,
        items: recPlaylists.slice(0, 12).map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author || (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, author: pl.author, playCount: pl.playCount, desc: pl.desc, origin: 'recommend' },
          presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
        }))
      });
    }

    if (newSongs.length) {
      blocks.push({
        id: 'kg_rec_newsongs_shelf',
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
      id: 'kg_recommend_page',
      title: '酷狗音乐 · 为你推荐',
      subtitle: (cred.nickname ? cred.nickname + ' 的专属推荐' : '已登录'),
      headerActions: [
        ...(dailySongs.length
          ? [{ id: 'playDailyTrack', label: '播放日推', iconName: 'play', isPrimary: true, payload: { index: 0 } }]
          : []),
        { id: 'openRecommend', label: '刷新', iconName: 'refresh', payload: { force: true } }
      ],
      blocks
    };
  }

  function buildDailyRecommendPage(tracks) {
    const list = tracks || [];
    return {
      id: 'kg_daily_page',
      title: '酷狗音乐 · 每日推荐',
      subtitle: '根据你的听歌口味每日更新（共 ' + list.length + ' 首）',
      headerActions: [
        { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} },
        ...(list.length
          ? [{ id: 'playDailyTrack', label: '播放全部（' + list.length + '首）', iconName: 'play', isPrimary: true, payload: { index: 0 } }]
          : []),
        { id: 'openDailyRecommend', label: '刷新', iconName: 'refresh', payload: { force: true } }
      ],
      blocks: [
        list.length
          ? {
              id: 'kg_daily_list',
              type: 'media_list',
              title: '今日推荐歌曲（' + list.length + ' 首）',
              items: list.map((t, i) => ({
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
            }
          : {
              id: 'kg_daily_empty',
              type: 'empty_state',
              title: '每日推荐暂未返回歌曲',
              subtitle: '请确认酷狗账号登录态有效后刷新重试'
            }
      ]
    };
  }

  function buildNewSongsPage(tracks) {
    const list = tracks || [];
    return {
      id: 'kg_newsongs_page',
      title: '酷狗音乐 · 新歌速递',
      subtitle: '共 ' + list.length + ' 首新歌',
      headerActions: [
        { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} },
        ...(list.length
          ? [{ id: 'playNewSongTrack', label: '播放全部（' + list.length + '首）', iconName: 'play', isPrimary: true, payload: { index: 0 } }]
          : []),
        { id: 'openNewSongs', label: '刷新', iconName: 'refresh', payload: { force: true } }
      ],
      blocks: [
        list.length
          ? {
              id: 'kg_newsongs_list',
              type: 'media_list',
              title: '最新发行（' + list.length + ' 首）',
              items: list.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: 'playNewSongTrack',
                payload: { index: i },
                presentation: {
                  badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
                }
              }))
            }
          : {
              id: 'kg_newsongs_empty',
              type: 'empty_state',
              title: '新歌速递暂未返回歌曲',
              subtitle: '请检查网络或登录态后重试'
            }
      ]
    };
  }

  function buildRecommendPlaylistsPage(playlists) {
    const list = playlists || [];
    return {
      id: 'kg_rec_playlists_page',
      title: '酷狗音乐 · 推荐歌单',
      subtitle: '为你精选 ' + list.length + ' 张歌单',
      headerActions: [
        { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} },
        { id: 'openRecommendPlaylists', label: '换一批', iconName: 'refresh', payload: { force: true } }
      ],
      blocks: [
        list.length
          ? {
              id: 'kg_rec_pl_all',
              type: 'dial_grid',
              title: '个性化推荐歌单',
              columns: 3,
              items: list.map(pl => ({
                id: 'pl_' + pl.id,
                title: pl.name,
                subtitle: pl.author || (pl.total ? pl.total + '首' : ''),
                coverUrl: pl.coverUrl,
                actionId: 'openPlaylist',
                payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, author: pl.author, playCount: pl.playCount, desc: pl.desc, origin: 'recommend' },
                presentation: { badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : [] }
              }))
            }
          : {
              id: 'kg_rec_pl_empty',
              type: 'empty_state',
              title: '推荐歌单为空',
              subtitle: '请稍后刷新重试'
            }
      ]
    };
  }

  function buildMinePage(mine) {
    const blocks = [buildModeChips('mine')];
    if (!mine || !mine.loggedIn) {
      blocks.push({
        id: 'kg_mine_login_prompt',
        type: 'empty_state',
        title: '登录酷狗音乐账号',
        subtitle: '支持手机号验证码（自动触发腾讯安全验证）或 Cookie 导入，登录后自动续期并同步个人歌单'
      });
      blocks.push({
        id: 'kg_mine_login_actions',
        type: 'chips_bar',
        title: '选择登录方式',
        chips: LOGIN_METHODS.map(m => ({
          id: 'login_' + m.id,
          label: m.label,
          selected: m.id === 'phone_sms',
          actionId: 'startAccountLogin',
          payload: { method: m.id }
        }))
      });
      return {
        id: 'kg_mine_logged_out',
        title: '酷狗音乐 · 我的歌单',
        subtitle: '未登录',
        headerActions: [
          { id: 'openAccountPanel', label: '账号管理', iconName: 'person', isPrimary: true }
        ],
        blocks
      };
    }

    const cred = mine.cred || {};
    blocks.push({
      id: 'kg_mine_hero',
      type: 'hero_banner',
      items: [
        {
          id: 'kg_account_card',
          title: cred.nickname || '酷狗用户',
          subtitle: maskId(cred.userId) +
            ' · 自建 ' + ((mine.created && mine.created.length) || 0) +
            ' · 收藏 ' + ((mine.collected && mine.collected.length) || 0),
          coverUrl: normalizeCover(cred.avatarUrl, 300) || (mine.favorite && mine.favorite.coverUrl) || null,
          actionId: 'openAccountPanel',
          payload: {},
          presentation: {
            badges: [{ text: cred.status === 'healthy' ? '正常 · 自动续期' : (cred.status === 'expired' ? '登录已失效' : '待校验') }]
          }
        }
      ]
    });

    const quickChips = [];
    if (mine.favorite) {
      quickChips.push({
        id: 'kg_liked',
        label: '我喜欢的音乐 (' + mine.favorite.total + ')',
        selected: true,
        actionId: 'openUserPlaylist',
        payload: {
          globalCollectionId: mine.favorite.globalCollectionId,
          listId: mine.favorite.listId,
          name: mine.favorite.name || '我喜欢的音乐',
          coverUrl: mine.favorite.coverUrl
        }
      });
    }
    quickChips.push(
      { id: 'kg_mine_fm', label: '私人 FM（偏好）', selected: false, actionId: 'openPersonalFm', payload: {} },
      { id: 'kg_mine_daily', label: '每日推荐', selected: false, actionId: 'openDailyRecommend', payload: {} },
      { id: 'kg_mine_recent', label: '最近播放', selected: false, actionId: 'openRecentHistory', payload: {} },
      { id: 'kg_mine_rank', label: '听歌排行', selected: false, actionId: 'openListenRank', payload: { week: true } },
      { id: 'kg_mine_artists', label: '关注歌手', selected: false, actionId: 'openFollowedArtists', payload: {} },
      { id: 'kg_mine_cloud', label: '酷狗云盘', selected: false, actionId: 'openCloudDisk', payload: {} },
      { id: 'kg_mine_new', label: '新歌速递', selected: false, actionId: 'openNewSongs', payload: {} },
      { id: 'kg_mine_rec_pl', label: '推荐歌单', selected: false, actionId: 'openRecommendPlaylists', payload: {} },
      { id: 'kg_mine_refresh', label: '刷新歌单', selected: false, actionId: 'openMine', payload: { force: true } }
    );
    blocks.push({ id: 'kg_mine_quick', type: 'chips_bar', title: '快捷入口', chips: quickChips });

    if (mine.error) {
      blocks.push({
        id: 'kg_mine_error',
        type: 'empty_state',
        title: '个人歌单加载受限',
        subtitle: mine.error
      });
    }

    if (mine.created && mine.created.length) {
      blocks.push({
        id: 'kg_mine_created',
        type: 'dial_grid',
        title: '自建歌单（' + mine.created.length + '）',
        columns: 3,
        items: mine.created.map(pl => ({
          id: 'upl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + '首' : '自建歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openUserPlaylist',
          payload: { globalCollectionId: pl.globalCollectionId, listId: pl.listId, name: pl.name, coverUrl: pl.coverUrl }
        }))
      });
    }

    if (mine.collected && mine.collected.length) {
      blocks.push({
        id: 'kg_mine_collected',
        type: 'dial_grid',
        title: '收藏歌单（' + mine.collected.length + '）',
        columns: 3,
        items: mine.collected.map(pl => ({
          id: 'upl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + '首' : '收藏歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openUserPlaylist',
          payload: { globalCollectionId: pl.globalCollectionId, listId: pl.listId, name: pl.name, coverUrl: pl.coverUrl }
        }))
      });
    }

    return {
      id: 'kg_mine_page',
      title: '酷狗音乐 · 我的歌单',
      subtitle: cred.nickname || '已登录',
      headerActions: [
        { id: 'openAccountPanel', label: '账号管理', iconName: 'person' }
      ],
      blocks
    };
  }

  async function buildPersonalFmPage(opts) {
    const options = opts || {};
    const { cred } = await loadAccountWithRev();
    const loggedIn = Boolean(cred && cred.userId && cred.token);
    const prefs = normalizeKgFmPrefs(options.prefs || loadKgFmPrefs());
    const scenes = await fetchKgSceneRadioConfig(cred, Boolean(options.forceScenes)).catch(() => []);

    let tracks = Array.isArray(options.tracks) ? options.tracks : null;
    if (!tracks) {
      if (prefs.sceneTagId > 0 || loggedIn) {
        tracks = await fetchKgFmBatchByPrefs(cred, prefs, {
          action: options.action || 'login',
          lastTrack: options.lastTrack || null,
          pageSize: 6
        }).catch(() => []);
      } else {
        tracks = [];
      }
    }
    fmSession.tracks = tracks;

    const activeLabel = formatKgFmPreferenceLabel(prefs);
    const activeModeObj = KG_FM_MODES.find(m => m.id === prefs.mode) || KG_FM_MODES[0];
    const activePoolObj = KG_FM_POOLS.find(p => p.id === prefs.songPoolId) || KG_FM_POOLS[0];
    const coverPreview = (tracks[0] && tracks[0].coverUrl) || null;
    const blocks = [buildModeChips('fm')];

    blocks.push({
      id: 'kg_fm_hero',
      type: 'hero_banner',
      title: '酷狗私人 FM · ' + activeLabel,
      subtitle: prefs.sceneTagId > 0
        ? '当前正在收听场景电台「' + (prefs.sceneName || ('场景 #' + prefs.sceneTagId)) + '」，支持无限自动续播'
        : (activeModeObj.subtitle + ' · ' + activePoolObj.subtitle),
      items: [
        {
          id: 'kg_fm_hero_card',
          title: '开启 ' + activeLabel,
          subtitle: tracks.length
            ? ('已为你准备 ' + tracks.length + ' 首推荐曲目 · 点击立即播放并无限续播')
            : (loggedIn ? '点击切换偏好或刷新获取推荐歌曲' : '登录酷狗账号开启个性化私人 FM，或直接选择下方场景电台收听'),
          coverUrl: coverPreview,
          actionId: tracks.length ? 'playPersonalFmTrack' : (loggedIn ? 'refreshPersonalFm' : 'openAccountPanel'),
          payload: tracks.length ? { index: 0 } : {},
          presentation: {
            badges: [{ text: prefs.sceneTagId > 0 ? '场景电台' : '无限漫游' }]
          }
        }
      ]
    });

    if (!loggedIn && prefs.sceneTagId === 0) {
      blocks.push({
        id: 'kg_fm_guest_tip',
        type: 'grouped_cards',
        title: '登录解锁个性化私人 FM',
        items: [
          {
            id: 'kg_fm_guest_login',
            title: '登录酷狗音乐账号',
            subtitle: '登录后可按「发现/红心、小众、30s 高潮、电台」与「Alpha/Beta/Gamma AI 引擎」定制专属漫游，也可直接选择下方场景电台试听',
            actionId: 'openAccountPanel',
            payload: {},
            presentation: { badges: [{ text: '去登录' }] }
          }
        ]
      });
    }

    blocks.push({
      id: 'kg_fm_mode_chips',
      type: 'chips_bar',
      title: '收听模式',
      chips: KG_FM_MODES.map(m => ({
        id: 'kg_fm_mode_' + m.id,
        label: m.label,
        selected: prefs.sceneTagId === 0 && prefs.mode === m.id,
        actionId: 'selectKgFmMode',
        payload: { mode: m.id }
      }))
    });

    if (prefs.sceneTagId === 0) {
      blocks.push({
        id: 'kg_fm_pool_chips',
        type: 'chips_bar',
        title: 'AI 推荐偏好',
        chips: KG_FM_POOLS.map(p => ({
          id: 'kg_fm_pool_' + p.id,
          label: p.label,
          selected: prefs.songPoolId === p.id,
          actionId: 'selectKgFmPool',
          payload: { songPoolId: p.id }
        }))
      });
    }

    if (scenes.length) {
      blocks.push({
        id: 'kg_fm_scene_chips',
        type: 'chips_bar',
        title: '场景电台（实时配置）',
        chips: [
          {
            id: 'kg_fm_scene_default',
            label: '私人 FM',
            selected: prefs.sceneTagId === 0,
            actionId: 'selectKgFmScene',
            payload: { tagId: 0, sceneName: '' }
          }
        ].concat(
          scenes.map(sc => ({
            id: 'kg_fm_scene_' + sc.tagId,
            label: sc.name,
            selected: prefs.sceneTagId === sc.tagId,
            actionId: 'selectKgFmScene',
            payload: { tagId: sc.tagId, sceneName: sc.name }
          }))
        )
      });
    }

    if (tracks.length) {
      const actionChips = [
        { id: 'kg_fm_play_all', label: '▶ 播放全部并无限续播', selected: true, actionId: 'playPersonalFmTrack', payload: { index: 0 } },
        { id: 'kg_fm_refresh_batch', label: '换一批推荐', selected: false, actionId: 'refreshPersonalFm', payload: {} }
      ];
      if (loggedIn && prefs.sceneTagId === 0) {
        actionChips.push({
          id: 'kg_fm_dislike_first',
          label: '不喜欢首曲 · 调教口味',
          selected: false,
          actionId: 'dislikePersonalFmTrack',
          payload: { index: 0 }
        });
      }
      blocks.push({
        id: 'kg_fm_controls',
        type: 'chips_bar',
        chips: actionChips
      });
      blocks.push({
        id: 'kg_fm_track_list',
        type: 'media_list',
        title: '当前推荐曲目（' + tracks.length + ' 首 · 自动续播）',
        items: tracks.map((t, i) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl,
          actionId: 'playPersonalFmTrack',
          payload: { index: i },
          presentation: {
            rank: i + 1,
            badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : String(t.quality || '320K').toUpperCase() }]
          }
        }))
      });
    } else if (loggedIn || prefs.sceneTagId > 0) {
      blocks.push({
        id: 'kg_fm_empty',
        type: 'empty_state',
        title: '暂未获取到推荐歌曲',
        subtitle: '可尝试点击右上角「换一批」或切换其他收听模式 / AI 偏好'
      });
    }

    const headerActions = [];
    if (tracks.length) {
      headerActions.push({
        id: 'playPersonalFmTrack',
        label: '开启 FM',
        iconName: 'radio',
        isPrimary: true,
        payload: { index: 0 }
      });
    }
    headerActions.push({
      id: 'refreshPersonalFm',
      label: '换一批',
      iconName: 'refresh',
      payload: {}
    });

    return {
      id: 'kg_personal_fm_' + (prefs.sceneTagId > 0 ? ('scene_' + prefs.sceneTagId) : (prefs.mode + '_' + prefs.songPoolId)),
      title: '酷狗 · 私人 FM',
      subtitle: activeLabel,
      headerActions,
      blocks
    };
  }

  function buildUserPlaylistPage(detail) {
    const info = detail.info || {};
    const tracks = detail.tracks || [];
    return {
      id: 'kg_upl_' + info.id,
      title: info.name || '酷狗歌单',
      subtitle: '共 ' + tracks.length + ' 首',
      headerActions: [
        { id: 'openMine', label: '返回我的', iconName: 'back', payload: {} },
        ...(tracks.length
          ? [{
              id: 'playUserPlaylistTrack',
              label: '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: { globalCollectionId: info.id, page: detail.page || 1, index: 0 }
            }]
          : [])
      ],
      blocks: [
        {
          id: 'kg_upl_hero',
          type: 'hero_banner',
          items: [
            {
              id: 'hero_' + info.id,
              title: info.name || '酷狗个人歌单',
              subtitle: '共 ' + tracks.length + ' 首',
              coverUrl: info.coverUrl,
              actionId: tracks.length ? 'playUserPlaylistTrack' : undefined,
              payload: { globalCollectionId: info.id, page: detail.page || 1, index: 0 },
              presentation: { badges: [{ text: '酷狗个人歌单' }] }
            }
          ]
        },
        tracks.length
          ? {
              id: 'kg_upl_tracks',
              type: 'media_list',
              title: '歌曲列表（共 ' + tracks.length + ' 首）',
              items: tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: 'playUserPlaylistTrack',
                payload: { globalCollectionId: info.id, page: detail.page || 1, index: i },
                presentation: {
                  badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
                }
              }))
            }
          : {
              id: 'kg_upl_empty',
              type: 'empty_state',
              title: '歌单曲目为空',
              subtitle: '请检查酷狗登录态或稍后重试'
            }
      ]
    };
  }
  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const kg_KIDS_PAGE_SIZE = 20;
  const kg_KIDS_SPECS = {
    hot: { type: 'playlist', query: '儿歌' },
    new: { type: 'playlist', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌' }
  };

  async function kg_kidsFetch(mode, page) {
    if (mode === 'songs') {
      const rk = 'kids:songs:' + page;
      const rc = cachedKids[rk];
      if (rc) return rc;
      let rout = { list: [], rawTracks: [], hasMore: false };
      try {
        const resp = await host.net.request({
          url: 'http://mobilecdnbj.kugou.com/api/v3/rank/song?version=9108&ranktype=1&plat=0&pagesize=20&area_code=1&page=' + page + '&rankid=225085&with_res_tag=0&show_portrait_mv=1',
          method: 'GET'
        });
        const info = ((resp.body && resp.body.data) || {}).info || [];
        const tracks = [];
        const items = [];
        for (let i = 0; i < info.length; i++) {
          const raw = info[i];
          const t = mapMobileSong(raw);
          tracks.push(t);
          const cur = (page - 1) * 20 + i + 1;
          const last = Number(raw.last_sort || 0);
          let trend = '';
          if (!last || last <= 0) trend = '\u65b0';
          else if (last > cur) trend = '\u2191' + (last - cur);
          else if (last < cur) trend = '\u2193' + (cur - last);
          items.push({
            id: t.id, title: t.title, artist: t.artist, album: '',
            coverUrl: t.coverUrl, quality: t.quality, trend: trend,
            actionId: 'playKidsTrack', payload: { page: page, index: i }
          });
        }
        rout = { list: items, rawTracks: tracks, hasMore: info.length >= 20 };
      } catch (_) {}
      cachedKids[rk] = rout;
      return rout;
    }
    const spec = kg_KIDS_SPECS[mode] || kg_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: kg_KIDS_PAGE_SIZE }).catch(() => ({}));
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
    cachedKids[cacheKey] = out;
    return out;
  }

  function kg_buildKidsPage(mode, page, data) {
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
      id: 'kg_kids_sort_chips',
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
          id: 'kg_kids_songs',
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
          id: 'kg_kids_grid',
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
      blocks.push({ id: 'kg_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'kg_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'kg_kids_' + kidsState.mode + '_' + kidsState.page,
      title: '酷狗音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }

  function buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) {
    squareState = {
      sortId: String(sortId || '5'),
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
        id: 'kg_sort_chips',
        type: 'chips_bar',
        chips: SORT_LIST.map(s => ({
          id: 'sort_' + s.id,
          label: s.name,
          selected: s.id === squareState.sortId,
          actionId: 'openSquare',
          payload: { sortId: s.id, tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
        }))
      },
      {
        id: 'kg_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'kg_square_grid',
        type: 'dial_grid',
        title: (squareState.tagName || activeSort.name) + ' · 歌单广场（第 ' + squareState.page + ' 页）',
        columns: 3,
        items: list.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author ? pl.author + (pl.total ? ' · ' + pl.total + '首' : '') : (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, author: pl.author, playCount: pl.playCount, desc: pl.desc },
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
      blocks.push({ id: 'kg_pager', type: 'chips_bar', chips: pagerChips });
    } else {
      blocks.push({
        id: 'kg_square_empty',
        type: 'empty_state',
        title: '歌单广场加载失败',
        subtitle: '请检查网络后重试'
      });
    }

    return {
      id: 'kg_square_' + squareState.sortId + '_' + (squareState.tagId || 'all') + '_' + squareState.page,
      title: '酷狗音乐 · 歌单广场',
      subtitle: (squareState.tagName || '全部分类') + ' · ' + activeSort.name,
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'kg_cat_' + g.name,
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
      id: 'kg_tags_page',
      title: '酷狗音乐 · 全部歌单分类',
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

    const metaParts = [];
    if (info.author) metaParts.push(info.author);
    if (info.playCount) metaParts.push(info.playCount + '播放');
    if (total) metaParts.push('共 ' + total + ' 首');

    const listTitle = totalPages > 1
      ? '歌曲列表（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 首）'
      : '歌曲列表（共 ' + tracks.length + ' 首）';

    const backAction = origin === 'recommend'
      ? { id: 'openRecommend', label: '返回推荐', iconName: 'back', payload: {} }
      : (origin === 'mine'
          ? { id: 'openMine', label: '返回我的', iconName: 'back', payload: {} }
          : {
              id: 'openSquare',
              label: '返回广场',
              iconName: 'back',
              payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
            });

    const blocks = [
      {
        id: 'kg_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || '酷狗歌单',
            subtitle: info.desc || metaParts.join(' · '),
            coverUrl: info.coverUrl,
            actionId: tracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, page, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : '酷狗歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'kg_pl_tracks',
            type: 'media_list',
            title: listTitle,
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
            id: 'kg_pl_empty',
            type: 'empty_state',
            title: '歌单加载失败',
            subtitle: '请检查网络后重试'
          }
    ];

    const pager = buildTrackPagerBlock('kg_pl_pager', 'openPlaylist', { playlistId: info.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'kg_pl_' + info.id + '_p' + page,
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

  function buildBoardPage(rankId, detail) {
    const active = BOARDS.find(b => b.id === String(rankId)) || BOARDS[0];
    const tracks = (detail && detail.tracks) || [];
    const total = (detail && detail.total) || tracks.length;
    const page = (detail && detail.page) || 1;
    const totalPages = (detail && detail.totalPages) || 1;
    const startOffset = (detail && detail.startOffset) || 0;

    const listTitle = totalPages > 1
      ? active.name + '（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 位）'
      : active.name + '（共 ' + tracks.length + ' 首）';

    const blocks = [
      buildModeChips('boards'),
      {
        id: 'kg_chips',
        type: 'chips_bar',
        chips: BOARDS.map(b => ({
          id: b.id,
          label: b.name,
          selected: b.id === active.id,
          actionId: 'selectBoard',
          payload: { rankId: b.id, page: 1 }
        }))
      },
      tracks.length
        ? {
            id: 'kg_ranked',
            type: 'ranked_list',
            title: listTitle,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { rankId: active.id, page, index: i },
              presentation: {
                rank: startOffset + i + 1,
                badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
              }
            }))
          }
        : {
            id: 'kg_empty',
            type: 'empty_state',
            title: '榜单加载失败',
            subtitle: '请检查网络后重试'
          }
    ];

    const pager = buildTrackPagerBlock('kg_board_pager', 'selectBoard', { rankId: active.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'kg_board_' + active.id + '_p' + page,
      title: '酷狗音乐 · ' + active.name,
      subtitle: '共 ' + BOARDS.length + ' 个官方榜单' + (total ? ' · 本榜共 ' + total + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { rankId: active.id, page, index: 0 }
          }]
        : [],
      blocks
    };
  }

  // ---------------------------------------------------------------------------
  // Account Capability Implementation (SMS + Tencent Captcha + Token Renewal)
  // ---------------------------------------------------------------------------

  async function startLoginFlow(method) {
    const m = String(method || 'phone_sms').toLowerCase();
    const sid = 'kg_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
    if (m === 'qr') {
      const device = newDevice();
      const ts = String(nowSec());
      const params = {
        dfid: device.dfid,
        mid: device.mid,
        uuid: '-',
        appid: '1001',
        clientver: CONCEPT_CLIENTVER,
        clienttime: ts,
        type: '1',
        plat: '4',
        srcappid: '2919',
        qrcode_txt: 'https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=' + CONCEPT_APPID + '&'
      };
      params.signature = kugouSignWithSalt(WEB_SIGN_KEY, params, '');
      const resp = await host.net.request({
        url: 'https://login-user.kugou.com/v2/qrcode?' + buildQuery(params),
        method: 'GET',
        headers: {
          'User-Agent': CONCEPT_BROWSER_UA,
          'x-router': 'login-user.kugou.com',
          dfid: device.dfid,
          mid: device.mid,
          clienttime: ts,
          'kg-rc': '1',
          'kg-thash': '5d816a0',
          'kg-rec': '1',
          'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F'
        }
      });
      const data = (resp.body && resp.body.data) || resp.body || {};
      const key = String(data.qrcode || data.key || '').trim();
      if (!key) return { toast: '获取酷狗登录二维码失败，请稍后重试' };
      qrSessions[sid] = { key, device, createdAt: nowSec() };
      return {
        qrAuth: {
          sessionId: sid,
          title: '酷狗音乐 App 扫码登录',
          subtitle: '请使用手机端酷狗音乐 / 酷狗概念版 App 扫一扫确认登录',
          qrData: 'https://h5.kugou.com/apps/loginQRCode/html/index.html?qrcode=' + encodeURIComponent(key),
          pollActionId: 'account.pollLogin'
        }
      };
    }
    if (m === 'cookie') {
      return {
        formAuth: {
          sessionId: sid,
          title: '导入酷狗 Cookie',
          subtitle: '需包含 userid 与 token 字段',
          helperText: '凭据仅加密保存在本机密钥链中，支持自动续期。',
          submitActionId: 'kgCompleteCookieLogin',
          submitLabel: '验证并保存',
          allowPasteFieldKey: 'cookie',
          fields: [
            {
              key: 'cookie',
              label: '酷狗 Cookie',
              placeholder: 'userid=...; token=...; dfid=...; mid=...',
              multiline: true
            }
          ]
        }
      };
    }
    return {
      formAuth: {
        sessionId: sid,
        title: '酷狗手机号验证码登录',
        subtitle: '先输入手机号点击「发送验证码」，如触发安全验证将自动弹出验证框',
        helperText: '登录凭据仅加密保存在本机密钥链中，并支持定期静默续期。',
        submitActionId: 'kgLoginBySms',
        submitLabel: '验证码登录',
        fields: [
          {
            key: 'mobile',
            label: '11 位手机号',
            placeholder: '请输入中国大陆手机号',
            keyboardType: 'phone'
          },
          {
            key: 'code',
            label: '短信验证码',
            placeholder: '输入收到的 6 位短信验证码',
            keyboardType: 'number'
          }
        ],
        extraActions: [
          {
            id: 'send_sms',
            label: '发送验证码',
            actionId: 'kgSendSms',
            isPrimary: false
          }
        ]
      }
    };
  }

  async function handleSendSms(mobileRaw) {
    const mobile = String(mobileRaw || '').replace(/\s+/g, '');
    if (!/^1\d{10}$/.test(mobile)) {
      return { toast: '请输入正确的 11 位手机号' };
    }
    const device = pendingDevice || newDevice();
    pendingDevice = device;
    const resp = await kgSignedPost(
      'http://login.user.kugou.com/v7/send_mobile_code',
      device,
      { businessid: 5, mobile, plat: 3 }
    );
    const headers = resp.headers || {};
    const ssaCode = headers['ssa-code'] || headers['SSA-Code'] || '';
    if (ssaCode) {
      const verifyResp = await kgSignedPost(
        'https://gateway.kugou.com/verifyservice/v3/get_verify_info',
        newDevice(),
        {
          eventid: ssaCode,
          userid: 0,
          platid: 2,
          rtype: 1,
          wasm: 1,
          i: '',
          sid: '',
          edt: ''
        }
      );
      const vBody = verifyResp.body || {};
      const txAppId = String((vBody.data && vBody.data.txappid) || '').trim();
      if (!txAppId) {
        return { toast: kgErrMsg(vBody, '酷狗验证信息中缺少 txappid') };
      }
      return {
        captchaAuth: {
          sessionId: 'kg_cap_' + Date.now(),
          title: '酷狗安全验证',
          txAppId,
          eventId: ssaCode,
          completeActionId: 'kgVerifyCaptcha',
          payload: { mobile }
        }
      };
    }
    const body = resp.body || {};
    if (kgIsOk(body)) {
      return { toast: '短信验证码已发送，请查收' };
    }
    return { toast: kgErrMsg(body, '验证码发送失败') };
  }

  async function handleVerifyCaptcha(payload) {
    const eventId = String(payload.eventId || '');
    const txAppId = String(payload.txAppId || '');
    const ticket = String(payload.ticket || '');
    const randstr = String(payload.randstr || '');
    if (!eventId || !ticket || !randstr) {
      return { toast: '安全验证失败：验证参数不完整' };
    }
    const device = pendingDevice || newDevice();
    pendingDevice = device;
    const simulated = kugouGenerateSidEdt(device.mid, '0', device.dfid);
    const encrypted = kugouAesEncrypt({});
    const verifycode = 'KGCodeTX|' + JSON.stringify({ ticket, randstr, txappid: txAppId });
    const resp = await kgSignedPost(
      'https://verifyservice.kugou.com/v4/verify_user_info',
      device,
      {
        eventid: eventId,
        userid: 0,
        platid: 2,
        v_type: 23,
        wasm: 1,
        i: '',
        sid: simulated.sid,
        edt: simulated.edt,
        verifycode,
        pk: kugouRsaRawEncrypt({ key: encrypted.key }).toUpperCase(),
        params: encrypted.cipherText
      },
      { clientver: 11510 }
    );
    const body = resp.body || {};
    if (!kgIsOk(body)) {
      return { toast: '酷狗安全验证失败：' + kgErrMsg(body, '请重试') };
    }
    return { toast: '安全验证通过' };
  }

  async function handleLoginBySms(mobileRaw, codeRaw) {
    const mobile = String(mobileRaw || '').replace(/\s+/g, '');
    const code = String(codeRaw || '').trim();
    if (!/^1\d{10}$/.test(mobile)) return { toast: '请输入正确的 11 位手机号' };
    if (!code) return { toast: '请输入收到的短信验证码' };
    const device = pendingDevice || newDevice();
    const nowMs = Date.now();
    const encrypted = kugouAesEncrypt({ mobile, code });
    const resp = await kgSignedPost(
      'https://loginserviceretry.kugou.com/v7/login_by_verifycode',
      device,
      {
        plat: 1,
        support_multi: 1,
        t1: 0,
        t2: 0,
        t3: 'MCwwLDAsMCwwLDAsMCwwLDA=',
        clienttime_ms: nowMs,
        mobile: mobile.slice(0, 2) + '*****' + mobile.slice(10),
        key: host.utils.crypto.md5(KG_APPID + KG_SALT + KG_CLIENTVER + nowMs),
        pk: kugouRsaRawEncrypt({ clienttime_ms: nowMs, key: encrypted.key }).toUpperCase(),
        params: encrypted.cipherText
      },
      {},
      {
        'support-calm': '1',
        'User-Agent': 'Android16-1070-11440-130-0-LOGIN-wifi'
      }
    );
    const root = resp.body || {};
    if (!kgIsOk(root)) {
      return { toast: kgErrMsg(root, '酷狗手机号登录失败') };
    }
    const data = Object.assign({}, root.data || {});
    if (data.secu_params) {
      const decrypted = kugouAesDecrypt(String(data.secu_params), encrypted.key);
      try {
        const parsed = JSON.parse(decrypted);
        if (parsed && typeof parsed === 'object') Object.assign(data, parsed);
      } catch (_) {
        data.token = decrypted;
      }
    }
    const userId = String(data.userid || '').trim();
    const token = String(data.token || '').trim();
    if (!userId || !token) {
      return { toast: '酷狗登录返回中缺少 userid 或 token' };
    }
    const ts = nowSec();
    const cred = {
      userId,
      token,
      t1: String(data.t1 || ''),
      dfid: device.dfid,
      mid: device.mid,
      vipType: data.vip_type != null ? Number(data.vip_type) : null,
      vipToken: String(data.vip_token || ''),
      nickname: data.nickname || data.username || data.nick_name || null,
      avatarUrl: normalizeCover(data.pic || data.avatar || data.img, 300),
      status: 'healthy',
      lastVerifiedAt: ts,
      lastRenewedAt: ts,
      expiresAt: ts + KG_RENEW_TTL_SEC,
      failReason: null
    };
    pendingDevice = null;
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
    clearPersonalCaches();
    return { accountChanged: true, refreshView: true, toast: '酷狗手机号登录成功' };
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
      const sess = qrSessions[sid];
      if (!sess || !sess.key) return { status: 'expired', message: '二维码会话已失效，请刷新' };
      try {
        const ts = String(nowSec());
        const params = {
          dfid: sess.device.dfid,
          mid: sess.device.mid,
          uuid: '-',
          appid: CONCEPT_APPID,
          clientver: CONCEPT_CLIENTVER,
          clienttime: ts,
          plat: '4',
          srcappid: '2919',
          qrcode: sess.key
        };
        params.signature = kugouSignWithSalt(WEB_SIGN_KEY, params, '');
        const resp = await host.net.request({
          url: 'https://login-user.kugou.com/v2/get_userinfo_qrcode?' + buildQuery(params),
          method: 'GET',
          headers: {
            'User-Agent': CONCEPT_BROWSER_UA,
            'x-router': 'login-user.kugou.com',
            dfid: sess.device.dfid,
            mid: sess.device.mid,
            clienttime: ts,
            'kg-rc': '1',
            'kg-thash': '5d816a0',
            'kg-rec': '1',
            'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F'
          }
        });
        const data = (resp.body && resp.body.data) || {};
        const status = Number(data.status);
        if (data.token && data.userid) {
          delete qrSessions[sid];
          const nowTs = nowSec();
          const cred = {
            userId: String(data.userid),
            token: String(data.token),
            t1: String(data.t1 || ''),
            dfid: sess.device.dfid,
            mid: sess.device.mid,
            vipType: data.vip_type != null ? Number(data.vip_type) : null,
            vipToken: String(data.vip_token || ''),
            nickname: data.nickname || data.username || null,
            avatarUrl: normalizeCover(data.pic || data.avatar, 300),
            status: 'healthy',
            lastVerifiedAt: nowTs,
            lastRenewedAt: nowTs,
            expiresAt: nowTs + KG_RENEW_TTL_SEC,
            failReason: null
          };
          const realDfid = await registerRealDfid(cred);
          if (realDfid) cred.dfid = realDfid;
          const vip = await fetchKgUnionVip(cred);
          if (vip) { cred.vipType = vip.vipType; cred.vipLabel = vip.vipLabel; cred.vipExpire = vip.vipExpire; }
          await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
          clearPersonalCaches();
          return { status: 'authenticated', accountChanged: true, message: '酷狗扫码登录成功：' + (cred.nickname || maskId(cred.userId)) };
        }
        if (status === 0) {
          delete qrSessions[sid];
          return { status: 'expired', message: '二维码已过期，请刷新重试' };
        }
        if (status === 2 || status === 3 || status === 4) {
          return { status: 'scanned', message: '已扫码，请在酷狗 App 上点击确认' };
        }
        return { status: 'waiting', message: '请使用酷狗音乐 App 扫码登录' };
      } catch (e) {
        return { status: 'error', message: '状态检测失败：' + String(e) };
      }
    },

    async checkHealth() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred) {
        return {
          outcome: 'unavailable',
          message: '尚未登录酷狗音乐账号',
          summary: buildSummary(null, '')
        };
      }
      const ts = nowSec();
      try {
        await fetchUserPlaylistGroups(cred);
        const next = Object.assign({}, cred, {
          status: 'healthy',
          lastVerifiedAt: ts,
          failReason: null
        });
        const vip = await fetchKgUnionVip(next).catch(() => null);
        if (vip) {
          next.vipType = vip.vipType;
          next.vipLabel = vip.vipLabel;
          next.vipExpire = vip.vipExpire;
        }
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
        if (!cas || !cas.ok) {
          return { outcome: 'stale', message: '账号凭证已变更，已忽略旧检查结果' };
        }
        return {
          outcome: 'success',
          message: '酷狗音乐登录态正常',
          retryAfterSec: 6 * 3600,
          summary: buildSummary(next, cas.revision)
        };
      } catch (e) {
        const msg = String(e && e.message || e);
        const code = Number((e && e.errorCode) || 0);
        const isExpired = code === 20010 || code === 20018 || code === 20019 || /token|登录.*失效|登录.*过期|未登录/i.test(msg);
        const next = Object.assign({}, cred, {
          status: isExpired ? 'expired' : (cred.status === 'expired' ? 'expired' : 'degraded'),
          failReason: isExpired ? '酷狗返回登录态失效，请重新登录' : (cred.status === 'expired' ? cred.failReason : msg)
        });
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
        return {
          outcome: isExpired ? 'needsLogin' : 'failed',
          message: isExpired ? '酷狗登录态已失效，请重新登录' : '检查酷狗登录态失败，原凭证已保留',
          retryAfterSec: isExpired ? 6 * 3600 : 300,
          summary: buildSummary(next, (cas && cas.revision) || revision)
        };
      }
    },

    async renew() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred) {
        return { outcome: 'unavailable', message: '尚未登录酷狗音乐账号', summary: buildSummary(null, '') };
      }
      const device = (cred.dfid && cred.mid) ? { dfid: cred.dfid, mid: cred.mid } : newDevice();
      const nowMs = Date.now();
      const ts = Math.floor(nowMs / 1000);
      const encrypted = kugouAesEncrypt({});
      try {
        const resp = await kgSignedPost(
          'http://login.user.kugou.com/v5/login_by_token',
          device,
          {
            dfid: device.dfid,
            p3: kugouFixedAesEncrypt({ clienttime: ts, token: cred.token }, KG_TOKEN_KEY, KG_TOKEN_IV),
            plat: 1,
            t1: 0,
            t2: 0,
            t3: 'MCwwLDAsMCwwLDAsMCwwLDA=',
            pk: kugouRsaRawEncrypt({ clienttime_ms: nowMs, key: encrypted.key }),
            params: encrypted.cipherText,
            userid: cred.userId,
            clienttime_ms: nowMs
          },
          {},
          { Cookie: buildKgCookie(cred) }
        );
        const root = resp.body || {};
        if (!kgIsOk(root)) {
          const msg = kgErrMsg(root, '刷新酷狗登录失败');
          const code = Number(root.error_code || 0);
          const isExpired = code === 20010 || code === 20018 || code === 20019 || /token|失效|过期/i.test(msg);
          if (isExpired) {
            const expiredCred = Object.assign({}, cred, { status: 'expired', failReason: msg });
            const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(expiredCred));
            return {
              outcome: 'needsLogin',
              message: msg,
              retryAfterSec: 6 * 3600,
              summary: buildSummary(expiredCred, (cas && cas.revision) || revision)
            };
          }
          return { outcome: 'failed', message: msg, retryAfterSec: 300, summary: buildSummary(cred, revision) };
        }
        const data = Object.assign({}, root.data || {});
        if (data.secu_params) {
          const decrypted = kugouAesDecrypt(String(data.secu_params), encrypted.key);
          try {
            const parsed = JSON.parse(decrypted);
            if (parsed && typeof parsed === 'object') Object.assign(data, parsed);
          } catch (_) {
            data.token = decrypted;
          }
        }
        const nextCred = Object.assign({}, cred, {
          userId: String(data.userid || cred.userId),
          token: String(data.token || cred.token),
          t1: String(data.t1 || cred.t1 || ''),
          dfid: device.dfid,
          mid: device.mid,
          vipType: data.vip_type != null ? Number(data.vip_type) : cred.vipType,
          vipToken: data.vip_token ? String(data.vip_token) : cred.vipToken,
          status: 'healthy',
          lastVerifiedAt: ts,
          lastRenewedAt: ts,
          expiresAt: ts + KG_RENEW_TTL_SEC,
          failReason: null
        });
        const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(nextCred));
        if (!cas || !cas.ok) {
          return { outcome: 'stale', message: '账号凭证已变更，已忽略旧续期结果' };
        }
        clearPersonalCaches();
        return {
          outcome: 'renewed',
          message: '酷狗音乐登录凭证续期成功',
          retryAfterSec: 300,
          summary: buildSummary(nextCred, cas.revision)
        };
      } catch (e) {
        return {
          outcome: 'failed',
          message: '酷狗续期网络异常，原凭证已保留：' + String(e && e.message || e),
          retryAfterSec: 300,
          summary: buildSummary(cred, revision)
        };
      }
    },

    async logout() {
      await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
      clearPersonalCaches();
      return { outcome: 'success', message: '已退出酷狗音乐登录' };
    }
  };

  const KG_MV_HASH_SALT = '57ae12eb6890223e355ccfcb74edf70d';
  const cachedKgArtistSongs = {};
  const cachedKgAlbumDetail = {};

  function buildKgTrackCollectionPage(id, title, subtitle, tracks, playActionId, opts) {
    const playPayloadBase = (opts && opts.playPayloadBase) || {};
    const extraBlocks = (opts && opts.extraBlocks) || [];
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: 'openSquare', label: '返回', iconName: 'back', payload: {} },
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
              subtitle: '请稍后重试'
            }
      ]
    };
  }

  async function fetchKgArtistInfo(singerId) {
    const resp = await host.net.request({
      url: 'https://mobiles.kugou.com/api/v5/singer/info?singerid=' + encodeURIComponent(String(singerId)),
      method: 'GET'
    });
    const d = (resp.body && resp.body.data) || null;
    if (!d || !d.singername) return null;
    return {
      id: String(singerId),
      sourceId: 'kg',
      name: decodeHtml(d.singername),
      coverUrl: normalizeCover(d.imgurl, 480),
      songCount: Number(d.songcount || d.song_count || 0) || null,
      albumCount: Number(d.albumcount || d.album_count || 0) || null,
      actionId: 'openArtist',
      actionPayload: {
        artistId: String(singerId),
        name: decodeHtml(d.singername),
        coverUrl: normalizeCover(d.imgurl, 480)
      }
    };
  }

  async function fetchKgArtistSongs(singerId) {
    const idStr = String(singerId || '').trim();
    if (!idStr) return [];
    if (cachedKgArtistSongs[idStr] && cachedKgArtistSongs[idStr].length) {
      return cachedKgArtistSongs[idStr];
    }
    const resp = await host.net.request({
      url: 'https://mobiles.kugou.com/api/v5/singer/song?singerid=' + encodeURIComponent(idStr) + '&page=1&pagesize=50',
      method: 'GET'
    });
    const info = (resp.body && resp.body.data && resp.body.data.info) || [];
    const tracks = info.map(mapMobileSong);
    if (tracks.length) cachedKgArtistSongs[idStr] = tracks;
    return tracks;
  }

  async function fetchKgArtistAlbums(singerId) {
    const idStr = String(singerId || '').trim();
    if (!idStr) return [];
    try {
      const resp = await host.net.request({
        url: 'https://mobiles.kugou.com/api/v5/singer/album?singerid=' + encodeURIComponent(idStr) + '&page=1&pagesize=12',
        method: 'GET'
      });
      const info = (resp.body && resp.body.data && resp.body.data.info) || [];
      return info.map(al => ({
        id: String(al.albumid || ''),
        name: decodeHtml(al.albumname || '未知专辑'),
        coverUrl: normalizeCover(al.imgurl, 480),
        songCount: Number(al.songcount || al.count || 0) || 0,
        publishTime: al.publishtime || ''
      })).filter(a => a.id);
    } catch (_) {
      return [];
    }
  }

  async function fetchKgAlbumDetail(albumId, fallbackMeta) {
    const idStr = String(albumId || '').trim();
    if (!idStr) return { name: '专辑详情', artist: '', coverUrl: null, tracks: [] };
    if (cachedKgAlbumDetail[idStr] && cachedKgAlbumDetail[idStr].tracks.length) {
      return cachedKgAlbumDetail[idStr];
    }
    const resp = await host.net.request({
      url: 'https://mobiles.kugou.com/api/v3/album/song?version=9108&albumid=' + encodeURIComponent(idStr) + '&plat=0&pagesize=100&area_code=0&page=1&with_res_tag=0',
      method: 'GET'
    });
    const info = (resp.body && resp.body.data && resp.body.data.info) || [];
    const tracks = info.map(mapMobileSong);
    const detail = {
      name: String((fallbackMeta && fallbackMeta.name) || (tracks[0] && tracks[0].album) || '专辑详情'),
      artist: String((fallbackMeta && fallbackMeta.artist) || (tracks[0] && tracks[0].artist) || '酷狗专辑'),
      coverUrl: (fallbackMeta && fallbackMeta.coverUrl) || (tracks[0] && tracks[0].coverUrl) || null,
      tracks
    };
    if (tracks.length) cachedKgAlbumDetail[idStr] = detail;
    return detail;
  }

  async function getKgMvUrlByHash(videoHash, cred) {
    const hashStr = String(videoHash || '').toLowerCase();
    const clienttime = nowSec();
    const dfid = (cred && cred.dfid) || '-';
    const mid = (cred && cred.mid) || 'test_mid_123456';
    const userid = (cred && cred.userId) || '0';
    const key = host.utils.crypto.md5(hashStr + KG_MV_HASH_SALT + KG_APPID + mid + userid);
    const urlParams = {
      backupdomain: 1,
      cmd: 123,
      ext: 'mp4',
      ismp3: 0,
      hash: hashStr,
      pid: 1,
      type: 1,
      dfid,
      mid,
      uuid: '-',
      appid: KG_APPID,
      clientver: KG_CLIENTVER,
      clienttime,
      key
    };
    if (cred && cred.token) urlParams.token = cred.token;
    if (cred && cred.userId && String(cred.userId) !== '0') urlParams.userid = Number(cred.userId);
    urlParams.signature = kugouAndroidSignature(urlParams, '');
    const sortedKeys = Object.keys(urlParams).sort();
    const queryStr = sortedKeys.map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(urlParams[k]))).join('&');
    const resp = await host.net.request({
      url: 'https://trackermv.kugou.com/v2/interface/index?' + queryStr,
      method: 'GET',
      headers: {
        'User-Agent': KG_UA,
        'x-router': 'trackermv.kugou.com',
        dfid,
        mid,
        clienttime: String(clienttime),
        Cookie: 'mid=' + mid
      }
    });
    const body = resp.body || {};
    if (Number(body.status) === 1 && body.data) {
      const videoData = body.data[hashStr] || body.data[videoHash];
      if (videoData && videoData.downurl) {
        return String(videoData.downurl).replace(/^http:\/\//i, 'https://');
      }
      if (videoData && Array.isArray(videoData.backupdownurl) && videoData.backupdownurl.length) {
        return String(videoData.backupdownurl[0]).replace(/^http:\/\//i, 'https://');
      }
    }
    throw new Error('获取酷狗 MV 播放链接失败');
  }

  async function resolveKgMvUrl(payload) {
    const { cred } = await loadAccountWithRev();
    const rawId = String(payload.videoId || payload.mvId || payload.id || '').trim();
    if (!rawId) throw new Error('MV ID 无效');
    if (/^[0-9a-fA-F]{32}$/.test(rawId)) {
      const url = await getKgMvUrlByHash(rawId, cred);
      return { url, resolution: 1080, availableResolutions: [1080] };
    }
    const clienttime = nowSec();
    const dfid = (cred && cred.dfid) || '-';
    const mid = (cred && cred.mid) || 'test_mid_123456';
    const uuid = host.utils.crypto.md5(dfid + mid);
    const detailKey = host.utils.crypto.md5(KG_APPID + KG_SALT + KG_CLIENTVER + clienttime);
    const detailBodyObj = {
      appid: Number(KG_APPID),
      clientver: Number(KG_CLIENTVER),
      clienttime,
      mid,
      uuid,
      dfid,
      token: (cred && cred.token) || '',
      key: detailKey,
      show_resolution: 1,
      data: [{ video_id: rawId }]
    };
    const detailStr = JSON.stringify(detailBodyObj);
    const detailSig = kugouAndroidSignature({}, detailStr);
    const detailResp = await host.net.request({
      url: 'https://gateway.kugou.com/v1/video?signature=' + detailSig,
      method: 'POST',
      headers: {
        'User-Agent': KG_UA,
        'Content-Type': 'application/json',
        'x-router': 'kmr.service.kugou.com',
        'kg-rc': '1',
        'kg-thash': '5d816a0',
        'kg-rec': '1',
        'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F',
        dfid,
        mid,
        clienttime: String(clienttime),
        Cookie: 'mid=' + mid
      },
      body: detailStr
    });
    const detail = detailResp.body && detailResp.body.data && detailResp.body.data[0];
    if (!detail) throw new Error('酷狗 MV 详情获取失败');
    const resNum = Number(payload.resolution) || 1080;
    const prefKey = resNum >= 1080 ? 'fhd_hash' : (resNum >= 720 ? 'hd_hash' : (resNum >= 480 ? 'sd_hash' : 'ld_hash'));
    const candidates = [
      [prefKey, resNum],
      ['fhd_hash', 1080],
      ['hd_hash', 720],
      ['qhd_hash', 720],
      ['sd_hash', 480],
      ['ld_hash', 240],
      ['hash', 720]
    ];
    let pickedHash = null;
    let pickedRes = resNum;
    for (const pair of candidates) {
      if (detail[pair[0]]) {
        pickedHash = detail[pair[0]];
        pickedRes = pair[1];
        break;
      }
    }
    if (!pickedHash) throw new Error('酷狗 MV 暂无可用视频流');
    const url = await getKgMvUrlByHash(pickedHash, cred);
    return { url, resolution: pickedRes, availableResolutions: [1080, 720, 480, 240] };
  }

  function checkKgWriteResponse(resp, fallbackMsg) {
    let root = (resp && resp.body && typeof resp.body === 'object') ? resp.body : null;
    if (!root && resp && typeof resp.bodyText === 'string' && resp.bodyText.trim().startsWith('{')) {
      try { root = JSON.parse(resp.bodyText); } catch (_) {}
    }
    const httpStatus = Number((resp && resp.statusCode) || 0);
    if (!root) {
      const okHttp = httpStatus >= 200 && httpStatus < 300;
      return {
        ok: false,
        code: httpStatus,
        expired: httpStatus === 401,
        message: okHttp ? (fallbackMsg + '（返回为空）') : (fallbackMsg + '（HTTP ' + httpStatus + '）'),
        body: {}
      };
    }
    const hasStatus = root.status !== undefined && root.status !== null;
    const status = hasStatus ? Number(root.status) : -1;
    const errorCode = Number(root.error_code != null ? root.error_code : 0);
    const errcode = Number(root.errcode != null ? root.errcode : 0);
    const code = errorCode || errcode || 0;
    const ok =
      (httpStatus === 0 || (httpStatus >= 200 && httpStatus < 300)) &&
      (hasStatus ? status === 1 : true) &&
      errorCode === 0 &&
      errcode === 0;
    const msg = String(root.error || root.errmsg || root.msg || '').trim();
    const expired =
      !ok &&
      (code === 20010 ||
        code === 20018 ||
        code === 20019 ||
        code === 20020 ||
        /token|登录.*失效|登录.*过期|未登录/i.test(msg));
    return {
      ok,
      code,
      expired,
      message: msg || (fallbackMsg + (code ? '（错误码 ' + code + '）' : (hasStatus ? '（status=' + status + '）' : ''))),
      body: root
    };
  }

  async function resolveKgTrackMeta(track) {
    const extra = (track && track.pluginExtra) || {};
    const rawId = String((track && track.id) || '').replace(/^kg:/i, '').trim();
    const rawHash = String(extra.hash || extra.songmid || (/^[a-f0-9]{32}$/i.test(rawId) ? rawId : '')).trim();
    const hash = /^[a-f0-9]{32}$/i.test(rawHash) ? rawHash.toUpperCase() : rawHash.toUpperCase();
    let mixSongId = Number(extra.albumAudioId || extra.mixsongid || extra.album_audio_id || extra.songId || 0) || 0;
    let albumId = Number(extra.albumId || extra.album_id || 0) || 0;
    if (!mixSongId && /^[A-F0-9]{32}$/.test(hash)) {
      const cached = kgMixMetaCache[hash];
      if (cached) {
        mixSongId = cached.mixSongId || 0;
        if (!albumId && cached.albumId) albumId = cached.albumId;
      } else {
        try {
          const resp = await host.net.request({
            url: 'https://gateway.kugou.com/v2/album_audio/audio',
            method: 'POST',
            timeoutMs: 10000,
            headers: {
              'Content-Type': 'application/json',
              'KG-THash': '13a3164',
              'KG-RC': '1',
              'KG-Fake': '0',
              'KG-RF': '00869891',
              'User-Agent': 'Android712-AndroidPhone-11451-376-0-FeeCacheUpdate-wifi',
              'x-router': 'kmr.service.kugou.com'
            },
            body: {
              area_code: '1',
              show_privilege: 1,
              show_album_info: '1',
              is_publish: '',
              appid: 1005,
              clientver: 11451,
              mid: '1',
              dfid: '-',
              clienttime: Date.now(),
              key: KG_SALT,
              fields: 'album_info,author_name,audio_info,ori_audio_name,base,songname',
              data: [{ hash }]
            }
          });
          const rows = (resp && resp.body && Array.isArray(resp.body.data)) ? resp.body.data : [];
          const first = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
          if (first && typeof first === 'object') {
            const ai = first.audio_info || {};
            const base = first.base || {};
            const al = first.album_info || {};
            const resolvedMix = Number(
              base.album_audio_id || first.album_audio_id || ai.audio_group_id || ai.audio_id || 0
            ) || 0;
            const resolvedAlb = Number(al.album_id || base.album_id || 0) || 0;
            if (resolvedMix) mixSongId = resolvedMix;
            if (!albumId && resolvedAlb) albumId = resolvedAlb;
          }
        } catch (_) {}
        if (!mixSongId) {
          try {
            const infoResp = await host.net.request({
              url: 'https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=' + encodeURIComponent(hash),
              method: 'GET',
              timeoutMs: 10000,
              headers: { 'User-Agent': CONCEPT_BROWSER_UA }
            });
            const ib = (infoResp && infoResp.body && typeof infoResp.body === 'object') ? infoResp.body : {};
            const resolvedMix = Number(ib.album_audio_id || ib.mixsongid || ib.audio_id || 0) || 0;
            const resolvedAlb = Number(ib.albumid || ib.album_id || 0) || 0;
            if (resolvedMix) mixSongId = resolvedMix;
            if (!albumId && resolvedAlb) albumId = resolvedAlb;
          } catch (_) {}
        }
        if (mixSongId || albumId) {
          kgMixMetaCache[hash] = { mixSongId, albumId };
        }
      }
    }
    return { hash, mixSongId, albumId };
  }

  async function ensureKgRealDfid(cred, revision) {
    if (!cred) return cred;
    if (cred.dfid && cred.dfid !== '-') return cred;
    const realDfid = await registerRealDfid(cred);
    if (realDfid) {
      cred.dfid = realDfid;
      try {
        if (revision) await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(cred));
        else await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
      } catch (_) {}
    }
    return cred;
  }

  async function markKgCredExpired(cred, revision, reason) {
    if (!cred) return;
    try {
      const next = Object.assign({}, cred, {
        status: 'expired',
        failReason: reason || '酷狗登录态已失效，请重新登录'
      });
      if (revision) await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(next));
      else await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  globalThis.sollinPlugin = {
    account: accountApi,

    async onToggleFavorite(args) {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred || !cred.userId || !cred.token) return null;
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，无法同步收藏，请重新登录' };
      }
      const track = (args && args.track) || {};
      const meta = await resolveKgTrackMeta(track);
      if (!meta.hash && !meta.mixSongId) return { ok: false, message: '缺少酷狗歌曲标识' };

      try {
        await ensureKgRealDfid(cred, revision);
        const mine = await fetchMineData(false);
        const favListId = (mine && mine.favorite && mine.favorite.listId) || 2;
        const favListVer =
          (mine && mine.favorite && mine.favorite.listVer) ||
          cachedKgListVer[String(favListId)] ||
          0;
        const ts = String(nowSec());
        const device = { dfid: cred.dfid || '-', mid: cred.mid || newDevice().mid };

        if (args && args.isFavorite) {
          const trackName = (track.artist ? (track.artist + ' - ') : '') + (track.title || '');
          const addBody = {
            userid: Number(cred.userId) || 0,
            token: cred.token,
            listid: favListId,
            list_ver: 0,
            type: 0,
            slow_upload: 1,
            scene: 'false;null',
            data: [{
              number: 1,
              name: trackName,
              hash: meta.hash,
              size: 0,
              sort: 0,
              timelen: Math.max(0, Number(track.durationMs) || 0),
              bitrate: 0,
              album_id: meta.albumId,
              mixsongid: meta.mixSongId
            }]
          };
          // Primary: /cloudlist.service/v6/add_song with concept appid=3116 (no x-router).
          let resp = await conceptRequest(
            'POST',
            'https://gateway.kugou.com/cloudlist.service/v6/add_song',
            cred,
            { last_time: ts, last_area: 'gztx' },
            addBody,
            {},
            false
          );
          let verdict = checkKgWriteResponse(resp, '酷狗收藏歌曲失败');
          // Fallback: standard Android appid=1005 signing for SMS-logged-in credentials.
          if (!verdict.ok && !verdict.expired) {
            resp = await kgSignedPost(
              'https://gateway.kugou.com/cloudlist.service/v6/add_song',
              device,
              addBody,
              { last_time: ts, last_area: 'gztx', userid: cred.userId, token: cred.token },
              { Cookie: buildKgCookie(cred) }
            );
            const fbVerdict = checkKgWriteResponse(resp, '酷狗收藏歌曲失败');
            if (fbVerdict.ok || fbVerdict.expired) verdict = fbVerdict;
          }
          if (verdict.expired) {
            await markKgCredExpired(cred, revision, '酷狗收藏同步返回登录态失效，请重新登录');
            return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，无法同步收藏，请重新登录' };
          }
          if (!verdict.ok) {
            return { ok: false, message: verdict.message };
          }
        } else {
          const rows = await fetchPrivatePlaylistTracks(cred, favListId, 1);
          const matched = rows.filter(r => {
            const rHash = String(r.hash || '').toUpperCase();
            const rMix = Number(r.mixsongid || r.album_audio_id || 0);
            return (meta.hash && rHash === meta.hash) || (meta.mixSongId && rMix === meta.mixSongId);
          });
          const fileIds = matched.map(r => Number(r.fileid || 0)).filter(Boolean);
          if (!fileIds.length) return { ok: true };
          const latestVer = cachedKgListVer[String(favListId)] || favListVer || 0;
          const delBody = {
            listid: favListId,
            userid: Number(cred.userId) || 0,
            token: cred.token,
            type: 0,
            list_ver: latestVer,
            data: fileIds.map(fid => ({ fileid: fid }))
          };
          let resp = await conceptRequest(
            'POST',
            'https://gateway.kugou.com/v4/delete_songs',
            cred,
            {},
            delBody,
            { 'x-router': 'cloudlist.service.kugou.com' },
            false
          );
          let verdict = checkKgWriteResponse(resp, '酷狗取消收藏失败');
          if (!verdict.ok && !verdict.expired) {
            resp = await kgSignedPost(
              'https://gateway.kugou.com/v4/delete_songs',
              device,
              delBody,
              { userid: cred.userId, token: cred.token },
              { 'x-router': 'cloudlist.service.kugou.com', Cookie: buildKgCookie(cred) }
            );
            const fbVerdict = checkKgWriteResponse(resp, '酷狗取消收藏失败');
            if (fbVerdict.ok || fbVerdict.expired) verdict = fbVerdict;
          }
          if (verdict.expired) {
            await markKgCredExpired(cred, revision, '酷狗取消收藏返回登录态失效，请重新登录');
            return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，无法同步收藏，请重新登录' };
          }
          if (!verdict.ok) {
            return { ok: false, message: verdict.message };
          }
        }
        for (const k of Object.keys(cachedUserPlaylists)) delete cachedUserPlaylists[k];
        return { ok: true };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        const code = Number((e && e.errorCode) || 0);
        const isExpired = code === 20010 || code === 20018 || code === 20019 || /token|登录.*失效|登录.*过期|未登录/i.test(msg);
        if (isExpired) {
          await markKgCredExpired(cred, revision, '酷狗收藏同步返回登录态失效，请重新登录');
          return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，无法同步收藏，请重新登录' };
        }
        return { ok: false, message: '酷狗收藏同步失败：' + msg };
      }
    },

    async onScrobble(args) {
      if (!args || !args.track) return null;
      const event = args.event ? String(args.event).toLowerCase() : '';
      if (event === 'start' || event === 'progress') {
        return { ok: true, skipped: true };
      }
      if (!event && !args.submission) return null;
      const reason = String(args.reason || '').toLowerCase();
      const playedMs = Math.max(0, Number(args.playedMs || 0));
      if (event === 'end') {
        if (reason === 'pause') return { ok: true, skipped: true };
        if (reason !== 'finished' && playedMs < 10000) return { ok: true, skipped: true };
      }

      const { cred, revision } = await loadAccountWithRev();
      if (!cred || !cred.userId || !cred.token) return null;
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，播放记录无法回传，请重新登录' };
      }
      const meta = await resolveKgTrackMeta(args.track);
      if (!meta.mixSongId) {
        if (meta.hash) {
          return { ok: false, message: '未能解析酷狗歌曲 MixSongID，无法上报听歌记录' };
        }
        return { ok: true, skipped: true };
      }
      try {
        await ensureKgRealDfid(cred, revision);
        const otSec = Math.floor(Number(args.timestampMs || Date.now()) / 1000);
        const device = { dfid: cred.dfid || '-', mid: cred.mid || newDevice().mid };

        // 1. Primary: Concept Edition HistoryCloudUploadSongsProtocol (/playhistory/youth/v1/upload_songs).
        const youthTs = String(nowSec());
        const youthBody = {
          songs: [{ mxid: meta.mixSongId, ot: otSec, pc: 1, op: 1 }],
          userid: Number(cred.userId) || 0,
          token: cred.token,
          type: 1
        };
        const youthBodyStr = JSON.stringify(youthBody);
        const youthQuery = {
          dfid: device.dfid,
          appid: CONCEPT_APPID,
          mid: device.mid,
          clientver: '11621',
          clienttime: youthTs,
          uuid: '-'
        };
        youthQuery.signature = kugouSignWithSalt(CONCEPT_SIGN_KEY, youthQuery, youthBodyStr);
        let resp = await host.net.request({
          url: 'https://gateway.kugou.com/playhistory/youth/v1/upload_songs?' + buildQuery(youthQuery),
          method: 'POST',
          timeoutMs: 12000,
          headers: {
            'User-Agent': 'Android16-1070-11621-130-0-HistoryCloudUploadSongsProtocol',
            'Content-Type': 'application/json; charset=utf-8',
            mid: device.mid,
            dfid: device.dfid,
            Cookie: buildKgCookie(cred)
          },
          body: youthBodyStr
        });
        let verdict = checkKgWriteResponse(resp, '酷狗听歌历史回传失败');

        // 2. Fallback: standard Android /playhistory/v1/upload_songs (appid=1005, plat=3).
        if (!verdict.ok && !verdict.expired) {
          resp = await kgSignedPost(
            'https://gateway.kugou.com/playhistory/v1/upload_songs',
            device,
            {
              songs: [{ mxid: meta.mixSongId, op: 1, ot: otSec, pc: 1 }],
              token: cred.token,
              userid: Number(cred.userId) || 0
            },
            { plat: 3, userid: cred.userId, token: cred.token },
            { Cookie: buildKgCookie(cred) }
          );
          const fbVerdict = checkKgWriteResponse(resp, '酷狗听歌历史回传失败');
          if (fbVerdict.ok || fbVerdict.expired) verdict = fbVerdict;
        }

        if (verdict.expired) {
          await markKgCredExpired(cred, revision, '酷狗播放上报返回登录态失效，请重新登录');
          return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，播放记录无法回传，请重新登录' };
        }
        if (!verdict.ok) {
          return { ok: false, message: verdict.message };
        }
        return { ok: true };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        const code = Number((e && e.errorCode) || 0);
        const isExpired = code === 20010 || code === 20018 || code === 20019 || /token|登录.*失效|登录.*过期|未登录/i.test(msg);
        if (isExpired) {
          await markKgCredExpired(cred, revision, '酷狗播放上报返回登录态失效，请重新登录');
          return { ok: false, cookieExpired: true, message: '酷狗音乐登录态已失效，播放记录无法回传，请重新登录' };
        }
        return { ok: false, message: '酷狗听歌历史回传失败：' + msg };
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'artist' || searchType === 'singer') {
        const resp = await host.net.request({
          url: 'https://songsearch.kugou.com/song_search_v2?keyword=' + encodeURIComponent(q) + '&page=' + page + '&pagesize=30&userid=0&platform=WebFilter&filter=2&iscorrection=1&area_code=1',
          method: 'GET'
        });
        const lists = (resp.body && resp.body.data && resp.body.data.lists) || [];
        const singerMap = {};
        const order = [];
        for (const song of lists) {
          const singers = Array.isArray(song.Singers) ? song.Singers : [];
          for (const s of singers) {
            const sid = s && s.id ? String(s.id) : '';
            if (sid && !singerMap[sid]) {
              singerMap[sid] = String(s.name || '');
              order.push(sid);
            }
          }
        }
        const qLower = q.toLowerCase();
        const matched = order.filter(id => {
          const n = singerMap[id].toLowerCase();
          return n && (n === qLower || n.indexOf(qLower) !== -1 || qLower.indexOf(n) !== -1);
        });
        const rest = order.filter(id => matched.indexOf(id) === -1);
        const idsToFetch = matched.concat(rest).slice(0, Math.min(limit, 10));
        const infos = await Promise.all(idsToFetch.map(id => fetchKgArtistInfo(id).catch(() => null)));
        const artists = infos.filter(Boolean);
        return { artists, total: artists.length, hasMore: false };
      }

      if (searchType === 'album') {
        const resp = await host.net.request({
          url: 'https://songsearch.kugou.com/song_search_v2?keyword=' + encodeURIComponent(q) + '&page=' + page + '&pagesize=' + limit + '&userid=0&platform=WebFilter&filter=4&iscorrection=1&area_code=1',
          method: 'GET'
        });
        const data = (resp.body && resp.body.data) || {};
        const lists = data.lists || [];
        const seen = {};
        const albums = [];
        for (const item of lists) {
          const id = String(item.AlbumID || item.albumid || '');
          const name = decodeHtml(item.AlbumName || item.albumname || item.album_name || '');
          if (!id || id === '0' || !name || seen[id]) continue;
          seen[id] = true;
          const coverUrl = normalizeCover(item.Image || item.img || item.AlbumImage || item.album_sizable_cover, 480);
          const artist = decodeHtml(item.SingerName || item.singername || item.author_name || '');
          albums.push({
            id,
            sourceId: 'kg',
            name,
            artist,
            coverUrl,
            publishTime: item.PublishDate || item.publish_date || null,
            actionId: 'openAlbum',
            actionPayload: { albumId: id, name, artist, coverUrl }
          });
        }
        const total = Number(data.total || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : lists.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'playlist' || searchType === 'songlist') {
        const resp = await host.net.request({
          url: 'https://msearchretry.kugou.com/api/v3/search/special?keyword=' + encodeURIComponent(q) + '&page=' + page + '&pagesize=' + limit + '&showtype=10&filter=0&version=7910&sver=2',
          method: 'GET'
        });
        const data = (resp.body && resp.body.data) || {};
        const info = Array.isArray(data.info) ? data.info : [];
        const playlists = info.map(item => {
          const id = String(item.specialid || '');
          const name = decodeHtml(item.specialname || '未知歌单');
          const coverUrl = normalizeCover(item.imgurl, 400);
          return {
            id,
            sourceId: 'kg',
            name,
            author: decodeHtml(item.nickname || ''),
            coverUrl,
            playCount: item.playcount ? formatPlayCount(item.playcount) : null,
            trackCount: Number(item.songcount || 0) || null,
            description: item.intro ? decodeHtml(item.intro) : null,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: id, name, coverUrl, author: decodeHtml(item.nickname || '') }
          };
        }).filter(p => p.id);
        const total = Number(data.total || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        const clienttime = nowSec();
        const params = {
          dfid: '-',
          mid: 'test_mid_123456',
          uuid: '-',
          appid: KG_APPID,
          clientver: KG_CLIENTVER,
          clienttime,
          keyword: q,
          page,
          pagesize: limit,
          platform: 'AndroidFilter'
        };
        const sig = kugouAndroidSignature(params, '');
        const sortedKeys = Object.keys(params).sort();
        const qs = sortedKeys.map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k]))).join('&');
        const resp = await host.net.request({
          url: 'https://complexsearch.kugou.com/v1/search/mv?' + qs + '&signature=' + sig,
          method: 'GET',
          headers: {
            'User-Agent': KG_UA,
            'kg-rc': '1',
            'kg-thash': '5d816a0',
            'kg-rec': '1',
            'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F',
            'x-router': 'complexsearch.kugou.com',
            dfid: params.dfid,
            mid: params.mid,
            clienttime: String(clienttime),
            Cookie: 'mid=' + params.mid
          }
        });
        const data = (resp.body && resp.body.data) || {};
        const rawList = Array.isArray(data.lists) ? data.lists : [];
        const mvs = rawList.map(item => {
          const rawPic = item.Pic || item.pic || item.imgurl || item.picurl || item.cover || '';
          const coverUrl = !rawPic
            ? null
            : (/^https?:/.test(rawPic) ? normalizeCover(rawPic, 400) : ('https://imge.kugou.com/mvhdpic/400/' + rawPic));
          const videoId = String(item.MvID || item.videoid || item.video_id || item.id || item.MvHash || '');
          const title = decodeHtml(item.MvName || item.mv_name || item.mvname || item.name || item.FileName || '未知 MV');
          const artist = decodeHtml(item.SingerName || item.singername || item.singer_name || item.singer || '');
          return {
            id: videoId,
            sourceId: 'kg',
            title,
            artist,
            coverUrl,
            duration: item.Duration || item.duration || null,
            playCount: (item.MvHot || item.play_times || item.playCount) ? formatPlayCount(item.MvHot || item.play_times || item.playCount) : null,
            videoId,
            actionId: 'resolveMv',
            actionPayload: {
              mvId: videoId,
              videoId,
              title,
              artist,
              coverUrl
            }
          };
        }).filter(m => m.id);
        const total = Number(data.total || 0) || null;
        const hasMore = total ? (page * limit < total && mvs.length > 0) : mvs.length >= limit;
        return { mvs, total, hasMore };
      }

      const resp = await host.net.request({
        url: 'https://songsearch.kugou.com/song_search_v2?platform=AndroidFilter&iscorrection=1&keyword=' + encodeURIComponent(q) + '&hifiquality=0&pagesize=' + limit + '&PrivilegeFilter=0&page=' + page,
        method: 'GET'
      });
      const data = (resp.body && resp.body.data) || {};
      const lists = data.lists || [];
      const totalCount = Number(data.total || 0) || null;
      const hasMore = totalCount ? (page * limit < totalCount && lists.length > 0) : lists.length >= limit;
      return { tracks: lists.map(mapSearchItem), total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const clienttime = nowSec();
        const params = {
          appid: KG_APPID,
          clienttime,
          clientver: KG_CLIENTVER,
          dfid: '-',
          mid: 'test_mid_123456',
          navid: 1,
          plat: 2,
          uuid: '-'
        };
        const sig = kugouAndroidSignature(params, '');
        const qs = Object.keys(params)
          .sort()
          .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])))
          .join('&');
        const resp = await host.net.request({
          url: 'https://gateway.kugou.com/api/v3/search/hot_tab?' + qs + '&signature=' + sig,
          method: 'GET',
          headers: {
            'User-Agent': KG_UA,
            'kg-rc': '1',
            'kg-thash': '5d816a0',
            'kg-rec': '1',
            'kg-rf': 'B9EDA08A64250DEFFBCADDEE00F8F25F',
            dfid: params.dfid,
            mid: params.mid,
            clienttime: String(clienttime),
            'x-router': 'msearch.kugou.com'
          }
        });
        const groups = (resp.body && resp.body.data && Array.isArray(resp.body.data.list))
          ? resp.body.data.list
          : [];
        const words = [];
        const seen = {};
        for (const group of groups) {
          const keywords = (group && Array.isArray(group.keywords)) ? group.keywords : [];
          for (const item of keywords) {
            const kw = decodeHtml((item && item.keyword) || '').trim();
            if (kw && !seen[kw]) {
              seen[kw] = true;
              words.push({
                keyword: kw,
                subtitle: item && item.reason ? decodeHtml(item.reason) : null,
                badge: item && item.icon === 1 ? '热' : (item && item.icon === 2 ? '新' : null)
              });
            }
          }
        }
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
          url: 'https://searchtip.kugou.com/getSearchTip?MusicTipCount=8&MVTipCount=2&albumcount=2&keyword=' +
            encodeURIComponent(q),
          method: 'GET'
        });
        const groups = (resp.body && Array.isArray(resp.body.data)) ? resp.body.data : [];
        const tips = [];
        const seen = {};
        for (const g of groups) {
          const records = (g && Array.isArray(g.RecordDatas)) ? g.RecordDatas : [];
          for (const rec of records) {
            const text = decodeHtml((rec && rec.HintInfo) || '').trim();
            const k = text.toLowerCase();
            if (text && !seen[k]) {
              seen[k] = true;
              tips.push(text);
            }
          }
        }
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sections = [];
      const { cred } = await loadAccountWithRev();
      const loggedIn = Boolean(cred && cred.userId && cred.token);

      if (loggedIn) {
        const [dailySongs, recPlaylists, newSongs] = await Promise.all([
          fetchDailyTracks(false).catch(() => []),
          fetchRecommendPlaylists(false).catch(() => []),
          fetchNewSongs(false).catch(() => [])
        ]);
        if (dailySongs.length) {
          sections.push({
            id: 'kg.daily',
            type: 'horizontal_shelf',
            title: '酷狗 · 每日推荐',
            subtitle: '共 ' + dailySongs.length + ' 首 · 点击播放',
            items: dailySongs.slice(0, 12).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playDailyTrack',
              payload: { index: i },
              presentation: { badges: [{ text: '酷狗日推' }] }
            }))
          });
        }
        if (recPlaylists.length) {
          sections.push({
            id: 'kg.recommend_playlists',
            type: 'horizontal_shelf',
            title: '酷狗 · 推荐歌单',
            items: recPlaylists.slice(0, 12).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, author: pl.author, playCount: pl.playCount, desc: pl.desc, origin: 'recommend' },
              presentation: { badges: [{ text: 'KG 推荐' }] }
            }))
          });
        }
        if (newSongs.length) {
          sections.push({
            id: 'kg.new_songs',
            type: 'horizontal_shelf',
            title: '酷狗 · 新歌速递',
            items: newSongs.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playNewSongTrack',
              payload: { index: i },
              presentation: { badges: [{ text: 'KG 新歌' }] }
            }))
          });
        }
      }

      if (!sections.some(s => s.id === 'kg.recommend_playlists')) {
        try {
          const sq = await fetchSongListSquare('5', '', 1);
          if (sq.list && sq.list.length) {
            sections.push({
              id: 'kg.songlist',
              type: 'horizontal_shelf',
              title: '酷狗 · 歌单精选',
              items: sq.list.slice(0, 10).map(pl => ({
                id: 'pl_' + pl.id,
                title: pl.name,
                subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
                coverUrl: pl.coverUrl,
                actionId: 'openPlaylist',
                payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, author: pl.author, playCount: pl.playCount, desc: pl.desc },
                presentation: { badges: [{ text: 'KG 歌单' }] }
              }))
            });
          }
        } catch (_) {}
      }

      try {
        const tracks = await fetchBoardPreview('8888', 10);
        if (tracks.length) {
          sections.push({
            id: 'kg.toplist',
            type: 'horizontal_shelf',
            title: '酷狗 · TOP500',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { rankId: '8888', page: 1, index: i },
              presentation: { badges: [{ text: 'KG' }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      const chip = args && args.filterChipId;
      if (chip === 'mine') {
        const mine = await fetchMineData(false);
        return buildMinePage(mine);
      }
      if (chip === 'fm') {
        return buildPersonalFmPage({});
      }
      if (chip === 'recommend') {
        return buildRecommendPage(false);
      }
      if (chip && BOARDS.some(b => b.id === String(chip))) {
        const rankId = String(chip);
        try {
          const detail = await fetchBoardPage(rankId, 1);
          return buildBoardPage(rankId, detail);
        } catch (_) {
          return buildBoardPage(rankId, { tracks: [], total: 0, page: 1, totalPages: 1 });
        }
      }
      if (!chip) {
        const { cred } = await loadAccountWithRev();
        if (cred && cred.userId && cred.token) {
          return buildRecommendPage(false);
        }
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
      const hash = String(extra.hash || '').trim();
      if (!hash) return null;

      const KG_LYRIC_APPID = '3116';
      const KG_LYRIC_CLIENTVER = '11070';
      const KG_LYRIC_SALT = 'LnT6xpN3khm36zse0QzvmgTZ3waWdRSA';
      const KRC_XOR_KEY = [
        0x40, 0x47, 0x61, 0x77, 0x5e, 0x32, 0x74, 0x47,
        0x51, 0x36, 0x31, 0x2d, 0xce, 0xd2, 0x6e, 0x69
      ];

      function signLyricParams(params) {
        const keys = Object.keys(params).sort();
        let joined = '';
        for (let i = 0; i < keys.length; i++) {
          joined += keys[i] + '=' + (params[keys[i]] != null ? String(params[keys[i]]) : '');
        }
        return host.utils.crypto.md5(KG_LYRIC_SALT + joined + KG_LYRIC_SALT);
      }

      function formatLrcTime(ms) {
        const safe = Math.max(0, Math.round(Number(ms) || 0));
        const m = String(Math.floor(safe / 60000)).padStart(2, '0');
        const s = String(Math.floor((safe % 60000) / 1000)).padStart(2, '0');
        const rem = String(safe % 1000).padStart(3, '0');
        return m + ':' + s + '.' + rem;
      }

      function parseKrcLines(krcText) {
        const out = [];
        const lines = String(krcText || '').replace(/\r/g, '').split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line || /^\[\w+:[^\]]*\]$/.test(line)) continue;
          const m = /^\[(\d+),(\d+)\](.*)$/.exec(line);
          if (!m) continue;
          const startMs = parseInt(m[1], 10) || 0;
          const body = m[3] || '';
          const words = [];
          const wordRe = /<\d+,\d+(?:,\d+)?>([^<]*)/g;
          let wm;
          while ((wm = wordRe.exec(body)) !== null) {
            if (wm[1]) words.push(wm[1]);
          }
          const text = words.length ? words.join('') : body.replace(/<\d+,\d+(?:,\d+)?>/g, '');
          out.push({ startMs, text });
        }
        return out;
      }

      function buildLanguageLrc(origLines, lyricContent, joinWithSpace, skipBlank) {
        const out = [];
        let blankOffset = 0;
        for (let i = 0; i < origLines.length; i++) {
          const orig = origLines[i];
          if (skipBlank && !orig.text.trim()) {
            blankOffset += 1;
            continue;
          }
          const idx = skipBlank ? i - blankOffset : i;
          if (idx < 0 || idx >= lyricContent.length) continue;
          const row = lyricContent[idx];
          if (!Array.isArray(row)) continue;
          const parts = row.map(v => String(v || '').trim()).filter(Boolean);
          if (!parts.length) continue;
          const text = joinWithSpace ? parts.join(' ') : parts[0];
          if (!text.trim()) continue;
          out.push('[' + formatLrcTime(orig.startMs) + ']' + text);
        }
        return out.length ? out.join('\n') : null;
      }

      function extractKrcTracks(krcText) {
        const origLines = parseKrcLines(krcText);
        const lrc = origLines
          .filter(l => l.text.trim())
          .map(l => '[' + formatLrcTime(l.startMs) + ']' + l.text.trim())
          .join('\n');
        let tlyric = null;
        let rlyric = null;
        const langMatch = /^\[language:([^\]]*)\]$/m.exec(String(krcText || '').replace(/\r/g, ''));
        if (langMatch && langMatch[1] && origLines.length) {
          try {
            const langJson = host.utils.buffer.bufToString(
              host.utils.buffer.from(langMatch[1].trim(), 'base64'),
              'utf8'
            );
            const parsed = JSON.parse(langJson);
            const content = parsed && Array.isArray(parsed.content) ? parsed.content : [];
            for (let i = 0; i < content.length; i++) {
              const item = content[i];
              if (!item || !Array.isArray(item.lyricContent)) continue;
              const t = Number(item.type);
              if (t === 0) {
                rlyric = buildLanguageLrc(origLines, item.lyricContent, true, true);
              } else if (t === 1) {
                tlyric = buildLanguageLrc(origLines, item.lyricContent, false, false);
              }
            }
          } catch (_) {}
        }
        return { lyric: lrc || '', tlyric, rlyric };
      }

      async function decryptKrc(base64Content) {
        const rawBytes = host.utils.buffer.from(String(base64Content || '').trim(), 'base64');
        if (!rawBytes || rawBytes.length <= 4) return '';
        const xored = new Uint8Array(rawBytes.length - 4);
        for (let i = 0; i < xored.length; i++) {
          xored[i] = rawBytes[i + 4] ^ KRC_XOR_KEY[i % KRC_XOR_KEY.length];
        }
        const inflated = await host.utils.zlib.inflate(xored);
        return host.utils.buffer.bufToString(inflated, 'utf8');
      }

      // 1. Primary path: signed Kugou v1/search + KRC verbatim download
      try {
        const clientTimeSec = String(Math.floor(Date.now() / 1000));
        const commonHeaders = {
          'User-Agent': 'Android14-1070-11070-201-0-Lyric-wifi',
          clienttime: clientTimeSec,
          'kg-rc': '1',
          'kg-rec': '1'
        };
        const searchParams = {
          appid: KG_LYRIC_APPID,
          clientver: KG_LYRIC_CLIENTVER,
          album_audio_id: String(extra.albumAudioId || '0'),
          duration: String(Number(track && track.durationMs) || 0),
          hash,
          keyword: String((track && track.title) || '').trim(),
          lrctxt: '1',
          man: 'no'
        };
        searchParams.signature = signLyricParams(searchParams);
        const searchQs = Object.keys(searchParams)
          .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(searchParams[k]))
          .join('&');
        const searchResp = await host.net.request({
          url: 'https://lyrics.kugou.com/v1/search?' + searchQs,
          method: 'GET',
          headers: commonHeaders
        });
        const candidates = (searchResp.body && searchResp.body.candidates) || [];
        const cand = candidates[0] || null;
        if (cand && cand.id && cand.accesskey) {
          const krctype = Number(cand.krctype);
          const contenttype = Number(cand.contenttype);
          const fmt = krctype === 1 && contenttype !== 1 ? 'krc' : 'lrc';
          const dlParams = {
            accesskey: String(cand.accesskey),
            appid: KG_LYRIC_APPID,
            charset: 'utf8',
            client: 'mobi',
            clientver: KG_LYRIC_CLIENTVER,
            fmt,
            id: String(cand.id),
            ver: '1'
          };
          dlParams.signature = signLyricParams(dlParams);
          const dlQs = Object.keys(dlParams)
            .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(dlParams[k]))
            .join('&');
          const dlResp = await host.net.request({
            url: 'https://lyrics.kugou.com/download?' + dlQs,
            method: 'GET',
            headers: commonHeaders
          });
          const dlBody = dlResp.body || {};
          if (dlBody.content) {
            const retFmt = String(dlBody.fmt || fmt).toLowerCase();
            const retType = Number(dlBody.contenttype);
            if (retType === 2 || retFmt === 'lrc') {
              const lrc = host.utils.buffer.bufToString(
                host.utils.buffer.from(String(dlBody.content), 'base64'),
                'utf8'
              );
              if (lrc && lrc.trim()) return { lyric: lrc };
            } else {
              const krcText = await decryptKrc(dlBody.content);
              if (krcText && krcText.trim()) {
                const tracks = extractKrcTracks(krcText);
                return {
                  lyric: tracks.lyric,
                  ...(tracks.tlyric ? { tlyric: tracks.tlyric } : {}),
                  ...(tracks.rlyric ? { rlyric: tracks.rlyric } : {}),
                  lxlyric: krcText
                };
              }
            }
          }
        }
      } catch (_) {}

      // 2. Fallback: legacy krcs.kugou.com LRC search
      const searchResp = await host.net.request({
        url: 'https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=' + encodeURIComponent(track.title || '') + '&hash=' + encodeURIComponent(hash),
        method: 'GET'
      });
      const cand = (searchResp.body && searchResp.body.candidates && searchResp.body.candidates[0]) || null;
      if (!cand) return null;
      const dlResp = await host.net.request({
        url: 'https://lyrics.kugou.com/download?ver=1&client=pc&id=' + encodeURIComponent(cand.id) + '&accesskey=' + encodeURIComponent(cand.accesskey) + '&fmt=lrc&charset=utf8',
        method: 'GET'
      });
      const content = dlResp.body && dlResp.body.content;
      if (!content) return null;
      return {
        lyric: host.utils.buffer.bufToString(host.utils.buffer.from(content, 'base64'), 'utf8')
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
      if (actionId === 'openDailyRecommend' || actionId === 'openDailySongs') {
        const tracks = await fetchDailyTracks(Boolean(payload.force));
        return { page: buildDailyRecommendPage(tracks) };
      }
      if (actionId === 'playDailyTrack') {
        const tracks = await fetchDailyTracks(false);
        if (!tracks.length) return { toast: '酷狗每日推荐暂未加载到歌曲' };
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openNewSongs') {
        const tracks = await fetchNewSongs(Boolean(payload.force));
        return { page: buildNewSongsPage(tracks) };
      }
      if (actionId === 'playNewSongTrack') {
        const tracks = await fetchNewSongs(false);
        if (!tracks.length) return { toast: '酷狗新歌速递暂未加载到歌曲' };
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecommendPlaylists') {
        const playlists = await fetchRecommendPlaylists(Boolean(payload.force));
        return { page: buildRecommendPlaylistsPage(playlists) };
      }
      if (actionId === 'startAccountLogin') {
        return startLoginFlow(payload.method || 'phone_sms');
      }
      if (actionId === 'kgSendSms') {
        return handleSendSms(payload.mobile);
      }
      if (actionId === 'kgVerifyCaptcha') {
        return handleVerifyCaptcha(payload);
      }
      if (actionId === 'kgLoginBySms') {
        return handleLoginBySms(payload.mobile, payload.code);
      }
      if (actionId === 'kgCompleteCookieLogin') {
        try {
          const cred = parseKgCookieInput(payload.cookie || '');
          try {
            await fetchUserPlaylistGroups(cred);
            cred.status = 'healthy';
            cred.lastVerifiedAt = nowSec();
          } catch (_) {
            cred.status = 'degraded';
          }
          await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
          clearPersonalCaches();
          return { accountChanged: true, refreshView: true, toast: '酷狗 Cookie 已验证并保存' };
        } catch (e) {
          return { toast: String(e && e.message || e) };
        }
      }
      if (actionId === 'openMine') {
        const mine = await fetchMineData(Boolean(payload.force));
        return { page: buildMinePage(mine) };
      }
      if (actionId === 'openPersonalFm') {
        return { page: await buildPersonalFmPage({ forceScenes: Boolean(payload.force) }) };
      }
      if (actionId === 'selectKgFmMode') {
        const prev = loadKgFmPrefs();
        const next = saveKgFmPrefs({
          mode: String(payload.mode || 'normal'),
          songPoolId: prev.songPoolId,
          sceneTagId: 0,
          sceneName: ''
        });
        fmSession.curMark = '';
        fmSession.markList = '';
        const modeObj = KG_FM_MODES.find(m => m.id === next.mode) || KG_FM_MODES[0];
        return {
          page: await buildPersonalFmPage({ prefs: next, action: 'login' }),
          replacePage: true,
          toast: '已切换收听模式：' + modeObj.label
        };
      }
      if (actionId === 'selectKgFmPool') {
        const prev = loadKgFmPrefs();
        const next = saveKgFmPrefs({
          mode: prev.mode,
          songPoolId: Number(payload.songPoolId != null ? payload.songPoolId : 0),
          sceneTagId: 0,
          sceneName: ''
        });
        const poolObj = KG_FM_POOLS.find(p => p.id === next.songPoolId) || KG_FM_POOLS[0];
        return {
          page: await buildPersonalFmPage({ prefs: next, action: 'change_song_pool' }),
          replacePage: true,
          toast: '已切换 AI 推荐偏好：' + poolObj.label
        };
      }
      if (actionId === 'selectKgFmScene') {
        const prev = loadKgFmPrefs();
        const tagId = Math.max(0, Math.floor(Number(payload.tagId || 0)));
        const sceneName = tagId > 0 ? String(payload.sceneName || '') : '';
        const next = saveKgFmPrefs({
          mode: prev.mode,
          songPoolId: prev.songPoolId,
          sceneTagId: tagId,
          sceneName
        });
        return {
          page: await buildPersonalFmPage({ prefs: next, action: 'login' }),
          replacePage: true,
          toast: tagId > 0 ? ('已切换场景电台：' + (sceneName || ('场景 #' + tagId))) : '已切换回私人 FM'
        };
      }
      if (actionId === 'refreshPersonalFm') {
        const prefs = loadKgFmPrefs();
        return {
          page: await buildPersonalFmPage({
            prefs,
            action: fmSession.lastTrack ? 'play' : 'login',
            lastTrack: fmSession.lastTrack
          }),
          replacePage: true,
          toast: '已刷新酷狗私人 FM 推荐'
        };
      }
      if (actionId === 'dislikePersonalFmTrack') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录酷狗音乐账号' };
        const prefs = loadKgFmPrefs();
        const idx = Math.max(0, Number(payload.index || 0));
        const target = (fmSession.tracks && fmSession.tracks[idx]) || fmSession.lastTrack || null;
        return {
          page: await buildPersonalFmPage({
            prefs,
            action: 'garbage',
            lastTrack: target,
            isOverplay: false
          }),
          replacePage: true,
          toast: target ? ('已标记不喜欢「' + target.title + '」，为你重新匹配口味') : '已重新匹配口味'
        };
      }
      if (actionId === 'playPersonalFmTrack' || actionId === 'startPersonalFm') {
        const { cred } = await loadAccountWithRev();
        const prefs = normalizeKgFmPrefs(
          payload && (payload.mode != null || payload.songPoolId != null || payload.sceneTagId != null)
            ? payload
            : loadKgFmPrefs()
        );
        if (!cred && prefs.sceneTagId === 0) {
          return { openAccountPanel: true, toast: '请先登录酷狗音乐账号后开启私人 FM' };
        }
        let tracks = (actionId === 'playPersonalFmTrack' && Array.isArray(fmSession.tracks) && fmSession.tracks.length)
          ? fmSession.tracks.slice()
          : [];
        if (!tracks.length) {
          tracks = await fetchKgFmBatchByPrefs(cred, prefs, { action: 'login', pageSize: 6 }).catch(() => []);
          fmSession.tracks = tracks;
        }
        if (!tracks.length) return { toast: '暂未获取到酷狗私人 FM 歌曲' };
        const startIdx = Math.max(0, Math.min(tracks.length - 1, Number(payload.index || 0)));
        const label = '酷狗 · ' + formatKgFmPreferenceLabel(prefs);
        return {
          playTracks: tracks,
          startIndex: startIdx,
          toast: label + ' 已开始播放',
          queueContinuation: {
            sessionId: 'kg_fm_' + Date.now(),
            label,
            nextBatchActionId: 'nextPersonalFmBatch',
            payload: {
              mode: prefs.mode,
              songPoolId: prefs.songPoolId,
              sceneTagId: prefs.sceneTagId,
              sceneName: prefs.sceneName
            }
          }
        };
      }
      if (actionId === 'nextPersonalFmBatch') {
        const { cred } = await loadAccountWithRev();
        const prefs = normalizeKgFmPrefs(
          payload && (payload.mode != null || payload.songPoolId != null || payload.sceneTagId != null)
            ? payload
            : loadKgFmPrefs()
        );
        if (!cred && prefs.sceneTagId === 0) return { playTracks: [] };
        const prevRecent = new Set(fmSession.recentIds.slice(-30));
        const tracks = await fetchKgFmBatchByPrefs(cred, prefs, {
          action: 'play',
          lastTrack: fmSession.lastTrack,
          remainSongCnt: 0,
          pageSize: 5
        }).catch(() => []);
        const fresh = tracks.filter(t => t && t.id && !prevRecent.has(t.id));
        return { playTracks: fresh.length ? fresh : tracks };
      }
      if (actionId === 'openRecentHistory') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录酷狗音乐账号' };
        const tracks = await fetchKgRecentHistory(cred).catch(() => []);
        cachedKgExtras.recent = tracks;
        return {
          page: buildKgTrackCollectionPage(
            'kg_recent_history',
            '酷狗 · 最近播放',
            '共 ' + tracks.length + ' 首最近听歌记录',
            tracks,
            'playCachedKgExtra',
            { backActionId: 'openMine', backLabel: '返回我的', playPayloadBase: { key: 'recent' } }
          )
        };
      }
      if (actionId === 'openListenRank') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录酷狗音乐账号' };
        const week = payload.week !== false;
        const tracks = await fetchKgListenRank(cred, week).catch(() => []);
        const cacheKey = week ? 'rank_week' : 'rank_all';
        cachedKgExtras[cacheKey] = tracks;
        return {
          page: buildKgTrackCollectionPage(
            'kg_listen_rank_' + (week ? 'week' : 'all'),
            '酷狗 · 听歌排行（' + (week ? '近一周' : '全部时间') + '）',
            '共 ' + tracks.length + ' 首',
            tracks,
            'playCachedKgExtra',
            {
              backActionId: 'openMine',
              backLabel: '返回我的',
              playPayloadBase: { key: cacheKey },
              extraHeaderActions: [
                { id: 'openListenRank', label: week ? '切换全部时间' : '切换近一周', iconName: 'refresh', payload: { week: !week } }
              ]
            }
          )
        };
      }
      if (actionId === 'openFollowedArtists') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录酷狗音乐账号' };
        const artists = await fetchKgFollowedArtists(cred).catch(() => []);
        return {
          page: {
            id: 'kg_followed_artists',
            title: '酷狗 · 关注歌手',
            subtitle: '共关注 ' + artists.length + ' 位歌手',
            headerActions: [{ id: 'openMine', label: '返回我的', iconName: 'back' }],
            blocks: [
              artists.length
                ? {
                    id: 'kg_fol_artists_grid',
                    type: 'dial_grid',
                    title: '关注的歌手（' + artists.length + '）',
                    columns: 3,
                    items: artists.map(ar => ({
                      id: 'art_' + ar.id,
                      title: ar.name,
                      subtitle: '酷狗歌手',
                      coverUrl: ar.coverUrl,
                      actionId: 'openArtist',
                      payload: { artistId: ar.id, name: ar.name, coverUrl: ar.coverUrl },
                      presentation: { coverShape: 'circle' }
                    }))
                  }
                : { id: 'kg_fol_empty', type: 'empty_state', title: '暂无关注歌手', subtitle: '关注歌手后会同步显示在此处' }
            ]
          }
        };
      }
      if (actionId === 'openCloudDisk') {
        const { cred } = await loadAccountWithRev();
        if (!cred) return { openAccountPanel: true, toast: '请先登录酷狗音乐账号' };
        const cloud = await fetchKgCloudDisk(cred).catch(() => ({ tracks: [], usedBytes: 0, maxBytes: 0 }));
        cachedKgExtras.cloud = cloud.tracks;
        const quota = cloud.maxBytes > 0
          ? ('已用 ' + formatKgBytes(cloud.usedBytes) + ' / ' + formatKgBytes(cloud.maxBytes))
          : ('共 ' + cloud.tracks.length + ' 首云盘歌曲');
        return {
          page: buildKgTrackCollectionPage(
            'kg_cloud_disk',
            '酷狗音乐云盘',
            quota,
            cloud.tracks,
            'playCachedKgExtra',
            { backActionId: 'openMine', backLabel: '返回我的', playPayloadBase: { key: 'cloud' } }
          )
        };
      }
      if (actionId === 'playCachedKgExtra') {
        const list = cachedKgExtras[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openUserPlaylist') {
        const gid = String(payload.globalCollectionId || '');
        if (!gid) return {};
        const detail = await fetchUserPlaylistSongs(gid, Number(payload.page || 1), payload);
        return { page: buildUserPlaylistPage(detail) };
      }
      if (actionId === 'playUserPlaylistTrack') {
        const gid = String(payload.globalCollectionId || '');
        const detail = await fetchUserPlaylistSongs(gid, Number(payload.page || 1), payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await kg_kidsFetch(mode, page);
        return { page: kg_buildKidsPage(mode, page, data) };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const d = cachedKids['kids:songs:' + page];
        const tracks = (d && d.rawTracks) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openSquare') {
        const sortId = String(payload.sortId || '5');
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
        const artistId = String(payload.artistId || payload.id || '');
        if (!artistId) return {};
        const [tracks, albums] = await Promise.all([
          fetchKgArtistSongs(artistId),
          fetchKgArtistAlbums(artistId)
        ]);
        const extraBlocks = [];
        if (albums.length) {
          extraBlocks.push({
            id: 'kg_artist_albums_' + artistId,
            type: 'horizontal_shelf',
            title: '热门专辑',
            items: albums.map(al => ({
              id: 'al_' + al.id,
              title: al.name,
              subtitle: al.songCount ? al.songCount + '首' : (al.publishTime || ''),
              coverUrl: al.coverUrl,
              actionId: 'openAlbum',
              payload: { albumId: al.id, name: al.name, coverUrl: al.coverUrl }
            }))
          });
        }
        return {
          page: buildKgTrackCollectionPage(
            'kg_artist_' + artistId,
            String(payload.name || '歌手热门歌曲'),
            '热门单曲 ' + tracks.length + ' 首' + (albums.length ? ' · ' + albums.length + ' 张专辑' : ''),
            tracks,
            'playArtistTrack',
            { playPayloadBase: { artistId }, extraBlocks }
          )
        };
      }
      if (actionId === 'playArtistTrack') {
        const tracks = await fetchKgArtistSongs(String(payload.artistId || ''));
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        const detail = await fetchKgAlbumDetail(albumId, payload);
        return {
          page: buildKgTrackCollectionPage(
            'kg_album_' + albumId,
            detail.name,
            detail.artist || '酷狗专辑',
            detail.tracks,
            'playAlbumTrack',
            { playPayloadBase: { albumId } }
          )
        };
      }
      if (actionId === 'playAlbumTrack') {
        const detail = await fetchKgAlbumDetail(String(payload.albumId || ''));
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'resolveMv') {
        try {
          const resolved = await resolveKgMvUrl(payload);
          return {
            mvStream: {
              url: resolved.url,
              resolution: resolved.resolution,
              availableResolutions: resolved.availableResolutions,
              title: String(payload.title || payload.name || ''),
              artist: String(payload.artist || payload.singer || ''),
              coverUrl: payload.coverUrl || null,
              headers: { 'User-Agent': KG_UA },
              sourceId: 'kg',
              mvId: String(payload.videoId || payload.mvId || payload.id || '')
            }
          };
        } catch (e) {
          return { toast: String((e && e.message) || '获取酷狗 MV 链接失败') };
        }
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || '');
        if (!playlistId) return {};
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page, payload);
        return { page: buildPlaylistDetailPage(detail, payload.origin) };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'selectBoard') {
        const rankId = String(payload.rankId || '8888');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(rankId, page);
        return { page: buildBoardPage(rankId, detail) };
      }
      if (actionId === 'playBoardTrack') {
        const rankId = String(payload.rankId || '8888');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(rankId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? '酷狗音乐接口连通正常：已返回「' + res.tracks[0].title + '」'
          : '酷狗音乐搜索未返回结果'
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
  "id": "kg.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "kg_brand_item",
      "title": "酷狗音乐 · 就是歌多",
      "subtitle": "每日推荐 · 新歌速递 · 猜你喜欢",
      "actionId": "openSquare",
      "payload": {
        "sortId": "5",
        "tagId": "",
        "page": 1
      },
      "presentation": {
        "badges": [
          {
            "text": "酷狗音乐"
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
