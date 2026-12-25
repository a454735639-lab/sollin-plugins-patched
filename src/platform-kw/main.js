(function() {
  const WBD_AES_KEY = new Uint8Array([112, 87, 39, 61, 199, 250, 41, 191, 57, 68, 45, 114, 221, 94, 140, 228]);
  const WBD_APP_ID = 'y67sprxhhpws';
  const ACCOUNT_SECRET_KEY = 'kw_account_cred';
  const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const APP_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KWMusic/11.2.3.0 DeviceModel/iPhone13,2 NetType/WIFI kuwopage';
  const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const FALLBACK_HM_KEY = 'Hm_Iuvt_cdb524f42f23cer9b268564v7y735ewrq2324';
  const FALLBACK_HM_VAL = 'T3WtFh7AT3ZMkFrrhEGe8iRhA85SdM8b';
  const FALLBACK_HM_SECRET = '7763dcd6574f5f6a8a16fadc20fcc35f608ab6b20f93ce6f48b84ecae2cb5dee02995b3b';

  const LOGIN_METHODS = [
    { id: 'qr', label: '酷我 App 扫码登录', kind: 'qr', subtitle: '打开酷我音乐 App 扫码确认' },
    { id: 'phone_sms', label: '手机号验证码登录', kind: 'web', subtitle: '手机号 + 图形验证码 + 短信验证码' },
    { id: 'web', label: '酷我网页登录', kind: 'web', subtitle: '打开酷我音乐网页版登录并提取凭证' },
    { id: 'cookie', label: '手动导入 Cookie', kind: 'cookie', subtitle: '粘贴包含 userid 与 sid 的 Cookie 或 JSON' }
  ];

  const KW_SMS_INJECT_SCRIPT = '(function(){' +
    'if(window.__kwLoginPanelReady)return;window.__kwLoginPanelReady=true;' +
    'var CSS="*{box-sizing:border-box}#kwlp{position:fixed;inset:0;z-index:2147483600;background:#f2f2f7;display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,PingFang SC,Helvetica,Arial,sans-serif}' +
    '#kwlp .card{width:min(100%,400px);background:#fff;border-radius:20px;padding:24px 20px 18px;box-shadow:0 16px 40px rgba(0,0,0,.1)}' +
    '#kwlp h1{margin:0 0 6px;font-size:21px;color:#111}#kwlp .sub{margin:0 0 18px;font-size:13px;color:#8e8e93}' +
    '#kwlp .fld{margin-bottom:12px}#kwlp .label{font-size:12px;color:#8e8e93;margin:0 0 6px 4px}' +
    '#kwlp input{width:100%;height:46px;border:1px solid #e5e5ea;border-radius:12px;padding:0 12px;font-size:16px;color:#111;background:#fafafa;outline:none}' +
    '#kwlp .row{display:flex;gap:8px;align-items:center}#kwlp .grow{flex:1;min-width:0}' +
    '#kwlp .captcha{width:108px;height:46px;flex:none;border:1px solid #e5e5ea;border-radius:10px;background:#fff;object-fit:contain;cursor:pointer}' +
    '#kwlp .send{flex:none;height:46px;min-width:98px;padding:0 12px;border-radius:12px;border:none;background:#fff6cc;color:#8a6100;font-size:14px;font-weight:600}' +
    '#kwlp .go{width:100%;height:48px;border:none;border-radius:14px;background:#ffd400;color:#2f2400;font-size:16px;font-weight:700;margin-top:6px}' +
    '#kwlp .tip{min-height:20px;margin-top:10px;font-size:13px;color:#e0453a;text-align:center}#kwlp .tip.ok{color:#1a9c53}";' +
    'function ready(){if(!document.body)return false;if(document.getElementById("kwlp"))return true;' +
    'var st=document.createElement("style");st.textContent=CSS;document.head.appendChild(st);' +
    'var w=document.createElement("div");w.id="kwlp";w.innerHTML="<div class=card><h1>酷我手机号登录</h1><p class=sub>登录成功后点击右上角「完成登录」即可保存</p>"' +
    '+"<div class=fld><input id=kwlp-phone type=tel maxlength=11 placeholder=请输入11位手机号></div>"' +
    '+"<div class=fld><div class=label>图形验证码（点击图片可刷新）</div><div class=row><input id=kwlp-code class=grow maxlength=8 placeholder=右侧图形码><img id=kwlp-img class=captcha></div></div>"' +
    '+"<div class=fld><div class=label>短信验证码</div><div class=row><input id=kwlp-sms class=grow type=tel maxlength=8 placeholder=短信验证码><button id=kwlp-send class=send type=button>获取验证码</button></div></div>"' +
    '+"<button id=kwlp-go class=go type=button>登录</button><div id=kwlp-tip class=tip></div></div>";' +
    'document.body.appendChild(w);var $=function(i){return document.getElementById(i)};var tip=$("kwlp-tip"),img=$("kwlp-img"),tk="",tm="",left=0;' +
    'function say(t,ok){tip.textContent=t||"";tip.className=ok?"tip ok":"tip"}' +
    'function post(u,b){return fetch(u,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json()})}' +
    'function loadC(){tk="";fetch("/api/common/captcha/getcode",{credentials:"include"}).then(function(r){return r.json()}).then(function(j){var d=(j&&j.data)||{};if(!d.img)throw new Error("获取失败");img.src=String(d.img).indexOf("data:")===0?d.img:"data:image/png;base64,"+d.img;tk=d.token||""}).catch(function(){say("图形验证码加载失败，点击图片重试")})}' +
    'img.onclick=function(){say("");loadC()};' +
    'function tick(){var b=$("kwlp-send");if(left<=0){b.disabled=false;b.textContent="获取验证码";return}b.disabled=true;b.textContent=left+"s";left--;setTimeout(tick,1000)}' +
    '$("kwlp-send").onclick=function(){var p=($("kwlp-phone").value||"").trim(),c=($("kwlp-code").value||"").trim();if(!/^1\\d{10}$/.test(p))return say("请输入11位手机号");if(!c||!tk)return say("请先填写图形验证码");say("正在发送…",true);post("/api/sms/mobileLoginCode",{mobile:p,verifyCode:c,verifyCodeToken:tk,userIp:""}).then(function(j){if(j&&j.code===200){tm=String((j.data&&j.data.tm)||"");say("验证码已发送",true);left=60;tick()}else{say((j&&j.msg)||"发送失败，请重试");loadC()}}).catch(function(){say("网络异常")})};' +
    '$("kwlp-go").onclick=function(){var p=($("kwlp-phone").value||"").trim(),s=($("kwlp-sms").value||"").replace(/\\s+/g,"");if(!/^1\\d{10}$/.test(p))return say("请输入11位手机号");if(!s)return say("请输入短信验证码");say("正在登录…",true);var pl={mobile:p,smsCode:s};if(tm)pl.tm=tm;post("https://wapi.kuwo.cn/api/www/login/loginByMobile",pl).catch(function(){return null}).then(function(j){if(j&&(j.code===200||j.code==="200")){say("登录成功！请点击右上角「完成登录」",true);return}return post("https://www.kuwo.cn/api/www/login/loginByMobile",pl).then(function(k){if(k&&(k.code===200||k.code==="200"))say("登录成功！请点击右上角「完成登录」",true);else say((k&&k.msg)||(j&&j.msg)||"登录失败，请重新获取验证码")})})};' +
    'loadC();return true}var n=0,t=setInterval(function(){if(ready()||++n>40)clearInterval(t)},250);})();';

  let cachedHmToken = null;
  let cachedMineState = null;
  const cachedKwCollections = {};
  const qrSessions = {};

  function maskId(id) {
    const s = String(id || '').trim();
    if (!s) return '';
    if (s.length <= 4) return s;
    return s.slice(0, 2) + '****' + s.slice(-2);
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }

  function formatDateYmd(ms) {
    const n = Number(ms) || 0;
    if (n <= 0) return '';
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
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

  function randomUuid() {
    const h = randomHex(32);
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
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
      if (!parsed || !parsed.userid || !parsed.sid) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function saveAccountCred(cred) {
    if (!host.storage || !host.storage.secretSet) return;
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
    cachedMineState = null;
  }

  async function clearAccountCred() {
    if (host.storage && host.storage.secretDelete) {
      await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
    }
    cachedMineState = null;
  }

  function buildKuwoSecret(token, key) {
    try {
      let digits = '';
      const keyBytes = host.utils.buffer.from(String(key), 'utf8');
      for (let i = 0; i < keyBytes.length; i++) digits += String(keyBytes[i]);
      const span = Math.floor(digits.length / 5);
      let oStr = '';
      for (let i = 1; i <= 5; i++) {
        const idx = i * span;
        if (idx < digits.length) oStr += digits[idx];
      }
      const o = BigInt(parseInt(oStr, 10) || 2);
      const l = BigInt(Math.ceil(String(key).length / 2));
      const c = BigInt(2147483647);
      const d = Math.floor(Math.random() * 100000000);
      let n = digits + String(d);
      while (n.length > 10) {
        if (n.length - 10 > 19) {
          const a = BigInt(n[10]);
          const b = Math.round(Number(n.slice(19, 28)) / 10);
          n = String(a + BigInt(b));
        } else {
          n = String(BigInt(n.slice(0, 10)) + BigInt(n.slice(10)));
        }
      }
      let value = (o * BigInt(n) + l) % c;
      const tokBytes = host.utils.buffer.from(String(token), 'utf8');
      let hex = '';
      for (let i = 0; i < tokBytes.length; i++) {
        const offset = Math.floor((Number(value) / 2147483647) * 255);
        hex += (tokBytes[i] ^ offset).toString(16).padStart(2, '0');
        value = (o * value + l) % c;
      }
      return hex + d.toString(16).padStart(8, '0');
    } catch (_) {
      return FALLBACK_HM_SECRET;
    }
  }

  async function ensureHmToken() {
    if (cachedHmToken && Date.now() - cachedHmToken.ts < 30 * 60 * 1000) {
      return cachedHmToken;
    }
    try {
      const resp = await host.net.request({
        url: 'https://www.kuwo.cn/',
        method: 'GET',
        headers: { 'User-Agent': DESKTOP_UA }
      });
      const cookies = Array.isArray(resp.setCookies) ? resp.setCookies : [];
      for (const line of cookies) {
        const m = String(line || '').match(/(Hm_Iuvt_[^=;\s]+)=([^;\s]+)/);
        if (m && m[1] && m[2]) {
          cachedHmToken = {
            key: m[1],
            val: m[2],
            secret: buildKuwoSecret(m[2], m[1]),
            ts: Date.now()
          };
          return cachedHmToken;
        }
      }
    } catch (_) {}
    cachedHmToken = { key: FALLBACK_HM_KEY, val: FALLBACK_HM_VAL, secret: FALLBACK_HM_SECRET, ts: Date.now() };
    return cachedHmToken;
  }

  async function kuwoWebApi(path, queryObj, cred) {
    const hm = await ensureHmToken();
    const parts = [];
    const params = Object.assign({}, queryObj || {}, { httpsStatus: '1', reqId: randomUuid() });
    for (const k of Object.keys(params)) {
      if (params[k] !== undefined && params[k] !== null) {
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])));
      }
    }
    const cookieParts = [hm.key + '=' + hm.val];
    if (cred && cred.userid) cookieParts.push('userid=' + cred.userid);
    if (cred && cred.sid) {
      cookieParts.push('sid=' + cred.sid);
      cookieParts.push('websid=' + (cred.websid || cred.sid));
    }
    if (cred && cred.kwToken) cookieParts.push('kw_token=' + cred.kwToken);
    const resp = await host.net.request({
      url: 'https://www.kuwo.cn' + path + (parts.length ? '?' + parts.join('&') : ''),
      method: 'GET',
      headers: {
        'User-Agent': DESKTOP_UA,
        Referer: 'https://www.kuwo.cn/',
        Cookie: cookieParts.join('; '),
        Secret: hm.secret
      }
    });
    return parseLooseKuwoJson(resp);
  }

  async function fetchKuwoUserProfile(cred) {
    if (!cred || !cred.userid) return {};
    try {
      const resp = await host.net.request({
        url: 'https://integralapi.kuwo.cn/api/v1/online/sign/v1/music/userBase?loginUid=' + encodeURIComponent(cred.userid),
        method: 'GET',
        headers: { Origin: 'https://h5app.kuwo.cn', Referer: 'https://h5app.kuwo.cn/', 'User-Agent': APP_UA }
      });
      const data = resp && resp.body && resp.body.data;
      if (data && (data.nickname || data.img || data.userPic || data.pic)) {
        return {
          nickname: decodeHtml(data.nickname || cred.nickname || ''),
          avatarUrl: normalizeCover(data.img || data.userPic || data.pic || cred.avatarUrl)
        };
      }
    } catch (_) {}
    try {
      const resp = await host.net.request({
        url: 'https://nplserver.kuwo.cn/pl.svc?op=userinfo&uid=' + encodeURIComponent(cred.userid) + '&sid=' + encodeURIComponent(cred.sid) + '&encode=utf8&plat=ar&prod=kwplayer_ar&newver=3',
        method: 'GET'
      });
      const body = parseLooseKuwoJson(resp);
      if (body && (body.uname || body.nickname || body.pic)) {
        return {
          nickname: decodeHtml(body.uname || body.nickname || cred.nickname || ''),
          avatarUrl: normalizeCover(body.pic || body.headPic || cred.avatarUrl)
        };
      }
    } catch (_) {}
    return { nickname: cred.nickname || '', avatarUrl: cred.avatarUrl || null };
  }

  async function fetchKuwoVipInfo(cred) {
    if (!cred || !cred.userid || !cred.sid) return { vipLabel: '非会员', vipExpire: '' };
    try {
      const resp = await host.net.request({
        url: 'https://vip1.kuwo.cn/vip/v2/user/vip?op=ui&uid=' + encodeURIComponent(cred.userid) + '&sid=' + encodeURIComponent(cred.sid) + '&signver=new',
        method: 'GET',
        headers: { Origin: 'https://h5app.kuwo.cn', Referer: 'https://h5app.kuwo.cn/', 'User-Agent': APP_UA }
      });
      const body = resp && resp.body;
      const d = body && body.data;
      if (d && typeof d === 'object') {
        const now = Date.now();
        const checks = [
          { key: 'svipExpire', label: '超级VIP' },
          { key: 'vipLuxuryExpire', label: '豪华VIP' },
          { key: 'vipExpire', label: 'VIP会员' },
          { key: 'vipmExpire', label: '音乐包' },
          { key: 'vipWatch1Expire', label: '音乐包' },
          { key: 'experienceExpire', label: 'VIP会员' }
        ];
        for (const item of checks) {
          const raw = Number(d[item.key] || 0);
          const ms = raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : 0;
          if (ms > now) {
            return { vipLabel: item.label, vipExpire: formatDateYmd(ms) };
          }
        }
      }
    } catch (_) {}
    return { vipLabel: '非会员', vipExpire: '' };
  }

  async function fetchKuwoUserPlaylists(cred) {
    if (!cred || !cred.userid || !cred.sid) return { ok: false, liked: null, created: [], collected: [] };
    const resp = await host.net.request({
      url: 'https://nplserver.kuwo.cn/pl.svc?op=getlistbyuid&bigid=1&uid=' + encodeURIComponent(cred.userid) + '&encode=utf8&pn=0&rn=1000&loginUid=' + encodeURIComponent(cred.userid) + '&loginSid=' + encodeURIComponent(cred.sid) + '&plat=ar&prod=kwplayer_ar&newver=3',
      method: 'GET',
      headers: { 'User-Agent': APP_UA }
    });
    const body = parseLooseKuwoJson(resp);
    const plist = Array.isArray(body && body.plist) ? body.plist : null;
    if (!plist) return { ok: false, liked: null, created: [], collected: [] };
    let liked = null;
    const created = [];
    const collected = [];
    for (const item of plist) {
      if (!item || !item.id) continue;
      const mapped = {
        id: String(item.id),
        name: decodeHtml(item.title || item.name || '未命名歌单'),
        coverUrl: normalizeCover(item.pic || item.img),
        total: Number(item.musicnum || item.total || 0),
        playCount: formatPlayCount(item.playnum),
        type: String(item.type || '').toUpperCase(),
        isPrivate: true
      };
      if (mapped.type === 'MYFAVORITE') {
        liked = mapped;
      } else if (mapped.type === 'COLLECT' || mapped.type === 'SUBSCRIBE') {
        collected.push(mapped);
      } else {
        created.push(mapped);
      }
    }
    return { ok: true, liked, created, collected };
  }

  async function fetchKuwoPrivatePlaylistPage(pid, page, cred, fallbackMeta) {
    const pg = Math.max(1, Number(page) || 1);
    const idStr = String(pid || '').trim();
    const info = {
      id: idStr,
      name: (fallbackMeta && fallbackMeta.name) || '我的歌单',
      coverUrl: normalizeCover(fallbackMeta && fallbackMeta.coverUrl),
      author: (cred && cred.nickname) || '',
      playCount: '',
      desc: '',
      total: 0
    };
    if (cred && cred.userid && cred.sid) {
      try {
        const webBody = await kuwoWebApi('/api/www/playlist/playListInfo', { pid: idStr, pn: pg, rn: 50, uid: cred.userid }, cred);
        const wd = webBody && webBody.data;
        const wlist = Array.isArray(wd && wd.musicList) ? wd.musicList : [];
        if (wlist.length) {
          const tracks = wlist.map(item => mapSong({
            MUSICRID: 'MUSIC_' + String(item.rid || item.id || ''),
            SONGNAME: item.name,
            ARTIST: item.artist,
            ALBUM: item.album,
            ALBUMID: item.albumid,
            DURATION: item.duration,
            pic: item.pic || item.albumpic
          }));
          const total = Math.max(Number(wd.total || 0), (pg - 1) * 50 + tracks.length);
          info.name = decodeHtml(wd.name || info.name);
          info.coverUrl = normalizeCover(wd.img || wd.img300) || info.coverUrl;
          info.total = total;
          return { info, tracks, total, page: pg, startOffset: (pg - 1) * 50, totalPages: Math.max(1, Math.ceil(total / 50)) };
        }
      } catch (_) {}
      try {
        const cookieVal = 'loginUid=' + cred.userid + ',loginSid=' + cred.sid + ',appUid=0';
        const resp = await host.net.request({
          url: 'https://nplserver.kuwo.cn/pl.svc?op=pl3_getlist&pid=' + encodeURIComponent(idStr) + '&sig=0&uid=' + encodeURIComponent(cred.userid) + '&sid=' + encodeURIComponent(cred.sid) + '&encode=utf-8&plat=ar&devid=0&user=0&prod=kwplayer_ar_12.2.2.0&corp=kuwo&locationid=1&approval=false&pn=' + (pg - 1) + '&allpay=0&notrace=1&vipMode=0',
          method: 'GET',
          headers: { Cookie: cookieVal, Cookies: cookieVal, Accept: 'application/json', 'User-Agent': APP_UA }
        });
        const body = parseLooseKuwoJson(resp);
        const list = (body && body.info && Array.isArray(body.info.musiclist)) ? body.info.musiclist : [];
        if (list.length || body.result === 'ok') {
          const tracks = list.map(item => mapSong({
            MUSICRID: 'MUSIC_' + String(item.id || item.rid || '').replace(/^MUSIC_/, ''),
            SONGNAME: item.NAME || item.name,
            ARTIST: item.ARTIST || item.artist,
            ALBUM: item.ALBUM || item.album,
            ALBUMID: item.ALBUMID || item.albumid,
            DURATION: item.DURATION || item.duration,
            N_MINFO: item.N_MINFO || item.n_minfo,
            pic: item.pic || item.albumpic
          }));
          const totalPages = Math.max(1, Number(body.pagenum || 1));
          const total = Math.max(Number((body.info && body.info.total) || 0), tracks.length);
          info.total = total;
          return { info, tracks, total, page: pg, startOffset: (pg - 1) * 50, totalPages };
        }
      } catch (_) {}
    }
    return null;
  }

  async function fetchKuwoCloudDisk(cred, page) {
    if (!cred || !cred.userid || !cred.sid) return { tracks: [], usedBytes: 0, totalBytes: 0 };
    const tail = '&devid=' + randomHex(16) + '&client=android&src=kwplayer_ar_11.1.2.0_debug_channel.apk&3333';
    const headers = { 'User-Agent': APP_UA, Accept: 'application/json' };
    const pi = Math.max(0, (Number(page) || 1) - 1);
    const [listResp, spaceResp] = await Promise.all([
      host.net.request({
        url: 'https://pan.kuwo.cn/pan?type=get&sign=&uid=' + encodeURIComponent(cred.userid) + '&sid=' + encodeURIComponent(cred.sid) + tail + '&newflag=1&pi=' + pi + '&pn=100',
        method: 'GET',
        headers
      }).catch(() => null),
      host.net.request({
        url: 'https://pan.kuwo.cn/pan?type=space&sign=&uid=' + encodeURIComponent(cred.userid) + '&sid=' + encodeURIComponent(cred.sid) + tail,
        method: 'GET',
        headers
      }).catch(() => null)
    ]);
    const listBody = parseLooseKuwoJson(listResp);
    const spaceBody = parseLooseKuwoJson(spaceResp);
    const rawList = Array.isArray(listBody.list) ? listBody.list : [];
    const tracks = rawList.map(item => ({
      id: 'kw:cloud_' + String(item.sign || item.id || ''),
      sourceId: 'kw',
      title: decodeHtml(item.songname || item.name || '云盘歌曲'),
      artist: decodeHtml(item.artist || '未知歌手'),
      album: decodeHtml(item.album || '酷我云盘'),
      durationMs: Number(item.duration || 0) * 1000,
      coverUrl: normalizeCover(item.albumpic || item.pic),
      quality: String(item.format || '').toLowerCase() === 'flac' ? 'flac' : (Number(item.bitrate) >= 320 ? '320k' : '128k'),
      pluginExtra: {
        songmid: String(item.rid || item.mid || ''),
        cloudSign: String(item.sign || ''),
        isCloud: true
      }
    }));
    return {
      tracks,
      usedBytes: Number(spaceBody.use || 0),
      totalBytes: Number(spaceBody.total || 0)
    };
  }

  async function buildKuwoDailyRecommendations() {
    const [b93, b17, b16] = await Promise.all([
      fetchBoardPreview('93', 15).catch(() => []),
      fetchBoardPreview('17', 15).catch(() => []),
      fetchBoardPreview('16', 15).catch(() => [])
    ]);
    const merged = [];
    const seen = new Set();
    for (const list of [b93, b17, b16]) {
      for (const t of list) {
        if (!t || !t.id || seen.has(t.id)) continue;
        seen.add(t.id);
        merged.push(t);
      }
    }
    const daySeed = Math.floor(Date.now() / 86400000);
    merged.sort((a, b) => {
      const ha = parseInt(host.utils.crypto.md5(daySeed + ':' + a.id).slice(0, 8), 16);
      const hb = parseInt(host.utils.crypto.md5(daySeed + ':' + b.id).slice(0, 8), 16);
      return ha - hb;
    });
    return merged.slice(0, 30);
  }

  function buildAccountSummary(cred) {
    if (!cred || !cred.userid || !cred.sid) {
      return {
        pluginName: '酷我音乐 (KW)',
        loggedIn: false,
        status: 'loggedOut',
        description: '支持酷我 App 扫码、手机号验证码、网页或 Cookie 登录，解锁我喜欢、个人歌单与酷我云盘',
        supportsRenewal: false,
        canRenew: false,
        loginMethods: LOGIN_METHODS
      };
    }
    const details = { '用户 ID': maskId(cred.userid) };
    if (cred.vipLabel) details['会员状态'] = cred.vipLabel;
    if (cred.vipExpire) details['VIP 到期'] = cred.vipExpire;
    if (cred.loginMethod) details['登录方式'] = cred.loginMethod;
    return {
      pluginName: '酷我音乐 (KW)',
      loggedIn: true,
      status: cred.status || 'healthy',
      accountIdMasked: maskId(cred.userid),
      nickname: cred.nickname || ('酷我用户 ' + maskId(cred.userid)),
      avatarUrl: cred.avatarUrl || null,
      description: cred.vipLabel ? ('当前会员：' + cred.vipLabel + (cred.vipExpire ? '（至 ' + cred.vipExpire + '）' : '')) : '已连接酷我音乐账号',
      details,
      supportsRenewal: false,
      canRenew: false,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      loginMethods: LOGIN_METHODS
    };
  }

  async function hydrateAndSaveKuwoAccount(rawCred, loginMethodLabel) {
    const base = {
      userid: String(rawCred.userid || '').trim(),
      sid: String(rawCred.sid || '').trim(),
      websid: String(rawCred.websid || rawCred.sid || '').trim(),
      kwToken: String(rawCred.kwToken || '').trim(),
      nickname: decodeHtml(rawCred.nickname || ''),
      avatarUrl: normalizeCover(rawCred.avatarUrl),
      loginMethod: loginMethodLabel || '酷我登录',
      status: 'healthy',
      lastVerifiedAt: Math.floor(Date.now() / 1000)
    };
    const [profile, vip] = await Promise.all([
      fetchKuwoUserProfile(base).catch(() => ({})),
      fetchKuwoVipInfo(base).catch(() => ({ vipLabel: '', vipExpire: '' }))
    ]);
    if (profile.nickname) base.nickname = profile.nickname;
    if (profile.avatarUrl) base.avatarUrl = profile.avatarUrl;
    if (vip.vipLabel) base.vipLabel = vip.vipLabel;
    if (vip.vipExpire) base.vipExpire = vip.vipExpire;
    await saveAccountCred(base);
    return base;
  }

  async function startLoginFlow(method) {
    const m = String(method || 'qr').trim().toLowerCase();
    if (m === 'cookie') {
      return {
        formAuth: {
          sessionId: 'kw_cookie_' + Date.now(),
          title: '导入酷我音乐 Cookie',
          subtitle: '粘贴包含 userid 与 sid（或 websid）的 Cookie 字符串或 JSON',
          helperText: '示例：userid=123456; sid=abcdef... 或 {"userid":"123456","sid":"abcdef..."}',
          allowPasteFieldKey: 'cookie',
          submitActionId: 'completeCookieLogin',
          submitLabel: '验证并保存',
          fields: [
            { key: 'cookie', label: 'Cookie / JSON 凭证', placeholder: 'userid=...; sid=...', multiline: true }
          ]
        }
      };
    }
    if (m === 'phone_sms') {
      return {
        webAuth: {
          sessionId: 'kw_sms_' + Date.now(),
          title: '酷我手机号验证码登录',
          url: 'https://www.kuwo.cn/',
          userAgent: MOBILE_UA,
          desktopMode: false,
          captureDomains: ['https://www.kuwo.cn/', 'https://wapi.kuwo.cn/', 'https://kuwo.cn/'],
          requiredCookies: ['userid', 'sid', 'websid'],
          injectScript: KW_SMS_INJECT_SCRIPT,
          helperText: '请完成手机号、图形验证码与短信验证码登录，成功后点击右上角「完成登录」',
          completeActionId: 'completeWebLogin'
        }
      };
    }
    if (m === 'web') {
      return {
        webAuth: {
          sessionId: 'kw_web_' + Date.now(),
          title: '酷我音乐网页登录',
          url: 'https://www.kuwo.cn/',
          userAgent: DESKTOP_UA,
          desktopMode: true,
          captureDomains: ['https://www.kuwo.cn/', 'https://wapi.kuwo.cn/', 'https://kuwo.cn/'],
          requiredCookies: ['userid', 'sid', 'websid'],
          helperText: '请在酷我官网完成登录后点击右上角「完成登录」',
          completeActionId: 'completeWebLogin'
        }
      };
    }
    // Default: Kuwo App QR code login
    const tokResp = await host.net.request({
      url: 'https://i.kuwo.cn/qrlogin/token?devId=0&devName=PC&src=mbox&from=pc&devType=PC&devResolution=1024*768',
      method: 'GET',
      headers: { Referer: 'https://h5app.kuwo.cn/', 'User-Agent': MOBILE_UA }
    });
    const tokBody = parseLooseKuwoJson(tokResp);
    const token = String((tokBody && tokBody.token) || '').trim();
    if (!token) {
      return { toast: '获取酷我二维码失败，请稍后重试或改用手机号/网页登录' };
    }
    const imgResp = await host.net.request({
      url: 'https://i.kuwo.cn/qrlogin/qrcode/unionPC/' + encodeURIComponent(token),
      method: 'GET',
      headers: { Referer: 'https://h5app.kuwo.cn/', 'User-Agent': MOBILE_UA }
    });
    const qrBase64 = String(imgResp.bodyBase64 || '').trim();
    if (!qrBase64) {
      return { toast: '酷我二维码图片获取失败，请稍后重试' };
    }
    const sessionId = 'kw_qr_' + Date.now() + '_' + randomHex(6);
    qrSessions[sessionId] = { token, createdAt: Date.now() };
    return {
      qrAuth: {
        title: '酷我音乐 App 扫码登录',
        subtitle: '打开手机端酷我音乐 App 扫描二维码并确认登录',
        sessionId,
        qrImageBase64: qrBase64,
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
      if (!sess || !sess.token) return { status: 'expired', message: '二维码会话已失效，请刷新' };
      try {
        const resp = await host.net.request({
          url: 'https://i.kuwo.cn/qrlogin/check/' + encodeURIComponent(sess.token),
          method: 'GET',
          headers: { Referer: 'https://h5app.kuwo.cn/', 'User-Agent': MOBILE_UA }
        });
        const body = parseLooseKuwoJson(resp);
        const ret = Number(body.ret);
        const payload = (body.data && typeof body.data === 'object') ? body.data : body;
        const uid = String(payload.uid || payload.userid || '').trim();
        const sid = String(payload.sid || '').trim();
        if (ret === 0 && uid && sid) {
          delete qrSessions[sessionId];
          const saved = await hydrateAndSaveKuwoAccount({
            userid: uid,
            sid,
            nickname: payload.uname || payload.nickname || payload.name || '',
            avatarUrl: payload.pic || payload.avatar || payload.headPic || ''
          }, '酷我 App 扫码');
          return { status: 'authenticated', accountChanged: true, message: '欢迎回来，' + (saved.nickname || maskId(uid)) };
        }
        if (ret === 1002 || (ret === 0 && !uid)) return { status: 'scanned', message: '已扫码，请在酷我 App 上点击确认' };
        if (ret === 1003 || ret === 1004 || ret === -1) {
          delete qrSessions[sessionId];
          return { status: 'expired', message: '二维码已过期，请刷新重试' };
        }
        return { status: 'waiting', message: '请使用酷我音乐 App 扫码登录' };
      } catch (e) {
        return { status: 'error', message: '状态检测失败：' + String(e) };
      }
    },
    async checkHealth() {
      const cred = await loadAccountCred();
      if (!cred) {
        return { outcome: 'needsLogin', message: '尚未登录酷我音乐账号', summary: buildAccountSummary(null) };
      }
      try {
        const res = await fetchKuwoUserPlaylists(cred);
        if (res.ok) {
          const updated = await hydrateAndSaveKuwoAccount(cred, cred.loginMethod);
          return { outcome: 'success', message: '酷我登录态有效（' + (updated.vipLabel || '正常') + '）', summary: buildAccountSummary(updated) };
        }
        cred.status = 'expired';
        await saveAccountCred(cred);
        return { outcome: 'needsLogin', message: '酷我登录态已失效，请重新登录', summary: buildAccountSummary(cred) };
      } catch (e) {
        cred.status = 'degraded';
        await saveAccountCred(cred);
        return { outcome: 'failed', message: '网络异常，暂无法校验：' + String(e), summary: buildAccountSummary(cred) };
      }
    },
    async logout() {
      await clearAccountCred();
      return { outcome: 'success', message: '已退出酷我音乐账号', summary: buildAccountSummary(null) };
    }
  };

  const SORT_LIST = [
    { id: 'hot', name: '最热' },
    { id: 'new', name: '最新' }
  ];

  const BOARDS = [
    { id: '93', name: '飙升榜' },
    { id: '16', name: '热歌榜' },
    { id: '17', name: '新歌榜' },
    { id: '158', name: '抖音热歌榜' },
    { id: '292', name: '铃声榜' },
    { id: '284', name: '热评榜' },
    { id: '290', name: 'ACG新歌榜' },
    { id: '286', name: '台湾KKBOX榜' },
    { id: '278', name: '古风音乐榜' },
    { id: '242', name: '电音榜' },
    { id: '187', name: '流行趋势榜' },
    { id: '204', name: '现场音乐榜' },
    { id: '185', name: '最强翻唱榜' },
    { id: '26', name: '经典怀旧榜' },
    { id: '104', name: '华语榜' },
    { id: '182', name: '粤语榜' },
    { id: '22', name: '欧美榜' },
    { id: '184', name: '韩语榜' },
    { id: '183', name: '日语榜' },
    { id: '145', name: '会员畅听榜' },
    { id: '64', name: '影视金曲榜' },
    { id: '176', name: 'DJ嗨歌榜' },
    { id: '12', name: 'Billboard榜' },
    { id: '13', name: '英国UK榜' },
    { id: '15', name: '日本公信榜' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '2189-10000', name: '短视频' },
    { id: '393-10000', name: '流行' },
    { id: '37-10000', name: '华语' },
    { id: '146-10000', name: '伤感' },
    { id: '376-10000', name: '开车' }
  ];

  const BOARD_API_LIMIT = 100;
  const BOARD_VIEW_PAGES = 3;
  const BOARD_VIEW_SIZE = BOARD_API_LIMIT * BOARD_VIEW_PAGES;
  const PLAYLIST_PAGE_SIZE = 50;

  let cachedTags = null;
  const cachedBoards = {};
  const cachedPlaylists = {};
  const cachedSquares = {};
  const cachedKids = {};
  let kidsState = { mode: 'hot', page: 1 };
  let squareState = { sortId: 'hot', tagId: '', tagName: '', page: 1 };

  function decodeHtml(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function formatPlayCount(num) {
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
    else if (!/^https?:\/\//i.test(url)) return null;
    url = url.replace(/^http:\/\//i, 'https://');
    url = url.replace(/\/star\/albumcover\/\d{2,4}\//i, '/star/albumcover/500/');
    url = url.replace(/\/star\/starheads\/\d{2,4}\//i, '/star/starheads/500/');
    url = url.replace(/([?&](?:pictype|size)=)\d+/gi, '$1500');
    return url;
  }

  function buildWbdParam(jsonData) {
    const plain = JSON.stringify(jsonData);
    const time = Date.now();
    const encBytes = host.utils.crypto.aesEncrypt(plain, 'aes-128-ecb', WBD_AES_KEY, null);
    const encodeData = host.utils.buffer.bufToString(encBytes, 'base64');
    const sign = host.utils.crypto.md5(WBD_APP_ID + encodeData + String(time)).toUpperCase();
    return 'data=' + encodeURIComponent(encodeData) + '&time=' + time + '&appId=' + WBD_APP_ID + '&sign=' + sign;
  }

  function decodeWbdData(rawStr) {
    const decoded = decodeURIComponent(String(rawStr || '').trim());
    const encBytes = host.utils.buffer.from(decoded, 'base64');
    const plainBytes = host.utils.crypto.aesDecrypt(encBytes, 'aes-128-ecb', WBD_AES_KEY, null);
    return JSON.parse(host.utils.buffer.bufToString(plainBytes, 'utf8'));
  }

  function parseQualities(nMinfo) {
    const types = [];
    const _types = {};
    if (!nMinfo) {
      types.push({ type: '128k', size: '' });
      _types['128k'] = { size: '' };
      return { types, _types, top: '128k' };
    }
    const re = /level:(\w+),bitrate:(\d+),format:(\w+),size:([\w.]+)/;
    const seen = new Set();
    for (const seg of String(nMinfo).split(';')) {
      const m = seg.match(re);
      if (!m) continue;
      const br = m[2];
      if (seen.has(br)) continue;
      seen.add(br);
      const sz = m[4].toUpperCase();
      if (br === '4000') { types.push({ type: 'flac24bit', size: sz }); _types.flac24bit = { size: sz }; }
      else if (br === '2000') { types.push({ type: 'flac', size: sz }); _types.flac = { size: sz }; }
      else if (br === '320') { types.push({ type: '320k', size: sz }); _types['320k'] = { size: sz }; }
      else if (br === '128') { types.push({ type: '128k', size: sz }); _types['128k'] = { size: sz }; }
    }
    if (!types.length) {
      types.push({ type: '128k', size: '' });
      _types['128k'] = { size: '' };
    }
    const top = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));
    return { types, _types, top };
  }

  function extractCover(info) {
    if (info.web_albumpic_short) {
      const shortPath = String(info.web_albumpic_short).replace(/^120\//, '500/');
      return 'https://img4.kuwo.cn/star/albumcover/' + shortPath;
    }
    const direct = normalizeCover(info.pic || info.albumpic || info.albumPic || info.musicPic || info.hts_MVPIC || info.artistPic);
    if (direct) return direct;
    if (info.web_artistpic_short) {
      const shortArtist = String(info.web_artistpic_short).replace(/^120\//, '500/');
      return 'https://img4.kuwo.cn/star/starheads/' + shortArtist;
    }
    return null;
  }

  function mapSong(info) {
    const rid = String(info.MUSICRID || info.id || '').replace(/^MUSIC_/, '');
    const q = parseQualities(info.N_MINFO || info.n_minfo);
    return {
      id: 'kw:' + rid,
      sourceId: 'kw',
      title: decodeHtml(info.SONGNAME || info.name || '未知歌曲'),
      artist: decodeHtml(info.ARTIST || info.artist || '未知歌手').replace(/&/g, '、'),
      album: decodeHtml(info.ALBUM || info.album || ''),
      durationMs: Number(info.DURATION || info.duration || 0) * 1000,
      coverUrl: extractCover(info),
      quality: q.top,
      pluginExtra: {
        songmid: rid,
        albumId: String(info.ALBUMID || info.albumid || info.albumId || ''),
        // VIP-BADGE: payInfo.feeType.vip='1' 为 VIP 曲目（payInfo 可能是 python-repr 风格字符串）
        vip: (function (pi) {
          if (!pi) return false;
          if (typeof pi === 'string') return /'vip'\s*:\s*'1'/.test(pi) || /"vip"\s*:\s*"1"/.test(pi);
          const ft = pi.feeType || pi.fee_type || {};
          return Number(ft.vip) === 1;
        })(info.payInfo),
        types: q.types,
        _types: q._types
      }
    };
  }

  async function fetchWbdBoardChunk(idStr, pn, rn) {
    const param = buildWbdParam({
      uid: '',
      devId: '',
      sFrom: 'kuwo_sdk',
      user_type: 'AP',
      carSource: 'kwplayercar_ar_6.0.1.0_apk_keluze.apk',
      id: idStr,
      pn,
      rn
    });
    const resp = await host.net.request({
      url: 'https://wbd.kuwo.cn/api/bd/bang/bang_info?' + param,
      method: 'GET'
    });
    if (resp.statusCode === 200 && resp.bodyText) {
      const decoded = decodeWbdData(resp.bodyText);
      const data = decoded && decoded.data;
      const list = (data && data.musiclist) || [];
      return {
        list: list.map(mapSong),
        total: parseInt((data && (data.total || data.num)) || '0', 10) || list.length
      };
    }
    return null;
  }

  async function fetchBoardPreview(bangId, count) {
    const idStr = String(bangId || '16');
    const cached = cachedBoards[idStr + '|1'];
    if (cached && cached.tracks.length) return cached.tracks.slice(0, count || 10);
    try {
      const chunk = await fetchWbdBoardChunk(idStr, 0, count || 10);
      if (chunk && chunk.list.length) return chunk.list;
    } catch (_) {}
    const detail = await fetchBoardPage(idStr, 1);
    return detail.tracks.slice(0, count || 10);
  }

  async function fetchBoardPage(bangId, page) {
    const idStr = String(bangId || '16');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = idStr + '|' + pg;
    if (cachedBoards[cacheKey] && cachedBoards[cacheKey].tracks.length) {
      return cachedBoards[cacheKey];
    }

    const firstApiPn = (pg - 1) * BOARD_VIEW_PAGES;
    const startOffset = (pg - 1) * BOARD_VIEW_SIZE;

    // Primary: LX Music wbd.kuwo.cn encrypted API (returns full pic URLs!)
    try {
      const first = await fetchWbdBoardChunk(idStr, firstApiPn, BOARD_API_LIMIT);
      if (first && first.list.length) {
        const total = Math.max(first.total || 0, startOffset + first.list.length);
        const totalApiPages = Math.ceil(total / BOARD_API_LIMIT);
        const lastApiPn = Math.min(totalApiPages - 1, firstApiPn + BOARD_VIEW_PAGES - 1);
        const tracks = first.list.slice();
        const seen = new Set(tracks.map(t => t.id));

        if (lastApiPn > firstApiPn && first.list.length >= BOARD_API_LIMIT) {
          const extraPns = [];
          for (let pn = firstApiPn + 1; pn <= lastApiPn; pn++) extraPns.push(pn);
          const extraChunks = await Promise.all(
            extraPns.map(pn => fetchWbdBoardChunk(idStr, pn, BOARD_API_LIMIT).catch(() => null))
          );
          for (const chunk of extraChunks) {
            if (!chunk || !chunk.list.length) continue;
            for (const t of chunk.list) {
              if (seen.has(t.id)) continue;
              seen.add(t.id);
              tracks.push(t);
            }
          }
        }

        const totalPages = Math.max(1, Math.ceil(total / BOARD_VIEW_SIZE));
        const detail = { tracks, total, page: pg, startOffset, totalPages };
        cachedBoards[cacheKey] = detail;
        return detail;
      }
    } catch (_) {}

    // Fallback: legacy kbangserver
    const resp = await host.net.request({
      url: 'https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&pn=' + (pg - 1) + '&rn=200&type=bang&data=content&id=' + encodeURIComponent(idStr) + '&show_copyright_off=0&pcmp4=1&isbang=1',
      method: 'GET'
    });
    const list = (resp.body && resp.body.musiclist) || [];
    const mapped = list.map(mapSong);
    const total = Math.max(Number((resp.body && resp.body.total) || 0), (pg - 1) * 200 + mapped.length);
    const detail = {
      tracks: mapped,
      total,
      page: pg,
      startOffset: (pg - 1) * 200,
      totalPages: Math.max(1, Math.ceil(total / 200))
    };
    if (mapped.length) cachedBoards[cacheKey] = detail;
    return detail;
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const [hotResp, allResp] = await Promise.all([
        host.net.request({
          url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmTagList?loginUid=0&loginSid=0&appUid=76039576',
          method: 'GET'
        }).catch(() => null),
        host.net.request({
          url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagList?cmd=rcm_keyword_playlist&user=0&prod=kwplayer_pc_9.0.5.0&vipver=9.0.5.0&source=kwplayer_pc_9.0.5.0&loginUid=0&loginSid=0&appUid=76039576',
          method: 'GET'
        }).catch(() => null)
      ]);
      const hotList = hotResp && hotResp.body && hotResp.body.code === 200 && hotResp.body.data && hotResp.body.data[0] && hotResp.body.data[0].data;
      if (Array.isArray(hotList) && hotList.length) {
        hotTag = hotList.map(item => ({
          id: String(item.id) + '-' + String(item.digest),
          name: decodeHtml(item.name)
        }));
      }
      const rawGroups = allResp && allResp.body && allResp.body.code === 200 && allResp.body.data;
      if (Array.isArray(rawGroups)) {
        groups = rawGroups.map(g => ({
          name: decodeHtml(g.name || '分类'),
          list: (g.data || []).map(item => ({
            id: String(item.id) + '-' + String(item.digest),
            name: decodeHtml(item.name)
          }))
        })).filter(g => g.list.length > 0);
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  async function fetchSongListSquare(sortId, tagId, page) {
    const sId = String(sortId || 'hot');
    const tId = String(tagId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = sId + '|' + tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const limit = 24;
    let id = null;
    let type = null;
    if (tId) {
      const parts = tId.split('-');
      id = parts[0];
      type = parts[1];
    }

    let url;
    if (!id) {
      url = 'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList?loginUid=0&loginSid=0&appUid=76039576&pn=' + pg + '&rn=' + limit + '&order=' + encodeURIComponent(sId);
    } else if (type === '10000') {
      url = 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagPlayList?loginUid=0&loginSid=0&appUid=76039576&pn=' + pg + '&id=' + encodeURIComponent(id) + '&rn=' + limit;
    } else {
      url = 'https://mobileinterfaces.kuwo.cn/er.s?type=get_pc_qz_data&f=web&id=' + encodeURIComponent(id) + '&prod=pc';
    }

    const resp = await host.net.request({ url, method: 'GET' });
    const body = resp.body;
    let list = [];
    let hasMore = false;

    if (!id || type === '10000') {
      const raw = (body && body.data && body.data.data) || [];
      list = raw.map(item => ({
        id: 'digest-' + String(item.digest || '8') + '__' + String(item.id),
        name: decodeHtml(item.name || '未命名歌单'),
        author: decodeHtml(item.uname || ''),
        playCount: formatPlayCount(item.listencnt),
        coverUrl: normalizeCover(item.img),
        total: Number(item.total || 0)
      }));
      hasMore = Number((body && body.data && body.data.total) || 0) > pg * limit || list.length >= limit;
    } else if (Array.isArray(body)) {
      const allowed = { songlist: true, list: true, album: true };
      for (const group of body) {
        for (const item of (group.list || [])) {
          if (!allowed[item.type]) continue;
          list.push({
            id: 'digest-' + String(item.digest || '8') + '__' + String(item.id),
            name: decodeHtml(item.name || '未命名歌单'),
            author: decodeHtml(item.uname || ''),
            playCount: formatPlayCount(item.listencnt),
            coverUrl: normalizeCover(item.img),
            total: Number(item.total || 0)
          });
        }
      }
      hasMore = false;
    }

    const result = { list, page: pg, hasMore };
    if (list.length) cachedSquares[cacheKey] = result;
    return result;
  }

  async function fetchPlaylistDetailPage(rawId, page, fallbackMeta) {
    const key = String(rawId);
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = key + '|' + pg;
    if (cachedPlaylists[cacheKey] && cachedPlaylists[cacheKey].tracks.length) {
      return cachedPlaylists[cacheKey];
    }

    let digest = '8';
    let id = key;
    if (key.startsWith('digest-')) {
      const parts = key.split('__');
      digest = parts[0].replace('digest-', '');
      id = parts[1] || key;
    }

    let info = {
      id: key,
      name: (fallbackMeta && fallbackMeta.name) || '酷我歌单',
      coverUrl: normalizeCover(fallbackMeta && fallbackMeta.coverUrl),
      author: '',
      playCount: '',
      desc: '',
      total: 0
    };
    let tracks = [];
    const startOffset = (pg - 1) * PLAYLIST_PAGE_SIZE;

    if (digest === '5') {
      try {
        const nodeResp = await host.net.request({
          url: 'https://qukudata.kuwo.cn/q.k?op=query&cont=ninfo&node=' + encodeURIComponent(id) + '&pn=0&rn=1&fmt=json&src=mbox&level=2',
          method: 'GET'
        });
        const child = nodeResp.body && nodeResp.body.child && nodeResp.body.child[0];
        if (child && child.sourceid) id = String(child.sourceid);
      } catch (_) {}
    }

    if (digest === '13') {
      const resp = await host.net.request({
        url: 'https://search.kuwo.cn/r.s?pn=' + (pg - 1) + '&rn=' + PLAYLIST_PAGE_SIZE + '&albumid=' + encodeURIComponent(id) + '&stype=albuminfo&show_copyright_off=0&alflac=1&pcmp4=1&encoding=utf8&plat=pc&vipver=MUSIC_9.1.0.0_BCS2&devid=38668888&newver=1&pcjson=1',
        method: 'GET'
      });
      const body = resp.body || {};
      const albumCover = body.img ? 'https://img4.kuwo.cn/star/albumcover/' + String(body.img).replace(/^120\//, '500/') : info.coverUrl;
      tracks = (body.musiclist || []).map(item => mapSong({
        id: item.id,
        name: item.name,
        artist: item.artist,
        album: body.name || item.album,
        albumid: id,
        duration: item.duration,
        N_MINFO: item.param || item.n_minfo || item.N_MINFO,
        pic: albumCover
      }));
      const total = Math.max(Number(body.songnum || 0), startOffset + tracks.length);
      info = {
        id: key,
        name: decodeHtml(body.name || info.name),
        coverUrl: albumCover,
        author: decodeHtml(body.artist || ''),
        playCount: '',
        desc: decodeHtml(body.info || '').replace(/\s+/g, ' ').trim(),
        total
      };
    } else {
      const cred = await loadAccountCred();
      if (fallbackMeta && fallbackMeta.isPrivate && cred) {
        const priv = await fetchKuwoPrivatePlaylistPage(id, pg, cred, fallbackMeta);
        if (priv && (priv.tracks.length || priv.info)) {
          if (priv.tracks.length) cachedPlaylists[cacheKey] = priv;
          return priv;
        }
      }
      const resp = await host.net.request({
        url: 'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' + encodeURIComponent(id) + '&pn=' + (pg - 1) + '&rn=' + PLAYLIST_PAGE_SIZE + '&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1',
        method: 'GET'
      });
      const body = resp.body || {};
      const list = body.musiclist || [];
      tracks = list.map(mapSong);
      if (!tracks.length && cred) {
        const priv = await fetchKuwoPrivatePlaylistPage(id, pg, cred, fallbackMeta);
        if (priv && priv.tracks.length) {
          cachedPlaylists[cacheKey] = priv;
          return priv;
        }
      }
      const total = Math.max(Number(body.total || 0), startOffset + tracks.length);
      info = {
        id: key,
        name: decodeHtml(body.title || info.name),
        coverUrl: normalizeCover(body.pic) || info.coverUrl,
        author: decodeHtml(body.uname || ''),
        playCount: formatPlayCount(body.playnum),
        desc: decodeHtml(body.info || '').replace(/\s+/g, ' ').trim(),
        total
      };
    }

    const total = info.total || tracks.length;
    const totalPages = Math.max(1, Math.ceil(total / PLAYLIST_PAGE_SIZE));
    const detail = { info, tracks, total, page: pg, startOffset, totalPages };
    if (tracks.length) cachedPlaylists[cacheKey] = detail;
    return detail;
  }

  function buildModeChips(mode) {
    return {
      id: 'kw_mode_chips',
      type: 'chips_bar',
      chips: [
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
          payload: { bangId: '16' }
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
        id: 'kw_login_guide',
        type: 'empty_state',
        title: '尚未登录酷我音乐账号',
        subtitle: '登录后可同步「我喜欢的音乐」、自建/收藏歌单、酷我云盘及会员状态'
      });
      blocks.push({
        id: 'kw_login_methods',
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
        id: 'kw_mine_guest',
        title: '酷我音乐 · 我的',
        subtitle: '登录解锁个人音乐库与酷我云盘',
        headerActions: [{ id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }],
        blocks
      };
    }
    const [plRes, cloudRes] = await Promise.all([
      fetchKuwoUserPlaylists(cred).catch(() => ({ ok: false, liked: null, created: [], collected: [] })),
      fetchKuwoCloudDisk(cred, 1).catch(() => ({ tracks: [], usedBytes: 0, totalBytes: 0 }))
    ]);
    cachedMineState = { plRes, cloudRes };
    blocks.push({
      id: 'kw_account_hero',
      type: 'hero_banner',
      items: [{
        id: 'kw_user_' + cred.userid,
        title: cred.nickname || ('酷我用户 ' + maskId(cred.userid)),
        subtitle: (cred.vipLabel || '非会员') + (cred.vipExpire ? ' · 到期 ' + cred.vipExpire : '') + ' · 自建 ' + plRes.created.length + ' · 收藏 ' + plRes.collected.length,
        coverUrl: cred.avatarUrl || null,
        actionId: 'openAccountPanel',
        payload: {},
        presentation: {
          coverShape: 'circle',
          badges: [{ text: cred.vipLabel || '已登录' }]
        }
      }]
    });
    const quickChips = [
      { id: 'kw_daily', label: '每日推荐', selected: false, actionId: 'openDaily', payload: {} },
      { id: 'kw_cloud', label: '酷我云盘（' + cloudRes.tracks.length + '）', selected: false, actionId: 'openCloudDisk', payload: {} }
    ];
    if (plRes.liked) {
      quickChips.unshift({
        id: 'kw_liked',
        label: '我喜欢的音乐（' + (plRes.liked.total || 0) + '）',
        selected: false,
        actionId: 'openPlaylist',
        payload: { playlistId: plRes.liked.id, name: plRes.liked.name || '我喜欢的音乐', coverUrl: plRes.liked.coverUrl, isPrivate: true }
      });
    }
    blocks.push({ id: 'kw_mine_entries', type: 'chips_bar', title: '快捷入口', chips: quickChips });

    if (plRes.created.length) {
      blocks.push({
        id: 'kw_created_pls',
        type: 'dial_grid',
        title: '自建歌单（' + plRes.created.length + '）',
        columns: 3,
        items: plRes.created.map(pl => ({
          id: 'my_pl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + ' 首' : '自建歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, isPrivate: true }
        }))
      });
    }
    if (plRes.collected.length) {
      blocks.push({
        id: 'kw_collected_pls',
        type: 'dial_grid',
        title: '收藏歌单（' + plRes.collected.length + '）',
        columns: 3,
        items: plRes.collected.map(pl => ({
          id: 'col_pl_' + pl.id,
          title: pl.name,
          subtitle: pl.total ? pl.total + ' 首' : '收藏歌单',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, isPrivate: true }
        }))
      });
    }
    return {
      id: 'kw_mine_authed',
      title: '酷我音乐 · 我的',
      subtitle: (cred.nickname || '已登录') + (cred.vipLabel ? ' · ' + cred.vipLabel : ''),
      headerActions: [{ id: 'openAccountPanel', label: '账号管理', iconName: 'account' }],
      blocks
    };
  }
  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const kw_KIDS_PAGE_SIZE = 20;
  const kw_KIDS_SPECS = {
    hot: { type: 'playlist', query: '儿歌' },
    new: { type: 'playlist', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌' }
  };

  const KW_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
  async function kw_kidsTrend(page, items) {
    try {
      if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
      const now = Date.now();
      const key = 'kw_kids_trend_' + page;
      let prev = null;
      try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
      if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= KW_KIDS_TREND_INTERVAL_MS) {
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

  async function kw_kidsFetch(mode, page) {
    const spec = kw_KIDS_SPECS[mode] || kw_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: kw_KIDS_PAGE_SIZE }).catch(() => ({}));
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
    if (out.list && out.list.length && out.rawTracks && out.rawTracks.length) await kw_kidsTrend(page, out.list);
    cachedKids[cacheKey] = out;
    return out;
  }

  function kw_buildKidsPage(mode, page, data) {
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
      id: 'kw_kids_sort_chips',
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
          id: 'kw_kids_songs',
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
          id: 'kw_kids_grid',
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
      blocks.push({ id: 'kw_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'kw_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'kw_kids_' + kidsState.mode + '_' + kidsState.page,
      title: '酷我音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }

  function buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) {
    squareState = {
      sortId: String(sortId || 'hot'),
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

    const blocks = [
      buildModeChips('square'),
      {
        id: 'kw_sort_chips',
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
        id: 'kw_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'kw_square_grid',
        type: 'dial_grid',
        title: (squareState.tagName || '全部') + ' · 歌单广场（第 ' + squareState.page + ' 页）',
        columns: 3,
        items: list.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author ? pl.author + (pl.total ? ' · ' + pl.total + '首' : '') : (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl },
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
      blocks.push({ id: 'kw_pager', type: 'chips_bar', chips: pagerChips });
    } else {
      blocks.push({
        id: 'kw_square_empty',
        type: 'empty_state',
        title: '歌单广场加载失败',
        subtitle: '请稍后重试'
      });
    }

    return {
      id: 'kw_square_' + squareState.sortId + '_' + (squareState.tagId || 'all') + '_' + squareState.page,
      title: '酷我音乐 · 歌单广场',
      subtitle: (squareState.tagName || '全部歌单') + ' · ' + (squareState.sortId === 'new' ? '最新' : '最热'),
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'kw_cat_' + g.name,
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
      id: 'kw_tags_page',
      title: '酷我音乐 · 全部歌单分类',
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
        id: 'kw_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || '酷我歌单',
            subtitle: info.desc || metaParts.join(' · '),
            coverUrl: info.coverUrl,
            actionId: tracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, page, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : '酷我歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'kw_pl_tracks',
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
            id: 'kw_pl_empty',
            type: 'empty_state',
            title: '歌单加载失败',
            subtitle: '请稍后重试'
          }
    ];

    const pager = buildTrackPagerBlock('kw_pl_pager', 'openPlaylist', { playlistId: info.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'kw_pl_' + info.id + '_p' + page,
      title: info.name || '歌单详情',
      subtitle: metaParts.join(' · '),
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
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

  function buildBoardPage(bangId, detail) {
    const active = BOARDS.find(b => b.id === String(bangId)) || BOARDS[0];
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
        id: 'kw_chips',
        type: 'chips_bar',
        chips: BOARDS.map(b => ({
          id: b.id,
          label: b.name,
          selected: b.id === active.id,
          actionId: 'selectBoard',
          payload: { bangId: b.id, page: 1 }
        }))
      },
      tracks.length
        ? {
            id: 'kw_ranked',
            type: 'ranked_list',
            title: listTitle,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { bangId: active.id, page, index: i },
              presentation: {
                rank: startOffset + i + 1,
                badges: t.quality ? [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }] : []
              }
            }))
          }
        : {
            id: 'kw_empty',
            type: 'empty_state',
            title: '榜单加载失败',
            subtitle: '请稍后重试'
          }
    ];

    const pager = buildTrackPagerBlock('kw_board_pager', 'selectBoard', { bangId: active.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'kw_board_' + active.id + '_p' + page,
      title: '酷我音乐 · ' + active.name,
      subtitle: '共 ' + BOARDS.length + ' 个官方榜单' + (total ? ' · 本榜共 ' + total + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { bangId: active.id, page, index: 0 }
          }]
        : [],
      blocks
    };
  }

  function formatSecToLrcTag(sec) {
    const num = Number(sec) || 0;
    const m = Math.floor(num / 60).toString().padStart(2, '0');
    const s = Math.floor(num % 60).toString().padStart(2, '0');
    const ms = Math.floor((num % 1) * 100).toString().padStart(2, '0');
    return '[' + m + ':' + s + '.' + ms + ']';
  }

  const cachedKwAlbumDetail = {};
  const cachedKwArtistSongs = {};

  function parseLooseKuwoJson(resp) {
    if (resp && resp.body && typeof resp.body === 'object') return resp.body;
    const raw = String((resp && (resp.bodyText || resp.body)) || '').trim();
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch (_) {
      try {
        return JSON.parse(raw.replace(/'/g, '"'));
      } catch (_) {
        return {};
      }
    }
  }

  function buildKwTrackCollectionPage(id, title, subtitle, tracks, playActionId, playPayloadBase) {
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
              payload: Object.assign({}, playPayloadBase || {}, { index: 0 })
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
                actionId: playActionId,
                payload: Object.assign({}, playPayloadBase || {}, { index: i }),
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

  async function fetchKwAlbumDetail(albumId, fallbackMeta) {
    const idStr = String(albumId || '').trim();
    if (!idStr) return { name: '专辑详情', artist: '', tracks: [] };
    if (cachedKwAlbumDetail[idStr] && cachedKwAlbumDetail[idStr].tracks.length) {
      return cachedKwAlbumDetail[idStr];
    }
    const resp = await host.net.request({
      url: 'https://search.kuwo.cn/r.s?pn=0&rn=200&stype=albuminfo&albumid=' + encodeURIComponent(idStr) + '&show_copyright_off=0&encoding=utf8&vipver=MUSIC_9.1.0',
      method: 'GET'
    });
    const body = parseLooseKuwoJson(resp);
    const list = Array.isArray(body.musiclist) ? body.musiclist : [];
    const albumName = decodeHtml(body.name || (fallbackMeta && fallbackMeta.name) || '专辑详情');
    const albumCover = normalizeCover(body.img || body.hts_img || (fallbackMeta && fallbackMeta.coverUrl));
    const tracks = list.map(item => mapSong({
      MUSICRID: 'MUSIC_' + String(item.id || ''),
      NAME: item.name,
      ARTIST: item.artist,
      ALBUM: albumName,
      ALBUMID: idStr,
      DURATION: item.duration || 0,
      hts_MVPIC: item.pic || albumCover,
      MINFO: ''
    }));
    const detail = {
      name: albumName,
      artist: decodeHtml(body.artist || (fallbackMeta && fallbackMeta.artist) || '酷我专辑'),
      coverUrl: albumCover,
      tracks
    };
    if (tracks.length) cachedKwAlbumDetail[idStr] = detail;
    return detail;
  }

  async function fetchKwArtistSongs(artistId, artistName) {
    const key = String(artistId || artistName || '').trim();
    if (!key) return [];
    if (cachedKwArtistSongs[key] && cachedKwArtistSongs[key].length) {
      return cachedKwArtistSongs[key];
    }
    let list = [];
    if (artistId) {
      try {
        const resp = await host.net.request({
          url: 'https://search.kuwo.cn/r.s?stype=artist2music&artistid=' + encodeURIComponent(String(artistId)) + '&pn=0&rn=50&encoding=utf8&rformat=json',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        if (Array.isArray(body.musiclist) && body.musiclist.length) {
          list = body.musiclist.map(item => mapSong({
            MUSICRID: 'MUSIC_' + String(item.musicrid || item.id || '').replace(/^MUSIC_/, ''),
            NAME: item.name,
            ARTIST: item.artist || artistName,
            ALBUM: item.album || '',
            ALBUMID: item.albumid || '',
            DURATION: item.duration || 0,
            hts_MVPIC: item.pic || ''
          }));
        }
      } catch (_) {}
    }
    if (!list.length && artistName) {
      const resp = await host.net.request({
        url: 'https://search.kuwo.cn/r.s?client=kt&all=' + encodeURIComponent(String(artistName)) + '&pn=0&rn=30&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1',
        method: 'GET'
      });
      const body = parseLooseKuwoJson(resp);
      list = (Array.isArray(body.abslist) ? body.abslist : []).map(mapSong);
    }
    if (list.length) cachedKwArtistSongs[key] = list;
    return list;
  }

  const KW_PLAY_LOG_URL = 'https://log.kuwo.cn/music.yl';
  const KW_PLAY_LOG_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  let lastKwScrobbleAuthCheckAt = 0;

  async function checkKwCookieExpiryForScrobble(cred) {
    if (!cred) return { expired: false };
    if (cred.status === 'expired') {
      return { expired: true, message: '酷我音乐 Cookie 已失效，请重新登录' };
    }
    const now = Date.now();
    const lastVerifiedMs = Number(cred.lastVerifiedAt || 0) * 1000;
    const stale = now - lastKwScrobbleAuthCheckAt > 30 * 60 * 1000 &&
      (lastVerifiedMs === 0 || now - lastVerifiedMs > 30 * 60 * 1000);
    if (!stale) return { expired: false };
    lastKwScrobbleAuthCheckAt = now;
    try {
      const health = await accountApi.checkHealth();
      if (health && (health.outcome === 'needsLogin' || (health.summary && health.summary.status === 'expired'))) {
        return { expired: true, message: '酷我音乐 Cookie / 登录态已失效，请重新登录' };
      }
    } catch (_) {}
    return { expired: false };
  }

  globalThis.sollinPlugin = {
    account: accountApi,

    async onScrobble(args) {
      if (!args || !args.track) return null;
      const event = args.event ? String(args.event).toLowerCase() : '';
      if (event === 'start' || event === 'progress') {
        return { ok: true, skipped: true };
      }
      const playedMs = Math.max(0, Number(args.playedMs || 0));
      const reason = String(args.reason || '').toLowerCase();
      if (event === 'end' && (playedMs <= 0 || (reason === 'pause' && playedMs < 5000))) {
        return { ok: true, skipped: true };
      }

      const extra = args.track.pluginExtra || {};
      const rid = String(extra.rid || extra.songmid || args.track.id || '').replace(/^kw:/i, '').trim();
      if (!rid) return { ok: true, skipped: true };

      const cred = await loadAccountCred();
      const expiry = await checkKwCookieExpiryForScrobble(cred);
      if (expiry.expired) {
        return { ok: false, cookieExpired: true, message: expiry.message };
      }

      const durSec = Math.max(0, Math.floor(Number(args.durationMs || args.track.durationMs || 0) / 1000));
      const playedSec = Math.max(0, Math.floor((playedMs || Number(args.durationMs || args.track.durationMs || 0)) / 1000));
      const fields = [
        ['SRC', 'web_2.0'],
        ['ACT', 'PLAY_MUSIC'],
        ['T', '0'],
        ['PROD', 'web'],
        ['PLAT', 'WIN32'],
        ['VER', '2.0'],
        ['FROM', 'www'],
        ['UI', (cred && cred.userid) ? String(cred.userid) : ''],
        ['U', (cred && cred.sid) ? String(cred.sid) : ''],
        ['DUR', String(durSec)],
        ['PT', String(playedSec)],
        ['FMT', 'mp3'],
        ['BR', ''],
        ['PSRC', 'web->歌曲播放->(' + rid + ')'],
        ['LSRC', ''],
        ['OSV', ''],
        ['NE', '2'],
        ['PTYPE', '1'],
        ['RID', rid]
      ];
      const text = '2<' + fields.map(pair => pair[0] + ':' + pair[1]).join('|') + '>';
      const encoded = host.utils.buffer.bufToString(host.utils.buffer.from(text, 'utf8'), 'base64');
      try {
        const resp = await host.net.request({
          url: KW_PLAY_LOG_URL,
          method: 'POST',
          timeoutMs: 10000,
          headers: {
            'Content-Type': 'text/plain;charset=UTF-8',
            'User-Agent': KW_PLAY_LOG_UA
          },
          body: encoded
        });
        return { ok: resp.statusCode >= 200 && resp.statusCode < 400 };
      } catch (_) {
        return { ok: false };
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'playlist' || searchType === 'songlist') {
        const resp = await host.net.request({
          url: 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&rformat=json&encoding=utf8&ver=mbox&vipver=MUSIC_8.7.7.0_BCS37&plat=pc&devid=28156413&ft=playlist&pay=0&needliveshow=0',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.abslist) ? body.abslist : [];
        const playlists = raw.map(item => {
          const id = String(item.playlistid || '');
          const name = decodeHtml(item.name || '未知歌单');
          const coverUrl = normalizeCover(item.pic || '');
          return {
            id,
            sourceId: 'kw',
            name,
            author: decodeHtml(item.nickname || ''),
            coverUrl,
            playCount: item.playcnt ? formatPlayCount(item.playcnt) : null,
            trackCount: Number(item.songnum || 0) || null,
            description: item.intro ? decodeHtml(item.intro) : null,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: id, name, coverUrl }
          };
        }).filter(p => p.id);
        const total = Number(body.TOTAL || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'album') {
        const resp = await host.net.request({
          url: 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&rformat=json&encoding=utf8&ft=album&cluster=0&strategy=2012&vipver=1',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.albumlist) ? body.albumlist : (Array.isArray(body.abslist) ? body.abslist : []);
        const albums = raw.map(item => {
          const id = String(item.albumid || item.ALBUMID || '');
          const name = decodeHtml(item.name || item.ALBUM || '未知专辑');
          const rawPic = item.pic || item.hts_pic || '';
          const coverUrl = normalizeCover(
            rawPic && !/^https?:/.test(rawPic)
              ? ('https://img4.kuwo.cn/star/albumcover/' + rawPic.replace(/^\/+/, ''))
              : rawPic
          );
          const artist = decodeHtml(item.artist || item.ARTIST || '');
          return {
            id,
            sourceId: 'kw',
            name,
            artist,
            coverUrl,
            publishTime: item.pub || item.releaseDate || null,
            actionId: 'openAlbum',
            actionPayload: { albumId: id, name, artist, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(body.TOTAL || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : albums.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'artist' || searchType === 'singer') {
        const resp = await host.net.request({
          url: 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&rformat=json&encoding=utf8&ft=artist&cluster=0&strategy=2012&vipver=1',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.abslist) ? body.abslist : (Array.isArray(body.artistlist) ? body.artistlist : []);
        const artists = raw.map(item => {
          const id = String(item.ARTISTID || item.artistid || item.id || '');
          const name = decodeHtml(item.ARTIST || item.name || '未知歌手');
          const rawPic = item.hts_PICPATH || item.PICPATH || item.pic || '';
          const coverUrl = normalizeCover(
            rawPic && !/^https?:/.test(rawPic)
              ? ('https://img4.kuwo.cn/star/starheads/' + rawPic.replace(/^\/+/, ''))
              : rawPic
          );
          return {
            id,
            sourceId: 'kw',
            name,
            coverUrl,
            songCount: Number(item.SONGNUM || item.musicNum || 0) || null,
            albumCount: Number(item.ALBUMNUM || item.albumNum || 0) || null,
            actionId: 'openArtist',
            actionPayload: { artistId: id, name, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(body.TOTAL || 0) || null;
        const hasMore = total ? (page * limit < total && artists.length > 0) : artists.length >= limit;
        return { artists, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        return { mvs: [], total: 0, hasMore: false };
      }

      const resp = await host.net.request({
        url: 'https://search.kuwo.cn/r.s?client=kt&all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1',
        method: 'GET'
      });
      const body = parseLooseKuwoJson(resp);
      const list = body.abslist || [];
      const totalCount = Number(body.TOTAL || 0) || null;
      const hasMore = totalCount ? (page * limit < totalCount && list.length > 0) : list.length >= limit;
      return { tracks: list.map(mapSong), total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const resp = await host.net.request({
          url: 'https://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
          method: 'GET',
          headers: { 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)' }
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.tagvalue) ? body.tagvalue : [];
        const words = raw.map(item => ({
          keyword: decodeHtml((item && item.key) || '').trim()
        })).filter(w => w.keyword);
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
          url: 'https://tips.kuwo.cn/t.s?corp=kuwo&newver=3&p2p=1&notrace=0&c=mbox&w=' +
            encodeURIComponent(q) + '&encoding=utf8&rformat=json',
          method: 'GET',
          headers: { Referer: 'https://www.kuwo.cn/' }
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.WORDITEMS) ? body.WORDITEMS : [];
        const tips = raw.map(item => decodeHtml((item && item.RELWORD) || '').trim()).filter(Boolean);
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sections = [];
      try {
        const sq = await fetchSongListSquare('hot', '', 1);
        if (sq.list && sq.list.length) {
          sections.push({
            id: 'kw.songlist',
            type: 'horizontal_shelf',
            title: '酷我 · 歌单精选',
            items: sq.list.slice(0, 10).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl },
              presentation: { badges: [{ text: 'KW 歌单' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const tracks = await fetchBoardPreview('16', 10);
        if (tracks.length) {
          sections.push({
            id: 'kw.toplist',
            type: 'horizontal_shelf',
            title: '酷我 · 热歌推荐',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { bangId: '16', page: 1, index: i },
              presentation: { badges: [{ text: 'KW' }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      if (args && args.filterChipId && BOARDS.some(b => b.id === String(args.filterChipId))) {
        const bangId = String(args.filterChipId);
        try {
          const detail = await fetchBoardPage(bangId, 1);
          return buildBoardPage(bangId, detail);
        } catch (_) {
          return buildBoardPage(bangId, { tracks: [], total: 0, page: 1, totalPages: 1 });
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
      const rid = (track && track.pluginExtra && track.pluginExtra.songmid) || String((track && track.id) || '').replace(/^kw:/, '');
      if (!rid) return null;

      function parseKuwoLrcList(body) {
        const lrclist = (body && body.data && body.data.lrclist) || [];
        if (!Array.isArray(lrclist) || !lrclist.length) return '';
        return lrclist
          .map(row => formatSecToLrcTag(row.time) + decodeHtml(row.lineLyric))
          .join('\n');
      }

      // Primary: Bodian/Kuwo mlyric endpoint for word-timed lrcx lyrics
      try {
        const qPlain = 'type=lyric&req=2&lrcx=1&rid=' + encodeURIComponent(rid) + '&songname=&artist=&corp=kuwo&fromchannel=bodian';
        const qB64 = host.utils.buffer.bufToString(host.utils.buffer.from(qPlain, 'utf8'), 'base64');
        const resp = await host.net.request({
          url: 'https://mlyric.kuwo.cn/mobi.s?f=bodian&q=' + encodeURIComponent(qB64),
          method: 'GET',
          headers: { 'User-Agent': APP_UA }
        });
        const contentB64 = resp && resp.body && resp.body.data && resp.body.data.content;
        if (contentB64 && typeof contentB64 === 'string') {
          const decoded = host.utils.buffer.bufToString(host.utils.buffer.from(contentB64, 'base64'), 'utf8').trim();
          if (decoded && decoded.indexOf('[') !== -1) {
            const cleanedLrc = decoded.replace(/<\d+,\d+>/g, '');
            return { lyric: cleanedLrc, lxlyric: decoded !== cleanedLrc ? decoded : undefined };
          }
        }
      } catch (_) {}

      try {
        const resp = await host.net.request({
          url: 'https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + encodeURIComponent(rid) + '&t=' + Date.now(),
          method: 'GET',
          headers: { Referer: 'https://m.kuwo.cn/' }
        });
        const lyric = parseKuwoLrcList(resp.body);
        if (lyric) return { lyric };
      } catch (_) {}

      try {
        const resp = await host.net.request({
          url: 'https://kuwo.cn/openapi/v1/www/lyric/getlyric?musicId=' + encodeURIComponent(rid) + '&httpsStatus=1&plat=web_www&from=',
          method: 'GET',
          headers: { Referer: 'https://www.kuwo.cn/' }
        });
        const lyric = parseKuwoLrcList(resp.body);
        if (lyric) return { lyric };
      } catch (_) {}

      return null;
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
        const map = Object.assign({}, parseCookieMap(payload.cookie || ''), payload.cookies && typeof payload.cookies === 'object' ? payload.cookies : {});
        const userid = String(map.userid || map.kw_id || map.uid || '').trim();
        const sid = String(map.sid || map.websid || '').trim();
        if (!userid || !sid) {
          return { toast: '未检测到有效酷我登录 Cookie（需要 userid 与 sid），请确认已完成登录' };
        }
        const saved = await hydrateAndSaveKuwoAccount({
          userid,
          sid,
          websid: map.websid || sid,
          kwToken: map.kw_token || ''
        }, '酷我网页/短信登录');
        return { accountChanged: true, refreshView: true, toast: '酷我音乐登录成功：' + (saved.nickname || maskId(userid)) };
      }
      if (actionId === 'completeCookieLogin') {
        const map = parseCookieMap(payload.cookie || '');
        const userid = String(map.userid || map.uid || map.kw_id || '').trim();
        const sid = String(map.sid || map.websid || '').trim();
        if (!userid || !sid) {
          return { toast: 'Cookie 中缺少 userid 或 sid，请检查后重试' };
        }
        const saved = await hydrateAndSaveKuwoAccount({
          userid,
          sid,
          websid: map.websid || sid,
          kwToken: map.kw_token || ''
        }, '手动 Cookie');
        return { accountChanged: true, refreshView: true, toast: '酷我 Cookie 已保存：' + (saved.nickname || maskId(userid)) };
      }
      if (actionId === 'openMine') {
        return { page: await buildMinePage() };
      }
      if (actionId === 'openDaily') {
        const tracks = await buildKuwoDailyRecommendations();
        cachedKwCollections.daily = tracks;
        return {
          page: buildKwTrackCollectionPage(
            'kw_daily_rec',
            '酷我 · 每日推荐',
            '基于热门榜单每日精选 · 共 ' + tracks.length + ' 首',
            tracks,
            'playCachedKwCollection',
            { key: 'daily' }
          )
        };
      }
      if (actionId === 'openCloudDisk') {
        const cred = await loadAccountCred();
        if (!cred) return { toast: '请先登录酷我音乐账号', openAccountPanel: true };
        const cloud = await fetchKuwoCloudDisk(cred, 1);
        cachedKwCollections.cloud = cloud.tracks;
        const quotaText = cloud.totalBytes > 0
          ? ('已用 ' + formatBytes(cloud.usedBytes) + ' / ' + formatBytes(cloud.totalBytes))
          : ('共 ' + cloud.tracks.length + ' 首云盘歌曲');
        return {
          page: buildKwTrackCollectionPage(
            'kw_cloud_disk',
            '酷我云盘',
            quotaText,
            cloud.tracks,
            'playCachedKwCollection',
            { key: 'cloud' }
          )
        };
      }
      if (actionId === 'playCachedKwCollection') {
        const list = cachedKwCollections[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await kw_kidsFetch(mode, page);
        return { page: kw_buildKidsPage(mode, page, data) };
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
      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        const detail = await fetchKwAlbumDetail(albumId, payload);
        return {
          page: buildKwTrackCollectionPage(
            'kw_album_' + albumId,
            detail.name,
            detail.artist || '酷我专辑',
            detail.tracks,
            'playAlbumTrack',
            { albumId }
          )
        };
      }
      if (actionId === 'playAlbumTrack') {
        const detail = await fetchKwAlbumDetail(String(payload.albumId || ''));
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || payload.id || '');
        const artistName = String(payload.name || '歌手热门歌曲');
        const tracks = await fetchKwArtistSongs(artistId, artistName);
        return {
          page: buildKwTrackCollectionPage(
            'kw_artist_' + (artistId || artistName),
            artistName,
            '酷我热门单曲 · 共 ' + tracks.length + ' 首',
            tracks,
            'playArtistTrack',
            { artistId, name: artistName }
          )
        };
      }
      if (actionId === 'playArtistTrack') {
        const tracks = await fetchKwArtistSongs(String(payload.artistId || ''), String(payload.name || ''));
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
        const bangId = String(payload.bangId || '16');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(bangId, page);
        return { page: buildBoardPage(bangId, detail) };
      }
      if (actionId === 'playBoardTrack') {
        const bangId = String(payload.bangId || '16');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(bangId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? '酷我音乐接口连通正常：已返回「' + res.tracks[0].title + '」'
          : '酷我音乐搜索未返回结果'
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
  "id": "kw.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "kw_brand_item",
      "title": "酷我音乐 · 好音质",
      "subtitle": "精选歌单 · 热歌榜 · 分类浏览",
      "actionId": "openSquare",
      "payload": {
        "sortId": "hot",
        "tagId": "",
        "page": 1
      },
      "presentation": {
        "badges": [
          {
            "text": "酷我音乐"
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
