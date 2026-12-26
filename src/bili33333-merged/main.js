/// <reference path="../sdk-types/index.d.ts" />

// 哔哩哔哩音乐 · Sollin V3 插件
// 浏览：音乐区排行榜 / 最新投稿 / 关键词搜索
// 播放：输出 bili:BVxxxx，内置 B 站 playurl 解析，也可交给外部音源

const SOURCE = 'bili';
const API = 'https://api.bilibili.com';
const REFERER = 'https://www.bilibili.com';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const WBI_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
  61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11,
  36, 20, 34, 44, 52
];

const CHIPS = [
  { id: 'lib_fav', label: 'B站收藏夹', mode: 'fav', keyword: '' },
  { id: 'lib_saved', label: '订阅', mode: 'saved', keyword: '' },
  { id: 'lib_rank', label: '排行榜', mode: 'rank', keyword: '' },
  { id: 'lib_new', label: '最新投稿', mode: 'new', keyword: '' },
  { id: 'lib_kw_hua', label: '华语', mode: 'kw', keyword: '华语音乐' },
  { id: 'lib_kw_pure', label: '纯音乐', mode: 'kw', keyword: '纯音乐' },
  { id: 'lib_kw_cover', label: '翻唱', mode: 'kw', keyword: '翻唱' },
  { id: 'lib_kw_piano', label: '钢琴', mode: 'kw', keyword: '钢琴 演奏' },
  { id: 'lib_kw_rap', label: '说唱', mode: 'kw', keyword: '说唱' },
  { id: 'lib_kw_guofeng', label: '古风', mode: 'kw', keyword: '古风音乐' },
  { id: 'lib_kw_rock', label: '摇滚', mode: 'kw', keyword: '摇滚' },
  { id: 'lib_kw_edm', label: '电子', mode: 'kw', keyword: '电子音乐' }
];


const PAGE_SIZE = 30;
const KV_WBI = 'bili_wbi_keys_v1';
const KV_BUVID = 'bili_buvid_v1';
const KV_LAST_TRACK = 'bili_last_track_v1';

let cookieCache = null;
let buvidCache = null;
// 打开插件默认进「排行榜」（不需要登录就能看）；收藏夹 / 订阅需要登录，改成点进去再进。
let libState = { mode: 'rank', keyword: '', page: 1 };
// 详情页是异步加载的：第一次还没返回时再点一次，会把同一个页面压两次。
// 用一个简单的在途锁，第二次点击只提示，不再重复跳转。
let trackPageOpening = false;
function beginTrackPageOpen() {
  if (trackPageOpening) return false;
  trackPageOpening = true;
  return true;
}
function endTrackPageOpen() {
  trackPageOpening = false;
}
let libTracks = [];
let libPageCache = {};
let homeRank = [];
let homeLatest = [];
let commentAllCache = { aid: '', ts: 0, list: [] };
let pendingCommentTrack = null;
const videoLikedCache = new Map();
const PLUGIN_VERSION = '3.0.1';
const PAGE_REV = '20261214U';

// 收藏记录/部分曲目 id 会把分P后缀带进 bvid（BV...:p2），统一清洗成纯 BV 号。
function cleanBvid(value) {
  const m = String(value || '').match(/BV[0-9A-Za-z]+/i);
  return m ? m[0] : '';
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function log(level, message) {
  try {
    host.log(level, String(message), 'bili');
  } catch (_) {}
}

function decodeHtmlEntities(value) {
  let text = String(value == null ? '' : value);
  // 评论接口有时把 JSON 再转义一层（&#34; / &amp;#34;），需要反复解几轮。
  for (let round = 0; round < 3; round++) {
    const before = text;
    text = text
      .replace(/&#(\d+);/g, function (_, code) {
        const n = Number(code);
        return n >= 32 && n !== 60 && n !== 62 ? String.fromCodePoint(n) : '';
      })
      .replace(/&#x([0-9a-f]+);/gi, function (_, code) {
        const n = parseInt(code, 16);
        return n >= 32 && n !== 60 && n !== 62 ? String.fromCodePoint(n) : '';
      })
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&');
    if (text === before) break;
  }
  return text;
}

function stripHtml(value) {
  return decodeHtmlEntities(String(value == null ? '' : value).replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function fixCover(url) {
  let u = String(url == null ? '' : url).trim();
  if (!u) return '';
  if (u.indexOf('//') === 0) u = 'https:' + u;
  else if (u.indexOf('http://') === 0) u = 'https://' + u.slice(7);
  return u;
}

function parseDurationMs(value) {
  if (typeof value === 'number' && isFinite(value)) {
    return Math.round(value > 100000 ? value : value * 1000);
  }
  const text = String(value == null ? '' : value).trim();
  if (!text) return 0;
  if (text.indexOf(':') !== -1) {
    const parts = text.split(':');
    let seconds = 0;
    for (let i = 0; i < parts.length; i++) {
      const n = Number(parts[i]);
      if (!isFinite(n)) return 0;
      seconds = seconds * 60 + n;
    }
    return Math.round(seconds * 1000);
  }
  const n = Number(text);
  return isFinite(n) ? Math.round(n * 1000) : 0;
}

function toQuery(params) {
  const keys = Object.keys(params || {}).sort();
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = params[key];
    if (value === undefined || value === null || value === '') continue;
    out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  }
  return out.join('&');
}

// 宿主 KV 为异步：模块加载即预读种子，setting/readJson 保持同步签名、读 memo。
// 种子在 KV_INTRO_OPEN 常量定义之后发起（见 BILI33_KV_KEYS）。
const bili33KvMemo = Object.create(null);

function setting(key, fallback) {
  const value = bili33KvMemo[key];
  if (value === null || value === undefined || value === '') return fallback;
  return value;
}

function settingBool(key, fallback) {
  const value = setting(key, null);
  if (value === null) return fallback;
  return String(value) === 'true' || String(value) === '1';
}

function openDetailOnClick() {
  return settingBool('openDetailOnClick', false);
}

async function getBuvidCookie() {
  if (buvidCache) return buvidCache;
  try {
    let saved = await host.storage.kvGet(KV_BUVID);
    if (saved) {
      // 老版本只存了 buvid3/4；补一个稳定的 b_nut，避免每次启动都像新设备。
      if (!/b_nut=/.test(saved)) {
        saved += '; b_nut=' + Math.floor(Date.now() / 1000);
        try { host.storage.kvSet(KV_BUVID, saved); } catch (_) {}
      }
      buvidCache = saved;
      return saved;
    }
  } catch (_) {}
  try {
    const body = await requestJson(API + '/x/frontend/finger/spi', {
      skipCookie: true,
      timeoutMs: 8000
    });
    const data = (body && body.data) || {};
    if (data.b_3) {
      buvidCache = 'buvid3=' + data.b_3 + (data.b_4 ? '; buvid4=' + data.b_4 : '') + '; b_nut=' + Math.floor(Date.now() / 1000);
      try {
        host.storage.kvSet(KV_BUVID, buvidCache);
      } catch (_) {}
    }
  } catch (error) {
    log('warn', '获取 buvid 指纹失败：' + String((error && error.message) || error));
  }
  return buvidCache || '';
}

function mergeCookieHeader(primary, fallback) {
  const seen = {};
  const out = [];
  [primary, fallback].forEach(function (raw) {
    String(raw || '').split(';').forEach(function (part) {
      const index = part.indexOf('=');
      if (index <= 0) return;
      const name = part.slice(0, index).trim();
      if (!name || seen[name]) return;
      seen[name] = true;
      out.push(name + '=' + part.slice(index + 1).trim());
    });
  });
  return out.join('; ');
}

async function cookieHeader() {
  const userCookie = await getCookie();
  const buvid = await getBuvidCookie();
  return mergeCookieHeader(userCookie, buvid);
}

async function getCookie() {
  if (cookieCache !== null) return cookieCache;
  let raw = '';
  try {
    raw = String((await host.storage.secretGet('cookie')) || '').trim();
  } catch (_) {}
  if (raw && raw.indexOf('=') === -1) raw = 'SESSDATA=' + raw;
  cookieCache = raw;
  return raw;
}

function searchOrder() {
  const label = String(setting('searchOrder', '综合排序'));
  if (label === '最多播放') return 'click';
  if (label === '最新发布') return 'pubdate';
  return 'totalrank';
}

// ---------------------------------------------------------------------------
// 请求节流：B 站对同一设备的高频并发很敏感（412 / -352），
// 这里统一排队，最多 2 个在飞、相邻两次至少隔 120ms，撞 412 时退避重试一次。
// ---------------------------------------------------------------------------

const gate = { active: 0, queue: [], last: 0, blockedUntil: 0 };
const GATE_MAX = 2;
const GATE_GAP = 120;
const RISK_COOLDOWN_MS = 4000;

function pumpGate() {
  if (gate.active >= GATE_MAX || !gate.queue.length) return;
  // 撞到 412 后所有排队请求一起停几秒，避免“一批里剩下的继续撞”。
  if (Date.now() < gate.blockedUntil) {
    setTimeout(pumpGate, Math.min(1000, gate.blockedUntil - Date.now()));
    return;
  }
  const wait = GATE_GAP - (Date.now() - gate.last);
  if (wait > 0) {
    setTimeout(pumpGate, wait);
    return;
  }
  const job = gate.queue.shift();
  gate.active++;
  gate.last = Date.now();
  Promise.resolve().then(job.task).then(function (value) {
    job.resolve(value);
  }, function (error) {
    job.reject(error);
  }).then(function () {
    gate.active--;
    pumpGate();
  });
}

function gated(task) {
  return new Promise(function (resolve, reject) {
    gate.queue.push({ task: task, resolve: resolve, reject: reject });
    pumpGate();
  });
}

// 并发受限的批量执行：页数再多也不会同时打出去
async function mapLimited(list, limit, fn) {
  const items = list || [];
  const out = new Array(items.length);
  let cursor = 0;
  const workers = [];
  const width = Math.max(1, Math.min(Number(limit) || 1, items.length || 1));
  for (let w = 0; w < width; w++) {
    workers.push((async function () {
      for (;;) {
        const index = cursor++;
        if (index >= items.length) return;
        out[index] = await fn(items[index], index);
      }
    })());
  }
  await Promise.all(workers);
  return out;
}

async function requestJson(url, options) {
  const opts = options || {};
  const headers = {
    'User-Agent': UA,
    Referer: REFERER,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
  };
  if (!opts.skipCookie) {
    const cookie = await cookieHeader();
    if (cookie) headers.Cookie = cookie;
  }
  const extra = opts.headers || {};
  for (const key in extra) {
    if (Object.prototype.hasOwnProperty.call(extra, key)) headers[key] = extra[key];
  }
  const request = {
    url: url,
    method: opts.method || 'GET',
    headers: headers,
    timeoutMs: opts.timeoutMs || 15000
  };
  if (opts.body !== undefined) {
    request.body = opts.body;
    request.data = opts.body;
  }
  let resp = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    resp = await gated(function () { return host.net.request(request); });
    const status = resp && resp.statusCode;
    // 412 / 429 是风控，退一步再试一次就好，别连续硬撞
    if (status === 412 || status === 429) {
      gate.blockedUntil = Math.max(gate.blockedUntil, Date.now() + RISK_COOLDOWN_MS);
      if (attempt === 0) {
        log('warn', '请求被限流（' + status + '），全局暂停几秒后重试');
        continue;
      }
    }
    break;
  }
  if (!resp || resp.statusCode < 200 || resp.statusCode >= 300) {
    throw new Error('B站接口 HTTP ' + (resp && resp.statusCode));
  }
  let body = resp.body;
  if (!body || typeof body !== 'object') {
    try {
      body = JSON.parse(resp.bodyText || '{}');
    } catch (_) {
      body = {};
    }
  }
  return body;
}

async function apiGet(path, params, options) {
  const opts = options || {};
  let query = toQuery(params || {});
  if (opts.wbi) {
    query = await wbiSign(params || {});
  }
  const url = API + path + (query ? '?' + query : '');
  const body = await requestJson(url, opts);
  if (!body || body.code !== 0) {
    const error = new Error((body && body.message) || 'B站接口异常');
    error.biliCode = body ? body.code : -1;
    throw error;
  }
  return body.data;
}

// ---------------------------------------------------------------------------
// Wbi 签名
// ---------------------------------------------------------------------------

function keyFromUrl(url) {
  const text = String(url || '');
  const name = text.slice(text.lastIndexOf('/') + 1);
  return name.split('.')[0];
}

function mixinKey(imgKey, subKey) {
  const raw = imgKey + subKey;
  let out = '';
  for (let i = 0; i < WBI_TAB.length; i++) {
    const idx = WBI_TAB[i];
    if (idx < raw.length) out += raw.charAt(idx);
  }
  return out.slice(0, 32);
}

const WBI_TTL_MS = 12 * 3600 * 1000;

async function fetchWbiKeys() {
  let body;
  try {
    body = await requestJson(API + '/x/web-interface/nav', { timeoutMs: 10000 });
  } catch (error) {
    // Cookie 失效或账号接口被风控时，导航接口可能连匿名 Wbi 密钥一起拒；
    // 去掉 Cookie 再取一次公开密钥，避免整页跟着登录态一起挂掉。
    log('warn', 'Wbi 密钥请求失败，尝试匿名重取：' + String((error && error.message) || error));
    body = await requestJson(API + '/x/web-interface/nav', { timeoutMs: 8000, skipCookie: true });
  }
  const data = (body && body.data) || {};
  const wbi = data.wbi_img || {};
  const imgKey = keyFromUrl(wbi.img_url);
  const subKey = keyFromUrl(wbi.sub_url);
  if (!imgKey || !subKey) throw new Error('获取 B 站 Wbi 密钥失败');
  const cache = { img: imgKey, sub: subKey, ts: Date.now() };
  try {
    host.storage.kvSet(KV_WBI, JSON.stringify(cache));
  } catch (_) {}
  return cache;
}

let wbiPending = null;

async function getWbiKeys(force) {
  if (!force) {
    try {
      const raw = await host.storage.kvGet(KV_WBI);
      if (raw) {
        const cache = JSON.parse(raw);
        if (cache && cache.img && cache.sub && Date.now() - Number(cache.ts || 0) < WBI_TTL_MS) {
          return cache;
        }
      }
    } catch (_) {}
  }
  if (wbiPending) return wbiPending;
  wbiPending = fetchWbiKeys();
  try {
    return await wbiPending;
  } catch (error) {
    // 新密钥取不到时，旧密钥通常还能再撑一阵；比整页直接报错更稳。
    try {
      const raw = await host.storage.kvGet(KV_WBI);
      const cache = raw ? JSON.parse(raw) : null;
      if (cache && cache.img && cache.sub) {
        log('warn', 'Wbi 密钥刷新失败，暂用上次缓存');
        return cache;
      }
    } catch (_) {}
    throw error;
  } finally {
    wbiPending = null;
  }
}

async function wbiSign(params, forceRefresh) {
  let keys = await getWbiKeys(Boolean(forceRefresh));
  let mix = mixinKey(keys.img, keys.sub);
  const signed = {};
  for (const key in params) {
    if (Object.prototype.hasOwnProperty.call(params, key)) signed[key] = params[key];
  }
  signed.wts = Math.round(Date.now() / 1000);
  const query = toQuery(signed).replace(/[!'()*]/g, function (ch) {
    return encodeURIComponent(ch);
  });
  signed.w_rid = host.utils.crypto.md5(query + mix);
  return toQuery(signed);
}

async function wbiGet(path, params, options) {
  const opts = options || {};
  try {
    return await apiGet(path, params, { wbi: true, timeoutMs: opts.timeoutMs });
  } catch (error) {
    if (error && (error.biliCode === -403 || error.biliCode === -412)) {
      log('warn', 'Wbi 密钥可能过期，刷新后重试一次');
      const query = await wbiSign(params, true);
      const body = await requestJson(API + path + '?' + query, opts);
      if (body && body.code === 0) return body.data;
      throw new Error((body && body.message) || 'B站接口鉴权失败');
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// 数据获取
// ---------------------------------------------------------------------------

function mapVideo(item) {
  const raw = item || {};
  const owner = raw.owner || {};
  const bvid = String(raw.bvid || '');
  const aid = raw.aid != null ? String(raw.aid) : '';
  const cid = raw.cid != null ? String(raw.cid) : '';
  const title = stripHtml(raw.title) || '未命名视频';
  const artist = stripHtml(owner.name || raw.author || '哔哩哔哩');
  const album = stripHtml(raw.tname || (raw.tid ? 'B站音乐' : '哔哩哔哩'));

  return {
    id: SOURCE + ':' + (bvid || aid),
    sourceId: SOURCE,
    title: title,
    artist: artist,
    album: album,
    durationMs: parseDurationMs(raw.duration),
    coverUrl: fixCover(raw.pic || raw.cover || raw.cover43),
    quality: '192K',
    playCount: Number((raw.stat && (raw.stat.view || raw.stat.play)) || raw.play || 0) || 0,
    danmakuCount: Number((raw.stat && raw.stat.danmaku) || raw.danmaku || 0) || 0,
    pluginExtra: {
      bvid: bvid,
      aid: aid,
      cid: cid,
      page: 1,
      upMid: owner.mid != null ? String(owner.mid) : raw.mid != null ? String(raw.mid) : ''
    }
  };
}


function dedupeTracks(list) {
  const seen = {};
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const track = list[i];
    if (!track || !track.pluginExtra || !track.pluginExtra.bvid) continue;
    if (seen[track.pluginExtra.bvid]) continue;
    seen[track.pluginExtra.bvid] = true;
    out.push(track);
  }
  return out;
}

// 短时列表缓存：同一页 60~120 秒内只请求一次，并发请求共用同一个 Promise
const listMemo = new Map();

function memoList(key, ttl, fn) {
  const hit = listMemo.get(key);
  if (hit && hit.pending) return hit.pending;
  if (hit && Date.now() - hit.ts < ttl) return Promise.resolve(hit.value);
  const task = Promise.resolve().then(fn).then(function (value) {
    listMemo.set(key, { ts: Date.now(), value: value });
    return value;
  }, function (error) {
    listMemo.delete(key);
    throw error;
  });
  listMemo.set(key, { ts: Date.now(), value: hit ? hit.value : null, pending: task });
  return task;
}

// 带缓存的取数入口：首页/曲库/收藏夹页共用，避免来回切页重复请求
function fetchRanking() {
  return memoList('rank', 90000, fetchRankingRaw);
}

function fetchLatest(page) {
  const pn = Math.max(1, Number(page) || 1);
  return memoList('latest:' + pn, 60000, function () { return fetchLatestRaw(pn); });
}

function fetchFavFolders() {
  return memoList('my_folders', 120000, fetchFavFoldersRaw);
}

function fetchCollectedFavFolders() {
  return memoList('collected_folders', 120000, fetchCollectedFavFoldersRaw);
}

function fetchFavFolderInfo(mediaId) {
  return memoList('folder_info:' + String(mediaId || ''), 120000, function () { return fetchFavFolderInfoRaw(mediaId); });
}

async function fetchRankingRaw() {
  const data = await apiGet('/x/web-interface/ranking/v2', { rid: 3, type: 'all' }, { timeoutMs: 15000 });
  return dedupeTracks(((data && data.list) || []).map(mapVideo));
}

async function fetchLatestRaw(page) {
  const pn = Math.max(1, Number(page) || 1);
  const data = await apiGet(
    '/x/web-interface/newlist',
    { rid: 3, type: 0, pn: pn, ps: PAGE_SIZE },
    { timeoutMs: 15000 }
  );
  const list = dedupeTracks(((data && data.archives) || []).map(mapVideo));
  const total = data && data.page ? Number(data.page.count || 0) : 0;
  return { list: list, total: total, page: pn, hasMore: list.length >= PAGE_SIZE };
}

function searchVideos(keyword, page, limit, order) {
  const pn = Math.max(1, Number(page) || 1);
  const size = Math.min(50, Math.max(1, Number(limit) || PAGE_SIZE));
  const ord = order || 'totalrank';
  const key = ['search', String(keyword || '').trim(), pn, size, ord, settingBool('musicOnly', true) ? 1 : 0].join('|');
  return memoList(key, 180000, function () { return searchVideosRaw(keyword, pn, size, ord); });
}

async function searchVideosRaw(keyword, page, limit, order) {
  const params = {
    search_type: 'video',
    keyword: String(keyword || '').trim(),
    page: Math.max(1, Number(page) || 1),
    page_size: Math.min(50, Math.max(1, Number(limit) || PAGE_SIZE)),
    order: order || 'totalrank'
  };
  if (settingBool('musicOnly', true)) params.tids = 3;

  let data;
  try {
    data = await wbiGet('/x/web-interface/wbi/search/type', params, { timeoutMs: 15000 });
  } catch (error) {
    log('warn', 'Wbi 搜索失败，尝试旧接口：' + String(error && error.message));
    data = await apiGet('/x/web-interface/search/type', params, { timeoutMs: 15000 });
  }
  if (data && !data.result && data.v_voucher) {
    log('warn', '搜索触发 B 站风控，保持当前设备身份并退避');
    throw new Error('B站搜索触发风控，请稍后重试，或在插件设置中填入 Cookie');
  }
  const list = dedupeTracks(((data && data.result) || []).map(mapVideo));
  const total = data ? Number(data.numResults || 0) : 0;
  return { list: list, total: total, page: params.page, hasMore: total > params.page * params.page_size && list.length > 0 };
}

async function fetchVideoDetailRaw(track) {
  const extra = (track && track.pluginExtra) || {};
  const params = {};
  if (extra.bvid) params.bvid = cleanBvid(extra.bvid) || extra.bvid;
  else if (extra.aid) params.aid = extra.aid;
  else return null;
  let data = null;
  try {
    data = await wbiGet('/x/web-interface/wbi/view', params, { timeoutMs: 12000 });
  } catch (_) {}
  if (!data) {
    try {
      data = await apiGet('/x/web-interface/view', params, { timeoutMs: 12000 });
    } catch (_) {}
  }
  return data || null;
}

function applyVideoDetail(track, data) {
  if (!track || !data) return data;
  const extra = track.pluginExtra || (track.pluginExtra = {});
  const ownerMid = data.owner && data.owner.mid != null ? String(data.owner.mid) : data.mid != null ? String(data.mid) : '';
  const staffList = Array.isArray(data.staff) ? data.staff : [];
  const upMids = [];
  if (ownerMid) upMids.push(ownerMid);
  for (let i = 0; i < staffList.length; i++) {
    const sm = staffList[i] && staffList[i].mid;
    if (sm != null && upMids.indexOf(String(sm)) === -1) upMids.push(String(sm));
  }
  if (upMids.length) {
    extra.upMids = upMids;
    if (!extra.upMid) extra.upMid = upMids[0];
  }
  if (!extra.cid && data.cid) extra.cid = String(data.cid);
  if (Array.isArray(data.pages) && data.pages.length) {
    extra.pages = data.pages.map(function (pg) {
      return {
        page: Number(pg.page) || 1,
        cid: String(pg.cid || ''),
        title: stripHtml(pg.part || ('P' + (pg.page || 1))),
        duration: Number(pg.duration) || 0
      };
    });
    const currentCid = String(extra.cid || '');
    let currentPage = 0;
    for (let i = 0; i < extra.pages.length; i++) {
      if (extra.pages[i].cid && extra.pages[i].cid === currentCid) currentPage = extra.pages[i].page;
    }
    if (!currentPage) currentPage = 1;
    extra.page = currentPage;
    if (!extra.cid && extra.pages[0]) extra.cid = extra.pages[0].cid;
  }
  if (!extra.bvid && data.bvid) extra.bvid = String(data.bvid);
  if (!extra.aid && data.aid != null) extra.aid = String(data.aid);
  // 视频详情里的 pic 才是稿件封面；列表/播放态带来的 coverUrl 可能属于别的歌，
  // 这里统一以详情为准，避免详情页背景铺成上一首的封面。
  if (data.pic) {
    extra.pic = fixCover(data.pic);
    track.coverUrl = extra.pic;
  }
  if (!track.durationMs) track.durationMs = parseDurationMs(data.duration);
  if (data.stat && typeof data.stat === 'object') {
    extra.stat = {
      view: Number(data.stat.view) || 0,
      danmaku: Number(data.stat.danmaku) || 0,
      reply: Number(data.stat.reply) || 0,
      like: Number(data.stat.like) || 0,
      coin: Number(data.stat.coin) || 0,
      favorite: Number(data.stat.favorite) || 0,
      share: Number(data.stat.share) || 0
    };
  }
  if (data.desc) extra.desc = stripHtml(data.desc);
  if (data.desc) track.description = stripHtml(data.desc);
  track.pluginExtra = extra;
  return data;
}

// 同一个稿件的详情 5 分钟内只取一次
function fetchVideoDetail(track) {
  const extra = (track && track.pluginExtra) || {};
  const key = String(extra.bvid || extra.aid || '');
  if (!key) return Promise.resolve(null);
  return memoList('video:' + key, 300000, function () { return fetchVideoDetailRaw(track); }).then(function (data) {
    if (!data) listMemo.delete('video:' + key);
    return applyVideoDetail(track, data);
  });
}

async function fetchVideoLiked(aid) {
  const key = String(aid || '');
  if (!key) return null;
  if (videoLikedCache.has(key)) return videoLikedCache.get(key);
  // relation 能拿到当前是否点赞；部分账号/版本不返回时再用 has/like 兜底。
  const paths = ['/x/web-interface/archive/relation', '/x/web-interface/archive/has/like'];
  for (let i = 0; i < paths.length; i++) {
    try {
      const data = await apiGet(paths[i], { aid: key }, { timeoutMs: 8000 });
      if (data !== null && data !== undefined) {
        const raw = typeof data === 'object' ? (data.like !== undefined ? data.like : data.liked) : data;
        if (raw === undefined || raw === null) continue;
        const liked = Boolean(Number(raw));
        videoLikedCache.set(key, liked);
        return liked;
      }
    } catch (_) {}
  }
  return null;
}

function isExplicitPart(track) {
  const extra = (track && track.pluginExtra) || {};
  return Boolean(extra.explicitPart || extra.part || Number(extra.page) > 1 ||
    (Number(extra.totalPages) > 1 && Number(extra.page) >= 1));
}

async function ensureCid(track) {
  const extra = (track && track.pluginExtra) || {};
  // 显式指定了分P的曲目（本P收藏/分P队列产出的 id 形如 bili:BVxx:cid:NN），
  // 必须沿用所选 P 的 cid，绝不能回落到第一集。
  if (isExplicitPart(track)) {
    if (extra.cid) return String(extra.cid);
    const page = Number(extra.page) || 1;
    const detail = await fetchVideoDetail(track);
    const pages = detail && detail.pages;
    if (Array.isArray(pages) && page >= 1 && page <= pages.length) {
      const picked = pages[page - 1] && pages[page - 1].cid;
      if (picked) {
        extra.cid = String(picked);
        track.pluginExtra = extra;
        return String(picked);
      }
    }
    return extra.cid ? String(extra.cid) : '';
  }
  if (extra.cid) return String(extra.cid);
  const detail = await fetchVideoDetail(track);
  const cid = detail && (detail.cid || (detail.pages && detail.pages[0] && detail.pages[0].cid));
  if (cid) {
    extra.cid = String(cid);
    track.pluginExtra = extra;
    return String(cid);
  }
  return '';
}

// ---------------------------------------------------------------------------
// 1.2.6 回填：A 版多P「查看分P/选集」连续播放队列（B 版原来只切P不连播）
// ---------------------------------------------------------------------------

function multipartAction(track) {
  return {
    id: 'openBiliParts', actionId: 'openBiliParts',
    label: '查看分P/选集', title: '查看分P/选集',
    subtitle: '按分集时长播放，从所选集连续播放',
    iconName: 'list', order: 25, payload: { track: track }
  };
}

// 多P行/卡片整张连播的回退——详情拿不到（或单P/旧 payload）时，
// 按原 libPlay/playRankingTrack/playLatestTrack 形状返回整张列表从该行开始播。
function biliAllFallback(track, payload) {
  const lists = [libTracks, homeRank, homeLatest];
  const wantIndex = Number(payload && payload.index) || 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < lists.length; i++) {
      const idx = lists[i].findIndex(function (t) { return t && t.id === track.id; });
      if (idx < 0) continue;
      if (pass === 0 && idx !== wantIndex) continue;
      return { playTracks: lists[i], startIndex: idx };
    }
  }
  return { playTracks: [track], startIndex: 0 };
}

function buildMultipartQueue(track, detail, pages) {
  const extra = track.pluginExtra || {};
  const bvid = String(detail.bvid || extra.bvid || '');
  if (!bvid || pages.some(function (p) {
    return !p || !/^\d+$/.test(String(p.cid || '')) || !Number.isInteger(Number(p.page)) ||
      Number(p.page) < 1 || !Number.isFinite(Number(p.duration)) || Number(p.duration) < 0;
  })) return { tracks: null, error: 'incomplete' };
  const tracks = pages.map(function (p) {
    return Object.assign({}, track, {
      id: SOURCE + ':' + bvid + ':cid:' + p.cid,
      sourceId: SOURCE,
      title: String(p.part || 'P' + p.page),
      album: String(detail.title || extra.parentTitle || track.title || bvid),
      durationMs: parseDurationMs(p.duration),
      pluginExtra: Object.assign({}, extra, {
        bvid: bvid, aid: String(detail.aid || extra.aid || ''), cid: String(p.cid),
        page: Number(p.page), part: String(p.part || 'P' + p.page),
        totalPages: pages.length, parentTitle: String(detail.title || extra.parentTitle || track.title || bvid),
        explicitPart: true
      })
    });
  });
  if (new Set(tracks.map(function (t) { return t.id; })).size !== tracks.length) {
    return { tracks: null, error: 'duplicate' };
  }
  return { tracks: tracks, error: '' };
}

