/// <reference path="../sdk-types/index.d.ts" />

// Apple Podcasts · Sollin V3 插件 1.0.0
//
// 只走 Apple 官方公开数据，不绕过任何付费/订阅限制：
//   · 搜索 / 查询：https://itunes.apple.com/search 与 /lookup（entity=podcast），拿 feedUrl；
//   · 专辑详情与单集：播客作者公开分发的 RSS / Atom feed，音频取 <enclosure> 或 <link rel="enclosure">；
//   · 榜单：https://rss.marketingtools.apple.com/api/v2/{country}/podcasts/top/{n}/podcasts.json
//     2026-12-14 实测：top 榜单可用；/new/ 新品页与按分类的 top/{genreId} 均返回 404，没有公开数据接口，
//     因此首页只做「热门榜 + 搜索」，不伪造「新品」频道。
// 订阅专享 / 加密 / feed 里没有 enclosure 的单集标为不可播，不做任何绕过。

(function () {
  'use strict';

  const SOURCE = 'applepodcast';
  const SEARCH = 'https://itunes.apple.com/search';
  const LOOKUP = 'https://itunes.apple.com/lookup';
  const CHART = 'https://rss.marketingtools.apple.com/api/v2';
  const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

  const PAGE_SIZE = 50;
  const REQUEST_TIMEOUT_MS = 15000;
  const FEED_TTL_MS = 10 * 60 * 1000;
  const PAGE_REV = '20261214A';
  const HISTORY_KEY = 'applepodcast.history.v1';
  const FAV_KEY = 'applepodcast.favs.v1';

  const HOT_WORDS = ['三体', '商业', '新闻', '故事', '科技', '喜剧', '英语', '历史', '心理', '投资'];

  let viewState = { mode: 'home', keyword: '', page: 1, podcastId: '', title: '' };
  const navigationStack = [];
  const feedCache = Object.create(null); // podcastId -> { episodes, meta, fetchedAt }
  const podcastCache = Object.create(null); // podcastId -> meta
  let currentTracks = [];
  let currentAlbums = [];

  // -------------------------------------------------------------------------
  // 基础工具
  // -------------------------------------------------------------------------

  function str(value, fallback) {
    const text = String(value == null ? '' : value).trim();
    return text || (fallback || '');
  }

  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      let settled = false;
      const timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error(message));
      }, ms);
      Promise.resolve(promise).then(
        function (value) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        },
        function (error) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        }
      );
    });
  }

  function log(level, message) {
    try {
      host.log(level, String(message), 'applepodcast');
    } catch (_) {}
  }

  function decodeEntities(value) {
    return String(value == null ? '' : value)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, code) {
        const n = Number(code);
        return n > 0 && n < 0x10000 ? String.fromCharCode(n) : '';
      })
      .replace(/&amp;/g, '&');
  }

  function stripHtml(value) {
    return decodeEntities(String(value == null ? '' : value).replace(/<[^>]*>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fixUrl(raw) {
    let url = str(raw);
    if (!url) return '';
    if (url.indexOf('//') === 0) url = 'https:' + url;
    if (/^http:\/\//i.test(url)) url = url.replace(/^http:/i, 'https:');
    return /^https:\/\//i.test(url) ? url : '';
  }

  // 宿主 KV 为异步：模块加载即预读种子，各 read* 保持同步签名、读 memo。
  const AP_KV_KEYS = [HISTORY_KEY, FAV_KEY, IDCHECK_KEY, DISCOVER_KEY];
  const apKvMemo = Object.create(null);
  Promise.all(
    AP_KV_KEYS.map((k) =>
      Promise.resolve()
        .then(() => host.storage.kvGet(k))
        .then((v) => { if (v !== undefined && v !== null && v !== '') apKvMemo[k] = v; })
        .catch(() => {}),
    ),
  );

  function setting(key, fallback) {
    const value = apKvMemo[key];
    if (value === null || value === undefined || value === '') return fallback;
    return value;
  }

  function formatDuration(ms) {
    const total = Math.round(Number(ms || 0) / 1000);
    if (!total) return '';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  }

  function formatDate(raw) {
    const text = str(raw);
    if (!text) return '';
    const date = new Date(text);
    if (isNaN(date.getTime())) return text.slice(0, 10);
    const pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function parseDurationMs(raw) {
    const text = str(raw);
    if (!text) return 0;
    if (/^\d+$/.test(text)) {
      const seconds = Number(text);
      return seconds > 0 ? seconds * 1000 : 0;
    }
    const parts = text.split(':').map(Number);
    if (parts.some(isNaN)) return 0;
    let seconds = 0;
    parts.forEach(function (part) {
      seconds = seconds * 60 + part;
    });
    return seconds > 0 ? seconds * 1000 : 0;
  }

  function countryCode() {
    const value = str(setting('region', 'cn')).toLowerCase();
    return /^[a-z]{2}$/.test(value) ? value : 'cn';
  }

  // -------------------------------------------------------------------------
  // 网络
  // -------------------------------------------------------------------------

  function responseText(resp) {
    if (!resp) return '';
    if (typeof resp.bodyText === 'string' && resp.bodyText) return resp.bodyText;
    if (typeof resp.body === 'string') return resp.body;
    if (resp.body && typeof resp.body === 'object') {
      try {
        return JSON.stringify(resp.body);
      } catch (_) {
        return '';
      }
    }
    return '';
  }

  async function requestText(url, accept, timeoutMs, hop) {
    const budget = Math.max(3000, Number(timeoutMs) || REQUEST_TIMEOUT_MS);
    const depth = Number(hop) || 0;
    if (!host || !host.net || typeof host.net.request !== 'function') {
      throw new Error('宿主没有提供网络能力（host.net.request）');
    }
    const resp = await withTimeout(
      Promise.resolve(
        host.net.request({
          url: url,
          method: 'GET',
          headers: {
            Accept: accept || 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
            'User-Agent': UA
          },
          timeoutMs: budget
        })
      ),
      budget,
      '请求超过 ' + Math.round(budget / 1000) + ' 秒没有响应'
    );
    const status = Number(resp && resp.statusCode) || 0;
    const text = responseText(resp);
    const location = str(resp && resp.headers && (resp.headers.location || resp.headers.Location));
    // 宿主不一定会跟随跳转，这里自己跟最多 3 跳
    if ([301, 302, 303, 307, 308].indexOf(status) >= 0 && location && depth < 3) {
      const next = /^https?:\/\//i.test(location) ? location : new URL(location, url).toString();
      return requestText(next, accept, budget, depth + 1);
    }
    if (status < 200 || status >= 300) {
      // 接口把错误放在 body 里，原话带出来，别吞成「搜索失败」
      let raw = text;
      try {
        const parsed = JSON.parse(text);
        if (parsed && (parsed.error || parsed.message || parsed.msg)) {
          raw = str(parsed.error || parsed.message || parsed.msg);
        }
      } catch (_) {}
      throw new Error('HTTP ' + (status || '?') + (raw ? '：' + raw.slice(0, 180) : ''));
    }
    return text;
  }

  async function requestJson(url, label, timeoutMs) {
    const text = await requestText(url, 'application/json, text/javascript, */*; q=0.01', timeoutMs);
    let body = null;
    try {
      body = JSON.parse(text);
    } catch (_) {
      throw new Error((label || '接口') + '返回的不是 JSON，可能被网关拦了：' + (text || '空响应').slice(0, 160));
    }
    if (body && body.status != null && Number(body.status) >= 400) {
      throw new Error((label || '接口') + '错误 ' + body.status + '：' + str(body.error || body.message, '无说明'));
    }
    return body || {};
  }

  function apiQuery(params) {
    return Object.keys(params)
      .filter(function (name) {
        const value = params[name];
        return value !== undefined && value !== null && value !== '';
      })
      .map(function (name) {
        return encodeURIComponent(name) + '=' + encodeURIComponent(String(params[name]));
      })
      .join('&');
  }

  // -------------------------------------------------------------------------
  // Apple 搜索 / 查询 / 榜单
  // -------------------------------------------------------------------------

  async function searchApi(term, entity, limit, region) {
    const url =
      SEARCH +
      '?' +
      apiQuery({
        term: term,
        media: 'podcast',
        entity: entity || 'podcast',
        country: str(region) || countryCode(),
        limit: Math.max(1, Math.min(200, Number(limit) || 30))
      });
    const body = await requestJson(url, 'Apple 搜索接口');
    return {
      results: Array.isArray(body.results) ? body.results : [],
      resultCount: Number(body.resultCount) || 0
    };
  }

  const REGIONS = ['cn', 'us', 'hk', 'tw', 'jp'];

  function regionList(preferred) {
    const out = [];
    [preferred || countryCode()].concat(REGIONS).forEach(function (region) {
      const code = str(region).toLowerCase();
      if (/^[a-z]{2}$/.test(code) && out.indexOf(code) < 0) out.push(code);
    });
    return out;
  }

  async function lookupInRegion(id, region) {
    const body = await requestJson(
      LOOKUP + '?' + apiQuery({ id: id, entity: 'podcast', country: region }),
      'Apple 查询接口'
    );
    const row = (Array.isArray(body.results) ? body.results : []).filter(function (item) {
      return item && (item.wrapperType === 'track' || item.kind === 'podcast');
    })[0];
    if (!row) return null;
    return {
      podcastId: id,
      region: region,
      title: stripHtml(row.collectionName || row.trackName) || '未命名播客',
      author: stripHtml(row.artistName) || '未知主播',
      feedUrl: fixUrl(row.feedUrl),
      cover: fixUrl(row.artworkUrl600 || row.artworkUrl100 || row.artworkUrl60),
      trackCount: Number(row.trackCount) || 0,
      genre: stripHtml(row.primaryGenreName || ''),
      releaseDate: formatDate(row.releaseDate),
      description: stripHtml(row.description || '')
    };
  }

  // 苹果的节目 ID 是跨区共用的，但条目只在自己上架的区域能查到：先当前区，再 us/hk/tw/jp
  async function lookupPodcast(podcastId, preferredRegion) {
    const id = str(podcastId);
    if (!/^\d+$/.test(id)) throw new Error('专辑 ID 不合法：' + id);
    if (podcastCache[id]) return podcastCache[id];
    const tried = [];
    let lastError = '';
    const regions = regionList(preferredRegion);
    for (let i = 0; i < regions.length; i++) {
      tried.push(regions[i]);
      try {
        const meta = await lookupInRegion(id, regions[i]);
        if (meta) {
          meta.triedRegions = tried.slice();
          podcastCache[id] = meta;
          return meta;
        }
      } catch (error) {
        lastError = errorText(error);
        log('warn', '查询 ' + id + ' @' + regions[i] + ' 失败：' + lastError);
      }
    }
    const error = new Error(
      '未收录或已下架：已在 ' + tried.join(' / ') + ' 查询，Apple 全部返回 0 条' +
        (lastError ? '（最后一次报错：' + lastError + '）' : '')
    );
    error.notFound = true;
    error.triedRegions = tried;
    throw error;
  }

  // 同名再搜：换出作者挂在其它主机上的 feed
  async function findAlternateFeeds(meta, steps) {
    const terms = [meta.title, meta.author].filter(Boolean);
    const out = [];
    const regions = regionList(meta.region);
    for (let t = 0; t < terms.length; t++) {
      for (let r = 0; r < Math.min(2, regions.length); r++) {
        try {
          const result = await searchApi(terms[t], 'podcast', 15, regions[r]);
          result.results.forEach(function (row) {
            const feedUrl = fixUrl(row.feedUrl);
            const sameId = str(row.collectionId) === String(meta.podcastId);
            if (feedUrl && feedUrl !== meta.feedUrl && out.indexOf(feedUrl) < 0 && (sameId || t === 0)) {
              out.push(feedUrl);
            }
          });
        } catch (error) {
          steps.push('改搜「' + terms[t] + '」@' + regions[r] + ' 失败：' + errorText(error));
        }
      }
    }
    steps.push(out.length ? '改搜得到 ' + out.length + ' 个候选 feed' : '改搜没有拿到别的 feed');
    return out.slice(0, 3);
  }

  // 发现页板块里的 id 批量核验：当前区 + us，两个区都没有就判为失效
  const IDCHECK_KEY = 'applepodcast.idcheck.v1';
  const IDCHECK_TTL_MS = 6 * 60 * 60 * 1000;

  function readIdCheck() {
    try {
      const parsed = apKvMemo[IDCHECK_KEY] ? JSON.parse(apKvMemo[IDCHECK_KEY]) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeIdCheck(map) {
    try {
      apKvMemo[IDCHECK_KEY] = JSON.stringify(map);
      host.storage.kvSet(IDCHECK_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  async function resolvePodcastRegions(ids) {
    const cache = readIdCheck();
    const result = {};
    const pending = [];
    (ids || []).forEach(function (id) {
      const key = str(id);
      if (!/^\d+$/.test(key)) return;
      const hit = cache[key];
      if (hit && Date.now() - Number(hit.at || 0) < IDCHECK_TTL_MS) result[key] = hit;
      else if (pending.indexOf(key) < 0) pending.push(key);
    });
    const regions = regionList().slice(0, 2);
    let answered = 0;
    for (let offset = 0; offset < pending.length; offset += 40) {
      const chunk = pending.slice(offset, offset + 40);
      for (let r = 0; r < regions.length; r++) {
        const rest = chunk.filter(function (id) {
          return !result[id];
        });
        if (!rest.length) break;
        try {
          const body = await requestJson(
            LOOKUP + '?' + apiQuery({ id: rest.join(','), entity: 'podcast', country: regions[r] }),
            'Apple 批量查询'
          );
          answered += 1;
          (Array.isArray(body.results) ? body.results : []).forEach(function (row) {
            const id = str(row.collectionId || row.trackId);
            if (id && rest.indexOf(id) >= 0) {
              result[id] = { region: regions[r], at: Date.now(), title: stripHtml(row.collectionName) };
            }
          });
        } catch (error) {
          log('warn', '批量核验 @' + regions[r] + ' 失败：' + errorText(error));
        }
      }
      chunk.forEach(function (id) {
        // 一个区都没答上来时不要判死，免得网络抖动把整页板块清空
        if (!result[id] && answered > 0) result[id] = { region: '', at: Date.now(), dead: true };
        if (result[id]) cache[id] = result[id];
      });
    }
    writeIdCheck(cache);
    return result;
  }

  async function chartTop(limit) {
    const url = CHART + '/' + countryCode() + '/podcasts/top/' + Math.max(1, Math.min(100, Number(limit) || 30)) + '/podcasts.json';
    // 榜单偶尔很慢，9 秒拿不到就交给搜索兜底，别让发现页干等 15 秒
    const body = await requestJson(url, 'Apple 榜单接口', 9000);
    const feed = (body && body.feed) || {};
    const results = Array.isArray(feed.results) ? feed.results : [];
    if (!results.length) {
      throw new Error('榜单返回 0 条（' + countryCode() + ' 区可能没有公开榜单）');
    }
    return { title: stripHtml(feed.title) || '热门节目', results: results };
  }

  // -------------------------------------------------------------------------
  // RSS / Atom feed 解析
  // -------------------------------------------------------------------------

  function tagText(block, tag) {
    const re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i');
    const match = re.exec(block || '');
    return match ? str(decodeEntities(match[1])) : '';
  }

  function attrValue(tagTextRaw, name) {
    const re = new RegExp('\\b' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i');
    const match = re.exec(tagTextRaw || '');
    if (!match) return '';
    return decodeEntities(match[2] != null ? match[2] : match[3] || '');
  }

  function firstTag(block, tag) {
    const re = new RegExp('<' + tag + '\\b[^>]*>', 'i');
    const match = re.exec(block || '');
    return match ? match[0] : '';
  }

  // 找 enclosure：RSS 是 <enclosure url=...>，Atom 是 <link rel="enclosure" href=...>
  function enclosureOf(block) {
    const direct = firstTag(block, 'enclosure');
    if (direct) {
      const url = fixUrl(attrValue(direct, 'url'));
      if (url) return { url: url, type: attrValue(direct, 'type'), length: Number(attrValue(direct, 'length')) || 0 };
    }
    const links = String(block || '').match(/<link\b[^>]*>/gi) || [];
    for (let i = 0; i < links.length; i++) {
      const rel = attrValue(links[i], 'rel').toLowerCase();
      if (rel === 'enclosure') {
        const url = fixUrl(attrValue(links[i], 'href'));
        if (url) return { url: url, type: attrValue(links[i], 'type'), length: 0 };
      }
    }
    return null;
  }

  function parseFeed(xml, meta) {
    const text = String(xml || '');
    if (!/<(rss|feed|channel)\b/i.test(text)) {
      throw new Error('feed 不是有效的 RSS/Atom 文档（可能被网关替换成网页）：' + (text || '空响应').slice(0, 160));
    }
    const channelHead = text.split(/<item\b|<entry\b/i)[0] || text;
    const imageTag = firstTag(channelHead, 'itunes:image');
    const channelImage =
      fixUrl(attrValue(imageTag, 'href')) ||
      fixUrl(tagText((text.match(/<image\b[\s\S]*?<\/image>/i) || [''])[0], 'url'));
    const feedTitle = stripHtml(tagText(channelHead, 'title')) || meta.title;
    const feedAuthor = stripHtml(tagText(channelHead, 'itunes:author')) || stripHtml(tagText(channelHead, 'author')) || meta.author;
    const feedDescription = stripHtml(
      tagText(channelHead, 'description') || tagText(channelHead, 'itunes:summary') || tagText(channelHead, 'summary')
    );

    const blocks = text.match(/<item\b[\s\S]*?<\/item>/gi) || text.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
    const episodes = [];
    const seen = Object.create(null);
    blocks.forEach(function (block, index) {
      const enclosure = enclosureOf(block);
      const title =
        stripHtml(tagText(block, 'title')) ||
        stripHtml(tagText(block, 'itunes:title')) ||
        '第 ' + (index + 1) + ' 集';
      const guid = str(tagText(block, 'guid') || tagText(block, 'id'));
      const key = guid || title + '|' + (enclosure ? enclosure.url : String(index));
      if (seen[key]) return;
      seen[key] = 1;
      const pubRaw =
        tagText(block, 'pubDate') || tagText(block, 'published') || tagText(block, 'updated');
      const durationMs = parseDurationMs(
        tagText(block, 'itunes:duration') || tagText(block, 'duration')
      );
      episodes.push({
        id: guid || 'ep' + (index + 1),
        title: title,
        description: stripHtml(
          tagText(block, 'description') || tagText(block, 'itunes:summary') || tagText(block, 'summary')
        ),
        audioUrl: enclosure ? enclosure.url : '',
        mimeType: enclosure && enclosure.type ? enclosure.type : '',
        sizeBytes: enclosure ? enclosure.length : 0,
        durationMs: durationMs,
        pubDate: formatDate(pubRaw),
        publishedAtMs: (function () {
          const time = new Date(pubRaw).getTime();
          return isNaN(time) ? 0 : time;
        })(),
        episodeNumber: Number(tagText(block, 'itunes:episode')) || 0,
        season: Number(tagText(block, 'itunes:season')) || 0,
        explicit: /<itunes:explicit>\s*(true|yes)\s*<\/itunes:explicit>/i.test(block)
      });
    });

    return {
      meta: {
        podcastId: meta.podcastId,
        title: feedTitle,
        author: feedAuthor,
        cover: meta.cover || channelImage,
        description: feedDescription || meta.description,
        genre: meta.genre,
        trackCount: episodes.length
      },
      episodes: episodes
    };
  }

  function looksLikeHtml(text) {
    const head = String(text || '').slice(0, 800).toLowerCase();
    return head.indexOf('<!doctype html') >= 0 || head.indexOf('<html') >= 0;
  }

  async function loadFeedXml(meta) {
    if (!meta.feedUrl) throw new Error('没有 feedUrl');
    const xml = await requestText(
      meta.feedUrl,
      'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
    );
    if (looksLikeHtml(xml)) {
      const error = new Error(
        'feed 地址返回的是网页不是 RSS/Atom：' + meta.feedUrl + '（开头是 ' + xml.slice(0, 60).replace(/\s+/g, ' ') + '…）'
      );
      error.feedHtml = true;
      error.url = meta.feedUrl;
      throw error;
    }
    return xml;
  }

  // Apple 自己的单集接口：episodeUrl 是作者分发的公开直链，feed 被 CDN 拦时用这条
  async function fetchItunesEpisodes(meta) {
    const body = await requestJson(
      LOOKUP + '?' + apiQuery({ id: meta.podcastId, entity: 'podcastEpisode', limit: 200, country: meta.region || countryCode() }),
      'iTunes 单集接口'
    );
    const rows = (Array.isArray(body.results) ? body.results : []).filter(function (row) {
      return row && (row.kind === 'podcast-episode' || row.wrapperType === 'podcastEpisode' || row.episodeUrl || row.previewUrl);
    });
    return rows
      .map(function (row, index) {
        return {
          id: str(row.trackId) || 'it' + (index + 1),
          title: stripHtml(row.trackName || row.trackCensoredName) || '第 ' + (index + 1) + ' 集',
          description: stripHtml(row.description || ''),
          audioUrl: fixUrl(row.episodeUrl || row.previewUrl),
          mimeType: /m4a|mp4/i.test(str(row.episodeFileExtension)) ? 'audio/x-m4a' : 'audio/mpeg',
          sizeBytes: 0,
          durationMs: Number(row.trackTimeMillis) || 0,
          pubDate: formatDate(row.releaseDate),
          publishedAtMs: new Date(row.releaseDate || 0).getTime() || 0,
          episodeNumber: index + 1,
          season: 0,
          explicit: false
        };
      })
      .filter(function (episode) {
        return Boolean(episode.audioUrl);
      });
  }

  async function fetchFeed(meta, force) {
    const id = meta.podcastId;
    const cached = feedCache[id];
    if (!force && cached && Date.now() - cached.fetchedAt < FEED_TTL_MS) return cached;

    const steps = [];
    let parsed = null;

    // 1) 作者自己的 feed
    try {
      const xml = await loadFeedXml(meta);
      parsed = parseFeed(xml, meta);
      if (!parsed.episodes.length) throw new Error('feed 里没有任何单集（可能整档设为订阅专享）');
      steps.push('feed 正常：' + parsed.episodes.length + ' 集');
    } catch (error) {
      steps.push('feed 异常：' + errorText(error));
      parsed = null;
    }

    // 2) 同名再搜，换一个 feedUrl
    if (!parsed || !parsed.episodes.length) {
      let candidates = [];
      try {
        candidates = await findAlternateFeeds(meta, steps);
      } catch (error) {
        steps.push('改搜失败：' + errorText(error));
      }
      for (let i = 0; i < candidates.length && (!parsed || !parsed.episodes.length); i++) {
        try {
          const xml = await loadFeedXml({ podcastId: meta.podcastId, feedUrl: candidates[i] });
          const alt = parseFeed(xml, meta);
          if (alt.episodes.length) {
            parsed = alt;
            steps.push('改用候选 feed：' + candidates[i] + '（' + alt.episodes.length + ' 集）');
          }
        } catch (error) {
          steps.push('候选 feed 也不行：' + errorText(error));
        }
      }
    }

    // 3) Apple 单集接口
    let source = 'feed';
    if (!parsed || !parsed.episodes.length) {
      try {
        const episodes = await fetchItunesEpisodes(meta);
        if (episodes.length) {
          source = 'itunes';
          parsed = {
            meta: {
              podcastId: meta.podcastId,
              title: meta.title,
              author: meta.author,
              cover: meta.cover,
              description: meta.description,
              genre: meta.genre,
              trackCount: episodes.length
            },
            episodes: episodes
          };
          steps.push('改用 Apple 单集接口：' + episodes.length + ' 集带直链');
        } else {
          steps.push('Apple 单集接口：0 集（可能全部订阅专享或已清空）');
        }
      } catch (error) {
        steps.push('Apple 单集接口：' + errorText(error));
      }
    }

    if (!parsed || !parsed.episodes.length) {
      const error = new Error('这档节目取不到可播内容。' + steps.join('；'));
      error.steps = steps;
      throw error;
    }

    const entry = {
      meta: Object.assign({}, meta, {
        title: parsed.meta.title || meta.title,
        author: parsed.meta.author || meta.author,
        cover: meta.cover || parsed.meta.cover,
        description: meta.description || parsed.meta.description,
        feedUrl: meta.feedUrl,
        trackCount: parsed.episodes.length
      }),
      episodes: parsed.episodes,
      source: source,
      steps: steps,
      fetchedAt: Date.now()
    };
    feedCache[id] = entry;
    return entry;
  }
  // 数据映射
  // -------------------------------------------------------------------------

  function mapPodcast(row) {
    const item = row || {};
    const podcastId = str(item.collectionId || item.id || item.trackId);
    if (!podcastId || !/^\d+$/.test(podcastId)) return null;
    const title = stripHtml(item.collectionName || item.trackName || item.name) || '未命名播客';
    const author = stripHtml(item.artistName || item.author) || '未知主播';
    const cover = fixUrl(item.artworkUrl600 || item.artworkUrl100 || item.artworkUrl60 || item.artworkUrl);
    const trackCount = Number(item.trackCount) || 0;
    const genre = stripHtml(item.primaryGenreName || (item.genres && item.genres[0] && item.genres[0].name) || '');
    const badges = [];
    if (trackCount) badges.push({ text: trackCount + ' 集' });
    if (genre) badges.push({ text: genre });
    return {
      id: SOURCE + ':podcast:' + podcastId,
      playlistId: SOURCE + ':podcast:' + podcastId,
      sourceId: SOURCE,
      remoteSource: SOURCE,
      remotePlaylistId: podcastId,
      albumId: podcastId,
      podcastId: podcastId,
      title: title,
      name: title,
      artist: author,
      creatorName: author,
      author: author,
      cover: cover || null,
      coverUrl: cover || null,
      trackCount: trackCount,
      songCount: null,
      description: stripHtml(item.description || ''),
      feedUrl: fixUrl(item.feedUrl),
      categoryTitle: genre,
      updateDate: formatDate(item.releaseDate),
      badges: badges,
      actionId: 'apOpenPodcast',
      actionPayload: { podcastId: podcastId, title: title, cover: cover || null },
      tracks: []
    };
  }

  function mapEpisode(episode, meta, index) {
    const audioUrl = fixUrl(episode.audioUrl);
    const episodeId = str(episode.id) || 'ep' + (index + 1);
    const mime = str(episode.mimeType) || (/\.m4a(\?|$)/i.test(audioUrl) ? 'audio/x-m4a' : 'audio/mpeg');
    const title = stripHtml(episode.title) || '第 ' + (index + 1) + ' 集';
    return {
      id: SOURCE + ':' + encodeURIComponent(meta.podcastId + ':' + episodeId),
      sourceId: SOURCE,
      title: title,
      artist: meta.author || '未知主播',
      album: meta.title || '',
      durationMs: episode.durationMs || undefined,
      coverUrl: meta.cover || null,
      quality: 'standard',
      pluginExtra: {
        podcastId: meta.podcastId,
        episodeId: episodeId,
        episodeNumber: episode.episodeNumber || index + 1,
        season: episode.season || 0,
        pubDate: episode.pubDate || '',
        audioUrl: audioUrl,
        mimeType: mime,
        sizeBytes: episode.sizeBytes || 0,
        description: episode.description || '',
        // 没有 enclosure 就是订阅专享 / 加密 / 未公开，标成不可播
        playState: audioUrl ? 'free' : 'locked'
      }
    };
  }

  function trackCard(track, index) {
    const extra = track.pluginExtra || {};
    const meta = [];
    if (track.durationMs) meta.push(formatDuration(track.durationMs));
    if (extra.pubDate) meta.push(extra.pubDate);
    const badge = extra.playState === 'locked' ? '不可播' : '公开音频';
    return {
      id: 'ap_track_item_' + index,
      title: track.title,
      subtitle: meta.join(' · ') || track.album,
      coverUrl: track.coverUrl || undefined,
      actionId: 'apPlayAt',
      payload: { index: index, track: track },
      track: track,
      presentation: { coverShape: 'square', badges: [{ text: badge }] }
    };
  }

  function cardBadges(podcast) {
    const badges = (podcast.badges || []).slice();
    if (podcast.podcastId && isFav(podcast.podcastId)) badges.push({ text: '已收藏' });
    return badges.length ? badges : undefined;
  }

  function podcastCard(podcast, suffix) {
    return {
      id: 'ap_podcast_item_' + podcast.podcastId + '_' + str(suffix),
      title: podcast.title,
      subtitle: [podcast.author, podcast.categoryTitle].filter(Boolean).join(' · '),
      coverUrl: podcast.cover || undefined,
      actionId: 'apOpenPodcast',
      payload: { podcastId: podcast.podcastId, title: podcast.title, cover: podcast.cover, region: podcast.region || '' },
      presentation: { coverShape: 'square', badges: cardBadges(podcast) }
    };
  }

  function emptyBlock(title, subtitle) {
    return {
      id: 'ap_empty',
      type: 'empty_state',
      title: title || '暂时没有内容',
      subtitle: subtitle || ''
    };
  }

  function shortPodcastError(error, meta) {
    const text = errorText(error);
    if (/未收录或已下架|resultCount=0/.test(text)) return '这档节目在当前区域没有上架，可能已下架。';
    if (meta && !meta.feedUrl) return '这档节目没有公开的音频源。';
    if (/没有任何单集|订阅专享/.test(text)) return '这档节目暂时没有公开可播的单集。';
    return '暂时取不到可播内容，稍后再试。';
  }

  function errorText(error) {
    return String((error && error.message) || error || '未知错误');
  }

  // -------------------------------------------------------------------------
  // 本机收听记录
  // -------------------------------------------------------------------------

  function readHistory() {
    try {
      const list = apKvMemo[HISTORY_KEY] ? JSON.parse(apKvMemo[HISTORY_KEY]) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function recordHistory(track) {
    const extra = (track && track.pluginExtra) || {};
    if (!track || !extra.episodeId) return;
    try {
      const list = readHistory().filter(function (item) {
        return !(String(item.podcastId) === String(extra.podcastId) && String(item.episodeId) === String(extra.episodeId));
      });
      list.unshift({
        podcastId: String(extra.podcastId),
        episodeId: String(extra.episodeId),
        title: track.title,
        artist: track.artist,
        album: track.album,
        coverUrl: track.coverUrl,
        durationMs: track.durationMs,
        audioUrl: String(extra.audioUrl || ''),
        mimeType: String(extra.mimeType || ''),
        playedAt: Date.now()
      });
      apKvMemo[HISTORY_KEY] = JSON.stringify(list.slice(0, 100));
      host.storage.kvSet(HISTORY_KEY, JSON.stringify(list.slice(0, 100)));
    } catch (_) {}
  }

  // -------------------------------------------------------------------------
  // 本机收藏
  // -------------------------------------------------------------------------

  function readFavs() {
    try {
      const list = apKvMemo[FAV_KEY] ? JSON.parse(apKvMemo[FAV_KEY]) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function isFav(podcastId) {
    const id = str(podcastId);
    if (!id) return false;
    return readFavs().some(function (item) {
      return String(item.podcastId) === id;
    });
  }

  function toggleFav(input) {
    const data = input || {};
    const id = str(data.podcastId);
    if (!/^\d+$/.test(id)) return false;
    let list = readFavs();
    const exists = list.some(function (item) {
      return String(item.podcastId) === id;
    });
    if (data.force === true && exists) return true;
    if (data.force === false && !exists) return false;
    if (exists) {
      list = list.filter(function (item) {
        return String(item.podcastId) !== id;
      });
      apKvMemo[FAV_KEY] = JSON.stringify(list);
      try { host.storage.kvSet(FAV_KEY, JSON.stringify(list)); } catch (_) {}
      return false;
    }
    list.unshift({
      podcastId: id,
      title: str(data.title) || '未命名播客',
      author: str(data.author),
      cover: str(data.cover),
      region: str(data.region),
      trackCount: Number(data.trackCount) || 0,
      at: Date.now()
    });
    apKvMemo[FAV_KEY] = JSON.stringify(list.slice(0, 200));
    try { host.storage.kvSet(FAV_KEY, JSON.stringify(list.slice(0, 200))); } catch (_) {}
    return true;
  }

  function historyTrack(item, index) {
    const audioUrl = fixUrl(item && item.audioUrl);
    return {
      id: SOURCE + ':hist:' + encodeURIComponent(str(item.podcastId) + ':' + str(item.episodeId) + ':' + index),
      sourceId: SOURCE,
      title: str(item.title) || '未命名单集',
      artist: str(item.artist) || str(item.album) || '未知主播',
      album: str(item.album),
      durationMs: Number(item.durationMs) || undefined,
      coverUrl: item.coverUrl || null,
      quality: 'standard',
      pluginExtra: {
        podcastId: str(item.podcastId),
        episodeId: str(item.episodeId),
        audioUrl: audioUrl,
        mimeType: str(item.mimeType) || 'audio/mpeg',
        playState: audioUrl ? 'free' : 'locked',
        pubDate: ''
      }
    };
  }

  function buildHistoryShelf() {
    const list = readHistory();
    // 按专辑收纳：同一条目的多集并成一组，组内按最近收听倒序，组间按各组最近一次收听倒序
    const groups = [];
    const byAlbum = Object.create(null);
    list.forEach(function (item) {
      const key = str(item.podcastId) || 'album:' + str(item.album);
      let group = byAlbum[key];
      if (!group) {
        group = { podcastId: str(item.podcastId), album: '', cover: '', items: [], last: 0 };
        byAlbum[key] = group;
        groups.push(group);
      }
      group.items.push(item);
      group.last = Math.max(group.last, Number(item.playedAt) || 0);
      if (!group.album && item.album) group.album = str(item.album);
      if (!group.cover && item.coverUrl) group.cover = str(item.coverUrl);
    });
    groups.sort(function (a, b) {
      return b.last - a.last;
    });
    groups.forEach(function (group) {
      group.items.sort(function (a, b) {
        return (Number(b.playedAt) || 0) - (Number(a.playedAt) || 0);
      });
    });

    const items = [];
    groups.slice(0, 8).forEach(function (group, gi) {
      const cached = (feedCache[group.podcastId] && feedCache[group.podcastId].meta) || {};
      const albumTitle = group.album || cached.title || '未知专辑';
      const latest = group.items[0] || {};
      items.push({
        id: 'ap_hist_album_' + gi,
        title: albumTitle,
        subtitle: '最近：' + str(latest.title).slice(0, 30) + ' · 共 ' + group.items.length + ' 集',
        coverUrl: group.cover || cached.cover || undefined,
        actionId: 'apOpenPodcast',
        payload: {
          podcastId: group.podcastId,
          title: albumTitle,
          cover: group.cover || cached.cover || '',
          region: cached.region || ''
        },
        presentation: { coverShape: 'square', badges: [{ text: '最近收听' }] }
      });
      group.items.slice(0, 3).forEach(function (item, ii) {
        const broken = Boolean(item.broken) || !item.audioUrl;
        const track = historyTrack(item, ii);
        const duration = Number(item.durationMs)
          ? Math.max(1, Math.round(Number(item.durationMs) / 60000)) + ' 分钟'
          : '';
        items.push({
          id: 'ap_hist_ep_' + gi + '_' + ii,
          title: str(item.title),
          subtitle: [duration, broken ? '直链已失效' : '接着听'].filter(Boolean).join(' · '),
          coverUrl: item.coverUrl || group.cover || undefined,
          actionId: broken ? 'apHistoryBroken' : 'apPlayHistory',
          payload: { podcastId: str(item.podcastId), episodeId: str(item.episodeId) },
          track: track,
          presentation: { coverShape: 'square', badges: broken ? [{ text: '失效' }] : undefined }
        });
      });
    });

    return {
      id: 'ap.home.history',
      type: 'media_list',
      title: '历史收听',
      subtitle: groups.length
        ? groups.length + ' 张专辑，共 ' + list.length + ' 集，点专辑进专辑页、点集数接着听'
        : '还没听过：随便播一集，就会出现在这里（本机保存）',
      items: items
    };
  }

  async function buildFavShelf() {
    const favs = readFavs().slice(0, 12);
    let map = null;
    if (favs.length) {
      try {
        map = await resolvePodcastRegions(favs.map(function (fav) { return fav.podcastId; }));
      } catch (error) {
        log('warn', '收藏核验失败，按原样显示：' + errorText(error));
      }
    }
    return {
      id: 'ap.home.favs',
      type: 'horizontal_shelf',
      title: '我的收藏',
      subtitle: favs.length
        ? '收藏了 ' + favs.length + ' 张专辑（只存本机）'
        : '还没有收藏：在专辑页点「收藏这张专辑」后会出现在这里（本机保存）',
      items: favs.map(function (fav, index) {
        const hit = map && map[fav.podcastId];
        const dead = Boolean(hit && !hit.region);
        const region = (hit && hit.region) || fav.region || '';
        return {
          id: 'ap_fav_card_' + index,
          title: fav.title,
          subtitle: [fav.author, region ? region.toUpperCase() + ' 区' : '', dead ? '暂时不可用' : '']
            .filter(Boolean)
            .join(' · '),
          coverUrl: fav.cover || undefined,
          actionId: dead ? 'apFavUnavailable' : 'apOpenPodcast',
          payload: { podcastId: fav.podcastId, title: fav.title, cover: fav.cover, region: region },
          presentation: { coverShape: 'square', badges: [{ text: dead ? '失效' : '已收藏' }] }
        };
      })
    };
  }

  function favRowBlock(meta, id, total) {
    const fav = isFav(id);
    return {
      id: 'ap_podcast_favrow',
      type: 'media_list',
      title: '收藏',
      items: [
        {
          id: 'ap_fav_row_' + id,
          title: fav ? '已收藏这张专辑（点一下取消）' : '收藏这张专辑',
          subtitle: '收藏后出现在首页「我的收藏」，只存本机',
          coverUrl: (meta && meta.cover) || undefined,
          actionId: 'apToggleFav',
          payload: {
            podcastId: id,
            title: (meta && meta.title) || '',
            author: (meta && meta.author) || '',
            cover: (meta && meta.cover) || '',
            region: (meta && meta.region) || '',
            trackCount: total || (meta && meta.trackCount) || 0
          },
          presentation: { badges: [{ text: fav ? '已收藏' : '未收藏' }] }
        }
      ]
    };
  }

  // -------------------------------------------------------------------------
  // 页面
  // -------------------------------------------------------------------------

  // 发现页要的是 Page 对象；getHomeSections 要的是 blocks 数组，两者别混
  async function buildHomePage() {
    let blocks = [];
    let error = '';
    try {
      blocks = await buildHomeBlocks();
    } catch (e) {
      error = errorText(e);
      log('error', '发现页构建失败：' + error);
    }
    if (!blocks.length) {
      blocks = [emptyBlock('发现页没加载出来', error || '热门榜和搜索入口都没返回数据，点右上角刷新重试')];
    }
    return {
      id: 'ap_home_' + PAGE_REV,
      title: 'Apple Podcasts',
      subtitle: '官方公开源 · 搜索 / 热门榜',
      currentPath: '/',
      headerActions: [{ id: 'apSelfCheck', label: '接口自检', iconName: 'info' }],
      blocks: blocks
    };
  }

  const DISCOVER_KEY = 'applepodcast.discover.v1';
  const DISCOVER_TTL_MS = 30 * 60 * 1000;

  // 发现页板块定义：id、标题、匹配的 shelf 标题、内容类型
  // match 用正则；exact 为 true 时要求标题完全相同（避免「精选」吃掉「精彩单集」）
  const DISCOVER_SECTIONS = [
    { id: 'ap.home.chart', title: '热门节目排行', match: /热门节目排行/, kind: 'podcast' },
    { id: 'ap.home.newshows', title: '新节目', match: /^新节目$/, kind: 'podcast', layer: 'editorial' },
    { id: 'ap.home.episodes', title: '热门单集', match: /^热门单集$/, kind: 'episode' },
    { id: 'ap.home.subs', title: '热门订阅节目', match: /热门订阅节目/, kind: 'podcast' },
    { id: 'ap.home.cat_arts', title: '艺术类热门', match: /热门艺术类节目/, kind: 'podcast' },
    { id: 'ap.home.cat_biz', title: '商务类热门', match: /热门商务类节目/, kind: 'podcast' },
    { id: 'ap.home.cat_comedy', title: '喜剧类热门', match: /热门喜剧类节目/, kind: 'podcast' },
    { id: 'ap.home.cat_society', title: '社会与文化类热门', match: /热门社会与文化类节目/, kind: 'podcast' },
    { id: 'ap.home.editors', title: '2026 年度精选节目', match: /年度精选节目/, kind: 'podcast', layer: 'editorial' },
    { id: 'ap.home.theme_energy', title: '分主题精选 · 身心充好电', match: /^身心充好电$/, kind: 'podcast', layer: 'editorial' },
    { id: 'ap.home.theme_mind', title: '分主题精选 · 思维实验室', match: /^思维实验室$/, kind: 'podcast', layer: 'editorial' },
    { id: 'ap.home.theme_picks', title: '分主题精选 · 精选', match: /^精选$/, kind: 'podcast', layer: 'editorial' }
  ];

  function artUrl(art, size) {
    const template = str(art && art.template);
    if (!template) return '';
    const px = Number(size) || 600;
    return fixUrl(template.replace(/\{w\}x\{h\}[a-zA-Z]*\.\{f\}/, px + 'x' + px + 'bb.jpg'));
  }

  function shelfPodcasts(items) {
    const out = [];
    (Array.isArray(items) ? items : []).forEach(function (item) {
      const kind = str(item && item.$kind);
      if (kind !== 'LegacyLockup' && kind !== 'ShowHero') return;
      const podcastId = str(item.adamId);
      if (!/^\d+$/.test(podcastId)) return;
      const title = stripHtml(item.titleAccessibilityLabel || item.title || item.showTitle);
      if (!title) return;
      const genre = stripHtml((item.genreNames && item.genreNames[0]) || item.genreName || '');
      out.push({
        podcastId: podcastId,
        title: title,
        artist: genre,
        cover: artUrl(item.icon || item.artwork),
        trackCount: Number(item.clickAction && item.clickAction.destination && item.clickAction.destination.hints && item.clickAction.destination.hints.trackCount) || 0
      });
    });
    return out;
  }

  function shelfEpisodes(items) {
    const out = [];
    (Array.isArray(items) ? items : []).forEach(function (item) {
      if (!item || str(item.$kind) !== 'LegacyEpisodeLockup') return;
      const enclosure = (item.mediaEnclosures || [])[0] || {};
      const audioUrl = fixUrl(enclosure.streamUrl || item.streamUrl);
      out.push({
        episodeId: str(item.adamId || item.id),
        podcastId: str(item.showAdamId),
        title: stripHtml(item.title) || '未命名单集',
        show: stripHtml(item.showTitle),
        cover: artUrl(item.icon || item.episodeArtwork || item.artwork),
        durationMs: (Number(item.duration || enclosure.duration) || 0) * 1000,
        pubDate: formatDate(item.releaseDate),
        audioUrl: audioUrl,
        mimeType: /\.(mp4|m4a)(\?|$)/i.test(audioUrl) ? 'audio/x-m4a' : 'audio/mpeg'
      });
    });
    return out;
  }

  function parseDiscoverHtml(html) {
    const match = /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/.exec(String(html || ''));
    if (!match) throw new Error('页面里没有 serialized-server-data（Apple 改版或返回了非中文区页面）');
    let root;
    try {
      root = JSON.parse(match[1]);
    } catch (e) {
      throw new Error('页面数据不是合法 JSON：' + String((e && e.message) || e));
    }
    const page = ((root && root.data) || [])[0] || {};
    const shelves = (page.data && page.data.shelves) || [];
    if (!shelves.length) throw new Error('页面数据里没有任何 shelf（shelves=0）');
    return shelves;
  }

  function readDiscoverCache() {
    try {
      const parsed = apKvMemo[DISCOVER_KEY] ? JSON.parse(apKvMemo[DISCOVER_KEY]) : null;
      if (!parsed || !Array.isArray(parsed.shelves)) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writeDiscoverCache(shelves) {
    try {
      apKvMemo[DISCOVER_KEY] = JSON.stringify({ at: Date.now(), shelves: shelves });
      host.storage.kvSet(DISCOVER_KEY, JSON.stringify({ at: Date.now(), shelves: shelves }));
    } catch (_) {}
  }

  async function loadDiscoverShelves(force) {
    const cached = readDiscoverCache();
    if (!force && cached && Date.now() - cached.at < DISCOVER_TTL_MS) return cached.shelves;
    let error = '';
    try {
      // /cn/new 是 Apple 自己的官方发现页；板块数据在 serialized-server-data 里
      const html = await requestText(
        'https://podcasts.apple.com/' + countryCode() + '/new',
        'text/html,application/xhtml+xml',
        15000
      );
      const shelves = parseDiscoverHtml(html);
      writeDiscoverCache(shelves);
      return shelves;
    } catch (e) {
      error = errorText(e);
      log('warn', '发现页数据拉取失败：' + error);
    }
    // 拉不到就用旧缓存，别让整页塌掉
    if (cached && cached.shelves.length) return cached.shelves;
    const failed = new Error(error || 'Apple 发现页没有返回可解析的数据');
    failed.discoverFailed = true;
    throw failed;
  }

  function pickShelf(shelves, def) {
    for (let i = 0; i < shelves.length; i++) {
      const title = str(shelves[i] && shelves[i].title);
      if (!title) continue;
      def.match.lastIndex = 0;
      if (def.match.test(title)) return shelves[i];
    }
    return null;
  }

  function podcastShelfBlock(def, rows) {
    return {
      id: def.id,
      type: 'horizontal_shelf',
      title: def.title,
      items: rows.map(function (row, index) {
        return {
          id: 'ap_disc_' + def.id.replace(/[^a-z0-9]/gi, '') + '_' + index,
          title: row.title,
          subtitle: [row.artist, row.trackCount ? row.trackCount + ' 集' : ''].filter(Boolean).join(' · '),
          coverUrl: row.cover || undefined,
          actionId: 'apOpenPodcast',
          payload: { podcastId: row.podcastId, title: row.title, cover: row.cover, region: row.region || '' },
          presentation: {
            coverShape: 'square',
            badges: (row.artist ? [{ text: row.artist }] : []).concat(isFav(row.podcastId) ? [{ text: '已收藏' }] : [])
          }
        };
      })
    };
  }

  function episodeShelfBlock(def, rows) {
    return {
      id: def.id,
      type: 'horizontal_shelf',
      title: def.title,
      items: rows.map(function (row, index) {
        const track = mapDiscoverEpisode(row, index);
        return {
          id: 'ap_disc_ep_' + index,
          title: row.title,
          subtitle: [row.show, formatDuration(row.durationMs)].filter(Boolean).join(' · '),
          coverUrl: row.cover || undefined,
          actionId: row.audioUrl ? 'apPlayAt' : 'apLockedEpisode',
          payload: { index: 0, track: track },
          track: track,
          presentation: { coverShape: 'square', badges: [{ text: row.audioUrl ? '公开音频' : '不可播' }] }
        };
      })
    };
  }

  function mapDiscoverEpisode(row, index) {
    const audioUrl = fixUrl(row.audioUrl);
    return {
      id: SOURCE + ':disc:' + encodeURIComponent(str(row.podcastId) + ':' + str(row.episodeId) + ':' + index),
      sourceId: SOURCE,
      title: row.title,
      artist: row.show || '未知主播',
      album: row.show || '',
      durationMs: row.durationMs || undefined,
      coverUrl: row.cover || null,
      quality: 'standard',
      pluginExtra: {
        podcastId: str(row.podcastId),
        episodeId: str(row.episodeId),
        pubDate: row.pubDate || '',
        audioUrl: audioUrl,
        mimeType: str(row.mimeType) || 'audio/mpeg',
        playState: audioUrl ? 'free' : 'locked'
      }
    };
  }

  // 空板块：宿主按 homeSections 等块（缺块会停在骨架屏），所以回同 id 的空架，但不给任何文字
  function sectionFallbackBlock(def) {
    return {
      id: def.id,
      type: 'horizontal_shelf',
      items: []
    };
  }

  async function buildHomeBlocks() {
    viewState = { mode: 'home', keyword: '', page: 1, podcastId: '', title: '' };
    currentTracks = [];
    currentAlbums = [];
    const country = countryCode().toUpperCase();

    const blocks = [
      {
        id: 'ap.home.search',
        type: 'prompt_input',
        title: '搜 Apple Podcasts：节目名、主播或关键词',
        placeholder: '例如：三体、商业、新闻',
        submitActionId: 'apSearchSubmit',
        submitLabel: '搜索'
      },
      {
        id: 'ap.home.shortcuts',
        type: 'chips_bar',
        title: '快捷入口',
        chips: [
          { id: 'ap_sc_chart', label: '热门榜', selected: false, actionId: 'apOpenChart', payload: {} },
          { id: 'ap_sc_history', label: '最近收听', selected: false, actionId: 'apOpenHistory', payload: {} },
          { id: 'ap_sc_favs', label: '我的收藏', selected: false, actionId: 'apOpenFavs', payload: {} },
          { id: 'ap_sc_selfcheck', label: '接口自检', selected: false, actionId: 'apSelfCheck', payload: {} }
        ]
      },
      {
        id: 'ap.home.hot',
        type: 'chips_bar',
        title: '热门关键词',
        chips: HOT_WORDS.slice(0, 8).map(function (word, index) {
          return { id: 'ap_hot_' + index, label: word, selected: false, actionId: 'apSearchSubmit', payload: { query: word } };
        })
      }
    ];

    // 本机数据先出：有内容才出块，空的时候整块不出现（说明放在各自页面的空状态里）
    const historyShelf = buildHistoryShelf();
    if (historyShelf.items.length) blocks.push(historyShelf);
    const favShelf = await buildFavShelf();
    if (favShelf.items.length) blocks.push(favShelf);

    let shelves = null;
    let pageError = '';
    try {
      shelves = await loadDiscoverShelves();
    } catch (error) {
      pageError = errorText(error);
      log('warn', '发现页板块整体不可用：' + pageError);
    }

    const produced = Object.create(null);

    // 整页取不到时：先用官方榜单接口兜热门，再用 iTunes 搜索按分类兜几块，搜索接口比页面稳
    if (pageError) {
      const fallbacks = [
        { id: 'ap.home.chart', title: '热门节目排行', term: '播客', fromChart: true },
        { id: 'ap.home.cat_arts', title: '艺术类热门', term: '艺术' },
        { id: 'ap.home.cat_biz', title: '商务类热门', term: '商业' },
        { id: 'ap.home.cat_comedy', title: '喜剧类热门', term: '喜剧' },
        { id: 'ap.home.cat_society', title: '社会与文化类热门', term: '文化' }
      ];
      for (let i = 0; i < fallbacks.length; i++) {
        const fb = fallbacks[i];
        try {
          let albums = [];
          if (fb.fromChart) {
            try {
              const chart = await chartTop(30);
              albums = chart.results.map(mapPodcast).filter(Boolean);
            } catch (error) {
              log('warn', '榜单接口兜底失败：' + errorText(error));
            }
          }
          if (!albums.length) {
            const result = await searchApi(fb.term, 'podcast', 12);
            albums = result.results.map(mapPodcast).filter(Boolean);
          }
          if (!albums.length) continue;
          blocks.push(
            podcastShelfBlock(
              { id: fb.id, title: fb.title + '（搜索推荐）' },
              albums.slice(0, 12).map(function (album) {
                return { podcastId: album.podcastId, title: album.title, artist: album.categoryTitle, cover: album.cover, trackCount: album.trackCount };
              })
            )
          );
          produced[fb.id] = 1;
        } catch (error) {
          log('warn', '板块 ' + fb.id + ' 兜底失败：' + errorText(error));
        }
      }
      blocks.push(emptyBlock('发现页暂时没更新', '先用下面的搜索推荐，搜索和榜单入口照常可用。'));
    }

    // 板块里的 id 先批量核验：Apple 页面里会残留查不到的 id，别让用户点进去才发现
    let validateMap = null;
    if (shelves && shelves.length) {
      const ids = [];
      shelves.forEach(function (shelf) {
        (shelf.items || []).forEach(function (item) {
          const kind = str(item && item.$kind);
          if (kind !== 'LegacyLockup' && kind !== 'ShowHero') return;
          const id = str(item.adamId);
          if (/^\d+$/.test(id) && ids.indexOf(id) < 0) ids.push(id);
        });
      });
      if (ids.length) {
        try {
          validateMap = await resolvePodcastRegions(ids);
        } catch (error) {
          log('warn', '板块 id 核验失败，按原样展示：' + errorText(error));
        }
      }
    }

    // 每个板块单独 try：一个板块解析失败只影响它自己
    DISCOVER_SECTIONS.forEach(function (def) {
      if (produced[def.id]) return;
      try {
        const shelf = shelves ? pickShelf(shelves, def) : null;
        if (!shelf) {
          blocks.push(sectionFallbackBlock(def, pageError || 'Apple 这次没有返回这个板块'));
          return;
        }
        let rows = def.kind === 'episode' ? shelfEpisodes(shelf.items) : shelfPodcasts(shelf.items);
        let dropped = 0;
        if (def.kind !== 'episode' && validateMap) {
          rows.forEach(function (row) {
            const hit = validateMap[row.podcastId];
            if (hit && hit.region) row.region = hit.region;
          });
          const before = rows.length;
          rows = rows.filter(function (row) {
            return Boolean(row.region);
          });
          dropped = before - rows.length;
        }
        if (!rows.length) {
          // 没有可展示的卡片就整块不出现：不返回空架，避免宿主渲染「暂无内容」
          return;
        }
        blocks.push(def.kind === 'episode' ? episodeShelfBlock(def, rows) : podcastShelfBlock(def, rows));
        produced[def.id] = 1;
      } catch (error) {
        log('warn', '板块 ' + def.id + ' 解析失败：' + errorText(error));
      }
    });

    return blocks;
  }

  async function buildFavsPage() {
    const favs = readFavs();
    return {
      id: 'ap_favs',
      title: '我的收藏',
      subtitle: favs.length ? favs.length + ' 张专辑（只存本机）' : '还没有收藏',
      currentPath: '/favs',
      headerActions: [{ id: 'apGoBack', label: '返回', iconName: 'arrow_left' }],
      blocks: [
        {
          id: 'ap_favs_list',
          type: 'media_list',
          title: '已收藏的专辑',
          subtitle: favs.length ? '点任意一行取消收藏' : '在专辑页点「收藏这张专辑」，这里就会出现',
          items: favs.map(function (fav, index) {
            return {
              id: 'ap_favs_row_' + index,
              title: fav.title,
              subtitle: [fav.author, fav.region ? fav.region.toUpperCase() + ' 区' : '', '点一下取消收藏']
                .filter(Boolean)
                .join(' · '),
              coverUrl: fav.cover || undefined,
              actionId: 'apToggleFav',
              payload: {
                podcastId: fav.podcastId,
                title: fav.title,
                author: fav.author,
                cover: fav.cover,
                region: fav.region
              },
              presentation: { badges: [{ text: '取消收藏' }] }
            };
          })
        }
      ]
    };
  }

  async function buildChartPage() {
    viewState = { mode: 'chart', keyword: '', page: 1, podcastId: '', title: '热门榜' };
    let chart = null;
    let error = '';
    try {
      chart = await chartTop(50);
    } catch (e) {
      error = errorText(e);
    }
    const albums = chart ? chart.results.map(mapPodcast).filter(Boolean) : [];
    currentAlbums = albums;
    const blocks = [];
    if (albums.length) {
      // 每 12 个一块，和宿主网格习惯一致
      for (let offset = 0; offset < albums.length; offset += 12) {
        const part = albums.slice(offset, offset + 12);
        blocks.push({
          id: 'ap_chart_grid' + (offset ? '_' + (offset / 12 + 1) : ''),
          type: 'dial_grid',
          columns: 2,
          title: offset === 0 ? 'Apple Podcasts · ' + countryCode().toUpperCase() + ' 热门节目' : undefined,
          items: part.map(function (album, index) {
            return podcastCard(album, 'c' + (offset + index));
          })
        });
      }
    } else {
      blocks.push(emptyBlock('热门榜没取到', error || '榜单接口没有返回数据'));
    }
    return {
      id: 'ap_chart_' + PAGE_REV,
      title: '热门榜',
      subtitle: 'Apple 官方公开榜单 · ' + albums.length + ' 档',
      currentPath: '/chart',
      headerActions: [{ id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: blocks
    };
  }

  async function buildPodcastPage(podcastId, page, region) {
    const id = str(podcastId);
    const pageNo = Math.max(1, Number(page) || 1);
    viewState = { mode: 'podcast', keyword: '', page: pageNo, podcastId: id, title: '' };
    let meta = null;
    let feed = null;
    let error = '';
    try {
      meta = await lookupPodcast(id, region);
      feed = await fetchFeed(meta);
    } catch (e) {
      error = errorText(e);
      log('error', '专辑页加载失败 ' + id + '：' + error);
    }

    if (!feed) {
      currentTracks = [];
      return {
        id: 'ap_podcast_' + id + '_' + pageNo + '_' + PAGE_REV,
        title: (meta && meta.title) || 'Apple Podcasts 节目',
        subtitle: '加载失败',
        currentPath: '/podcast/' + id,
        headerActions: [
          { id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' },
          { id: 'apRetryPodcast', label: '重新加载', iconName: 'refresh', payload: { podcastId: id, page: pageNo } }
        ],
        // 空状态必须显示接口原话
        blocks: (meta ? [favRowBlock(meta, id, meta.trackCount || 0)] : []).concat([
          emptyBlock('这档节目暂时不可用', shortPodcastError(error, meta))
        ])
      };
    }

    const info = feed.meta;
    const episodes = feed.episodes;
    const total = episodes.length;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const safePage = Math.min(pageNo, pageCount);
    const start = (safePage - 1) * PAGE_SIZE;
    const slice = episodes.slice(start, start + PAGE_SIZE);
    currentTracks = slice.map(function (episode, index) {
      return mapEpisode(episode, info, start + index);
    });

    const metaLine = [
      info.author,
      info.genre,
      info.region ? info.region.toUpperCase() + ' 区' : '',
      total + ' 集',
      feed.source === 'itunes' ? 'Apple 单集直链（feed 不可用）' : 'feed 直链'
    ].filter(Boolean);

    const blocks = [
      {
        id: 'ap_podcast_hero',
        type: 'hero_banner',
        title: info.title,
        subtitle: metaLine.join(' · '),
        items: [
          {
            id: 'ap_podcast_hero_item',
            type: 'hero_banner',
            title: info.title,
            subtitle: metaLine.join(' · '),
            coverUrl: info.cover || undefined,
            actionId: 'apPlayAt',
            payload: { index: 0, track: currentTracks[0] },
            presentation: { badges: [{ text: '公开 feed' }] }
          }
        ]
      }
    ];

    if (info.description) {
      const intro = info.description.length > 200 ? info.description.slice(0, 200) + '…' : info.description;
      blocks.splice(1, 0, favRowBlock(info, id, total));
    blocks.push({ id: 'ap_podcast_intro', type: 'markdown_card', title: '简介', markdown: intro, bodyMarkdown: intro });
    }

    if (pageCount > 1) {
      const chips = [];
      if (safePage > 1) {
        chips.push({
          id: 'ap_page_prev',
          label: '← 上一页',
          selected: false,
          actionId: 'apPodcastPage',
          payload: { podcastId: id, page: safePage - 1 }
        });
      }
      chips.push({
        id: 'ap_page_cur',
        label: '第 ' + safePage + '/' + pageCount + ' 页',
        selected: true,
        actionId: 'apPodcastPage',
        payload: { podcastId: id, page: safePage }
      });
      if (safePage < pageCount) {
        chips.push({
          id: 'ap_page_next',
          label: '下一页 →',
          selected: false,
          actionId: 'apPodcastPage',
          payload: { podcastId: id, page: safePage + 1 }
        });
      }
      blocks.push({ id: 'ap_podcast_pager', type: 'chips_bar', title: '按总集数翻页（每页 ' + PAGE_SIZE + ' 集，共 ' + total + ' 集）', chips: chips });
    }

    if (feed.source === 'itunes') {
      // 回退成功只留一行状态，不铺原始地址、HTML 片段和逐条明细
      blocks.push({
        id: 'ap_podcast_source',
        type: 'markdown_card',
        title: '提示',
        markdown: '已改用 Apple 单集直链播放。',
        bodyMarkdown: '已改用 Apple 单集直链播放。'
      });
    }

    blocks.push({
      id: 'ap_podcast_tracks',
      type: 'media_list',
      title: '第 ' + (start + 1) + '–' + (start + slice.length) + ' 集（共 ' + total + ' 集）',
      items: currentTracks.map(trackCard)
    });

    return {
      id: 'ap_podcast_' + id + '_' + safePage + '_' + PAGE_REV,
      title: info.title,
      subtitle: metaLine.join(' · ') + (pageCount > 1 ? ' · 第 ' + safePage + ' 段' : ''),
      currentPath: '/podcast/' + id,
      headerActions: [
        { id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' },
        currentTracks.length
          ? {
              id: 'apPlayAt',
              label: '播放本页（' + currentTracks.length + ' 集）',
              iconName: 'play',
              isPrimary: true,
              payload: { index: 0, track: currentTracks[0] }
            }
          : { id: 'apRetryPodcast', label: '重新加载', iconName: 'refresh', payload: { podcastId: id, page: safePage } }
      ],
      blocks: blocks
    };
  }

  async function buildSearchPage(keyword, page) {
    const q = str(keyword);
    const pageNo = Math.max(1, Number(page) || 1);
    viewState = { mode: 'search', keyword: q, page: pageNo, podcastId: '', title: '' };
    if (!q) return buildHomePage();

    // 直接贴节目链接 / Podcasts URL 里带 id 的，直接进专辑
    const idMatch = q.match(/id(\d{5,})/) || q.match(/^(\d{5,})$/);
    if (idMatch) return buildPodcastPage(idMatch[1], 1);

    let podcasts = [];
    let error = '';
    try {
      const result = await searchApi(q, 'podcast', 60);
      podcasts = result.results.map(mapPodcast).filter(Boolean);
    } catch (e) {
      error = errorText(e);
      log('error', '搜索失败：' + error);
    }
    currentAlbums = podcasts;
    currentTracks = [];

    const blocks = [];
    if (podcasts.length) {
      const start = (pageNo - 1) * 24;
      const slice = podcasts.slice(start, start + 24);
      slice.forEach(function (album, index) {
        if (index % 12 === 0) {
          blocks.push({
            id: 'ap_search_grid_' + pageNo + '_' + index,
            type: 'dial_grid',
            columns: 2,
            title: index === 0 ? '节目（' + podcasts.length + '）' : undefined,
            items: []
          });
        }
        blocks[blocks.length - 1].items.push(podcastCard(album, 's' + (start + index)));
      });
    } else {
      // 空状态里给出接口原话
      blocks.push(emptyBlock('没搜到「' + q + '」', error || '换个关键词，或把节目链接 / 数字 ID 直接贴进来'));
    }

    return {
      id: 'ap_search_' + pageNo + '_' + PAGE_REV,
      title: '搜索 · ' + q,
      subtitle: podcasts.length ? '共 ' + podcasts.length + ' 档节目' : error || '没有结果',
      currentPath: '/',
      headerActions: error
        ? [
            { id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' },
            { id: 'apRetrySearch', label: '重新搜索', iconName: 'refresh', payload: { query: q, page: pageNo } }
          ]
        : [{ id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: blocks
    };
  }

  async function buildHistoryPage() {
    viewState = { mode: 'history', keyword: '', page: 1, podcastId: '', title: '最近收听' };
    const history = readHistory();
    const tracks = history.map(function (item, index) {
      const mime = str(item.mimeType) || 'audio/mpeg';
      return {
        id: SOURCE + ':history:' + index,
        sourceId: SOURCE,
        title: item.title,
        artist: item.artist,
        album: item.album,
        durationMs: item.durationMs,
        coverUrl: item.coverUrl,
        quality: 'standard',
        pluginExtra: {
          podcastId: String(item.podcastId),
          episodeId: String(item.episodeId),
          audioUrl: String(item.audioUrl || ''),
          mimeType: mime,
          playState: item.audioUrl ? 'free' : 'locked'
        }
      };
    });
    currentTracks = tracks;
    currentAlbums = [];
    return {
      id: 'ap_history_' + PAGE_REV,
      title: '最近收听',
      subtitle: '本机记录（' + tracks.length + ' 条）· 不同步云端',
      currentPath: '/history',
      headerActions: [{ id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: tracks.length
        ? [{ id: 'ap_history_list', type: 'media_list', title: '按播放时间倒序', items: tracks.map(trackCard) }]
        : [emptyBlock('还没有播放记录', '播过的单集会出现在这里')]
    };
  }

  async function buildSelfCheckPage() {
    const lines = [];
    lines.push('区域：' + countryCode().toUpperCase());
    try {
      const chart = await chartTop(5);
      lines.push('榜单：通过，返回 ' + chart.results.length + ' 条，首条「' + (mapPodcast(chart.results[0]) || {}).title + '」');
    } catch (e) {
      lines.push('榜单：失败 · ' + errorText(e));
    }
    try {
      const result = await searchApi('三体', 'podcast', 5);
      lines.push('搜索：通过，「三体」返回 ' + result.results.length + ' 条');
    } catch (e) {
      lines.push('搜索：失败 · ' + errorText(e));
    }
    try {
      const meta = await lookupPodcast('1848021886');
      lines.push('查询：通过，「' + meta.title + '」feedUrl=' + meta.feedUrl);
      try {
        const feed = await fetchFeed(meta, true);
        const playable = feed.episodes.filter(function (item) {
          return Boolean(item.audioUrl);
        }).length;
        lines.push('feed：共 ' + feed.episodes.length + ' 集，其中 ' + playable + ' 集有公开音频，' + (feed.episodes.length - playable) + ' 集不可播');
        if (feed.episodes[0]) {
          lines.push('第 1 集：' + feed.episodes[0].title.slice(0, 30) + ' · ' + (feed.episodes[0].audioUrl ? '有直链' : '没有直链'));
        }
      } catch (e) {
        lines.push('feed：失败 · ' + errorText(e));
      }
    } catch (e) {
      lines.push('查询：失败 · ' + errorText(e));
    }
    const body = lines.join('\n');
    return {
      id: 'ap_selfcheck_' + PAGE_REV,
      title: '接口自检',
      subtitle: '榜单 · 搜索 · 查询 · feed 四段连通性',
      currentPath: '/selfcheck',
      headerActions: [{ id: 'apGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: [{ id: 'ap_selfcheck_card', type: 'markdown_card', title: '自检结果', markdown: body, bodyMarkdown: body }]
    };
  }

  // -------------------------------------------------------------------------
  // 播放
  // -------------------------------------------------------------------------

  function streamResult(track, extra) {
    const url = String(extra.audioUrl);
    const mime =
      str(extra.mimeType) ||
      (/\.mp4(\?|$)/i.test(url) ? 'audio/mp4' : /\.m4a(\?|$)/i.test(url) ? 'audio/x-m4a' : 'audio/mpeg');
    const isMp4 = /mp4|m4a|x-m4a/i.test(mime);
    return {
      url: url,
      headers: { 'User-Agent': UA },
      quality: 'standard',
      requestedQuality: 'standard',
      mimeType: mime,
      contentType: mime,
      fileExtension: isMp4 ? 'm4a' : 'mp3',
      downloadUrl: url,
      directDownloadUrl: url,
      downloadHeaders: { 'User-Agent': UA },
      cacheKey: 'ap_' + encodeURIComponent(String(extra.podcastId) + ':' + String(extra.episodeId)) + '_standard'
    };
  }

  // -------------------------------------------------------------------------
  // 插件对象
  // -------------------------------------------------------------------------

  const plugin = {
    async onActivate() {
      log('info', 'Apple Podcasts 插件 1.0.0 已加载');
      return { ok: true };
    },

    async onSettingsChanged() {
      Object.keys(feedCache).forEach(function (key) {
        delete feedCache[key];
      });
      Object.keys(podcastCache).forEach(function (key) {
        delete podcastCache[key];
      });
    },

    async testConnection() {
      try {
        const result = await searchApi('三体', 'podcast', 5);
        return { ok: result.results.length > 0, message: 'Apple 搜索接口正常，「三体」返回 ' + result.results.length + ' 条' };
      } catch (error) {
        return { ok: false, message: '连接失败：' + errorText(error) };
      }
    },

    async getHotSearch() {
      return {
        words: HOT_WORDS.map(function (word, index) {
          return { keyword: word, subtitle: null, badge: index < 3 ? '热' : null };
        })
      };
    },

    async getSearchTips(args) {
      const q = str(args && args.query).toLowerCase();
      if (!q) return { tips: [] };
      return {
        tips: HOT_WORDS.filter(function (word) {
          return word.toLowerCase().indexOf(q) !== -1;
        }).slice(0, 8)
      };
    },

    async getHomeSections() {
      // 宿主约定：这个方法返回 blocks 数组
      try {
        return await buildHomeBlocks();
      } catch (error) {
        return [emptyBlock('发现页没加载出来', errorText(error))];
      }
    },

    async getLibraryPage(args) {
      // 宿主约定：这个方法必须返回 Page 对象；抛错或返回数组都会显示「该插件暂未返回曲库页面数据」
      const path = str(args && args.path);
      try {
        // 首页永远是首页：显式传 / 或空路径时不要被上次的 viewState 带到专辑页
        if (!path || path === '/') return await buildHomePage();
        const podcastPath = /^\/?podcast\/(\d+)(?:\/(\d+))?/.exec(path);
        if (podcastPath) return await buildPodcastPage(podcastPath[1], Number(podcastPath[2] || 1));
        if (/^\/?chart\/?$/.test(path)) return await buildChartPage();
        if (/^\/?history\/?$/.test(path)) return await buildHistoryPage();
        if (/^\/?favs\/?$/.test(path)) return await buildFavsPage();
        if (/^\/?selfcheck\/?$/.test(path)) return await buildSelfCheckPage();
        if (viewState.mode === 'podcast' && viewState.podcastId) {
          return await buildPodcastPage(viewState.podcastId, viewState.page);
        }
        if (viewState.mode === 'search' && viewState.keyword) {
          return await buildSearchPage(viewState.keyword, viewState.page);
        }
        return await buildHomePage();
      } catch (error) {
        const message = errorText(error);
        log('error', '发现页失败：' + message);
        return {
          id: 'ap_library_error_' + PAGE_REV,
          title: 'Apple Podcasts',
          subtitle: '加载失败',
          currentPath: '/',
          headerActions: [{ id: 'apSelfCheck', label: '接口自检', iconName: 'info' }],
          blocks: [emptyBlock('发现页没加载出来', message)]
        };
      }
    },

    async getLyrics() {
      return null;
    },

    async getTrackActions(args) {
      const track = (args && (args.track || args.item)) || args;
      if (!track || !track.id) return [];
      const extra = track.pluginExtra || {};
      const pid = str(extra.podcastId);
      const actions = [
        {
          actionId: 'apOpenPodcastOfTrack',
          title: '查看所属节目',
          subtitle: '打开这一集所在的播客',
          iconName: 'album',
          order: 10
        }
      ];
      if (/^\d+$/.test(pid)) {
        const fav = isFav(pid);
        actions.push({
          actionId: 'apToggleFav',
          title: fav ? '取消收藏这张专辑' : '收藏这张专辑',
          subtitle: fav ? '从首页「我的收藏」移除' : '收藏后出现在首页「我的收藏」',
          iconName: 'heart',
          order: 20,
          payload: { podcastId: pid }
        });
      }
      return actions;
    },

    async getTrackContextActions(args) {
      const track = (args && (args.track || args.item)) || args;
      if (!track || !track.id) return [];
      const extra = track.pluginExtra || {};
      const pid = str(extra.podcastId);
      const actions = [{ actionId: 'apOpenPodcastOfTrack', title: '查看所属节目', iconName: 'album' }];
      if (/^\d+$/.test(pid)) {
        actions.push({
          actionId: 'apToggleFav',
          title: isFav(pid) ? '取消收藏这张专辑' : '收藏这张专辑',
          iconName: 'heart',
          payload: { podcastId: pid }
        });
      }
      return actions;
    },

    async search(args) {
      const query = str(args && args.query);
      const type = str(args && args.type, 'album').toLowerCase();
      if (!query) return { tracks: [], albums: [], artists: [], total: 0, hasMore: false };
      if (type === 'song' || type === 'track') {
        // 单集搜索：只用来找到所属节目，播放仍走 feed 的公开直链
        const result = await searchApi(query, 'podcastEpisode', 30);
        return {
          tracks: [],
          albums: [],
          artists: [],
          total: result.results.length,
          hasMore: false
        };
      }
      const result = await searchApi(query, 'podcast', 30);
      const albums = result.results.map(mapPodcast).filter(Boolean);
      return {
        albums: albums,
        playlists: albums,
        tracks: [],
        artists: [],
        total: albums.length,
        hasMore: albums.length >= 30
      };
    },

    async getSupportedQualities() {
      return {
        activeScriptName: 'Apple Podcasts 官方 feed',
        platformPreferences: { applepodcast: 'standard' },
        bySource: {
          applepodcast: [
            {
              id: 'standard',
              label: '原始音质（feed 直链）',
              description: '播客作者在 RSS enclosure 里公开分发的音频，不转码、不降档'
            }
          ]
        }
      };
    },

    async resolveStream(args) {
      const track = (args && args.track) || null;
      if (!track) return null;
      const extra = track.pluginExtra || {};
      if (!extra.audioUrl) {
        // 订阅专享 / 加密 / 作者没有公开 enclosure：直接说明，不绕过
        throw new Error('这一集没有公开音频直链（订阅专享、加密或作者未开放），插件不做任何绕过');
      }
      const result = streamResult(track, extra);
      recordHistory(track);
      return result;
    },

    async onScrobble(args) {
      const track = (args && args.track) || null;
      if (!track) return null;
      recordHistory(track);
      return { ok: true };
    },

    async onToggleFavorite(args) {
      const payload = args || {};
      const track = payload.track || payload.item || null;
      const extra = (track && track.pluginExtra) || {};
      const id = str(extra.podcastId || payload.podcastId);
      if (!/^\d+$/.test(id)) return { ok: true };
      const cached = podcastCache[id] || (feedCache[id] && feedCache[id].meta) || {};
      const now = toggleFav({
        podcastId: id,
        title: (track && track.album) || cached.title || '',
        author: (track && track.artist) || cached.author || '',
        cover: (track && track.coverUrl) || cached.cover || '',
        region: cached.region || '',
        force: typeof payload.isFavorite === 'boolean' ? payload.isFavorite : undefined
      });
      return { ok: true, isFavorite: now };
    },

    async invokeAction(args, extra) {
      const first = args;
      const actionId = str(
        typeof first === 'string' ? first : first && (first.actionId || first.action || first.id)
      );
      let payload = {};
      if (typeof first === 'object' && first) payload = first.payload || first.data || first.args || {};
      if (extra && typeof extra === 'object') {
        if (!payload || !Object.keys(payload).length) payload = extra;
      }
      if (!payload || typeof payload !== 'object') payload = {};

      if (actionId === 'apToggleFav') {
        const pid = str(
          payload.podcastId ||
            (payload.track && payload.track.pluginExtra && payload.track.pluginExtra.podcastId)
        );
        if (!/^\d+$/.test(pid)) return { toast: '缺少节目 ID，没法收藏' };
        const cached = podcastCache[pid] || (feedCache[pid] && feedCache[pid].meta) || {};
        const now = toggleFav({
          podcastId: pid,
          title: payload.title || cached.title || '',
          author: payload.author || cached.author || '',
          cover: payload.cover || cached.cover || '',
          region: payload.region || cached.region || '',
          trackCount: payload.trackCount || cached.trackCount || 0
        });
        return { toast: now ? '已收藏，首页「我的收藏」里能看到' : '已取消收藏', refreshView: true };
      }

      if (actionId === 'apPlayHistory') {
        const all = readHistory();
        let item = null;
        if (payload.podcastId && payload.episodeId) {
          item = all.filter(function (row) {
            return String(row.podcastId) === String(payload.podcastId) && String(row.episodeId) === String(payload.episodeId);
          })[0];
        }
        if (!item) item = all[Number(payload.index) || 0];
        if (!item) return { toast: '这条历史记录已经不在了' };
        const track = historyTrack(item, 0);
        if (!track.pluginExtra.audioUrl) return { toast: '这条记录没有直链，去专辑页重新取一次' };
        recordHistory(track);
        return { playTracks: [track], startIndex: 0 };
      }

      if (actionId === 'apHistoryBroken') {
        return { toast: '这一集的直链失效了，进专辑页会重新取一次' };
      }

      if (actionId === 'apFavUnavailable') {
        return { toast: '这档节目暂时不可用，可能已下架' };
      }

      if (actionId === 'apOpenFavs') {
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildFavsPage() };
      }

      if (actionId === 'apSearchSubmit') {
        const query = str(payload.query || payload.keyword || payload.text || payload.value);
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildSearchPage(query, 1) };
      }

      if (actionId === 'apSearchPage') {
        return { page: await buildSearchPage(payload.keyword || viewState.keyword, payload.page) };
      }

      if (actionId === 'apRetrySearch') {
        // 原地重试，避免把同一搜索页重复压入导航栈。
        return { page: await buildSearchPage(payload.query || viewState.keyword, payload.page || viewState.page || 1) };
      }

      if (actionId === 'apOpenPodcast') {
        const podcastId = str(payload.podcastId);
        if (!/^\d+$/.test(podcastId)) return { toast: '缺少节目 ID' };
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildPodcastPage(podcastId, 1, payload.region) };
      }

      if (actionId === 'apPodcastPage') {
        return { page: await buildPodcastPage(payload.podcastId || viewState.podcastId, payload.page) };
      }

      if (actionId === 'apOpenPodcastOfTrack') {
        const track = payload.track || payload.item || payload;
        const podcastId = str((track && track.pluginExtra && track.pluginExtra.podcastId) || payload.podcastId);
        if (!/^\d+$/.test(podcastId)) return { toast: '这条单集没有节目信息' };
        return { page: await buildPodcastPage(podcastId, 1) };
      }

      if (actionId === 'apOpenChart') {
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildChartPage() };
      }

      if (actionId === 'apOpenHistory') {
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildHistoryPage() };
      }

      if (actionId === 'apSelfCheck') {
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildSelfCheckPage() };
      }

      if (actionId === 'apRetryPodcast') {
        const podcastId = str(payload.podcastId || viewState.podcastId);
        delete feedCache[podcastId];
        delete podcastCache[podcastId];
        return { page: await buildPodcastPage(podcastId, payload.page || 1) };
      }

      if (actionId === 'apPlayAt') {
        let index = Math.max(0, Number(payload.index) || 0);
        let list = currentTracks.length ? currentTracks.slice() : [];
        const picked = payload.track || null;
        if (picked) {
          const extra = picked.pluginExtra || {};
          const pos = list.findIndex(function (item) {
            const itemExtra = item.pluginExtra || {};
            return String(itemExtra.episodeId) === String(extra.episodeId) &&
              String(itemExtra.podcastId) === String(extra.podcastId);
          });
          if (pos >= 0) index = pos;
          else {
            // 发现页单个单集卡：不在当前列表里就只播这一条
            list = [picked];
            index = 0;
          }
        }
        if (!list.length) return { toast: '没有可播放的单集' };
        const start = Math.min(index, list.length - 1);
        const target = list[start];
        if (!(target.pluginExtra || {}).audioUrl) {
          return { toast: '这一集没有公开音频（订阅专享或作者未开放），不做绕过' };
        }
        return { playTracks: list, startIndex: start };
      }

      if (actionId === 'apLockedEpisode') {
        return { toast: '这一集没有公开音频（订阅专享或作者未开放），不做绕过' };
      }

      if (actionId === 'apGoBack') {
        const previous = navigationStack.pop();
        if (!previous) {
          return { page: await buildHomePage(), replacePage: true };
        }
        let page;
        if (previous.mode === 'podcast') page = await buildPodcastPage(previous.podcastId, previous.page);
        else if (previous.mode === 'search') page = await buildSearchPage(previous.keyword, previous.page);
        else if (previous.mode === 'chart') page = await buildChartPage();
        else if (previous.mode === 'history') page = await buildHistoryPage();
        else page = await buildHomePage();
        return { page: page, replacePage: true };
      }

      return null;
    }
  };

  globalThis.sollinPlugin = plugin;

  // V5: Apple Podcasts 卡片封面统一为方形；原有搜索、榜单、收藏快捷入口保持原样
  (function(p){if(!p||p.__officialHomeV5)return;p.__officialHomeV5=true;function polish(blocks){if(!Array.isArray(blocks))return blocks;blocks.forEach(function(b){if(b&&Array.isArray(b.items))b.items.forEach(function(it){if(it&&(it.cover||it.coverUrl))it.presentation=Object.assign({},it.presentation||{},{coverShape:'square'});});});return blocks;}if(typeof p.getHomeSections==='function'){var h=p.getHomeSections.bind(p);p.getHomeSections=async function(){return polish(await h());};}if(typeof p.getLibraryPage==='function'){var g=p.getLibraryPage.bind(p);p.getLibraryPage=async function(args){var page=await g(args);if(page&&page.blocks)polish(page.blocks);return page;};}})(globalThis.sollinPlugin);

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
