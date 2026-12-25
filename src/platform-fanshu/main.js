/// <reference path="../sdk-types/index.d.ts" />

// 帆书（樊登读书）· Sollin 插件（骨架版 0.3.1）
// 数据面全部走 2026-12-15 实测可用的网页接口（非官方公开 API）：
//   · 网关：https://gateway-api.dushu365.com，请求/响应均为 AES-256-ECB + Base64
//   · 分类：/fs-webtool/web/index/v100/classify
//   · 榜单：/fs-webtool/web/index/v100/hotRank
//   · 新书：/fs-webtool/web/book/v100/newBooks
//   · 列表：/fs-webtool/web/book/v100/listClassifyBook
//   · 详情/取流：/fs-webtool/web/book/v101/content（bookRights + audioInfo.mediaUrl）
//   · 课程：/fs-webtool/web/course/v100/courseList、content、programList、programDetail
//   · 账号：/fs-member/user/profile/v100/detail
//   · 登录：/fs-oneid/verifyCode/api/sendSms（发短信）、/fs-member/user/auth/v100/login
//     （authType 4 = 手机号+短信验证码；authType 5 = 手机号+密码，authToken=MD5(密码)）
//     另保留网页 localStorage __TOKEN 粘贴方式作为备用
// 登录凭据只加密保存在本机；试听 / 完整 / 需购买完全由帆书服务端判定，插件不伪造、不绕过付费。

const SOURCE = 'fanshu';
const PLUGIN_NAME = '帆书（樊登读书）';
const PLUGIN_VERSION = '3.0.2';
const PAGE_REV = '20261215D';

// 帆书网关 AES-256-ECB 密钥（32 字节，来自官网前端打包代码，仅用于请求/响应加解密）
const AES_KEY_STR = 'yZNpcKn6dJ4aveljI4kCrB/JhmR2CSND';

const API_BASE = 'https://gateway-api.dushu365.com';
const REFERER = 'https://www.dushu365.com/';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';

const PAGE_SIZE = 20;
const KV_LAST = 'fs_last_v1';

const BUSINESS_NAME = {
  1: '樊登讲书',
  2: '非凡精读馆',
  3: '李蕾讲经典',
  4: '课程'
};

// 统一配色（宿主私有 DSL 需要具体色值）
const C = {
  text: '#FFFFFF',
  textSub: '#C7C7CC',
  textMuted: '#AEAEB2',
  textDim: '#8E8E93',
  accent: '#F59E0B',
  accentStrong: '#F97316',
  surface: '#2C2C2E',
  surfaceAlt: '#242426',
  control: '#3A3A3C',
  accentWash: '#33291F',
  danger: '#E5484D',
  success: '#30A46C',
  info: '#3A7BD5'
};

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

async function readJson(key, fallback) {
  try {
    const raw = await host.storage.kvGet(key);
    if (!raw) return fallback;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    host.storage.kvSet(key, JSON.stringify(value));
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
  return u.slice(0, 8).toLowerCase() === 'https://' ? u : '';
}

function formatDuration(seconds) {
  const total = Math.round(Number(seconds) || 0);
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

function formatDate(ms) {
  const t = Number(ms) || 0;
  if (!t) return '';
  try {
    const d = new Date(t);
    if (isNaN(d.getTime())) return '';
    const pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  } catch (_) {
    return '';
  }
}

// ---------------------------------------------------------------------------
// AES-256-ECB (PKCS7) + Base64 + UTF-8 纯 JS 实现
// 用于帆书网关：请求体 = AES(JSON) → Base64；响应体 = Base64 → AES(JSON)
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

const RCON = [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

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

// 乘法预计算表（AES 逆 MixColumns 需要 9/11/13/14，正向需要 2/3），避免逐字节 gfMul 循环
const MUL2 = new Uint8Array(256);
const MUL3 = new Uint8Array(256);
const MUL9 = new Uint8Array(256);
const MUL11 = new Uint8Array(256);
const MUL13 = new Uint8Array(256);
const MUL14 = new Uint8Array(256);
(function () {
  for (let i = 0; i < 256; i++) {
    const x2 = xtime(i);
    MUL2[i] = x2;
    MUL3[i] = x2 ^ i;
    MUL9[i] = gfMul(i, 9);
    MUL11[i] = gfMul(i, 11);
    MUL13[i] = gfMul(i, 13);
    MUL14[i] = gfMul(i, 14);
  }
})();

function expandKey256(key) {
  const nk = 8;
  const totalWords = 60;
  const w = new Array(totalWords * 4);
  for (let i = 0; i < 32; i++) w[i] = key[i];
  for (let i = nk; i < totalWords; i++) {
    let t0 = w[(i - 1) * 4];
    let t1 = w[(i - 1) * 4 + 1];
    let t2 = w[(i - 1) * 4 + 2];
    let t3 = w[(i - 1) * 4 + 3];
    if (i % nk === 0) {
      const tmp = t0;
      t0 = SBOX[t1] ^ RCON[i / nk];
      t1 = SBOX[t2];
      t2 = SBOX[t3];
      t3 = SBOX[tmp];
    } else if (i % nk === 4) {
      t0 = SBOX[t0];
      t1 = SBOX[t1];
      t2 = SBOX[t2];
      t3 = SBOX[t3];
    }
    w[i * 4] = w[(i - nk) * 4] ^ t0;
    w[i * 4 + 1] = w[(i - nk) * 4 + 1] ^ t1;
    w[i * 4 + 2] = w[(i - nk) * 4 + 2] ^ t2;
    w[i * 4 + 3] = w[(i - nk) * 4 + 3] ^ t3;
  }
  return w;
}

function encryptBlock256(input, w) {
  const s = new Uint8Array(16);
  const t = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = (input[i] ^ w[i]) & 0xff;
  for (let round = 1; round <= 14; round++) {
    // SubBytes + ShiftRows
    t[0] = SBOX[s[0]]; t[1] = SBOX[s[5]]; t[2] = SBOX[s[10]]; t[3] = SBOX[s[15]];
    t[4] = SBOX[s[4]]; t[5] = SBOX[s[9]]; t[6] = SBOX[s[14]]; t[7] = SBOX[s[3]];
    t[8] = SBOX[s[8]]; t[9] = SBOX[s[13]]; t[10] = SBOX[s[2]]; t[11] = SBOX[s[7]];
    t[12] = SBOX[s[12]]; t[13] = SBOX[s[1]]; t[14] = SBOX[s[6]]; t[15] = SBOX[s[11]];
    if (round < 14) {
      for (let c = 0; c < 4; c++) {
        const i = c * 4;
        const a0 = t[i], a1 = t[i + 1], a2 = t[i + 2], a3 = t[i + 3];
        s[i] = MUL2[a0] ^ MUL3[a1] ^ a2 ^ a3;
        s[i + 1] = a0 ^ MUL2[a1] ^ MUL3[a2] ^ a3;
        s[i + 2] = a0 ^ a1 ^ MUL2[a2] ^ MUL3[a3];
        s[i + 3] = MUL3[a0] ^ a1 ^ a2 ^ MUL2[a3];
      }
    } else {
      for (let i = 0; i < 16; i++) s[i] = t[i];
    }
    const k = round * 16;
    for (let i = 0; i < 16; i++) s[i] ^= w[k + i];
  }
  return s;
}

function decryptBlock256(input, w) {
  const s = new Uint8Array(16);
  const t = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = (input[i] ^ w[224 + i]) & 0xff;
  for (let round = 13; round >= 1; round--) {
    // InvShiftRows + InvSubBytes + AddRoundKey
    const k = round * 16;
    t[0] = INV_SBOX[s[0]] ^ w[k]; t[1] = INV_SBOX[s[13]] ^ w[k + 1]; t[2] = INV_SBOX[s[10]] ^ w[k + 2]; t[3] = INV_SBOX[s[7]] ^ w[k + 3];
    t[4] = INV_SBOX[s[4]] ^ w[k + 4]; t[5] = INV_SBOX[s[1]] ^ w[k + 5]; t[6] = INV_SBOX[s[14]] ^ w[k + 6]; t[7] = INV_SBOX[s[11]] ^ w[k + 7];
    t[8] = INV_SBOX[s[8]] ^ w[k + 8]; t[9] = INV_SBOX[s[5]] ^ w[k + 9]; t[10] = INV_SBOX[s[2]] ^ w[k + 10]; t[11] = INV_SBOX[s[15]] ^ w[k + 11];
    t[12] = INV_SBOX[s[12]] ^ w[k + 12]; t[13] = INV_SBOX[s[9]] ^ w[k + 13]; t[14] = INV_SBOX[s[6]] ^ w[k + 14]; t[15] = INV_SBOX[s[3]] ^ w[k + 15];
    // InvMixColumns
    for (let c = 0; c < 4; c++) {
      const i = c * 4;
      const a0 = t[i], a1 = t[i + 1], a2 = t[i + 2], a3 = t[i + 3];
      s[i] = MUL14[a0] ^ MUL11[a1] ^ MUL13[a2] ^ MUL9[a3];
      s[i + 1] = MUL9[a0] ^ MUL14[a1] ^ MUL11[a2] ^ MUL13[a3];
      s[i + 2] = MUL13[a0] ^ MUL9[a1] ^ MUL14[a2] ^ MUL11[a3];
      s[i + 3] = MUL11[a0] ^ MUL13[a1] ^ MUL9[a2] ^ MUL14[a3];
    }
  }
  // 最后一轮：InvShiftRows + InvSubBytes + AddRoundKey（轮密钥 0）
  const out = new Uint8Array(16);
  out[0] = INV_SBOX[s[0]] ^ w[0]; out[1] = INV_SBOX[s[13]] ^ w[1]; out[2] = INV_SBOX[s[10]] ^ w[2]; out[3] = INV_SBOX[s[7]] ^ w[3];
  out[4] = INV_SBOX[s[4]] ^ w[4]; out[5] = INV_SBOX[s[1]] ^ w[5]; out[6] = INV_SBOX[s[14]] ^ w[6]; out[7] = INV_SBOX[s[11]] ^ w[7];
  out[8] = INV_SBOX[s[8]] ^ w[8]; out[9] = INV_SBOX[s[5]] ^ w[9]; out[10] = INV_SBOX[s[2]] ^ w[10]; out[11] = INV_SBOX[s[15]] ^ w[11];
  out[12] = INV_SBOX[s[12]] ^ w[12]; out[13] = INV_SBOX[s[9]] ^ w[13]; out[14] = INV_SBOX[s[6]] ^ w[14]; out[15] = INV_SBOX[s[3]] ^ w[15];
  return out;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] & 0xff;
    const b1 = i + 1 < bytes.length ? bytes[i + 1] & 0xff : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] & 0xff : 0;
    out += B64_CHARS[b0 >> 2] + B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[b2 & 63] : '=';
  }
  return out;
}

