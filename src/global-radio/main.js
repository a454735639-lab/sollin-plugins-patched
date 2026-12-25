/// <reference path="../../plugins/sdk-types/index.d.ts" />

const RADIO_SERVERS = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
];

const KV_FAVORITES = 'radio_favorites_v1';
const KV_RECENT = 'radio_recent_v1';

// 内置稳定直连源（2026-12-20 逐个实测 3/3 稳定，纯 MP3/AAC 直连，无 HLS/播放列表）。
// 目的：默认首页/精选只展示这些经实测可连续播放的源，显著降低直播流「正在缓存」频率。
const BUILTIN_STABLE = [
  { uuid: 'builtin_15602', name: 'Radio Armisa', codec: 'MP3', country: 'Italy', url_resolved: 'https://onair.armisa.it/listen/armisa/radio.mp3', clickcount: 99999999 },
  { uuid: 'builtin_35939', name: 'Heart 80s', codec: 'MP3', country: 'UK', url_resolved: 'https://media-ssl.musicradio.com/Heart80sMP3', clickcount: 99999999 },
  { uuid: 'builtin_94189', name: 'Deutschlandfunk (MP3)', codec: 'MP3', country: 'Germany', url_resolved: 'https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3?aggregator=web', clickcount: 99999999 },
  { uuid: 'builtin_73159', name: 'Fox News Radio', codec: 'AAC+', country: 'USA', url_resolved: 'https://live.amperwave.net/direct/foxnewsradio-foxnewsradioaac-imc?source=fnr.web', clickcount: 99999999 },
  { uuid: 'builtin_4626', name: 'Capital UK', codec: 'AAC', country: 'UK', url_resolved: 'https://media-ssl.musicradio.com/CapitalUK', clickcount: 99999999 },
  { uuid: 'builtin_37338', name: 'Bayern 3', codec: 'MP3', country: 'Germany', url_resolved: 'https://dispatcher.rndfnk.com/br/br3/live/mp3/mid', clickcount: 99999999 },
  { uuid: 'builtin_69906', name: '1LIVE', codec: 'MP3', country: 'Germany', url_resolved: 'https://wdr-1live-live.icecastssl.wdr.de/wdr/1live/live/mp3/128/stream.mp3', clickcount: 99999999 },
  { uuid: 'builtin_7228', name: '中广新闻网', codec: 'AAC', country: 'Taiwan', url_resolved: 'https://n03.rcs.revma.com/78fm9wyy2tzuv', clickcount: 99999999 },
  { uuid: 'builtin_92750', name: 'MSNBC', codec: 'MP3', country: 'USA', url_resolved: 'https://tunein.cdnstream1.com/3511_96.mp3', clickcount: 99999999 },
  { uuid: 'builtin_30600', name: 'SomaFM Indie Pop', codec: 'AAC', country: 'USA', url_resolved: 'https://ice6.somafm.com/indiepop-128-aac', clickcount: 99999999 },
  { uuid: 'builtin_70641', name: 'talkSPORT', codec: 'AAC', country: 'UK', url_resolved: 'https://radio.talksport.com/stream', clickcount: 99999999 },
  { uuid: 'builtin_95199', name: 'Deutschlandfunk (AAC)', codec: 'AAC', country: 'Germany', url_resolved: 'https://st01.sslstream.dlf.de/dlf/01/high/aac/stream.aac?aggregator=web', clickcount: 99999999 },
  { uuid: 'builtin_15865', name: 'KEXP', codec: 'AAC', country: 'USA', url_resolved: 'https://kexp.streamguys1.com/kexp160.aac?listenerid=f4bcb5c771d830fbdd4195088a946ea6&awparams=companionAds%3Atrue', clickcount: 99999999 },
];

// 已知易断流域名（README 5.16 实测：qtfm/qingting 连接超时或中途重置）。
const UNSTABLE_DOMAINS = ['qtfm.cn', 'qingting.fm', 'stream.zeno.fm'];

