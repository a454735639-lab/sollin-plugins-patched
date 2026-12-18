/// <reference path="../../plugins/sdk-types/index.d.ts" />

const RADIO_SERVERS = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
];

const KV_FAVORITES = 'radio_favorites_v1';
const KV_RECENT = 'radio_recent_v1';

const CATEGORIES = [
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
  const cat = CATEGORIES.find((c) => c.id === chipId) || CATEGORIES[0];
  const hideBroken = (await host.storage.kvGet('hideBroken')) !== 'false';
  const params = Object.assign(
    { limit: '36', hidebroken: hideBroken ? 'true' : 'false' },
    cat.params || {},
  );
  const rows = await fetchRadioJson('/json/stations/search', params);
  return rows.map(normalizeStation).filter(Boolean);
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
      const params = {
        limit: '10',
        hidebroken: 'true',
        order: 'clickcount',
        reverse: 'true',
      };
      if (region === 'cn') params.language = 'chinese';
      if (region === 'jp') params.countrycode = 'JP';
      if (region === 'us') params.countrycode = 'US';
      const rows = await fetchRadioJson('/json/stations/search', params);
      const stations = rows.map(normalizeStation).filter(Boolean);
      if (stations.length === 0) return [];
      return [
        {
          id: 'global_radio_featured',
          type: 'horizontal_shelf',
          title: '全球直播电台',
          subtitle: '实时收听世界各地 FM 与网络电台',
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
    const rows = await fetchRadioJson('/json/stations/search', {
      name: q,
      limit: String(limit),
      hidebroken: 'true',
      order: 'clickcount',
      reverse: 'true',
    });
    const tracks = rows
      .map(normalizeStation)
      .filter(Boolean)
      .map(stationToTrack);
    return { tracks };
  },

  async resolveStream(args) {
    const track = args && args.track;
    const extra = (track && track.pluginExtra) || {};
    const streamUrl = String(extra.streamUrl || '').trim();
    if (!streamUrl) return null;
    const uuid = String(extra.stationUuid || '').trim();
    if (uuid) {
      // Best-effort click telemetry per Radio Browser API policy.
      host.net
        .request({
          url: RADIO_SERVERS[0] + '/json/url/' + encodeURIComponent(uuid),
          method: 'GET',
          headers: { 'User-Agent': 'MediaClient/3.0' },
          timeoutMs: 4000,
        })
        .catch(() => {});
    }
    return {
      url: streamUrl,
      quality: 'original',
      headers: { 'User-Agent': 'MediaClient/3.0' },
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
