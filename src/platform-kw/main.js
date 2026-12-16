(function() {
  const WBD_AES_KEY = new Uint8Array([112, 87, 39, 61, 199, 250, 41, 191, 57, 68, 45, 114, 221, 94, 140, 228]);
  const WBD_APP_ID = 'y67sprxhhpws';

  const SORT_LIST = [
    { id: 'hot', name: '最热' },
    { id: 'new', name: '最新' }
  ];

  const BOARDS = [
    { id: '93', name: '飙升榜' },
    { id: '16', name: '热歌榜' },
    { id: '17', name: '新歌榜' },
    { id: '158', name: '抖音热歌榜' },
    { id: '292', name: '铃声榜' },
    { id: '284', name: '热评榜' },
    { id: '290', name: 'ACG新歌榜' },
    { id: '286', name: '台湾KKBOX榜' },
    { id: '278', name: '古风音乐榜' },
    { id: '242', name: '电音榜' },
    { id: '187', name: '流行趋势榜' },
    { id: '204', name: '现场音乐榜' },
    { id: '185', name: '最强翻唱榜' },
    { id: '26', name: '经典怀旧榜' },
    { id: '104', name: '华语榜' },
    { id: '182', name: '粤语榜' },
    { id: '22', name: '欧美榜' },
    { id: '184', name: '韩语榜' },
    { id: '183', name: '日语榜' },
    { id: '145', name: '会员畅听榜' },
    { id: '64', name: '影视金曲榜' },
    { id: '176', name: 'DJ嗨歌榜' },
    { id: '12', name: 'Billboard榜' },
    { id: '13', name: '英国UK榜' },
    { id: '15', name: '日本公信榜' }
  ];

  const DEFAULT_HOT_TAGS = [
    { id: '2189-10000', name: '短视频' },
    { id: '393-10000', name: '流行' },
    { id: '37-10000', name: '华语' },
    { id: '146-10000', name: '伤感' },
    { id: '376-10000', name: '开车' }
  ];

  const BOARD_API_LIMIT = 100;
  const BOARD_VIEW_PAGES = 3;
  const BOARD_VIEW_SIZE = BOARD_API_LIMIT * BOARD_VIEW_PAGES;
  const PLAYLIST_PAGE_SIZE = 500;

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
  const cachedPlaylists = {};
  const cachedSquares = {};
  let squareState = { sortId: 'hot', tagId: '', tagName: '', page: 1 };

  function decodeHtml(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function formatPlayCount(num) {
    const n = Number(num) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return n > 0 ? String(n) : '';
  }

  function normalizeCover(raw) {
    if (!raw) return null;
    let url = String(raw).trim();
    if (!url || url === 'null' || url === 'undefined') return null;
    if (url.startsWith('//')) url = 'https:' + url;
    else if (!/^https?:\/\//i.test(url)) return null;
    url = url.replace(/^http:\/\//i, 'https://');
    url = url.replace(/\/star\/albumcover\/120\//i, '/star/albumcover/500/');
    url = url.replace(/\/star\/starheads\/120\//i, '/star/starheads/500/');
    return url;
  }

  function buildWbdParam(jsonData) {
    const plain = JSON.stringify(jsonData);
    const time = Date.now();
    const encBytes = host.utils.crypto.aesEncrypt(plain, 'aes-128-ecb', WBD_AES_KEY, null);
    const encodeData = host.utils.buffer.bufToString(encBytes, 'base64');
    const sign = host.utils.crypto.md5(WBD_APP_ID + encodeData + String(time)).toUpperCase();
    return 'data=' + encodeURIComponent(encodeData) + '&time=' + time + '&appId=' + WBD_APP_ID + '&sign=' + sign;
  }

  function decodeWbdData(rawStr) {
    const decoded = decodeURIComponent(String(rawStr || '').trim());
    const encBytes = host.utils.buffer.from(decoded, 'base64');
    const plainBytes = host.utils.crypto.aesDecrypt(encBytes, 'aes-128-ecb', WBD_AES_KEY, null);
    return JSON.parse(host.utils.buffer.bufToString(plainBytes, 'utf8'));
  }

  function parseQualities(nMinfo) {
    const types = [];
    const _types = {};
    if (!nMinfo) {
      types.push({ type: '128k', size: '' });
      _types['128k'] = { size: '' };
      return { types, _types, top: '128k' };
    }
    const re = /level:(\w+),bitrate:(\d+),format:(\w+),size:([\w.]+)/;
    const seen = new Set();
    for (const seg of String(nMinfo).split(';')) {
      const m = seg.match(re);
      if (!m) continue;
      const br = m[2];
      if (seen.has(br)) continue;
      seen.add(br);
      const sz = m[4].toUpperCase();
      if (br === '4000') { types.push({ type: 'flac24bit', size: sz }); _types.flac24bit = { size: sz }; }
      else if (br === '2000') { types.push({ type: 'flac', size: sz }); _types.flac = { size: sz }; }
      else if (br === '320') { types.push({ type: '320k', size: sz }); _types['320k'] = { size: sz }; }
      else if (br === '128') { types.push({ type: '128k', size: sz }); _types['128k'] = { size: sz }; }
    }
    if (!types.length) {
      types.push({ type: '128k', size: '' });
      _types['128k'] = { size: '' };
    }
    const top = _types.flac24bit ? 'flac24bit' : (_types.flac ? 'flac' : (_types['320k'] ? '320k' : '128k'));
    return { types, _types, top };
  }

  function extractCover(info) {
    if (info.web_albumpic_short) {
      const shortPath = String(info.web_albumpic_short).replace(/^120\//, '500/');
      return 'https://img4.kuwo.cn/star/albumcover/' + shortPath;
    }
    const direct = normalizeCover(info.pic || info.albumpic || info.albumPic || info.musicPic || info.hts_MVPIC || info.artistPic);
    if (direct) return direct;
    if (info.web_artistpic_short) {
      const shortArtist = String(info.web_artistpic_short).replace(/^120\//, '500/');
      return 'https://img4.kuwo.cn/star/starheads/' + shortArtist;
    }
    return null;
  }

  function mapSong(info) {
    const rid = String(info.MUSICRID || info.id || '').replace(/^MUSIC_/, '');
    const q = parseQualities(info.N_MINFO || info.n_minfo);
    return {
      id: 'kw:' + rid,
      sourceId: 'kw',
      title: decodeHtml(info.SONGNAME || info.name || '未知歌曲'),
      artist: decodeHtml(info.ARTIST || info.artist || '未知歌手').replace(/&/g, '、'),
      album: decodeHtml(info.ALBUM || info.album || ''),
      durationMs: Number(info.DURATION || info.duration || 0) * 1000,
      coverUrl: extractCover(info),
      quality: q.top,
      pluginExtra: {
        songmid: rid,
        albumId: String(info.ALBUMID || info.albumid || info.albumId || ''),
        types: q.types,
        _types: q._types
      }
    };
  }

  async function fetchWbdBoardChunk(idStr, pn, rn) {
    const param = buildWbdParam({
      uid: '',
      devId: '',
      sFrom: 'kuwo_sdk',
      user_type: 'AP',
      carSource: 'kwplayercar_ar_6.0.1.0_apk_keluze.apk',
      id: idStr,
      pn,
      rn
    });
    const resp = await netReq({
      url: 'https://wbd.kuwo.cn/api/bd/bang/bang_info?' + param,
      method: 'GET'
    });
    if (resp.statusCode === 200 && resp.bodyText) {
      const decoded = decodeWbdData(resp.bodyText);
      const data = decoded && decoded.data;
      const list = (data && data.musiclist) || [];
      return {
        list: list.map(mapSong),
        total: parseInt((data && (data.total || data.num)) || '0', 10) || list.length
      };
    }
    return null;
  }

  async function fetchBoardPreview(bangId, count) {
    const idStr = String(bangId || '16');
    const cached = cachedBoards[idStr + '|1'];
    if (cached && cached.tracks.length) return cached.tracks.slice(0, count || 10);
    try {
      const chunk = await fetchWbdBoardChunk(idStr, 0, count || 10);
      if (chunk && chunk.list.length) return chunk.list;
    } catch (_) {}
    const detail = await fetchBoardPage(idStr, 1);
    return detail.tracks.slice(0, count || 10);
  }

  async function fetchBoardPage(bangId, page) {
    const idStr = String(bangId || '16');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = idStr + '|' + pg;
    if (cachedBoards[cacheKey] && cachedBoards[cacheKey].tracks.length) {
      return cachedBoards[cacheKey];
    }

    const firstApiPn = (pg - 1) * BOARD_VIEW_PAGES;
    const startOffset = (pg - 1) * BOARD_VIEW_SIZE;

    // Primary: LX Music wbd.kuwo.cn encrypted API (returns full pic URLs!)
    try {
      const first = await fetchWbdBoardChunk(idStr, firstApiPn, BOARD_API_LIMIT);
      if (first && first.list.length) {
        const total = Math.max(first.total || 0, startOffset + first.list.length);
        const totalApiPages = Math.ceil(total / BOARD_API_LIMIT);
        const lastApiPn = Math.min(totalApiPages - 1, firstApiPn + BOARD_VIEW_PAGES - 1);
        const tracks = first.list.slice();
        const seen = new Set(tracks.map(t => t.id));

        if (lastApiPn > firstApiPn && first.list.length >= BOARD_API_LIMIT) {
          const extraPns = [];
          for (let pn = firstApiPn + 1; pn <= lastApiPn; pn++) extraPns.push(pn);
          const extraChunks = await Promise.all(
            extraPns.map(pn => fetchWbdBoardChunk(idStr, pn, BOARD_API_LIMIT).catch(() => null))
          );
          for (const chunk of extraChunks) {
            if (!chunk || !chunk.list.length) continue;
            for (const t of chunk.list) {
              if (seen.has(t.id)) continue;
              seen.add(t.id);
              tracks.push(t);
            }
          }
        }

        const totalPages = Math.max(1, Math.ceil(total / BOARD_VIEW_SIZE));
        const detail = { tracks, total, page: pg, startOffset, totalPages };
        cachedBoards[cacheKey] = detail;
        return detail;
      }
    } catch (_) {}

    // Fallback: legacy kbangserver
    const resp = await netReq({
      url: 'https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&pn=' + (pg - 1) + '&rn=200&type=bang&data=content&id=' + encodeURIComponent(idStr) + '&show_copyright_off=0&pcmp4=1&isbang=1',
      method: 'GET'
    });
    const list = (resp.body && resp.body.musiclist) || [];
    const mapped = list.map(mapSong);
    const total = Math.max(Number((resp.body && resp.body.total) || 0), (pg - 1) * 200 + mapped.length);
    const detail = {
      tracks: mapped,
      total,
      page: pg,
      startOffset: (pg - 1) * 200,
      totalPages: Math.max(1, Math.ceil(total / 200))
    };
    if (mapped.length) cachedBoards[cacheKey] = detail;
    return detail;
  }

  async function fetchTags() {
    if (cachedTags) return cachedTags;
    let hotTag = DEFAULT_HOT_TAGS;
    let groups = [];
    try {
      const [hotResp, allResp] = await Promise.all([
        netReq({
          url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmTagList?loginUid=0&loginSid=0&appUid=76039576',
          method: 'GET'
        }).catch(() => null),
        netReq({
          url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagList?cmd=rcm_keyword_playlist&user=0&prod=kwplayer_pc_9.0.5.0&vipver=9.0.5.0&source=kwplayer_pc_9.0.5.0&loginUid=0&loginSid=0&appUid=76039576',
          method: 'GET'
        }).catch(() => null)
      ]);
      const hotList = hotResp && hotResp.body && hotResp.body.code === 200 && hotResp.body.data && hotResp.body.data[0] && hotResp.body.data[0].data;
      if (Array.isArray(hotList) && hotList.length) {
        hotTag = hotList.map(item => ({
          id: String(item.id) + '-' + String(item.digest),
          name: decodeHtml(item.name)
        }));
      }
      const rawGroups = allResp && allResp.body && allResp.body.code === 200 && allResp.body.data;
      if (Array.isArray(rawGroups)) {
        groups = rawGroups.map(g => ({
          name: decodeHtml(g.name || '分类'),
          list: (g.data || []).map(item => ({
            id: String(item.id) + '-' + String(item.digest),
            name: decodeHtml(item.name)
          }))
        })).filter(g => g.list.length > 0);
      }
    } catch (_) {}
    cachedTags = { hotTag, groups };
    return cachedTags;
  }

  async function fetchSongListSquare(sortId, tagId, page) {
    const sId = String(sortId || 'hot');
    const tId = String(tagId || '');
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = sId + '|' + tId + '|' + pg;
    if (cachedSquares[cacheKey]) return cachedSquares[cacheKey];

    const limit = 24;
    let id = null;
    let type = null;
    if (tId) {
      const parts = tId.split('-');
      id = parts[0];
      type = parts[1];
    }

    let url;
    if (!id) {
      url = 'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList?loginUid=0&loginSid=0&appUid=76039576&pn=' + pg + '&rn=' + limit + '&order=' + encodeURIComponent(sId);
    } else if (type === '10000') {
      url = 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagPlayList?loginUid=0&loginSid=0&appUid=76039576&pn=' + pg + '&id=' + encodeURIComponent(id) + '&rn=' + limit;
    } else {
      url = 'https://mobileinterfaces.kuwo.cn/er.s?type=get_pc_qz_data&f=web&id=' + encodeURIComponent(id) + '&prod=pc';
    }

    const resp = await netReq({ url, method: 'GET' });
    const body = resp.body;
    let list = [];
    let hasMore = false;

    if (!id || type === '10000') {
      const raw = (body && body.data && body.data.data) || [];
      list = raw.map(item => ({
        id: 'digest-' + String(item.digest || '8') + '__' + String(item.id),
        name: decodeHtml(item.name || '未命名歌单'),
        author: decodeHtml(item.uname || ''),
        playCount: formatPlayCount(item.listencnt),
        coverUrl: normalizeCover(item.img),
        total: Number(item.total || 0)
      }));
      hasMore = Number((body && body.data && body.data.total) || 0) > pg * limit || list.length >= limit;
    } else if (Array.isArray(body)) {
      const allowed = { songlist: true, list: true, album: true };
      for (const group of body) {
        for (const item of (group.list || [])) {
          if (!allowed[item.type]) continue;
          list.push({
            id: 'digest-' + String(item.digest || '8') + '__' + String(item.id),
            name: decodeHtml(item.name || '未命名歌单'),
            author: decodeHtml(item.uname || ''),
            playCount: formatPlayCount(item.listencnt),
            coverUrl: normalizeCover(item.img),
            total: Number(item.total || 0)
          });
        }
      }
      hasMore = false;
    }

    const result = { list, page: pg, hasMore };
    if (list.length) cachedSquares[cacheKey] = result;
    return result;
  }

  async function fetchPlaylistDetailPage(rawId, page, fallbackMeta) {
    const key = String(rawId);
    const pg = Math.max(1, Number(page) || 1);
    const cacheKey = key + '|' + pg;
    if (cachedPlaylists[cacheKey] && cachedPlaylists[cacheKey].tracks.length) {
      return cachedPlaylists[cacheKey];
    }

    let digest = '8';
    let id = key;
    if (key.startsWith('digest-')) {
      const parts = key.split('__');
      digest = parts[0].replace('digest-', '');
      id = parts[1] || key;
    }

    let info = {
      id: key,
      name: (fallbackMeta && fallbackMeta.name) || '酷我歌单',
      coverUrl: normalizeCover(fallbackMeta && fallbackMeta.coverUrl),
      author: '',
      playCount: '',
      desc: '',
      total: 0
    };
    let tracks = [];
    const startOffset = (pg - 1) * PLAYLIST_PAGE_SIZE;

    if (digest === '5') {
      try {
        const nodeResp = await netReq({
          url: 'https://qukudata.kuwo.cn/q.k?op=query&cont=ninfo&node=' + encodeURIComponent(id) + '&pn=0&rn=1&fmt=json&src=mbox&level=2',
          method: 'GET'
        });
        const child = nodeResp.body && nodeResp.body.child && nodeResp.body.child[0];
        if (child && child.sourceid) id = String(child.sourceid);
      } catch (_) {}
    }

    if (digest === '13') {
      const resp = await netReq({
        url: 'https://search.kuwo.cn/r.s?pn=' + (pg - 1) + '&rn=' + PLAYLIST_PAGE_SIZE + '&albumid=' + encodeURIComponent(id) + '&stype=albuminfo&show_copyright_off=0&alflac=1&pcmp4=1&encoding=utf8&plat=pc&vipver=MUSIC_9.1.0.0_BCS2&devid=38668888&newver=1&pcjson=1',
        method: 'GET'
      });
      const body = resp.body || {};
      const albumCover = body.img ? 'https://img4.kuwo.cn/star/albumcover/' + String(body.img).replace(/^120\//, '500/') : info.coverUrl;
      tracks = (body.musiclist || []).map(item => mapSong({
        id: item.id,
        name: item.name,
        artist: item.artist,
        album: body.name || item.album,
        albumid: id,
        duration: item.duration,
        N_MINFO: item.param || item.n_minfo || item.N_MINFO,
        pic: albumCover
      }));
      const total = Math.max(Number(body.songnum || 0), startOffset + tracks.length);
      info = {
        id: key,
        name: decodeHtml(body.name || info.name),
        coverUrl: albumCover,
        author: decodeHtml(body.artist || ''),
        playCount: '',
        desc: decodeHtml(body.info || '').replace(/\s+/g, ' ').trim(),
        total
      };
    } else {
      const resp = await netReq({
        url: 'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' + encodeURIComponent(id) + '&pn=' + (pg - 1) + '&rn=' + PLAYLIST_PAGE_SIZE + '&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1',
        method: 'GET'
      });
      const body = resp.body || {};
      const list = body.musiclist || [];
      tracks = list.map(mapSong);
      const total = Math.max(Number(body.total || 0), startOffset + tracks.length);
      info = {
        id: key,
        name: decodeHtml(body.title || info.name),
        coverUrl: normalizeCover(body.pic) || info.coverUrl,
        author: decodeHtml(body.uname || ''),
        playCount: formatPlayCount(body.playnum),
        desc: decodeHtml(body.info || '').replace(/\s+/g, ' ').trim(),
        total
      };
    }

    const total = info.total || tracks.length;
    const totalPages = Math.max(1, Math.ceil(total / PLAYLIST_PAGE_SIZE));
    const detail = { info, tracks, total, page: pg, startOffset, totalPages };
    if (tracks.length) cachedPlaylists[cacheKey] = detail;
    return detail;
  }

  function buildModeChips(mode) {
    return {
      id: 'kw_mode_chips',
      type: 'chips_bar',
      chips: [
        {
          id: 'mode_square',
          label: '歌单广场',
          selected: mode === 'square',
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
        },
        {
          id: 'mode_boards',
          label: '官方排行榜',
          selected: mode === 'boards',
          actionId: 'selectBoard',
          payload: { bangId: '16' }
        }
      ]
    };
  }

  function buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) {
    squareState = {
      sortId: String(sortId || 'hot'),
      tagId: String(tagId || ''),
      tagName: String(tagName || ''),
      page: Number(page || 1)
    };
    const hotTags = (tagData && tagData.hotTag) || DEFAULT_HOT_TAGS;
    const tagChips = [
      {
        id: 'tag_all',
        label: '全部',
        selected: !squareState.tagId,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: '', tagName: '', page: 1 }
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
        payload: { sortId: squareState.sortId, tagId: t.id, tagName: t.name, page: 1 }
      });
    }
    if (!hasActiveInHot && squareState.tagId) {
      tagChips.splice(1, 0, {
        id: 'tag_cur_' + squareState.tagId,
        label: squareState.tagName || '已选分类',
        selected: true,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: 1 }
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
        id: 'kw_sort_chips',
        type: 'chips_bar',
        chips: SORT_LIST.map(s => ({
          id: 'sort_' + s.id,
          label: s.name,
          selected: !squareState.tagId && s.id === squareState.sortId,
          actionId: 'openSquare',
          payload: { sortId: s.id, tagId: '', tagName: '', page: 1 }
        }))
      },
      {
        id: 'kw_tag_chips',
        type: 'chips_bar',
        chips: tagChips
      }
    ];

    const list = (squareData && squareData.list) || [];
    if (list.length) {
      blocks.push({
        id: 'kw_square_grid',
        type: 'dial_grid',
        title: (squareState.tagName || '全部') + ' · 歌单广场（第 ' + squareState.page + ' 页）',
        columns: 3,
        items: list.map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author ? pl.author + (pl.total ? ' · ' + pl.total + '首' : '') : (pl.total ? pl.total + '首' : ''),
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl },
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
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page - 1 }
        });
      }
      pagerChips.push({
        id: 'cur_page',
        label: '第 ' + squareState.page + ' 页',
        selected: true,
        actionId: 'openSquare',
        payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
      });
      if (squareData.hasMore) {
        pagerChips.push({
          id: 'next_page',
          label: '下一页 →',
          selected: false,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page + 1 }
        });
      }
      blocks.push({ id: 'kw_pager', type: 'chips_bar', chips: pagerChips });
    } else {
      blocks.push({
        id: 'kw_square_empty',
        type: 'empty_state',
        title: '歌单广场加载失败',
        subtitle: '请稍后重试'
      });
    }

    return {
      id: 'kw_square_' + squareState.sortId + '_' + (squareState.tagId || 'all') + '_' + squareState.page,
      title: '酷我音乐 · 歌单广场',
      subtitle: (squareState.tagName || '全部歌单') + ' · ' + (squareState.sortId === 'new' ? '最新' : '最热'),
      blocks
    };
  }

  function buildTagsPage(tagData) {
    const blocks = [];
    for (const g of ((tagData && tagData.groups) || [])) {
      blocks.push({
        id: 'kw_cat_' + g.name,
        type: 'chips_bar',
        title: g.name,
        chips: g.list.map(t => ({
          id: 'cat_' + t.id,
          label: t.name,
          selected: t.id === squareState.tagId,
          actionId: 'openSquare',
          payload: { sortId: squareState.sortId, tagId: t.id, tagName: t.name, page: 1 }
        }))
      });
    }
    return {
      id: 'kw_tags_page',
      title: '酷我音乐 · 全部歌单分类',
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
        }
      ],
      blocks
    };
  }

  function buildTrackPagerBlock(blockId, actionId, basePayload, page, totalPages) {
    if (totalPages <= 1) return null;
    const chips = [];
    if (page > 1) {
      chips.push({
        id: 'prev_track_page',
        label: '← 上一页',
        selected: false,
        actionId,
        payload: Object.assign({}, basePayload, { page: page - 1 })
      });
    }
    chips.push({
      id: 'cur_track_page',
      label: '第 ' + page + ' / ' + totalPages + ' 页',
      selected: true,
      actionId,
      payload: Object.assign({}, basePayload, { page })
    });
    if (page < totalPages) {
      chips.push({
        id: 'next_track_page',
        label: '下一页 →',
        selected: false,
        actionId,
        payload: Object.assign({}, basePayload, { page: page + 1 })
      });
    }
    return { id: blockId, type: 'chips_bar', chips };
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
        id: 'kw_pl_hero',
        type: 'hero_banner',
        items: [
          {
            id: 'hero_' + info.id,
            title: info.name || '酷我歌单',
            subtitle: info.desc || metaParts.join(' · '),
            actionId: tracks.length ? 'playPlaylistTrack' : undefined,
            payload: { playlistId: info.id, page, index: 0 },
            presentation: {
              badges: [{ text: info.playCount ? '▶ ' + info.playCount : '酷我歌单' }]
            }
          }
        ]
      },
      tracks.length
        ? {
            id: 'kw_pl_tracks',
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
            id: 'kw_pl_empty',
            type: 'empty_state',
            title: '歌单加载失败',
            subtitle: '请稍后重试'
          }
    ];

    const pager = buildTrackPagerBlock('kw_pl_pager', 'openPlaylist', { playlistId: info.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'kw_pl_' + info.id + '_p' + page,
      title: info.name || '歌单详情',
      subtitle: metaParts.join(' · '),
      headerActions: [
        {
          id: 'openSquare',
          label: '返回广场',
          iconName: 'back',
          payload: { sortId: squareState.sortId, tagId: squareState.tagId, tagName: squareState.tagName, page: squareState.page }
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

  function buildBoardPage(bangId, detail) {
    const active = BOARDS.find(b => b.id === String(bangId)) || BOARDS[0];
    const tracks = (detail && detail.tracks) || [];
    const total = (detail && detail.total) || tracks.length;
    const page = (detail && detail.page) || 1;
    const totalPages = (detail && detail.totalPages) || 1;
    const startOffset = (detail && detail.startOffset) || 0;

    const listTitle = totalPages > 1
      ? active.name + '（共 ' + total + ' 首 · 第 ' + (startOffset + 1) + '-' + (startOffset + tracks.length) + ' 位）'
      : active.name + '（共 ' + tracks.length + ' 首）';

    const blocks = [
      buildModeChips('boards'),
      {
        id: 'kw_chips',
        type: 'chips_bar',
        chips: BOARDS.map(b => ({
          id: b.id,
          label: b.name,
          selected: b.id === active.id,
          actionId: 'selectBoard',
          payload: { bangId: b.id, page: 1 }
        }))
      },
      tracks.length
        ? {
            id: 'kw_ranked',
            type: 'ranked_list',
            title: listTitle,
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { bangId: active.id, page, index: i },
              presentation: {
                rank: startOffset + i + 1,
                badges: [{ text: t.quality === 'flac24bit' ? 'Hi-Res' : t.quality.toUpperCase() }]
              }
            }))
          }
        : {
            id: 'kw_empty',
            type: 'empty_state',
            title: '榜单加载失败',
            subtitle: '请稍后重试'
          }
    ];

    const pager = buildTrackPagerBlock('kw_board_pager', 'selectBoard', { bangId: active.id }, page, totalPages);
    if (pager) blocks.push(pager);

    return {
      id: 'kw_board_' + active.id + '_p' + page,
      title: '酷我音乐 · ' + active.name,
      subtitle: '共 ' + BOARDS.length + ' 个官方榜单' + (total ? ' · 本榜共 ' + total + ' 首' : ''),
      headerActions: tracks.length
        ? [{
            id: 'playBoardTrack',
            label: '播放全部（' + tracks.length + '首）',
            iconName: 'play',
            isPrimary: true,
            payload: { bangId: active.id, page, index: 0 }
          }]
        : [],
      blocks
    };
  }

  function formatSecToLrcTag(sec) {
    const num = Number(sec) || 0;
    const m = Math.floor(num / 60).toString().padStart(2, '0');
    const s = Math.floor(num % 60).toString().padStart(2, '0');
    const ms = Math.floor((num % 1) * 100).toString().padStart(2, '0');
    return '[' + m + ':' + s + '.' + ms + ']';
  }

  const cachedKwAlbumDetail = {};
  const cachedKwArtistSongs = {};

  function parseLooseKuwoJson(resp) {
    if (resp && resp.body && typeof resp.body === 'object') return resp.body;
    const raw = String((resp && (resp.bodyText || resp.body)) || '').trim();
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch (_) {
      try {
        return JSON.parse(raw.replace(/'/g, '"'));
      } catch (_) {
        return {};
      }
    }
  }

  function buildKwTrackCollectionPage(id, title, subtitle, tracks, playActionId, playPayloadBase) {
    return {
      id,
      title,
      subtitle,
      headerActions: [
        { id: 'openSquare', label: '返回', iconName: 'back', payload: {} },
        ...(tracks.length
          ? [{
              id: playActionId,
              label: '播放全部（' + tracks.length + '首）',
              iconName: 'play',
              isPrimary: true,
              payload: Object.assign({}, playPayloadBase || {}, { index: 0 })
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
                actionId: playActionId,
                payload: Object.assign({}, playPayloadBase || {}, { index: i }),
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

  async function fetchKwAlbumDetail(albumId, fallbackMeta) {
    const idStr = String(albumId || '').trim();
    if (!idStr) return { name: '专辑详情', artist: '', tracks: [] };
    if (cachedKwAlbumDetail[idStr] && cachedKwAlbumDetail[idStr].tracks.length) {
      return cachedKwAlbumDetail[idStr];
    }
    const resp = await netReq({
      url: 'https://search.kuwo.cn/r.s?pn=0&rn=200&stype=albuminfo&albumid=' + encodeURIComponent(idStr) + '&show_copyright_off=0&encoding=utf8&vipver=MUSIC_9.1.0',
      method: 'GET'
    });
    const body = parseLooseKuwoJson(resp);
    const list = Array.isArray(body.musiclist) ? body.musiclist : [];
    const albumName = decodeHtml(body.name || (fallbackMeta && fallbackMeta.name) || '专辑详情');
    const albumCover = normalizeCover(body.img || body.hts_img || (fallbackMeta && fallbackMeta.coverUrl));
    const tracks = list.map(item => mapSong({
      MUSICRID: 'MUSIC_' + String(item.id || ''),
      NAME: item.name,
      ARTIST: item.artist,
      ALBUM: albumName,
      ALBUMID: idStr,
      DURATION: item.duration || 0,
      hts_MVPIC: item.pic || albumCover,
      MINFO: ''
    }));
    const detail = {
      name: albumName,
      artist: decodeHtml(body.artist || (fallbackMeta && fallbackMeta.artist) || '酷我专辑'),
      coverUrl: albumCover,
      tracks
    };
    if (tracks.length) cachedKwAlbumDetail[idStr] = detail;
    return detail;
  }

  async function fetchKwArtistSongs(artistId, artistName) {
    const key = String(artistId || artistName || '').trim();
    if (!key) return [];
    if (cachedKwArtistSongs[key] && cachedKwArtistSongs[key].length) {
      return cachedKwArtistSongs[key];
    }
    let list = [];
    if (artistId) {
      try {
        const resp = await netReq({
          url: 'https://search.kuwo.cn/r.s?stype=artist2music&artistid=' + encodeURIComponent(String(artistId)) + '&pn=0&rn=50&encoding=utf8&rformat=json',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        if (Array.isArray(body.musiclist) && body.musiclist.length) {
          list = body.musiclist.map(item => mapSong({
            MUSICRID: 'MUSIC_' + String(item.musicrid || item.id || '').replace(/^MUSIC_/, ''),
            NAME: item.name,
            ARTIST: item.artist || artistName,
            ALBUM: item.album || '',
            ALBUMID: item.albumid || '',
            DURATION: item.duration || 0,
            hts_MVPIC: item.pic || ''
          }));
        }
      } catch (_) {}
    }
    if (!list.length && artistName) {
      const resp = await netReq({
        url: 'https://search.kuwo.cn/r.s?client=kt&all=' + encodeURIComponent(String(artistName)) + '&pn=0&rn=30&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1',
        method: 'GET'
      });
      const body = parseLooseKuwoJson(resp);
      list = (Array.isArray(body.abslist) ? body.abslist : []).map(mapSong);
    }
    if (list.length) cachedKwArtistSongs[key] = list;
    return list;
  }

  globalThis.sollinPlugin = {
    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Number((args && args.limit) || 30));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'playlist' || searchType === 'songlist') {
        const resp = await netReq({
          url: 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&rformat=json&encoding=utf8&ver=mbox&vipver=MUSIC_8.7.7.0_BCS37&plat=pc&devid=28156413&ft=playlist&pay=0&needliveshow=0',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.abslist) ? body.abslist : [];
        const playlists = raw.map(item => {
          const id = String(item.playlistid || '');
          const name = decodeHtml(item.name || '未知歌单');
          const coverUrl = normalizeCover(item.pic || '');
          return {
            id,
            sourceId: 'kw',
            name,
            author: decodeHtml(item.nickname || ''),
            coverUrl,
            playCount: item.playcnt ? formatPlayCount(item.playcnt) : null,
            trackCount: Number(item.songnum || 0) || null,
            description: item.intro ? decodeHtml(item.intro) : null,
            actionId: 'openPlaylist',
            actionPayload: { playlistId: id, name, coverUrl }
          };
        }).filter(p => p.id);
        const total = Number(body.TOTAL || 0) || null;
        const hasMore = total ? (page * limit < total && playlists.length > 0) : playlists.length >= limit;
        return { playlists, total, hasMore };
      }

      if (searchType === 'album') {
        const resp = await netReq({
          url: 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&rformat=json&encoding=utf8&ft=album&cluster=0&strategy=2012&vipver=1',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.albumlist) ? body.albumlist : (Array.isArray(body.abslist) ? body.abslist : []);
        const albums = raw.map(item => {
          const id = String(item.albumid || item.ALBUMID || '');
          const name = decodeHtml(item.name || item.ALBUM || '未知专辑');
          const rawPic = item.pic || item.hts_pic || '';
          const coverUrl = normalizeCover(
            rawPic && !/^https?:/.test(rawPic)
              ? ('https://img4.kuwo.cn/star/albumcover/' + rawPic.replace(/^\/+/, ''))
              : rawPic
          );
          const artist = decodeHtml(item.artist || item.ARTIST || '');
          return {
            id,
            sourceId: 'kw',
            name,
            artist,
            coverUrl,
            publishTime: item.pub || item.releaseDate || null,
            actionId: 'openAlbum',
            actionPayload: { albumId: id, name, artist, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(body.TOTAL || 0) || null;
        const hasMore = total ? (page * limit < total && albums.length > 0) : albums.length >= limit;
        return { albums, total, hasMore };
      }

      if (searchType === 'artist' || searchType === 'singer') {
        const resp = await netReq({
          url: 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&rformat=json&encoding=utf8&ft=artist&cluster=0&strategy=2012&vipver=1',
          method: 'GET'
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.abslist) ? body.abslist : (Array.isArray(body.artistlist) ? body.artistlist : []);
        const artists = raw.map(item => {
          const id = String(item.ARTISTID || item.artistid || item.id || '');
          const name = decodeHtml(item.ARTIST || item.name || '未知歌手');
          const rawPic = item.hts_PICPATH || item.PICPATH || item.pic || '';
          const coverUrl = normalizeCover(
            rawPic && !/^https?:/.test(rawPic)
              ? ('https://img4.kuwo.cn/star/starheads/' + rawPic.replace(/^\/+/, ''))
              : rawPic
          );
          return {
            id,
            sourceId: 'kw',
            name,
            coverUrl,
            songCount: Number(item.SONGNUM || item.musicNum || 0) || null,
            albumCount: Number(item.ALBUMNUM || item.albumNum || 0) || null,
            actionId: 'openArtist',
            actionPayload: { artistId: id, name, coverUrl }
          };
        }).filter(a => a.id);
        const total = Number(body.TOTAL || 0) || null;
        const hasMore = total ? (page * limit < total && artists.length > 0) : artists.length >= limit;
        return { artists, total, hasMore };
      }

      if (searchType === 'mv' || searchType === 'video') {
        return { mvs: [], total: 0, hasMore: false };
      }

      const resp = await netReq({
        url: 'https://search.kuwo.cn/r.s?client=kt&all=' + encodeURIComponent(q) + '&pn=' + (page - 1) + '&rn=' + limit + '&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1',
        method: 'GET'
      });
      const body = parseLooseKuwoJson(resp);
      const list = body.abslist || [];
      const totalCount = Number(body.TOTAL || 0) || null;
      const hasMore = totalCount ? (page * limit < totalCount && list.length > 0) : list.length >= limit;
      return { tracks: list.map(mapSong), total: totalCount, hasMore };
    },

    async getHotSearch() {
      try {
        const resp = await netReq({
          url: 'https://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
          method: 'GET',
          headers: { 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)' }
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.tagvalue) ? body.tagvalue : [];
        const words = raw.map(item => ({
          keyword: decodeHtml((item && item.key) || '').trim()
        })).filter(w => w.keyword);
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const resp = await netReq({
          url: 'https://tips.kuwo.cn/t.s?corp=kuwo&newver=3&p2p=1&notrace=0&c=mbox&w=' +
            encodeURIComponent(q) + '&encoding=utf8&rformat=json',
          method: 'GET',
          headers: { Referer: 'https://www.kuwo.cn/' }
        });
        const body = parseLooseKuwoJson(resp);
        const raw = Array.isArray(body.WORDITEMS) ? body.WORDITEMS : [];
        const tips = raw.map(item => decodeHtml((item && item.RELWORD) || '').trim()).filter(Boolean);
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sections = [];

      // 顶部品牌位：模仿酷我音乐首页，点击进官方歌单广场。
      sections.push({
        id: 'kw.brand',
        type: 'hero_banner',
        items: [
          {
            id: 'kw_brand_item',
            title: '酷我音乐 · 好音质',
            subtitle: '精选歌单 · 热歌榜 · 分类浏览',
            actionId: 'openSquare',
            payload: { sortId: 'hot', tagId: '', page: 1 },
            presentation: { badges: [{ text: '酷我音乐' }] }
          }
        ]
      });

      // 官方首页金刚区：常用入口一行直达，actionId 全部沿用现有能力。
      sections.push({
        id: 'kw.quick',
        type: 'chips_bar',
        chips: [
          { id: 'kw_q_square', label: '歌单广场', selected: false, actionId: 'openSquare', payload: { sortId: 'hot', tagId: '', page: 1 } },
          { id: 'kw_q_tags', label: '分类', selected: false, actionId: 'openTags', payload: {} },
          { id: 'kw_q_hot', label: '热歌榜', selected: false, actionId: 'selectBoard', payload: { bangId: '16', page: 1 } },
          { id: 'kw_q_rise', label: '飙升榜', selected: false, actionId: 'selectBoard', payload: { bangId: '93', page: 1 } }
        ]
      });

      try {
        const sq = await fetchSongListSquare('hot', '', 1);
        if (sq.list && sq.list.length) {
          sections.push({
            id: 'kw.songlist',
            type: 'dial_grid',
            columns: 3,
            title: '歌单广场 · 精选歌单',
            items: sq.list.slice(0, 9).map(pl => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.playCount ? '▶ ' + pl.playCount : pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: { playlistId: pl.id, name: pl.name, coverUrl: pl.coverUrl },
              presentation: { badges: [{ text: '歌单广场' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const tracks = await fetchBoardPreview('16', 10);
        if (tracks.length) {
          sections.push({
            id: 'kw.toplist',
            type: 'media_list',
            title: '热歌榜 · 酷我热门',
            items: tracks.slice(0, 10).map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playBoardTrack',
              payload: { bangId: '16', page: 1, index: i },
              presentation: { badges: [{ text: '热歌 TOP ' + (i + 1) }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      if (args && args.filterChipId && BOARDS.some(b => b.id === String(args.filterChipId))) {
        const bangId = String(args.filterChipId);
        try {
          const detail = await fetchBoardPage(bangId, 1);
          return buildBoardPage(bangId, detail);
        } catch (_) {
          return buildBoardPage(bangId, { tracks: [], total: 0, page: 1, totalPages: 1 });
        }
      }
      try {
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(squareState.sortId, squareState.tagId, squareState.page),
          fetchTags()
        ]);
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.tagName, squareState.page, squareData, tagData);
      } catch (_) {
        return buildSquarePage(squareState.sortId, squareState.tagId, squareState.tagName, squareState.page, { list: [], hasMore: false }, null);
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const rid = (track && track.pluginExtra && track.pluginExtra.songmid) || String((track && track.id) || '').replace(/^kw:/, '');
      if (!rid) return null;
      const resp = await netReq({
        url: 'https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + encodeURIComponent(rid),
        method: 'GET'
      });
      const lrclist = (resp.body && resp.body.data && resp.body.data.lrclist) || [];
      if (!lrclist.length) return null;
      const lyric = lrclist
        .map(row => formatSecToLrcTag(row.time) + decodeHtml(row.lineLyric))
        .join('\n');
      return { lyric };
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      if (actionId === 'openSquare') {
        const sortId = String(payload.sortId || 'hot');
        const tagId = String(payload.tagId || '');
        const tagName = String(payload.tagName || '');
        const page = Number(payload.page || 1);
        const [squareData, tagData] = await Promise.all([
          fetchSongListSquare(sortId, tagId, page),
          fetchTags()
        ]);
        return { page: buildSquarePage(sortId, tagId, tagName, page, squareData, tagData) };
      }
      if (actionId === 'openTags') {
        const tagData = await fetchTags();
        return { page: buildTagsPage(tagData) };
      }
      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        const detail = await fetchKwAlbumDetail(albumId, payload);
        return {
          page: buildKwTrackCollectionPage(
            'kw_album_' + albumId,
            detail.name,
            detail.artist || '酷我专辑',
            detail.tracks,
            'playAlbumTrack',
            { albumId }
          )
        };
      }
      if (actionId === 'playAlbumTrack') {
        const detail = await fetchKwAlbumDetail(String(payload.albumId || ''));
        return { playTracks: detail.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || payload.id || '');
        const artistName = String(payload.name || '歌手热门歌曲');
        const tracks = await fetchKwArtistSongs(artistId, artistName);
        return {
          page: buildKwTrackCollectionPage(
            'kw_artist_' + (artistId || artistName),
            artistName,
            '酷我热门单曲 · 共 ' + tracks.length + ' 首',
            tracks,
            'playArtistTrack',
            { artistId, name: artistName }
          )
        };
      }
      if (actionId === 'playArtistTrack') {
        const tracks = await fetchKwArtistSongs(String(payload.artistId || ''), String(payload.name || ''));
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
        const bangId = String(payload.bangId || '16');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(bangId, page);
        return { page: buildBoardPage(bangId, detail) };
      }
      if (actionId === 'playBoardTrack') {
        const bangId = String(payload.bangId || '16');
        const page = Number(payload.page || 1);
        const detail = await fetchBoardPage(bangId, page);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      return {
        ok: (res.tracks || []).length > 0,
        message: (res.tracks || []).length > 0
          ? '酷我音乐接口连通正常：已返回「' + res.tracks[0].title + '」'
          : '酷我音乐搜索未返回结果'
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
  var PREFIX = 'kw';
  var ROOT_PREFIXES = ["kw_square_"];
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
 var original=p.getLibraryPage.bind(p); var actions=["openSquare", "openTags", "selectBoard"]; var labels=["歌单广场", "全部分类", "排行榜"]; var prefix="kw";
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