function base64ToBytes(str) {
  const clean = String(str || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const out = [];
  let i = 0;
  while (i < clean.length) {
    const c0 = B64_CHARS.indexOf(clean[i++]);
    const c1 = B64_CHARS.indexOf(clean[i++]);
    if (c0 < 0 || c1 < 0) break;
    out.push(((c0 << 2) | (c1 >> 4)) & 0xff);
    const ch2 = clean[i++];
    if (ch2 === '=' || ch2 === undefined) break;
    const c2 = B64_CHARS.indexOf(ch2);
    if (c2 < 0) break;
    out.push((((c1 & 15) << 4) | (c2 >> 2)) & 0xff);
    const ch3 = clean[i++];
    if (ch3 === '=' || ch3 === undefined) break;
    const c3 = B64_CHARS.indexOf(ch3);
    if (c3 < 0) break;
    out.push((((c2 & 3) << 6) | c3) & 0xff);
  }
  return out;
}

function utf8Encode(str) {
  const text = String(str == null ? '' : str);
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
        const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xef, 0xbf, 0xbd);
      }
    } else if (code >= 0xd800 && code <= 0xdfff) {
      out.push(0xef, 0xbf, 0xbd);
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return out;
}

function utf8Decode(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b >= 0xc0 && b < 0xe0 && i < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (b >= 0xe0 && b < 0xf0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    } else if (b >= 0xf0 && i + 2 < bytes.length) {
      const cp =
        ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      const v = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    } else {
      out += '\ufffd';
    }
  }
  return out;
}

const AES_W = expandKey256(utf8Encode(AES_KEY_STR));

function aesEncryptBase64Fallback(plainText) {
  const data = utf8Encode(plainText);
  const pad = 16 - (data.length % 16);
  const padded = data.slice();
  for (let i = 0; i < pad; i++) padded.push(pad);
  const out = [];
  for (let off = 0; off < padded.length; off += 16) {
    const block = encryptBlock256(padded.slice(off, off + 16), AES_W);
    for (let j = 0; j < 16; j++) out.push(block[j]);
  }
  return bytesToBase64(out);
}

function aesDecryptBase64Fallback(b64) {
  const ct = base64ToBytes(b64);
  if (!ct.length || ct.length % 16 !== 0) return '';
  let plain = [];
  for (let off = 0; off < ct.length; off += 16) {
    const block = decryptBlock256(ct.slice(off, off + 16), AES_W);
    for (let j = 0; j < 16; j++) plain.push(block[j]);
  }
  const pad = plain[plain.length - 1];
  if (pad > 0 && pad <= 16 && pad <= plain.length) plain = plain.slice(0, plain.length - pad);
  return utf8Decode(plain);
}

// MD5（帆书密码登录的 authToken 字段 = MD5(密码) 小写十六进制，官网前端同样用 MD5）
function md5HexFallback(input) {
  const bytes = utf8Encode(String(input == null ? '' : input));
  const msg = bytes.slice();
  const bitLen = bytes.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  const lo = bitLen >>> 0;
  const hi = Math.floor(bitLen / 4294967296) >>> 0;
  msg.push(lo & 0xff, (lo >>> 8) & 0xff, (lo >>> 16) & 0xff, (lo >>> 24) & 0xff);
  msg.push(hi & 0xff, (hi >>> 8) & 0xff, (hi >>> 16) & 0xff, (hi >>> 24) & 0xff);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
    20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6,
    10, 15, 21
  ];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;

  for (let off = 0; off < msg.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) {
      M[i] =
        (msg[off + i * 4] |
          (msg[off + i * 4 + 1] << 8) |
          (msg[off + i * 4 + 2] << 16) |
          (msg[off + i * 4 + 3] << 24)) >>>
        0;
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      const rot = ((sum << S[i]) | (sum >>> (32 - S[i]))) >>> 0;
      B = (B + rot) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  function wordToHex(w) {
    let s = '';
    for (let i = 0; i < 4; i++) s += ('0' + ((w >>> (i * 8)) & 0xff).toString(16)).slice(-2);
    return s;
  }
  return wordToHex(a0) + wordToHex(b0) + wordToHex(c0) + wordToHex(d0);
}

// ---------------------------------------------------------------------------
// 加密适配层：优先使用宿主 host.utils.crypto 的原生实现（AES-256-ECB / MD5），
// 上面的纯 JS 查表实现保留为回退。首次调用时自检一次：宿主不支持该算法、
// 或加解密结果与纯 JS 实现不一致时自动回退，保证老宿主上行为完全不变。
// ---------------------------------------------------------------------------

let FS_CRYPTO; // undefined=未探测 / null=不可用 / object=可用

function fsCrypto() {
  if (FS_CRYPTO !== undefined) return FS_CRYPTO;
  FS_CRYPTO = null;
  try {
    const h = (typeof host !== 'undefined' && host) ||
              (typeof globalThis !== 'undefined' && globalThis.host);
    const c = h && h.utils && h.utils.crypto;
    const b = h && h.utils && h.utils.buffer;
    if (!c || !b || typeof c.aesEncrypt !== 'function' || typeof c.aesDecrypt !== 'function' ||
        typeof b.bufToString !== 'function' || typeof b.from !== 'function') return null;
    const probe = 'sollin-fanshu-crypto-probe';
    const enc = b.bufToString(c.aesEncrypt(probe, 'aes-256-ecb', AES_KEY_STR, null), 'base64');
    if (enc !== aesEncryptBase64Fallback(probe)) return null;
    if (b.bufToString(c.aesDecrypt(b.from(enc, 'base64'), 'aes-256-ecb', AES_KEY_STR, null), 'utf8') !== probe) return null;
    FS_CRYPTO = {
      crypto: c,
      buffer: b,
      md5: typeof c.md5 === 'function' && c.md5(probe) === md5HexFallback(probe)
    };
  } catch (e) {
    FS_CRYPTO = null;
  }
  return FS_CRYPTO;
}

function aesEncryptBase64(plainText) {
  const c = fsCrypto();
  if (!c) return aesEncryptBase64Fallback(plainText);
  try {
    return c.buffer.bufToString(
      c.crypto.aesEncrypt(plainText, 'aes-256-ecb', AES_KEY_STR, null), 'base64');
  } catch (e) {
    return aesEncryptBase64Fallback(plainText);
  }
}

function aesDecryptBase64(b64) {
  const c = fsCrypto();
  if (!c) return aesDecryptBase64Fallback(b64);
  try {
    return c.buffer.bufToString(
      c.crypto.aesDecrypt(c.buffer.from(b64, 'base64'), 'aes-256-ecb', AES_KEY_STR, null), 'utf8');
  } catch (e) {
    return aesDecryptBase64Fallback(b64);
  }
}

function md5Hex(input) {
  const text = String(input == null ? '' : input);
  const c = fsCrypto();
  if (c && c.md5) {
    try { return c.crypto.md5(text); } catch (e) { /* 回退到纯 JS */ }
  }
  return md5HexFallback(text);
}

// ---------------------------------------------------------------------------
// Token 存取（网页 localStorage 的 __TOKEN）
// ---------------------------------------------------------------------------

function normalizeToken(raw) {
  let text = String(raw == null ? '' : raw).trim();
  if (!text) return '';
  text = text.replace(/^__TOKEN\s*[:=]\s*/i, '').replace(/^token\s*[:=]\s*/i, '');
  if (
    (text.charAt(0) === '"' && text.charAt(text.length - 1) === '"') ||
    (text.charAt(0) === "'" && text.charAt(text.length - 1) === "'")
  ) {
    text = text.slice(1, -1);
  }
  const embedded = text.match(/__TOKEN["']?\s*[:=]\s*["']?([A-Za-z0-9._-]{8,})/i);
  if (embedded) text = embedded[1];
  // 去掉可能夹带的空白
  text = text.replace(/\s+/g, '');
  return text;
}

async function getToken() {
  try {
    const value = await host.storage.secretGet('token');
    return normalizeToken(value || '');
  } catch (_) {
    return '';
  }
}

async function saveToken(raw) {
  const token = normalizeToken(raw);
  if (!token) return { ok: false, message: '没有识别到 Token' };
  await host.storage.secretSet('token', token);
  accountCache = null;
  return { ok: true, token: token };
}

async function clearToken() {
  try {
    await host.storage.secretDelete('token');
  } catch (_) {}
  accountCache = null;
}

// ---------------------------------------------------------------------------
// HTTP：帆书网关（AES-256-ECB 加密请求体 + 解密响应体）
// ---------------------------------------------------------------------------

const memCache = {};

function cacheGet(key) {
  const hit = memCache[key];
  if (hit && hit.exp > nowMs()) return hit.val;
  return undefined;
}

function cacheSet(key, val, ttlMs) {
  memCache[key] = { val: val, exp: nowMs() + Math.max(1000, Number(ttlMs) || 60000) };
}

function clearMemCache() {
  Object.keys(memCache).forEach(function (key) {
    delete memCache[key];
  });
}

async function fsRequest(path, body, opts) {
  const options = opts || {};
  const payload = Object.assign({}, body || {});
  if (!options.noToken) {
    const token = options.token !== undefined ? normalizeToken(options.token) : await getToken();
    if (token && payload.token === undefined) payload.token = token;
  }
  const cipher = aesEncryptBase64(JSON.stringify(payload));
  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json;charset=UTF-8',
    reqEntryption: 'AES',
    'X-Dushu-App-Plt': options.plt || '3',
    'X-Dushu-App-Ver': '1.0.0',
    Origin: 'https://www.dushu365.com',
    Referer: REFERER,
    'User-Agent': UA
  };
  let resp = null;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      resp = await host.net.request({
        url: API_BASE + path,
        method: 'POST',
        headers: headers,
        body: cipher,
        timeoutMs: options.timeoutMs || 15000
      });
      if (resp) break;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await sleep(400);
    }
  }
  if (!resp) throw new Error('网络连接失败：' + String((lastError && lastError.message) || lastError || ''));

  let text = '';
  if (typeof resp.bodyText === 'string' && resp.bodyText.trim()) text = resp.bodyText;
  else if (typeof resp.body === 'string') text = resp.body;
  else if (typeof resp.text === 'string') text = resp.text;
  text = String(text || '').trim();
  if (!text) throw new Error('接口返回为空（HTTP ' + String(resp.statusCode || resp.status || '') + '）');

  let out = null;
  if (text.charAt(0) === '{') {
    try {
      out = JSON.parse(text);
    } catch (_) {
      out = null;
    }
  }
  if (!out) {
    const plain = aesDecryptBase64(text);
    if (!plain) throw new Error('接口响应解密失败');
    try {
      out = JSON.parse(plain);
    } catch (_) {
      throw new Error('接口响应解析失败');
    }
  }
  if (out && out.status && out.status !== '0000') {
    const error = new Error(String(out.msg || out.systemMsg || '接口错误（' + out.status + '）'));
    error.code = String(out.status);
    throw error;
  }
  return out || {};
}

// ---------------------------------------------------------------------------
// 接口封装（带轻量 TTL 缓存）
// ---------------------------------------------------------------------------

