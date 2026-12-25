/// <reference path="../sdk-types/index.d.ts" />

// 喜马拉雅听书 · Sollin V3 插件
// 数据面全部走 2026-12 实测可用的接口：
//   · 专辑 + 章节：mobile.ximalaya.com/mobile/others/ca/album/track/<id>/true/<page>/<size>（真页码）
//   · 声音详情：m.ximalaya.com/m-revision/page/track/queryTrackPage
//   · 账号 / VIP：m.ximalaya.com/m-revision/common/user/queryUserInfo
//   · 搜索：www.ximalaya.com/revision/search（core=album|track，免登录）
//   · 取流：pc.ximalaya.com（明文 src）+ mobile-playpage baseInfo（AES-128-ECB 解密）
// 登录只保存一份 Cookie（1&_token）。VIP 权益完全由喜马拉雅服务端判定，插件不伪造、不绕过。

const SOURCE = 'ximalaya';
const PLUGIN_NAME = '喜马拉雅听书';
const PLUGIN_VERSION = '3.0.2';
const PAGE_REV = '20261215H';

// 统一配色：私有 DSL 需具体色值，集中定义便于一致维护，消除近似灰阶的割裂感。
const C = {
  text: '#FFFFFF',
  textSub: '#C7C7CC',
  textMuted: '#AEAEB2',
  textDim: '#8E8E93',
  accent: '#FF8A00',
  accentStrong: '#FF6A00',
  surface: '#2C2C2E',
  surfaceAlt: '#242426',
  control: '#3A3A3C',
  accentWash: '#33291F',
  danger: '#E5484D',
  info: '#3A7BD5'
};

const HOST_ALBUM = 'https://mobile.ximalaya.com';
const HOST_M = 'https://m.ximalaya.com';
const HOST_PC = 'https://pc.ximalaya.com';
const HOST_WEB = 'https://www.ximalaya.com';
const REFERER = 'https://www.ximalaya.com/';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const PAGE_SIZE = 30;
const SEARCH_PAGE_SIZE = 20;
// PAGER-V2：换页与返回入口统一成网易云那套。
//   返回入口只保留 1 个：默认放页头 headerActions（宿主原生返回位），页内「← 返回…」芯片关闭。
//   设置项 backInHeader 置 false 可一键回退旧行为（页内芯片 + 页头不放返回），
//   用于适配不渲染 headerActions 的宿主；两种模式互斥，不会同时出现两个返回。
//   长列表换页由文件末尾的 V3-UI-PAGER wrapper 就地完成，不再压新页面。
function backInHeader() {
  const v = setting('backInHeader', '');
  if (v === '' || v === undefined || v === null) return true;
  return !(v === false || v === 'false' || v === 0 || v === '0');
}
const AES_KEY = 'aaad3e4fd540b0f79dca95606e72bf93';
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const KV_LAST = 'xm_last_v1';
const KV_SHELF = 'xm_shelf_v1';
const KV_HISTORY = 'xm_history_v1';
const KV_EXPANDED = 'xm_intro_open_v1';
const KV_ACCT_MENU = 'xm_acct_menu_v1';

// 宿主 KV 为异步：模块加载即预读种子，setting/readJson 保持同步签名、读 memo。
const XY_KV_KEYS = [KV_LAST, KV_SHELF, KV_HISTORY, KV_EXPANDED, KV_ACCT_MENU, 'quality', 'backInHeader'];
const xyKvMemo = Object.create(null);
const xyKvSeed = Promise.all(
  XY_KV_KEYS.map((k) =>
    Promise.resolve()
      .then(() => host.storage.kvGet(k))
      .then((v) => { if (v !== undefined && v !== null && v !== '') xyKvMemo[k] = v; })
      .catch(() => {}),
  ),
);

// 首页频道：走喜马拉雅官方分类接口（免登录，一次可取 100 张专辑）
const CHANNELS = [
  { id: 'ch_yousheng', label: '有声书', code: 'youshengshu', iconName: 'book' },
  { id: 'ch_xs', label: '相声评书', code: 'xiangsheng', iconName: 'mic' },
  { id: 'ch_child', label: '儿童', code: 'ertong', iconName: 'star' },
  { id: 'ch_history', label: '历史', code: 'lishi', iconName: 'clock' },
  { id: 'ch_music', label: '音乐', code: 'yinyue', iconName: 'music' },
  { id: 'ch_fun', label: '娱乐', code: 'yule', iconName: 'sparkles' }
];

// 未登录时首页的精选位：都是喜马拉雅公开可听的整张免费专辑
const FEATURED_ALBUM_IDS = ['248003', '25594547', '3096030', '7719808'];

// 首页「发现分类」四类：走官方榜单/分类接口，免登录；均不绕过付费权益。
// hot  = category/v2/albums sort=0（播放量降序，实测有效）
// free = revision/rank/getRankList.freeAlbumRank（免费经典榜，旧 rank 接口的下线替代）
// paid = revision/rank/getRankList.paidAlbumRank（付费畅销榜）
// new  = category/v2/albums sort=1（官方默认/更新混合排序；官方无干净的「最新上架」榜，近似处理）
const RANK_TABS = [
  { id: 'hot', label: '最热', subtitle: '按播放量', code: 'youshengshu', sort: 0 },
  { id: 'free', label: '免费', subtitle: '免费经典榜', rankKey: 'freeAlbumRank' },
  { id: 'paid', label: '付费', subtitle: '付费畅销榜', rankKey: 'paidAlbumRank' },
  { id: 'new', label: '最近更新', subtitle: '官方推荐排序', code: 'youshengshu', sort: 1 }
];
const RANK_CACHE_MS = 5 * 60 * 1000;
// 分类接口 pageSize 可到 100（实测）；榜单接口 pageSize 无效、每页固定 10 条但 pageNum 翻页有效。
const RANK_CAT_SIZE = 60;          // 分类接口单次拉取条数
const RANK_RANK_PAGES = 6;         // 榜单接口合并前 6 页（10 条/页 → 约 60 条）
const RANK_VIEW_SIZE = 24;         // 页面每页展示条数
const RANK_MAX_ITEMS = 60;         // 单类最多保留条数（去重后）
// 搜索页空态的热门词：覆盖有声书、相声、评书、儿童、悬疑
const HOT_KEYWORDS = ['三体', '郭德纲', '盗墓笔记', '单田芳', '睡前故事', '斗罗大陆'];

const ACCOUNT_CACHE_MS = 5 * 60 * 1000;
const ALBUM_CACHE_MS = 3 * 60 * 1000;

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function log(level, message) {
  try {
    host.log(level, String(message), SOURCE);
  } catch (_) {}
}

function nowMs() {
  return Date.now();
}

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, Math.max(0, Number(ms) || 0));
  });
}

function setting(key, fallback) {
  const value = xyKvMemo[key];
  if (value === undefined || value === null || value === '') return fallback;
  return value;
}

function readJson(key, fallback) {
  const raw = xyKvMemo[key];
  if (!raw) return fallback;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

function writeJson(key, value) {
  const s = JSON.stringify(value);
  xyKvMemo[key] = s;
  try {
    host.storage.kvSet(key, s);
  } catch (_) {}
}

function decodeEntities(input) {
  let text = String(input == null ? '' : input);
  for (let round = 0; round < 3; round++) {
    const before = text;
    text = text
      .replace(/&#(\d+);/g, function (_, code) {
        const n = Number(code);
        return n >= 32 ? String.fromCodePoint(n) : '';
      })
      .replace(/&#x([0-9a-f]+);/gi, function (_, code) {
        const n = parseInt(code, 16);
        return n >= 32 ? String.fromCodePoint(n) : '';
      })
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    if (text === before) break;
  }
  return text;
}

function plainText(input) {
  return decodeEntities(String(input == null ? '' : input).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function trimText(input, max) {
  const text = String(input == null ? '' : input);
  const limit = Math.max(1, Number(max) || 40);
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
}

function fixImage(url) {
  let u = String(url == null ? '' : url).trim();
  if (!u) return '';
  if (u.indexOf('//') === 0) u = 'https:' + u;
  if (u.indexOf('http://') === 0) u = 'https://' + u.slice(7);
  // 喜马拉雅图片字段常返回相对路径（storages/... 或 groupN/...），补全官方域名；
  // 与仓库 2.1.1 保持一致，避免传给宿主非 HTTPS 地址导致"需要有效的 HTTPS 媒体地址"。
  if (/^(storages\/|group\d+\/)/i.test(u)) u = 'https://imagev2.xmcdn.com/' + u;
  return u.slice(0, 8).toLowerCase() === 'https://' ? u : '';
}

function coverOfPhoto(photo) {
  const p = photo || {};
  return fixImage(
    p.coverLarge || p.coverWebLarge || p.coverMiddle || p.cover || p.coverPath || p.coverOrigin || ''
  );
}

function formatDuration(ms) {
  const total = Math.round((Number(ms) || 0) / 1000);
  if (!total) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = function (n) {
    return n < 10 ? '0' + n : String(n);
  };
  return h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
}

function formatCount(value) {
  const n = Number(value) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return n ? String(n) : '';
}

function albumTitleOf(title) {
  const t = plainText(title);
  if (!t) return '未命名专辑';
  return /^《/.test(t) ? t : '《' + t + '》';
}

// ---------------------------------------------------------------------------
// Cookie
// ---------------------------------------------------------------------------

function parseCookieInput(raw) {
  let text = String(raw || '').trim();
  if (!text) return { cookie: '', uid: '' };
  text = text.replace(/^\s*cookie\s*[:：]\s*/i, '');
  let uid = '';
  let token = '';
  const tokenMatch = text.match(/1&_token=([^;]+)/);
  if (tokenMatch) token = tokenMatch[1].trim();
  const uidMatch = text.match(/1&_uid=([^;]+)/);
  if (uidMatch) uid = uidMatch[1].trim();
  if (token && !uid) {
    const parts = token.split('&');
    if (parts.length >= 2) uid = parts[0];
  }
  if (!token) {
    const bare = text.match(/(\d{4,})\s*&\s*([A-Za-z0-9._-]{8,})/);
    if (bare) {
      uid = bare[1];
      token = bare[1] + '&' + bare[2];
    }
  }
  if (!token) return { cookie: '', uid: '' };
  const cookie = '1&_token=' + token + (uid ? '; 1&_uid=' + uid : '');
  return { cookie: cookie, uid: String(uid || '') };
}

async function getCookie() {
  try {
    const value = await host.storage.secretGet('cookie');
    if (!value) return '';
    return parseCookieInput(value).cookie;
  } catch (_) {
    return '';
  }
}

async function saveCookie(raw) {
  const parsed = parseCookieInput(raw);
  if (!parsed.cookie) return { ok: false, message: '没有识别到 1&_token，请复制完整 Cookie' };
  await host.storage.secretSet('cookie', parsed.cookie);
  accountCache = null;
  return { ok: true, uid: parsed.uid };
}

async function clearCookie() {
  try {
    await host.storage.secretDelete('cookie');
  } catch (_) {}
  accountCache = null;
}

async function cookieUid() {
  const cookie = await getCookie();
  if (!cookie) return '';
  const m = cookie.match(/1&_uid=([^;]+)/);
  if (m) return m[1].trim();
  const t = cookie.match(/1&_token=(\d+)&/);
  return t ? t[1] : '';
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

async function httpJson(url, options) {
  const opts = options || {};
  const headers = {
    'User-Agent': UA,
    Referer: REFERER,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
  };
  const extra = opts.headers || {};
  for (const key in extra) {
    if (Object.prototype.hasOwnProperty.call(extra, key)) headers[key] = extra[key];
  }
  if (opts.withCookie !== false) {
    const cookie = opts.cookie !== undefined ? String(opts.cookie || '') : await getCookie();
    if (cookie) headers.Cookie = cookie;
  }
  const request = {
    url: url,
    method: opts.method || 'GET',
    headers: headers,
    timeoutMs: opts.timeoutMs || 15000
  };
  let lastError = null;
  const tries = opts.retry === false ? 1 : 2;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const resp = await host.net.request(request);
      let body = resp && resp.body;
      if (!body || typeof body !== 'object') {
        try {
          body = JSON.parse((resp && resp.bodyText) || '{}');
        } catch (_) {
          body = {};
        }
      }
      return {
        status: Number((resp && (resp.statusCode || resp.status)) || 0),
        body: body || {},
        text: String((resp && (resp.bodyText || resp.text)) || ''),
        headers: (resp && resp.headers) || {},
        url: String((resp && (resp.url || resp.finalUrl || resp.responseUrl)) || '')
      };
    } catch (error) {
      lastError = error;
      if (attempt + 1 < tries) await sleep(500);
    }
  }
  throw new Error('网络连接失败：' + String((lastError && lastError.message) || lastError));
}

function buildUrl(base, path, params) {
  const data = params || {};
  const pairs = [];
  Object.keys(data).forEach(function (key) {
    const value = data[key];
    if (value === undefined || value === null || value === '') return;
    pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  });
  return base + path + (pairs.length ? '?' + pairs.join('&') : '');
}

function needLoginError() {
  const error = new Error('需要登录喜马拉雅账号');
  error.code = 401;
  return error;
}

// ---------------------------------------------------------------------------
// AES-128-ECB 解密（playUrlList 里的 url 字段）
// ---------------------------------------------------------------------------

const SBOX = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];

const INV_SBOX = (function () {
  const table = new Array(256);
  for (let i = 0; i < 256; i++) table[SBOX[i]] = i;
  return table;
})();

const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function xtime(a) {
  return ((a << 1) ^ (a & 0x80 ? 0x11b : 0)) & 0xff;
}

function gfMul(a, b) {
  let r = 0;
  let x = a & 0xff;
  let y = b & 0xff;
  while (y) {
    if (y & 1) r ^= x;
    x = xtime(x);
    y >>= 1;
  }
  return r & 0xff;
}

function expandKey(key) {
  const w = new Array(176);
  for (let i = 0; i < 16; i++) w[i] = key[i];
  for (let i = 16; i < 176; i += 4) {
    let t0 = w[i - 4];
    let t1 = w[i - 3];
    let t2 = w[i - 2];
    let t3 = w[i - 1];
    if (i % 16 === 0) {
      const tmp = t0;
      t0 = SBOX[t1] ^ RCON[i / 16 - 1];
      t1 = SBOX[t2];
      t2 = SBOX[t3];
      t3 = SBOX[tmp];
    }
    w[i] = w[i - 16] ^ t0;
    w[i + 1] = w[i - 15] ^ t1;
    w[i + 2] = w[i - 14] ^ t2;
    w[i + 3] = w[i - 13] ^ t3;
  }
  return w;
}

function invShiftRows(s) {
  const row1 = [s[1], s[5], s[9], s[13]];
  s[1] = row1[3];
  s[5] = row1[0];
  s[9] = row1[1];
  s[13] = row1[2];
  const row2 = [s[2], s[6], s[10], s[14]];
  s[2] = row2[2];
  s[6] = row2[3];
  s[10] = row2[0];
  s[14] = row2[1];
  const row3 = [s[3], s[7], s[11], s[15]];
  s[3] = row3[1];
  s[7] = row3[2];
  s[11] = row3[3];
  s[15] = row3[0];
}

function decryptBlock(input, w) {
  const s = input.slice();
  for (let i = 0; i < 16; i++) s[i] ^= w[160 + i];
  for (let round = 9; round >= 1; round--) {
    invShiftRows(s);
    for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
    for (let i = 0; i < 16; i++) s[i] ^= w[round * 16 + i];
    for (let c = 0; c < 4; c++) {
      const a0 = s[c * 4];
      const a1 = s[c * 4 + 1];
      const a2 = s[c * 4 + 2];
      const a3 = s[c * 4 + 3];
      s[c * 4] = gfMul(a0, 14) ^ gfMul(a1, 11) ^ gfMul(a2, 13) ^ gfMul(a3, 9);
      s[c * 4 + 1] = gfMul(a0, 9) ^ gfMul(a1, 14) ^ gfMul(a2, 11) ^ gfMul(a3, 13);
      s[c * 4 + 2] = gfMul(a0, 13) ^ gfMul(a1, 9) ^ gfMul(a2, 14) ^ gfMul(a3, 11);
      s[c * 4 + 3] = gfMul(a0, 11) ^ gfMul(a1, 13) ^ gfMul(a2, 9) ^ gfMul(a3, 14);
    }
  }
  invShiftRows(s);
  for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]] ^ w[i];
  return s;
}

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function b64urlToBytes(str) {
  const clean = String(str || '').replace(/[^A-Za-z0-9\-_]/g, '');
  const out = [];
  let bits = '';
  for (let i = 0; i < clean.length; i++) {
    const v = B64URL.indexOf(clean[i]);
    if (v < 0) continue;
    bits += v.toString(2).padStart(6, '0');
  }
  const usable = bits.length - (bits.length % 8);
  for (let i = 0; i < usable; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return out;
}

function utf8Decode(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b < 0xe0 && i < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (b < 0xf0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    } else if (i + 2 < bytes.length) {
      const cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      const v = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    }
  }
  return out;
}

function aesDecryptLink(link) {
  try {
    const key = [];
    for (let i = 0; i < 32; i += 2) key.push(parseInt(AES_KEY.slice(i, i + 2), 16));
    const w = expandKey(key);
    const ct = b64urlToBytes(link);
    if (!ct.length || ct.length % 16 !== 0) return '';
    let plain = [];
    for (let off = 0; off < ct.length; off += 16) {
      plain = plain.concat(decryptBlock(ct.slice(off, off + 16), w));
    }
    const pad = plain[plain.length - 1];
    if (pad > 0 && pad <= 16 && pad <= plain.length) plain = plain.slice(0, plain.length - pad);
    const text = utf8Decode(plain);
    return /^https?:\/\//i.test(text) ? text : '';
  } catch (error) {
    log('warn', '音频地址解密失败：' + String((error && error.message) || error));
    return '';
  }
}

// ---------------------------------------------------------------------------
// 数据模型
// ---------------------------------------------------------------------------

function albumBadge(raw) {
  const a = raw || {};
  if (a.isVipFree) return { text: 'VIP畅听', color: C.accent };
  if (a.isPaid) return { text: '付费', color: C.danger };
  return null;
}

function albumModel(raw) {
  const a = raw || {};
  const albumId = String(a.albumId || a.id || '');
  if (!albumId) return null;
  return {
    albumId: albumId,
    title: plainText(a.title || a.albumTitle || ''),
    cover: coverOfPhoto(a),
    anchorName: plainText(a.nickname || a.anchorNickName || (a.user && a.user.nickname) || a.anchorName || ''),
    anchorId: String(a.uid || a.anchorUid || (a.user && a.user.uid) || ''),
    trackCount: Number(a.tracks || a.trackCount || a.includeTrackCount || 0) || 0,
    playCount: Number(a.playTimes || a.playCount || 0) || 0,
    intro: plainText(a.intro || a.shortIntro || a.albumIntro || ''),
    isPaid: Boolean(a.isPaid),
    isVipFree: Boolean(a.isVipFree),
    vipFreeType: Number(a.vipFreeType || 0) || 0,
    isFinished: Number(a.isFinished || 0) || 0,
    categoryName: plainText(a.categoryName || ''),
    badge: albumBadge(a)
  };
}