// 判断是否为「宿主可直接连续播放」的纯直连音频源。
// 排除：HLS/播放列表、HTTP 明文、非标端口、已知断流域名、未知编码。
function isDirectPlayable(st) {
  if (!st || !st.streamUrl) return false;
  const url = String(st.streamUrl).trim();
  if (!/^https:\/\//i.test(url)) return false;
  if (/\.(m3u8|pls|m3u)(\?|$)/i.test(url)) return false;
  if (UNSTABLE_DOMAINS.some((d) => url.indexOf(d) !== -1)) return false;
  const portMatch = url.match(/^https:\/\/[^/:]+:(\d+)/);
  if (portMatch && !/^(80|443|8000|8080|8443)$/.test(portMatch[1])) return false;
  const codec = String(st.codec || '').toUpperCase();
  if (codec && !/^(MP3|AAC|AAC\+|OGG|OPUS)$/.test(codec)) return false;
  return true;
}

// 由 codec 推断宿主所需 mimeType（直播流也需明确，补齐 descriptor）。
function codecMime(codec) {
  const c = String(codec || '').toUpperCase();
  if (c === 'AAC' || c === 'AAC+') return 'audio/aac';
  if (c === 'OGG' || c === 'OPUS') return 'audio/ogg';
  return 'audio/mpeg';
}

const CATEGORIES = [
  { id: 'stable', label: '稳定精选', local: true },
  { id: 'top', label: '热门全球', params: { order: 'clickcount', reverse: 'true' } },
  { id: 'cn', label: '华语电台', params: { language: 'chinese', order: 'clickcount', reverse: 'true' } },
  { id: 'pop', label: '欧美流行', params: { tag: 'pop', order: 'votes', reverse: 'true' } },
  { id: 'jazz', label: '爵士轻音', params: { tag: 'jazz', order: 'votes', reverse: 'true' } },
  { id: 'lofi', label: '电子 / Lo-Fi', params: { tag: 'lofi', order: 'votes', reverse: 'true' } },
  { id: 'classical', label: '古典音乐', params: { tag: 'classical', order: 'votes', reverse: 'true' } },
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

function buildQuery(params) {
  const parts = [];
  for (const k of Object.keys(params)) {
    const v = params[k];
    if (v !== undefined && v !== null && String(v).length > 0) {
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
  }
  return parts.length > 0 ? '?' + parts.join('&') : '';
}

async function fetchRadioJson(path, params) {
  const qs = buildQuery(params || {});
  const custom = String((await host.storage.kvGet('customServerUrl')) || '').trim().replace(/\/+$/, '');
  const servers = custom ? [custom] : RADIO_SERVERS;
  let lastError = '无法连接电台集群';
  for (const base of servers) {
    try {
      const resp = await host.net.request({
        url: base + path + qs,
        method: 'GET',
        headers: {
          'User-Agent': 'MediaClient/3.0',
          'Accept': 'application/json',
        },
        timeoutMs: 10000,
      });
      if (resp.statusCode >= 200 && resp.statusCode < 300 && Array.isArray(resp.body)) {
        return resp.body;
      }
      lastError = 'HTTP ' + resp.statusCode;
    } catch (e) {
      lastError = String(e);
    }
  }
  throw new Error('全球电台目录暂不可用：' + lastError);
}

function normalizeStation(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const uuid = String(raw.stationuuid || raw.uuid || raw.id || '').trim();
  const name = String(raw.name || raw.title || '').trim();
  const streamUrl = String(raw.url_resolved || raw.url || raw.streamUrl || '').trim();
  if (!uuid || !name || !streamUrl) return null;
  const country = String(raw.country || '').trim();
  const countryCode = String(raw.countrycode || raw.countryCode || '').trim();
  const codec = String(raw.codec || '').trim().toUpperCase();
  const bitrate = Number(raw.bitrate || 0) || 0;
  const favicon = String(raw.favicon || raw.coverUrl || '').trim();
  const tags = String(raw.tags || '').trim();
  return {
    uuid,
    name,
    streamUrl,
    country,
    countryCode,
    codec,
    bitrate,
    favicon: favicon.startsWith('http://') || favicon.startsWith('https://') ? favicon : '',
    tags,
  };
}

function stationToTrack(st) {
  const subtitleParts = [];
  if (st.country) subtitleParts.push(st.country);
  if (st.codec) subtitleParts.push(st.codec);
  if (st.bitrate > 0) subtitleParts.push(st.bitrate + 'kbps');
  return {
    id: 'radio:' + st.uuid,
    sourceId: 'radio',
    title: st.name,
    artist: subtitleParts.length > 0 ? subtitleParts.join(' · ') : '全球直播电台',
    album: st.tags ? st.tags.split(',').slice(0, 3).join(' / ') : 'Live Radio',
    durationMs: 0,
    coverUri: st.favicon || undefined,
    quality: 'original',
    bitrate: st.bitrate > 0 ? st.bitrate : undefined,
    pluginExtra: {
      isLiveRadio: true,
      stationUuid: st.uuid,
      streamUrl: st.streamUrl,
      country: st.country,
      countryCode: st.countryCode,
      codec: st.codec,
      bitrate: st.bitrate,
      tags: st.tags,
    },
  };
}

function isFavorite(uuid) {
  return readJsonList(KV_FAVORITES).some((s) => s && s.uuid === uuid);
}

function toggleFavoriteStation(st) {
  const list = readJsonList(KV_FAVORITES);
  const idx = list.findIndex((s) => s && s.uuid === st.uuid);
  if (idx >= 0) {
    list.splice(idx, 1);
    writeJsonList(KV_FAVORITES, list);
    return false;
  }
  list.unshift(st);
  writeJsonList(KV_FAVORITES, list.slice(0, 200));
  return true;
}

function recordRecentStation(st) {
  const list = readJsonList(KV_RECENT).filter((s) => s && s.uuid !== st.uuid);
  list.unshift(st);
  writeJsonList(KV_RECENT, list.slice(0, 60));
}

function stationToSduiItem(st) {
  const fav = isFavorite(st.uuid);
  const metaParts = [];
  if (st.country) metaParts.push(st.country);
  if (st.codec) metaParts.push(st.codec);
  if (st.bitrate > 0) metaParts.push(st.bitrate + 'kbps');
  return {
    id: 'radio_item_' + st.uuid,
    title: st.name,
    subtitle: metaParts.length > 0 ? metaParts.join(' · ') : '全球直播电台',
    coverUrl: st.favicon || undefined,
    actionId: 'play_station',
    presentation: {
      coverShape: 'square',
      badges: [
        { text: 'LIVE', accentHex: '#30D158' },
        ...(fav ? [{ text: '已收藏', accentHex: '#FF3B5C' }] : []),
      ],
      trailingValue: st.countryCode || 'FM',
    },
    contextActions: [
      {
        id: 'toggle_favorite',
        label: fav ? '取消收藏电台' : '收藏此电台',
        payload: { station: st },
      },
    ],
    payload: { station: st },
  };
}

async function loadCategoryStations(chipId) {
  if (chipId === 'favorites') {
    return (await ensureJsonList(KV_FAVORITES)).map(normalizeStation).filter(Boolean);
  }
  if (chipId === 'recent') {
    return (await ensureJsonList(KV_RECENT)).map(normalizeStation).filter(Boolean);
  }
  if (chipId === 'stable') {
    // 稳定精选完全用内置实测源，离线也能列出，不依赖目录接口。
    return BUILTIN_STABLE.map(normalizeStation).filter(Boolean);
  }
  const cat = CATEGORIES.find((c) => c.id === chipId) || CATEGORIES[0];
  const hideBroken = (await host.storage.kvGet('hideBroken')) !== 'false';
  const playableOnly = (await host.storage.kvGet('playableOnly')) !== 'false';
  const params = Object.assign(
    { limit: playableOnly ? '120' : '36', hidebroken: hideBroken ? 'true' : 'false' },
    cat.params || {},
  );
  let stations = (await fetchRadioJson('/json/stations/search', params))
    .map(normalizeStation)
    .filter(Boolean);
  if (playableOnly) {
    stations = stations.filter(isDirectPlayable);
  }
  return stations.slice(0, 36);
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', '全球电台官方插件已激活', 'radio');
    return { ok: true };
  },

  async testConnection() {
    const list = await fetchRadioJson('/json/stations/search', {
      limit: '3',
      hidebroken: 'true',
      order: 'clickcount',
      reverse: 'true',
    });
    return {
      ok: true,
      message: '已连接 Radio Browser 集群（返回 ' + list.length + ' 个活跃电台）',
    };
  },

  async getHomeSections() {
    try {
      await ensureJsonList(KV_FAVORITES);
      const region = String((await host.storage.kvGet('defaultRegion')) || 'global');
      let stations = [];
      // 默认首页固定展示内置实测稳定源（华语优先），避免首页命中失效流导致频繁缓冲。
      // 关闭 playableOnly 时回退到目录接口按地区取热门。
      const playableOnly = (await host.storage.kvGet('playableOnly')) !== 'false';
      if (playableOnly) {
        stations = BUILTIN_STABLE.map(normalizeStation).filter(Boolean).slice(0, 9);
      }
      if (stations.length === 0) {
        const params = {
          limit: '60',
          hidebroken: 'true',
          order: 'clickcount',
          reverse: 'true',
        };
        if (region === 'cn') params.language = 'chinese';
        if (region === 'jp') params.countrycode = 'JP';
        if (region === 'us') params.countrycode = 'US';
        const rows = await fetchRadioJson('/json/stations/search', params);
        stations = rows.map(normalizeStation).filter(Boolean);
        if (playableOnly) stations = stations.filter(isDirectPlayable);
        stations = stations.slice(0, 9);
      }
      if (stations.length === 0) return [];
      return [
        {
          id: 'global_radio_featured',
          type: 'horizontal_shelf',
          title: '稳定精选电台',
          subtitle: '实测稳定直连 · 实时收听，减少缓冲',
          items: stations.map(stationToSduiItem),
        },
      ];
    } catch (_) {
      return [];
    }
  },

  async getLibraryPage(args) {
    const activeChip = (args && args.filterChipId) || 'top';
    let stations = [];
    let errorMsg = '';
    try {
      if (activeChip !== 'favorites' && activeChip !== 'recent') await ensureJsonList(KV_FAVORITES);
      stations = await loadCategoryStations(activeChip);
    } catch (e) {
      errorMsg = String(e);
    }

    const blocks = [
      {
        id: 'radio_category_chips',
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

    if (errorMsg) {
      blocks.push({
        id: 'radio_error',
        type: 'empty_state',
        title: '电台目录加载失败',
        subtitle: errorMsg,
      });
    } else if (stations.length === 0) {
      blocks.push({
        id: 'radio_empty',
        type: 'empty_state',
        title: activeChip === 'favorites'
            ? '暂无收藏电台'
            : activeChip === 'recent'
            ? '暂无最近收听电台'
            : '当前分类暂无可用电台',
        subtitle: '长按任意电台可添加到收藏列表',
      });
    } else {
      blocks.push({
        id: 'radio_station_list',
        type: 'media_list',
        title: (CATEGORIES.find((c) => c.id === activeChip) || CATEGORIES[0]).label +
            ' (' + stations.length + ')',
        items: stations.map(stationToSduiItem),
      });
    }

    return {
      id: 'global_radio_page_' + activeChip,
      title: '全球电台',
      subtitle: 'Radio Browser 全球直播目录',
      headerActions: [
        { id: 'random_station', label: '随机漫游', iconName: 'shuffle' },
      ],
      blocks,
    };
  },

  async search(args) {
    const q = String((args && args.query) || '').trim();
    if (!q) return { tracks: [] };
    const limit = Math.min(Number((args && args.limit) || 20), 40);
    const playableOnly = (await host.storage.kvGet('playableOnly')) !== 'false';
    const rows = await fetchRadioJson('/json/stations/search', {
      name: q,
      limit: String(playableOnly ? limit * 3 : limit),
      hidebroken: 'true',
      order: 'clickcount',
      reverse: 'true',
    });
    let stations = rows.map(normalizeStation).filter(Boolean);
    if (playableOnly) stations = stations.filter(isDirectPlayable);
    const tracks = stations.slice(0, limit).map(stationToTrack);
    return { tracks };
  },

  async resolveStream(args) {
    const track = args && args.track;
    const extra = (track && track.pluginExtra) || {};
    let streamUrl = String(extra.streamUrl || '').trim();
    let codec = String(extra.codec || '').trim();
    const uuid = String(extra.stationUuid || '').trim();

    // pluginExtra 丢失时，从 track.id（radio:<uuid>）反解，并从内置源找回直链。
    if (!streamUrl && track && typeof track.id === 'string' && track.id.indexOf('radio:') === 0) {
      const id = track.id.slice(6);
      const builtin = BUILTIN_STABLE.find((s) => s.uuid === id);
      if (builtin) {
        streamUrl = builtin.url_resolved;
        codec = builtin.codec;
      }
    }
    if (!streamUrl) return null;

    // 关键：不返回自定义 headers（README 5.15 教训——headers 会触发宿主走
    // 127.0.0.1 本地 loopback 缓存代理，chunked 直播流经代理打开失败/频繁缓冲）。
    // 点击遥测保留在后台，但不带 headers、不影响取流结果。
    if (uuid && uuid.indexOf('builtin_') !== 0) {
      host.net
        .request({
          url: RADIO_SERVERS[0] + '/json/url/' + encodeURIComponent(uuid),
          method: 'GET',
          timeoutMs: 4000,
        })
        .catch(() => {});
    }
    const mime = codecMime(codec);
    return {
      url: streamUrl,
      quality: 'original',
      mimeType: mime,
      requestedQuality: 'original',
      fileExtension: mime === 'audio/aac' ? 'aac' : mime === 'audio/ogg' ? 'ogg' : 'mp3',
      downloadUrl: streamUrl,
    };
  },

  async invokeAction(args) {
    const actionId = args && args.actionId;
    const payload = (args && args.payload) || {};

    if (actionId === 'select_category') {
      const page = await globalThis.sollinPlugin.getLibraryPage({
        filterChipId: payload.filterChipId || 'top',
      });
      return { page };
    }

    if (actionId === 'play_station') {
      const st = normalizeStation(payload.station);
      if (!st) return { toast: '电台流地址无效' };
      await ensureJsonList(KV_RECENT);
      recordRecentStation(st);
      return {
        toast: '正在调频至 ' + st.name,
        playTracks: [stationToTrack(st)],
        startIndex: 0,
      };
    }

    if (actionId === 'toggle_favorite') {
      const st = normalizeStation(payload.station);
      if (!st) return null;
      await ensureJsonList(KV_FAVORITES);
      const added = toggleFavoriteStation(st);
      return {
        toast: added ? '已收藏电台：' + st.name : '已取消收藏：' + st.name,
        refreshView: true,
      };
    }

    if (actionId === 'random_station') {
      const list = await loadCategoryStations('top');
      if (list.length === 0) return { toast: '暂未获取到电台' };
      const pick = list[Math.floor(Math.random() * list.length)];
      await ensureJsonList(KV_RECENT);
      recordRecentStation(pick);
      return {
        toast: '随机漫游：' + pick.name + (pick.country ? ' (' + pick.country + ')' : ''),
        playTracks: [stationToTrack(pick)],
        startIndex: 0,
      };
    }

    return null;
  },
};

// V6 official-style home presentation layer (keeps original actions and data flow).
(function(){
  var plugin = globalThis.sollinPlugin;
  if (!plugin || typeof plugin.getLibraryPage !== 'function') return;
  var originalGetLibraryPage = plugin.getLibraryPage.bind(plugin);
  plugin.getLibraryPage = async function(args) {
    var page = await originalGetLibraryPage(args);
    if (!page || !Array.isArray(page.blocks)) return page;
    page.subtitle = page.subtitle || "按地区与音乐风格浏览电台，收藏常听频道，或开启随机漫游。";
    var intro = { id: "global-radio_v6_intro", type: 'grouped_cards', title: "全球电台 · 随时发现好声音", items: [{"id": "radio_random", "title": "随机漫游", "subtitle": "从热门全球电台中随机选择一个频道", "actionId": "random_station", "presentation": {"badges": [{"text": "立即收听"}]}}] };
    if (!page.blocks.some(function(x){ return x && x.id === intro.id; })) page.blocks.unshift(intro);
    return page;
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
