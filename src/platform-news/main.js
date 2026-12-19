/// <reference path="../../plugins/sdk-types/index.d.ts" />

// 听新闻插件 —— 新闻播客点播（内置音频源）
// 数据源：iTunes 公开播客目录登记的中文新闻播客 RSS，音频为 MP3/M4A 点播文件。
// 2026-12-20 实测：宿主播放器不支持直播流（HLS/chunked 无 Content-Length 会走本地代理失败，
// 并且间歇性「正在缓存」），故 1.2.0 全部改为点播文件——有固定长度、可完整缓冲、播放稳定。
// 每个节目内置最新一期直链作为兜底；resolveStream 时用正则拉 RSS 取最新一期，失败回退内置。

const PLUGIN_VERSION = '1.2.0';

// 内置新闻播客节目。每期音频为点播文件（MP3/M4A），带固定 Content-Length。
// feed: RSS 地址（运行时正则取最新一期）；episodes: 内置兜底（离线可播），按日期新→旧。
const SHOWS = [
  {
    id: 'un_news',
    name: '联合国新闻',
    desc: '联合国官方中文音频 · 世界进行时 / 前方视野',
    category: 'news',
    region: 'intl',
    mime: 'audio/mpeg',
    accent: '#4A90D9',
    feed: 'https://news.un.org/zh/audio-product/all/audio-rss.xml',
    episodes: [
      { title: '【世界进行时】2026年12月18日', date: '2026-12-18', url: 'https://news.un.org/feed/listen/1143389/zh/sites/default/files/audio/2026/12/weekly20261218.mp3' },
      { title: '【前方视野】聚焦人工智能安全', date: '2026-12-17', url: 'https://news.un.org/feed/listen/1143378/zh/sites/default/files/audio/2026/12/feature20261217.mp3' },
      { title: '【前方视野】深度伪造：眼见不再为实', date: '2026-12-16', url: 'https://news.un.org/feed/listen/1143360/zh/sites/default/files/audio/2026/12/feature20261216.mp3' },
    ],
  },
  {
    id: 'xyz_variety',
    name: '新闻酸菜馆',
    desc: '华语新闻脱口秀 · 每周热点解读',
    category: 'news',
    region: 'cn',
    mime: 'audio/mp4',
    accent: '#FF6B35',
    feed: 'https://wzzgg.com/feed/wasai',
    episodes: [
      { title: '736 薛定谔的亚裔，为何惹众怒', date: '2026-12-14', url: 'https://media.xyzcdn.net/5e2aadff418a84a046540ad9/nuzuwEFyw0YY1C3DXV93a3ibm8YA.m4a' },
      { title: '735 短剧没有逻辑，只有情绪', date: '2026-12-07', url: 'https://aod.cos.tx.xmcdn.com/storages/b7bf-audiofreehighqps/C4/6E/GKwRIaIO7JLbAgY3BgUIyed7.m4a' },
    ],
  },
  {
    id: 'news_breakfast',
    name: '新闻早餐',
    desc: '喜马拉雅 · 每日新闻要点速览',
    category: 'news',
    region: 'cn',
    mime: 'audio/mp4',
    accent: '#FF9F0A',
    feed: 'http://www.ximalaya.com/album/4519297.xml',
    episodes: [
      { title: '2023年消费市场十大热词', date: '2023-12-29', url: 'https://jt.ximalaya.com//GKwRIDoJYt_0ADd5dwKTcaEA-aacv2-48K.m4a?channel=rss&album_id=4519297&track_id=696339424&uid=52622741&jt=https://aod.cos.tx.xmcdn.com/storages/58d3-audiofreehighqps/13/AA/GKwRIDoJYt_0ADd5dwKTcaEA-aacv2-48K.m4a' },
      { title: '上海双节掀起反向消费', date: '2023-10-09', url: 'https://jt.ximalaya.com//GKwRIUEI-VtbABzOtgJooUI0-aacv2-48K.m4a?channel=rss&album_id=4519297&track_id=672017878&uid=52622741&jt=https://aod.cos.tx.xmcdn.com/storages/209e-audiofreehighqps/69/E7/GKwRIUEI-VtbABzOtgJooUI0-aacv2-48K.m4a' },
    ],
  },
];

const KV_FAVORITES = 'news_favorites_v2';
const KV_RECENT = 'news_recent_v2';

const CATEGORIES = [
  { id: 'all', label: '全部节目' },
  { id: 'cn', label: '华语新闻' },
  { id: 'news', label: '新闻资讯' },
  { id: 'intl', label: '国际视角' },
  { id: 'favorites', label: '我的收藏', local: true },
  { id: 'recent', label: '最近收听', local: true },
];

// 宿主 KV 为异步：memo + ensureJsonList 预热，同步代码读 memo。
const listMemo = {};

function readJsonList(key) {
  return Array.isArray(listMemo[key]) ? listMemo[key] : [];
}

