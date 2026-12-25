/// <reference path="../../plugins/sdk-types/index.d.ts" />

const KV_SCORE = 'quiz_score_v1';
const KV_ROUND = 'quiz_round_v1';

const FORTUNES = [
  { tag: '大吉 · 旋律共振', advice: '今天适合把尘封已久的红心歌单重新翻出来，前奏响起的那一刻会有好心情。' },
  { tag: '中吉 · 灵感漫游', advice: '试着切到一张完整专辑从第一首听到尾，你会发现以前跳过的一首宝藏单曲。' },
  { tag: '上上签 · 节奏加持', advice: '高效专注模式已就绪，打开动感节拍让手头的事一气呵成。' },
  { tag: '小确幸 · 温暖留声', advice: '放慢半拍，戴上耳机来一段柔和人声，把喧嚣留在门外。' },
  { tag: '奇遇签 · 跨越时空', advice: '适合随机播放一整晚，也许下一首切出来的就是你当年单曲循环过一百遍的老朋友。' },
];

// 宿主 KV 为异步：种子预读 + memo，readJson 保持同步签名。
const QUIZ_KV_KEYS = [KV_SCORE, KV_ROUND, 'snippetPosition'];
const quizKvMemo = Object.create(null);
Promise.all(
  QUIZ_KV_KEYS.map((k) =>
    Promise.resolve()
      .then(() => host.storage.kvGet(k))
      .then((v) => { if (v !== undefined && v !== null && v !== '') quizKvMemo[k] = v; })
      .catch(() => {}),
  ),
);

