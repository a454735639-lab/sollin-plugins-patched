(function() {
  const DEVICE_ID = '963B7AA0D21511ED807EE5846EC87D20';
  const SIG_MD5 = '6cdc72a439cef99a3418d2a78aa28c73';
  const ACCOUNT_SECRET_KEY = 'mg_account_cred';
  const MIGU_SOURCE_ID = '220024';
  const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const PLAZA_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1',
    Referer: 'https://m.music.migu.cn/'
  };

  const LOGIN_METHODS = [
    { id: 'qr', label: '咪咕 App 扫码登录', kind: 'qr', subtitle: '打开手机端咪咕音乐 App 扫码确认' },
    { id: 'phone_sms', label: '手机号短信登录', kind: 'form', subtitle: '使用中国移动/咪咕绑定手机号验证码登录' },
    { id: 'web', label: '咪咕网页登录', kind: 'web', subtitle: '打开咪咕音乐网页版登录（支持图形验证码/密码）' },
    { id: 'cookie', label: '手动导入 Cookie', kind: 'cookie', subtitle: '粘贴咪咕音乐 Cookie 字符串或 JSON' }
  ];

  const qrSessions = {};
  const smsSessions = {};
  let cachedRsaKey = null;

  function maskId(id) {
    const s = String(id || '').trim();
    if (!s) return '';
    if (s.length <= 4) return s;
    return s.slice(0, 2) + '****' + s.slice(-2);
  }

  function randomHex(len) {
    try {
      const bytes = host.utils.crypto.randomBytes(Math.ceil(len / 2));
      return host.utils.buffer.bufToString(bytes, 'hex').slice(0, len);
    } catch (_) {
      let out = '';
      for (let i = 0; i < len; i++) out += Math.floor(Math.random() * 16).toString(16);
      return out;
    }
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

  function mergeSetCookies(jar, setCookies) {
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

  function serializeCookies(jar) {
    const parts = [];
    for (const k of Object.keys(jar || {})) {
      if (jar[k]) parts.push(k + '=' + jar[k]);
    }
    return parts.join('; ');
  }

  function extractUidFromCookiesOrUrl(jar, urlStr, resultObj) {
    const candidates = [
      resultObj && (resultObj.uid || resultObj.userId || resultObj.userid)
    ];
    if (urlStr) {
      const m = String(urlStr).match(/[?&](?:uid|userId|userid|miguUid)=([0-9]{5,14})/i);
      if (m) candidates.push(m[1]);
    }
    for (const key of Object.keys(jar || {})) {
      const lk = key.toLowerCase();
      if (['uid', 'userid', 'user_id', 'miguuid', 'migu_uid', 'music_uid', 'mg_uid'].indexOf(lk) !== -1) {
        if (/^[0-9]{5,14}$/.test(String(jar[key]))) candidates.push(String(jar[key]));
      }
    }
    for (const c of candidates) {
      if (c && String(c).trim()) return String(c).trim();
    }
    return '';
  }

  async function loadAccountCred() {
    if (!host.storage || !host.storage.secretGet) return null;
    try {
      const raw = await host.storage.secretGet(ACCOUNT_SECRET_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.cookie) return null;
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

  function modPowBigInt(base, exp, mod) {
    let result = 1n;
    let b = base % mod;
    let e = exp;
    while (e > 0n) {
      if (e & 1n) result = (result * b) % mod;
      e >>= 1n;
      b = (b * b) % mod;
    }
    return result;
  }

  function rsaEncryptPKCS1Hex(text, modulusHex, exponentHex) {
    const k = Math.ceil(modulusHex.length / 2);
    const msgBytes = host.utils.buffer.from(String(text), 'utf8');
    if (msgBytes.length > k - 11) throw new Error('RSA plaintext too long');
    const psLen = k - msgBytes.length - 3;
    const padded = new Uint8Array(k);
    padded[0] = 0x00;
    padded[1] = 0x02;
    const rnd = host.utils.crypto.randomBytes(psLen + 16);
    let ri = 0;
    for (let i = 0; i < psLen; i++) {
      let b = rnd[ri++ % rnd.length] & 0xff;
      if (b === 0) b = ((i * 37 + 19) % 254) + 1;
      padded[2 + i] = b;
    }
    padded[2 + psLen] = 0x00;
    for (let i = 0; i < msgBytes.length; i++) padded[3 + psLen + i] = msgBytes[i];
    const mHex = host.utils.buffer.bufToString(padded, 'hex');
    const c = modPowBigInt(BigInt('0x' + mHex), BigInt('0x' + (exponentHex || '010001')), BigInt('0x' + modulusHex));
    return c.toString(16).padStart(k * 2, '0');
  }

  async function fetchMiguRsaKey() {
    if (cachedRsaKey && Date.now() - cachedRsaKey.ts < 30 * 60 * 1000) return cachedRsaKey;
    const resp = await host.net.request({
      url: 'https://passport.migu.cn/password/publickey',
      method: 'POST',
      headers: {
        'User-Agent': WEB_UA,
        Referer: 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json, text/javascript, */*; q=0.01'
      }
    });
    const res = resp && resp.body && resp.body.result;
    if (!res || !res.modulus) throw new Error('获取咪咕加密公钥失败');
    cachedRsaKey = { modulus: String(res.modulus), exponent: String(res.publicExponent || '010001'), ts: Date.now() };
    return cachedRsaKey;
  }

  async function exchangeMiguSsoTicket(resultObj, initialJar, loginType) {
    let jar = Object.assign({}, initialJar || {});
    let target = String((resultObj && (resultObj.redirectURL || resultObj.redirectUrl || resultObj.url)) || ('https://passport.migu.cn/sso/login?sourceid=' + MIGU_SOURCE_ID));
    const token = String((resultObj && (resultObj.token || resultObj.ticket || resultObj.st || resultObj.authTicket)) || '').trim();
    if (token) {
      const sep = target.indexOf('?') === -1 ? '?' : '&';
      if (loginType === 'QRCSSO') {
        target += sep + 'token=' + encodeURIComponent(token) + '&logintype=QRCSSO&qrclogin=1&callbackURL=' + encodeURIComponent('https://music.migu.cn/');
      } else {
        target += sep + 'token=' + encodeURIComponent(token) + '&logintype=SMS_CODE';
      }
    }
    let referer = 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID;
    let landedUrl = target;
    for (let hop = 0; hop < 6; hop++) {
      const resp = await host.net.request({
        url: target,
        method: 'GET',
        followRedirects: false,
        headers: {
          'User-Agent': WEB_UA,
          Referer: referer,
          Cookie: serializeCookies(jar)
        }
      });
      jar = mergeSetCookies(jar, resp.setCookies);
      const loc = resp.headers && (resp.headers.location || resp.headers.Location);
      if (loc && resp.statusCode >= 300 && resp.statusCode < 400) {
        referer = target;
        target = String(loc).startsWith('/') ? ('https://passport.migu.cn' + loc) : String(loc);
        landedUrl = target;
        continue;
      }
      break;
    }
    const uid = extractUidFromCookiesOrUrl(jar, landedUrl, resultObj);
    return { jar, cookie: serializeCookies(jar), uid };
  }

  async function miguPcGet(path, cred) {
    const headers = {
      'User-Agent': WEB_UA,
      Referer: 'https://music.migu.cn/'
    };
    if (cred && cred.cookie) headers.Cookie = cred.cookie;
    if (cred && cred.uid) headers.uid = String(cred.uid);
    const resp = await host.net.request({
      url: 'https://app.u.nf.migu.cn' + path,
      method: 'GET',
      headers
    });
    return resp.body || {};
  }

  async function fetchMiguUserProfile(cred) {
    if (!cred || !cred.cookie) return { ok: false, expired: false };
    try {
      const body = await miguPcGet('/pc/user/h5/queryUserInfo/v1.0', cred);
      const infoText = String(body.info || '');
      if (/登录已失效|登录失效|未登录|未授权|token已失效/.test(infoText)) {
        return { ok: false, expired: true, message: infoText };
      }
      const u = body.userInfoItem || (body.data && body.data.userInfoItem) || null;
      if (body.code === '000000' && u) {
        return {
          ok: true,
          uid: String(u.uid || u.userId || cred.uid || ''),
          nickname: String(u.nickName || u.nickname || u.name || ''),
          avatarUrl: normalizeCover(u.bigIcon || u.middleIcon || u.smallIcon || u.icon),
          vipLabel: String(u.vipName || u.memberName || (Number(u.vipType || u.vipLevel || 0) > 0 ? '咪咕白金会员' : '普通用户'))
        };
      }
    } catch (_) {}
    try {
      const body = await miguPcGet('/pc/user/home-page/trust-uid/v1.0', cred);
      const d = body && body.code === '000000' && body.data;
      if (d) {
        const u = d.userInfo || d;
        return {
          ok: true,
          uid: String(u.uid || u.userId || cred.uid || ''),
          nickname: String(u.nickName || u.nickname || cred.nickname || ''),
          avatarUrl: normalizeCover(u.bigIcon || u.avatar || (u.imgItem && u.imgItem.img) || cred.avatarUrl),
          vipLabel: String(u.vipName || u.memberName || cred.vipLabel || '已登录')
        };
      }
    } catch (_) {}
    return { ok: false, expired: false };
  }

  async function fetchMiguHomePageLibrary(cred) {
    if (!cred || !cred.cookie) return { created: [], collected: [], likedPlaylistId: '' };
    const body = await miguPcGet('/pc/user/home-page/trust-uid/v1.0', cred);
    const d = (body && body.data) || {};
    function mapPl(item) {
      return {
        id: String(item.musicListId || item.id || ''),
        name: String(item.title || item.musicListName || '未命名歌单'),
        total: Number(item.musicNum || item.songCount || 0),
        coverUrl: normalizeCover((item.imgItem && (item.imgItem.img || item.imgItem.webpImg)) || item.img),
        author: String(item.ownerName || ''),
        desc: String(item.summary || '')
      };
    }
    const createdRaw = (d.myCreatedMusicLists && d.myCreatedMusicLists.createdMusicLists) || [];
    const collectedRaw = (d.myCollectedMusicLists && d.myCollectedMusicLists.collectMusicLists) || [];
    let likedPlaylistId = '';
    const priv = Array.isArray(d.userPrivateItems) ? d.userPrivateItems : [];
    for (const item of priv) {
      if (item && String(item.title || '').indexOf('喜欢') !== -1) {
        const m = String(item.actionUrl || '').match(/musicListId=(\d+)/);
        if (m) { likedPlaylistId = m[1]; break; }
      }
    }
    return {
      created: createdRaw.map(mapPl).filter(p => p.id),
      collected: collectedRaw.map(mapPl).filter(p => p.id),
      likedPlaylistId
    };
  }

  async function fetchMiguRealAlbumDetail(albumId, fallbackMeta) {
    const idStr = String(albumId || '').trim();
    if (!idStr) return null;
    try {
      const [metaBody, songBody] = await Promise.all([
        miguPcGet('/pc/resource/album/v2.0?albumId=' + encodeURIComponent(idStr), null).catch(() => ({})),
        miguPcGet('/pc/resource/album/song/v2.0?albumId=' + encodeURIComponent(idStr) + '&pageNo=1&pageSize=100', null).catch(() => ({}))
      ]);
      const md = (metaBody && metaBody.data) || {};
      const sd = (songBody && songBody.data) || {};
      const list = Array.isArray(sd.songList) ? sd.songList : [];
      if (!list.length) return null;
      const artist = Array.isArray(md.singerList)
        ? md.singerList.map(s => s && s.name).filter(Boolean).join('、')
        : ((fallbackMeta && fallbackMeta.artist) || '');
      return {
        name: String(md.title || (fallbackMeta && fallbackMeta.name) || '咪咕专辑'),
        artist: artist || '咪咕专辑',
        coverUrl: normalizeCover((Array.isArray(md.imgItems) && md.imgItems[0] && md.imgItems[0].img) || (fallbackMeta && fallbackMeta.coverUrl)),
        publishDate: String(md.publishDate || ''),
        tracks: list.map(mapSong)
      };
    } catch (_) {
      return null;
    }
  }

  async function fetchMiguPcDiscovery() {
    const out = { recSongs: [], newAlbums: [] };
    try {
      const body = await miguPcGet('/pc/bmw/page-data/music-index-show/v2.0?templateVersion=1', null);
      const contents = (body && body.data && Array.isArray(body.data.contents)) ? body.data.contents : [];
      const contentIds = [];
      for (const block of contents) {
        if (!block) continue;
        const view = String(block.view || '');
        const items = Array.isArray(block.contents) ? block.contents : [];
        if (view === 'ZJ-Song-Scroll' || view === 'ZJ-Rec-Song-Compound') {
          for (const it of items) {
            const cid = String((it && (it.resId || it.contentId)) || '').trim();
            if (cid && contentIds.indexOf(cid) === -1) contentIds.push(cid);
          }
        } else if (view === 'ZJ-Album-Scroll') {
          for (const it of items) {
            const action = String((it && it.action) || '');
            const m = action.match(/album-info\?id=(\d+)/);
            if (!m) continue;
            out.newAlbums.push({
              id: m[1],
              name: String(it.txt || '新碟'),
              artist: String(it.txt2 || ''),
              coverUrl: normalizeCover(it.img)
            });
          }
        }
      }
      if (contentIds.length) {
        const batch = await miguPcGet('/pc/resource/song/by-contentids/v2.0?contentId=' + encodeURIComponent(contentIds.slice(0, 30).join('|')), null);
        const rows = Array.isArray(batch && batch.data) ? batch.data : [];
        out.recSongs = rows.map(mapSong);
      }
    } catch (_) {}
    return out;
  }

  function buildAccountSummary(cred) {
    if (!cred || !cred.cookie) {
      return {
        pluginName: '咪咕音乐 (MG)',
        loggedIn: false,
        status: 'loggedOut',
        description: '支持咪咕 App 扫码、手机号 RSA 短信验证码、网页或 Cookie 登录，解锁我喜欢与个人歌单',
        supportsRenewal: false,
        canRenew: false,
        loginMethods: LOGIN_METHODS
      };
    }
    const details = {};
    if (cred.uid) details['用户 ID'] = maskId(cred.uid);
    if (cred.vipLabel) details['会员状态'] = cred.vipLabel;
    if (cred.loginMethod) details['登录方式'] = cred.loginMethod;
    return {
      pluginName: '咪咕音乐 (MG)',
      loggedIn: true,
      status: cred.status || 'healthy',
      accountIdMasked: cred.uid ? maskId(cred.uid) : '已登录',
      nickname: cred.nickname || (cred.uid ? '咪咕用户 ' + maskId(cred.uid) : '咪咕用户'),
      avatarUrl: cred.avatarUrl || null,
      description: cred.vipLabel ? ('当前状态：' + cred.vipLabel) : '已连接咪咕音乐账号',
      details,
      supportsRenewal: false,
      canRenew: false,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      loginMethods: LOGIN_METHODS
    };
  }

  async function hydrateAndSaveMiguAccount(cookieStr, uidHint, loginMethodLabel) {
    const base = {
      cookie: String(cookieStr || '').trim(),
      uid: String(uidHint || '').trim(),
      nickname: '',
      avatarUrl: null,
      vipLabel: '',
      loginMethod: loginMethodLabel || '咪咕登录',
      status: 'healthy',
      lastVerifiedAt: Math.floor(Date.now() / 1000)
    };
    const prof = await fetchMiguUserProfile(base).catch(() => ({ ok: false }));
    if (prof.ok) {
      if (prof.uid) base.uid = prof.uid;
      if (prof.nickname) base.nickname = prof.nickname;
      if (prof.avatarUrl) base.avatarUrl = prof.avatarUrl;
      if (prof.vipLabel) base.vipLabel = prof.vipLabel;
    }
    await saveAccountCred(base);
    return base;
  }

  async function startLoginFlow(method) {
    const m = String(method || 'qr').trim().toLowerCase();
    if (m === 'cookie') {
      return {
        formAuth: {
          sessionId: 'mg_cookie_' + Date.now(),
          title: '导入咪咕音乐 Cookie',
          subtitle: '粘贴来自 music.migu.cn 的 Cookie 字符串',
          allowPasteFieldKey: 'cookie',
          submitActionId: 'completeCookieLogin',
          submitLabel: '验证并保存',
          fields: [
            { key: 'cookie', label: 'Cookie 字符串', placeholder: 'LTToken=...; ...', multiline: true }
          ]
        }
      };
    }
    if (m === 'web') {
      return {
        webAuth: {
          sessionId: 'mg_web_' + Date.now(),
          title: '咪咕音乐网页登录',
          url: 'https://music.migu.cn/v5/',
          userAgent: WEB_UA,
          desktopMode: true,
          captureDomains: ['https://music.migu.cn/', 'https://passport.migu.cn/', 'https://app.u.nf.migu.cn/'],
          requiredCookies: ['LTToken', 'migu_music_status', 'SESSION'],
          helperText: '请在咪咕音乐网页版完成登录后点击右上角「完成登录」',
          completeActionId: 'completeWebLogin'
        }
      };
    }
    if (m === 'phone_sms') {
      const sid = 'mg_sms_' + Date.now() + '_' + randomHex(6);
      smsSessions[sid] = { jar: {}, createdAt: Date.now() };
      return {
        formAuth: {
          sessionId: sid,
          title: '咪咕手机号短信登录',
          subtitle: '使用咪咕通行证 RSA 加密发送并校验短信验证码',
          helperText: '如触发风控图形验证码，请改用「咪咕网页登录」或「扫码登录」',
          submitActionId: 'submitMiguSmsLogin',
          submitLabel: '确认登录',
          extraActions: [
            { id: 'send_sms', label: '发送验证码', actionId: 'sendMiguSmsCode', isPrimary: false }
          ],
          fields: [
            { key: 'phone', label: '手机号', placeholder: '请输入 11 位手机号', keyboardType: 'phone' },
            { key: 'code', label: '短信验证码', placeholder: '收到短信后填写', keyboardType: 'number' }
          ]
        }
      };
    }
    // Default: Migu Passport QR Login
    const resp = await host.net.request({
      url: 'https://passport.migu.cn/api/qrcWeb/qrcLogin?sourceid=' + MIGU_SOURCE_ID + '&isAsync=true',
      method: 'GET',
      headers: {
        'User-Agent': WEB_UA,
        Referer: 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID
      }
    });
    const body = resp.body || {};
    const res = body.result || {};
    const qrcSid = String(res.qrc_sessionid || '').trim();
    const qrcUrl = String(res.qrcUrl || '').trim();
    if (!qrcSid || !qrcUrl) {
      return { toast: '获取咪咕登录二维码失败，请稍后重试或改用网页登录' };
    }
    const jar = mergeSetCookies({}, resp.setCookies);
    const sessionId = 'mg_qr_' + Date.now() + '_' + randomHex(6);
    qrSessions[sessionId] = { qrcSid, jar, createdAt: Date.now() };
    return {
      qrAuth: {
        title: '咪咕音乐 App 扫码登录',
        subtitle: '打开手机端咪咕音乐 App 扫描二维码确认登录',
        sessionId,
        qrImageBase64: qrcUrl.replace(/^data:image\/[^;]+;base64,/i, ''),
        qrData: '',
        pollActionId: 'account.pollLogin'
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
    async pollLogin(args) {
      const sessionId = String((args && args.sessionId) || '');
      const sess = qrSessions[sessionId];
      if (!sess || !sess.qrcSid) return { status: 'expired', message: '二维码会话已失效，请刷新' };
      try {
        const resp = await host.net.request({
          url: 'https://passport.migu.cn/api/qrcWeb/qrcquery?isAsync=true&sourceid=' + MIGU_SOURCE_ID + '&qrc_sessionid=' + encodeURIComponent(sess.qrcSid),
          method: 'GET',
          headers: {
            'User-Agent': WEB_UA,
            Referer: 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID,
            Cookie: serializeCookies(sess.jar)
          }
        });
        sess.jar = mergeSetCookies(sess.jar, resp.setCookies);
        const body = resp.body || {};
        const status = Number(body.status);
        if (status === 4074) return { status: 'waiting', message: '请使用咪咕音乐 App 扫码登录' };
        if (status === 4073) return { status: 'scanned', message: '已扫码，请在手机上点击确认' };
        if (status === 4072 || status === 4076 || /失效|过期|超时|expire/i.test(String(body.message || ''))) {
          delete qrSessions[sessionId];
          return { status: 'expired', message: '二维码已过期，请刷新重试' };
        }
        if (status === 2000 && body.result) {
          delete qrSessions[sessionId];
          const exchanged = await exchangeMiguSsoTicket(body.result, sess.jar, 'QRCSSO');
          const saved = await hydrateAndSaveMiguAccount(exchanged.cookie, exchanged.uid, '咪咕 App 扫码');
          return { status: 'authenticated', accountChanged: true, message: '欢迎回来，' + (saved.nickname || '咪咕用户') };
        }
        return { status: 'waiting', message: String(body.message || '等待扫码…') };
      } catch (e) {
        return { status: 'error', message: '状态检测失败：' + String(e) };
      }
    },
    async checkHealth() {
      const cred = await loadAccountCred();
      if (!cred) return { outcome: 'needsLogin', message: '尚未登录咪咕音乐账号', summary: buildAccountSummary(null) };
      try {
        const prof = await fetchMiguUserProfile(cred);
        if (prof.ok) {
          if (prof.uid) cred.uid = prof.uid;
          if (prof.nickname) cred.nickname = prof.nickname;
          if (prof.avatarUrl) cred.avatarUrl = prof.avatarUrl;
          if (prof.vipLabel) cred.vipLabel = prof.vipLabel;
          cred.status = 'healthy';
          cred.lastVerifiedAt = Math.floor(Date.now() / 1000);
          await saveAccountCred(cred);
          return { outcome: 'success', message: '咪咕登录态有效', summary: buildAccountSummary(cred) };
        }
        if (prof.expired) {
          cred.status = 'expired';
          await saveAccountCred(cred);
          return { outcome: 'needsLogin', message: '咪咕登录态已失效，请重新登录', summary: buildAccountSummary(cred) };
        }
        cred.status = 'degraded';
        await saveAccountCred(cred);
        return { outcome: 'failed', message: '暂未获取到完整用户信息，请稍后再试', summary: buildAccountSummary(cred) };
      } catch (e) {
        cred.status = 'degraded';
        await saveAccountCred(cred);
        return { outcome: 'failed', message: '网络异常：' + String(e), summary: buildAccountSummary(cred) };
      }
    },
    async logout() {
      await clearAccountCred();
      return { outcome: 'success', message: '已退出咪咕音乐账号', summary: buildAccountSummary(null) };
    }
  };

  const BOARDS = [
    { id: '27186466', name: '尖叫热歌榜' },
    { id: '27553319', name: '尖叫新歌榜' },
    { id: '27553408', name: '尖叫原创榜' },
    { id: '75959118', name: '音乐风向榜' },
    { id: '76557036', name: '彩铃分贝榜' },
    { id: '76557745', name: '会员臻爱榜' },
    { id: '23189800', name: '港台榜' },
    { id: '23189399', name: '内地榜' },
    { id: '19190036', name: '欧美榜' },
    { id: '83176390', name: '国风金曲榜' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '1001076096', name: '网络热歌' },
    { id: '1000001672', name: '流行' },
    { id: '1000001635', name: '经典老歌' },
    { id: '1000001675', name: '国风' },
    { id: '1000001762', name: '国语' },
    { id: '1000001795', name: '伤感' }
  ];

  const MG_PL_API_LIMIT = 50;
  const MG_PL_VIEW_PAGES = 1;
  const MG_PL_VIEW_SIZE = MG_PL_API_LIMIT * MG_PL_VIEW_PAGES;

  let cachedTags = null;
  const cachedBoards = {};
  const cachedPlaylistInfo = {};
  const cachedPlaylists = {};
  const cachedSquares = {};
  const cachedKids = {};
  let kidsState = { mode: 'hot', page: 1 };
  let squareState = { tagId: '', tagName: '', page: 1 };

  function createSignature(time, str) {
    const sign = host.utils.crypto.md5(
      String(str) + SIG_MD5 + 'yyapp2d16148780a1dcc7408e06336b98cfd50' + DEVICE_ID + String(time)
    );
    return { sign, deviceId: DEVICE_ID };
  }

  function formatPlayCount(num) {
    if (typeof num === 'string' && /[万亿]/.test(num)) return num;
    const n = Number(num) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return n > 0 ? String(n) : '';
  }

  function normalizeCover(raw) {
    if (!raw) return null;
    let url = String(raw).trim();
    if (!url || url === 'null' || url === 'undefined') return null;
    if (url.startsWith('//')) url = 'https:' + url;
    else if (!/^https?:\/\//i.test(url)) {
      url = 'https://d.musicapp.migu.cn' + (url.startsWith('/') ? '' : '/') + url;
    } else {
      url = url.replace(/^http:\/\//i, 'https://');
    }
    if (/migu\.cn/i.test(url)) {
      url = url.replace(/([?&]size=)\d+/i, '$11200');
    }
    return url;
  }

  function parseDurationMs(data) {
    const num = Number(data.duration || 0);
    if (num > 0) return num * 1000;
    const lenStr = String(data.length || '');
    const parts = lenStr.split(':').map(v => parseInt(v, 10));
    if (parts.length === 3 && parts.every(v => !isNaN(v))) {
      return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    }
    if (parts.length === 2 && parts.every(v => !isNaN(v))) {
      return (parts[0] * 60 + parts[1]) * 1000;
    }
    return 0;
  }

  function extractSongCover(data) {
    let raw = data.img3 || data.img2 || data.img1 || null;
    if (!raw && Array.isArray(data.albumImgs) && data.albumImgs.length) {
      const best = data.albumImgs.find(x => x && x.imgSizeType === '03') ||
        data.albumImgs.find(x => x && x.imgSizeType === '02') ||
        data.albumImgs[0];
      raw = best && best.img;
    }
    if (!raw && Array.isArray(data.imgItems) && data.imgItems.length) {
      raw = data.imgItems[0] && data.imgItems[0].img;
    }
    if (!raw && data.landscapImg) raw = data.landscapImg;
    return normalizeCover(raw);
  }

  function mapSong(data) {
    const types = [];
    const _types = {};
    for (const fmt of (data.audioFormats || data.newRateFormats || [])) {
      if (fmt.formatType === 'PQ') { types.push({ type: '128k', size: '' }); _types['128k'] = { size: '' }; }
      else if (fmt.formatType === 'HQ') { types.push({ type: '320k', size: '' }); _types['320k'] = { size: '' }; }
      else if (fmt.formatType === 'SQ') { types.push({ type: 'flac', size: '' }); _types.flac = { size: '' }; }
      else if (fmt.formatType === 'ZQ24' || fmt.formatType === 'ZQ') { types.push({ type: 'flac24bit', size: '' }); _types.flac24bit = { size: '' }; }
    }
    if (!types.length) {
      types.push({ type: '128k', size: '' });
      _types['128k'] = { size: '' };
    }

    const singerArr = data.singerList || data.singers || data.artists || [];
    const singers = (Array.isArray(singerArr) ? singerArr.map(s => s && s.name).filter(Boolean).join('、') : '') ||
      data.singer || '未知歌手';
    const topQ = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));
    const cid = String(data.copyrightId || data.songId || '');
    return {
      id: 'mg:' + cid,
      sourceId: 'mg',
      title: data.name || data.songName || '未知歌曲',
      artist: singers,
      album: data.album || '',
      durationMs: parseDurationMs(data),
      coverUrl: extractSongCover(data),
      quality: topQ,
      pluginExtra: {
        songmid: String(data.songId || cid),
        // VIP-BADGE: restrictType=1 为 VIP/受限曲目（0 或空为免费，实测对照）
        vip: Number(data.restrictType) === 1,
        copyrightId: cid,
        contentId: String(data.contentId || ''),
        lrcUrl: data.lrcUrl || data.lyricUrl || null,
        types,
        _types
      }
    };
  }

  async function fetchBoardTracks(columnId) {
    const idStr = String(columnId || '27186466');
    if (cachedBoards[idStr] && cachedBoards[idStr].length) return cachedBoards[idStr];
    const resp = await host.net.request({
      url: 'https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/querycontentbyId.do?columnId=' + encodeURIComponent(idStr) + '&needAll=0',
      method: 'GET'
    });
    const contents = (resp.body && resp.body.columnInfo && resp.body.columnInfo.contents) || [];
    const seen = new Set();
    const mapped = [];
    for (const c of contents) {
      const obj = c && c.objectInfo;
      if (!obj || !obj.songId) continue;
      if (seen.has(String(obj.songId))) continue;
      seen.add(String(obj.songId));
      mapped.push(mapSong(obj));
    }
    if (mapped.length) cachedBoards[idStr] = mapped;
    return mapped;
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const resp = await host.net.request({
        url: 'https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-taglist/release',
        method: 'GET',
        headers: PLAZA_HEADERS
      });
      const raw = resp.body && resp.body.code === '000000' && Array.isArray(resp.body.data) ? resp.body.data : null;
      if (raw && raw.length) {
        const parsedHot = (raw[0].content || []).map(x => ({
          name: (x.texts && x.texts[0]) || '',
          id: String((x.texts && x.texts[1]) || '')
        })).filter(t => t.id && t.name);
        if (parsedHot.length) hotTag = parsedHot;

        groups = raw.slice(1).map(g => ({
          name: (g.header && g.header.title) || '分类',
          list: (g.content || []).map(x => ({
            name: (x.texts && x.texts[0]) || '',
            id: String((x.texts && x.texts[1]) || '')
          })).filter(t => t.id && t.name)
        })).filter(g => g.list.length > 0);
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  function walkRecommendPlaylists(nodes, out, seen) {
    if (!Array.isArray(nodes)) return;
    for (const item of nodes) {
      if (!item) continue;
      if (Array.isArray(item.contents)) {
        walkRecommendPlaylists(item.contents, out, seen);
      } else if (String(item.resType) === '2021' && item.resId && !seen.has(String(item.resId))) {
        seen.add(String(item.resId));
        out.push({
          id: String(item.resId),
          name: item.txt || '咪咕歌单',
          author: '',
          playCount: '',
          coverUrl: normalizeCover(item.img),
          desc: item.txt2 || ''
        });
      }
    }
  }

  async function fetchSongListSquare(tagId, page) {
    const tId = String(tagId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const url = !tId
      ? 'https://app.c.nf.migu.cn/pc/bmw/page-data/playlist-square-recommend/v1.0?templateVersion=2&pageNo=' + pg
      : 'https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-listbytag/release?pageNumber=' + pg + '&templateVersion=2&tagId=' + encodeURIComponent(tId);

    const resp = await host.net.request({ url, method: 'GET', headers: PLAZA_HEADERS });
    const data = resp.body && resp.body.code === '000000' && resp.body.data;
    const list = [];

    if (data && Array.isArray(data.contents)) {
      walkRecommendPlaylists(data.contents, list, new Set());
    } else if (data && Array.isArray(data.contentItemList)) {
      const seen = new Set();
      for (const ci of data.contentItemList) {
        const items = (ci && ci.itemList) || [];
        for (const item of items) {
          const cid = item && item.logEvent && item.logEvent.contentId;
          if (!cid || seen.has(String(cid))) continue;
          seen.add(String(cid));
          list.push({
            id: String(cid),
            name: item.title || '咪咕歌单',
            author: '',
            playCount: (Array.isArray(item.barList) && item.barList[0] && item.barList[0].title) || '',
            coverUrl: normalizeCover(item.imageUrl),
            desc: ''
          });
        }
      }
    }

    const sliced = list.slice(0, 30);
    const result = { list: sliced, page: pg, hasMore: sliced.length >= 12 };
    if (sliced.length) cachedSquares[cacheKey] = result;
    return result;
  }

  async function fetchPlaylistSongChunk(idStr, apiPage) {
    const cred = await loadAccountCred();
    const headers = Object.assign({ channel: '0140210' }, PLAZA_HEADERS, cred && cred.cookie ? { Cookie: cred.cookie, Referer: 'https://music.migu.cn/' } : {});
    const resp = await host.net.request({
      url: 'https://app.c.nf.migu.cn/MIGUM3.0/resource/playlist/song/v2.0?pageNo=' + apiPage + '&pageSize=' + MG_PL_API_LIMIT + '&playlistId=' + encodeURIComponent(idStr),
      method: 'GET',
      headers
    });
    const data = (resp.body && resp.body.data) || {};
    return {
      list: data.songList || [],
      totalCount: Number(data.totalCount || 0)
    };
  }

  async function fetchPlaylistDetailPage(playlistId, page, fallbackMeta) {
    const idStr = String(playlistId);
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = idStr + '|' + pg;
    if (cachedPlaylists[cacheKey] && cachedPlaylists[cacheKey].tracks.length) {
      return cachedPlaylists[cacheKey];
    }

    const firstApiPage = (pg - 1) * MG_PL_VIEW_PAGES + 1;
    const startOffset = (pg - 1) * MG_PL_VIEW_SIZE;

    const [firstChunk, infoResp] = await Promise.all([
      fetchPlaylistSongChunk(idStr, firstApiPage),
      cachedPlaylistInfo[idStr]
        ? Promise.resolve(null)
        : host.net.request({
            url: 'https://c.musicapp.migu.cn/MIGUM3.0/resource/playlist/v2.0?playlistId=' + encodeURIComponent(idStr),
            method: 'GET',
            headers: PLAZA_HEADERS
          }).catch(() => null)
    ]);

    const seen = new Set();
    const tracks = [];
    for (const s of firstChunk.list) {
      if (!s || !s.songId || seen.has(String(s.songId))) continue;
      seen.add(String(s.songId));
      tracks.push(mapSong(s));
    }

    const total = Math.max(firstChunk.totalCount, startOffset + tracks.length);
    const totalApiPages = Math.ceil(total / MG_PL_API_LIMIT);
    const lastApiPage = Math.min(totalApiPages, firstApiPage + MG_PL_VIEW_PAGES - 1);

    if (lastApiPage > firstApiPage && firstChunk.list.length >= MG_PL_API_LIMIT) {
      const extraPages = [];
      for (let p = firstApiPage + 1; p <= lastApiPage; p++) extraPages.push(p);
      const extraChunks = await Promise.all(
        extraPages.map(p => fetchPlaylistSongChunk(idStr, p).catch(() => ({ list: [], totalCount: 0 })))
      );
      for (const chunk of extraChunks) {
        for (const s of chunk.list) {
          if (!s || !s.songId || seen.has(String(s.songId))) continue;
          seen.add(String(s.songId));
          tracks.push(mapSong(s));
        }
      }
    }

    let info = cachedPlaylistInfo[idStr];
    if (!info) {
      const infoData = infoResp && infoResp.body && infoResp.body.code === '000000' && infoResp.body.data;
      info = {
        id: idStr,
        name: (infoData && infoData.title) || (fallbackMeta && fallbackMeta.name) || '咪咕歌单',
        coverUrl: normalizeCover((infoData && infoData.imgItem && infoData.imgItem.img) || (fallbackMeta && fallbackMeta.coverUrl)),
        author: (infoData && infoData.ownerName) || '',
        playCount: formatPlayCount(infoData && infoData.opNumItem && infoData.opNumItem.playNum) || (fallbackMeta && fallbackMeta.playCount) || '',
        desc: String((infoData && infoData.summary) || (fallbackMeta && fallbackMeta.desc) || '').replace(/\s+/g, ' ').trim(),
        total
      };
      cachedPlaylistInfo[idStr] = info;
    } else {
      info = Object.assign({}, info, { total: Math.max(info.total || 0, total) });
    }

    const finalTotal = Math.max(total, startOffset + tracks.length);
    const totalPages = Math.max(1, Math.ceil(finalTotal / MG_PL_VIEW_SIZE));
    const detail = { info: Object.assign({}, info, { total: finalTotal }), tracks, total: finalTotal, page: pg, startOffset, totalPages };
    if (tracks.length) cachedPlaylists[cacheKey] = detail;
    return detail;
  }

  function buildModeChips(mode) {
    return {
      id: 'mg_mode_chips',
      type: 'chips_bar',
      chips: [
        {
          id: 'mode_square',
          label: '歌单广场',
          selected: mode === 'square',
          actionId: 'openSquare',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
        },
        {
          id: 'mode_boards',
          label: '官方排行榜',
          selected: mode === 'boards',
          actionId: 'selectBoard',
          payload: { columnId: '27186466' }
        },
        {
          id: 'mode_discover',
          label: '新碟与推荐',
          selected: mode === 'discover',
          actionId: 'openDiscover',
          payload: {}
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
          label: '我的',
          selected: mode === 'mine',
          actionId: 'openMine',
          payload: {}
        }
      ]
    };
  }

  async function buildMinePage() {
    const cred = await loadAccountCred();
    const blocks = [buildModeChips('mine')];
    if (!cred) {
      blocks.push({
        id: 'mg_login_guide',
        type: 'empty_state',
        title: '尚未登录咪咕音乐账号',
        subtitle: '登录后可同步「我喜欢的音乐」以及自建与收藏歌单'
      });
      blocks.push({
        id: 'mg_login_methods',
        type: 'chips_bar',
        title: '选择登录方式',
        chips: LOGIN_METHODS.map(m => ({
          id: 'login_' + m.id,
          label: m.label,
          selected: false,
          actionId: 'startLogin',
          payload: { method: m.id }
        }))
      });
      return {
        id: 'mg_mine_guest',
        title: '咪咕音乐 · 我的',
        subtitle: '登录解锁个人音乐库',
        headerActions: [{ id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }],
        blocks
      };
    }
    const lib = await fetchMiguHomePageLibrary(cred).catch(() => ({ created: [], collected: [], likedPlaylistId: '' }));
    blocks.push({
      id: 'mg_account_hero',
      type: 'hero_banner',
      items: [{
        id: 'mg_user_' + (cred.uid || 'me'),
        title: cred.nickname || (cred.uid ? '咪咕用户 ' + maskId(cred.uid) : '咪咕用户'),
        subtitle: (cred.vipLabel || '已登录') + ' · 自建 ' + lib.created.length + ' · 收藏 ' + lib.collected.length,
        coverUrl: cred.avatarUrl || null,
        actionId: 'openAccountPanel',
        payload: {},
        presentation: { coverShape: 'circle', badges: [{ text: cred.vipLabel || '已登录' }] }
      }]
    });
    if (lib.likedPlaylistId) {
      blocks.push({
        id: 'mg_mine_quick',
        type: 'chips_bar',
        title: '快捷入口',
        chips: [{
          id: 'mg_liked_btn',
          label: '我喜欢的音乐',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: lib.likedPlaylistId, name: '我喜欢的音乐' }
        }]
      });
    }
    if (lib.created.length) {
      blocks.push({
        id: 'mg_created_grid',
        type: 'dial_grid',
        title: '自建歌单（' + lib.created.length + '）',
        columns: 3,
        items: lib.created.map(pl => ({
          id: 'my_pl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + ' 首' : '自建歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, desc: pl.desc }
        }))
      });
    }
    if (lib.collected.length) {
      blocks.push({
        id: 'mg_collected_grid',
        type: 'dial_grid',
        title: '收藏歌单（' + lib.collected.length + '）',
        columns: 3,
        items: lib.collected.map(pl => ({
          id: 'col_pl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + ' 首' : (pl.author || '收藏歌单'),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, desc: pl.desc }
        }))
      });
    }
    return {
      id: 'mg_mine_authed',
      title: '咪咕音乐 · 我的',
      subtitle: (cred.nickname || '已登录') + (cred.vipLabel ? ' · ' + cred.vipLabel : ''),
      headerActions: [{ id: 'openAccountPanel', label: '账号管理', iconName: 'account' }],
      blocks
    };
  }

  async function buildDiscoverPage() {
    const disc = await fetchMiguPcDiscovery();
    cachedMgCollectionTracks['discover_songs'] = disc.recSongs || [];
    const blocks = [buildModeChips('discover')];
    if (disc.newAlbums.length) {
      blocks.push({
        id: 'mg_new_albums',
        type: 'horizontal_shelf',
        title: '新碟上架',
        items: disc.newAlbums.slice(0, 16).map(a => ({
          id: 'alb_' + a.id,
          title: a.name,
          subtitle: a.artist,
          coverUrl: a.coverUrl,
          actionId: 'openAlbum',
          payload: { albumId: a.id, name: a.name, artist: a.artist, coverUrl: a.coverUrl }
        }))
      });
    }
    if (disc.recSongs.length) {
      blocks.push({
        id: 'mg_rec_songs',
        type: 'media_list',
        title: '推荐单曲（共 ' + disc.recSongs.length + ' 首）',
        items: disc.recSongs.map((t, i) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl,
          actionId: 'playCachedCollection',
          payload: { cacheKey: 'discover_songs', index: i },
          presentation: { badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : [] }
        }))
      });
    } else if (!disc.newAlbums.length) {
      blocks.push({ id: 'mg_disc_empty', type: 'empty_state', title: '暂无推荐内容', subtitle: '请稍后重试' });
    }
    return {
      id: 'mg_discover_page',
      title: '咪咕音乐 · 新碟与推荐',
      subtitle: '精选新碟上架与每日推荐单曲',
      headerActions: disc.recSongs.length
        ? [{ id: 'playCachedCollection', label: '播放推荐（' + disc.recSongs.length + '首）', iconName: 'play', isPrimary: true, payload: { cacheKey: 'discover_songs', index: 0 } }]
        : [],
      blocks
    };
  }
  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const mg_KIDS_PAGE_SIZE = 20;
  const mg_KIDS_SPECS = {
    hot: { type: 'playlist', query: '儿歌' },
    new: { type: 'playlist', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌' }
  };

  const MG_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
  async function mg_kidsTrend(page, items) {
    try {
      if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
      const now = Date.now();
      const key = 'mg_kids_trend_' + page;
      let prev = null;
      try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
      if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= MG_KIDS_TREND_INTERVAL_MS) {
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

  async function mg_kidsFetch(mode, page) {
    const spec = mg_KIDS_SPECS[mode] || mg_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: mg_KIDS_PAGE_SIZE }).catch(() => ({}));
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
    if (out.list && out.list.length && out.rawTracks && out.rawTracks.length) await mg_kidsTrend(page, out.list);
    cachedKids[cacheKey] = out;
    return out;
  }

  function mg_buildKidsPage(mode, page, data) {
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
      id: 'mg_kids_sort_chips',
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
          id: 'mg_kids_songs',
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
          id: 'mg_kids_grid',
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
      blocks.push({ id: 'mg_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'mg_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'mg_kids_' + kidsState.mode + '_' + kidsState.page,
      title: '咪咕音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }

  function buildSquarePage(tagId, tagName, page, squareData, tagData) {
    squareState = {
      tagId: String(tagId || ''),
      tagName: String(tagName || ''),
      page: Number(page || 1)
    };
    const hotTags = (tagData && tagData.hotTag) || DEFAULT_HOT_TAGS;
    const tagChips = [
      {
        id: 'tag_all',
        label: '推荐',
        selected: !squareState.tagId,
        actionId: 'openSquare',
        payload: { tagId: '', tagName: '', page: 1 }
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
        payload: { tagId: t.id, tagName: t.name, page: 1 }
      });
    }
    if (!hasActiveInHot && squareState.tagId) {
      tagChips.splice(1, 0, {
        id: 'tag_cur_' + squareState.tagId,
        label: squareState.tagName || '已选分类',
        selected: true,
        actionId: 'openSquare',
        payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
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
        id: 'mg_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'mg_square_grid',
        type: 'dial_grid',
        title: (squareState.tagName || '推荐') + ' · 歌单广场（第 ' + squareState.page + ' 页）',
        columns: 3,
        items: list.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.desc || pl.author || '',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, playCount: pl.playCount, desc: pl.desc },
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
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page - 1 }
        });
      }
      pagerChips.push({
        id: 'cur_page',
        label: '第 ' + squareState.page + ' 页',
        selected: true,
        actionId: 'openSquare',
        payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
      });
      if (squareData.hasMore) {
        pagerChips.push({
          id: 'next_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openSquare',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page + 1 }
        });
      }
      blocks.push({ id: 'mg_pager', type: 'chips_bar', chips: pagerChips });
    } else {
      blocks.push({
        id: 'mg_square_empty',
        type: 'empty_state',
        title: '歌单广场加载失败',
        subtitle: '请检查网络后重试'
      });
    }

    return {
      id: 'mg_square_' + (squareState.tagId || 'rec') + '_' + squareState.page,
      title: '咪咕音乐 · 歌单广场',
      subtitle: squareState.tagName ? '分类：' + squareState.tagName : '精选推荐歌单',
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'mg_cat_' + g.name,
        type: 'chips_bar',
        title: g.name,
        chips: g.list.map(t => ({
          id: 'cat_' + t.id,
          label: t.name,
          selected: t.id === squareState.tagId,
          actionId: 'openSquare',
          payload: { tagId: t.id, tagName: t.name, page: 1 }
        }))
      });
    }
    return {
      id: 'mg_tags_page',
      title: '咪咕音乐 · 全部歌单分类',
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        }
      ],
      blocks
    };
  }

  function buildPlaylistDetailPage(detail) {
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

    const blocks = [
      {
        id: 'mg_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || '咪咕歌单',
            subtitle: info.desc || metaParts.join(' · '),
            coverUrl: info.coverUrl,
            actionId: tracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, page, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : '咪咕歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'mg_pl_tracks',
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
            id: 'mg_pl_empty',
            type: 'empty_state',
            title: '歌单加载失败',
            subtitle: '请检查网络后重试'
          }
    ];

    if (totalPages > 1) {
      const chips = [];
      if (page > 1) {
        chips.push({
          id: 'prev_track_page',
          label: '← 上一页',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: info.id, page: page - 1 }
        });
      }
      chips.push({
        id: 'cur_track_page',
        label: '第 ' + page + ' / ' + totalPages + ' 页',
        selected: true,
        actionId: 'openPlaylist',
        payload: { playlistId: info.id, page }
      });
      if (page < totalPages) {
        chips.push({
          id: 'next_track_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: info.id, page: page + 1 }
        });
      }
      blocks.push({ id: 'mg_pl_pager', type: 'chips_bar', chips });
    }

    return {
      id: 'mg_pl_' + info.id + '_p' + page,
      title: info.name || '歌单详情',
      subtitle: metaParts.join(' · '),
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        },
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

  function buildBoardPage(columnId, tracks) {
    const active = BOARDS.find(b => b.id === String(columnId)) || BOARDS[0];
    return {
      id: 'mg_board_' + active.id,
      title: '咪咕音乐 · ' + active.name,
      subtitle: '共 ' + BOARDS.length + ' 个官方榜单' + (tracks.length ? ' · 本榜共 ' + tracks.length + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { columnId: active.id, index: 0 }
          }]
        : [],
      blocks: [
        buildModeChips('boards'),
        {
          id: 'mg_chips',
          type: 'chips_bar',
          chips: BOARDS.map(b => ({
            id: b.id,
            label: b.name,
            selected: b.id === active.id,
            actionId: 'selectBoard',
            payload: { columnId: b.id }
          }))
        },
        tracks.length
          ? {
              id: 'mg_ranked',
              type: 'ranked_list',
              title: active.name + '（共 ' + tracks.length + ' 首）',
              items: tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: 'playBoardTrack',
                payload: { columnId: active.id, index: i },
                presentation: {
                  rank: i + 1,
                  badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
                }
              }))
            }
          : {
              id: 'mg_empty',
              type: 'empty_state',
              title: '榜单加载失败',
              subtitle: '请检查网络后重试'
            }
      ]
    };
  }

  const cachedMgCollectionTracks = {};

  async function miguSearchAll(q, searchSwitchObj, page, limit) {
    const time = Date.now().toString();
    const sig = createSignature(time, q);
    const resp = await host.net.request({
      url: 'https://jadeite.migu.cn/music_search/v3/search/searchAll?isCorrect=1&isCopyright=1&searchSwitch=' +
        encodeURIComponent(JSON.stringify(searchSwitchObj)) +
        '&pageSize=' + limit + '&text=' + encodeURIComponent(q) + '&pageNo=' + page + '&sort=0&sid=USS',
      method: 'GET',
      headers: {
        uiVersion: 'A_music_3.6.1',
        deviceId: sig.deviceId,
        timestamp: time,
        sign: sig.sign,
        channel: '0146921',
        'User-Agent': 'Mozilla/5.0 (Linux; U; Android 11.0.0; zh-cn) AppleWebKit/534.30'
      }
    });
    return resp.body || {};
  }

  function buildMgTrackCollectionPage(id, title, subtitle, tracks, cacheKey) {
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: 'openSquare', label: '返回', iconName: 'back', payload: {} },
        ...(tracks.length
          ? [{
              id: 'playCachedCollection',
              label: '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: { cacheKey, index: 0 }
            }]
          : [])
      ],
      blocks: [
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
                actionId: 'playCachedCollection',
                payload: { cacheKey, index: i },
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

  globalThis.sollinPlugin = {
    account: accountApi,
    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'playlist' || searchType === 'songlist') {
        const body = await miguSearchAll(q, {
          song: 0, album: 0, singer: 0, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 1, lyricSong: 0
        }, page, limit);
        const data = body.songListResultData || {};
        const raw = Array.isArray(data.result) ? data.result : [];
        const playlists = raw.map(item => {
          const id = String(item.id || '');
          const name = String(item.name || '未知歌单');
          const coverUrl = normalizeCover(item.musicListPicUrl || '');
          return {
            id,
            sourceId: 'mg',
            name,
            author: String(item.userName || ''),
            coverUrl,
            playCount: item.playNum ? formatPlayCount(item.playNum) : null,
            trackCount: Number(item.musicNum || 0) || null,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: id, name, coverUrl }
          };
        }).filter(p => p.id);
        const total = Number(data.totalCount || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'artist' || searchType === 'singer') {
        const body = await miguSearchAll(q, {
          song: 0, album: 0, singer: 1, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 0, lyricSong: 0
        }, page, limit);
        const data = body.singerResultData || {};
        const raw = Array.isArray(data.result) ? data.result : [];
        const artists = raw.map(item => {
          const id = String(item.id || '');
          const name = String(item.name || '未知歌手');
          const rawPic = (Array.isArray(item.singerPicUrl) && item.singerPicUrl[0] && item.singerPicUrl[0].img) || item.artistPicM || item.artistPicL || '';
          const coverUrl = normalizeCover(rawPic);
          return {
            id,
            sourceId: 'mg',
            name,
            coverUrl,
            songCount: Number(item.songCount || 0) || null,
            albumCount: Number(item.albumCount || 0) || null,
            actionId: 'openArtist',
            actionPayload: { artistId: id, name, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(data.totalCount || 0) || null;
        const hasMore = total ? (page * limit < total && artists.length > 0) : artists.length >= limit;
        return { artists, total, hasMore };
      }

      if (searchType === 'album') {
        const body = await miguSearchAll(q, {
          song: 0, album: 1, singer: 0, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 0, lyricSong: 0
        }, page, limit);
        const data = body.albumResultData || {};
        const raw = Array.isArray(data.result) ? data.result : [];
        const albums = raw.map(item => {
          const id = String(item.id || '');
          const name = String(item.name || '未知专辑');
          const rawPic = (Array.isArray(item.imgItems) && item.imgItems[0] && item.imgItems[0].img) || item.albumPicM || '';
          const coverUrl = normalizeCover(rawPic);
          const artist = Array.isArray(item.singerList) ? item.singerList.map(s => s.name).filter(Boolean).join('、') : String(item.singer || '');
          return {
            id,
            sourceId: 'mg',
            name,
            artist,
            coverUrl,
            publishTime: item.publishDate ? String(item.publishDate) : null,
            actionId: 'openAlbum',
            actionPayload: { albumId: id, name, artist, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(data.totalCount || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : albums.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        return { mvs: [], total: 0, hasMore: false };
      }

      const body = await miguSearchAll(q, {
        song: 1, album: 0, singer: 0, tagSong: 1, mvSong: 0, bestShow: 1, songlist: 0, lyricSong: 0
      }, page, limit);
      const songResultData = body.songResultData || {};
      const resultList = songResultData.resultList || [];
      const tracks = [];
      const seen = new Set();
      for (const group of resultList) {
        if (!Array.isArray(group)) continue;
        for (const item of group) {
          if (!item || !item.copyrightId || seen.has(item.copyrightId)) continue;
          seen.add(item.copyrightId);
          tracks.push(mapSong(item));
        }
      }
      const totalCount = Number(songResultData.totalCount || 0) || null;
      const hasMore = totalCount ? (page * limit < totalCount && tracks.length > 0) : resultList.length >= limit;
      return { tracks, total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const resp = await host.net.request({
          url: 'http://jadeite.migu.cn:7090/music_search/v3/search/hotword',
          method: 'GET'
        });
        const hotwords = (resp.body && resp.body.data && Array.isArray(resp.body.data.hotwords))
          ? resp.body.data.hotwords
          : [];
        const firstList = (hotwords[0] && Array.isArray(hotwords[0].hotwordList))
          ? hotwords[0].hotwordList
          : [];
        const words = firstList
          .filter(item => item && (!item.resourceType || item.resourceType === 'song'))
          .map(item => ({
            keyword: String(item.word || '').trim()
          }))
          .filter(w => w.keyword);
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const time = Date.now().toString();
        const sig = createSignature(time, q);
        const resp = await host.net.request({
          url: 'https://jadeite.migu.cn/music_search/v3/search/suggest?text=' + encodeURIComponent(q),
          method: 'GET',
          headers: {
            uiVersion: 'A_music_3.6.1',
            deviceId: sig.deviceId,
            timestamp: time,
            sign: sig.sign,
            channel: '0146921'
          }
        });
        const data = (resp.body && resp.body.data) || resp.body || {};
        const list = Array.isArray(data.suggestList)
          ? data.suggestList
          : (Array.isArray(data.result) ? data.result : []);
        const tips = list.map(item => {
          if (typeof item === 'string') return item.trim();
          return String((item && (item.keyword || item.word || item.name || item.text)) || '').trim();
        }).filter(Boolean);
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sections = [];
      try {
        const sq = await fetchSongListSquare('', 1);
        if (sq.list && sq.list.length) {
          sections.push({
            id: 'mg.songlist',
            type: 'horizontal_shelf',
            title: '咪咕 · 歌单精选',
            items: sq.list.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.desc,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, playCount: pl.playCount, desc: pl.desc },
              presentation: { badges: [{ text: 'MG 歌单' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const tracks = await fetchBoardTracks('27186466');
        if (tracks.length) {
          sections.push({
            id: 'mg.toplist',
            type: 'horizontal_shelf',
            title: '咪咕 · 尖叫热歌',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { columnId: '27186466', index: i },
              presentation: { badges: [{ text: 'MG' }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      if (args && args.filterChipId && BOARDS.some(b => b.id === String(args.filterChipId))) {
        const columnId = String(args.filterChipId);
        try {
          const tracks = await fetchBoardTracks(columnId);
          return buildBoardPage(columnId, tracks);
        } catch (_) {
          return buildBoardPage(columnId, []);
        }
      }
      try {
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(squareState.tagId, squareState.page),
          fetchTags()
        ]);
        return buildSquarePage(squareState.tagId, squareState.tagName, squareState.page, squareData, tagData);
      } catch (_) {
        return buildSquarePage(squareState.tagId, squareState.tagName, squareState.page, { list: [], hasMore: false }, null);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const headers = {
        Referer: 'https://app.c.nf.migu.cn/',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 5.1.1; Nexus 6 Build/LYZ28E) AppleWebKit/537.36',
        channel: '0146921'
      };
      async function fetchText(url) {
        if (!url || !/^https?:\/\//i.test(String(url))) return '';
        try {
          const resp = await host.net.request({ url: String(url), method: 'GET', headers });
          const txt = String(resp.bodyText || '').trim();
          if (!txt || /^<!doctype|^<html/i.test(txt)) return '';
          return txt;
        } catch (_) {
          return '';
        }
      }
      let lrcUrl = extra.lrcUrl || '';
      let trcUrl = extra.trcUrl || '';
      if (!lrcUrl) {
        const cid = String(extra.copyrightId || extra.songmid || (track && track.id) || '').replace(/^mg:/i, '').trim();
        if (cid) {
          try {
            const infoResp = await host.net.request({
              url: 'https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?resourceType=2&copyrightId=' + encodeURIComponent(cid),
              method: 'GET',
              headers
            });
            const body = infoResp.body || {};
            const resList = Array.isArray(body.resource)
              ? body.resource
              : (body.data && Array.isArray(body.data.resource) ? body.data.resource : []);
            const item = resList[0];
            if (item && typeof item === 'object') {
              lrcUrl = item.lrcUrl || item.lyricUrl || '';
              trcUrl = item.trcUrl || '';
            }
          } catch (_) {}
        }
      }
      const lyric = await fetchText(lrcUrl);
      const tlyric = trcUrl ? await fetchText(trcUrl) : '';
      if (!lyric) return null;
      return {
        lyric,
        ...(tlyric ? { tlyric } : {})
      };
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      if (actionId === 'openAccountPanel') {
        return { openAccountPanel: true };
      }
      if (actionId === 'startLogin') {
        return startLoginFlow(payload.method || 'qr');
      }
      if (actionId === 'completeWebLogin') {
        const cookieStr = String(payload.cookie || '').trim() || serializeCookies(payload.cookies || {});
        if (!cookieStr) return { toast: '未检测到有效咪咕登录 Cookie，请先完成登录' };
        const jar = Object.assign({}, parseCookieMap(cookieStr), payload.cookies && typeof payload.cookies === 'object' ? payload.cookies : {});
        const uid = extractUidFromCookiesOrUrl(jar, '', null);
        const saved = await hydrateAndSaveMiguAccount(cookieStr, uid, '咪咕网页登录');
        return { accountChanged: true, refreshView: true, toast: '咪咕音乐登录成功：' + (saved.nickname || '已登录') };
      }
      if (actionId === 'completeCookieLogin') {
        const cookieStr = String(payload.cookie || '').trim();
        if (!cookieStr) return { toast: '请粘贴有效的咪咕音乐 Cookie' };
        const jar = parseCookieMap(cookieStr);
        const uid = extractUidFromCookiesOrUrl(jar, '', null);
        const saved = await hydrateAndSaveMiguAccount(serializeCookies(jar) || cookieStr, uid, '手动 Cookie');
        return { accountChanged: true, refreshView: true, toast: '咪咕 Cookie 已保存：' + (saved.nickname || '已登录') };
      }
      if (actionId === 'sendMiguSmsCode') {
        const sid = String(payload.sessionId || '');
        const phone = String(payload.phone || '').trim();
        if (!/^1\d{10}$/.test(phone)) return { toast: '请输入 11 位有效手机号' };
        const sess = smsSessions[sid] || (smsSessions[sid] = { jar: {}, createdAt: Date.now() });
        try {
          const rsaKey = await fetchMiguRsaKey();
          const encPhone = rsaEncryptPKCS1Hex(phone, rsaKey.modulus, rsaKey.exponent);
          const resp = await host.net.request({
            url: 'https://passport.migu.cn/login/dynamicpassword?isAsync=true&sourceID=' + MIGU_SOURCE_ID + '&msisdn=' + encodeURIComponent(encPhone),
            method: 'GET',
            headers: {
              'User-Agent': WEB_UA,
              Referer: 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID,
              'X-Requested-With': 'XMLHttpRequest',
              Cookie: serializeCookies(sess.jar)
            }
          });
          sess.jar = mergeSetCookies(sess.jar, resp.setCookies);
          const body = resp.body || {};
          const st = Number(body.status);
          if (st === 2000) return { toast: '短信验证码已发送，请查收短信' };
          if (st === 4002 || st === 4044 || st === 4045 || st === 6123 || st === 6103) {
            return { toast: '咪咕风控要求图形/滑块验证，请切换使用「咪咕网页登录」或「扫码登录」' };
          }
          return { toast: String(body.message || '发送验证码失败（状态码 ' + st + '）') };
        } catch (e) {
          return { toast: '发送验证码失败：' + String(e) };
        }
      }
      if (actionId === 'submitMiguSmsLogin') {
        const sid = String(payload.sessionId || '');
        const phone = String(payload.phone || '').trim();
        const code = String(payload.code || '').replace(/\s+/g, '');
        if (!/^1\d{10}$/.test(phone)) return { toast: '请输入 11 位有效手机号' };
        if (!code) return { toast: '请输入短信验证码' };
        const sess = smsSessions[sid] || { jar: {} };
        try {
          const rsaKey = await fetchMiguRsaKey();
          const encPhone = rsaEncryptPKCS1Hex(phone, rsaKey.modulus, rsaKey.exponent);
          const encCode = rsaEncryptPKCS1Hex(code, rsaKey.modulus, rsaKey.exponent);
          const resp = await host.net.request({
            url: 'https://passport.migu.cn/authn/dynamicpassword',
            method: 'POST',
            headers: {
              'User-Agent': WEB_UA,
              Referer: 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID,
              'X-Requested-With': 'XMLHttpRequest',
              Cookie: serializeCookies(sess.jar)
            },
            form: {
              sourceID: MIGU_SOURCE_ID,
              appType: '0',
              relayState: '',
              msisdn: encPhone,
              dynamicPassword: encCode
            }
          });
          sess.jar = mergeSetCookies(sess.jar, resp.setCookies);
          const body = resp.body || {};
          if (Number(body.status) !== 2000) {
            return { toast: String(body.message || '短信登录失败（状态码 ' + body.status + '）') };
          }
          let resultObj = body.result || {};
          if (!resultObj.redirectURL && !resultObj.redirectUrl) {
            for (let i = 0; i < 6; i++) {
              const pollResp = await host.net.request({
                url: 'https://passport.migu.cn/authn/sim/result?isAsync=true&sourceID=' + MIGU_SOURCE_ID + '&msisdn=' + encodeURIComponent(encPhone),
                method: 'GET',
                headers: {
                  'User-Agent': WEB_UA,
                  Referer: 'https://passport.migu.cn/login?sourceid=' + MIGU_SOURCE_ID,
                  Cookie: serializeCookies(sess.jar)
                }
              });
              sess.jar = mergeSetCookies(sess.jar, pollResp.setCookies);
              const pb = pollResp.body || {};
              if (Number(pb.status) === 2000 && pb.result) { resultObj = pb.result; break; }
              if (Number(pb.status) !== 4004) break;
            }
          }
          const exchanged = await exchangeMiguSsoTicket(resultObj, sess.jar, 'SMS_CODE');
          delete smsSessions[sid];
          const saved = await hydrateAndSaveMiguAccount(exchanged.cookie, exchanged.uid, '手机号短信登录');
          return { accountChanged: true, refreshView: true, toast: '咪咕音乐登录成功：' + (saved.nickname || '已登录') };
        } catch (e) {
          return { toast: '短信登录异常：' + String(e) };
        }
      }
      if (actionId === 'openMine') {
        return { page: await buildMinePage() };
      }
      if (actionId === 'openDiscover') {
        return { page: await buildDiscoverPage() };
      }
      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await mg_kidsFetch(mode, page);
        return { page: mg_buildKidsPage(mode, page, data) };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const d = cachedKids['kids:songs:' + page];
        const tracks = (d && d.rawTracks) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openSquare') {
        const tagId = String(payload.tagId || '');
        const tagName = String(payload.tagName || '');
        const page = Number(payload.page || 1);
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(tagId, page),
          fetchTags()
        ]);
        return { page: buildSquarePage(tagId, tagName, page, squareData, tagData) };
      }
      if (actionId === 'openTags') {
        const tagData = await fetchTags();
        return { page: buildTagsPage(tagData) };
      }
      if (actionId === 'openArtist' || actionId === 'openAlbum') {
        const keyword = String(payload.name || '').trim();
        const artistHint = String(payload.artist || '').trim();
        const albumId = String(payload.albumId || payload.id || '').trim();
        const cacheKey = actionId + ':' + String(payload.artistId || albumId || keyword);
        let tracks = cachedMgCollectionTracks[cacheKey];
        let displayTitle = keyword || '咪咕合集';
        let displaySub = actionId === 'openAlbum' ? (artistHint || '咪咕专辑') : '咪咕热门单曲';
        if (!tracks || !tracks.length) {
          if (actionId === 'openAlbum' && albumId) {
            const realAlbum = await fetchMiguRealAlbumDetail(albumId, payload);
            if (realAlbum && realAlbum.tracks && realAlbum.tracks.length) {
              tracks = realAlbum.tracks;
              displayTitle = realAlbum.name || displayTitle;
              displaySub = realAlbum.artist + (realAlbum.publishDate ? ' · ' + realAlbum.publishDate : '');
            }
          }
          if (!tracks || !tracks.length) {
            const searchQ = actionId === 'openAlbum' && artistHint ? (keyword + ' ' + artistHint) : keyword;
            const res = await globalThis.sollinPlugin.search({ query: searchQ, type: 'song', page: 1, limit: 30 });
            tracks = (res && res.tracks) || [];
            if (actionId === 'openAlbum' && keyword) {
              const exact = tracks.filter(t => t.album && t.album.toLowerCase().indexOf(keyword.toLowerCase()) !== -1);
              if (exact.length) tracks = exact;
            }
          }
          cachedMgCollectionTracks[cacheKey] = tracks;
        }
        return {
          page: buildMgTrackCollectionPage(
            'mg_' + cacheKey,
            displayTitle,
            displaySub,
            tracks,
            cacheKey
          )
        };
      }
      if (actionId === 'playCachedCollection') {
        const tracks = cachedMgCollectionTracks[String(payload.cacheKey || '')] || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || '');
        if (!playlistId) return {};
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page, payload);
        return { page: buildPlaylistDetailPage(detail) };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'selectBoard') {
        const columnId = String(payload.columnId || '27186466');
        const tracks = await fetchBoardTracks(columnId);
        return { page: buildBoardPage(columnId, tracks) };
      }
      if (actionId === 'playBoardTrack') {
        const columnId = String(payload.columnId || '27186466');
        const tracks = await fetchBoardTracks(columnId);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? '咪咕音乐签名接口连通正常：已返回「' + res.tracks[0].title + '」'
          : '咪咕音乐搜索未返回结果'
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
  "id": "mg.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "mg_brand_item",
      "title": "咪咕音乐 · 听见好音乐",
      "subtitle": "精选歌单 · 尖叫热歌榜 · 分类浏览",
      "actionId": "openSquare",
      "payload": {
        "tagId": "",
        "page": 1
      },
      "presentation": {
        "badges": [
          {
            "text": "咪咕音乐"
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
