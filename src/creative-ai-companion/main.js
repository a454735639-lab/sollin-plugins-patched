/// <reference path="../../plugins/sdk-types/index.d.ts" />

const KV_NOTES = 'ai_track_notes_v1';
const KV_LAST_DJ = 'ai_last_dj_v1';

// 宿主 KV 为异步：种子预读 + memo，readJson 保持同步签名。
const AI_KV_KEYS = [KV_NOTES, KV_LAST_DJ, 'apiBaseUrl', 'model', 'enableLyricCleanup', 'enableLyricTranslate'];
const aiKvMemo = Object.create(null);
Promise.all(
  AI_KV_KEYS.map((k) =>
    Promise.resolve()
      .then(() => host.storage.kvGet(k))
      .then((v) => { if (v !== undefined && v !== null && v !== '') aiKvMemo[k] = v; })
      .catch(() => {}),
  ),
);

function readJson(key, fallback) {
  try {
    const raw = aiKvMemo[key];
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeJson(key, val) {
  const s = JSON.stringify(val);
  aiKvMemo[key] = s;
  try {
    host.storage.kvSet(key, s);
  } catch (_) {}
}

async function callLlm(systemPrompt, userPrompt) {
  const baseUrl = String((await host.storage.kvGet('apiBaseUrl')) || '').trim().replace(/\/+$/, '');
  const apiKey = (await host.storage.secretGet('apiKey') || '').trim();
  const model = String((await host.storage.kvGet('model')) || 'deepseek-chat').trim();
  if (!baseUrl || !apiKey) return null;

  const url = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : baseUrl + '/chat/completions';
  const resp = await host.net.request({
    url,
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
    },
    body: {
      model,
      temperature: 0.7,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    },
    timeoutMs: 14000,
  });
  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    throw new Error('LLM HTTP ' + resp.statusCode);
  }
  const data = resp.body;
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  return typeof content === 'string' ? content.trim() : null;
}

function offlineAppreciation(track) {
  const title = track.title || '未知曲目';
  const artist = track.artist || '未知歌手';
  const album = track.album || '单曲收录';
  const durMin = track.durationMs ? (Math.floor(track.durationMs / 60000) + ':' + String(Math.floor((track.durationMs % 60000) / 1000)).padStart(2, '0')) : '未知时长';
  const qual = (track.quality || 'original').toUpperCase();
  return [
    '## 《' + title + '》听感手记',
    '- **演唱者**：' + artist + ' · **专辑**：' + album,
    '- **规格参数**：' + qual + ' · 时长 ' + durMin,
    '### 聆听建议',
    '> 试着闭上眼睛把注意力放在人声气息与底鼓之间的留白；若使用开放式或高解析耳机，可搭配 AutoEQ 切换不同声场风格体验层次变化。',
    '- 在插件设置填入任意 OpenAI 兼容 API（DeepSeek / OpenAI / Ollama）即可解锁实时 AI 创作背景、和弦分析与外语歌词精译。',
  ].join('\n');
}

function buildTrackNoteBlock(track) {
  const allNotes = readJson(KV_NOTES, {});
  const list = Array.isArray(allNotes[track.id]) ? allNotes[track.id] : [];
  return {
    id: 'track_notes_list',
    type: 'comment_list',
    title: '我的专属乐评笔记（' + list.length + '）',
    subtitle: '记录此时此刻听这首歌的心情，本地永久留存',
    items: list.length > 0 ? list.map((n, idx) => ({
      id: 'note_' + idx,
      title: n.author || '我',
      subtitle: n.text,
      presentation: {
        metadataLine: n.time || '',
        trailingValue: '笔记',
        accentHex: '#FF3B5C',
      },
    })) : [
      {
        id: 'note_placeholder',
        title: 'AI 副驾驶',
        subtitle: '还没有写下关于这首歌的听歌笔记，在上方输入框写一句留作纪念吧。',
        presentation: { metadataLine: '提示', trailingValue: '♪' },
      },
    ],
  };
}