async function apiClassify() {
  const hit = cacheGet('classify');
  if (hit) return hit;
  const out = await fsRequest('/fs-webtool/web/index/v100/classify', {}, { noToken: true });
  const data = Array.isArray(out.data) ? out.data : [];
  cacheSet('classify', data, 30 * 60 * 1000);
  return data;
}

async function apiNewBooks(businessType, pageSize) {
  const key = 'new_' + businessType + '_' + pageSize;
  const hit = cacheGet(key);
  if (hit) return hit;
  const out = await fsRequest('/fs-webtool/web/book/v100/newBooks', {
    businessType: Number(businessType) || 1,
    pageNo: 1,
    pageSize: Number(pageSize) || 6
  }, { noToken: true });
  const data = Array.isArray(out.data) ? out.data : [];
  cacheSet(key, data, 5 * 60 * 1000);
  return data;
}

async function apiHotRank() {
  const hit = cacheGet('hotRank');
  if (hit) return hit;
  const out = await fsRequest('/fs-webtool/web/index/v100/hotRank', {}, { noToken: true });
  const data = Array.isArray(out.data) ? out.data : [];
  cacheSet('hotRank', data, 5 * 60 * 1000);
  return data;
}

async function apiListBooks(params) {
  const p = params || {};
  const body = {
    businessType: Number(p.businessType) || 1,
    classifyIds: Array.isArray(p.classifyIds) ? p.classifyIds : [],
    publishYear: Number(p.publishYear) || 0,
    sortType: Number(p.sortType) || 1,
    pageNo: Number(p.pageNo) || 1,
    pageSize: Number(p.pageSize) || PAGE_SIZE
  };
  const key = 'list_' + JSON.stringify(body);
  const hit = cacheGet(key);
  if (hit) return hit;
  const out = await fsRequest('/fs-webtool/web/book/v100/listClassifyBook', body, { noToken: true });
  const data = Array.isArray(out.data) ? out.data : [];
  cacheSet(key, data, 3 * 60 * 1000);
  return data;
}

async function apiBookContent(bookId) {
  const out = await fsRequest('/fs-webtool/web/book/v101/content', { bookId: Number(bookId) || bookId });
  return out.data || {};
}

// ---------------------------------------------------------------------------
// 登录接口：手机号短信验证码（authType 4）/ 手机号密码（authType 5）
// 参数结构来自帆书官网登录组件（www.dushu365.com 前端 872 chunk，2026-12-15）
// ---------------------------------------------------------------------------

const LOGIN_PROMOTION = { trackingSourceId: 43136 };

let fsDeviceIdMemo = null;
async function getDeviceId() {
  if (fsDeviceIdMemo) return fsDeviceIdMemo;
  try {
    id = String((await host.storage.kvGet('fs_device_id')) || '');
  } catch (_) {}
  if (!id) {
    id = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
    try {
      host.storage.kvSet('fs_device_id', id);
    } catch (_) {}
  }
  fsDeviceIdMemo = id;
  return id;
}

async function apiSendSms(mobile) {
  return fsRequest(
    '/fs-oneid/verifyCode/api/sendSms',
    { mobile: mobile, areaCode: '+86', deviceId: (await getDeviceId()) },
    { noToken: true, plt: '14' }
  );
}

async function apiLoginBySms(mobile, verificationCode) {
  const out = await fsRequest(
    '/fs-member/user/auth/v100/login',
    {
      areaCode: '+86',
      mobile: mobile,
      verificationCode: verificationCode,
      authType: 4,
      verificationCodeSource: 'login',
      promotionInfo: LOGIN_PROMOTION
    },
    { noToken: true, plt: '14' }
  );
  const token = out && out.data && out.data.token ? String(out.data.token) : '';
  if (!token) throw new Error('登录成功但未返回 Token');
  return token;
}

async function apiLoginByPassword(mobile, password) {
  const out = await fsRequest(
    '/fs-member/user/auth/v100/login',
    {
      areaCode: '+86',
      mobile: mobile,
      authToken: md5Hex(password),
      authType: 5,
      promotionInfo: LOGIN_PROMOTION
    },
    { noToken: true, plt: '14' }
  );
  const token = out && out.data && out.data.token ? String(out.data.token) : '';
  if (!token) throw new Error('登录成功但未返回 Token');
  return token;
}

async function apiProfile(tokenOverride) {
  const out = await fsRequest(
    '/fs-member/user/profile/v100/detail',
    { includeBusinessTypes: [1, 2, 3] },
    tokenOverride !== undefined ? { token: tokenOverride } : {}
  );
  return out.data || {};
}

async function apiCourseList(pageNo, pageSize) {
  const body = {
    sortType: 1,
    platform: 3,
    businessZone: 2,
    classifyIds: [],
    page: { pageNo: Number(pageNo) || 1, pageSize: Number(pageSize) || PAGE_SIZE }
  };
  const key = 'course_' + JSON.stringify(body);
  const hit = cacheGet(key);
  if (hit) return hit;
  const out = await fsRequest('/fs-webtool/web/course/v100/courseList', body, { noToken: true });
  const data = Array.isArray(out.data) ? out.data : [];
  cacheSet(key, data, 3 * 60 * 1000);
  return data;
}

async function apiCourseContent(courseId) {
  const out = await fsRequest('/fs-webtool/web/course/v100/content', { courseId: Number(courseId) || courseId });
  return out.data || {};
}

async function apiProgramList(courseId, pageNo, pageSize) {
  const out = await fsRequest('/fs-webtool/web/course/v100/programList', {
    page: { pageNo: Number(pageNo) || 1, pageSize: Number(pageSize) || PAGE_SIZE },
    courseId: Number(courseId) || courseId
  });
  return Array.isArray(out.data) ? out.data : [];
}

async function apiProgramDetail(courseId, programId, fragmentId) {
  const out = await fsRequest('/fs-webtool/web/course/v100/programDetail', {
    albumId: Number(courseId) || courseId,
    programId: Number(programId) || programId,
    fragmentId: Number(fragmentId) || 0
  });
  return out.data || {};
}

// ---------------------------------------------------------------------------
// 账号
// ---------------------------------------------------------------------------

let accountCache = null;
const ACCOUNT_CACHE_MS = 5 * 60 * 1000;

function parseAccount(profile, token) {
  const p = profile || {};
  const isVip = p.is_vip === true || p.isVip === true;
  const rawExpire = Number(p.expire_time || p.expireTime || 0) || 0;
  const expireAt = rawExpire > 100000000000 ? rawExpire : rawExpire ? rawExpire * 1000 : 0;
  return {
    loggedIn: true,
    token: token || '',
    uid: String(p.uid || ''),
    nickname: plainText(p.username || p.nickname || '帆书用户'),
    avatar: fixImage(p.avatarUrl || p.avatar || ''),
    isVip: isVip,
    expireAt: expireAt,
    encryptedUid: String(p.encryptedUid || '')
  };
}

async function fetchAccount(force) {
  if (!force && accountCache && accountCache.at && nowMs() - accountCache.at < ACCOUNT_CACHE_MS) {
    return accountCache.value;
  }
  let value = { loggedIn: false, isVip: false, token: '', uid: '', nickname: '', avatar: '' };
  try {
    const token = await getToken();
    if (token) {
      try {
        const profile = await apiProfile(token);
        value = parseAccount(profile, token);
      } catch (error) {
        log('warn', '账号校验失败：' + String((error && error.message) || error));
        value.token = token;
      }
    }
  } catch (_) {}
  accountCache = { at: nowMs(), value: value };
  return value;
}

function buildSummary(account) {
  if (!account || !account.loggedIn) {
    return {
      loggedIn: false,
      status: 'loggedOut',
      description: '未登录：可浏览与试听；登录后按你自己账号的权益播放',
      supportsRenewal: false,
      canRenew: false,
      renewBeforeHours: 24,
      loginMethods: ['cookie']
    };
  }
  const uid = String(account.uid || '');
  const details = {
    会员状态: account.isVip ? 'VIP' : '普通账号',
    权益来源: '帆书账号本人权益'
  };
  if (uid) details.UID = uid;
  if (account.expireAt) details.VIP到期 = formatDate(account.expireAt);
  return {
    loggedIn: true,
    status: 'healthy',
    accountIdMasked: uid && uid.length > 4 ? uid.slice(0, 3) + '****' + uid.slice(-2) : uid,
    nickname: account.nickname || '帆书用户',
    avatarUrl: account.avatar || null,
    description: account.isVip ? 'VIP 会员已登录，会员内容按账号权益播放' : '已登录，普通账号（非 VIP 或未开通）',
    details: details,
    supportsRenewal: false,
    canRenew: false,
    expiresAt: account.expireAt ? Math.round(account.expireAt / 1000) : null,
    lastVerifiedAt: Math.round(nowMs() / 1000),
    renewBeforeHours: 24,
    loginMethods: ['cookie']
  };
}

async function completeLoginWithToken(token) {
  const profile = await apiProfile(token);
  const account = parseAccount(profile, token);
  await saveToken(token);
  accountCache = { at: nowMs(), value: account };
  return account;
}

function normalizeMobile(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\s-]+/g, '')
    .replace(/^\+?86/, '');
}

function maskMobile(mobile) {
  const s = String(mobile || '');
  return s.length === 11 ? s.slice(0, 3) + '****' + s.slice(7) : s;
}

function friendlyLoginError(error) {
  const msg = String((error && error.message) || error || '').trim();
  return msg || '请稍后重试';
}

async function finishLoginResult(token) {
  const account = await completeLoginWithToken(token);
  return {
    toast:
      '已登录：' +
      (account.nickname || '帆书用户') +
      (account.isVip ? '（VIP 会员）' : '（普通账号）') +
      ' · 按账号权益播放',
    accountChanged: true,
    refreshView: true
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
    const method = String((args && args.method) || 'sms').toLowerCase();
    if (method === 'token' || method === 'cookie') {
      return {
        formAuth: {
          sessionId: 'fs_' + nowMs(),
          title: '粘贴网页 Token 登录',
          subtitle: '备用方式：粘贴帆书网页的登录 Token',
          helperText:
            '浏览器打开 www.dushu365.com 并登录 → F12 → Application（应用）→ Local Storage → www.dushu365.com → 复制 __TOKEN 的值粘贴到这里。凭据只加密保存在本机，试听/完整权益由帆书服务端判定。',
          submitActionId: 'completeTokenLogin',
          submitLabel: '验证并登录',
          fields: [
            {
              key: 'token',
              label: '网页登录 Token（__TOKEN）',
              placeholder: '粘贴 localStorage 中 __TOKEN 的完整值',
              multiline: true
            }
          ]
        }
      };
    }
    if (method === 'password') {
      return {
        formAuth: {
          sessionId: 'fs_' + nowMs(),
          title: '帆书手机号密码登录',
          subtitle: '用帆书账号的手机号与密码登录',
          helperText:
            '密码只在本机做一次 MD5 后提交给帆书登录接口，插件不保存密码。如果没设过密码，请改用短信验证码登录。',
          submitActionId: 'fsLoginByPassword',
          submitLabel: '密码登录',
          fields: [
            {
              key: 'mobile',
              label: '11 位手机号',
              placeholder: '请输入中国大陆手机号',
              keyboardType: 'phone'
            },
            {
              key: 'password',
              label: '登录密码',
              placeholder: '帆书账号的登录密码'
            }
          ]
        }
      };
    }
    return {
      formAuth: {
        sessionId: 'fs_' + nowMs(),
        title: '帆书手机号验证码登录',
        subtitle: '输入手机号获取短信验证码，用你自己的账号权益播放',
        helperText:
          '先填手机号点「发送验证码」，再输入收到的 6 位验证码点「验证码登录」。也可在「我的」页改用密码登录或粘贴网页 Token。凭据只加密保存在本机，权益由帆书服务端判定。',
        submitActionId: 'fsLoginBySms',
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
            id: 'fs_send_sms',
            label: '发送验证码',
            actionId: 'fsSendSms',
            isPrimary: false
          }
        ]
      }
    };
  },

  async checkHealth() {
    const token = await getToken();
    if (!token) {
      return {
        outcome: 'unavailable',
        message: '尚未登录帆书账号',
        summary: buildSummary({ loggedIn: false })
      };
    }
    try {
      const profile = await apiProfile(token);
      const account = parseAccount(profile, token);
      accountCache = { at: nowMs(), value: account };
      return { outcome: 'success', message: '登录态正常', summary: buildSummary(account) };
    } catch (error) {
      return {
        outcome: 'failed',
        message: '登录态已失效：' + String((error && error.message) || error),
        summary: buildSummary({ loggedIn: false })
      };
    }
  },

  async logout() {
    await clearToken();
    return { outcome: 'success', message: '已退出帆书账号' };
  }
};

