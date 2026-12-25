(function () {
  const SOURCE_ID = 'sd';
  const PREFIX = '/api/luna/v1/platform';
  const CLIENT_KEY = 'aw4bbxfujo741d09';
  const USER_AGENT = 'LunaOpenSDK/1.0.10';
  const QR_SIGNATURE = 'cf9024ea72d9c71813238b13ea107a3d';
  const QR_SCOPE =
    'user_info,luna.openapi.platform.interaction,luna.openapi.platform.me_tab,luna.commerce.openapi_platform.vip_info';

  const KV_DEVICE_ID = 'sd_device_id_v1';
  const SECRET_SESSION = 'sd_account_session_v1';
  const AUTH_ERROR_CODES = new Set([28001003, 28001007, 28001008, 10007]);
  const MEDIA_HOSTS = [
    '365yg.com',
    'douyinvod.com',
    'douyinscdn.com',
    'bytefcdn.com',
    'bytecdn.cn',
    'byteicdn.com',
    'ibytedtos.com',
    'pstatp.com',
    'snssdk.com',
    'bytedance.com',
    'bytetos.com',
    'volcvideo.com',
    'volccdn.com',
    'volces.com',
    'volcengineapi.com',
    'douyin.com',
    'qishui.com',
    'zijieapi.com',
    'zjcdn.com'
  ];

  let clientTokenCache = null;
  let clientTokenInFlight = null;
  let feedRequests = 0;
  let activeFeedKey = null;
  const feedStates = Object.create(null);
  const cachedKids = Object.create(null);
  let kidsState = { mode: 'hot', page: 1 };
  // SD-FEED-PERF: feed 网络响应会话内短缓存 + 并发单飞。
  // 只缓存 map 后的 tracks 数据，不缓存展示层；getHomeSections/invokeAction
  // 的副作用（lastFeedTracks、feedStates 推进）全部照常执行，播放队列不受影响。
  const FEED_RESP_TTL = 5 * 60 * 1000;
  // SD-SWR: KV 层新鲜期 15min；过期后不再设兜底上限——任何 age 的缓存都先秒回、
  // 后台静默刷新（单飞）。只有「史上第一次成功加载前」才走前台网络。
  const FEED_KV_FRESH = 15 * 60 * 1000;
  const feedRespCache = Object.create(null);
  const feedInFlight = Object.create(null);
  const feedInFlightAt = Object.create(null);
  // SD-FEED-PREFETCH: 漫游无限续播会话与预取（sid -> {sceneId, ids, prefetch, inFlight}）。
  const feedQueueSessions = Object.create(null);
  let activeFeedSid = null;
  const FEED_QUEUE_KV = 'feed_queue_active';
  const FEED_PREFETCH_KV_PREFIX = 'feed_prefetch|';
  const FEED_QUEUE_TTL = 10 * 60 * 1000;
  const qrSessions = Object.create(null);
  const playlistOwners = Object.create(null);
  const cache = {
    feedModes: null,
    homeFeed: null,
    browsePlaylists: null,
    playlists: Object.create(null)
  };

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function createDeviceId() {
    // 19-digit decimal string in [1000000000000000000, 9999999999999999999]
    const bytes = host.utils.crypto.randomBytes(10);
    let out = String(1 + (bytes[0] % 9));
    for (let i = 1; i < 19; i++) {
      const b = bytes[i % bytes.length];
      out += String((b + i * 7) % 10);
    }
    return out;
  }

  // SD-DEVICE-ID: 宿主 kvGet 可能返回 Promise（异步），原实现 String(Promise) 永远
  // 匹配不上 19 位数字 → 每次调用都随机生成新设备号：client token 去重失效（每次进
  // 界面重复请求令牌）、设备号跨请求不稳定。改为实例内 memo + 持久化种子。
  // SD-DEVICE-STABLE: 异步宿主下必须在发网络请求前等种子落定（ensureDeviceId），
  // 否则「实例重建 → 同步读失败 → 新随机号」每次进界面都换设备号：token KV 永远
  // 不命中（多一次令牌请求）、服务端把每次进入当新设备，慢且易触发风控/挂起。
  let deviceIdMemo = null;
  let deviceIdPersisted = false;
  let deviceIdPersistPromise = null;
  function persistDeviceId(id) {
    if (!id) return;
    deviceIdPersisted = true;
    try {
      deviceIdPersistPromise = Promise.resolve(host.storage.kvSet(KV_DEVICE_ID, id)).catch(() => {});
    } catch (_) {}
    kvSetJson('device_id', id, 365 * 24 * 60 * 60 * 1000);
  }
  function getDeviceId() {
    if (deviceIdMemo) return deviceIdMemo;
    // 种子（deviceIdSeed）负责异步恢复 KV 中的旧设备号；此处只提供临时号，
    // 避免在异步宿主上同步裸读 KV 拿到 Promise。
    deviceIdMemo = createDeviceId();
    // 种子未落定前不落盘：异步宿主此时可能读不到 KV，落盘会覆盖已有旧设备号。
    return deviceIdMemo;
  }
  // 异步种子：跨实例恢复同一设备号；首次（无旧号）才把临时生成的号持久化。
  const deviceIdSeed = Promise.resolve()
    .then(() => kvGetJson('device_id'))
    .then((v) => {
      if (typeof v === 'string' && /^\d{19}$/.test(v)) {
        deviceIdMemo = v;
        deviceIdPersisted = true;
      }
    })
    .catch(() => {})
    .then(() => {
      if (!deviceIdPersisted && deviceIdMemo) persistDeviceId(deviceIdMemo);
    });
  async function ensureDeviceId() {
    if (!deviceIdPersisted) {
      try { await raceTimeout(deviceIdSeed, 900, null); } catch (_) {}
    }
    const id = getDeviceId();
    // 种子完成时若还没有临时号（首次启动的时序），在此兜底落盘，保证下次重建实例可恢复。
    if (!deviceIdPersisted && id) persistDeviceId(id);
    // SD-PERSIST-AWAIT: 等持久化完成（≤400ms），避免宿主回调返回后销毁 VM 丢掉写入。
    if (deviceIdPersistPromise) {
      try { await raceTimeout(deviceIdPersistPromise, 400, null); } catch (_) {}
    }
    return id;
  }

  // 宿主 KV 为异步：模块加载即预读种子，sync 读取走 memo。
  let sdRenewMemo = null;
  const sdRenewSeed = Promise.resolve()
    .then(() => host.storage.kvGet('renewBeforeHours'))
    .then((raw) => {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 1) sdRenewMemo = Math.min(24, Math.max(1, Math.round(n)));
    })
    .catch(() => {});

  function getRenewBeforeHours() {
    if (sdRenewMemo !== null) return sdRenewMemo;
    return 2;
  }

  function buildQuery(params) {
    const parts = [];
    const keys = Object.keys(params || {});
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = params[k];
      if (v === undefined || v === null) continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.join('&');
  }

  function buildCommonParams(deviceId) {
    const dev = deviceId || getDeviceId();
    return {
      aid: '765213',
      app_id: '765213',
      app_name: 'byte_autoservice_lite',
      version_code: '100010',
      version_name: '1.0.10',
      channel: 'bydSong',
      sdk_aid: '753999',
      caller_name: 'luna_open_sdk',
      sdk_version_code: '100000100',
      sdk_version_name: '0.0.1',
      sdk_channel: 'Test',
      vehicle_type: 'BYD',
      device_brand: 'BYD',
      device_type: 'BYD',
      device_platform: 'android',
      resolution: '1920x1080',
      os_version: '13',
      ac: 'wifi',
      device_id: dev,
      did: dev,
      iid: dev,
      vehicle_id: 'qishui-' + dev,
      _timestamp: String(nowSec()),
      _nonce: String(Math.floor(Math.random() * 65536))
    };
  }

  function buildApiUrl(hostName, path, extras, deviceId) {
    const merged = Object.assign(buildCommonParams(deviceId), extras || {});
    return 'https://' + hostName + path + '?' + buildQuery(merged);
  }

  function repairQishuiImageUrl(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!/^https:\/\/[^/\s]+/i.test(trimmed)) return null;
    const hostMatch = /^https:\/\/([^/:]+)/i.exec(trimmed);
    const h = hostMatch ? hostMatch[1].toLowerCase() : '';
    if (h === 'douyinpic.com' || h.endsWith('.douyinpic.com')) {
      return trimmed.replace(
        /~(tplv-[a-zA-Z0-9]+)\.(image|jpe?g|png|webp)(?=\?|$)/,
        '~$1-obj.$2'
      );
    }
    return trimmed;
  }

  function qishuiImage(val) {
    if (typeof val === 'string') return repairQishuiImageUrl(val);
    if (!val || typeof val !== 'object') return null;
    const urls = val.urls || val.url_list;
    const uriObj = val.uri ? String(val.uri) : '';
    if (Array.isArray(urls)) {
      for (let i = 0; i < urls.length; i++) {
        const base = repairQishuiImageUrl(urls[i]);
        if (!base) continue;
        if (!uriObj || val.need_complete_url === true) return base;
        const prefix = val.template_prefix ? String(val.template_prefix) : '';
        const template = prefix.endsWith('-obj') ? prefix : prefix + '-obj';
        return base + uriObj + (prefix ? '~' + template + '.image' : '');
      }
    }
    return repairQishuiImageUrl(val.url);
  }

  function isAllowedMediaUrl(raw) {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (!/^https:\/\//i.test(trimmed)) return false;
    const m = /^https:\/\/([^/?#:]+)(?::(\d+))?/i.exec(trimmed);
    if (!m) return false;
    if (m[2] && m[2] !== '443') return false;
    const hostname = m[1].toLowerCase();
    for (let i = 0; i < MEDIA_HOSTS.length; i++) {
      const allowed = MEDIA_HOSTS[i];
      if (hostname === allowed || hostname.endsWith('.' + allowed)) {
        return true;
      }
    }
    return false;
  }

  function encodeBase64Utf8(str) {
    return host.utils.buffer.bufToString(host.utils.buffer.from(String(str), 'utf8'), 'base64');
  }

  function decodeBase64Utf8(b64) {
    return host.utils.buffer.bufToString(host.utils.buffer.from(String(b64), 'base64'), 'utf8');
  }

  function guardHeaders(cred, path) {
    if (!cred || !cred.ticket || !cred.guardKey || !cred.guardCert || !cred.guardTsSign) {
      throw new Error('汽水登录凭证无效');
    }
    const timestamp = nowSec();
    const content = 'ticket=' + cred.ticket + '&path=' + PREFIX + path + '&timestamp=' + timestamp;
    const sigBytes = host.utils.crypto.ecP256SignDer(cred.guardKey, content);
    const reqSign = host.utils.buffer.bufToString(sigBytes, 'base64');
    const clientData = encodeBase64Utf8(
      JSON.stringify({
        ts_sign: cred.guardTsSign,
        req_content: 'ticket,path,timestamp',
        req_sign: reqSign,
        timestamp
      })
    );
    return {
      'access-token': String(cred.ticket),
      'bd-ticket-guard-version': '1',
      'bd-ticket-guard-client-cert': String(cred.guardCert),
      'bd-ticket-guard-client-data': clientData
    };
  }

  async function qishuiHttp(url, opts) {
    const options = opts || {};
    const method = options.body !== undefined ? 'POST' : 'GET';
    const headers = Object.assign({ 'User-Agent': USER_AGENT }, options.headers || {});
    let bodyStr;
    if (options.body !== undefined) {
      if (options.form) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        bodyStr = buildQuery(options.body);
      } else {
        headers['Content-Type'] = 'application/json';
        bodyStr = JSON.stringify(options.body);
      }
    }
    const resp = await raceReject(
      Promise.resolve().then(() => host.net.request({
        url,
        method,
        headers,
        body: bodyStr,
        followRedirects: false,
        timeoutMs: 10000
      })),
      10000,
      '汽水请求超时'
    );
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      const e = new Error('汽水请求失败（HTTP ' + resp.statusCode + '）');
      e.httpStatus = resp.statusCode;
      throw e;
    }
    let data = resp.body;
    if (!data || typeof data !== 'object') {
      try {
        data = JSON.parse(resp.bodyText || '{}');
      } catch (_) {
        throw new Error('汽水返回数据格式异常');
      }
    }
    const codeRaw =
      data.err_no !== undefined
        ? data.err_no
        : data.data && data.data.error_code !== undefined
          ? data.data.error_code
          : 0;
    const code = Number(codeRaw);
    if (!Number.isFinite(code) || code !== 0) {
      const authRequired = AUTH_ERROR_CODES.has(code);
      const err = new Error(
        authRequired
          ? '汽水授权已失效，请重新扫码登录'
          : '汽水暂时无法完成请求（' + code + '）'
      );
      err.code = code;
      err.authRequired = authRequired;
      throw err;
    }
    return { data, headers: resp.headers || {} };
  }

  // SD-KV-CACHE: 冷启动开销跨实例持久化。宿主每次进界面重建插件实例，内存缓存
  // （feedRespCache/cache.*）全部失效，每次都走完整网络链（实测 token×2+feed/mode+
  // song-tab 326KB ≈ 1.2s+）。把首屏数据按 TTL 写入宿主 storage，重进界面先读缓存，
  // 过期或出错再走网络；翻页/续播不受影响。
  // SD-KV-CHUNK: 宿主 storage 对单个值大小/写入时长可能有限制（快照、模式列表这类
  // 20KB+ 的 JSON 会写失败或超时，且错误被静默吞掉 → 重建实例后永远读不到缓存）。
  // SD-VER-STAMP: 界面可见版本标识，用于真机确认升级是否真正安装成功。
  const SD_VERSION = '1.4.19';
  // 大值自动拆成 ≤1.6KB 的分片键（sd_kv_<key>.c0..N-1），主键只存清单；读取时并行拼回。
  // 小值（device_id/token/pref_mode 等）仍单键直写，旧缓存格式完全兼容。
  const KV_CHUNK_SIZE = 1600;
  const KV_GET_TIMEOUT = 1500;
  const KV_SET_TIMEOUT = 1000;
  async function kvGetJsonRaw(key) {
    try {
      const fullKey = 'sd_kv_' + key;
      const v = await raceReject(
        Promise.resolve().then(() => host.storage.kvGet(fullKey)),
        KV_GET_TIMEOUT,
        'storage kvGet timeout'
      );
      if (!v || typeof v !== 'string') return null;
      let o = JSON.parse(v);
      if (o && typeof o === 'object' && o.__kvChunks) {
        const n = Math.max(0, Math.floor(Number(o.__kvChunks) || 0));
        if (!n) return null;
        const reads = [];
        for (let i = 0; i < n; i++) {
          (function (idx) {
            reads.push(Promise.resolve().then(function () {
              return host.storage.kvGet(fullKey + '.c' + idx);
            }));
          })(i);
        }
        const joined = await raceReject(
          Promise.all(reads).then(function (parts) {
            return (parts || []).map(function (x) { return x == null ? '' : String(x); }).join('');
          }),
          KV_GET_TIMEOUT,
          'storage kvGet chunk timeout'
        );
        o = JSON.parse(joined);
      }
      if (!o || typeof o !== 'object' || o.data === undefined) return null;
      return { data: o.data, stale: !(o.expires && o.expires >= Date.now()), ts: Number(o.ts) || 0 };
    } catch (_) {
      return null;
    }
  }
  function kvWritePayloadWait(key, payload, timeoutMs) {
    const fullKey = 'sd_kv_' + key;
    const text = String(payload);
    let op;
    if (text.length <= KV_CHUNK_SIZE) {
      op = Promise.resolve().then(function () { return host.storage.kvSet(fullKey, text); });
    } else {
      const n = Math.ceil(text.length / KV_CHUNK_SIZE);
      const writes = [];
      for (let i = 0; i < n; i++) {
        (function (idx) {
          const part = text.slice(idx * KV_CHUNK_SIZE, (idx + 1) * KV_CHUNK_SIZE);
          writes.push(Promise.resolve().then(function () {
            return host.storage.kvSet(fullKey + '.c' + idx, part);
          }));
        })(i);
      }
      // 先写全部分片再写主键清单，避免读端看到清单时分片尚未就绪。
      op = Promise.all(writes).then(function () {
        return host.storage.kvSet(fullKey, JSON.stringify({ __kvChunks: n, ts: Date.now() }));
      });
    }
    return raceReject(op, Math.max(200, Number(timeoutMs) || KV_SET_TIMEOUT), 'storage kvSet timeout').catch(function () {});
  }
  function kvGetJson(key) {
    return kvGetJsonRaw(key).then((e) => (e && !e.stale ? e.data : null));
  }
  // SD-SWR: 返回 {data, stale}。stale=true 表示已过新鲜期但仍在兜底窗口内，
  // 调用方可先秒回旧数据、再后台刷新（stale-while-revalidate）。
  // SD-PERSIST-AWAIT: 宿主可能在回调返回后销毁/重建插件 VM，fire-and-forget 的 kvSet 会丢失
  // （表现为设备端永远读不到缓存，宿主每次自动重拉/重建实例都重新走冷网络 → 骨架屏）。
  // 关键缓存写入统一 await 落盘（分片并行写，≤1000ms 兜底，不拖慢首屏）。
  function kvSetJson(key, data, ttlMs) {
    const payload = JSON.stringify({ data: data, expires: Date.now() + Math.max(5000, Number(ttlMs) || 300000), ts: Date.now() });
    kvWritePayloadWait(key, payload, 700);
  }
  function kvSetJsonWait(key, data, ttlMs) {
    const payload = JSON.stringify({ data: data, expires: Date.now() + Math.max(5000, Number(ttlMs) || 300000), ts: Date.now() });
    return kvWritePayloadWait(key, payload, KV_SET_TIMEOUT);
  }

  // SD-COLD-FIX (1.4.17): 已移除 1.4.16 的前台硬墙钟 withHookDeadline。真机证实它会把冷启动
  // 拖成骨架屏（墙钟到点返回 null 后前台仍 await work，反而多等且 extra 网络竞争）。前台 hook
  // 回到 1.4.15 已验证的直接赛跑路径；周期性重拉由 onActivate 预热内存快照解决。

  // SD-PARTIAL-RENDER: 设备端偶发单个请求挂起（宿主可能忽略 timeoutMs）会拖死整页。
  // 每个板块独立限时：到点先渲染其余内容，挂起任务后台继续跑完并落缓存（刷新即得）。
  function raceTimeout(promise, ms, fallback) {
    let timer;
    const input = Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); return v; },
      () => { clearTimeout(timer); return fallback; }
    );
    const t = new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms); });
    return Promise.race([input, t]);
  }

  // SD-HARD-TIMEOUT: 宿主可能忽略 net/storage 的 timeoutMs 让 Promise 永久挂起。
  // 所有宿主异步调用统一加硬超时（超时即 reject），保证单飞占位/等待链能被释放。
  function raceReject(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message || '请求超时')), Math.max(1, Number(ms) || 1000));
    });
    return Promise.race([
      Promise.resolve(promise).then(
        (v) => { clearTimeout(timer); return v; },
        (e) => { clearTimeout(timer); throw e; }
      ),
      timeout
    ]);
  }

  async function loadSessionWithRev() {
    try {
      const entry = await raceReject(
        Promise.resolve().then(() => host.storage.secretGetWithRev(SECRET_SESSION)),
        1500,
        'storage secret timeout'
      );
      if (!entry || !entry.value) {
        return { session: null, revision: entry ? entry.revision : '' };
      }
      const parsed = JSON.parse(entry.value);
      if (!parsed || typeof parsed !== 'object' || (!parsed.ticket && !parsed.pcCookie)) {
        return { session: null, revision: entry.revision || '' };
      }
      return { session: parsed, revision: entry.revision || '' };
    } catch (_) {
      return { session: null, revision: '' };
    }
  }

  async function saveSession(session) {
    if (!session) {
      await raceReject(Promise.resolve().then(() => host.storage.secretDelete(SECRET_SESSION)), 1500, 'storage secretDelete timeout');
      return;
    }
    await raceReject(Promise.resolve().then(() => host.storage.secretSet(SECRET_SESSION, JSON.stringify(session))), 1500, 'storage secretSet timeout');
  }

  async function getClientToken(force, deviceId) {
    if (deviceIdSeed && typeof deviceIdSeed.then === 'function') {
      try { await raceTimeout(deviceIdSeed, 900, null); } catch (_) {} // 等设备号种子落定，避免跨实例设备号漂移
    }
    const targetDev = deviceId || getDeviceId();
    if (!force && clientTokenCache && clientTokenCache.deviceId === targetDev) {
      return clientTokenCache.token;
    }
    let inheritedAt = 0;
    if (clientTokenInFlight && clientTokenInFlight.deviceId === targetDev) {
      // SD-HANG-RECOVERY: 旧令牌请求可能正被持久化层挂起。等待超过 3s 视为死请求，
      // 直接摘掉占位重发，不让后续所有请求被它拖死（旧实现会等原始 promise 永远 pending）。
      if (Date.now() - (clientTokenInFlight.at || 0) > 3000) {
        inheritedAt = clientTokenInFlight.at || 0;
        clientTokenInFlight = null;
      } else {
        const waitingOn = clientTokenInFlight;
        const shared = await raceTimeout(
          Promise.resolve(waitingOn.promise).catch(() => null),
          3000,
          null
        );
        if (typeof shared === 'string' && shared) return shared;
        // 等了 3s 还没回：沿用原请求的时间戳重发；新请求若也挂起，下次调用立刻就判定过期，
        // 不会再被「重发后时间戳刷新」骗着再等一轮 3s。
        inheritedAt = waitingOn.at || 0;
        if (clientTokenInFlight && clientTokenInFlight.deviceId === targetDev) clientTokenInFlight = null;
      }
    }
    const entry = { deviceId: targetDev, promise: null, at: inheritedAt || Date.now() };
    clientTokenInFlight = entry; // 先占位再 await：并发首调只发一次令牌请求
    const task = (async () => {
      if (!force) {
        const cached = await kvGetJson('client_token');
        if (cached && cached.deviceId === targetDev && typeof cached.token === 'string' && cached.token) {
          clientTokenCache = { deviceId: targetDev, token: cached.token };
          return cached.token;
        }
      }
      const url = buildApiUrl(
        'open.qishui.com',
        PREFIX + '/client/token/get/',
        { trigger_type: 'cold_start' },
        targetDev
      );
      const resp = await qishuiHttp(url);
      const token = resp.data && resp.data.client_token;
      if (typeof token !== 'string' || !token) {
        throw new Error('汽水未返回访客令牌');
      }
      clientTokenCache = { deviceId: targetDev, token };
      await kvSetJsonWait('client_token', { deviceId: targetDev, token: token }, 30 * 60 * 1000);
      return token;
    })().finally(() => {
      if (clientTokenInFlight === entry) clientTokenInFlight = null;
    });
    entry.promise = task;
    // 兜底清理：即便 finally 因底层挂起迟迟不到，也别让占位长期挡住重试。
    setTimeout(() => {
      if (clientTokenInFlight === entry) clientTokenInFlight = null;
    }, 8000);
    return task;
  }

  const RETRYABLE_READS = new Set([
    '/search/',
    '/playlist/detail/',
    '/media/mget/',
    '/media/mcheck/',
    '/artist/detail/',
    '/artist/tracks/',
    '/feed/mode/',
    '/feed/song-tab/'
  ]);

  async function platformPost(path, body, requireAccount, explicitCred) {
    let session = explicitCred;
    if (session === undefined) {
      session = (await loadSessionWithRev()).session;
    }
    if (requireAccount && !session) {
      const err = new Error('请先登录汽水音乐');
      err.authRequired = true;
      throw err;
    }
    const useGuard = Boolean(requireAccount || explicitCred);
    const devId = (session && session.deviceId) || (await ensureDeviceId());

    async function send(headers) {
      const url = buildApiUrl('open.douyin.com', PREFIX + path, {}, devId);
      const payload = Object.assign({}, body || {}, {
        common_params: session && session.userId ? { user_id: session.userId } : {}
      });
      const resp = await qishuiHttp(url, { body: payload, headers });
      if (!resp.data || typeof resp.data.data !== 'object' || resp.data.data === null) {
        throw new Error('汽水未返回有效数据');
      }
      return resp.data.data;
    }

    if (useGuard) {
      const res = await send(guardHeaders(session, path));
      // Self-heal stale 'expired' status written by earlier versions once any
      // authenticated /me/* call succeeds.
      if (!explicitCred && session && session.status === 'expired') {
        try {
          await saveSession(Object.assign({}, session, { status: 'healthy', lastVerifiedAt: nowSec() }));
        } catch (_) {}
      }
      return res;
    }

    let token = await getClientToken(false, devId);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await send({ 'access-token': token });
      } catch (err) {
        if (err && err.code === 28001008 && attempt === 0 && RETRYABLE_READS.has(path)) {
          clientTokenCache = null;
          token = await getClientToken(true, devId);
          continue;
        }
        throw err;
      }
    }
    throw new Error('汽水请求失败');
  }

  async function platformCommand(path, body, explicitCred) {
    const session = explicitCred !== undefined ? explicitCred : await ensureFreshSessionIfLoggedIn();
    if (!session || !session.ticket || !session.guardKey || !session.guardCert || !session.guardTsSign) {
      const err = new Error('请先扫码登录汽水音乐');
      err.authRequired = true;
      throw err;
    }
    const devId = session.deviceId || (await ensureDeviceId());
    const url = buildApiUrl('open.douyin.com', PREFIX + path, {}, devId);
    const payload = Object.assign({}, body || {}, {
      common_params: session.userId ? { user_id: session.userId } : {}
    });
    const resp = await qishuiHttp(url, {
      body: payload,
      headers: guardHeaders(session, path)
    });
    if (!explicitCred && session.status === 'expired') {
      try {
        await saveSession(Object.assign({}, session, { status: 'healthy', lastVerifiedAt: nowSec() }));
      } catch (_) {}
    }
    return resp.data && typeof resp.data.data === 'object' && resp.data.data !== null ? resp.data.data : {};
  }

  function qrParams() {
    return {
      aid: '1128',
      client_key: CLIENT_KEY,
      scope: QR_SCOPE,
      state: '',
      next: '',
      jump_type: 'native',
      optional_scope_check: '',
      optional_scope_uncheck: '',
      customize_params: '{"source":"pc_auth","not_skip_confirm":"true"}',
      source_from: 'native',
      device_platform: 'android',
      app_identity: host.utils.crypto.md5('com.luna.music.car'),
      signature: QR_SIGNATURE
    };
  }

  async function exchangeTicket(access, opts) {
    if (!access || !access.access_code) {
      throw new Error('汽水授权未返回访问码');
    }
    const url =
      'https://open-client.douyin.com/passport/open/get_access_ticket/?' +
      buildQuery({
        aid: '1128',
        client_key: CLIENT_KEY,
        device_platform: 'android'
      });
    const headers = { 'bd-ticket-guard-version': '1' };
    if (opts.csr) {
      headers['bd-ticket-guard-client-csr'] = opts.csr;
    } else {
      headers['bd-ticket-guard-client-cert'] = opts.cert;
    }
    const resp = await qishuiHttp(url, {
      form: true,
      body: {
        access_code: access.access_code,
        open_id: access.open_id || access.open_uid || ''
      },
      headers
    });
    const rawServerData = resp.headers['bd-ticket-guard-server-data'] || '';
    let guard;
    try {
      guard = JSON.parse(decodeBase64Utf8(rawServerData));
    } catch (_) {
      throw new Error('汽水登录票据格式异常');
    }
    if (!guard || !guard.ticket || !guard.ts_sign || !guard.client_cert) {
      throw new Error('汽水未返回完整登录票据');
    }
    const rawExpiry = Number(access.expires_time || 0);
    const now = Date.now();
    const expiresAtMs =
      rawExpiry > 1e12
        ? rawExpiry
        : rawExpiry > 1e9
          ? rawExpiry * 1000
          : now + (rawExpiry > 0 ? rawExpiry * 1000 : 21600000);
    if (expiresAtMs <= now) {
      throw new Error('汽水登录票据已过期');
    }
    const certRaw = String(guard.client_cert);
    const guardCert = certRaw.indexOf('-----BEGIN') >= 0 ? encodeBase64Utf8(certRaw) : certRaw;
    return {
      deviceId: opts.deviceId,
      guardKey: opts.key,
      ticket: String(guard.ticket),
      guardTsSign: String(guard.ts_sign),
      guardCert,
      accessCode: String(access.access_code),
      openId: String(access.open_id || access.open_uid || ''),
      expiresAtMs: Math.floor(expiresAtMs)
    };
  }

  async function fetchUserProfile(cred) {
    const data = await platformPost('/me/info/', {}, true, cred);
    const myInfo = (data && data.my_info) || {};
    const id = String(myInfo.id || '').trim();
    if (!id) throw new Error('汽水未返回账号身份');
    return {
      id,
      nickname: String(myInfo.nickname || '汽水用户'),
      avatar: qishuiImage(
        myInfo.medium_avatar_url || myInfo.avatar_url || myInfo.thumb_avatar_url
      ),
      isVip: myInfo.is_vip === true
    };
  }

  async function ensureFreshSessionIfLoggedIn() {
    const { session } = await loadSessionWithRev();
    if (!session) return null;
    if (
      session.ticket &&
      session.accessCode &&
      Number(session.expiresAtMs || 0) < Date.now() + 3600000
    ) {
      try {
        const res = await accountApi.renew({ force: true });
        if (res && (res.outcome === 'renewed' || res.outcome === 'success')) {
          return (await loadSessionWithRev()).session;
        }
      } catch (_) {}
    }
    return session;
  }

  // ---------------------------------------------------------------------------
  // Entity Mappers
  // ---------------------------------------------------------------------------

  function unwrapTrack(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const entity = raw.entity && typeof raw.entity === 'object' ? raw.entity : {};
    const media = entity.media && typeof entity.media === 'object' ? entity.media : {};
    return (
      raw.track_entity ||
      media.track_entity ||
      entity.track ||
      raw.track ||
      raw
    );
  }

  // SD-VIP-BADGE: commerce_info.icon_info.type === 'svip'（或 playable_condition 含 svip）
  // 表示该曲需要汽水 SVIP 会员；列表条目并入 VIP 徽标。
  function sdVipOf(track) {
    const ci = (track && track.commerce_info) || {};
    const icon = (ci.icon_info && ci.icon_info.type) || '';
    return icon === 'svip' || String(ci.playable_condition || '').indexOf('svip') >= 0;
  }

  // SD-QUALITY-CHIP: 依据 commerce_info.quality_map（真网络实测：搜索/首页 feed/PC 接口均带）
  // 判定该曲支持的最高音质档位，与其他平台一致显示音质 chip；
  // 无 quality_map 时返回空串，徽标回落为平台名「汽水」。
  function sdQualityOf(track) {
    const qm = (track && track.commerce_info && track.commerce_info.quality_map) || {};
    if (qm.hi_res) return 'Hi-Res';
    if (qm.lossless) return 'FLAC';
    if (qm.highest || qm.higher) return '320K';
    if (qm.medium) return '128K';
    return '';
  }

  function mapTrack(raw) {
    const track = unwrapTrack(raw);
    const base = (track && track.base_info) || {};
    const related = (track && track.related_info) || {};
    const display = (track && track.display_info) || {};
    const album = related.album_link || {};
    const id = String(base.id || track.id || '').trim();
    if (!/^\d{1,30}$/.test(id)) return null;
    const artists = Array.isArray(related.artist_links)
      ? related.artist_links
          .map((a) => String((a && a.name) || '').trim())
          .filter(Boolean)
          .join(' / ')
      : '';
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(base.name || '未知歌曲'),
      artist: artists || '未知歌手',
      album: String(album.name || ''),
      durationMs: Number(base.duration_ms || 0) || 0,
      coverUrl: qishuiImage(display.cover_url),
      quality: 'flac',
      pluginExtra: {
        id,
        songId: id,
        songmid: id,
        trackId: id,
        track_id: id,
        vip: sdVipOf(track),
        qualityLabel: sdQualityOf(track),
        albumId: album.id ? String(album.id) : undefined
      }
    };
  }

  function mapPlaylist(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const pl =
      raw.playlist ||
      (raw.entity && raw.entity.playlist) ||
      (raw.media && raw.media.playlist) ||
      raw;
    const base = pl.base_info || {};
    const display = pl.display_info || {};
    const id = String(base.id || '').trim();
    if (!id) return null;
    const ownerId = String(base.owner_id || '').trim();
    if (ownerId) playlistOwners[id] = ownerId;
    const ownerName =
      (pl.relation_info && pl.relation_info.owner && pl.relation_info.owner.nickname) ||
      (pl.owner_info && pl.owner_info.nickname) ||
      '汽水音乐';
    const trackCount = Number(
      (pl.resource_cnt && pl.resource_cnt.track_cnt) ||
        base.count_tracks ||
        base.track_count ||
        0
    );
    const coverUrl = qishuiImage(display.url_cover || display.cover_url || base.cover_url);
    const name = String(base.title || base.name || '汽水歌单');
    const description = String(base.desc || base.description || '');
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author: String(ownerName),
      coverUrl,
      trackCount: trackCount > 0 ? trackCount : null,
      description: description || null,
      type: base.type !== undefined ? String(base.type) : '',
      actionId: 'openPlaylist',
      actionPayload: {
        playlistId: id,
        ownerId,
        name,
        author: String(ownerName),
        coverUrl,
        description
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Catalog, Roaming Feed, Playlists, Lyrics, and CENC Media Resolution
  // ---------------------------------------------------------------------------

  async function searchRaw(query, type, limit, offset) {
    const searchId = createDeviceId();
    let cursor = Math.max(0, Number(offset) || 0);
    const targetLimit = Math.max(1, Number(limit) || 20);
    const items = [];
    let hasMore = false;
    const seen = new Set();
    while (items.length < targetLimit) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const data = await platformPost('/search/', {
        q: query,
        cursor: String(cursor),
        search_id: searchId,
        from_search_id: searchId,
        search_method: 'input',
        search_type: type,
        search_scene: 'normal',
        scene_name: 'search',
        ab_param: '',
        last_viewed_media: {}
      });
      const groups = Array.isArray(data.result_groups) ? data.result_groups : [];
      if (!groups.length) break;
      let group = groups[0];
      for (let i = 0; i < groups.length; i++) {
        if (groups[i] && groups[i].id === type + 's') {
          group = groups[i];
          break;
        }
      }
      const rows = Array.isArray(group && group.data) ? group.data : [];
      const batch = [];
      for (let i = 0; i < rows.length; i++) {
        const ent = rows[i] && rows[i].entity;
        if (ent && ent[type]) batch.push(ent[type]);
      }
      const remaining = targetLimit - items.length;
      for (let i = 0; i < Math.min(batch.length, remaining); i++) {
        items.push(batch[i]);
      }
      hasMore = batch.length > remaining || Boolean(group && group.has_more);
      const next = Number(group && group.next_cursor);
      if (!batch.length || !hasMore || items.length >= targetLimit) break;
      if (!Number.isFinite(next) || next <= cursor) break;
      cursor = next;
    }
    return { items, hasMore: hasMore && items.length > 0 };
  }

  const feedModesRefresh = { inFlight: null };
  async function fetchFeedModesNetwork() {
    const data = await platformPost('/feed/mode/', {});
    const blocks = Array.isArray(data.feed_mode_block) ? data.feed_mode_block : [];
    const modes = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i] || {};
      const title = String(b.title || '');
      const list = Array.isArray(b.feed_mode) ? b.feed_mode : [];
      for (let j = 0; j < list.length; j++) {
        const fm = list[j] && list[j].entity && list[j].entity.feed_mode;
        if (!fm || !fm.scene_mode || !fm.scene_mode.scene_mode_id) continue;
        modes.push({
          id: String(fm.scene_mode.scene_mode_id),
          name: String(fm.text || ''),
          group: title,
          coverUrl: qishuiImage(fm.url_info)
        });
      }
    }
    if (modes.length) {
      cache.feedModes = { items: modes, expiresAt: Date.now() + 15 * 60 * 1000 };
      // KV 只存 chips 需要的 id/name/group（去掉每个模式几百字节的签名封面 URL），
      // 7.7KB → ~1KB，跨实例读取更快且不触发宿主 storage 单值限制。
      await kvSetJsonWait('feed_modes', modes.map(slimMode).filter((m) => m.id), 30 * 60 * 1000);
    }
    return modes;
  }
  async function fetchFeedModes() {
    if (cache.feedModes && Array.isArray(cache.feedModes.items) && cache.feedModes.items.length) {
      if (cache.feedModes.expiresAt <= Date.now() && !feedModesRefresh.inFlight) {
        cache.feedModes.expiresAt = Date.now() + 15 * 60 * 1000;
        feedModesRefresh.inFlight = fetchFeedModesNetwork().then(
          () => { feedModesRefresh.inFlight = null; },
          () => { feedModesRefresh.inFlight = null; }
        );
      }
      return cache.feedModes.items;
    }
    // SD-KV-CACHE/SWR: 场景模式列表跨实例复用（30min），过期先秒回旧数据 + 后台刷新
    const kvEntry = await kvGetJsonRaw('feed_modes');
    if (kvEntry && Array.isArray(kvEntry.data) && kvEntry.data.length) {
      cache.feedModes = { items: kvEntry.data, expiresAt: Date.now() + 15 * 60 * 1000 };
      if (kvEntry.stale && !feedModesRefresh.inFlight) {
        feedModesRefresh.inFlight = fetchFeedModesNetwork().then(
          () => { feedModesRefresh.inFlight = null; },
          () => { feedModesRefresh.inFlight = null; }
        );
      }
      return kvEntry.data;
    }
    return fetchFeedModesNetwork();
  }

  const PC_API = 'https://api.qishui.com';
  const APP_API = 'https://beta-luna.douyin.com';
  const PC_UA = 'LunaPC/3.3.0(359450208)';
  const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const PC_CHART_QUERY = 'aid=386088&app_name=luna_pc&device_platform=windows&version_code=30030000&region=cn';
  const FALLBACK_CHARTS = [
    { id: '7036274230471712007', title: '热歌榜' },
    { id: '7060812597884869927', title: '新歌榜' },
    { id: '7061475546400005410', title: '欧美榜' },
    { id: '7415959718721494311', title: '音乐人歌曲榜' }
  ];
  let activePrefMode = null;
  // SD-PREF-PERSIST: 口味偏好跨实例持久化。此前只存实例内存：重建实例后偏好丢失，
  // 缓存键（含 prefMode）与上次成功缓存对不上 → 每次进界面都强制走网络冷加载。
  let activePrefModeSynced = false;
  let prefModeLoading = null;
  const PREF_MODE_KV = 'pref_mode';
  // 实例首次需要口味偏好时从 KV 恢复（≤300ms 兜底）；单飞并发读取。
  async function ensurePrefModeLoaded() {
    if (activePrefModeSynced) return;
    if (!prefModeLoading) {
      prefModeLoading = (async () => {
        const saved = await raceTimeout(kvGetJson(PREF_MODE_KV), 300, null);
        if (!activePrefModeSynced) {
          activePrefMode = saved === null || saved === undefined ? null : (String(saved || '').trim() || null);
          activePrefModeSynced = true;
        }
      })().catch(() => { activePrefModeSynced = true; });
    }
    await prefModeLoading;
  }
  const cachedSdExtras = Object.create(null);

  async function pcApiRequest(method, url, bodyObj, pcCookie, customUa) {
    const headers = {
      Accept: 'application/json',
      'User-Agent': customUa || PC_UA
    };
    const bodyStr = bodyObj !== undefined && bodyObj !== null ? JSON.stringify(bodyObj) : undefined;
    if (bodyStr !== undefined) {
      headers['Content-Type'] = 'application/json';
      if (pcCookie) {
        headers['X-SS-STUB'] = host.utils.crypto.md5(bodyStr).toUpperCase();
      }
    }
    if (pcCookie) headers.Cookie = pcCookie;
    const resp = await raceReject(
      Promise.resolve().then(() => host.net.request({
        url,
        method: method || 'GET',
        timeoutMs: 10000,
        followRedirects: false,
        headers,
        body: bodyStr
      })),
      10000,
      '汽水 PC 接口请求超时'
    );
    if (resp.body && typeof resp.body === 'object') return resp.body;
    try { return JSON.parse(resp.bodyText || '{}'); } catch (_) { return {}; }
  }

  // SD-DETAIL-GUARD: 专辑/歌手/榜单详情走 PC 接口，用 status_code/status_info 报告
  // 业务错误（资源状态/风控/限流）。pcApiRequest 原先不检查，错误响应被当成正常
  // 数据 → tracks 为空 → 页面显示「暂无歌曲」，无提示、无重试，也无法自愈。
  // 这里仅在详情链路检测错误码并做一次短重试，成功响应（无非零码）完全不受影响。
  function pcErrorOf(data) {
    if (!data || typeof data !== 'object') return null;
    const info = data.status_info || {};
    const raw =
      data.status_code !== undefined ? data.status_code
        : info.status_code !== undefined ? info.status_code
          : data.err_no !== undefined ? data.err_no
            : data.error_code !== undefined ? data.error_code : 0;
    const sc = Number(raw || 0);
    if (!Number.isFinite(sc) || sc === 0) return null;
    return {
      code: sc,
      message: String(info.status_msg || data.status_msg || data.message || ('错误码 ' + sc))
    };
  }

  async function pcDetailRequest(method, url, bodyObj, pcCookie, customUa) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const data = await pcApiRequest(method, url, bodyObj, pcCookie, customUa);
        const err = pcErrorOf(data);
        if (!err) return data;
        const e = new Error('汽水接口错误（' + err.code + (err.message ? '：' + err.message : '') + '）');
        e.code = err.code;
        throw e;
      } catch (e) {
        lastErr = e;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 350));
      }
    }
    throw lastErr;
  }

  function mapPcTrack(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const t = raw.track || (raw.entity && raw.entity.track) || raw;
    // SD-DETAIL-GUARD: 带 base_info 的曲目先走 feed 解析器；解析不出（字段缺失/
    // 结构变体）时不再直接丢弃，回退到 PC 字段解析，避免整张专辑被 filter 掉。
    if (t.base_info || t.track_entity) {
      const mapped = mapTrack(t);
      if (mapped) return mapped;
    }
    const id = String(t.id || t.track_id || (t.base_info && t.base_info.id) || '').trim();
    if (!id) return null;
    const artists = Array.isArray(t.artists)
      ? t.artists.map(a => a && a.name).filter(Boolean).join('、')
      : String(t.artist || '未知歌手');
    const albumObj = t.album || {};
    const cover = qishuiImage(albumObj.url_cover || t.url_cover || t.cover);
    const dur = Number(t.duration || 0);
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(t.name || '未知歌曲'),
      artist: artists || '未知歌手',
      album: String(albumObj.name || t.album_name || ''),
      durationMs: dur > 10000 ? dur : dur * 1000,
      coverUrl: cover,
      quality: 'flac',
      pluginExtra: {
        id,
        songmid: id,
        songId: id,
        trackId: id,
        track_id: id,
        vip: sdVipOf(t),
        qualityLabel: sdQualityOf(t),
        albumId: String(albumObj.id || '')
      }
    };
  }

  function mapPcPlaylist(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const pl = raw.playlist || (raw.entity && raw.entity.playlist) || raw;
    const id = String(pl.id || pl.playlist_id || '').trim();
    if (!id) return null;
    const name = String(pl.title || pl.name || '汽水歌单');
    const coverUrl = qishuiImage(pl.url_cover || pl.cover);
    const author = String((pl.owner && pl.owner.nickname) || pl.author || '汽水音乐');
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author,
      coverUrl,
      trackCount: Number(pl.count_tracks || pl.song_count || 0) || null,
      description: String(pl.desc || pl.intro || ''),
      actionId: 'openPlaylist',
      actionPayload: { playlistId: id, ownerId: String((pl.owner && pl.owner.id) || ''), name, coverUrl, author }
    };
  }

  // SD-SWR: feed 首屏网络任务。前台等待与后台刷新共用；成功且非空才写缓存。
  // cacheable=false（翻页/续播）只走网络，不写任何缓存。
  function feedSongsNetwork(cacheKey, sceneId, count, prefMode, state, cacheable) {
    return (async () => {
      const data = await platformPost(
        '/feed/song-tab/',
        {
          played_media: getSodaPlayedMediaList(30),
          is_first_request: state.count === 0,
          with_client_cache: state.count !== 0,
          is_did_first_request: false,
          count: Math.max(1, Math.min(50, Number(count) || 20)),
          feed_preference: {
            scene_mode_id: sceneId ? Number(sceneId) : null,
            scene_mode_select_time: sceneId ? state.selectedAt : null,
            preference_mode: prefMode || null,
            total_request_count: ++feedRequests,
            preference_mode_request_count: state.count + 1,
            current_mode_request_count: state.count + 1
          }
        },
        false
      );
      const rows = Array.isArray(data.items) ? data.items : [];
      const tracks = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (r && r.type && r.type !== 'track') continue;
        const mapped = mapTrack(r);
        if (mapped) tracks.push(mapped);
      }
      const result = { tracks, hasMore: Boolean(data.has_more) };
      // 只缓存非空成功结果；空结果不缓存，接口抖动后下次进入可自愈重试。
      if (cacheable && tracks.length) {
        feedRespCache[cacheKey] = {
          tracks: tracks.slice(),
          hasMore: result.hasMore,
          expires: Date.now() + FEED_RESP_TTL
        };
        await kvSetJsonWait('feed_first|' + cacheKey, { tracks: tracks.slice(), hasMore: result.hasMore }, FEED_KV_FRESH);
      }
      return result;
    })();
  }

  // SD-SWR: 过期缓存的后台静默刷新（单飞防抖，失败自愈，不阻塞本次返回）。
  function refreshFeedFirst(cacheKey, sceneId, count, prefMode) {
    if (feedInFlight[cacheKey]) return;
    const entry = feedSongsNetwork(cacheKey, sceneId, count, prefMode, { count: 0, selectedAt: Date.now() }, true);
    feedInFlight[cacheKey] = entry;
    feedInFlightAt[cacheKey] = Date.now();
    const dropFlight = function () {
      if (feedInFlight[cacheKey] === entry) {
        delete feedInFlight[cacheKey];
        delete feedInFlightAt[cacheKey];
      }
    };
    entry.then(dropFlight, dropFlight);
    // SD-HANG-RECOVERY: 单飞占位加 8s 兜底清理，挂起请求不能永久挡住后续刷新。
    setTimeout(dropFlight, 8000);
  }

  async function fetchFeedSongs(sceneId, first, count, prefModeOverride) {
    const key = sceneId ? String(sceneId) : 'default';
    if (prefModeOverride === undefined) await ensurePrefModeLoaded();
    const prefMode = prefModeOverride !== undefined ? prefModeOverride : activePrefMode;
    const prev = feedStates[key];
    const state =
      first || !prev || activeFeedKey !== key
        ? { count: 0, selectedAt: Date.now() }
        : prev;
    // SD-FEED-PERF: 首页/库页首屏的同一 scene+preference 请求在 TTL 内复用响应。
    // 首屏(first=true)才缓存；翻页/续播(first=false)始终走网络，保证推荐流推进。
    const cacheKey =
      (first ? 'first' : 'more') + '|' + key + '|' + String(prefMode || '') + '|' + String(count || 0);
    if (first) {
      // SD-MEM-SWR: 内存缓存也不因过期而阻塞——总是先返回旧数据，过期后后台刷新。
      // 宿主重建实例时内存缓存自然失效，再由 KV 兜底；同实例长时间停留则永不冷加载。
      const hit = feedRespCache[cacheKey];
      if (hit && Array.isArray(hit.tracks) && hit.tracks.length) {
        if (hit.expires <= Date.now()) {
          hit.expires = Date.now() + FEED_RESP_TTL;
          refreshFeedFirst(cacheKey, sceneId, count, prefMode);
        }
        activeFeedKey = key;
        feedStates[key] = { count: state.count + 1, selectedAt: state.selectedAt };
        return { tracks: hit.tracks.slice(), hasMore: hit.hasMore };
      }
      if (feedInFlight[cacheKey]) {
        // SD-HANG-RECOVERY: 首次请求可能被挂起占着单飞。占位超过 2.5s 直接判死并重发，
        // 否则用户刷新也只会继续 await 那个永不返回的 Promise（"刷新也不出来"根因）。
        if (Date.now() - (feedInFlightAt[cacheKey] || 0) > 2500) {
          delete feedInFlight[cacheKey];
          delete feedInFlightAt[cacheKey];
        } else {
          const shared = await raceTimeout(
            Promise.resolve(feedInFlight[cacheKey]).catch(() => null),
            3500,
            null
          );
          if (shared) {
            activeFeedKey = key;
            feedStates[key] = { count: state.count + 1, selectedAt: state.selectedAt };
            return { tracks: shared.tracks.slice(), hasMore: shared.hasMore };
          }
          if (feedInFlight[cacheKey]) {
            delete feedInFlight[cacheKey];
            delete feedInFlightAt[cacheKey];
          }
        }
      }
      // SD-KV/SWR: 有缓存就秒回（新鲜直接用；过期秒回旧数据 + 后台刷新）。
      // 老版本写入的缓存没有 ts 字段，视为刚写入（格式兼容，直接可用）。
      const kvEntry = await kvGetJsonRaw('feed_first|' + cacheKey);
      if (kvEntry && Array.isArray(kvEntry.data.tracks) && kvEntry.data.tracks.length) {
        if (kvEntry.stale) refreshFeedFirst(cacheKey, sceneId, count, prefMode);
        activeFeedKey = key;
        feedStates[key] = { count: state.count + 1, selectedAt: state.selectedAt };
        return { tracks: kvEntry.data.tracks.slice(), hasMore: Boolean(kvEntry.data.hasMore) };
      }
    }
    const task = feedSongsNetwork(cacheKey, sceneId, count, prefMode, state, first);
    if (first) {
      feedInFlight[cacheKey] = task;
      feedInFlightAt[cacheKey] = Date.now();
      var dropFlight = function () {
        if (feedInFlight[cacheKey] === task) {
          delete feedInFlight[cacheKey];
          delete feedInFlightAt[cacheKey];
        }
      };
      task.then(dropFlight, dropFlight);   // 不用 finally：避免 task reject 时产生未捕获的 rejected promise
      setTimeout(dropFlight, 8000);        // SD-HANG-RECOVERY: 挂起兜底释放单飞占位
    }
    const result = await task;
    activeFeedKey = key;
    feedStates[key] = { count: state.count + 1, selectedAt: state.selectedAt };
    return result;
  }

  // SD-SWR: 歌单货架网络任务，前台/后台刷新共用。
  async function fetchHotPlaylistsNetwork() {
    const items = [];
    const seen = Object.create(null);
    // Primary: real Qishui discovery mix endpoint (unauthenticated)
    try {
      const mix = await pcApiRequest('POST', APP_API + '/luna/discover/mix', { count: 30 }, null, 'Luna/19.1.0 Android');
      const blocks = Array.isArray(mix && mix.inner_block) ? mix.inner_block : [];
      for (const blk of blocks) {
        const resources = Array.isArray(blk && blk.resources) ? blk.resources : [];
        for (const r of resources) {
          const pl = mapPcPlaylist(r);
          if (!pl || seen[pl.id]) continue;
          seen[pl.id] = true;
          items.push(pl);
        }
      }
    } catch (_) {}
    if (!items.length) {
      try {
        const res = await searchRaw('热门', 'playlist', 24, 0);
        for (let i = 0; i < res.items.length; i++) {
          const pl = mapPlaylist(res.items[i]);
          if (!pl || seen[pl.id]) continue;
          seen[pl.id] = true;
          items.push(pl);
        }
      } catch (_) {}
    }
    if (items.length) {
      cache.browsePlaylists = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
      await kvSetJsonWait('hot_playlists', items.map(slimPlaylist).filter(Boolean), 15 * 60 * 1000);
    }
    return items;
  }

  const hotPlRefresh = { inFlight: null };
  function kickHotPlaylistsRefresh() {
    if (hotPlRefresh.inFlight) return;
    hotPlRefresh.inFlight = fetchHotPlaylistsNetwork().then(
      function () { hotPlRefresh.inFlight = null; },
      function () { hotPlRefresh.inFlight = null; }
    );
  }

  async function fetchHotPlaylists() {
    // SD-MEM-SWR: 内存命中即秒回（过期后后台刷新），不再是过期就落到网络阻塞。
    if (cache.browsePlaylists && Array.isArray(cache.browsePlaylists.items) && cache.browsePlaylists.items.length) {
      if (cache.browsePlaylists.expiresAt <= Date.now()) {
        cache.browsePlaylists.expiresAt = Date.now() + 10 * 60 * 1000;
        kickHotPlaylistsRefresh();
      }
      return cache.browsePlaylists.items;
    }
    // SD-KV/SWR: 歌单货架跨实例复用（新鲜 15min；过期后秒回旧数据 + 后台刷新）
    const kvEntry = await kvGetJsonRaw('hot_playlists');
    if (kvEntry && Array.isArray(kvEntry.data) && kvEntry.data.length) {
      cache.browsePlaylists = { items: kvEntry.data, expiresAt: Date.now() + 10 * 60 * 1000 };
      if (kvEntry.stale) kickHotPlaylistsRefresh();
      return kvEntry.data;
    }
    return fetchHotPlaylistsNetwork();
  }

  // SD-PARTIAL-RENDER: 库页四路数据并行加载，各自独立限时。非核心两路（模式/歌单）
  // 2.5s 内拿不到就先空着返回（底层任务继续并写 KV，下次刷新即得），只让 feed 最多等 6.5s；
  // 全部路线都有硬超时兜底，任何一路挂起都不会拖死整页。
  async function loadLibraryData(sceneId, prefMode) {
    // 固定 15 首：与首页 getHomeSections 共用同一个 feed 缓存键（此前 12/15 不一致，
    // 发现页↔曲库互切必冷加载一次）。
    const [{ session }, modes, feedRes, playlists] = await Promise.all([
      raceTimeout(loadSessionWithRev(), 2000, { session: null, revision: '' }),
      raceTimeout(fetchFeedModes().catch(() => []), 2000, []),
      raceTimeout(
        fetchFeedSongs(sceneId, true, 15, prefMode).catch(() => ({ tracks: [], hasMore: false })),
        4000,
        { tracks: [], hasMore: false }
      ),
      raceTimeout(fetchHotPlaylists().catch(() => []), 2000, [])
    ]);
    return { session, modes, feedRes, playlists };
  }

  async function fetchOfficialCharts() {
    if (cachedSdExtras.charts && cachedSdExtras.charts.expiresAt > Date.now()) {
      return cachedSdExtras.charts.items;
    }
    const out = [];
    const seen = Object.create(null);
    try {
      const data = await pcApiRequest('POST', PC_API + '/luna/pc/discover?' + PC_CHART_QUERY, {}, null, PC_UA);
      const blocks = Array.isArray(data && data.blocks) ? data.blocks : [];
      for (const b of blocks) {
        if (!b || b.type !== 'discover_top_song_list') continue;
        const inner = Array.isArray(b.inner_block) ? b.inner_block : [];
        for (const ib of inner) {
          if (!ib || ib.type !== 'discover_track_top_list') continue;
          const id = String(ib.inner_block_id || '').trim();
          if (!id || seen[id]) continue;
          seen[id] = true;
          const firstRes = Array.isArray(ib.resources) && ib.resources[0];
          const firstTrack = firstRes && firstRes.entity && firstRes.entity.track;
          out.push({
            id,
            title: String(ib.title || '汽水榜单'),
            coverUrl: qishuiImage(firstTrack && firstTrack.album && firstTrack.album.url_cover)
          });
        }
      }
    } catch (_) {}
    const finalList = out.length ? out : FALLBACK_CHARTS.map(c => ({ id: c.id, title: c.title, coverUrl: null }));
    cachedSdExtras.charts = { items: finalList, expiresAt: Date.now() + 15 * 60 * 1000 };
    return finalList;
  }

  async function fetchChartTracks(chartId) {
    const idStr = String(chartId || '').trim();
    const key = 'chart_' + idStr;
    if (cachedSdExtras[key] && cachedSdExtras[key].expiresAt > Date.now()) {
      return cachedSdExtras[key].data;
    }
    const data = await pcDetailRequest('GET', PC_API + '/luna/pc/charts/' + encodeURIComponent(idStr) + '?' + PC_CHART_QUERY, null, null, PC_UA);
    const chart = (data && data.chart) || {};
    const ranks = Array.isArray(chart.track_ranks) ? chart.track_ranks : [];
    // SD-CHART-TREND: 官方接口自带 rank_type(up/down/new/equal) + rank_delta，接真实趋势
    const tracks = [];
    for (let ri = 0; ri < ranks.length; ri++) {
      const r = ranks[ri];
      const t = mapPcTrack(r && r.track);
      if (!t) continue;
      const rk = (r && r.rank) || {};
      const typ = String(rk.rank_type || '');
      const dlt = Number(rk.rank_delta || 0);
      if (typ === 'new') t.trend = '\u65b0';
      else if (typ === 'up' && dlt > 0) t.trend = '\u2191' + dlt;
      else if (typ === 'down' && dlt > 0) t.trend = '\u2193' + dlt;
      tracks.push(t);
    }
    const out = {
      id: idStr,
      title: String(chart.title || '汽水排行榜'),
      coverUrl: qishuiImage(chart.url_cover) || (tracks[0] ? tracks[0].coverUrl : null),
      tracks
    };
    if (tracks.length) cachedSdExtras[key] = { data: out, expiresAt: Date.now() + 10 * 60 * 1000 };
    return out;
  }

  async function fetchPcAlbumDetail(albumId, fallbackMeta) {
    const idStr = String(albumId || '').trim();
    const data = await pcDetailRequest('GET', PC_API + '/luna/pc/albums/' + encodeURIComponent(idStr) + '?aid=386088', null, null, PC_UA);
    // SD-DETAIL-GUARD: 响应既无 album_info 也无 tracks 数组，说明不是有效专辑数据
    // （接口异常/结构变体），视为失败走重试页；有 album_info 但 tracks 为空是真空专辑。
    if (!data || (!data.album_info && !Array.isArray(data.tracks))) {
      const e = new Error('专辑数据未返回');
      throw e;
    }
    const info = (data && data.album_info) || {};
    const tracks = (Array.isArray(data && data.tracks) ? data.tracks : []).map(mapPcTrack).filter(Boolean);
    const artists = Array.isArray(info.artists) ? info.artists.map(a => a && a.name).filter(Boolean).join('、') : ((fallbackMeta && fallbackMeta.artist) || '');
    return {
      id: idStr,
      name: String(info.name || (fallbackMeta && fallbackMeta.name) || '汽水专辑'),
      artist: artists || '汽水专辑',
      coverUrl: qishuiImage(info.url_cover) || (fallbackMeta && fallbackMeta.coverUrl) || null,
      tracks
    };
  }

  async function fetchPcArtistDetail(artistId, fallbackMeta) {
    const idStr = String(artistId || '').trim();
    const data = await pcDetailRequest('GET', PC_API + '/luna/pc/artists/' + encodeURIComponent(idStr) + '?aid=386088', null, null, PC_UA);
    if (!data || (!data.artist_info && !Array.isArray(data.hot_tracks))) {
      const e = new Error('歌手数据未返回');
      throw e;
    }
    const info = (data && data.artist_info) || {};
    const tracks = (Array.isArray(data && data.hot_tracks) ? data.hot_tracks : []).map(mapPcTrack).filter(Boolean);
    return {
      id: idStr,
      name: String(info.name || (fallbackMeta && fallbackMeta.name) || '汽水歌手'),
      coverUrl: qishuiImage(info.url_avatar) || (fallbackMeta && fallbackMeta.coverUrl) || null,
      tracks
    };
  }

  async function fetchCollectedAlbums() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先登录汽水音乐');
    const out = [];
    const seen = Object.create(null);
    if (session.accessCode) {
      try {
        const data = await platformPost('/me/collection/mixed/', { count: 100, cursor: '', item_types: ['album'] }, true, session);
        const rows = Array.isArray(data && data.mixed_collections) ? data.mixed_collections : [];
        for (const r of rows) {
          const al = r && (r.album || (r.entity && r.entity.album));
          if (!al || !al.id || seen[al.id]) continue;
          seen[al.id] = true;
          out.push({
            id: String(al.id),
            name: String(al.name || '未知专辑'),
            artist: Array.isArray(al.artists) ? al.artists.map(a => a && a.name).filter(Boolean).join('、') : '',
            coverUrl: qishuiImage(al.url_cover)
          });
        }
      } catch (_) {}
    }
    if (!out.length && session.pcCookie) {
      try {
        const data = await pcApiRequest('GET', PC_API + '/luna/me/collection/mixed?' + PC_CHART_QUERY + '&cursor=&count=100&item_types=album', null, session.pcCookie, PC_UA);
        const rows = Array.isArray(data && data.mixed_collections) ? data.mixed_collections : [];
        for (const r of rows) {
          const al = r && (r.album || (r.entity && r.entity.album));
          if (!al || !al.id || seen[al.id]) continue;
          seen[al.id] = true;
          out.push({
            id: String(al.id),
            name: String(al.name || '未知专辑'),
            artist: Array.isArray(al.artists) ? al.artists.map(a => a && a.name).filter(Boolean).join('、') : '',
            coverUrl: qishuiImage(al.url_cover)
          });
        }
      } catch (_) {}
    }
    return out;
  }

  async function fetchFollowedArtists() {
    const { session } = await loadSessionWithRev();
    if (!session || !session.pcCookie) return [];
    const data = await pcApiRequest('GET', PC_API + '/luna/me/collection/artist?' + PC_CHART_QUERY + '&cursor=&count=100', null, session.pcCookie, PC_UA);
    const rows = Array.isArray(data && data.artists) ? data.artists : (Array.isArray(data && data.artist_collections) ? data.artist_collections : []);
    return rows.map(raw => {
      const a = (raw && raw.artist) || raw || {};
      return {
        id: String(a.id || ''),
        name: String(a.name || '汽水歌手'),
        coverUrl: qishuiImage(a.url_avatar || a.avatar)
      };
    }).filter(a => a.id);
  }

  async function fetchWebTrackLyricFallback(songId) {
    const urls = [
      PC_API + '/luna/pc/track_v2?track_id=' + encodeURIComponent(songId) + '&media_type=track&aid=386088&device_platform=web&channel=pc_web',
      APP_API + '/luna/h5/seo_track?track_id=' + encodeURIComponent(songId) + '&device_platform=web'
    ];
    for (const url of urls) {
      try {
        const body = await pcApiRequest('GET', url, null, null, WEB_UA);
        const lyr = (body && body.lyric) || (body && body.seo_track && body.seo_track.lyric) || (body && body.track && body.track.lyric);
        if (!lyr || !lyr.content) continue;
        const rawContent = String(lyr.content || '').trim();
        const isKrc = /\[\d+,\d+\]\s*<\d+,\d+(?:,\d+)?>/.test(rawContent);
        const lrc = isKrc ? convertKrcToLrc(rawContent) : rawContent;
        const tlyric = String(
          (lyr.translations && lyr.translations.cn) ||
          (lyr.lang_translations && lyr.lang_translations.CHINESE && lyr.lang_translations.CHINESE.content) || ''
        ).trim();
        if (lrc || rawContent) {
          return {
            lyric: lrc || rawContent,
            ...(tlyric ? { tlyric } : {}),
            ...(isKrc ? { lxlyric: rawContent } : {})
          };
        }
      } catch (_) {}
    }
    return null;
  }

  // SD-PLAYLIST-FALLBACK: 首页热门歌单来自 beta-luna /luna/discover/mix（App 体系），
  // 其中多数歌单 ID 不存在于 open 体系，open /playlist/detail/ 直接报 err_no 28001035
  // （实测 8 个热门歌单 7 个失败、1 个恰好可用，对应「好多打不开、个别能」）。
  // 回退到同体系的 /luna/playlist/detail（免签名、UA 即可）即可查回曲目。
  function mapAppTrack(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.type && raw.type !== 'track') return null;
    const entity = raw.entity || {};
    const t = (entity.track_wrapper && entity.track_wrapper.track) || entity.track || null;
    const id = String((t && t.id) || raw.id || '').trim();
    if (!/^\d{1,30}$/.test(id)) return null;
    const artists = Array.isArray(t && t.artists)
      ? t.artists
          .map((a) => String((a && a.name) || '').trim())
          .filter(Boolean)
          .join(' / ')
      : '';
    const album = (t && t.album) || {};
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String((t && t.name) || '未知歌曲'),
      artist: artists || '未知歌手',
      album: String(album.name || ''),
      durationMs: Number((t && t.duration) || 0) || 0,
      coverUrl: qishuiImage(album.url_cover),
      quality: 'flac',
      pluginExtra: {
        id,
        songId: id,
        songmid: id,
        trackId: id,
        track_id: id,
        vip: sdVipOf(t),
        albumId: album.id ? String(album.id) : undefined
      }
    };
  }

  async function fetchAppPlaylistDetail(playlistId, ownerHint) {
    const id = String(playlistId || '').trim();
    let cursor = '0';
    const seen = new Set();
    const tracks = [];
    const trackIds = new Set();
    let meta = null;
    for (let page = 0; page < 10; page++) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const data = await pcApiRequest(
        'POST',
        APP_API + '/luna/playlist/detail',
        { playlist_id: id, owner_id: String(ownerHint || ''), count: 50, cursor },
        null,
        'Luna/19.1.0 Android'
      );
      if (!data || typeof data !== 'object') break;
      if (!meta && data.playlist) {
        const pl = data.playlist;
        meta = {
          name: String(pl.title || '汽水歌单'),
          author: String((pl.owner && pl.owner.nickname) || '汽水音乐'),
          coverUrl: qishuiImage(pl.url_cover),
          description: String(pl.desc || '')
        };
      }
      const rows = Array.isArray(data.media_resources) ? data.media_resources : [];
      for (let i = 0; i < rows.length; i++) {
        const t = mapAppTrack(rows[i]);
        if (t && !trackIds.has(t.pluginExtra.id)) {
          trackIds.add(t.pluginExtra.id);
          tracks.push(t);
        }
      }
      const next = String(data.next_cursor || '');
      if (!data.has_more || !next || !rows.length) break;
      cursor = next;
    }
    return { meta, tracks };
  }

  async function fetchPlaylistDetail(playlistId, ownerHint, metaHint, force) {
    const id = String(playlistId || '').trim();
    const cached = cache.playlists[id];
    if (!force && cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const owner = String(ownerHint || playlistOwners[id] || '');
    const tracks = [];
    let playlistMeta = null;
    let openFailed = null;
    let cursor = '0';
    const seen = new Set();
    try {
      for (let page = 0; page < 15; page++) {
        if (seen.has(cursor)) break;
        seen.add(cursor);
        // Match V2 QishuiService: /playlist/detail/ uses client_token +
        // common_params.user_id (NOT bd-ticket-guard).
        const data = await platformPost(
          '/playlist/detail/',
          {
            playlist_id: id,
            owner_id: owner,
            count: 100,
            cursor,
            type: null
          },
          false
        );
        if (!playlistMeta && data.playlist) {
          playlistMeta = mapPlaylist(data.playlist);
        }
        const rows = Array.isArray(data.media_entities) ? data.media_entities : [];
        for (let i = 0; i < rows.length; i++) {
          const t = mapTrack(rows[i]);
          if (t) tracks.push(t);
        }
        const next = String(data.next_cursor || '');
        if (!data.has_more || !next || !rows.length) break;
        cursor = next;
      }
    } catch (err) {
      openFailed = err;
    }
    // SD-PLAYLIST-FALLBACK: open 接口报错（如 28001035，ID 不在 open 体系）或返回空时，
    // 回退到 App 体系 /luna/playlist/detail 查同一歌单，救回 discover/mix 来源的热门歌单。
    if (!tracks.length) {
      try {
        const fb = await fetchAppPlaylistDetail(id, owner);
        if (fb.tracks.length) {
          for (const t of fb.tracks) tracks.push(t);
          if (!playlistMeta && fb.meta) playlistMeta = fb.meta;
        }
      } catch (_) {}
    }
    if (!tracks.length && openFailed) {
      throw openFailed;
    }
    const out = {
      id,
      name: (playlistMeta && playlistMeta.name) || (metaHint && metaHint.name) || '汽水歌单',
      author: (playlistMeta && playlistMeta.author) || (metaHint && metaHint.author) || '汽水音乐',
      coverUrl: (playlistMeta && playlistMeta.coverUrl) || (metaHint && metaHint.coverUrl) || null,
      description:
        (playlistMeta && playlistMeta.description) || (metaHint && metaHint.description) || '',
      tracks
    };
    // SD-LIST-GUARD: 空结果不缓存。此前无条件缓存导致接口抖动产生的空歌单被固化 5 分钟，
    // 期间反复打开都为空、无法自愈（对应「好多专辑/歌单打不开、个别能」）。
    // 仅缓存有曲目的成功结果；空结果直接返回空页且不落缓存，下次打开会重新请求并自愈。
    if (tracks.length) {
      cache.playlists[id] = { data: out, expiresAt: Date.now() + 5 * 60 * 1000 };
    }
    return out;
  }

  async function fetchUserPlaylists() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先扫码登录汽水音乐');
    const result = [];
    const seen = Object.create(null);
    const specs = [
      { path: '/me/playlist/', key: 'playlists', body: { count: 100 }, required: true },
      {
        path: '/me/collection/mixed/',
        key: 'mixed_collections',
        body: { count: 100, item_types: ['playlist'] },
        required: false
      }
    ];
    for (let s = 0; s < specs.length; s++) {
      let cursor = '';
      const visited = new Set();
      try {
        for (let page = 0; page < 10; page++) {
          if (visited.has(cursor)) break;
          visited.add(cursor);
          const data = await platformPost(
            specs[s].path,
            Object.assign({}, specs[s].body, { cursor }),
            true,
            session
          );
          const rows = data[specs[s].key] || data.playlist_list || data.playlists;
          if (!Array.isArray(rows)) break;
          for (let i = 0; i < rows.length; i++) {
            const pl = mapPlaylist(rows[i]);
            if (pl && !seen[pl.id]) {
              seen[pl.id] = true;
              result.push(pl);
            }
          }
          if (!data.has_more || !data.next_cursor || !rows.length) break;
          cursor = String(data.next_cursor);
        }
      } catch (err) {
        if (specs[s].required) throw err;
      }
    }
    return result;
  }

  async function fetchLikedSongs() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先扫码登录汽水音乐');
    // Match V2 QishuiService: discover the type-1 liked playlist via /me/playlist/
    // then fetch tracks via /playlist/detail/ (client_token + user_id).
    let cursor = '';
    const visited = new Set();
    let fallbackPl = null;
    for (let page = 0; page < 10; page++) {
      if (visited.has(cursor)) break;
      visited.add(cursor);
      const data = await platformPost(
        '/me/playlist/',
        { count: 100, cursor },
        true,
        session
      );
      const rows = data.playlists || data.playlist_list;
      if (!Array.isArray(rows)) break;
      for (let i = 0; i < rows.length; i++) {
        const pl = mapPlaylist(rows[i]);
        if (!pl) continue;
        if (pl.type === '1') {
          const detail = await fetchPlaylistDetail(
            pl.id,
            pl.actionPayload && pl.actionPayload.ownerId,
            pl
          );
          return { playlist: pl, tracks: detail.tracks };
        }
        if (!fallbackPl && pl.name && pl.name.indexOf('喜欢') >= 0) {
          fallbackPl = pl;
        }
      }
      if (!data.has_more || !data.next_cursor || !rows.length) break;
      cursor = String(data.next_cursor);
    }
    if (fallbackPl) {
      const detail = await fetchPlaylistDetail(
        fallbackPl.id,
        fallbackPl.actionPayload && fallbackPl.actionPayload.ownerId,
        fallbackPl
      );
      return { playlist: fallbackPl, tracks: detail.tracks };
    }
    return { playlist: null, tracks: [] };
  }

  async function fetchRecentSongs() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先扫码登录汽水音乐');
    const data = await platformPost(
      '/me/recent-played/',
      { count: 100, cursor: '', media_type: 'track', scene: 'me_tab' },
      true,
      session
    );
    const rows = Array.isArray(data.media) ? data.media : [];
    const tracks = [];
    for (let i = 0; i < rows.length; i++) {
      const m = rows[i] && rows[i].media;
      if (!m || !m.track_entity) continue;
      const mapped = mapTrack(m);
      if (mapped) tracks.push(mapped);
    }
    return tracks;
  }

  async function fetchTrackDetail(songId) {
    // Match V2 QishuiService: /media/mget/ uses client_token + common_params.user_id.
    const data = await platformPost(
      '/media/mget/',
      {
        media_list: [{ id: String(songId), type: 'track' }],
        card_context: {}
      },
      false
    );
    const list = Array.isArray(data.media_list) ? data.media_list : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || !m.track_entity) continue;
      const mid = String(
        m.media_id || (m.track_entity.base_info && m.track_entity.base_info.id) || ''
      );
      if (mid === String(songId) || list.length === 1) {
        return m.track_entity;
      }
    }
    return null;
  }

  function qualityRankFromBitrate(bitrate, codecStr, defStr) {
    const lower = String(codecStr || '').toLowerCase() + ' ' + String(defStr || '').toLowerCase();
    if (lower.includes('spatial') || lower.includes('atmos')) return { wire: 'sky', rank: 820 };
    if (lower.includes('hires') || lower.includes('hi_res')) return { wire: 'hires', rank: 750 };
    if (lower.includes('flac') || lower.includes('lossless') || Number(bitrate) >= 600000) {
      return { wire: 'flac', rank: 600 };
    }
    if (lower.includes('high') || Number(bitrate) >= 240000) {
      return { wire: '320k', rank: 400 };
    }
    return { wire: '128k', rank: 200 };
  }

  function targetRankForQuality(q) {
    const lower = String(q || 'flac').toLowerCase();
    if (lower.includes('sky') || lower.includes('atmos') || lower.includes('spatial')) return 830;
    if (lower.includes('hires') || lower.includes('24bit') || lower.includes('master')) return 760;
    if (lower.includes('flac')) return 600;
    if (lower.includes('320')) return 400;
    return 200;
  }

  async function resolveNativeMedia(args) {
    const track = (args && args.track) || {};
    const extra = track.pluginExtra || {};
    const songId = String(
      (args && args.songId) ||
        extra.track_id ||
        extra.trackId ||
        extra.songmid ||
        extra.songId ||
        track.songId ||
        track.id ||
        ''
    )
      .replace(/^(sd|qs):/i, '')
      .trim();
    if (!/^\d{1,30}$/.test(songId)) return null;

    const detail = await fetchTrackDetail(songId);
    if (!detail) return null;
    const player = detail.player_info || {};
    const full = player.full || {};
    const vmi = full.video_model_info || {};
    const expireSec = Number(vmi.expire_at || 0);
    const expiresAt = expireSec > 1e9 ? expireSec * 1000 : undefined;

    const candidates = [];

    function collectItem(item, isUrlPlayerInfo) {
      if (!item || typeof item !== 'object') return;
      const url = String(
        isUrlPlayerInfo ? item.MainPlayUrl || item.BackupPlayUrl || '' : item.main_url || item.backup_url || ''
      ).trim();
      if (!isAllowedMediaUrl(url)) return;
      const encInfo = item.encrypt_info || {};
      const spadeA = String(
        encInfo.spade_a || encInfo.spadeA || item.SpadeA || item.spade_a || item.PlayAuth || ''
      ).trim();
      const encryptedFlag =
        encInfo.encrypt === true ||
        Number(encInfo.encrypt || 0) !== 0 ||
        Number(item.Encrypt || 0) !== 0 ||
        Boolean(spadeA);
      // Skip encrypted items that lack a valid spade_a key token.
      if (encryptedFlag && !spadeA) return;
      const bitrate = Number(item.bitrate || item.Bitrate || 0);
      const codec = item.codec_type || item.Codec || '';
      const def = item.definition || item.Definition || item.quality || '';
      const qInfo = qualityRankFromBitrate(bitrate, codec, def);
      const rawDur = Number(item.duration || item.Duration || 0);
      const itemDurMs = rawDur > 0 ? (rawDur > 10000 ? rawDur : rawDur * 1000) : 0;
      const trackDurMs = Number(track.durationMs || (detail.base_info && detail.base_info.duration) || 0);
      const isPreview = itemDurMs > 0 && trackDurMs > 45000 && itemDurMs < trackDurMs - 5000;
      candidates.push({
        url,
        bitrate,
        quality: qInfo.wire,
        rank: qInfo.rank,
        encrypted: encryptedFlag,
        spadeA: encryptedFlag ? spadeA : '',
        keyId: encInfo.kid ? String(encInfo.kid) : '',
        isPreview
      });
    }

    if (vmi.video_model) {
      let model = vmi.video_model;
      if (typeof model === 'string') {
        try {
          model = JSON.parse(model);
        } catch (_) {
          model = null;
        }
      }
      if (model && model.video_list) {
        const list = Array.isArray(model.video_list)
          ? model.video_list
          : Object.values(model.video_list);
        for (let i = 0; i < list.length; i++) collectItem(list[i], false);
      }
    }

    if (!candidates.length && vmi.url_player_info && isAllowedMediaUrl(vmi.url_player_info)) {
      try {
        const resp = await qishuiHttp(vmi.url_player_info);
        const d = resp.data || {};
        const rows =
          (d.Result && d.Result.Data && d.Result.Data.PlayInfoList) ||
          (d.data && d.data.PlayInfoList) ||
          d.PlayInfoList ||
          [];
        if (Array.isArray(rows)) {
          for (let i = 0; i < rows.length; i++) collectItem(rows[i], true);
        }
      } catch (_) {}
    }

    if (!candidates.length) return null;

    const reqQuality = String((args && args.quality) || 'flac').trim().toLowerCase();
    const targetRank = targetRankForQuality(reqQuality);
    const excludeUrls = new Set(
      Array.isArray(args && args.excludeAttempts)
        ? args.excludeAttempts.map((x) => (x && x.url ? String(x.url) : '')).filter(Boolean)
        : []
    );
    const available = candidates.filter((c) => !excludeUrls.has(c.url));
    if (!available.length) return null;
    const fullOnly = available.filter((c) => !c.isPreview);
    const pool = fullOnly.length ? fullOnly : available;

    // Sort: prefer highest rank <= targetRank (preferring unencrypted on tie),
    // otherwise closest available quality.
    pool.sort((a, b) => {
      const aOk = a.rank <= targetRank ? 1 : 0;
      const bOk = b.rank <= targetRank ? 1 : 0;
      if (aOk !== bOk) return bOk - aOk;
      if (a.rank !== b.rank) return b.rank - a.rank;
      if (a.encrypted !== b.encrypted) return a.encrypted ? 1 : -1;
      return b.bitrate - a.bitrate;
    });

    const chosen = pool[0];
    const out = {
      url: chosen.url,
      quality: chosen.quality,
      requestedQuality: reqQuality,
      wasQualityFallback: chosen.quality.toLowerCase() !== reqQuality,
      cacheKey: 'sd_' + songId + '_' + chosen.quality,
      ...(expiresAt ? { expiresAt } : {})
    };
    if (chosen.encrypted && chosen.spadeA) {
      out.encryption = {
        scheme: 'qishui-cenc',
        spadeA: chosen.spadeA,
        ...(chosen.keyId ? { keyId: chosen.keyId } : {})
      };
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Account Capability (Douyin QR Login + bd-ticket-guard Auto Renewal)
  // ---------------------------------------------------------------------------

  function maskId(raw) {
    const s = String(raw || '');
    if (s.length <= 4) return s;
    return s.slice(0, 2) + '****' + s.slice(-3);
  }

  function buildAccountSummary(session, revision) {
    const renewBeforeHours = getRenewBeforeHours();
    const loginMethods = [
      {
        id: 'qr',
        label: '抖音扫码登录',
        kind: 'qr',
        subtitle: '使用抖音 App 扫码授权汽水音乐并支持自动续期'
      },
      {
        id: 'web',
        label: '汽水网页登录 (Cookie)',
        kind: 'web',
        subtitle: '可选补充网页会话 Cookie，支持关注歌手与播放上报'
      },
      {
        id: 'cookie',
        label: '手动导入 Cookie',
        kind: 'cookie',
        subtitle: '粘贴含 sessionid 的汽水网页 Cookie'
      }
    ];
    if (!session) {
      return {
        loggedIn: false,
        status: 'loggedOut',
        supportsRenewal: true,
        canRenew: false,
        renewBeforeHours,
        revision: revision || '',
        loginMethods
      };
    }
    const user = session.user || {};
    const canRenew = Boolean(session.accessCode && session.guardKey && session.guardCert);
    const expiresSec = Math.floor(Number(session.expiresAtMs || 0) / 1000);
    const isExpired = expiresSec > 0 && expiresSec <= nowSec();
    const status = session.status === 'expired' || isExpired ? 'expired' : session.status || 'healthy';
    return {
      loggedIn: true,
      status,
      accountIdMasked: maskId(session.userId || user.id),
      nickname: String(user.nickname || '汽水用户'),
      avatarUrl: user.avatar || null,
      description: user.isVip ? '汽水音乐 VIP 会员' : '汽水音乐已登录',
      details: {
        '登录方式': '抖音扫码 (自动续期)',
        '会员状态': user.isVip ? 'VIP' : '普通用户',
        '续期能力': canRenew ? '支持自动续期（提前 ' + renewBeforeHours + ' 小时）' : '请重新扫码登录'
      },
      supportsRenewal: true,
      canRenew,
      expiresAt: expiresSec > 0 ? expiresSec : null,
      lastVerifiedAt: session.lastVerifiedAt || null,
      lastRenewedAt: session.lastRenewedAt || null,
      renewBeforeHours,
      revision: revision || '',
      loginMethods
    };
  }

  const accountApi = {
    async getSummary() {
      const { session, revision } = await loadSessionWithRev();
      return buildAccountSummary(session, revision);
    },

    async startLogin(args) {
      const m = String((args && args.method) || 'qr').toLowerCase();
      if (m === 'web') {
        return {
          webAuth: {
            sessionId: 'sd_web_' + Date.now(),
            title: '汽水音乐网页登录',
            url: 'https://music.douyin.com/',
            userAgent: WEB_UA,
            desktopMode: true,
            captureDomains: ['https://music.douyin.com/', 'https://api.qishui.com/', 'https://www.qishui.com/'],
            requiredCookies: ['sessionid', 'sessionid_ss'],
            completeActionId: 'completePcWebLogin',
            helperText: '请在汽水音乐网页版完成登录后点击右上角「完成登录」'
          }
        };
      }
      if (m === 'cookie') {
        return {
          formAuth: {
            sessionId: 'sd_cookie_' + Date.now(),
            title: '导入汽水音乐网页 Cookie',
            subtitle: '粘贴包含 sessionid / sessionid_ss 的汽水网页 Cookie',
            allowPasteFieldKey: 'cookie',
            submitActionId: 'completePcCookieLogin',
            submitLabel: '验证并保存',
            fields: [
              { key: 'cookie', label: '汽水网页 Cookie', placeholder: 'sessionid=...; sid_tt=...', multiline: true }
            ]
          }
        };
      }
      const url = 'https://open.douyin.com/oauth/get_qrcode/?' + buildQuery(qrParams());
      const resp = await qishuiHttp(url);
      const data = (resp.data && resp.data.data) || {};
      const token = String(data.token || '').trim();
      const image = String(data.qrcode || '').trim();
      if (!token || !image) {
        return { toast: '获取汽水音乐抖音登录二维码失败，请稍后重试' };
      }
      const sid = 'sd_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
      qrSessions[sid] = {
        token,
        expiresAt: Date.now() + 5 * 60 * 1000
      };
      return {
        qrAuth: {
          sessionId: sid,
          title: '汽水音乐 · 抖音扫码登录',
          subtitle: '请打开抖音 App 扫一扫确认授权登录',
          qrData: '',
          qrImageBase64: image,
          pollActionId: 'account.pollLogin'
        }
      };
    },

    async pollLogin(args) {
      const sid = String((args && args.sessionId) || '');
      const pending = qrSessions[sid];
      if (!pending || Date.now() > pending.expiresAt) {
        delete qrSessions[sid];
        return { status: 'expired', message: '二维码已过期，请刷新重试' };
      }
      const url =
        'https://open.douyin.com/oauth/check_qrcode/?' +
        buildQuery(
          Object.assign(qrParams(), {
            token: pending.token,
            timestamp: String(Date.now())
          })
        );
      const resp = await qishuiHttp(url);
      const data = (resp.data && resp.data.data) || {};
      const st = String(data.status || '');
      if (st === 'new') {
        return { status: 'waiting', message: '请使用抖音 App 扫码登录' };
      }
      if (st === 'scanned') {
        return { status: 'scanned', message: '已扫码，请在抖音 App 中确认授权' };
      }
      if (st === 'expired' || st === 'refused') {
        delete qrSessions[sid];
        return {
          status: 'expired',
          message: st === 'refused' ? '已拒绝授权，请重新扫码' : '二维码已过期'
        };
      }
      if (st !== 'confirmed') {
        return { status: 'waiting', message: '等待确认中…' };
      }
      const authCode = String(data.code || data.auth_code || '').trim();
      if (!authCode) {
        return { status: 'error', message: '抖音未返回授权码，请重试' };
      }
      const deviceId = getDeviceId();
      const accessUrl = buildApiUrl(
        'open.qishui.com',
        PREFIX + '/access/code/get/',
        { auth_code: authCode },
        deviceId
      );
      const accessResp = await qishuiHttp(accessUrl);
      const access = (accessResp.data && accessResp.data.data) || accessResp.data || {};
      const guard = host.utils.crypto.ecP256CreateGuard('bd-ticket-guard');
      const cred = await exchangeTicket(access, {
        key: guard.key,
        csr: guard.csr,
        deviceId
      });
      const user = await fetchUserProfile(cred);
      const now = nowSec();
      const session = Object.assign(cred, {
        userId: user.id,
        user,
        status: 'healthy',
        lastVerifiedAt: now,
        lastRenewedAt: now
      });
      await saveSession(session);
      await invalidateContentSnapshots();
      delete qrSessions[sid];
      return {
        status: 'authenticated',
        message: '登录成功：' + user.nickname,
        accountChanged: true
      };
    },

    async checkHealth() {
      const { session, revision } = await loadSessionWithRev();
      if (!session) {
        return {
          outcome: 'unavailable',
          message: '尚未登录汽水音乐',
          summary: buildAccountSummary(null, revision)
        };
      }
      // Opportunistically renew if within renewal window.
      if (Number(session.expiresAtMs || 0) < Date.now() + 3600000) {
        return accountApi.renew({ force: true });
      }
      try {
        const user = await fetchUserProfile(session);
        const updated = Object.assign({}, session, {
          userId: user.id,
          user,
          status: 'healthy',
          lastVerifiedAt: nowSec()
        });
        await saveSession(updated);
        const next = await loadSessionWithRev();
        return {
          outcome: 'success',
          message: '汽水账号登录态正常（' + user.nickname + '）',
          summary: buildAccountSummary(next.session, next.revision)
        };
      } catch (err) {
        if (err && err.authRequired) {
          const expiredSession = Object.assign({}, session, { status: 'expired' });
          await saveSession(expiredSession);
          const next = await loadSessionWithRev();
          return {
            outcome: 'needs_login',
            message: '汽水授权已失效，请重新扫码登录',
            summary: buildAccountSummary(next.session, next.revision)
          };
        }
        return {
          outcome: 'failed',
          message: '检查汽水登录态失败：' + ((err && err.message) || err),
          summary: buildAccountSummary(session, revision)
        };
      }
    },

    async renew(args) {
      const { session, revision } = await loadSessionWithRev();
      if (!session) {
        return {
          outcome: 'unavailable',
          message: '尚未登录汽水音乐',
          summary: buildAccountSummary(null, revision)
        };
      }
      if (!session.accessCode || !session.guardKey || !session.guardCert) {
        return {
          outcome: 'needs_login',
          message: '缺少续期票据，请重新扫码登录',
          summary: buildAccountSummary(session, revision)
        };
      }
      const force = Boolean(args && args.force);
      const renewWindowMs = getRenewBeforeHours() * 3600 * 1000;
      if (!force && Number(session.expiresAtMs || 0) > Date.now() + renewWindowMs) {
        return {
          outcome: 'skipped',
          message: '汽水凭证仍在有效期内，暂无需续期',
          summary: buildAccountSummary(session, revision)
        };
      }
      try {
        const refreshUrl = buildApiUrl(
          'open.qishui.com',
          PREFIX + '/access/code/refresh/',
          { access_code: session.accessCode },
          session.deviceId
        );
        const refreshResp = await qishuiHttp(refreshUrl);
        const access = Object.assign(
          {},
          (refreshResp.data && refreshResp.data.data) || refreshResp.data || {}
        );
        if (!access.open_id && !access.open_uid) {
          access.open_id = session.openId || '';
        }
        const nextCred = await exchangeTicket(access, {
          key: session.guardKey,
          cert: session.guardCert,
          deviceId: session.deviceId
        });
        const user = await fetchUserProfile(nextCred);
        const now = nowSec();
        const updated = Object.assign(nextCred, {
          userId: user.id,
          user,
          status: 'healthy',
          lastVerifiedAt: now,
          lastRenewedAt: now
        });
        await saveSession(updated);
        const next = await loadSessionWithRev();
        return {
          outcome: 'renewed',
          message: '汽水音乐登录凭证已续期成功',
          summary: buildAccountSummary(next.session, next.revision)
        };
      } catch (err) {
        if (err && err.authRequired) {
          // Verify whether the current ticket is still valid before marking
          // the session expired (e.g. if access_code refresh failed early).
          if (Number(session.expiresAtMs || 0) > Date.now() + 60000) {
            try {
              const user = await fetchUserProfile(session);
              const stillHealthy = Object.assign({}, session, {
                userId: user.id,
                user,
                status: 'healthy',
                lastVerifiedAt: nowSec()
              });
              await saveSession(stillHealthy);
              const nextOk = await loadSessionWithRev();
              return {
                outcome: 'success',
                message: '当前汽水登录态仍有效（' + user.nickname + '）',
                summary: buildAccountSummary(nextOk.session, nextOk.revision)
              };
            } catch (_) {}
          }
          const expiredSession = Object.assign({}, session, { status: 'expired' });
          await saveSession(expiredSession);
          const next = await loadSessionWithRev();
          return {
            outcome: 'needs_login',
            message: '汽水续期令牌已过期，请重新扫码登录',
            summary: buildAccountSummary(next.session, next.revision)
          };
        }
        return {
          outcome: 'failed',
          message: '汽水续期暂时失败，原凭证已保留：' + ((err && err.message) || err),
          summary: buildAccountSummary(session, revision)
        };
      }
    },

    async logout() {
      await saveSession(null);
      await invalidateContentSnapshots();
      return { outcome: 'success', message: '已退出汽水音乐登录' };
    }
  };

  // ---------------------------------------------------------------------------
  // SDUI Pages (strictly using SduiBlockType: hero_banner, media_list, etc.)
  // ---------------------------------------------------------------------------

  function mapTracksToSduiItems(tracks, playActionId, basePayload) {
    return (tracks || []).map((t, idx) => ({
      id: t.id,
      title: t.title,
      subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
      coverUrl: t.coverUrl,
      actionId: playActionId,
      payload: Object.assign({ index: idx }, basePayload || {}),
      presentation: {
        rank: idx + 1,
        badges: [].concat(
          t.trend ? [{ text: t.trend }] : [],
          [{ text: (t.pluginExtra && t.pluginExtra.qualityLabel) || '汽水' }]
        )
      }
    }));
  }

  function buildTrackPage(id, title, subtitle, tracks, playActionId, basePayload, meta) {
    const blocks = [];
    if (meta && (meta.coverUrl || meta.description)) {
      blocks.push({
        id: id + '_hero',
        type: 'hero_banner',
        title,
        subtitle: meta.description || subtitle,
        items: [
          {
            id: id + '_hero_item',
            title,
            subtitle: meta.description || subtitle,
            coverUrl: meta.coverUrl || (tracks[0] ? tracks[0].coverUrl : null),
            actionId: tracks.length ? playActionId : undefined,
            payload: Object.assign({ index: 0 }, basePayload || {})
          }
        ]
      });
    }
    if (tracks && tracks.length) {
      blocks.push({
        id: id + '_list',
        type: (meta && meta.ranked) ? 'ranked_list' : 'media_list',
        title: '曲目列表（共 ' + tracks.length + ' 首）',
        items: mapTracksToSduiItems(tracks, playActionId, basePayload)
      });
    } else {
      blocks.push({
        id: id + '_empty',
        type: 'empty_state',
        title: '暂无歌曲',
        subtitle: '当前列表没有可展示的曲目'
      });
    }
    return {
      id,
      title,
      subtitle,
      headerActions: tracks && tracks.length
        ? [
            {
              id: playActionId,
              label: '播放全部',
              iconName: 'play_fill',
              isPrimary: true,
              payload: Object.assign({ index: 0 }, basePayload || {})
            }
          ]
        : [],
      blocks
    };
  }

  // SD-DETAIL-GUARD: 详情加载失败时给出明确提示与重试，而不是静默的「暂无歌曲」。
  // 重试直接用原 actionId + 原 payload 重新进入，不缓存失败结果，可自愈。
  function buildDetailErrorPage(id, title, err, retryActionId, retryPayload) {
    const reason = err && err.message ? String(err.message) : '加载失败，请稍后重试';
    return {
      id,
      title,
      subtitle: '加载失败',
      headerActions: [
        { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} },
        { id: retryActionId, label: '重试', iconName: 'refresh', payload: retryPayload || {} }
      ],
      blocks: [
        {
          id: id + '_error',
          type: 'empty_state',
          title: '内容加载失败',
          subtitle: reason + '。可点击右上角「重试」。'
        }
      ]
    };
  }

  function buildRootPage(session, modes, selectedScene, selectedSceneName, feedTracks, playlists) {
    const blocks = [];
    const activeLabel = selectedSceneName || '默认漫游';
    const coverPreview = (feedTracks && feedTracks[0] && feedTracks[0].coverUrl) || null;

    if (session && session.user) {
      // SD-UI-COMPACT: 原 grouped_cards(2列×6项) 竖向占三行屏高，改为单行横滑货架。
      blocks.push({
        id: 'sd_mine_shortcuts',
        type: 'horizontal_shelf',
        title: '我的汽水',
        items: [
          {
            id: 'sd_roam_start',
            title: '音乐漫游',
            subtitle: activeLabel + ' · 点击即放无限续播',
            coverUrl: coverPreview,
            actionId: 'playFeedTrack',
            payload: { sceneId: selectedScene || '', index: 0 },
            presentation: { badges: [{ text: '点击即放' }] }
          },
          {
            id: 'sd_liked',
            title: '我喜欢的音乐',
            subtitle: '汽水红心歌单',
            actionId: 'openLiked',
            payload: {},
            presentation: { badges: [{ text: '红心' }] }
          },
          {
            id: 'sd_my_playlists',
            title: '我的歌单',
            subtitle: '自建与收藏歌单',
            actionId: 'openUserPlaylists',
            payload: {},
            presentation: { badges: [{ text: '歌单' }] }
          },
          {
            id: 'sd_recent',
            title: '最近播放',
            subtitle: '汽水播放记录',
            actionId: 'openRecent',
            payload: {},
            presentation: { badges: [{ text: '历史' }] }
          },
          {
            id: 'sd_charts_btn',
            title: '官方排行榜',
            subtitle: '热歌/新歌/欧美',
            actionId: 'openCharts',
            payload: {},
            presentation: { badges: [{ text: '榜单' }] }
          },
          {
            id: 'sd_col_albums_btn',
            title: '收藏专辑',
            subtitle: '汽水收藏专辑',
            actionId: 'openCollectedAlbums',
            payload: {},
            presentation: { badges: [{ text: '专辑' }] }
          }          ,
          {
            id: 'sd_kids_btn',
            title: '儿童专区',
            subtitle: '官方儿童歌单与精选',
            actionId: 'openKids',
            payload: { mode: 'hot', page: 1 },
            presentation: { badges: [{ text: '儿童专区' }] }
          }
        ]
      });
    } else {
      blocks.push({
        id: 'sd_kids_guest_entry',
        type: 'horizontal_shelf',
        title: '发现更多',
        items: [{
          id: 'sd_kids_btn', title: '儿童专区', subtitle: '官方儿童歌单与精选',
          actionId: 'openKids', payload: { mode: 'hot', page: 1 },
          presentation: { badges: [{ text: '儿童专区' }] }
        }]
      });
      blocks.push({
        id: 'sd_login_banner',
        type: 'hero_banner',
        title: '登录汽水音乐（抖音扫码）',
        subtitle: '登录后可同步红心/歌单/最近播放，并解锁账号高品质与自动续期',
        items: [
          {
            id: 'sd_login_hero',
            title: '抖音扫码登录汽水音乐',
            subtitle: '同步我喜欢的音乐、歌单与最近播放，支持自动续期',
            coverUrl: coverPreview,
            actionId: 'startQrLogin',
            payload: {},
            presentation: { badges: [{ text: '抖音扫码' }] }
          }
        ]
      });
      blocks.push({
        id: 'sd_roam_card_guest',
        type: 'grouped_cards',
        title: '汽水漫游电台',
        columns: 3,
        items: [
          {
            id: 'sd_roam_start_guest',
            title: '开启音乐漫游',
            subtitle: activeLabel + ' · 点击即放无限续播',
            coverUrl: coverPreview,
            actionId: 'playFeedTrack',
            payload: { sceneId: selectedScene || '', index: 0 },
            presentation: { badges: [{ text: '点击即放' }] }
          },
          {
            id: 'sd_login_card_guest',
            title: '抖音扫码登录',
            subtitle: '解锁红心歌单与播放历史',
            actionId: 'startQrLogin',
            payload: {},
            presentation: { badges: [{ text: '登录' }] }
          },
          {
            id: 'sd_charts_guest',
            title: '官方排行榜',
            subtitle: '热歌榜/新歌榜/欧美榜',
            actionId: 'openCharts',
            payload: {},
            presentation: { badges: [{ text: '榜单' }] }
          }
        ]
      });
    }

    const modeChips = [
      {
        id: 'default',
        label: '默认漫游',
        selected: !selectedScene,
        actionId: 'selectFeedMode',
        payload: { sceneId: '', sceneName: '默认漫游' }
      }
    ].concat(
      (modes || []).slice(0, 16).map((m) => ({
        id: m.id,
        label: m.name,
        selected: String(selectedScene || '') === String(m.id),
        actionId: 'selectFeedMode',
        payload: { sceneId: m.id, sceneName: m.name }
      }))
    );

    blocks.push({
      id: 'sd_feed_modes',
      type: 'chips_bar',
      title: '音乐漫游模式（当前：' + activeLabel + '）',
      chips: modeChips
    });

    blocks.push({
      id: 'sd_pref_modes',
      type: 'chips_bar',
      title: '漫游口味偏好',
      chips: [
        { id: 'pref_default', label: '均衡推荐', selected: !activePrefMode, actionId: 'selectPrefMode', payload: { prefMode: '' } },
        { id: 'pref_familiar', label: '熟悉口味', selected: activePrefMode === 'familiar', actionId: 'selectPrefMode', payload: { prefMode: 'familiar' } },
        { id: 'pref_fresh', label: '发现新鲜', selected: activePrefMode === 'fresh', actionId: 'selectPrefMode', payload: { prefMode: 'fresh' } }
      ]
    });

    if (feedTracks && feedTracks.length) {
      blocks.push({
        id: 'sd_feed_tracks',
        type: 'media_list',
        title: '汽水漫游推荐 · ' + activeLabel + '（无线续播）',
        items: mapTracksToSduiItems(feedTracks, 'playFeedTrack', {
          sceneId: selectedScene || '',
          sceneName: activeLabel
        })
      });
    } else {
      // SD-PARTIAL-RENDER: 推荐一路挂起/失败时给出可见提示而不是悄悄消失。
      blocks.push({
        id: 'sd_feed_empty',
        type: 'empty_state',
        title: '漫游推荐暂未加载',
        subtitle: (selectedScene ? '「' + activeLabel + '」模式' : '漫游') + '暂时没有返回内容（网络较慢或请求超时）。后台仍在继续加载，点右上角刷新可立即重试。'
      });
    }

    if (playlists && playlists.length) {
      blocks.push({
        id: 'sd_hot_playlists',
        type: 'horizontal_shelf',
        title: '热门歌单广场',
        items: playlists.slice(0, 18).map((pl) => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author || '汽水音乐',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: pl.actionPayload,
          presentation: { badges: [{ text: '歌单' }] }
        }))
      });
    }

    return {
      id: 'sd_library_' + (selectedScene || 'default'),
      title: '汽水音乐',
      subtitle: (session && session.user ? session.user.nickname : '音乐漫游与歌单') + ' · v' + SD_VERSION,
      headerActions: [
        {
          id: 'playFeedTrack',
          label: '开启漫游',
          iconName: 'radio',
          isPrimary: true,
          payload: { sceneId: selectedScene || '', sceneName: activeLabel, index: 0 }
        }
      ],
      blocks
    };
  }

  function convertKrcToLrc(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const m = /^\[(\d+),(\d+)\](.*)$/.exec(lines[i].trim());
      if (!m) {
        if (lines[i].trim()) out.push(lines[i]);
        continue;
      }
      const startMs = Number(m[1]) || 0;
      const mins = Math.floor(startMs / 60000);
      const secs = Math.floor((startMs % 60000) / 1000);
      const ms = startMs % 1000;
      const ts =
        '[' +
        String(mins).padStart(2, '0') +
        ':' +
        String(secs).padStart(2, '0') +
        '.' +
        String(ms).padStart(3, '0') +
        ']';
      const text = m[3].replace(/<\d+,\d+,\d+>/g, '').trim();
      out.push(ts + text);
    }
    return out.join('\n').trim();
  }

  // ---------------------------------------------------------------------------
  // Exported Plugin Hooks
  // ---------------------------------------------------------------------------

  let lastFeedTracks = [];
  let lastSceneId = '';
  // SD-SNAP: 上次成功的发现页/曲库页内容快照（内存 + KV）。宿主定期自动重拉/重建实例时
  // 毫秒级先回快照内容、后台刷新，不再依赖当次网络/存储是否及时，避免一直卡骨架屏。
  let homeSnapshot = null; // {feedTracks, playlists, at}
  let libSnapshot = null;  // {key, feedTracks, playlists, modes, user, at}
  let homeSnapshotRefresh = null;
  let libSnapshotRefresh = null;
  // SD-LAST-GOOD: 最后一次成功渲染的完整结果（内存）。硬墙钟超时/冷 VM 无快照时用它秒回，
  // 保证宿主永不因等数据而卡骨架屏；后台网络续跑落 KV，下次重拉即刷新为真内容。
  let lastGoodHomeSections = null;
  let lastGoodLibPage = null;
  const HOME_SNAP_FRESH_MS = 60 * 1000;

  function sdNumericTrackId(track) {
    if (!track) return '';
    const extra = track.pluginExtra || {};
    const raw = String(extra.track_id || extra.trackId || extra.songId || track.id || '');
    return raw.replace(/^(sd|qs):/i, '').trim();
  }

  function normalizeFeedSession(session) {
    if (!session) return null;
    session.ids = Array.isArray(session.ids) ? session.ids.map(String).filter(Boolean) : [];
    session.prefetch =
      session.prefetch && Array.isArray(session.prefetch.tracks) && session.prefetch.tracks.length
        ? session.prefetch
        : null;
    session.inFlight = session.inFlight || null;
    return session;
  }

  function rememberFeedQueueSession(session, persist) {
    if (!session || !session.sid) return Promise.resolve();
    feedQueueSessions[session.sid] = session;
    activeFeedSid = session.sid;
    if (!persist) return Promise.resolve();
    return kvSetJsonWait(FEED_QUEUE_KV, {
      sid: session.sid,
      sceneId: String(session.sceneId || ''),
      ids: (session.ids || []).slice(),
      at: Date.now()
    }, FEED_QUEUE_TTL);
  }

  async function recoverActiveFeedSession(sceneIdHint) {
    if (activeFeedSid && feedQueueSessions[activeFeedSid]) return feedQueueSessions[activeFeedSid];
    const entry = await raceTimeout(kvGetJsonRaw(FEED_QUEUE_KV), 700, null);
    const d = entry && entry.data;
    if (!d || !d.sid) return null;
    if (sceneIdHint !== undefined && sceneIdHint !== null && String(d.sceneId || '') !== String(sceneIdHint || '')) {
      return null;
    }
    let s = feedQueueSessions[d.sid];
    if (!s) {
      s = normalizeFeedSession({
        sid: String(d.sid),
        sceneId: String(d.sceneId || ''),
        ids: Array.isArray(d.ids) ? d.ids.slice() : [],
        prefetch: null,
        inFlight: null
      });
      feedQueueSessions[d.sid] = s;
    }
    activeFeedSid = s.sid;
    return s;
  }

  // 后台预取下一批 15 首推荐（同一会话单飞；成功后写内存 + KV，供 nextFeedBatch 零等待消费）。
  function ensureFeedPrefetch(session) {
    if (!session) return Promise.resolve(null);
    if (session.prefetch && session.prefetch.tracks && session.prefetch.tracks.length) {
      return Promise.resolve(session.prefetch);
    }
    if (session.inFlight) return session.inFlight;
    const sid = session.sid;
    const sceneId = String(session.sceneId || '');
    const task = (async () => {
      let tracks = [];
      try {
        const res = await fetchFeedSongs(sceneId, false, 15);
        tracks = res && Array.isArray(res.tracks) ? res.tracks : [];
      } catch (_) {
        tracks = [];
      }
      const payload = tracks.length ? { tracks: tracks.slice(), at: Date.now() } : null;
      session.inFlight = null;
      if (payload) session.prefetch = payload;
      if (payload) await kvSetJsonWait(FEED_PREFETCH_KV_PREFIX + sid, payload, FEED_QUEUE_TTL);
      return payload;
    })();
    session.inFlight = task;
    return task;
  }

  async function consumeFeedPrefetch(session, sid) {
    if (session && session.prefetch && session.prefetch.tracks && session.prefetch.tracks.length) {
      const tracks = session.prefetch.tracks.slice();
      session.prefetch = null;
      return tracks;
    }
    if (session && session.inFlight) {
      const r = await raceTimeout(Promise.resolve(session.inFlight).catch(() => null), 3000, null);
      if (r && r.tracks && r.tracks.length) {
        session.prefetch = null;
        return r.tracks.slice();
      }
    }
    const keySid = (session && session.sid) || sid;
    if (keySid) {
      const entry = await raceTimeout(kvGetJsonRaw(FEED_PREFETCH_KV_PREFIX + keySid), 700, null);
      const d = entry && entry.data;
      if (d && Array.isArray(d.tracks) && d.tracks.length) {
        try {
          const r = host.storage.kvDelete('sd_kv_' + FEED_PREFETCH_KV_PREFIX + keySid);
          if (r && typeof r.catch === 'function') r.catch(() => {});
        } catch (_) {}
        if (session) session.prefetch = null;
        return d.tracks.slice();
      }
    }
    return null;
  }

  // onScrobble 回调：播到最后 2 首时触发预取（最多等 5s 确保 KV 落盘后再返回；
  // 宿主若在回调后销毁 VM，预取结果仍保留在 KV；失败静默，不影响播放与上报）。
  async function maybePrefetchNextFeedBatch(track) {
    try {
      const curId = sdNumericTrackId(track);
      if (!curId) return;
      let session = activeFeedSid ? feedQueueSessions[activeFeedSid] : null;
      if (!session) session = await recoverActiveFeedSession();
      if (!session) return;
      const ids = session.ids || [];
      if (!ids.length) return;
      const idx = ids.indexOf(curId);
      if (idx < 0 || idx < ids.length - 2) return;
      if (session.prefetch && session.prefetch.tracks && session.prefetch.tracks.length) return;
      if (session.inFlight) {
        await raceTimeout(Promise.resolve(session.inFlight).catch(() => null), 5000, null);
        return;
      }
      // 上一个 VM 实例可能已预取并落盘
      const cached = await raceTimeout(kvGetJsonRaw(FEED_PREFETCH_KV_PREFIX + session.sid), 700, null);
      const cd = cached && cached.data;
      if (cd && Array.isArray(cd.tracks) && cd.tracks.length) {
        session.prefetch = { tracks: cd.tracks.slice(), at: Number(cd.at) || 0 };
        return;
      }
      const task = ensureFeedPrefetch(session);
      await raceTimeout(task, 5000, null);
    } catch (_) {}
  }

  function buildHomeSectionsList(feedTracks, playlists) {
    const sections = [];
    const tracks = Array.isArray(feedTracks) ? feedTracks : [];
    if (tracks.length) {
      sections.push({
        id: 'sd.feed',
        type: 'horizontal_shelf',
        title: '汽水音乐 · 漫游推荐',
        items: tracks.slice(0, 10).map((t, idx) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist,
          coverUrl: t.coverUrl,
          actionId: 'playFeedTrack',
          payload: { sceneId: '', index: idx },
          presentation: { badges: [{ text: (t.pluginExtra && t.pluginExtra.qualityLabel) || '汽水' }] }
        }))
      });
    }
    const pls = Array.isArray(playlists) ? playlists : [];
    if (pls.length) {
      sections.push({
        id: 'sd.playlists',
        type: 'horizontal_shelf',
        title: '汽水音乐 · 热门歌单',
        items: pls.slice(0, 10).map((pl) => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author || '汽水音乐',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: pl.actionPayload,
          presentation: { badges: [{ text: '歌单' }] }
        }))
      });
    }
    // SD-EMPTY-SECTION: 绝不返回裸 []。宿主把空 sections 当作「内容还没到」而持续显示骨架屏，
    // 这正是「卡几分钟、点刷新才出」的成因之一。返回明确的空态 section 让宿主结束骨架屏。
    if (!sections.length) {
      sections.push({
        id: 'sd_home_empty',
        type: 'empty_state',
        title: '暂无推荐内容',
        subtitle: '网络较慢或尚未登录。点右上角刷新可重试，重试会读取已缓存的推荐。'
      });
    }
    return sections;
  }

  // SD-KV-SLIM: 快照只保留渲染/播放所需字段，压缩到原来的 1/3 左右（减少 KV 写入量与分片数）。
  function slimTrack(t) {
    if (!t || !t.id) return null;
    return {
      id: String(t.id),
      sourceId: t.sourceId || SOURCE_ID,
      title: String(t.title || ''),
      artist: String(t.artist || ''),
      album: String(t.album || ''),
      durationMs: Number(t.durationMs) || 0,
      coverUrl: t.coverUrl || null,
      quality: t.quality || 'flac',
      pluginExtra: Object.assign({}, t.pluginExtra || {})
    };
  }
  function slimPlaylist(pl) {
    if (!pl || !pl.id) return null;
    const ap = pl.actionPayload || {};
    return {
      id: String(pl.id),
      sourceId: pl.sourceId || SOURCE_ID,
      name: String(pl.name || '汽水歌单'),
      author: String(pl.author || '汽水音乐'),
      coverUrl: pl.coverUrl || null,
      actionId: 'openPlaylist',
      actionPayload: {
        playlistId: String(ap.playlistId || pl.id),
        ownerId: String(ap.ownerId || ''),
        name: String(ap.name || pl.name || '汽水歌单'),
        coverUrl: pl.coverUrl || ap.coverUrl || null,
        author: String(ap.author || pl.author || '汽水音乐')
      }
    };
  }
  function slimMode(m) {
    return { id: String((m && m.id) || ''), name: String((m && m.name) || ''), group: String((m && m.group) || '') };
  }

  async function saveHomeSnapshot(feedTracks, playlists) {
    const tracks = Array.isArray(feedTracks) ? feedTracks.map(slimTrack).filter(Boolean) : [];
    const pls = Array.isArray(playlists) ? playlists.slice(0, 10).map(slimPlaylist).filter(Boolean) : [];
    if (!tracks.length && !pls.length) return;
    homeSnapshot = { feedTracks: tracks, playlists: pls, at: Date.now() };
    await kvSetJsonWait('home_snapshot', { feedTracks: tracks, playlists: pls, at: homeSnapshot.at }, 24 * 60 * 60 * 1000);
  }

  let homeNetJob = null;
  // 首页网络拉取（发现页 feed + 热门歌单）：与 KV 快照读取并行，谁先有数据用谁；
  // 单飞合并，快照命中后的后台刷新与首次冷加载共用同一任务。
  function loadHomeDataFromNetwork(feedMs, listMs) {
    if (homeNetJob && Date.now() - homeNetJob.at < 9000) return homeNetJob.promise;
    const job = { at: Date.now(), promise: null };
    const feedLimit = Math.max(1000, Number(feedMs) || 4000);
    const listLimit = Math.max(1000, Number(listMs) || 2000);
    job.promise = Promise.all([
      raceTimeout(
        fetchFeedSongs('', true, 15).then(function (v) { return { ok: true, v: v }; }).catch(function () { return { ok: false }; }),
        feedLimit,
        { ok: false }
      ),
      raceTimeout(
        fetchHotPlaylists().then(function (v) { return { ok: true, v: v }; }).catch(function () { return { ok: false }; }),
        listLimit,
        { ok: false }
      )
    ]).then(function (res) {
      let tracks = [];
      let pls = [];
      if (res[0] && res[0].ok && res[0].v) tracks = res[0].v.tracks || [];
      if (res[1] && res[1].ok && Array.isArray(res[1].v)) pls = res[1].v;
      if (!tracks.length && !pls.length) return { tracks: [], playlists: [] };
      return saveHomeSnapshot(tracks, pls).catch(function () {}).then(function () {
        return { tracks: tracks, playlists: pls };
      });
    }).then(function (v) {
      if (homeNetJob === job) homeNetJob = null;
      return v;
    }, function () {
      if (homeNetJob === job) homeNetJob = null;
      return { tracks: [], playlists: [] };
    });
    homeNetJob = job;
    return job.promise;
  }

  function refreshHomeSnapshotInBackground() {
    const cur = homeSnapshot;
    if (!cur) return;
    if (Date.now() - (cur.at || 0) < HOME_SNAP_FRESH_MS) return;
    loadHomeDataFromNetwork(8000, 6000).catch(function () {});
  }

  function libSnapKey(sceneId, prefMode) {
    return (sceneId ? String(sceneId) : 'default') + '|' + (prefMode ? String(prefMode) : 'default');
  }

  function snapshotUserOf(session) {
    const u = session && session.user;
    if (!u) return null;
    return {
      id: u.id ? String(u.id) : '',
      nickname: String(u.nickname || '汽水用户'),
      avatar: u.avatar || null,
      isVip: Boolean(u.isVip)
    };
  }

  function libSnapshotFromEntry(entry, key) {
    const d = entry && entry.data;
    if (!d || d.key !== key) return null;
    const snap = {
      key,
      feedTracks: Array.isArray(d.feedTracks) ? d.feedTracks : [],
      playlists: Array.isArray(d.playlists) ? d.playlists : [],
      modes: Array.isArray(d.modes) ? d.modes : [],
      user: d.user && typeof d.user === 'object' ? d.user : null,
      at: Number(d.at) || 0
    };
    if (!snap.feedTracks.length && !snap.playlists.length) return null;
    return snap;
  }

  async function saveLibSnapshot(key, data) {
    if (!data) return;
    const feedTracks = Array.isArray(data.feedRes && data.feedRes.tracks)
      ? data.feedRes.tracks.map(slimTrack).filter(Boolean)
      : [];
    const playlists = Array.isArray(data.playlists)
      ? data.playlists.slice(0, 18).map(slimPlaylist).filter(Boolean)
      : [];
    const modes = Array.isArray(data.modes)
      ? data.modes.slice(0, 24).map(slimMode).filter((m) => m.id)
      : [];
    if (!feedTracks.length && !playlists.length) return;
    libSnapshot = {
      key,
      feedTracks,
      playlists,
      modes,
      user: snapshotUserOf(data.session),
      at: Date.now()
    };
    await kvSetJsonWait('lib_snapshot', libSnapshot, 24 * 60 * 60 * 1000);
  }

  async function readLibSnapshot(key) {
    if (libSnapshot && libSnapshot.key === key) return libSnapshot;
    const entry = await raceTimeout(kvGetJsonRaw('lib_snapshot'), 1300, null);
    const snap = libSnapshotFromEntry(entry, key);
    if (!snap) return null;
    libSnapshot = snap;
    return snap;
  }

  const libNetJobs = Object.create(null);
  // 曲库页四路加载单飞：快照后台刷新与无快照前台网络请求共用，避免重复拉取。
  function loadLibraryDataShared(sceneId, prefMode) {
    const k = (sceneId ? String(sceneId) : '') + '|' + String(prefMode || '');
    const cur = libNetJobs[k];
    if (cur && Date.now() - cur.at < 9000) return cur.promise;
    const job = { at: Date.now(), promise: null };
    job.promise = loadLibraryData(sceneId, prefMode).then(
      function (d) {
        if (libNetJobs[k] === job) delete libNetJobs[k];
        return d;
      },
      function (e) {
        if (libNetJobs[k] === job) delete libNetJobs[k];
        throw e;
      }
    );
    libNetJobs[k] = job;
    return job.promise;
  }

  function refreshLibSnapshotInBackground(sceneId, prefMode, key) {
    if (libSnapshotRefresh) return;
    const cur = libSnapshot;
    if (!cur || cur.key !== key) return;
    if (Date.now() - (cur.at || 0) < HOME_SNAP_FRESH_MS) return;
    libSnapshotRefresh = (async () => {
      try {
        const data = await loadLibraryDataShared(sceneId, prefMode);
        if (data && data.feedRes && data.feedRes.tracks && data.feedRes.tracks.length) {
          await saveLibSnapshot(key, data);
        } else if (data && data.playlists && data.playlists.length) {
          await saveLibSnapshot(key, data);
        }
      } catch (_) {}
    })().then(
      () => { libSnapshotRefresh = null; },
      () => { libSnapshotRefresh = null; }
    );
  }

  // SD-SNAP-RACE: 快照读取（可能跨实例/分片，耗时不确定）与网络拉取赛跑：
  // - 快照先回（正常 <50ms）→ 立即返回快照，不启动网络；
  // - 快照读取超过 hedgeMs 仍未回 → 同时启动网络，谁先拿到有效数据用谁；
  // - 快照确认不存在/读取失败 → 立即转网络。
  // 这样即使宿主 storage 偶发变慢或网络挂起，也不会落在 600ms 截止的悬崖上。
  function snapshotOrNetwork(snapP, startNet, hedgeMs) {
    return new Promise(function (resolve) {
      let settled = false;
      let snapDone = false;
      let snapVal = null;
      let netStarted = false;
      let netDone = false;
      let netVal = null;
      let timer = null;
      function finish(kind, val) {
        if (settled) return;
        settled = true;
        if (timer) { clearTimeout(timer); timer = null; }
        resolve({ from: kind, value: val });
      }
      function startNetOnce() {
        if (netStarted || settled) return;
        netStarted = true;
        if (timer) { clearTimeout(timer); timer = null; }
        Promise.resolve().then(startNet).then(function (v) {
          netDone = true;
          netVal = v == null ? null : v;
          evaluate();
        }, function () {
          netDone = true;
          netVal = null;
          evaluate();
        });
      }
      function evaluate() {
        if (settled) return;
        if (snapVal) return finish('snap', snapVal);
        if (netVal) return finish('net', netVal);
        if (snapDone && !snapVal) startNetOnce();
        if (snapDone && netStarted && netDone) return finish('net', netVal);
      }
      timer = setTimeout(function () {
        timer = null;
        if (!settled && !netStarted) startNetOnce();
      }, Math.max(0, Number(hedgeMs) || 350));
      Promise.resolve(snapP).then(function (s) {
        snapDone = true;
        snapVal = s || null;
        evaluate();
      }, function () {
        snapDone = true;
        snapVal = null;
        evaluate();
      });
    });
  }

  async function invalidateContentSnapshots() {
    homeSnapshot = null;
    libSnapshot = null;
    homeSnapshotRefresh = null;
    libSnapshotRefresh = null;
    try {
      await raceReject(
        Promise.resolve().then(() => host.storage.kvDelete('sd_kv_home_snapshot')),
        400,
        'storage kvDelete timeout'
      ).catch(() => {});
    } catch (_) {}
    try {
      await raceReject(
        Promise.resolve().then(() => host.storage.kvDelete('sd_kv_lib_snapshot')),
        400,
        'storage kvDelete timeout'
      ).catch(() => {});
    } catch (_) {}
  }

  const SODA_MCS_URL = 'https://mcs.zijieapi.com/v1/json';
  const SODA_APPLOG_APP_ID = '386088';
  const SODA_APPLOG_CALLER = 'luna.desktop.client';
  const SODA_APPLOG_CHANNEL = 'official';
  const SODA_APPLOG_VERSION = '3.8.0';
  const SODA_PLAYED_MEDIA_MAX = 100;
  const sodaPlayedMediaRecords = [];
  let lastSdScrobbleAuthCheckAt = 0;

  function recordSodaPlayedMedia(trackId, durationMs, playedMs) {
    if (!trackId || playedMs <= 0) return;
    const item = {
      media_id: String(trackId),
      type: 'track',
      duration: Math.max(0, Math.floor(Number(durationMs || 0) / 1000)),
      played_mills: Math.max(0, Math.floor(Number(playedMs || 0)))
    };
    const existingIdx = sodaPlayedMediaRecords.findIndex(r => r.media_id === item.media_id);
    if (existingIdx >= 0) sodaPlayedMediaRecords.splice(existingIdx, 1);
    sodaPlayedMediaRecords.unshift(item);
    while (sodaPlayedMediaRecords.length > SODA_PLAYED_MEDIA_MAX) {
      sodaPlayedMediaRecords.pop();
    }
  }

  function getSodaPlayedMediaList(limit) {
    const cap = Math.max(1, Number(limit) || 30);
    return sodaPlayedMediaRecords.slice(0, cap);
  }

  function formatSodaSeconds(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return '0';
    const rounded = Math.round(sec * 1000) / 1000;
    return rounded % 1 === 0 ? String(Math.round(rounded)) : String(rounded);
  }

  function mapSodaEndReason(reason) {
    switch (String(reason || '').toLowerCase()) {
      case 'finished': return 'finished';
      case 'pause': return 'pause';
      case 'previous': return 'previous';
      case 'change_queue': return 'change_queue';
      default: return 'next';
    }
  }

  function isSodaPcAuthExpired(body) {
    if (!body || typeof body !== 'object') return false;
    const statusInfo = body.status_info && typeof body.status_info === 'object' ? body.status_info : {};
    const sc = Number(
      body.status_code || body.code || body.error_code || statusInfo.status_code || 0
    );
    if (AUTH_ERROR_CODES.has(sc) || sc === 401 || sc === 10007 || sc === 10010 || sc === 20001 || sc === 1000003) {
      return true;
    }
    const msg = String(body.message || body.status_msg || body.prompts || statusInfo.status_msg || '');
    return /未登录|登录.*失效|登录.*过期|not\s*login|session.*expired|auth.*expired/i.test(msg);
  }

  async function markSodaSessionExpired(session) {
    if (!session) return;
    try {
      await saveSession(Object.assign({}, session, { status: 'expired' }));
    } catch (_) {}
  }

  async function sendSodaApplog(session, isPlaying, events) {
    if (!Array.isArray(events) || !events.length) return false;
    const deviceId = getDeviceId();
    const userId = String((session && (session.userId || (session.user && session.user.id))) || '').trim();
    const loggedIn = Boolean(userId);
    const custom = JSON.stringify({
      pc_channel: SODA_APPLOG_CHANNEL,
      is_playing: isPlaying ? 1 : 0,
      background_type: 'foreground',
      user_login_status: loggedIn ? 1 : 0
    });
    const bodyStr = JSON.stringify({
      caller: SODA_APPLOG_CALLER,
      user: {
        user_unique_id: deviceId,
        user_type: 12,
        user_id: userId,
        user_is_auth: loggedIn,
        user_is_login: loggedIn,
        device_id: deviceId
      },
      header: {
        app_id: SODA_APPLOG_APP_ID,
        app_channel: SODA_APPLOG_CHANNEL,
        channel: SODA_APPLOG_CHANNEL,
        pc_channel: SODA_APPLOG_CHANNEL,
        app_version: SODA_APPLOG_VERSION,
        os_name: 'android',
        os_version: '13',
        ab_version: '',
        resolution: '',
        custom: custom
      },
      events: events
    });
    const resp = await host.net.request({
      url: SODA_MCS_URL,
      method: 'POST',
      timeoutMs: 10000,
      headers: {
        'Content-Type': 'application/json',
        'X-SS-STUB': host.utils.crypto.md5(bodyStr).toUpperCase(),
        'User-Agent': WEB_UA
      },
      body: bodyStr
    });
    return resp.statusCode >= 200 && resp.statusCode < 400;
  }

  function makeSodaApplogEvent(name, paramsObj) {
    return {
      event: name,
      params: JSON.stringify(paramsObj),
      time: nowSec()
    };
  }

  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const sd_KIDS_PAGE_SIZE = 20;
  const sd_KIDS_SPECS = {
    hot: { type: 'playlist', query: '儿歌' },
    new: { type: 'playlist', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌' }
  };

  const SD_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
  async function sd_kidsTrend(page, items) {
    try {
      if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
      const now = Date.now();
      const key = 'sd_kids_trend_' + page;
      let prev = null;
      try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
      if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= SD_KIDS_TREND_INTERVAL_MS) {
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

  async function sd_kidsFetch(mode, page) {
    const spec = sd_KIDS_SPECS[mode] || sd_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: sd_KIDS_PAGE_SIZE }).catch(() => ({}));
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
    if (out.list && out.list.length && out.rawTracks && out.rawTracks.length) await sd_kidsTrend(page, out.list);
    cachedKids[cacheKey] = out;
    return out;
  }

  function sd_buildKidsPage(mode, page, data) {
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
      id: 'sd_kids_sort_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_hot', label: '最热专辑', selected: kidsState.mode === 'hot', actionId: 'openKids', payload: { mode: 'hot', page: 1 } },
        { id: 'kids_new', label: '最新专辑', selected: kidsState.mode === 'new', actionId: 'openKids', payload: { mode: 'new', page: 1 } },
        { id: 'kids_songs', label: '儿歌榜', selected: kidsState.mode === 'songs', actionId: 'openKids', payload: { mode: 'songs', page: 1 } }
      ]
    };
    const blocks = [
    {
      id: 'sd_kids_mode_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_home', label: '发现页', selected: false, actionId: 'openRecommend', payload: {} },
        { id: 'kids_cur', label: '儿童专区', selected: true, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page } },
        { id: 'kids_charts', label: '排行榜', selected: false, actionId: 'openCharts', payload: {} }
      ]
    },
      sortChips
    ];
    if (list.length) {
      if (isSong) {
        blocks.push({
          id: 'sd_kids_songs',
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
          id: 'sd_kids_grid',
          type: 'dial_grid',
          title: modeLabel + '（第 ' + kidsState.page + ' 页）',
          columns: 3,
          items: list.map((p) => ({
            id: 'kpl_' + p.id,
            title: p.title,
            subtitle: p.playCount ? ('▶ ' + p.playCount) : p.artist,
            coverUrl: p.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: p.id, name: p.title, coverUrl: p.coverUrl, ownerId: (p.actionPayload && p.actionPayload.ownerId) || '', origin: 'kids' },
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
      blocks.push({ id: 'sd_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'sd_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'sd_kids_' + kidsState.mode + '_' + kidsState.page,
      title: '汽水音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }
  globalThis.sollinPlugin = {
    account: accountApi,

    // SD-ONACTIVATE: 21 个插件中唯独 SD 缺少宿主生命周期钩子「激活成功」信号。
    // 症状：冷启动宿主显示占位骨架（标题「汽水音乐 (SD)」）、不渲染任何插件内容（连诊断块都没有），
    // 点右上角刷新走强制重载才出——符合宿主等待 onActivate 超时后放弃渲染首次结果。
    // 这里返回 {ok:true} 告知宿主插件已就绪；并在后台轻量预热（带超时、不阻塞激活返回）。
    onActivate() {
      try { host.log('info', '汽水音乐插件已激活 v' + SD_VERSION); } catch (_) {}
      // 立即返回激活成功信号——宿主可能对此钩子有短超时，绝不 await 任何东西。
      // SD-NO-PREHEAT (1.4.18): 撤销 1.4.16 引入的 home/lib 快照后台预热。
      // 真机两次回归（1.4.16 冷启动卡、1.4.17 刷出 2 秒后卡）证明该预热有害：
      //   ① home 预热无条件覆盖 homeSnapshot（lib 却有 !libSnapshot 保护），后台读到的上次会话
      //      陈旧快照会污染首屏刚拿到的正确数据；
      //   ② 预热 fire-and-forget 与首屏 hook 竞争 KV 分片读 / 网络单飞槽位，拖慢首屏。
      // 回到 1.4.15 形态：onActivate 只做 deviceId / prefMode 的轻量后台预热，不触碰内容快照。
      // 内容快照一律由前台 hook 按需读取，避免任何后台路径覆盖内存造成冷启动二次渲染卡死。
      try {
        if (deviceIdSeed) raceTimeout(deviceIdSeed, 900, null).catch(function () {});
        raceTimeout(Promise.resolve(ensurePrefModeLoaded()), 600, null).catch(function () {});
      } catch (_) {}
      return Promise.resolve({ ok: true });
    },

    async onToggleFavorite(args) {
      if (!args || !args.track) return null;
      const extra = args.track.pluginExtra || {};
      const songId = String(extra.track_id || extra.trackId || extra.songId || args.track.id || '').replace(/^(sd|qs):/i, '').trim();
      if (!/^\d+$/.test(songId)) return { ok: false, message: '缺少汽水音乐曲目 ID' };

      const session = await ensureFreshSessionIfLoggedIn();
      if (!session) return null;
      if (session.status === 'expired') {
        return { ok: false, cookieExpired: true, message: '汽水音乐登录态已失效，无法同步收藏，请重新登录' };
      }

      const isFav = Boolean(args.isFavorite);
      const hasOpenSdkGuard = Boolean(
        session.ticket && session.guardKey && session.guardCert && session.guardTsSign
      );

      if (hasOpenSdkGuard) {
        try {
          if (isFav) {
            await platformCommand(
              '/media/collect/',
              { media: [{ id: songId, type: 'track' }], scene: '', collect_action: 1 },
              session
            );
          } else {
            await platformCommand(
              '/media/cancel/collect/',
              { media: [{ id: songId, type: 'track' }] },
              session
            );
          }
          cache.playlists = Object.create(null);
          return { ok: true };
        } catch (e) {
          if (e && e.authRequired) {
            await markSodaSessionExpired(session);
            return { ok: false, cookieExpired: true, message: '汽水音乐登录授权已失效，无法同步收藏，请重新扫码登录' };
          }
          if (!session.pcCookie) {
            return { ok: false, message: '汽水收藏同步失败：' + String((e && e.message) || e) };
          }
        }
      }

      if (!session.pcCookie) {
        return { ok: false, cookieExpired: true, message: '汽水音乐登录凭证不完整，请重新扫码登录' };
      }
      const deviceId = getDeviceId();
      const pcQuery = 'aid=386088&iid=' + encodeURIComponent(deviceId) + '&version_code=30030000&device_platform=windows';
      const path = isFav ? '/luna/pc/me/collection/media' : '/luna/pc/me/collection/media/delete';
      const payload = isFav
        ? { scene: '', media: [{ id: songId, type: 'track' }] }
        : { media: [{ id: songId, type: 'track' }] };
      try {
        const res = await pcApiRequest('POST', PC_API + path + '?' + pcQuery, payload, session.pcCookie, PC_UA);
        if (isSodaPcAuthExpired(res)) {
          await markSodaSessionExpired(session);
          return { ok: false, cookieExpired: true, message: '汽水音乐 Cookie 已失效，无法同步收藏，请重新登录' };
        }
        const statusInfo = res && res.status_info && typeof res.status_info === 'object' ? res.status_info : {};
        const sc = Number(
          (res && (res.status_code !== undefined ? res.status_code : (res.code !== undefined ? res.code : statusInfo.status_code))) || 0
        );
        if (sc !== 0) {
          return {
            ok: false,
            message: String((res && (res.message || res.status_msg)) || statusInfo.status_msg || ('汽水收藏接口返回错误（' + sc + '）'))
          };
        }
        cache.playlists = Object.create(null);
        return { ok: true };
      } catch (e) {
        return { ok: false, message: '汽水收藏同步失败：' + String((e && e.message) || e) };
      }
    },

    async onScrobble(args) {
      if (!args || !args.track) return null;
      const event = args.event ? String(args.event).toLowerCase() : '';
      // SD-FEED-PREFETCH: 播到最后 2 首时后台预取下一批 15 首（不依赖登录态，失败静默）。
      if (event === 'start' || event === 'progress') {
        try { await maybePrefetchNextFeedBatch(args.track); } catch (_) {}
      }
      const extra = args.track.pluginExtra || {};
      const songId = String(extra.track_id || extra.trackId || extra.songId || args.track.id || '').replace(/^(sd|qs):/i, '').trim();
      if (!/^\d+$/.test(songId)) return null;

      const session = await ensureFreshSessionIfLoggedIn();
      if (session && session.status === 'expired') {
        return { ok: false, cookieExpired: true, message: '汽水音乐登录态已失效，播放记录无法回传，请重新登录' };
      }

      const durationMs = Math.max(0, Number(args.durationMs || args.track.durationMs || 0));
      const positionMs = Math.max(0, Number(args.positionMs || 0));
      const playedMs = Math.max(0, Number(args.playedMs || 0));
      const deviceId = getDeviceId();
      const pcQuery = 'aid=386088&iid=' + encodeURIComponent(deviceId) + '&version_code=30030000&device_platform=windows';

      try {
        if (event === 'progress') {
          const ok = await sendSodaApplog(session, true, [
            makeSodaApplogEvent('player_metrics', {
              group_type: 'track',
              group_id: songId,
              media_type: 'track',
              type: 'progressed',
              extra_data: formatSodaSeconds(positionMs / 1000),
              duration: Math.max(0, durationMs / 1000)
            })
          ]);
          return { ok };
        }

        if (event === 'start') {
          let pcOk = false;
          if (session && session.pcCookie) {
            const recentRes = await pcApiRequest(
              'POST',
              PC_API + '/luna/pc/me/recently-played-media?' + pcQuery,
              { media: [{ id: songId, type: 'track' }] },
              session.pcCookie,
              PC_UA
            ).catch(() => null);
            if (isSodaPcAuthExpired(recentRes)) {
              await markSodaSessionExpired(session);
              return { ok: false, cookieExpired: true, message: '汽水音乐 Cookie 已失效，播放记录无法回传，请重新登录' };
            }
            const actionRes = await pcApiRequest(
              'POST',
              PC_API + '/luna/pc/action?' + pcQuery,
              {
                actions: [{
                  action_type: 'play',
                  item_type: 'track',
                  item_id: songId,
                  scene_name: '',
                  queue_type: '',
                  sub_queue_type: '',
                  is_collected: false,
                  need_report_feed: false,
                  feed_request_id: '',
                  is_listen_video: false
                }]
              },
              session.pcCookie,
              PC_UA
            ).catch(() => null);
            if (isSodaPcAuthExpired(actionRes)) {
              await markSodaSessionExpired(session);
              return { ok: false, cookieExpired: true, message: '汽水音乐 Cookie 已失效，播放记录无法回传，请重新登录' };
            }
            pcOk = Boolean(recentRes || actionRes);
          } else if (session && Date.now() - lastSdScrobbleAuthCheckAt > 30 * 60 * 1000) {
            lastSdScrobbleAuthCheckAt = Date.now();
            const health = await accountApi.checkHealth().catch(() => null);
            if (health && (health.outcome === 'needs_login' || health.outcome === 'needsLogin')) {
              return { ok: false, cookieExpired: true, message: '汽水音乐登录授权已失效，请重新扫码登录' };
            }
          }
          const logOk = await sendSodaApplog(session, true, [
            makeSodaApplogEvent('audio_play', {
              group_type: 'track',
              group_id: songId,
              media_type: 'track'
            })
          ]).catch(() => false);
          return { ok: Boolean(pcOk || logOk) };
        }

        if (event === 'end') {
          if (playedMs <= 0) return { ok: true, skipped: true };
          recordSodaPlayedMedia(songId, durationMs, playedMs);
          const status = mapSodaEndReason(args.reason);
          const durSec = Math.max(0, durationMs / 1000);
          const totalMs = Math.max(1, durSec * 1000);
          const pct = Math.max(0, Math.min(1, playedMs / totalMs));
          const events = [
            makeSodaApplogEvent('audio_over', {
              group_type: 'track',
              group_id: songId,
              media_type: 'track',
              duration: playedMs,
              duration_pct: pct,
              audio_over_status: status
            })
          ];
          if (status !== 'pause') {
            events.push(
              makeSodaApplogEvent('audio_finish', {
                group_type: 'track',
                group_id: songId,
                media_type: 'track',
                duration: playedMs,
                duration_pct: pct,
                audio_finish_status: status,
                foreground_dur: playedMs,
                background_dur: 0,
                is_lyrics_move: 0,
                is_progress_bar_move: 0
              }),
              makeSodaApplogEvent('player_metrics', {
                group_type: 'track',
                group_id: songId,
                media_type: 'track',
                type: 'finish',
                engine_version: 'v4',
                cost: playedMs,
                duration: durSec,
                extra_data: ''
              })
            );
          }
          const ok = await sendSodaApplog(session, false, events);
          return { ok };
        }

        // Legacy submission call without explicit `event`.
        if (!args.submission) return null;
        if (session && session.pcCookie) {
          const res = await pcApiRequest(
            'POST',
            PC_API + '/luna/pc/me/recently-played-media?' + pcQuery,
            { media: [{ id: songId, type: 'track' }] },
            session.pcCookie,
            PC_UA
          );
          if (isSodaPcAuthExpired(res)) {
            await markSodaSessionExpired(session);
            return { ok: false, cookieExpired: true, message: '汽水音乐 Cookie 已失效，请重新登录' };
          }
          await pcApiRequest(
            'POST',
            PC_API + '/luna/pc/action?' + pcQuery,
            {
              actions: [{
                action_type: 'play',
                item_type: 'track',
                item_id: songId,
                scene_name: '',
                queue_type: '',
                sub_queue_type: '',
                is_collected: false,
                need_report_feed: false,
                feed_request_id: '',
                is_listen_video: false
              }]
            },
            session.pcCookie,
            PC_UA
          ).catch(() => null);
          return { ok: true };
        }
        const ok = await sendSodaApplog(session, true, [
          makeSodaApplogEvent('audio_play', {
            group_type: 'track',
            group_id: songId,
            media_type: 'track'
          })
        ]);
        return { ok };
      } catch (_) {
        return { ok: false };
      }
    },

    async getSupportedQualities() {
      return {
        activeScriptName: '汽水原生',
        bySource: {
          sd: ['sky', 'hires', 'flac', '320k', '128k'],
          qs: ['sky', 'hires', 'flac', '320k', '128k']
        }
      };
    },

    async resolveStream(args) {
      return resolveNativeMedia(args);
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Math.min(30, Number((args && args.limit) || 20)));
      if (!q) {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }
      const offset = (page - 1) * limit;
      if (searchType === 'playlist' || searchType === 'songlist') {
        const res = await searchRaw(q, 'playlist', limit, offset);
        const playlists = res.items.map(mapPlaylist).filter(Boolean);
        return { playlists, hasMore: res.hasMore };
      }
      if (searchType === 'album' || searchType === 'artist' || searchType === 'mv') {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], hasMore: false };
      }
      const res = await searchRaw(q, 'track', limit, offset);
      const tracks = res.items.map(mapTrack).filter(Boolean);
      return { tracks, hasMore: res.hasMore };
    },

    async getHotSearch() {
      try {
        const body = await pcApiRequest('GET', PC_API + '/luna/suggest-words/default?aid=386088&app_name=luna_pc&device_platform=windows&version_code=30030000', null, null, PC_UA);
        const found = [];
        const seen = Object.create(null);
        function walk(node, depth) {
          if (!node || depth > 6 || found.length >= 15) return;
          if (Array.isArray(node)) { for (const x of node) walk(x, depth + 1); return; }
          if (typeof node === 'object') {
            const w = node.word || node.keyword || node.query || node.suggestion || node.display_text || node.show_word;
            if (typeof w === 'string' && w.trim() && !seen[w.trim()]) {
              seen[w.trim()] = true;
              found.push({ keyword: w.trim(), badge: found.length < 3 ? 'HOT' : undefined });
            }
            for (const k of Object.keys(node)) walk(node[k], depth + 1);
          }
        }
        walk(body, 0);
        if (found.length) return { words: found };
      } catch (_) {}
      try {
        const feed = await fetchFeedSongs('', true, 12);
        return {
          words: feed.tracks.slice(0, 12).map((t, idx) => ({
            keyword: t.title,
            subtitle: t.artist,
            badge: idx < 3 ? 'HOT' : undefined
          }))
        };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const body = await pcApiRequest(
          'GET',
          PC_API + '/luna/pc/sug?aid=386088&app_name=luna_pc&device_platform=windows&version_code=30030000&q=' + encodeURIComponent(q) + '&sug_scene=main&sug_search_id=' + Date.now(),
          null,
          null,
          PC_UA
        );
        const tips = [];
        const seen = Object.create(null);
        function walk(node, depth) {
          if (!node || depth > 6 || tips.length >= 10) return;
          if (Array.isArray(node)) { for (const x of node) walk(x, depth + 1); return; }
          if (typeof node === 'object') {
            const w = node.suggestion || node.word || node.query || node.sug || node.keyword || node.content || node.display_text;
            if (typeof w === 'string' && w.trim() && !seen[w.trim()]) {
              seen[w.trim()] = true;
              tips.push(w.trim());
            }
            for (const k of Object.keys(node)) walk(node[k], depth + 1);
          }
        }
        walk(body, 0);
        return { tips };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const songId = String(
        extra.track_id || extra.trackId || extra.songmid || extra.songId || (track && track.id) || ''
      )
        .replace(/^(sd|qs):/i, '')
        .trim();
      if (!/^\d{1,30}$/.test(songId)) return null;
      const detail = await fetchTrackDetail(songId).catch(() => null);
      const info = detail && detail.display_info && detail.display_info.lyric_info;
      if (info && typeof info === 'object') {
        const entity = info.lyric_entity && typeof info.lyric_entity === 'object' ? info.lyric_entity : null;
        const rawContent = String(
          (entity && entity.content) || info.lrc || info.lyric || info.content || ''
        ).trim();
        const isKrc =
          (entity && String(entity.type || '').toLowerCase() === 'krc') ||
          /\[\d+,\d+\]\s*<\d+,\d+(?:,\d+)?>/.test(rawContent);
        const lrc = isKrc && rawContent ? convertKrcToLrc(rawContent) : rawContent;
        const tlrc = String(info.translate_lyric || info.tlyric || '').trim();
        const rlrc = String(info.roman_lyric || info.rlyric || '').trim();
        if (lrc || (isKrc && rawContent)) {
          return {
            lyric: lrc || rawContent,
            ...(tlrc ? { tlyric: tlrc } : {}),
            ...(rlrc ? { rlyric: rlrc } : {}),
            ...(isKrc && rawContent ? { lxlyric: rawContent } : {})
          };
        }
      }
      return fetchWebTrackLyricFallback(songId);
    },

    async getHomeSections() {
      // SD-COLD-FIX: 直接赛跑内存快照/KV 快照/网络（1.4.15 已验证冷启动稳定的路径）。
      const work = (async function () {
        try {
          if (homeSnapshot && (homeSnapshot.feedTracks.length || homeSnapshot.playlists.length)) {
            const tracks = homeSnapshot.feedTracks;
            lastFeedTracks = tracks;
            lastSceneId = '';
            refreshHomeSnapshotInBackground();
            return buildHomeSectionsList(tracks, homeSnapshot.playlists);
          }
          const snapReadP = raceTimeout(
            kvGetJsonRaw('home_snapshot').then(function (entry) {
              const d = entry && entry.data;
              if (!d || (!Array.isArray(d.feedTracks) && !Array.isArray(d.playlists))) return null;
              const snap = {
                feedTracks: Array.isArray(d.feedTracks) ? d.feedTracks : [],
                playlists: Array.isArray(d.playlists) ? d.playlists : [],
                at: Number(d.at) || 0
              };
              if (!snap.feedTracks.length && !snap.playlists.length) return null;
              homeSnapshot = snap;
              return snap;
            }),
            1300,
            null
          );
          const picked = await snapshotOrNetwork(snapReadP, function () {
            return loadHomeDataFromNetwork(4000, 2000);
          }, 350);
          if (picked && picked.from === 'snap' && picked.value) {
            const snap = picked.value;
            lastFeedTracks = snap.feedTracks;
            lastSceneId = '';
            refreshHomeSnapshotInBackground();
            return buildHomeSectionsList(snap.feedTracks, snap.playlists);
          }
          const net = (picked && picked.value) || { tracks: [], playlists: [] };
          if (net.tracks && net.tracks.length) {
            lastFeedTracks = net.tracks;
            lastSceneId = '';
          }
          return buildHomeSectionsList(net.tracks || [], net.playlists || []);
        } catch (_) {
          return null;
        }
      })();
      // SD-COLD-FIX (1.4.17): 撤销 1.4.16 的 850ms 墙钟两段式。真机反馈它把冷启动也拖成骨架屏——
      // 墙钟到点返回 null 后，前台又 await work(6s)，等于「先空转 850ms 再等」，冷启动从 4s 变 4.85s+
      // 且墙钟触发的 fallback 会额外发起网络，与 work 竞争单飞槽位。回到 1.4.15 已验证的直接赛跑路径：
      // 内存快照命中秒回、否则 KV 快照与网络赛跑（≤4s），无快照/失败给明确空态。
      // SD-NO-PREHEAT (1.4.18): 已移除 onActivate 内容快照预热（真机证伪，会污染首屏+竞争单飞槽位）。
      const out = await work;
      if (out && out.length) {
        lastGoodHomeSections = out;
        return out;
      }
      if (lastGoodHomeSections && lastGoodHomeSections.length) return lastGoodHomeSections;
      return buildHomeSectionsList([], []);
    },

    async getLibraryPage(args) {
      // SD-COLD-FIX: 与首页同理，直接赛跑（1.4.15 稳定路径），无前台墙钟。
      const sceneId =
        args && args.filterChipId && args.filterChipId !== 'default'
          ? String(args.filterChipId)
          : '';

      function makePage(session, modes, feedTracks, playlists) {
        const matched = (modes || []).find((m) => String(m.id) === String(sceneId));
        return buildRootPage(
          session,
          modes || [],
          sceneId,
          matched ? matched.name : '默认漫游',
          feedTracks || [],
          playlists || []
        );
      }

      const work = (async function () {
        try {
          // SD-PREF-PERSIST: 显式参数优先；否则实例首次调用时从 KV 恢复上次口味偏好。
          let prefP = null;
          if (args && Object.prototype.hasOwnProperty.call(args, 'prefMode')) {
            activePrefMode = String(args.prefMode || '').trim() || null;
            activePrefModeSynced = true;
          } else {
            prefP = ensurePrefModeLoaded();
          }
          let snapEntryP = null;
          if (!libSnapshot) {
            snapEntryP = raceTimeout(kvGetJsonRaw('lib_snapshot'), 1300, null);
          }
          if (prefP) await prefP;
          const snapKey = libSnapKey(sceneId, activePrefMode);

          // 已在本实例内存里的快照直接返回（同步，0 等待），过期则后台刷新。
          if (libSnapshot && libSnapshot.key === snapKey) {
            const snap = libSnapshot;
            lastFeedTracks = snap.feedTracks;
            lastSceneId = sceneId;
            refreshLibSnapshotInBackground(sceneId, activePrefMode, snapKey);
            const matchedSnap = (snap.modes || []).find((m) => String(m.id) === String(sceneId));
            return makePage(snap.user ? { user: snap.user } : null, snap.modes, snap.feedTracks, snap.playlists);
          }

          // 无内存快照（新实例/切场景/切口味）：KV 分片快照与网络四路加载赛跑。
          const snapReadP = (snapEntryP || raceTimeout(kvGetJsonRaw('lib_snapshot'), 1300, null)).then(
            function (entry) {
              const s = libSnapshotFromEntry(entry, snapKey);
              if (!s) return null;
              libSnapshot = s;
              return s;
            },
            function () { return null; }
          );
          const picked = await snapshotOrNetwork(snapReadP, function () {
            return loadLibraryDataShared(sceneId, activePrefMode);
          }, 350);

          if (picked && picked.from === 'snap' && picked.value) {
            const snap = picked.value;
            lastFeedTracks = snap.feedTracks;
            lastSceneId = sceneId;
            refreshLibSnapshotInBackground(sceneId, activePrefMode, snapKey);
            const matchedSnap = (snap.modes || []).find((m) => String(m.id) === String(sceneId));
            return makePage(snap.user ? { user: snap.user } : null, snap.modes, snap.feedTracks, snap.playlists);
          }

          let data = picked && picked.value;
          if (!data || !data.feedRes) {
            data = { session: null, modes: [], feedRes: { tracks: [], hasMore: false }, playlists: [] };
          }
          lastFeedTracks = data.feedRes.tracks;
          lastSceneId = sceneId;
          const page = makePage(data.session, data.modes || [], data.feedRes.tracks, data.playlists);
          try { await saveLibSnapshot(snapKey, data); } catch (_) {}
          return page;
        } catch (_) {
          return null;
        }
      })();
      // SD-COLD-FIX (1.4.17): 同首页，撤销墙钟两段式，回到 1.4.15 已验证的直接赛跑路径。
      const out = await work;
      if (out) {
        lastGoodLibPage = out;
        return out;
      }
      if (lastGoodLibPage) return lastGoodLibPage;
      return makePage(null, [], [], []);
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};

      if (actionId === 'startQrLogin') {
        return accountApi.startLogin({ method: 'qr' });
      }
      if (actionId === 'completePcWebLogin' || actionId === 'completePcCookieLogin') {
        const rawCookie = String(payload.cookie || '').trim();
        if (!rawCookie || !/sessionid/i.test(rawCookie)) {
          return { toast: '未检测到有效汽水音乐 sessionid Cookie，请确认已完成登录' };
        }
        try {
          const me = await pcApiRequest('GET', PC_API + '/luna/pc/me?aid=386088', null, rawCookie, PC_UA);
          const info = me && me.my_info;
          if (!info || !info.id) {
            return { toast: '汽水网页 Cookie 校验未通过，请重新登录' };
          }
          const { session } = await loadSessionWithRev();
          const merged = Object.assign({}, session || {}, {
            pcCookie: rawCookie,
            userId: (session && session.userId) || String(info.id),
            user: (session && session.user) || {
              id: String(info.id),
              nickname: String(info.nickname || '汽水用户'),
              avatar: qishuiImage(info.medium_avatar_url),
              isVip: Boolean(info.is_vip)
            },
            status: 'healthy',
            lastVerifiedAt: nowSec()
          });
          await saveSession(merged);
          await invalidateContentSnapshots();
          return { accountChanged: true, refreshView: true, toast: '汽水网页 Cookie 已保存：' + merged.user.nickname };
        } catch (e) {
          return { toast: '校验汽水 Cookie 失败：' + String(e) };
        }
      }
      if (actionId === 'selectPrefMode') {
        activePrefMode = String(payload.prefMode || '').trim() || null;
        activePrefModeSynced = true;
        await kvSetJsonWait(PREF_MODE_KV, activePrefMode || '', 30 * 24 * 60 * 60 * 1000);
        return {
          page: await globalThis.sollinPlugin.getLibraryPage({
            filterChipId: lastSceneId || 'default',
            prefMode: activePrefMode || ''
          }),
          replacePage: true,
          toast: activePrefMode === 'familiar' ? '已切换至熟悉口味' : (activePrefMode === 'fresh' ? '已切换至发现新鲜' : '已恢复均衡推荐')
        };
      }
      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await sd_kidsFetch(mode, page);
        return { page: sd_buildKidsPage(mode, page, data) };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const d = cachedKids['kids:songs:' + page];
        const tracks = (d && d.rawTracks) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openCharts') {
        const charts = await fetchOfficialCharts();
        return {
          page: {
            id: 'sd_official_charts',
            title: '汽水音乐 · 官方排行榜',
            subtitle: '共 ' + charts.length + ' 个官方榜单',
            headerActions: [{ id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }],
            blocks: [{
              id: 'sd_charts_grid',
              type: 'grouped_cards',
              title: '官方排行榜',
              columns: 3,
              items: charts.map(c => ({
                id: 'ch_' + c.id,
                title: c.title,
                subtitle: '汽水官方榜',
                coverUrl: c.coverUrl,
                actionId: 'openChartDetail',
                payload: { chartId: c.id, title: c.title }
              }))
            }]
          }
        };
      }
      if (actionId === 'openChartDetail') {
        let detail;
        try {
          detail = await fetchChartTracks(payload.chartId);
        } catch (e) {
          return {
            page: buildDetailErrorPage(
              'sd_chart_err_' + String(payload.chartId || ''),
              String(payload.title || '汽水官方榜'),
              e, 'openChartDetail', payload
            )
          };
        }
        const page = buildTrackPage(
          'sd_chart_' + detail.id,
          detail.title,
          '汽水官方榜 · 共 ' + detail.tracks.length + ' 首',
          detail.tracks,
          'playChartTrack',
          { chartId: detail.id },
          { coverUrl: detail.coverUrl, ranked: true }
        );
        page.headerActions = page.headerActions.concat([{ id: 'openCharts', label: '返回榜单', iconName: 'back', payload: {} }]);
        return { page };
      }
      if (actionId === 'playChartTrack') {
        const detail = await fetchChartTracks(payload.chartId);
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        let detail;
        try {
          detail = await fetchPcAlbumDetail(albumId, payload);
        } catch (e) {
          return {
            page: buildDetailErrorPage(
              'sd_album_err_' + albumId,
              String(payload.name || '汽水专辑'),
              e, 'openAlbum', payload
            )
          };
        }
        cachedSdExtras['alb_' + albumId] = detail.tracks;
        return {
          page: buildTrackPage(
            'sd_album_' + albumId,
            detail.name,
            detail.artist + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playCachedSdExtra',
            { key: 'alb_' + albumId },
            detail
          )
        };
      }
      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || payload.id || '');
        if (!artistId) return {};
        let detail;
        try {
          detail = await fetchPcArtistDetail(artistId, payload);
        } catch (e) {
          return {
            page: buildDetailErrorPage(
              'sd_artist_err_' + artistId,
              String(payload.name || '汽水歌手'),
              e, 'openArtist', payload
            )
          };
        }
        cachedSdExtras['art_' + artistId] = detail.tracks;
        return {
          page: buildTrackPage(
            'sd_artist_' + artistId,
            detail.name,
            '汽水歌手热门单曲 · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playCachedSdExtra',
            { key: 'art_' + artistId },
            detail
          )
        };
      }
      if (actionId === 'openCollectedAlbums') {
        const albums = await fetchCollectedAlbums().catch(() => []);
        return {
          page: {
            id: 'sd_collected_albums',
            title: '汽水音乐 · 收藏专辑',
            subtitle: '共 ' + albums.length + ' 张收藏专辑',
            headerActions: [{ id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }],
            blocks: albums.length
              ? [{
                  id: 'sd_col_albums_grid',
                  type: 'dial_grid',
                  title: '收藏的专辑（' + albums.length + '）',
                  columns: 3,
                  items: albums.map(a => ({
                    id: 'alb_' + a.id,
                    title: a.name,
                    subtitle: a.artist,
                    coverUrl: a.coverUrl,
                    actionId: 'openAlbum',
                    payload: { albumId: a.id, name: a.name, artist: a.artist, coverUrl: a.coverUrl }
                  }))
                }]
              : [{ id: 'sd_col_albums_empty', type: 'empty_state', title: '暂无收藏专辑', subtitle: '收藏专辑后会同步显示在此处' }]
          }
        };
      }
      if (actionId === 'openFollowedArtists') {
        const artists = await fetchFollowedArtists().catch(() => []);
        return {
          page: {
            id: 'sd_followed_artists',
            title: '汽水音乐 · 关注歌手',
            subtitle: '共关注 ' + artists.length + ' 位歌手',
            headerActions: [{ id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }],
            blocks: artists.length
              ? [{
                  id: 'sd_fol_artists_grid',
                  type: 'dial_grid',
                  title: '关注的歌手（' + artists.length + '）',
                  columns: 3,
                  items: artists.map(ar => ({
                    id: 'art_' + ar.id,
                    title: ar.name,
                    subtitle: '汽水歌手',
                    coverUrl: ar.coverUrl,
                    actionId: 'openArtist',
                    payload: { artistId: ar.id, name: ar.name, coverUrl: ar.coverUrl },
                    presentation: { coverShape: 'circle' }
                  }))
                }]
              : [{ id: 'sd_fol_empty', type: 'empty_state', title: '暂无关注歌手', subtitle: '需通过汽水网页/Cookie 登录后同步关注歌手' }]
          }
        };
      }
      if (actionId === 'playCachedSdExtra') {
        const list = cachedSdExtras[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openAccountPanel') {
        return { openAccountPanel: true };
      }
      if (actionId === 'renewNow') {
        const res = await accountApi.renew({ force: true });
        return {
          toast: res.message || '续期完成',
          accountChanged: res.outcome === 'renewed',
          refreshView: res.outcome === 'renewed'
        };
      }
      if (actionId === 'selectFeedMode') {
        const sceneId = String(payload.sceneId || '');
        const sceneName = String(payload.sceneName || (sceneId ? '漫游模式' : '默认漫游'));
        const snapKey = libSnapKey(sceneId, activePrefMode);
        try {
          const snap = await readLibSnapshot(snapKey);
          if (snap) {
            lastFeedTracks = snap.feedTracks;
            lastSceneId = sceneId;
            refreshLibSnapshotInBackground(sceneId, activePrefMode, snapKey);
            const matchedSnap = (snap.modes || []).find((m) => String(m.id) === String(sceneId));
            return {
              page: buildRootPage(
                snap.user ? { user: snap.user } : null,
                snap.modes,
                sceneId,
                matchedSnap ? matchedSnap.name : sceneName,
                snap.feedTracks,
                snap.playlists
              ),
              replacePage: true,
              toast: snap.feedTracks.length
                ? '已切换至「' + sceneName + '」（' + snap.feedTracks.length + ' 首推荐）'
                : '已切换至「' + sceneName + '」'
            };
          }
        } catch (_) {}
        // 复用库页同一套分路限时加载：切换模式也有硬超时兜底，不会整页卡死。
        const data = await loadLibraryDataShared(sceneId, activePrefMode);
        lastFeedTracks = data.feedRes.tracks;
        lastSceneId = sceneId;
        try { await saveLibSnapshot(snapKey, data); } catch (_) {}
        return {
          page: buildRootPage(data.session, data.modes, sceneId, sceneName, data.feedRes.tracks, data.playlists),
          replacePage: true,
          toast: data.feedRes.tracks.length
            ? '已切换至「' + sceneName + '」（' + data.feedRes.tracks.length + ' 首推荐）'
            : '已切换至「' + sceneName + '」'
        };
      }
      if (actionId === 'playFeedTrack') {
        const sceneId = String(payload.sceneId || lastSceneId || '');
        const sceneName = String(payload.sceneName || (sceneId ? '汽水漫游' : '汽水漫游'));
        let tracks = lastFeedTracks;
        if (!tracks.length || sceneId !== lastSceneId) {
          const res = await fetchFeedSongs(sceneId, true, 20);
          tracks = res.tracks;
          lastFeedTracks = tracks;
          lastSceneId = sceneId;
        }
        const sid = 'sdq_' + Date.now() + '_' + Math.floor(Math.random() * 1000000);
        const session = normalizeFeedSession({
          sid,
          sceneId,
          ids: tracks.map(sdNumericTrackId).filter(Boolean),
          prefetch: null,
          inFlight: null
        });
        await rememberFeedQueueSession(session, true);
        return {
          playTracks: tracks,
          startIndex: Number(payload.index || 0),
          queueContinuation: {
            label: sceneName,
            nextBatchActionId: 'nextFeedBatch',
            payload: { sceneId, sid }
          }
        };
      }
      if (actionId === 'nextFeedBatch') {
        const sceneId = String(payload.sceneId || '');
        const sid = String(payload.sid || '');
        let session = sid ? feedQueueSessions[sid] : null;
        if (!session) {
          const active = (activeFeedSid && feedQueueSessions[activeFeedSid]) || null;
          if (active && String(active.sceneId || '') === sceneId) session = active;
        }
        if (!session) {
          const recovered = await recoverActiveFeedSession(sceneId);
          if (recovered) {
            if (sid && recovered.sid !== sid && String(recovered.sceneId || '') !== sceneId) {
              session = null;
            } else {
              session = recovered;
            }
          }
        }
        if (!session) {
          session = normalizeFeedSession({
            sid: sid || ('sdq_' + Date.now()),
            sceneId,
            ids: [],
            prefetch: null,
            inFlight: null
          });
        }
        let tracks = await consumeFeedPrefetch(session, sid || session.sid);
        if (!tracks || !tracks.length) {
          try {
            const res = await fetchFeedSongs(sceneId, false, 15);
            tracks = res && Array.isArray(res.tracks) ? res.tracks : [];
          } catch (_) {
            tracks = [];
          }
          if (!tracks.length) {
            try {
              const retry = await fetchFeedSongs(sceneId, false, 15);
              tracks = retry && Array.isArray(retry.tracks) ? retry.tracks : [];
            } catch (_) {
              tracks = [];
            }
          }
        }
        if (tracks.length) {
          session.ids = tracks.map(sdNumericTrackId).filter(Boolean);
          session.prefetch = null;
          session.inFlight = null;
          await rememberFeedQueueSession(session, true);
        }
        return { playTracks: tracks };
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || payload.id || '');
        if (!playlistId) return {};
        let detail;
        try {
          // SD-LIST-GUARD: force 让「重试」绕过缓存重新请求。
          detail = await fetchPlaylistDetail(playlistId, payload.ownerId, payload, Boolean(payload.force));
        } catch (e) {
          return {
            page: buildDetailErrorPage(
              'sd_pl_' + playlistId,
              (payload.name || '汽水歌单'),
              e,
              'openPlaylist',
              Object.assign({}, payload, { force: true })
            )
          };
        }
        const page = buildTrackPage(
          'sd_pl_' + playlistId,
          detail.name,
          detail.author + ' · 共 ' + detail.tracks.length + ' 首',
          detail.tracks,
          'playPlaylistTrack',
          { playlistId, ownerId: payload.ownerId || '' },
          detail
        );
        // SD-LIST-GUARD: 空结果给一个可见的重试入口，用户无需退出重进即可重新拉取。
        if (!detail.tracks.length) {
          page.headerActions = (page.headerActions || []).concat([
            { id: 'openPlaylist', label: '重试加载', iconName: 'refresh',
              payload: Object.assign({}, payload, { force: true }) }
          ]);
          page.blocks = (page.blocks || []).concat([{
            id: 'sd_pl_empty_retry',
            type: 'empty_state',
            title: '暂时没有加载到歌曲',
            subtitle: '可能是网络波动，可点右上角「重试加载」'
          }]);
        }
        return { page };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const detail = await fetchPlaylistDetail(playlistId, payload.ownerId, payload, Boolean(payload.force));
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecommend') {
        return {
          page: await globalThis.sollinPlugin.getLibraryPage({
            filterChipId: lastSceneId || 'default'
          }),
          replacePage: true
        };
      }
      if (actionId === 'openLiked') {
        const res = await fetchLikedSongs();
        const tracks = res.tracks || [];
        const page = buildTrackPage(
          'sd_liked_songs',
          (res.playlist && res.playlist.name) || '我喜欢的汽水音乐',
          '共 ' + tracks.length + ' 首',
          tracks,
          'playLikedTrack',
          {},
          res.playlist
        );
        page.headerActions = page.headerActions.concat([
          { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }
        ]);
        return { page };
      }
      if (actionId === 'playLikedTrack') {
        const res = await fetchLikedSongs();
        return { playTracks: res.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openUserPlaylists') {
        const playlists = await fetchUserPlaylists();
        return {
          page: {
            id: 'sd_my_playlists_page',
            title: '我的汽水歌单',
            subtitle: '共 ' + playlists.length + ' 个歌单',
            headerActions: [
              { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }
            ],
            blocks: playlists.length
              ? [
                  {
                    id: 'sd_my_playlists_grid',
                    type: 'grouped_cards',
                    title: '自建与收藏歌单',
                    columns: 3,
                    items: playlists.map((pl) => ({
                      id: 'my_pl_' + pl.id,
                      title: pl.name,
                      subtitle: pl.trackCount ? pl.trackCount + ' 首' : pl.author,
                      coverUrl: pl.coverUrl,
                      actionId: 'openPlaylist',
                      payload: pl.actionPayload,
                      presentation: {
                        badges: [{ text: pl.type === '1' ? '红心' : '歌单' }]
                      }
                    }))
                  }
                ]
              : [
                  {
                    id: 'sd_my_playlists_empty',
                    type: 'empty_state',
                    title: '暂无歌单',
                    subtitle: '当前汽水账号下还没有可展示的歌单'
                  }
                ]
          }
        };
      }
      if (actionId === 'openRecent') {
        const tracks = await fetchRecentSongs();
        const page = buildTrackPage(
          'sd_recent_songs',
          '最近播放',
          '共 ' + tracks.length + ' 首',
          tracks,
          'playRecentTrack',
          {},
          { coverUrl: tracks[0] ? tracks[0].coverUrl : null }
        );
        page.headerActions = page.headerActions.concat([
          { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }
        ]);
        return { page };
      }
      if (actionId === 'playRecentTrack') {
        const tracks = await fetchRecentSongs();
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '周杰伦', limit: 1 });
      const count = (res && res.tracks && res.tracks.length) || 0;
      return {
        ok: count > 0,
        message:
          count > 0
            ? '汽水音乐连通正常：已返回「' + res.tracks[0].title + '」'
            : '汽水音乐搜索未返回结果'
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
  "id": "sd.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "sd_brand_item",
      "title": "汽水音乐 · 发现好音乐",
      "subtitle": "音乐漫游电台 · 热门歌单广场",
      "actionId": "openCharts",
      "payload": {},
      "presentation": {
        "badges": [
          {
            "text": "汽水音乐"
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
      if (e && String(e && e.message || '').indexOf('请求超时') !== -1) {
        // SD-EMPTY-SECTION: 返回裸 [] 会让宿主一直当「加载中」显示骨架屏；给出明确空态结束骨架。
        return [{
          id: 'sd_home_timeout',
          type: 'empty_state',
          title: '加载超时',
          subtitle: '网络较慢或请求长时间未返回。点右上角刷新即可——已完成的请求已缓存，重试通常秒开。'
        }];
      }
      throw e;
    });
  };
  try { p.__sollinHomeDeadline = true; } catch (e) { /* frozen export */ }

  /* 库页同理：冷启动首包可能长时间挂起，超时就渲染「重试」页而不是永远白屏。
     已拿到的数据（token/feed 缓存）此时多半已落 KV，重试通常秒开。 */
  if (p && typeof p.getLibraryPage === 'function' && !p.__sollinLibDeadline) {
    var lib = p.getLibraryPage;
    p.getLibraryPage = function () {
      var args = arguments;
      return deadline(
        Promise.resolve().then(function () { return lib.apply(p, args); }),
        20000, 'lib'
      ).catch(function (e) {
        if (e && String(e && e.message || '').indexOf('请求超时') !== -1) {
          return {
            id: 'sd_lib_timeout',
            title: '汽水音乐',
            subtitle: '加载超时',
            headerActions: [{ id: 'openRecommend', label: '重试', iconName: 'refresh', payload: {} }],
            blocks: [{
              id: 'sd_lib_timeout_empty',
              type: 'empty_state',
              title: '加载超时',
              subtitle: '网络较慢或请求长时间未返回。点击右上角「重试」即可——已完成的请求已缓存，重试通常秒开。'
            }]
          };
        }
        throw e;
      });
    };
    try { p.__sollinLibDeadline = true; } catch (e) { /* frozen export */ }
  }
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