async function buildDjHomePage() {
  const player = await host.player.getState();
  const lastDj = readJson(KV_LAST_DJ, null);
  const track = player && player.track;

  const blocks = [
    {
      id: 'ai_dj_prompt',
      type: 'prompt_input',
      title: '告诉 AI DJ 你现在的心情',
      subtitle: '输入场景或情绪，结合你的曲库生成专属队列与电台串词',
      placeholder: '例如：雨夜开车、深夜专注写代码、轻松周末午后...',
      submitActionId: 'runMoodDj',
      submitLabel: '点歌',
      chips: [
        { id: 'm_rain', label: '雨夜开车', actionId: 'runMoodDj', payload: { text: '雨夜开车，舒缓沉静' } },
        { id: 'm_focus', label: '专注工作', actionId: 'runMoodDj', payload: { text: '专注心流，不吵不闹' } },
        { id: 'm_energy', label: '元气通勤', actionId: 'runMoodDj', payload: { text: '充满活力的节奏感' } },
        { id: 'm_nostalgia', label: '怀旧金曲', actionId: 'runMoodDj', payload: { text: '怀旧经典老歌' } },
      ],
    },
  ];

  if (track) {
    blocks.push({
      id: 'ai_now_playing_card',
      type: 'markdown_card',
      title: '当前正在播放',
      body: '**' + track.title + '** — ' + (track.artist || '未知歌手') + '\n点击下方按钮立即生成深度赏析或记录听歌笔记。',
      actions: [
        { id: 'analyzeTrack', label: 'AI 赏析当前歌曲', isPrimary: true, payload: { track } },
        { id: 'openTrackNotes', label: '打开听歌笔记', payload: { track } },
      ],
    });
  }

  if (lastDj && lastDj.story) {
    blocks.push({
      id: 'ai_last_dj_card',
      type: 'markdown_card',
      title: '电台 DJ 串词 · ' + (lastDj.mood || ''),
      body: lastDj.story,
      actions: lastDj.tracks && lastDj.tracks.length > 0 ? [
        { id: 'playDjBatch', label: '重新播放这组歌单（' + lastDj.tracks.length + ' 首）', isPrimary: true, payload: { tracks: lastDj.tracks } },
      ] : [],
    });
  }

  if (lastDj && Array.isArray(lastDj.tracks) && lastDj.tracks.length > 0) {
    blocks.push({
      id: 'ai_dj_tracks',
      type: 'media_list',
      title: 'AI 为你挑选的曲目',
      items: lastDj.tracks.map((t, idx) => ({
        id: t.id,
        title: t.title,
        subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
        coverUrl: t.coverUrl || undefined,
        actionId: 'playDjBatch',
        payload: { tracks: lastDj.tracks, startIndex: idx },
      })),
    });
  }

  return {
    id: 'ai_companion_root',
    title: 'AI 音乐副驾驶',
    subtitle: '情绪 DJ · 歌曲赏析 · 歌词增强',
    headerActions: [
      { id: 'openSettings', label: '配置模型', iconName: 'settings' },
    ],
    blocks,
  };
}

