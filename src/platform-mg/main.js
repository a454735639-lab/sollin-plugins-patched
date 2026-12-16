(function() {
  const DEVICE_ID = '963B7AA0D21511ED807EE5846EC87D20';
  const SIG_MD5 = '6cdc72a439cef99a3418d2a78aa28c73';
  const PLAZA_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1',
    Referer: 'https://m.music.migu.cn/'
  };

  const BOARDS = [
    { id: '27186466', name: '尖叫热歌榜' },
    { id: '27553319', name: '尖叫新歌榜' },
    { id: '27553408', name: '尖叫原创榜' },
    { id: '75959118', name: '音乐风向榜' },
    { id: '76557036', name: '彩铃分贝榜' },
    { id: '76557745', name: '会员臻爱榜' },
    { id: '23189800', name: '港台榜' },
    { id: '23189399', name: '内地榜' },
    { id: '19190036', name: '欧美榜' },
    { id: '83176390', name: '国风金曲榜' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '1001076096', name: '网络热歌' },
    { id: '1000001672', name: '流行' },
    { id: '1000001635', name: '经典老歌' },
    { id: '1000001675', name: '国风' },
    { id: '1000001762', name: '国语' },
    { id: '1000001795', name: '伤感' }
  ];

  const MG_PL_API_LIMIT = 50;
  const MG_PL_VIEW_PAGES = 6;
  const MG_PL_VIEW_SIZE = MG_PL_API_LIMIT * MG_PL_VIEW_PAGES;

  // 统一网络层：所有 host.net.request 都走这里，缺省 15s 超时兜底，
  // 慢网/接口挂起时快速失败走既有 catch 分支，不再无限挂起。
  function netReq(opts) {
    const o = opts || {};
    if (o.timeoutMs == null) o.timeoutMs = 15000;
    const method = String(o.method || 'GET').toUpperCase();
    if (method !== 'GET') return host.net.request(o);
    // 合并同一时刻完全相同的只读请求；不缓存响应，结束后立即释放。
    const key = JSON.stringify([o.url || '', o.headers || {}, o.timeoutMs]);
    if (netReq._inflight[key]) return netReq._inflight[key];
    let request;
    try { request = Promise.resolve(host.net.request(o)); }
    catch (error) { return Promise.reject(error); }
    netReq._inflight[key] = request;
    request.then(
      function () { if (netReq._inflight[key] === request) delete netReq._inflight[key]; },
      function () { if (netReq._inflight[key] === request) delete netReq._inflight[key]; }
    );
    return request;
  }
  netReq._inflight = Object.create(null);

  let cachedTags = null;
  const cachedBoards = {};
  const cachedPlaylistInfo = {};
  const cachedPlaylists = {};
  const cachedSquares = {};
  let squareState = { tagId: '', tagName: '', page: 1 };

  function createSignature(time, str) {
    const sign = host.utils.crypto.md5(
      String(str) + SIG_MD5 + 'yyapp2d16148780a1dcc7408e06336b98cfd50' + DEVICE_ID + String(time)
    );
    return { sign, deviceId: DEVICE_ID };
  }

  function formatPlayCount(num) {
    if (typeof num === 'string' && /[万亿]/.test(num)) return num;
    const n = Number(num) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return n > 0 ? String(n) : '';
  }

  function normalizeCover(raw) {
    if (!raw) return null;
    let url = String(raw).trim();
    if (!url || url === 'null' || url === 'undefined') return null;
    if (url.startsWith('//')) return 'https:' + url;
    if (!/^https?:\/\//i.test(url)) {
      return 'https://d.musicapp.migu.cn' + (url.startsWith('/') ? '' : '/') + url;
    }
    return url.replace(/^http:\/\//i, 'https://');
  }

  function parseDurationMs(data) {
    const num = Number(data.duration || 0);
    if (num > 0) return num * 1000;
    const lenStr = String(data.length || '');
    const parts = lenStr.split(':').map(v => parseInt(v, 10));
    if (parts.length === 3 && parts.every(v => !isNaN(v))) {
      return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    }
    if (parts.length === 2 && parts.every(v => !isNaN(v))) {
      return (parts[0] * 60 + parts[1]) * 1000;
    }
    return 0;
  }

  function extractSongCover(data) {
    let raw = data.img3 || data.img2 || data.img1 || null;
    if (!raw && Array.isArray(data.albumImgs) && data.albumImgs.length) {
      const mid = data.albumImgs.find(x => x && x.imgSizeType === '02') ||
        data.albumImgs.find(x => x && x.imgSizeType === '03') ||
        data.albumImgs[0];
      raw = mid && mid.img;
    }
    if (!raw && Array.isArray(data.imgItems) && data.imgItems.length) {
      raw = data.imgItems[0] && data.imgItems[0].img;
    }
    if (!raw && data.landscapImg) raw = data.landscapImg;
    return normalizeCover(raw);
  }

  function mapSong(data) {
    const types = [];
    const _types = {};
    for (const fmt of (data.audioFormats || data.newRateFormats || [])) {
      if (fmt.formatType === 'PQ') { types.push({ type: '128k', size: '' }); _types['128k'] = { size: '' }; }
      else if (fmt.formatType === 'HQ') { types.push({ type: '320k', size: '' }); _types['320k'] = { size: '' }; }
      else if (fmt.formatType === 'SQ') { types.push({ type: 'flac', size: '' }); _types.flac = { size: '' }; }
      else if (fmt.formatType === 'ZQ24' || fmt.formatType === 'ZQ') { types.push({ type: 'flac24bit', size: '' }); _types.flac24bit = { size: '' }; }
    }
    if (!types.length) {
      types.push({ type: '128k', size: '' });
      _types['128k'] = { size: '' };
    }

    const singerArr = data.singerList || data.singers || data.artists || [];
    const singers = (Array.isArray(singerArr) ? singerArr.map(s => s && s.name).filter(Boolean).join('、') : '') ||
      data.singer || '未知歌手';
    const topQ = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));
    const cid = String(data.copyrightId || data.songId || '');
    return {
      id: 'mg:' + cid,
      sourceId: 'mg',
      title: data.name || data.songName || '未知歌曲',
      artist: singers,
      album: data.album || '',
      durationMs: parseDurationMs(data),
      coverUrl: extractSongCover(data),
      quality: topQ,
      pluginExtra: {
        songmid: String(data.songId || cid),
        copyrightId: cid,
        lrcUrl: data.lrcUrl || data.lyricUrl || null,
        types,
        _types
      }
    };
  }

  async function fetchBoardTracks(columnId) {
    const idStr = String(columnId || '27186466');
    if (cachedBoards[idStr] && cachedBoards[idStr].length) return cachedBoards[idStr];
    const resp = await netReq({
      url: 'https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/querycontentbyId.do?columnId=' + encodeURIComponent(idStr) + '&needAll=0',
      method: 'GET'
    });
    const contents = (resp.body && resp.body.columnInfo && resp.body.columnInfo.contents) || [];
    const seen = new Set();
    const mapped = [];
    for (const c of contents) {
      const obj = c && c.objectInfo;
      if (!obj || !obj.songId) continue;
      if (seen.has(String(obj.songId))) continue;
      seen.add(String(obj.songId));
      mapped.push(mapSong(obj));
    }
    if (mapped.length) cachedBoards[idStr] = mapped;
    return mapped;
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const resp = await netReq({
        url: 'https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-taglist/release',
        method: 'GET',
        headers: PLAZA_HEADERS
      });
      const raw = resp.body && resp.body.code === '000000' && Array.isArray(resp.body.data) ? resp.body.data : null;
      if (raw && raw.length) {
        const parsedHot = (raw[0].content || []).map(x => ({
          name: (x.texts && x.texts[0]) || '',
          id: String((x.texts && x.texts[1]) || '')
        })).filter(t => t.id && t.name);
        if (parsedHot.length) hotTag = parsedHot;

        groups = raw.slice(1).map(g => ({
          name: (g.header && g.header.title) || '分类',
          list: (g.content || []).map(x => ({
            name: (x.texts && x.texts[0]) || '',
            id: String((x.texts && x.texts[1]) || '')
          })).filter(t => t.id && t.name)
        })).filter(g => g.list.length > 0);
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  function walkRecommendPlaylists(nodes, out, seen) {
    if (!Array.isArray(nodes)) return;
    for (const item of nodes) {
      if (!item) continue;
      if (Array.isArray(item.contents)) {
        walkRecommendPlaylists(item.contents, out, seen);
      } else if (String(item.resType) === '2021' && item.resId && !seen.has(String(item.resId))) {
        seen.add(String(item.resId));
        out.push({
          id: String(item.resId),
          name: item.txt || '咪咕歌单',
          author: '',
          playCount: '',
          coverUrl: normalizeCover(item.img),
          desc: item.txt2 || ''
        });
      }
    }
  }

  async function fetchSongListSquare(tagId, page) {
    const tId = String(tagId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const url = !tId
      ? 'https://app.c.nf.migu.cn/pc/bmw/page-data/playlist-square-recommend/v1.0?templateVersion=2&pageNo=' + pg
      : 'https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-listbytag/release?pageNumber=' + pg + '&templateVersion=2&tagId=' + encodeURIComponent(tId);

    const resp = await netReq({ url, method: 'GET', headers: PLAZA_HEADERS });
    const data = resp.body && resp.body.code === '000000' && resp.body.data;
    const list = [];

    if (data && Array.isArray(data.contents)) {
      walkRecommendPlaylists(data.contents, list, new Set());
    } else if (data && Array.isArray(data.contentItemList)) {
      const seen = new Set();
      for (const ci of data.contentItemList) {
        const items = (ci && ci.itemList) || [];
        for (const item of items) {
          const cid = item && item.logEvent && item.logEvent.contentId;
          if (!cid || seen.has(String(cid))) continue;
          seen.add(String(cid));
          list.push({
            id: String(cid),
            name: item.title || '咪咕歌单',
            author: '',
            playCount: (Array.isArray(item.barList) && item.barList[0] && item.barList[0].title) || '',
            coverUrl: normalizeCover(item.imageUrl),
            desc: ''
          });
        }
      }
    }

    const sliced = list.slice(0, 30);
    const result = { list: sliced, page: pg, hasMore: sliced.length >= 12 };
    if (sliced.length) cachedSquares[cacheKey] = result;
    return result;
  }

  async function fetchPlaylistSongChunk(idStr, apiPage) {
    const resp = await netReq({
      url: 'https://app.c.nf.migu.cn/MIGUM3.0/resource/playlist/song/v2.0?pageNo=' + apiPage + '&pageSize=' + MG_PL_API_LIMIT + '&playlistId=' + encodeURIComponent(idStr),
      method: 'GET',
      headers: PLAZA_HEADERS
    });
    const data = (resp.body && resp.body.data) || {};
    return {
      list: data.songList || [],
      totalCount: Number(data.totalCount || 0)
    };
  }

  async function fetchPlaylistDetailPage(playlistId, page, fallbackMeta) {
    const idStr = String(playlistId);
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = idStr + '|' + pg;
    if (cachedPlaylists[cacheKey] && cachedPlaylists[cacheKey].tracks.length) {
      return cachedPlaylists[cacheKey];
    }

    const firstApiPage = (pg - 1) * MG_PL_VIEW_PAGES + 1;
    const startOffset = (pg - 1) * MG_PL_VIEW_SIZE;

    const [firstChunk, infoResp] = await Promise.all([
      fetchPlaylistSongChunk(idStr, firstApiPage),
      cachedPlaylistInfo[idStr]
        ? Promise.resolve(null)
        : netReq({
            url: 'https://c.musicapp.migu.cn/MIGUM3.0/resource/playlist/v2.0?playlistId=' + encodeURIComponent(idStr),
            method: 'GET',
            headers: PLAZA_HEADERS
          }).catch(() => null)
    ]);

    const seen = new Set();
    const tracks = [];
    for (const s of firstChunk.list) {
      if (!s || !s.songId || seen.has(String(s.songId))) continue;
      seen.add(String(s.songId));
      tracks.push(mapSong(s));
    }

    const total = Math.max(firstChunk.totalCount, startOffset + tracks.length);
    const totalApiPages = Math.ceil(total / MG_PL_API_LIMIT);
    const lastApiPage = Math.min(totalApiPages, firstApiPage + MG_PL_VIEW_PAGES - 1);

    if (lastApiPage > firstApiPage && firstChunk.list.length >= MG_PL_API_LIMIT) {
      const extraPages = [];
      for (let p = firstApiPage + 1; p <= lastApiPage; p++) extraPages.push(p);
      const extraChunks = await Promise.all(
        extraPages.map(p => fetchPlaylistSongChunk(idStr, p).catch(() => ({ list: [], totalCount: 0 })))
      );
      for (const chunk of extraChunks) {
        for (const s of chunk.list) {
          if (!s || !s.songId || seen.has(String(s.songId))) continue;
          seen.add(String(s.songId));
          tracks.push(mapSong(s));
        }
      }
    }

    let info = cachedPlaylistInfo[idStr];
    if (!info) {
      const infoData = infoResp && infoResp.body && infoResp.body.code === '000000' && infoResp.body.data;
      info = {
        id: idStr,
        name: (infoData && infoData.title) || (fallbackMeta && fallbackMeta.name) || '咪咕歌单',
        coverUrl: normalizeCover((infoData && infoData.imgItem && infoData.imgItem.img) || (fallbackMeta && fallbackMeta.coverUrl)),
        author: (infoData && infoData.ownerName) || '',
        playCount: formatPlayCount(infoData && infoData.opNumItem && infoData.opNumItem.playNum) || (fallbackMeta && fallbackMeta.playCount) || '',
        desc: String((infoData && infoData.summary) || (fallbackMeta && fallbackMeta.desc) || '').replace(/\s+/g, ' ').trim(),
        total
      };
      cachedPlaylistInfo[idStr] = info;
    } else {
      info = Object.assign({}, info, { total: Math.max(info.total || 0, total) });
    }

    const finalTotal = Math.max(total, startOffset + tracks.length);
    const totalPages = Math.max(1, Math.ceil(finalTotal / MG_PL_VIEW_SIZE));
    const detail = { info: Object.assign({}, info, { total: finalTotal }), tracks, total: finalTotal, page: pg, startOffset, totalPages };
    if (tracks.length) cachedPlaylists[cacheKey] = detail;
    return detail;
  }

  function buildModeChips(mode) {
    return {
      id: 'mg_mode_chips',
      type: 'chips_bar',
      chips: [
        {
          id: 'mode_square',
          label: '歌单广场',
          selected: mode === 'square',
          actionId: 'openSquare',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
        },
        {
          id: 'mode_boards',
          label: '官方排行榜',
          selected: mode === 'boards',
          actionId: 'selectBoard',
          payload: { columnId: '27186466' }
        }
      ]
    };
  }

  function buildSquarePage(tagId, tagName, page, squareData, tagData) {
    squareState = {
      tagId: String(tagId || ''),
      tagName: String(tagName || ''),
      page: Number(page || 1)
    };
    const hotTags = (tagData && tagData.hotTag) || DEFAULT_HOT_TAGS;
    const tagChips = [
      {
        id: 'tag_all',
        label: '推荐',
        selected: !squareState.tagId,
        actionId: 'openSquare',
        payload: { tagId: '', tagName: '', page: 1 }
      }
    ];
    let hasActiveInHot = !squareState.tagId;
    for (const t of hotTags.slice(0, 12)) {
      if (t.id === squareState.tagId) hasActiveInHot = true;
      tagChips.push({
        id: 'tag_' + t.id,
        label: t.name,
        selected: t.id === squareState.tagId,
        actionId: 'openSquare',
        payload: { tagId: t.id, tagName: t.name, page: 1 }
      });
    }
    if (!hasActiveInHot && squareState.tagId) {
      tagChips.splice(1, 0, {
        id: 'tag_cur_' + squareState.tagId,
        label: squareState.tagName || '已选分类',
        selected: true,
        actionId: 'openSquare',
        payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
      });
    }
    if (tagData && tagData.groups && tagData.groups.length) {
      tagChips.push({
        id: 'tag_more',
        label: '全部分类 ▾',
        selected: false,
        actionId: 'openTags',
        payload: {}
      });
    }

    const blocks = [
      buildModeChips('square'),
      {
        id: 'mg_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'mg_square_grid',
        type: 'dial_grid',
        title: (squareState.tagName || '推荐') + ' · 歌单广场（第 ' + squareState.page + ' 页）',
        columns: 3,
        items: list.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.desc || pl.author || '',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, playCount: pl.playCount, desc: pl.desc },
          presentation: {
            badges: pl.playCount ? [{ text: '▶ ' + pl.playCount }] : []
          }
        }))
      });
      const pagerChips = [];
      if (squareState.page > 1) {
        pagerChips.push({
          id: 'prev_page',
          label: '← 上一页',
          selected: false,
          actionId: 'openSquare',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page - 1 }
        });
      }
      pagerChips.push({
        id: 'cur_page',
        label: '第 ' + squareState.page + ' 页',
        selected: true,
        actionId: 'openSquare',
        payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
      });
      if (squareData.hasMore) {
        pagerChips.push({
          id: 'next_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openSquare',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page + 1 }
        });
      }
      blocks.push({ id: 'mg_pager', type: 'chips_bar', chips: pagerChips });
    } else {
      blocks.push({
        id: 'mg_square_empty',
        type: 'empty_state',
        title: '歌单广场加载失败',
        subtitle: '请检查网络后重试'
      });
    }

    return {
      id: 'mg_square_' + (squareState.tagId || 'rec') + '_' + squareState.page,
      title: '咪咕音乐 · 歌单广场',
      subtitle: squareState.tagName ? '分类：' + squareState.tagName : '精选推荐歌单',
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'mg_cat_' + g.name,
        type: 'chips_bar',
        title: g.name,
        chips: g.list.map(t => ({
          id: 'cat_' + t.id,
          label: t.name,
          selected: t.id === squareState.tagId,
          actionId: 'openSquare',
          payload: { tagId: t.id, tagName: t.name, page: 1 }
        }))
      });
    }
    return {
      id: 'mg_tags_page',
      title: '咪咕音乐 · 全部歌单分类',
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        }
      ],
      blocks
    };
  }

  function buildPlaylistDetailPage(detail) {
    const info = detail.info || {};
    const tracks = detail.tracks || [];
    const total = detail.total || info.total || tracks.length;
    const page = detail.page || 1;
    const totalPages = detail.totalPages || 1;
    const startOffset = detail.startOffset || 0;

    const metaParts = [];
    if (info.author) metaParts.push(info.author);
    if (info.playCount) metaParts.push(info.playCount + '播放');
    if (total) metaParts.push('共 ' + total + ' 首');

    const listTitle = totalPages > 1
      ? '歌曲列表（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 首）'
      : '歌曲列表（共 ' + tracks.length + ' 首）';

    const blocks = [
      {
        id: 'mg_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || '咪咕歌单',
            subtitle: info.desc || metaParts.join(' · '),
            actionId: tracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, page, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : '咪咕歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'mg_pl_tracks',
            type: 'media_list',
            title: listTitle,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playPlaylistTrack',
              payload: { playlistId: info.id, page, index: i },
              presentation: {
                badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
              }
            }))
          }
        : {
            id: 'mg_pl_empty',
            type: 'empty_state',
            title: '歌单加载失败',
            subtitle: '请检查网络后重试'
          }
    ];

    if (totalPages > 1) {
      const chips = [];
      if (page > 1) {
        chips.push({
          id: 'prev_track_page',
          label: '← 上一页',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: info.id, page: page - 1 }
        });
      }
      chips.push({
        id: 'cur_track_page',
        label: '第 ' + page + ' / ' + totalPages + ' 页',
        selected: true,
        actionId: 'openPlaylist',
        payload: { playlistId: info.id, page }
      });
      if (page < totalPages) {
        chips.push({
          id: 'next_track_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openPlaylist',
          payload: { playlistId: info.id, page: page + 1 }
        });
      }
      blocks.push({ id: 'mg_pl_pager', type: 'chips_bar', chips });
    }

    return {
      id: 'mg_pl_' + info.id + '_p' + page,
      title: info.name || '歌单详情',
      subtitle: metaParts.join(' · '),
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        },
        ...(tracks.length
          ? [{
              id: 'playPlaylistTrack',
              label: totalPages > 1 ? '播放本页（' + tracks.length + '首）' : '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: { playlistId: info.id, page, index: 0 }
            }]
          : [])
      ],
      blocks
    };
  }

  function buildBoardPage(columnId, tracks) {
    const active = BOARDS.find(b => b.id === String(columnId)) || BOARDS[0];
    return {
      id: 'mg_board_' + active.id,
      title: '咪咕音乐 · ' + active.name,
      subtitle: '共 ' + BOARDS.length + ' 个官方榜单' + (tracks.length ? ' · 本榜共 ' + tracks.length + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { columnId: active.id, index: 0 }
          }]
        : [],
      blocks: [
        buildModeChips('boards'),
        {
          id: 'mg_chips',
          type: 'chips_bar',
          chips: BOARDS.map(b => ({
            id: b.id,
            label: b.name,
            selected: b.id === active.id,
            actionId: 'selectBoard',
            payload: { columnId: b.id }
          }))
        },
        tracks.length
          ? {
              id: 'mg_ranked',
              type: 'ranked_list',
              title: active.name + '（共 ' + tracks.length + ' 首）',
              items: tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: 'playBoardTrack',
                payload: { columnId: active.id, index: i },
                presentation: {
                  rank: i + 1,
                  badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
                }
              }))
            }
          : {
              id: 'mg_empty',
              type: 'empty_state',
              title: '榜单加载失败',
              subtitle: '请检查网络后重试'
            }
      ]
    };
  }

  const cachedMgCollectionTracks = {};

  async function miguSearchAll(q, searchSwitchObj, page, limit) {
    const time = Date.now().toString();
    const sig = createSignature(time, q);
    const resp = await netReq({
      url: 'https://jadeite.migu.cn/music_search/v3/search/searchAll?isCorrect=1&isCopyright=1&searchSwitch=' +
        encodeURIComponent(JSON.stringify(searchSwitchObj)) +
        '&pageSize=' + limit + '&text=' + encodeURIComponent(q) + '&pageNo=' + page + '&sort=0&sid=USS',
      method: 'GET',
      headers: {
        uiVersion: 'A_music_3.6.1',
        deviceId: sig.deviceId,
        timestamp: time,
        sign: sig.sign,
        channel: '0146921',
        'User-Agent': 'Mozilla/5.0 (Linux; U; Android 11.0.0; zh-cn) AppleWebKit/534.30'
      }
    });
    return resp.body || {};
  }

  function buildMgTrackCollectionPage(id, title, subtitle, tracks, cacheKey) {
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: 'openSquare', label: '返回', iconName: 'back', payload: {} },
        ...(tracks.length
          ? [{
              id: 'playCachedCollection',
              label: '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: { cacheKey, index: 0 }
            }]
          : [])
      ],
      blocks: [
        tracks.length
          ? {
              id: id + '_tracks',
              type: 'media_list',
              title: title + '（共 ' + tracks.length + ' 首）',
              items: tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                coverUrl: t.coverUrl,
                actionId: 'playCachedCollection',
                payload: { cacheKey, index: i },
                presentation: {
                  badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
                }
              }))
            }
          : {
              id: id + '_empty',
              type: 'empty_state',
              title: '暂无曲目',
              subtitle: '请稍后重试'
            }
      ]
    };
  }

  globalThis.sollinPlugin = {
    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'playlist' || searchType === 'songlist') {
        const body = await miguSearchAll(q, {
          song: 0, album: 0, singer: 0, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 1, lyricSong: 0
        }, page, limit);
        const data = body.songListResultData || {};
        const raw = Array.isArray(data.result) ? data.result : [];
        const playlists = raw.map(item => {
          const id = String(item.id || '');
          const name = String(item.name || '未知歌单');
          const coverUrl = normalizeCover(item.musicListPicUrl || '');
          return {
            id,
            sourceId: 'mg',
            name,
            author: String(item.userName || ''),
            coverUrl,
            playCount: item.playNum ? formatPlayCount(item.playNum) : null,
            trackCount: Number(item.musicNum || 0) || null,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: id, name, coverUrl }
          };
        }).filter(p => p.id);
        const total = Number(data.totalCount || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'artist' || searchType === 'singer') {
        const body = await miguSearchAll(q, {
          song: 0, album: 0, singer: 1, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 0, lyricSong: 0
        }, page, limit);
        const data = body.singerResultData || {};
        const raw = Array.isArray(data.result) ? data.result : [];
        const artists = raw.map(item => {
          const id = String(item.id || '');
          const name = String(item.name || '未知歌手');
          const rawPic = (Array.isArray(item.singerPicUrl) && item.singerPicUrl[0] && item.singerPicUrl[0].img) || item.artistPicM || item.artistPicL || '';
          const coverUrl = normalizeCover(rawPic);
          return {
            id,
            sourceId: 'mg',
            name,
            coverUrl,
            songCount: Number(item.songCount || 0) || null,
            albumCount: Number(item.albumCount || 0) || null,
            actionId: 'openArtist',
            actionPayload: { artistId: id, name, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(data.totalCount || 0) || null;
        const hasMore = total ? (page * limit < total && artists.length > 0) : artists.length >= limit;
        return { artists, total, hasMore };
      }

      if (searchType === 'album') {
        const body = await miguSearchAll(q, {
          song: 0, album: 1, singer: 0, tagSong: 0, mvSong: 0, bestShow: 0, songlist: 0, lyricSong: 0
        }, page, limit);
        const data = body.albumResultData || {};
        const raw = Array.isArray(data.result) ? data.result : [];
        const albums = raw.map(item => {
          const id = String(item.id || '');
          const name = String(item.name || '未知专辑');
          const rawPic = (Array.isArray(item.imgItems) && item.imgItems[0] && item.imgItems[0].img) || item.albumPicM || '';
          const coverUrl = normalizeCover(rawPic);
          const artist = Array.isArray(item.singerList) ? item.singerList.map(s => s.name).filter(Boolean).join('、') : String(item.singer || '');
          return {
            id,
            sourceId: 'mg',
            name,
            artist,
            coverUrl,
            publishTime: item.publishDate ? String(item.publishDate) : null,
            actionId: 'openAlbum',
            actionPayload: { albumId: id, name, artist, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(data.totalCount || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : albums.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        return { mvs: [], total: 0, hasMore: false };
      }

      const body = await miguSearchAll(q, {
        song: 1, album: 0, singer: 0, tagSong: 1, mvSong: 0, bestShow: 1, songlist: 0, lyricSong: 0
      }, page, limit);
      const songResultData = body.songResultData || {};
      const resultList = songResultData.resultList || [];
      const tracks = [];
      const seen = new Set();
      for (const group of resultList) {
        if (!Array.isArray(group)) continue;
        for (const item of group) {
          if (!item || !item.copyrightId || seen.has(item.copyrightId)) continue;
          seen.add(item.copyrightId);
          tracks.push(mapSong(item));
        }
      }
      const totalCount = Number(songResultData.totalCount || 0) || null;
      const hasMore = totalCount ? (page * limit < totalCount && tracks.length > 0) : resultList.length >= limit;
      return { tracks, total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const resp = await netReq({
          url: 'https://jadeite.migu.cn/music_search/v3/search/hotword',
          method: 'GET'
        });
        const hotwords = (resp.body && resp.body.data && Array.isArray(resp.body.data.hotwords))
          ? resp.body.data.hotwords
          : [];
        const firstList = (hotwords[0] && Array.isArray(hotwords[0].hotwordList))
          ? hotwords[0].hotwordList
          : [];
        const words = firstList
          .filter(item => item && (!item.resourceType || item.resourceType === 'song'))
          .map(item => ({
            keyword: String(item.word || '').trim()
          }))
          .filter(w => w.keyword);
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const time = Date.now().toString();
        const sig = createSignature(time, q);
        const resp = await netReq({
          url: 'https://jadeite.migu.cn/music_search/v3/search/suggest?text=' + encodeURIComponent(q),
          method: 'GET',
          headers: {
            uiVersion: 'A_music_3.6.1',
            deviceId: sig.deviceId,
            timestamp: time,
            sign: sig.sign,
            channel: '0146921'
          }
        });
        const data = (resp.body && resp.body.data) || resp.body || {};
        const list = Array.isArray(data.suggestList)
          ? data.suggestList
          : (Array.isArray(data.result) ? data.result : []);
        const tips = list.map(item => {
          if (typeof item === 'string') return item.trim();
          return String((item && (item.keyword || item.word || item.name || item.text)) || '').trim();
        }).filter(Boolean);
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sections = [];

      // 顶部品牌位：模仿咪咕音乐首页，点击进官方歌单广场。
      sections.push({
        id: 'mg.brand',
        type: 'hero_banner',
        items: [
          {
            id: 'mg_brand_item',
            title: '咪咕音乐 · 听见好音乐',
            subtitle: '精选歌单 · 尖叫热歌榜 · 分类浏览',
            actionId: 'openSquare',
            payload: { tagId: '', page: 1 },
            presentation: { badges: [{ text: '咪咕音乐' }] }
          }
        ]
      });

      // 官方首页金刚区：常用入口一行直达，actionId 全部沿用现有能力。
      sections.push({
        id: 'mg.quick',
        type: 'chips_bar',
        chips: [
          { id: 'mg_q_square', label: '歌单广场', selected: false, actionId: 'openSquare', payload: { tagId: '', page: 1 } },
          { id: 'mg_q_tags', label: '分类', selected: false, actionId: 'openTags', payload: {} },
          { id: 'mg_q_hot', label: '尖叫热歌榜', selected: false, actionId: 'selectBoard', payload: { columnId: '27186466' } },
          { id: 'mg_q_new', label: '尖叫新歌榜', selected: false, actionId: 'selectBoard', payload: { columnId: '27553319' } }
        ]
      });

      try {
        const sq = await fetchSongListSquare('', 1);
        if (sq.list && sq.list.length) {
          sections.push({
            id: 'mg.songlist',
            type: 'dial_grid',
            columns: 3,
            title: '歌单广场 · 精选歌单',
            items: sq.list.slice(0, 9).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.desc,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl, playCount: pl.playCount, desc: pl.desc },
              presentation: { badges: [{ text: '歌单广场' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const tracks = await fetchBoardTracks('27186466');
        if (tracks.length) {
          sections.push({
            id: 'mg.toplist',
            type: 'media_list',
            title: '尖叫热歌榜 · 咪咕热门',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { columnId: '27186466', index: i },
              presentation: { badges: [{ text: '热歌 TOP ' + (i + 1) }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      if (args && args.filterChipId && BOARDS.some(b => b.id === String(args.filterChipId))) {
        const columnId = String(args.filterChipId);
        try {
          const tracks = await fetchBoardTracks(columnId);
          return buildBoardPage(columnId, tracks);
        } catch (_) {
          return buildBoardPage(columnId, []);
        }
      }
      try {
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(squareState.tagId, squareState.page),
          fetchTags()
        ]);
        return buildSquarePage(squareState.tagId, squareState.tagName, squareState.page, squareData, tagData);
      } catch (_) {
        return buildSquarePage(squareState.tagId, squareState.tagName, squareState.page, { list: [], hasMore: false }, null);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const lrcUrl = track && track.pluginExtra && track.pluginExtra.lrcUrl;
      if (!lrcUrl || !/^https?:/.test(String(lrcUrl))) return null;
      const resp = await netReq({ url: String(lrcUrl), method: 'GET' });
      return resp.bodyText ? { lyric: resp.bodyText } : null;
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      if (actionId === 'openSquare') {
        const tagId = String(payload.tagId || '');
        const tagName = String(payload.tagName || '');
        const page = Number(payload.page || 1);
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(tagId, page),
          fetchTags()
        ]);
        return { page: buildSquarePage(tagId, tagName, page, squareData, tagData) };
      }
      if (actionId === 'openTags') {
        const tagData = await fetchTags();
        return { page: buildTagsPage(tagData) };
      }
      if (actionId === 'openArtist' || actionId === 'openAlbum') {
        const keyword = String(payload.name || '').trim();
        const artistHint = String(payload.artist || '').trim();
        const searchQ = actionId === 'openAlbum' && artistHint ? (keyword + ' ' + artistHint) : keyword;
        const cacheKey = actionId + ':' + String(payload.artistId || payload.albumId || keyword);
        let tracks = cachedMgCollectionTracks[cacheKey];
        if (!tracks || !tracks.length) {
          const res = await globalThis.sollinPlugin.search({ query: searchQ, type: 'song', page: 1, limit: 30 });
          tracks = (res && res.tracks) || [];
          if (actionId === 'openAlbum' && keyword) {
            const exact = tracks.filter(t => t.album && t.album.toLowerCase().indexOf(keyword.toLowerCase()) !== -1);
            if (exact.length) tracks = exact;
          }
          cachedMgCollectionTracks[cacheKey] = tracks;
        }
        return {
          page: buildMgTrackCollectionPage(
            'mg_' + cacheKey,
            keyword || '咪咕合集',
            actionId === 'openAlbum' ? (artistHint || '咪咕专辑') : '咪咕热门单曲',
            tracks,
            cacheKey
          )
        };
      }
      if (actionId === 'playCachedCollection') {
        const tracks = cachedMgCollectionTracks[String(payload.cacheKey || '')] || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || '');
        if (!playlistId) return {};
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page, payload);
        return { page: buildPlaylistDetailPage(detail) };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const page = Number(payload.page || 1);
        const detail = await fetchPlaylistDetailPage(playlistId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'selectBoard') {
        const columnId = String(payload.columnId || '27186466');
        const tracks = await fetchBoardTracks(columnId);
        return { page: buildBoardPage(columnId, tracks) };
      }
      if (actionId === 'playBoardTrack') {
        const columnId = String(payload.columnId || '27186466');
        const tracks = await fetchBoardTracks(columnId);
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? '咪咕音乐签名接口连通正常：已返回「' + res.tracks[0].title + '」'
          : '咪咕音乐搜索未返回结果'
      };
    }
  };
})();

// ---------------------------------------------------------------------------
// 页内返回条：宿主页面头部没有渲染 headerActions 里的返回按钮，这里在由
// invokeAction 返回的每个子页顶部插入一条「← 返回」chips_bar。
// 返回目标由本插件内的小型页面栈决定；栈空时调用 getLibraryPage() 回到主页。
// 不改动原有 actionId 与页面内容，只在 blocks 头部追加返回条。
// ---------------------------------------------------------------------------
;(function () {
  var plugin = globalThis.sollinPlugin;
  if (!plugin || typeof plugin.invokeAction !== 'function') return;
  var PREFIX = 'mg';
  var ROOT_PREFIXES = ["mg_square_"];
  var BACK_ACTION = PREFIX + '_navBack';
  var rawInvoke = plugin.invokeAction.bind(plugin);
  var rawLibrary = typeof plugin.getLibraryPage === 'function' ? plugin.getLibraryPage.bind(plugin) : null;
  var stack = [];
  var current = null;
  var knownRoots = {};
  var marked = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var depth = 0;

  function keyOf(page) {
    if (!page) return '';
    return String(page.id || page.title || '');
  }
  function isRootPage(page) {
    var k = keyOf(page);
    if (!k) return false;
    if (knownRoots[k]) return true;
    for (var i = 0; i < ROOT_PREFIXES.length; i++) {
      if (k.indexOf(ROOT_PREFIXES[i]) === 0) return true;
    }
    return false;
  }
  function alreadyHasBack(page) {
    var blocks = page && Array.isArray(page.blocks) ? page.blocks : [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b || b.type !== 'chips_bar' || !Array.isArray(b.chips)) continue;
      if (/(^|[-_])back/i.test(String(b.id || ''))) return true;
      for (var j = 0; j < b.chips.length; j++) {
        var c = b.chips[j] || {};
        var label = String(c.label || '');
        if (label.indexOf('返回') !== -1 || label.indexOf('←') !== -1) return true;
      }
    }
    return false;
  }
  function trimText(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function decorate(page) {
    if (!page || typeof page !== 'object' || !Array.isArray(page.blocks)) return page;
    if (marked && marked.has(page)) return page;
    if (isRootPage(page) || alreadyHasBack(page)) return page;
    var label = '返回首页';
    if (stack.length) {
      var prev = stack[stack.length - 1];
      var t = trimText(prev && (prev.title || prev.id), 10);
      label = t ? ('返回 ' + t) : '返回上一页';
    }
    try {
      page.blocks.unshift({
        id: PREFIX + '_back_bar',
        type: 'chips_bar',
        chips: [{
          id: PREFIX + '_back_chip',
          label: '← ' + label,
          selected: false,
          actionId: BACK_ACTION,
          payload: {}
        }]
      });
      if (marked) marked.add(page);
    } catch (_) {}
    return page;
  }
  async function homePage() {
    if (!rawLibrary) return null;
    try {
      var p = await rawLibrary({});
      if (p && typeof p === 'object' && Array.isArray(p.blocks)) {
        knownRoots[keyOf(p)] = true;
        return p;
      }
    } catch (_) {}
    return null;
  }

  plugin.invokeAction = async function (args) {
    var actionId = args && args.actionId;
    if (actionId === BACK_ACTION) {
      if (stack.length) {
        current = stack.pop();
        return { page: current, replacePage: true };
      }
      var home = await homePage();
      if (home) {
        current = home;
        return { page: home, replacePage: true };
      }
      return { toast: '已到最上层' };
    }
    if (depth > 0) return rawInvoke(args);
    depth++;
    var res;
    try {
      res = await rawInvoke(args);
    } finally {
      depth--;
    }
    var page = res && res.page;
    if (page && typeof page === 'object' && Array.isArray(page.blocks)) {
      var k = keyOf(page);
      var curKey = current ? keyOf(current) : '';
      if (!current) {
        current = page;
      } else if (k && k === curKey) {
        current = page;
      } else if (isRootPage(page)) {
        current = page;
        stack.length = 0;
      } else {
        stack.push(current);
        if (stack.length > 20) stack.shift();
        current = page;
      }
      decorate(page);
    }
    return res;
  };
})();

;/* V3 official-style home quick navigation: generated without changing platform APIs. */
(function(){
 var p=globalThis.sollinPlugin; if(!p||typeof p.getLibraryPage!=="function") return;
 var original=p.getLibraryPage.bind(p); var actions=["openSquare", "openTags", "selectBoard"]; var labels=["歌单广场", "全部分类", "排行榜"]; var prefix="mg";
 p.getLibraryPage=async function(args){
  var page=await original(args); if(!page||!Array.isArray(page.blocks)) return page;
  var chip=args&&args.filterChipId!=null?String(args.filterChipId):"";
  var isRoot=!chip||chip==="default";
  if(!isRoot) return page;
  if(page.blocks.some(function(b){return b&&b.id===prefix+"_v4_home_quick";})) return page;
  page.blocks.forEach(function(b){
   if(!b||typeof b!=="object") return;
   
   if(b.type==="grouped_cards") b.columns=2;
  });
  var items=actions.map(function(a,i){return {id:prefix+"_v4_quick_"+i,title:labels[i],subtitle:"快速进入",actionId:a,payload:{}};});
  page.blocks.unshift({id:prefix+"_v4_home_quick",type:"grouped_cards",title:"快捷入口",columns:2,items:items});
  return page;
 };
})();

;/* V7 album layout: album collections use a consistent three-column grid. */
(function(){
 var p=globalThis.sollinPlugin; if(!p) return;
 function normalize(page){
  if(!page||!Array.isArray(page.blocks)) return page;
  page.blocks.forEach(function(b){
   if(!b||typeof b!=="object") return;
   var title=String(b.title||""); var id=String(b.id||"");
   var items=Array.isArray(b.items)?b.items:[];
   var albumLike=/专辑|album/i.test(title+" "+id) || items.some(function(it){return it&&(/openAlbum/i.test(String(it.actionId||"")) || /^al_/.test(String(it.id||"")));});
   if(albumLike){
    if(b.type==="horizontal_shelf") b.type="dial_grid";
    if(b.type==="dial_grid") b.columns=3;
   }
  });
  return page;
 }
 if(typeof p.getLibraryPage==="function"){
  var get=p.getLibraryPage.bind(p);
  p.getLibraryPage=async function(args){return normalize(await get(args));};
 }
 if(typeof p.invokeAction==="function"){
  var invoke=p.invokeAction.bind(p);
  p.invokeAction=async function(args){var result=await invoke(args); if(result&&result.page) result.page=normalize(result.page); return result;};
 }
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