async function multipartActionResult(payload, play) {
  const track = hydrateTrackExtra(payload.track);
  if (!track || !isBiliTrack(track)) return { toast: '缺少目标视频，请从该曲目的菜单重新打开选集' };
  try {
    const detail = await fetchVideoDetail(track);
    const pages = detail && detail.pages;
    if (!Array.isArray(pages) || !pages.length) return { toast: '没有取得分P/选集信息，请稍后重试' };
    if (pages.length === 1) return { toast: '这是单P视频，仍可按原方式点击播放' };
    const built = buildMultipartQueue(track, detail, pages);
    if (built.error === 'incomplete') return { toast: '分P信息不完整，请稍后重试' };
    if (built.error === 'duplicate') return { toast: '分P标识重复，无法建立连续播放队列' };
    const bvid = String(detail.bvid || (track.pluginExtra && track.pluginExtra.bvid) || '');
    const tracks = built.tracks;
    if (play) {
      const index = tracks.findIndex(function (t) {
        return String(t.pluginExtra.cid) === String(payload.cid) && Number(t.pluginExtra.page) === Number(payload.page);
      });
      if (index < 0) return { toast: '所选分P已变化，请重新打开选集' };
      return { playTracks: tracks, startIndex: index };
    }
    const total = tracks.reduce(function (sum, t) { return sum + t.durationMs; }, 0);
    return { page: {
      id: 'bili_parts_' + bvid, title: '分P/选集',
      subtitle: pages.length + '集 · 总计 ' + formatDuration(total) + ' · 从所选集连续播放',
      blocks: [{ id: 'bili_parts_list', type: 'media_list', title: String(detail.title || track.title || bvid),
        items: tracks.map(function (t) { return {
          id: t.id, title: t.title, subtitle: 'P' + t.pluginExtra.page + ' · ' + formatDuration(t.durationMs),
          coverUrl: t.coverUrl, actionId: 'playBiliPart',
          payload: { track: track, cid: t.pluginExtra.cid, page: t.pluginExtra.page },
          presentation: { metadataLine: formatDuration(t.durationMs) }
        }; })
      }]
    } };
  } catch (_) {
    return { toast: '分P/选集加载失败，请检查网络后重试' };
  }
}

// ---------------------------------------------------------------------------
// 登录态派生（不改登录流程，只读已有 Cookie / nav）
// ---------------------------------------------------------------------------

let midCache = { mid: '', ts: 0 };
let profileCache = { data: null, ts: 0 };

function hydrateTrackExtra(track) {
  if (!track) return track;
  const extra = track.pluginExtra || (track.pluginExtra = {});
  const existingBvid = cleanBvid(extra.bvid);
  if (existingBvid) {
    if (extra.bvid !== existingBvid) extra.bvid = existingBvid;
    return track;
  }
  if (extra.aid) return track;
  const rawId = String(track.id || '');
  const body = rawId.indexOf(SOURCE + ':') === 0 ? rawId.slice(SOURCE.length + 1) : rawId;
  const bv = cleanBvid(body);
  if (bv) extra.bvid = bv;
  else if (/^\d+$/.test(body)) extra.aid = body;
  track.pluginExtra = extra;
  return track;
}

function isBiliTrack(track) {
  if (!track) return false;
  hydrateTrackExtra(track);
  return track.sourceId === SOURCE ||
    String(track.id || '').indexOf(SOURCE + ':') === 0 ||
    Boolean(track.pluginExtra && (track.pluginExtra.bvid || track.pluginExtra.aid));
}

async function getProfile() {
  if (profileCache.data && Date.now() - profileCache.ts < 10 * 60 * 1000) return profileCache.data;
  const nav = await fetchNav();
  if (nav && nav.code === 0 && nav.data) {
    const data = nav.data;
    profileCache = {
      data: {
        mid: data.mid != null ? String(data.mid) : '',
        name: String(data.uname || '哔哩哔哩用户'),
        face: fixCover(data.face || ''),
        vip: Number(data.vipStatus) === 1
      },
      ts: Date.now()
    };
    if (profileCache.data.mid) midCache = { mid: profileCache.data.mid, ts: Date.now() };
    return profileCache.data;
  }
  return null;
}

async function getMid() {
  if (midCache.mid && Date.now() - midCache.ts < 10 * 60 * 1000) return midCache.mid;
  const profile = await getProfile();
  return profile && profile.mid ? profile.mid : '';
}

async function cookieValue(name) {
  const raw = await getCookie();
  const target = String(name || '').toLowerCase();
  const parts = String(raw || '').split(';');
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i].trim();
    const eq = seg.indexOf('=');
    if (eq <= 0) continue;
    if (seg.slice(0, eq).trim().toLowerCase() === target) return seg.slice(eq + 1).trim();
  }
  return '';
}

async function csrfToken() {
  return cookieValue('bili_jct');
}

async function apiPostForm(path, form, options) {
  const opts = options || {};
  const body = Object.keys(form || {})
    .filter(function (key) { return form[key] !== undefined && form[key] !== null; })
    .map(function (key) { return encodeURIComponent(key) + '=' + encodeURIComponent(String(form[key])); })
    .join('&');
  const data = await requestJson(API + path, {
    method: 'POST',
    body: body,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Origin: REFERER
    },
    timeoutMs: opts.timeoutMs || 15000
  });
  if (!data || data.code !== 0) {
    const error = new Error((data && data.message) || 'B站写操作失败');
    error.biliCode = data ? data.code : -1;
    throw error;
  }
  return data.data;
}

// ---------------------------------------------------------------------------
// 字幕 → 歌词
// ---------------------------------------------------------------------------

function formatLrcTime(seconds) {
  const totalCs = Math.round(Math.max(0, Number(seconds) || 0) * 100);
  const m = Math.floor(totalCs / 6000);
  const s = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s)) + '.' + (cs < 10 ? '0' + cs : String(cs));
}

function cleanLyricText(value) {
  return String(value == null ? '' : value)
    .replace(/[♪♫🎵🎶]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function subtitleToLrc(payload) {
  const list = (payload && payload.body) || [];
  const lines = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] || {};
    const content = cleanLyricText(row.content);
    if (!content) continue;
    lines.push('[' + formatLrcTime(row.from) + ']' + content);
  }
  return lines.join('\n');
}

function pickSubtitle(subtitles) {
  const list = Array.isArray(subtitles) ? subtitles.filter(function (s) { return s && s.subtitle_url; }) : [];
  if (!list.length) return null;
  const priority = ['zh-CN', 'zh-Hans', 'zh', 'ai-zh', 'zh-Hant', 'ai-zh-Hans'];
  for (let i = 0; i < priority.length; i++) {
    for (let j = 0; j < list.length; j++) {
      if (String(list[j].lan || '') === priority[i]) return list[j];
    }
  }
  for (let i = 0; i < list.length; i++) {
    if (String(list[i].lan || '').indexOf('zh') === 0 && String(list[i].lan || '').indexOf('ai-') !== 0) return list[i];
  }
  return list[0];
}

async function fetchSubtitleLrc(track) {
  const extra = (track && track.pluginExtra) || {};
  let aid = extra.aid ? String(extra.aid) : '';
  let cid = extra.cid ? String(extra.cid) : '';
  if (!cid) cid = await ensureCid(track);
  if (!aid) {
    const detail = await fetchVideoDetail(track);
    aid = detail && detail.aid != null ? String(detail.aid) : extra.aid ? String(extra.aid) : '';
  }
  if (!aid || !cid) return null;

  const data = await wbiGet('/x/player/wbi/v2', { aid: aid, cid: cid }, { timeoutMs: 15000 });
  const subtitle = (data && data.subtitle) || {};
  const picked = pickSubtitle(subtitle.subtitles);
  if (!picked) return null;

  const url = fixCover(picked.subtitle_url);
  const resp = await host.net.request({
    url: url,
    method: 'GET',
    headers: {
      'User-Agent': UA,
      Referer: REFERER,
      Accept: 'application/json, text/plain, */*'
    },
    timeoutMs: 15000
  });
  if (!resp || resp.statusCode < 200 || resp.statusCode >= 300) return null;
  let payload = resp.body;
  if (!payload || typeof payload !== 'object') {
    try { payload = JSON.parse(resp.bodyText || '{}'); } catch (_) { payload = {}; }
  }
  const lrc = subtitleToLrc(payload);
  return lrc || null;
}

// ---------------------------------------------------------------------------
// 收藏夹 → 歌单
// ---------------------------------------------------------------------------

const KV_DEFAULT_FAV = 'bili_default_fav_v1';
const KV_COMMENT_LIKES = 'bili_comment_likes_v1';

function readJson(key, fallback) {
  try {
    const raw = bili33KvMemo[key];
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeJson(key, value) {
  const s = JSON.stringify(value);
  bili33KvMemo[key] = s;
  try { host.storage.kvSet(key, s); } catch (_) {}
}

// 软件收藏夹只存在插件本地：B 站收藏接口只认稿件 aid，不支持按 P 收藏。
// 同一个列表里同时放整稿视频（kind=video）和单个分P（kind=part），不再分两个页面。
const KV_PART_FAVS = 'bili_part_favs_v1';

function partFavList() {
  const list = readJson(KV_PART_FAVS, []);
  if (!Array.isArray(list)) return [];
  return list.filter(function (x) { return x && x.bvid && x.page; }).map(function (x) {
    if (!x.kind) x.kind = 'part';
    return x;
  });
}

function savePartFavList(list) {
  writeJson(KV_PART_FAVS, (list || []).slice(0, 500));
}

function partFavKey(bvid, page, kind) {
  return cleanBvid(bvid) + '#' + String(kind || 'part') + '#' + String(Number(page) || 1);
}

function partFavFind(bvid, page, kind) {
  const key = partFavKey(bvid, page, kind);
  return partFavList().find(function (x) {
    return partFavKey(x.bvid, x.page, x.kind || 'part') === key;
  }) || null;
}

function partFavRecordFrom(track, page, kind) {
  const extra = (track && track.pluginExtra) || {};
  const bvid = cleanBvid(extra.bvid || (track && track.id));
  if (!bvid) return null;
  const k = kind === 'video' ? 'video' : 'part';
  const p = k === 'video' ? 1 : (Number(page) || Number(extra.page) || 1);
  const pages = Array.isArray(extra.pages) ? extra.pages : [];
  const pg = pages.find(function (x) { return Number(x.page) === p; }) || {};
  const cid = k === 'video'
    ? String((pages[0] && pages[0].cid) || (Number(extra.page) === 1 ? extra.cid : '') || '')
    : String(pg.cid || (p === Number(extra.page) ? extra.cid : '') || '');
  return {
    kind: k,
    bvid: bvid,
    aid: String(extra.aid || ''),
    cid: cid,
    page: p,
    title: String((track && track.title) || ''),
    artist: String((track && track.artist) || ''),
    coverUrl: (track && track.coverUrl) || '',
    durationMs: pg.duration ? Number(pg.duration) * 1000 : (Number(track && track.durationMs) || 0),
    partTitle: k === 'part' ? String(pg.title || '') : '',
    addedAt: Date.now()
  };
}

function partFavDisplayTitle(rec) {
  const r = rec || {};
  const title = String(r.title || 'B站视频');
  if ((r.kind || 'part') === 'video') return title;
  const partName = String(r.partTitle || '').replace(/^P\d+\s*/, '').trim();
  return 'P' + (Number(r.page) || 1) + (partName ? ' ' + partName : '') + ' · ' + title;
}

function partFavTrack(rec) {
  const r = rec || {};
  const page = Number(r.page) || 1;
  const kind = r.kind || 'part';
  const bvid = cleanBvid(r.bvid || r.id);
  const partName = String(r.partTitle || '').replace(/^P\d+\s*/, '').trim();
  return {
    id: SOURCE + ':' + bvid + (kind === 'video' ? ':video' : ':p' + page),
    sourceId: SOURCE,
    title: String(r.title || 'B站视频'),
    artist: String(r.artist || '哔哩哔哩'),
    album: kind === 'video' ? '收藏' : ('收藏 · P' + page + (partName ? ' ' + partName : '')),
    durationMs: Number(r.durationMs) || 0,
    coverUrl: r.coverUrl || null,
    quality: '192K',
    playCount: 0,
    danmakuCount: 0,
    pluginExtra: {
      bvid: bvid,
      aid: String(r.aid || ''),
      cid: String(r.cid || ''),
      page: page,
      softKind: kind,
      partTitle: String(r.partTitle || ''),
      upMid: ''
    }
  };
}


// 老版本/从收藏夹直接收进软件收藏夹的分P，可能没有存 cid。
// 播放前补一次稿件详情，把对应 P 的 cid 填回去，避免点开没声音。
async function hydrateSoftFavTrack(rec) {
  const t = partFavTrack(rec);
  const extra = t.pluginExtra || {};
  if (extra.cid) return t;
  const want = Number(extra.page) || 1;
  try {
    const detail = await fetchVideoDetail(t);
    const pages = Array.isArray(extra.pages) ? extra.pages : [];
    const pg = pages.find(function (x) { return Number(x.page) === want; }) || pages[0];
    if (pg && pg.cid) {
      extra.cid = String(pg.cid);
      extra.page = Number(pg.page) || want;
      rec.cid = extra.cid;
      rec.page = extra.page;
      if (pg.duration) {
        t.durationMs = Number(pg.duration) * 1000;
        rec.durationMs = t.durationMs;
      }
    } else if (detail && detail.cid && want === 1) {
      extra.cid = String(detail.cid);
      rec.cid = extra.cid;
    }
  } catch (error) {
    log('warn', '软件收藏补 cid 失败 ' + String(rec && rec.bvid || '') + '：' + String((error && error.message) || error));
  }
  return t;
}

function favEntryKind(raw) {
  const f = raw || {};
  if (Number(f.season_id) > 0) return 'season';
  if (Number(f.season_type) > 0) return 'season';
  if (Number(f.type) === 21) return 'season';
  return 'folder';
}

function mapFavFolder(raw, collected) {
  const f = raw || {};
  const upper = f.upper || {};
  const kind = favEntryKind(f);
  return {
    kind: kind,
    seasonId: kind === 'season' ? String(f.season_id || f.id || '') : '',
    upperMid: upper.mid != null ? String(upper.mid) : '',
    id: String(f.id || ''),
    title: stripHtml(f.title) || '未命名收藏夹',
    mediaCount: Number(f.media_count) || 0,
    playCount: Number(f.play_count) || 0,
    cover: fixCover(f.cover),
    intro: stripHtml(f.intro || ''),
    attr: Number(f.attr) || 0,
    state: Number(f.state) || 0,
    collected: Boolean(collected),
    ownerName: stripHtml(upper.name || ''),
    ownerMid: upper.mid != null ? String(upper.mid) : ''
  };
}

async function fetchFavFoldersRaw() {
  const mid = await getMid();
  if (!mid) return [];
  const data = await apiGet('/x/v3/fav/folder/created/list-all', { up_mid: mid }, { timeoutMs: 15000 });
  const list = (data && data.list) || [];
  return list.map(function (f) { return mapFavFolder(f, false); }).filter(function (f) { return f.id; });
}

let savedTotals = { fav: 0, season: 0 };
let collectedSample = [];
let collectedKinds = { folder: 0, season: 0 };

async function fetchCollectedFavFoldersRaw() {
  const mid = await getMid();
  if (!mid) return [];
  const all = [];
  const seen = {};
  const PS = 20;
  let total = 0;
  const fetchCollectedPage = function (pn) {
    return apiGet('/x/v3/fav/folder/collected/list', {
      up_mid: mid,
      pn: pn,
      ps: PS,
      platform: 'web'
    }, { timeoutMs: 15000 });
  };
  // 先取第 1 页拿到总数，剩下的页并发拉，避免一页页串行等
  let collectedPages = [];
  try {
    const firstData = await fetchCollectedPage(1);
    const totalCount = Number(firstData && firstData.count) || 0;
    // 不再把订阅合集硬限制为 8 页（160 条）；保留安全上限，避免异常总数导致无限请求。
    const requestedPages = Math.max(1, Math.ceil((totalCount || PS) / PS));
    const pages = Math.min(100, requestedPages);
    if (requestedPages > pages) {
      log('warn', '订阅合集数量超过单次扫描安全上限：接口报告 ' + totalCount + ' 条，本次最多扫描 ' + (pages * PS) + ' 条');
    }
    collectedPages = [firstData];
    if (pages > 1) {
      const restNums = [];
      for (let pn = 2; pn <= pages; pn++) restNums.push(pn);
      const rest = await mapLimited(restNums, 3, async function (pn) {
        try {
          return await fetchCollectedPage(pn);
        } catch (firstError) {
          // 网络抖动时重试一次；失败页保留占位，后续页仍继续扫描。
          try {
            return await fetchCollectedPage(pn);
          } catch (secondError) {
            log('warn', '订阅合集第 ' + pn + ' 页连续失败，已跳过该页：' + String((secondError && secondError.message) || secondError));
            return null;
          }
        }
      });
      collectedPages = collectedPages.concat(rest);
    }
  } catch (error) {
    log('warn', '订阅第 1 页失败：' + String((error && error.message) || error));
  }
  for (let pn = 1; pn <= collectedPages.length; pn++) {
    const data = collectedPages[pn - 1];
    if (!data) {
      log('warn', '订阅合集第 ' + pn + ' 页未取得数据，本次结果可能不完整');
      continue;
    }
    const list = (data && data.list) || [];
    const count = Number(data && data.count) || 0;
    if (count) total = count;
    let added = 0;
    for (let i = 0; i < list.length; i++) {
      const rawItem = list[i] || {};
      if (collectedSample.length < 6) {
        collectedSample.push([rawItem.title, 'type=' + rawItem.type, 'sid=' + rawItem.season_id, 'stype=' + rawItem.season_type, 'id=' + rawItem.id, 'mid=' + (rawItem.upper && rawItem.upper.mid)].join(' | '));
      }
      const folder = mapFavFolder(list[i], true);
      collectedKinds[folder.kind === 'season' ? 'season' : 'folder']++;
      const key = folder.kind === 'season' ? 'season_' + folder.seasonId : folder.id;
      if (!key || seen[key]) continue;
      seen[key] = true;
      all.push(folder);
      added++;
    }
    log('info', '订阅页码 ' + pn + '：返回 ' + list.length + '，新增 ' + added + '，累计 ' + all.length + ' / ' + total);
    if (!list.length) break;
    // 某页可能只有重复条目；只要接口总页数尚未覆盖，就继续读后续页。
    if (total && all.length >= total) break;
  }
  savedTotals.fav = total || all.length;
  return all;
}

let seasonDiag = [];

async function fetchFavSeasons() {
  const mid = await getMid();
  if (!mid) return [];
  const out = [];
  const seen = {};
  seasonDiag = [];
  const PS = 20;
  const attempts = [
    { label: '合集', path: '/x/v3/fav/folder/collected/list', kind: 'folder', pageKey: 'pn', sizeKey: 'ps', extra: { up_mid: mid, platform: 'web', type: 21 } },
    { label: '合集', path: '/x/v3/fav/folder/collected/list', kind: 'folder', pageKey: 'pn', sizeKey: 'ps', extra: { up_mid: mid, platform: 'web', type: 2 } }
  ];
  for (let ai = 0; ai < attempts.length; ai++) {
    const at = attempts[ai];
    let got = 0;
    let reported = 0;
    for (let pn = 1; pn <= 60; pn++) {
      const params = {};
      for (const k in at.extra) params[k] = at.extra[k];
      params[at.pageKey] = pn;
      params[at.sizeKey] = PS;
      let data = null;
      try {
        data = await apiGet(at.path, params, { timeoutMs: 15000 });
      } catch (error) {
        seasonDiag.push(at.label + '：' + String((error && error.message) || error).slice(0, 30) + '（' + String((error && error.biliCode) || '?') + '）');
        break;
      }
      const raw = (data && (data.list || data.items || (data.data && (data.data.list || data.data.items)))) || [];
      const count = Number(data && (data.count || data.total || (data.page && data.page.total))) || 0;
      if (count > reported) reported = count;
      let added = 0;
      for (let i = 0; i < raw.length; i++) {
        let item = null;
        if (at.kind === 'folder') {
          const folder = mapFavFolder(raw[i], true);
          if (!folder || folder.kind !== 'season' || !folder.seasonId) continue;
          item = folder;
        } else {
          const it = raw[i] || {};
          const seasonId = String(it.season_id || it.seasonId || '');
          if (!seasonId) continue;
          item = {
            kind: 'season',
            id: 'season_' + seasonId,
            seasonId: seasonId,
            mid: String(it.mid || it.up_mid || ''),
            title: stripHtml(it.title || it.name) || '未命名合集',
            cover: fixCover(it.cover || ''),
            mediaCount: Number(it.total_count || it.media_count || it.ep_count) > 0
              ? Number(it.total_count || it.media_count || it.ep_count) : 0
          };
        }
        const key = String(item.seasonId);
        if (!key || seen[key]) continue;
        seen[key] = true;
        out.push(item);
        added++;
        got++;
      }
      log('info', '合集订阅 ' + at.label + ' 第 ' + pn + ' 页：返回 ' + raw.length + '，新增 ' + added + '，累计 ' + out.length);
      if (!raw.length || !added) break;
      if (reported && got >= reported) break;
    }
    if (got) {
      const sample = out.slice(0, 3).map(function (x) { return x.title; }).join(' / ');
      seasonDiag.push(at.label + '：' + got + ' 条' + (reported ? '（接口称共 ' + reported + '）' : '') + '，示例：' + sample);
    }
  }
  savedTotals.season = Math.max(out.length, 0);
  return out;
}

async function fetchFavFolderInfoRaw(mediaId) {
  const id = String(mediaId || '');
  if (!id) return null;
  try {
    const data = await apiGet('/x/v3/fav/folder/info', { media_id: id }, { timeoutMs: 12000 });
    if (data) return mapFavFolder(data);
  } catch (_) {}
  const folders = await fetchFavFolders();
  for (let i = 0; i < folders.length; i++) if (folders[i].id === id) return folders[i];
  const collected = await fetchCollectedFavFolders().catch(function () { return []; });
  for (let i = 0; i < collected.length; i++) if (collected[i].id === id) return collected[i];
  return null;
}

function mapFavMedia(raw) {
  const m = raw || {};
  const bvid = String(m.bvid || '');
  const aid = m.id != null ? String(m.id) : '';
  const upper = m.upper || {};
  return {
    id: SOURCE + ':' + (bvid || aid),
    sourceId: SOURCE,
    title: stripHtml(m.title) || '未命名视频',
    artist: stripHtml(upper.name || '哔哩哔哩'),
    album: 'B站收藏夹',
    durationMs: parseDurationMs(m.duration),
    coverUrl: fixCover(m.cover),
    quality: '192K',
    favTime: Number(m.fav_time) || 0,
    pubTime: Number(m.pubtime) || 0,
    playCount: Number(m.cnt_info && m.cnt_info.play) || 0,
    pluginExtra: {
      bvid: bvid,
      aid: aid,
      cid: '',
      page: 1,
      partCount: Number(m.page) || 1,
      upMid: upper.mid != null ? String(upper.mid) : ''
    }
  };
}

// 收藏夹里有什么就显示什么：失效、已删除、音频、合集都保留，
// 只丢掉完全没有 id 的空条目。
function isUsableFavMedia(m) {
  return Boolean(m && (m.bvid || m.id != null));
}


// 有些收藏夹 /x/v3/fav/resource/list 会返回空 medias，但 /resource/ids 明明有内容。
// 这时按 ids 分页，再用 /resource/infos 批量补标题、封面和时长，避免整页误报为空。
async function fetchFavItemsViaIds(ids, page) {
  const pn = Math.max(1, Number(page) || 1);
  const slice = ids.slice((pn - 1) * 20, pn * 20);
  if (!slice.length) return { list: [], total: ids.length, page: pn, hasMore: false };
  const resources = slice.map(function (item) {
    return String(item.id) + ':' + (Number(item.type) || 2);
  }).join(',');
  const data = await apiGet('/x/v3/fav/resource/infos', { resources: resources, platform: 'web' }, { timeoutMs: 15000 });
  const rows = Array.isArray(data) ? data : [];
  const byId = {};
  rows.forEach(function (row) {
    if (row && row.id != null) byId[String(row.id)] = row;
  });
  const list = slice.map(function (item) {
    const row = Object.assign({}, byId[String(item.id)] || {});
    row.id = row.id != null ? row.id : item.id;
    row.bvid = row.bvid || item.bvid || item.bv_id || '';
    row.type = row.type || item.type;
    return row;
  }).filter(isUsableFavMedia).map(mapFavMedia);
  return {
    list: list,
    total: ids.length,
    page: pn,
    hasMore: pn * 20 < ids.length
  };
}

async function fetchFavItems(mediaId, page) {
  const pn = Math.max(1, Number(page) || 1);
  // 先用最朴素的参数（和早期版本一致），部分账号/收藏夹在带 order、type
  // 参数时会直接返回空列表；空了再逐级加参数重试。
  let data = null;
  let list = [];
  let total = 0;
  const attempts = [
    { minimal: true },
    { minimal: false },
    { minimal: true, extra: { mobi_app: 'android', build: '7380300' } }
  ];
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const params = {
        media_id: String(mediaId),
        pn: pn,
        ps: 20,
        platform: 'web'
      };
      if (!attempt.minimal) {
        params.keyword = '';
        params.order = 'mtime';
        params.type = 0;
      }
      if (attempt.extra) Object.assign(params, attempt.extra);
      const pageData = await apiGet('/x/v3/fav/resource/list', params, { timeoutMs: 15000 });
      const raw = (pageData && pageData.medias) || [];
      const mapped = dropInvalidFavRaws(raw).filter(isUsableFavMedia).map(mapFavMedia);
      const count = Number(pageData && pageData.info && pageData.info.media_count) || mapped.length;
      if (!data) data = pageData;
      if (mapped.length) {
        data = pageData;
        list = mapped;
        total = count;
        break;
      }
      if (!total && count) total = count;
    } catch (error) {
      log('warn', '收藏夹第 ' + (i + 1) + ' 次取数失败：' + String((error && error.message) || error));
    }
  }
  let idsCount = -1;
  let idsData = null;
  if (!list.length) {
    try {
      const ids = await apiGet('/x/v3/fav/resource/ids', { media_id: String(mediaId) }, { timeoutMs: 12000 });
      if (Array.isArray(ids)) {
        idsCount = ids.length;
        idsData = ids;
      }
    } catch (error) {
      log('warn', '收藏夹 ids 探测失败：' + String((error && error.message) || error));
    }
  }
  let fallback = null;
  if (!list.length && idsData && idsData.length) {
    try {
      fallback = await fetchFavItemsViaIds(idsData, pn);
      if (fallback.list.length) {
        list = fallback.list;
        total = fallback.total;
        data = { has_more: fallback.hasMore };
      }
    } catch (error) {
      log('warn', '收藏夹 ids 详情兜底失败：' + String((error && error.message) || error));
    }
  }
  return {
    list: list,
    total: total || (fallback && fallback.total) || list.length,
    page: pn,
    hasMore: Boolean(data && data.has_more),
    idsCount: idsCount
  };
}



async function getDefaultFavId() {
  try {
    const cached = await host.storage.kvGet(KV_DEFAULT_FAV);
    if (cached) return String(cached);
  } catch (_) {}
  const folders = await fetchFavFolders();
  if (!folders.length) return '';
  let picked = null;
  for (let i = 0; i < folders.length; i++) {
    if ((folders[i].attr & 2) === 0 || folders[i].title.indexOf('默认') !== -1) { picked = folders[i]; break; }
  }
  if (!picked) picked = folders[0];
  try { host.storage.kvSet(KV_DEFAULT_FAV, String(picked.id)); } catch (_) {}
  return String(picked.id);
}

const KV_FAV_COVERS = 'bili_fav_covers_v1';

function coverCache() {
  const map = readJson(KV_FAV_COVERS, {});
  return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
}

async function fetchFavCover(mediaId) {
  const data = await apiGet('/x/v3/fav/resource/list', {
    media_id: String(mediaId),
    pn: 1,
    ps: 1,
    platform: 'web'
  }, { timeoutMs: 2500 });
  const infoCover = data && data.info && data.info.cover ? fixCover(data.info.cover) : '';
  if (infoCover) return infoCover;
  const first = data && data.medias && data.medias[0];
  if (first && first.cover) return fixCover(first.cover);
  try {
    const folder = await apiGet('/x/v3/fav/folder/info', { media_id: String(mediaId) }, { timeoutMs: 2500 });
    if (folder && folder.cover) return fixCover(folder.cover);
  } catch (_) {}
  return '';
}

async function enrichFavCovers(folders) {
  const cache = coverCache();
  const need = [];
  const now = Date.now();
  for (let i = 0; i < folders.length; i++) {
    const f = folders[i];
    const hit = cache[f.id];
    if (f.cover) continue;
    if (hit && hit.cover && now - Number(hit.ts || 0) < 7 * 24 * 3600 * 1000) {
      f.cover = hit.cover;
      continue;
    }
    need.push(f);
  }
  const deadline = Date.now() + 1200;
  for (let start = 0; start < need.length; start += 3) {
    if (Date.now() >= deadline) break;
    const batch = need.slice(start, start + 3);
    await Promise.all(batch.map(async function (f) {
      try {
        const cover = await fetchFavCover(f.id);
        if (cover) {
          f.cover = cover;
          cache[f.id] = { cover: cover, ts: Date.now() };
        }
      } catch (error) {
        log('warn', '收藏夹封面失败 ' + f.id + '：' + String((error && error.message) || error));
      }
    }));
  }
  writeJson(KV_FAV_COVERS, cache);
}


function commentDate(ts) {
  const n = Number(ts) || 0;
  if (!n) return '';
  const d = new Date(n * 1000);
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  return d.getFullYear() + '-' + (mm < 10 ? '0' + mm : mm) + '-' + (dd < 10 ? '0' + dd : dd);
}

function commentIp(raw) {
  const r = raw || {};
  const c = r.reply_control || {};
  const m = r.member || {};
  const value = c.location || c.ip_location || c.ip || m.location || m.ip_location || '';
  return stripHtml(value).replace(/^IP\s*属地\s*[:：]\s*/i, '').trim();
}

function commentLevelOf(member) {
  const m = member || {};
  return Number((m.level_info && m.level_info.current_level) || m.level || 0) || 0;
}

function commentVipOf(member) {
  const m = member || {};
  const vip = m.vip || {};
  const status = Number(vip.vipStatus) || 0;
  const label = vip.label && vip.label.text ? stripHtml(vip.label.text) : '';
  return {
    isVip: status === 1 || Number(vip.vipType) > 0,
    vipLabel: label || (status === 1 ? '大会员' : ''),
    nicknameColor: String(vip.nickname_color || '')
  };
}

function commentDecorOf(member, raw) {
  const m = member || {};
  const r = raw || {};
  const control = r.reply_control || {};
  const labels = [];
  if (Array.isArray(control.card_labels)) {
    control.card_labels.forEach(function (x) {
      const t = stripHtml((x && (x.text_content || x.text)) || '');
      if (t) labels.push(t);
    });
  }
  if (control.card_label) {
    const t = stripHtml(control.card_label.text_content || control.card_label.text || '');
    if (t && labels.indexOf(t) === -1) labels.push(t);
  }
  const fans = m.fans_medal || r.fans_medal || {};
  const medal = fans.medal || {};
  const honor = m.honor || {};
  const official = m.official_verify || {};
  const nameplate = m.nameplate || {};
  const pendant = m.pendant || {};
  const sailing = r.user_sailing || {};
  const cardbg = sailing.cardbg || {};
  return {
    isTop: Boolean(control.is_up_top || control.is_admin_top || control.is_vote_top),
    isHot: Boolean(control.is_hot || r.is_hot) || labels.some(function (t) { return t.indexOf('热评') !== -1; }),
    cardLabels: labels,
    fansMedalName: stripHtml(medal.name || ''),
    fansMedalLevel: Number(medal.level) || 0,
    honorLevel: Number(honor.honor_level || honor.level) || 0,
    officialDesc: official.type !== undefined && Number(official.type) >= 0 ? stripHtml(official.desc || '') : '',
    nameplateName: stripHtml(nameplate.name || ''),
    pendantName: stripHtml(pendant.name || ''),
    cardbgName: stripHtml(cardbg.name || '')
  };
}

