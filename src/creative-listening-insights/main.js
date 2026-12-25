/// <reference path="../../plugins/sdk-types/index.d.ts" />

function computeMusicPersona(summary) {
  const totalPlays = Number(summary.totalPlays || 0);
  const peak = summary.peakHour;
  const hourly = Array.isArray(summary.hourlyPlays) ? summary.hourlyPlays : [];
  let nightPlays = 0;
  for (let h = 22; h < 24; h++) nightPlays += Number(hourly[h] || 0);
  for (let h = 0; h < 5; h++) nightPlays += Number(hourly[h] || 0);
  const nightRatio = totalPlays > 0 ? nightPlays / totalPlays : 0;

  const uniqueTracks = Number(summary.uniqueTracks || 0);
  const repeatFactor = uniqueTracks > 0 ? totalPlays / uniqueTracks : 0;

  const topQual = Array.isArray(summary.qualityBreakdown) && summary.qualityBreakdown[0]
    ? String(summary.qualityBreakdown[0].qualityWire || '').toLowerCase()
    : '';
  const isHiRes = topQual.includes('flac') || topQual.includes('hires') || topQual.includes('master') || topQual.includes('original');

  if (totalPlays < 5) {
    return {
      code: 'NEWBIE · 初遇乐章',
      title: '刚刚启程的音乐探索者',
      desc: '再多听几首歌，我将为你解锁专属音乐人格、作息分布与偏爱流派画像！',
    };
  }
  if (nightRatio >= 0.35 || (peak !== null && peak !== undefined && (peak >= 22 || peak <= 3))) {
    return {
      code: 'INFP · 深夜巡航者',
      title: '在凌晨与旋律独处的浪漫派',
      desc: '你的听歌高峰集中在夜深人静时刻，音乐是你最私密的情绪充电站。',
    };
  }
  if (isHiRes && repeatFactor >= 2.2) {
    return {
      code: 'INTJ · 无损鉴赏家',
      title: '偏爱极致音质与反复咀嚼的发烧友',
      desc: '对母带与无损细节有执着追求，遇到心头好会反复循环直到听清每一轨乐器。',
    };
  }
  if (repeatFactor < 1.5) {
    return {
      code: 'ENFP · 无限漫游者',
      title: '永远在发现下一首宝藏的好奇耳朵',
      desc: '你的曲库广度极高，总能从榜单、电台与私人歌单里挖掘新鲜旋律。',
    };
  }
  return {
    code: 'ISFJ · 质感收藏家',
    title: '用歌单记录四季与心境的生活家',
    desc: '听歌节奏稳定均衡，既有忠实陪伴的老歌，也不排斥随时闯入的新声。',
  };
}

function formatHours(ms) {
  const mins = Math.round(Number(ms || 0) / 60000);
  if (mins < 60) return mins + ' 分钟';
  return (mins / 60).toFixed(1) + ' 小时';
}

async function scrapeItunesCandidates(track) {
  const term = [track.title || '', track.artist || ''].join(' ').trim();
  if (!term) return [];
  const url = 'https://itunes.apple.com/search?entity=song&limit=5&country=CN&term=' + encodeURIComponent(term);
  const resp = await host.net.request({ url, method: 'GET', timeoutMs: 8000 });
  if (resp.statusCode < 200 || resp.statusCode >= 300 || !resp.body) return [];
  const results = Array.isArray(resp.body.results) ? resp.body.results : [];
  return results.map((r, idx) => {
    const rawArt = String(r.artworkUrl100 || '');
    const hdArt = rawArt ? rawArt.replace(/100x100bb/i, '1000x1000bb') : null;
    const year = r.releaseDate ? String(r.releaseDate).slice(0, 4) : null;
    return {
      title: r.trackName || track.title,
      artist: r.artistName || track.artist,
      album: r.collectionName || '',
      coverUrl: hdArt,
      releaseYear: year,
      genre: r.primaryGenreName || '',
      trackNumber: r.trackNumber || null,
      confidence: Math.max(0.5, 0.95 - idx * 0.1),
      sourceLabel: 'iTunes Hi-Res',
    };
  });
}

