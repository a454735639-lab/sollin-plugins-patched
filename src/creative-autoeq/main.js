/// <reference path="../../plugins/sdk-types/index.d.ts" />

const FREQS = ['31Hz', '62Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'];
const KV_ACTIVE_PROFILE = 'autoeq_active_profile_v1';
const KV_SEARCH_QUERY = 'autoeq_search_query_v1';
const KV_CATEGORY = 'autoeq_category_v1';

const PROFILES = [
  { id: 'airpods_pro_2', name: 'Apple AirPods Pro 2', category: 'tws', badge: 'TWS', desc: '均衡自然，微补次低频与 4kHz 空气感', preamp: -1.5, gains: [1.8, 1.2, 0.2, -0.6, 0.4, 0.8, 1.2, 1.5, 0.6, 1.0] },
  { id: 'airpods_max', name: 'Apple AirPods Max', category: 'overear', badge: '头戴', desc: '收敛 250Hz 暖糊，提亮人声与极高频', preamp: -2.0, gains: [0.5, 0.2, -0.8, -1.5, 0.0, 1.2, 2.2, 2.5, 1.4, 1.8] },
  { id: 'sony_wh1000xm5', name: 'Sony WH-1000XM5', category: 'overear', badge: '降噪', desc: '削减过量中低频浑浊，显著提升通透度', preamp: -2.2, gains: [-2.0, -3.2, -3.5, -2.0, 0.5, 1.8, 2.6, 3.0, 1.8, 1.5] },
  { id: 'sony_wf1000xm5', name: 'Sony WF-1000XM5', category: 'tws', badge: 'TWS', desc: '清理低频肥厚感，补齐 3k–6kHz 清晰度', preamp: -1.8, gains: [-1.2, -2.0, -1.8, -0.8, 0.6, 1.4, 2.0, 2.4, 1.2, 1.6] },
  { id: 'bose_qc_ultra', name: 'Bose QuietComfort Ultra', category: 'overear', badge: '降噪', desc: '平衡 V 型曲线，人声更靠前润泽', preamp: -1.5, gains: [-1.5, -2.2, -1.6, -0.5, 1.2, 1.8, 1.5, 1.2, 0.4, 0.8] },
  { id: 'senn_hd650', name: 'Sennheiser HD 650', category: 'overear', badge: '开放', desc: '经典哈曼低频下潜补足 + 轻掀面纱', preamp: -3.5, gains: [4.8, 3.2, 1.0, -1.2, -0.4, 0.2, 0.8, 1.6, 2.0, 2.4] },
  { id: 'senn_hd600', name: 'Sennheiser HD 600', category: 'overear', badge: '参考', desc: '补足超低频质感，保留中频黄金密度', preamp: -3.2, gains: [4.5, 2.8, 0.6, -0.4, 0.0, 0.2, -0.6, 0.4, 1.2, 1.8] },
  { id: 'senn_ie600', name: 'Sennheiser IE 600', category: 'iem', badge: 'IEM', desc: '柔化 8kHz 齿音峰，保留微动态与下潜', preamp: -1.0, gains: [0.6, 0.4, 0.0, -0.4, 0.5, 1.0, 0.8, -0.6, -2.8, 0.4] },
  { id: 'senn_ie900', name: 'Sennheiser IE 900', category: 'iem', badge: '旗舰', desc: '填补 2k–4kHz 凹陷，让流行人声更立体', preamp: -2.4, gains: [0.2, -0.4, -0.6, -0.2, 0.6, 1.8, 3.2, 2.6, -1.2, 0.8] },
  { id: 'moondrop_blessing3', name: '水月雨 Blessing 3', category: 'iem', badge: 'IEM', desc: '增加低频氛围厚度，更耐听不刺激', preamp: -2.0, gains: [2.8, 2.2, 1.0, 0.4, 0.0, -0.4, -0.8, -0.5, 0.2, 0.6] },
  { id: 'moondrop_aria2', name: '水月雨 Aria 2', category: 'iem', badge: 'IEM', desc: '贴近哈曼 2019 靶向，微提空气延展', preamp: -1.2, gains: [1.0, 0.6, -0.4, -0.6, 0.2, 0.6, 0.4, 0.8, 1.2, 1.4] },
  { id: 'ath_m50x', name: '铁三角 ATH-M50x', category: 'overear', badge: '监听', desc: '收敛中低频共振，改善声场通透度', preamp: -2.0, gains: [-1.0, -2.4, -2.8, -1.2, 0.8, 1.5, 1.8, 1.2, -0.8, 1.0] },
  { id: 'beyer_dt770', name: '拜雅 DT 770 Pro', category: 'overear', badge: '监听', desc: '精准抚平 8kHz 高频尖峰，大幅提升耐听度', preamp: -1.8, gains: [1.6, 0.8, -0.4, 1.2, 0.6, 0.4, 1.0, 0.8, -4.2, -1.2] },
  { id: 'apple_earpods', name: 'Apple EarPods（有线）', category: 'tws', badge: '经典', desc: '补足半入耳缺失的低频与高频细节', preamp: -3.8, gains: [5.2, 3.8, 1.6, -0.6, -0.8, 0.4, 1.2, 2.2, 2.8, 3.0] },
  { id: 'koss_portapro', name: 'Koss Porta Pro', category: 'overear', badge: '复古', desc: '洗去暖糊底色，呈现惊艳解析力', preamp: -2.5, gains: [1.5, -1.8, -3.2, -2.2, 0.4, 1.8, 2.6, 3.2, 2.4, 2.0] },
  { id: 'mood_night_guard', name: '深夜护耳柔和', category: 'mood', badge: '护耳', desc: '小音量等响度补偿 + 柔和滚降高频防疲劳', preamp: -1.5, gains: [2.2, 1.8, 1.0, 0.4, 0.2, -0.4, -1.2, -2.4, -3.5, -4.0] },
  { id: 'mood_vinyl_warm', name: '黑胶胆机暖声', category: 'mood', badge: '氛围', desc: '温润中低频 + 丝滑中频模拟黑胶质感', preamp: -2.0, gains: [2.0, 2.8, 2.2, 1.2, 0.8, 0.4, -0.6, -1.4, -2.0, -2.8] },
  { id: 'mood_vocal_focus', name: '清澈人声特写', category: 'mood', badge: '人声', desc: '突出 1k–4kHz 歌手口型与气息细节', preamp: -2.2, gains: [-1.5, -1.2, -0.6, 0.4, 2.0, 3.2, 2.8, 1.6, 0.4, -0.4] },
  { id: 'mood_cinema_space', name: '影院空间沉浸', category: 'mood', badge: '空间', desc: '深邃低频下潜 + 宽阔高频泛音空间感', preamp: -3.0, gains: [4.2, 3.4, 1.5, -0.8, -1.0, 0.6, 1.6, 2.8, 3.4, 3.8] },
  { id: 'mood_bass_punch', name: '弹性低频节奏', category: 'mood', badge: '电子', desc: '聚焦 31–125Hz 弹性打击感，不遮盖人声', preamp: -3.2, gains: [4.8, 4.2, 2.4, 0.0, -0.6, 0.6, 1.0, 1.6, 2.0, 1.4] },
];