function trackModel(raw, album) {
  const t = raw || {};
  const trackId = String(t.trackId || t.id || '');
  if (!trackId) return null;
  const alb = album || {};
  const duration = Number(t.duration || 0) || 0;
  return {
    id: SOURCE + ':track:' + trackId,
    sourceId: SOURCE,
    title: plainText(t.title || t.trackName || ''),
    artist: plainText(alb.anchorName || t.nickname || t.albumTitle || '喜马拉雅'),
    albumTitle: plainText(alb.title || t.albumTitle || ''),
    durationMs: duration * 1000,
    coverUrl: coverOfPhoto(t) || alb.cover || '',
    pluginExtra: {
      trackId: trackId,
      albumId: String(t.albumId || alb.albumId || ''),
      albumTitle: plainText(alb.title || t.albumTitle || ''),
      anchorName: plainText(alb.anchorName || t.nickname || ''),
      durationSec: duration,
      orderNo: Number(t.orderNo || t.orderNum || 0) || 0,
      isPaid: Boolean(t.isPaid),
      isFree: Boolean(t.isFree),
      isSample: Boolean(t.isSample),
      vipFirstStatus: Number(t.vipFirstStatus || 0) || 0,
      paidType: Number(t.paidType || 0) || 0,
      playtimes: Number(t.playtimes || 0) || 0,
      createdAt: Number(t.createdAt || 0) || 0,
      intro: plainText(t.intro || '')
    }
  };
}

// 章节权益标签：免费 / 付费。喜马拉雅章节接口里：
//   · 付费专辑的免费集：isPaid=true, isFree=true（playUrl 常已下发）
//   · 付费专辑的付费集：isPaid=true, isFree=false
//   · 免费专辑的章节：isPaid=false，isFree 缺失或 null
// 之前只给「isPaid && !isFree」标了「付费」，导致免费集没有任何标注，
// 而 isFree=true 的整本免费试听/免费版专辑更是整页都不显示标签；现按 isFree/isPaid 逐集标注。
function trackAccessLabel(extra, album) {
  const e = extra || {};
  if (e.isFree === true) return '免费';
  if (e.isPaid === true) return '付费';
  return '免费';
}

function isXmTrack(track) {
  if (!track) return false;
  if (String(track.sourceId || '') === SOURCE) return true;
  return String(track.id || '').indexOf(SOURCE + ':') === 0;
}

function trackIdOf(track) {
  const extra = (track && track.pluginExtra) || {};
  if (extra.trackId) return String(extra.trackId);
  const m = String((track && track.id) || '').match(/(\d{3,})/);
  return m ? m[1] : '';
}

function albumIdOf(track) {
  const extra = (track && track.pluginExtra) || {};
  return String(extra.albumId || '');
}

// ---------------------------------------------------------------------------
// 接口
// ---------------------------------------------------------------------------

const memoryCache = {};
let accountCache = null;
let accountCacheAt = 0;

function cacheGet(key, ttl) {
  const hit = memoryCache[key];
  if (hit && nowMs() - hit.at < ttl) return hit.value;
  return null;
}

function cacheSet(key, value) {
  memoryCache[key] = { at: nowMs(), value: value };
}

function albumListOf(box) {
  const list = (box && (box.list || box.albums)) || [];
  if (!Array.isArray(list)) return [];
  return list
    .map(function (item) {
      return albumModel(item);
    })
    .filter(function (item) {
      return item && item.albumId && item.title;
    });
}

// V12: 同一专辑窗口/页码的并发加载共享同一个 Promise；只合并进行中的请求，不缓存失败结果。
const xmAlbumInflight = Object.create(null);
function xmShareAlbumRequest(key, factory) {
  if (xmAlbumInflight[key]) return xmAlbumInflight[key];
  const task = Promise.resolve().then(factory);
  xmAlbumInflight[key] = task;
  return task.then(function(value) {
    if (xmAlbumInflight[key] === task) delete xmAlbumInflight[key];
    return value;
  }, function(error) {
    if (xmAlbumInflight[key] === task) delete xmAlbumInflight[key];
    throw error;
  });
}

// 喜马拉雅专辑接口的 pageId 在 2026-12 已不生效（永远返回第 1 批），
// 但 trackId 可当游标用：带上 trackId 会返回包含该集的一段窗口。翻页据此实现。
const ALBUM_WINDOW = 100;
const ALBUM_PAGE = 30;

async function fetchAlbumWindow(albumId, cursorTrackId) {
  return fetchAlbumWindowSized(albumId, cursorTrackId, ALBUM_WINDOW);
}

// 兼容旧调用：第 1 批 100 集
async function fetchAlbum(albumId) {
  return fetchAlbumWindow(albumId, '');
}

function trackIndexOf(list, trackId) {
  const id = String(trackId || '');
  if (!id) return -1;
  for (let i = 0; i < list.length; i++) {
    if (String(list[i].pluginExtra.trackId) === id) return i;
  }
  return -1;
}

function pageEndOf(orderNo, size) {
  return Math.ceil(orderNo / size) * size;
}

function pickSizeForNext(orderNo, need) {
  const candidates = [100, 99, 98, 97, 96, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 31];
  for (let i = 0; i < candidates.length; i++) {
    const p = candidates[i];
    if (orderNo % p === 0) continue;
    if (pageEndOf(orderNo, p) - orderNo >= need) return p;
  }
  return 0;
}

function pickSizeForPrev(orderNo, need) {
  const candidates = [100, 90, 80, 70, 60, 50, 40, 31, 20];
  for (let i = 0; i < candidates.length; i++) {
    const p = candidates[i];
    const end = pageEndOf(orderNo, p);
    const startIdx = end - p + 1;
    if (startIdx >= 1 && orderNo - startIdx >= need) return p;
  }
  return 0;
}

function orderOfTrack(track) {
  const extra = (track && track.pluginExtra) || {};
  return Number(extra.orderNo || 0) || 0;
}

// 取 cursor 之后的 count 集（不含 cursor）。服务端按「集号 / pageSize」对齐分页，
// 所以这里反推一个 pageSize，把窗口末尾推到 cursor 之后至少 count 集。
async function collectTracksAfter(albumId, cursorId, cursorOrder, count) {
  let out = [];
  let curId = String(cursorId || '');
  let curOrder = Number(cursorOrder || 0) || 0;
  for (let guard = 0; guard < 5 && out.length < count; guard++) {
    const size = pickSizeForNext(curOrder, count) || 100;
    const info = await fetchAlbumWindowSized(albumId, curId, size);
    const idx = trackIndexOf(info.tracks, curId);
    if (idx < 0) break;
    const rest = info.tracks.slice(idx + 1);
    if (!rest.length) break;
    for (let i = 0; i < rest.length && out.length < count; i++) out.push(rest[i]);
    if (out.length >= count) break;
    const tail = info.tracks[info.tracks.length - 1];
    const tailOrder = orderOfTrack(tail);
    if (!tailOrder || tailOrder <= curOrder) break;
    curId = String(tail.pluginExtra.trackId);
    curOrder = tailOrder;
  }
  return out.slice(0, count);
}

// 取 cursor 之前的 count 集（不含 cursor）
async function collectTracksBefore(albumId, cursorId, cursorOrder, count) {
  let out = [];
  let curId = String(cursorId || '');
  let curOrder = Number(cursorOrder || 0) || 0;
  for (let guard = 0; guard < 5 && out.length < count; guard++) {
    const size = pickSizeForPrev(curOrder, count) || 100;
    const info = await fetchAlbumWindowSized(albumId, curId, size);
    const idx = trackIndexOf(info.tracks, curId);
    if (idx <= 0) break;
    const head = info.tracks.slice(0, idx);
    out = head.concat(out);
    if (out.length >= count) break;
    const first = info.tracks[0];
    const firstOrder = orderOfTrack(first);
    if (!firstOrder || firstOrder >= curOrder) break;
    curId = String(first.pluginExtra.trackId);
    curOrder = firstOrder;
  }
  return out.slice(-count);
}

async function fetchAlbumWindowSized(albumId, cursorTrackId, size) {
  const key = 'win:' + albumId + ':' + (cursorTrackId || 'head') + ':' + size;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;
  return xmShareAlbumRequest('window:' + key, function() {
    return fetchAlbumWindowSizedUnshared(albumId, cursorTrackId, size);
  });
}

async function fetchAlbumWindowSizedUnshared(albumId, cursorTrackId, size) {
  const key = 'win:' + albumId + ':' + (cursorTrackId || 'head') + ':' + size;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;
  const params = { albumId: albumId, pageSize: size, device: 'pc' };
  if (cursorTrackId) params.trackId = cursorTrackId;
  const res = await httpJson(buildUrl(HOST_ALBUM, '/mobile/v1/album', params), { timeoutMs: 18000 });
  const body = res.body || {};
  if (Number(body.ret) !== 0 || !body.data) throw new Error(String(body.msg || '专辑加载失败'));
  const data = body.data;
  const album = albumModel(data.album) || { albumId: String(albumId), title: '', cover: '', anchorName: '' };
  album.anchorAlbums = albumListOf((data.anchorOtherAlbums && data.anchorOtherAlbums.albums) || {});
  const tracksBox = data.tracks || {};
  const list = Array.isArray(tracksBox.list) ? tracksBox.list : [];
  const info = {
    album: album,
    raw: data.album || {},
    loginUser: data.loginUser || null,
    tracks: list
      .map(function (t) {
        return trackModel(t, album);
      })
      .filter(Boolean),
    totalCount: Number(tracksBox.totalCount || album.trackCount || 0) || 0
  };
  cacheSet(key, info);
  return info;
}

// 官方章节接口（移动端播放页用的那个）：page 是真页码，1 起，返回整本 totalCount 与 maxPageId。
// 2026-12 实测《第九特区》2813 集：每页 30 集，可精确翻到第 94 页（23 集），页间无重叠、无缺口。
async function fetchAlbumPaged(albumId, page, size) {
  const pageNo = Math.max(1, Number(page) || 1);
  const pageSize = Math.max(1, Number(size) || ALBUM_PAGE);
  const key = 'paged:' + albumId + ':' + pageNo + ':' + pageSize;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;
  return xmShareAlbumRequest('paged:' + key, function() {
    return fetchAlbumPagedUnshared(albumId, pageNo, pageSize);
  });
}

async function fetchAlbumPagedUnshared(albumId, page, size) {
  const pageNo = Math.max(1, Number(page) || 1);
  const pageSize = Math.max(1, Number(size) || ALBUM_PAGE);
  const key = 'paged:' + albumId + ':' + pageNo + ':' + pageSize;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;

  const res = await httpJson(
    HOST_ALBUM +
      '/mobile/others/ca/album/track/' +
      encodeURIComponent(albumId) +
      '/true/' +
      pageNo +
      '/' +
      pageSize,
    { timeoutMs: 18000, headers: { 'User-Agent': MOBILE_UA, Referer: REFERER } }
  );
  const body = res.body || {};
  if (!body.album || !body.tracks) throw new Error(String(body.msg || '章节加载失败'));

  const album =
    albumModel(body.album) || { albumId: String(albumId), title: '', cover: '', anchorName: '' };
  const tracksBox = body.tracks || {};
  const list = Array.isArray(tracksBox.list) ? tracksBox.list : [];
  const total = Number(tracksBox.totalCount || album.trackCount || 0) || 0;
  const maxPage = Math.max(
    1,
    Number(tracksBox.maxPageId || 0) || (total ? Math.ceil(total / pageSize) : pageNo)
  );
  const info = {
    album: album,
    raw: body.album || {},
    tracks: list
      .map(function (t) {
        return trackModel(t, album);
      })
      .filter(Boolean),
    totalCount: total,
    maxPage: maxPage,
    pageNo: pageNo,
    pageSize: pageSize
  };
  cacheSet(key, info);
  return info;
}

async function fetchTrackDetail(trackId) {
  const key = 'track:' + trackId;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;

  const res = await httpJson(
    HOST_M + '/m-revision/page/track/queryTrackPage/' + encodeURIComponent(trackId) + '?pageSize=1',
    { timeoutMs: 15000 }
  );
  const body = res.body || {};
  if (Number(body.ret) !== 0 || !body.data) throw new Error(String(body.msg || '声音详情加载失败'));

  const detail = body.data.trackDetailInfo || {};
  const trackInfo = detail.trackInfo || {};
  const playInfo = detail.playInfo || {};
  const albumInfo = (body.data.albumDetailInfo && body.data.albumDetailInfo.albumInfo) || {};

  const result = {
    trackId: String(trackInfo.id || trackId),
    title: plainText(trackInfo.title || ''),
    intro: plainText(trackInfo.intro || ''),
    duration: Number(trackInfo.duration || 0) || 0,
    isPaid: Boolean(trackInfo.isPaid),
    isFree: Boolean(trackInfo.isFree),
    sampleDuration: Number(trackInfo.sampleDuration || 0) || 0,
    userPermission: playInfo.userPermission === true,
    albumId: String(trackInfo.albumId || ''),
    albumTitle: plainText(trackInfo.albumTitle || albumInfo.title || ''),
    albumVipPayType: Number(body.data.albumVipPayType || 0) || 0,
    albumPayType: Number(body.data.albumPayType || 0) || 0,
    cover: fixImage(trackInfo.cover || '')
  };
  cacheSet(key, result);
  return result;
}

async function fetchUserInfo(uid) {
  const id = String(uid || '');
  if (!id) return null;
  const res = await httpJson(
    HOST_M + '/m-revision/common/user/queryUserInfo/' + encodeURIComponent(id),
    { timeoutMs: 12000 }
  );
  const body = res.body || {};
  if (Number(body.ret) !== 0 || !body.data) return null;
  const user = body.data.userInfo || {};
  return {
    uid: String(user.id || id),
    nickname: plainText(user.nickname || ''),
    avatar: fixImage(user.logo || user.avatar || ''),
    isVip: Boolean(user.isVip),
    signature: plainText(user.personalSignature || '')
  };
}

// 主播主页：官方用户接口一次性给出个人资料 + 公开专辑列表
async function fetchAnchorAlbums(uid, page, size) {
  const id = String(uid || '');
  if (!id) return { albums: [], total: 0, user: null };
  const key = 'anchor:' + id + ':' + page + ':' + size;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;

  const res = await httpJson(
    buildUrl(HOST_WEB, '/revision/user', {
      uid: id,
      page: Math.max(1, Number(page) || 1),
      pageSize: Math.max(1, Number(size) || 20)
    }),
    { timeoutMs: 15000, headers: { 'User-Agent': UA, Referer: REFERER } }
  );
  const body = res.body || {};
  if (Number(body.ret) !== 200 || !body.data) throw new Error(String(body.msg || '主播主页加载失败'));
  const data = body.data || {};
  const pub = data.pubPageInfo || {};
  const list = Array.isArray(pub.pubInfoList) ? pub.pubInfoList : [];
  const result = {
    user: {
      uid: String(data.uid || id),
      nickname: plainText(data.nickname || ''),
      avatar: fixImage(data.logoPic || data.smallPic || ''),
      isVip: Boolean(data.isVip)
    },
    albums: list
      .map(function (item) {
        return albumModel(item);
      })
      .filter(Boolean),
    total: Number(pub.totalCount || list.length) || list.length
  };
  cacheSet(key, result);
  return result;
}

// ---------------------------------------------------------------------------
// 扫码登录（走 passport 官方二维码通道，权益仍由账号本人决定）
// ---------------------------------------------------------------------------

const QR_HOST = 'https://passport.ximalaya.com';
const QR_REFERER = 'https://passport.ximalaya.com/page/web/login';
const QR_TTL_MS = 8 * 60 * 1000;
const QR_SESSIONS = new Map();
// 二维码内容模板：qrId 之外的片段在实测中 3/3 稳定，宿主拿到 qrData 自行渲染成二维码
const QR_TAIL = '/qrcode-7172636f6465?to=%E5%96%9C%E9%A9%AC%E6%8B%89%E9%9B%85WEB';

function qrContentOf(qrId) {
  return 'https://mobile.ximalaya.com/passport-sign-mobile/qrcode/login/' + String(qrId) + QR_TAIL;
}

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

async function genQrSession() {
  const res = await httpJson(QR_HOST + '/web/qrCode/gen?level=L', {
    withCookie: false,
    timeoutMs: 12000,
    headers: { Referer: QR_REFERER }
  });
  const body = res.body || {};
  const qrId = String(body.qrId || '');
  if (Number(body.ret) !== 0 || !qrId) throw new Error(String(body.msg || '二维码生成失败'));
  const sid = 'xmqr_' + nowMs() + '_' + Math.floor(Math.random() * 10000);
  const jar = {};
  cookieJarFromSetCookie(headerValue(res && res.headers, 'set-cookie'), jar);
  QR_SESSIONS.set(sid, { qrId: qrId, at: nowMs(), jar: jar, goneCount: 0, busy: false });
  return { sid: sid, qrId: qrId };
}

async function checkQrOnce(qrId, jar) {
  const cookie = serializeJar(jar);
  return httpJson(QR_HOST + '/web/qrCode/check/' + qrId + '/' + nowMs(), {
    withCookie: false,
    cookie: cookie,
    timeoutMs: 12000,
    retry: false,
    headers: {
      Referer: QR_REFERER,
      Origin: 'https://passport.ximalaya.com',
      'X-Requested-With': 'XMLHttpRequest',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache'
    }
  });
}

function cookieJarFromSetCookie(raw, jar) {
  const text = String(raw || '');
  if (!text) return jar;
  const parts = text.split(/,(?=\s*[A-Za-z0-9_&%$-]+=)/);
  for (let i = 0; i < parts.length; i++) {
    const seg = String(parts[i]).split(';')[0].trim();
    const eq = seg.indexOf('=');
    if (eq <= 0) continue;
    const key = seg.slice(0, eq).trim();
    const value = seg.slice(eq + 1).trim();
    if (!key) continue;
    if (!value || /^(deleted|expired)$/i.test(value)) delete jar[key];
    else jar[key] = value;
  }
  return jar;
}

function serializeJar(jar) {
  const keys = Object.keys(jar || {});
  if (!keys.length) return '';
  return keys
    .map(function (key) {
      return key + '=' + jar[key];
    })
    .join('; ');
}

