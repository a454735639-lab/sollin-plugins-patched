/// <reference path="../../plugins/sdk-types/index.d.ts" />

const KV_HISTORY = 'ambient_dispatch_history_v1';

async function readHistory() {
  try {
    const raw = await host.storage.kvGet(KV_HISTORY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

async function appendHistory(entry) {
  const list = await readHistory();
  list.unshift({
    time: new Date().toISOString().slice(11, 19),
    ...entry,
  });
  try { await host.storage.kvSet(KV_HISTORY, JSON.stringify(list.slice(0, 20))); } catch (_) {}
}

async function dispatchAmbientSync(eventType, track, palette) {
  const results = [];
  const rgb = (palette && Array.isArray(palette.primaryRgb) && palette.primaryRgb.length === 3)
    ? palette.primaryRgb
    : [255, 59, 92];
  const hex = (palette && palette.primaryHex) || '#FF3B5C';

  // 1. Home Assistant Light Sync
  const haUrl = String((await host.storage.kvGet('haUrl')) || '').trim().replace(/\/+$/, '');
  const haEntity = String((await host.storage.kvGet('haLightEntity')) || '').trim();
  const haToken = (await host.storage.secretGet('haToken') || '').trim();
  if (haUrl && haEntity && haToken && eventType === 'track_changed') {
    const brightness = Math.max(10, Math.min(100, Number((await host.storage.kvGet('haBrightnessPct')) || 75)));
    try {
      const resp = await host.net.request({
        url: haUrl + '/api/services/light/turn_on',
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + haToken,
          'Content-Type': 'application/json',
        },
        body: {
          entity_id: haEntity,
          rgb_color: rgb,
          brightness_pct: brightness,
          transition: 1.2,
        },
        timeoutMs: 5000,
      });
      results.push('HA 氛围灯 ' + hex + ' (HTTP ' + resp.statusCode + ')');
    } catch (err) {
      results.push('HA 失败: ' + err);
    }
  }

  // 2. Generic Webhook / OBS / Discord relay
  const webhookUrl = String((await host.storage.kvGet('webhookUrl')) || '').trim();
  if (webhookUrl) {
    try {
      const resp = await host.net.request({
        url: webhookUrl,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: {
          event: eventType,
          timestampMs: Date.now(),
          track: track || null,
          palette: palette || null,
        },
        timeoutMs: 5000,
      });
      results.push('Webhook (HTTP ' + resp.statusCode + ')');
    } catch (err) {
      results.push('Webhook 失败: ' + err);
    }
  }

  if (results.length > 0) {
    await appendHistory({
      event: eventType,
      title: (track && track.title) ? track.title : '播放器状态',
      detail: results.join(' · '),
      hex,
    });
  }
  return results;
}

async function buildConsolePage() {
  const player = await host.player.getState();
  const palette = (player && player.palette) || await host.artwork.getCurrentPalette();
  const track = player && player.track;
  const hex = (palette && palette.primaryHex) || '#FF3B5C';
  const rgb = (palette && Array.isArray(palette.primaryRgb)) ? palette.primaryRgb : [255, 59, 92];
  const haUrl = String((await host.storage.kvGet('haUrl')) || '').trim();
  const webhookUrl = String((await host.storage.kvGet('webhookUrl')) || '').trim();
  const history = await readHistory();

  return {
    id: 'ambient_bridge_root',
    title: '智能联动桥',
    subtitle: '封面取色氛围灯 · OBS / Webhook 推送',
    headerActions: [
      { id: 'openSettings', label: '配置地址', iconName: 'settings', isPrimary: !haUrl && !webhookUrl },
      { id: 'testDispatch', label: '测试推送', iconName: 'radar' },
    ],
    blocks: [
      {
        id: 'ambient_status_kv',
        type: 'kv_stats',
        title: '实时取色与连接状态',
        items: [
          { id: 'st_hex', title: '封面主色', presentation: { trailingValue: hex } },
          { id: 'st_rgb', title: 'RGB 通道', presentation: { trailingValue: rgb.join(', ') } },
          { id: 'st_ha', title: 'Home Assistant', presentation: { trailingValue: haUrl ? '已配置' : '未配置' } },
          { id: 'st_wh', title: 'Webhook / OBS', presentation: { trailingValue: webhookUrl ? '已配置' : '未配置' } },
        ],
      },
      {
        id: 'ambient_rgb_chart',
        type: 'bar_chart',
        title: '当前封面 RGB 氛围光强',
        subtitle: track ? '正在播放：' + track.title + ' — ' + (track.artist || '') : '播放任意歌曲即可实时提取封面主色',
        items: [
          { id: 'c_r', title: 'Red 通道', presentation: { trailingValue: String(rgb[0]), accentHex: '#FF3B30' }, payload: { ratio: rgb[0] / 255, value: rgb[0] } },
          { id: 'c_g', title: 'Green 通道', presentation: { trailingValue: String(rgb[1]), accentHex: '#34C759' }, payload: { ratio: rgb[1] / 255, value: rgb[1] } },
          { id: 'c_b', title: 'Blue 通道', presentation: { trailingValue: String(rgb[2]), accentHex: '#0A84FF' }, payload: { ratio: rgb[2] / 255, value: rgb[2] } },
        ],
      },
      {
        id: 'ambient_quick_actions',
        type: 'action_group',
        title: '快捷联动操作',
        columns: 2,
        actions: [
          { id: 'testDispatch', label: '同步当前封面色到灯光', subtitle: '主色 ' + hex, isPrimary: true, accentHex: hex, payload: {} },
          { id: 'copyPayloadJson', label: '复制 OBS/状态 JSON', subtitle: '便于调试第三方联动', payload: {} },
          { id: 'openSettings', label: '配置 HA / Webhook', subtitle: '支持本地局域网地址', payload: {} },
          { id: 'clearHistory', label: '清空推送日志', isDestructive: true, payload: {} },
        ],
      },
      {
        id: 'ambient_history_list',
        type: 'comment_list',
        title: '最近联动推送记录（' + history.length + '）',
        items: history.length > 0 ? history.map((h, i) => ({
          id: 'hist_' + i,
          title: h.title || '事件',
          subtitle: h.detail || '',
          presentation: {
            metadataLine: (h.time || '') + ' · ' + (h.event || ''),
            trailingValue: h.hex || '',
            accentHex: h.hex || '#FF3B5C',
          },
        })) : [
          {
            id: 'hist_empty',
            title: '等待触发',
            subtitle: '在设置中填入 Home Assistant 或 Webhook 地址后，每次切歌都会自动同步氛围灯与直播状态。',
            presentation: { metadataLine: '实时事件监听中', trailingValue: '待命' },
          },
        ],
      },
    ],
  };
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', '氛围灯 & 智能联动桥已就绪');
  },

  async getLibraryPage() {
    return buildConsolePage();
  },

  async getTrackActions({ track }) {
    if (!track) return [];
    return [
      {
        actionId: 'testDispatch',
        title: '同步封面氛围灯 / 推送 Webhook',
        subtitle: '将当前歌曲与封面色板立即推送到外部设备',
        iconName: 'radar',
        badge: '联动',
        order: 40,
      },
    ];
  },

  async onTrackChanged({ track, palette }) {
    if (!track) return { ok: true };
    if ((await host.storage.kvGet('autoSyncOnTrackChange')) === 'false') {
      return { ok: true };
    }
    await dispatchAmbientSync('track_changed', track, palette);
    return { ok: true };
  },

  async onPlaybackStateChanged({ status, isPlaying, positionMs, durationMs, track }) {
    if ((await host.storage.kvGet('autoSyncOnTrackChange')) === 'false') {
      return { ok: true };
    }
    const webhookUrl = String((await host.storage.kvGet('webhookUrl')) || '').trim();
    if (!webhookUrl) return { ok: true };
    await dispatchAmbientSync('playback_' + status, track, null);
    return { ok: true };
  },

  async invokeAction({ actionId }) {
    if (actionId === 'openSettings') {
      return { openSettings: true };
    }
    if (actionId === 'testDispatch') {
      const player = await host.player.getState();
      const palette = (player && player.palette) || await host.artwork.getCurrentPalette();
      const results = await dispatchAmbientSync('track_changed', player && player.track, palette);
      return {
        toast: results.length > 0 ? results.join(' · ') : '请先在插件设置中填写 Home Assistant 或 Webhook 地址',
        page: await buildConsolePage(),
        replacePage: true,
      };
    }
    if (actionId === 'copyPayloadJson') {
      const player = await host.player.getState();
      const json = JSON.stringify(player || {}, null, 2);
      return { copyText: json, toast: '当前播放态与封面色板 JSON 已复制' };
    }
    if (actionId === 'clearHistory') {
      host.storage.kvDelete(KV_HISTORY);
      return { toast: '推送记录已清空', page: await buildConsolePage(), replacePage: true };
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
    page.subtitle = page.subtitle || "将当前播放歌曲与封面色彩同步到 Home Assistant 或 Webhook，并查看推送记录。";
    var intro = { id: "creative-ambient-bridge_v6_intro", type: 'grouped_cards', title: "智能氛围联动控制台", items: [{"id": "ambient_test", "title": "测试一次联动", "subtitle": "检查当前播放状态与外部设备连接", "actionId": "testDispatch", "presentation": {"badges": [{"text": "测试"}]}}] };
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
