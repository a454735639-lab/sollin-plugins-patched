// 声浪播客 · Sollin 插件 1.1.0 build 20261217-0200
// Apple 播客目录搜索 + 任意 RSS 订阅，音频直链本地解析，不经中转服务器。
// Apple 订阅专享付费节目无公开 RSS，不在支持范围内。

(function () {
  'use strict';

  const SOURCE = 'podcast';
  const PAGE_REV = '20261215Y';
  const SUBS_KEY = 'podcast.subs.v1';
  const HISTORY_KEY = 'podcast.history.v1';
  const SEARCH_HISTORY_KEY = 'podcast.search-history.v1';
  const FEED_CACHE_KEY = 'podcast.feed-cache.v1';
  const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

  const CATEGORIES = [
    { id: 'culture', label: '文化', term: '文化 播客', genreId: '1324' },
    { id: 'tech', label: '科技', term: '科技 播客', genreId: '1318' },
    { id: 'business', label: '商业', term: '商业 播客', genreId: '1321' },
    { id: 'comedy', label: '喜剧', term: '喜剧 播客', genreId: '1303' },
    { id: 'story', label: '故事', term: '故事 播客', genreId: '1483' },
    { id: 'sleep', label: '助眠', term: '助眠 播客' },
    { id: 'history', label: '历史', term: '历史 播客', genreId: '1487' },
    { id: 'health', label: '健康', term: '健康 播客', genreId: '1512' }
  ];

  let viewState = { mode: 'home', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
  const navigationStack = [];
  let currentTracks = [];
  let showQueueTracks = [];
  const feedMemCache = Object.create(null);
  const lookupCache = Object.create(null);

  function log(level, message) {
    try { host.log(level, String(message)); } catch (_) {}
  }
  function str(value, fallback) {
    if (value === undefined || value === null) return fallback || '';
    return String(value);
  }
  function pushNavigationState() {
    navigationStack.push(Object.assign({}, viewState));
    if (navigationStack.length > 30) navigationStack.shift();
  }
  function decodeEntities(text) {
    return str(text)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
      .replace(/&amp;/g, '&');
  }
  function stripHtml(text) {
    return decodeEntities(text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function formatDuration(ms) {
    const total = Math.round(Number(ms || 0) / 1000);
    if (!total) return '';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    if (h) return h + ' 小时 ' + m + ' 分';
    return Math.max(1, m) + ' 分钟';
  }
  function formatDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const day = 86400000;
    const diff = Math.floor((now.setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / day);
    if (diff <= 0) return '今天';
    if (diff === 1) return '昨天';
    if (diff < 7) return diff + ' 天前';
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function hashId(text) {
    let h = 5381;
    const s = str(text);
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function withTimeout(promise, ms, fallback) {
    return Promise.race([
      Promise.resolve(promise).catch(function () { return fallback; }),
      new Promise(function (resolve) { setTimeout(function () { resolve(fallback); }, ms); })
    ]);
  }

  // ---------- 本地存储 ----------
  function kvRead(key, fallback) {
    try {
      const raw = host.storage.kvGet(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }
  function kvWrite(key, value) {
    try { host.storage.kvSet(key, JSON.stringify(value)); } catch (_) {}
  }
  function readSubs() {
    const list = kvRead(SUBS_KEY, []);
    return Array.isArray(list) ? list : [];
  }
  function clearHomeSnapshots() {
    try {
      REGIONS.forEach(function (r) { host.storage.kvDelete('podcast.home-snapshot25.' + r.id); });
    } catch (_) {}
  }
  function writeSubs(list) { kvWrite(SUBS_KEY, list); clearHomeSnapshots(); }
  function isSubscribed(feedUrl) {
    return readSubs().some(function (s) { return s.feedUrl === feedUrl; });
  }
  function readHistory() {
    const list = kvRead(HISTORY_KEY, []);
    return Array.isArray(list) ? list : [];
  }
  function recordHistory(track) {
    const extra = (track && track.pluginExtra) || {};
    if (!extra.audioUrl) return;
    const item = {
      episodeId: extra.episodeId || hashId(extra.audioUrl),
      feedUrl: extra.feedUrl || '',
      showTitle: track.album || '',
      title: track.title || '',
      coverUrl: track.coverUrl || '',
      audioUrl: extra.audioUrl,
      durationMs: track.durationMs || 0,
      playedAt: Date.now()
    };
    const list = readHistory().filter(function (h) { return h.episodeId !== item.episodeId; });
    list.unshift(item);
    kvWrite(HISTORY_KEY, list.slice(0, 50));
    kvWrite('podcast.now-playing.v1', item.episodeId);
    clearHomeSnapshots();
  }
  function readSearchHistory() {
    const list = kvRead(SEARCH_HISTORY_KEY, []);
    return Array.isArray(list) ? list : [];
  }
  function recordSearchHistory(word) {
    const w = str(word).trim();
    if (!w || /^https?:\/\//i.test(w)) return;
    const list = readSearchHistory().filter(function (x) { return x !== w; });
    list.unshift(w);
    kvWrite(SEARCH_HISTORY_KEY, list.slice(0, 12));
    clearHomeSnapshots();
  }

  // ---------- 网络 ----------
  async function netRequest(url, headers) {
    const resp = await host.net.request({
      url: url,
      method: 'GET',
      headers: Object.assign({ 'User-Agent': UA, Accept: '*/*' }, headers || {}),
      timeoutMs: 7000
    });
    return resp || {};
  }
  const warmedUrls = {};
  function warmupAudio(url) {
    if (!url || warmedUrls[url]) return;
    warmedUrls[url] = Date.now();
    try {
      host.net.request({
        url: url, method: 'GET',
        headers: { 'User-Agent': UA, Range: 'bytes=0-1023' },
        timeoutMs: 5000
      }).catch(function () {});
    } catch (_) {}
  }
  const OVERSEAS_HOSTS = ['anchor.fm','soundon.fm','soundcloud.com','megaphone.fm','simplecast.com','libsyn.com','buzzsprout.com','transistor.fm','captivate.fm','podbean.com','spreaker.com','acast.com','art19.com','omny.fm','cloudfront.net'];
  function isOverseas(url) {
    const u = str(url).toLowerCase();
    return OVERSEAS_HOSTS.some(function (h) { return u.indexOf(h) >= 0; });
  }
  async function probeAudio(url) {
    if (!url) return false;
    try {
      const resp = await withTimeout(host.net.request({
        url: url, method: 'GET',
        headers: { 'User-Agent': UA, Range: 'bytes=0-1023' }, timeoutMs: 3000
      }), 3200, null);
      if (!resp) return false;
      const code = Number(resp.statusCode || resp.status || 0);
      return code >= 200 && code < 400;
    } catch (_) { return false; }
  }
  function normTitle(t) {
    return str(t).toLowerCase().replace(/第\s*\d+\s*[期集]/g, '').replace(/[\s\p{P}\p{S}]+/gu, '');
  }
  // 境外源播放前检测：不通时只换同一节目同一期的替代地址，找不到就明确提示。
  // 总耗时上限约 3.2+3.5+3.2 秒，远低于宿主 15 秒动作上限。
  async function prepareFirstTrack(tracks, startAt) {
    const idx = startAt || 0;
    const first = tracks && tracks[idx];
    const firstUrl = first && (first.pluginExtra || {}).audioUrl;
    if (!firstUrl || !isOverseas(firstUrl)) return '';
    if (await probeAudio(firstUrl)) return '';
    try {
      const found = await withTimeout(searchAppleEpisodes(first.title, 20), 3500, []);
      const alt = (found || []).filter(function (ep) {
        return ep.audioUrl && ep.audioUrl !== firstUrl &&
          normTitle(ep.title) === normTitle(first.title) &&
          (!first.album || !ep.showTitle || normTitle(ep.showTitle) === normTitle(first.album));
      })[0];
      if (alt && await probeAudio(alt.audioUrl)) {
        tracks[idx] = Object.assign({}, first, { pluginExtra: Object.assign({}, first.pluginExtra, { audioUrl: alt.audioUrl }) });
        return '（已自动换源）';
      }
    } catch (_) {}
    return '（境外源连不上，开代理可听）';
  }
  const searchCache = {};
  const searchInflight = {};
  async function cachedSearch(kind, q, fn) {
    const key = kind + '|' + readRegion() + '|' + q;
    const hit = searchCache[key];
    if (hit && Date.now() - hit.at < 600000) return hit.data;
    if (searchInflight[key]) return searchInflight[key];
    const pending = (async function () {
      const data = await fn();
      // 空结果或缺区的不完整结果不进缓存，避免一次网络抖动锁死 10 分钟
      if (data && data.length && data.complete !== false) {
        searchCache[key] = { at: Date.now(), data: data };
      }
      return data;
    })();
    searchInflight[key] = pending;
    try { return await pending; } finally { delete searchInflight[key]; }
  }
  async function getJson(url) {
    const resp = await netRequest(url, { Accept: 'application/json' });
    if (resp.body && typeof resp.body === 'object') return resp.body;
    return JSON.parse(resp.bodyText || '{}');
  }
  async function getText(url, headers) {
    const resp = await netRequest(url, headers);
    return { status: Number(resp.statusCode || resp.status || 200), text: str(resp.bodyText || resp.body), headers: resp.headers || {} };
  }

  // ---------- Apple 目录 ----------
  function mapAppleShow(item) {
    if (!item) return null;
    const feedUrl = str(item.feedUrl);
    return {
      id: str(item.collectionId || item.id || hashId(feedUrl || item.collectionName)),
      title: stripHtml(item.collectionName || item.name),
      author: stripHtml(item.artistName),
      coverUrl: str(item.artworkUrl600 || item.artworkUrl100 || item.artworkUrl),
      genre: stripHtml(item.primaryGenreName || ((item.genres || [])[0] || {}).name || ''),
      feedUrl: feedUrl,
      appleUrl: str(item.collectionViewUrl || item.url),
      episodeCount: Number(item.trackCount || 0) || 0
    };
  }
  async function searchAppleShows(term, limit) {
    const region = readRegion();
    const regions = [region].concat(['cn', 'us', 'hk', 'tw'].filter(function (r) { return r !== region; }));
    const batches = await Promise.all(regions.map(function (r) {
      const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(term) +
        '&media=podcast&entity=podcast&limit=' + Math.max(limit || 30, 50) + '&country=' + r;
      return withTimeout(getJson(url), 7000, { results: [], failed: true }).catch(function () { return { results: [], failed: true }; });
    }));
    const seen = {};
    const out = [];
    out.complete = !batches.some(function (b) { return b && b.failed; });
    batches.forEach(function (body) {
      (body.results || []).forEach(function (item) {
        const show = mapAppleShow(item);
        if (!show || !show.title || !show.feedUrl || seen[show.feedUrl]) return;
        seen[show.feedUrl] = 1;
        out.push(show);
      });
    });
    return out;
  }
  async function searchAppleEpisodes(term, limit) {
    const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(term) +
      '&media=podcast&entity=podcastEpisode&limit=' + (limit || 30) + '&country=' + readRegion();
    const body = await getJson(url);
    return (body.results || []).map(function (item) {
      return {
        episodeId: str(item.trackId || hashId(item.episodeUrl || item.trackName)),
        title: stripHtml(item.trackName),
        showTitle: stripHtml(item.collectionName),
        collectionId: str(item.collectionId || ''),
        author: stripHtml(item.artistName),
        coverUrl: str(item.artworkUrl600 || item.artworkUrl160 || item.artworkUrl60),
        audioUrl: str(item.episodeUrl),
        feedUrl: str(item.feedUrl),
        durationMs: Number(item.trackTimeMillis || 0) || 0,
        publishedAt: item.releaseDate ? Date.parse(item.releaseDate) : 0,
        description: stripHtml(item.description || '')
      };
    }).filter(function (e) { return e.title && e.audioUrl; });
  }
  async function lookupAppleShow(id) {
    if (lookupCache[id]) return lookupCache[id];
    const body = await getJson('https://itunes.apple.com/lookup?id=' + encodeURIComponent(id) + '&country=' + readRegion());
    const show = mapAppleShow((body.results || [])[0]);
    if (show) lookupCache[id] = show;
    return show;
  }
  async function fetchChart(limit) {
    let results = [];
    try {
      const body = await getJson('https://rss.marketingtools.apple.com/api/v2/cn/podcasts/top/' + (limit || 25) + '/podcasts.json');
      results = (((body || {}).feed || {}).results) || [];
    } catch (_) {}
    if (!results.length) {
      const body = await getJson('https://itunes.apple.com/cn/rss/toppodcasts/limit=' + (limit || 25) + '/json');
      const entries = (((body || {}).feed || {}).entry) || [];
      results = entries.map(function (e) {
        const link = ((e.link || {}).attributes || {}).href || '';
        const idMatch = /id(\d+)/.exec(link);
        const images = e['im:image'] || [];
        return {
          id: idMatch ? idMatch[1] : '',
          name: ((e['im:name'] || {}).label) || '',
          artistName: ((e['im:artist'] || {}).label) || '',
          artworkUrl100: (images[images.length - 1] || {}).label || '',
          genres: [{ name: (((e.category || {}).attributes || {}).label) || '' }],
          url: link
        };
      });
    }
    return results.map(function (item) {
      return {
        id: str(item.id),
        title: stripHtml(item.name),
        author: stripHtml(item.artistName),
        coverUrl: str(item.artworkUrl100).replace('100x100', '200x200'),
        genre: stripHtml(((item.genres || [])[0] || {}).name || ''),
        feedUrl: '',
        appleUrl: str(item.url),
        episodeCount: 0
      };
    }).filter(function (s) { return s.title; });
  }

  // ---------- RSS 解析 ----------
  function tagText(xml, tag) {
    const re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i');
    const m = re.exec(xml);
    return m ? stripHtml(m[1]) : '';
  }
  function parseDurationMs(text) {
    const t = str(text).trim();
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t) * 1000;
    const parts = t.split(':').map(Number);
    if (parts.some(isNaN)) return 0;
    let sec = 0;
    parts.forEach(function (p) { sec = sec * 60 + p; });
    return sec * 1000;
  }
  function parseFeed(xml, feedUrl) {
    const channelEnd = xml.indexOf('<item');
    const head = channelEnd > 0 ? xml.slice(0, channelEnd) : xml.slice(0, 8000);
    let cover = '';
    const imgMatch = /<itunes:image[^>]+href=["']([^"']+)["']/i.exec(head) || /<image>[\s\S]*?<url>([\s\S]*?)<\/url>/i.exec(head);
    if (imgMatch) cover = decodeEntities(imgMatch[1]).trim();
    const show = {
      id: hashId(feedUrl),
      title: tagText(head, 'title'),
      author: tagText(head, 'itunes:author') || tagText(head, 'author'),
      coverUrl: cover,
      description: tagText(head, 'description') || tagText(head, 'itunes:summary'),
      feedUrl: feedUrl,
      genre: ''
    };
    const episodes = [];
    const itemRe = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
    let m;
    while ((m = itemRe.exec(xml)) !== null && episodes.length < 300) {
      const item = m[1];
      const enc = /<enclosure[^>]+url=["']([^"']+)["'][^>]*>/i.exec(item);
      if (!enc) continue;
      const audioUrl = decodeEntities(enc[1]).trim();
      const epCoverMatch = /<itunes:image[^>]+href=["']([^"']+)["']/i.exec(item);
      episodes.push({
        episodeId: hashId(tagText(item, 'guid') || audioUrl),
        title: tagText(item, 'title') || '未命名单集',
        showTitle: show.title,
        author: tagText(item, 'itunes:author') || show.author,
        coverUrl: epCoverMatch ? decodeEntities(epCoverMatch[1]).trim() : cover,
        audioUrl: audioUrl,
        feedUrl: feedUrl,
        durationMs: parseDurationMs(tagText(item, 'itunes:duration')),
        publishedAt: Date.parse(tagText(item, 'pubDate')) || 0,
        description: (tagText(item, 'description') || tagText(item, 'itunes:summary')).slice(0, 300),
        chapters: (function () {
          const list = [];
          const psc = /<psc:chapter[^>]+start=["']([^"']+)["'][^>]*title=["']([^"']+)["']/gi;
          let cm;
          while ((cm = psc.exec(item)) !== null && list.length < 50) list.push(cm[1] + ' ' + decodeEntities(cm[2]));
          if (!list.length) {
            const desc = tagText(item, 'description') || '';
            const ts = /(?:^|\n)\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s+([^\n]{2,60})/g;
            while ((cm = ts.exec(desc)) !== null && list.length < 50) list.push(cm[1] + ' ' + cm[2].trim());
          }
          return list;
        })(),
        transcriptUrl: (function () {
          const tm = /<podcast:transcript[^>]+url=["']([^"']+)["']/i.exec(item);
          return tm ? decodeEntities(tm[1]).trim() : '';
        })()
      });
    }
    return { show: show, episodes: episodes };
  }
  async function fetchFeed(feedUrl, force) {
    const now = Date.now();
    const mem = feedMemCache[feedUrl];
    if (!force && mem && now - mem.fetchedAt < 60 * 60 * 1000) return mem.data;
    const cacheAll = kvRead(FEED_CACHE_KEY, {});
    const cached = cacheAll[feedUrl];
    const headers = {};
    if (!force && cached && cached.etag) headers['If-None-Match'] = cached.etag;
    if (!force && cached && cached.lastModified) headers['If-Modified-Since'] = cached.lastModified;
    const resp = await getText(feedUrl, headers);
    if (resp.status === 304 && cached && cached.data) {
      feedMemCache[feedUrl] = { fetchedAt: now, data: cached.data };
      return cached.data;
    }
    if (!resp.text || resp.text.indexOf('<') === -1 || /<!doctype html|<html/i.test(resp.text.slice(0, 200))) {
      throw new Error('节目源拒绝了当前网络访问（IP 限制），换手机网络或稍后刷新通常可打开');
    }
    const data = parseFeed(resp.text, feedUrl);
    if (!data.episodes.length) throw new Error('这个 RSS 里没有可播放单集');
    feedMemCache[feedUrl] = { fetchedAt: now, data: data };
    try {
      cacheAll[feedUrl] = {
        etag: resp.headers.etag || resp.headers.ETag || '',
        lastModified: resp.headers['last-modified'] || resp.headers['Last-Modified'] || '',
        fetchedAt: now,
        data: { show: data.show, episodes: data.episodes.slice(0, 50) }
      };
      const keys = Object.keys(cacheAll);
      if (keys.length > 30) delete cacheAll[keys[0]];
      kvWrite(FEED_CACHE_KEY, cacheAll);
    } catch (_) {}
    return data;
  }
  function cachedFeed(feedUrl) {
    if (feedMemCache[feedUrl]) return feedMemCache[feedUrl].data;
    const cached = kvRead(FEED_CACHE_KEY, {})[feedUrl];
    return cached ? cached.data : null;
  }

  // ---------- 卡片 ----------
  function shrinkCover(url) {
    return str(url).replace(/\/(?:600|1000|1200|1400|3000)x(?:600|1000|1200|1400|3000)bb\./, '/200x200bb.');
  }
  function showCard(show, suffix, badgeText) {
    const meta = [];
    if (show.author) meta.push(show.author);
    if (show.genre) meta.push(show.genre);
    if (show.episodeCount) meta.push(show.episodeCount + ' 期');
    return {
      id: 'pod_show_item_' + show.id + '_' + str(suffix),
      title: show.title,
      subtitle: meta.join(' · '),
      coverUrl: shrinkCover(show.coverUrl) || undefined,
      actionId: 'podOpenShow',
      payload: { show: show },
      presentation: {
        coverShape: 'square',
        badges: badgeText ? [{ text: badgeText }] : (isSubscribed(show.feedUrl) ? [{ text: '已订阅' }] : undefined)
      }
    };
  }
  function episodeTrack(ep) {
    return {
      id: SOURCE + ':' + ep.episodeId,
      sourceId: SOURCE,
      title: ep.title,
      artist: ep.author || ep.showTitle || '播客',
      album: ep.showTitle || '',
      durationMs: ep.durationMs || undefined,
      coverUrl: ep.coverUrl || null,
      quality: '直链',
      pluginExtra: {
        episodeId: ep.episodeId,
        feedUrl: ep.feedUrl || '',
        audioUrl: ep.audioUrl,
        publishedAt: ep.publishedAt || 0
      }
    };
  }
  function titleEpNo(title) {
    const t = str(title);
    let m = t.match(/第\s*(\d+)\s*[期集]/) || t.match(/vol\.?\s*(\d+)/i) ||
      t.match(/ep\.?\s*(\d+)/i) || t.match(/E(\d{2,})\b/) || t.match(/#(\d+)/);
    return m ? Number(m[1]) : 0;
  }
  function episodeCard(ep, index, badgeText, epNo) {
    const track = episodeTrack(ep);
    const meta = [];
    if (epNo) meta.push('第' + epNo + '期');
    if (ep.publishedAt) meta.push(formatDate(ep.publishedAt));
    if (ep.durationMs) meta.push(formatDuration(ep.durationMs));
    if (ep.showTitle) meta.push(ep.showTitle);
    if (ep.chapters && ep.chapters.length) meta.push(ep.chapters.length + ' 章节');
    if (ep.transcriptUrl) meta.push('有文字稿');
    if (isOverseas(ep.audioUrl)) meta.push('境外源');
    return {
      id: 'pod_ep_item_' + ep.episodeId + '_' + index,
      title: (epNo && !/第\s*\d+\s*[期集]|vol\.?\s*\d+|ep\.?\s*\d+|#\d+/i.test(ep.title)) ? '第' + epNo + '期 · ' + ep.title : ep.title,
      subtitle: meta.join(' · '),
      coverUrl: shrinkCover(ep.coverUrl) || undefined,
      actionId: 'podPlayAt',
      payload: { index: index, track: track },
      track: track,
      presentation: { coverShape: 'square', badges: kvRead('podcast.now-playing.v1','')===ep.episodeId ? [{text:'▶ 播放中'}] : (badgeText ? [{ text: badgeText }] : (readHistory().some(function(h){return h.episodeId===ep.episodeId;}) ? [{text:'已听'}] : undefined)) }
    };
  }
  function gridBlocks(id, title, items, columns, subtitle) {
    const blocks = [];
    const chunk = 12;
    for (let i = 0; i < items.length; i += chunk) {
      blocks.push({
        id: i === 0 ? id : id + '_' + (i / chunk + 1),
        type: 'dial_grid',
        columns: columns || 3,
        title: i === 0 ? title : undefined,
        subtitle: i === 0 ? subtitle : undefined,
        items: items.slice(i, i + chunk)
      });
    }
    if (!blocks.length) blocks.push({ id: id, type: 'dial_grid', columns: columns || 3, title: title, items: [] });
    return blocks;
  }
  function shelf(id, title, items) {
    return { id: id, type: 'horizontal_shelf', title: title, items: items };
  }
  function emptyBlock(title, subtitle) {
    return { id: 'pod_empty', type: 'empty_state', title: title, subtitle: subtitle };
  }
  function pagerChips(id, page, totalPages, actionId, extra) {
    const chips = [];
    if (page > 1) chips.push({ id: id + '_prev', label: '← 上一页', actionId: actionId, payload: Object.assign({}, extra, { page: page - 1 }) });
    chips.push({ id: id + '_cur', label: '第 ' + page + ' / ' + totalPages + ' 页', selected: true, actionId: actionId, payload: Object.assign({}, extra, { page: page }) });
    if (page < totalPages) chips.push({ id: id + '_next', label: '下一页 →', actionId: actionId, payload: Object.assign({}, extra, { page: page + 1 }) });
    return { id: id, type: 'chips_bar', title: '分页', chips: chips };
  }

  // ---------- 首页 ----------
  async function buildHomeBlocks() {
    viewState = { mode: 'home', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    const region = readRegion();
    const regionLabel = regionName(region);
    const subs = readSubs();
    const history = readHistory();
    const cachedPicks = kvRead('podcast.picks.' + region, []);
    const genreSections = [
      { id: '1324', name: '社会与文化' }, { id: '1321', name: '商业' },
      { id: '1303', name: '喜剧' }, { id: '1318', name: '科技' },
      { id: '1489', name: '新闻' }, { id: '1487', name: '历史' }
    ];
    const pair = await Promise.all([
      withTimeout(fetchGenreChart('', region, 200), 8000, { shows: kvRead('podcast.homechart.' + region, []), fetchedAt: 0 }),
      withTimeout(searchAppleShows(region === 'cn' ? '播客' : 'podcast', 30), 6000, cachedPicks)
    ].concat(genreSections.map(function (g) {
      return withTimeout(fetchGenreChart(g.id, region, 200), 6000, null);
    })));
    const chart = pair[0].shows || [];
    const picks = pair[1] || [];
    const genreCharts = pair.slice(2);
    if (chart.length) kvWrite('podcast.homechart.' + region, chart.slice(0, 30));
    if (picks.length) kvWrite('podcast.picks.' + region, picks);
    const blocks = [
      {
        id: 'pod.home.search',
        type: 'prompt_input',
        title: '今晚听点什么？',
        placeholder: '节目名 / 主播 / 单集关键词，如 忽左忽右、郭德纲；粘贴链接可直接订阅',
        submitActionId: 'podSearchSubmit',
        submitLabel: '搜索'
      }
    ];
    const heroShows = (chart.length ? chart : picks).slice(0, 5);
    if (heroShows.length) {
      blocks.push({
        id: 'pod.home.hero',
        type: 'hero_banner',
        title: regionLabel + ' · 今日主推',
        subtitle: '榜单前五轮播',
        presentation: { carousel: true, autoPlay: true, intervalMs: 4000 },
        items: heroShows.map(function (heroShow, i) {
          return {
            id: 'pod_home_hero_item_' + i,
            type: 'hero_banner',
            title: heroShow.title,
            subtitle: [heroShow.author, heroShow.genre].filter(Boolean).join(' · '),
            coverUrl: heroShow.coverUrl || undefined,
            actionId: 'podOpenShow',
            payload: { show: heroShow },
            presentation: { badges: [{ text: regionLabel + ' No.' + (i + 1) }] }
          };
        })
      });
    }
    blocks.push({
      id: 'pod.home.nav',
      type: 'chips_bar',
      title: '我的电台',
      chips: [
        { id: 'pod_nav_discover', label: '分类', actionId: 'podDiscover', payload: { genreId: '', region: region } },
        { id: 'pod_nav_subs', label: '订阅库（' + subs.length + '）', actionId: 'podOpenSubs', payload: {} },
        { id: 'pod_nav_favs', label: '收藏单集', actionId: 'podOpenFavs', payload: {} },
        { id: 'pod_nav_later', label: '稍后听', actionId: 'podOpenLater', payload: {} },
        { id: 'pod_nav_history', label: '历史', actionId: 'podOpenHistory', payload: {} }
      ]
    });
    if (history.length) {
      blocks.push({
        id: 'pod.home.continue',
        type: 'media_list',
        title: '继续收听',
        items: history.slice(0, 3).map(function (h, i) {
          return episodeCard({
            episodeId: h.episodeId, title: h.title, showTitle: h.showTitle,
            coverUrl: h.coverUrl, audioUrl: h.audioUrl, feedUrl: h.feedUrl,
            durationMs: h.durationMs, publishedAt: h.playedAt
          }, i, '续播');
        })
      });
    }
    if (chart.length) {
      blocks.push({
        id: 'pod.home.chart',
        type: 'media_list',
        title: regionLabel + '播客榜',
        items: chart.slice(0, 5).map(function (s, i) {
          const card = showCard(s, 'hc' + i, i < 3 ? 'No.' + (i + 1) : undefined);
          card.subtitle = 'No.' + (i + 1) + ' · ' + card.subtitle;
          return card;
        }).concat([{ id: 'pod_chart_more', title: '查看完整榜单 ›', subtitle: '榜单 200 + 长尾补充 · 连续翻页', actionId: 'podDiscover', payload: { genreId: '', region: region } }])
      });
    }
    if (chart.length > 15) {
      blocks.push({
        id: 'pod.home.surging', type: 'horizontal_shelf', title: '本周飙升',
        items: chart.slice(5, 13).map(function (sh, i) {
          return showCard(sh, 'surge' + i, 'No.' + (6 + i));
        }).concat([{
          id: 'pod_surge_more', title: '更多 ›', subtitle: '完整榜单 · 连续翻页',
          actionId: 'podDiscover', payload: { genreId: '', region: region }
        }])
      });
    }
    if (chart.length) {
      const hotEps = await withTimeout(Promise.all(chart.slice(0, 6).map(async function (sh) {
        try {
          const d = await withTimeout(fetchFeed(sh.feedUrl, false), 5000, null);
          if (d && d.episodes && d.episodes[0]) { const ep = d.episodes[0]; ep.showTitle = sh.title; return ep; }
        } catch (_) {}
        return null;
      })), 6000, []);
      const hotList = (hotEps || []).filter(Boolean);
      if (hotList.length >= 3) {
        blocks.push({
          id: 'pod.home.hotEps', type: 'media_list', title: '热门单集',
          subtitle: '榜单节目的最新一期',
          items: hotList.map(function (ep, i) { return episodeCard(ep, i, 'No.' + (i + 1)); })
        });
      }
    }
    const homeGenreId = kvRead('podcast.home-genre.v1', '1321');
    const activeGenre = genreSections.filter(function (g) { return g.id === homeGenreId; })[0] || genreSections[1];
    const activeIdx = genreSections.indexOf(activeGenre);
    const activeReal = genreCharts[activeIdx] && genreCharts[activeIdx].shows;
    const activeShows = (activeReal && activeReal.length >= 5) ? activeReal : chart.filter(function (sh) {
      return sh.genre && (sh.genre === activeGenre.name || sh.genre.indexOf(activeGenre.name) >= 0 || activeGenre.name.indexOf(sh.genre) >= 0);
    });
    blocks.push({
      id: 'pod.home.genre.tabs', type: 'chips_bar', title: '分类热播',
      chips: genreSections.map(function (g) {
        return { id: 'pod_hg_' + g.id, label: g.name, selected: g.id === activeGenre.id, actionId: 'podHomeGenre', payload: { genreId: g.id } };
      }).concat([{ id: 'pod_hg_all', label: '全部 ›', actionId: 'podDiscover', payload: { genreId: '', region: region } }])
    });
    if (activeShows.length) {
      blocks.push({
        id: 'pod.home.genre.list', type: 'media_list', title: activeGenre.name + '热播',
        items: activeShows.slice(0, 5).map(function (sh, i) {
          const card = showCard(sh, 'hg' + activeGenre.id + i, i === 0 ? '榜首' : undefined);
          card.subtitle = 'No.' + (i + 1) + ' · ' + card.subtitle;
          return card;
        }).concat([{
          id: 'pod_genre_more_' + activeGenre.id, title: '查看全部' + activeGenre.name + '节目 ›',
          subtitle: '榜单 200 + 长尾补充 · 连续翻页',
          actionId: 'podDiscover', payload: { genreId: activeGenre.id, region: region }
        }])
      });
    }
    const feedCache = kvRead('podcast.feed-cache.v1', {});
    const todayEps = [];
    subs.forEach(function (sub) {
      const cached = feedCache[sub.feedUrl];
      if (cached && cached.episodes && cached.episodes[0]) {
        const ep = cached.episodes[0];
        if (Date.now() - (ep.publishedAt || 0) < 172800000) todayEps.push({ sub: sub, ep: ep });
      }
    });
    todayEps.sort(function (a, b) { return (b.ep.publishedAt || 0) - (a.ep.publishedAt || 0); });
    if (todayEps.length) {
      blocks.push({
        id: 'pod.home.today', type: 'media_list', title: '今日更新',
        subtitle: '订阅节目近两天的新期',
        items: todayEps.slice(0, 6).map(function (x, i) {
          return {
            id: 'pod_today_' + i, title: x.ep.title,
            subtitle: x.sub.title + ' · ' + new Date(x.ep.publishedAt).toLocaleDateString('zh-CN'),
            coverUrl: x.ep.coverUrl || x.sub.coverUrl || undefined,
            actionId: 'podPlayAt', payload: { index: 0, track: episodeTrack(x.ep, x.sub) },
            presentation: { coverShape: 'square', badges: [{ text: 'NEW' }] }
          };
        })
      });
    }
    blocks.push({
      id: 'pod.home.scene', type: 'chips_bar', title: '场景电台',
      chips: [
        { label: '助眠', query: '睡眠' }, { label: '通勤', query: '新闻' },
        { label: '运动', query: '健身' }, { label: '学英语', query: '英语' },
        { label: '讲故事', query: '故事' }, { label: '财经早报', query: '财经' },
        { label: '深夜故事', query: '深夜' }, { label: '悬疑', query: '悬疑' },
        { label: '亲子', query: '亲子' }, { label: '职场', query: '职场' },
        { label: '心理', query: '心理' }, { label: '电影', query: '电影' }
      ].map(function (scene, i) {
        return { id: 'pod_scene_' + i, label: scene.label, actionId: 'podSearchSubmit', payload: { query: scene.query } };
      })
    });
    const searchHistory = readSearchHistory();
    if (searchHistory.length) {
      blocks.push({
        id: 'pod.home.searchHistory',
        type: 'chips_bar',
        title: '最近搜索',
        chips: searchHistory.map(function (word, i) {
          return { id: 'pod_sh_' + i, label: word, actionId: 'podSearchSubmit', payload: { query: word } };
        }).concat([{ id: 'pod_sh_clear', label: '清除记录', actionId: 'podClearSearchHistory', payload: {} }])
      });
    }
    const order = ['pod.home.search','pod.home.continue','pod.home.today','pod.home.nav','pod.home.hero','pod.home.chart','pod.home.surging','pod.home.hotEps','pod.home.genre.tabs','pod.home.genre.list','pod.home.scene','pod.home.searchHistory'];
    blocks.sort(function (x, y) {
      const xi = order.indexOf(x.id), yi = order.indexOf(y.id);
      return (xi < 0 ? 99 : xi) - (yi < 0 ? 99 : yi);
    });
    return blocks;
  }
  async function buildHomePage(force) {
    const region = readRegion();
    const snapKey = 'podcast.home-snapshot25.' + region;
    if (!force) {
      const snap = kvRead(snapKey, null);
      if (snap && Date.now() - snap.fetchedAt < 600000 && snap.blocks && snap.blocks.length) {
        return {
          id: 'pod_home_' + PAGE_REV, title: '声浪播客',
          subtitle: 'Apple 播客搜索 · RSS 订阅 · 直链播放',
          currentPath: '/home',
          headerActions: [
            { id: 'podRegionPage', label: regionName(region) + ' ▾', payload: {} },
            { id: 'podGoHome', label: '刷新', iconName: 'refresh', payload: { force: true } }
          ],
          blocks: snap.blocks
        };
      }
    }
    const page = {
      id: 'pod_home_' + PAGE_REV,
      title: '声浪播客',
      subtitle: 'Apple 播客搜索 · RSS 订阅 · 直链播放',
      currentPath: '/home',
      headerActions: [
        { id: 'podRegionPage', label: regionName(region) + ' ▾', payload: {} },
        { id: 'podGoHome', label: '刷新', iconName: 'refresh', payload: { force: true } }
      ],
      blocks: await buildHomeBlocks()
    };
    kvWrite(snapKey, { fetchedAt: Date.now(), blocks: page.blocks });
    return page;
  }

  // ---------- 节目页 ----------
  async function resolveShowFeed(show) {
    if (show && show.feedUrl) return show;
    if (show && show.id) {
      const found = await lookupAppleShow(show.id);
      if (found && found.feedUrl) return Object.assign({}, show, found);
    }
    return show;
  }
  async function buildHostPage(author) {
    const name = str(author).trim();
    const shows = (await withTimeout(searchAppleShows(name, 50), 8000, []))
      .filter(function (sh) { return sh.author && (sh.author.indexOf(name) >= 0 || name.indexOf(sh.author) >= 0); });
    const totalEps = shows.reduce(function (a, sh) { return a + (sh.episodeCount || 0); }, 0);
    const blocks = [{
      id: 'pod_host_hero', type: 'hero_banner', title: name,
      subtitle: '旗下 ' + shows.length + ' 档节目 · 共 ' + totalEps + ' 期',
      items: shows.length ? [{
        id: 'pod_host_hero_item', type: 'hero_banner', title: name,
        subtitle: shows.map(function (sh) { return sh.genre; }).filter(Boolean).slice(0, 3).join(' · '),
        coverUrl: shows[0].coverUrl || undefined,
        presentation: { badges: [{ text: shows.length + ' 档节目' }] }
      }] : []
    }];
    if (shows.length) {
      blocks.push({
        id: 'pod_host_actions', type: 'action_group', title: '一键操作',
        actions: [{ id: 'podSubscribeAll', label: '订阅全部节目（' + shows.length + ' 档）', payload: { shows: shows } }]
      });
      blocks.push({
        id: 'pod_host_shows', type: 'media_list', title: '旗下节目',
        items: shows.map(function (sh, i) { return showCard(sh, 'host' + i); })
      });
      const latest = await withTimeout(Promise.all(shows.slice(0, 6).map(async function (sh) {
        try {
          const d = await withTimeout(fetchFeed(sh.feedUrl, false), 5000, null);
          if (d && d.episodes && d.episodes[0]) { const ep = d.episodes[0]; ep.showTitle = sh.title; return ep; }
        } catch (_) {}
        return null;
      })), 6000, []);
      const latestList = (latest || []).filter(Boolean).sort(function (a, b) { return (b.publishedAt || 0) - (a.publishedAt || 0); });
      if (latestList.length) {
        currentTracks = latestList.map(episodeTrack);
        blocks.push({
          id: 'pod_host_latest', type: 'media_list', title: '最新单集',
          items: latestList.map(function (ep, i) { return episodeCard(ep, i, i === 0 ? 'NEW' : undefined); })
        });
      }
    } else {
      blocks.push(emptyBlock('没找到这个主播的节目', '主播名可能和 Apple 目录登记的不一致'));
    }
    viewState = { mode: 'host', keyword: name, page: 1, feedUrl: '', name: name, searchType: 'show' };
    return {
      id: 'pod_host_' + hashId(name), title: name + ' · 主播频道', currentPath: '/host/' + hashId(name),
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home' }
      ],
      blocks: blocks
    };
  }
  async function buildShowPage(showInput, page) {
    const pageNo = Math.max(1, Number(page) || 1);
    const show = await resolveShowFeed(showInput || {});
    if (!show || !show.feedUrl) {
      return {
        id: 'pod_show_empty_' + PAGE_REV, title: '节目', currentPath: '/show',
        headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
        blocks: [emptyBlock('拿不到这个节目的 RSS', '可能是 Apple 订阅专享付费节目，没有公开源')]
      };
    }
    viewState = { mode: 'show', keyword: '', page: pageNo, feedUrl: show.feedUrl, name: show.title, searchType: 'show' };
    let data = null;
    let errorMessage = '';
    let fallbackNote = '';
    try {
      data = await fetchFeed(show.feedUrl, false);
    } catch (error) {
      errorMessage = String((error && error.message) || error);
      // 节目源站拦截时（小宇宙等 CDN 的 IP 限制），用 Apple 目录的单集索引兜底
      try {
        const found = await withTimeout(searchAppleEpisodes(show.title, 200), 8000, []);
        const mine = found.filter(function (ep) {
          return (show.id && ep.collectionId === str(show.id)) || ep.showTitle === show.title;
        });
        if (mine.length) {
          mine.sort(function (a, b) { return (b.publishedAt || 0) - (a.publishedAt || 0); });
          mine.forEach(function (ep) { ep.feedUrl = show.feedUrl; ep.showTitle = show.title; });
          data = { show: show, episodes: mine };
          fallbackNote = '源站拦截，已切换 Apple 目录单集索引（' + mine.length + ' 期）';
          errorMessage = '';
        }
      } catch (_) {}
    }
    const episodes = data ? data.episodes : [];
    const mergedShow = Object.assign({}, show, data ? data.show : {}, { feedUrl: show.feedUrl });
    if (!mergedShow.coverUrl) mergedShow.coverUrl = show.coverUrl;
    if (!mergedShow.title) mergedShow.title = show.title;
    const pageSize = 30;
    const orderKey = 'podcast.ep-order.' + hashId(show.feedUrl);
    const epOrder = kvRead(orderKey, 'desc');
    const orderedEpisodes = epOrder === 'asc' ? episodes.slice().reverse() : episodes;
    const totalPages = Math.max(1, Math.ceil(orderedEpisodes.length / pageSize));
    const effPage = Math.min(pageNo, totalPages);
    const pageEpisodes = orderedEpisodes.slice((effPage - 1) * pageSize, effPage * pageSize);
    currentTracks = pageEpisodes.map(episodeTrack);
    showQueueTracks = episodes.slice().reverse().map(episodeTrack);
    pageEpisodes.slice(0, 3).forEach(function (ep) { warmupAudio(ep.audioUrl); });
    const subscribed = isSubscribed(show.feedUrl);
    const blocks = [
      {
        id: 'pod_show_hero', type: 'hero_banner', title: mergedShow.title,
        subtitle: [mergedShow.author, episodes.length + ' 期'].filter(Boolean).join(' · '),
        items: [{
          id: 'pod_show_hero_item', type: 'hero_banner', title: mergedShow.title,
          subtitle: [mergedShow.author, mergedShow.genre].filter(Boolean).join(' · '),
          coverUrl: mergedShow.coverUrl || undefined,
          actionId: 'podSubscribe',
          payload: { show: mergedShow },
          presentation: { badges: [{ text: subscribed ? '已订阅' : '免费' }] }
        }]
      },
      {
        id: 'pod_show_actions', type: 'action_group', title: '节目操作',
        actions: [
          subscribed
            ? { id: 'podUnsubscribe', label: '取消订阅', payload: { feedUrl: show.feedUrl } }
            : { id: 'podSubscribe', label: '订阅这档节目', payload: { show: mergedShow } },
          { id: 'podRefreshShow', label: '刷新单集', payload: { show: mergedShow, page: pageNo } },
          ...(mergedShow.author ? [{ id: 'podOpenHost', label: '主播频道 · ' + mergedShow.author, payload: { author: mergedShow.author } }] : []),
          { id: 'podSaveCurrent', label: '收藏当前播放', payload: { kind: 'fav' } },
          { id: 'podSaveCurrent', label: '稍后听当前播放', payload: { kind: 'later' } },
          ...(subscribed ? [{ id: 'podSubSettings', label: '订阅设置', payload: { feedUrl: show.feedUrl } }] : [])
        ]
      }
    ];
    if (mergedShow.description) {
      blocks.push({
        id: 'pod_show_intro', type: 'markdown_card', title: '节目简介',
        markdown: mergedShow.description.slice(0, 400), bodyMarkdown: mergedShow.description.slice(0, 400)
      });
    }
    if (show.id && /^\d+$/.test(str(show.id))) {
      try {
        const rev = await withTimeout(getJson('https://itunes.apple.com/' + readRegion() + '/rss/customerreviews/id=' + show.id + '/sortBy=mostRecent/json'), 2500, null);
        const entries = (rev && rev.feed && rev.feed.entry) || [];
        const ratings = entries.map(function (e) { return Number(((e['im:rating'] || {}).label) || 0); }).filter(function (n) { return n > 0; });
        if (ratings.length) {
          const avg = (ratings.reduce(function (a, b) { return a + b; }, 0) / ratings.length).toFixed(1);
          const first = entries[0] || {};
          const revTitle = ((first.title || {}).label) || '';
          const revBody = ((first.content || {}).label) || '';
          blocks.push({
            id: 'pod_show_rating', type: 'markdown_card', title: '评分 ' + avg + ' · 近 ' + ratings.length + ' 条评价',
            markdown: revTitle ? ('「' + revTitle + '」' + revBody.slice(0, 200)) : '',
            bodyMarkdown: revTitle ? ('「' + revTitle + '」' + revBody.slice(0, 200)) : ''
          });
        }
      } catch (_) {}
    }
    if (episodes && episodes[0] && ((episodes[0].chapters && episodes[0].chapters.length) || episodes[0].transcriptUrl)) {
      const lines = [];
      if (episodes[0].chapters && episodes[0].chapters.length) lines.push(episodes[0].chapters.join('\n'));
      if (episodes[0].transcriptUrl) lines.push('文字稿：' + episodes[0].transcriptUrl);
      blocks.push({
        id: 'pod_show_chapters', type: 'markdown_card', title: '最新一期章节 / 文字稿',
        markdown: lines.join('\n\n'), bodyMarkdown: lines.join('\n\n')
      });
    }
    if (episodes && episodes[0] && episodes[0].description) {
      blocks.push({
        id: 'pod_show_latest_desc', type: 'markdown_card', title: '最新一期讲什么',
        markdown: episodes[0].description.slice(0, 500), bodyMarkdown: episodes[0].description.slice(0, 500)
      });
    }
    if (pageEpisodes.length) {
      blocks.push({
        id: 'pod_show_order', type: 'chips_bar', title: '单集排序',
        chips: [
          { id: 'pod_order_desc', label: '倒序 · 最新在前', actionId: 'podSetEpOrder', payload: { show: mergedShow, order: 'desc' } },
          { id: 'pod_order_asc', label: '正序 · 从第1期听', actionId: 'podSetEpOrder', payload: { show: mergedShow, order: 'asc' } }
        ]
      });
      if (totalPages > 1) {
        const rangeChips = [];
        for (let pg = 1; pg <= totalPages; pg++) {
          const posStart = (pg - 1) * pageSize;
          const posEnd = Math.min(pg * pageSize, orderedEpisodes.length) - 1;
          const start = epOrder === 'asc' ? posStart + 1 : orderedEpisodes.length - posStart;
          const end = epOrder === 'asc' ? posEnd + 1 : orderedEpisodes.length - posEnd;
          rangeChips.push({
            id: 'pod_range_' + pg, label: start + '–' + end,
            actionId: 'podShowPage',
            payload: { show: mergedShow, page: pg }
          });
        }
        blocks.push({ id: 'pod_show_ranges', type: 'chips_bar', title: '快速选集', chips: rangeChips });
        blocks.push({
          id: 'pod_show_jump', type: 'prompt_input', title: '选集 / 节目内搜索',
          placeholder: '输集号直接播放，如 40；输关键词搜单集，如 创业（共 ' + orderedEpisodes.length + ' 期）',
          submitActionId: 'podShowFind', submitLabel: '查找',
          payload: { show: mergedShow, total: orderedEpisodes.length, order: epOrder }
        });
      }
      blocks.push({
        id: 'pod_show_episodes', type: 'media_list',
        title: '单集（共 ' + episodes.length + ' 期）',
        items: pageEpisodes.map(function (ep, i) {
          const pos = (effPage - 1) * pageSize + i;
          const epNo = titleEpNo(ep.title) || (epOrder === 'asc' ? pos + 1 : orderedEpisodes.length - pos);
          return episodeCard(ep, i, effPage === 1 && i === 0 && epOrder !== 'asc' ? 'NEW' : undefined, epNo);
        })
      });
      if (totalPages > 1) blocks.push(pagerChips('pod_show_pager', pageNo, totalPages, 'podShowPage', { show: mergedShow }));
    } else {
      blocks.push(emptyBlock('单集没取到', errorMessage || '稍后刷新试试'));
    }
    return {
      id: 'pod_show_' + hashId(show.feedUrl) + '_' + PAGE_REV + '_' + Date.now(),
      title: mergedShow.title,
      subtitle: '共 ' + episodes.length + ' 期 · 第 ' + pageNo + ' / ' + totalPages + ' 页' + (fallbackNote ? ' · ' + fallbackNote : ''),
      currentPath: '/show/' + hashId(show.feedUrl) + '/' + Date.now(),
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }

  // ---------- 搜索 / 分类 / 榜单 ----------
  async function buildSearchPage(keyword, page, type) {
    const q = str(keyword).trim();
    const pageNo = Math.max(1, Number(page) || 1);
    const searchType = type === 'episode' ? 'episode' : 'show';
    viewState = { mode: 'search', keyword: q, page: pageNo, feedUrl: '', name: '', searchType: searchType };
    const blocks = [{
      id: 'pod_search_filter', type: 'chips_bar', title: '搜索类型',
      chips: [
        { id: 'pod_sf_show', label: '节目', selected: searchType === 'show', actionId: 'podSearchFilter', payload: { keyword: q, type: 'show', page: 1 } },
        { id: 'pod_sf_episode', label: '单集', selected: searchType === 'episode', actionId: 'podSearchFilter', payload: { keyword: q, type: 'episode', page: 1 } }
      ]
    }];
    let subtitle = '';
    try {
      if (searchType === 'episode') {
        const episodes = await cachedSearch('ep', q, function () { return searchAppleEpisodes(q, 200); });
        const epSlice = episodes;
        currentTracks = epSlice.map(episodeTrack);
        subtitle = '单集 ' + episodes.length + ' 条 · 全部显示';
        if (epSlice.length) {
          blocks.push({
            id: 'pod_search_episodes', type: 'media_list', title: '单集结果（共 ' + episodes.length + ' 条）',
            items: epSlice.map(function (ep, i) { return episodeCard(ep, i); })
          });
        }
      } else {
        const shows = await cachedSearch('show', q, function () { return searchAppleShows(q, 200); });
        const shSlice = shows;
        subtitle = '节目 ' + shows.length + ' 档 · 全部显示';
        if (shSlice.length) {
          blocks.push.apply(blocks, gridBlocks('pod_search_shows', '节目结果（共 ' + shows.length + ' 档）',
            shSlice.map(function (s, i) { return showCard(s, 's' + i); }), 3));
        }
      }
    } catch (error) {
      blocks.push(emptyBlock('搜索失败', String((error && error.message) || error)));
    }
    if (blocks.length === 1) blocks.push(emptyBlock('没搜到「' + q + '」', '换个关键词，或粘贴 Apple 播客链接直接订阅'));
    return {
      id: 'pod_search_' + PAGE_REV, title: '搜索 · ' + q, subtitle: subtitle,
      currentPath: '/search',
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }
  async function buildCategoryPage(categoryId, page) {
    const cat = CATEGORIES.filter(function (c) { return c.id === categoryId; })[0] || CATEGORIES[0];
    viewState = { mode: 'category', keyword: cat.id, page: 1, feedUrl: '', name: cat.label, searchType: 'show' };
    const shows = await searchAppleShows(cat.term, 30).catch(function () { return []; });
    const blocks = [{
      id: 'pod_cat_chips', type: 'chips_bar', title: '分类电台',
      chips: CATEGORIES.map(function (c) {
        return { id: 'pod_cat_' + c.id, label: c.label, selected: c.id === cat.id, actionId: 'podCategory', payload: { categoryId: c.id, page: 1 } };
      })
    }];
    if (shows.length) {
      blocks.push.apply(blocks, gridBlocks('pod_cat_shows', cat.label + '播客',
        shows.map(function (s, i) { return showCard(s, 'c' + i); }), 3));
    } else {
      blocks.push(emptyBlock('这个分类暂时没取到', '稍后刷新试试'));
    }
    return {
      id: 'pod_cat_' + cat.id + '_' + PAGE_REV, title: cat.label + '播客',
      subtitle: shows.length + ' 档节目', currentPath: '/category/' + cat.id,
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }
  async function buildSubsPage() {
    viewState = { mode: 'subs', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    const subs = readSubs();
    const blocks = [];
    if (subs.length) {
      blocks.push.apply(blocks, gridBlocks('pod_subs_grid', '全部订阅（' + subs.length + '）',
        subs.map(function (s, i) { return showCard(s, 'all' + i); }), 3));
      blocks.push({
        id: 'pod_subs_actions', type: 'action_group', title: '订阅管理',
        actions: [{ id: 'podRefreshSubs', label: '刷新全部订阅更新', payload: {} }]
      });
    } else {
      blocks.push(emptyBlock('还没有订阅', '去首页搜节目，或粘贴 Apple 播客 / RSS 链接添加'));
    }
    return {
      id: 'pod_subs_' + PAGE_REV, title: '我的订阅', subtitle: subs.length + ' 档节目',
      currentPath: '/subs',
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }
  function readEpList(key) { const l = kvRead(key, []); return Array.isArray(l) ? l : []; }
  async function buildEpListPage(kind) {
    const isFav = kind === 'fav';
    const key = isFav ? 'podcast.fav-eps.v1' : 'podcast.later-eps.v1';
    const list = readEpList(key);
    viewState = { mode: kind, keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    currentTracks = list.map(function (h) { return episodeTrack(h); });
    return {
      id: 'pod_' + kind + '_' + PAGE_REV, title: isFav ? '收藏单集' : '稍后听',
      subtitle: list.length + ' 期 · 在节目页播放时点「' + (isFav ? '收藏当前播放' : '稍后听当前播放') + '」添加',
      currentPath: '/' + kind,
      headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: list.length ? [{
        id: 'pod_' + kind + '_list', type: 'media_list', title: isFav ? '我收藏的' : '待听队列（点任意一期连播）',
        items: list.map(function (h, i) { return episodeCard(h, i, isFav ? '收藏' : '待听'); })
      }] : [emptyBlock(isFav ? '还没有收藏' : '稍后听是空的', '播放任意一期后，在节目页点添加')]
    };
  }
  async function buildHistoryPage() {
    viewState = { mode: 'history', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    const history = readHistory();
    currentTracks = history.map(function (h) {
      return episodeTrack({
        episodeId: h.episodeId, title: h.title, showTitle: h.showTitle, coverUrl: h.coverUrl,
        audioUrl: h.audioUrl, feedUrl: h.feedUrl, durationMs: h.durationMs, publishedAt: h.playedAt
      });
    });
    return {
      id: 'pod_history_' + PAGE_REV, title: '收听历史',
      subtitle: '本机记录（' + history.length + ' 条）', currentPath: '/history',
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        ...(history.length ? [{ id: 'podClearHistory', label: '清空记录', iconName: 'delete', payload: {} }] : [])
      ],
      blocks: history.length ? [{
        id: 'pod_history_list', type: 'media_list', title: '按播放时间倒序',
        items: history.map(function (h, i) {
          return episodeCard({
            episodeId: h.episodeId, title: h.title, showTitle: h.showTitle, coverUrl: h.coverUrl,
            audioUrl: h.audioUrl, feedUrl: h.feedUrl, durationMs: h.durationMs, publishedAt: h.playedAt
          }, i, '续播');
        })
      }] : [emptyBlock('还没有播放记录', '播过的单集会出现在这里')]
    };
  }


  // ---------- Apple 分类同步 ----------
  const GENRE_CN = {
    '1301': '艺术', '1321': '商业', '1303': '喜剧', '1304': '教育', '1483': '小说',
    '1511': '政府', '1512': '健康与健身', '1487': '历史', '1305': '儿童与家庭',
    '1502': '休闲', '1310': '音乐', '1489': '新闻', '1314': '宗教与灵性',
    '1533': '科学', '1324': '社会与文化', '1545': '体育', '1309': '影视',
    '1318': '科技', '1488': '真实犯罪'
  };
  const SUBGENRE_CN = {
    '1482':'图书','1402':'设计','1459':'时尚与美妆','1306':'美食','1405':'表演艺术','1406':'视觉艺术',
    '1410':'职业','1493':'创业','1412':'投资','1491':'管理','1492':'营销','1494':'非营利',
    '1496':'喜剧访谈','1495':'即兴喜剧','1497':'单口喜剧',
    '1501':'课程','1499':'技巧指南','1498':'语言学习','1500':'自我提升',
    '1486':'喜剧小说','1484':'剧情','1485':'科幻',
    '1513':'替代疗法','1514':'健身','1518':'医学','1517':'心理健康','1515':'营养','1516':'两性',
    '1519':'儿童教育','1521':'育儿','1522':'宠物与动物','1520':'儿童故事',
    '1510':'动画与漫画','1503':'汽车','1504':'航空','1506':'手工','1507':'游戏','1505':'爱好','1508':'家居园艺','1509':'电子游戏',
    '1523':'音乐评论','1524':'音乐史','1525':'音乐访谈',
    '1490':'商业新闻','1526':'每日新闻','1531':'娱乐新闻','1530':'新闻评论','1527':'政治','1529':'体育新闻','1528':'科技新闻',
    '1438':'佛教','1439':'基督教','1463':'印度教','1440':'伊斯兰教','1441':'犹太教','1532':'宗教','1444':'灵性',
    '1538':'天文学','1539':'化学','1540':'地球科学','1541':'生命科学','1536':'数学','1534':'自然科学','1537':'自然','1542':'物理','1535':'社会科学',
    '1543':'纪录片','1302':'个人日志','1443':'哲学','1320':'地方与旅行','1544':'人际关系',
    '1549':'棒球','1548':'篮球','1554':'板球','1560':'梦幻体育','1547':'橄榄球','1553':'高尔夫','1550':'冰球','1552':'英式橄榄球','1551':'跑步','1546':'足球','1558':'游泳','1556':'网球','1557':'排球','1559':'户外荒野','1555':'摔跤',
    '1562':'剧后讨论','1564':'电影史','1565':'电影访谈','1563':'影评','1561':'剧评'
  };
  const GENRE_FALLBACK = Object.keys(GENRE_CN).map(function (id) {
    return { id: id, name: GENRE_CN[id], subgenres: [] };
  });
  const REGIONS = [
    { id: 'cn', label: '中国区', desc: '中文播客为主 · 默认' },
    { id: 'us', label: '美国区', desc: '英文播客最全 · 榜单最活跃' },
    { id: 'jp', label: '日本区', desc: '日语播客' },
    { id: 'gb', label: '英国区', desc: 'BBC 等英式内容' },
    { id: 'hk', label: '中国香港', desc: '繁体中文内容' },
    { id: 'tw', label: '中国台湾', desc: '繁体中文内容' },
    { id: 'au', label: '澳大利亚', desc: '英文播客' },
    { id: 'ca', label: '加拿大', desc: '英文 / 法文播客' },
    { id: 'de', label: '德国', desc: '德语播客' },
    { id: 'fr', label: '法国', desc: '法语播客' },
    { id: 'kr', label: '韩国', desc: '韩语播客' },
    { id: 'sg', label: '新加坡', desc: '英文 / 中文播客' }
  ];
  function regionName(id) {
    const found = REGIONS.filter(function (r) { return r.id === id; })[0];
    return found ? found.label : id;
  }
  async function buildPicksPage() {
    const userPicks = kvRead('podcast.picks-user.v1', []);
    viewState = { mode: 'picks', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    const blocks = userPicks.length ? [{
      id: 'pod_picks_list', type: 'media_list', title: '我选的编辑推荐',
      subtitle: '点按任意一档即可移出 · 最多 12 档',
      items: userPicks.map(function (show, i) {
        return {
          id: 'pod_pick_item_' + i, title: show.title,
          subtitle: [show.author, '点按移出'].filter(Boolean).join(' · '),
          coverUrl: show.coverUrl || undefined,
          actionId: 'podTogglePick', payload: { show: show, fromPicks: true },
          presentation: { coverShape: 'square', badges: [{ text: '我选的' }] }
        };
      })
    }] : [emptyBlock('还没有自选推荐', '首页编辑推荐会先用热门节目填充')];
    return {
      id: 'pod_picks_' + PAGE_REV, title: '编辑推荐管理',
      subtitle: '已选 ' + userPicks.length + ' / 12 档',
      currentPath: '/picks',
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }
  async function buildRegionPage() {
    const current = readRegion();
    viewState = { mode: 'region', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    return {
      id: 'pod_region_' + PAGE_REV, title: '选择内容地区',
      subtitle: '当前：' + regionName(current) + ' · 全站跟随',
      currentPath: '/region',
      headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: [{
        id: 'pod_region_list', type: 'media_list', title: '全部地区',
        items: REGIONS.map(function (r, i) {
          return {
            id: 'pod_region_item_' + r.id, title: r.label, subtitle: r.desc,
            actionId: 'podSetRegion', payload: { region: r.id },
            presentation: { badges: r.id === current ? [{ text: '当前' }] : undefined }
          };
        })
      }, {
        id: 'pod_region_note', type: 'markdown_card', title: '说明',
        markdown: '切换后首页、分类、榜单、搜索同步更新；已订阅节目和收听历史不受影响。',
        bodyMarkdown: '切换后首页、分类、榜单、搜索同步更新；已订阅节目和收听历史不受影响。'
      }]
    };
  }
  function readRegion() {
    const r = kvRead('podcast.region.v1', 'cn');
    return REGIONS.some(function (x) { return x.id === r; }) ? r : 'cn';
  }
  async function fetchGenreTree() {
    const cached = kvRead('podcast.genres.v2', null);
    if (cached && Date.now() - cached.fetchedAt < 7 * 86400000 && cached.genres && cached.genres.length) {
      return cached.genres;
    }
    try {
      const body = await getJson('https://itunes.apple.com/WebObjects/MZStoreServices.woa/ws/genres?id=26');
      const root = (body || {})['26'] || {};
      const genres = Object.keys(root.subgenres || {}).map(function (key) {
        const g = root.subgenres[key];
        return {
          id: str(g.id),
          name: GENRE_CN[str(g.id)] || g.name,
          subgenres: Object.keys(g.subgenres || {}).map(function (k) {
            const sub = g.subgenres[k];
            return { id: str(sub.id), name: SUBGENRE_CN[str(sub.id)] || sub.name };
          })
        };
      });
      if (genres.length) {
        kvWrite('podcast.genres.v2', { fetchedAt: Date.now(), genres: genres });
        return genres;
      }
    } catch (_) {}
    return (cached && cached.genres) || GENRE_FALLBACK;
  }
  function parseChartEntries(body) {
    const entries = (((body || {}).feed || {}).entry) || [];
    return entries.map(function (e) {
      const link = ((e.link || {}).attributes || {}).href || '';
      const idMatch = /id(\d+)/.exec(link);
      const images = e['im:image'] || [];
      return {
        id: idMatch ? idMatch[1] : hashId(((e['im:name'] || {}).label) || ''),
        title: stripHtml(((e['im:name'] || {}).label) || ''),
        author: stripHtml(((e['im:artist'] || {}).label) || ''),
        coverUrl: str((images[images.length - 1] || {}).label).replace(/\/\d+x\d+bb\./, '/200x200bb.'),
        genre: stripHtml((((e.category || {}).attributes || {}).label) || ''),
        feedUrl: '',
        appleUrl: link,
        episodeCount: 0
      };
    }).filter(function (s) { return s.title; });
  }
  async function fetchGenreChart(genreId, region, limit) {
    const cacheKey = 'podcast.chart2.' + region + '.' + genreId;
    const cached = kvRead(cacheKey, null);
    if (cached && Date.now() - cached.fetchedAt < 3600000 && cached.shows && cached.shows.length) {
      return { shows: cached.shows, fetchedAt: cached.fetchedAt };
    }
    const url = 'https://itunes.apple.com/' + region + '/rss/toppodcasts/limit=' + (limit || 50) +
      (genreId ? '/genre=' + genreId : '') + '/json';
    let body;
    try { body = await getJson(url); } catch (e) {
      if (cached && cached.shows) return { shows: cached.shows, fetchedAt: cached.fetchedAt };
      throw e;
    }
    const shows = parseChartEntries(body);
    if (shows.length) kvWrite(cacheKey, { fetchedAt: Date.now(), shows: shows });
    return { shows: shows, fetchedAt: Date.now() };
  }
  async function buildDiscoverPage(genreId, regionInput, pageInput) {
    const region = regionInput || readRegion();
    const pair = await Promise.all([
      withTimeout(fetchGenreTree(), 6000, GENRE_FALLBACK),
      withTimeout(fetchGenreChart(str(genreId || ''), region, 200), 8000, { shows: [], fetchedAt: 0 })
    ]);
    const genres = pair[0];
    let active = genres.filter(function (g) { return g.id === str(genreId); })[0] || null;
    let activeSub = null;
    if (!active && genreId) {
      genres.forEach(function (g) {
        (g.subgenres || []).forEach(function (sub) {
          if (sub.id === str(genreId)) { active = g; activeSub = sub; }
        });
      });
    }
    viewState = { mode: 'discover', keyword: active ? active.id : '', page: 1, feedUrl: '', name: active ? active.name : '分类发现', searchType: 'show' };
    const chart = pair[1];
    const regionLabel = (REGIONS.filter(function (r) { return r.id === region; })[0] || {}).label || region;
    const updated = chart.fetchedAt ? new Date(chart.fetchedAt) : null;
    const updatedText = updated ? ('更新于 ' + updated.getHours() + ':' + String(updated.getMinutes()).padStart(2, '0')) : '';
    const popularity = ['1324', '1321', '1303', '1318', '1489', '1487', '1512', '1304', '1488', '1301', '1483', '1310', '1545', '1309', '1533', '1502', '1305', '1314', '1511'];
    const sortedGenres = genres.slice().sort(function (a, b) {
      return popularity.indexOf(a.id) - popularity.indexOf(b.id);
    });
    if (active) {
      const recent = kvRead('podcast.recent-genres.v1', []).filter(function (id) { return id !== active.id; });
      recent.unshift(active.id);
      kvWrite('podcast.recent-genres.v1', recent.slice(0, 6));
    }
    const blocks = [];
    const recentIds = kvRead('podcast.recent-genres.v1', []);
    const recentGenres = recentIds.map(function (id) {
      return genres.filter(function (g) { return g.id === id; })[0];
    }).filter(Boolean);
    if (recentGenres.length && !active) {
      blocks.push({
        id: 'pod_discover_recent', type: 'chips_bar', title: '最近逛过',
        chips: recentGenres.map(function (g) {
          return { id: 'pod_recent_genre_' + g.id, label: g.name, actionId: 'podDiscover', payload: { genreId: g.id, region: region } };
        })
      });
    }
    blocks.push({
      id: 'pod_discover_genres', type: 'chips_bar',
      title: '全部分类（与 Apple 播客同步）',
      chips: [{ id: 'pod_genre_all', label: '全部', selected: !active, actionId: 'podDiscover', payload: { genreId: '', region: region } }]
        .concat(sortedGenres.map(function (g) {
          return {
            id: 'pod_genre_chip_' + g.id, label: g.name,
            selected: Boolean(active && active.id === g.id),
            actionId: 'podDiscover', payload: { genreId: g.id, region: region }
          };
        }))
    });
    if (!active) {
      const hotIds = popularity.slice(0, 6);
      const covers = await withTimeout(Promise.all(hotIds.map(async function (gid) {
        const cacheKey = 'podcast.genre-cover.' + region + '.' + gid;
        const cached = kvRead(cacheKey, null);
        if (cached && Date.now() - cached.fetchedAt < 86400000) return cached.item;
        try {
          const result = await fetchGenreChart(gid, region, 10);
          const top = result.shows[0];
          if (!top) return null;
          const genre = genres.filter(function (g) { return g.id === gid; })[0];
          const item = {
            id: 'pod_hot_genre_' + gid, title: genre ? genre.name : gid,
            subtitle: '榜首 · ' + top.title, coverUrl: top.coverUrl || undefined,
            actionId: 'podDiscover', payload: { genreId: gid, region: region },
            presentation: { coverShape: 'square', badges: [{ text: '热门' }] }
          };
          kvWrite(cacheKey, { fetchedAt: Date.now(), item: item });
          return item;
        } catch (_) { return cached ? cached.item : null; }
      })), 5000, []);
      const hotItems = (covers || []).filter(Boolean);
      if (hotItems.length) blocks.push(shelf('pod_discover_hot', '热门分类', hotItems));
    }
    if (active && active.subgenres.length) {
      blocks.push({
        id: 'pod_discover_subgenres', type: 'chips_bar',
        title: active.name + (activeSub ? ' · ' + activeSub.name : '') + ' · 子分类',
        chips: [{ id: 'pod_subgenre_all', label: '全部' + active.name, selected: !activeSub, actionId: 'podDiscover', payload: { genreId: active.id, region: region } }]
          .concat(active.subgenres.map(function (sub) {
            return { id: 'pod_subgenre_' + sub.id, label: sub.name, selected: Boolean(activeSub && activeSub.id === sub.id), actionId: 'podDiscover', payload: { genreId: sub.id, region: region } };
          }))
      });
    }
    if (active && chart.shows.length) {
      const extra = await withTimeout(cachedSearch('tail', active.name, function () { return searchAppleShows(active.name, 50); }), 2500, []);
      const seenTitles = {};
      chart.shows.forEach(function (sh) { seenTitles[sh.title] = 1; });
      (extra || []).forEach(function (sh) {
        if (sh.title && !seenTitles[sh.title]) { seenTitles[sh.title] = 1; chart.shows.push(sh); }
      });
    }
    if (chart.shows.length) {
      const pageSize = 30;
      const totalPages = Math.max(1, Math.ceil(chart.shows.length / pageSize));
      const pageNo = Math.min(Math.max(1, Number(pageInput) || 1), totalPages);
      viewState.page = pageNo;
      const start = (pageNo - 1) * pageSize;
      blocks.push({
        id: 'pod_discover_chart', type: 'media_list',
        title: (active ? active.name : '全部') + ' · ' + regionLabel + '热门榜（共 ' + chart.shows.length + ' 档）',
        subtitle: updatedText + ' · 第 ' + pageNo + ' / ' + totalPages + ' 页',
        items: chart.shows.slice(start, start + pageSize).map(function (s, i) {
          const rank = start + i;
          const card = showCard(s, 'dc' + rank, rank < 3 ? 'No.' + (rank + 1) : undefined);
          card.subtitle = 'No.' + (rank + 1) + ' · ' + card.subtitle;
          return card;
        })
      });
      if (totalPages > 1) {
        blocks.push(pagerChips('pod_discover_pager', pageNo, totalPages, 'podDiscoverPage',
          { genreId: active ? active.id : str(genreId || ''), region: region }));
      }
    } else {
      blocks.push(emptyBlock('这个分类的榜单暂时没取到', '稍后刷新试试'));
    }
    return {
      id: 'pod_discover_' + (active ? active.id : 'all') + '_' + region + '_' + PAGE_REV,
      title: active ? active.name + '播客' : '分类发现',
      subtitle: regionLabel + ' · 共 ' + chart.shows.length + ' 档 · ' + updatedText,
      currentPath: '/discover',
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }

  // ---------- 订阅库 ----------
  function readGroups() {
    const list = kvRead('podcast.groups.v1', []);
    return Array.isArray(list) ? list : [];
  }
  function playedEpisodeIds() {
    const set = {};
    readHistory().forEach(function (h) { set[h.episodeId] = true; });
    return set;
  }
  function subUnplayed(sub) {
    const cached = cachedFeed(sub.feedUrl);
    if (!cached || !cached.episodes) return { count: 0, latestAt: 0, episodes: [] };
    const played = playedEpisodeIds();
    const readUpTo = Number(sub.readUpTo || 0);
    const unplayed = cached.episodes.filter(function (ep) {
      return !played[ep.episodeId] && (ep.publishedAt || 0) > readUpTo;
    });
    return {
      count: unplayed.length,
      latestAt: cached.episodes[0] ? (cached.episodes[0].publishedAt || 0) : 0,
      episodes: unplayed
    };
  }
  function buildOpml(subs) {
    const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<opml version="1.0">',
      '  <head><title>声浪播客订阅</title></head>', '  <body>'];
    subs.forEach(function (s) {
      lines.push('    <outline text="' + s.title.replace(/"/g, '&quot;') + '" type="rss" xmlUrl="' + s.feedUrl + '"/>');
    });
    lines.push('  </body>', '</opml>');
    return lines.join('\n');
  }
  function parseImportText(text) {
    const items = [];
    const seen = {};
    const outlineRe = /<outline[^>]*>/gi;
    let m;
    while ((m = outlineRe.exec(text)) !== null) {
      const tag = m[0];
      const url = (/xmlUrl=["']([^"']+)["']/i.exec(tag) || [])[1];
      if (!url || seen[url]) continue;
      seen[url] = true;
      items.push({ title: decodeEntities((/text=["']([^"']*)["']/i.exec(tag) || [])[1] || ''), feedUrl: decodeEntities(url) });
    }
    if (!items.length) {
      (str(text).match(/https?:\/\/\S+/g) || []).forEach(function (url) {
        const clean = url.replace(/[<>"')\]]+$/, '');
        if (!seen[clean]) { seen[clean] = true; items.push({ title: '', feedUrl: clean }); }
      });
    }
    return items;
  }

  async function buildSubsLibraryPage(sortInput, groupInput) {
    const sort = sortInput || 'recent';
    const group = groupInput || '';
    viewState = { mode: 'subs', keyword: sort, page: 1, feedUrl: '', name: group, searchType: 'show' };
    let subs = readSubs().map(function (s) {
      const info = subUnplayed(s);
      return Object.assign({}, s, { unplayed: info.count, latestAt: info.latestAt });
    });
    const totalUnplayed = subs.reduce(function (n, s) { return n + s.unplayed; }, 0);
    if (group) subs = subs.filter(function (s) { return (s.group || '') === group; });
    if (sort === 'unplayed') subs.sort(function (a, b) { return b.unplayed - a.unplayed; });
    else if (sort === 'name') subs.sort(function (a, b) { return str(a.title).localeCompare(str(b.title), 'zh'); });
    else subs.sort(function (a, b) {
      return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.latestAt || b.addedAt || 0) - (a.latestAt || a.addedAt || 0);
    });
    const groups = readGroups();
    const blocks = [
      {
        id: 'pod_subs_sort', type: 'chips_bar', title: '排序',
        chips: [
          { id: 'pod_sort_recent', label: '最近更新', selected: sort === 'recent', actionId: 'podSubsSort', payload: { sort: 'recent', group: group } },
          { id: 'pod_sort_unplayed', label: '未听最多', selected: sort === 'unplayed', actionId: 'podSubsSort', payload: { sort: 'unplayed', group: group } },
          { id: 'pod_sort_name', label: '名称', selected: sort === 'name', actionId: 'podSubsSort', payload: { sort: 'name', group: group } }
        ]
      },
      {
        id: 'pod_subs_groups', type: 'chips_bar', title: '我的分组',
        chips: [{ id: 'pod_group_all', label: '全部', selected: !group, actionId: 'podSubsSort', payload: { sort: sort, group: '' } }]
          .concat(groups.map(function (g, i) {
            return { id: 'pod_group_' + i, label: g, selected: group === g, actionId: 'podSubsSort', payload: { sort: sort, group: g } };
          }))
          .concat([{ id: 'pod_group_new', label: '+ 新建分组', actionId: 'podNewGroup', payload: {} }])
      }
    ];
    if (subs.length) {
      blocks.push({
        id: 'pod_subs_list', type: 'media_list',
        title: (group || '全部订阅') + '（' + subs.length + ' 档）',
        subtitle: '未听 ' + totalUnplayed + ' 期',
        items: subs.map(function (s, i) {
          const card = showCard(s, 'lib' + i, s.unplayed ? s.unplayed + ' 期未听' : '已听完');
          card.subtitle = [s.latestAt ? formatDate(s.latestAt) + '更新' : '', s.group || '', s.author || '']
            .filter(Boolean).join(' · ');
          return card;
        })
      });
      blocks.push({
        id: 'pod_subs_manage', type: 'action_group', title: '订阅管理',
        actions: [
          { id: 'podPlayUnplayed', label: '未听队列连播（' + totalUnplayed + ' 期）', payload: {} },
          { id: 'podRefreshSubs', label: '刷新全部订阅更新', payload: {} },
          { id: 'podImportPage', label: '导入订阅（OPML / 批量链接）', payload: {} },
          { id: 'podExportPage', label: '导出订阅 OPML', payload: {} }
        ]
      });
    } else {
      blocks.push(emptyBlock(group ? '这个分组还没有订阅' : '还没有订阅', '去分类发现或搜索里订一档，或导入 OPML'));
      blocks.push({
        id: 'pod_subs_manage', type: 'action_group', title: '订阅管理',
        actions: [
          { id: 'podDiscover', label: '去分类发现', payload: { genreId: '', region: readRegion() } },
          { id: 'podImportPage', label: '导入订阅（OPML / 批量链接）', payload: {} }
        ]
      });
    }
    return {
      id: 'pod_subs_lib_' + PAGE_REV, title: '订阅库',
      subtitle: readSubs().length + ' 档节目 · 未听 ' + totalUnplayed + ' 期',
      currentPath: '/subs',
      headerActions: [
        { id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' },
        { id: 'podGoHome', label: '首页', iconName: 'home', payload: {} }
      ],
      blocks: blocks
    };
  }
  async function buildSubSettingsPage(feedUrl) {
    const sub = readSubs().filter(function (s) { return s.feedUrl === feedUrl; })[0];
    if (!sub) return buildSubsLibraryPage('recent', '');
    const info = subUnplayed(sub);
    const groups = readGroups();
    const speeds = ['1x', '1.25x', '1.5x', '2x'];
    return {
      id: 'pod_sub_settings_' + PAGE_REV, title: '订阅设置',
      subtitle: sub.title, currentPath: '/subs/settings',
      headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: [
        {
          id: 'pod_set_hero', type: 'hero_banner', title: sub.title,
          subtitle: '未听 ' + info.count + ' 期',
          items: [{
            id: 'pod_set_hero_item', type: 'hero_banner', title: sub.title,
            subtitle: [sub.author, sub.group].filter(Boolean).join(' · '),
            coverUrl: sub.coverUrl || undefined,
            actionId: 'podOpenShow', payload: { show: sub },
            presentation: { badges: [{ text: sub.pinned ? '已置顶' : '已订阅' }] }
          }]
        },
        {
          id: 'pod_set_speed', type: 'chips_bar', title: '倍速偏好（记录，播放时按宿主倍速）',
          chips: speeds.map(function (sp) {
            return { id: 'pod_speed_' + sp, label: sp, selected: (sub.speed || '1x') === sp, actionId: 'podSetSubPref', payload: { feedUrl: feedUrl, key: 'speed', value: sp } };
          })
        },
        {
          id: 'pod_set_skip', type: 'chips_bar', title: '跳过片头偏好（记录）',
          chips: [0, 15, 30, 60].map(function (sec) {
            return { id: 'pod_skip_' + sec, label: sec ? sec + ' 秒' : '不跳过', selected: Number(sub.skipIntro || 0) === sec, actionId: 'podSetSubPref', payload: { feedUrl: feedUrl, key: 'skipIntro', value: sec } };
          })
        },
        {
          id: 'pod_set_group', type: 'chips_bar', title: '分组',
          chips: [{ id: 'pod_set_group_none', label: '未分组', selected: !sub.group, actionId: 'podSetSubPref', payload: { feedUrl: feedUrl, key: 'group', value: '' } }]
            .concat(groups.map(function (g, i) {
              return { id: 'pod_set_group_' + i, label: g, selected: sub.group === g, actionId: 'podSetSubPref', payload: { feedUrl: feedUrl, key: 'group', value: g } };
            }))
        },
        {
          id: 'pod_set_actions', type: 'action_group', title: '数据',
          actions: [
            { id: 'podSetSubPref', label: sub.pinned ? '取消置顶' : '置顶订阅', payload: { feedUrl: feedUrl, key: 'pinned', value: !sub.pinned } },
            { id: 'podMarkAllPlayed', label: '标记全部已听', payload: { feedUrl: feedUrl } },
            { id: 'podOpenShow', label: '打开节目页', payload: { show: sub } },
            { id: 'podUnsubscribe', label: '取消订阅', payload: { feedUrl: feedUrl } }
          ]
        }
      ]
    };
  }
  async function buildImportPage() {
    viewState = { mode: 'import', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
    return {
      id: 'pod_import_' + PAGE_REV, title: '导入订阅', currentPath: '/subs/import',
      subtitle: '粘贴 OPML 内容或多个 RSS / Apple 播客链接',
      headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: [
        {
          id: 'pod_import_input', type: 'prompt_input', title: '粘贴导入内容',
          placeholder: 'OPML 全文，或一行一个 RSS / Apple 播客链接',
          submitActionId: 'podImportSubmit', submitLabel: '导入'
        },
        {
          id: 'pod_import_help', type: 'markdown_card', title: '怎么导出 OPML',
          markdown: '在小宇宙、Apple 播客替代客户端、Pocket Casts 等 App 的设置里找「导出订阅 / OPML」，把文件内容粘贴到上面即可。已订阅的会自动跳过。',
          bodyMarkdown: '在其他播客 App 的设置里找「导出订阅 / OPML」，把文件内容粘贴到上面即可。已订阅的会自动跳过。'
        }
      ]
    };
  }
  async function buildExportPage() {
    const subs = readSubs();
    const opml = buildOpml(subs);
    return {
      id: 'pod_export_' + PAGE_REV, title: '导出订阅', currentPath: '/subs/export',
      subtitle: subs.length + ' 档节目 · OPML',
      headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: [{
        id: 'pod_export_opml', type: 'markdown_card', title: 'OPML 内容（长按复制）',
        markdown: '```xml\n' + opml + '\n```',
        bodyMarkdown: '```xml\n' + opml + '\n```'
      }]
    };
  }
  async function buildNewGroupPage() {
    return {
      id: 'pod_new_group_' + PAGE_REV, title: '新建分组', currentPath: '/subs/new-group',
      headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
      blocks: [{
        id: 'pod_new_group_input', type: 'prompt_input', title: '分组名称',
        placeholder: '例如：通勤听 / 睡前 / 周末长听',
        submitActionId: 'podNewGroupSubmit', submitLabel: '创建'
      }]
    };
  }

  // ---------- 链接解析 ----------
  async function resolveInputLink(input) {
    const text = str(input).trim();
    const appleMatch = /podcasts\.apple\.com\/[^\s]*?\/id(\d+)/i.exec(text) || /[?&]i=(\d+)/.exec(text);
    if (appleMatch && /apple\.com/i.test(text)) {
      const show = await lookupAppleShow(appleMatch[1]);
      if (show && show.feedUrl) return show;
      throw new Error('这个 Apple 播客链接没有公开 RSS，可能是订阅专享节目');
    }
    if (/^https?:\/\/\S+$/i.test(text)) {
      const data = await fetchFeed(text, false);
      return Object.assign({}, data.show, { feedUrl: text });
    }
    return null;
  }
  async function refreshAllSubs() {
    const subs = readSubs();
    let ok = 0;
    const queue = subs.slice();
    async function worker() {
      while (queue.length) {
        const sub = queue.shift();
        try { await fetchFeed(sub.feedUrl, true); ok++; } catch (_) {}
      }
    }
    await withTimeout(Promise.all([worker(), worker(), worker()]), 10000, null);
    return ok;
  }

  // ---------- 插件对象 ----------
  const plugin = {
    async onActivate() {
      log('info', '声浪播客插件 1.1.0 已加载（build 20261217-0200）');
      viewState = { mode: 'home', keyword: '', page: 1, feedUrl: '', name: '', searchType: 'show' };
      return { ok: true };
    },
    async onSettingsChanged() {},
    async testConnection() {
      try {
        const chart = await fetchChart(5);
        return { ok: chart.length > 0, message: 'Apple 播客目录正常，榜单返回 ' + chart.length + ' 档' };
      } catch (error) {
        return { ok: false, message: '连接失败：' + String((error && error.message) || error) };
      }
    },
    async getHotSearch() {
      return { words: readSearchHistory().slice(0, 8).map(function (w) { return { keyword: w, subtitle: null, badge: null }; }) };
    },
    async getSearchTips(args) {
      const q = str(args && args.query).toLowerCase();
      const history = readSearchHistory().filter(function (w) { return !q || w.toLowerCase().indexOf(q) !== -1; });
      return { tips: history.slice(0, 8) };
    },
    async getHomeSections() {
      return buildHomeBlocks();
    },
    async getLibraryPage(args) {
      const path = str(args && args.path);
      if (path === '/home') return buildHomePage();
      if (path === '/subs') return buildSubsLibraryPage(viewState.keyword || 'recent', viewState.name || '');
      if (path === '/history') return buildHistoryPage();
      if ((!path || path === '/') && !(args && args.filterChipId) && viewState.mode === 'home') return buildHomePage();
      if (viewState.mode === 'show' && viewState.feedUrl) {
        return buildShowPage({ feedUrl: viewState.feedUrl, title: viewState.name }, viewState.page);
      }
      if (viewState.mode === 'search' && viewState.keyword) return buildSearchPage(viewState.keyword, viewState.page, viewState.searchType);
      if (viewState.mode === 'category' && viewState.keyword) return buildCategoryPage(viewState.keyword, 1);
      if (viewState.mode === 'subs') return buildSubsLibraryPage(viewState.keyword || 'recent', viewState.name || '');
      if (viewState.mode === 'history') return buildHistoryPage();
      return buildHomePage();
    },
    async getLyrics() { return null; },
    async getPlaylists() { return []; },
    async getPlaylistTracks() { return { tracks: [], hasMore: false }; },
    async search(args) {
      const query = str(args && args.query).trim();
      const type = str(args && args.type, 'song').toLowerCase();
      const pageSize = Math.max(1, Math.min(30, Number(args && (args.limit || args.pageSize)) || 30));
      log('info', 'search args ' + JSON.stringify(args || {}));
      const offset = Math.max(0, Number(args && args.offset) || ((Math.max(1, Number(args && args.page) || 1) - 1) * pageSize));
      if (!query) return { tracks: [], albums: [], artists: [], total: 0, hasMore: false };
      if (type === 'playlist' || type === 'album' || type === 'sheet') {
        const allShows = await cachedSearch('show', query, function () { return searchAppleShows(query, 200); });
        const shows = allShows.slice(offset, offset + pageSize);
        const albums = shows.map(function (s) {
          return {
            id: SOURCE + ':show:' + s.id, sourceId: SOURCE, title: s.title,
            artist: s.author, coverUrl: s.coverUrl, trackCount: s.episodeCount,
            pluginExtra: { feedUrl: s.feedUrl, show: s }
          };
        });
        return { albums: albums, total: allShows.length, hasMore: offset + pageSize < allShows.length };
      }
      if (type === 'artist' || type === 'author') {
        const shows = await cachedSearch('show', query, function () { return searchAppleShows(query, 200); });
        const seen = {};
        const artists = [];
        shows.forEach(function (s) {
          if (s.author && !seen[s.author]) {
            seen[s.author] = true;
            artists.push({ id: SOURCE + ':author:' + hashId(s.author), sourceId: SOURCE, name: s.author, artist: s.author, coverUrl: s.coverUrl });
          }
        });
        return { artists: artists.slice(offset, offset + pageSize), total: artists.length, hasMore: offset + pageSize < artists.length };
      }
      const allEpisodes = await cachedSearch('ep', query, function () { return searchAppleEpisodes(query, 200); });
      const tracks = allEpisodes.slice(offset, offset + pageSize).map(episodeTrack);
      return { tracks: tracks, total: allEpisodes.length, hasMore: offset + pageSize < allEpisodes.length };
    },
    async getSupportedQualities() {
      return {
        activeScriptName: '播客 RSS 直链',
        platformPreferences: { podcast: '直链' },
        bySource: { podcast: [{ id: '直链', label: '原始直链', description: '节目服务器原始音频' }] }
      };
    },
    async resolveStream(args) {
      const track = (args && args.track) || null;
      const url = track && track.pluginExtra ? str(track.pluginExtra.audioUrl) : '';
      if (!url) return null;
      const mime = /\.mp3(?:\?|$)/i.test(url) ? 'audio/mpeg'
        : /\.m4a|\.aac(?:\?|$)/i.test(url) ? 'audio/mp4' : 'audio/mpeg';
      return {
        url: url,
        headers: { 'User-Agent': UA },
        quality: '直链',
        requestedQuality: '直链',
        mimeType: mime,
        contentType: mime,
        fileExtension: mime === 'audio/mp4' ? 'm4a' : 'mp3',
        downloadUrl: url,
        directDownloadUrl: url,
        downloadHeaders: { 'User-Agent': UA },
        expiresAtMs: Date.now() + 24 * 3600 * 1000,
        cacheKey: 'pod_' + str(track.pluginExtra.episodeId || hashId(url)), isLive: !!track.pluginExtra.isLive, live: !!track.pluginExtra.isLive
      };
    },
    async onScrobble(args) {
      const track = (args && args.track) || null;
      if (track) {
        recordHistory(track);
        const pos = Number((args && (args.positionMs || args.playedMs || args.currentTimeMs || args.position)) || 0);
        if (pos > 5000) {
          const list = readHistory();
          if (list[0]) { list[0].positionMs = pos; kvWrite(HISTORY_KEY, list); }
        }
      }
      return { ok: true };
    },
    async invokeAction(args) {
      let actionId = str(args && args.actionId);
      const payload = (args && args.payload) || {};

      if (actionId === 'podGoBack') {
        const previous = navigationStack.pop();
        if (!previous || previous.mode === 'home') return { page: await buildHomePage(), replacePage: true };
        let page;
        if (previous.mode === 'show') page = await buildShowPage({ feedUrl: previous.feedUrl, title: previous.name }, previous.page);
        else if (previous.mode === 'search') page = await buildSearchPage(previous.keyword, previous.page, previous.searchType);
        else if (previous.mode === 'category') page = await buildCategoryPage(previous.keyword, 1);
        else if (previous.mode === 'subs') page = await buildSubsLibraryPage(previous.keyword || 'recent', previous.name || '');
        else if (previous.mode === 'history') page = await buildHistoryPage();
        else page = await buildHomePage();
        return { page: page, replacePage: true };
      }
      if (actionId === 'podGoHome') {
        navigationStack.length = 0;
        return { page: await buildHomePage(!!payload.force), replacePage: true };
      }
      if (actionId === 'podSearchSubmit') {
        const q = str(payload.query || payload.input || payload.text || payload.value || payload.keyword).trim();
        if (!q) return { toast: '请输入节目名，或粘贴 Apple 播客 / RSS 链接' };
        pushNavigationState();
        if (/^https?:\/\//i.test(q)) {
          try {
            const show = await resolveInputLink(q);
            if (show) return { page: await buildShowPage(show, 1) };
          } catch (error) {
            return { toast: String((error && error.message) || error) };
          }
        }
        recordSearchHistory(q);
        return { page: await buildSearchPage(q, 1, payload.type) };
      }
      if (actionId === 'podSearchFilter') {
        return { page: await buildSearchPage(payload.keyword, payload.page, payload.type) };
      }
      if (actionId === 'podClearSearchHistory') {
        try { host.storage.kvDelete(SEARCH_HISTORY_KEY); } catch (_) {}
        clearHomeSnapshots();
        return { toast: '已清除搜索记录', refreshView: true };
      }
      if (actionId === 'podCategory') {
        pushNavigationState();
        const cat = CATEGORIES.filter(function (c) { return c.id === payload.categoryId; })[0];
        if (cat && cat.genreId) return { page: await buildDiscoverPage(cat.genreId, readRegion()) };
        return { page: await buildCategoryPage(payload.categoryId, 1) };
      }
      if (actionId === 'podSetEpOrder') {
        kvWrite('podcast.ep-order.' + hashId(payload.show.feedUrl), payload.order);
        return { page: await buildShowPage(payload.show, 1) };
      }
      if (actionId === 'podShowSearchPage') {
        pushNavigationState();
        return { replacePage: true, page: {
          id: 'pod_show_search_' + PAGE_REV, title: '节目内搜索',
          subtitle: (payload.show && payload.show.title) || '',
          currentPath: '/show-search/' + Date.now(),
          headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
          blocks: [{
            id: 'pod_show_search_input', type: 'prompt_input', title: '搜单集标题',
            placeholder: '输入关键词，如 创业、访谈、嘉宾名',
            submitActionId: 'podShowSearch', submitLabel: '搜索',
            payload: { show: payload.show }
          }]
        } };
      }
      if (actionId === 'podShowSearch') {
        const kw = str(payload.query || payload.keyword || payload.text || '').trim();
        if (!kw) return { toast: '请输入关键词' };
        let data = null;
        try { data = await fetchFeed(payload.show.feedUrl, false); } catch (_) {}
        let eps = data ? data.episodes : [];
        if (!eps.length) {
          const found = await withTimeout(searchAppleEpisodes(payload.show.title, 200), 8000, []);
          eps = found.filter(function (ep) { return ep.showTitle === payload.show.title; });
          eps.forEach(function (ep) { ep.feedUrl = payload.show.feedUrl; ep.showTitle = payload.show.title; });
        }
        const total = eps.length;
        const hits = eps.map(function (ep, i) { return { ep: ep, epNo: titleEpNo(ep.title) || (total - i) }; })
          .filter(function (x) { return x.ep.title.indexOf(kw) >= 0; });
        currentTracks = hits.map(function (x) { return episodeTrack(x.ep); });
        return { replacePage: true, page: {
          id: 'pod_show_search_result_' + PAGE_REV, title: '搜索「' + kw + '」',
          subtitle: payload.show.title + ' · 找到 ' + hits.length + ' 期',
          currentPath: '/show-search-result/' + Date.now(),
          headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
          blocks: hits.length ? [{
            id: 'pod_show_search_hits', type: 'media_list', title: '匹配单集',
            items: hits.slice(0, 50).map(function (x, i) { return episodeCard(x.ep, i, undefined, x.epNo); })
          }] : [emptyBlock('没找到相关单集', '换个关键词试试')]
        } };
      }
      if (actionId === 'podShowFind') {
        const raw = str(payload.query || payload.keyword || payload.text || payload.value || '').trim();
        if (!raw) return { toast: '输集号或关键词' };
        payload.query = raw;
        actionId = /^\d+$/.test(raw) ? 'podJumpEpisode' : 'podShowSearch';
        if (actionId === 'podShowSearch') {
          // handled by re-dispatch below
          return await plugin.invokeAction({ actionId: 'podShowSearch', payload: payload });
        }
      }
      if (actionId === 'podJumpPage') {
        pushNavigationState();
        return { replacePage: true, page: {
          id: 'pod_jump_' + PAGE_REV, title: '输入集号播放',
          subtitle: (payload.show && payload.show.title) || '',
          currentPath: '/jump',
          headerActions: [{ id: 'podGoBack', label: '返回上一级', iconName: 'arrow_left' }],
          blocks: [{
            id: 'pod_jump_input', type: 'prompt_input', title: '输入集号直接播放',
            placeholder: '如 40（共 ' + (payload.total || '') + ' 期）',
            submitActionId: 'podShowFind', submitLabel: '查找',
            payload: { show: payload.show, total: payload.total, order: payload.order }
          }]
        } };
      }
      if (actionId === 'podJumpEpisode') {
        const raw = str(payload.query || payload.keyword || payload.text || payload.value || '');
        const num = parseInt(raw.replace(/[^0-9]/g, ''), 10);
        if (!num || num < 1) return { toast: '请输入集号数字，如 40' };
        let data = null;
        try { data = await fetchFeed(payload.show.feedUrl, false); } catch (_) {}
        let eps = data ? data.episodes : [];
        if (!eps.length) {
          const found = await withTimeout(searchAppleEpisodes(payload.show.title, 200), 8000, []);
          eps = found.filter(function (ep) { return ep.showTitle === payload.show.title; })
            .sort(function (a, b) { return (b.publishedAt || 0) - (a.publishedAt || 0); });
          eps.forEach(function (ep) { ep.feedUrl = payload.show.feedUrl; ep.showTitle = payload.show.title; });
        }
        if (!eps.length) return { toast: '单集没取到，稍后再试' };
        const total = eps.length;
        const target = Math.min(num, total);
        const ordered = payload.order === 'asc' ? eps.slice().reverse() : eps;
        let pos = ordered.findIndex(function (ep) { return titleEpNo(ep.title) === num; });
        if (pos < 0) pos = payload.order === 'asc' ? target - 1 : total - target;
        const queue = eps.slice().reverse().map(episodeTrack);
        const qPos = queue.findIndex(function (t) { return (t.pluginExtra || {}).episodeId === episodeTrack(ordered[pos]).pluginExtra.episodeId; });
        const jumpNote = await prepareFirstTrack(queue, qPos >= 0 ? qPos : 0);
        currentTracks = queue;
        if (queue[qPos]) recordHistory(queue[qPos]);
        const hit = ordered[pos];
        const actualNo = hit ? (titleEpNo(hit.title) || (payload.order === 'asc' ? pos + 1 : total - pos)) : num;
        const clamped = num > total && actualNo !== num;
        const targetPage = Math.floor(pos / 30) + 1;
        const showPage = await buildShowPage(payload.show, targetPage);
        return { toast: (clamped ? '共' + total + '期，已播最接近的' : '▶ ') + '第' + actualNo + '期：' + (hit ? hit.title : '') + jumpNote, playTracks: queue, startIndex: qPos >= 0 ? qPos : 0, page: showPage, replacePage: true };
      }
      if (actionId === 'podRandom') {
        pushNavigationState();
        const chart = await fetchChart(25).catch(function () { return []; });
        if (!chart.length) return { toast: '榜单暂时没取到，稍后再试' };
        const pick = chart[Math.floor(Math.random() * chart.length)];
        return { page: await buildShowPage(pick, 1) };
      }
      if (actionId === 'podOpenShow') {
        pushNavigationState();
        return { page: await buildShowPage(payload.show || payload, 1) };
      }
      if (actionId === 'podShowPage') {
        return { page: await buildShowPage(payload.show, payload.page) };
      }
      if (actionId === 'podRefreshShow') {
        if (payload.show && payload.show.feedUrl) delete feedMemCache[payload.show.feedUrl];
        return { page: await buildShowPage(payload.show, payload.page || 1) };
      }
      if (actionId === 'podOpenHost') {
        navigationStack.push(Object.assign({}, viewState));
        return { page: await buildHostPage(payload.author) };
      }
      if (actionId === 'podSubscribeAll') {
        const list = payload.shows || [];
        const subs = readSubs();
        let added = 0;
        list.forEach(function (show) {
          if (show.feedUrl && !subs.some(function (x) { return x.feedUrl === show.feedUrl; })) {
            subs.unshift({
              id: show.id || hashId(show.feedUrl), title: show.title, author: show.author || '',
              coverUrl: show.coverUrl || '', genre: show.genre || '', feedUrl: show.feedUrl,
              appleUrl: show.appleUrl || '', episodeCount: show.episodeCount || 0, addedAt: Date.now(), readUpTo: Date.now()
            });
            added++;
          }
        });
        writeSubs(subs);
        return { toast: added ? ('已订阅 ' + added + ' 档节目') : '旗下节目都已订阅', refreshView: true };
      }
      if (actionId === 'podSubscribe') {
        const show = await resolveShowFeed(payload.show || {});
        if (!show || !show.feedUrl) return { toast: '这个节目没有公开 RSS，无法订阅' };
        const subs = readSubs();
        if (!subs.some(function (s) { return s.feedUrl === show.feedUrl; })) {
          subs.unshift({
            id: show.id || hashId(show.feedUrl), title: show.title, author: show.author || '',
            coverUrl: show.coverUrl || '', genre: show.genre || '', feedUrl: show.feedUrl,
            appleUrl: show.appleUrl || '', episodeCount: show.episodeCount || 0, addedAt: Date.now()
          });
          writeSubs(subs);
        }
        try {
          const data = await fetchFeed(show.feedUrl, false);
          const subsNow = readSubs();
          const mine = subsNow.filter(function (x) { return x.feedUrl === show.feedUrl; })[0];
          if (mine && !mine.readUpTo && data.episodes[1]) {
            mine.readUpTo = data.episodes[1].publishedAt || Date.now();
            writeSubs(subsNow);
          }
        } catch (_) {}
        return { toast: '已订阅「' + show.title + '」', refreshView: true };
      }
      if (actionId === 'podUnsubscribe') {
        writeSubs(readSubs().filter(function (s) { return s.feedUrl !== payload.feedUrl; }));
        return { toast: '已取消订阅', refreshView: true };
      }
      if (actionId === 'podTogglePick') {
        const pickShow = payload.show || {};
        if (!pickShow.feedUrl) return { toast: '这个节目没有公开 RSS，无法加入推荐' };
        const userPicks = kvRead('podcast.picks-user.v1', []);
        const at = userPicks.findIndex(function (u) { return u.feedUrl === pickShow.feedUrl; });
        let toast;
        if (at >= 0) {
          userPicks.splice(at, 1);
          toast = '已移出编辑推荐';
        } else {
          if (userPicks.length >= 12) return { toast: '编辑推荐最多选 12 档，先移出一档再加' };
          userPicks.unshift({
            id: pickShow.id || hashId(pickShow.feedUrl), title: pickShow.title,
            author: pickShow.author || '', coverUrl: pickShow.coverUrl || '',
            genre: pickShow.genre || '', feedUrl: pickShow.feedUrl,
            appleUrl: pickShow.appleUrl || '', episodeCount: pickShow.episodeCount || 0
          });
          toast = '已加入编辑推荐，首页可见';
        }
        kvWrite('podcast.picks-user.v1', userPicks);
        clearHomeSnapshots();
        if (payload.fromPicks) return { toast: toast, page: await buildPicksPage(), replacePage: true };
        return { toast: toast, refreshView: true };
      }
      if (actionId === 'podPicksPage') {
        pushNavigationState();
        return { page: await buildPicksPage() };
      }
      if (actionId === 'podOpenSubs') {
        if (viewState.mode !== 'subs') pushNavigationState();
        return { page: await buildSubsLibraryPage('recent', '') };
      }
      if (actionId === 'podRefreshSubs') {
        const ok = await refreshAllSubs();
        return { toast: '已刷新 ' + ok + ' 档订阅', refreshView: true };
      }
      if (actionId === 'podOpenHistory') {
        if (viewState.mode !== 'history') pushNavigationState();
        return { page: await buildHistoryPage() };
      }
      if (actionId === 'podOpenFavs') { pushNavigationState(); return { page: await buildEpListPage('fav') }; }
      if (actionId === 'podOpenLater') { pushNavigationState(); return { page: await buildEpListPage('later') }; }
      if (actionId === 'podSaveCurrent') {
        let state = null;
        try { state = host.player && host.player.getState ? await host.player.getState() : null; } catch (_) {}
        const track = state && (state.track || state.currentTrack);
        const extra = (track && track.pluginExtra) || {};
        if (!track || !extra.audioUrl) return { toast: '先播放一期，再点添加' };
        const isFav = payload.kind === 'fav';
        const key = isFav ? 'podcast.fav-eps.v1' : 'podcast.later-eps.v1';
        const list = readEpList(key).filter(function (h) { return h.episodeId !== extra.episodeId; });
        list.unshift({ episodeId: extra.episodeId || hashId(extra.audioUrl), title: track.title || '', showTitle: track.album || '', coverUrl: track.coverUrl || '', audioUrl: extra.audioUrl, feedUrl: extra.feedUrl || '', durationMs: track.durationMs || 0, publishedAt: extra.publishedAt || 0 });
        kvWrite(key, list.slice(0, 100));
        clearHomeSnapshots();
        return { toast: isFav ? '已收藏这一期' : '已加入稍后听' };
      }
      if (actionId === 'podClearHistory') {
        try { host.storage.kvDelete(HISTORY_KEY); } catch (_) {}
        clearHomeSnapshots();
        return { toast: '已清空收听记录', refreshView: true };
      }
      if (actionId === 'podDiscover') {
        if (payload.region) kvWrite('podcast.region.v1', payload.region);
        if (viewState.mode !== 'discover') pushNavigationState();
        return { page: await buildDiscoverPage(payload.genreId, payload.region) };
      }
      if (actionId === 'podDiscoverPage') {
        return { page: await buildDiscoverPage(payload.genreId, payload.region, payload.page) };
      }
      if (actionId === 'podHomeGenre') {
        kvWrite('podcast.home-genre.v1', payload.genreId || '1321');
        clearHomeSnapshots();
        return { page: await buildHomePage(true), replacePage: true };
      }
      if (actionId === 'podSetRegion') {
        if (payload.region) kvWrite('podcast.region.v1', payload.region);
        navigationStack.length = 0;
        return { toast: '已切换到' + regionName(payload.region), page: await buildHomePage(), replacePage: true };
      }
      if (actionId === 'podRegionPage') {
        pushNavigationState();
        return { page: await buildRegionPage() };
      }
      if (actionId === 'podSubsSort') {
        return { page: await buildSubsLibraryPage(payload.sort, payload.group) };
      }
      if (actionId === 'podSubSettings') {
        pushNavigationState();
        return { page: await buildSubSettingsPage(payload.feedUrl) };
      }
      if (actionId === 'podSetSubPref') {
        const subs = readSubs();
        const sub = subs.filter(function (x) { return x.feedUrl === payload.feedUrl; })[0];
        if (sub) { sub[payload.key] = payload.value; writeSubs(subs); }
        return { toast: '已保存', page: await buildSubSettingsPage(payload.feedUrl), replacePage: true };
      }
      if (actionId === 'podMarkAllPlayed') {
        const subs2 = readSubs();
        const sub2 = subs2.filter(function (x) { return x.feedUrl === payload.feedUrl; })[0];
        if (sub2) { sub2.readUpTo = Date.now(); writeSubs(subs2); }
        return { toast: '已标记全部已听', refreshView: true };
      }
      if (actionId === 'podNewGroup') {
        pushNavigationState();
        return { page: await buildNewGroupPage() };
      }
      if (actionId === 'podNewGroupSubmit') {
        const name = str(payload.query || payload.input || payload.text || payload.value).trim();
        if (!name) return { toast: '请输入分组名称' };
        const groups = readGroups();
        if (groups.indexOf(name) === -1) { groups.push(name); kvWrite('podcast.groups.v1', groups); }
        return { toast: '已创建分组「' + name + '」', page: await buildSubsLibraryPage('recent', name), replacePage: true };
      }
      if (actionId === 'podImportPage') {
        pushNavigationState();
        return { page: await buildImportPage() };
      }
      if (actionId === 'podImportSubmit') {
        const text = str(payload.query || payload.input || payload.text || payload.value);
        const items = parseImportText(text);
        if (!items.length) return { toast: '没识别到 OPML 或链接' };
        const subs3 = readSubs();
        let added = 0;
        for (const item of items) {
          let feedUrl = item.feedUrl;
          let title = item.title;
          if (/apple\.com/i.test(feedUrl)) {
            try {
              const show = await resolveInputLink(feedUrl);
              if (!show) continue;
              feedUrl = show.feedUrl; title = title || show.title;
            } catch (_) { continue; }
          }
          if (subs3.some(function (x) { return x.feedUrl === feedUrl; })) continue;
          subs3.unshift({
            id: hashId(feedUrl), title: title || '导入的节目', author: '', coverUrl: '',
            genre: '', feedUrl: feedUrl, appleUrl: '', episodeCount: 0, addedAt: Date.now(), readUpTo: Date.now()
          });
          added++;
        }
        writeSubs(subs3);
        return { toast: '导入完成，新增 ' + added + ' 档订阅', page: await buildSubsLibraryPage('recent', ''), replacePage: true };
      }
      if (actionId === 'podExportPage') {
        pushNavigationState();
        return { page: await buildExportPage() };
      }
      if (actionId === 'podPlayUnplayed') {
        const queue = [];
        readSubs().forEach(function (sub) {
          subUnplayed(sub).episodes.forEach(function (ep) { queue.push(ep); });
        });
        queue.sort(function (a, b) { return (a.publishedAt || 0) - (b.publishedAt || 0); });
        if (!queue.length) return { toast: '没有未听单集，先刷新订阅更新' };
        currentTracks = queue.slice(0, 50).map(episodeTrack);
        const unplayedNote = await prepareFirstTrack(currentTracks);
        recordHistory(currentTracks[0]);
        return { toast: '▶ ' + ((currentTracks[0] && currentTracks[0].title) || '') + unplayedNote, playTracks: currentTracks, startIndex: 0 };
      }
      if (actionId === 'podPlayAt') {
        const track = payload.track || null;
        let queue = currentTracks.slice();
        if (track && showQueueTracks.some(function (t) { return (t.pluginExtra || {}).episodeId === (track.pluginExtra || {}).episodeId; })) {
          queue = showQueueTracks.slice();
        }
        let startIndex = Number(payload.index || 0) || 0;
        if (track) {
          const pos = queue.findIndex(function (t) {
            return (t.pluginExtra || {}).episodeId === (track.pluginExtra || {}).episodeId;
          });
          if (pos >= 0) startIndex = pos;
          else { queue = [track]; startIndex = 0; }
          recordHistory(track);
        }
        if (!queue.length) return { toast: '没有可播放的单集' };
        const slim = queue;
        const note = await prepareFirstTrack(slim, startIndex);
        slim.slice(startIndex, startIndex + 3).forEach(function (t) { warmupAudio((t.pluginExtra || {}).audioUrl); });
        return { toast: '▶ ' + ((slim[startIndex] && slim[startIndex].title) || '') + note, playTracks: slim, startIndex: startIndex };
      }
      return null;
    }
  };

  globalThis.sollinPlugin = plugin;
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

// NAV-FLAT + KV-MIRROR: 追加到 platform-podcast-rss/main.js 末尾
// 1) 所有 invokeAction 返回的 page 统一 replacePage:true + 稳定 page.id（宿主不再累积页面栈）
// 2) 首页/曲库内存快照（10 分钟 TTL，force 刷新跳过）
// 3) 若宿主 kvGet 为异步，通过 onActivate 预热 + 同步镜像修复 kvRead 的同步调用
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__navFlat) return;
  var h = (typeof host !== 'undefined' && host) || globalThis.host;
  var MEM_TTL = 10 * 60 * 1000;

  // ---- (3) KV 同步镜像：兼容异步宿主 ----
  var kvMirror = Object.create(null);
  if (h && h.storage && typeof h.storage.kvGet === 'function') {
    var rawGet = h.storage.kvGet.bind(h.storage);
    var rawSet = h.storage.kvSet ? h.storage.kvSet.bind(h.storage) : null;
    var rawDel = h.storage.kvDelete ? h.storage.kvDelete.bind(h.storage) : null;
    h.storage.kvGet = function (key) {
      if (Object.prototype.hasOwnProperty.call(kvMirror, key)) return kvMirror[key];
      var r = rawGet(key);
      if (r && typeof r.then === 'function') {
        r.then(function (v) { kvMirror[key] = v === undefined ? null : v; },
               function () { kvMirror[key] = null; });
        return kvMirror[key];
      }
      kvMirror[key] = r;
      return r;
    };
    if (rawSet) h.storage.kvSet = function (key, val) {
      kvMirror[key] = typeof val === 'string' ? val : JSON.stringify(val);
      // 订阅/历史/搜索历史变动时让首页持久快照失效
      if (/^podcast\.(subs|history|search-history|region|picks-user|groups)\.v1$/.test(key)) {
        delete kvMirror['podcast.home-sections-snapshot'];
        Promise.resolve().then(function () { return rawSet('podcast.home-sections-snapshot', ''); }).catch(function () {});
      }
      return rawSet(key, val);
    };
    if (rawDel) h.storage.kvDelete = function (key) {
      delete kvMirror[key];
      return rawDel(key);
    };
    p.__kvMirrorPreheat = function (keys) {
      return Promise.all(keys.map(function (k) {
        return Promise.resolve().then(function () { return rawGet(k); })
          .then(function (v) { kvMirror[k] = v === undefined ? null : v; })
          .catch(function () { kvMirror[k] = null; });
      }));
    };
  }

  function stabilize(page) {
    if (!page || typeof page !== 'object') return page;
    if (typeof page.id === 'string') page.id = page.id.replace(/_\d{10,13}$/, '');
    if (typeof page.currentPath === 'string') page.currentPath = page.currentPath.replace(/\/\d{10,13}$/, '');
    return page;
  }

  var rawHome = p.getHomeSections ? p.getHomeSections.bind(p) : null;
  var rawLib = p.getLibraryPage ? p.getLibraryPage.bind(p) : null;
  var rawAct = p.invokeAction ? p.invokeAction.bind(p) : null;
  var rawActivate = p.onActivate ? p.onActivate.bind(p) : null;
  var memHome = null, memLib = null;

  if (rawActivate) {
    p.onActivate = async function () {
      var res = await rawActivate.apply(p, arguments);
      // 后台预热所有已知 KV key（不阻塞激活）
      if (p.__kvMirrorPreheat) {
        var regions = ['cn', 'us', 'tw', 'hk'];
        var keys = [
          'podcast.subs.v1', 'podcast.history.v1', 'podcast.search-history.v1',
          'podcast.feed-cache.v1', 'podcast.picks-user.v1', 'podcast.groups.v1',
          'podcast.region.v1', 'podcast.genres.v2', 'podcast.home-genre.v1',
          'podcast.recent-genres.v1', 'podcast.now-playing.v1'
        ];
        regions.forEach(function (r) {
          keys.push('podcast.home-snapshot25.' + r, 'podcast.homechart.' + r, 'podcast.picks.' + r);
        });
        Promise.resolve().then(function () { return p.__kvMirrorPreheat(keys); }).catch(function () {});
      }
      return res;
    };
  }

  if (rawHome) {
    var SECTIONS_KEY = 'podcast.home-sections-snapshot';
    p.getHomeSections = async function () {
      if (memHome && Date.now() - memHome.at < MEM_TTL) return memHome.data;
      // 冷启动 / VM 重建后仍可从持久化快照秒回，避免每次重拉 8 个 Apple 接口
      if (h && h.storage && typeof h.storage.kvGet === 'function') {
        try {
          var snap = await h.storage.kvGet(SECTIONS_KEY);
          if (typeof snap === 'string' && snap) snap = JSON.parse(snap);
          if (snap && snap.at && Date.now() - snap.at < MEM_TTL && Array.isArray(snap.blocks) && snap.blocks.length) {
            memHome = { at: snap.at, data: snap.blocks };
            return snap.blocks;
          }
        } catch (_) {}
      }
      var data = await rawHome.apply(p, arguments);
      if (Array.isArray(data) && data.length) {
        var now = Date.now();
        memHome = { at: now, data: data };
        if (h && h.storage && typeof h.storage.kvSet === 'function') {
          try { await h.storage.kvSet(SECTIONS_KEY, JSON.stringify({ at: now, blocks: data })); } catch (_) {}
        }
      }
      return data;
    };
  }
  if (rawLib) {
    p.getLibraryPage = async function (args) {
      if (!(args && args.force) && memLib && Date.now() - memLib.at < MEM_TTL) return memLib.data;
      var data = await rawLib.apply(p, arguments);
      if (data && typeof data === 'object') {
        stabilize(data);
        memLib = { at: Date.now(), data: data };
      }
      return data;
    };
  }
  if (rawAct) {
    p.invokeAction = async function (args) {
      if (args && args.actionId === 'podGoHome' && args.payload && args.payload.force) {
        memHome = null; memLib = null;
      }
      var res = await rawAct.apply(p, arguments);
      if (res && res.page) {
        stabilize(res.page);
        // 所有页面切换就地替换，不再累积宿主页面栈（与酷我一致）
        if (res.replacePage === undefined) res.replacePage = true;
      }
      return res;
    };
  }
  p.__navFlat = true;
})();