function commentNameColor(isVip) {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
  if (now.getUTCMonth() === 3 && now.getUTCDate() === 1) return '#00B42A';
  return isVip ? '#FB7299' : '#FFFFFF';
}

function commentIsVip(item) {
  const vip = (item && item.vip) || {};
  return Boolean(item && (item.isVip || Number(vip.vipStatus) === 1 || Number(vip.vipType) > 0));
}

function commentMetaStatus(item) {
  const parts = [];
  const level = Number((item && (item.level || (item.level_info && item.level_info.current_level))) || 0) || 0;
  if (level > 0) parts.push('LV' + level);
  if (commentIsVip(item)) {
    const vip = (item && item.vip) || {};
    const vipLabel = (item && item.vipLabel) || (vip.label && vip.label.text ? stripHtml(vip.label.text) : '');
    parts.push(vipLabel || '大会员');
  }
  return parts.join(' · ');
}

// 评论头部用 layout 而不是 grouped_cards：宿主列表项的 accentHex 不会改标题颜色，
// 只有 layout 里的 text.color 能稳定把大会员昵称染成粉色。
function commentHeaderLayout(args) {
  const a = args || {};
  const item = a.item || {};
  const rawName = String(a.rawName || '匿名');
  const meta = [item.timeText || item.time_text || '', item.ipLocation || '', commentMetaStatus(item)].filter(Boolean).join(' · ');
  const nameRow = [];
  function addBadge(text, bg) {
    if (!text) return;
    nameRow.push({ type: 'text', text: String(text), width: String(text).length >= 3 ? 30 : 22, color: '#FFFFFF', background: bg || '#5A5A5E', fontSize: 10, padding: 1, radius: 4 });
  }
  if (item.isTop) addBadge('置顶', '#FB7299');
  if (a.isUp) addBadge('UP', '#FB7299');
  nameRow.push({
    type: 'text',
    text: rawName,
    color: commentNameColor(commentIsVip(item)),
    fontSize: 16,
    bold: true,
    flex: 1
  });
  if (item.isHot) addBadge('热评', '#FF8A00');
  if (item.upLiked || item.up_liked) addBadge('UP赞', '#FF6699');
  const likeCountText = String(a.likeText || '')
    .replace(/^已赞\s*/, '')
    .replace(/^赞\s*/, '')
    .replace(/【UP赞】/g, '')
    .trim();
  const likeDigits = String(likeCountText || '0').length;
  nameRow.push({
    type: 'button',
    text: '👍 ' + (likeCountText || '0'),
    width: 46 + Math.max(0, likeDigits - 3) * 5,
    height: 24,
    color: '#FFFFFF',
    fontSize: 11,
    background: '#4A4A4E',
    radius: 12,
    actionId: 'toggleCommentLike',
    payload: a.payload
  });
  const colChildren = [{ type: 'row', gap: 4, children: nameRow }];
  colChildren.push({ type: 'text', text: meta || 'B站评论', color: '#D0D0D0', fontSize: 13 });
  const children = [];
  if (a.avatar) {
    children.push({ type: 'image', url: a.avatar, width: 48, height: 48, radius: 24, fit: 'cover' });
  }
  children.push({
    type: 'column',
    flex: 1,
    gap: 4,
    children: colChildren
  });
  return {
    id: a.id,
    type: 'layout',
    root: {
      type: 'row',
      gap: 10,
      padding: 10,
      radius: 16,
      background: '#3A3A3C',
      children: children
    }
  };
}

function commentListHeaderBlock(id, text) {
  return {
    id: id,
    type: 'layout',
    root: {
      type: 'column',
      padding: 0,
      children: [{ type: 'text', text: String(text || ''), fontSize: 18, bold: true, color: '#FFFFFF' }]
    }
  };
}

function mapReply(raw, aid, track, page, sort) {
  const r = raw || {};
  const member = r.member || {};
  const rpid = String(r.rpid_str || r.rpid || '');
  const likes = readJson(KV_COMMENT_LIKES, {});
  const liked = Object.prototype.hasOwnProperty.call(likes, rpid) ? Boolean(likes[rpid]) : Number(r.action) === 1;
  const avatar = fixCover(member.avatar);
  const level = commentLevelOf(member);
  const vipInfo = commentVipOf(member);
  const decor = commentDecorOf(member, r);
  const ip = commentIp(r);
  const date = commentDate(r.ctime);
  const upAction = r.up_action || {};
  const upLiked = Boolean(upAction.like);
  const upReplied = Boolean(upAction.reply);
  const replies = (r.replies || []).slice(0, 3).map(function (sr) {
    const sm = sr.member || {};
    const subAvatar = fixCover(sm.avatar);
    return {
      id: String(sr.rpid_str || sr.rpid || ''),
      text: stripHtml(sr.content && sr.content.message),
      avatar: subAvatar,
      avatarUrl: subAvatar,
      avatarurl: subAvatar,
      face: subAvatar,
      member: { mid: sm.mid != null ? String(sm.mid) : '', uname: stripHtml(sm.uname || '匿名'), avatar: subAvatar, avatarUrl: subAvatar, avatarurl: subAvatar, face: subAvatar },
      user: { name: stripHtml(sm.uname || '匿名'), avatar: subAvatar, avatarUrl: subAvatar, avatarurl: subAvatar, face: subAvatar }
    };
  });
  return {
    id: rpid,
    title: stripHtml(member.uname || '匿名'),
    subtitle: stripHtml(r.content && r.content.message),
    text: stripHtml(r.content && r.content.message),
    content: stripHtml(r.content && r.content.message),
    member: {
      mid: member.mid != null ? String(member.mid) : '',
      uname: stripHtml(member.uname || '匿名'),
      level: level,
      level_info: { current_level: level },
      isVip: vipInfo.isVip,
      vipLabel: vipInfo.vipLabel,
      nicknameColor: vipInfo.nicknameColor,
      avatar: avatar,
      avatarUrl: avatar,
      avatarurl: avatar,
      avatar_url: avatar,
      face: avatar
    },
    user: {
      id: member.mid != null ? String(member.mid) : '',
      uid: member.mid != null ? String(member.mid) : '',
      mid: member.mid != null ? String(member.mid) : '',
      name: stripHtml(member.uname || '匿名'),
      nickname: stripHtml(member.uname || '匿名'),
      user_name: stripHtml(member.uname || '匿名'),
      avatar: avatar,
      avatarUrl: avatar,
      avatar_url: avatar,
      avatarurl: avatar,
      face: avatar
    },
    uid: member.mid != null ? String(member.mid) : '',
    mid: member.mid != null ? String(member.mid) : '',
    level: level,
    level_info: { current_level: level },
    isVip: vipInfo.isVip,
    vipLabel: vipInfo.vipLabel,
    nicknameColor: vipInfo.nicknameColor,
    isTop: decor.isTop,
    isHot: decor.isHot,
    cardLabels: decor.cardLabels,
    fansMedalName: decor.fansMedalName,
    fansMedalLevel: decor.fansMedalLevel,
    honorLevel: decor.honorLevel,
    officialDesc: decor.officialDesc,
    nameplateName: decor.nameplateName,
    pendantName: decor.pendantName,
    cardbgName: decor.cardbgName,
    nickname: stripHtml(member.uname || '匿名'),
    user_name: stripHtml(member.uname || '匿名'),
    avatar: avatar,
    avatarUrl: avatar,
    avatar_url: avatar,
    avatarurl: avatar,
    face: avatar,
    userAvatar: avatar,
    like_num: Number(r.like) || 0,
    liked_num: Number(r.like) || 0,
    reply_num: Number(r.rcount) || 0,
    time_text: date,
    ip: ip,
    ipLocation: ip,
    location: ip,
    like: Number(r.like) || 0,
    likes: Number(r.like) || 0,
    likeCount: Number(r.like) || 0,
    likedCount: Number(r.like) || 0,
    liked: liked,
    isLiked: liked,
    upLiked: upLiked,
    up_liked: upLiked,
    upReplied: upReplied,
    up_action: { like: upLiked, reply: upReplied },
    likeActionId: 'toggleCommentLike',
    likeAction: { actionId: 'toggleCommentLike', payload: { aid: String(aid), rpid: rpid, liked: liked, page: page || 1, sort: sort || 'hot', track: track || null } },
    ctime: Number(r.ctime) || 0,
    replyCount: Number(r.rcount) || 0,
    time: Number(r.ctime) || 0,
    timeText: date,
    reply: replies,
    actionId: 'toggleCommentLike',
    payload: { aid: String(aid), rpid: rpid, liked: liked, bvid: track && track.pluginExtra ? track.pluginExtra.bvid : '', page: page || 1, sort: sort || 'hot', track: track || null },
    presentation: {
      metadataLine: date + (ip ? ' · IP属地：' + ip : '') + (Number(r.like) ? ' · ' + Number(r.like) + ' 赞' : ''),
      avatar: avatar,
      avatarUrl: avatar,
      avatar_url: avatar,
      avatarurl: avatar,
      face: avatar,
      userAvatar: avatar,
      nickname: stripHtml(member.uname || '匿名'),
      user_name: stripHtml(member.uname || '匿名'),
      like_num: Number(r.like) || 0,
      time_text: date,
      ipLocation: ip,
      location: ip,
      trailingValue: liked ? '已赞' : '点赞'
    }
  };
}

const COMMENT_CACHE_MS = 120000;

function commentCacheKey(track, page, sort) {
  const extra = (track && track.pluginExtra) || {};
  const id = String(extra.aid || extra.bvid || (track && track.id) || '');
  if (!id) return '';
  const mode = sort === 'latest' ? 'latest' : sort === 'all' ? 'all' : 'hot';
  return 'comments:' + id + ':' + Math.max(1, Number(page) || 1) + ':' + mode;
}

function clearCommentCache(aid) {
  const prefix = 'comments:' + String(aid || '') + ':';
  listMemo.forEach(function (_, key) {
    if (key.indexOf(prefix) === 0) listMemo.delete(key);
  });
}

function fetchCommentPage(track, page, sort) {
  const key = commentCacheKey(track, page, sort);
  if (!key) return fetchCommentPageRaw(track, page, sort);
  return memoList(key, COMMENT_CACHE_MS, function () { return fetchCommentPageRaw(track, page, sort); });
}

async function fetchCommentPageRaw(track, page, sort) {
  hydrateTrackExtra(track);
  const extra = (track && track.pluginExtra) || {};
  let aid = extra.aid ? String(extra.aid) : '';
  if (!aid) {
    const detail = await fetchVideoDetail(track);
    aid = detail && detail.aid != null ? String(detail.aid) : '';
  }
  if (!aid) return { items: [], total: 0, page: 1, hasMore: false, aid: '', sort: 'hot' };
  const pn = Math.max(1, Number(page) || 1);
  const mode = sort === 'latest' ? 'latest' : sort === 'all' ? 'all' : 'hot';

  if (mode === 'latest') {
    // 先走新版 main 接口的 mode=2（最新评论）；返回条数不足时再用全量评论按时间倒序兜底。
    try {
      if (pn > 1) throw new Error('main 接口只取首屏');
      const main = await apiGet('/x/v2/reply/main', {
        oid: aid,
        type: 1,
        mode: 2,
        plat: 1,
        next: 0,
        ps: 20
      }, { timeoutMs: 15000 });
      const cursor = (main && main.cursor) || {};
      const mainRaw = [];
      if (main && main.top_replies) mainRaw.push.apply(mainRaw, main.top_replies);
      if (main && main.replies) mainRaw.push.apply(mainRaw, main.replies);
      mainRaw.sort(function (a, b) { return (Number(b.ctime) || 0) - (Number(a.ctime) || 0); });
      const mainItems = [];
      const mainSeen = {};
      for (let i = 0; i < mainRaw.length; i++) {
        const item = mapReply(mainRaw[i], aid, track, pn, mode);
        if (!item.id || mainSeen[item.id]) continue;
        mainSeen[item.id] = true;
        mainItems.push(item);
      }
      const total = Number(cursor.all_count) || mainItems.length;
      if (mainItems.length >= 15) {
        return { items: mainItems, total: total, page: pn, hasMore: total > pn * 20, aid: aid, sort: mode };
      }
    } catch (_) {}
    return fetchCommentAllSorted(track, aid, pn);
  }

  const data = await apiGet('/x/v2/reply', {
    type: 1,
    oid: aid,
    pn: pn,
    ps: 20,
    sort: mode === 'all' ? 0 : 1
  }, { timeoutMs: 15000 });
  const raw = [];
  if (pn === 1 && data && data.top_replies) raw.push.apply(raw, data.top_replies);
  if (data && data.replies) raw.push.apply(raw, data.replies);
  const seen = {};
  const items = [];
  for (let i = 0; i < raw.length; i++) {
    const item = mapReply(raw[i], aid, track, pn, mode);
    if (!item.id || seen[item.id]) continue;
    seen[item.id] = true;
    items.push(item);
  }
  return {
    items: items,
    total: Number(data && data.page && data.page.count) || items.length,
    page: pn,
    hasMore: Number(data && data.page && data.page.count) > pn * 20,
    aid: aid,
    sort: mode
  };
}

async function fetchCommentAllSorted(track, aid, page) {
  const pn = Math.max(1, Number(page) || 1);
  const now = Date.now();
  let all = commentAllCache.aid === aid && now - commentAllCache.ts < 60 * 1000
    ? commentAllCache.list
    : null;
  if (!all) {
    const seen = {};
    const raw = [];
    let total = 0;
    for (let p = 1; p <= 20; p++) {
      const data = await apiGet('/x/v2/reply', {
        type: 1,
        oid: aid,
        pn: p,
        ps: 20,
        sort: 1
      }, { timeoutMs: 15000 });
      total = Number(data && data.page && data.page.count) || total;
      const batch = [];
      if (p === 1 && data && data.top_replies) batch.push.apply(batch, data.top_replies);
      if (data && data.replies) batch.push.apply(batch, data.replies);
      for (let i = 0; i < batch.length; i++) {
        const r = batch[i];
        const id = String(r.rpid_str || r.rpid || '');
        if (!id || seen[id]) continue;
        seen[id] = true;
        raw.push(r);
      }
      if (!data || !data.replies || !data.replies.length) break;
      if (total && raw.length >= total) break;
    }
    raw.sort(function (a, b) { return (Number(b.ctime) || 0) - (Number(a.ctime) || 0); });
    all = raw;
    commentAllCache = { aid: aid, ts: Date.now(), list: all };
  }
  const start = (pn - 1) * 20;
  const slice = all.slice(start, start + 20);
  const items = slice.map(function (r) { return mapReply(r, aid, track, pn, 'latest'); });
  return {
    items: items,
    total: all.length,
    page: pn,
    hasMore: start + 20 < all.length,
    aid: aid,
    sort: 'latest'
  };
}