async function ensureJsonList(key) {
  if (Array.isArray(listMemo[key])) return listMemo[key];
  try {
    const raw = await host.storage.kvGet(key);
    const parsed = raw ? JSON.parse(raw) : null;
    listMemo[key] = Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    listMemo[key] = [];
  }
  return listMemo[key];
}

function writeJsonList(key, list) {
  listMemo[key] = Array.isArray(list) ? list : [];
  try { host.storage.kvSet(key, JSON.stringify(list)); } catch (_) {}
}

function showById(id) {
  return SHOWS.find((s) => s && s.id === id) || null;
}

function isFavorite(id) {
  return readJsonList(KV_FAVORITES).indexOf(id) !== -1;
}

function toggleFavorite(id) {
  const list = readJsonList(KV_FAVORITES);
  const idx = list.indexOf(id);
  if (idx >= 0) {
    list.splice(idx, 1);
    writeJsonList(KV_FAVORITES, list);
    return false;
  }
  list.unshift(id);
  writeJsonList(KV_FAVORITES, list.slice(0, 100));
  return true;
}

function recordRecent(id) {
  const list = readJsonList(KV_RECENT).filter((x) => x !== id);
  list.unshift(id);
  writeJsonList(KV_RECENT, list.slice(0, 30));
}

// 取某节目最新一期：内置兜底（episodes[0]）。
function latestEpisode(show) {
  return show && show.episodes && show.episodes.length ? show.episodes[0] : null;
}

function showToTrack(show, episode) {
  const ep = episode || latestEpisode(show);
  return {
    id: 'news:' + show.id,
    sourceId: 'news',
    title: show.name,
    artist: ep ? ep.title : show.desc,
    album: show.desc,
    durationMs: 0,
    quality: 'original',
    pluginExtra: {
      isVodNews: true,
      showId: show.id,
      feed: show.feed,
      mimeType: show.mime || 'audio/mpeg',
      region: show.region || 'cn',
      episodeUrl: ep ? ep.url : '',
      episodeTitle: ep ? ep.title : '',
    },
  };
}

function showToSduiItem(show) {
  const fav = isFavorite(show.id);
  const ep = latestEpisode(show);
  return {
    id: 'news_item_' + show.id,
    title: show.name,
    subtitle: ep ? (ep.title + ' · ' + (ep.date || '')) : show.desc,
    actionId: 'play_show',
    presentation: {
      coverShape: 'square',
      badges: [
        { text: '点播', accentHex: '#5E5CE6' },
        ...(fav ? [{ text: '已收藏', accentHex: '#FF3B5C' }] : []),
      ],
      trailingValue: show.region === 'cn'
        ? '华语' : show.region === 'intl' ? '国际' : show.region,
    },
    contextActions: [
      {
        id: 'toggle_favorite',
        label: fav ? '取消收藏' : '收藏此节目',
        payload: { showId: show.id },
      },
    ],
    payload: { showId: show.id },
  };
}

function loadCategoryShows(chipId) {
  if (chipId === 'favorites') {
    return readJsonList(KV_FAVORITES).map(showById).filter(Boolean);
  }
  if (chipId === 'recent') {
    return readJsonList(KV_RECENT).map(showById).filter(Boolean);
  }
  if (chipId === 'cn') {
    return SHOWS.filter((s) => s.region === 'cn');
  }
  if (chipId === 'intl') {
    return SHOWS.filter((s) => s.region === 'intl');
  }
  if (chipId === 'all' || chipId === 'news') {
    return SHOWS.filter((s) => chipId === 'all' || s.category === chipId);
  }
  return SHOWS;
}