function tokenFromSetCookie(raw) {
  const text = String(raw || '').replace(/&amp;/g, '&');
  if (!text) return '';
  const hit =
    text.match(/1%26_token=([^;"'\s,]+)/) || text.match(/1&_token=([^;"'\s,]+)/);
  if (!hit) return '';
  let value = hit[1].replace(/["']+$/, '').trim();
  try {
    value = decodeURIComponent(value);
  } catch (_) {}
  return value;
}

function findUidToken(node, depth) {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (!Array.isArray(node)) {
    const token = node.token || node.tokenValue || node.loginToken || node.accessToken || node.userToken;
    if (typeof token === 'string' && token.length >= 8) {
      const uid = node.uid || node.userId || node.accountId || '';
      if (uid) return { uid: String(uid), token: token };
    }
  }
  const keys = Object.keys(node);
  for (let i = 0; i < keys.length; i++) {
    const value = node[keys[i]];
    if (value && typeof value === 'object') {
      const hit = findUidToken(value, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

function pickLoginUrl(node, depth, out) {
  if (!node || depth > 5) return out;
  if (typeof node === 'string') {
    if (/^https?:\/\//i.test(node) && /(passport|www)\.ximalaya\.com/i.test(node) && node.length < 900) {
      if (out.indexOf(node) === -1) out.push(node);
    }
    return out;
  }
  if (typeof node !== 'object') return out;
  const keys = Object.keys(node);
  for (let i = 0; i < keys.length; i++) {
    const value = node[keys[i]];
    if (value && typeof value === 'object') pickLoginUrl(value, depth + 1, out);
    else if (typeof value === 'string') pickLoginUrl(value, depth + 1, out);
  }
  return out;
}

async function followLoginUrl(url, jar) {
  try {
    const res = await httpJson(url, {
      withCookie: false,
      cookie: serializeJar(jar),
      timeoutMs: 12000,
      retry: false,
      headers: { Referer: QR_REFERER }
    });
    cookieJarFromSetCookie(headerValue(res && res.headers, 'set-cookie'), jar);
    return extractQrCredential(res, (res && res.body) || {});
  } catch (_) {
    return { cookie: '', uid: '' };
  }
}

function extractQrCredential(resp, body) {
  let tokenValue = tokenFromSetCookie(headerValue(resp && resp.headers, 'set-cookie'));
  if (!tokenValue) tokenValue = tokenFromSetCookie(headerValue(resp && resp.headers, 'location'));
  if (!tokenValue) tokenValue = tokenFromSetCookie(String((resp && resp.text) || ''));
  if (!tokenValue) tokenValue = tokenFromSetCookie(String((resp && resp.url) || ''));
  if (!tokenValue) {
    const dump = JSON.stringify(body || {});
    const hit = dump.match(/(?:1%26_token|1&_token)=([^"'\\s,]{4,})/);
    if (hit) tokenValue = hit[1].replace(/["']+$/, '');
  }
  let uid = '';
  if (tokenValue) {
    const parts = tokenValue.split('&');
    if (parts.length >= 2) uid = parts[0];
  } else {
    const found = findUidToken(body, 0);
    if (found && found.token) {
      uid = found.uid;
      tokenValue = uid + '&' + found.token;
    }
  }
  if (!tokenValue) return { cookie: '', uid: '' };
  return {
    cookie: '1&_token=' + tokenValue + (uid ? '; 1&_uid=' + uid : ''),
    uid: uid
  };
}

// queryUserInfo 是公开接口，任何 uid 都能查到昵称，不能用来判断登录。
// 带 Cookie 打专辑接口，loginUser.uid>0 才说明这份 Cookie 真的被服务端认了。
async function verifyCookie(cookie, uid) {
  const probes = ['248003', '25594547'];
  let networkError = false;
  for (let i = 0; i < probes.length; i++) {
    try {
      const res = await httpJson(
        buildUrl(HOST_ALBUM, '/mobile/v1/album', { albumId: probes[i], pageId: 1, pageSize: 5, device: 'pc' }),
        { cookie: cookie, timeoutMs: 12000 }
      );
      const loginUser = ((res.body && res.body.data && res.body.data.loginUser) || {});
      const serverUid = String(loginUser.uid || 0);
      if (Number(serverUid) > 0) return { ok: true, uid: serverUid };
    } catch (error) {
      networkError = true;
    }
  }
  if (networkError) return { ok: false, uid: String(uid || ''), reason: 'unknown' };
  return { ok: false, uid: '', reason: 'invalid' };
}

async function fetchAccount(force) {
  const cookie = await getCookie();
  if (!cookie) return { loggedIn: false, isVip: false, uid: '' };
  if (!force && accountCache && nowMs() - accountCacheAt < ACCOUNT_CACHE_MS) return accountCache;

  let uid = await cookieUid();
  const verify = await verifyCookie(cookie, uid);
  if (verify.ok) {
    uid = verify.uid;
  } else if (verify.reason === 'invalid') {
    // Cookie 过期或伪造：不要假装登录成功
    accountCache = { loggedIn: false, isVip: false, uid: '', nickname: '', avatar: '', invalidCookie: true };
    accountCacheAt = nowMs();
    return accountCache;
  }

  if (!uid) return { loggedIn: true, isVip: false, uid: '', nickname: '', avatar: '' };

  try {
    const user = await fetchUserInfo(uid);
    const account = {
      loggedIn: true,
      isVip: Boolean(user && user.isVip),
      uid: uid,
      nickname: (user && user.nickname) || '',
      avatar: (user && user.avatar) || ''
    };
    accountCache = account;
    accountCacheAt = nowMs();
    return account;
  } catch (error) {
    log('warn', '账号信息加载失败：' + String((error && error.message) || error));
    return { loggedIn: true, isVip: false, uid: uid, nickname: '', avatar: '' };
  }
}

const CAT_PAGE_SIZE = 100;
const CAT_VIEW_SIZE = 24;

function categoryAlbumModel(item) {
  const raw = (item && item.albumInfo) || {};
  const albumId = String(raw.id || (item && item.id) || '');
  if (!albumId) return null;
  const stats = (item && item.statCountInfo) || {};
  const anchor = (item && item.anchorInfo) || {};
  const path = (item && item.pageUriInfo) || {};
  const vipFree = Number(raw.albumVipPayType || 0) > 0;
  const paid = !vipFree && Number(raw.albumPayType || 0) === 1;
  const cover = fixImage(
    raw.cover && /^http/i.test(raw.cover) ? raw.cover : 'https://imagev2.xmcdn.com/' + String(raw.cover || '')
  );
  return {
    albumId: albumId,
    title: plainText(raw.title || ''),
    cover: cover,
    anchorName: plainText(anchor.nickname || ''),
    anchorId: String(anchor.id || ''),
    trackCount: Number(stats.trackCount || 0) || 0,
    playCount: Number(stats.playCount || 0) || 0,
    intro: plainText(raw.shortIntro || raw.salePoint || ''),
    isPaid: paid,
    isVipFree: vipFree,
    vipFreeType: Number(raw.albumVipPayType || 0) || 0,
    isFinished: Number(raw.albumFinishTag || 0) === 2 ? 2 : 0,
    categoryName: plainText(path.categoryName || ''),
    badge: vipFree ? { text: 'VIP畅听', color: C.accent } : paid ? { text: '付费', color: C.danger } : null
  };
}

async function fetchCategory(code, pageSize) {
  const key = 'cat:' + code;
  const hit = cacheGet(key, ALBUM_CACHE_MS);
  if (hit) return hit;
  // 频道（含「儿童」）走 m-revision 分类接口。实测 m.ximalaya.com 在部分网络下不可达，
  // 而 www.ximalaya.com 的同路径接口返回完全相同的 JSON（HTTP 200 / ret=0 / 同样 100 条），
  // 因此按主机顺序依次尝试，任一成功即用；两个主机都失败才报错。
  const path = '/m-revision/page/category/queryCategoryPage';
  const params = { categoryCode: code, pageSize: pageSize || CAT_PAGE_SIZE };
  const hosts = [HOST_M, HOST_WEB];
  let body = null;
  let lastError = null;
  for (let i = 0; i < hosts.length; i++) {
    try {
      const res = await httpJson(buildUrl(hosts[i], path, params), { timeoutMs: 12000, retry: false });
      const b = res.body || {};
      if (Number(b.ret) === 0 && b.data) {
        body = b;
        break;
      }
      lastError = new Error(String(b.msg || '频道加载失败'));
    } catch (error) {
      lastError = error;
    }
  }
  if (!body) throw lastError || new Error('频道加载失败');
  const data = body.data;
  const box = data.firstPageCategoryAlbums || {};
  const list = Array.isArray(box.albumBriefDetailInfos) ? box.albumBriefDetailInfos : [];
  const info = {
    title: plainText(data.categoryDisplayName || ''),
    albums: list
      .map(function (item) {
        return categoryAlbumModel(item);
      })
      .filter(Boolean),
    total: Number(box.totalCount || list.length) || list.length
  };
  cacheSet(key, info);
  return info;
}

// 发现分类：把两种官方接口的专辑统一成 albumModel 结构，供 albumCard 复用。
// free/paid 走榜单接口（字段 rankListInfo），hot/new 走分类接口（字段 albums）。
function rankAlbumModel(raw) {
  const a = raw || {};
  const albumId = String(a.id || a.albumId || (String(a.albumUrl || '').match(/\/album\/(\d+)/) || [])[1] || '');
  if (!/^\d+$/.test(albumId)) return null;
  const cover = fixImage(
    a.cover || a.albumCoverPath || a.coverPath || a.cover_path || ''
  );
  return {
    albumId: albumId,
    title: plainText(a.albumTitle || a.title || ''),
    cover: cover,
    anchorName: plainText(a.anchorName || a.albumUserNickName || a.nickname || ''),
    anchorId: String((String(a.anchorUrl || '').match(/\/zhubo\/(\d+)/) || [])[1] || a.anchorId || ''),
    trackCount: Number(a.trackCount || a.albumTrackCount || 0) || 0,
    playCount: Number(a.playCount || a.albumPlayCount || 0) || 0,
    intro: plainText(a.description || a.intro || ''),
    isPaid: Boolean(a.isPaid),
    isVipFree: Boolean(a.isVipFree),
    isFinished: Number(a.isFinished || 0) || 0,
    badge: a.isPaid ? { text: '付费', color: C.danger } : null
  };
}

async function fetchRank(tabId) {
  const tab = RANK_TABS.filter(function (t) { return t.id === tabId; })[0] || RANK_TABS[0];
  const key = 'rank:' + tab.id;
  const hit = cacheGet(key, RANK_CACHE_MS);
  if (hit) return hit;

  let rawList = [];
  let displayTitle = tab.label + ' · ' + tab.subtitle;
  if (tab.rankKey) {
    // 榜单接口 pageSize 无效（固定 10 条/页），但可以翻 pageNum。
    // 逐页拉取并合并，翻到空页或达到目标条数即停；整段失败才抛错，部分页失败保留已拿到的。
    for (let page = 1; page <= RANK_RANK_PAGES; page++) {
      let pageList = [];
      try {
        const res = await httpJson(
          buildUrl(HOST_WEB, '/revision/rank/getRankList', {
            categoryId: 3,
            type: 1,
            pageNum: page,
            pageSize: 10
          }),
          { timeoutMs: 18000, headers: { 'User-Agent': UA, Referer: REFERER } }
        );
        const body = res.body || {};
        if (Number(body.ret) !== 200) break;
        const box = ((body.data || {})[tab.rankKey]) || {};
        if (page === 1) displayTitle = plainText(box.rankListTitle || displayTitle);
        pageList = Array.isArray(box.rankListInfo) ? box.rankListInfo : [];
      } catch (_) {
        break;
      }
      if (!pageList.length) break;
      rawList = rawList.concat(pageList);
      if (rawList.length >= RANK_MAX_ITEMS) break;
    }
  } else {
    // 分类接口 pageSize 可直接拉大，一次取够（实测 pageSize=100 正常返回 100 条）。
    const res = await httpJson(
      buildUrl(HOST_WEB, '/revision/category/v2/albums', {
        categoryCode: tab.code,
        pageNum: 1,
        pageSize: RANK_CAT_SIZE,
        sort: tab.sort
      }),
      { timeoutMs: 18000, headers: { 'User-Agent': UA, Referer: REFERER } }
    );
    const body = res.body || {};
    if (Number(body.ret) !== 200) throw new Error(String(body.msg || '分类加载失败'));
    rawList = ((body.data || {}).albums) || [];
  }

  const seen = {};
  const albums = rawList
    .map(function (item) { return rankAlbumModel(item); })
    .filter(function (album) {
      if (!album || seen[album.albumId]) return false;
      seen[album.albumId] = true;
      return true;
    })
    .slice(0, RANK_MAX_ITEMS);
  const info = { title: displayTitle, albums: albums, total: albums.length, tabId: tab.id };
  cacheSet(key, info);
  return info;
}

// 搜索走官方网页搜索接口（www 域，core=album|track|user，免登录）。
// 2026-12 实测：core=album 搜「三体」numFound 1993；core=track 4681；core=user 2211。
async function fetchSearch(keyword, core, page) {
  const kw = String(keyword || '').trim();
  const pageNo = Math.max(1, Number(page) || 1);
  const type = core === 'track' ? 'track' : core === 'user' ? 'user' : 'album';
  const res = await httpJson(
    buildUrl(HOST_WEB, '/revision/search', {
      core: type,
      kw: kw,
      page: pageNo,
      rows: SEARCH_PAGE_SIZE,
      spellchecker: 'true',
      condition: 'relation',
      device: 'web'
    }),
    { timeoutMs: 18000, headers: { 'User-Agent': UA, Referer: REFERER } }
  );
  const body = res.body || {};
  const data = body.data || {};
  if (data.reason && String(data.reason).indexOf('risk') >= 0) {
    throw new Error('喜马拉雅搜索被风控拦截，稍后再试或先登录账号');
  }
  const response = (data.result && data.result.response) || {};
  const docs = Array.isArray(response.docs) ? response.docs : [];
  const total = Number(response.numFound || 0) || docs.length;
  return { docs: docs, total: total, core: type };
}

// 备用：网页默认搜索，一次给专辑 + 声音
async function fetchSearchDefault(keyword, page) {
  const res = await httpJson(
    buildUrl(HOST_WEB, '/revision/search/default/result', {
      kw: String(keyword || '').trim(),
      page: Math.max(1, Number(page) || 1),
      rows: SEARCH_PAGE_SIZE
    }),
    { timeoutMs: 18000, headers: { 'User-Agent': UA, Referer: REFERER } }
  );
  const data = (res.body || {}).data || {};
  return {
    albums: (((data.albums || {}).docs) || []),
    tracks: (((data.tracks || {}).docs) || [])
  };
}

// 搜索专辑：字段为 snake_case（is_paid / cover_path / category_title / tracks=集数）
function searchAlbumModel(doc) {
  const d = doc || {};
  const albumId = String(d.id || d.albumId || (String(d.url || '').match(/\/album\/(\d+)/) || [])[1] || '');
  if (!/^\d+$/.test(albumId)) return null;
  return {
    albumId: albumId,
    title: plainText(d.title || d.custom_title || ''),
    cover: fixImage(d.cover_path || d.coverPath || ''),
    anchorName: plainText(d.nickname || ''),
    anchorId: String(d.uid || ''),
    trackCount: Number(d.tracks || d.tracks_count || 0) || 0,
    playCount: Number(d.play || d.playCount || 0) || 0,
    intro: plainText(d.intro || ''),
    isPaid: Boolean(d.is_paid || d.isPaid),
    isVipFree: Boolean(d.isVipFree || d.is_vip_free),
    vipFreeType: Number(d.vipFreeType || 0) || 0,
    isFinished: Number(d.is_finished || d.isFinished || 0) || 0,
    categoryName: plainText(d.category_title || ''),
    badge: albumBadge(d)
  };
}

function searchTrackModel(doc, index) {
  const d = doc || {};
  const trackId = String(d.id || d.trackId || '');
  if (!/^\d+$/.test(trackId)) return null;
  const albumId = String(d.album_id || d.albumId || '');
  return {
    id: SOURCE + ':track:' + trackId,
    sourceId: SOURCE,
    title: plainText(d.title || ''),
    artist: plainText(d.nickname || '喜马拉雅'),
    albumTitle: plainText(d.album_title || ''),
    durationMs: (Number(d.duration || 0) || 0) * 1000,
    coverUrl: fixImage(d.album_cover_path || d.cover_path || ''),
    pluginExtra: {
      trackId: trackId,
      albumId: albumId,
      albumTitle: plainText(d.album_title || ''),
      anchorName: plainText(d.nickname || ''),
      durationSec: Number(d.duration || 0) || 0,
      orderNo: 0,
      isPaid: Boolean(d.is_paid),
      isFree: d.is_free === undefined ? true : Boolean(d.is_free),
      isSample: false,
      vipFirstStatus: 0,
      paidType: 0,
      playtimes: Number(d.count_play || 0) || 0,
      createdAt: 0,
      intro: ''
    },
    searchIndex: index
  };
}

// 搜索主播：core=user 的文档字段（uid / nickname / smallPic / album_counts / followers_counts）
function searchAnchorModel(doc) {
  const d = doc || {};
  const uid = String(d.uid || d.id || '');
  if (!/^\d+$/.test(uid)) return null;
  const name = plainText(d.nickname || d.anchorNickName || '喜马拉雅主播');
  return {
    uid: uid,
    name: name,
    avatar: fixImage(d.smallPic || d.logoPic || d.coverPath || ''),
    intro: plainText(d.personDescribe || d.description || ''),
    albumCount: Number(d.album_counts || d.tracks_counts || 0) || 0,
    followerCount: Number(d.followers_counts || 0) || 0,
    isVip: Boolean(d.isVip),
    actionPayload: { uid: uid, name: name }
  };
}

function parseSearchResult(data) {
  const payload = data || {};
  const type = payload.core === 'track' ? 'track' : payload.core === 'user' ? 'user' : 'album';
  const docs = Array.isArray(payload.docs) ? payload.docs : [];

  if (type === 'user') {
    const anchors = [];
    const seenUid = {};
    docs.forEach(function (doc) {
      const anchor = searchAnchorModel(doc);
      if (!anchor || seenUid[anchor.uid]) return;
      seenUid[anchor.uid] = true;
      anchors.push(anchor);
    });
    return { albums: [], tracks: [], anchors: anchors, total: Number(payload.total || anchors.length) || anchors.length };
  }

  if (type === 'track') {
    const tracks = [];
    const seen = {};
    docs.forEach(function (doc, index) {
      const track = searchTrackModel(doc, index);
      if (!track || seen[track.pluginExtra.trackId]) return;
      seen[track.pluginExtra.trackId] = true;
      tracks.push(track);
    });
    return { albums: [], tracks: tracks, anchors: [], total: Number(payload.total || tracks.length) || tracks.length };
  }

  const albums = [];
  const seenAlbum = {};
  docs.forEach(function (doc) {
    const album = searchAlbumModel(doc);
    if (!album || !album.title || seenAlbum[album.albumId]) return;
    seenAlbum[album.albumId] = true;
    albums.push(album);
  });
  return { albums: albums, tracks: [], anchors: [], total: Number(payload.total || albums.length) || albums.length };
}

async function fetchPcAudio(trackId, cookie, level) {
  const res = await httpJson(
    buildUrl(HOST_PC, '/simple-revision-for-pc/play/v1/audio', {
      id: trackId,
      ptype: 1,
      trackQualityLevel: level || 1
    }),
    { cookie: cookie, timeoutMs: 15000 }
  );
  const body = res.body || {};
  if (body.isNeedLogin) throw needLoginError();
  if (Number(body.ret) !== 200 || !body.data) throw new Error(String(body.msg || '取流失败'));
  return body.data;
}

async function fetchBaseInfo(trackId, cookie) {
  const url =
    HOST_ALBUM +
    '/mobile-playpage/track/v3/baseInfo/' +
    nowMs() +
    '?device=web&trackId=' +
    encodeURIComponent(trackId) +
    '&trackQualityLevel=1';
  // 这个接口只认移动端 UA 与移动站 Referer，用桌面 UA 会直接回「系统繁忙」
  const res = await httpJson(url, {
    cookie: cookie,
    timeoutMs: 15000,
    headers: { 'User-Agent': MOBILE_UA, Referer: 'https://m.ximalaya.com/' }
  });
  const body = res.body || {};
  if (Number(body.ret) !== 0 || !body.trackInfo) throw new Error(String(body.msg || '播放信息加载失败'));
  return body.trackInfo;
}

// ---------------------------------------------------------------------------
// 本地：最近收听 / 书架 / 历史
// ---------------------------------------------------------------------------

function readLast() {
  const data = readJson(KV_LAST, null);
  return data && data.albumId && data.trackId ? data : null;
}

function writeLast(track, album) {
  const extra = (track && track.pluginExtra) || {};
  if (!extra.trackId) return;
  writeJson(KV_LAST, {
    trackId: String(extra.trackId),
    trackTitle: (track && track.title) || '',
    albumId: String(extra.albumId || (album && album.albumId) || ''),
    albumTitle: plainText(extra.albumTitle || (album && album.title) || ''),
    coverUrl: (track && track.coverUrl) || (album && album.cover) || '',
    index: Number(extra.orderNo || 0) || 0,
    at: nowMs()
  });
}

function readShelf() {
  const list = readJson(KV_SHELF, []);
  return Array.isArray(list) ? list : [];
}

function isOnShelf(albumId) {
  return readShelf().some(function (item) {
    return String(item.albumId) === String(albumId);
  });
}

function toggleShelf(album) {
  if (!album || !album.albumId) return { on: false, list: readShelf() };
  const list = readShelf();
  const index = list.findIndex(function (item) {
    return String(item.albumId) === String(album.albumId);
  });
  if (index >= 0) {
    list.splice(index, 1);
    writeJson(KV_SHELF, list);
    return { on: false, list: list };
  }
  list.unshift({
    albumId: String(album.albumId),
    title: album.title || '',
    cover: album.cover || '',
    anchorName: album.anchorName || '',
    trackCount: Number(album.trackCount || 0) || 0,
    at: nowMs()
  });
  writeJson(KV_SHELF, list.slice(0, 100));
  return { on: true, list: list };
}

function readHistory() {
  const list = readJson(KV_HISTORY, []);
  return Array.isArray(list) ? list : [];
}

function pushHistory(track, album) {
  const extra = (track && track.pluginExtra) || {};
  if (!extra.trackId) return;
  const list = readHistory().filter(function (item) {
    return String(item.trackId) !== String(extra.trackId);
  });
  list.unshift({
    trackId: String(extra.trackId),
    title: (track && track.title) || '',
    albumId: String(extra.albumId || (album && album.albumId) || ''),
    albumTitle: plainText(extra.albumTitle || (album && album.title) || ''),
    coverUrl: (track && track.coverUrl) || (album && album.cover) || '',
    durationMs: Number((track && track.durationMs) || 0) || 0,
    at: nowMs()
  });
  writeJson(KV_HISTORY, list.slice(0, 40));
}

// ---------------------------------------------------------------------------
// 返回上一级
// ---------------------------------------------------------------------------

const LOC_REGISTRY = new Map();

function locKey(loc) {
  if (!loc) return '';
  switch (loc.kind) {
    case 'album':
      return 'album:' + loc.albumId;
    case 'track':
      return 'track:' + loc.trackId;
    case 'search':
      return 'search:' + (loc.q || '') + ':' + (loc.core || 'album');
    case 'channel':
      return 'channel:' + (loc.code || loc.channelId || loc.q || '') + ':' + (loc.page || 1);
    case 'rank':
      return 'rank:' + (loc.tabId || 'hot');
    default:
      return loc.kind || 'root';
  }
}

function rememberFrom(loc) {
  if (!loc || !loc.from) return;
  const key = locKey(loc);
  if (key) LOC_REGISTRY.set(key, loc.from);
}

function backTarget(loc) {
  if (loc && loc.from) return loc.from;
  const key = locKey(loc);
  if (key && LOC_REGISTRY.has(key)) return LOC_REGISTRY.get(key);
  return { kind: 'root' };
}

function backLabel(loc) {
  const to = backTarget(loc);
  switch (to.kind) {
    case 'album': {
      const title = plainText(to.title || '');
      return title ? '返回《' + trimText(title, 12) + '》' : '返回专辑';
    }
    case 'track':
      return '返回声音';
    case 'search':
      return to.q ? '返回搜索「' + trimText(to.q, 8) + '」' : '返回搜索';
    case 'channel':
      return '返回' + trimText(to.title || '频道', 10);
    case 'rank':
      return '返回发现分类';
    case 'anchor':
      return '返回' + trimText(to.name || '主播', 10);
    case 'mine':
      return '返回我的';
    case 'shelf':
      return '返回书架';
    case 'history':
      return '返回最近';
    default:
      return '返回首页';
  }
}

function backAction(loc) {
  if (!loc || loc.kind === 'root') return null;
  return {
    id: 'xm_back',
    actionId: 'goBack',
    label: backLabel(loc),
    iconName: 'back',
    payload: { to: backTarget(loc) }
  };
}

function pageHead(loc, extra) {
  // PAGER-V2：与网易云一致，返回入口只保留一个，放在页头 headerActions（宿主原生返回位）。
  // 旧的 FIX-DOUBLE-BACK 方案（页内芯片）只在 backInHeader() 为 false 时启用，两者互斥，
  // 不会同时出现「两个返回」。
  const head = (extra || []).slice();
  if (backInHeader()) {
    const back = backAction(loc);
    if (back) head.unshift(back);
  }
  return head;
}

// 页内返回条：有些宿主不渲染 headerActions 里的返回按钮，这里在每个子页顶部
// 放一个显眼的「← 返回…」芯片，点它走同一个 goBack 动作回到上一级。
function backBar(loc) {
  // PAGER-V2：页头已有原生返回时不再生成页内芯片（backInHeader() 为 true 时返回 null，
  // 13 处调用点都走 .filter(Boolean) 或 if (x) blocks.push(x)，会自动跳过）。
  if (backInHeader()) return null;
  const back = backAction(loc);
  if (!back) return null;
  return chipsBar('xm_back_bar', [
    {
      id: 'xm_back_chip',
      label: '← ' + back.label,
      selected: false,
      actionId: 'goBack',
      payload: back.payload
    }
  ]);
}

function withFrom(loc, from) {
  return Object.assign({}, loc, { from: from });
}

// ---------------------------------------------------------------------------
// 通用块
// ---------------------------------------------------------------------------

function chipsBar(id, chips, title) {
  const block = { id: id, type: 'chips_bar', chips: chips };
  if (title) block.title = title;
  return block;
}

// 首页顶部账号卡：头像 / 昵称 / UID / VIP 状态 + 登录三按钮 + VIP 说明。
// 登录按钮的 actionId 与账号页一致，均为全局处理，放在首页可直接触发。
const DEFAULT_AVATAR =
  'https://imagev2.xmcdn.com/storages/1102-audiofreehighqps/DC/19/GKwRIaIFsG5JAAECEwELc80s.jpg';

function accountCardBlock(id, account, from) {
  // 已登录时整张卡片隐藏（不再露出头像 / 昵称 / UID），只有未登录才提示登录。
  if (account.loggedIn) return null;
  // 未登录时显示登录 / Cookie 引导按钮；下方已登录分支保留作兜底，actionId 全程不变。
  const menuOpen = String(setting(KV_ACCT_MENU, '0')) === '1';
  const collapseBtn = {
    type: 'button',
    id: 'toggleAcctMenu',
    text: '×',
    width: 26,
    height: 22,
    color: C.textSub,
    fontSize: 13,
    background: C.control,
    radius: 11,
    actionId: 'toggleAcctMenu',
    payload: {}
  };
  let buttons;
  if (!account.loggedIn) {
    buttons = [
      {
        type: 'button',
        id: 'xmQrLogin',
        text: '登录',
        width: 46,
        height: 22,
        color: C.text,
        fontSize: 10,
        background: C.accentStrong,
        radius: 11,
        actionId: 'xmQrLogin',
        payload: {}
      },
      {
        type: 'button',
        id: 'xmCookieLogin',
        text: 'Cookie',
        width: 46,
        height: 22,
        color: C.text,
        fontSize: 10,
        background: C.control,
        radius: 11,
        actionId: 'xmCookieLogin',
        payload: {}
      }
    ];
  } else if (!menuOpen) {
    buttons = [
      {
        type: 'button',
        id: 'toggleAcctMenu',
        text: '⋯',
        width: 26,
        height: 22,
        color: C.textSub,
        fontSize: 15,
        background: C.control,
        radius: 11,
        actionId: 'toggleAcctMenu',
        payload: {}
      }
    ];
  } else {
    buttons = [
      collapseBtn,
      {
        type: 'button',
        id: 'xmQrLogin',
        text: '换号',
        width: 46,
        height: 22,
        color: C.text,
        fontSize: 10,
        background: C.accentStrong,
        radius: 11,
        actionId: 'xmQrLogin',
        payload: {}
      },
      {
        type: 'button',
        id: 'xmCookieLogin',
        text: 'Cookie',
        width: 46,
        height: 22,
        color: C.text,
        fontSize: 10,
        background: C.control,
        radius: 11,
        actionId: 'xmCookieLogin',
        payload: {}
      },
      {
        type: 'button',
        id: 'checkAccount',
        text: '刷新',
        width: 46,
        height: 22,
        color: C.accent,
        fontSize: 10,
        background: C.accentWash,
        radius: 11,
        actionId: 'checkAccount',
        payload: {}
      }
    ];
  }
  return {
    id: id,
    type: 'layout',
    root: {
      type: 'row',
      gap: 10,
      padding: 10,
      radius: 14,
      background: C.surface,
      children: [
        {
          type: 'image',
          url: account.avatar || DEFAULT_AVATAR,
          width: 44,
          height: 44,
          radius: 22,
          fit: 'cover'
        },
        {
          type: 'column',
          flex: 1,
          gap: 4,
          children: [
            {
              type: 'text',
              text: account.loggedIn ? account.nickname || '喜马拉雅用户' : '未登录',
              color: C.text,
              fontSize: 14,
              bold: true
            },
            {
              type: 'text',
              text: account.loggedIn
                ? 'UID ' + account.uid + (account.isVip ? ' · VIP' : ' · 普通')
                : '登录用本人权益畅听',
              color: account.isVip ? C.accent : C.textSub,
              fontSize: 11
            },
            {
              type: 'text',
              text: account.isVip
                ? 'VIP 生效 · 付费专辑仍需购买'
                : '仅用账号本身权益',
              color: C.textMuted,
              fontSize: 10
            }
          ]
        },
        {
          type: 'column',
          gap: 4,
          children: buttons
        }
      ]
    }
  };
}

// 首页「发现分类」入口：最热 / 免费 / 付费 / 最近更新
function rankTabBar(id, from) {
  return chipsBar(
    id,
    RANK_TABS.map(function (t) {
      return {
        id: 'rank_' + t.id,
        label: t.label,
        selected: false,
        actionId: 'openRank',
        payload: { tabId: t.id, from: from }
      };
    }),
    '发现分类'
  );
}

// 按集数范围跳转：每段 30 集，一次铺 20 段，超出就给「前/后 N 段」入口
function rangeChips(id, albumId, title, page, total, size, from) {
  const span = Math.max(1, Number(size) || ALBUM_PAGE);
  const pageNo = Math.max(1, Number(page) || 1);
  const pageCount = Math.max(1, total ? Math.ceil(total / span) : pageNo + 1);
  const capped = Math.min(pageCount, 400);
  const windowSize = 20;
  const windowIndex = Math.floor((pageNo - 1) / windowSize);
  const start = windowIndex * windowSize + 1;
  const end = Math.min(capped, start + windowSize - 1);
  const at = function (p) {
    return { albumId: albumId, title: title, page: p, from: from };
  };

  const chips = [];
  if (windowIndex > 0) {
    chips.push({
      id: 'range_prev_window',
      label: '← 前 ' + windowSize + ' 段',
      selected: false,
      actionId: 'openAlbumPage',
      payload: at(start - windowSize)
    });
  }
  for (let p = start; p <= end; p++) {
    const first = (p - 1) * span + 1;
    const last = total ? Math.min(p * span, total) : p * span;
    chips.push({
      id: 'range_' + p,
      label: first + '–' + last + ' 集',
      selected: p === pageNo,
      actionId: 'openAlbumPage',
      payload: at(p)
    });
  }
  if (end < capped) {
    chips.push({
      id: 'range_next_window',
      label: '后 ' + windowSize + ' 段 →',
      selected: false,
      actionId: 'openAlbumPage',
      payload: at(end + 1)
    });
  }
  return chipsBar(id, chips, '按集数范围跳转');
}

function pagerChips(id, actionId, base, page, maxPage) {
  const chips = [];
  const at = function (p) {
    return Object.assign({}, base, { page: p });
  };
  if (page > 1) {
    chips.push({ id: 'pg_prev', label: '← 上一页', selected: false, actionId: actionId, payload: at(page - 1) });
  }
  chips.push({
    id: 'pg_cur',
    label: '第 ' + page + ' / ' + Math.max(1, maxPage) + ' 页',
    selected: true,
    actionId: actionId,
    payload: at(page)
  });
  if (page < maxPage) {
    chips.push({ id: 'pg_next', label: '下一页 →', selected: false, actionId: actionId, payload: at(page + 1) });
  }
  return chipsBar(id, chips);
}

function emptyState(id, title, subtitle) {
  return { id: id, type: 'empty_state', title: title || '这里还没有内容', subtitle: subtitle || '' };
}

function badgeNode(text, color) {
  return {
    type: 'text',
    text: String(text || ''),
    color: C.text,
    background: color || C.accentStrong,
    fontSize: 10,
    padding: 2,
    radius: 4,
    width: String(text || '').length * 11 + 8
  };
}

function statText(album) {
  const parts = [];
  if (album.anchorName) parts.push(album.anchorName);
  if (album.trackCount) parts.push(album.trackCount + ' 集');
  if (album.playCount) parts.push(formatCount(album.playCount) + ' 播放');
  if (album.isFinished === 2) parts.push('已完结');
  return parts.join(' · ');
}

function albumCard(album, from) {
  return {
    id: 'album_' + album.albumId,
    title: album.title,
    subtitle: statText(album) || '喜马拉雅专辑',
    coverUrl: album.cover || undefined,
    actionId: 'openAlbum',
    payload: { albumId: album.albumId, title: album.title, cover: album.cover, from: from },
    presentation: {
      coverShape: 'square',
      badges: album.badge ? [{ text: album.badge.text }] : []
    }
  };
}

function albumGrid(id, title, albums, from, columns) {
  if (!albums || !albums.length) {
    return emptyState(id + '_empty', '没有找到专辑', '换个关键词再试一次');
  }
  return {
    id: id,
    type: 'grouped_cards',
    title: title,
    columns: 1,
    items: albums.map(function (album) {
      return albumCard(album, from);
    })
  };
}

function albumShelf(id, title, albums, from) {
  if (!albums || !albums.length) return null;
  return {
    id: id,
    type: 'grouped_cards',
    columns: 1,
    title: title,
    items: albums.slice(0, 6).map(function (album) {
      return albumCard(album, from);
    })
  };
}

function trackActions(track, loc) {
  return [
    {
      id: 'xm_detail',
      actionId: 'openTrack',
      label: '声音详情',
      title: '声音详情',
      iconName: 'info',
      payload: { track: track, trackId: trackIdOf(track), albumId: albumIdOf(track), from: loc }
    },
    {
      id: 'xm_album',
      actionId: 'openAlbum',
      label: '查看专辑',
      title: '查看专辑',
      iconName: 'list',
      payload: { albumId: albumIdOf(track), from: loc }
    },
    {
      id: 'xm_shelf',
      actionId: 'toggleAlbumShelf',
      label: '收藏本书',
      title: '收藏本书',
      iconName: 'star',
      payload: {
        albumId: albumIdOf(track),
        title: (track && track.pluginExtra && track.pluginExtra.albumTitle) || '',
        cover: (track && track.coverUrl) || ''
      }
    }
  ];
}

// ---------------------------------------------------------------------------
// 页面：首页
// ---------------------------------------------------------------------------

async function buildRootPage() {
  const loc = { kind: 'root' };
  const account = await fetchAccount(false);
  const shelf = readShelf();
  const last = readLast();
  const blocks = [];

  // 仅在未登录时提示登录；已登录不再露出头像 / 昵称 / UID
  const rootAccountCard = accountCardBlock('xm_account_card', account, loc);
  if (rootAccountCard) blocks.push(rootAccountCard);

  // 首页内嵌搜索框：不用离开插件就能搜，贴专辑 ID / 链接也能直接开
  blocks.push({
    id: 'xm_home_search',
    type: 'prompt_input',
    title: '搜喜马拉雅：书名、单集、主播',
    placeholder: '例如：三体、盗墓笔记、郭德纲',
    submitActionId: 'searchSubmit',
    submitLabel: '搜索'
  });

  blocks.push(
    chipsBar(
      'xm_home_hot',
      HOT_KEYWORDS.slice(0, 6).map(function (word, i) {
        return {
          id: 'hot_' + i,
          label: word,
          selected: false,
          actionId: 'openSearch',
          payload: { q: word, core: 'all', page: 1, from: loc }
        };
      }),
      '热门搜索'
    )
  );

  if (last) {
    blocks.push({
      id: 'xm_continue',
      type: 'media_list',
      title: '继续收听',
      items: [
        {
          id: 'continue_' + last.trackId,
          title: last.trackTitle || '继续收听',
          subtitle:
            (last.albumTitle ? albumTitleOf(last.albumTitle) : '') +
            (last.index ? ' · 第 ' + last.index + ' 集' : ''),
          coverUrl: last.coverUrl || undefined,
          actionId: 'continueLast',
          payload: { loc: last },
          presentation: { coverShape: 'square' }
        }
      ]
    });
  }

  const shelfBlock = albumShelf('xm_shelf', '我的书架', shelf.slice(0, 12), loc);
  if (shelfBlock) blocks.push(shelfBlock);

  blocks.push(rankTabBar('xm_discover_rank', loc));

  blocks.push(
    chipsBar(
      'xm_channels',
      CHANNELS.map(function (ch) {
        return {
          id: ch.id,
          label: ch.label,
          selected: false,
          actionId: 'openChannel',
          iconName: ch.iconName,
          payload: { code: ch.code, title: ch.label, channelId: ch.id, from: loc }
        };
      })
    )
  );

  let recommend = [];
  if (last && last.albumId) {
    try {
      const info = await fetchAlbum(last.albumId, 1);
      recommend = (info.album.anchorAlbums || [])
        .filter(function (album) {
          return album.albumId !== String(last.albumId);
        })
        .slice(0, 8);
    } catch (_) {}
  }
  if (!recommend.length) {
    const results = await Promise.all(
      FEATURED_ALBUM_IDS.map(function (albumId) {
        return fetchAlbum(albumId, 1)
          .then(function (info) {
            return info.album;
          })
          .catch(function () {
            return null;
          });
      })
    );
    recommend = results.filter(Boolean);
  }
  const recBlock = albumShelf('xm_recommend', last ? '同主播的其他专辑' : '编辑精选', recommend, loc);
  if (recBlock) blocks.push(recBlock);

  return {
    id: 'xm_root_' + PAGE_REV,
    title: '发现',
    subtitle: account.isVip ? 'VIP 权益已生效' : '有声书 · 评书 · 相声',
    currentPath: '/',
    // 不再放页头「搜索」按钮：本页首块已有内嵌搜索框（xm_home_search），重复入口已去掉。
    headerActions: [],
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：搜索 / 频道
// ---------------------------------------------------------------------------

// 搜索：全部 / 专辑 / 声音 / 主播 四个范围。默认「全部」把三类结果一次铺在同一页。
async function buildSearchPage(loc) {
  const rawKeyword = String(loc.q || '').trim();
  const core = ['album', 'track', 'user'].indexOf(loc.core) >= 0 ? loc.core : 'all';
  const page = Math.max(1, Number(loc.page) || 1);
  const current = withFrom(
    { kind: 'search', q: rawKeyword, core: core, page: page },
    loc.from || { kind: 'root' }
  );
  rememberFrom(current);

  // 直接贴专辑 ID 或专辑链接（…/album/123456）时，跳过搜索直接开专辑
  const idMatch = rawKeyword.match(/\/album\/(\d+)/) || rawKeyword.match(/^(\d{5,})$/);
  if (idMatch) {
    return buildAlbumPage({ kind: 'album', albumId: idMatch[1], page: 1, from: current.from });
  }

  const blocks = [];
  const searchBack = backBar(current);
  if (searchBack) blocks.push(searchBack);
  blocks.push(
    chipsBar(
      'xm_search_scope',
      [
        { key: 'all', label: '全部' },
        { key: 'album', label: '专辑' },
        { key: 'track', label: '声音' },
        { key: 'user', label: '主播' }
      ].map(function (item) {
        return {
          id: 'sc_' + item.key,
          label: item.label,
          selected: core === item.key,
          actionId: 'openSearch',
          payload: { q: rawKeyword, core: item.key, page: 1, from: current.from }
        };
      })
    )
  );

  const head = {
    id: 'xm_search_' + core + '_' + page + '_' + PAGE_REV,
    title: rawKeyword ? '搜索「' + rawKeyword + '」' : '搜索',
    subtitle:
      (core === 'all' ? '全部结果' : core === 'album' ? '专辑' : core === 'track' ? '声音' : '主播') +
      (rawKeyword && page > 1 ? ' · 第 ' + page + ' 页' : ''),
    currentPath: '/search',
    headerActions: pageHead(current, [
      { id: 'openSearch', actionId: 'openSearch', label: '重新搜索', iconName: 'search', payload: { q: '', from: current.from } }
    ])
  };

  if (!rawKeyword) {
    blocks.push(
      emptyState('xm_search_empty', '输入关键词开始搜索', '在首页搜索框输入书名、单集或主播；也可以直接点下面的热门词')
    );
    blocks.push(
      chipsBar(
        'xm_search_hot',
        HOT_KEYWORDS.map(function (word, i) {
          return {
            id: 'hot_' + i,
            label: word,
            selected: false,
            actionId: 'openSearch',
            payload: { q: word, core: 'all', page: 1, from: current.from }
          };
        }),
        '热门搜索'
      )
    );
    head.blocks = blocks;
    return head;
  }

  const wantsAlbum = core === 'all' || core === 'album';
  const wantsTrack = core === 'all' || core === 'track';
  const wantsUser = core === 'all' || core === 'user';

  let albums = [];
  let tracks = [];
  let anchors = [];
  let albumTotal = 0;
  let trackTotal = 0;
  let userTotal = 0;
  const errors = [];

  const jobs = [];
  jobs.push(
    wantsAlbum
      ? fetchSearch(rawKeyword, 'album', page)
          .then(function (data) {
            const parsed = parseSearchResult(data);
            albums = parsed.albums;
            albumTotal = parsed.total || parsed.albums.length;
            return true;
          })
          .catch(function (error) {
            errors.push(String((error && error.message) || error));
            return false;
          })
      : Promise.resolve(true)
  );
  jobs.push(
    wantsTrack
      ? fetchSearch(rawKeyword, 'track', page)
          .then(function (data) {
            const parsed = parseSearchResult(data);
            tracks = parsed.tracks;
            trackTotal = parsed.total || parsed.tracks.length;
            return true;
          })
          .catch(function () {
            return false;
          })
      : Promise.resolve(true)
  );
  jobs.push(
    wantsUser
      ? fetchSearch(rawKeyword, 'user', core === 'all' ? 1 : page)
          .then(function (data) {
            const parsed = parseSearchResult(data);
            anchors = parsed.anchors;
            userTotal = parsed.total || parsed.anchors.length;
            return true;
          })
          .catch(function () {
            return false;
          })
      : Promise.resolve(true)
  );
  await Promise.all(jobs);

  const albumShown = core === 'all' ? albums.slice(0, 8) : albums;
  const trackShown = core === 'all' ? tracks.slice(0, 5) : tracks;
  const anchorShown = core === 'all' ? anchors.slice(0, 6) : anchors;

  if (albumShown.length) {
    blocks.push(
      albumGrid(
        'xm_search_albums',
        '专辑' + (albumTotal ? '（' + albumTotal + '）' : ''),
        albumShown,
        current,
        2
      )
    );
    if (core === 'all' && albums.length > albumShown.length) {
      blocks.push(
        chipsBar('xm_search_more_album', [
          {
            id: 'sc_album',
            label: '查看全部 ' + albumTotal + ' 个专辑 →',
            selected: false,
            actionId: 'openSearch',
            payload: { q: rawKeyword, core: 'album', page: 1, from: current.from }
          }
        ])
      );
    }
  }

  if (trackShown.length) {
    blocks.push({
      id: 'xm_search_tracks',
      type: 'media_list',
      title: '声音' + (trackTotal ? '（' + trackTotal + '）' : ''),
      items: trackShown.map(function (track, index) {
        return {
          id: track.id,
          title: track.title,
          subtitle: [albumTitleOf(track.pluginExtra.albumTitle || ''), formatDuration(track.durationMs)]
            .filter(Boolean)
            .join(' · '),
          coverUrl: track.coverUrl || undefined,
          actionId: 'playTrack',
          payload: {
            track: track,
            trackId: track.pluginExtra.trackId,
            albumId: track.pluginExtra.albumId,
            index: index,
            albumLoc: current,
            from: current
          },
          track: track,
          actions: trackActions(track, current),
          contextActions: trackActions(track, current),
          presentation: { coverShape: 'square' }
        };
      })
    });
    if (core === 'all' && tracks.length > trackShown.length) {
      blocks.push(
        chipsBar('xm_search_more_track', [
          {
            id: 'sc_track',
            label: '查看全部 ' + trackTotal + ' 条声音 →',
            selected: false,
            actionId: 'openSearch',
            payload: { q: rawKeyword, core: 'track', page: 1, from: current.from }
          }
        ])
      );
    }
  }

  if (anchorShown.length) {
    blocks.push({
      id: 'xm_search_anchors',
      type: 'horizontal_shelf',
      title: '主播' + (userTotal ? '（' + userTotal + '）' : ''),
      items: anchorShown.map(function (anchor, index) {
        return {
          id: 'anchor_' + anchor.uid + '_' + index,
          title: anchor.name,
          subtitle: anchor.albumCount ? anchor.albumCount + ' 个专辑' : anchor.intro.slice(0, 18),
          coverUrl: anchor.avatar || undefined,
          actionId: 'openAnchor',
          payload: { uid: anchor.uid, name: anchor.name, from: current },
          presentation: { coverShape: 'circle' }
        };
      })
    });
    if (core === 'all' && anchors.length > anchorShown.length) {
      blocks.push(
        chipsBar('xm_search_more_user', [
          {
            id: 'sc_user',
            label: '查看全部 ' + userTotal + ' 位主播 →',
            selected: false,
            actionId: 'openSearch',
            payload: { q: rawKeyword, core: 'user', page: 1, from: current.from }
          }
        ])
      );
    }
  }

  if (!albumShown.length && !trackShown.length && !anchorShown.length) {
    blocks.push(
      emptyState(
        'xm_search_none',
        '没有搜到「' + rawKeyword + '」',
        errors.length ? String(errors[0]) : '换个关键词试试，或直接把专辑 ID / 专辑链接贴进搜索框'
      )
    );
    blocks.push(
      chipsBar(
        'xm_search_hot_retry',
        HOT_KEYWORDS.slice(0, 4).map(function (word, i) {
          return {
            id: 'hot_' + i,
            label: word,
            selected: false,
            actionId: 'openSearch',
            payload: { q: word, core: 'all', page: 1, from: current.from }
          };
        }),
        '换成这些试试'
      )
    );
  }

  const maxPageOf = function (total, length) {
    return Math.max(1, Math.ceil(Math.max(total, length) / SEARCH_PAGE_SIZE));
  };
  const pages = [1];
  if (wantsAlbum) pages.push(maxPageOf(albumTotal, albums.length));
  if (wantsTrack) pages.push(maxPageOf(trackTotal, tracks.length));
  if (wantsUser) pages.push(maxPageOf(userTotal, anchors.length));
  const maxPage = Math.max.apply(null, pages);
  if (maxPage > 1) {
    blocks.push(pagerChips('xm_search_pager', 'openSearch', { q: rawKeyword, core: core, from: current.from }, page, maxPage));
  }

  head.blocks = blocks;
  return head;
}

async function buildChannelPage(loc) {
  const code = String(loc.code || '');
  const title = String(loc.title || code || '频道');
  const page = Math.max(1, Number(loc.page) || 1);
  const current = withFrom(
    { kind: 'channel', code: code, title: title, channelId: loc.channelId, page: page },
    loc.from || { kind: 'root' }
  );
  rememberFrom(current);

  // 用户在频道里输入关键词时，直接转成搜索结果
  const keyword = String(loc.q || '').trim();
  if (keyword && !code) {
    return buildSearchPage(Object.assign({ kind: 'search', q: keyword, core: 'album', page: 1 }, { from: current }));
  }

  let info = null;
  let errorMessage = '';
  try {
    info = await fetchCategory(code);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  if (!info) {
    return {
      id: 'xm_channel_error_' + code,
      title: title,
      subtitle: '加载失败',
      currentPath: '/channel',
      headerActions: pageHead(current),
      blocks: [
        backBar(current),
        // 失败态给一个「重试」入口：分类接口偶发不可达时不必退出去重进
        chipsBar('xm_channel_retry', [
          {
            id: 'xm_channel_retry_chip',
            label: '重试',
            selected: false,
            actionId: 'openChannel',
            iconName: 'refresh',
            payload: { code: code, title: title, channelId: loc.channelId, from: current.from }
          }
        ]),
        emptyState('xm_channel_fail', '频道加载失败', errorMessage || '检查网络后重试')
      ].filter(Boolean)
    };
  }

  const displayTitle = info.title || title;
  const total = info.albums.length;
  const maxPage = Math.max(1, Math.ceil(total / CAT_VIEW_SIZE));
  const safePage = Math.min(page, maxPage);
  const slice = info.albums.slice((safePage - 1) * CAT_VIEW_SIZE, safePage * CAT_VIEW_SIZE);
  const blocks = [];
  const channelBack = backBar(current);
  if (channelBack) blocks.push(channelBack);

  blocks.push(
    chipsBar(
      'xm_channel_nav',
      CHANNELS.map(function (ch) {
        return {
          id: ch.id,
          label: ch.label,
          selected: ch.code === code,
          actionId: 'openChannel',
          iconName: ch.iconName,
          payload: { code: ch.code, title: ch.label, channelId: ch.id, from: current.from }
        };
      })
    )
  );

  if (slice.length) {
    blocks.push(albumGrid('xm_channel_grid', displayTitle + ' · 热门', slice, current, 2));
    blocks.push(
      pagerChips(
        'xm_channel_pager',
        'openChannelPage',
        { code: code, title: displayTitle, channelId: loc.channelId, from: current.from },
        safePage,
        maxPage
      )
    );
  } else {
    blocks.push(emptyState('xm_channel_empty', '这个频道暂时没有内容', '换一个频道看看'));
  }

  return {
    id: 'xm_channel_' + code + '_' + safePage + '_' + PAGE_REV,
    title: displayTitle,
    subtitle: total + ' 张专辑 · 第 ' + safePage + ' / ' + maxPage + ' 页',
    currentPath: '/channel',
    headerActions: pageHead(current),
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：发现分类（最热 / 免费 / 付费 / 最近更新）
// ---------------------------------------------------------------------------

async function buildRankPage(loc) {
  const tabId = String(loc.tabId || 'hot');
  const tab = RANK_TABS.filter(function (t) { return t.id === tabId; })[0] || RANK_TABS[0];
  const current = withFrom(
    { kind: 'rank', tabId: tab.id, page: Math.max(1, Number(loc.page) || 1) },
    loc.from || { kind: 'root' }
  );
  rememberFrom(current);

  const blocks = [];
  const rankBack = backBar(current);
  if (rankBack) blocks.push(rankBack);
  blocks.push(
    chipsBar(
      'xm_rank_tabs',
      RANK_TABS.map(function (t) {
        return {
          id: 'rank_' + t.id,
          label: t.label,
          selected: t.id === tab.id,
          actionId: 'openRank',
          payload: { tabId: t.id, from: current.from }
        };
      }),
      '发现分类'
    )
  );

  let info = null;
  let errorMessage = '';
  try {
    info = await fetchRank(tab.id);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  if (!info || !info.albums.length) {
    blocks.push(
      emptyState(
        'xm_rank_empty',
        errorMessage ? '加载失败' : '这一类暂时没有内容',
        errorMessage || '换个分类看看'
      )
    );
  } else {
    const total = info.albums.length;
    const maxPage = Math.max(1, Math.ceil(total / RANK_VIEW_SIZE));
    const safePage = Math.min(current.page, maxPage);
    const slice = info.albums.slice((safePage - 1) * RANK_VIEW_SIZE, safePage * RANK_VIEW_SIZE);
    blocks.push(albumGrid('xm_rank_grid', info.title, slice, current, 2));
    if (maxPage > 1) {
      blocks.push(
        pagerChips(
          'xm_rank_pager',
          'openRankPage',
          { tabId: tab.id, from: current.from },
          safePage,
          maxPage
        )
      );
    }
  }

  return {
    id: 'xm_rank_' + tab.id + '_' + PAGE_REV,
    title: tab.label,
    subtitle: (info ? info.title : tab.subtitle) + ' · 官方数据',
    currentPath: '/rank',
    headerActions: pageHead(current),
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：专辑详情
// ---------------------------------------------------------------------------

function albumHeaderLayout(album, account, subtitle) {
  const badges = [];
  if (album.badge) badges.push(badgeNode(album.badge.text, album.badge.color));
  if (album.isFinished === 2) badges.push(badgeNode('完结', C.info));
  if (!account.loggedIn) badges.push(badgeNode('未登录', C.textDim));

  const rows = [
    { type: 'text', text: album.title || '未命名专辑', color: C.text, fontSize: 18, bold: true },
    { type: 'text', text: subtitle || statText(album) || '喜马拉雅专辑', color: C.textSub, fontSize: 13 }
  ];
  if (badges.length) rows.push({ type: 'row', gap: 6, children: badges });

  return {
    id: 'xm_album_head',
    type: 'layout',
    root: {
      type: 'row',
      gap: 12,
      padding: 12,
      radius: 16,
      background: C.surface,
      children: [
        { type: 'image', url: album.cover || undefined, width: 96, height: 96, radius: 12, fit: 'cover' },
        { type: 'column', flex: 1, gap: 6, children: rows }
      ]
    }
  };
}

function introLayout(album, expanded) {
  const intro = album.intro || '';
  if (!intro) return null;
  return {
    id: 'xm_album_intro',
    type: 'layout',
    root: {
      type: 'column',
      padding: 12,
      gap: 8,
      radius: 16,
      background: C.surfaceAlt,
      children: [
        { type: 'text', text: '简介', color: C.text, fontSize: 15, bold: true },
        { type: 'text', text: expanded ? intro : trimText(intro, 120), color: C.textMuted, fontSize: 13 },
        {
          type: 'button',
          id: 'toggleIntro',
          text: expanded ? '收起简介' : '展开简介',
          width: 92,
          height: 30,
          color: C.accent,
          fontSize: 12,
          background: C.accentWash,
          radius: 15,
          actionId: 'toggleIntro',
          payload: { albumId: album.albumId }
        }
      ]
    }
  };
}

// 主播主页：资料 + 公开专辑网格，可翻页
async function buildAnchorPage(loc) {
  const uid = String(loc.uid || '');
  const name = String(loc.name || '');
  let page = Math.max(1, Number(loc.page) || 1);
  const current = withFrom({ kind: 'anchor', uid: uid, name: name, page: page }, loc.from || { kind: 'root' });
  rememberFrom(current);

  let data = null;
  let errorMessage = '';
  try {
    data = await fetchAnchorAlbums(uid, page, 20);
    // 页码越界时落回最后一页，避免翻出空白或重复内容
    const maxPage = Math.max(1, Math.ceil((data.total || 1) / 20));
    if (page > maxPage || (!data.albums.length && page > 1)) {
      page = maxPage;
      data = await fetchAnchorAlbums(uid, page, 20);
    }
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  const displayName = (data && data.user && data.user.nickname) || name || '喜马拉雅主播';
  const blocks = [];
  const anchorBack = backBar(current);
  if (anchorBack) blocks.push(anchorBack);
  const avatar = (data && data.user && data.user.avatar) || '';

  blocks.push({
    id: 'xm_anchor_head',
    type: 'layout',
    root: {
      type: 'row',
      gap: 12,
      padding: 12,
      radius: 16,
      background: C.surface,
      children: [
        { type: 'image', url: avatar || undefined, width: 64, height: 64, radius: 32, fit: 'cover' },
        {
          type: 'column',
          flex: 1,
          gap: 4,
          children: [
            { type: 'text', text: displayName, color: C.text, fontSize: 16, bold: true },
            {
              type: 'text',
              text: (data ? data.total + ' 个公开专辑' : '主播主页') + (page > 1 ? ' · 第 ' + page + ' 页' : ''),
              color: C.textMuted,
              fontSize: 12
            }
          ]
        }
      ]
    }
  });

  const albums = (data && data.albums) || [];
  if (albums.length) {
    blocks.push(albumGrid('xm_anchor_albums', '专辑', albums, current, 2));
    const total = (data && data.total) || albums.length;
    const maxPage = Math.max(1, Math.ceil(total / 20));
    if (maxPage > 1) {
      blocks.push(
        pagerChips(
          'xm_anchor_pager',
          'openAnchor',
          { uid: uid, name: displayName, from: current.from },
          page,
          maxPage
        )
      );
    }
  } else {
    blocks.push(emptyState('xm_anchor_empty', '这个主播暂时没有公开专辑', errorMessage || '换个主播看看'));
  }

  return {
    id: 'xm_anchor_' + uid + '_' + page + '_' + PAGE_REV,
    title: displayName,
    subtitle: '主播主页' + (page > 1 ? ' · 第 ' + page + ' 页' : ''),
    currentPath: '/anchor/' + uid,
    headerActions: pageHead(current),
    blocks: blocks
  };
}

async function buildAlbumPage(loc) {
  const albumId = String(loc.albumId || '');
  const page = Math.max(1, Number(loc.page) || 1);
  const current = withFrom(
    { kind: 'album', albumId: albumId, title: loc.title || '', page: page },
    loc.from || { kind: 'root' }
  );
  rememberFrom(current);

  let info = null;
  let pageTracks = [];
  let totalCount = 0;
  let maxPage = 1;
  let errorMessage = '';
  try {
    info = await fetchAlbumPaged(albumId, page, ALBUM_PAGE);
    pageTracks = info.tracks;
    totalCount = info.totalCount;
    maxPage = info.maxPage;
    if (!pageTracks.length && page > 1) {
      // 越界页码（用户手滑或专辑缩水）回第 1 段
      info = await fetchAlbumPaged(albumId, 1, ALBUM_PAGE);
      pageTracks = info.tracks;
      totalCount = info.totalCount;
      maxPage = info.maxPage;
    }
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    // 新接口失败时退回老接口，至少能看前 30 集
    try {
      info = await fetchAlbumWindow(albumId, '');
      pageTracks = info.tracks.slice(0, ALBUM_PAGE);
      totalCount = info.totalCount;
      maxPage = Math.max(1, Math.ceil((totalCount || pageTracks.length) / ALBUM_PAGE));
    } catch (inner) {
      info = null;
    }
  }

  // 主播的其他专辑：老接口附带，失败不影响本页
  if (info && info.album && !(info.album.anchorAlbums || []).length) {
    try {
      const extra = await fetchAlbumWindow(albumId, '');
      if (extra && extra.album && extra.album.anchorAlbums) {
        info.album.anchorAlbums = extra.album.anchorAlbums;
      }
      if (!info.album.cover && extra && extra.album) info.album.cover = extra.album.cover;
      if (!info.album.intro && extra && extra.album) info.album.intro = extra.album.intro;
    } catch (ignore) {
      /* 取不到就跳过 */
    }
  }

  const account = await fetchAccount(false);

  if (!info) {
    return {
      id: 'xm_album_error_' + albumId,
      title: '专辑',
      subtitle: '加载失败',
      currentPath: '/album',
      headerActions: pageHead(current),
      blocks: [backBar(current), emptyState('xm_album_fail', '专辑加载失败', errorMessage || '检查网络后重试')].filter(Boolean)
    };
  }

  const album = info.album;
  if (!album.title && loc.title) album.title = loc.title;
  const shelfOn = isOnShelf(album.albumId);
  const last = readLast();
  const expanded = Boolean((readJson(KV_EXPANDED, {}) || {})[String(album.albumId)]);
  const blocks = [backBar(current), albumHeaderLayout(album, account, statText(album))].filter(Boolean);

  const intro = introLayout(album, expanded);
  if (intro) blocks.push(intro);

  if (album.isVipFree || album.isPaid) {
    const tips = [];
    if (album.isVipFree) {
      tips.push(
        account.isVip
          ? '你的账号是 VIP，这本会员畅听专辑可以整本收听。'
          : '这是会员畅听专辑：登录 VIP 账号后可整本收听，未登录只能听到试听片段。'
      );
    } else {
      tips.push('这是付费专辑：需要先在喜马拉雅购买过才能整本收听；VIP 不等于已购买。');
    }
    blocks.push({
      id: 'xm_album_rights',
      type: 'layout',
      root: {
        type: 'column',
        padding: 10,
        gap: 4,
        radius: 14,
        background: C.accentWash,
        children: [
          { type: 'text', text: album.isVipFree ? 'VIP 权益说明' : '付费说明', color: C.accent, fontSize: 13, bold: true },
          { type: 'text', text: tips.join(' '), color: C.textSub, fontSize: 12 }
        ]
      }
    });
  }

  const total = totalCount || pageTracks.length;
  const start = (page - 1) * ALBUM_PAGE + 1;
  const end = total ? Math.min(page * ALBUM_PAGE, total) : start + pageTracks.length - 1;
  const lastTrackId = last && last.trackId ? String(last.trackId) : '';
  const items = pageTracks.map(function (track, index) {
    const extra = track.pluginExtra || {};
    const no = start + index;
    const rawTitle = String(track.title || '');
    const isLast = lastTrackId && String(track.id) === lastTrackId;
    // 标题本身带集号的（"1.治国的根本"、"第5集…"）就不再重复加序号
    const hasNo = /^\s*(\d+\s*[.、．,)]|第\s*\d+\s*[集话期]|番外\s*\d*)/.test(rawTitle);
    const access = trackAccessLabel(extra, album);
    return {
      id: track.id,
      title: (hasNo ? '' : no + '. ') + rawTitle + (isLast ? '  ⟨上次听到⟩' : ''),
      subtitle: [
        formatDuration(track.durationMs),
        access,
        extra.playtimes ? formatCount(extra.playtimes) + ' 播放' : ''
      ]
        .filter(Boolean)
        .join(' · '),
      coverUrl: track.coverUrl || undefined,
      actionId: 'playTrack',
      payload: {
        track: track,
        trackId: extra.trackId,
        albumId: album.albumId,
        index: index,
        queueLength: pageTracks.length,
        albumLoc: current,
        from: current
      },
      track: track,
      actions: trackActions(track, current),
      contextActions: trackActions(track, current),
      presentation: {
        coverShape: 'square',
        // 宿主章节行实际显示 metadataLine（它会盖掉 subtitle），所以权益标签必须写进这里；
        // 再配一个 badges 标签，让「免费 / 付费」在列表里更醒目。
        badges: [{ text: access }],
        metadataLine:
          (isLast ? '上次听到 · ' : '') + formatDuration(track.durationMs) + ' · ' + access
      }
    };
  });

  if (items.length) {
    // 与官方一致的入口：先「按集数范围跳转」，再章节列表，最后上一段/下一段
    blocks.push(
      rangeChips('xm_album_ranges', album.albumId, album.title, page, total, ALBUM_PAGE, current.from)
    );
    blocks.push({
      id: 'xm_album_tracks',
      type: 'media_list',
      title: '第 ' + start + '–' + end + ' 集' + (total ? '（共 ' + total + ' 集）' : ''),
      items: items
    });

    const totalPages = Math.max(1, Math.ceil(total / ALBUM_PAGE));
    const chips = [];
    const at = function (p) {
      return { albumId: album.albumId, title: album.title, page: p, from: current.from };
    };
    if (page > 1) {
      chips.push({
        id: 'pg_prev',
        label: '← 上一段',
        selected: false,
        actionId: 'openAlbumPage',
        payload: at(page - 1)
      });
    }
    chips.push({
      id: 'pg_cur',
      label: '第 ' + page + ' / ' + totalPages + ' 段',
      selected: true,
      actionId: 'openAlbumPage',
      payload: at(page)
    });
    if (page < totalPages) {
      chips.push({
        id: 'pg_next',
        label: '下一段 →',
        selected: false,
        actionId: 'openAlbumPage',
        payload: at(page + 1)
      });
    }
    blocks.push(chipsBar('xm_album_pager', chips));
  } else {
    blocks.push(emptyState('xm_album_tracks_empty', '这本专辑还没有章节', errorMessage || '可能正在更新，稍后再来看看'));
  }

  if (album.anchorAlbums && album.anchorAlbums.length) {
    blocks.push(albumGrid('xm_album_more', '主播的其他专辑', album.anchorAlbums.slice(0, 8), current, 2));
  }

  const headerActions = pageHead(current, [
    // 请求失败且当前页没有章节时，提供原专辑/原页重试，不改变分页位置。
    ...(errorMessage && !items.length ? [{
      id: 'xm_album_retry',
      actionId: 'openAlbumPage',
      label: '重新加载',
      iconName: 'refresh',
      payload: { albumId: album.albumId, title: album.title, page: page, from: current.from }
    }] : []),
    {
      id: 'album_play_all',
      actionId: 'playAlbum',
      label: '从第 1 集播放',
      iconName: 'play',
      isPrimary: true,
      payload: { albumId: album.albumId, page: 1 }
    },
    {
      id: 'album_shelf',
      actionId: 'toggleAlbumShelf',
      label: shelfOn ? '已在书架' : '加入书架',
      iconName: 'star',
      payload: { albumId: album.albumId, title: album.title, cover: album.cover }
    }
  ]);

  return {
    id: 'xm_album_' + album.albumId + '_' + page + '_' + PAGE_REV,
    title: album.title || '专辑',
    subtitle: [album.anchorName, (totalCount || pageTracks.length) + ' 集', '第 ' + page + ' 段']
      .filter(Boolean)
      .join(' · '),
    currentPath: '/album',
    headerActions: headerActions,
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：声音详情
// ---------------------------------------------------------------------------

async function buildTrackPage(loc) {
  const trackId = String(loc.trackId || trackIdOf(loc.track) || '');
  const albumId = String(loc.albumId || albumIdOf(loc.track) || '');
  const current = withFrom(
    { kind: 'track', trackId: trackId, albumId: albumId },
    loc.from || { kind: 'root' }
  );
  rememberFrom(current);

  let detail = null;
  let album = { albumId: albumId, title: '', cover: '', anchorName: '' };
  let errorMessage = '';
  try {
    if (albumId) {
      const info = await fetchAlbum(albumId, 1);
      album = info.album;
    }
  } catch (_) {}
  try {
    detail = await fetchTrackDetail(trackId);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
    // 声音详情接口偶发抽风，用列表里的信息兜底，不让整页变错误页
    const fallbackTrack = loc.track || null;
    if (fallbackTrack) {
      const extra = fallbackTrack.pluginExtra || {};
      detail = {
        trackId: trackId,
        title: plainText(fallbackTrack.title || ''),
        intro: plainText(extra.intro || ''),
        duration: Number(extra.durationSec || Math.round((fallbackTrack.durationMs || 0) / 1000)) || 0,
        isPaid: Boolean(extra.isPaid),
        isFree: Boolean(extra.isFree),
        sampleDuration: 0,
        userPermission: false,
        albumId: albumId,
        albumTitle: plainText(extra.albumTitle || album.title || ''),
        albumVipPayType: 0,
        albumPayType: 0,
        cover: fallbackTrack.coverUrl || album.cover || ''
      };
    }
  }

  if (!detail) {
    return {
      id: 'xm_track_error_' + trackId,
      title: '声音',
      subtitle: '加载失败',
      currentPath: '/track',
      headerActions: pageHead(current),
      blocks: [backBar(current), emptyState('xm_track_fail', '声音加载失败', errorMessage || '检查网络后重试')].filter(Boolean)
    };
  }

  const account = await fetchAccount(false);
  const title = detail.title || plainText((loc.track && loc.track.title) || '');
  const meta = [
    album.title ? albumTitleOf(album.title) : detail.albumTitle ? albumTitleOf(detail.albumTitle) : '',
    detail.duration ? formatDuration(detail.duration * 1000) : '',
    detail.isPaid && !detail.isFree ? '付费声音' : '',
    detail.isFree ? '整条免费' : ''
  ]
    .filter(Boolean)
    .join(' · ');

  const blocks = [
    backBar(current),
    {
      id: 'xm_track_head',
      type: 'layout',
      root: {
        type: 'row',
        gap: 12,
        padding: 12,
        radius: 16,
        background: C.surface,
        children: [
          {
            type: 'image',
            url: detail.cover || album.cover || undefined,
            width: 88,
            height: 88,
            radius: 12,
            fit: 'cover'
          },
          {
            type: 'column',
            flex: 1,
            gap: 6,
            children: [
              { type: 'text', text: title || '未命名声音', color: C.text, fontSize: 17, bold: true },
              { type: 'text', text: meta || '喜马拉雅声音', color: C.textSub, fontSize: 12 }
            ]
          }
        ]
      }
    }
  ].filter(Boolean);

  if (detail.intro) {
    blocks.push({
      id: 'xm_track_intro',
      type: 'layout',
      root: {
        type: 'column',
        padding: 12,
        gap: 6,
        radius: 16,
        background: C.surfaceAlt,
        children: [
          { type: 'text', text: '简介', color: C.text, fontSize: 15, bold: true },
          { type: 'text', text: detail.intro, color: C.textMuted, fontSize: 13 }
        ]
      }
    });
  }

  if (detail.isPaid && !detail.userPermission) {
    blocks.push({
      id: 'xm_track_rights',
      type: 'layout',
      root: {
        type: 'column',
        padding: 10,
        gap: 4,
        radius: 14,
        background: C.accentWash,
        children: [
          { type: 'text', text: '这条声音需要购买或会员权益', color: C.accent, fontSize: 13, bold: true },
          {
            type: 'text',
            text: account.isVip
              ? '你已是 VIP：会员畅听专辑会自动拿到完整音频；单独售卖的付费专辑仍需在喜马拉雅购买。'
              : '当前未检测到 VIP 权益，播放可能只能拿到试听片段。',
            color: C.textSub,
            fontSize: 12
          }
        ]
      }
    });
  }

  return {
    id: 'xm_track_' + trackId + '_' + PAGE_REV,
    title: title || '声音详情',
    subtitle: detail.albumTitle || album.title || '',
    currentPath: '/track',
    headerActions: pageHead(current, [
      {
        id: 'track_play',
        actionId: 'playTrack',
        label: '播放这一集',
        iconName: 'play',
        isPrimary: true,
        payload: { track: loc.track || null, trackId: trackId, albumId: albumId, index: 0 }
      }
    ]),
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：我的 / 书架 / 最近
// ---------------------------------------------------------------------------

async function buildMinePage(loc) {
  const current = withFrom({ kind: 'mine' }, loc.from || { kind: 'root' });
  const account = await fetchAccount(true);
  const shelf = readShelf();
  const history = readHistory();
  const blocks = [];
  const mineBack = backBar(current);
  if (mineBack) blocks.push(mineBack);

  if (!account.loggedIn) {
    const mineCard = accountCardBlock('xm_mine_head', account, current);
    if (mineCard) blocks.push(mineCard);
  } else {
    // 已登录不再展示头像 / 昵称 / UID，只保留换号、Cookie、刷新权益入口
    blocks.push(
      chipsBar('xm_mine_actions', [
        { id: 'mine_qr', label: '换号', selected: false, actionId: 'xmQrLogin', payload: {} },
        { id: 'mine_cookie', label: 'Cookie 登录', selected: false, actionId: 'xmCookieLogin', payload: {} },
        { id: 'mine_refresh', label: '刷新权益', selected: false, actionId: 'checkAccount', payload: {} }
      ])
    );
  }

  blocks.push({
    id: 'xm_mine_rights',
    type: 'layout',
    root: {
      type: 'column',
      padding: 12,
      gap: 6,
      radius: 16,
      background: C.surfaceAlt,
      children: [
        { type: 'text', text: 'VIP 权益说明', color: C.accent, fontSize: 13, bold: true },
        {
          type: 'text',
          text: account.isVip
            ? '已检测到 VIP：会员畅听专辑可整本收听；单独售卖的付费专辑仍需购买。'
            : '仅使用你账号本身的权益：会员畅听需登录 VIP，非 VIP 只能试听。',
          color: C.textMuted,
          fontSize: 12
        }
      ]
    }
  });

  if (shelf.length) blocks.push(albumGrid('xm_mine_shelf', '我的书架（' + shelf.length + '）', shelf.slice(0, 6), current, 2));
  if (history.length) blocks.push(historyBlock('xm_mine_history', '最近收听', history.slice(0, 10), current, true));

  return {
    id: 'xm_mine_' + PAGE_REV,
    title: '我的',
    subtitle: account.isVip ? 'VIP 会员' : account.loggedIn ? '普通账号' : '未登录',
    currentPath: '/mine',
    headerActions: pageHead(current),
    blocks: blocks
  };
}

function historyBlock(id, title, history, current, compact) {
  return {
    id: id,
    type: 'media_list',
    title: title,
    items: history.map(function (item, index) {
      const track = {
        id: SOURCE + ':track:' + item.trackId,
        sourceId: SOURCE,
        title: item.title,
        artist: item.albumTitle || '喜马拉雅',
        durationMs: item.durationMs || 0,
        coverUrl: item.coverUrl || '',
        pluginExtra: { trackId: item.trackId, albumId: item.albumId, albumTitle: item.albumTitle }
      };
      return {
        id: track.id,
        title: track.title,
        subtitle: [item.albumTitle ? albumTitleOf(item.albumTitle) : '', formatDuration(item.durationMs)]
          .filter(Boolean)
          .join(' · '),
        coverUrl: track.coverUrl || undefined,
        actionId: 'playHistory',
        payload: { track: track, index: index, albumLoc: current },
        track: track,
        presentation: { coverShape: 'square' }
      };
    })
  };
}

async function buildShelfPage(loc) {
  const current = withFrom({ kind: 'shelf' }, loc.from || { kind: 'root' });
  const shelf = readShelf();
  return {
    id: 'xm_shelf_page_' + PAGE_REV,
    title: '我的书架',
    subtitle: shelf.length + ' 本',
    currentPath: '/shelf',
    headerActions: pageHead(current),
    blocks: [backBar(current)]
      .concat(
        shelf.length
          ? [albumGrid('xm_shelf_grid', '书架', shelf, current, 2)]
          : [emptyState('xm_shelf_empty', '书架还是空的', '在专辑页点「加入书架」，这里就会保存下来')]
      )
      .filter(Boolean)
  };
}

async function buildHistoryPage(loc) {
  const current = withFrom({ kind: 'history' }, loc.from || { kind: 'root' });
  const history = readHistory();
  return {
    id: 'xm_history_page_' + PAGE_REV,
    title: '最近收听',
    subtitle: history.length + ' 条',
    currentPath: '/history',
    headerActions: pageHead(current),
    blocks: [backBar(current)]
      .concat(
        history.length
          ? [historyBlock('xm_history_list', '', history, current)]
          : [emptyState('xm_history_empty', '还没有收听记录', '听过的声音会出现在这里')]
      )
      .filter(Boolean)
  };
}

async function buildPage(loc) {
  const target = loc || { kind: 'root' };
  switch (target.kind) {
    case 'album':
      return buildAlbumPage(target);
    case 'track':
      return buildTrackPage(target);
    case 'search':
      return buildSearchPage(target);
    case 'channel':
      return buildChannelPage(target);
    case 'rank':
      return buildRankPage(target);
    case 'anchor':
      return buildAnchorPage(target);
    case 'mine':
      return buildMinePage(target);
    case 'shelf':
      return buildShelfPage(target);
    case 'history':
      return buildHistoryPage(target);
    default:
      return buildRootPage();
  }
}

// ---------------------------------------------------------------------------
// 取流
// ---------------------------------------------------------------------------

function qualityPreference() {
  const value = String(setting('quality', '64k'));
  if (value === '128k' || value === '24k') return value;
  return '64k';
}

function pickStream(playUrlList, pref) {
  const list = Array.isArray(playUrlList) ? playUrlList : [];
  if (!list.length) return null;
  const score = function (item) {
    const type = String((item && item.type) || '').toUpperCase();
    if (pref === '128k') {
      if (type.indexOf('128') >= 0) return 100;
      if (type.indexOf('64') >= 0) return 60;
      if (type.indexOf('24') >= 0) return 20;
      return 10;
    }
    if (pref === '24k') {
      if (type.indexOf('24') >= 0) return 100;
      if (type.indexOf('32') >= 0) return 80;
      if (type.indexOf('64') >= 0) return 40;
      return 10;
    }
    if (type.indexOf('64') >= 0) return 100;
    if (type.indexOf('32') >= 0) return 80;
    if (type.indexOf('128') >= 0) return 70;
    if (type.indexOf('24') >= 0) return 30;
    return 10;
  };
  return list
    .slice()
    .sort(function (a, b) {
      return score(b) - score(a);
    })[0];
}

function qualityLabelOf(type) {
  const text = String(type || '');
  if (/128/.test(text)) return '128K';
  if (/64/.test(text)) return '64K';
  if (/32/.test(text)) return '32K';
  if (/24/.test(text)) return '24K';
  return '标准音质';
}

function mimeOf(type) {
  const text = String(type || '').toUpperCase();
  if (text.indexOf('MP3') >= 0) return 'audio/mpeg';
  if (text.indexOf('AAC') >= 0) return 'audio/aac';
  return 'audio/mp4';
}

function buildDescriptor(url, quality, type, duration) {
  const mime = mimeOf(type);
  const ext = mime === 'audio/mpeg' ? 'mp3' : 'm4a';
  return {
    url: url,
    headers: { Referer: REFERER, 'User-Agent': UA },
    quality: quality,
    requestedQuality: qualityPreference(),
    mimeType: mime,
    fileExtension: ext,
    downloadUrl: url,
    downloadHeaders: { Referer: REFERER, 'User-Agent': UA },
    expiresAtMs: nowMs() + 110 * 60 * 1000,
    cacheKey: 'xmly_' + (duration || 0)
  };
}

async function resolveTrackStream(track) {
  const trackId = trackIdOf(track);
  if (!trackId) throw new Error('缺少声音 ID');
  const cookie = await getCookie();
  const pref = qualityPreference();

  // 1) PC 接口：登录后常给明文 src
  if (cookie) {
    try {
      const data = await fetchPcAudio(trackId, cookie, pref === '128k' ? 2 : 1);
      const src = String(data.src || '');
      const sample = Number(data.sampleDuration || 0) || 0;
      const duration = Number(data.duration || 0) || 0;
      if (src) {
        return {
          descriptor: buildDescriptor(src, sample ? '试听 ' + sample + ' 秒' : '高品质', 'M4A_128', duration),
          sample: sample,
          source: 'pc'
        };
      }
      log('warn', 'PC 接口没有返回 src，改走移动端取流');
    } catch (error) {
      log('warn', 'PC 取流失败：' + String((error && error.message) || error));
    }
  }

  // 2) 移动端 baseInfo：playUrlList 里的 url 是 AES 加密的
  const info = await fetchBaseInfo(trackId, cookie);
  const list = Array.isArray(info.playUrlList) ? info.playUrlList : [];
  const sample = Number(info.sampleDuration || 0) || 0;
  const duration = Number(info.duration || 0) || 0;
  if (!list.length) {
    return { descriptor: null, sample: sample, source: 'mobile', empty: true, duration: duration };
  }
  const picked = pickStream(list, pref);
  const plain = picked ? aesDecryptLink(picked.url) : '';
  if (!plain) {
    return { descriptor: null, sample: sample, source: 'mobile', empty: true, duration: duration };
  }
  return {
    descriptor: buildDescriptor(
      plain,
      sample ? '试听 ' + sample + ' 秒' : qualityLabelOf(picked.type),
      picked.type,
      duration
    ),
    sample: sample,
    source: 'mobile',
    duration: duration
  };
}

function entitlementHint(result) {
  if (!result) return '没有取到音频地址';
  if (result.sample > 0) {
    return '只返回了 ' + result.sample + ' 秒试听：当前账号没有覆盖这条声音的权益（VIP 不含单独售卖的付费专辑，需在喜马拉雅购买）';
  }
  if (result.empty) return '喜马拉雅没有下发可播放地址，可能需要购买该专辑，或登录已失效';
  return '';
}

// ---------------------------------------------------------------------------
// 账号接口
// ---------------------------------------------------------------------------

function buildSummary(account) {
  if (!account || !account.loggedIn) {
    return {
      loggedIn: false,
      status: 'loggedOut',
      description: '未登录：免费专辑可直接听，VIP 畅听与搜索需要登录',
      supportsRenewal: false,
      canRenew: false,
      renewBeforeHours: 24,
      loginMethods: ['cookie']
    };
  }
  const uid = String(account.uid || '');
  return {
    loggedIn: true,
    status: 'healthy',
    accountIdMasked: uid && uid.length > 4 ? uid.slice(0, 3) + '****' + uid.slice(-2) : uid,
    nickname: account.nickname || '喜马拉雅用户',
    avatarUrl: account.avatar || null,
    description: account.isVip ? 'VIP 会员已登录，会员畅听专辑可听全书' : '已登录，普通账号（非 VIP）',
    details: {
      会员状态: account.isVip ? 'VIP' : '普通账号',
      权益来源: '喜马拉雅账号本人权益',
      UID: uid
    },
    supportsRenewal: false,
    canRenew: false,
    expiresAt: null,
    lastVerifiedAt: Math.round(nowMs() / 1000),
    renewBeforeHours: 24,
    loginMethods: ['cookie']
  };
}

const accountApi = {
  async getSummary() {
    try {
      return buildSummary(await fetchAccount(true));
    } catch (_) {
      return buildSummary({ loggedIn: false });
    }
  },

  async startLogin(args) {
    const method = String((args && args.method) || 'qr').toLowerCase();
    if (method !== 'cookie') {
      try {
        const qr = await genQrSession();
        return {
          qrAuth: {
            sessionId: qr.sid,
            title: '扫码登录喜马拉雅',
            subtitle: '打开喜马拉雅 App → 右上角「+」→ 扫一扫，手机上确认后自动登录',
            qrData: qrContentOf(qr.qrId),
            pollActionId: 'account.pollLogin'
          }
        };
      } catch (error) {
        return {
          toast: '二维码获取失败，请改用 Cookie 登录：' + String((error && error.message) || error)
        };
      }
    }
    return {
      formAuth: {
        sessionId: 'xmly_' + nowMs(),
        title: '登录喜马拉雅账号',
        subtitle: '用你自己的账号登录，VIP 权益才会生效',
        helperText:
          '电脑浏览器登录 www.ximalaya.com → F12 → Network → 任意请求的 Cookie 整段复制。关键是 1&_token=...，只粘「12345678&xxxx」这段也可以。凭据只加密保存在本机。',
        submitActionId: 'completeCookieLogin',
        submitLabel: '验证并登录',
        fields: [
          {
            key: 'cookie',
            label: 'Cookie 或 1&_token',
            placeholder: '1&_token=12345678&abcdef...',
            multiline: true
          }
        ]
      }
    };
  },

  async pollLogin(args) {
    const sid = String((args && args.sessionId) || '');
    const session = QR_SESSIONS.get(sid);
    if (!session || !session.qrId) {
      return { status: 'expired', message: '二维码已失效，请重新获取' };
    }
    if (nowMs() - session.at > QR_TTL_MS) {
      QR_SESSIONS.delete(sid);
      return { status: 'expired', message: '二维码已过期，请点「刷新二维码」' };
    }

    // 严格串行 + 3 秒节流：并发或高频查询会让 passport 直接把码判成失效
    if (session.busy) {
      return session.lastResult || { status: 'waiting', message: '等待扫码…' };
    }
    if (session.lastAt && session.lastResult && nowMs() - session.lastAt < 1500) {
      return session.lastResult;
    }

    session.busy = true;
    session.lastAt = nowMs();
    const remember = function (result) {
      session.busy = false;
      if (result.status !== 'expired') session.lastResult = result;
      return result;
    };

    let res = null;
    try {
      res = await checkQrOnce(session.qrId, session.jar);
    } catch (error) {
      return remember({ status: 'waiting', message: '等待扫码…' });
    }

    // 服务端可能在响应里种/清 cookie，先收进 jar
    cookieJarFromSetCookie(headerValue(res && res.headers, 'set-cookie'), session.jar);

    const body = (res && res.body) || {};
    const ret = Number(body.ret);
    const msg = String(body.msg || '');

    // 只要响应里带了登录凭据，就按成功处理，不依赖返回码枚举
    let cred = extractQrCredential(res, body);
    // 官方扫码成功后可能只回一个跳转地址，登录态在跳过去的那一步才种下
    if (!cred.cookie) {
      const urls = pickLoginUrl(body, 0, []);
      for (let i = 0; i < urls.length && !cred.cookie; i++) {
        cred = await followLoginUrl(urls[i], session.jar);
      }
    }
    if (cred.cookie) {
      const verify = await verifyCookie(cred.cookie, cred.uid);
      if (verify.ok) {
        await host.storage.secretSet('cookie', cred.cookie);
        accountCache = null;
        const account = await fetchAccount(true);
        QR_SESSIONS.delete(sid);
        return {
          status: 'authenticated',
          accountChanged: true,
          message:
            '已登录：' +
            (account.nickname || verify.uid) +
            (account.isVip ? '（VIP 会员）' : '（普通账号）')
        };
      }
      session.busy = false;
      return {
        status: 'error',
        message: '手机上已确认，但这台设备没接住登录凭据，请改用「用 Cookie」登录'
      };
    }

    if (ret === 32000) {
      session.goneCount = 0;
      return remember({ status: 'waiting', message: '等待扫码…' });
    }

    if (ret === 32001 || /失效|过期|expire/i.test(msg)) {
      // 扫码确认的瞬间服务端也可能先回「失效」，多给两次机会再判死
      session.goneCount = Number(session.goneCount || 0) + 1;
      if (session.goneCount <= 3) {
        return remember({ status: 'scanned', message: '正在确认登录…' });
      }
      QR_SESSIONS.delete(sid);
      return {
        status: 'expired',
        message: '二维码已失效。若手机上已显示登录成功，说明本机没接住登录态，请改用「用 Cookie」登录'
      };
    }

    session.goneCount = 0;
    if (/取消|cancel/i.test(msg)) {
      QR_SESSIONS.delete(sid);
      return { status: 'error', message: '已在手机端取消登录' };
    }
    return remember({ status: 'scanned', message: '已扫码，请在手机端点「确认登录」' });
  },

  async checkHealth() {
    const cookie = await getCookie();
    if (!cookie) {
      return { outcome: 'unavailable', message: '尚未登录喜马拉雅账号', summary: buildSummary({ loggedIn: false }) };
    }
    const account = await fetchAccount(true);
    if (!account.loggedIn || !account.uid) {
      return { outcome: 'failed', message: '登录状态无效，请重新粘贴 Cookie', summary: buildSummary({ loggedIn: false }) };
    }
    return { outcome: 'success', message: '登录态正常', summary: buildSummary(account) };
  },

  async logout() {
    await clearCookie();
    return { outcome: 'success', message: '已退出喜马拉雅账号' };
  }
};

// ---------------------------------------------------------------------------
// 播放动作
// ---------------------------------------------------------------------------

async function playFromAlbum(albumId, page, startIndex) {
  const info = await fetchAlbum(albumId, page);
  const tracks = info.tracks;
  if (!tracks.length) return { toast: '这本专辑还没有可播放的章节' };
  const index = Math.max(0, Math.min(tracks.length - 1, Number(startIndex) || 0));
  const target = tracks[index];
  writeLast(target, info.album);
  pushHistory(target, info.album);
  const orderNo = (target.pluginExtra && target.pluginExtra.orderNo) || index + 1;
  return {
    toast: albumTitleOf(info.album.title) + ' · 从第 ' + orderNo + ' 集开始',
    playTracks: tracks,
    startIndex: index
  };
}

// ---------------------------------------------------------------------------
// 插件入口
// ---------------------------------------------------------------------------

globalThis.sollinPlugin = {
  account: accountApi,

  async onActivate() {
    log('info', '喜马拉雅听书已加载 v' + PLUGIN_VERSION);
    try {
      const account = await fetchAccount(true);
      log('info', '账号：' + (account.loggedIn ? (account.isVip ? 'VIP' : '普通') : '未登录'));
    } catch (_) {}
    return { ok: true };
  },

  async onSettingsChanged() {
    accountCache = null;
    Object.keys(memoryCache).forEach(function (key) {
      delete memoryCache[key];
    });
  },

  async testConnection() {
    try {
      const info = await fetchAlbum('248003', 1);
      return { ok: true, message: '接口正常，示例专辑返回 ' + info.tracks.length + ' 集' };
    } catch (error) {
      return { ok: false, message: '连接失败：' + String((error && error.message) || error) };
    }
  },

  async getHomeSections() {
    const loc = { kind: 'root' };
    const account = await fetchAccount(false);
    const shelf = readShelf();
    const last = readLast();
    const blocks = [];

    // 仅在未登录时提示登录；已登录不再露出头像 / 昵称 / UID
    const homeAccountCard = accountCardBlock('xm.home.account', account, loc);
    if (homeAccountCard) blocks.push(homeAccountCard);

    // 官方首页金刚区：常用入口一行直达，actionId 全部沿用现有能力。
    blocks.push(
      chipsBar('xm.home.quick', [
        { id: 'xm_q_shelf', label: '我的书架', selected: false, actionId: 'openShelf', payload: { from: loc } },
        { id: 'xm_q_history', label: '收听历史', selected: false, actionId: 'openHistory', payload: { from: loc } },
        { id: 'xm_q_mine', label: '我的账号', selected: false, actionId: 'openMine', payload: { from: loc } }
      ])
    );

    // 首页内嵌搜索框：不用离开插件就能搜，贴专辑 ID / 链接也能直接开
    blocks.push({
      id: 'xm.home.search',
      type: 'prompt_input',
      title: '搜喜马拉雅：书名、单集、主播',
      placeholder: '例如：三体、盗墓笔记、郭德纲',
      submitActionId: 'searchSubmit',
      submitLabel: '搜索'
    });

    if (last) {
      blocks.push({
        id: 'xm.home.continue',
        type: 'media_list',
        title: '继续收听',
        items: [
          {
            id: 'home_continue',
            title: last.trackTitle,
            subtitle:
              (last.albumTitle ? albumTitleOf(last.albumTitle) : '') +
              (last.index ? ' · 第 ' + last.index + ' 集' : ''),
            coverUrl: last.coverUrl || undefined,
            actionId: 'continueLast',
            payload: { loc: last },
            presentation: { coverShape: 'square' }
          }
        ]
      });
    }

    if (shelf.length) {
      blocks.push({
        id: 'xm.home.shelf',
        type: 'grouped_cards',
        columns: 1,
        title: '我的书架',
        items: shelf.slice(0, 6).map(function (album) {
          return albumCard(album, loc);
        })
      });
    }

    const featured = (
      await Promise.all(
        FEATURED_ALBUM_IDS.map(function (albumId) {
          return fetchAlbum(albumId, 1)
            .then(function (info) {
              return info.album;
            })
            .catch(function () {
              return null;
            });
        })
      )
    ).filter(Boolean);

    if (featured.length) {
      blocks.push({
        id: 'xm.home.featured',
        type: 'grouped_cards',
        columns: 1,
        title: '编辑精选',
        items: featured.slice(0, 6).map(function (album) {
          return albumCard(album, loc);
        })
      });
    }

    blocks.push(rankTabBar('xm.home.discover', loc));

    blocks.push(
      chipsBar(
        'xm.home.channels',
        CHANNELS.map(function (ch) {
          return {
            id: ch.id,
            label: ch.label,
            selected: false,
            actionId: 'openChannel',
            iconName: ch.iconName,
            payload: { code: ch.code, title: ch.label, channelId: ch.id, from: loc }
          };
        })
      )
    );

    return blocks;
  },

  async getLibraryPage(args) {
    const a = args || {};
    const path = String(a.path || '');
    const filter = String(a.filterChipId || a.filter || '');
    // 宿主的搜索框会把关键词一起传进来，别丢掉
    let keyword = String(a.query || a.q || a.keyword || a.searchQuery || '').trim();
    if (!keyword && path.indexOf('/search/') === 0) keyword = decodeURIComponent(path.slice(8));
    if (!keyword && path.indexOf('?') > 0) {
      const m = path.match(/[?&](?:q|query|keyword)=([^&]+)/);
      if (m) keyword = decodeURIComponent(m[1]);
    }
    const core = String(a.type || a.core || '').toLowerCase() === 'track' ? 'track' : 'album';
    const pageNo = Math.max(1, Number(a.page || 1) || 1);

    if (path === '/mine' || filter === 'mine') return buildMinePage({ kind: 'mine' });
    if (path === '/shelf' || filter === 'shelf') return buildShelfPage({ kind: 'shelf' });
    if (path === '/history' || filter === 'history') return buildHistoryPage({ kind: 'history' });
    if (path.indexOf('/search') === 0 || filter === 'search') {
      return buildSearchPage({ kind: 'search', q: keyword, core: core, page: pageNo });
    }
    if (path.indexOf('/album/') === 0) {
      return buildAlbumPage({ kind: 'album', albumId: path.slice(7) });
    }
    if (path.indexOf('/anchor/') === 0) {
      return buildAnchorPage({ kind: 'anchor', uid: path.slice(8) });
    }
    return buildRootPage();
  },

  async getPlaylists() {
    return readShelf().map(function (album) {
      return {
        id: SOURCE + ':album:' + album.albumId,
        playlistId: SOURCE + ':album:' + album.albumId,
        sourceId: SOURCE,
        remoteSource: SOURCE,
        remotePlaylistId: String(album.albumId),
        title: album.title,
        name: album.title,
        cover: album.cover || null,
        coverUrl: album.cover || null,
        creatorName: album.anchorName || '',
        author: album.anchorName || '',
        trackCount: Number(album.trackCount || 0) || null,
        description: '喜马拉雅书架',
        tracks: []
      };
    });
  },

  async getPlaylistTracks(args) {
    const raw = String((args && (args.playlistId || args.id)) || '');
    const albumId = raw.indexOf(SOURCE + ':album:') === 0 ? raw.slice((SOURCE + ':album:').length) : raw;
    if (!albumId) return { tracks: [], hasMore: false };
    const info = await fetchAlbum(albumId, 1);
    return { tracks: info.tracks, total: info.totalCount, hasMore: info.maxPageId > 1 };
  },

  async search(args) {
    const query = String((args && args.query) || '').trim();
    const type = String((args && args.type) || 'album').toLowerCase();
    const page = Math.max(1, Number((args && args.page) || 1));
    if (!query) return { tracks: [], albums: [], artists: [], playlists: [], total: 0, hasMore: false };

    // 贴专辑 ID / 链接直接给专辑
    const idMatch = query.match(/\/album\/(\d+)/) || query.match(/^(\d{5,})$/);
    if (idMatch && type !== 'song' && type !== 'track') {
      try {
        const info = await fetchAlbumPaged(idMatch[1], 1, ALBUM_PAGE);
        const album = info.album;
        return {
          albums: album ? [album] : [],
          playlists: album ? [album] : [],
          tracks: [],
          artists: [],
          total: album ? 1 : 0,
          hasMore: false
        };
      } catch (_) {
        /* 回落到普通搜索 */
      }
    }

    const core = type === 'track' || type === 'song' ? 'track'
      : type === 'artist' || type === 'anchor' || type === 'author' || type === 'user' ? 'user'
      : 'album';
    try {
      const data = await fetchSearch(query, core, page);
      const parsed = parseSearchResult(data);
      const total = Number(parsed.total || 0) || 0;
      return {
        albums: parsed.albums,
        tracks: parsed.tracks,
        artists: parsed.anchors,
        playlists: [],
        total: total,
        hasMore: page * SEARCH_PAGE_SIZE < total
      };
    } catch (error) {
      throw error;
    }
  },

  // 宿主搜索框的热词与联想
  async getHotSearch() {
    return {
      words: HOT_KEYWORDS.map(function (word, index) {
        return { keyword: word, subtitle: null, badge: index < 3 ? '热' : null };
      })
    };
  },

  async getSearchTips(args) {
    const q = String((args && (args.query || args.q)) || '').toLowerCase();
    if (!q) return { tips: [] };
    return {
      tips: HOT_KEYWORDS.filter(function (w) {
        return w.toLowerCase().indexOf(q) !== -1;
      }).slice(0, 6)
    };
  },

  async getSupportedQualities() {
    return {
      activeScriptName: '喜马拉雅官方取流',
      platformPreferences: { ximalaya: qualityPreference() },
      bySource: {
        ximalaya: [
          { id: '128k', label: '128K 高品质', description: '账号有权限时优先，会员专辑通常可用' },
          { id: '64k', label: '64K 标准', description: '默认，兼容性最好' },
          { id: '24k', label: '24K 省流', description: '弱网或流量紧张时使用' }
        ]
      }
    };
  },

  async getLyrics() {
    return null;
  },

  async getTrackActions(args) {
    let raw = (args && (args.track || args.item)) || args;
    if (typeof raw === 'string') raw = { id: raw, sourceId: SOURCE };
    if (raw && !raw.id && raw.trackId) {
      raw = {
        id: SOURCE + ':track:' + raw.trackId,
        sourceId: SOURCE,
        title: raw.title || '',
        pluginExtra: { trackId: String(raw.trackId), albumId: String(raw.albumId || '') }
      };
    }
    if (!isXmTrack(raw)) return [];
    return [
      {
        id: 'xm_track_detail',
        actionId: 'openTrack',
        title: '声音详情',
        subtitle: '查看更多信息',
        order: 20,
        payload: {
          track: raw,
          trackId: trackIdOf(raw),
          albumId: albumIdOf(raw),
          from: { kind: 'root' }
        }
      },
      {
        id: 'xm_track_album',
        actionId: 'openAlbum',
        title: '查看专辑',
        subtitle: '打开专辑章节列表',
        order: 30,
        payload: { albumId: albumIdOf(raw), from: { kind: 'root' } }
      }
    ];
  },

  async getTrackContextActions(args) {
    const raw = (args && (args.track || args.item)) || args;
    if (!raw || !isXmTrack(raw)) return [];
    return trackActions(raw, { kind: 'root' });
  },

  async onToggleFavorite(args) {
    const track = args && args.track;
    const albumId = albumIdOf(track);
    if (!albumId) return { ok: false, message: '缺少专辑信息' };
    const extra = (track && track.pluginExtra) || {};
    toggleShelf({
      albumId: albumId,
      title: extra.albumTitle || '',
      cover: (track && track.coverUrl) || '',
      anchorName: extra.anchorName || ''
    });
    return { ok: true };
  },

  async resolveStream(args) {
    const track = args && args.track;
    if (!track) return null;
    let result = null;
    try {
      result = await resolveTrackStream(track);
    } catch (error) {
      log('warn', '取流异常：' + String((error && error.message) || error));
      return null;
    }
    const hint = entitlementHint(result);
    if (!result.descriptor) {
      log('warn', hint);
      return null;
    }
    if (result.sample > 0) log('warn', hint);
    writeLast(track, null);
    return Object.assign({}, result.descriptor, hint ? { notice: hint } : {});
  },

  async invokeAction(args) {
    const rawAction = String((args && (args.actionId || args.id)) || '');
    const ALIAS = {
      root_search: 'openSearch',
      hero_search: 'openSearch',
      home_search: 'openSearch',
      search_again: 'openSearch',
      openAccount: 'openMine',
      hero_mine: 'openMine',
      home_mine: 'openMine',
      album_play_all: 'playAlbum',
      album_shelf: 'toggleAlbumShelf',
      xm_back: 'goBack',
      track_play: 'playTrack',
      channel_refresh: 'refreshPage',
      xmQrLogin: 'xmQrLogin',
      xmCookieLogin: 'xmCookieLogin',
      searchSubmit: 'searchSubmit'
    };
    let actionId = String(ALIAS[rawAction] || rawAction);
    const payload = (args && args.payload) || {};

    // 有些宿主在点击条目/芯片时回传的是元素 id 而不是 actionId，这里按 id 形态兜底
    if (!ALIAS[rawAction]) {
      if (/^pg_(prev|next|cur)$/.test(rawAction)) {
        if (payload.albumId) actionId = 'openAlbumPage';
        else if (payload.code) actionId = 'openChannelPage';
        else if (payload.q !== undefined) actionId = 'openSearch';
      } else if (/^range_\d+$/.test(rawAction)) {
        // 「按集数范围跳转」芯片：若宿主只回传 id，就从 id 里把段号取回来
        if (!payload.page) payload.page = Number(rawAction.slice(6)) || 1;
        actionId = 'openAlbumPage';
      } else if (rawAction === 'range_prev_window' || rawAction === 'range_next_window') {
        actionId = 'openAlbumPage';
      } else if (/^hot_\d+$/.test(rawAction)) {
        const hotIndex = Number(rawAction.slice(4));
        if (!payload.q && HOT_KEYWORDS[hotIndex]) payload.q = HOT_KEYWORDS[hotIndex];
        actionId = 'openSearch';
      } else if (/^sc_(all|album|track|user)$/.test(rawAction)) {
        actionId = 'openSearch';
        if (!payload.core) payload.core = rawAction.slice(3);
      } else if (/^anchor_\d+(_\d+)?$/.test(rawAction)) {
        actionId = 'openAnchor';
        if (!payload.uid) payload.uid = String(rawAction.split('_')[1] || '');
      } else if (/^ch_/.test(rawAction)) {
        actionId = 'openChannel';
      } else if (/^rank_(hot|free|paid|new)$/.test(rawAction)) {
        actionId = 'openRank';
        if (!payload.tabId) payload.tabId = rawAction.slice(5);
      } else if (/^album_\d+$/.test(rawAction)) {
        actionId = 'openAlbum';
      } else if (/^ximalaya:track:/.test(rawAction)) {
        actionId = 'playTrack';
      } else if (/^continue_/.test(rawAction)) {
        actionId = 'continueLast';
      } else if (/^(home_continue|login_hint_item|search_login_item|channel_login_item)$/.test(rawAction)) {
        actionId = 'openMine';
      } else if (rawAction === 'search_login_item') {
        actionId = 'openMine';
      }
    }

    if (actionId === 'completeCookieLogin') {
      const raw = String(payload.cookie || payload.value || '');
      const parsed = parseCookieInput(raw);
      if (!parsed.cookie) return { toast: '没有识别到 1&_token，请复制完整 Cookie' };
      const verify = await verifyCookie(parsed.cookie, parsed.uid);
      if (!verify.ok && verify.reason === 'invalid') {
        return { toast: '这份 Cookie 已被喜马拉雅判定为无效或已过期，请重新从浏览器复制' };
      }
      await host.storage.secretSet('cookie', parsed.cookie);
      accountCache = null;
      const account = await fetchAccount(true);
      if (!account.loggedIn || !account.uid) {
        return { toast: 'Cookie 已保存，但没校验到登录态，请重新复制一次完整 Cookie' };
      }
      return {
        toast: (account.isVip ? 'VIP ' : '') + '已登录：' + (account.nickname || account.uid),
        accountChanged: true,
        refreshView: true
      };
    }

    if (actionId === 'openAccountPanel') {
      if (payload && payload.openPanel) return { openAccountPanel: true };
      return accountApi.startLogin({ method: payload && payload.method ? payload.method : 'qr' });
    }

    if (actionId === 'xmQrLogin') {
      return accountApi.startLogin({ method: 'qr' });
    }

    if (actionId === 'xmCookieLogin') {
      return accountApi.startLogin({ method: 'cookie' });
    }

    if (actionId === 'checkAccount') {
      accountCache = null;
      const account = await fetchAccount(true);
      return {
        toast: account.loggedIn
          ? (account.isVip ? 'VIP 权益已确认' : '已登录，但当前账号不是 VIP') + ' · ' + (account.nickname || account.uid)
          : '还没有登录',
        refreshView: true
      };
    }

    if (actionId === 'toggleAcctMenu') {
      // 展开/收起首页账号卡的操作按钮；不碰登录态与任何权益判定。
      const open = String(setting(KV_ACCT_MENU, '0')) === '1';
      xyKvMemo[KV_ACCT_MENU] = open ? '0' : '1';
      host.storage.kvSet(KV_ACCT_MENU, open ? '0' : '1');
      return { refreshView: true };
    }

    if (actionId === 'goBack') {
      return { page: await buildPage(payload.to || { kind: 'root' }), replacePage: true };
    }

    if (actionId === 'openSearch') {
      return {
        page: await buildPage(
          Object.assign(
            { kind: 'search', q: payload.q || '', core: payload.core || 'album', page: payload.page || 1 },
            { from: payload.from || { kind: 'root' } }
          )
        ),
        replacePage: true
      };
    }

    if (actionId === 'openChannel' || actionId === 'openChannelPage') {
      return {
        page: await buildPage({
          kind: 'channel',
          code: payload.code || payload.channelCode || '',
          q: payload.q || payload.keyword || '',
          title: payload.title || '',
          channelId: payload.channelId,
          page: payload.page || 1,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openRank' || actionId === 'openRankPage') {
      const tabId = String(payload.tabId || payload.tab || (rawAction.indexOf('rank_') === 0 ? rawAction.slice(5) : '') || 'hot');
      return {
        page: await buildPage({
          kind: 'rank',
          tabId: tabId,
          page: payload.page || 1,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'searchSubmit') {
      // 首页 prompt_input 提交：宿主可能把关键词放在不同字段里
      const q = String(
        payload.query || payload.input || payload.text || payload.value || payload.keyword || payload.q || ''
      ).trim();
      if (!q) return { toast: '请输入要搜索的内容' };
      return {
        page: await buildSearchPage({ kind: 'search', q: q, core: 'all', page: 1, from: { kind: 'root' } }),
        replacePage: true
      };
    }

    if (actionId === 'openAnchor' || actionId === 'openAnchorPage') {
      const uid = String(payload.uid || payload.anchorId || '');
      if (!uid) return { toast: '缺少主播 ID' };
      return {
        page: await buildPage({
          kind: 'anchor',
          uid: uid,
          name: payload.name || '',
          page: payload.page || 1,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openAlbum' || actionId === 'openAlbumPage') {
      return {
        page: await buildPage({
          kind: 'album',
          albumId: String(payload.albumId || ''),
          title: payload.title || '',
          page: payload.page || 1,
          cursor: payload.cursor || '',
          cursorOrder: payload.cursorOrder || 0,
          dir: payload.dir || '',
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openTrack') {
      const track = payload.track || null;
      const trackId = String(payload.trackId || trackIdOf(track) || '');
      if (!trackId) return { toast: '缺少声音 ID' };
      return {
        page: await buildPage({
          kind: 'track',
          trackId: trackId,
          albumId: String(payload.albumId || albumIdOf(track) || ''),
          track: track,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openMine') {
      return { page: await buildMinePage({ from: payload.from || { kind: 'root' } }), replacePage: true };
    }

    if (actionId === 'openShelf') {
      return { page: await buildShelfPage({ from: payload.from || { kind: 'root' } }), replacePage: true };
    }

    if (actionId === 'openHistory') {
      return { page: await buildHistoryPage({ from: payload.from || { kind: 'root' } }), replacePage: true };
    }

    if (actionId === 'refreshPage') {
      return { page: await buildPage(payload.loc || { kind: 'root' }), replacePage: true, keepScroll: true };
    }

    if (actionId === 'playAlbum') {
      try {
        return await playFromAlbum(String(payload.albumId || ''), payload.page || 1, 0);
      } catch (error) {
        return { toast: '播放失败：' + String((error && error.message) || error) };
      }
    }

    if (actionId === 'playTrack') {
      const track = payload.track || null;
      const trackId = String(payload.trackId || trackIdOf(track) || '');
      if (!trackId) return { toast: '缺少声音 ID' };
      let queue = [
        track || {
          id: SOURCE + ':track:' + trackId,
          sourceId: SOURCE,
          title: '',
          pluginExtra: { trackId: trackId, albumId: String(payload.albumId || '') }
        }
      ];
      let startIndex = 0;
      try {
        const albId = String(payload.albumId || albumIdOf(track) || '');
        if (albId) {
          // 以这一集为游标取回一段窗口，播放队列自然续上
          const info = await fetchAlbumWindow(albId, trackId);
          const idx = trackIndexOf(info.tracks, trackId);
          if (idx >= 0) {
            queue = info.tracks;
            startIndex = idx;
          }
        }
      } catch (_) {}
      const target = queue[startIndex] || queue[0];
      writeLast(target, null);
      pushHistory(target, null);
      return { playTracks: queue, startIndex: startIndex };
    }

    if (actionId === 'playHistory' || actionId === 'continueLast') {
      const track = payload.track || null;
      const loc = payload.loc || null;
      const trackId = String(payload.trackId || trackIdOf(track) || (loc && loc.trackId) || '');
      const albumId = String(payload.albumId || albumIdOf(track) || (loc && loc.albumId) || '');
      if (!trackId) return { toast: '这条记录缺少声音 ID' };
      let queue = [
        track || {
          id: SOURCE + ':track:' + trackId,
          sourceId: SOURCE,
          title: (loc && loc.trackTitle) || '',
          coverUrl: (loc && loc.coverUrl) || '',
          pluginExtra: { trackId: trackId, albumId: albumId }
        }
      ];
      let startIndex = 0;
      try {
        if (albumId) {
          const info = await fetchAlbum(albumId, 1);
          const found = info.tracks.findIndex(function (item) {
            return String(item.pluginExtra.trackId) === trackId;
          });
          if (found >= 0) {
            queue = info.tracks;
            startIndex = found;
          }
        }
      } catch (_) {}
      const target = queue[startIndex] || queue[0];
      writeLast(target, null);
      return { playTracks: queue, startIndex: startIndex };
    }

    if (actionId === 'toggleAlbumShelf') {
      const album = {
        albumId: String(payload.albumId || ''),
        title: payload.title || '',
        cover: payload.cover || '',
        anchorName: payload.anchorName || ''
      };
      if (!album.albumId) return { toast: '缺少专辑 ID' };
      const result = toggleShelf(album);
      return {
        toast: result.on ? '已加入书架 · ' + albumTitleOf(album.title) : '已从书架移除',
        refreshView: true
      };
    }

    if (actionId === 'toggleIntro') {
      const albumId = String(payload.albumId || '');
      const map = readJson(KV_EXPANDED, {}) || {};
      map[albumId] = !map[albumId];
      writeJson(KV_EXPANDED, map);
      return {
        page: await buildAlbumPage({ kind: 'album', albumId: albumId }),
        replacePage: true,
        keepScroll: true
      };
    }

    if (actionId === 'libSelect') {
      const inner = payload.payload || payload;
      const id = String(inner.id || inner.chipId || inner.filterChipId || '');
      if (id === 'mine') return { page: await buildMinePage({}), replacePage: true };
      if (id === 'shelf') return { page: await buildShelfPage({}), replacePage: true };
      if (id === 'history') return { page: await buildHistoryPage({}), replacePage: true };
      if (id === 'search') return { page: await buildSearchPage({ kind: 'search', q: '' }), replacePage: true };
      return { page: await buildRootPage(), replacePage: true };
    }

    // 最后兜底：按 payload 里的线索猜一个页面，避免用户点了没反应
    if (payload && payload.to) {
      return { page: await buildPage(payload.to), replacePage: true };
    }
    if (payload && payload.albumId) {
      return {
        page: await buildPage({
          kind: 'album',
          albumId: String(payload.albumId),
          page: payload.page || 1,
          cursor: payload.cursor || '',
          cursorOrder: payload.cursorOrder || 0,
          dir: payload.dir || '',
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }
    if (payload && payload.q !== undefined) {
      return {
        page: await buildPage({
          kind: 'search',
          q: payload.q || '',
          core: payload.core || 'album',
          page: payload.page || 1,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    return { toast: '暂不支持：' + (rawAction || '(空)') };
  }
};


// V5: 统一喜马拉雅首页/专辑卡片封面比例；不改连续播放与书架逻辑
(function(p){if(!p||p.__officialHomeV5)return;p.__officialHomeV5=true;function polish(blocks){if(!Array.isArray(blocks))return blocks;blocks.forEach(function(b){if(b&&Array.isArray(b.items))b.items.forEach(function(it){if(it&&(it.coverUrl||it.cover))it.presentation=Object.assign({},it.presentation||{},{coverShape:'square'});});});return blocks;}if(typeof p.getHomeSections==='function'){var h=p.getHomeSections.bind(p);p.getHomeSections=async function(){var a=await h();return polish(a);};}if(typeof p.getLibraryPage==='function'){var g=p.getLibraryPage.bind(p);p.getLibraryPage=async function(args){var page=await g(args);if(page&&page.blocks)polish(page.blocks);return page;};}})(globalThis.sollinPlugin);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.sollinPlugin;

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