async function toggleCommentLike(payload, forced) {
  const aid = String((payload && payload.aid) || '');
  const rpid = String((payload && payload.rpid) || '');
  const csrf = await csrfToken();
  if (!csrf) return { toast: '请先登录 B 站账号（需要 bili_jct）' };
  if (!aid || !rpid) return { toast: '缺少评论参数' };
  const likes = readJson(KV_COMMENT_LIKES, {});
  const current = Object.prototype.hasOwnProperty.call(likes, rpid) ? Boolean(likes[rpid]) : Boolean(payload && payload.liked);
  let next = forced === true ? true : forced === false ? false : !current;
  if (forced === null && payload && payload.like !== undefined) next = Boolean(payload.like);
  await apiPostForm('/x/v2/reply/action', {
    type: 1,
    oid: aid,
    rpid: rpid,
    action: next ? 1 : 0,
    csrf: csrf
  }, { timeoutMs: 15000 });
  likes[rpid] = next;
  writeJson(KV_COMMENT_LIKES, likes);
  clearCommentCache(aid);
  // 回整页会把列表顶回顶部，这里只回 toast：点赞状态已写进本地，
  // 下次进评论页（或点刷新）就是最新数字。
  const shown = (Number(payload && payload.likeCount) || 0) + (next ? 1 : 0);
  const result = { toast: (next ? '已点赞' : '已取消点赞') + (shown > 0 ? ' · 赞 ' + shown : ''), liked: next };
  // 宿主没有局部刷新按钮的接口，只能重建当前页让赞数立刻变化；
  // keepScroll 让列表停在原位置，不跳回顶部。
  if (payload && payload.track) {
    if (payload.fromDetail) {
      result.page = await buildTrackPage(payload.track, payload.context || {});
      result.replacePage = true;
      result.keepScroll = true;
    } else {
      result.page = await buildCommentsPage(payload.track, Number(payload.page || 1) || 1, payload.sort);
      result.replacePage = true;
      result.keepScroll = true;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// 界面
// ---------------------------------------------------------------------------

// 宿主在两处回传的“栏目”参数并不统一：卡片编辑器存的是 id，运行时可能只带 label，
// 所以统一按 id / 名称 / 别名反查，保证点哪一栏就进哪一栏。
const CHIP_ALIASES = {
  lib_home: 'home', home: 'home', recommend: 'home', discover: 'home', feed: 'home',
  lib_rank: 'rank', rank: 'rank', ranking: 'rank', hot: 'rank',
  lib_new: 'new', new: 'new', latest: 'new',
  lib_fav: 'fav', fav: 'fav', mine: 'fav', folder: 'fav',
  lib_saved: 'saved', saved: 'saved', collected: 'saved'
};

function resolveChip(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const byId = CHIPS.find(function (item) { return item.id === raw; });
  if (byId) return byId;
  const byLabel = CHIPS.find(function (item) { return item.label === raw; });
  if (byLabel) return byLabel;
  const byMode = CHIPS.find(function (item) { return item.mode === raw; });
  if (byMode) return byMode;
  const byKeyword = CHIPS.find(function (item) { return item.keyword && raw.indexOf(item.keyword) !== -1; });
  if (byKeyword) return byKeyword;
  return null;
}

function accountHeaderActions() {
  // 页头不再放「账号管理」：未登录时收藏夹 / 订阅页会直接给出扫码·网页·Cookie 三种登录入口，
  // 已登录时首页也有账号区块，这个按钮只是重复入口。
  // openAccountPanel 动作本身保留（宿主账号面板仍可由其它入口触发）。
  return [];
}


function chipsBar(activeMode, keyword, withPartFav) {
  const chips = CHIPS.map(function (chip) {
    const selected = chip.mode === activeMode && (chip.mode !== 'kw' || chip.keyword === keyword);
    return {
      id: chip.id,
      label: chip.label,
      selected: selected,
      actionId: 'libSelect',
      payload: { mode: chip.mode, keyword: chip.keyword, page: 1 }
    };
  });
  if (withPartFav !== false) {
    chips.splice(1, 0, {
      id: 'lib_part_favs',
      label: '收藏',
      selected: false,
      actionId: 'openPartFavs',
      payload: { origin: activeMode === 'saved' ? 'saved' : 'fav' }
    });
  }
  return { id: 'bili_lib_chips', type: 'chips_bar', chips: chips };
}

// 栏目栏拆成两行：收藏夹 / 收藏 / 订阅 单独一行，其余（排行榜 / 最新投稿 / 关键词）放第二行。
function libRowBlocks(activeMode, keyword, withPartFav, selectChipId) {
  const all = chipsBar(activeMode, keyword, withPartFav).chips;
  if (selectChipId) {
    all.forEach(function (chip) { chip.selected = chip.id === selectChipId; });
  }
  const firstIds = ['lib_fav', 'lib_part_favs', 'lib_saved'];
  const first = all.filter(function (chip) { return firstIds.indexOf(chip.id) !== -1; });
  const rest = all.filter(function (chip) { return firstIds.indexOf(chip.id) === -1; });
  const out = [];
  if (first.length) out.push({ id: 'bili_lib_chips_account', type: 'chips_bar', chips: first });
  if (rest.length) out.push({ id: 'bili_lib_chips', type: 'chips_bar', chips: rest });
  return out;
}

function pagerBlock(page, hasMore, mode, keyword) {
  const chips = [];
  if (page > 1) {
    chips.push({
      id: 'prev_page',
      label: '← 上一页',
      selected: false,
      actionId: 'libPage',
      payload: { page: page - 1, mode: mode, keyword: keyword }
    });
  }
  chips.push({
    id: 'cur_page',
    label: '第 ' + page + ' 页',
    selected: true,
    actionId: 'libPage',
    payload: { page: page, mode: mode, keyword: keyword }
  });
  if (hasMore) {
    chips.push({
      id: 'next_page',
      label: '下一页 →',
      selected: false,
      actionId: 'libPage',
      payload: { page: page + 1, mode: mode, keyword: keyword }
    });
  }
  return { id: 'bili_lib_pager', type: 'chips_bar', chips: chips };
}

function emptyBlock(message) {
  return {
    id: 'bili_lib_empty',
    type: 'empty_state',
    title: '没有加载到内容',
    subtitle: message || '请检查网络后重试，或在插件设置中填入 B 站 Cookie'
  };
}

function libPageKey(mode, keyword, page) {
  return String(mode || 'rank') + '|' + String(keyword || '') + '|' + String(Math.max(1, Number(page) || 1));
}

async function loadLibrary(mode, keyword, page) {
  if (mode === 'new') return fetchLatest(page);
  if (mode === 'kw') {
    const result = await searchVideos(keyword, page, PAGE_SIZE, searchOrder());
    return { list: result.list, total: result.total, page: page, hasMore: result.hasMore };
  }
  const list = await fetchRanking();
  return { list: list, total: list.length, page: 1, hasMore: false };
}

function trackContextActions(track) {
  if (!track) return [];
  const extra = track.pluginExtra || {};
  const bvid = String(extra.bvid || String(track.id || '').replace(/^bili:/, '') || '');
  const actions = [
    multipartAction(track),
    {
      id: 'playSingleTrack',
      actionId: 'playSingleTrack',
      label: '播放这首歌',
      title: '播放这首歌',
      subtitle: '只播放当前曲目',
      iconName: 'play',
      order: 10,
      payload: { track: track }
    },
    {
      id: 'biliComments',
      actionId: 'openBiliComments',
      label: '查看评论',
      title: '查看评论',
      subtitle: '查看这个 B 站视频的评论',
      iconName: 'comment',
      order: 20,
      payload: { track: track }
    }
  ];
  if (bvid) {
    actions.push({
      id: 'resolveMv',
      actionId: 'resolveMv',
      label: '看 MV 视频',
      title: '看 MV 视频',
      subtitle: '用视频流播放',
      iconName: 'play_fill',
      order: 30,
      payload: { bvid: bvid, title: track.title || '', artist: track.artist || '', coverUrl: track.coverUrl || null }
    });
  }
  return actions;
}


// B 站收藏夹列表：保留播放/评论，再加一个取消收藏，正好三条，避免长按菜单过多打不开。
function favTrackContextActions(track, context) {
  const ctx = context || {};
  const base = trackContextActions(track).filter(function (a) {
    return a.actionId !== 'resolveMv' && a.actionId !== 'openBiliComments';
  });
  base.push({
    id: 'openTrackDetail',
    actionId: 'openTrackPage',
    label: '查看详情',
    title: '查看详情',
    subtitle: '打开插件详情页并开始播放',
    iconName: 'info',
    order: 20,
    payload: {
      track: track,
      mode: 'fav',
      keyword: ctx.mediaId || '',
      page: ctx.page || 1,
      index: Number(ctx.index) || 0,
      playOnOpen: true,
      backAction: 'openFavFolder',
      backPayload: {
        mediaId: ctx.mediaId || '',
        page: ctx.page || 1,
        sort: ctx.sort || 'default',
        origin: ctx.origin || 'fav'
      }
    }
  });
  base.push({
    id: 'unfavVideo',
    actionId: 'unfavVideo',
    label: '取消收藏',
    title: '取消收藏',
    subtitle: '从 B 站收藏夹移除这个稿件',
    iconName: 'star',
    order: 30,
    payload: { track: track, context: context || null }
  });
  return base;
}

function softFavContextActions(track, origin) {
  const base = trackContextActions(track).filter(function (a) { return a.actionId !== 'resolveMv'; });
  base.push({
    id: 'removeSoftFav',
    actionId: 'removeSoftFav',
    label: '移出软件收藏夹',
    title: '移出软件收藏夹',
    order: 30,
    payload: {
      bvid: (track && track.pluginExtra && track.pluginExtra.bvid) || '',
      page: (track && track.pluginExtra && track.pluginExtra.page) || 1,
      kind: (track && track.pluginExtra && track.pluginExtra.softKind) || 'part',
      origin: origin === 'saved' ? 'saved' : 'fav'
    }
  });
  return base;
}

function rememberCommentState(page, sort) {
  writeJson('bili_comment_state_v1', { page: Math.max(1, Number(page) || 1), sort: String(sort || 'hot') });
}

function readCommentState() {
  const data = readJson('bili_comment_state_v1', null);
  if (!data || typeof data !== 'object') return { page: 1, sort: 'hot' };
  return { page: Math.max(1, Number(data.page) || 1), sort: String(data.sort || 'hot') };
}

function rememberLastTrack(track) {
  if (!track || !isBiliTrack(track)) return;
  try {
    writeJson(KV_LAST_TRACK, {
      id: track.id,
      sourceId: SOURCE,
      title: track.title,
      artist: track.artist,
      durationMs: track.durationMs || 0,
      coverUrl: track.coverUrl || track.cover || '',
      cover: track.coverUrl || track.cover || '',
      description: track.description || '',
      pluginExtra: track.pluginExtra || null,
      ts: Date.now()
    });
  } catch (_) {}
}

function lastTrack() {
  try {
    const data = readJson(KV_LAST_TRACK, null);
    return data && data.id ? data : null;
  } catch (_) {
    return null;
  }
}



async function buildLibraryPage(mode, keyword, page) {
  if (mode === 'comments') {
    // 不改 libState.mode：宿主会把曲库默认页当成插件分区来源，
    // 一旦把 comments 写进默认状态，首页卡片编辑里就会冒出评论页的块。
    const track = lastTrack();
    if (!track) {
      return {
        id: 'bili_lib_comments_empty_' + PAGE_REV,
        title: '视频评论',
        subtitle: '还没有播放过 B 站视频',
        currentPath: '/comments',
        headerActions: accountHeaderActions(),
        blocks: [
          ...libRowBlocks('comments', '', false),
          {
            id: 'bili_comments_none',
            type: 'empty_state',
            title: '先播一首 B 站歌曲',
            subtitle: '播放任意 B 站视频后，这里会出现那条视频的评论'
          }
        ]
      };
    }
    const st = readCommentState();
    const pageData = await buildCommentsPage(track, st.page, st.sort);
    pageData.currentPath = '/comments';
    return pageData;
  }
  if (mode === 'fav') return buildMyFoldersPage();
  if (mode === 'saved') return buildSavedPlaylistsPage();
  const nextMode = mode === 'new' || mode === 'kw' ? mode : 'rank';
  const nextPage = Math.max(1, Number(page) || 1);
  libState = { mode: nextMode, keyword: keyword || '', page: nextPage };

  let result;
  let errorMessage = '';
  try {
    result = await loadLibrary(nextMode, libState.keyword, nextPage);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('error', '曲库页加载失败：' + errorMessage);
    result = { list: [], total: 0, page: nextPage, hasMore: false };
  }

  libTracks = result.list || [];
  libPageCache[libPageKey(nextMode, libState.keyword, nextPage)] = libTracks;

  const title =
    nextMode === 'rank'
      ? 'B站音乐区 · 排行榜'
      : nextMode === 'new'
      ? 'B站音乐 · 最新投稿'
      : 'B站音乐 · ' + libState.keyword;

  const subtitle =
    nextMode === 'rank'
      ? '哔哩哔哩音乐区实时榜单 · 点击即播'
      : nextMode === 'new'
      ? '音乐区最新投稿 · 第 ' + nextPage + ' 页'
      : '关键词「' + libState.keyword + '」搜索结果 · 第 ' + nextPage + ' 页';

  const blocks = libRowBlocks(nextMode, libState.keyword);

  if (libTracks.length) {
    const isRank = nextMode === 'rank';
    const openDetail = openDetailOnClick();
    blocks.push({
      id: 'bili_lib_tracks',
      type: isRank ? 'ranked_list' : 'media_list',
      title: title + '（' + libTracks.length + ' 首）',
      items: libTracks.map(function (track, index) {
        const meta = [];
        if (track.durationMs) meta.push(formatDuration(track.durationMs));
        if (track.playCount) meta.push(formatCount(track.playCount) + ' 播放');
        return {
          id: track.id,
          title: track.title,
          subtitle: [track.artist, track.durationMs ? formatDuration(track.durationMs) : '', track.playCount ? formatCount(track.playCount) + ' 播放' : '']
            .filter(Boolean)
            .join(' · '),
          coverUrl: track.coverUrl,
          actionId: openDetail ? 'openTrackPage' : 'libPlayFrom',
          payload: { track: track, index: index, mode: nextMode, keyword: libState.keyword, page: nextPage, playOnOpen: true },
          track: track,
          actions: trackContextActions(track),
          contextActions: trackContextActions(track),
          presentation: {
            coverShape: 'square',
            rank: isRank ? index + 1 : undefined,
            metadataLine: meta.join(' · ')
          }
        };
      })
    });
    if (nextMode !== 'rank') blocks.push(pagerBlock(nextPage, result.hasMore, nextMode, libState.keyword));
  } else {
    blocks.push(emptyBlock(errorMessage));
  }

  return {
    id: 'bili_lib_' + nextMode + '_' + nextPage + '_' + PAGE_REV,
    title: title,
    subtitle: subtitle,
    currentPath: '/',
    headerActions: accountHeaderActions().concat([
      ...(libTracks.length
        ? [{
            id: 'libShuffle',
            label: '随机播放',
            iconName: 'shuffle',
            payload: { index: 0, mode: nextMode, keyword: libState.keyword, page: nextPage }
          }, {
            id: 'libPlay',
            label: '播放全部（' + libTracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { index: 0, mode: nextMode, keyword: libState.keyword, page: nextPage }
          }]
        : [{ id: 'libRefresh', label: '重新加载', iconName: 'refresh', payload: { mode: nextMode, keyword: libState.keyword, page: nextPage } }])
    ]),
    blocks: blocks
  };
}

function formatCount(value) {
  const n = Number(value) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(n);
}

// B 站风格的数据行：播放 / 弹幕 / 评论 / 点赞 / 投币 / 收藏 / 转发，拆成两行免得挤成一坨
function videoStatLine(track) {
  const stat = ((track && track.pluginExtra && track.pluginExtra.stat) || {});
  const parts = [];
  // 七项固定顺序，0 也照常显示：弹幕/投币这类数字不该因为取不到值就整项消失
  const hasStat = Object.keys(stat).length > 0;
  const push = function (label, value) {
    const n = Number(value) || 0;
    if (hasStat || n > 0) parts.push(label + '·' + formatCount(n));
  };
  push('播放', stat.view);
  push('弹幕', stat.danmaku);
  push('评论', stat.reply);
  push('点赞', stat.like);
  push('投币', stat.coin);
  push('收藏', stat.favorite);
  push('转发', stat.share);
  if (!parts.length) return '';
  // 一律「标签·数值」，单项之间用 ｜ 分隔；四项以上才折成两行，避免挤成一条
  const sep = ' ｜ ';
  if (parts.length <= 4) return parts.join(sep);
  const mid = Math.ceil(parts.length / 2);
  return parts.slice(0, mid).join(sep) + '\n' + parts.slice(mid).join(sep);
}

function formatDuration(ms) {
  const total = Math.round(Number(ms || 0) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s < 10 ? '0' + s : String(s);
  if (h > 0) return h + ':' + (m < 10 ? '0' + m : String(m)) + ':' + ss;
  return m + ':' + ss;
}

// ---------------------------------------------------------------------------
// 歌单 / 评论页面
// ---------------------------------------------------------------------------

function loginPromptBlocks(title, subtitle) {
  return [
    {
      id: 'bili_login_empty',
      type: 'empty_state',
      title: title || '登录后使用',
      subtitle: subtitle || '登录 B 站账号后可读取收藏夹、给评论点赞'
    },
    {
      id: 'bili_login_actions',
      type: 'chips_bar',
      title: '登录方式',
      chips: [
        { id: 'login_qr', label: '扫码登录', selected: true, actionId: 'biliLogin', payload: {} },
        { id: 'login_web', label: '手机号 / 网页登录', selected: false, actionId: 'biliWebLogin', payload: {} },
        { id: 'login_cookie', label: 'Cookie 登录', selected: false, actionId: 'biliCookieLogin', payload: {} }
      ]
    }
  ];
}


// 失效内容过滤：默认关闭，开启后在收藏夹/合集/收藏夹列表里跳过失效条目
const KV_HIDE_INVALID = 'bili_hide_invalid_v1';

function hideInvalidEnabled() {
  const fromSettings = setting('hideInvalid', null);
  if (fromSettings !== null) return String(fromSettings) === 'true' || String(fromSettings) === '1';
  return readJson(KV_HIDE_INVALID, false) === true;
}

function invalidTitle(title) {
  const t = String(title || '').trim();
  if (!t) return true;
  return t.indexOf('已失效') === 0 || t.indexOf('已删除') === 0 || t.indexOf('稿件不可见') !== -1;
}

// 收藏夹条目的 attr 里带失效/私密位；标题是「已失效视频」的也一并算
function invalidFavRaw(raw) {
  const attr = Number(raw && raw.attr);
  if (!isNaN(attr) && attr > 0 && (attr & 9) !== 0) return true;
  return invalidTitle(raw && raw.title);
}

function dropInvalidFavRaws(list) {
  const rows = Array.isArray(list) ? list : [];
  if (!hideInvalidEnabled()) return rows;
  return rows.filter(function (raw) { return !invalidFavRaw(raw); });
}

function favGridBlock(blockId, title, folders, emptyTitle, emptySubtitle, origin, total) {
  const shown = hideInvalidEnabled() ? folders.filter(function (f) { return f.state !== 1; }) : folders;
  folders = shown;
  if (!folders.length) {
    return {
      id: blockId + '_empty',
      type: 'empty_state',
      title: emptyTitle,
      subtitle: emptySubtitle
    };
  }
  return {
    id: blockId,
    type: 'dial_grid',
    title: title + '（' + folders.length + (Number(total) > folders.length ? ' / 共 ' + total : '') + '）',
    columns: 2,
    items: folders.map(function (folder) {
      const badges = [];
      if (folder.state === 1) badges.push({ text: '已失效' });
      else if (folder.collected) badges.push({ text: '已收藏' });
      if (folder.mediaCount) badges.push({ text: folder.mediaCount + ' 首' });
      const owner = folder.collected && folder.ownerName ? folder.ownerName + ' · ' : '';
      return {
        id: 'fav_' + folder.id,
        title: folder.title,
        subtitle: owner + (folder.mediaCount || 0) + ' 首',
        coverUrl: folder.cover || undefined,
        actionId: 'openFavFolder',
        remoteSource: SOURCE,
        remotePlaylistId: String(folder.id),
        payload: {
          mediaId: folder.id,
          playlistId: folder.id,
          remoteSource: SOURCE,
          remotePlaylistId: String(folder.id),
          title: folder.title,
          cover: folder.cover,
          count: folder.mediaCount,
          playCount: folder.playCount || 0,
          owner: folder.ownerName,
          collected: Boolean(folder.collected),
          origin: origin || 'fav',
          displayStyle: 'immersive',
          collectionDisplayStyle: 'immersive',
          trackListDisplayStyle: 'immersive'
        },
        presentation: {
          coverShape: 'square',
          badges: badges,
          displayStyle: 'immersive',
          collectionDisplayStyle: 'immersive'
        }
      };
    })
  };
}

function homeFolderShelf(blockId, title, folders, origin) {
  return {
    id: blockId,
    type: 'dial_grid',
    columns: 3,
    title: title,
    items: (folders || []).slice(0, 9).map(function (folder) {
      return {
        id: 'home_fav_' + folder.id,
        title: folder.title,
        subtitle: (folder.collected && folder.ownerName ? folder.ownerName + ' · ' : '') + (folder.mediaCount || 0) + ' 首',
        coverUrl: folder.cover || undefined,
        actionId: 'openFavFolder',
        remoteSource: SOURCE,
        remotePlaylistId: String(folder.id),
        payload: {
          mediaId: folder.id,
          playlistId: folder.id,
          remoteSource: SOURCE,
          remotePlaylistId: String(folder.id),
          title: folder.title,
          cover: folder.cover,
          count: folder.mediaCount,
          playCount: folder.playCount || 0,
          owner: folder.ownerName,
          collected: Boolean(folder.collected),
          origin: origin,
          displayStyle: 'immersive',
          collectionDisplayStyle: 'immersive',
          trackListDisplayStyle: 'immersive'
        },
        presentation: { coverShape: 'square', displayStyle: 'immersive' }
      };
    })
  };
}

const favFolderOverrides = new Map();

function setFavFolderOverride(aid, folderId, inFolder) {
  const id = String(aid || '');
  if (!id) return;
  const now = Date.now();
  const st = favFolderOverrides.get(id) || { ids: {}, clear: false, until: 0 };
  if (st.until < now) {
    st.ids = {};
    st.clear = false;
  }
  if (folderId == null) {
    st.clear = true;
    st.ids = {};
  } else {
    const fid = String(folderId);
    st.ids[fid] = Boolean(inFolder);
    if (inFolder) st.clear = false;
  }
  st.until = now + 30000;
  favFolderOverrides.set(id, st);
}

async function favFolderIdsOf(aid) {
  const id = String(aid || '');
  if (!id) return [];
  const mid = await getMid();
  if (!mid) return [];
  try {
    // created/list-all 带 rid 时，每个收藏夹会带 fav_state（1=已收藏，0=未收藏），
    // 这是唯一能准确知道「这个视频在哪些收藏夹」的接口。
    const data = await apiGet('/x/v3/fav/folder/created/list-all', {
      up_mid: mid,
      rid: id,
      type: 2
    }, { timeoutMs: 8000 });
    const list = (data && data.list) || [];
    let ids = list.filter(function (f) {
      return Number(f && f.fav_state) === 1;
    }).map(function (f) {
      return String((f && (f.id || f.media_id || f.fav_id || f.folder_id)) || '');
    }).filter(Boolean);
    const st = favFolderOverrides.get(id);
    if (st && st.until > Date.now()) {
      if (st.clear) return [];
      ids = ids.filter(function (fid) { return st.ids[fid] !== false; });
      Object.keys(st.ids).forEach(function (fid) {
        if (st.ids[fid] && ids.indexOf(fid) === -1) ids.push(fid);
      });
    }
    return ids;
  } catch (_) {
    return [];
  }
}

async function buildFavPickerPage(track, context) {
  const ctx = context || {};
  hydrateTrackExtra(track);
  const extra = (track && track.pluginExtra) || {};
  const bvid = String(extra.bvid || '');
  let aid = String(extra.aid || '');
  if (!aid) {
    try {
      const detail = await fetchVideoDetail(track);
      aid = detail && detail.aid != null ? String(detail.aid) : '';
    } catch (_) {}
  }
  if (!extra.pic) {
    try { await fetchVideoDetail(track); } catch (_) {}
  }
  const pages = Array.isArray(extra.pages) ? extra.pages : [];
  const multi = pages.length > 1;
  const currentPage = Number(extra.page) || 1;
  const partSaved = partFavFind(bvid, currentPage, 'part');
  const videoSaved = partFavFind(bvid, 1, 'video');
  const backPayload = Object.assign({ track: track }, ctx);
  const pickerCover = fixCover((extra.pic) || track.coverUrl || track.cover);
  const blocks = [{
    id: 'bili_fav_picker_back',
    type: 'chips_bar',
    items: pickerCover ? [{ id: 'bili_fav_picker_video_cover', title: '', coverUrl: pickerCover }] : []
  }, {
    id: 'bili_fav_picker_back_nav',
    type: 'layout',
    root: {
      type: 'column',
      padding: 12,
      gap: 8,
      children: [{
        type: 'button',
        text: '返回视频详情',
        actionId: 'openTrackPage',
        payload: backPayload,
        background: '#FFFFFF',
        color: '#111111',
        radius: 22,
        height: 44
      }]
    }
  }];

  const softItems = [];
  if (multi) {
    const pg = pages.find(function (x) { return Number(x.page) === currentPage; }) || {};
    const partName = String(pg.title || '').replace(/^P\d+\s*/, '').trim();
    softItems.push({
      id: 'soft_fav_part',
      title: partSaved ? '取消收藏本P（软件）' : '收藏本P 到收藏',
      subtitle: 'P' + currentPage + (partName ? ' ' + partName : ''),
      coverUrl: track.coverUrl || undefined,
      actionId: 'toggleSoftFav',
      payload: { track: track, kind: 'part', fromPicker: true, context: ctx },
      presentation: { coverShape: 'square' }
    });
  }
  softItems.push({
    id: 'soft_fav_video',
    title: videoSaved ? '取消整个视频（软件）' : '收藏整个视频到收藏',
    subtitle: '整个视频',
    coverUrl: track.coverUrl || undefined,
    actionId: 'toggleSoftFav',
    payload: { track: track, kind: 'video', fromPicker: true, context: ctx },
    presentation: { coverShape: 'square' }
  });
  blocks.push({
    id: 'bili_fav_picker_soft',
    type: 'grouped_cards',
    title: '收藏',
    columns: 1,
    items: softItems
  });

  let folders = [];
  try {
    folders = await fetchFavFolders();
    await enrichFavCovers(folders);
  } catch (_) {}
  const favoredIds = await favFolderIdsOf(aid);
  if (folders.length) {
    blocks.push({
      id: 'bili_fav_picker_folders',
      type: 'grouped_cards',
      title: 'B站收藏夹',
      columns: 2,
      items: folders.map(function (f) {
        const inFolder = favoredIds.indexOf(String(f.id)) !== -1;
        return {
          id: 'pick_folder_' + f.id,
          title: (inFolder ? '✓ ' : '') + f.title,
          subtitle: inFolder ? '已收藏 · 点此取消' : (Number(f.mediaCount) || 0) + ' 首',
          coverUrl: f.cover || undefined,
          actionId: 'favToFolder',
          payload: {
            track: track,
            folderId: String(f.id),
            folderName: f.title,
            inFolder: inFolder,
            context: ctx
          },
          presentation: { coverShape: 'square', badges: inFolder ? [{ text: '✓ 已收藏' }] : undefined }
        };
      })
    });
    const inFolders = folders.filter(function (f) {
      return favoredIds.indexOf(String(f.id)) !== -1;
    });
    if (inFolders.length) {
      blocks.push({
        id: 'bili_fav_picker_remove_folders',
        type: 'chips_bar',
        title: '已在的 B 站收藏夹',
        chips: inFolders.map(function (f) {
          return {
            id: 'remove_folder_' + f.id,
            label: '移出 ' + f.title,
            selected: true,
            actionId: 'favToFolder',
            payload: {
              track: track,
              folderId: String(f.id),
              folderName: f.title,
              inFolder: true,
              context: ctx
            }
          };
        })
      });
    }
  } else {
    blocks.push({
      id: 'bili_fav_picker_no_folder',
      type: 'empty_state',
      title: '没有可用的 B 站收藏夹',
      subtitle: '登录 B 站账号后，这里会列出你的收藏夹'
    });
  }

  if (aid) {
    blocks.push({
      id: 'bili_fav_picker_remove',
      type: 'chips_bar',
      title: 'B站收藏',
      chips: [{
        id: 'fav_picker_remove',
        label: '取消 B 站收藏',
        selected: false,
        actionId: 'unfavVideo',
        payload: { track: track, fromPicker: true, context: ctx }
      }]
    });
  }

  return {
    id: 'bili_fav_picker_' + (bvid || String(track && track.id || 'x')) + '_' + currentPage + '_' + PAGE_REV,
    title: '收藏到',
    subtitle: String((track && track.title) || ''),
    currentPath: '/favpick',
    // 顶部返回固定回视频详情，不依赖宿主的页面栈；否则可能退回收藏夹/曲库。
    headerActions: [{ id: 'fav_picker_header_back', actionId: 'openTrackPage', label: '返回', iconName: 'back', payload: backPayload }],
    blocks: blocks
  };
}

async function buildPartFavsPage(origin) {
  const backOrigin = origin === 'saved' ? 'saved' : 'fav';
  const list = partFavList();
  // 收藏页也挂曲库栏目栏，和排行榜/最新投稿页保持同一套头部结构（同样是两行）。
  const blocks = libRowBlocks('fav', '', true, 'lib_part_favs');
  const headerActions = accountHeaderActions();
  if (list.length) {
    headerActions.push(
      { id: 'shufflePartFavs', label: '随机播放', iconName: 'shuffle', payload: { origin: backOrigin } },
      { id: 'playPartFavs', label: '播放全部（' + list.length + '首）', iconName: 'play', isPrimary: true, payload: { origin: backOrigin } }
    );
  }
  if (!list.length) {
    blocks.push({
      id: 'bili_part_favs_empty',
      type: 'empty_state',
      title: '收藏还是空的',
      subtitle: '在视频详情页点「收藏」，可以选收藏到收藏；多P视频还能只收藏当前P'
    });
  } else {
    const openDetail = openDetailOnClick();
    blocks.push({
      id: 'bili_part_favs_list',
      type: 'media_list',
      title: '收藏（' + list.length + '）',
      items: list.map(function (rec, index) {
        const t = partFavTrack(rec);
        return {
          id: t.id,
          title: partFavDisplayTitle(rec),
          subtitle: [rec.artist, rec.durationMs ? formatDuration(rec.durationMs) : ''].filter(Boolean).join(' · '),
          coverUrl: t.coverUrl || undefined,
          actionId: openDetail ? 'openTrackPage' : 'playSoftFav',
          payload: openDetail ? {
            track: t,
            index: index,
            mode: 'partfav',
            keyword: backOrigin,
            page: 1,
            playOnOpen: true,
            backAction: 'openPartFavs',
            backPayload: { origin: backOrigin }
          } : { index: index, track: t },
          actions: softFavContextActions(t, backOrigin),
          contextActions: softFavContextActions(t, backOrigin),
          presentation: { coverShape: 'square' }
        };
      })
    });
  }
  return {
    id: 'bili_part_favs_' + PAGE_REV,
    title: '收藏',
    subtitle: list.length ? list.length + ' 个 · 只存在本机' : '只存在本机',
    currentPath: '/softfav',
    headerActions: headerActions,
    blocks: blocks
  };
}

async function buildMyFoldersPage() {
  libState = { mode: 'fav', keyword: '', page: 1 };
  const blocks = libRowBlocks('fav');
  const profile = await getProfile().catch(function () { return null; });
  if (!profile || !profile.mid) {
    blocks.push.apply(blocks, loginPromptBlocks('登录后查看B站收藏夹', '登录 B 站账号后，会显示B站收藏夹和订阅'));
    return {
      id: 'bili_my_folders_' + PAGE_REV,
      title: 'B站收藏夹',
      subtitle: '未登录',
      currentPath: '/fav',
      headerActions: accountHeaderActions(),
      blocks: blocks
    };
  }

  let mine = [];
  let errorMessage = '';
  try {
    mine = await fetchFavFolders();
    await enrichFavCovers(mine);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('warn', 'B站收藏夹加载失败：' + errorMessage);
  }

  if (errorMessage) {
    blocks.push({
      id: 'bili_my_folders_error',
      type: 'empty_state',
      title: 'B站收藏夹加载异常',
      subtitle: errorMessage
    });
  }
  blocks.push(favGridBlock(
    'bili_fav_folders_grid',
    'B站收藏夹',
    mine,
    '还没有收藏夹',
    '在 B 站网页或 App 里新建收藏夹后，这里会自动出现',
    'fav'
  ));

  return {
    id: 'bili_my_folders_' + PAGE_REV,
    // 页面标题直接写「B站收藏夹」，和栏目里选中的那一项对齐
    title: 'B站收藏夹',
    subtitle: (profile.name || 'B站用户') + ' · 共 ' + mine.length + ' 个',
    currentPath: '/fav',
    headerActions: accountHeaderActions(),
    blocks: blocks
  };
}

let favDetailCache = {};
const favPageTracksCache = {};

async function loadAllFavTracks(mediaId) {
  const id = String(mediaId || '');
  const cached = favDetailCache[id];
  if (cached && Date.now() - cached.ts < 120000 && cached.list.length) return cached;
  const all = [];
  const seen = {};
  let total = 0;
  const first = await fetchFavItems(id, 1);
  total = Number(first.total) || 0;
  const pages = Math.min(15, Math.max(1, Math.ceil((total || (first.list || []).length) / 20)));
  const restNums = [];
  for (let p = 2; p <= pages; p++) restNums.push(p);
  const rest = restNums.length
    ? await mapLimited(restNums, 3, function (p) {
        return fetchFavItems(id, p).catch(function () { return { list: [], total: 0, hasMore: false }; });
      })
    : [];
  const pageList = [first].concat(rest);
  for (let p = 0; p < pageList.length; p++) {
    const pageData = pageList[p] || {};
    const list = pageData.list || [];
    if (!list.length) continue;
    for (let i = 0; i < list.length; i++) {
      if (seen[list[i].id]) continue;
      seen[list[i].id] = true;
      all.push(list[i]);
    }
  }
  const entry = { ts: Date.now(), list: all, total: total || all.length };
  favDetailCache[id] = entry;
  return entry;
}

function sortFavTrackList(list, sort) {
  const arr = (list || []).slice();
  if (sort === 'title') {
    arr.sort(function (a, b) {
      return String(a.title || '').localeCompare(String(b.title || ''), 'zh-Hans-CN');
    });
  } else if (sort === 'latest') {
    arr.sort(function (a, b) {
      return (Number(b.favTime) || Number(b.pubTime) || 0) - (Number(a.favTime) || Number(a.pubTime) || 0);
    });
  } else if (sort === 'hot') {
    arr.sort(function (a, b) {
      return (Number(b.playCount) || 0) - (Number(a.playCount) || 0);
    });
  }
  return arr;
}

async function buildFavItemsPage(mediaId, page, fallbackInfo) {
  const id = String(mediaId || '');
  const pn = Math.max(1, Number(page) || 1);
  const fallback = fallbackInfo || {};
  const origin = fallback.origin === 'saved' ? 'saved' : 'fav';
  const hasSort = ['default', 'title', 'latest', 'hot'].indexOf(String(fallback.sort || '')) >= 0;
  const sort = hasSort ? String(fallback.sort) : 'default';
  favView = { sort: sort };
  libState = { mode: 'fav', keyword: '', page: 1 };
  if (!id) return buildMyFoldersPage();

  let info = null;
  let result = { list: [], total: 0, page: pn, hasMore: false };
  let errorMessage = '';
  try {
    if (sort !== 'default') {
      // 排序需要整夹数据，收藏夹信息和全量列表一起发，别串行等两轮
      const pair = await Promise.all([fetchFavFolderInfo(id), loadAllFavTracks(id)]);
      info = pair[0];
      const sorted = sortFavTrackList(pair[1].list, sort);
      const total = sorted.length;
      const totalPages = Math.max(1, Math.ceil(total / 20));
      const start = (pn - 1) * 20;
      result = {
        list: sorted.slice(start, start + 20),
        total: total,
        page: pn,
        hasMore: pn < totalPages
      };
    } else {
      const pair = await Promise.all([fetchFavFolderInfo(id), fetchFavItems(id, pn)]);
      info = pair[0];
      result = pair[1];
    }
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('warn', '收藏夹详情失败：' + errorMessage);
  }

  if (!info && fallback.title) {
    info = {
      id: id,
      title: String(fallback.title),
      mediaCount: Number(fallback.count) || 0,
      playCount: Number(fallback.playCount) || 0,
      cover: String(fallback.cover || ''),
      intro: '',
      ownerName: String(fallback.owner || ''),
      collected: Boolean(fallback.collected)
    };
  }
  if (!info) info = { id: id, title: '收藏夹歌单', mediaCount: result.total, cover: '', intro: '', ownerName: '', collected: false };

  const cover = info.cover || (result.list[0] && result.list[0].coverUrl) || '';
  const total = sort === 'default'
    ? (Number(info.mediaCount) || Number(result.total) || result.list.length)
    : (Number(result.total) || result.list.length);
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const startOffset = (pn - 1) * 20;
  const metaParts = [];
  if (info.playCount) metaParts.push(info.playCount + '播放');
  metaParts.push('共 ' + total + ' 首');
  const rangeLabel = totalPages > 1
    ? '歌曲列表（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + result.list.length) + ' 首）'
    : '共 ' + result.list.length + ' 首歌曲';
  const blocks = [];
  const actionPayload = {
    mediaId: id,
    title: info.title,
    cover: cover,
    count: total,
    playCount: info.playCount || 0,
    owner: info.ownerName || '',
    collected: Boolean(info.collected),
    origin: origin,
    sort: sort
  };

  blocks.push({
    id: 'bili_fav_actions',
    type: 'chips_bar',
    title: '歌单操作',
    chips: [
      {
        id: 'shuffleFavFolder',
        label: '随机播放',
        selected: false,
        actionId: 'shuffleFavFolder',
        iconName: 'shuffle',
        payload: actionPayload
      },
      {
        id: 'playFavFolder',
        label: '播放全部',
        selected: true,
        actionId: 'playFavFolder',
        iconName: 'play',
        payload: actionPayload
      },
    ]
  });

  blocks.push({
    id: 'bili_fav_back',
    type: 'chips_bar',
    chips: [
      {
        id: 'fav_back',
        label: '返回',
        selected: false,
        actionId: 'openFavFolders',
        iconName: 'back',
        payload: { origin: origin }
      }
    ]
  });

  blocks.push({
    id: 'bili_fav_tools',
    type: 'chips_bar',
    title: '排序',
    chips: [
      { id: 'fav_sort_title', label: '首字母', selected: sort === 'title', actionId: 'openFavFolder', payload: Object.assign({}, actionPayload, { page: 1, sort: 'title' }) },
      { id: 'fav_sort_latest', label: '最新收藏', selected: sort === 'latest', actionId: 'openFavFolder', payload: Object.assign({}, actionPayload, { page: 1, sort: 'latest' }) },
      { id: 'fav_sort_hot', label: '播放最多', selected: sort === 'hot', actionId: 'openFavFolder', payload: Object.assign({}, actionPayload, { page: 1, sort: 'hot' }) }
    ]
  });

  if (result.list.length) {
    favPageTracksCache[id + '|' + pn + '|' + sort] = result.list;
    blocks.push({
      id: 'bili_fav_tracks',
      type: 'media_list',
      title: rangeLabel,
      items: result.list.map(function (track, index) {
        const partCount = Number(track.pluginExtra && track.pluginExtra.partCount) || 1;
        const trackExtra = track.pluginExtra || (track.pluginExtra = {});
        trackExtra.favMediaId = id;
        trackExtra.favPage = pn;
        trackExtra.favSort = sort;
        trackExtra.favOrigin = origin;
        trackExtra.favIndex = index;
        return {
          id: track.id,
          title: track.title,
          subtitle: track.artist + (partCount > 1 ? ' · 多P' : ''),
          coverUrl: track.coverUrl || undefined,
          actionId: 'playFavTrack',
          payload: {
            mediaId: id,
            page: pn,
            index: index,
            sort: sort,
            origin: origin,
            track: track,
            playOnOpen: openDetailOnClick()
          },
          actions: favTrackContextActions(track, { mediaId: id, page: pn, sort: sort, origin: origin, index: index }),
          contextActions: favTrackContextActions(track, { mediaId: id, page: pn, sort: sort, origin: origin, index: index }),
          presentation: { coverShape: 'square' }
        };
      })
    });
    blocks.push({
      id: 'bili_fav_pager',
      type: 'chips_bar',
      chips: [
        { id: 'fav_prev', label: '← 上一页', selected: false, actionId: 'openFavFolder', payload: Object.assign({}, actionPayload, { page: Math.max(1, pn - 1) }) },
        { id: 'fav_cur', label: '第 ' + pn + ' / ' + totalPages + ' 页', selected: true, actionId: 'openFavFolder', payload: Object.assign({}, actionPayload, { page: pn }) },
        { id: 'fav_next', label: '下一页 →', selected: false, actionId: 'openFavFolder', payload: Object.assign({}, actionPayload, { page: Math.min(totalPages, pn + 1) }) }
      ].filter(function (chip, idx) {
        if (idx === 0) return pn > 1;
        if (idx === 2) return pn < totalPages;
        return true;
      })
    });
  } else {
    blocks.push({
      id: 'bili_fav_empty',
      type: 'empty_state',
      title: '这个歌单还没有歌',
      subtitle: errorMessage || ('接口返回 0 条 · 标注 ' + (Number(info && info.mediaCount) || 0) + ' 首 · media_id ' + id + (result.idsCount >= 0 ? ' · ids ' + result.idsCount + ' 条' : ''))
    });
  }

  return {
    id: 'bili_fav_items_' + id + '_' + sort + '_' + pn + '_' + PAGE_REV,
    title: info.title,
    subtitle: metaParts.join(' · '),
    coverUrl: cover || undefined,
    currentPath: '/fav/' + id + '/' + sort + '/' + pn,
    headerActions: [
      { id: 'openFavFolders', actionId: 'openFavFolders', label: '返回', iconName: 'back', payload: { origin: origin } }
    ],
    // 页头 actions 在部分页面形态下不渲染（见 buildTrackPage 同名注释），
    // 这里再放一条内容块返回条，保证「返回收藏夹列表」一定点得到。
    blocks: [
      {
        id: 'fav_back_bar',
        type: 'chips_bar',
        chips: [
          {
            id: 'fav_back_chip',
            label: '← 返回收藏夹',
            selected: false,
            actionId: 'openFavFolders',
            iconName: 'back',
            payload: { origin: origin }
          }
        ]
      }
    ].concat(blocks)
  };
}

function seasonGridBlock(seasons, total, diag) {
  if (!seasons.length) {
    return {
      id: 'bili_saved_seasons_empty',
      type: 'empty_state',
      title: '还没有订阅合集',
      subtitle: '在 B 站订阅别人的视频合集 / 播单后会出现在这里'
    };
  }
  return {
    id: 'bili_saved_seasons',
    type: 'dial_grid',
    title: '合集订阅（' + seasons.length + (Number(total) > seasons.length ? ' / 共 ' + total : '') + '）',
    subtitle: diag || '',
    columns: 2,
    items: seasons.map(function (item) {
      return {
        id: 'season_' + item.seasonId,
        title: item.title,
        subtitle: (item.ownerName ? item.ownerName + ' · ' : '') + (item.mediaCount || 0) + ' 个',
        coverUrl: item.cover || undefined,
        actionId: 'openSeasonPage',
        payload: { seasonId: item.seasonId, mid: item.upperMid, title: item.title, cover: item.cover },
        presentation: { coverShape: 'square', badges: [{ text: '合集' }] }
      };
    })
  };
}

async function buildSavedPlaylistsPage() {
  libState = { mode: 'saved', keyword: '', page: 1 };
  const profile = await getProfile().catch(function () { return null; });
  const blocks = libRowBlocks('saved');
  if (!profile || !profile.mid) {
    blocks.push.apply(blocks, loginPromptBlocks('登录后查看订阅', '登录 B 站账号后，会显示你收藏的别人的收藏夹'));
    return {
      id: 'bili_saved_playlists_' + PAGE_REV,
      title: '订阅',
      subtitle: '未登录',
      currentPath: '/saved',
      headerActions: accountHeaderActions(),
      blocks: blocks
    };
  }

  savedTotals = { fav: 0, season: 0 };
  collectedSample = [];
  collectedKinds = { folder: 0, season: 0 };
  let collected = [];
  let officialSeasons = [];
  let errorMessage = '';
  // 合集订阅和收藏夹订阅互不依赖，先一起发出去，别让第二个接口干等第一个。
  const seasonsPromise = fetchFavSeasons().catch(function (error) {
    log('warn', '合集订阅接口失败：' + String((error && error.message) || error));
    return [];
  });
  try {
    collected = await fetchCollectedFavFolders();
    await enrichFavCovers(collected.filter(function (f) { return f.kind !== 'season'; }));
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('warn', '订阅加载失败：' + errorMessage);
  }
  officialSeasons = await seasonsPromise;
  const favFolders = collected.filter(function (f) { return f.kind !== 'season'; });
  const seasonSeen = {};
  const seasons = [];
  officialSeasons.concat(collected.filter(function (f) { return f.kind === 'season'; })).forEach(function (item) {
    const key = String(item.seasonId || '');
    if (!key || seasonSeen[key]) return;
    seasonSeen[key] = true;
    seasons.push(item);
  });
  if (savedTotals.season < seasons.length) savedTotals.season = seasons.length;

  if (errorMessage) {
    blocks.push({
      id: 'bili_saved_error',
      type: 'empty_state',
      title: '订阅加载异常',
      subtitle: errorMessage
    });
  }
  blocks.push(favGridBlock(
    'bili_saved_grid',
    '收藏夹订阅',
    favFolders,
    '还没有订阅别人的收藏夹',
    '在 B 站订阅别人的收藏夹后会出现在这里',
    'saved',
    savedTotals.fav
  ));
  blocks.push(seasonGridBlock(seasons, savedTotals.season, ''));

  return {
    id: 'bili_saved_playlists_' + PAGE_REV,
    title: '订阅',
    subtitle: (profile.name || 'B站用户') + ' · ' + (favFolders.length + seasons.length) + ' 项',
    currentPath: '/saved',
    headerActions: accountHeaderActions(),
    blocks: blocks
  };
}

async function fetchSeasonArchives(mid, seasonId, page) {
  const pn = Math.max(1, Number(page) || 1);
  const data = await apiGet('/x/polymer/web-space/seasons_archives_list', {
    mid: String(mid || '0'),
    season_id: String(seasonId),
    sort_reverse: false,
    page_num: pn,
    page_size: 30,
    web_location: 333.999
  }, { timeoutMs: 15000 });
  const archives = (data && data.archives) || [];
  const visible = hideInvalidEnabled()
    ? archives.filter(function (a) { return !invalidTitle(a && a.title); })
    : archives;
  const list = visible.map(mapVideo).filter(function (t) { return t && t.id; });
  const total = Number(data && data.page && data.page.total) || list.length;
  return { list: list, total: total, page: pn, hasMore: list.length > 0 && allCountHint(pn) < total };
}

function allCountHint(pn) { return pn * 30; }

async function fetchAllSeasonArchives(mid, seasonId) {
  const all = [];
  const seen = {};
  let total = 0;
  // 播放全部不能静默吞掉分页失败，否则用户会误以为队列已经完整。
  let first;
  try {
    first = await fetchSeasonArchives(mid, seasonId, 1);
  } catch (error) {
    throw new Error('合集第 1 页加载失败：' + String((error && error.message) || error));
  }
  total = Number(first.total) || 0;
  const requestedPages = Math.max(1, Math.ceil((total || first.list.length) / 30));
  const maxPages = 100;
  if (requestedPages > maxPages) {
    throw new Error('合集共约 ' + total + ' 个视频，超过单次播放安全上限 ' + (maxPages * 30) + ' 个；请从合集列表分段播放');
  }
  const restNums = [];
  for (let pn = 2; pn <= requestedPages; pn++) restNums.push(pn);
  const rest = restNums.length
    ? await mapLimited(restNums, 3, async function (pn) {
        try {
          return await fetchSeasonArchives(mid, seasonId, pn);
        } catch (firstError) {
          try {
            return await fetchSeasonArchives(mid, seasonId, pn);
          } catch (secondError) {
            return { __pageError: String((secondError && secondError.message) || secondError), __page: pn };
          }
        }
      })
    : [];
  const pageList = [first].concat(rest);
  for (let p = 0; p < pageList.length; p++) {
    const result = pageList[p] || {};
    if (result.__pageError) {
      throw new Error('合集第 ' + result.__page + ' 页连续加载失败，已停止播放，避免生成不完整队列：' + result.__pageError);
    }
    if (Number(result.total) > total) total = Number(result.total);
    const list = result.list || [];
    for (let i = 0; i < list.length; i++) {
      const track = list[i];
      if (!track || !track.id || seen[track.id]) continue;
      seen[track.id] = true;
      all.push(track);
    }
  }
  return { list: all, total: total || all.length, pagesFetched: pageList.length };
}

async function buildSeasonPage(seasonId, mid, page) {
  const pn = Math.max(1, Number(page) || 1);
  const PAGE_SIZE = 30;
  let result = { list: [], total: 0, page: pn };
  let errorMessage = '';
  try {
    result = await fetchSeasonArchives(mid, seasonId, pn);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('warn', '合集详情失败：' + errorMessage);
  }
  libTracks = result.list;
  libPageCache[libPageKey('season', String(seasonId) + ':' + String(mid || ''), pn)] = result.list;
  const total = Number(result.total) || result.list.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startOffset = (pn - 1) * PAGE_SIZE;
  const rangeLabel = totalPages > 1
    ? '合集视频（共 ' + total + ' 个 · 第 ' + (startOffset + 1) + '-' + (startOffset + result.list.length) + ' 个）'
    : '合集视频（共 ' + result.list.length + ' 个）';
  const basePayload = { seasonId: String(seasonId), mid: String(mid || ''), title: '订阅的合集' };
  const blocks = [];
  blocks.push({
    id: 'bili_season_actions',
    type: 'chips_bar',
    title: '合集操作',
    chips: [
      { id: 'season_play_all', label: '播放全部', selected: true, actionId: 'playSeasonAll', iconName: 'play', payload: basePayload },
      { id: 'season_back', label: '返回', selected: false, actionId: 'openSavedPlaylists', iconName: 'back', payload: {} }
    ]
  });
  if (result.list.length) {
    const openDetail = openDetailOnClick();
    blocks.push({
      id: 'bili_season_tracks',
      type: 'media_list',
      title: rangeLabel,
      items: result.list.map(function (track, index) {
        return {
          id: track.id,
          title: track.title,
          subtitle: [track.artist, track.durationMs ? formatDuration(track.durationMs) : ''].filter(Boolean).join(' · '),
          coverUrl: track.coverUrl,
          actionId: openDetail ? 'openTrackPage' : 'libPlayFrom',
          payload: { track: track, index: index, mode: 'season', keyword: String(seasonId) + ':' + String(mid || ''), page: pn, playOnOpen: true },
          track: track,
          actions: trackContextActions(track),
          contextActions: trackContextActions(track),
          presentation: { coverShape: 'square' }
        };
      })
    });
    blocks.push({
      id: 'bili_season_pager',
      type: 'chips_bar',
      chips: [
        { id: 'season_prev', label: '← 上一页', selected: false, actionId: 'openSeasonPage', payload: Object.assign({}, basePayload, { page: Math.max(1, pn - 1) }) },
        { id: 'season_cur', label: '第 ' + pn + ' / ' + totalPages + ' 页', selected: true, actionId: 'openSeasonPage', payload: Object.assign({}, basePayload, { page: pn }) },
        { id: 'season_next', label: '下一页 →', selected: false, actionId: 'openSeasonPage', payload: Object.assign({}, basePayload, { page: Math.min(totalPages, pn + 1) }) }
      ].filter(function (chip, idx) {
        if (idx === 0) return pn > 1;
        if (idx === 2) return pn < totalPages;
        return true;
      })
    });
  } else {
    blocks.push(emptyBlock(errorMessage || '合集里还没有取到视频'));
  }
  return {
    id: 'bili_season_' + seasonId + '_' + pn + '_' + PAGE_REV,
    title: '订阅的合集',
    subtitle: '共 ' + total + ' 个视频',
    currentPath: '/saved/season/' + seasonId,
    headerActions: [
      { id: 'openSavedPlaylists', label: '返回', iconName: 'back', payload: {} }
    ],
    blocks: blocks
  };
}

function applyAvatar(item, url) {
  if (!item || !url) return;
  item.avatar = url;
  item.avatarUrl = url;
  item.avatar_url = url;
  item.avatarurl = url;
  item.face = url;
  item.userAvatar = url;
  item.headUrl = url;
  item.head_url = url;
  item.headImg = url;
  item.portrait = url;
  item.icon = url;
  if (item.member) {
    item.member.avatar = url;
    item.member.avatarUrl = url;
    item.member.avatar_url = url;
    item.member.avatarurl = url;
    item.member.face = url;
  }
  if (item.author && typeof item.author === 'object') {
    item.author.avatar = url;
    item.author.avatarUrl = url;
    item.author.avatar_url = url;
    item.author.avatarurl = url;
    item.author.face = url;
  }
  if (item.user) {
    item.user.avatar = url;
    item.user.avatarUrl = url;
    item.user.avatar_url = url;
    item.user.avatarurl = url;
    item.user.face = url;
  }
  if (item.presentation) {
    item.presentation.avatar = url;
    item.presentation.avatarUrl = url;
    item.presentation.avatar_url = url;
    item.presentation.avatarurl = url;
    item.presentation.face = url;
    item.presentation.userAvatar = url;
  }
}

function commentAvatarUrl(url) {
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw)) return raw;
  const clean = raw.split('?')[0].replace(/@[^/]*$/, '');
  return clean;
}

async function hydrateCommentAvatars(items) {
  const list = (items || []).slice(0, 20);
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    applyAvatar(item, commentAvatarUrl(item.avatar || item.avatarUrl || item.avatarurl));
    const replies = item.reply || [];
    for (let j = 0; j < replies.length; j++) {
      applyAvatar(replies[j], commentAvatarUrl(replies[j].avatar || replies[j].avatarUrl || replies[j].avatarurl));
    }
  }
}

// 点歌曲先到这个页：封面 + 歌名 + UP/播放量/时长 + 播放/评论入口 + 简介。

const qualityProbeCache = {};

function qualityProbeKey(track) {
  const extra = (track && track.pluginExtra) || {};
  return String(extra.bvid || extra.aid || '') + ':' + String(extra.cid || '');
}

// 只读缓存，不阻塞页面渲染
function peekQualityLabels(track) {
  const cached = qualityProbeCache[qualityProbeKey(track)];
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.labels;
  return null;
}

async function probeQualityLabels(track) {
  const extra = (track && track.pluginExtra) || {};
  const cacheKey = qualityProbeKey(track);
  const cached = qualityProbeCache[cacheKey];
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.labels;
  let cid = extra.cid ? String(extra.cid) : '';
  if (!cid) cid = await ensureCid(track);
  if (!cid) return null;
  let data = null;
  try {
    data = await fetchPlayData({
      bvid: cleanBvid(extra.bvid) || undefined,
      aid: !extra.bvid && extra.aid ? extra.aid : undefined,
      cid: cid,
      qn: 0,
      fnval: 4048,
      fnver: 0,
      fourk: 1,
      try_look: 1
    });
  } catch (error) {
    log('warn', '音质探测失败：' + String((error && error.message) || error));
    return null;
  }
  const dash = (data && data.dash) || {};
  const labels = [];
  const dolbyList = (dash.dolby && dash.dolby.audio) || [];
  const hasDolby = dolbyList.some(function (x) { return x && (x.baseUrl || x.base_url); });
  if (hasDolby) labels.push('杜比全景声（需外部音源）');
  if (dash.flac && dash.flac.audio && (dash.flac.audio.baseUrl || dash.flac.audio.base_url)) labels.push('Hi-Res 无损');
  const plain = dash.audio || [];
  const has = function (id) {
    return plain.some(function (x) { return Number(x && x.id) === id && (x.baseUrl || x.base_url); });
  };
  if (has(30280)) labels.push('192K 高品质');
  if (has(30232)) labels.push('132K 标准');
  if (has(30216)) labels.push('64K 省流');
  if (!labels.length && data && data.durl && data.durl.length) labels.push('仅 MP4 混流（无独立音轨）');
  qualityProbeCache[cacheKey] = { at: Date.now(), labels: labels };
  const keys = Object.keys(qualityProbeCache);
  if (keys.length > 200) {
    const oldest = keys.sort(function (a, b) { return qualityProbeCache[a].at - qualityProbeCache[b].at; }).slice(0, keys.length - 200);
    for (let i = 0; i < oldest.length; i++) delete qualityProbeCache[oldest[i]];
  }
  log('info', '音质探测 ' + cacheKey + '：' + labels.join(' / '));
  return labels;
}

async function favFolderCountOf(aid) {
  const key = String(aid || '');
  if (!key) return 0;
  return memoList('favored:' + key, 60000, async function () {
    try {
      const data = await apiGet('/x/v2/fav/video/favoured', { aid: key, platform: 'web' }, { timeoutMs: 10000 });
      const count = Number(data && data.count) || 0;
      if (count > 0) return count;
      return data && data.favoured ? 1 : 0;
    } catch (_) {
      return 0;
    }
  });
}


function trackCommentContext(ctx, page, sort) {
  const base = ctx || {};
  return {
    mode: base.mode || '',
    keyword: base.keyword || '',
    page: base.page || 1,
    index: Number(base.index) || 0,
    backAction: base.backAction || '',
    backPayload: base.backPayload || null,
    commentPage: Math.max(1, Number(page) || 1),
    commentSort: sort === 'latest' ? 'latest' : sort === 'all' ? 'all' : 'hot'
  };
}

// 详情页内嵌评论区：和独立评论页同一套头像卡 + 正文卡 + 楼中楼，
// 但排序、翻页、展开回复都通过 biliTrackComments 重建当前详情页。
function buildTrackCommentBlocks(result, track, page, sort, ctx) {
  const blocks = [];
  const items = (result && result.items) || [];
  const total = Number(result && result.total) || items.length;
  const aid = String((result && result.aid) || (track.pluginExtra && track.pluginExtra.aid) || '');
  const upMids = (function () {
    const extra = (track && track.pluginExtra) || {};
    const set = Array.isArray(extra.upMids) ? extra.upMids.map(String) : [];
    if (!set.length && extra.upMid) set.push(String(extra.upMid));
    return set;
  })();
  const listTitle = sort === 'latest' ? '最新评论' : sort === 'all' ? '全部评论' : '精彩热评';
  if (items.length) blocks.push(commentListHeaderBlock('bili_track_cm_head', listTitle + ' · ' + String(total || 0) + ' 条'));
  items.forEach(function (item) {
    const rpid = String(item.id || item.rpid || '');
    if (!rpid) return;
    const rawName = String(item.title || item.user_name || (item.member && item.member.uname) || '匿名');
    const authorMid = String((item.member && item.member.mid) || item.mid || '');
    const isUpAuthor = Boolean(authorMid && upMids.indexOf(authorMid) !== -1);
    const avatar = commentAvatarUrl(item.avatar || item.avatarUrl || item.avatarurl || (item.member && (item.member.avatar || item.member.avatarUrl)) || '');
    const likeCount = Number(item.likeCount || item.like_num || 0);
    const liked = Boolean(item.liked);
    const likeBase = (liked ? '已赞 ' : '赞 ') + (likeCount + (liked ? 1 : 0));
    const likeText = (item.upLiked || item.up_liked) ? likeBase + '【UP赞】' : likeBase;
    blocks.push(commentHeaderLayout({
      id: 'bili_track_cm_' + rpid,
      item: item,
      rawName: rawName,
      avatar: avatar,
      isUp: isUpAuthor,
      likeText: likeText,
      payload: {
        aid: aid,
        rpid: rpid,
        liked: liked,
        likeCount: likeCount,
        page: page,
        sort: sort,
        track: track,
        fromDetail: true,
        context: ctx
      }
    }));
    const bodyParts = [];
    const text = String(item.text || item.content || '').trim();
    if (text) bodyParts.push(text);
    const expanded = expandedReplies.get(rpid);
    const subReplies = expanded || (Array.isArray(item.reply) ? item.reply.slice(0, PREVIEW_REPLY_COUNT) : []);
    if (subReplies.length) {
      const lines = [];
      subReplies.forEach(function (sr) {
        const sBase = (sr.member && sr.member.uname) || (sr.user && sr.user.name) || '匿名';
        const sMid = String((sr.member && sr.member.mid) || '');
        const sName = sMid && upMids.indexOf(sMid) !== -1 ? '【UP】' + sBase : sBase;
        const sText = String(sr.text || sr.content || '').trim();
        if (sText) lines.push('**' + sName + '**：' + sText);
      });
      if (lines.length) bodyParts.push(lines.join('\n\n'));
    }
    if (bodyParts.length) {
      const bodyText = bodyParts.join('\n\n');
      blocks.push({
        id: 'bili_track_cm_body_' + rpid,
        type: 'markdown_card',
        markdown: bodyText,
        bodyMarkdown: bodyText
      });
    }
    const replyTotal = Number(item.replyCount || item.reply_num || 0);
    if (expanded || replyTotal > subReplies.length) {
      blocks.push({
        id: 'bili_track_cm_sub_more_' + rpid,
        type: 'chips_bar',
        chips: [{
          id: 'track_cm_sub_more_' + rpid,
          label: expanded ? '收起回复 ⌃' : ('共 ' + replyTotal + ' 条回复 ›'),
          selected: Boolean(expanded),
          actionId: 'toggleCommentReplies',
          payload: {
            aid: aid,
            rpid: rpid,
            page: page,
            sort: sort,
            track: track,
            fromDetail: true,
            context: trackCommentContext(ctx, page, sort)
          }
        }]
      });
    }
  });
  const pager = [
    { id: 'track_cm_prev', label: '← 上一页', selected: false, actionId: 'biliTrackComments', payload: { track: track, context: trackCommentContext(ctx, Math.max(1, page - 1), sort) } },
    { id: 'track_cm_cur', label: '第 ' + page + ' 页', selected: true, actionId: 'biliTrackComments', payload: { track: track, context: trackCommentContext(ctx, page, sort) } },
    { id: 'track_cm_next', label: '下一页 →', selected: false, actionId: 'biliTrackComments', payload: { track: track, context: trackCommentContext(ctx, page + 1, sort) } }
  ].filter(function (chip, idx) {
    if (idx === 0) return page > 1;
    if (idx === 2) return Boolean(result && result.hasMore);
    return true;
  });
  if (page > 1 || (result && result.hasMore)) {
    blocks.push({ id: 'bili_track_comments_pager', type: 'chips_bar', chips: pager });
  }
  return blocks;
}

function mvActionInner(payload) {
  let p = payload || {};
  const seen = [];
  for (let i = 0; i < 4; i++) {
    if (!p || typeof p !== 'object' || seen.indexOf(p) !== -1) break;
    seen.push(p);
    if (p.bvid || p.videoId || p.mvId || (p.pluginExtra && p.pluginExtra.bvid)) break;
    if (p.payload && typeof p.payload === 'object') { p = p.payload; continue; }
    if (p.item && typeof p.item === 'object') { p = p.item; continue; }
    if (p.track && typeof p.track === 'object') { p = p.track; continue; }
    break;
  }
  return p || {};
}

function mvPayloadOf(payload) {
  const inner = mvActionInner(payload);
  let bvid = cleanBvid(inner.bvid || inner.videoId || inner.mvId || (inner.pluginExtra && inner.pluginExtra.bvid));
  if (!bvid) {
    const m = String(inner.id || '').match(/BV[0-9A-Za-z]+/i);
    if (m) bvid = m[0];
  }
  return {
    bvid: bvid,
    cid: String(inner.cid || (inner.pluginExtra && inner.pluginExtra.cid) || ''),
    aid: String(inner.aid || (inner.pluginExtra && inner.pluginExtra.aid) || ''),
    title: String(inner.title || inner.name || ''),
    artist: String(inner.artist || ''),
    coverUrl: inner.coverUrl || inner.cover || null,
    resolution: inner.resolution
  };
}

function playableVideoUrl(raw) {
  let url = String(raw || '');
  if (url.indexOf('http://') === 0) url = 'https://' + url.slice(7);
  return /^https:\/\/[^\s]+$/i.test(url) ? url : '';
}

function mvVideoSheet(stream, info) {
  const url = playableVideoUrl(stream && stream.url);
  if (!url) return null;
  const title = String((info && info.title) || 'B站视频');
  const artist = String((info && info.artist) || '');
  return {
    id: 'bili_mv_' + String((info && info.bvid) || 'video'),
    title: title,
    subtitle: artist,
    heightFraction: 0.72,
    maxWidth: 640,
    padding: 12,
    gap: 10,
    blocks: [{
      id: 'bili_mv_video',
      type: 'video',
      text: title,
      url: url,
      aspectRatio: 1.7778,
      radius: 16,
      headers: (stream && stream.headers) || undefined
    }]
  };
}

async function buildTrackPage(track, context, options) {
  const ctx = context || {};
  const opts = options || {};
  // 从榜单/栏目列表点进来的，播放时要带上整张列表和当前位置，
  // 这样暂停后还能顺着切上一首/下一首。
  hydrateTrackExtra(track);
  const trackExtraNow = (track && track.pluginExtra) || {};
  if (track && (!(trackExtraNow.desc || track.description) || !Array.isArray(trackExtraNow.pages) || !trackExtraNow.pages.length || !trackExtraNow.pic || !trackExtraNow.cid)) {
    try { await fetchVideoDetail(track); } catch (_) {}
  }
  const title = (track && track.title) || 'B站视频';
  const descText = String(
    (track && ((track.pluginExtra && track.pluginExtra.desc) || track.description)) || ''
  ).trim().replace(/\n{3,}/g, '\n\n');
  const cover = fixCover(track && ((track.pluginExtra && track.pluginExtra.pic) || track.coverUrl || track.cover));
  const mvExtra = (track && track.pluginExtra) || {};
  const pageAid = String(mvExtra.aid || '');
  const favAid = pageAid;
  const commentPage = Math.max(1, Number(ctx.commentPage) || 1);
  const commentSort = ctx.commentSort === 'latest' ? 'latest' : ctx.commentSort === 'all' ? 'all' : 'hot';
  // 点赞状态、收藏夹归属、评论三件事互不依赖，先一起发出去，
  // 首屏不再按“点赞→收藏→评论”串行等三个来回。
  const likedPromise = (!Object.prototype.hasOwnProperty.call(mvExtra, 'videoLiked') && pageAid)
    ? fetchVideoLiked(pageAid).catch(function () { return null; })
    : Promise.resolve(null);
  const favedPromise = favFolderCountOf(favAid).catch(function () { return 0; });
  const commentPromise = fetchCommentPage(track, commentPage, commentSort).then(function (result) {
    return hydrateCommentAvatars(result.items || []).then(function () {
      if (result.total && track.pluginExtra && !track.pluginExtra.commentTotal) {
        track.pluginExtra.commentTotal = Number(result.total) || 0;
      }
      return { result: result, error: '' };
    });
  }, function (error) {
    const message = String((error && error.message) || error);
    log('warn', '详情页评论加载失败：' + message);
    return {
      result: { items: [], total: 0, page: commentPage, hasMore: false, aid: '', sort: commentSort },
      error: message
    };
  }).catch(function (error) {
    const message = String((error && error.message) || error);
    log('warn', '详情页评论头像处理失败：' + message);
    return {
      result: { items: [], total: 0, page: commentPage, hasMore: false, aid: '', sort: commentSort },
      error: message
    };
  });
  const likedState = await likedPromise;
  if (likedState !== null) mvExtra.videoLiked = likedState;
  const videoLiked = Boolean(mvExtra.videoLiked);
  const mvPages = Array.isArray(mvExtra.pages) ? mvExtra.pages : [];
  const mvCurrentPage = Number(mvExtra.page) || 1;
  const mvPart = mvPages.find(function (x) { return Number(x.page) === mvCurrentPage; }) || {};
  const mvPayload = {
    bvid: cleanBvid(mvExtra.bvid || (track && track.id)),
    cid: String(mvExtra.cid || mvPart.cid || ''),
    aid: String(mvExtra.aid || ''),
    title: title,
    artist: (track && track.artist) || '',
    coverUrl: cover || null
  };
  const detailContext = {
    mode: ctx.mode || '',
    keyword: ctx.keyword || '',
    page: ctx.page || 1,
    index: Number(ctx.index) || 0,
    backAction: ctx.backAction || '',
    backPayload: ctx.backPayload || null,
    commentPage: Math.max(1, Number(ctx.commentPage) || 1),
    commentSort: ctx.commentSort || 'hot'
  };
  const mvActionPayload = Object.assign({}, mvPayload, { track: track, context: detailContext });
  const blocks = [];
  // 返回放在标题上方那条空位里：页头 actions 在部分页面形态下不渲染，这里一定能显示
  blocks.push({
    id: 'bili_track_back',
    type: 'chips_bar',
    // 详情壳会取页面第一条 coverUrl 当整页背景；chips_bar 不会绘制 items。
    // 这里固定成稿件封面，避免背景落到上一首/当前播放器的封面。
    items: cover ? [{ id: 'bili_track_video_cover', title: '', coverUrl: cover }] : [],
    chips: [{ id: 'track_back_chip', label: '返回', selected: false, actionId: ctx.backAction || 'backToLibrary', payload: ctx.backPayload || {} }]
  });
  // 宿主详情壳自带的大播放/随机按钮不会派发插件动作，这里用自定义 layout
  // 增加一个可靠的插件按钮。点它把视频直接嵌回本页，不再弹底部面板。
  const heroChildren = [];
  if (opts.inlineVideoUrl) {
    heroChildren.push({
      type: 'video',
      url: opts.inlineVideoUrl,
      aspectRatio: 1.7778,
      radius: 18
    });
  } else if (cover) {
    heroChildren.push({
      type: 'image',
      url: cover,
      aspectRatio: 1.7778,
      fit: 'contain',
      background: '#000000',
      radius: 18,
      actionId: 'openInlineVideo',
      payload: mvActionPayload
    });
  }
  // 多P时视频下面只显示当前分P的标题和时长；整稿标题/总时长放在视频信息卡。
  if (mvPages.length > 1) {
    const partName = String(mvPart.title || '').replace(/^P\d+\s*/, '').trim();
    const partDuration = Number(mvPart.duration) > 0 ? Number(mvPart.duration) * 1000 : (track.durationMs || 0);
    heroChildren.push({
      type: 'text',
      text: 'P' + mvCurrentPage + (partName ? ' ' + partName : '') + (partDuration ? ' · ' + formatDuration(partDuration) : ''),
      fontSize: 16,
      bold: true,
      color: '#FFFFFF'
    });
  }
  if (!opts.inlineVideoUrl && cover) {
    heroChildren.push({
      type: 'text',
      text: '点击封面，在本页播放',
      fontSize: 12,
      color: '#EAF4F6'
    });
  }
  blocks.push({
    id: 'bili_track_hero',
    type: 'layout',
    root: { type: 'column', gap: 12, children: heroChildren }
  });
  const parts = (track && track.pluginExtra && track.pluginExtra.pages) || [];
  if (parts.length > 1) {
    const currentPart = Number(track.pluginExtra.page) || 1;
    blocks.push({
      id: 'bili_track_parts',
      type: 'chips_bar',
      title: '分P',
      chips: parts.slice(0, 50).map(function (pg) {
        let label = 'P' + pg.page;
        const name = String(pg.title || '').replace(/^P\d+\s*/, '').trim();
        if (name) label += ' ' + (name.length > 10 ? name.slice(0, 10) + '…' : name);
        return {
          id: 'track_part_' + pg.page,
          label: label,
          selected: pg.page === currentPart,
          actionId: 'selectVideoPart',
          payload: {
            track: track,
            part: pg.page,
            context: {
              mode: ctx.mode || '',
              keyword: ctx.keyword || '',
              page: ctx.page || 1,
              index: Number(ctx.index) || 0,
              backAction: ctx.backAction || '',
              backPayload: ctx.backPayload || null
            }
          }
        };
      })
    });
  }
  if (parts.length > 1) {
    const currentPart = Number(track.pluginExtra && track.pluginExtra.page) || 1;
    const partBvid = String((track.pluginExtra && track.pluginExtra.bvid) || '');
    const savedPart = partBvid ? partFavFind(partBvid, currentPart) : null;
    if (partBvid) {
      blocks.push({
        id: 'bili_track_part_fav',
        type: 'chips_bar',
        title: '本P收藏',
        chips: [{
          id: 'track_part_fav',
          label: savedPart ? '取消收藏本P' : '收藏本P',
          selected: Boolean(savedPart),
          actionId: 'togglePartFav',
          payload: {
            track: track,
            context: {
              mode: ctx.mode || '',
              keyword: ctx.keyword || '',
              page: ctx.page || 1,
              index: Number(ctx.index) || 0,
              backAction: ctx.backAction || '',
              backPayload: ctx.backPayload || null
            }
          }
        }]
      });
    }
  }
  const favedCount = await favedPromise;
  blocks.push({
    id: 'bili_track_actions',
    type: 'chips_bar',
    chips: [
      { id: 'track_like', label: videoLiked ? '已点赞' : '点赞', selected: videoLiked, actionId: 'likeVideo', payload: { track: track, liked: videoLiked, context: detailContext } },
      { id: 'track_coin_1', label: '投1币', selected: false, actionId: 'coinVideo', payload: { track: track, multiply: 1 } },
      { id: 'track_coin_2', label: '投2币', selected: false, actionId: 'coinVideo', payload: { track: track, multiply: 2 } },
      {
        id: 'track_fav',
        label: favedCount > 0 ? '已收藏' : '收藏',
        selected: favedCount > 0,
        actionId: 'openFavPicker',
        payload: {
          track: track,
          context: {
            mode: ctx.mode || '',
            keyword: ctx.keyword || '',
            page: ctx.page || 1,
            index: Number(ctx.index) || 0,
            backAction: ctx.backAction || '',
            backPayload: ctx.backPayload || null,
            commentPage: Math.max(1, Number(ctx.commentPage) || 1),
            commentSort: ctx.commentSort || 'hot'
          }
        }
      }
    ]
  });
  // 音质探测要额外打一次 playurl，不能卡住页面：有缓存就显示，没缓存等评论回来再后台预热，
  // 避免首屏和评论抢请求闸门。
  let qualityLabels = peekQualityLabels(track);

  // 评论区直接内嵌在详情页：热门/最新/全部、每页 20 条、上一页/下一页、
  // 点赞和楼中楼展开都留在本页，不再跳到独立评论页。
  const commentPack = await commentPromise;
  const commentResult = commentPack.result;
  const commentError = commentPack.error;
  if (!qualityLabels) {
    qualityLabels = peekQualityLabels(track);
    if (!qualityLabels) probeQualityLabels(track).catch(function () {});
  }
  const statLine = videoStatLine(track);
  const introAidKey = String((track && (track.aid || track.id)) || '');
  const introExpanded = introOpen(introAidKey) || descText.length <= INTRO_PREVIEW_CHARS;
  const descShown = descText
    ? (introExpanded ? descText : introPreview(descText))
    : '（这个视频没有简介）';
  const metaParts = [];
  if (track && track.artist) metaParts.push(track.artist);
  const totalDurationMs = mvPages.length > 1
    ? mvPages.reduce(function (sum, pg) { return sum + (Number(pg.duration) || 0) * 1000; }, 0)
    : (track && track.durationMs) || 0;
  if (totalDurationMs) metaParts.push(formatDuration(totalDurationMs));
  const metaLine = metaParts.join(' · ');
  const bvidText = mvPayload.bvid ? String(mvPayload.bvid) : '';
  const infoHead = ['**' + title + '**', metaLine, bvidText].filter(Boolean).join('\n');
  const infoText = infoHead + '\n\n' + (statLine
    ? statLine + '\n\n' + descShown
    : descShown) + '\n\nv' + PLUGIN_VERSION;
  blocks.push({
    id: 'bili_track_desc',
    type: 'markdown_card',
    title: '视频信息',
    markdown: infoText,
    bodyMarkdown: infoText
  });
  if (descText.length > INTRO_PREVIEW_CHARS) {
    blocks.push({
      id: 'bili_track_intro_toggle',
      type: 'chips_bar',
      chips: [{
        id: 'track_intro_toggle',
        label: introExpanded ? '收起简介' : '展开简介',
        selected: introExpanded,
        actionId: 'toggleIntro',
        payload: {
          track: track,
          context: trackCommentContext(ctx, commentPage, commentSort)
        }
      }]
    });
  }
  if (!commentResult.items.length) {
    blocks.push({
      id: 'bili_track_hot_comments',
      type: 'markdown_card',
      title: '评论',
      markdown: commentError ? '评论加载失败：' + commentError : '这条稿件还没有评论',
      bodyMarkdown: commentError ? '评论加载失败：' + commentError : '这条稿件还没有评论'
    });
  } else {
    blocks.push({
      id: 'bili_track_comment_sort',
      type: 'chips_bar',
      title: '评论',
      chips: [
        { id: 'track_cm_sort_hot', label: '热门', selected: commentSort === 'hot', actionId: 'biliTrackComments', payload: { track: track, context: trackCommentContext(ctx, 1, 'hot') } },
        { id: 'track_cm_sort_latest', label: '最新', selected: commentSort === 'latest', actionId: 'biliTrackComments', payload: { track: track, context: trackCommentContext(ctx, 1, 'latest') } },
        { id: 'track_cm_sort_all', label: '全部', selected: commentSort === 'all', actionId: 'biliTrackComments', payload: { track: track, context: trackCommentContext(ctx, 1, 'all') } }
      ]
    });
    blocks.push.apply(blocks, buildTrackCommentBlocks(commentResult, track, commentPage, commentSort, ctx));
  }
  // 分P和本P收藏上移到视频上方：点分P刷新页面后虽然宿主仍会回顶，
  // 但分P栏就在顶部，不会出现“点完跳走”的错位感。
  const partBlockIds = ['bili_track_parts', 'bili_track_part_fav'];
  const partBlocks = blocks.filter(function (b) { return partBlockIds.indexOf(b.id) !== -1; });
  if (partBlocks.length) {
    const heroIndex = blocks.findIndex(function (b) { return b.id === 'bili_track_hero'; });
    const insertAt = heroIndex >= 0 ? heroIndex : 1;
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (partBlockIds.indexOf(blocks[i].id) !== -1) blocks.splice(i, 1);
    }
    blocks.splice(Math.min(insertAt, blocks.length), 0, ...partBlocks);
  }
  return {
    id: 'bili_track_' + String((track && (track.aid || track.id)) || 'x').replace(/[^0-9A-Za-z]/g, '') + '_' + PAGE_REV,
    // 顶部详情壳固定显示页面名和插件名；视频标题/UP 已由下方内容承担。
    title: '视频详情页',
    subtitle: 'bili33333',
    // 返回统一由 blocks 里的 track_back_chip 承担（内容块宿主必定渲染）；
    // 原先这里的 { id:'track_back', actionId:'back' } 插件从未实现，属于死按钮，已移除。
    headerActions: [],
    blocks: blocks
  };
}