function isMostlyNonChinese(text) {
  const letters = (text.match(/[a-zA-Z\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const han = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return letters > 24 && letters > han * 3;
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', 'AI 音乐副驾驶 & 歌词工坊已就绪');
  },

  async getLibraryPage() {
    return buildDjHomePage();
  },

  async getTrackActions({ track }) {
    if (!track) return [];
    return [
      {
        actionId: 'analyzeTrack',
        title: 'AI 深度赏析 & 创作背景',
        subtitle: '解读歌曲氛围、编曲与聆听笔记',
        iconName: 'sparkles',
        badge: 'AI',
        order: 10,
      },
      {
        actionId: 'openTrackNotes',
        title: '我的听歌笔记 / 乐评',
        subtitle: '查看或写下关于这首歌的心情记录',
        iconName: 'doc_text',
        order: 15,
      },
    ];
  },

  async transformLyrics({ track, lyric }) {
    if (!lyric || !lyric.lyric) return lyric;
    let mainLyric = String(lyric.lyric);
    let tlyric = lyric.tlyric || null;

    // 1. Optional LRC noise cleanup
    const cleanupEnabled = (await host.storage.kvGet('enableLyricCleanup')) !== 'false';
    if (cleanupEnabled) {
      const noiseRe = /^\[[0-9:.]+\]\s*(纯音乐，请欣赏|QQ音乐|网易云音乐|酷狗音乐|制作人\s*[:：]|混音\s*[:：]|母带\s*[:：]|OP\s*[:：]|SP\s*[:：])/i;
      mainLyric = mainLyric
        .split('\n')
        .filter((line) => !noiseRe.test(line.trim()))
        .join('\n');
    }

    // 2. Optional AI translation when tlyric is absent and lyrics are foreign
    const translateEnabled = (await host.storage.kvGet('enableLyricTranslate')) === 'true';
    if (translateEnabled && (!tlyric || !String(tlyric).trim()) && isMostlyNonChinese(mainLyric)) {
      const cacheKey = 'ai_tlyric_' + host.utils.crypto.md5((track && track.id ? track.id : '') + '|' + mainLyric.slice(0, 180));
      const cached = await host.storage.kvGet(cacheKey);
      if (cached) {
        tlyric = cached;
      } else {
        try {
          const lines = mainLyric.split('\n').filter((l) => /^\[[0-9:.]+\].+/.test(l.trim())).slice(0, 45);
          if (lines.length > 0) {
            const translated = await callLlm(
              '你是专业歌词翻译，请保留每行开头的 [mm:ss.xx] 时间戳，将歌词译为优美自然的简体中文，只输出翻译后的 LRC 行，不要任何解释。',
              lines.join('\n')
            );
            if (translated && translated.includes('[')) {
              tlyric = translated;
              host.storage.kvSet(cacheKey, translated);
            }
          }
        } catch (err) {
          host.log('warn', 'AI 歌词翻译跳过: ' + err);
        }
      }
    }

    return {
      lyric: mainLyric,
      tlyric,
      rlyric: lyric.rlyric || null,
      lxlyric: lyric.lxlyric || null,
    };
  },

  async invokeAction({ actionId, payload }) {
    if (actionId === 'openSettings') {
      return { openSettings: true };
    }
    if (actionId === 'analyzeTrack') {
      const track = (payload && payload.track) || ((await host.player.getState()).track);
      if (!track) return { toast: '当前没有正在播放的歌曲' };
      let content = null;
      try {
        content = await callLlm(
          '你是资深音乐编辑，请用简洁优雅的 Markdown（## 标题、- 要点、> 引语）介绍这首歌的音乐风格、听感亮点、适合的聆听场景和简短乐评，总字数控制在 220 字以内。',
          '歌曲：《' + track.title + '》，歌手：' + (track.artist || '未知') + '，专辑：' + (track.album || '未知')
        );
      } catch (err) {
        host.log('warn', 'AI 赏析回退离线模式: ' + err);
      }
      const body = content || offlineAppreciation(track);
      return {
        page: {
          id: 'ai_analyze_' + track.id,
          title: '歌曲赏析',
          subtitle: track.title + ' · ' + (track.artist || ''),
          blocks: [
            {
              id: 'ai_analysis_card',
              type: 'markdown_card',
              title: content ? 'AI 深度赏析' : '离线听感手记',
              body,
              actions: [
                { id: 'copyNote', label: '复制赏析文本', isPrimary: true, payload: { text: body } },
                { id: 'openTrackNotes', label: '写一句听歌笔记', payload: { track } },
              ],
            },
            buildTrackNoteBlock(track),
          ],
        },
      };
    }
    if (actionId === 'openTrackNotes') {
      const track = (payload && payload.track) || ((await host.player.getState()).track);
      if (!track) return { toast: '未指定歌曲' };
      return {
        page: {
          id: 'ai_notes_' + track.id,
          title: '听歌笔记',
          subtitle: track.title + ' · ' + (track.artist || ''),
          blocks: [
            {
              id: 'add_note_input',
              type: 'prompt_input',
              title: '记下此刻听感',
              placeholder: '写一句你对这首歌的记忆或感受...',
              submitActionId: 'saveTrackNote',
              submitLabel: '保存笔记',
              payload: { track },
            },
            buildTrackNoteBlock(track),
          ],
        },
      };
    }
    if (actionId === 'saveTrackNote') {
      const track = payload && payload.track;
      const text = String((payload && payload.text) || '').trim();
      if (!track || !text) return { toast: '笔记内容不能为空' };
      const allNotes = readJson(KV_NOTES, {});
      const list = Array.isArray(allNotes[track.id]) ? allNotes[track.id] : [];
      list.unshift({
        author: '我',
        text,
        time: new Date().toISOString().slice(0, 16).replace('T', ' '),
      });
      allNotes[track.id] = list.slice(0, 50);
      writeJson(KV_NOTES, allNotes);
      return {
        toast: '听歌笔记已保存',
        page: {
          id: 'ai_notes_' + track.id,
          title: '听歌笔记',
          subtitle: track.title + ' · ' + (track.artist || ''),
          blocks: [
            {
              id: 'add_note_input',
              type: 'prompt_input',
              title: '记下此刻听感',
              placeholder: '再写一条...',
              submitActionId: 'saveTrackNote',
              submitLabel: '保存笔记',
              payload: { track },
            },
            buildTrackNoteBlock(track),
          ],
        },
        replacePage: true,
      };
    }
    if (actionId === 'copyNote') {
      const text = String((payload && payload.text) || '');
      return { copyText: text, toast: '已复制到剪贴板' };
    }
    if (actionId === 'runMoodDj') {
      const mood = String((payload && (payload.text ?? payload.query)) || '').trim();
      if (!mood) return { toast: '请先输入你想听的氛围或心情' };
      const allTracks = await host.library.queryTracks({ limit: 150 });
      if (allTracks.length === 0) {
        return { toast: '曲库暂无歌曲，先导入本地音乐或收藏在线歌曲吧' };
      }
      const tokens = mood.toLowerCase().split(/[\s,，、]+/).filter(Boolean);
      const scored = allTracks.map((t) => {
        const hay = ((t.title || '') + ' ' + (t.artist || '') + ' ' + (t.album || '')).toLowerCase();
        let s = Math.random() * 1.5;
        for (const tok of tokens) {
          if (hay.includes(tok)) s += 5;
        }
        if (t.isFavorite) s += 1.2;
        return { t, s };
      }).sort((a, b) => b.s - a.s);

      const chosen = scored.slice(0, Math.min(12, scored.length)).map((x) => x.t);
      let story = null;
      try {
        const trackListText = chosen.slice(0, 8).map((t) => t.title + ' - ' + t.artist).join('；');
        story = await callLlm(
          '你是一位温柔有趣的深夜电台 DJ，请根据听众的心情和这份歌单写一段 90 字以内的开场串词，带一点画面感。',
          '听众心情：' + mood + '\n歌单：' + trackListText
        );
      } catch (_) {}
      if (!story) {
        story = '> 欢迎收听私人电台。\n\n围绕「**' + mood + '**」，我从你的曲库里挑出了 **' + chosen.length + ' 首**契合此刻心境的歌曲，第一首是《' + chosen[0].title + '》。戴上耳机，慢慢听吧。';
      }
      writeJson(KV_LAST_DJ, { mood, story, tracks: chosen });
      await host.player.playTracks(chosen, { startIndex: 0 });
      return {
        toast: 'AI DJ 已为你编排 ' + chosen.length + ' 首歌曲并开始播放',
        page: await buildDjHomePage(),
        replacePage: true,
      };
    }
    if (actionId === 'playDjBatch') {
      const tracks = (payload && payload.tracks) || [];
      const startIndex = Number((payload && payload.startIndex) || 0);
      if (!Array.isArray(tracks) || tracks.length === 0) return { toast: '歌单为空' };
      await host.player.playTracks(tracks, { startIndex });
      return { toast: '开始播放 AI 情绪歌单' };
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
    page.subtitle = page.subtitle || "结合当前曲目与个人曲库，生成歌曲赏析、聆听笔记和情绪 DJ 歌单。";
    var intro = { id: "creative-ai-companion_v6_intro", type: 'grouped_cards', title: "AI 音乐副驾驶", items: [] };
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