// 正则解析 RSS（不依赖 XML 解析器）：取 <item> 里最新一条 enclosure 的 url。
// 返回 { url, title } 或 null。仅用于刷新已内置节目，失败一律回退内置直链。
function parseLatestFromRss(text) {
  if (typeof text !== 'string' || text.length < 40) return null;
  const items = text.match(/<item[\s\S]*?<\/item>/gi);
  if (!items || !items.length) return null;
  for (let i = 0; i < items.length; i++) {
    const block = items[i];
    const enc = block.match(/<enclosure[^>]*\burl\s*=\s*["']([^"']+)["']/i);
    if (!enc || !enc[1]) continue;
    const url = enc[1].replace(/&amp;/g, '&').trim();
    if (!/^https?:\/\//i.test(url)) continue;
    let title = '';
    const tm = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (tm && tm[1]) {
      title = tm[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    }
    return { url: url, title: title };
  }
  return null;
}

async function refreshEpisodeFromRss(show) {
  if (!show || !show.feed || !host || !host.net || typeof host.net.request !== 'function') return null;
  try {
    const resp = await host.net.request({ url: show.feed, method: 'GET', timeoutMs: 6000 });
    const body = (resp && (resp.bodyText || resp.text)) ||
      (typeof (resp && resp.body) === 'string' ? resp.body : '');
    return parseLatestFromRss(body);
  } catch (_) {
    return null;
  }
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', '听新闻插件已激活 ' + PLUGIN_VERSION + '（点播）', 'news');
    await ensureJsonList(KV_FAVORITES);
    await ensureJsonList(KV_RECENT);
    return { ok: true };
  },

  async testConnection() {
    return {
      ok: true,
      message: '已就绪：内置 ' + SHOWS.length + ' 个新闻播客节目（点播，无缓冲）',
    };
  },

  async getHomeSections() {
    const featured = SHOWS.filter((s) => s.category === 'news');
    return [
      {
        id: 'news_featured',
        type: 'horizontal_shelf',
        title: '听新闻 · 点播节目',
        subtitle: '最新一期节目，点开即听、不缓冲',
        items: featured.map(showToSduiItem),
      },
    ];
  },

  async getLibraryPage(args) {
    const activeChip = (args && args.filterChipId) || 'all';
    await ensureJsonList(KV_FAVORITES);
    await ensureJsonList(KV_RECENT);
    const shows = loadCategoryShows(activeChip);

    const blocks = [
      {
        id: 'news_category_chips',
        type: 'chips_bar',
        chips: CATEGORIES.map((c) => ({
          id: c.id,
          label: c.label,
          selected: c.id === activeChip,
          actionId: 'select_category',
          payload: { filterChipId: c.id },
        })),
      },
    ];

    if (shows.length === 0) {
      blocks.push({
        id: 'news_empty',
        type: 'empty_state',
        title: activeChip === 'favorites' ? '暂无收藏节目' : '暂无最近收听',
        subtitle: '长按任意节目可添加到收藏列表',
      });
    } else {
      blocks.push({
        id: 'news_show_list',
        type: 'media_list',
        title: (CATEGORIES.find((c) => c.id === activeChip) || CATEGORIES[0]).label +
            ' (' + shows.length + ')',
        items: shows.map(showToSduiItem),
      });
    }

    return {
      id: 'news_page_' + activeChip,
      title: '听新闻',
      subtitle: '新闻播客点播 · 最新一期',
      blocks,
    };
  },

  async search(args) {
    const q = String((args && args.query) || '').trim().toLowerCase();
    if (!q) return { tracks: [] };
    const matched = SHOWS.filter((s) =>
      s.name.toLowerCase().indexOf(q) !== -1 ||
      s.desc.toLowerCase().indexOf(q) !== -1 ||
      s.category.indexOf(q) !== -1
    );
    return { tracks: matched.map((s) => showToTrack(s)) };
  },

  async resolveStream(args) {
    const track = args && args.track;
    const extra = (track && track.pluginExtra) || {};
    // pluginExtra 可能在宿主重建 track 时丢失，从 track.id ("news:<showId>") 反解兜底。
    let showId = String(extra.showId || '').trim();
    if (!showId && track && typeof track.id === 'string' && track.id.indexOf('news:') === 0) {
      showId = track.id.slice(5);
    }
    const show = showById(showId);
    if (!show) return null;

    // 内置兜底：最新一期点播直链（有固定长度，可完整缓冲）。
    let url = String(extra.episodeUrl || '').trim() || (latestEpisode(show) || {}).url || '';
    let title = String(extra.episodeTitle || '').trim();

    // 运行时刷新：拉 RSS 取最新一期；失败或无有效 url 一律用内置兜底。
    const fresh = await refreshEpisodeFromRss(show);
    if (fresh && fresh.url) {
      url = fresh.url;
      title = fresh.title || title;
    }
    if (!url) return null;

    const mime = String(extra.mimeType || show.mime || 'audio/mpeg');
    // 关键：不返回自定义 headers（避免宿主走 loopback 代理）；点播文件带固定长度，
    // 宿主可完整缓冲，不再出现直播流那种间歇性「正在缓存」。
    return {
      url: url,
      quality: 'original',
      mimeType: mime,
      requestedQuality: 'original',
      fileExtension: mime === 'audio/mp4' || mime === 'audio/aac' ? 'm4a' : 'mp3',
      downloadUrl: url,
      title: title || undefined,
    };
  },

  async invokeAction(args) {
    const actionId = args && args.actionId;
    const payload = (args && args.payload) || {};

    if (actionId === 'select_category') {
      const page = await globalThis.sollinPlugin.getLibraryPage({
        filterChipId: payload.filterChipId || 'all',
      });
      return { page };
    }

    if (actionId === 'play_show') {
      const show = showById(payload.showId);
      if (!show) return { toast: '节目不存在' };
      recordRecent(show.id);
      const ep = latestEpisode(show);
      return {
        toast: '正在播放 ' + show.name + (ep ? ' · ' + ep.title : ''),
        playTracks: [showToTrack(show, ep)],
        startIndex: 0,
      };
    }

    if (actionId === 'toggle_favorite') {
      const show = showById(payload.showId);
      if (!show) return { toast: '节目不存在' };
      const added = toggleFavorite(show.id);
      return { toast: added ? '已收藏 ' + show.name : '已取消收藏' };
    }

    return { toast: '' };
  },
};