// 视频简介折叠状态，按 aid 记，默认收起。
const KV_INTRO_OPEN = 'bili_intro_open_v1';

// setting/readJson 的种子预读：覆盖全部已知 KV key，避免异步宿主下裸读拿到 Promise。
const BILI33_KV_KEYS = [
  KV_WBI, KV_BUVID, KV_LAST_TRACK, KV_DEFAULT_FAV, KV_COMMENT_LIKES,
  KV_PART_FAVS, KV_FAV_COVERS, KV_HIDE_INVALID, KV_INTRO_OPEN,
  'bili_comment_state_v1',
  'openDetailOnClick', 'searchOrder', 'musicOnly', 'hideInvalid', 'compatMp4', 'delegateOnly',
];
Promise.all(
  BILI33_KV_KEYS.map((k) =>
    Promise.resolve()
      .then(() => host.storage.kvGet(k))
      .then((v) => { if (v !== undefined && v !== null && v !== '') bili33KvMemo[k] = v; })
      .catch(() => {}),
  ),
);
const INTRO_PREVIEW_CHARS = 36;

function introOpen(aid) {
  const map = readJson(KV_INTRO_OPEN, {});
  return Boolean(map && map[String(aid || '')]);
}

function setIntroOpen(aid, open) {
  const map = readJson(KV_INTRO_OPEN, {});
  map[String(aid || '')] = Boolean(open);
  writeJson(KV_INTRO_OPEN, map);
}