// ---------------------------------------------------------------------------
// 数据模型
// ---------------------------------------------------------------------------

function bookModel(raw) {
  const b = raw || {};
  return {
    bookId: String(b.bookId || b.id || ''),
    businessType: Number(b.businessType || 0) || 0,
    title: plainText(b.title || ''),
    summary: plainText(b.summary || ''),
    speakerName: plainText(b.speakerName || b.author || ''),
    cover: fixImage(b.coverImg || b.coverImage || ''),
    playCount: Number(b.playCount || 0) || 0,
    publishTime: Number(b.publishTime || 0) || 0,
    score: String(b.score || '')
  };
}

function courseModel(raw) {
  const c = raw || {};
  return {
    courseId: String(c.courseId || ''),
    title: plainText(c.title || ''),
    intro: plainText(c.introduct || c.subTitle || ''),
    speakerName: plainText(c.speakerName || c.author || ''),
    cover: fixImage(c.picUrl || c.coverImage || c.courseCoverUrl || ''),
    playCount: Number(c.playCount || 0) || 0,
    totalPublishNo: Number(c.totalPublishNo || 0) || 0,
    publishTime: Number(c.publishTime || 0) || 0
  };
}

function bookTrack(bookId, title, cover, durationSec) {
  return {
    id: SOURCE + ':book:' + String(bookId),
    sourceId: SOURCE,
    title: title || '帆书',
    coverUrl: cover || undefined,
    durationMs: (Number(durationSec) || 0) * 1000,
    pluginExtra: { kind: 'book', bookId: String(bookId) }
  };
}

function programTrack(courseId, p) {
  const item = p || {};
  return {
    id: SOURCE + ':program:' + String(item.id),
    sourceId: SOURCE,
    title: plainText(item.title || '') || '课程节目',
    coverUrl: fixImage(item.titleImageUrl || '') || undefined,
    durationMs: (Number(item.duration) || 0) * 1000,
    pluginExtra: {
      kind: 'program',
      courseId: String(courseId || item.albumId || ''),
      programId: String(item.id || ''),
      fragmentId: String(item.fragmentId || ''),
      courseTitle: plainText(item.albumName || '')
    }
  };
}

// 权益标签与说明：以服务端返回字段为准，不伪造权益
function rightsOfBook(bookRights, audioInfo, loggedIn) {
  const r = bookRights || {};
  const audio = audioInfo || {};
  const trialSec = Number(audio.trialDuration || 0) || 0;
  const mins = trialSec ? Math.max(1, Math.round(trialSec / 60)) : 0;
  if (r.free === true) {
    return { label: '免费', kind: 'free', note: '这本内容可免费完整收听。' };
  }
  if (r.trial === true) {
    return {
      label: '试听',
      kind: 'trial',
      note: loggedIn
        ? '当前账号没有这本书的完整权益（需购买或开通 VIP），服务端只返回试听片段' +
          (mins ? '（约 ' + mins + ' 分钟，实际以音频为准）' : '') +
          '；插件不会绕过付费。'
        : '未登录：服务端只返回试听片段' +
          (mins ? '（约 ' + mins + ' 分钟，实际以音频为准）' : '') +
          '；登录有权益的账号后可听完整版。'
    };
  }
  return { label: '完整版', kind: 'full', note: '当前账号权益已生效，可收听完整版。' };
}

function programAccessLabel(p) {
  const item = p || {};
  if (item.free === true || item.isLimitedTimeFree === true || item.unlock === true) return '免费';
  if (item.isBuyed === true) return '已购';
  if (item.trial === true) return '试听';
  return '需购买';
}

function rightsColor(kind) {
  if (kind === 'free') return C.success;
  if (kind === 'trial') return C.accentStrong;
  if (kind === 'full') return C.info;
  return C.danger;
}

// ---------------------------------------------------------------------------
// 通用块与返回条
// ---------------------------------------------------------------------------

function chipsBar(id, chips, title) {
  const block = { id: id, type: 'chips_bar', chips: chips };
  if (title) block.title = title;
  return block;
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

function backTarget(loc) {
  return (loc && loc.from) || { kind: 'root' };
}

function backLabel(loc) {
  const to = backTarget(loc);
  switch (to.kind) {
    case 'list': {
      const name = BUSINESS_NAME[Number(to.businessType)] || '分类';
      return '返回' + name + (to.page > 1 ? '第 ' + to.page + ' 页' : '');
    }
    case 'course':
      return '返回课程';
    case 'book':
      return '返回书籍';
    case 'mine':
      return '返回我的';
    default:
      return '返回首页';
  }
}

function backBar(loc) {
  if (!loc || loc.kind === 'root') return null;
  return chipsBar('fs_back_bar', [
    {
      id: 'fs_back_chip',
      label: '← ' + backLabel(loc),
      selected: false,
      actionId: 'goBack',
      payload: { to: backTarget(loc) }
    }
  ]);
}

function pageHead(loc, extra) {
  // 去重（FIX-DOUBLE-BACK）：返回入口统一由 backBar() 的页内返回芯片提供——
  // 它是内容 block，宿主必定渲染；headerActions 里的返回按钮在部分宿主不渲染，
  // 而在能渲染的宿主上会与 backBar 同时出现「两个返回首页」。这里不再放返回按钮。
  return (extra || []).slice();
}

function pagerBar(id, actionId, basePayload, page, hasMore) {
  const chips = [];
  if (page > 1) {
    chips.push({
      id: 'fs_pg_prev',
      label: '← 上一页',
      selected: false,
      actionId: actionId,
      payload: Object.assign({}, basePayload, { page: page - 1 })
    });
  }
  chips.push({
    id: 'fs_pg_cur',
    label: '第 ' + page + ' 页',
    selected: true,
    actionId: actionId,
    payload: Object.assign({}, basePayload, { page: page })
  });
  if (hasMore) {
    chips.push({
      id: 'fs_pg_next',
      label: '下一页 →',
      selected: false,
      actionId: actionId,
      payload: Object.assign({}, basePayload, { page: page + 1 })
    });
  }
  return chipsBar(id, chips);
}

// 书目 / 课程列表接口不返回免费字段，这里按 id 并发补查一次详情（只读 bookRights / sellPrice，不取播放地址），
// 结果按 id 在内存缓存 10 分钟，避免翻页 / 返回首页时重复请求。
const freeFlagCache = new Map();
const FREE_FLAG_TTL = 10 * 60 * 1000;

async function peekFreeFlag(kind, id) {
  const key = kind + ':' + String(id);
  const hit = freeFlagCache.get(key);
  if (hit && nowMs() - hit.at < FREE_FLAG_TTL) return hit.free;
  let free = false;
  try {
    if (kind === 'course') {
      const data = await apiCourseContent(id);
      free = Number(data.sellPrice) === 0;
    } else {
      const data = await apiBookContent(id);
      const r = data.bookRights || {};
      free = r.free === true;
    }
  } catch (_) {}
  freeFlagCache.set(key, { at: nowMs(), free: free });
  return free;
}

async function annotateFreeFlags(kind, items) {
  if (!Array.isArray(items) || !items.length) return items;
  const idKey = kind === 'course' ? 'courseId' : 'bookId';
  const todo = items.filter(function (it) {
    return it && it[idKey] && it.freeFlag === undefined;
  });
  await Promise.all(
    todo.map(async function (it) {
      it.freeFlag = await peekFreeFlag(kind, it[idKey]);
    })
  );
  return items;
}

function bookCard(book, from) {
  return {
    id: 'book_' + book.bookId,
    title: book.title || '未命名',
    subtitle:
      [book.speakerName, book.playCount ? formatCount(book.playCount) + ' 播放' : ''].filter(Boolean).join(' · ') ||
      '帆书',
    coverUrl: book.cover || undefined,
    actionId: 'openBook',
    payload: {
      bookId: book.bookId,
      title: book.title,
      cover: book.cover,
      businessType: book.businessType,
      from: from
    },
    presentation: book.freeFlag ? { coverShape: 'square', badges: [{ text: '免费' }] } : { coverShape: 'square' }
  };
}

function bookGrid(id, title, books, from) {
  if (!books || !books.length) {
    return emptyState(id + '_empty', '暂无内容', '稍后再来看看');
  }
  return {
    id: id,
    type: 'grouped_cards',
    title: title,
    columns: 1,
    items: books.map(function (book) {
      return bookCard(book, from);
    })
  };
}

// ---------------------------------------------------------------------------
// 页面：首页
// ---------------------------------------------------------------------------

function accountCardBlock(id, account, from) {
  if (account.loggedIn) return null;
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
          type: 'column',
          flex: 1,
          gap: 4,
          children: [
            { type: 'text', text: '未登录帆书账号', color: C.text, fontSize: 14, bold: true },
            { type: 'text', text: '可浏览与试听；登录后按你自己账号的权益播放', color: C.textSub, fontSize: 11 },
            { type: 'text', text: '权益由帆书服务端判定，插件不绕过付费', color: C.textMuted, fontSize: 10 }
          ]
        },
        {
          type: 'column',
          gap: 4,
          children: [
            {
              type: 'button',
              id: 'fs_login_btn',
              text: '登录',
              width: 56,
              height: 26,
              color: C.text,
              fontSize: 12,
              background: C.accentStrong,
              radius: 13,
              actionId: 'fsLogin',
              payload: { from: from, method: 'sms' }
            }
          ]
        }
      ]
    }
  };
}

