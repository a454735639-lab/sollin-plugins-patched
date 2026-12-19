/// <reference path="../../plugins/sdk-types/index.d.ts" />

// 听新闻插件 —— 国内新闻广播直播流
// 数据源：央广网官方 CDN（ngcdn001.cnr.cn）的 HLS 直播流，国内直连可达。
// 流地址为官方公开直播源，2026-12-20 实测 m3u8 列表与 ts 分片均可拉取。

const CDN = 'https://ngcdn001.cnr.cn/live';

// 内置新闻/财经/文艺广播台。category 用于分类筛选。
const STATIONS = [
  {
    id: 'cnr_zgzs',
    name: '中国之声',
    desc: '中央广播电视总台 · 新闻直播',
    category: 'news',
    path: 'zgzs',
    accent: '#FF3B5C',
  },
  {
    id: 'cnr_jjzs',
    name: '经济之声',
    desc: '中央广播电视总台 · 财经资讯',
    category: 'finance',
    path: 'jjzs',
    accent: '#FF9F0A',
  },
  {
    id: 'cnr_wyzs',
    name: '文艺之声',
    desc: '中央广播电视总台 · 文艺生活',
    category: 'culture',
    path: 'wyzs',
    accent: '#5E5CE6',
  },
  {
    id: 'cnr_hxzs',
    name: '华夏之声',
    desc: '中央广播电视总台 · 华侨广播',
    category: 'culture',
    path: 'hxzs',
    accent: '#30D158',
  },
];

const KV_FAVORITES = 'news_favorites_v1';
const KV_RECENT = 'news_recent_v1';

const CATEGORIES = [
  { id: 'all', label: '全部频道' },
  { id: 'news', label: '新闻资讯' },
  { id: 'finance', label: '财经' },
  { id: 'culture', label: '文艺生活' },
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

function stationById(id) {
  return STATIONS.find((s) => s && s.id === id) || null;
}

function stationStreamUrl(st) {
  return CDN + '/' + st.path + '/index.m3u8';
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

function stationToTrack(st) {
  return {
    id: 'news:' + st.id,
    sourceId: 'news',
    title: st.name,
    artist: '中央广播电视总台',
    album: st.desc,
    durationMs: 0,
    quality: 'original',
    pluginExtra: {
      isLiveNews: true,
      stationId: st.id,
      streamUrl: stationStreamUrl(st),
      category: st.category,
    },
  };
}

function stationToSduiItem(st) {
  const fav = isFavorite(st.id);
  return {
    id: 'news_item_' + st.id,
    title: st.name,
    subtitle: st.desc,
    actionId: 'play_station',
    presentation: {
      coverShape: 'square',
      badges: [
        { text: 'LIVE', accentHex: '#FF3B5C' },
        ...(fav ? [{ text: '已收藏', accentHex: '#FF3B5C' }] : []),
      ],
      trailingValue: st.category === 'news' ? '新闻' : st.category === 'finance' ? '财经' : '文艺',
    },
    contextActions: [
      {
        id: 'toggle_favorite',
        label: fav ? '取消收藏' : '收藏此频道',
        payload: { stationId: st.id },
      },
    ],
    payload: { stationId: st.id },
  };
}

function loadCategoryStations(chipId) {
  if (chipId === 'favorites') {
    return readJsonList(KV_FAVORITES).map(stationById).filter(Boolean);
  }
  if (chipId === 'recent') {
    return readJsonList(KV_RECENT).map(stationById).filter(Boolean);
  }
  if (chipId === 'all' || chipId === 'news' || chipId === 'finance' || chipId === 'culture') {
    return STATIONS.filter((s) => chipId === 'all' || s.category === chipId);
  }
  return STATIONS;
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', '听新闻插件已激活', 'news');
    await ensureJsonList(KV_FAVORITES);
    await ensureJsonList(KV_RECENT);
    return { ok: true };
  },

  async testConnection() {
    return {
      ok: true,
      message: '已就绪：内置 ' + STATIONS.length + ' 个央广新闻广播频道',
    };
  },

  async getHomeSections() {
    const featured = STATIONS.filter((s) => s.category === 'news' || s.category === 'finance');
    return [
      {
        id: 'news_featured',
        type: 'horizontal_shelf',
        title: '听新闻 · 直播频道',
        subtitle: '打开即听实时新闻与财经播报',
        items: featured.map(stationToSduiItem),
      },
    ];
  },

  async getLibraryPage(args) {
    const activeChip = (args && args.filterChipId) || 'all';
    await ensureJsonList(KV_FAVORITES);
    await ensureJsonList(KV_RECENT);
    const stations = loadCategoryStations(activeChip);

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

    if (stations.length === 0) {
      blocks.push({
        id: 'news_empty',
        type: 'empty_state',
        title: activeChip === 'favorites' ? '暂无收藏频道' : '暂无最近收听',
        subtitle: '长按任意频道可添加到收藏列表',
      });
    } else {
      blocks.push({
        id: 'news_station_list',
        type: 'media_list',
        title: (CATEGORIES.find((c) => c.id === activeChip) || CATEGORIES[0]).label +
            ' (' + stations.length + ')',
        items: stations.map(stationToSduiItem),
      });
    }

    return {
      id: 'news_page_' + activeChip,
      title: '听新闻',
      subtitle: '央广新闻广播直播 · 实时播报',
      blocks,
    };
  },

  async search(args) {
    const q = String((args && args.query) || '').trim().toLowerCase();
    if (!q) return { tracks: [] };
    const matched = STATIONS.filter((s) =>
      s.name.toLowerCase().indexOf(q) !== -1 ||
      s.desc.toLowerCase().indexOf(q) !== -1 ||
      s.category.indexOf(q) !== -1
    );
    return { tracks: matched.map(stationToTrack) };
  },

  async resolveStream(args) {
    const track = args && args.track;
    const extra = (track && track.pluginExtra) || {};
    const stationId = String(extra.stationId || '').trim();
    const st = stationById(stationId);
    const streamUrl = String(extra.streamUrl || '').trim();
    if (!st && !streamUrl) return null;
    return {
      url: streamUrl || stationStreamUrl(st),
      quality: 'original',
      headers: { 'User-Agent': 'MediaClient/3.0' },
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

    if (actionId === 'play_station') {
      const st = stationById(payload.stationId);
      if (!st) return { toast: '频道不存在' };
      recordRecent(st.id);
      return {
        toast: '正在收听 ' + st.name,
        playTracks: [stationToTrack(st)],
        startIndex: 0,
      };
    }

    if (actionId === 'toggle_favorite') {
      const st = stationById(payload.stationId);
      if (!st) return null;
      const added = toggleFavorite(st.id);
      return {
        toast: added ? '已收藏：' + st.name : '已取消收藏：' + st.name,
        refreshView: true,
      };
    }

    return null;
  },
};