function introFlat(text) {
  return String(text || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

// 收起态只给两行左右的量：先铺平换行，再按字数截断，这样不会被原文的换行撑长。
function introPreview(text) {
  const raw = introFlat(text);
  let out = raw;
  if (out.length > INTRO_PREVIEW_CHARS) out = out.slice(0, INTRO_PREVIEW_CHARS);
  if (out.length < raw.length) out = out.replace(/[\s,，、:：]+$/, '') + '…';
  return out;
}

// 页头标题只给一行，长标题必被截断。B站标题上限 80 字、官方建议 25 字以内，
// 页头取 26 字以内，超出用省略号，完整标题放在页内标题块里。

// 楼中楼展开：按评论 id 存已拉取的完整回复
const expandedReplies = new Map();

async function fetchAllCommentReplies(aid, rpid) {
  const out = [];
  const seen = {};
  for (let pn = 1; pn <= 10; pn++) {
    let data = null;
    try {
      data = await apiGet('/x/v2/reply/reply', {
        oid: String(aid),
        root: String(rpid),
        type: 1,
        ps: 20,
        pn: pn
      }, { timeoutMs: 12000 });
    } catch (error) {
      log('warn', '楼中楼加载失败：' + String((error && error.message) || error));
      break;
    }
    const list = (data && (data.replies || data.list)) || [];
    let added = 0;
    for (let i = 0; i < list.length; i++) {
      const raw = list[i] || {};
      const id = String(raw.rpid_str || raw.rpid || '');
      if (!id || seen[id]) continue;
      seen[id] = true;
      const member = raw.member || {};
      out.push({
        id: id,
        text: stripHtml(raw.content && raw.content.message),
        member: { uname: stripHtml(member.uname || '匿名'), mid: member.mid != null ? String(member.mid) : '' }
      });
      added++;
    }
    const total = Number((data && data.page && data.page.count) || 0);
    if (!list.length || !added) break;
    if (total && out.length >= total) break;
  }
  return out;
}

// 预览楼中楼统一条数：B 站接口有时只回 2 条 preview，缺的用 reply/reply 补到 3 条，
// 保证每条评论的预览行数一致；只在不足时补，最多补 12 条评论，走全局请求闸门。
const PREVIEW_REPLY_COUNT = 3;

async function topUpSubPreviews(items, aid) {
  const need = [];
  (items || []).forEach(function (item) {
    const got = Array.isArray(item.reply) ? item.reply.length : 0;
    const total = Number(item.replyCount || item.reply_num || 0);
    if (total > got && got < PREVIEW_REPLY_COUNT) need.push(item);
  });
  if (!need.length) return;
  await mapLimited(need.slice(0, 12), 3, async function (item) {
    let list = [];
    try {
      const data = await apiGet('/x/v2/reply/reply', {
        oid: String(aid || ''),
        root: String(item.id || ''),
        type: 1,
        ps: PREVIEW_REPLY_COUNT,
        pn: 1
      }, { timeoutMs: 10000 });
      list = (data && (data.replies || data.list)) || [];
    } catch (error) {
      log('warn', '楼中楼预览补齐失败：' + String((error && error.message) || error));
      return;
    }
    const merged = Array.isArray(item.reply) ? item.reply.slice() : [];
    const seen = {};
    merged.forEach(function (r) { seen[String(r.id || '')] = true; });
    for (let i = 0; i < list.length && merged.length < PREVIEW_REPLY_COUNT; i++) {
      const raw = list[i] || {};
      const id = String(raw.rpid_str || raw.rpid || '');
      if (!id || seen[id]) continue;
      seen[id] = true;
      const member = raw.member || {};
      merged.push({
        id: id,
        text: stripHtml(raw.content && raw.content.message),
        member: { uname: stripHtml(member.uname || '匿名'), mid: member.mid != null ? String(member.mid) : '' }
      });
    }
    item.reply = merged.slice(0, PREVIEW_REPLY_COUNT);
  });
}

async function buildCommentsPage(track, page, sort) {
  hydrateTrackExtra(track);
  rememberLastTrack(track);
  const pn = Math.max(1, Number(page) || 1);
  const mode = sort === 'latest' ? 'latest' : sort === 'all' ? 'all' : 'hot';
  rememberCommentState(pn, mode);
  let result = { items: [], total: 0, page: pn, hasMore: false, aid: '', sort: mode };
  let errorMessage = '';
  try {
    result = await fetchCommentPage(track, pn, mode);
    await hydrateCommentAvatars(result.items);
    await topUpSubPreviews(result.items, result.aid);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('warn', '评论加载失败：' + errorMessage);
  }
  if (track && (!(track.pluginExtra && track.pluginExtra.upMids) || !(track.pluginExtra && track.pluginExtra.stat))) {
    try { await fetchVideoDetail(track); } catch (_) {}
  }
  const blocks = [];
  blocks.push({
    id: 'bili_comments_back',
    type: 'chips_bar',
    chips: [{ id: 'cm_back', label: '返回', selected: false, actionId: 'backToTrack', payload: {} }]
  });
  const videoCover = fixCover(track && ((track.pluginExtra && track.pluginExtra.pic) || track.coverUrl || track.cover));
  const commentsHead = {
    id: 'bili_comments_head',
    type: 'chips_bar',
    // 详情壳会取页面第一条 coverUrl 作为背景。chips_bar 不绘制 items，
    // 因此这里只固定视频封面，避免第一位评论者的头像被放大成整页背景。
    items: videoCover ? [{ id: 'bili_comments_video_cover', title: '', coverUrl: videoCover }] : [],
    chips: [
      { id: 'cm_sort_all', label: '全部', selected: mode === 'all', actionId: 'biliCommentsPage', payload: { track: track, page: 1, sort: 'all' } },
      { id: 'cm_sort_hot', label: '热门', selected: mode === 'hot', actionId: 'biliCommentsPage', payload: { track: track, page: 1, sort: 'hot' } },
      { id: 'cm_sort_latest', label: '最新', selected: mode === 'latest', actionId: 'biliCommentsPage', payload: { track: track, page: 1, sort: 'latest' } },
      { id: 'cm_refresh', label: '刷新', selected: false, actionId: 'refreshComments', payload: { track: track, page: pn, sort: mode } }
    ]
  };
  // 评论页不再重复视频信息卡：标题、UP、简介在详情页已经看过一遍。
  // 排序栏放在视频信息下面、评论列表前面；items 仍只放视频封面，
  // 免得首位评论者的头像被详情壳放大成整页背景。
  blocks.push(commentsHead);

  const upMids = (function () {
    const extra = (track && track.pluginExtra) || {};
    const set = Array.isArray(extra.upMids) ? extra.upMids.map(String) : [];
    if (!set.length && extra.upMid) set.push(String(extra.upMid));
    return set;
  })();
  const listTitle = mode === 'latest' ? '最新评论' : mode === 'all' ? '全部评论' : '精彩热评';
  if (result.items.length) blocks.push(commentListHeaderBlock('bili_comments_head_title', listTitle + ' · ' + String(result.total || 0) + ' 条'));
  if (!result.items.length) {
    blocks.push({
      id: 'bili_comments_empty',
      type: 'empty_state',
      title: '没有加载到评论',
      subtitle: errorMessage || '视频可能关闭了评论区，或登录态已过期'
    });
  } else {
    // 每条评论：一张「头像 + 昵称 + 日期·IP + 赞数胶囊」的卡，正文紧跟在下面，
    // 这样既有真头像和点赞按钮，正文也不会被截成一行。
    result.items.forEach(function (item) {
      const rpid = String(item.id || item.rpid || '');
      if (!rpid) return;
      const rawName = item.user_name || item.nickname || (item.user && item.user.name) || '匿名';
      const authorMid = String((item.member && item.member.mid) || item.mid || (item.user && (item.user.mid || item.user.uid)) || '');
      const isUpAuthor = Boolean(authorMid && upMids.indexOf(authorMid) !== -1);
      const text = String(item.text || item.content || '').trim();
      const avatar = commentAvatarUrl(item.avatarUrl || item.avatarurl || item.avatar || (item.member && (item.member.avatarUrl || item.member.avatar)) || (item.user && (item.user.avatarUrl || item.user.avatar)) || '');
      const likeCount = Number(item.like_num || item.likeCount || 0);
      const liked = Boolean(item.liked || item.isLiked);
      // 角标合成一个胶囊：宿主只渲染第一个 badge，分开写会把赞数挤掉
      const likeBase = (liked ? '已赞 ' : '赞 ') + (likeCount + (liked ? 1 : 0));
      const likeText = (item.upLiked || item.up_liked) ? likeBase + '【UP赞】' : likeBase;
      blocks.push(commentHeaderLayout({
        id: 'bili_cm_' + rpid,
        item: item,
        rawName: rawName,
        avatar: avatar,
        isUp: isUpAuthor,
        likeText: likeText,
        payload: { aid: String(result.aid || ''), rpid: rpid, liked: liked, likeCount: likeCount, page: pn, sort: mode, track: track, fromDetail: false }
      }));
      // 正文 + 楼中楼塞进同一张 markdown 卡：少一个块就少一层块间距，
      // 评论区看起来才像一条完整的评论，而不是三段被拉开的碎片。
      const bodyParts = [];
      if (text) bodyParts.push(text);
      const expanded = expandedReplies.get(rpid);
      const subReplies = expanded || (Array.isArray(item.reply) ? item.reply.slice(0, PREVIEW_REPLY_COUNT) : []);
      let subChip = null;
      if (subReplies.length) {
        const lines = [];
        for (let si = 0; si < subReplies.length; si++) {
          const sr = subReplies[si] || {};
          const sBase = sr.member && sr.member.uname ? sr.member.uname : (sr.user && sr.user.name) || '匿名';
          const sMid = String((sr.member && sr.member.mid) || (sr.user && (sr.user.mid || sr.user.uid)) || '');
          const sName = (sMid && upMids.indexOf(sMid) !== -1) ? '【UP】' + sBase : sBase;
          const sText = String(sr.text || sr.content || '').trim();
          if (!sText) continue;
          lines.push('**' + sName + '**：' + sText);
        }
        const replyTotal = Number(item.replyCount || item.reply_num || 0);
        if (lines.length) bodyParts.push(lines.join('\n\n'));
        if (expanded || replyTotal > subReplies.length) {
          subChip = {
            id: 'bili_cm_sub_more_' + rpid,
            type: 'chips_bar',
            chips: [{
              id: 'cm_sub_more_' + rpid,
              label: expanded ? '收起回复 ⌃' : ('共 ' + replyTotal + ' 条回复 ›'),
              selected: Boolean(expanded),
              actionId: 'toggleCommentReplies',
              payload: { aid: String(result.aid || ''), rpid: rpid, page: pn, sort: mode, track: track }
            }]
          };
        }
      } else if (Number(item.replyCount || item.reply_num || 0) > 0) {
        subChip = {
          id: 'bili_cm_sub_more_' + rpid,
          type: 'chips_bar',
          chips: [{
            id: 'cm_sub_more_' + rpid,
            label: '共 ' + Number(item.replyCount || item.reply_num) + ' 条回复 ›',
            selected: false,
            actionId: 'toggleCommentReplies',
            payload: { aid: String(result.aid || ''), rpid: rpid, page: pn, sort: mode, track: track }
          }]
        };
      }
      if (bodyParts.length) {
        const bodyText = bodyParts.join('\n\n');
        blocks.push({
          id: 'bili_cm_body_' + rpid,
          type: 'markdown_card',
          markdown: bodyText,
          bodyMarkdown: bodyText
        });
      }
      if (subChip) blocks.push(subChip);
    });
    blocks.push({
      id: 'bili_comments_pager',
      type: 'chips_bar',
      chips: [
        { id: 'cm_prev', label: '← 上一页', selected: false, actionId: 'biliCommentsPage', payload: { track: track, page: Math.max(1, pn - 1), sort: mode } },
        { id: 'cm_cur', label: '第 ' + pn + ' 页', selected: true, actionId: 'biliCommentsPage', payload: { track: track, page: pn, sort: mode } },
        { id: 'cm_next', label: '下一页 →', selected: false, actionId: 'biliCommentsPage', payload: { track: track, page: pn + 1, sort: mode } }
      ].filter(function (chip, idx) {
        if (idx === 0) return pn > 1;
        if (idx === 2) return result.hasMore;
        return true;
      })
    });
  }
  const headerTitle = String((track && track.title) || 'B站视频').trim() || 'B站视频';
  const headerSubtitle = String((track && track.artist) || '').trim();
  return {
    id: 'bili_comments_' + String((track && (track.aid || track.id)) || 'x').replace(/[^0-9A-Za-z]/g, '') + '_' + mode + '_' + pn + '_' + PAGE_REV,
    title: headerTitle,
    subtitle: headerSubtitle,
    headerActions: [{ id: 'cm_back_header', actionId: 'backToTrack', label: '返回', iconName: 'back', payload: {} }],
    actions: [{
      id: 'resolveMv',
      actionId: 'resolveMv',
      label: '播放',
      iconName: 'play',
      isPrimary: true,
      payload: {
        bvid: cleanBvid(track && track.pluginExtra && track.pluginExtra.bvid),
        cid: String((track && track.pluginExtra && track.pluginExtra.cid) || ''),
        aid: String((track && (track.aid || (track.pluginExtra && track.pluginExtra.aid))) || ''),
        title: String((track && track.title) || ''),
        artist: String((track && track.artist) || ''),
        coverUrl: (track && track.coverUrl) || ''
      }
    }],
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 音源解析
// ---------------------------------------------------------------------------

function audioLabel(stream, requested) {
  if (stream && stream.__kind) return stream.__kind;
  const id = Number(stream && stream.id);
  // 与 B 站播放器显示保持一致：30280=192K、30232=132K、30216=64K。
  if (id === 30251) return 'Hi-Res 无损';
  if (id === 30250) return '杜比全景声';
  if (id === 30280) return '192K 高品质';
  if (id === 30232) return '132K 标准';
  if (id === 30216) return '64K 省流';
  return requested || '192k';
}

function chooseStream(dash, requested) {
  const qual = String(requested || '192k').toLowerCase();
  const pool = [];
  const flac = dash && dash.flac && dash.flac.audio;
  if (flac && flac.baseUrl) pool.push(Object.assign({ __kind: 'flac24bit' }, flac));
  const dolby = dash && dash.dolby && dash.dolby.audio;
  if (Array.isArray(dolby)) {
    for (let i = 0; i < dolby.length; i++) {
      if (dolby[i] && dolby[i].baseUrl) pool.push(Object.assign({ __kind: 'atmos' }, dolby[i]));
    }
  }
  const plain = (dash && dash.audio) || [];
  for (let i = 0; i < plain.length; i++) pool.push(plain[i]);
  if (!pool.length) return null;

  const byId = function (ids) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = 0; j < pool.length; j++) {
        if (Number(pool[j].id) === ids[i] && (pool[j].baseUrl || pool[j].base_url)) return pool[j];
      }
    }
    return null;
  };

  if (qual === 'flac' || qual === 'flac24bit' || qual === 'hires' || qual === 'master') {
    const lossless = byId([30251]);
    if (lossless) return lossless;
    log('warn', '稿件没有 Hi-Res 音轨，按 192K 播放');
    return byId([30280, 30232, 30216]) || pool[0];
  }
  if (qual === 'atmos' || qual === 'atmos_plus' || qual === 'atmos_2' || qual === 'dolby') {
    // 杜比是 ec-3 音轨，宿主没有解码器会直接静音；档位保留，播放时回落 192K。
    log('warn', '杜比音轨需外部音源，插件内按 192K 播放');
    return byId([30280, 30232, 30216]) || pool[0];
  }
  if (qual === '64k') return byId([30216]) || byId([30232, 30280]) || pool[0];
  if (qual === '132k' || qual === '128k') return byId([30232, 30216, 30280]) || pool[0];
  return byId([30280, 30232, 30216]) || pool[0];
}

async function fetchPlayData(params) {
  try {
    return await wbiGet('/x/player/wbi/playurl', params, { timeoutMs: 20000 });
  } catch (error) {
    log('warn', 'Wbi 取流失败，尝试旧接口：' + String((error && error.message) || error));
    return await apiGet('/x/player/playurl', params, { timeoutMs: 20000 });
  }
}

async function mp4Descriptor(track, qn) {
  const extra = (track && track.pluginExtra) || {};
  let cid = extra.cid ? String(extra.cid) : '';
  if (!cid) cid = await ensureCid(track);
  if (!cid) return null;
  const data = await fetchPlayData({
    bvid: cleanBvid(extra.bvid) || undefined,
    aid: !cleanBvid(extra.bvid) && extra.aid ? extra.aid : undefined,
    cid: cid,
    qn: qn || 64,
    fnval: 1,
    fnver: 0,
    fourk: 0,
    platform: 'html5',
    high_quality: 1
  });
  const durl = (data && data.durl) || [];
  if ((!durl.length || !durl[0].url) && qn && qn > 32) {
    return await mp4Descriptor(track, 32);
  }
  if (!durl.length || !durl[0].url) return null;
  return {
    url: durl[0].url,
    headers: { Referer: REFERER, 'User-Agent': UA },
    quality: qn >= 80 ? '1080p' : '720p',
    requestedQuality: 'mp4',
    wasQualityFallback: true,
    mimeType: 'video/mp4',
    expiresAtMs: Date.now() + 110 * 60 * 1000,
    cacheKey: 'bili_mp4_' + cid + '_' + (qn || 64)
  };
}

async function playUrl(track, quality) {
  const extra = (track && track.pluginExtra) || {};
  let cid = extra.cid ? String(extra.cid) : '';
  if (!cid) cid = await ensureCid(track);
  if (!cid) throw new Error('缺少视频 cid，无法取流');

  if (settingBool('compatMp4', false)) {
    return await mp4Descriptor(track, 64);
  }

  const bvid = cleanBvid(extra.bvid);
  const params = {
    bvid: bvid || undefined,
    aid: !bvid && extra.aid ? extra.aid : undefined,
    cid: cid,
    qn: 0,
    fnval: 4048,
    fnver: 0,
    fourk: 1,
    try_look: 1
  };
  let data = null;
  try {
    data = await fetchPlayData(params);
  } catch (error) {
    log('warn', 'DASH 取流失败，回退 MP4：' + String((error && error.message) || error));
    return await mp4Descriptor(track, 32);
  }
  let dash = (data && data.dash) || {};
  let stream = chooseStream(dash, quality);
  if (!stream) {
    // 未登录时部分稿件只给低清音轨，甚至 DASH 列表为空，
    // 这里用 html5 平台再要一次 64K，很多「不登录放不了」的稿件能救回来。
    log('warn', 'DASH 没有可用音轨，尝试 html5 低清');
    try {
      const retry = await fetchPlayData({
        bvid: bvid || undefined,
        aid: !bvid && extra.aid ? extra.aid : undefined,
        cid: cid,
        qn: 16,
        fnval: 16,
        fnver: 0,
        fourk: 0,
        platform: 'html5',
        high_quality: 1,
        try_look: 1
      });
      const dash2 = (retry && retry.dash) || {};
      const stream2 = chooseStream(dash2, '64k');
      if (stream2) {
        dash = dash2;
        stream = stream2;
      }
    } catch (error) {
      log('warn', 'html5 低清也失败：' + String((error && error.message) || error));
    }
  }
  if (!stream) {
    log('warn', 'DASH 仍然没有音轨，回退 MP4');
    return await mp4Descriptor(track, 32);
  }
  const url = stream.baseUrl || stream.base_url;
  if (!url) return await mp4Descriptor(track, 64);
  const label = audioLabel(stream, quality);
  return {
    url: url,
    headers: { Referer: REFERER, 'User-Agent': UA, Origin: REFERER },
    quality: label,
    requestedQuality: quality,
    wasQualityFallback: label.split(' ')[0].toLowerCase() !== String(quality === '128k' ? '132k' : quality || '').toLowerCase(),
    mimeType: 'audio/mp4',
    expiresAtMs: Date.now() + 110 * 60 * 1000,
    cacheKey: 'bili_' + cid + '_' + label
  };
}

function withDownloadFields(descriptor) {
  const d = descriptor;
  if (!d || !d.url) return d;
  const mime = String(d.mimeType || 'audio/mp4');
  const ext = mime.indexOf('video') === 0 ? 'mp4' : 'm4a';
  if (!d.downloadUrl) d.downloadUrl = d.url;
  if (!d.directDownloadUrl) d.directDownloadUrl = d.url;
  if (!d.contentType) d.contentType = mime;
  if (!d.fileExtension) d.fileExtension = ext;
  if (!d.downloadHeaders) d.downloadHeaders = d.headers;
  if (d.sizeBytes == null && d.contentLength != null) d.sizeBytes = d.contentLength;
  return d;
}

async function resolveMvStream(track, resolution) {
  const qn = Number(resolution) === 720 ? 64 : 80;
  let descriptor = await mp4Descriptor(track, qn);
  if (!descriptor && qn !== 64) descriptor = await mp4Descriptor(track, 64);
  if (!descriptor) return null;
  const extra = (track && track.pluginExtra) || {};
  return {
    url: descriptor.url,
    headers: descriptor.headers,
    resolution: qn >= 80 ? 1080 : 720,
    availableResolutions: [1080, 720, 480],
    title: String((track && track.title) || ''),
    artist: String((track && track.artist) || ''),
    coverUrl: (track && track.coverUrl) || null,
    sourceId: SOURCE,
    mvId: cleanBvid(extra.bvid),
    mimeType: 'video/mp4'
  };
}

// ---------------------------------------------------------------------------
// 插件入口
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 账号登录（扫码 / 手机号网页 / Cookie）
// ---------------------------------------------------------------------------

const PASSPORT = 'https://passport.bilibili.com';
const LOGIN_METHODS = ['qr', 'web', 'cookie'];
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const LOGIN_COOKIE_KEYS = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid', 'b_nut'];
const qrSessions = {};

function headerValue(headers, name) {
  if (!headers) return '';
  const lower = String(name).toLowerCase();
  for (const key in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, key) && String(key).toLowerCase() === lower) {
      return String(headers[key] == null ? '' : headers[key]);
    }
  }
  return '';
}

function cookiePairsFromSetCookie(raw) {
  const map = {};
  const text = String(raw || '');
  if (!text) return map;
  const parts = text.split(/,(?=\s*[A-Za-z0-9_]+=)/);
  for (const part of parts) {
    const seg = String(part).split(';')[0].trim();
    const eq = seg.indexOf('=');
    if (eq <= 0) continue;
    const key = seg.slice(0, eq).trim();
    const value = seg.slice(eq + 1).trim();
    if (LOGIN_COOKIE_KEYS.indexOf(key) !== -1 && value && !/^(deleted|expired)$/i.test(value)) {
      map[key] = value;
    }
  }
  return map;
}

function cookiePairsFromUrl(url) {
  const map = {};
  const text = String(url || '');
  const q = text.indexOf('?');
  if (q === -1) return map;
  text
    .slice(q + 1)
    .split('&')
    .forEach(function (pair) {
      const eq = pair.indexOf('=');
      if (eq <= 0) return;
      const key = decodeURIComponent(pair.slice(0, eq));
      const value = pair.slice(eq + 1).trim();
      if (LOGIN_COOKIE_KEYS.indexOf(key) !== -1 && value) map[key] = value;
    });
  return map;
}

function serializeLoginCookies(map) {
  const out = [];
  LOGIN_COOKIE_KEYS.forEach(function (key) {
    if (map[key]) out.push(key + '=' + map[key]);
  });
  return out.join('; ');
}

function parseCookieMap(raw) {
  const map = {};
  const text = String(raw || '');
  if (!text) return map;
  text.split(/;\s*/).forEach(function (part) {
    const eq = part.indexOf('=');
    if (eq <= 0) return;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (LOGIN_COOKIE_KEYS.indexOf(key) !== -1 && value) map[key] = value;
  });
  return map;
}

async function fetchNav(cookieOverride) {
  const headers = {
    'User-Agent': UA,
    Referer: REFERER + '/',
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
  };
  const cookie = cookieOverride != null ? String(cookieOverride) : await cookieHeader();
  if (cookie) headers.Cookie = cookie;
  const resp = await host.net.request({
    url: API + '/x/web-interface/nav',
    method: 'GET',
    headers: headers,
    timeoutMs: 12000
  });
  let body = resp && resp.body;
  if (!body || typeof body !== 'object') {
    try {
      body = JSON.parse((resp && resp.bodyText) || '{}');
    } catch (_) {
      body = {};
    }
  }
  return body || {};
}

function buildAccountSummary(nav) {
  const data = (nav && nav.data) || {};
  const loggedIn = Boolean(nav && nav.code === 0 && data.isLogin);
  if (!loggedIn) {
    return {
      loggedIn: false,
      status: 'loggedOut',
      description: '未登录也能直接解析播放；登录后可解锁 Hi-Res 与更高码率',
      supportsRenewal: false,
      canRenew: false,
      renewBeforeHours: 24,
      revision: '',
      loginMethods: LOGIN_METHODS
    };
  }
  const mid = data.mid != null ? String(data.mid) : '';
  const masked = mid && mid.length > 4 ? mid.slice(0, 2) + '****' + mid.slice(-2) : mid;
  const details = {};
  if (masked) details['账号 UID'] = masked;
  details['会员状态'] = data.vipStatus === 1 ? '大会员' : '普通账号';
  details['音质上限'] = data.vipStatus === 1 ? 'Hi-Res 无损' : '192K 高品质';
  return {
    loggedIn: true,
    status: 'healthy',
    accountIdMasked: masked,
    nickname: data.uname || '哔哩哔哩用户',
    avatarUrl: data.face || null,
    description:
      data.vipStatus === 1 ? '大会员已登录，可解锁 Hi-Res 无损音轨' : '已登录，可获取更高码率音轨',
    details: details,
    supportsRenewal: false,
    canRenew: false,
    expiresAt: null,
    lastVerifiedAt: Math.round(Date.now() / 1000),
    renewBeforeHours: 24,
    loginMethods: LOGIN_METHODS
  };
}