async function buildReportPage(activeTab) {
  const tab = activeTab || 'insights';
  const blocks = [
    {
      id: 'insights_mode_chips',
      type: 'chips_bar',
      chips: [
        { id: 'mode_insights', label: '音乐人格与洞察', selected: tab === 'insights', actionId: 'switchTab', payload: { tab: 'insights' } },
        { id: 'mode_audit', label: '曲库体检与刮削', selected: tab === 'audit', actionId: 'switchTab', payload: { tab: 'audit' } },
      ],
    },
  ];

  if (tab === 'audit') {
    const tracks = await host.library.queryTracks({ limit: 300 });
    const playlists = await host.library.getPlaylists();
    const seen = new Map();
    const duplicates = [];
    const missingMeta = [];
    for (const t of tracks) {
      const key = (t.title || '').trim().toLowerCase() + '::' + (t.artist || '').trim().toLowerCase();
      if (seen.has(key)) duplicates.push(t);
      else seen.set(key, t);
      if (!t.album || (!t.coverUrl && !t.coverPath)) {
        missingMeta.push(t);
      }
    }

    blocks.push({
      id: 'audit_stats',
      type: 'kv_stats',
      title: '曲库健康体检概览',
      items: [
        { id: 'a_total', title: '已扫描曲目', presentation: { trailingValue: String(tracks.length) } },
        { id: 'a_pl', title: '自建歌单', presentation: { trailingValue: String(playlists.length) } },
        { id: 'a_dup', title: '疑似重复', presentation: { trailingValue: String(duplicates.length) } },
        { id: 'a_miss', title: '待刮削补全', presentation: { trailingValue: String(missingMeta.length) } },
      ],
    });

    if (missingMeta.length > 0) {
      blocks.push({
        id: 'audit_missing_list',
        type: 'media_list',
        title: '缺失封面或专辑的曲目（点击一键在线刮削）',
        items: missingMeta.slice(0, 20).map((t) => ({
          id: t.id,
          title: t.title,
          subtitle: (t.artist || '未知歌手') + (t.album ? ' · ' + t.album : ' · 缺少专辑名'),
          actionId: 'openScraperForTrack',
          presentation: { badges: [{ text: '刮削修复' }] },
          payload: { track: t },
        })),
      });
    } else {
      blocks.push({
        id: 'audit_clean_card',
        type: 'markdown_card',
        title: '曲库非常整洁！',
        body: '当前抽检的曲目均已具备完整专辑与封面信息。你也可以在任意歌曲的播放页「更多」菜单中手动触发高清封面刮削。',
      });
    }

    if (duplicates.length > 0) {
      blocks.push({
        id: 'audit_dup_list',
        type: 'media_list',
        title: '发现的同名重复曲目',
        items: duplicates.slice(0, 15).map((t) => ({
          id: 'dup_' + t.id,
          title: t.title,
          subtitle: t.artist + ' · 来源 ' + (t.sourceId || 'local'),
          presentation: { badges: [{ text: '重复' }] },
        })),
      });
    }

    return {
      id: 'insights_audit_page',
      title: '曲库体检',
      subtitle: '重复检测与高清元数据刮削',
      blocks,
    };
  }

  const summary = await host.stats.getSummary({ limit: 10 });
  const persona = computeMusicPersona(summary);
  const hourly = Array.isArray(summary.hourlyPlays) ? summary.hourlyPlays : [];
  const buckets = [
    { label: '深夜 00–04', sum: (hourly[0] || 0) + (hourly[1] || 0) + (hourly[2] || 0) + (hourly[3] || 0) },
    { label: '清晨 04–08', sum: (hourly[4] || 0) + (hourly[5] || 0) + (hourly[6] || 0) + (hourly[7] || 0) },
    { label: '上午 08–12', sum: (hourly[8] || 0) + (hourly[9] || 0) + (hourly[10] || 0) + (hourly[11] || 0) },
    { label: '午后 12–16', sum: (hourly[12] || 0) + (hourly[13] || 0) + (hourly[14] || 0) + (hourly[15] || 0) },
    { label: '傍晚 16–20', sum: (hourly[16] || 0) + (hourly[17] || 0) + (hourly[18] || 0) + (hourly[19] || 0) },
    { label: '夜晚 20–24', sum: (hourly[20] || 0) + (hourly[21] || 0) + (hourly[22] || 0) + (hourly[23] || 0) },
  ];
  const maxBucket = Math.max(1, ...buckets.map((b) => b.sum));

  const shareText = '【我的听歌报告】\n音乐人格：' + persona.code + '\n累计播放：' + (summary.totalPlays || 0) + ' 次（' + formatHours(summary.totalListenedMs) + '）\n听过曲目：' + (summary.uniqueTracks || 0) + ' 首';

  blocks.push({
    id: 'persona_card',
    type: 'markdown_card',
    title: '你的音乐人格',
    body: '## ' + persona.code + '\n### ' + persona.title + '\n> ' + persona.desc,
    actions: [
      { id: 'copyReport', label: '复制我的音乐报告', isPrimary: true, payload: { text: shareText } },
    ],
  });

  blocks.push({
    id: 'insights_kv',
    type: 'kv_stats',
    items: [
      { id: 'k_plays', title: '累计播放', presentation: { trailingValue: String(summary.totalPlays || 0) + ' 次' } },
      { id: 'k_time', title: '聆听时长', presentation: { trailingValue: formatHours(summary.totalListenedMs) } },
      { id: 'k_unique', title: '涉猎曲目', presentation: { trailingValue: String(summary.uniqueTracks || 0) + ' 首' } },
      { id: 'k_peak', title: '黄金时段', presentation: { trailingValue: summary.peakHour != null ? summary.peakHour + ':00' : '--' } },
    ],
  });

  blocks.push({
    id: 'hourly_chart',
    type: 'bar_chart',
    title: '24 小时听歌作息分布',
    items: buckets.map((b, i) => ({
      id: 'h_' + i,
      title: b.label,
      presentation: {
        trailingValue: b.sum + ' 次',
        accentHex: b.sum === maxBucket && b.sum > 0 ? '#FF3B5C' : '#5E5CE6',
      },
      payload: { ratio: b.sum / maxBucket, value: b.sum },
    })),
  });

  if (Array.isArray(summary.topArtists) && summary.topArtists.length > 0) {
    const maxArtist = Math.max(1, Number(summary.topArtists[0].plays || 1));
    blocks.push({
      id: 'top_artists_chart',
      type: 'bar_chart',
      title: '最常陪伴你的歌手',
      items: summary.topArtists.slice(0, 6).map((a, idx) => ({
        id: 'art_' + idx,
        title: a.artist,
        presentation: {
          trailingValue: a.plays + ' 次 · ' + a.uniqueTracks + ' 首',
          accentHex: idx === 0 ? '#FF3B5C' : '#0A84FF',
        },
        payload: { ratio: Number(a.plays || 0) / maxArtist, value: a.plays },
      })),
    });
  }

  return {
    id: 'insights_root',
    title: '听歌洞察',
    subtitle: '音乐人格 · 作息分布 · 曲库刮削',
    blocks,
  };
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', '听歌洞察 & 元数据刮削官已就绪');
  },

  async getHomeSections() {
    const summary = await host.stats.getSummary({ limit: 3 });
    const persona = computeMusicPersona(summary);
    return [
      {
        id: 'listening_mbti_card',
        type: 'grouped_cards',
        title: '我的听歌人格',
        items: [
          {
            id: 'mbti_home_tile',
            title: persona.code,
            subtitle: persona.title + ' · 已累计听歌 ' + (summary.totalPlays || 0) + ' 次',
            actionId: 'switchTab',
            presentation: { badges: [{ text: '查看报告' }] },
            payload: { tab: 'insights' },
          },
        ],
      },
    ];
  },

  async getLibraryPage() {
    return buildReportPage('insights');
  },

  async getTrackActions({ track }) {
    if (!track) return [];
    return [
      {
        actionId: 'openScraperForTrack',
        title: '在线刮削高清封面与元数据',
        subtitle: '通过 iTunes 检索高清封面、专辑名、发行年份',
        iconName: 'disc',
        badge: '刮削',
        order: 30,
      },
    ];
  },

  async scrapeMetadata({ track }) {
    if (!track) return [];
    return scrapeItunesCandidates(track);
  },

  async invokeAction({ actionId, payload }) {
    if (actionId === 'switchTab') {
      return {
        page: await buildReportPage(String((payload && payload.tab) || 'insights')),
        replacePage: true,
      };
    }
    if (actionId === 'copyReport') {
      return { copyText: String((payload && payload.text) || ''), toast: '听歌报告已复制到剪贴板' };
    }
    if (actionId === 'openScraperForTrack') {
      const track = payload && payload.track;
      if (!track) return { toast: '未指定要刮削的曲目' };
      let candidates = [];
      try {
        candidates = await scrapeItunesCandidates(track);
      } catch (err) {
        host.log('warn', 'iTunes 刮削失败: ' + err);
      }
      if (candidates.length === 0) {
        return {
          page: {
            id: 'scraper_empty_' + track.id,
            title: '元数据刮削',
            subtitle: track.title,
            blocks: [
              {
                id: 'scraper_none',
                type: 'markdown_card',
                title: '暂未匹配到候选元数据',
                body: '未在 iTunes 曲库检索到《' + track.title + '》的匹配条目，可检查网络或曲目标题后重试。',
              },
            ],
          },
        };
      }
      return {
        page: {
          id: 'scraper_results_' + track.id,
          title: '选择刮削元数据',
          subtitle: '点击任意候选结果立即写回曲库',
          blocks: [
            {
              id: 'scraper_candidates',
              type: 'media_list',
              title: 'iTunes 高清匹配结果（' + candidates.length + '）',
              items: candidates.map((c, idx) => ({
                id: 'cand_' + idx,
                title: c.title + (c.releaseYear ? ' (' + c.releaseYear + ')' : ''),
                subtitle: c.artist + (c.album ? ' · ' + c.album : '') + (c.genre ? ' · ' + c.genre : ''),
                coverUrl: c.coverUrl || undefined,
                actionId: 'applyScrapedMeta',
                presentation: { badges: [{ text: '应用' }] },
                payload: { trackId: track.id, patch: c },
              })),
            },
          ],
        },
      };
    }
    if (actionId === 'applyScrapedMeta') {
      const trackId = String((payload && payload.trackId) || '');
      const patch = (payload && payload.patch) || {};
      if (!trackId) return { toast: '曲目 ID 缺失' };
      const res = await host.library.updateTrackMeta(trackId, patch);
      return {
        toast: res && res.ok ? '元数据与高清封面已写入曲库！' : '写入失败：该曲目尚未保存在本地统一曲库中',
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
    page.subtitle = page.subtitle || "查看听歌人格、收听习惯与曲库质量，并整理封面和元数据。";
    var intro = { id: "creative-listening-insights_v6_intro", type: 'grouped_cards', title: "音乐数据与曲库体检", items: [{"id": "insights_report", "title": "查看音乐人格报告", "subtitle": "分析收听习惯与音乐偏好", "actionId": "switchTab", "payload": {"tab": "insights"}}] };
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