// 首页频道：0 = 推荐（樊登讲书内容），1 樊登讲书，2 非凡精读馆，3 李蕾讲经典；课程单独走课程页
const HOME_CHANNELS = [
  { id: 0, label: '推荐' },
  { id: 1, label: '樊登讲书' },
  { id: 2, label: '非凡精读馆' },
  { id: 3, label: '李蕾讲经典' }
];

function homeChannelOf(loc) {
  const value = Number(loc && loc.channel);
  return [1, 2, 3].indexOf(value) >= 0 ? value : 0;
}

function homeFrom(channel) {
  return channel ? { kind: 'root', channel: channel } : { kind: 'root' };
}

function hotBooksByType(groups, businessType) {
  const list = Array.isArray(groups) ? groups : [];
  for (let i = 0; i < list.length; i++) {
    if (Number(list[i].businessType) === Number(businessType)) {
      return (list[i].books || [])
        .map(bookModel)
        .filter(function (b) {
          return b.bookId;
        });
    }
  }
  return [];
}

function catesOfType(categories, businessType) {
  const list = Array.isArray(categories) ? categories : [];
  for (let i = 0; i < list.length; i++) {
    if (Number(list[i].businessType) === Number(businessType) && Array.isArray(list[i].cates)) {
      return list[i].cates;
    }
  }
  return [];
}

function homeChannelBar(channel) {
  const chips = HOME_CHANNELS.map(function (c) {
    return {
      id: 'fs_ch_' + c.id,
      label: c.label,
      selected: c.id === channel,
      actionId: 'switchHomeChannel',
      payload: { channel: c.id }
    };
  });
  chips.push({
    id: 'fs_ch_course',
    label: '课程',
    selected: false,
    actionId: 'openList',
    payload: { businessType: 4, from: homeFrom(channel) }
  });
  return chipsBar('fs.home.channels', chips);
}

function homeHeroBlock(book, channel, from) {
  if (!book) return null;
  const bt = Number(book.businessType) || channel || 1;
  const channelName = BUSINESS_NAME[bt] || '帆书';
  const badges = [{ text: channel === 0 ? '今日推荐' : channelName + ' · 热播' }];
  if (book.freeFlag) badges.push({ text: '免费' });
  if (book.playCount) badges.push({ text: formatCount(book.playCount) + ' 播放' });
  const lines = [];
  if (book.summary) lines.push(book.summary);
  if (book.speakerName) lines.push('主讲 ' + book.speakerName);
  return {
    id: 'fs.home.hero',
    type: 'hero_banner',
    items: [
      {
        id: 'fs_hero_' + book.bookId,
        title: book.title || '今日推荐',
        subtitle: lines.join(' · ') || '帆书 · ' + channelName,
        coverUrl: book.cover || undefined,
        actionId: 'openBook',
        payload: {
          bookId: book.bookId,
          title: book.title,
          cover: book.cover,
          businessType: bt,
          from: from
        },
        presentation: { badges: badges }
      }
    ]
  };
}

function homeBookGrid(id, title, books, from, badgeText) {
  if (!books || !books.length) return null;
  return {
    id: id,
    type: 'dial_grid',
    title: title,
    columns: 3,
    items: books.map(function (book) {
      return {
        id: 'book_' + book.bookId,
        title: book.title || '未命名',
        subtitle:
          [book.speakerName, book.playCount ? formatCount(book.playCount) + ' 播放' : ''].filter(Boolean).join(' · ') ||
          book.summary ||
          '帆书',
        coverUrl: book.cover || undefined,
        actionId: 'openBook',
        payload: {
          bookId: book.bookId,
          title: book.title,
          cover: book.cover,
          businessType: book.businessType,
          from: from
        },
        presentation: (function () {
          const bs = [];
          if (badgeText) bs.push({ text: badgeText });
          if (book.freeFlag) bs.push({ text: '免费' });
          return bs.length ? { badges: bs } : {};
        })()
      };
    })
  };
}

function homeRankedBlock(id, title, books, from) {
  if (!books || !books.length) return null;
  return {
    id: id,
    type: 'ranked_list',
    title: title,
    items: books.map(function (book, index) {
      return {
        id: 'book_' + book.bookId,
        title: book.title || '未命名',
        subtitle: [book.speakerName, book.summary].filter(Boolean).join(' · ') || '帆书',
        coverUrl: book.cover || undefined,
        actionId: 'openBook',
        payload: {
          bookId: book.bookId,
          title: book.title,
          cover: book.cover,
          businessType: book.businessType,
          from: from
        },
        presentation: {
          rank: index + 1,
          badges: (function () {
            const bs = [];
            if (book.freeFlag) bs.push({ text: '免费' });
            if (book.playCount) bs.push({ text: formatCount(book.playCount) + ' 播放' });
            return bs;
          })()
        }
      };
    })
  };
}

function homeCateBar(id, cates, businessType, channel) {
  if (!cates || !cates.length) return null;
  return chipsBar(
    id,
    cates.map(function (cate) {
      const cid = Array.isArray(cate.cateIds) && cate.cateIds.length ? Number(cate.cateIds[0]) || 0 : 0;
      return {
        id: 'fs_hcate_' + (cate.id || 0),
        label: plainText(cate.name || ''),
        selected: false,
        actionId: 'openList',
        payload: { businessType: businessType, classifyId: cid, from: homeFrom(channel) }
      };
    }),
    '分类找书 · ' + (BUSINESS_NAME[businessType] || '帆书')
  );
}

function homeQuickBlock(cards) {
  if (!cards || !cards.length) return null;
  return {
    id: 'fs.home.quick',
    type: 'dial_grid',
    title: '快捷入口',
    columns: 3,
    items: cards
  };
}

async function buildHomeBlocks(channelArg) {
  const channel = [1, 2, 3].indexOf(Number(channelArg)) >= 0 ? Number(channelArg) : 0;
  const bt = channel || 1;
  const from = homeFrom(channel);
  const account = await fetchAccount(false);
  const blocks = [homeChannelBar(channel)];

  const results = await Promise.all([
    apiHotRank().catch(function (error) {
      log('warn', '热门榜单加载失败：' + String((error && error.message) || error));
      return [];
    }),
    apiNewBooks(bt, 6).catch(function (error) {
      log('warn', '新书加载失败：' + String((error && error.message) || error));
      return [];
    }),
    apiClassify().catch(function () {
      return [];
    })
  ]);
  const hotGroups = Array.isArray(results[0]) ? results[0] : [];
  const newBooksList = (Array.isArray(results[1]) ? results[1] : [])
    .map(bookModel)
    .filter(function (b) {
      return b.bookId;
    });
  const categories = Array.isArray(results[2]) ? results[2] : [];

  const hotBooks = hotBooksByType(hotGroups, bt);
  await annotateFreeFlags('book', hotBooks.slice(0, 10).concat(newBooksList));
  const cates = catesOfType(categories, bt);
  const btName = BUSINESS_NAME[bt] || '帆书';

  const hero = homeHeroBlock(hotBooks[0], channel, from);
  if (hero) blocks.push(hero);

  const accountCard = accountCardBlock('fs.home.account', account, from);
  if (accountCard) blocks.push(accountCard);

  if (channel === 0) {
    const firstCover = function (type) {
      const list = hotBooksByType(hotGroups, type);
      return list[0] ? list[0].cover || undefined : undefined;
    };
    let courseCover = undefined;
    try {
      const courses = await apiCourseList(1, 4);
      if (courses && courses.length) {
        const c0 = courseModel(courses[0]);
        courseCover = c0.cover || undefined;
      }
    } catch (_) {}
    blocks.push(
      homeQuickBlock([
        {
          id: 'fs_q_1',
          title: '樊登讲书',
          subtitle: '热播好书',
          coverUrl: firstCover(1),
          actionId: 'switchHomeChannel',
          payload: { channel: 1 }
        },
        {
          id: 'fs_q_2',
          title: '非凡精读馆',
          subtitle: '深度精讲',
          coverUrl: firstCover(2),
          actionId: 'switchHomeChannel',
          payload: { channel: 2 }
        },
        {
          id: 'fs_q_3',
          title: '李蕾讲经典',
          subtitle: '经典重读',
          coverUrl: firstCover(3),
          actionId: 'switchHomeChannel',
          payload: { channel: 3 }
        },
        {
          id: 'fs_q_4',
          title: '课程',
          subtitle: '系统课程',
          coverUrl: courseCover,
          actionId: 'openList',
          payload: { businessType: 4, from: { kind: 'root' } }
        },
        {
          id: 'fs_q_5',
          title: '新书上架',
          subtitle: '最近上新',
          coverUrl: newBooksList[0] ? newBooksList[0].cover || undefined : undefined,
          actionId: 'openList',
          payload: { businessType: 1, sortType: 1, from: { kind: 'root' } }
        },
        {
          id: 'fs_q_6',
          title: '热门收听',
          subtitle: '热榜 TOP',
          coverUrl: firstCover(1),
          actionId: 'openList',
          payload: { businessType: 1, sortType: 2, from: { kind: 'root' } }
        }
      ])
    );
  }

  const grid = homeBookGrid('fs.home.new', '新书上架 · ' + btName, newBooksList, from, '上新');
  if (grid) blocks.push(grid);

  const cateBar = homeCateBar('fs.home.cates', cates, bt, channel);
  if (cateBar) blocks.push(cateBar);

  const ranked = homeRankedBlock('fs.home.hot', '热门收听 · ' + btName + ' TOP 10', hotBooks.slice(0, 10), from);
  if (ranked) blocks.push(ranked);

  if (hotBooks.length || newBooksList.length) {
    blocks.push(
      chipsBar('fs.home.more', [
        {
          id: 'fs_more_all',
          label: '查看全部' + btName + ' →',
          selected: false,
          actionId: 'openList',
          payload: { businessType: bt, sortType: 2, from: from }
        }
      ])
    );
  }

  if (blocks.length <= 1) {
    blocks.push(emptyState('fs_home_empty', '首页加载失败', '请检查网络后下拉重试'));
  }
  return blocks;
}