async function startLoginFlow(method) {
  const m = String(method || 'qr').toLowerCase();
  const sid = 'bili_' + Date.now() + '_' + Math.floor(Math.random() * 10000);

  if (m === 'web') {
    return {
      webAuth: {
        sessionId: sid,
        title: '哔哩哔哩 · 手机号登录与区号选择',
        url: 'https://passport.bilibili.com/h5-app/passport/login',
        userAgent: MOBILE_UA,
        desktopMode: false,
        captureDomains: ['https://www.bilibili.com/', 'https://passport.bilibili.com/', 'https://api.bilibili.com/'],
        requiredCookies: ['SESSDATA', 'bili_jct', 'DedeUserID'],
        completeActionId: 'completeWebLogin',
        helperText: '支持短信验证码、区号选择与密码登录，完成后点击右上角「完成登录」'
      }
    };
  }

  if (m === 'cookie') {
    return {
      formAuth: {
        sessionId: sid,
        title: '导入 B 站 Cookie',
        subtitle: '支持完整 Cookie 字符串，也可以只填 SESSDATA',
        helperText: '凭据只加密保存在本机，用于获取更高音质与会员音轨。',
        submitActionId: 'completeCookieLogin',
        submitLabel: '验证并登录',
        allowPasteFieldKey: 'cookie',
        fields: [
          {
            key: 'cookie',
            label: 'Cookie / SESSDATA',
            placeholder: '粘贴 SESSDATA=... 或浏览器完整 Cookie',
            multiline: true
          }
        ]
      }
    };
  }

  const resp = await host.net.request({
    url: PASSPORT + '/x/passport-login/web/qrcode/generate?source=main-fe-header',
    method: 'GET',
    headers: {
      'User-Agent': UA,
      Referer: REFERER + '/',
      Accept: 'application/json, text/plain, */*'
    },
    timeoutMs: 15000
  });
  let body = resp && resp.body;
  if (!body || typeof body !== 'object') {
    try {
      body = JSON.parse((resp && resp.bodyText) || '{}');
    } catch (_) {
      body = {};
    }
  }
  const data = (body && body.data) || {};
  if (!body || body.code !== 0 || !data.url) {
    return { toast: '获取登录二维码失败，请稍后重试' };
  }
  qrSessions[sid] = { key: String(data.qrcode_key || ''), createdAt: Date.now() };
  return {
    qrAuth: {
      sessionId: sid,
      title: '哔哩哔哩扫码登录',
      subtitle: '打开哔哩哔哩 App 扫一扫，确认后自动完成登录',
      qrData: String(data.url),
      pollActionId: 'account.pollLogin'
    }
  };
}

async function verifyLoginCookie(raw, cookieObj) {
  const map = Object.assign(
    {},
    parseCookieMap(raw),
    cookieObj && typeof cookieObj === 'object' ? cookieObj : {}
  );
  let value = serializeLoginCookies(map);
  if (!value) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { ok: false, message: '请先输入或获取有效 Cookie' };
    value = trimmed.indexOf('=') === -1 ? 'SESSDATA=' + trimmed : trimmed;
  }
  const buvid = await getBuvidCookie();
  const nav = await fetchNav(buvid ? value + '; ' + buvid : value);
  const data = (nav && nav.data) || {};
  if (nav && nav.code === 0 && data.isLogin) {
    if (data.mid && value.indexOf('DedeUserID=') === -1) {
      value += '; DedeUserID=' + String(data.mid);
    }
    await host.storage.secretSet('cookie', value);
    cookieCache = value;
    return { ok: true, nickname: data.uname || '', nav: nav };
  }
  return { ok: false, message: 'Cookie 无效或已过期' };
}

const accountApi = {
  async getSummary() {
    try {
      return buildAccountSummary(await fetchNav());
    } catch (_) {
      return buildAccountSummary({ code: -1, data: {} });
    }
  },

  async startLogin(args) {
    return startLoginFlow(args && args.method);
  },

  async pollLogin(args) {
    const sid = String((args && args.sessionId) || '');
    const session = qrSessions[sid];
    if (!session || !session.key) {
      return { status: 'error', message: '二维码会话已失效，请刷新重试' };
    }
    const resp = await host.net.request({
      url:
        PASSPORT +
        '/x/passport-login/web/qrcode/poll?qrcode_key=' +
        encodeURIComponent(session.key) +
        '&source=main-fe-header',
      method: 'GET',
      headers: {
        'User-Agent': UA,
        Referer: REFERER + '/',
        Accept: 'application/json, text/plain, */*'
      },
      timeoutMs: 15000
    });
    let body = resp && resp.body;
    if (!body || typeof body !== 'object') {
      try {
        body = JSON.parse((resp && resp.bodyText) || '{}');
      } catch (_) {
        body = {};
      }
    }
    const data = (body && body.data) || {};
    const code = Number(data.code || 0);
    if (code === 86101) return { status: 'waiting', message: '等待扫码…' };
    if (code === 86090) return { status: 'scanned', message: '已扫码，请在手机端确认登录' };
    if (code === 86038) {
      delete qrSessions[sid];
      return { status: 'expired', message: '二维码已过期，请刷新重试' };
    }
    if (code === 0) {
      const map = Object.assign(
        {},
        cookiePairsFromSetCookie(headerValue(resp && resp.headers, 'set-cookie')),
        cookiePairsFromUrl(data.url)
      );
      const cookie = serializeLoginCookies(map);
      delete qrSessions[sid];
      if (!cookie || cookie.indexOf('SESSDATA=') === -1) {
        return { status: 'error', message: '登录成功但未取到 SESSDATA，请改用 Cookie 登录' };
      }
      await host.storage.secretSet('cookie', cookie);
      cookieCache = cookie;
      return { status: 'authenticated', accountChanged: true, message: '哔哩哔哩账号登录成功' };
    }
    return { status: 'waiting', message: data.message || '等待授权…' };
  },

  async checkHealth() {
    try {
      const nav = await fetchNav();
      const summary = buildAccountSummary(nav);
      if (summary.loggedIn) {
        return { outcome: 'success', message: '登录态正常', summary: summary };
      }
      const current = await getCookie();
      return {
        outcome: current ? 'failed' : 'unavailable',
        message: current ? '登录已失效，请重新扫码' : '尚未登录哔哩哔哩账号',
        summary: summary
      };
    } catch (_) {
      return {
        outcome: 'failed',
        message: '网络异常，未能校验登录态',
        summary: buildAccountSummary({ code: -1, data: {} })
      };
    }
  },

  async logout() {
    try {
      await host.storage.secretDelete('cookie');
    } catch (_) {}
    cookieCache = null;
    return { outcome: 'success', message: '已退出哔哩哔哩账号' };
  }
};

