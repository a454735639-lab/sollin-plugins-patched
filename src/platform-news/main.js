/// <reference path="../../plugins/sdk-types/index.d.ts" />

// 听新闻插件 —— 新闻广播直播（内置直连音频源）
// 数据源：radio-browser.info 官方开放目录中登记的 MP3/AAC 直连新闻流。
// 2026-12-20 实测：宿主播放器不支持 HLS(m3u8) 分片（会走本地代理失败），
// 故全部改用 MP3/AAC 直连流；大陆台优先、境外华语稳定源兜底，每源带备用地址。

// 内置新闻/财经广播台。category 用于分类筛选。
// urls: 主源 + 备用源数组；mime: 宿主取流所需 MIME；region: cn=大陆 / 境外。
const STATIONS = [
  // —— 大陆台直连（优先）——
  {
    id: 'cn_yicai',
    name: '第一财经',
    desc: '上海广播电视台 · 财经资讯直播',
    category: 'finance',
    region: 'cn',
    urls: ['http://lhttp.qingting.fm/live/276/64k.mp3'],
    mime: 'audio/mpeg',
    accent: '#FF9F0A',
  },
  {
    id: 'cn_bjnews',
    name: '北京新闻广播',
    desc: '北京广播电视台 · 新闻直播',
    category: 'news',
    region: 'cn',
    urls: ['https://lhttp.qtfm.cn/live/339/64k.mp3'],
    mime: 'audio/mpeg',
    accent: '#FF3B5C',
  },
  {
    id: 'cn_shnews',
    name: '上海新闻广播',
    desc: '上海广播电视台 · 新闻直播',
    category: 'news',
    region: 'cn',
    urls: ['http://lhttp.qingting.fm/live/270/64k.mp3'],
    mime: 'audio/mpeg',
    accent: '#E0493E',
  },
  // —— 境外华语新闻台（稳定兜底）——
  {
    id: 'tw_cns',
    name: '中广新闻网',
    desc: '中国台湾 · 新闻直播',
    category: 'news',
    region: 'tw',
    urls: ['https://n03.rcs.revma.com/78fm9wyy2tzuv'],
    mime: 'audio/aac',
    accent: '#FF6B35',
  },
  {
    id: 'tw_98news',
    name: '九八新闻台',
    desc: '中国台湾 · 新闻直播',
    category: 'news',
    region: 'tw',
    urls: ['https://n17a-eu.rcs.revma.com/pntx1639ntzuv'],
    mime: 'audio/aac',
    accent: '#F5A623',
  },
  {
    id: 'us_chinese_seattle',
    name: '美国中文电台',
    desc: '美国西雅图 · 华语新闻',
    category: 'news',
    region: 'us',
    urls: ['http://kxparadio.serverroom.us:5852/stream.mp3'],
    mime: 'audio/mpeg',
    accent: '#5E5CE6',
  },
  {
    id: 'us_chinese_sf',
    name: '美国中文电台·旧金山',
    desc: '美国旧金山 · 华语新闻',
    category: 'news',
    region: 'us',
    urls: ['http://radiokest.serverroom.us:6670/;?type=http&nocache=3295'],
    mime: 'audio/mpeg',
    accent: '#4A90D9',
  },
  {
    id: 'us_wkdm',
    name: 'WKDM纽约华语',
    desc: '美国纽约 · 国语新闻广播',
    category: 'news',
    region: 'us',
    urls: ['https://video1.getstreamhosting.com:8292/stream?.mp3'],
    mime: 'audio/mpeg',
    accent: '#34A853',
  },
  {
    id: 'sg_singtao',
    name: '星岛中文电台',
    desc: '新加坡 · 华语新闻',
    category: 'news',
    region: 'sg',
    urls: ['http://nap.casthost.net:8759/;icy=http'],
    mime: 'audio/mpeg',
    accent: '#30D158',
  },
  {
    id: 'intl_replay',
    name: 'REPLAY中文新闻',
    desc: '国际 · 每5分钟中文新闻播报',
    category: 'news',
    region: 'intl',
    urls: ['https://replaynewszh.ice.infomaniak.ch/replaynewszh-128.mp3'],
    mime: 'audio/mpeg',
    accent: '#8E8E93',
  },
];

