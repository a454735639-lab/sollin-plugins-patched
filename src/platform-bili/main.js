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
  { id: 'lib_rank', label: '排行榜', mode: 'rank', keyword: '' },
  { id: 'lib_rcmd', label: '音乐推荐', mode: 'rcmd', keyword: '' },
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

let cookieCache = null;
let buvidCache = null;
let libState = { mode: 'rank', keyword: '', page: 1 };
let libTracks = [];
// SD-BILI-2.0: 音乐区推荐流（无限续播）当前展示批次号，nextRcmdBatch 时递增。
let fmDisplayPage = 1;
// SD-BILI-2.0: UP 主页/合集详情的内存页缓存（playCached 播放全部用）。
const biliCachedPages = {};
let homeRank = [];
let homeLatest = [];

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function log(level, message) {
  try {
    host.log(level, String(message), 'bili');
  } catch (_) {}
}

function stripHtml(value) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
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

async function setting(key, fallback) {
  try {
    // FIX-KV-AWAIT: kvGet 为异步 Promise，同步读取恒返回 Promise 对象导致设置永远失效。
    const value = await host.storage.kvGet(key);
    if (value === null || value === undefined || value === '') return fallback;
    return value;
  } catch (_) {
    return fallback;
  }
}

async function settingBool(key, fallback) {
  const value = await setting(key, null);
  if (value === null) return fallback;
  return String(value) === 'true' || String(value) === '1';
}

async function getBuvidCookie() {
  if (buvidCache) return buvidCache;
  try {
    // FIX-BUVID-AWAIT: kvGet 是异步 Promise，原同步读取让 saved 恒为 truthy（Promise 对象），
    // 污染 buvidCache 后永远跳过 finger/spi 指纹获取 → Cookie 缺 buvid3/buvid4 →
    // 搜索/推荐流极易触发 B 站 412 风控。这里必须 await。
    const saved = await host.storage.kvGet(KV_BUVID);
    if (saved && typeof saved === 'string' && saved.indexOf('buvid3=') !== -1) {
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
      buvidCache = 'buvid3=' + data.b_3 + (data.b_4 ? '; buvid4=' + data.b_4 : '');
      try {
        host.storage.kvSet(KV_BUVID, buvidCache);
      } catch (_) {}
    }
  } catch (error) {
    log('warn', '获取 buvid 指纹失败：' + String((error && error.message) || error));
  }
  return buvidCache || '';
}