async function buildRootPage(loc) {
  const channel = homeChannelOf(loc);
  const blocks = await buildHomeBlocks(channel);
  const account = await fetchAccount(false);
  const channelName = channel ? BUSINESS_NAME[channel] : '帆书';
  return {
    id: 'fs_root_' + channel + '_' + PAGE_REV,
    title: '帆书',
    subtitle: account.loggedIn
      ? (account.isVip ? 'VIP 会员 · ' : '已登录 · ') + (channel ? channelName : '按账号权益播放')
      : channel
        ? channelName + ' · 免费试听 / 登录听完整版'
        : '樊登讲书 · 非凡精读馆 · 李蕾讲经典',
    currentPath: channel ? '/channel/' + channel : '/',
    headerActions: [
      {
        id: 'openMine',
        actionId: 'openMine',
        label: '我的',
        iconName: 'user',
        payload: { from: homeFrom(channel) }
      }
    ],
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：书籍列表
// ---------------------------------------------------------------------------

async function buildListPage(loc) {
  const businessType =
    [1, 2, 3, 4].indexOf(Number(loc.businessType)) >= 0 ? Number(loc.businessType) : 1;
  if (businessType === 4) return buildCourseListPage(loc);

  const page = Math.max(1, Number(loc.page) || 1);
  const classifyId = Number(loc.classifyId) || 0;
  const sortType = Number(loc.sortType) === 2 ? 2 : 1;
  const from = loc.from || { kind: 'root' };
  const current = {
    kind: 'list',
    businessType: businessType,
    classifyId: classifyId,
    sortType: sortType,
    page: page,
    from: from
  };
  const title = BUSINESS_NAME[businessType] || '帆书';
  const blocks = [backBar(current)].filter(Boolean);

  let categories = [];
  try {
    categories = await apiClassify();
  } catch (_) {}
  let currentCat = null;
  for (let i = 0; i < categories.length; i++) {
    if (Number(categories[i].businessType) === businessType) {
      currentCat = categories[i];
      break;
    }
  }
  if (currentCat && Array.isArray(currentCat.cates) && currentCat.cates.length) {
    blocks.push(
      chipsBar(
        'fs_list_cates',
        currentCat.cates.map(function (cate) {
          // 列表接口要的是 cateIds 里的分类编号（如 心安之地 cateIds=[5]，id=1 传 1 会返回空）
          const cid =
            Array.isArray(cate.cateIds) && cate.cateIds.length ? Number(cate.cateIds[0]) || 0 : Number(cate.id || 0) || 0;
          return {
            id: 'fs_cate_' + (cate.id || 0),
            label: plainText(cate.name || ''),
            selected: cid === classifyId,
            actionId: 'openList',
            payload: {
              businessType: businessType,
              classifyId: cid,
              sortType: sortType,
              page: 1,
              from: from
            }
          };
        }),
        '分类'
      )
    );
  }

  blocks.push(
    chipsBar(
      'fs_list_sort',
      [
        {
          id: 'fs_sort_new',
          label: '最新',
          selected: sortType === 1,
          actionId: 'openList',
          payload: { businessType: businessType, classifyId: classifyId, sortType: 1, page: 1, from: from }
        },
        {
          id: 'fs_sort_hot',
          label: '最热',
          selected: sortType === 2,
          actionId: 'openList',
          payload: { businessType: businessType, classifyId: classifyId, sortType: 2, page: 1, from: from }
        }
      ],
      '排序'
    )
  );

  let books = [];
  let errorMessage = '';
  try {
    const list = await apiListBooks({
      businessType: businessType,
      classifyIds: classifyId ? [classifyId] : [],
      publishYear: 0,
      sortType: sortType,
      pageNo: page,
      pageSize: PAGE_SIZE
    });
    books = list.map(bookModel).filter(function (b) {
      return b.bookId;
    });
    await annotateFreeFlags('book', books);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  if (!books.length && page > 1 && !errorMessage) {
    // 越界页码回第 1 页
    return buildListPage(Object.assign({}, current, { page: 1, from: from }));
  }

  if (errorMessage) {
    blocks.push(emptyState('fs_list_error', '加载失败', errorMessage));
  } else if (!books.length) {
    blocks.push(emptyState('fs_list_empty', '这个分类下暂时没有内容', '换个分类或稍后再试'));
  } else {
    blocks.push(bookGrid('fs_list_books', title + (page > 1 ? ' · 第 ' + page + ' 页' : ''), books, current));
  }
  if (books.length || page > 1) {
    blocks.push(
      pagerBar(
        'fs_list_pager',
        'openList',
        { businessType: businessType, classifyId: classifyId, sortType: sortType, from: from },
        page,
        books.length >= PAGE_SIZE
      )
    );
  }

  return {
    id: 'fs_list_' + businessType + '_' + page + '_' + PAGE_REV,
    title: title,
    subtitle: '官方书目 · 第 ' + page + ' 页',
    currentPath: '/list/' + businessType,
    headerActions: pageHead(current),
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：课程列表 / 课程详情
// ---------------------------------------------------------------------------

async function buildCourseListPage(loc) {
  const page = Math.max(1, Number(loc.page) || 1);
  const from = loc.from || { kind: 'root' };
  const current = { kind: 'list', businessType: 4, page: page, from: from };
  const blocks = [backBar(current)].filter(Boolean);

  let courses = [];
  let errorMessage = '';
  try {
    const list = await apiCourseList(page, PAGE_SIZE);
    courses = list.map(courseModel).filter(function (c) {
      return c.courseId;
    });
    await annotateFreeFlags('course', courses);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  if (!courses.length && page > 1 && !errorMessage) {
    return buildCourseListPage(Object.assign({}, current, { page: 1, from: from }));
  }

  if (errorMessage) {
    blocks.push(emptyState('fs_course_error', '课程加载失败', errorMessage));
  } else if (!courses.length) {
    blocks.push(emptyState('fs_course_empty', '暂时没有课程', '稍后再来看看'));
  } else {
    blocks.push({
      id: 'fs_course_books',
      type: 'grouped_cards',
      title: '课程' + (page > 1 ? ' · 第 ' + page + ' 页' : ''),
      columns: 1,
      items: courses.map(function (course) {
        return {
          id: 'course_' + course.courseId,
          title: course.title || '未命名课程',
          subtitle:
            [
              course.speakerName,
              course.totalPublishNo ? course.totalPublishNo + ' 节' : '',
              course.playCount ? formatCount(course.playCount) + ' 播放' : ''
            ]
              .filter(Boolean)
              .join(' · ') || '帆书课程',
          coverUrl: course.cover || undefined,
          actionId: 'openCourse',
          payload: {
            courseId: course.courseId,
            title: course.title,
            cover: course.cover,
            from: current
          },
          presentation: course.freeFlag
            ? { coverShape: 'square', badges: [{ text: '免费' }] }
            : { coverShape: 'square' }
        };
      })
    });
  }
  if (courses.length || page > 1) {
    blocks.push(
      pagerBar('fs_course_pager', 'openList', { businessType: 4, from: from }, page, courses.length >= PAGE_SIZE)
    );
  }

  return {
    id: 'fs_courselist_' + page + '_' + PAGE_REV,
    title: '课程',
    subtitle: '帆书官方课程 · 第 ' + page + ' 页',
    currentPath: '/list/4',
    headerActions: pageHead(current),
    blocks: blocks
  };
}

async function buildCoursePage(loc) {
  const courseId = String(loc.courseId || '');
  const page = Math.max(1, Number(loc.page) || 1);
  const from = loc.from || { kind: 'root' };
  const current = { kind: 'course', courseId: courseId, title: loc.title || '', page: page, from: from };
  if (!courseId) {
    return {
      id: 'fs_course_missing',
      title: '课程',
      blocks: [backBar(current), emptyState('fs_course_missing_empty', '缺少课程 ID', '')].filter(Boolean)
    };
  }

  let info = null;
  let programs = [];
  let errorMessage = '';
  try {
    const results = await Promise.all([apiCourseContent(courseId), apiProgramList(courseId, page, PAGE_SIZE)]);
    info = results[0] || {};
    programs = Array.isArray(results[1]) ? results[1] : [];
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  if (!info) {
    return {
      id: 'fs_course_error_' + courseId,
      title: '课程',
      subtitle: '加载失败',
      currentPath: '/course/' + courseId,
      headerActions: pageHead(current),
      blocks: [backBar(current), emptyState('fs_course_fail', '课程加载失败', errorMessage || '检查网络后重试')].filter(
        Boolean
      )
    };
  }

  const course = courseModel(info);
  if (!course.title && loc.title) course.title = loc.title;
  const blocks = [backBar(current)].filter(Boolean);

  blocks.push({
    id: 'fs_course_head',
    type: 'layout',
    root: {
      type: 'row',
      gap: 12,
      padding: 12,
      radius: 16,
      background: C.surface,
      children: [
        { type: 'image', url: course.cover || undefined, width: 96, height: 96, radius: 12, fit: 'cover' },
        {
          type: 'column',
          flex: 1,
          gap: 6,
          children: [
            { type: 'text', text: course.title || '未命名课程', color: C.text, fontSize: 18, bold: true },
            {
              type: 'text',
              text:
                [
                  course.speakerName ? '主讲 ' + course.speakerName : '',
                  course.totalPublishNo ? '共 ' + course.totalPublishNo + ' 节' : '',
                  course.playCount ? formatCount(course.playCount) + ' 播放' : ''
                ]
                  .filter(Boolean)
                  .join(' · ') || '帆书课程',
              color: C.textSub,
              fontSize: 12
            },
            {
              type: 'text',
              text: '课程为单独售卖，是否需要购买由帆书服务端按账号判定',
              color: C.textMuted,
              fontSize: 10
            }
          ]
        }
      ]
    }
  });

  if (course.intro) {
    blocks.push({
      id: 'fs_course_intro',
      type: 'layout',
      root: {
        type: 'column',
        padding: 12,
        gap: 6,
        radius: 16,
        background: C.surfaceAlt,
        children: [
          { type: 'text', text: '课程简介', color: C.text, fontSize: 15, bold: true },
          { type: 'text', text: trimText(course.intro, 160), color: C.textMuted, fontSize: 13 }
        ]
      }
    });
  }

  if (errorMessage && !programs.length) {
    blocks.push(emptyState('fs_course_prog_error', '节目列表加载失败', errorMessage));
  } else if (!programs.length) {
    blocks.push(emptyState('fs_course_prog_empty', '这门课还没有节目', page > 1 ? '回到第 1 页看看' : ''));
  } else {
    blocks.push({
      id: 'fs_course_programs',
      type: 'media_list',
      title: '课程节目' + (page > 1 ? ' · 第 ' + page + ' 页' : ''),
      items: programs.map(function (p) {
        const access = programAccessLabel(p);
        const no = p.seq ? String(p.seq) + '. ' : '';
        const rawTitle = plainText(p.title || '');
        const title = /^\s*\d+\s*[.、．,)]/.test(rawTitle) ? rawTitle : no + rawTitle;
        const meta = [formatDuration(p.duration), access].filter(Boolean).join(' · ');
        return {
          id: 'program_' + p.id,
          title: title || '未命名节目',
          subtitle: meta,
          coverUrl: fixImage(p.titleImageUrl || '') || undefined,
          actionId: 'playProgram',
          payload: { track: programTrack(courseId, p), courseId: courseId, programId: String(p.id || '') },
          presentation: {
            coverShape: 'square',
            badges: [{ text: access }],
            metadataLine: meta
          }
        };
      })
    });
    blocks.push(
      pagerBar(
        'fs_course_prog_pager',
        'openCourse',
        { courseId: courseId, title: course.title, from: from },
        page,
        programs.length >= PAGE_SIZE
      )
    );
  }

  return {
    id: 'fs_course_' + courseId + '_' + page + '_' + PAGE_REV,
    title: course.title || '课程',
    subtitle:
      [course.speakerName, course.totalPublishNo ? '共 ' + course.totalPublishNo + ' 节' : ''].filter(Boolean).join(' · ') ||
      '帆书课程',
    currentPath: '/course/' + courseId,
    headerActions: pageHead(current),
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：书籍详情
// ---------------------------------------------------------------------------

async function buildBookPage(loc) {
  const bookId = String(loc.bookId || '');
  const from = loc.from || { kind: 'root' };
  const current = { kind: 'book', bookId: bookId, title: loc.title || '', from: from };
  if (!bookId) {
    return {
      id: 'fs_book_missing',
      title: '书籍详情',
      blocks: [backBar(current), emptyState('fs_book_missing_empty', '缺少书籍 ID', '')].filter(Boolean)
    };
  }

  let data = null;
  let errorMessage = '';
  try {
    data = await apiBookContent(bookId);
  } catch (error) {
    errorMessage = String((error && error.message) || error);
  }

  if (!data || !data.bookInfo) {
    return {
      id: 'fs_book_error_' + bookId,
      title: loc.title || '书籍详情',
      subtitle: '加载失败',
      currentPath: '/book/' + bookId,
      headerActions: pageHead(current),
      blocks: [backBar(current), emptyState('fs_book_fail', '加载失败', errorMessage || '检查网络后重试')].filter(
        Boolean
      )
    };
  }

  const account = await fetchAccount(false);
  const info = data.bookInfo || {};
  const audio = data.audioInfo || {};
  const book = bookModel(Object.assign({}, info, { businessType: info.businessType || loc.businessType }));
  if (!book.title) book.title = loc.title || '未命名';
  if (!book.cover && loc.cover) book.cover = fixImage(loc.cover);
  const rights = rightsOfBook(data.bookRights, audio, account.loggedIn);
  const track = bookTrack(bookId, book.title, book.cover, audio.duration);

  const blocks = [backBar(current)].filter(Boolean);

  blocks.push({
    id: 'fs_book_head',
    type: 'layout',
    root: {
      type: 'row',
      gap: 12,
      padding: 12,
      radius: 16,
      background: C.surface,
      children: [
        { type: 'image', url: book.cover || undefined, width: 96, height: 96, radius: 12, fit: 'cover' },
        {
          type: 'column',
          flex: 1,
          gap: 6,
          children: [
            { type: 'text', text: book.title, color: C.text, fontSize: 18, bold: true },
            {
              type: 'text',
              text:
                [
                  book.speakerName ? '主讲 ' + book.speakerName : '',
                  book.score && book.score !== '0' ? '评分 ' + book.score : '',
                  book.playCount ? formatCount(book.playCount) + ' 播放' : ''
                ]
                  .filter(Boolean)
                  .join(' · ') || '帆书',
              color: C.textSub,
              fontSize: 12
            },
            {
              type: 'row',
              gap: 6,
              children: [
                badgeNode(rights.label, rightsColor(rights.kind)),
                badgeNode(formatDuration(audio.duration) || '音频', C.control),
                badgeNode(BUSINESS_NAME[book.businessType] || '帆书', C.control)
              ]
            }
          ]
        }
      ]
    }
  });

  blocks.push({
    id: 'fs_book_rights',
    type: 'layout',
    root: {
      type: 'column',
      padding: 10,
      gap: 4,
      radius: 14,
      background: C.accentWash,
      children: [
        { type: 'text', text: '权益说明 · ' + rights.label, color: C.accent, fontSize: 13, bold: true },
        { type: 'text', text: rights.note, color: C.textSub, fontSize: 12 }
      ]
    }
  });

  blocks.push({
    id: 'fs_book_play',
    type: 'media_list',
    title: '音频',
    items: [
      {
        id: 'play_book_' + bookId,
        title: book.title,
        subtitle: [formatDuration(audio.duration), rights.label].filter(Boolean).join(' · '),
        coverUrl: book.cover || undefined,
        actionId: 'playBook',
        payload: { track: track, bookId: bookId, title: book.title, cover: book.cover },
        presentation: {
          coverShape: 'square',
          badges: [{ text: rights.label }],
          metadataLine: [formatDuration(audio.duration), rights.label].filter(Boolean).join(' · ')
        }
      }
    ]
  });

  const intros = [];
  if (book.summary) intros.push(book.summary);
  if (data.acquire && Array.isArray(data.acquire.intros)) {
    data.acquire.intros.forEach(function (line) {
      const t = plainText(line);
      if (t && intros.indexOf(t) === -1) intros.push(t);
    });
  }
  if (intros.length) {
    blocks.push({
      id: 'fs_book_intro',
      type: 'layout',
      root: {
        type: 'column',
        padding: 12,
        gap: 6,
        radius: 16,
        background: C.surfaceAlt,
        children: [
          { type: 'text', text: '简介', color: C.text, fontSize: 15, bold: true },
          { type: 'text', text: intros.join('\n'), color: C.textMuted, fontSize: 13 }
        ]
      }
    });
  }

  const authors = Array.isArray(data.authors) ? data.authors : [];
  if (authors.length) {
    blocks.push({
      id: 'fs_book_authors',
      type: 'layout',
      root: {
        type: 'column',
        padding: 12,
        gap: 6,
        radius: 16,
        background: C.surfaceAlt,
        children: [{ type: 'text', text: '作者', color: C.text, fontSize: 15, bold: true }].concat(
          authors.slice(0, 3).map(function (a) {
            return {
              type: 'text',
              text: plainText(a.name || '') + (a.summary ? '：' + trimText(plainText(a.summary), 120) : ''),
              color: C.textMuted,
              fontSize: 12
            };
          })
        )
      }
    });
  }

  return {
    id: 'fs_book_' + bookId + '_' + PAGE_REV,
    title: book.title,
    subtitle: rights.label + (audio.duration ? ' · ' + formatDuration(audio.duration) : ''),
    currentPath: '/book/' + bookId,
    headerActions: pageHead(current),
    blocks: blocks
  };
}

// ---------------------------------------------------------------------------
// 页面：我的
// ---------------------------------------------------------------------------

async function buildMinePage(loc) {
  const from = (loc && loc.from) || { kind: 'root' };
  const current = { kind: 'mine', from: from };
  const account = await fetchAccount(true);
  const blocks = [];

  blocks.push({
    id: 'fs_mine_card',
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
          url: account.avatar || undefined,
          width: 52,
          height: 52,
          radius: 26,
          fit: 'cover'
        },
        {
          type: 'column',
          flex: 1,
          gap: 4,
          children: [
            { type: 'text', text: account.loggedIn ? account.nickname : '未登录', color: C.text, fontSize: 15, bold: true },
            {
              type: 'text',
              text: account.loggedIn
                ? (account.uid ? 'UID ' + account.uid + ' · ' : '') + (account.isVip ? 'VIP 会员' : '普通账号')
                : '手机号验证码 / 密码登录后，按你自己账号权益播放',
              color: account.isVip ? C.accent : C.textSub,
              fontSize: 11
            },
            {
              type: 'text',
              text: account.loggedIn
                ? account.expireAt
                  ? 'VIP 到期：' + formatDate(account.expireAt)
                  : '权益状态以帆书服务端为准'
                : '权益由帆书服务端判定，插件不绕过付费',
              color: C.textMuted,
              fontSize: 10
            }
          ]
        }
      ]
    }
  });

  if (!account.loggedIn) {
    blocks.push({
      id: 'fs_mine_login',
      type: 'layout',
      root: {
        type: 'column',
        padding: 12,
        gap: 8,
        radius: 16,
        background: C.surfaceAlt,
        children: [
          {
            type: 'text',
            text: '手机号验证码登录最方便：先填手机号获取验证码。也支持手机号密码登录，或粘贴网页 Token 作为备用。',
            color: C.textSub,
            fontSize: 12
          },
          {
            type: 'row',
            gap: 8,
            children: [
              {
                type: 'button',
                id: 'fs_login_btn_mine',
                text: '验证码登录',
                width: 96,
                height: 34,
                color: C.text,
                fontSize: 13,
                background: C.accentStrong,
                radius: 17,
                actionId: 'fsLogin',
                payload: { from: current, method: 'sms' }
              },
              {
                type: 'button',
                id: 'fs_login_pwd_btn_mine',
                text: '密码登录',
                width: 84,
                height: 34,
                color: C.text,
                fontSize: 13,
                background: C.control,
                radius: 17,
                actionId: 'fsLogin',
                payload: { from: current, method: 'password' }
              },
              {
                type: 'button',
                id: 'fs_login_token_btn_mine',
                text: 'Token 登录',
                width: 96,
                height: 34,
                color: C.text,
                fontSize: 13,
                background: C.control,
                radius: 17,
                actionId: 'fsLogin',
                payload: { from: current, method: 'token' }
              }
            ]
          }
        ]
      }
    });
  } else {
    blocks.push(
      chipsBar('fs_mine_actions', [
        { id: 'fs_check_account', label: '刷新权益', selected: false, actionId: 'checkAccount', payload: {} },
        { id: 'fs_logout', label: '退出登录', selected: false, actionId: 'logout', payload: {} }
      ])
    );
  }

  if (loc && loc.kind === 'mine') {
    return {
      id: 'fs_mine_' + PAGE_REV,
      title: '我的',
      subtitle: account.loggedIn ? (account.isVip ? 'VIP 会员' : '普通账号') : '未登录',
      currentPath: '/mine',
      headerActions: pageHead(current),
      blocks: [backBar(current)].filter(Boolean).concat(blocks)
    };
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// 页面分发
// ---------------------------------------------------------------------------

async function buildPage(loc) {
  const target = loc || { kind: 'root' };
  switch (target.kind) {
    case 'list':
      return buildListPage(target);
    case 'book':
      return buildBookPage(target);
    case 'course':
      return buildCoursePage(target);
    case 'mine':
      return buildMinePage(target);
    default:
      return buildRootPage(target);
  }
}

// ---------------------------------------------------------------------------
// 取流
// ---------------------------------------------------------------------------

async function resolveTrackStream(track) {
  const extra = (track && track.pluginExtra) || {};
  if (extra.kind === 'program') {
    const data = await apiProgramDetail(extra.courseId, extra.programId, extra.fragmentId);
    const audio = data.audioInfo || {};
    let url = String(audio.mediaUrl || '');
    if (!url && Array.isArray(data.mediaUrls) && data.mediaUrls.length) url = String(data.mediaUrls[0] || '');
    if (!url) return { descriptor: null, hint: '课程节目没有下发音频地址，可能需要购买该课程' };
    const unlocked =
      data.free === true ||
      data.isLimitedTimeFree === true ||
      data.unlock === true ||
      data.isBuyed === true;
    const notice =
      data.trial === true && !unlocked
        ? '试听版：当前账号尚未解锁本节，服务端只下发试听片段；插件不会绕过付费'
        : '';
    return {
      descriptor: {
        url: url,
        quality: data.trial === true && !unlocked ? '试听' : '完整版',
        mimeType: 'audio/mpeg',
        fileExtension: 'mp3'
      },
      notice: notice
    };
  }

  const bookId = String(extra.bookId || String((track && track.id) || '').replace(SOURCE + ':book:', ''));
  if (!bookId) return { descriptor: null, hint: '缺少书籍 ID' };
  const data = await apiBookContent(bookId);
  const audio = data.audioInfo || {};
  const url = String(audio.mediaUrl || '');
  if (!url) return { descriptor: null, hint: '没有取到音频地址，可能需要购买这本书' };
  const rights = data.bookRights || {};
  let notice = '';
  if (rights.free !== true && rights.trial === true) {
    const trialSec = Number(audio.trialDuration || 0) || 0;
    notice =
      '试听版：' +
      (trialSec ? '约 ' + Math.max(1, Math.round(trialSec / 60)) + ' 分钟，' : '') +
      '当前账号只拿到试听片段（需购买或开通 VIP），插件不会绕过付费';
  }
  return {
    descriptor: {
      url: url,
      quality: rights.free === true ? '免费完整版' : rights.trial === true ? '试听' : '完整版',
      mimeType: 'audio/mpeg',
      fileExtension: 'mp3'
    },
    notice: notice
  };
}

// ---------------------------------------------------------------------------
// 插件入口
// ---------------------------------------------------------------------------

globalThis.sollinPlugin = {
  account: accountApi,

  async onActivate() {
    log('info', '帆书插件已加载 v' + PLUGIN_VERSION);
    try {
      const account = await fetchAccount(true);
      log('info', '账号：' + (account.loggedIn ? (account.isVip ? 'VIP' : '普通') : '未登录'));
    } catch (_) {}
    return { ok: true };
  },

  async onSettingsChanged() {
    accountCache = null;
    clearMemCache();
  },

  async testConnection() {
    try {
      const list = await apiNewBooks(1, 3);
      return { ok: true, message: '接口正常，示例返回 ' + list.length + ' 本新书' };
    } catch (error) {
      return { ok: false, message: '连接失败：' + String((error && error.message) || error) };
    }
  },

  async getHomeSections() {
    return await buildHomeBlocks();
  },

  async getLibraryPage(args) {
    const a = args || {};
    const path = String(a.path || '');
    const filter = String(a.filterChipId || a.filter || '');
    if (path === '/mine' || filter === 'mine') return buildMinePage({ kind: 'mine', from: { kind: 'root' } });
    const bookMatch = path.match(/^\/book\/(\d+)/);
    if (bookMatch) {
      return buildBookPage({ kind: 'book', bookId: bookMatch[1], from: { kind: 'root' } });
    }
    const courseMatch = path.match(/^\/course\/(\d+)/);
    if (courseMatch) {
      return buildCoursePage({ kind: 'course', courseId: courseMatch[1], from: { kind: 'root' } });
    }
    const channelMatch = path.match(/^\/channel\/(\d+)/);
    if (channelMatch) {
      return buildRootPage({ kind: 'root', channel: Number(channelMatch[1]) || 0 });
    }
    const listMatch = path.match(/^\/list\/(\d+)/) || filter.match(/^type_(\d+)/);
    if (listMatch) {
      const pageNo = Math.max(1, Number(a.page || 1) || 1);
      return buildListPage({ kind: 'list', businessType: Number(listMatch[1]) || 1, page: pageNo, from: { kind: 'root' } });
    }
    return buildRootPage();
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
    if (!result || !result.descriptor) {
      log('warn', (result && result.hint) || '没有取到音频地址');
      return null;
    }
    if (result.notice) log('warn', result.notice);
    try {
      writeJson(KV_LAST, {
        id: track.id,
        title: track.title || '',
        coverUrl: track.coverUrl || '',
        pluginExtra: track.pluginExtra || {}
      });
    } catch (_) {}
    return Object.assign({}, result.descriptor, result.notice ? { notice: result.notice } : {});
  },

  async invokeAction(args) {
    const rawAction = String((args && (args.actionId || args.id)) || '');
    const payload = (args && args.payload) || {};
    let actionId = rawAction;
    if (!actionId) return { toast: '缺少操作类型' };
    if (rawAction.indexOf('fs_back') === 0) actionId = 'goBack';

    if (actionId === 'goBack') {
      return { page: await buildPage(payload.to || { kind: 'root' }), replacePage: true };
    }

    if (actionId === 'switchHomeChannel') {
      return {
        page: await buildRootPage({ kind: 'root', channel: Number(payload.channel) || 0 }),
        replacePage: true
      };
    }

    if (actionId === 'openList') {
      return {
        page: await buildListPage({
          kind: 'list',
          businessType: Number(payload.businessType) || 1,
          classifyId: Number(payload.classifyId) || 0,
          sortType: Number(payload.sortType) || 1,
          page: Number(payload.page) || 1,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openBook') {
      return {
        page: await buildBookPage({
          kind: 'book',
          bookId: String(payload.bookId || ''),
          title: payload.title || '',
          cover: payload.cover || '',
          businessType: payload.businessType,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openCourse') {
      return {
        page: await buildCoursePage({
          kind: 'course',
          courseId: String(payload.courseId || ''),
          title: payload.title || '',
          page: Number(payload.page) || 1,
          from: payload.from || { kind: 'root' }
        }),
        replacePage: true
      };
    }

    if (actionId === 'openMine') {
      return {
        page: await buildMinePage({ kind: 'mine', from: payload.from || { kind: 'root' } }),
        replacePage: true
      };
    }

    if (actionId === 'fsLogin') {
      return accountApi.startLogin({ method: payload.method || 'sms' });
    }

    if (actionId === 'fsSendSms') {
      const mobile = normalizeMobile(payload.mobile);
      if (!/^1[3-9]\d{9}$/.test(mobile)) {
        return { toast: '请输入正确的 11 位大陆手机号' };
      }
      try {
        await apiSendSms(mobile);
        log('info', '验证码已发送至 ' + maskMobile(mobile));
        return { toast: '验证码已发送至 ' + maskMobile(mobile) + '，请查收短信后填入' };
      } catch (error) {
        return { toast: '发送验证码失败：' + friendlyLoginError(error) };
      }
    }

    if (actionId === 'fsLoginBySms') {
      const mobile = normalizeMobile(payload.mobile);
      const code = String(payload.code || payload.verificationCode || '').replace(/\s+/g, '');
      if (!/^1[3-9]\d{9}$/.test(mobile)) return { toast: '请输入正确的 11 位大陆手机号' };
      if (!/^\d{4,6}$/.test(code)) return { toast: '请输入短信里收到的验证码' };
      try {
        const token = await apiLoginBySms(mobile, code);
        return await finishLoginResult(token);
      } catch (error) {
        return { toast: '验证码登录失败：' + friendlyLoginError(error) };
      }
    }

    if (actionId === 'fsLoginByPassword') {
      const mobile = normalizeMobile(payload.mobile);
      const password = String(payload.password || '');
      if (!/^1[3-9]\d{9}$/.test(mobile)) return { toast: '请输入正确的 11 位大陆手机号' };
      if (!password) return { toast: '请输入登录密码' };
      try {
        const token = await apiLoginByPassword(mobile, password);
        return await finishLoginResult(token);
      } catch (error) {
        return { toast: '密码登录失败：' + friendlyLoginError(error) };
      }
    }

    if (actionId === 'completeTokenLogin') {
      const raw = payload.token !== undefined ? payload.token : payload.value;
      const token = normalizeToken(raw);
      if (!token || token.length < 8) {
        return { toast: '没有识别到 Token，请复制网页 localStorage 里 __TOKEN 的完整值' };
      }
      try {
        return await finishLoginResult(token);
      } catch (error) {
        const msg = String((error && error.message) || error);
        if (String((error && error.code) || '') === '0017' || /token/i.test(msg)) {
          return { toast: 'Token 无效或已过期，请重新从网页复制 __TOKEN' };
        }
        return { toast: '登录校验失败：' + msg };
      }
    }

    if (actionId === 'checkAccount') {
      accountCache = null;
      const account = await fetchAccount(true);
      return {
        toast: account.loggedIn
          ? (account.isVip ? 'VIP 权益已确认' : '已登录，当前账号不是 VIP 或未购买') + ' · ' + (account.nickname || account.uid)
          : '还没有登录，或 Token 已失效',
        refreshView: true
      };
    }

    if (actionId === 'logout') {
      await clearToken();
      return { toast: '已退出帆书账号', accountChanged: true, refreshView: true };
    }

    if (actionId === 'playBook') {
      let track = payload.track || null;
      if (!track && payload.bookId) {
        track = bookTrack(payload.bookId, payload.title || '', payload.cover || '', 0);
      }
      if (!track) return { toast: '缺少可播放内容' };
      return { toast: '开始播放：' + (track.title || '帆书'), playTracks: [track], startIndex: 0 };
    }

    if (actionId === 'playProgram') {
      let track = payload.track || null;
      if (!track && payload.courseId && payload.programId) {
        track = programTrack(payload.courseId, { id: payload.programId, title: payload.title || '' });
      }
      if (!track) return { toast: '缺少可播放内容' };
      return { toast: '开始播放：' + (track.title || '课程节目'), playTracks: [track], startIndex: 0 };
    }

    if (actionId === 'refreshPage') {
      return { page: await buildPage(payload.to || { kind: 'root' }), replacePage: true };
    }

    return { toast: '暂不支持：' + rawAction };
  }
};


// V5: 帆书首页快捷频道与统一书籍封面比例
(function(p){
 if(!p||p.__officialHomeV5)return;p.__officialHomeV5=true;
 var quick={id:'fs_v5_quick',type:'chips_bar',title:'快速进入',chips:[
  {id:'fs_v5_book',label:'樊登讲书',selected:false,actionId:'switchHomeChannel',payload:{channel:1}},
  {id:'fs_v5_fanfei',label:'非凡精读馆',selected:false,actionId:'switchHomeChannel',payload:{channel:2}},
  {id:'fs_v5_lilei',label:'李蕾讲经典',selected:false,actionId:'switchHomeChannel',payload:{channel:3}},
  {id:'fs_v5_course',label:'课程',selected:false,actionId:'switchHomeChannel',payload:{channel:4}}
 ]};
 function polish(blocks){if(!Array.isArray(blocks))return blocks;blocks.forEach(function(b){if(b&&Array.isArray(b.items))b.items.forEach(function(it){if(it&&(it.cover||it.coverUrl))it.presentation=Object.assign({},it.presentation||{},{coverShape:'square'});});});return blocks;}
 if(typeof p.getHomeSections==='function'){var h=p.getHomeSections.bind(p);p.getHomeSections=async function(){var a=await h();a=Array.isArray(a)?a:[];if(!a.some(function(x){return x&&x.id==='fs_v5_quick'}))a.unshift(quick);return polish(a);};}
 if(typeof p.getLibraryPage==='function'){var g=p.getLibraryPage.bind(p);p.getLibraryPage=async function(args){var page=await g(args);if(page&&Array.isArray(page.blocks)){var path=String(args&&args.path||'');var root=!path||path==='/';if(root&&!page.blocks.some(function(x){return x&&x.id==='fs_v5_quick'}))page.blocks.unshift(quick);polish(page.blocks);}return page;};}
})(globalThis.sollinPlugin);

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