const CATEGORIES = [
  { id: 'all', label: '全部预设' },
  { id: 'tws', label: '真无线 TWS' },
  { id: 'overear', label: '头戴耳机' },
  { id: 'iem', label: '入耳 Hi-Fi' },
  { id: 'mood', label: '场景氛围' },
];

function findProfile(id) {
  for (let i = 0; i < PROFILES.length; i++) {
    if (PROFILES[i].id === id) return PROFILES[i];
  }
  return null;
}

function buildCurveChartBlock(eqState) {
  const gains = Array.isArray(eqState.gains) && eqState.gains.length === 10
    ? eqState.gains
    : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  return {
    id: 'autoeq_curve_chart',
    type: 'bar_chart',
    title: '当前 10 段频响曲线',
    subtitle: eqState.enabled
      ? '已启用 · ' + (eqState.activePresetName || '自定义') + '（前置增益 ' + Number(eqState.preamp || 0).toFixed(1) + ' dB）'
      : '均衡器当前已关闭 · 选择下方耳机预设将自动开启',
    items: FREQS.map((freq, idx) => {
      const g = Number(gains[idx] || 0);
      const ratio = Math.max(0.06, Math.min(1.0, (g + 6.0) / 12.0));
      return {
        id: 'band_' + idx,
        title: freq,
        presentation: {
          trailingValue: (g >= 0 ? '+' : '') + g.toFixed(1) + ' dB',
          accentHex: g > 0.5 ? '#FF3B5C' : (g < -0.5 ? '#0A84FF' : '#8E8E93'),
        },
        payload: { ratio, value: g },
      };
    }),
  };
}