async function cookieHeader() {
  const parts = [];
  const userCookie = await getCookie();
  if (userCookie) parts.push(userCookie);
  const buvid = await getBuvidCookie();
  if (buvid) parts.push(buvid);
  return parts.join('; ');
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

async function searchOrder() {
  const label = String(await setting('searchOrder', '综合排序'));
  if (label === '最多播放') return 'click';
  if (label === '最新发布') return 'pubdate';
  return 'totalrank';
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
  const resp = await host.net.request({
    url: url,
    method: opts.method || 'GET',
    headers: headers,
    timeoutMs: opts.timeoutMs || 15000
  });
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

async function fetchWbiKeys() {
  const body = await requestJson(API + '/x/web-interface/nav', { timeoutMs: 10000 });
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

async function getWbiKeys(force) {
  if (!force) {
    try {
      const raw = await host.storage.kvGet(KV_WBI);
      if (raw) {
        const cache = JSON.parse(raw);
        if (cache && cache.img && cache.sub && Date.now() - Number(cache.ts || 0) < 6 * 3600 * 1000) {
          return cache;
        }
      }
    } catch (_) {}
  }
  return fetchWbiKeys();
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
  // region/feed/rcmd 的作者字段是 author:{mid,name} 对象，常规接口是 owner:{...}；两者兼容。
  const ownerRaw = raw.owner && typeof raw.owner === 'object'
    ? raw.owner
    : raw.author && typeof raw.author === 'object'
      ? raw.author
      : { name: raw.author || raw.owner };
  const owner = ownerRaw || {};
  const bvid = String(raw.bvid || '');
  const aid = raw.aid != null ? String(raw.aid) : '';
  const cid = raw.cid != null ? String(raw.cid) : '';
  const title = stripHtml(raw.title) || '未命名视频';
  const artist = stripHtml(owner.name || '哔哩哔哩');
  const album = stripHtml(raw.tname || (raw.tid ? 'B站音乐' : '哔哩哔哩'));

  return {
    id: SOURCE + ':' + (bvid || aid),
    sourceId: SOURCE,
    title: title,
    artist: artist,
    album: album,
    durationMs: parseDurationMs(raw.duration),
    coverUrl: fixCover(raw.pic || raw.cover || raw.cover43),
    quality: '192k',
    pluginExtra: {
      bvid: bvid,
      aid: aid,
      cid: cid,
      page: 1,
      upMid: owner.mid != null ? String(owner.mid) : raw.mid != null ? String(raw.mid) : '',
      pagesCount: Number(raw.pages) || 1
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

async function fetchRanking(opts) {
  const data = await apiGet('/x/web-interface/ranking/v2', { rid: 3, type: 'all' }, Object.assign({ timeoutMs: 15000 }, opts || {}));
  return dedupeTracks(((data && data.list) || []).map(mapVideo));
}

async function fetchLatest(page, opts) {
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

async function searchVideos(keyword, page, limit, order) {
  const params = {
    search_type: 'video',
    keyword: String(keyword || '').trim(),
    page: Math.max(1, Number(page) || 1),
    page_size: Math.min(50, Math.max(1, Number(limit) || PAGE_SIZE)),
    order: order || 'totalrank'
  };
  if (await settingBool('musicOnly', true)) params.tids = 3;

  let data;
  try {
    data = await wbiGet('/x/web-interface/wbi/search/type', params, { timeoutMs: 15000 });
  } catch (error) {
    log('warn', 'Wbi 搜索失败，尝试旧接口：' + String(error && error.message));
    data = await apiGet('/x/web-interface/search/type', params, { timeoutMs: 15000 });
  }
  if (data && !data.result && data.v_voucher) {
    log('warn', '搜索触发 B 站风控，刷新指纹后重试');
    buvidCache = null;
    try {
      host.storage.kvDelete(KV_BUVID);
    } catch (_) {}
    await getBuvidCookie();
    data = await wbiGet('/x/web-interface/wbi/search/type', params, { timeoutMs: 15000 });
  }
  if (data && !data.result && data.v_voucher) {
    throw new Error('B站搜索触发风控，请稍后重试，或在插件设置中填入 Cookie');
  }
  const list = dedupeTracks(((data && data.result) || []).map(mapVideo));
  const total = data ? Number(data.numResults || 0) : 0;
  return { list: list, total: total, page: params.page, hasMore: total > params.page * params.page_size && list.length > 0 };
}

// ---------------------------------------------------------------------------
// SD-BILI-2.0 摘自作者 2.0.0：音乐区推荐流 / 批量水合 / UP 主与合集
// ---------------------------------------------------------------------------

async function fetchMusicFeed(pageNum, opts) {
  const data = await apiGet(
    '/x/web-interface/region/feed/rcmd',
    { from_region: 1003, display_id: Math.max(1, Number(pageNum) || 1), request_cnt: 20, device: 'web', plat: 30 },
    Object.assign({ timeoutMs: 12000 }, opts || {})
  );
  return dedupeTracks(((data && data.archives) || []).map(mapVideo));
}

// 合集/UP 主归档接口返回的 archives 常缺 cid，用 /x/article/cards 批量补齐（一次最多 40 个）。
async function hydrateVideoCards(rows) {
  const missing = [];
  const seen = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r && r.bvid && r.aid != null && !r.cid && !seen[r.aid]) {
      seen[r.aid] = true;
      missing.push('av' + r.aid);
    }
  }
  if (!missing.length) return rows;
  try {
    const uniqueIds = missing.slice(0, 40).join(',');
    const cards = await apiGet('/x/article/cards', { ids: uniqueIds }, { timeoutMs: 12000 });
    if (!cards || typeof cards !== 'object') return rows;
    return rows.map(function (row) {
      const card = cards['av' + row.aid];
      if (!card || card.bvid !== row.bvid || !card.cid) return row;
      return Object.assign({}, row, card);
    });
  } catch (error) {
    log('warn', '批量水合视频卡片失败：' + String((error && error.message) || error));
    return rows;
  }
}

async function fetchArtistDetail(mid) {
  const id = String(mid || '').replace(/\D/g, '');
  if (!id) return { name: 'UP 主', coverUrl: '', description: '', tracks: [], albums: [] };
  const [cardRes, arcRes, colRes] = await Promise.all([
    apiGet('/x/web-interface/card', { mid: id }, { timeoutMs: 12000 }).catch(function () { return {}; }),
    wbiGet('/x/space/wbi/arc/search', { mid: id, pn: 1, ps: 30, order: 'pubdate' }, { timeoutMs: 15000 }).catch(function () { return {}; }),
    wbiGet('/x/polymer/web-space/seasons_series_list', { mid: id, page_num: 1, page_size: 20 }, { timeoutMs: 15000 }).catch(function () { return {}; })
  ]);
  const card = (cardRes && cardRes.card) || {};
  const vlist = (arcRes && arcRes.list && Array.isArray(arcRes.list.vlist)) ? arcRes.list.vlist : [];
  const hydrated = await hydrateVideoCards(vlist);
  const tracks = dedupeTracks(hydrated.map(mapVideo));
  const groups = (colRes && colRes.items_lists) || {};
  const albums = [];
  const seasons = Array.isArray(groups.seasons_list) ? groups.seasons_list : [];
  const series = Array.isArray(groups.series_list) ? groups.series_list : [];
  seasons.forEach(function (r) {
    const m = (r && r.meta) || r || {};
    const sid = String(m.season_id || m.id || '');
    if (sid) {
      albums.push({
        id: 'season:' + id + ':' + sid,
        name: stripHtml(m.name || '合集'),
        coverUrl: fixCover(m.cover),
        trackCount: Number(m.total || 0),
        type: '合集'
      });
    }
  });
  series.forEach(function (r) {
    const m = (r && r.meta) || r || {};
    const sid = String(m.series_id || m.id || '');
    if (sid) {
      albums.push({
        id: 'series:' + id + ':' + sid,
        name: stripHtml(m.name || '系列'),
        coverUrl: fixCover(m.cover),
        trackCount: Number(m.total || 0),
        type: '系列'
      });
    }
  });
  return {
    id: id,
    name: stripHtml(card.name || (tracks[0] && tracks[0].artist) || 'UP 主'),
    coverUrl: fixCover(card.face || card.avatar),
    description: stripHtml(card.sign || ''),
    tracks: tracks,
    albums: albums
  };
}

async function fetchCollectionDetail(cid) {
  const m = /^(season|series):(\d+):(\d+)$/.exec(String(cid || ''));
  if (!m) return { title: '合集详情', tracks: [], coverUrl: '' };
  const kind = m[1];
  const mid = m[2];
  const sid = m[3];
  const rows = [];
  let meta = null;
  for (let p = 1; p <= 8; p++) {
    const data = kind === 'season'
      ? await wbiGet('/x/polymer/web-space/seasons_archives_list', { mid: mid, season_id: sid, page_num: p, page_size: 30, sort_reverse: false }, { timeoutMs: 15000 })
      : await wbiGet('/x/series/archives', { mid: mid, series_id: sid, pn: p, ps: 30, only_normal: true, sort: 'asc' }, { timeoutMs: 15000 });
    if (p === 1 && data && data.meta) meta = data.meta;
    const archives = Array.isArray(data && data.archives) ? data.archives : [];
    if (!archives.length) break;
    archives.forEach(function (a) { rows.push(a); });
    if (archives.length < 30) break;
  }
  const hydrated = await hydrateVideoCards(rows);
  const tracks = dedupeTracks(hydrated.map(mapVideo));
  return {
    title: stripHtml((meta && (meta.name || meta.title)) || 'B站合集'),
    author: (tracks[0] && tracks[0].artist) || '哔哩哔哩',
    coverUrl: fixCover(meta && meta.cover) || (tracks[0] && tracks[0].coverUrl) || '',
    tracks: tracks
  };
}

async function fetchVideoDetail(track) {
  hydrateTrackExtra(track);
  const extra = (track && track.pluginExtra) || {};
  const params = {};
  if (extra.bvid) params.bvid = extra.bvid;
  else if (extra.aid) params.aid = extra.aid;
  else return null;
  const data = await wbiGet('/x/web-interface/wbi/view', params, { timeoutMs: 12000 });
  if (!data) return null;
  const explicitPart = isExplicitPart(track);
  const part = explicitPart && Array.isArray(data.pages) ? data.pages.find(function (p) {
    return extra.cid ? String(p.cid) === String(extra.cid) : Number(p.page) === Number(extra.page);
  }) : null;
  if (explicitPart && !part) throw new Error('指定分P不存在，拒绝回退到第一集');
  if (part) {
    extra.cid = String(part.cid);
    extra.page = Number(part.page);
    extra.part = String(part.part || 'P' + part.page);
    extra.totalPages = data.pages.length;
    extra.parentTitle = String(data.title || extra.parentTitle || '');
    track.durationMs = parseDurationMs(part.duration);
  } else if (!extra.cid && data.cid) extra.cid = String(data.cid);
  if (!extra.bvid && data.bvid) extra.bvid = String(data.bvid);
  if (!extra.aid && data.aid != null) extra.aid = String(data.aid);
  if (!track.coverUrl) track.coverUrl = fixCover(data.pic);
  if (!track.durationMs && !explicitPart) track.durationMs = parseDurationMs(data.duration);
  track.pluginExtra = extra;
  return data;
}

async function ensureCid(track) {
  hydrateTrackExtra(track);
  const extra = (track && track.pluginExtra) || {};
  if (extra.cid) return String(extra.cid);
  const detail = await fetchVideoDetail(track);
  if (isExplicitPart(track)) return extra.cid ? String(extra.cid) : '';
  const cid = detail && (detail.cid || (detail.pages && detail.pages[0] && detail.pages[0].cid));
  if (cid) {
    extra.cid = String(cid);
    track.pluginExtra = extra;
    return String(cid);
  }
  return '';
}

// ---------------------------------------------------------------------------
// 界面
// ---------------------------------------------------------------------------


// =========================================================================
// 以下功能块移植自社区修订版 3.0.89（歌词/评论/收藏/热搜/流优化）
// 界面保持 1.1.0 原版，仅新增能力，不改既有栏目与首页。
// =========================================================================
const KV_LAST_TRACK = 'bili_last_track_v1';
const PAGE_REV = '20261215B';

let midCache = { mid: '', ts: 0 };
let profileCache = { data: null, ts: 0 };

function hydrateTrackExtra(track) {
  if (!track) return track;
  const extra = track.pluginExtra || (track.pluginExtra = {});
  const partId = /^bili:(BV[0-9A-Za-z]+):cid:(\d+)$/i.exec(String(track.id || ''));
  if (partId) {
    extra.bvid = partId[1];
    extra.cid = partId[2];
    extra.explicitPart = true;
  }
  if (extra.bvid || extra.aid) return track;
  const rawId = String(track.id || '');
  const body = rawId.indexOf(SOURCE + ':') === 0 ? rawId.slice(SOURCE.length + 1) : rawId;
  if (/^BV[0-9A-Za-z]+$/i.test(body)) extra.bvid = body;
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

function formatCount(value) {
  const n = Number(value) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(n);
}


const KV_DEFAULT_FAV = 'bili_default_fav_v1';
const KV_COMMENT_LIKES = 'bili_comment_likes_v1';

// 宿主 KV 为异步：模块加载即预读种子，readJson 保持同步签名、读 memo。
// 种子在 KV_INTRO_OPEN 常量定义之后发起（见下方 BILI_KV_KEYS）。
const biliKvMemo = Object.create(null);

function readJson(key, fallback) {
  try {
    const raw = biliKvMemo[key];
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeJson(key, value) {
  const s = JSON.stringify(value);
  biliKvMemo[key] = s;
  try { host.storage.kvSet(key, s); } catch (_) {}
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

async function fetchFavFolders() {
  const mid = await getMid();
  if (!mid) return [];
  const data = await apiGet('/x/v3/fav/folder/created/list-all', { up_mid: mid }, { timeoutMs: 15000 });
  const list = (data && data.list) || [];
  return list.map(function (f) { return mapFavFolder(f, false); }).filter(function (f) { return f.id; });
}

let savedTotals = { fav: 0, season: 0 };
let collectedSample = [];
let collectedKinds = { folder: 0, season: 0 };

async function fetchCollectedFavFolders() {
  const mid = await getMid();
  if (!mid) return [];
  const all = [];
  const seen = {};
  const PS = 20;
  let total = 0;
  let emptyPages = 0;
  for (let pn = 1; pn <= 100; pn++) {
    let data = null;
    try {
      data = await apiGet('/x/v3/fav/folder/collected/list', {
        up_mid: mid,
        pn: pn,
        ps: PS,
        platform: 'web'
      }, { timeoutMs: 15000 });
    } catch (error) {
      log('warn', '订阅第 ' + pn + ' 页失败：' + String((error && error.message) || error));
      break;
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
    if (!added) {
      emptyPages++;
      if (emptyPages >= 2) break;
    } else {
      emptyPages = 0;
    }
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

async function fetchFavFolderInfo(mediaId) {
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
      upMid: upper.mid != null ? String(upper.mid) : ''
    }
  };
}

// 收藏夹里有什么就显示什么：失效、已删除、音频、合集都保留，
// 只丢掉完全没有 id 的空条目。
function isUsableFavMedia(m) {
  return Boolean(m && (m.bvid || m.id != null));
}

async function requestFavPage(mediaId, pn, minimal) {
  const params = {
    media_id: String(mediaId),
    pn: pn,
    ps: 20,
    platform: 'web'
  };
  if (!minimal) {
    params.keyword = '';
    params.order = 'mtime';
    params.type = 0;
  }
  return await apiGet('/x/v3/fav/resource/list', params, { timeoutMs: 15000 });
}

const biliFavPageInflight = Object.create(null);
function shareBiliFavPage(key, factory) {
  if (biliFavPageInflight[key]) return biliFavPageInflight[key];
  const task = Promise.resolve().then(factory);
  biliFavPageInflight[key] = task;
  return task.then(function(value) {
    if (biliFavPageInflight[key] === task) delete biliFavPageInflight[key];
    return value;
  }, function(error) {
    if (biliFavPageInflight[key] === task) delete biliFavPageInflight[key];
    throw error;
  });
}

async function fetchFavItems(mediaId, page) {
  const pn = Math.max(1, Number(page) || 1);
  const key = String(mediaId) + ':' + pn;
  return shareBiliFavPage(key, function() { return fetchFavItemsUnshared(mediaId, pn); });
}

async function fetchFavItemsUnshared(mediaId, page) {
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
      const mapped = raw.filter(isUsableFavMedia).map(mapFavMedia);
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
  if (!list.length && pn === 1) {
    try {
      const ids = await apiGet('/x/v3/fav/resource/ids', { media_id: String(mediaId) }, { timeoutMs: 12000 });
      if (Array.isArray(ids)) idsCount = ids.length;
    } catch (error) {
      log('warn', '收藏夹 ids 探测失败：' + String((error && error.message) || error));
    }
  }
  return {
    list: list,
    total: total || list.length,
    page: pn,
    hasMore: Boolean(data && data.has_more),
    idsCount: idsCount
  };
}


async function getDefaultFavId() {
  try {
    // FIX-KV-AWAIT: 同步读 Promise 导致收藏夹 ID 退化为 "[object Promise]"。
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
  return first ? fixCover(first.cover) : '';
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
  const deadline = Date.now() + 2500;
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

function timeAgo(ts) {
  const n = Number(ts) || 0;
  if (!n) return '';
  const diff = Math.max(0, Math.round(Date.now() / 1000) - n);
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  if (diff < 86400 * 30) return Math.floor(diff / 86400) + ' 天前';
  const d = new Date(n * 1000);
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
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

function mapReply(raw, aid, track, page, sort) {
  const r = raw || {};
  const member = r.member || {};
  const rpid = String(r.rpid_str || r.rpid || '');
  const likes = readJson(KV_COMMENT_LIKES, {});
  const liked = Object.prototype.hasOwnProperty.call(likes, rpid) ? Boolean(likes[rpid]) : Number(r.action) === 1;
  const avatar = fixCover(member.avatar);
  const ip = commentIp(r);
  const date = commentDate(r.ctime);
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

async function fetchCommentPage(track, page, sort) {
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
  // 宿主不认 refreshView，只能回一页让它重画；页面 id 保持不变，
  // 走 replacePage 就地替换，不压新页。
  const result = { toast: next ? '已点赞' : '已取消点赞', liked: next, replacePage: true };
  if (payload && payload.track) {
    try {
      const st = readCommentState();
      result.page = await buildCommentsPage(payload.track, payload.page || st.page, payload.sort || st.sort);
    } catch (_) {}
  }
  return result;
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

function trackInfoLine(track) {
  const parts = [];
  if (track && track.artist) parts.push(track.artist);
  if (track && track.playCount) parts.push(formatCount(track.playCount) + ' 播放');
  if (track && track.durationMs) parts.push(formatDuration(track.durationMs));
  return parts.join(' · ');
}

// 点歌曲先到这个页：封面 + 歌名 + UP/播放量/时长 + 播放/评论入口 + 简介。

// 视频简介折叠状态，按 aid 记，默认收起。
const KV_INTRO_OPEN = 'bili_intro_open_v1';

// readJson/writeJson 的种子预读：覆盖全部已知 KV key，避免异步宿主下裸读拿到 Promise。
const BILI_KV_KEYS = [KV_LAST_TRACK, KV_DEFAULT_FAV, KV_COMMENT_LIKES, KV_FAV_COVERS, KV_INTRO_OPEN, 'bili_comment_state_v1'];
Promise.all(
  BILI_KV_KEYS.map((k) =>
    Promise.resolve()
      .then(() => host.storage.kvGet(k))
      .then((v) => { if (v !== undefined && v !== null && v !== '') biliKvMemo[k] = v; })
      .catch(() => {}),
  ),
);
const INTRO_PREVIEW_CHARS = 36;
const INTRO_PREVIEW_LINES = 2;

function introOpen(aid) {
  const map = readJson(KV_INTRO_OPEN, {});
  return Boolean(map && map[String(aid || '')]);
}

function setIntroOpen(aid, open) {
  const map = readJson(KV_INTRO_OPEN, {});
  if (open) map[String(aid || '')] = 1; else delete map[String(aid || '')];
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
const HEAD_TITLE_MAX = 26;
function headTitle(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '评论';
  if (text.length <= HEAD_TITLE_MAX) return text;
  return text.slice(0, HEAD_TITLE_MAX) + '…';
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
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    log('warn', '评论加载失败：' + errorMessage);
  }
  if (track && !((track.pluginExtra && track.pluginExtra.desc) || track.description)) {
    try { await fetchVideoDetail(track); } catch (_) {}
  }
  const title = track && track.title ? track.title : 'B站视频';
  const descText = String(
    (track && ((track.pluginExtra && track.pluginExtra.desc) || track.description)) || ''
  ).trim();
  const blocks = [];
  const upName = String((track && track.artist) || '未知UP主');
  const videoCover = fixCover(track && (track.coverUrl || track.cover || (track.pluginExtra && track.pluginExtra.pic)));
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
  // 视频信息一张卡：完整标题 + UP 名 + 简介前两行；页头只写「评论」。
  const aidKey = String((track && (track.aid || track.id)) || '');
  const introCut = introFlat(descText).length > INTRO_PREVIEW_CHARS;
  const introShown = introOpen(aidKey) ? descText : introPreview(descText);
  const titleText = String(title || '').trim();
  const intro2 = introShown;
  const infoParts = [];
  if (titleText) infoParts.push(titleText);
  if (upName) infoParts.push(upName);
  if (intro2) infoParts.push(intro2);
  if (infoParts.length) {
    const infoMd = infoParts.join('\n');
    const infoBlock = {
      id: 'bili_video_info',
      type: 'markdown_card',
      title: '视频信息',
      markdown: infoMd,
      bodyMarkdown: infoMd
    };
    // 展开/收起挂在卡片自己的操作位上，形式上是卡片右侧的按钮，不再单独占一行。
    if (introCut || introOpen(aidKey)) {
      // 注意：块级 button（SduiAction）没有 actionId 字段，宿主直接拿 id 当动作名，
      // 所以这里 id 必须写 toggleIntro。
      infoBlock.actions = [{
        id: 'toggleIntro',
        label: introOpen(aidKey) ? '收起简介' : '展开全文',
        payload: { track: track, page: pn, sort: mode }
      }];
      infoBlock.actionId = 'toggleIntro';
      infoBlock.payload = { track: track, page: pn, sort: mode };
    }
    blocks.push(infoBlock);
  }
  // 排序栏放在视频信息下面、评论列表前面；items 仍只放视频封面，
  // 免得首位评论者的头像被详情壳放大成整页背景。
  blocks.push(commentsHead);

  const listTitle = mode === 'latest' ? '最新评论' : mode === 'all' ? '全部评论' : '精彩热评';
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
    result.items.forEach(function (item, index) {
      const rpid = String(item.id || item.rpid || '');
      if (!rpid) return;
      const nickname = item.user_name || item.nickname || (item.user && item.user.name) || '匿名';
      const text = String(item.text || item.content || '').trim();
      const avatar = commentAvatarUrl(item.avatarUrl || item.avatarurl || item.avatar || (item.member && (item.member.avatarUrl || item.member.avatar)) || (item.user && (item.user.avatarUrl || item.user.avatar)) || '');
      const dateText = item.timeText || item.time_text || '';
      const ipText = item.ipLocation || '';
      const likeCount = Number(item.like_num || item.likeCount || 0);
      const liked = Boolean(item.liked || item.isLiked);
      const meta = [dateText, ipText].filter(Boolean).join(' · ');
      const likeText = (liked ? '已赞 ' : '赞 ') + (likeCount + (liked ? 1 : 0));
      blocks.push({
        id: 'bili_cm_' + rpid,
        type: 'grouped_cards',
        title: index === 0 ? listTitle + ' · ' + String(result.total || 0) + ' 条' : '',
        items: [{
          id: rpid,
          title: nickname,
          subtitle: meta || 'B站评论',
          coverUrl: avatar || undefined,
          actionId: 'toggleCommentLike',
          payload: { aid: String(result.aid || ''), rpid: rpid, liked: liked, page: pn, sort: mode, track: track },
          presentation: {
            coverShape: 'circle',
            badges: [{ text: likeText }]
          }
        }]
      });
      if (text) {
        blocks.push({
          id: 'bili_cm_body_' + rpid,
          type: 'markdown_card',
          markdown: text,
          bodyMarkdown: text
        });
      }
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
  return {
    id: 'bili_comments_' + String((track && (track.aid || track.id)) || 'x').replace(/[^0-9A-Za-z]/g, '') + '_' + mode + '_' + pn + '_' + PAGE_REV,
    title: '评论',
    subtitle: '',
    blocks: blocks
  };
}

function isExplicitPart(track) {
  const extra = (track && track.pluginExtra) || {};
  return Boolean(extra.explicitPart || extra.part || Number(extra.page) > 1 ||
    (Number(extra.totalPages) > 1 && Number(extra.page) >= 1));
}

function multipartAction(track) {
  return {
    id: 'openBiliParts', actionId: 'openBiliParts',
    label: '查看分P/选集', title: '查看分P/选集',
    subtitle: '按分集时长播放，从所选集连续播放',
    iconName: 'list', order: 25, payload: { track: track }
  };
}

// 1.2.5: 多P行/卡片整张连播的回退——详情拿不到（或单P/旧 payload）时，
// 按原 libPlay/playHeroRank/playHeroLatest 形状返回整张列表从该行开始播。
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
      payload: { bvid: bvid, cid: extra.cid || '', aid: extra.aid || '', title: track.title || '', artist: track.artist || '', coverUrl: track.coverUrl || null }
    });
  }
  return actions;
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
    bvid: extra.bvid || undefined,
    aid: !extra.bvid && extra.aid ? extra.aid : undefined,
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
    mvId: extra.bvid || '',
    mimeType: 'video/mp4'
  };
}

function chipsBar(activeMode, keyword) {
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
  return { id: 'bili_lib_chips', type: 'chips_bar', chips: chips };
}

function pagerBlock(page, hasMore) {
  const chips = [];
  if (page > 1) {
    chips.push({
      id: 'prev_page',
      label: '上一页',
      selected: false,
      actionId: 'libPage',
      payload: { page: page - 1 }
    });
  }
  chips.push({
    id: 'cur_page',
    label: '第 ' + page + ' 页',
    selected: true,
    actionId: 'libPage',
    payload: { page: page }
  });
  if (hasMore) {
    chips.push({
      id: 'next_page',
      label: '下一页',
      selected: false,
      actionId: 'libPage',
      payload: { page: page + 1 }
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

async function loadLibrary(mode, keyword, page) {
  if (mode === 'rcmd') {
    const list = await fetchMusicFeed(page);
    return { list: list, total: list.length, page: page, hasMore: list.length >= 20 };
  }
  if (mode === 'new') return fetchLatest(page);
  if (mode === 'kw') {
    const result = await searchVideos(keyword, page, PAGE_SIZE, await searchOrder());
    return { list: result.list, total: result.total, page: page, hasMore: result.hasMore };
  }
  const list = await fetchRanking();
  return { list: list, total: list.length, page: 1, hasMore: false };
}

async function buildLibraryPage(mode, keyword, page) {
  const nextMode = mode === 'new' || mode === 'kw' || mode === 'rcmd' ? mode : 'rank';
  const nextPage = Math.max(1, Number(page) || 1);
  libState = { mode: nextMode, keyword: keyword || '', page: nextPage };
  if (nextMode === 'rcmd' && nextPage === 1) fmDisplayPage = 2;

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

  const title =
    nextMode === 'rank'
      ? 'B站音乐区 · 排行榜'
      : nextMode === 'rcmd'
      ? 'B站音乐 · 音乐推荐'
      : nextMode === 'new'
      ? 'B站音乐 · 最新投稿'
      : 'B站音乐 · ' + libState.keyword;

  const subtitle =
    nextMode === 'rank'
      ? '哔哩哔哩音乐区实时榜单 · 点击即播'
      : nextMode === 'rcmd'
      ? '音乐区个性化推荐流 · 播放全部支持无限续播'
      : nextMode === 'new'
      ? '音乐区最新投稿 · 第 ' + nextPage + ' 页'
      : '关键词「' + libState.keyword + '」搜索结果 · 第 ' + nextPage + ' 页';

  const blocks = [chipsBar(nextMode, libState.keyword)];

  if (libTracks.length) {
    const isRank = nextMode === 'rank';
    blocks.push({
      id: 'bili_lib_tracks',
      type: isRank ? 'ranked_list' : 'media_list',
      title: title + '（' + libTracks.length + ' 首）',
      items: libTracks.map(function (track, index) {
        const badge = track.pluginExtra && track.pluginExtra.cid ? 'BV' : 'BV · 待取流';
        const pagesCount = Number(track.pluginExtra && track.pluginExtra.pagesCount) || 0;
        const multi = pagesCount > 1;
        // 列表接口（newlist/ranking）可能不带 pages 字段：未知且总时长超 10 分钟
        // （疑似未展开的多P合集）时同样走 playBiliAll，由它现场查详情决定
        const probe = multi || Number(track.durationMs) > 600000;
        return {
          id: track.id,
          title: track.title,
          subtitle: track.artist + (track.album ? ' · ' + track.album : '') +
            (multi ? ' · ' + pagesCount + '集' : ''),
          coverUrl: track.coverUrl,
          actionId: probe ? 'playBiliAll' : 'libPlay',
          payload: probe ? { track: track, index: index } : { index: index },
          contextActions: [multipartAction(track)],
          presentation: {
            rank: isRank ? index + 1 : undefined,
            badges: [{ text: badge }],
            metadataLine: track.durationMs ? formatDuration(track.durationMs) : ''
          }
        };
      })
    });
    if (nextMode !== 'rank') blocks.push(pagerBlock(nextPage, result.hasMore));
  } else {
    // 区分接口失败与正常的空结果，避免把网络问题误显示成“没有内容”。
    blocks.push(emptyBlock(
      errorMessage ? '加载失败' : '当前页暂无内容',
      errorMessage || '这一页暂时没有可展示的投稿，试试刷新或切换分类。'
    ));
  }

  const loginActions = (await getCookie())
    ? []
    : [{ id: 'biliLogin', label: '登录', iconName: 'account', payload: {} }];

  return {
    id: 'bili_lib_' + nextMode + '_' + nextPage,
    title: title,
    subtitle: subtitle,
    headerActions: libTracks.length
      ? [
          ...loginActions,
          {
            id: 'libPlay',
            label: '播放全部（' + libTracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { index: 0 }
          },
          {
            id: 'libRefresh',
            label: '刷新',
            iconName: 'refresh',
            payload: {}
          }
        ]
      : [
          ...loginActions,
          { id: 'libRefresh', label: '重新加载', iconName: 'refresh', payload: {} }
        ],
    blocks: blocks
  };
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
// 音源解析
// ---------------------------------------------------------------------------

function audioLabel(stream, requested) {
  if (stream && stream.__kind) return stream.__kind;
  const id = Number(stream && stream.id);
  if (id === 30251) return 'flac24bit';
  if (id === 30250) return 'atmos';
  if (id === 30280) return '192k';
  if (id === 30232) return '128k';
  if (id === 30216) return '128k';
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
  }
  if (qual === 'atmos' || qual === 'atmos_plus' || qual === 'atmos_2' || qual === 'dolby') {
    const atmos = byId([30250]);
    if (atmos) return atmos;
  }
  if (qual === '128k') return byId([30232, 30216, 30280]) || pool[0];
  return byId([30280, 30232, 30216]) || pool[0];
}

async function playUrl(track, quality) {
  const extra = (track && track.pluginExtra) || {};
  let cid = extra.cid ? String(extra.cid) : '';
  if (!cid) cid = await ensureCid(track);
  if (!cid) throw new Error('缺少视频 cid，无法取流');

  if (await settingBool('compatMp4', false)) {
    const params = {
      bvid: extra.bvid || undefined,
      aid: !extra.bvid && extra.aid ? extra.aid : undefined,
      cid: cid,
      qn: 64,
      fnval: 1,
      fnver: 0,
      fourk: 0,
      platform: 'html5',
      high_quality: 1
    };
    const data = await wbiGet('/x/player/wbi/playurl', params, { timeoutMs: 20000 });
    const durl = (data && data.durl) || [];
    if (!durl.length || !durl[0].url) return null;
    return {
      url: durl[0].url,
      headers: { Referer: REFERER, 'User-Agent': UA },
      quality: '128k',
      requestedQuality: quality,
      wasQualityFallback: true,
      mimeType: 'video/mp4',
      expiresAtMs: Date.now() + 110 * 60 * 1000,
      cacheKey: 'bili_mp4_' + cid
    };
  }

  const params = {
    bvid: extra.bvid || undefined,
    aid: !extra.bvid && extra.aid ? extra.aid : undefined,
    cid: cid,
    qn: 0,
    fnval: 16,
    fnver: 0,
    fourk: 1
  };
  const data = await wbiGet('/x/player/wbi/playurl', params, { timeoutMs: 20000 });
  const dash = (data && data.dash) || {};
  const stream = chooseStream(dash, quality);
  if (!stream) return null;
  const url = stream.baseUrl || stream.base_url;
  if (!url) return null;
  const label = audioLabel(stream, quality);
  return {
    url: url,
    headers: { Referer: REFERER, 'User-Agent': UA, Origin: REFERER },
    quality: label,
    requestedQuality: quality,
    wasQualityFallback: label !== String(quality || '').toLowerCase(),
    mimeType: 'audio/mp4',
    expiresAtMs: Date.now() + 110 * 60 * 1000,
    cacheKey: 'bili_' + cid + '_' + label
  };
}

// ---------------------------------------------------------------------------
// 插件入口
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 账号登录（扫码 / Cookie）
// ---------------------------------------------------------------------------

const PASSPORT = 'https://passport.bilibili.com';
const SUGGEST_URL = 'https://s.search.bilibili.com/main/suggest';
const LOGIN_METHODS = ['qr', 'web', 'cookie'];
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

function parseCookieMap(raw) {
  const map = {};
  const parts = String(raw || '').split(';');
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i].trim();
    const eq = seg.indexOf('=');
    if (eq <= 0) continue;
    const k = seg.slice(0, eq).trim();
    const v = seg.slice(eq + 1).trim();
    if (k && v && !/^(deleted|expired)$/i.test(v)) map[k] = v;
  }
  return map;
}

function serializeLoginCookies(map) {
  const out = [];
  LOGIN_COOKIE_KEYS.forEach(function (key) {
    if (map[key]) out.push(key + '=' + map[key]);
  });
  return out.join('; ');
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
      description: '未登录也能直接解析播放；登录后可解锁 Hi-Res、杜比与更高码率',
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
  details['音质上限'] = data.vipStatus === 1 ? 'Hi-Res / 杜比' : '192K';
  return {
    loggedIn: true,
    status: 'healthy',
    accountIdMasked: masked,
    nickname: data.uname || '哔哩哔哩用户',
    avatarUrl: data.face || null,
    description:
      data.vipStatus === 1 ? '大会员已登录，可解锁 Hi-Res 与杜比音轨' : '已登录，可获取更高码率音轨',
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
        title: '哔哩哔哩网页登录',
        url: PASSPORT + '/login',
        userAgent: UA,
        desktopMode: true,
        captureDomains: [
          REFERER + '/',
          PASSPORT + '/',
          API + '/'
        ],
        requiredCookies: ['SESSDATA', 'bili_jct'],
        completeActionId: 'completeWebLogin',
        helperText: '支持短信验证码、密码与扫码登录，完成后点击右上角「完成登录」'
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
  const nav = await fetchNav(buvid && value.indexOf('buvid3=') === -1 ? value + '; ' + buvid : value);
  const data = (nav && nav.data) || {};
  if (nav && nav.code === 0 && data.isLogin) {
    if (data.mid && value.indexOf('DedeUserID=') === -1) {
      value += '; DedeUserID=' + String(data.mid);
    }
    await host.storage.secretSet('cookie', value);
    cookieCache = value;
    return { ok: true, nickname: data.uname || '哔哩哔哩用户', nav: nav };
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

function extractCookieValue(cookieStr, key) {
  const parts = String(cookieStr || '').split(';');
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i].trim();
    const eq = seg.indexOf('=');
    if (eq > 0 && seg.slice(0, eq).trim() === key) {
      return seg.slice(eq + 1).trim();
    }
  }
  return '';
}

globalThis.sollinPlugin = {
  account: accountApi,

  async onScrobble(args) {
    if (!args || !args.track) return null;
    const event = args.event ? String(args.event).toLowerCase() : '';
    if (event === 'progress') return { ok: true, skipped: true };
    const userCookie = await getCookie();
    if (!userCookie || userCookie.indexOf('SESSDATA=') === -1) return null;

    const extra = args.track.pluginExtra || {};
    const bvid = String(extra.bvid || args.track.id || '').replace(/^bili:/i, '').trim();
    if (!bvid || !/^BV[0-9A-Za-z]+$/i.test(bvid)) return { ok: true, skipped: true };

    const csrf = extractCookieValue(userCookie, 'bili_jct');
    const cid = String(extra.cid || '').trim();
    const aid = String(extra.aid || '').trim();
    const reason = String(args.reason || '').toLowerCase();
    const playedSec = Math.max(0, Math.floor(Number(args.playedMs || args.positionMs || 0) / 1000));
    const isStart = event === 'start' || (!event && args.submission === false);
    const isFinished = reason === 'finished';

    const form = {
      bvid: bvid,
      played_time: isStart ? '0' : (isFinished ? '-1' : String(playedSec)),
      realtime: isStart ? '0' : String(playedSec),
      dt: '2',
      play_type: isStart ? '1' : (isFinished ? '4' : (reason === 'pause' ? '2' : '0'))
    };
    if (cid) form.cid = cid;
    if (aid) form.aid = aid;
    if (csrf) form.csrf = csrf;

    try {
      const ck = await cookieHeader();
      const resp = await host.net.request({
        url: API + '/x/click-interface/web/heartbeat',
        method: 'POST',
        timeoutMs: 10000,
        headers: {
          'User-Agent': UA,
          Referer: REFERER + '/video/' + encodeURIComponent(bvid),
          Origin: REFERER,
          Cookie: ck
        },
        form: form
      });
      const body = resp && resp.body && typeof resp.body === 'object' ? resp.body : {};
      const code = Number(body.code || 0);
      if (code === -101 || code === -111 || resp.statusCode === 401) {
        return {
          ok: false,
          cookieExpired: true,
          message: '哔哩哔哩 Cookie 已失效，播放进度无法同步，请重新登录'
        };
      }
      return { ok: resp.statusCode >= 200 && resp.statusCode < 400 && code === 0 };
    } catch (_) {
      return { ok: false };
    }
  },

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

  async getHomeSections() {
    // 文档时间预算：getHomeSections 8s。内层请求钳制 6s（+处理余量 < 8s），
    // 慢网时降级为仅 hero，保证在宿主掐断前一定返回。
    const results = await Promise.all([
      fetchRanking({ timeoutMs: 6000 }).catch(function (error) {
        log('warn', '首页榜单加载失败：' + String((error && error.message) || error));
        return [];
      }),
      fetchLatest(1, { timeoutMs: 6000 }).catch(function () {
        return { list: [] };
      })
    ]);
    homeRank = results[0] || [];
    homeLatest = (results[1] && results[1].list) || [];

    const blocks = [
      {
        id: 'bili.home.hero',
        type: 'hero_banner',
        title: '哔哩哔哩 · 音乐区',
        subtitle: '音乐区排行榜 · 最新投稿 · 分区分类，点开即听',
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
          { id: 'bili_q_rank_more', label: '完整榜单', selected: false, actionId: 'libSelect', payload: { mode: 'rank', keyword: '', page: 1 } },
          { id: 'bili_q_cover', label: '翻唱', selected: false, actionId: 'libSelect', payload: { mode: 'kw', keyword: '翻唱', page: 1 } }
        ]
      }
    ];

    if (homeRank.length) {
      blocks.push({
        id: 'bili.home.rank',
        type: 'media_list',
        title: '音乐区排行榜',
        items: homeRank.slice(0, 10).map(function (track, index) {
          const pagesCount = Number(track.pluginExtra && track.pluginExtra.pagesCount) || 0;
          const multi = pagesCount > 1;
          const probe = multi || Number(track.durationMs) > 600000;
          return {
            id: track.id,
            title: track.title,
            subtitle: track.artist + (multi ? ' · ' + pagesCount + '集' : ''),
            coverUrl: track.coverUrl,
            actionId: probe ? 'playBiliAll' : 'playHeroRank',
            payload: probe ? { track: track, index: index } : { index: index },
            presentation: { badges: [{ text: 'TOP ' + (index + 1) }] }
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
          const pagesCount = Number(track.pluginExtra && track.pluginExtra.pagesCount) || 0;
          const multi = pagesCount > 1;
          const probe = multi || Number(track.durationMs) > 600000;
          return {
            id: track.id,
            title: track.title,
            subtitle: track.artist + (multi ? ' · ' + pagesCount + '集' : ''),
            coverUrl: track.coverUrl,
            actionId: probe ? 'playBiliAll' : 'playHeroLatest',
            payload: probe ? { track: track, index: index } : { index: index },
            presentation: { badges: [{ text: 'NEW' }] }
          };
        })
      });
    }

    return blocks;
  },

  async getLibraryPage(args) {
    const filter = args && args.filterChipId ? String(args.filterChipId) : '';
    if (filter) {
      const chip = CHIPS.find(function (item) {
        return item.id === filter;
      });
      if (chip) return buildLibraryPage(chip.mode, chip.keyword, 1);
    }
    return buildLibraryPage(libState.mode, libState.keyword, libState.page);
  },

  async search(args) {
    const query = String((args && args.query) || '').trim();
    const type = String((args && args.type) || 'song').toLowerCase();
    const page = Math.max(1, Number((args && args.page) || 1));
    const limit = Math.max(1, Math.min(50, Number((args && args.limit) || PAGE_SIZE)));
    if (!query) return { tracks: [], total: 0, hasMore: false };
    if (type !== 'song' && type !== 'mv') {
      return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
    }

    try {
      const result = await searchVideos(query, page, limit, await searchOrder());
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
            actionId: 'playSingle',
            actionPayload: { bvid: track.pluginExtra.bvid, cid: track.pluginExtra.cid }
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

  async getHotSearch(opts) {
    // 文档时间预算：热搜 8s。默认内层 6500ms；调用方可传 { timeoutMs } 进一步钳制（如联想 5s 预算传 4000）。
    const budget = Number(opts && opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 6500;
    try {
      const data = await apiGet('/x/web-interface/search/square', { limit: 20 }, { timeoutMs: budget });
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
    // 优先调 B 站官方搜索建议 API；失败则降级到本地热搜词匹配
    let tips = [];
    try {
      const body = await requestJson(
        SUGGEST_URL + '?' + toQuery({ term: q, main_ver: 'v1', func: 'suggest', suggest_type: 'accurate', sub_type: 'tag' }),
        { skipCookie: true, timeoutMs: 8000 }
      );
      const tagList = (body && body.result && Array.isArray(body.result.tag))
        ? body.result.tag
        : (Array.isArray(body && body.tag) ? body.tag : []);
      tips = tagList
        .map(function (t) { return String((t && (t.value || t.term)) || '').trim(); })
        .filter(Boolean)
        .slice(0, 10);
    } catch (_) {
      // 官方 API 失败：降级本地热搜匹配
      try {
        const hot = await globalThis.sollinPlugin.getHotSearch({ timeoutMs: 4000 });
        tips = (hot.words || [])
          .map(function (w) { return w.keyword; })
          .filter(function (word) { return word && word.toLowerCase().indexOf(q) !== -1; })
          .slice(0, 8);
      } catch (_2) { /* 热搜也不可用时返回空 */ }
    }
    return { tips: tips };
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
    const explicitTarget = Boolean(raw && (raw.id || (raw.pluginExtra && (raw.pluginExtra.bvid || raw.pluginExtra.aid))));
    if (raw && !raw.id && raw.index != null) {
      const idx = Number(raw.index);
      if (raw.track) raw = raw.track;
      else if (homeRank[idx]) raw = homeRank[idx];
      else if (homeLatest[idx]) raw = homeLatest[idx];
      else if (libTracks[idx]) raw = libTracks[idx];
    }
    const track = hydrateTrackExtra(raw);
    if (!isBiliTrack(track)) return [];
    // 分P动作始终携带明确曲目，不读取当前播放状态或列表索引。
    pendingCommentTrack = track;
    const actions = [{
      actionId: 'openBiliComments',
      title: '查看评论',
      subtitle: '查看这个 B 站视频的评论',
      iconName: 'comment',
      order: 20
    }];
    // SD-BILI-2.0: 曲目携带 UP 主 mid 时提供 UP 主页入口。
    const upMid = String((track.pluginExtra && track.pluginExtra.upMid) || '');
    if (upMid) {
      actions.push({
        actionId: 'openArtist',
        title: '查看 UP 主',
        subtitle: track.artist || '哔哩哔哩 UP 主',
        iconName: 'person',
        order: 25,
        payload: { mid: upMid, name: track.artist || '' }
      });
    }
    if (explicitTarget) actions.push(multipartAction(track));
    return actions;
  },


  async getTrackContextActions(args) {
    let raw = (args && (args.track || args.item)) || args;
    if (typeof raw === 'string') raw = { id: raw, sourceId: SOURCE };
    if (raw && !raw.id && (args && (args.trackId || args.bvid))) {
      raw = { id: SOURCE + ':' + (args.bvid || args.trackId), sourceId: SOURCE, pluginExtra: { bvid: args.bvid || String(args.trackId).replace(/^bili:/, '') } };
    }
    const explicitTarget = Boolean(raw && (raw.id || (raw.pluginExtra && (raw.pluginExtra.bvid || raw.pluginExtra.aid))));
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
    return trackContextActions(track).filter(function (action) {
      return explicitTarget || action.actionId !== 'openBiliParts';
    });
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
      const owner = f.collected && f.ownerName ? f.ownerName + ' · ' : '';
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
    try {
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
    } catch (error) {
      throw error;
    }
  },


  async getComments(args) {
    const track = hydrateTrackExtra(args && args.track);
    if (!isBiliTrack(track)) return null;
    const result = await fetchCommentPage(track, (args && args.page) || 1);
    result.comments = result.items;
    return result;
  },


  async getSupportedQualities() {
    return {
      activeScriptName: '哔哩哔哩直解',
      platformPreferences: { bili: '192k' },
      bySource: {
        bili: [
          { id: 'flac24bit', label: 'Hi-Res 无损', description: '需要大会员 Cookie' },
          { id: 'atmos', label: '杜比全景声', description: '需要大会员 Cookie' },
          { id: '192k', label: '192K' },
          { id: '128k', label: '128K' }
        ]
      }
    };
  },

  async resolveStream(args) {
    const track = hydrateTrackExtra((args && args.track) || null);
    if (!track) return null;
    // BV-only delegation loses the selected CID. This exception cannot override host resolver priority.
    if (await settingBool('delegateOnly', false) && !isExplicitPart(track)) {
      log('info', '已开启仅输出 ID，跳过内置解析');
      return null;
    }

    const quality = String((args && args.quality) || '192k');
    try {
      const descriptor = await playUrl(track, quality);
      if (!descriptor) {
        log('warn', '未取到音频流：' + (track.id || ''));
      }
      return descriptor;
    } catch (error) {
      log('warn', '取流失败：' + String((error && error.message) || error));
      return null;
    }
  },

  async invokeAction(args) {
    const actionId = args && args.actionId;
    const payload = (args && args.payload) || {};

    if (actionId === 'openBiliParts' || actionId === 'playBiliPart') {
      return multipartActionResult(payload, actionId === 'playBiliPart');
    }

    if (actionId === 'playBiliAll') {
      const track = hydrateTrackExtra(payload.track);
      if (!track || !isBiliTrack(track)) return { toast: '缺少目标视频，请重新打开该列表' };
      const pagesCount = Number(track.pluginExtra && track.pluginExtra.pagesCount) || 0;
      // 列表接口（newlist/ranking）不返回 pages 字段：pagesCount 未知且视频超过 10 分钟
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

    if (actionId === 'biliLogin') {
      return startLoginFlow('qr');
    }

    if (actionId === 'biliWebLogin') {
      return startLoginFlow('web');
    }

    if (actionId === 'biliCookieLogin') {
      return startLoginFlow('cookie');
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

    if (actionId === 'libSelect') {
      const page = await buildLibraryPage(payload.mode, payload.keyword, payload.page || 1);
      return { page: page, replacePage: true };
    }

    if (actionId === 'libPage') {
      const page = await buildLibraryPage(libState.mode, libState.keyword, payload.page || 1);
      return { page: page, replacePage: true };
    }

    if (actionId === 'libRefresh') {
      const page = await buildLibraryPage(libState.mode, libState.keyword, libState.page);
      return { page: page, replacePage: true, toast: '已刷新' };
    }

    if (actionId === 'libPlay') {
      if (!libTracks.length) return { toast: '当前列表还没有曲目' };
      const result = {
        playTracks: libTracks,
        startIndex: Math.min(Math.max(0, Number(payload.index) || 0), libTracks.length - 1)
      };
      // SD-BILI-2.0: 推荐流模式支持无限续播——队列播完自动向下一批推荐续接。
      if (libState.mode === 'rcmd') {
        result.queueContinuation = {
          label: '哔哩哔哩 · 音乐漫游',
          nextBatchActionId: 'nextRcmdBatch',
          payload: {}
        };
      }
      return result;
    }

    if (actionId === 'nextRcmdBatch') {
      const tracks = await fetchMusicFeed(++fmDisplayPage).catch(function (error) {
        log('warn', '推荐流下一批加载失败：' + String((error && error.message) || error));
        return [];
      });
      if (!tracks.length) return { toast: '推荐流暂时没有更多内容' };
      return { playTracks: tracks };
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

    if (actionId === 'playSingle') {
      const bvid = String(payload.bvid || '');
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

    // SD-BILI-2.0: UP 主主页（合集/系列 + 最新投稿）
    if (actionId === 'openArtist') {
      const mid = String(payload.mid || payload.artistId || payload.id || '');
      if (!mid) return { toast: '缺少 UP 主信息' };
      const detail = await fetchArtistDetail(mid);
      const cacheKey = 'up_' + mid;
      biliCachedPages[cacheKey] = detail.tracks;
      const blocks = [];
      if (detail.albums.length) {
        blocks.push({
          id: 'bili_up_albums_' + mid,
          type: 'horizontal_shelf',
          title: '合集与系列（' + detail.albums.length + '）',
          items: detail.albums.map(function (a) {
            return {
              id: a.id,
              title: a.name,
              subtitle: a.type + (a.trackCount ? ' · ' + a.trackCount + ' 集' : ''),
              coverUrl: a.coverUrl,
              actionId: 'openCollection',
              payload: { collectionId: a.id, title: a.name }
            };
          })
        });
      }
      if (detail.tracks.length) {
        blocks.push({
          id: 'bili_up_tracks_' + mid,
          type: 'media_list',
          title: '最新投稿（' + detail.tracks.length + '）',
          items: detail.tracks.map(function (track, index) {
            return {
              id: track.id,
              title: track.title,
              subtitle: track.artist,
              coverUrl: track.coverUrl,
              actionId: 'playCached',
              payload: { key: cacheKey, index: index },
              presentation: track.pluginExtra && track.pluginExtra.cid
                ? { badges: [{ text: 'BV' }] }
                : { badges: [{ text: 'BV · 待取流' }] }
            };
          })
        });
      } else {
        blocks.push({ id: 'bili_up_empty', type: 'empty_state', title: '暂无公开投稿', subtitle: detail.description || '' });
      }
      return {
        page: {
          id: 'bili_up_' + mid,
          title: detail.name,
          subtitle: detail.description || '哔哩哔哩 UP 主',
          headerActions: detail.tracks.length
            ? [{ id: 'playCached', label: '播放全部', iconName: 'play', isPrimary: true, payload: { key: cacheKey, index: 0 } }]
            : [],
          blocks: blocks
        }
      };
    }

    if (actionId === 'openCollection') {
      const cid = String(payload.collectionId || payload.albumId || payload.playlistId || payload.id || '');
      if (!cid) return { toast: '缺少合集信息' };
      const detail = await fetchCollectionDetail(cid);
      const cacheKey = 'col_' + cid;
      biliCachedPages[cacheKey] = detail.tracks;
      if (!detail.tracks.length) {
        return {
          page: {
            id: 'bili_col_' + cid,
            title: detail.title || 'B站合集',
            subtitle: '合集加载失败或为空',
            headerActions: [],
            blocks: [{ id: 'bili_col_empty', type: 'empty_state', title: '没有加载到合集内容', subtitle: '请稍后重试' }]
          }
        };
      }
      return {
        page: {
          id: 'bili_col_' + cid,
          title: detail.title,
          subtitle: detail.author + ' · ' + detail.tracks.length + ' 个视频',
          headerActions: [
            { id: 'playCached', label: '播放全部（' + detail.tracks.length + '）', iconName: 'play', isPrimary: true, payload: { key: cacheKey, index: 0 } }
          ],
          blocks: [
            {
              id: 'bili_col_tracks_' + cid,
              type: 'media_list',
              title: detail.title,
              items: detail.tracks.map(function (track, index) {
                return {
                  id: track.id,
                  title: track.title,
                  subtitle: track.artist,
                  coverUrl: track.coverUrl,
                  actionId: 'playCached',
                  payload: { key: cacheKey, index: index },
                  presentation: track.pluginExtra && track.pluginExtra.cid
                    ? { badges: [{ text: 'BV' }] }
                    : { badges: [{ text: 'BV · 待取流' }] }
                };
              })
            }
          ]
        }
      };
    }

    if (actionId === 'playCached') {
      const tracks = biliCachedPages[String(payload.key || '')] || [];
      if (!tracks.length) return { toast: '列表已失效，请重新进入页面' };
      return {
        playTracks: tracks,
        startIndex: Math.min(Math.max(0, Number(payload.index) || 0), tracks.length - 1)
      };
    }

    if (actionId === 'resolveMv') {
      const bvid = String(payload.bvid || payload.videoId || payload.mvId || '');
      if (!bvid) return { toast: '缺少 BV 号，无法解析视频' };
      const track = {
        title: payload.title || payload.name || '',
        artist: payload.artist || '',
        coverUrl: payload.coverUrl || payload.cover || null,
        pluginExtra: { bvid: bvid, cid: payload.cid || '', aid: payload.aid || '' }
      };
      try {
        const mvStream = await resolveMvStream(track, payload.resolution);
        if (!mvStream) return { toast: 'B站没有返回可播放的视频流' };
        return { mvStream: mvStream };
      } catch (error) {
        log('error', 'MV 解析失败：' + String((error && error.message) || error));
        return { toast: '视频解析失败：' + String((error && error.message) || error) };
      }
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
    if (actionId === 'openBiliComments' || actionId === 'biliComments' || actionId === 'refreshComments' || actionId === 'biliCommentsPage') {
      let track = payload.track || payload.biliTrack || pendingCommentTrack;
      if (!track) {
        try {
          const state = await host.player.getState();
          track = state && state.track;
        } catch (_) {}
      }
      if (!track) return { toast: '当前没有正在播放的歌曲' };
      const page = await buildCommentsPage(track, payload.page || 1, payload.sort);
      if (actionId === 'refreshComments' || actionId === 'biliCommentsPage') {
        return { page: page, replacePage: true };
      }
      return { page: page };
    }
    if (actionId === 'toggleIntro') {
      // 块级按钮回传的参数可能被包一层 payload，也可能只带块信息，这里逐层兜底。
      const inner = (payload && (payload.payload || payload)) || {};
      let tr = inner.track || payload.track;
      if (!tr) {
        try {
          const state = await host.player.getState();
          tr = state && state.track;
        } catch (_) {}
      }
      if (!tr) tr = pendingCommentTrack;
      if (!tr) return { toast: '没拿到视频信息' };
      const aidKey = String((tr && (tr.aid || tr.id)) || '');
      const next = !introOpen(aidKey);
      setIntroOpen(aidKey, next);
      const st = readCommentState();
      const page = await buildCommentsPage(tr, inner.page || payload.page || st.page, inner.sort || payload.sort || st.sort);
      return { toast: next ? '已展开简介' : '已收起简介', page: page, replacePage: true };
    }
    if (actionId === 'commentNoop') {
      return { toast: '' };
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
    if (actionId === 'playSingleTrack') {
      const tr = payload.track;
      if (tr && tr.id) return { playTracks: [tr], startIndex: 0 };
      const bvid = String(payload.bvid || '');
      if (!bvid) return null;
      return { playTracks: [{ id: SOURCE + ':' + bvid, sourceId: SOURCE,
        title: String(payload.title || bvid), artist: String(payload.artist || '哔哩哔哩'),
        pluginExtra: { bvid: bvid, cid: payload.cid ? String(payload.cid) : '' } }], startIndex: 0 };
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

// V5: 统一 B 站首页与曲库卡片封面比例；保留现有 hero、分类与播放入口
(function(p){if(!p||p.__officialHomeV5)return;p.__officialHomeV5=true;function polish(blocks){if(!Array.isArray(blocks))return blocks;blocks.forEach(function(b){if(b&&Array.isArray(b.items))b.items.forEach(function(it){if(it&&it.coverUrl)it.presentation=Object.assign({},it.presentation||{},{coverShape:'square'});});});return blocks;}if(typeof p.getHomeSections==='function'){var h=p.getHomeSections.bind(p);p.getHomeSections=async function(){var a=await h();return polish(a);};}if(typeof p.getLibraryPage==='function'){var g=p.getLibraryPage.bind(p);p.getLibraryPage=async function(args){var page=await g(args);if(page&&page.blocks)polish(page.blocks);return page;};}})(globalThis.sollinPlugin);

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
  // FIX-BACK-CACHE: 返回类动作有副作用（会弹页面栈），且 actionId/payload 恒定
  // → 缓存键完全相同。若缓存其结果，第二次点返回会命中缓存、页面原地不动。
  function isNavAction(action){return /back|nav|goback/i.test(String(action||''));}
  if(typeof p.invokeAction==='function'){
    var originalAction=p.invokeAction.bind(p);
    p.invokeAction=async function(args){
      var action=String(args&&(args.actionId||args.id)||''), payload=(args&&args.payload)||{};
      if(isMutation(action))clear();
      if(isNavAction(action))return await originalAction(args);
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