const KV_FAVORITES = 'news_favorites_v1';
const KV_RECENT = 'news_recent_v1';

const CATEGORIES = [
  { id: 'all', label: '全部频道' },
  { id: 'cn', label: '大陆新闻' },
  { id: 'news', label: '新闻资讯' },
  { id: 'finance', label: '财经' },
  { id: 'overseas', label: '境外华语' },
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
  return st && st.urls && st.urls.length ? st.urls[0] : '';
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
      altUrls: (st.urls || []).slice(1),
      mimeType: st.mime || 'audio/mpeg',
      region: st.region || 'cn',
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
      trailingValue: st.region === 'cn'
        ? (st.category === 'finance' ? '财经' : '新闻')
        : (st.region === 'tw' ? '中国台湾' : st.region === 'us' ? '美国' : st.region === 'sg' ? '新加坡' : '国际'),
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
  if (chipId === 'cn') {
    return STATIONS.filter((s) => s.region === 'cn');
  }
  if (chipId === 'overseas') {
    return STATIONS.filter((s) => s.region !== 'cn');
  }
  if (chipId === 'all' || chipId === 'news' || chipId === 'finance') {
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
    // pluginExtra 可能在宿主重建 track 时丢失，从 track.id ("news:<stationId>") 反解兜底。
    let stationId = String(extra.stationId || '').trim();
    if (!stationId && track && typeof track.id === 'string' && track.id.indexOf('news:') === 0) {
      stationId = track.id.slice(5);
    }
    const st = stationById(stationId);
    const streamUrl = String(extra.streamUrl || '').trim();

    // 组装候选地址：主源 + 备用源（按优先顺序）。pluginExtra 丢失时用内置源兜底。
    const candidates = [];
    if (streamUrl) candidates.push(streamUrl);
    if (st) {
      for (const u of (st.urls || [])) {
        if (u && candidates.indexOf(u) === -1) candidates.push(u);
      }
    }
    // 兜底1：track 直接带 altUrls
    const alt = Array.isArray(extra.altUrls) ? extra.altUrls : [];
    for (const u of alt) {
      if (u && candidates.indexOf(u) === -1) candidates.push(u);
    }
    if (candidates.length === 0) return null;

    // 大陆台源域名偶发超时（qtfm/qingting），探测首个可用直连地址。
    // 直播流为 chunked 无 Content-Length，宿主缓存代理会失败——探测仅用于选源，
    // 不返回自定义 headers（否则宿主强制走 loopback 代理）。
    let picked = candidates[0];
    if (candidates.length > 1 && host && host.net && typeof host.net.request === 'function') {
      for (let i = 0; i < candidates.length; i++) {
        try {
          const probe = await host.net.request({
            url: candidates[i],
            method: 'GET',
            headers: { 'Icy-MetaData': '0' },
            timeoutMs: 4000,
          });
          const status = probe && (probe.statusCode || probe.status);
          if (status >= 200 && status < 400) { picked = candidates[i]; break; }
        } catch (_) {
          // 该源不通，尝试下一个
        }
      }
    }

    const mime = String(extra.mimeType || (st && st.mime) || 'audio/mpeg');
    return {
      url: picked,
      quality: 'original',
      mimeType: mime,
      requestedQuality: 'original',
      fileExtension: mime === 'audio/aac' ? 'aac' : 'mp3',
      downloadUrl: picked,
      // 关键：不返回 headers。直播流 chunked 无 Content-Length，
      // 带 headers 会触发宿主 loopback 缓存代理并打开失败（见 global-radio 5.15 教训）。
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