async function buildMainPage(category, query) {
  const eqState = await host.equalizer.getState();
  const activeId = (await host.storage.kvGet(KV_ACTIVE_PROFILE)) || '';
  const cat = category || (await host.storage.kvGet(KV_CATEGORY)) || 'all';
  const q = (query !== undefined ? query : ((await host.storage.kvGet(KV_SEARCH_QUERY)) || '')).trim().toLowerCase();

  const filtered = PROFILES.filter((p) => {
    if (cat !== 'all' && p.category !== cat) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q) || p.badge.toLowerCase().includes(q);
  });

  return {
    id: 'autoeq_studio_root',
    title: 'AutoEQ 调音工坊',
    subtitle: '哈曼曲线耳机补偿 & 场景音效',
    headerActions: [
      { id: 'toggleEq', label: eqState.enabled ? '关闭 EQ' : '开启 EQ', iconName: 'slider', isPrimary: !eqState.enabled },
      { id: 'resetEq', label: '恢复平直', iconName: 'refresh' },
    ],
    blocks: [
      {
        id: 'autoeq_mode_chips',
        type: 'chips_bar',
        chips: CATEGORIES.map((c) => ({
          id: 'mode_' + c.id,
          label: c.label,
          selected: c.id === cat,
          actionId: 'switchCategory',
          payload: { category: c.id },
        })),
      },
      {
        id: 'autoeq_search',
        type: 'prompt_input',
        title: '搜索你的耳机型号',
        placeholder: '输入 AirPods / Sony / HD650 / 水月雨 / 护耳...',
        submitActionId: 'searchProfiles',
        submitLabel: '检索',
        payload: { initialText: q },
        chips: [
          { id: 'q_airpods', label: 'AirPods', actionId: 'searchProfiles', payload: { text: 'AirPods' } },
          { id: 'q_sony', label: 'Sony', actionId: 'searchProfiles', payload: { text: 'Sony' } },
          { id: 'q_senn', label: '森海塞尔', actionId: 'searchProfiles', payload: { text: 'Sennheiser' } },
          { id: 'q_clear', label: '清空筛选', actionId: 'searchProfiles', payload: { text: '' } },
        ],
      },
      buildCurveChartBlock(eqState),
      {
        id: 'autoeq_profiles_list',
        type: 'action_group',
        title: '可选调音配置（' + filtered.length + '）',
        subtitle: '点击任意型号立即应用到宿主 10 段均衡器',
        columns: 1,
        actions: filtered.map((p) => ({
          id: 'applyProfile',
          label: p.name + '  [' + p.badge + ']',
          subtitle: p.desc,
          selected: activeId === p.id && eqState.enabled,
          accentHex: activeId === p.id ? '#FF3B5C' : null,
          payload: { profileId: p.id },
        })),
      },
    ],
  };
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', 'AutoEQ 耳机调音工坊已就绪');
  },

  async getLibraryPage() {
    return buildMainPage();
  },

  async getTrackActions({ track }) {
    if (!track) return [];
    return [
      {
        actionId: 'openTrackAutoEq',
        title: 'AutoEQ 场景调音推荐',
        subtitle: '为当前歌曲一键切换耳机曲线或氛围 EQ',
        iconName: 'slider',
        badge: 'EQ',
        order: 20,
      },
    ];
  },

  async onTrackChanged({ track }) {
    if (!track) return { ok: true };
    const nightGuard = (await host.storage.kvGet('nightGuardEnabled')) === 'true';
    if (!nightGuard) return { ok: true };
    const hour = new Date().getHours();
    if (hour >= 23 || hour < 6) {
      const p = findProfile('mood_night_guard');
      if (p) {
        await host.equalizer.applyCustom({
          enabled: true,
          preamp: p.preamp,
          gains: p.gains,
          presetName: p.name,
        });
        host.storage.kvSet(KV_ACTIVE_PROFILE, p.id);
      }
    }
    return { ok: true };
  },

  async invokeAction({ actionId, payload }) {
    if (actionId === 'switchCategory') {
      const cat = String((payload && payload.category) || 'all');
      host.storage.kvSet(KV_CATEGORY, cat);
      return { page: await buildMainPage(cat), replacePage: true };
    }
    if (actionId === 'searchProfiles') {
      const text = String((payload && (payload.text ?? payload.query)) || '').trim();
      host.storage.kvSet(KV_SEARCH_QUERY, text);
      return { page: await buildMainPage(undefined, text), replacePage: true };
    }
    if (actionId === 'applyProfile') {
      const profile = findProfile(String((payload && payload.profileId) || ''));
      if (!profile) return { toast: '未找到该调音预设' };
      await host.equalizer.applyCustom({
        enabled: true,
        preamp: profile.preamp,
        gains: profile.gains,
        presetName: profile.name,
      });
      host.storage.kvSet(KV_ACTIVE_PROFILE, profile.id);
      return {
        toast: '已应用「' + profile.name + '」均衡器曲线',
        page: await buildMainPage(),
        replacePage: true,
      };
    }
    if (actionId === 'toggleEq') {
      const current = await host.equalizer.getState();
      await host.equalizer.setEnabled(!current.enabled);
      return {
        toast: !current.enabled ? '已开启均衡器' : '已关闭均衡器',
        page: await buildMainPage(),
        replacePage: true,
      };
    }
    if (actionId === 'resetEq') {
      await host.equalizer.reset();
      host.storage.kvDelete(KV_ACTIVE_PROFILE);
      return {
        toast: '已恢复平直频响',
        page: await buildMainPage(),
        replacePage: true,
      };
    }
    if (actionId === 'openTrackAutoEq') {
      const track = (payload && payload.track) || {};
      const title = track.title || '当前歌曲';
      const eqState = await host.equalizer.getState();
      return {
        page: {
          id: 'autoeq_track_sheet',
          title: 'AutoEQ 调音推荐',
          subtitle: title + (track.artist ? ' · ' + track.artist : ''),
          blocks: [
            buildCurveChartBlock(eqState),
            {
              id: 'quick_mood_eq',
              type: 'action_group',
              title: '快速套用场景音效',
              columns: 2,
              actions: PROFILES.filter((p) => p.category === 'mood' || p.id === 'airpods_pro_2' || p.id === 'sony_wh1000xm5' || p.id === 'senn_hd650').map((p) => ({
                id: 'applyProfile',
                label: p.name,
                subtitle: p.badge,
                payload: { profileId: p.id },
              })),
            },
          ],
        },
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
    page.subtitle = page.subtitle || "按耳机型号筛选 EQ 曲线，也可为当前歌曲快速切换聆听场景。";
    var intro = { id: "creative-autoeq_v6_intro", type: 'grouped_cards', title: "耳机调音工坊", items: [] };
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