globalThis.sollinPlugin = {
  account: accountApi,

  async onActivate() {
    log('info', '哔哩哔哩音乐插件已加载');
    try {
      await getWbiKeys(true);
    } catch (error) {
      log('warn', '预热 Wbi 密钥失败：' + String((error && error.message) || error));
    }
    return { ok: true };
  },

  async onSettingsChanged() {
    cookieCache = null;
    try {
      host.storage.kvDelete(KV_WBI);
    } catch (_) {}
  },

  async testConnection() {
    try {
      const list = await fetchRanking();
      return { ok: true, message: '接口正常，音乐区榜单返回 ' + list.length + ' 条' };
    } catch (error) {
      return { ok: false, message: '连接失败：' + String((error && error.message) || error) };
    }
  },

  async getHotSearch() {
    try {
      const data = await apiGet('/x/web-interface/search/square', { limit: 20 }, { timeoutMs: 10000 });
      const list = (data && data.trending && data.trending.list) || [];
      const words = list.map(function (item, index) {
        return {
          keyword: String(item.keyword || item.show_name || '').trim(),
          subtitle: item.show_name && item.show_name !== item.keyword ? String(item.show_name) : null,
          badge: index < 3 ? '热' : null,
          score: Number(item.heat_score) || null
        };
      }).filter(function (w) { return w.keyword; });
      return { words: words };
    } catch (error) {
      log('warn', '热搜加载失败：' + String((error && error.message) || error));
      return { words: [] };
    }
  },

  async getSearchTips(args) {
    const q = String((args && args.query) || '').trim().toLowerCase();
    if (!q) return { tips: [] };
    try {
      const hot = await globalThis.sollinPlugin.getHotSearch();
      const tips = (hot.words || [])
        .map(function (w) { return w.keyword; })
        .filter(function (word) { return word.toLowerCase().indexOf(q) !== -1; })
        .slice(0, 8);
      return { tips: tips };
    } catch (_) {
      return { tips: [] };
    }
  },

  async getHomeSections() {
    const results = await Promise.all([
      fetchRanking().catch(function (error) {
        log('warn', '首页榜单加载失败：' + String((error && error.message) || error));
        return [];
      }),
      fetchLatest(1).catch(function () {
        return { list: [] };
      }),
      fetchFavFolders().catch(function () {
        return [];
      }),
      fetchCollectedFavFolders().catch(function () {
        return [];
      })
    ]);
    homeRank = results[0] || [];
    homeLatest = (results[1] && results[1].list) || [];
    const homeFavMine = results[2] || [];
    const homeFavCollected = results[3] || [];

    const blocks = [
      {
        id: 'bili.home.hero',
        type: 'hero_banner',
        title: '哔哩哔哩 · 音乐区',
        subtitle: '音乐区排行榜 · 最新投稿 · 收藏夹与订阅，点开即听',
        actions: [
          { id: 'playHeroRank', label: '播放音乐区榜单', isPrimary: true, payload: { index: 0 } },
          { id: 'playHeroLatest', label: '听听最新投稿', payload: { index: 0 } }
        ]
      },
      {
        id: 'bili.home.quick',
        type: 'chips_bar',
        chips: [
          { id: 'bili_q_rank', label: '排行榜', selected: false, actionId: 'playHeroRank', payload: { index: 0 } },
          { id: 'bili_q_latest', label: '最新投稿', selected: false, actionId: 'playHeroLatest', payload: { index: 0 } },
          { id: 'bili_q_fav', label: 'B站收藏夹', selected: false, actionId: 'libSelect', payload: { id: 'lib_fav', label: 'B站收藏夹', mode: 'fav', keyword: '' } },
          { id: 'bili_q_saved', label: '订阅', selected: false, actionId: 'libSelect', payload: { id: 'lib_saved', label: '订阅', mode: 'saved', keyword: '' } }
        ]
      }
    ];

    if (homeRank.length) {
      blocks.push({
        id: 'bili.home.rank',
        type: 'media_list',
        title: '音乐区排行榜',
        items: homeRank.slice(0, 10).map(function (track, index) {
          return {
            id: track.id,
            title: track.title,
            subtitle: track.artist,
            coverUrl: track.coverUrl,
            actionId: openDetailOnClick() ? 'openTrackPage' : 'playRankingTrack',
            payload: { index: index, track: track, mode: 'rank', page: 1, playOnOpen: true },
            track: track,
          actions: trackContextActions(track),
          contextActions: trackContextActions(track),
            presentation: { coverShape: 'square', badges: [{ text: 'TOP ' + (index + 1) }] }
          };
        })
      });
    }

    if (homeLatest.length) {
      blocks.push({
        id: 'bili.home.latest',
        type: 'media_list',
        title: '最新投稿',
        items: homeLatest.slice(0, 10).map(function (track, index) {
          return {
            id: track.id,
            title: track.title,
            subtitle: track.artist,
            coverUrl: track.coverUrl,
            actionId: openDetailOnClick() ? 'openTrackPage' : 'playLatestTrack',
            payload: { index: index, track: track, mode: 'new', page: 1, playOnOpen: true },
            track: track,
          actions: trackContextActions(track),
          contextActions: trackContextActions(track),
            presentation: { coverShape: 'square', badges: [{ text: 'NEW' }] }
          };
        })
      });
    }

    blocks.push(homeFolderShelf('bili.home.fav', 'B站收藏夹', homeFavMine, 'fav'));
    blocks.push(homeFolderShelf('bili.home.collected', '订阅', homeFavCollected, 'saved'));

    return blocks;
  },

  async getLibraryPage(args) {
    const path = args && args.path ? String(args.path) : '';
    if (path && path !== '/') {
      if (path === '/comments') {
        const st = readCommentState();
        return buildLibraryPage('comments', '', st.page);
      }
      if (path === '/fav') return buildMyFoldersPage();
      if (path === '/softfav') return buildPartFavsPage('fav');
      if (path === '/saved') return buildSavedPlaylistsPage();
      if (path.indexOf('/fav/') === 0) {
        return buildFavItemsPage(path.slice(5), 1, { origin: 'fav' });
      }
      if (path.indexOf('/saved/') === 0) {
        return buildFavItemsPage(path.slice(7), 1, { origin: 'saved' });
      }
    }
    const filter = args && args.filterChipId ? String(args.filterChipId) : '';
    if (filter) {
      if (filter === 'lib_fav' || filter === 'fav' || filter === 'mine') return buildMyFoldersPage();
      if (filter === 'lib_saved' || filter === 'saved' || filter === 'collected') return buildSavedPlaylistsPage();
      if (filter === 'lib_part_favs') return buildPartFavsPage('fav');
      const chip = resolveChip(filter);
      if (chip) return buildLibraryPage(chip.mode, chip.keyword, 1);
      if (CHIP_ALIASES[filter]) return buildLibraryPage(CHIP_ALIASES[filter], '', 1);
    }
    const rootMode = libState.mode === 'comments' ? 'fav' : libState.mode;
    return buildLibraryPage(rootMode, libState.keyword, libState.page);
  },

  async getLyrics(args) {
    const track = args && args.track;
    if (!isBiliTrack(track)) return null;
    try {
      const lrc = await fetchSubtitleLrc(track);
      if (!lrc) return null;
      return { lyric: lrc, tlyric: null };
    } catch (error) {
      log('warn', '字幕歌词失败：' + String((error && error.message) || error));
      return null;
    }
  },

  async getTrackActions(args) {
    let raw = (args && (args.track || args.item)) || args;
    if (typeof raw === 'string') raw = { id: raw, sourceId: SOURCE };
    if (raw && !raw.id && raw.index != null) {
      const idx = Number(raw.index);
      if (raw.track) raw = raw.track;
      else if (homeRank[idx]) raw = homeRank[idx];
      else if (homeLatest[idx]) raw = homeLatest[idx];
      else if (libTracks[idx]) raw = libTracks[idx];
    }
    const track = hydrateTrackExtra(raw);
    if (!isBiliTrack(track)) return [];
    const extra = track.pluginExtra || {};
    const detailPayload = { track: track, playOnOpen: true };
    if (extra.favMediaId) {
      detailPayload.mode = 'fav';
      detailPayload.keyword = String(extra.favMediaId);
      detailPayload.page = Number(extra.favPage) || 1;
      detailPayload.index = Number(extra.favIndex) || 0;
      detailPayload.backAction = 'openFavFolder';
      detailPayload.backPayload = {
        mediaId: String(extra.favMediaId),
        page: Number(extra.favPage) || 1,
        sort: extra.favSort || 'default',
        origin: extra.favOrigin || 'fav'
      };
    }
    return [{
      actionId: 'openTrackPage',
      title: '查看详情',
      subtitle: '打开这个 B 站视频的详情页',
      order: 20,
      payload: detailPayload
    }];
  },

  async getTrackContextActions(args) {
    let raw = (args && (args.track || args.item)) || args;
    if (typeof raw === 'string') raw = { id: raw, sourceId: SOURCE };
    if (raw && !raw.id && (args && (args.trackId || args.bvid))) {
      raw = { id: SOURCE + ':' + (args.bvid || args.trackId), sourceId: SOURCE, pluginExtra: { bvid: args.bvid || String(args.trackId).replace(/^bili:/, '') } };
    }
    if (raw && !raw.id && raw.index != null) {
      const idx = Number(raw.index);
      if (raw.track) raw = raw.track;
      else if (raw.mediaId && libTracks[idx]) raw = libTracks[idx];
      else if (homeRank[idx]) raw = homeRank[idx];
      else if (homeLatest[idx]) raw = homeLatest[idx];
      else if (libTracks[idx]) raw = libTracks[idx];
    }
    const track = hydrateTrackExtra(raw);
    if (!isBiliTrack(track)) return [];
    return trackContextActions(track);
  },

  async onToggleFavorite(args) {
    const track = args && args.track;
    const isFavorite = Boolean(args && args.isFavorite);
    if (!isBiliTrack(track)) return null;
    const extra = track.pluginExtra || {};
    let aid = extra.aid ? String(extra.aid) : '';
    if (!aid) {
      try {
        const detail = await fetchVideoDetail(track);
        aid = detail && detail.aid != null ? String(detail.aid) : '';
      } catch (_) {}
    }
    if (!aid) return { ok: false };
    const csrf = await csrfToken();
    if (!csrf) return { ok: false, message: '请先登录 B 站账号' };
    const folderId = await getDefaultFavId();
    if (!folderId) return { ok: false, message: '没有找到默认收藏夹' };
    try {
      await apiPostForm('/x/v3/fav/resource/deal', {
        rid: aid,
        type: 2,
        add_media_ids: isFavorite ? folderId : '',
        del_media_ids: isFavorite ? '' : folderId,
        csrf: csrf
      }, { timeoutMs: 15000 });
      return { ok: true };
    } catch (error) {
      log('warn', '收藏失败：' + String((error && error.message) || error));
      return { ok: false, message: String((error && error.message) || error) };
    }
  },

  async getPlaylists() {
    const folders = [];
    try { folders.push.apply(folders, await fetchFavFolders()); } catch (_) {}
    try {
      const collectedAll = await fetchCollectedFavFolders();
      folders.push.apply(folders, collectedAll.filter(function (f) { return f.kind !== 'season'; }));
    } catch (_) {}
    const seen = {};
    const out = [];
    for (let i = 0; i < folders.length; i++) {
      const f = folders[i];
      if (seen[f.id]) continue;
      seen[f.id] = true;
      out.push({
        id: SOURCE + ':fav:' + f.id,
        playlistId: SOURCE + ':fav:' + f.id,
        sourceId: SOURCE,
        remoteSource: SOURCE,
        remotePlaylistId: String(f.id),
        title: f.title,
        name: f.title,
        cover: f.cover || null,
        coverUrl: f.cover || null,
        creatorName: f.ownerName || '',
        author: f.ownerName || '',
        playCount: Number(f.playCount) || 0,
        trackCount: f.mediaCount,
        // 只给一个数量字段，避免宿主显示成「61 首 · 61 首」。
        songCount: null,
        description: f.collected && f.ownerName ? '收藏自 ' + f.ownerName : '',
        isFavorite: true,
        ownerName: f.ownerName || '',
        displayStyle: 'immersive',
        collectionDisplayStyle: 'immersive',
        tracks: []
      });
    }
    return out;
  },

  async getPlaylistTracks(args) {
    const raw = String((args && (args.playlistId || args.id)) || '');
    const mediaId = raw.indexOf(SOURCE + ':fav:') === 0 ? raw.slice((SOURCE + ':fav:').length) : raw;
    if (!mediaId) return { tracks: [], hasMore: false };
    const all = [];
    const seen = {};
    let total = 0;
    let hasMore = false;
    const limit = Math.max(1, Math.min(60, Number(args && args.limit) || 60));
    for (let p = 1; p <= 3; p++) {
      const page = await fetchFavItems(mediaId, p);
      total = page.total || total;
      hasMore = page.hasMore;
      for (let i = 0; i < page.list.length; i++) {
        if (seen[page.list[i].id]) continue;
        seen[page.list[i].id] = true;
        all.push(page.list[i]);
        if (all.length >= limit) break;
      }
      if (all.length >= limit || !page.hasMore) break;
    }
    return { tracks: all, total: total, hasMore: hasMore && all.length < limit };
  },

  async getComments(args) {
    const track = hydrateTrackExtra(args && args.track);
    if (!isBiliTrack(track)) return null;
    const result = await fetchCommentPage(track, (args && args.page) || 1);
    result.comments = result.items;
    return result;
  },

  async search(args) {
    const query = String((args && args.query) || '').trim();
    const type = String((args && args.type) || 'song').toLowerCase();
    const page = Math.max(1, Number((args && args.page) || 1));
    const limit = Math.max(1, Math.min(50, Number((args && args.limit) || PAGE_SIZE)));
    if (type === 'playlist' || type === 'songlist' || type === 'sheet') {
      try {
        const folders = [];
        try { folders.push.apply(folders, await fetchFavFolders()); } catch (_) {}
        try {
      const collectedAll = await fetchCollectedFavFolders();
      folders.push.apply(folders, collectedAll.filter(function (f) { return f.kind !== 'season'; }));
    } catch (_) {}
        const seen = {};
        const kw = query.toLowerCase();
        const playlists = folders
          .filter(function (f) {
            if (!f.id || seen[f.id]) return false;
            seen[f.id] = true;
            return !kw || f.title.toLowerCase().indexOf(kw) !== -1;
          })
          .map(function (f) {
            const owner = f.collected && f.ownerName ? f.ownerName + ' · ' : '';
            return {
              id: SOURCE + ':fav:' + f.id,
              sourceId: SOURCE,
              name: f.title,
              title: f.title,
              author: owner || 'B站收藏夹',
              coverUrl: f.cover || null,
              trackCount: f.mediaCount || null,
              description: owner + (f.intro || (f.mediaCount + ' 首')),
              actionId: 'openFavFolder',
              actionPayload: { mediaId: f.id, title: f.title, cover: f.cover, count: f.mediaCount, owner: f.ownerName, collected: Boolean(f.collected) },
              payload: { mediaId: f.id, title: f.title, cover: f.cover, count: f.mediaCount, owner: f.ownerName, collected: Boolean(f.collected) }
            };
          });
        return { playlists: playlists, tracks: [], total: playlists.length, hasMore: false };
      } catch (error) {
        log('warn', '歌单搜索失败：' + String((error && error.message) || error));
        return { playlists: [], tracks: [], total: 0, hasMore: false };
      }
    }
    if (!query) return { tracks: [], total: 0, hasMore: false };
    if (type !== 'song' && type !== 'mv') {
      return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
    }

    try {
      const result = await searchVideos(query, page, limit, searchOrder());
      if (type === 'mv') {
        const mvs = result.list.map(function (track) {
          return {
            id: track.id,
            sourceId: SOURCE,
            title: track.title,
            artist: track.artist,
            coverUrl: track.coverUrl,
            durationMs: track.durationMs,
            videoId: track.pluginExtra.bvid,
            actionId: 'resolveMv',
            actionPayload: {
              bvid: track.pluginExtra.bvid,
              cid: track.pluginExtra.cid,
              title: track.title,
              artist: track.artist,
              coverUrl: track.coverUrl
            }
          };
        });
        return { mvs: mvs, tracks: [], total: result.total, hasMore: result.hasMore };
      }
      return { tracks: result.list, total: result.total, hasMore: result.hasMore };
    } catch (error) {
      log('error', '搜索失败：' + String((error && error.message) || error));
      throw error;
    }
  },

  async getSupportedQualities() {
    return {
      activeScriptName: '哔哩哔哩直解',
      platformPreferences: { bili: '192k' },
      bySource: {
        bili: [
          { id: 'dolby', label: '杜比全景声', description: 'B站最高规格（ec-3 环绕）；本插件无解码器，选中后实际按 192K 播放，想要原声请把 ID 交给外部音源' },
          { id: 'hires', label: 'Hi-Res 无损', description: 'FLAC 无损，需大会员且稿件提供' },
          { id: '192k', label: '192K 高品质', description: '有损最高档，兼容性最好' },
          { id: '132k', label: '132K 标准', description: '标准音质，体积与听感均衡' },
          { id: '64k', label: '64K 省流', description: '省流音质，适合弱网' }
        ]
      }
    };
  },

  async resolveStream(args) {
    const track = hydrateTrackExtra((args && args.track) || null);
    if (!track) return null;
    // 与 A 版 1.2.6 对齐：delegateOnly 只豁免整稿；显式分P（本P收藏/分P队列）仍内置解析，
    // 否则分P的 cid 会丢失，外部音源按整稿解析会播错集。
    if (settingBool('delegateOnly', false) && !isExplicitPart(track)) {
      log('info', '已开启仅输出 ID，跳过内置解析');
      return null;
    }

    const quality = String((args && args.quality) || '192k');
    try {
      const descriptor = await playUrl(track, quality);
      if (!descriptor) {
        log('warn', '未取到音频流：' + (track.id || ''));
      }
      return withDownloadFields(descriptor);
    } catch (error) {
      log('warn', '取流失败：' + String((error && error.message) || error));
      return null;
    }
  },

  async invokeAction(args) {
    const actionId = args && args.actionId;
    const payload = (args && args.payload) || {};

    // 1.2.6 回填：多P「查看分P/选集」+ 从所选集连续播放 + 整张连播
    if (actionId === 'openBiliParts' || actionId === 'playBiliPart') {
      return multipartActionResult(payload, actionId === 'playBiliPart');
    }

    if (actionId === 'playBiliAll') {
      const track = hydrateTrackExtra(payload.track);
      if (!track || !isBiliTrack(track)) return { toast: '缺少目标视频，请重新打开该列表' };
      const pagesCount = Number(track.pluginExtra && track.pluginExtra.pagesCount) || 0;
      // 列表接口不返回 pages 字段：pagesCount 未知且视频超过 10 分钟
      // （疑似未展开的多P合集）时，现场查一次详情判断是否多P；已是具体分集则不再展开。
      const shouldProbe = pagesCount > 1 ||
        (!isExplicitPart(track) && Number(track.durationMs) > 600000);
      let queue = null;
      if (shouldProbe) {
        try {
          const detail = await fetchVideoDetail(track);
          const pages = detail && detail.pages;
          if (Array.isArray(pages) && pages.length > 1) {
            const built = buildMultipartQueue(track, detail, pages);
            if (built.tracks) queue = { playTracks: built.tracks, startIndex: 0 };
          }
        } catch (error) {
          log('warn', '分P详情获取失败，回退单行播放：' + String(error && error.message));
        }
      }
      if (queue) return queue;
      return biliAllFallback(track, payload);
    }

    if (actionId === 'toggleCommentReplies') {
      const rpid = String(payload.rpid || '');
      const track = payload.track || null;
      const pn = Number(payload.page || 1) || 1;
      const mode = payload.sort === 'latest' ? 'latest' : payload.sort === 'all' ? 'all' : 'hot';
      if (!rpid) return { toast: '缺少评论 ID' };
      if (expandedReplies.has(rpid)) {
        expandedReplies.delete(rpid);
      } else {
        const list = await fetchAllCommentReplies(payload.aid || '', rpid);
        if (!list.length) return { toast: '没取到回复，可能已删除' };
        expandedReplies.set(rpid, list);
      }
      if (payload.fromDetail) {
        if (!track) return { toast: '没拿到视频信息' };
        return { page: await buildTrackPage(track, payload.context || {}), replacePage: true, keepScroll: true };
      }
      return { page: await buildCommentsPage(track, pn, mode), replacePage: true, keepScroll: true };
    }

    if (actionId === 'openFavFolders') {
      const backPage = payload.origin === 'saved'
        ? await buildSavedPlaylistsPage()
        : await buildMyFoldersPage();
      return { page: backPage };
    }

    if (actionId === 'openMyFolders') {
      if (payload.current) return { toast: '已经在B站收藏夹' };
      return { page: await buildMyFoldersPage() };
    }

    if (actionId === 'playSeasonAll') {
      const seasonId = String(payload.seasonId || '');
      if (!seasonId) return { toast: '缺少合集 ID' };
      try {
        const all = await fetchAllSeasonArchives(payload.mid || '0', seasonId);
        if (!all.list.length) return { toast: '合集里没有可播放的视频' };
        return { toast: '合集 ' + all.list.length + ' 个 · 从第 1 个开始', playTracks: all.list, startIndex: 0 };
      } catch (error) {
        return { toast: '合集取数失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'openSeasonPage') {
      const seasonId = String(payload.seasonId || '');
      if (!seasonId) return { toast: '缺少合集 ID' };
      return { page: await buildSeasonPage(seasonId, payload.mid || payload.upperMid || '0', payload.page || 1) };
    }

    if (actionId === 'openSavedPlaylists') {
      return { page: await buildSavedPlaylistsPage() };
    }

    if (actionId === 'openFavFolder') {
      const pageNo = Number(payload.page || 1);
      const page = await buildFavItemsPage(payload.mediaId || payload.id, pageNo, payload);
      return { page: page };
    }

    if (actionId === 'resolveMv') {
      const mvInfo = mvPayloadOf(payload);
      if (!mvInfo.bvid) return { toast: '缺少 BV 号，无法解析视频' };
      const track = {
        title: mvInfo.title,
        artist: mvInfo.artist,
        coverUrl: mvInfo.coverUrl,
        pluginExtra: { bvid: mvInfo.bvid, cid: mvInfo.cid, aid: mvInfo.aid }
      };
      try {
        const mvStream = await resolveMvStream(track, mvInfo.resolution);
        if (!mvStream) return { toast: 'B站没有返回可播放的视频流' };
        return { mvStream: mvStream };
      } catch (error) {
        log('error', 'MV 解析失败：' + String((error && error.message) || error));
        return { toast: '视频解析失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'openInlineVideo' || actionId === 'openMvSheet') {
      const mvInfo = mvPayloadOf(payload);
      if (!mvInfo.bvid) return { toast: '缺少 BV 号，无法播放视频' };
      const innerPayload = (payload && payload.item && payload.item.payload) || (payload && payload.payload) || {};
      const payloadTrack = innerPayload.track || (payload && payload.track) || (payload && payload.item && payload.item.track);
      const track = payloadTrack || {
        title: mvInfo.title,
        artist: mvInfo.artist,
        coverUrl: mvInfo.coverUrl,
        pluginExtra: { bvid: mvInfo.bvid, cid: mvInfo.cid, aid: mvInfo.aid }
      };
      const context = innerPayload.context || (payload && payload.context) || (payload && payload.item && payload.item.context) || {};
      try {
        const mvStream = await resolveMvStream(track, mvInfo.resolution);
        if (!mvStream) return { toast: 'B站没有返回可播放的视频流' };
        // B站 playurl 返回的 HTTPS MP4 直链不依赖 Referer 也能播放。
        // 不再走 loopback 代理：代理地址是 http://127.0.0.1，转成 https 会直接失效。
        const playUrl = playableVideoUrl(mvStream.url);
        if (!playUrl) return { toast: '视频地址不是 HTTPS，无法播放' };
        if (actionId === 'openInlineVideo') {
          const page = await buildTrackPage(track, context, { inlineVideoUrl: playUrl });
          return { page: page };
        }
        const sheet = mvVideoSheet(Object.assign({}, mvStream, { url: playUrl }), mvInfo);
        if (!sheet) return { toast: '视频地址不是 HTTPS，无法播放' };
        return { sheet: sheet };
      } catch (error) {
        log('error', '视频解析失败：' + String((error && error.message) || error));
        return { toast: '视频解析失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'playFavFolder') {
      const mediaId = String(payload.mediaId || payload.id || '');
      if (!mediaId) return { toast: '缺少收藏夹 ID' };
      const entry = await loadAllFavTracks(mediaId);
      const all = entry.list || [];
      if (!all.length) return { toast: '这个歌单里没有可播放的歌曲' };
      return { playTracks: all, startIndex: 0 };
    }

    if (actionId === 'shuffleFavFolder') {
      const mediaId = String(payload.mediaId || payload.id || '');
      if (!mediaId) return { toast: '缺少收藏夹 ID' };
      let all = [];
      try {
        const entry = await loadAllFavTracks(mediaId);
        all = (entry.list || []).slice();
      } catch (_) {}
      if (!all.length) return { toast: '收藏夹里还没有歌' };
      for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = all[i]; all[i] = all[j]; all[j] = tmp;
      }
      return { playTracks: all, startIndex: 0 };
    }

    if (actionId === 'playFavTrack') {
      const inner = payload.payload || payload;
      if (inner.playOnOpen && openDetailOnClick()) {
        const target = inner.track;
        if (!target) return { toast: '这首歌暂时打不开' };
        if (!beginTrackPageOpen()) return { toast: '详情页正在打开，稍等一下' };
        try {
          try {
            if (host.player && host.player.playTracks) await host.player.playTracks([target], { startIndex: 0 });
          } catch (_) {}
          return {
            page: await buildTrackPage(target, {
              mode: 'fav',
              keyword: String(inner.mediaId || ''),
              page: Number(inner.page) || 1,
              index: Number(inner.index) || 0,
              backAction: 'openFavFolder',
              backPayload: { mediaId: inner.mediaId, page: Number(inner.page) || 1, sort: inner.sort || 'default', origin: inner.origin || 'fav' }
            })
          };
        } finally {
          endTrackPageOpen();
        }
      }
      const mediaId = String(payload.mediaId || payload.id || '');
      const want = payload.track && payload.track.id ? String(payload.track.id) : '';
      const pageNum = Math.max(1, Number(payload.page) || 1);
      const sortMode = String(payload.sort || 'default');
      // 直接播放优先用当前页面已经拿到的列表，不再为了一次点击重新拉整个收藏夹。
      let list = (favPageTracksCache[mediaId + '|' + pageNum + '|' + sortMode] || []).slice();
      const fullCache = favDetailCache[mediaId];
      if ((!list.length) && fullCache && Date.now() - Number(fullCache.ts || 0) < 120000 && fullCache.list && fullCache.list.length) {
        list = fullCache.list.slice();
      }
      if (list.length) {
        let index = want ? list.findIndex(function (t) { return t.id === want; }) : -1;
        if (index < 0) index = Math.max(0, Number(payload.index) || 0);
        const pos = Math.min(Math.max(0, index), list.length - 1);
        return {
          toast: '收藏夹 ' + list.length + ' 首 · 从第 ' + (pos + 1) + ' 首开始',
          playTracks: list,
          startIndex: pos
        };
      }
      // 缓存没了也不阻塞：先播当前这一首。
      if (payload.track && payload.track.id) return { playTracks: [payload.track], startIndex: 0 };
      return { toast: '没有取到歌曲' };
    }


    if (actionId === 'openCurrentComments') {
      let currentTrack = null;
      try {
        const state = await host.player.getState();
        currentTrack = state && state.track;
      } catch (_) {}
      if (!currentTrack || String(currentTrack.sourceId || '') !== SOURCE) currentTrack = pendingCommentTrack;
      if (!currentTrack || String(currentTrack.sourceId || '') !== SOURCE) {
        return { toast: '先在 B 站音乐里播一首歌，再点评论' };
      }
      return { page: await buildCommentsPage(currentTrack, 1, 'hot') };
    }
    if (actionId === 'playVideoMv') {
      const inner = (payload && (payload.payload || payload)) || {};
      let tr = inner.track || payload.track || pendingCommentTrack;
      if (!tr) {
        try {
          const state = await host.player.getState();
          tr = state && state.track;
        } catch (_) {}
      }
      if (!tr) return { toast: '没拿到视频信息' };
      try {
        const mvStream = await resolveMvStream(tr, inner.resolution || payload.resolution);
        if (!mvStream) return { toast: '这条稿件的视频流取不到' };
        return { mvStream: mvStream };
      } catch (error) {
        return { toast: '视频解析失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'biliTrackComments') {
      const inner = payload.payload || payload;
      const targetTrack = inner.track || null;
      if (!targetTrack) return { toast: '没拿到视频信息' };
      return {
        page: await buildTrackPage(targetTrack, inner.context || {}),
        replacePage: true,
        keepScroll: true
      };
    }

    if (actionId === 'openBiliComments' || actionId === 'biliComments' || actionId === 'refreshComments' || actionId === 'biliCommentsPage') {
      let track = payload.track || payload.biliTrack || pendingCommentTrack;
      if (!track) {
        try {
          const state = await host.player.getState();
          track = state && state.track;
        } catch (_) {}
      }
      if (!track) return { toast: '当前没有正在播放的歌曲' };
      if (actionId === 'refreshComments') {
        const refreshAid = String((track.pluginExtra && track.pluginExtra.aid) || '');
        if (refreshAid) clearCommentCache(refreshAid);
      }
      const page = await buildCommentsPage(track, payload.page || 1, payload.sort);
      if (actionId === 'refreshComments' || actionId === 'biliCommentsPage') {
        return { page: page, replacePage: true };
      }
      return { page: page };
    }

    if (actionId === 'toggleIntro') {
      const inner = (payload && (payload.payload || payload)) || {};
      let tr = inner.track || payload.track || pendingCommentTrack;
      if (!tr) {
        try {
          const state = await host.player.getState();
          tr = state && state.track;
        } catch (_) {}
      }
      if (!tr) return { toast: '没拿到视频信息' };
      const aidKey = String((tr.aid || tr.id) || '');
      const next = !introOpen(aidKey);
      setIntroOpen(aidKey, next);
      const page = await buildTrackPage(tr, inner.context || {});
      // 宿主没有局部更新接口，只能整页替换；带上 keepScroll 让宿主尽量留在原位
      return { toast: next ? '已展开简介' : '已收起简介', page: page, replacePage: true, keepScroll: true };
    }

    if (actionId === 'commentNoop') {
      return { toast: '' };
    }

    if (actionId === 'backToLibrary') {
      // 宿主不执行 back / {back:true}，直接重建曲库当前栏目当返回
      const state = libState || { mode: 'fav', keyword: '', page: 1 };
      try {
        const page = await buildLibraryPage(state.mode || 'fav', state.keyword || '', state.page || 1);
        return { page: page, replacePage: true };
      } catch (error) {
        return { toast: '返回失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'backToTrack') {
      const target = lastTrack();
      if (!target) return { toast: '没有可返回的页面' };
      try {
        const page = await buildTrackPage(target, {});
        return { page: page, replacePage: true };
      } catch (error) {
        return { toast: '返回失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'backFromComments') {
      return { back: true };
    }

    if (actionId === 'toggleCommentLike' || actionId === 'likeComment' || actionId === 'unlikeComment') {
      const inner = payload.payload || payload;
      const forced = actionId === 'likeComment' ? true : actionId === 'unlikeComment' ? false : null;
      return toggleCommentLike(inner, forced);
    }

    if (actionId === 'openAccountPanel') {
      return { openAccountPanel: true };
    }

    if (actionId === 'biliLogin') {
      return startLoginFlow(payload.method || 'qr');
    }

    if (actionId === 'biliCookieLogin') {
      return startLoginFlow('cookie');
    }

    if (actionId === 'biliWebLogin') {
      return startLoginFlow('web');
    }

    if (actionId === 'completeCookieLogin' || actionId === 'completeWebLogin') {
      const raw = String(payload.cookie || '');
      const result = await verifyLoginCookie(raw, payload.cookies || null);
      if (!result.ok) return { toast: result.message || 'Cookie 无效' };
      return {
        toast: '已登录：' + (result.nickname || '哔哩哔哩用户'),
        accountChanged: true,
        refreshView: true
      };
    }

    // 栏目点击交给宿主走「曲库内切换」通道（宿主会用 filterChipId 回调 getLibraryPage），
    // 这里只接自建的 libSelect，避免再新开一个带大封面和播放键的壳页面。
    if (actionId === 'libSelect') {
      // 编辑器/宿主的 payload 可能只有 id、只有 label，或者干脆没有，这里逐级兜底。
      const inner = payload.payload || payload;
      const chip = inner.mode
        ? { mode: inner.mode, keyword: inner.keyword || '' }
        : (resolveChip(inner.id) || resolveChip(inner.chipId) || resolveChip(inner.label) || resolveChip(inner.filterChipId) || null);
      if (!chip) {
        if (inner.mode === 'comments' || inner.label === '评论') {
          const st = readCommentState();
          return { page: await buildLibraryPage('comments', '', st.page), replacePage: true, pushReplace: true };
        }
        return { toast: '没找到这个栏目：' + String(inner.label || inner.id || '未知') };
      }
      const page = await buildLibraryPage(chip.mode, chip.keyword, inner.page || 1);
      return { page: page, replacePage: true, pushReplace: true };
    }

    if (actionId === 'libPage') {
      const page = await buildLibraryPage(payload.mode || libState.mode, payload.keyword || '', payload.page || 1);
      return { page: page, replacePage: true, pushReplace: true };
    }

    if (actionId === 'libRefresh') {
      const page = await buildLibraryPage(payload.mode || libState.mode, payload.keyword || '', payload.page || libState.page);
      return { page: page, replacePage: true, pushReplace: true, toast: '已刷新' };
    }

    if (actionId === 'likeVideo') {
      const inner = payload.payload || payload;
      const likeTrack = inner.track || null;
      if (!likeTrack) return { toast: '没找到这个稿件' };
      const extra = likeTrack.pluginExtra || {};
      let aid = extra.aid ? String(extra.aid) : '';
      if (!aid) {
        try {
          const detail = await fetchVideoDetail(likeTrack);
          aid = detail && detail.aid != null ? String(detail.aid) : '';
        } catch (_) {}
      }
      if (!aid) return { toast: '拿不到稿件号，点赞失败' };
      const csrf = await csrfToken();
      if (!csrf) return { toast: '请先登录 B 站账号' };
      let current = typeof inner.liked === 'boolean' ? inner.liked : videoLikedCache.get(String(aid));
      if (typeof current !== 'boolean') {
        const state = await fetchVideoLiked(aid);
        current = state === true;
      }
      const next = !current;
      try {
        await apiPostForm('/x/web-interface/archive/like', { aid: aid, like: next ? 1 : 2, csrf: csrf }, { timeoutMs: 15000 });
        videoLikedCache.set(String(aid), next);
        if (likeTrack.pluginExtra) likeTrack.pluginExtra.videoLiked = next;
        const page = await buildTrackPage(likeTrack, inner.context || {});
        return {
          toast: next ? '已点赞' : '已取消点赞',
          liked: next,
          page: page,
          replacePage: true,
          keepScroll: true
        };
      } catch (error) {
        const code = Number(error && error.biliCode) || 0;
        // 65004/65006：已经点过赞；65005：已经取消过赞。把本地状态对齐后重建页面。
        if (code === 65006) {
          // 页面拿不到旧点赞状态时，先尝试点赞会收到“重复点赞”；
          // 这里直接补一次取消，保证第一次点就能取消，而不是只弹提示。
          let cancelled = false;
          try {
            await apiPostForm('/x/web-interface/archive/like', { aid: aid, like: 2, csrf: csrf }, { timeoutMs: 15000 });
            cancelled = true;
          } catch (cancelError) {
            cancelled = Number(cancelError && cancelError.biliCode) === 65004;
          }
          const nextLiked = !cancelled;
          videoLikedCache.set(String(aid), nextLiked);
          if (likeTrack.pluginExtra) likeTrack.pluginExtra.videoLiked = nextLiked;
          const page = await buildTrackPage(likeTrack, inner.context || {});
          return {
            toast: cancelled ? '已取消点赞' : '已经点过赞了',
            liked: nextLiked,
            page: page,
            replacePage: true,
            keepScroll: true
          };
        }
        if (code === 65004) {
          videoLikedCache.set(String(aid), false);
          if (likeTrack.pluginExtra) likeTrack.pluginExtra.videoLiked = false;
          const page = await buildTrackPage(likeTrack, inner.context || {});
          return { toast: '已经取消点赞', liked: false, page: page, replacePage: true, keepScroll: true };
        }
        log('warn', '点赞失败：' + String((error && error.message) || error));
        return { toast: '点赞失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'openFavPicker') {
      const pickTrack = payload.track || null;
      if (!pickTrack) return { toast: '没找到这个稿件' };
      return { page: await buildFavPickerPage(pickTrack, payload.context || {}) };
    }

    if (actionId === 'favToFolder') {
      const pickTrack = payload.track || null;
      const folderId = String(payload.folderId || '');
      if (!pickTrack || !folderId) return { toast: '收藏夹信息缺失' };
      const extra = pickTrack.pluginExtra || {};
      let aid = extra.aid ? String(extra.aid) : '';
      if (!aid) {
        try {
          const detail = await fetchVideoDetail(pickTrack);
          aid = detail && detail.aid != null ? String(detail.aid) : '';
        } catch (_) {}
      }
      if (!aid) return { toast: '拿不到稿件号，收藏失败' };
      const csrf = await csrfToken();
      if (!csrf) return { toast: '请先登录 B 站账号' };
      const removing = Boolean(payload.inFolder);
      try {
        await apiPostForm('/x/v3/fav/resource/deal', {
          rid: aid,
          type: 2,
          add_media_ids: removing ? '' : folderId,
          del_media_ids: removing ? folderId : '',
          csrf: csrf
        }, { timeoutMs: 15000 });
        listMemo.delete('favored:' + aid);
        setFavFolderOverride(aid, folderId, !removing);
        return {
          toast: (removing ? '已从 ' : '已收藏到 ') + String(payload.folderName || 'B站收藏夹') + (removing ? ' 移除' : ''),
          page: await buildFavPickerPage(pickTrack, payload.context || {}),
          replacePage: true
        };
      } catch (error) {
        log('warn', '收藏到指定收藏夹失败：' + String((error && error.message) || error));
        return { toast: (removing ? '取消收藏失败：' : '收藏失败：') + String((error && error.message) || error) };
      }
    }

    if (actionId === 'unfavVideo') {
      const inner = payload.payload || payload;
      const unfavTrack = inner.track || null;
      if (!unfavTrack) return { toast: '没找到这个稿件' };
      const extra = unfavTrack.pluginExtra || {};
      let aid = extra.aid ? String(extra.aid) : '';
      if (!aid) {
        try {
          const detail = await fetchVideoDetail(unfavTrack);
          aid = detail && detail.aid != null ? String(detail.aid) : '';
        } catch (_) {}
      }
      if (!aid) return { toast: '拿不到稿件号，取消失败' };
      try {
        const favored = await apiGet('/x/v2/fav/video/favoured', { aid: aid, platform: 'web' }, { timeoutMs: 8000 });
        if (Array.isArray(favored) && !favored.length) return { toast: '这个视频本来就没有收藏' };
      } catch (_) {}
      const csrf = await csrfToken();
      if (!csrf) return { toast: '请先登录 B 站账号' };
      let ids = [];
      try {
        const folders = await fetchFavFolders();
        ids = folders.map(function (f) { return String(f.id); }).filter(Boolean);
      } catch (_) {}
      if (!ids.length) return { toast: '没有可操作的收藏夹' };
      // 从某个收藏夹列表进来时只移出这个收藏夹；详情页/长按没有 context 时才清所有收藏夹。
      const onlyFolder = payload.context && payload.context.mediaId ? String(payload.context.mediaId) : '';
      try {
        await apiPostForm('/x/v3/fav/resource/deal', {
          rid: aid,
          type: 2,
          add_media_ids: '',
          del_media_ids: onlyFolder || ids.join(','),
          csrf: csrf
        }, { timeoutMs: 15000 });
        listMemo.delete('favored:' + aid);
        setFavFolderOverride(aid, onlyFolder || null, false);
        if (payload.fromPicker) {
          return {
            toast: '已取消收藏',
            page: await buildFavPickerPage(unfavTrack, payload.context || {}),
            replacePage: true
          };
        }
        if (payload.context && payload.context.mediaId) {
          const favCtx = payload.context;
          return {
            toast: '已取消收藏',
            page: await buildFavItemsPage(favCtx.mediaId, favCtx.page, { sort: favCtx.sort, origin: favCtx.origin }),
            replacePage: true
          };
        }
        return { toast: '已取消收藏' };
      } catch (error) {
        log('warn', '取消收藏失败：' + String((error && error.message) || error));
        return { toast: '取消收藏失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'coinVideo') {
      const inner = payload.payload || payload;
      const coinTrack = inner.track || null;
      if (!coinTrack) return { toast: '没找到这个稿件' };
      const extra = coinTrack.pluginExtra || {};
      let aid = extra.aid ? String(extra.aid) : '';
      if (!aid) {
        try {
          const detail = await fetchVideoDetail(coinTrack);
          aid = detail && detail.aid != null ? String(detail.aid) : '';
        } catch (_) {}
      }
      if (!aid) return { toast: '拿不到稿件号，投币失败' };
      const csrf = await csrfToken();
      if (!csrf) return { toast: '请先登录 B 站账号' };
      const multiply = Number(inner.multiply) === 2 ? 2 : 1;
      try {
        await apiPostForm('/x/web-interface/coin/add', { aid: aid, multiply: multiply, csrf: csrf }, { timeoutMs: 15000 });
        return { toast: '已投 ' + multiply + ' 币' };
      } catch (error) {
        const code = Number(error && error.biliCode) || 0;
        if (code === 34005 || code === 34006) return { toast: '已经投过币了' };
        log('warn', '投币失败：' + String((error && error.message) || error));
        return { toast: '投币失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'togglePartFav' || actionId === 'toggleSoftFav') {
      const partTrack = payload.track || null;
      if (!partTrack) return { toast: '缺少当前视频' };
      const kind = payload.kind === 'video' ? 'video' : 'part';
      const page = Number((partTrack.pluginExtra && partTrack.pluginExtra.page) || 1) || 1;
      const rec = partFavRecordFrom(partTrack, page, kind);
      if (!rec || !rec.cid) return { toast: '还没取到这一P的地址，稍后再试' };
      const list = partFavList();
      const key = partFavKey(rec.bvid, rec.page, rec.kind);
      const idx = list.findIndex(function (x) { return partFavKey(x.bvid, x.page, x.kind || 'part') === key; });
      let added = false;
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        list.unshift(rec);
        added = true;
      }
      savePartFavList(list);
      const nextPage = payload.fromPicker
        ? await buildFavPickerPage(partTrack, payload.context || {})
        : await buildTrackPage(partTrack, payload.context || {});
      return {
        toast: added
          ? (kind === 'video' ? '已收藏' : '已收藏 P' + rec.page + ' 到收藏')
          : (kind === 'video' ? '已从收藏移除' : '已取消 P' + rec.page + ' 的收藏'),
        page: nextPage,
        replacePage: true
      };
    }

    if (actionId === 'openPartFavs') {
      return { page: await buildPartFavsPage(payload.origin) };
    }

    if (actionId === 'playPartFavs' || actionId === 'shufflePartFavs') {
      const recs = partFavList();
      if (!recs.length) return { toast: '收藏还是空的' };
      let list = await mapLimited(recs, 3, function (rec) { return hydrateSoftFavTrack(rec); });
      savePartFavList(recs);
      if (actionId === 'shufflePartFavs') {
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
        }
      }
      return {
        toast: (actionId === 'shufflePartFavs' ? '随机播放 ' : '播放全部 ') + list.length + ' 首',
        playTracks: list,
        startIndex: 0
      };
    }

    if (actionId === 'playSoftFav') {
      const recs = partFavList();
      if (!recs.length) return { toast: '收藏还是空的' };
      const list = await mapLimited(recs, 3, function (rec) { return hydrateSoftFavTrack(rec); });
      savePartFavList(recs);
      const index = Math.min(Math.max(0, Number(payload.index) || 0), list.length - 1);
      return { toast: '软件收藏 ' + list.length + ' 首 · 从第 ' + (index + 1) + ' 首开始', playTracks: list, startIndex: index };
    }

    if (actionId === 'removePartFav' || actionId === 'removeSoftFav') {
      const bvid = String(payload.bvid || '');
      const page = Number(payload.page) || 1;
      const kind = payload.kind === 'video' ? 'video' : 'part';
      const key = partFavKey(bvid, page, kind);
      const list = partFavList().filter(function (x) {
        return partFavKey(x.bvid, x.page, x.kind || 'part') !== key;
      });
      savePartFavList(list);
      return { toast: '已移出收藏', page: await buildPartFavsPage(payload.origin), replacePage: true };
    }

    if (actionId === 'selectVideoPart') {
      const partTrack = (payload && payload.track) || null;
      if (!partTrack) return { toast: '分P信息缺失' };
      hydrateTrackExtra(partTrack);
      const list = (partTrack.pluginExtra && partTrack.pluginExtra.pages) || [];
      const target = list.find(function (pg) { return pg.page === Number(payload.part); });
      if (!target || !target.cid) return { toast: '这一P没有可播放的地址' };
      partTrack.pluginExtra.cid = String(target.cid);
      partTrack.pluginExtra.page = Number(target.page) || 1;
      if (target.duration) partTrack.durationMs = target.duration * 1000;
      return {
        toast: '已切到 P' + target.page,
        page: await buildTrackPage(partTrack, (payload && payload.context) || {}),
        replacePage: true
      };
    }

    if (actionId === 'openTrackPage') {
      const targetTrack = (payload && payload.track) || null;
      if (!targetTrack) return { toast: '这首歌暂时打不开' };
      if (payload.playOnOpen) {
        if (!beginTrackPageOpen()) return { toast: '详情页正在打开，稍等一下' };
        try {
          try {
            if (host.player && host.player.playTracks) {
              // 从合集/收藏夹/列表打开详情时，必须把当前列表作为播放队列，
              // 不能只把当前这一首交给播放器，否则播完就会结束当前合集。
              const mode = String(payload.mode || '');
              const keyword = String(payload.keyword || '');
              const pageNo = Math.max(1, Number(payload.page) || 1);
              let queue = [targetTrack];
              let startIndex = 0;
              if (mode) {
                let contextTracks = libPageCache[libPageKey(mode, keyword, pageNo)];
                if ((!contextTracks || !contextTracks.length) && mode === 'season') {
                  const parts = keyword.split(':');
                  await buildSeasonPage(parts[0], parts[1] || '0', pageNo);
                  contextTracks = libPageCache[libPageKey('season', keyword, pageNo)];
                } else if ((!contextTracks || !contextTracks.length) && mode !== 'season') {
                  await buildLibraryPage(mode, keyword, pageNo);
                  contextTracks = libPageCache[libPageKey(mode, keyword, pageNo)];
                }
                if (contextTracks && contextTracks.length) {
                  const found = contextTracks.findIndex(function (item) {
                    return item && item.id === targetTrack.id;
                  });
                  if (found >= 0) {
                    queue = contextTracks.slice();
                    queue[found] = targetTrack;
                    startIndex = found;
                  }
                }
              }
              await host.player.playTracks(queue, { startIndex: startIndex });
            }
          } catch (error) {
            log('warn', '打开详情页时播放失败：' + String((error && error.message) || error));
          }
          return {
            page: await buildTrackPage(targetTrack, {
              mode: payload.mode,
              keyword: payload.keyword,
              page: payload.page,
              index: payload.index,
              backAction: payload.backAction,
              backPayload: payload.backPayload,
              commentPage: payload.commentPage,
              commentSort: payload.commentSort
            })
          };
        } finally {
          endTrackPageOpen();
        }
      }
      return {
        page: await buildTrackPage(targetTrack, {
          mode: payload.mode,
          keyword: payload.keyword,
          page: payload.page,
          index: payload.index,
          backAction: payload.backAction,
          backPayload: payload.backPayload,
          commentPage: payload.commentPage,
          commentSort: payload.commentSort
        })
      };
    }

    if (actionId === 'libPlayFrom') {
      // 从歌曲详情页播放：优先用列表缓存里的整张列表 + 当前序号；
      // 缓存没了就退回当前这一首，至少不会什么都不播。
      const inner = payload.payload || payload;
      const mode = inner.mode || '';
      const keyword = inner.keyword || '';
      const page = Number(inner.page) || 1;
      const cached = mode ? libPageCache[libPageKey(mode, keyword, page)] : null;
      let list = cached && cached.length ? cached : null;
      const track = inner.track;
      if (!list && mode === 'fav' && keyword) {
        try {
          const favEntry = await loadAllFavTracks(keyword);
          if (favEntry && favEntry.list && favEntry.list.length) list = favEntry.list;
        } catch (_) {}
      }
      if (!list && mode === 'partfav') {
        try {
          list = partFavList().map(partFavTrack);
        } catch (_) {}
      }
      if (!list && mode === 'season') {
        try {
          const parts = String(keyword).split(':');
          await buildSeasonPage(parts[0], parts[1] || '0', page);
          const fresh = libPageCache[libPageKey('season', keyword, page)];
          if (fresh && fresh.length) list = fresh;
        } catch (_) {}
      }
      if (!list && mode && mode !== 'season') {
        try {
          const rebuilt = await buildLibraryPage(mode, keyword, page);
          const fresh = libPageCache[libPageKey(mode, keyword, page)];
          if (fresh && fresh.length) list = fresh;
          void rebuilt;
        } catch (_) {}
      }
      if ((!list || !list.length) && track) list = [track];
      if (!list || !list.length) return { toast: '当前列表还没有曲目' };
      let index = Number(inner.index) || 0;
      if (track && track.id) {
        const found = list.findIndex(function (t) { return t.id === track.id; });
        if (found >= 0) {
          index = found;
          list = list.slice();
          list[found] = track;
        }
      }
      const pos = Math.min(Math.max(0, index), list.length - 1);
      return {
        toast: '队列 ' + list.length + ' 首 · 从第 ' + (pos + 1) + ' 首开始',
        playTracks: list,
        startIndex: pos
      };
    }

    if (actionId === 'libShuffle') {
      const cachedShuffle = libPageCache[libPageKey(payload.mode, payload.keyword, payload.page)];
      let pool = cachedShuffle && cachedShuffle.length ? cachedShuffle.slice() : (libTracks || []).slice();
      if (!pool.length) return { toast: '当前列表还没有曲目' };
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = pool[i];
        pool[i] = pool[j];
        pool[j] = t;
      }
      return { playTracks: pool, startIndex: 0, toast: '随机播放 ' + pool.length + ' 首' };
    }

    if (actionId === 'libPlay') {
      const cached = libPageCache[libPageKey(payload.mode, payload.keyword, payload.page)];
      let list = cached && cached.length ? cached : libTracks;
      if ((!list || !list.length) && payload.track) list = [payload.track];
      if (!list || !list.length) return { toast: '当前列表还没有曲目' };
      return {
        playTracks: list,
        startIndex: Math.min(Math.max(0, Number(payload.index) || 0), list.length - 1)
      };
    }

    if (actionId === 'playHeroRank') {
      if (!homeRank.length) homeRank = await fetchRanking();
      if (!homeRank.length) return { toast: '榜单暂时加载失败' };
      return {
        playTracks: homeRank,
        startIndex: Math.min(Math.max(0, Number(payload.index) || 0), homeRank.length - 1)
      };
    }

    if (actionId === 'playHeroLatest') {
      if (!homeLatest.length) homeLatest = (await fetchLatest(1)).list;
      if (!homeLatest.length) return { toast: '暂时没有最新投稿' };
      return {
        playTracks: homeLatest,
        startIndex: Math.min(Math.max(0, Number(payload.index) || 0), homeLatest.length - 1)
      };
    }

    if (actionId === 'playRankingTrack') {
      if (!homeRank.length) homeRank = await fetchRanking();
      if (!homeRank.length) return { toast: '榜单暂时加载失败' };
      return { playTracks: homeRank, startIndex: Math.min(Math.max(0, Number(payload.index) || 0), homeRank.length - 1) };
    }

    if (actionId === 'playLatestTrack') {
      if (!homeLatest.length) homeLatest = (await fetchLatest(1)).list;
      if (!homeLatest.length) return { toast: '暂时没有最新投稿' };
      return { playTracks: homeLatest, startIndex: Math.min(Math.max(0, Number(payload.index) || 0), homeLatest.length - 1) };
    }

    if (actionId === 'playSingle' || actionId === 'playSingleTrack') {
      if (payload.track) return { playTracks: [payload.track], startIndex: 0 };
      const bvid = cleanBvid(payload.bvid);
      if (!bvid) return null;
      const track = {
        id: SOURCE + ':' + bvid,
        sourceId: SOURCE,
        title: String(payload.title || bvid),
        artist: String(payload.artist || '哔哩哔哩'),
        pluginExtra: { bvid: bvid, cid: payload.cid ? String(payload.cid) : '' }
      };
      return { playTracks: [track], startIndex: 0 };
    }

    return null;
  }
};

// ---------------------------------------------------------------------------
// 页内返回条：宿主页面头部没有渲染 headerActions 里的返回按钮，这里在由
// invokeAction 返回的每个子页顶部插入一条「← 返回」chips_bar。
// 返回目标由本插件内的小型页面栈决定；栈空时调用 getLibraryPage() 回到主页。
// 不改动原有 actionId 与页面内容，只在 blocks 头部追加返回条。
// ---------------------------------------------------------------------------
;(function () {
  var plugin = globalThis.sollinPlugin;
  if (!plugin || typeof plugin.invokeAction !== 'function') return;
  var PREFIX = 'bili';
  var ROOT_PREFIXES = [];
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

// NAV-FLAT（B 站单页模式）：彻底消除宿主页面栈累积
// 背景：5.94 的通用版只补 replacePage:true + 去时间戳，真机验证发现宿主仍会按
//       不同 page.id 层层压栈。README 5.14 已实测的宿主规则是「同一页面 id 刷新不压栈」
//       （replacePage 并非所有宿主都执行），因此这里把 invokeAction 返回的所有页面
//       统一成同一个 page.id，让宿主始终当作当前页就地替换，不再新增层级。
// 插件自带的页内返回条（backToLibrary / backToTrack / libSelect 等）保持不变，
// 它们重建上一页时同样走单页 id，返回体验由插件自己维护。
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__navFlat) return;
  var SINGLE_PAGE_ID = 'bili_single_page';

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
      var page = stabilize(await rawLib.apply(p, arguments));
      if (page && typeof page === 'object') page.id = SINGLE_PAGE_ID;
      return page;
    };
  }
  if (typeof p.invokeAction === 'function') {
    var rawAct = p.invokeAction.bind(p);
    p.invokeAction = async function () {
      var res = await rawAct.apply(p, arguments);
      if (res && res.page) {
        stabilize(res.page);
        res.page.id = SINGLE_PAGE_ID;
        if (res.replacePage === undefined) res.replacePage = true;
      }
      return res;
    };
  }
  p.__navFlat = true;
})();