function readJson(key, fallback) {
  try {
    const raw = quizKvMemo[key];
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeJson(key, val) {
  const s = JSON.stringify(val);
  quizKvMemo[key] = s;
  try {
    host.storage.kvSet(key, s);
  } catch (_) {}
}

function getScore() {
  return readJson(KV_SCORE, { total: 0, correct: 0, streak: 0, bestStreak: 0 });
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  return h;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

function computeSeekMs(track) {
  const mode = quizKvMemo['snippetPosition'] || 'chorus';
  const dur = Number(track.durationMs || 0);
  if (dur <= 20000 || mode === 'intro') return 0;
  if (mode === 'random') {
    return Math.floor(dur * (0.15 + Math.random() * 0.55));
  }
  return Math.floor(dur * 0.35);
}

async function buildQuizPage(activeMode, feedback) {
  const mode = activeMode || 'quiz';
  const score = getScore();
  const accuracy = score.total > 0 ? Math.round((score.correct / score.total) * 100) + '%' : '--';
  const blocks = [
    {
      id: 'quiz_mode_chips',
      type: 'chips_bar',
      chips: [
        { id: 'mode_quiz', label: '听歌猜曲挑战', selected: mode === 'quiz', actionId: 'switchTab', payload: { mode: 'quiz' } },
        { id: 'mode_box', label: '每日音乐签 & 宝藏盲盒', selected: mode === 'box', actionId: 'switchTab', payload: { mode: 'box' } },
      ],
    },
  ];

  if (mode === 'box') {
    const todayKey = new Date().toISOString().slice(0, 10);
    const fortune = FORTUNES[hashStr(todayKey) % FORTUNES.length];
    const forgotten = await host.stats.getForgottenFavorites({ minDaysAgo: 7, limit: 8 });
    const fallbackTracks = forgotten.length > 0 ? forgotten : await host.library.queryTracks({ limit: 8 });
    const lucky = fallbackTracks.length > 0
      ? fallbackTracks[hashStr(todayKey + '_track') % fallbackTracks.length]
      : null;

    blocks.push({
      id: 'daily_fortune_card',
      type: 'markdown_card',
      title: '今日音乐运势签 · ' + todayKey,
      body: '## ' + fortune.tag + '\n> ' + fortune.advice + (lucky ? '\n\n**今日签文推荐曲目**：' + lucky.title + ' — ' + lucky.artist : '\n\n导入或收藏歌曲后将自动为你抽取每日私藏签文曲目。'),
      actions: lucky ? [
        { id: 'playBlindBox', label: '播放今日推荐', isPrimary: true, payload: { track: lucky } },
        { id: 'drawRandomBox', label: '再抽一首盲盒', payload: {} },
      ] : [],
    });

    if (fallbackTracks.length > 0) {
      blocks.push({
        id: 'forgotten_list',
        type: 'media_list',
        title: forgotten.length > 0 ? '尘封的红心宝藏' : '曲库盲盒池',
        subtitle: forgotten.length > 0 ? '收藏过但最近很少重温的单曲' : '点击任意一首立即重温',
        items: fallbackTracks.map((t) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl || undefined,
          actionId: 'playBlindBox',
          payload: { track: t },
        })),
      });
    }

    return {
      id: 'music_quiz_box_page',
      title: '音乐盲盒',
      subtitle: '每日音乐签与尘封私藏',
      blocks,
    };
  }

  blocks.push({
    id: 'quiz_scoreboard',
    type: 'kv_stats',
    items: [
      { id: 's_streak', title: '当前连胜', presentation: { trailingValue: String(score.streak) } },
      { id: 's_best', title: '最高连胜', presentation: { trailingValue: String(score.bestStreak) } },
      { id: 's_acc', title: '正确率', presentation: { trailingValue: accuracy } },
      { id: 's_total', title: '已答题数', presentation: { trailingValue: String(score.total) } },
    ],
  });

  const round = readJson(KV_ROUND, null);
  if (!round || !round.answer) {
    blocks.push({
      id: 'quiz_welcome',
      type: 'markdown_card',
      title: '听曲库片段，猜歌名！',
      body: '从你的曲库中随机抽取一首歌，自动跳转到副歌或前奏播放，看看你有多了解自己的歌单！\n- 至少需要曲库中有 **4 首**歌曲\n- 支持随时重听片段与连胜纪录',
      actions: [
        { id: 'startRound', label: '开始新一轮猜歌', isPrimary: true, payload: {} },
        { id: 'resetScore', label: '清零战绩', isDestructive: true, payload: {} },
      ],
    });
  } else {
    const answered = !!round.answered;
    blocks.push({
      id: 'quiz_prompt_card',
      type: 'markdown_card',
      title: answered ? (round.isCorrect ? '回答正确！' : '差一点点～') : '正在播放神秘曲目片段...',
      body: answered
        ? '正确答案：**' + round.answer.title + '** — ' + round.answer.artist + (feedback ? '\n> ' + feedback : '')
        : '仔细听正在播放的旋律，从下方 4 个选项中选出正确的歌名！',
      actions: [
        { id: 'replaySnippet', label: '再听一遍片段', payload: {} },
        { id: 'startRound', label: answered ? '下一题' : '换一首', isPrimary: answered, payload: {} },
      ],
    });

    blocks.push({
      id: 'quiz_choices',
      type: 'action_group',
      title: '请选择歌名',
      columns: 1,
      actions: (round.options || []).map((opt, idx) => {
        const prefix = ['A. ', 'B. ', 'C. ', 'D. '][idx] || '';
        const isAnswer = opt.id === round.answer.id;
        const isPicked = answered && round.pickedId === opt.id;
        let accent = null;
        if (answered && isAnswer) accent = '#34C759';
        else if (answered && isPicked && !isAnswer) accent = '#FF3B30';
        return {
          id: 'submitAnswer',
          label: prefix + opt.title,
          subtitle: opt.artist || '未知歌手',
          selected: answered && (isAnswer || isPicked),
          disabled: answered,
          accentHex: accent,
          payload: { choiceId: opt.id },
        };
      }),
    });
  }

  return {
    id: 'music_quiz_root',
    title: '听歌识曲',
    subtitle: '基于你的私人曲库出题',
    blocks,
  };
}

globalThis.sollinPlugin = {
  async onActivate() {
    host.log('info', '听歌识曲 & 音乐盲盒已就绪');
  },

  async getHomeSections() {
    const todayKey = new Date().toISOString().slice(0, 10);
    const fortune = FORTUNES[hashStr(todayKey) % FORTUNES.length];
    return [
      {
        id: 'daily_music_fortune',
        type: 'grouped_cards',
        title: '每日音乐签 & 猜歌挑战',
        items: [
          {
            id: 'fortune_entry',
            title: fortune.tag,
            subtitle: fortune.advice,
            actionId: 'drawRandomBox',
            presentation: { badges: [{ text: '抽盲盒' }], trailingValue: 'play' },
          },
          {
            id: 'quiz_entry',
            title: '听前奏猜歌名',
            subtitle: '从你的本地曲库随机出题，测测你的曲库熟悉度',
            actionId: 'startRound',
            presentation: { badges: [{ text: '小游戏' }] },
          },
        ],
      },
    ];
  },

  async getLibraryPage() {
    return buildQuizPage('quiz');
  },

  async invokeAction({ actionId, payload }) {
    if (actionId === 'switchTab') {
      const mode = String((payload && payload.mode) || 'quiz');
      return { page: await buildQuizPage(mode), replacePage: true };
    }
    if (actionId === 'startRound') {
      const pool = await host.library.queryTracks({ limit: 200 });
      const unique = [];
      const seen = new Set();
      for (const t of pool) {
        const key = (t.title || '').toLowerCase() + '|' + (t.artist || '').toLowerCase();
        if (!t.title || seen.has(key)) continue;
        seen.add(key);
        unique.push(t);
      }
      if (unique.length < 4) {
        return {
          toast: '曲库歌曲不足 4 首，请先扫描本地音乐或收藏几首在线歌曲',
          page: await buildQuizPage('quiz'),
        };
      }
      const picked = shuffle(unique).slice(0, 4);
      const answer = picked[0];
      const options = shuffle(picked).map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
      }));
      const seekMs = computeSeekMs(answer);
      writeJson(KV_ROUND, { answer, options, seekMs, answered: false });
      await host.player.playTracks([answer], { startIndex: 0, seekMs });
      return {
        toast: '已开始播放神秘片段，快猜猜是哪首歌！',
        page: await buildQuizPage('quiz'),
        replacePage: true,
      };
    }
    if (actionId === 'replaySnippet') {
      const round = readJson(KV_ROUND, null);
      if (!round || !round.answer) return { toast: '请先开始一轮猜歌' };
      await host.player.playTracks([round.answer], { startIndex: 0, seekMs: round.seekMs || 0 });
      return { toast: '正在重播试听片段' };
    }
    if (actionId === 'submitAnswer') {
      const round = readJson(KV_ROUND, null);
      if (!round || !round.answer || round.answered) {
        return { page: await buildQuizPage('quiz'), replacePage: true };
      }
      const choiceId = String((payload && payload.choiceId) || '');
      const isCorrect = choiceId === round.answer.id;
      const score = getScore();
      score.total += 1;
      if (isCorrect) {
        score.correct += 1;
        score.streak += 1;
        if (score.streak > score.bestStreak) score.bestStreak = score.streak;
      } else {
        score.streak = 0;
      }
      writeJson(KV_SCORE, score);
      round.answered = true;
      round.pickedId = choiceId;
      round.isCorrect = isCorrect;
      writeJson(KV_ROUND, round);
      const fb = isCorrect
        ? (score.streak >= 3 ? '太强了！已达成 ' + score.streak + ' 连胜！' : '耳力在线，继续挑战下一首！')
        : '连胜中断，下次一定能听出来！';
      return {
        toast: isCorrect ? '答对了！连胜 ' + score.streak : '答错了，正确答案是《' + round.answer.title + '》',
        page: await buildQuizPage('quiz', fb),
        replacePage: true,
      };
    }
    if (actionId === 'resetScore') {
      writeJson(KV_SCORE, { total: 0, correct: 0, streak: 0, bestStreak: 0 });
      host.storage.kvDelete(KV_ROUND);
      return { toast: '战绩已清零', page: await buildQuizPage('quiz'), replacePage: true };
    }
    if (actionId === 'playBlindBox') {
      const track = payload && payload.track;
      if (!track) return { toast: '未找到盲盒曲目' };
      await host.player.playTracks([track], { startIndex: 0 });
      return { toast: '正在播放盲盒曲目：' + track.title };
    }
    if (actionId === 'drawRandomBox') {
      const pool = await host.library.queryTracks({ limit: 200 });
      if (pool.length === 0) return { toast: '曲库里还没有歌曲，先去导入或收藏吧' };
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      await host.player.playTracks([chosen], { startIndex: 0 });
      return {
        toast: '抽中盲盒：《' + chosen.title + '》— ' + (chosen.artist || '未知歌手'),
        page: await buildQuizPage('box'),
        replacePage: true,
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
    page.subtitle = page.subtitle || "用听前奏猜歌挑战耳力，或抽取每日音乐签与随机宝藏盲盒。";
    var intro = { id: "creative-music-quiz_v6_intro", type: 'grouped_cards', title: "音乐互动游乐场", items: [{"id": "quiz_start", "title": "开始听歌猜曲", "subtitle": "从你的曲库中随机抽取歌曲进行挑战", "actionId": "switchTab", "payload": {"mode": "quiz"}}] };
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
