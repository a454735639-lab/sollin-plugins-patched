(function () {
  const API_VERSION = '1.16.1';
  const CLIENT_NAME = 'OpenClient';
  const PLUGIN_VERSION = '1.4.2'; // 与 manifest.json 的 version 保持一致，由打包脚本同步
  const SONGS_PAGE_SIZE = 100;
  const albumTrackCache = {};
  const playlistTrackCache = {};
  const songsPageCache = {};
  let starredTrackCache = [];

  function asList(val) {
    if (Array.isArray(val)) return val;
    if (val && typeof val === 'object') return [val];
    return [];
  }

  async function loadConfig() {
    const serverUrl = String((await host.storage.kvGet('serverUrl')) || '').trim().replace(/\/+$/, '');
    const username = String((await host.storage.kvGet('username')) || '').trim();
    const password = String((await host.storage.secretGet('password')) || '');
    const transcodeFormat = String((await host.storage.kvGet('transcodeFormat')) || 'raw').trim();
    const maxBitRate = String((await host.storage.kvGet('maxBitRate')) || '0').trim();
    const serverTypeRaw = String((await host.storage.kvGet('serverType')) || 'navidrome').trim().toLowerCase();
    const serverType = serverTypeRaw === 'emby' ? 'emby' : 'navidrome';
    return { serverUrl, username, password, transcodeFormat, maxBitRate, serverType };
  }

  const EMBY_AUTH_KEY = 'emby_auth_v1';
  let embyAuthPromise = null;
  let embyTokenCache = '';

  function isEmby(cfg) {
    return Boolean(cfg && cfg.serverType === 'emby');
  }

  function buildQueryString(params) {
    const pairs = [];
    for (const key of Object.keys(params || {})) {
      const val = params[key];
      if (val === undefined || val === null) continue;
      pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(val)));
    }
    return pairs.join('&');
  }

  // 宿主 net.request 的 body 可能是对象、JSON 字符串，或放在 bodyText 中。
  // 兼容三种形态，避免"能登录但列表为空"的静默失败。
  function parseResponseBody(resp) {
    const b = resp && resp.body;
    if (b && typeof b === 'object') return b;
    let text = (resp && resp.bodyText) || '';
    if (!text && typeof b === 'string') text = b;
    if (text) {
      try { return JSON.parse(text); } catch (_) {}
    }
    return {};
  }

  function embyMime(container) {
    const c = String(container || '').toLowerCase();
    const map = {
      mp3: 'audio/mpeg', flac: 'audio/flac', alac: 'audio/mp4', m4a: 'audio/mp4',
      aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav',
      wma: 'audio/x-ms-wma', aiff: 'audio/aiff', ape: 'audio/x-ape'
    };
    return map[c] || 'audio/mpeg';
  }

  function embyCoverUrl(cfg, itemId, tag, size) {
    if (!cfg.serverUrl || !itemId || !embyTokenCache) return null;
    const params = { api_key: embyTokenCache, width: String(size || 600) };
    if (tag) params.tag = String(tag);
    return cfg.serverUrl + '/Items/' + encodeURIComponent(String(itemId)) + '/Images/Primary?' + buildQueryString(params);
  }

  async function embyLogin(cfg) {
    const url = cfg.serverUrl + '/Users/AuthenticateByName';
    const resp = await host.net.request({
      url: url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Emby-Authorization': 'MediaBrowser Client="Sollin", Device="Sollin", DeviceId="sollin-provider-navidrome", Version="1.4.2", Token=""'
      },
      body: { Username: cfg.username, Pw: cfg.password },
      timeoutMs: 12000
    });
    if (!resp || resp.statusCode < 200 || resp.statusCode >= 300) {
      throw new Error('Emby 登录失败 (HTTP ' + (resp && resp.statusCode) + ')');
    }
    const root = parseResponseBody(resp);
    const token = String(root.AccessToken || '');
    const userId = String((root.User && root.User.Id) || (root.SessionInfo && root.SessionInfo.UserId) || (root.SessionInfo && root.SessionInfo.User && root.SessionInfo.User.Id) || '');
    if (!token || !userId) {
      throw new Error('Emby 登录响应缺少 AccessToken 或 UserId');
    }
    const auth = { token: token, userId: userId, base: cfg.serverUrl, at: Date.now() };
    embyTokenCache = token;
    try {
      await host.storage.secretSet(EMBY_AUTH_KEY, JSON.stringify(auth));
    } catch (_) {}
    return auth;
  }

  async function getEmbyAuth(cfg, force) {
    if (!cfg.serverUrl || !cfg.username) return null;
    if (force) embyAuthPromise = null;
    if (!embyAuthPromise) {
      embyAuthPromise = (async function () {
        if (!force) {
          try {
            const raw = await host.storage.secretGet(EMBY_AUTH_KEY);
            if (raw) {
              const cached = JSON.parse(String(raw));
              if (cached && cached.token && cached.userId && cached.base === cfg.serverUrl) {
                embyTokenCache = cached.token;
                return cached;
              }
            }
          } catch (_) {}
        }
        return embyLogin(cfg);
      })().finally(function () { embyAuthPromise = null; });
    }
    return embyAuthPromise;
  }

  async function embyGet(cfg, path, params, retried) {
    const auth = await getEmbyAuth(cfg, false);
    if (!auth) throw new Error('Emby 未登录');
    // Emby 同时支持 api_key 查询参数与 X-Emby-Token 请求头。
    // 两者都带上：部分新版本/安全配置会禁用 query 里的 api_key。
    const query = Object.assign({ api_key: auth.token }, params || {});
    const url = cfg.serverUrl + path + '?' + buildQueryString(query);
    const resp = await host.net.request({
      url: url,
      method: 'GET',
      headers: { Accept: 'application/json', 'X-Emby-Token': auth.token },
      timeoutMs: 15000
    });
    if (resp && resp.statusCode === 401 && !retried) {
      await getEmbyAuth(cfg, true);
      return embyGet(cfg, path, params, true);
    }
    if (!resp || resp.statusCode < 200 || resp.statusCode >= 300) {
      throw new Error('HTTP ' + (resp && resp.statusCode) + ' (' + path + ')');
    }
    return parseResponseBody(resp);
  }

  function embyContainer(song) {
    const s = song || {};
    const sources = s.MediaSources && s.MediaSources[0];
    return String((sources && sources.Container) || s.Container || '').toLowerCase();
  }

  function inferEmbyQuality(container, bitRate) {
    const c = String(container || '').toLowerCase();
    if (c === 'flac' || c === 'alac' || c === 'wav' || c === 'aiff' || c === 'dsf') return 'flac';
    if (Number(bitRate) >= 256000) return '320k';
    if (Number(bitRate) >= 160000) return '192k';
    return '128k';
  }

  function mapEmbyTrack(cfg, s) {
    const item = s || {};
    const id = String(item.Id || '');
    const sources = item.MediaSources && item.MediaSources[0];
    const container = embyContainer(item);
    const bitRate = Number((sources && sources.Bitrate) || item.Bitrate || 0);
    const primaryTag = item.ImageTags && item.ImageTags.Primary ? String(item.ImageTags.Primary) : '';
    const artistName = (item.ArtistItems && item.ArtistItems[0] && item.ArtistItems[0].Name) ||
      (item.Artists && item.Artists[0]) || '未知歌手';
    return {
      id: 'emby:' + id,
      sourceId: 'emby',
      title: String(item.Name || '未知歌曲'),
      artist: String(artistName),
      album: String(item.Album || ''),
      durationMs: Number(item.RunTimeTicks || 0) / 10000,
      coverUrl: embyCoverUrl(cfg, id, primaryTag, 600),
      quality: inferEmbyQuality(container, bitRate),
      isFavorite: Boolean(item.UserData && item.UserData.IsFavorite),
      pluginExtra: {
        embyId: id,
        mediaSourceId: String((sources && sources.Id) || ''),
        container: container,
        suffix: container.toUpperCase(),
        bitRate: bitRate,
        imageTag: primaryTag,
        contentType: embyMime(container)
      }
    };
  }

  function mapEmbyAlbum(cfg, a) {
    const item = a || {};
    const id = String(item.Id || '');
    const tag = item.ImageTags && item.ImageTags.Primary ? String(item.ImageTags.Primary) : '';
    const artistName = item.AlbumArtist || (item.Artists && item.Artists[0]) || '';
    return {
      id: 'embyalbum:' + id,
      sourceId: 'emby',
      name: String(item.Name || '未知专辑'),
      artist: String(artistName),
      coverUrl: embyCoverUrl(cfg, id, tag, 600),
      songCount: Number(item.ChildCount || 0) || null,
      publishTime: item.ProductionYear ? String(item.ProductionYear) : null,
      actionId: 'openAlbum',
      actionPayload: { albumId: id, name: String(item.Name || '') }
    };
  }

  function mapEmbyArtist(cfg, a) {
    const item = a || {};
    const id = String(item.Id || '');
    const tag = item.ImageTags && item.ImageTags.Primary ? String(item.ImageTags.Primary) : '';
    return {
      id: String(id),
      sourceId: 'emby',
      name: String(item.Name || '未知歌手'),
      coverUrl: embyCoverUrl(cfg, id, tag, 600),
      albumCount: Number(item.ChildCount || item.AlbumCount || 0) || null,
      actionId: 'openArtist',
      actionPayload: { artistId: id, name: String(item.Name || '') }
    };
  }

  function makeAuthParams(cfg) {
    const saltBytes = host.utils.crypto.randomBytes(6);
    const salt = host.utils.buffer.bufToString(saltBytes, 'hex');
    const token = host.utils.crypto.md5(cfg.password + salt);
    return {
      u: cfg.username,
      t: token,
      s: salt,
      v: API_VERSION,
      c: CLIENT_NAME,
      f: 'json'
    };
  }

  function buildRestUrl(cfg, endpoint, extraParams) {
    const params = Object.assign(makeAuthParams(cfg), extraParams || {});
    const pairs = [];
    for (const key of Object.keys(params)) {
      const val = params[key];
      if (val === undefined || val === null) continue;
      if (val === '' && key !== 'query') continue;
      pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(val)));
    }
    return cfg.serverUrl + '/rest/' + endpoint + '?' + pairs.join('&');
  }

  function buildCoverArtUrl(cfg, coverArtId, size) {
    if (!cfg.serverUrl || !coverArtId) return null;
    return buildRestUrl(cfg, 'getCoverArt.view', {
      id: String(coverArtId),
      size: String(size || 400)
    });
  }

  async function subsonicGet(cfg, endpoint, params) {
    const url = buildRestUrl(cfg, endpoint, params);
    const resp = await host.net.request({
      url,
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      throw new Error('HTTP ' + resp.statusCode + ' (' + endpoint + ')');
    }
    const root = resp.body && resp.body['subsonic-response'];
    if (!root) {
      throw new Error('无效的 OpenSubsonic 响应 (' + endpoint + ')');
    }
    if (root.status !== 'ok') {
      const errMsg = (root.error && root.error.message) || 'Subsonic API error';
      throw new Error(errMsg);
    }
    return root;
  }

  function inferQuality(song) {
    const suffix = String(song.suffix || '').toLowerCase();
    const bitDepth = Number(song.bitDepth || 0);
    const samplingRate = Number(song.samplingRate || 0);
    const bitRate = Number(song.bitRate || 0);
    if (bitDepth >= 24 || samplingRate >= 88200) return 'flac24bit';
    if (suffix === 'flac' || suffix === 'alac' || suffix === 'wav' || suffix === 'aiff' || suffix === 'dsf') {
      return 'flac';
    }
    if (bitRate >= 256) return '320k';
    return '128k';
  }

  function mapSong(cfg, s) {
    const subsonicId = String(s.id || '');
    const suffix = String(s.suffix || 'flac').toUpperCase();
    return {
      id: 'navidrome:' + subsonicId,
      sourceId: 'navidrome',
      title: String(s.title || '未知歌曲'),
      artist: String(s.artist || '未知歌手'),
      album: String(s.album || ''),
      durationMs: Number(s.duration || 0) * 1000,
      coverUrl: buildCoverArtUrl(cfg, s.coverArt || s.albumId || subsonicId, 600),
      quality: inferQuality(s),
      isFavorite: Boolean(s.starred),
      pluginExtra: {
        subsonicId: subsonicId,
        albumId: s.albumId ? String(s.albumId) : '',
        artistId: s.artistId ? String(s.artistId) : '',
        coverArt: s.coverArt ? String(s.coverArt) : '',
        suffix: suffix,
        bitRate: Number(s.bitRate || 0),
        sampleRate: Number(s.samplingRate || 0),
        bitDepth: Number(s.bitDepth || 0),
        contentType: s.contentType || null
      }
    };
  }

  function formatLrcTimestamp(ms) {
    const clamped = Math.max(0, Math.floor(Number(ms || 0)));
    const mins = Math.floor(clamped / 60000);
    const secs = Math.floor((clamped % 60000) / 1000);
    const cs = Math.floor((clamped % 1000) / 10);
    return '[' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0') + '.' + String(cs).padStart(2, '0') + ']';
  }

  function buildUnconfiguredPage() {
    return {
      title: 'Navidrome / Emby / OpenSubsonic',
      blocks: [
        {
          id: 'navi_setup',
          type: 'grouped_cards',
          title: '连接你的私有曲库',
          items: [
            {
              id: 'setup_navi',
              title: '配置 Navidrome 或 Emby 服务器与账号',
              subtitle: 'Navidrome 使用 md5(password+salt) 令牌；Emby 使用账户密码登录换取令牌',
              actionId: 'openSettings',
              payload: {}
            }
          ]
        }
      ]
    };
  }

  function buildNavChips(activeTab) {
    return {
      id: 'navi_nav_chips',
      type: 'chips_bar',
      chips: [
        { id: 'songs', label: '全部歌曲', selected: activeTab === 'songs', actionId: 'switchTab', payload: { tab: 'songs' } },
        { id: 'newest', label: '最新专辑', selected: activeTab === 'newest', actionId: 'switchTab', payload: { tab: 'newest' } },
        { id: 'frequent', label: '常听专辑', selected: activeTab === 'frequent', actionId: 'switchTab', payload: { tab: 'frequent' } },
        { id: 'starred', label: '红心收藏', selected: activeTab === 'starred', actionId: 'switchTab', payload: { tab: 'starred' } },
        { id: 'playlists', label: '歌单', selected: activeTab === 'playlists', actionId: 'switchTab', payload: { tab: 'playlists' } }
      ]
    };
  }

  async function fetchSongsPage(cfg, page, pageSize) {
    const safePage = Math.max(1, Number(page || 1));
    const limit = Math.max(1, Number(pageSize || SONGS_PAGE_SIZE));
    const offset = (safePage - 1) * limit;

    // 1. Standard OpenSubsonic / Navidrome empty-query paginated song listing
    try {
      const data = await subsonicGet(cfg, 'search3.view', {
        query: '',
        songCount: String(limit),
        songOffset: String(offset),
        albumCount: '0',
        artistCount: '0'
      });
      const songs = asList(data.searchResult3 && data.searchResult3.song);
      if (songs.length > 0 || safePage > 1) {
        return {
          tracks: songs.map(s => mapSong(cfg, s)),
          hasMore: songs.length >= limit,
          page: safePage
        };
      }
    } catch (_) {}

    // 2. Quoted empty-query fallback (`query=""`) for older Subsonic implementations
    if (safePage === 1) {
      try {
        const data = await subsonicGet(cfg, 'search3.view', {
          query: '""',
          songCount: String(limit),
          songOffset: '0',
          albumCount: '0',
          artistCount: '0'
        });
        const songs = asList(data.searchResult3 && data.searchResult3.song);
        if (songs.length > 0) {
          return {
            tracks: songs.map(s => mapSong(cfg, s)),
            hasMore: songs.length >= limit,
            page: 1
          };
        }
      } catch (_) {}

      // 3. Universal Subsonic fallback: `getRandomSongs.view`
      try {
        const data = await subsonicGet(cfg, 'getRandomSongs.view', {
          size: String(limit)
        });
        const songs = asList(data.randomSongs && data.randomSongs.song);
        if (songs.length > 0) {
          return {
            tracks: songs.map(s => mapSong(cfg, s)),
            hasMore: false,
            page: 1
          };
        }
      } catch (_) {}

      // 4. Last-resort fallback: collect tracks from newest albums
      try {
        const albRes = await subsonicGet(cfg, 'getAlbumList2.view', {
          type: 'newest',
          size: '16'
        });
        const albums = asList(albRes.albumList2 && albRes.albumList2.album);
        const collected = [];
        const seen = {};
        for (const a of albums) {
          if (collected.length >= limit) break;
          try {
            const detail = await subsonicGet(cfg, 'getAlbum.view', { id: String(a.id) });
            for (const s of asList(detail.album && detail.album.song)) {
              const t = mapSong(cfg, s);
              if (!seen[t.id]) {
                seen[t.id] = true;
                collected.push(t);
              }
            }
          } catch (_) {}
        }
        return { tracks: collected, hasMore: false, page: 1 };
      } catch (_) {}
    }

    return { tracks: [], hasMore: false, page: safePage };
  }

  async function buildSongsPage(cfg, page) {
    const safePage = Math.max(1, Number(page || 1));
    const res = await fetchSongsPage(cfg, safePage, SONGS_PAGE_SIZE);
    const tracks = res.tracks || [];
    songsPageCache[safePage] = tracks;

    const headerActions = [];
    if (tracks.length > 0) {
      headerActions.push({
        id: 'playAllSongs',
        label: '播放全部',
        iconName: 'play',
        isPrimary: true,
        payload: { page: safePage, index: 0 }
      });
    }
    headerActions.push({
      id: 'syncLibrary',
      label: '同步曲库',
      iconName: 'refresh',
      isPrimary: false,
      payload: {}
    });

    const blocks = [
      buildNavChips('songs'),
      {
        id: 'navi_all_songs',
        type: 'media_list',
        title: safePage > 1
          ? '歌曲列表（第 ' + safePage + ' 页 · ' + tracks.length + ' 首）'
          : '歌曲列表（' + tracks.length + ' 首）',
        subtitle: tracks.length === 0 ? '暂未获取到歌曲，请确认 Navidrome 已完成曲库扫描' : undefined,
        items: tracks.map((t, i) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl,
          actionId: 'playAllSongs',
          payload: { page: safePage, index: i },
          presentation: {
            badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'FLAC' }]
          }
        }))
      }
    ];

    if (safePage > 1 || res.hasMore) {
      const pagerChips = [];
      if (safePage > 1) {
        pagerChips.push({
          id: 'prev_songs_page',
          label: '← 上一页',
          selected: false,
          actionId: 'loadSongsPage',
          payload: { page: safePage - 1 }
        });
      }
      pagerChips.push({
        id: 'cur_songs_page',
        label: '第 ' + safePage + ' 页',
        selected: true,
        actionId: 'loadSongsPage',
        payload: { page: safePage }
      });
      if (res.hasMore) {
        pagerChips.push({
          id: 'next_songs_page',
          label: '下一页 →',
          selected: false,
          actionId: 'loadSongsPage',
          payload: { page: safePage + 1 }
        });
      }
      blocks.push({
        id: 'navi_songs_pager',
        type: 'chips_bar',
        chips: pagerChips
      });
    }

    return {
      title: 'Navidrome · 全部歌曲',
      subtitle: tracks.length > 0 ? '第 ' + safePage + ' 页 · ' + tracks.length + ' 首曲目' : undefined,
      headerActions: headerActions,
      blocks: blocks
    };
  }

  async function buildAlbumWallPage(cfg, listType) {
    const data = await subsonicGet(cfg, 'getAlbumList2.view', {
      type: listType || 'newest',
      size: '24'
    });
    const albums = asList(data.albumList2 && data.albumList2.album);
    return {
      title: 'Navidrome · ' + (listType === 'frequent' ? '常听专辑' : '最新专辑'),
      headerActions: [
        { id: 'syncLibrary', label: '同步曲库', iconName: 'refresh', isPrimary: false, payload: {} }
      ],
      blocks: [
        buildNavChips(listType || 'newest'),
        {
          id: 'navi_album_wall',
          type: 'dial_grid',
          columns: 3,
          title: '专辑墙（' + albums.length + '）',
          items: albums.map(a => ({
            id: 'album:' + String(a.id),
            title: String(a.name || a.title || '未知专辑'),
            subtitle: String(a.artist || ''),
            coverUrl: buildCoverArtUrl(cfg, a.coverArt || a.id, 600),
            actionId: 'openAlbum',
            payload: { albumId: String(a.id), name: String(a.name || '') },
            presentation: { coverShape: 'square' }
          }))
        }
      ]
    };
  }

  async function buildStarredPage(cfg) {
    const data = await subsonicGet(cfg, 'getStarred2.view', {});
    const songs = asList(data.starred2 && data.starred2.song);
    const tracks = songs.map(s => mapSong(cfg, s));
    starredTrackCache = tracks;
    const headerActions = [];
    if (tracks.length > 0) {
      headerActions.push({
        id: 'playStarred',
        label: '播放全部',
        iconName: 'play',
        isPrimary: true,
        payload: { index: 0 }
      });
    }
    headerActions.push({
      id: 'syncLibrary',
      label: '同步曲库',
      iconName: 'refresh',
      isPrimary: false,
      payload: {}
    });
    return {
      title: 'Navidrome · 红心收藏',
      headerActions: headerActions,
      blocks: [
        buildNavChips('starred'),
        {
          id: 'navi_starred_songs',
          type: 'media_list',
          title: '已收藏歌曲（' + tracks.length + '）',
          items: tracks.map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
            coverUrl: t.coverUrl,
            actionId: 'playStarred',
            payload: { index: i },
            presentation: {
              badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'FLAC' }]
            }
          }))
        }
      ]
    };
  }

  async function buildPlaylistsPage(cfg) {
    const data = await subsonicGet(cfg, 'getPlaylists.view', {});
    const lists = asList(data.playlists && data.playlists.playlist);
    return {
      title: 'Navidrome · 歌单',
      headerActions: [
        { id: 'syncLibrary', label: '同步曲库', iconName: 'refresh', isPrimary: false, payload: {} }
      ],
      blocks: [
        buildNavChips('playlists'),
        {
          id: 'navi_playlists',
          type: 'grouped_cards',
          title: '服务器歌单（' + lists.length + '）',
          items: lists.map(pl => ({
            id: 'pl:' + String(pl.id),
            title: String(pl.name || '未命名歌单'),
            subtitle: String(pl.songCount || 0) + ' 首曲目',
            coverUrl: buildCoverArtUrl(cfg, pl.coverArt || pl.id, 600),
            actionId: 'openPlaylist',
            payload: { playlistId: String(pl.id), name: String(pl.name || '') }
          }))
        }
      ]
    };
  }

  async function buildAlbumDetailPage(cfg, albumId) {
    const data = await subsonicGet(cfg, 'getAlbum.view', { id: albumId });
    const alb = data.album || {};
    const songs = asList(alb.song);
    const tracks = songs.map(s => mapSong(cfg, s));
    albumTrackCache[albumId] = tracks;
    return {
      title: String(alb.name || '专辑详情'),
      blocks: [
        {
          id: 'navi_album_back',
          type: 'chips_bar',
          chips: [
            { id: 'back', label: '← 返回专辑墙', selected: false, actionId: 'switchTab', payload: { tab: 'newest' } },
            { id: 'play_all', label: '播放整张专辑', selected: true, actionId: 'playAlbumTrack', payload: { albumId: albumId, index: 0 } }
          ]
        },
        {
          id: 'navi_album_tracks',
          type: 'ranked_list',
          title: String(alb.artist || '') + ' · ' + tracks.length + ' 首',
          items: tracks.map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist,
            coverUrl: t.coverUrl,
            actionId: 'playAlbumTrack',
            payload: { albumId: albumId, index: i },
            presentation: {
              rank: i + 1,
              badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'FLAC' }]
            }
          }))
        }
      ]
    };
  }

  async function buildPlaylistDetailPage(cfg, playlistId) {
    const data = await subsonicGet(cfg, 'getPlaylist.view', { id: playlistId });
    const pl = data.playlist || {};
    const songs = asList(pl.entry);
    const tracks = songs.map(s => mapSong(cfg, s));
    playlistTrackCache[playlistId] = tracks;
    return {
      title: String(pl.name || '歌单详情'),
      blocks: [
        {
          id: 'navi_pl_back',
          type: 'chips_bar',
          chips: [
            { id: 'back', label: '← 返回歌单', selected: false, actionId: 'switchTab', payload: { tab: 'playlists' } },
            { id: 'play_all', label: '播放全部', selected: true, actionId: 'playPlaylistTrack', payload: { playlistId: playlistId, index: 0 } }
          ]
        },
        {
          id: 'navi_pl_tracks',
          type: 'media_list',
          title: tracks.length + ' 首曲目',
          items: tracks.map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
            coverUrl: t.coverUrl,
            actionId: 'playPlaylistTrack',
            payload: { playlistId: playlistId, index: i },
            presentation: {
              badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'FLAC' }]
            }
          }))
        }
      ]
    };
  }

  async function embyFetchSongsPage(cfg, page, pageSize) {
    const auth = await getEmbyAuth(cfg);
    const safePage = Math.max(1, Number(page || 1));
    const limit = Math.max(1, Number(pageSize || SONGS_PAGE_SIZE));
    const offset = (safePage - 1) * limit;
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      IncludeItemTypes: 'Audio',
      Recursive: 'true',
      StartIndex: String(offset),
      Limit: String(limit),
      SortBy: 'DateCreated',
      SortOrder: 'Descending',
      Fields: 'MediaSources,UserData,ImageTags,ProductionYear'
    });
    const songs = asList(data.Items);
    return {
      tracks: songs.map(function (s) { return mapEmbyTrack(cfg, s); }),
      hasMore: songs.length >= limit,
      page: safePage
    };
  }

  async function embyBuildSongsPage(cfg, page) {
    const safePage = Math.max(1, Number(page || 1));
    const res = await embyFetchSongsPage(cfg, safePage, SONGS_PAGE_SIZE);
    const tracks = res.tracks || [];
    songsPageCache[safePage] = tracks;
    const headerActions = [];
    if (tracks.length > 0) {
      headerActions.push({
        id: 'playAllSongs', label: '播放全部', iconName: 'play', isPrimary: true,
        payload: { page: safePage, index: 0 }
      });
    }
    headerActions.push({ id: 'syncLibrary', label: '同步曲库', iconName: 'refresh', isPrimary: false, payload: {} });
    const blocks = [
      buildNavChips('songs'),
      {
        id: 'navi_all_songs',
        type: 'media_list',
        title: safePage > 1 ? '歌曲列表（第 ' + safePage + ' 页 · ' + tracks.length + ' 首）' : '歌曲列表（' + tracks.length + ' 首）',
        subtitle: tracks.length === 0 ? '暂未获取到歌曲，请确认 Emby 已完成音乐库扫描' : undefined,
        items: tracks.map(function (t, i) {
          return {
            id: t.id, title: t.title, subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
            coverUrl: t.coverUrl, actionId: 'playAllSongs', payload: { page: safePage, index: i },
            presentation: { badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'AUDIO' }] }
          };
        })
      }
    ];
    if (safePage > 1 || res.hasMore) {
      const pagerChips = [];
      if (safePage > 1) {
        pagerChips.push({ id: 'prev_songs_page', label: '← 上一页', selected: false, actionId: 'loadSongsPage', payload: { page: safePage - 1 } });
      }
      pagerChips.push({ id: 'cur_songs_page', label: '第 ' + safePage + ' 页', selected: true, actionId: 'loadSongsPage', payload: { page: safePage } });
      if (res.hasMore) {
        pagerChips.push({ id: 'next_songs_page', label: '下一页 →', selected: false, actionId: 'loadSongsPage', payload: { page: safePage + 1 } });
      }
      blocks.push({ id: 'navi_songs_pager', type: 'chips_bar', chips: pagerChips });
    }
    return {
      title: 'Emby · 全部歌曲',
      subtitle: tracks.length > 0 ? '第 ' + safePage + ' 页 · ' + tracks.length + ' 首曲目' : undefined,
      headerActions: headerActions,
      blocks: blocks
    };
  }

  async function embyBuildAlbumWallPage(cfg, listType) {
    const auth = await getEmbyAuth(cfg);
    const type = listType || 'newest';
    const sortBy = type === 'frequent' ? 'PlayCount' : 'DateCreated';
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      IncludeItemTypes: 'MusicAlbum',
      Recursive: 'true',
      StartIndex: '0',
      Limit: '24',
      SortBy: sortBy,
      SortOrder: 'Descending',
      Fields: 'UserData,ImageTags,ChildCount,ProductionYear'
    });
    const albums = asList(data.Items);
    return {
      title: 'Emby · ' + (type === 'frequent' ? '常听专辑' : '最新专辑'),
      headerActions: [{ id: 'syncLibrary', label: '同步曲库', iconName: 'refresh', isPrimary: false, payload: {} }],
      blocks: [
        buildNavChips(type),
        {
          id: 'navi_album_wall', type: 'dial_grid', columns: 3,
          title: '专辑墙（' + albums.length + '）',
          items: albums.map(function (a) {
            return {
              id: 'album:' + String(a.Id || ''),
              title: String(a.Name || '未知专辑'),
              subtitle: String(a.AlbumArtist || (a.Artists && a.Artists[0]) || ''),
              coverUrl: embyCoverUrl(cfg, a.Id, a.ImageTags && a.ImageTags.Primary, 600),
              actionId: 'openAlbum',
              payload: { albumId: String(a.Id || ''), name: String(a.Name || '') },
              presentation: { coverShape: 'square' }
            };
          })
        }
      ]
    };
  }

  async function embyBuildStarredPage(cfg) {
    const auth = await getEmbyAuth(cfg);
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      Filters: 'IsFavorite',
      IncludeItemTypes: 'Audio',
      Recursive: 'true',
      StartIndex: '0',
      Limit: '500',
      Fields: 'MediaSources,UserData,ImageTags,ProductionYear'
    });
    const tracks = asList(data.Items).map(function (s) { return mapEmbyTrack(cfg, s); });
    starredTrackCache = tracks;
    const headerActions = [];
    if (tracks.length > 0) {
      headerActions.push({ id: 'playStarred', label: '播放全部', iconName: 'play', isPrimary: true, payload: { index: 0 } });
    }
    headerActions.push({ id: 'syncLibrary', label: '同步曲库', iconName: 'refresh', isPrimary: false, payload: {} });
    return {
      title: 'Emby · 红心收藏',
      headerActions: headerActions,
      blocks: [
        buildNavChips('starred'),
        {
          id: 'navi_starred_songs', type: 'media_list', title: '已收藏歌曲（' + tracks.length + '）',
          items: tracks.map(function (t, i) {
            return {
              id: t.id, title: t.title, subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl, actionId: 'playStarred', payload: { index: i },
              presentation: { badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'AUDIO' }] }
            };
          })
        }
      ]
    };
  }

  async function embyBuildPlaylistsPage(cfg) {
    const auth = await getEmbyAuth(cfg);
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      IncludeItemTypes: 'Playlist',
      Recursive: 'true',
      StartIndex: '0',
      Limit: '100',
      Fields: 'UserData,ImageTags,ChildCount'
    });
    const lists = asList(data.Items);
    return {
      title: 'Emby · 歌单',
      headerActions: [{ id: 'syncLibrary', label: '同步曲库', iconName: 'refresh', isPrimary: false, payload: {} }],
      blocks: [
        buildNavChips('playlists'),
        {
          id: 'navi_playlists', type: 'grouped_cards', title: '服务器歌单（' + lists.length + '）',
          items: lists.map(function (pl) {
            return {
              id: 'pl:' + String(pl.Id || ''),
              title: String(pl.Name || '未命名歌单'),
              subtitle: String(pl.ChildCount || 0) + ' 首曲目',
              coverUrl: embyCoverUrl(cfg, pl.Id, pl.ImageTags && pl.ImageTags.Primary, 600),
              actionId: 'openPlaylist',
              payload: { playlistId: String(pl.Id || ''), name: String(pl.Name || '') }
            };
          })
        }
      ]
    };
  }

  async function embyFetchChildren(cfg, parentId) {
    const auth = await getEmbyAuth(cfg);
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      ParentId: String(parentId),
      IncludeItemTypes: 'Audio',
      Recursive: 'true',
      StartIndex: '0',
      Limit: '500',
      Fields: 'MediaSources,UserData,ImageTags,ProductionYear'
    });
    return asList(data.Items).map(function (s) { return mapEmbyTrack(cfg, s); });
  }

  async function embyBuildAlbumDetailPage(cfg, albumId, albumName) {
    const tracks = await embyFetchChildren(cfg, albumId);
    albumTrackCache[String(albumId)] = tracks;
    return {
      title: String(albumName || '专辑详情'),
      blocks: [
        {
          id: 'navi_album_back', type: 'chips_bar',
          chips: [
            { id: 'back', label: '← 返回专辑墙', selected: false, actionId: 'switchTab', payload: { tab: 'newest' } },
            { id: 'play_all', label: '播放整张专辑', selected: true, actionId: 'playAlbumTrack', payload: { albumId: String(albumId), index: 0 } }
          ]
        },
        {
          id: 'navi_album_tracks', type: 'ranked_list',
          title: tracks.length + ' 首',
          items: tracks.map(function (t, i) {
            return {
              id: t.id, title: t.title, subtitle: t.artist, coverUrl: t.coverUrl,
              actionId: 'playAlbumTrack', payload: { albumId: String(albumId), index: i },
              presentation: { rank: i + 1, badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'AUDIO' }] }
            };
          })
        }
      ]
    };
  }

  async function embyBuildPlaylistDetailPage(cfg, playlistId, playlistName) {
    const tracks = await embyFetchChildren(cfg, playlistId);
    playlistTrackCache[String(playlistId)] = tracks;
    return {
      title: String(playlistName || '歌单详情'),
      blocks: [
        {
          id: 'navi_pl_back', type: 'chips_bar',
          chips: [
            { id: 'back', label: '← 返回歌单', selected: false, actionId: 'switchTab', payload: { tab: 'playlists' } },
            { id: 'play_all', label: '播放全部', selected: true, actionId: 'playPlaylistTrack', payload: { playlistId: String(playlistId), index: 0 } }
          ]
        },
        {
          id: 'navi_pl_tracks', type: 'media_list', title: tracks.length + ' 首曲目',
          items: tracks.map(function (t, i) {
            return {
              id: t.id, title: t.title, subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl, actionId: 'playPlaylistTrack', payload: { playlistId: String(playlistId), index: i },
              presentation: { badges: [{ text: (t.pluginExtra && t.pluginExtra.suffix) || 'AUDIO' }] }
            };
          })
        }
      ]
    };
  }

  async function embyBuildArtistPage(cfg, artistId, artistName) {
    const auth = await getEmbyAuth(cfg);
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      AlbumArtistIds: String(artistId),
      IncludeItemTypes: 'MusicAlbum',
      Recursive: 'true',
      StartIndex: '0',
      Limit: '100',
      Fields: 'ImageTags,ChildCount,ProductionYear'
    });
    const albums = asList(data.Items);
    return {
      id: 'navi_artist_' + String(artistId),
      title: String(artistName || '歌手'),
      subtitle: '共 ' + albums.length + ' 张专辑',
      blocks: [
        albums.length
          ? {
              id: 'navi_artist_albums_' + String(artistId), type: 'dial_grid', title: '专辑列表', columns: 2,
              items: albums.map(function (a) {
                return {
                  id: String(a.Id || ''),
                  title: String(a.Name || '专辑'),
                  subtitle: (a.ProductionYear ? String(a.ProductionYear) + ' · ' : '') + String(a.ChildCount || 0) + ' 首',
                  coverUrl: embyCoverUrl(cfg, a.Id, a.ImageTags && a.ImageTags.Primary, 600),
                  actionId: 'openAlbum', payload: { albumId: String(a.Id || '') },
                  presentation: { coverShape: 'square' }
                };
              })
            }
          : { id: 'navi_artist_empty', type: 'empty_state', title: '暂无专辑', subtitle: '该歌手下没有曲目' }
      ]
    };
  }

  async function embyGetHomeSections(cfg) {
    try {
      const auth = await getEmbyAuth(cfg);
      const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
        IncludeItemTypes: 'MusicAlbum',
        Recursive: 'true',
        StartIndex: '0',
        Limit: '12',
        SortBy: 'DateCreated',
        SortOrder: 'Descending',
        Fields: 'UserData,ImageTags,ChildCount,ProductionYear'
      });
      const albums = asList(data.Items);
      if (!albums.length) return [];
      return [{
        id: 'navidrome_albums',
        type: 'horizontal_shelf',
        title: 'Emby · 最近专辑',
        items: albums.map(function (a) {
          return {
            id: 'album:' + String(a.Id || ''),
            title: String(a.Name || ''),
            subtitle: String(a.AlbumArtist || (a.Artists && a.Artists[0]) || ''),
            coverUrl: embyCoverUrl(cfg, a.Id, a.ImageTags && a.ImageTags.Primary, 600),
            actionId: 'playAlbumDirect',
            payload: { albumId: String(a.Id || '') },
            presentation: { coverShape: 'square' }
          };
        })
      }];
    } catch (_) {
      return [];
    }
  }

  async function embySearch(cfg, arg) {
    const q = String((arg && arg.query) || '').trim();
    const searchType = String((arg && arg.type) || 'song').toLowerCase();
    const empty = { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
    if (!q) return empty;
    const auth = await getEmbyAuth(cfg);
    const page = Math.max(1, Number((arg && arg.page) || 1));
    const limit = Math.max(1, Number((arg && arg.limit) || 30));
    let types = 'Audio';
    if (searchType === 'artist' || searchType === 'singer') types = 'MusicArtist';
    else if (searchType === 'album') types = 'MusicAlbum';
    else if (searchType === 'playlist' || searchType === 'songlist' || searchType === 'mv' || searchType === 'video') return empty;
    const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
      SearchTerm: q,
      IncludeItemTypes: types,
      Recursive: 'true',
      StartIndex: String((page - 1) * limit),
      Limit: String(limit),
      Fields: 'MediaSources,UserData,ImageTags,ProductionYear,ChildCount'
    });
    const items = asList(data.Items);
    if (types === 'MusicArtist') {
      return { artists: items.map(function (a) { return mapEmbyArtist(cfg, a); }), hasMore: items.length >= limit };
    }
    if (types === 'MusicAlbum') {
      return { albums: items.map(function (a) { return mapEmbyAlbum(cfg, a); }), hasMore: items.length >= limit };
    }
    return { tracks: items.map(function (s) { return mapEmbyTrack(cfg, s); }), hasMore: items.length >= limit };
  }

  async function embyGetLibraryPage(cfg, path) {
    const p = String(path || '/');
    if (p === '/albums' || p === '/newest') return embyBuildAlbumWallPage(cfg, 'newest');
    if (p === '/frequent') return embyBuildAlbumWallPage(cfg, 'frequent');
    if (p === '/starred') return embyBuildStarredPage(cfg);
    if (p === '/playlists') return embyBuildPlaylistsPage(cfg);
    return embyBuildSongsPage(cfg, 1);
  }

  function embyResolveStream(cfg, track, arg) {
    const extra = (track && track.pluginExtra) || {};
    const embyId = String(extra.embyId || String((track && track.id) || '').replace(/^emby:/, ''));
    if (!embyId || !embyTokenCache) return null;
    const container = String(extra.container || '').toLowerCase();
    const params = { api_key: embyTokenCache, Static: 'true' };
    if (container) params.Container = container;
    if (extra.mediaSourceId) params.MediaSourceId = String(extra.mediaSourceId);
    let quality = (track && track.quality) || 'flac';
    const requested = String((arg && arg.quality) || '');
    const wantTranscode = Boolean(cfg.transcodeFormat && cfg.transcodeFormat !== 'raw') || requested === '128k';
    let mime = embyMime(container);
    if (wantTranscode) {
      delete params.Static;
      delete params.Container;
      const codec = (cfg.transcodeFormat === 'mp3' || requested === '128k') ? 'mp3' : 'aac';
      params.AudioCodec = codec;
      const kbps = Number(cfg.maxBitRate || 0) || (requested === '128k' ? 128 : 0);
      if (kbps) params.AudioBitRate = String(kbps * 1000);
      quality = codec;
      mime = codec === 'mp3' ? 'audio/mpeg' : 'audio/aac';
    }
    const url = cfg.serverUrl + '/Audio/' + encodeURIComponent(embyId) + '/stream?' + buildQueryString(params);
    return { url: url, quality: quality, mimeType: mime };
  }

  async function embyInvokeAction(cfg, actionId, payload) {
    if (actionId === 'switchTab') {
      const tab = payload.tab || 'songs';
      if (tab === 'songs') return { page: await embyBuildSongsPage(cfg, Number(payload.page || 1)) };
      if (tab === 'starred') return { page: await embyBuildStarredPage(cfg) };
      if (tab === 'playlists') return { page: await embyBuildPlaylistsPage(cfg) };
      return { page: await embyBuildAlbumWallPage(cfg, tab) };
    }
    if (actionId === 'loadSongsPage') {
      return { page: await embyBuildSongsPage(cfg, Number(payload.page || 1)) };
    }
    if (actionId === 'playAllSongs') {
      const page = Math.max(1, Number(payload.page || 1));
      let tracks = songsPageCache[page];
      if (!tracks || !tracks.length) {
        const res = await embyFetchSongsPage(cfg, page, SONGS_PAGE_SIZE);
        tracks = res.tracks || [];
        songsPageCache[page] = tracks;
      }
      return { playTracks: tracks, startIndex: Number(payload.index || 0) };
    }
    if (actionId === 'openArtist') {
      const artistId = String(payload.artistId || '');
      if (!artistId) return {};
      return { page: await embyBuildArtistPage(cfg, artistId, payload.name) };
    }
    if (actionId === 'openAlbum') {
      return { page: await embyBuildAlbumDetailPage(cfg, String(payload.albumId || ''), payload.name) };
    }
    if (actionId === 'playAlbumDirect' || actionId === 'playAlbumTrack') {
      const albId = String(payload.albumId || '');
      let tracks = albumTrackCache[albId];
      if (!tracks) {
        tracks = await embyFetchChildren(cfg, albId);
        albumTrackCache[albId] = tracks;
      }
      return { playTracks: tracks, startIndex: Number(payload.index || 0) };
    }
    if (actionId === 'openPlaylist') {
      return { page: await embyBuildPlaylistDetailPage(cfg, String(payload.playlistId || ''), payload.name) };
    }
    if (actionId === 'playPlaylistTrack') {
      const plId = String(payload.playlistId || '');
      let tracks = playlistTrackCache[plId];
      if (!tracks) {
        tracks = await embyFetchChildren(cfg, plId);
        playlistTrackCache[plId] = tracks;
      }
      return { playTracks: tracks, startIndex: Number(payload.index || 0) };
    }
    if (actionId === 'playStarred') {
      if (!starredTrackCache.length) await embyBuildStarredPage(cfg);
      return { playTracks: starredTrackCache, startIndex: Number(payload.index || 0) };
    }
    if (actionId === 'syncLibrary') {
      const dedup = {};
      const starred = await embyFetchSongsPage(cfg, 1, 200);
      for (const t of (starred.tracks || [])) {
        const prev = dedup[t.id];
        if (prev && prev.isFavorite && !t.isFavorite) t.isFavorite = true;
        dedup[t.id] = t;
      }
      const all = Object.values(dedup);
      const count = await host.library.upsertTracks(all);
      return { toast: '已将 ' + count + ' 首 Emby 曲目同步至统一曲库' };
    }
    return {};
  }

  globalThis.sollinPlugin = {
    async onActivate() {
      host.log('info', 'Navidrome / Emby / OpenSubsonic plugin v' + PLUGIN_VERSION + ' activated');
    },

    async testConnection() {
      const cfg = await loadConfig();
      if (!cfg.serverUrl || !cfg.username) {
        return { message: '请先填写服务器地址与用户名' };
      }
      if (isEmby(cfg)) {
        const auth = await getEmbyAuth(cfg, false);
        const info = await embyGet(cfg, '/System/Info', {});
        // 主动探测音乐库：/System/Info 是公开接口，即使令牌无效也会返回 200，
        // 因此必须真正查一次 /Users/{uid}/Items 才能确认曲库链路可用。
        // 同时列出媒体库文件夹，用于判断服务器到底有没有音乐库
        //（影视资源站可能只有 movies/tvshows，导致音乐查询恒为空）。
        let probe;
        try {
          const data = await embyGet(cfg, '/Users/' + encodeURIComponent(auth.userId) + '/Items', {
            IncludeItemTypes: 'Audio', Recursive: 'true', StartIndex: '0', Limit: '1'
          });
          const n = Number(data && data.TotalRecordCount);
          probe = Number.isFinite(n)
            ? '音源探测：' + n + ' 首曲目'
            : '音源探测：返回异常（无 TotalRecordCount），请检查账号权限';
        } catch (e) {
          probe = '音源探测失败：' + ((e && e.message) ? e.message : String(e));
        }
        let folders = '';
        try {
          const fd = await embyGet(cfg, '/Library/MediaFolders', {});
          const names = asList(fd && fd.Items).map(function (f) {
            const t = String(f.CollectionType || 'mixed');
            return String(f.Name || '?') + '[' + t + ']';
          });
          folders = names.length ? '媒体库：' + names.join('、') : '媒体库：无或不可见';
        } catch (e) {
          folders = '媒体库：读取失败(' + ((e && e.message) ? e.message : '?') + ')';
        }
        return {
          message: 'Emby ' + String(info.Version || '') + ' · ' + probe + ' · ' + folders
        };
      }
      const root = await subsonicGet(cfg, 'ping.view', {});
      const srvType = root.type || 'Subsonic';
      const srvVer = root.serverVersion || root.version || API_VERSION;
      const osTag = root.openSubsonic ? 'OpenSubsonic' : 'Subsonic';
      return {
        message: '连接成功：' + srvType + ' ' + srvVer + ' (' + osTag + ')'
      };
    },

    async getLibraryPage(arg) {
      const cfg = await loadConfig();
      if (!cfg.serverUrl || !cfg.username) return buildUnconfiguredPage();
      const p = String((arg && arg.path) || '/');
      if (isEmby(cfg)) {
        try {
          return await embyGetLibraryPage(cfg, p);
        } catch (e) {
          const msg = (e && e.message) ? String(e.message) : String(e);
          try { host.log('error', 'Emby 曲库加载失败: ' + msg); } catch (_) {}
          return {
            title: 'Emby · 曲库加载失败',
            subtitle: '请将下面的错误信息反馈给插件作者',
            blocks: [
              buildNavChips('songs'),
              { id: 'emby_error', type: 'empty_state', title: '加载失败', subtitle: msg },
              {
                id: 'emby_error_retry', type: 'grouped_cards', title: '排查建议',
                items: [
                  { id: 'emby_hint1', title: '确认 Emby 已扫描音乐', subtitle: '网页版能看到歌曲，插件才能读取' },
                  { id: 'emby_hint2', title: '服务器地址不要带 /emby 或末尾斜杠', subtitle: '填 http://IP:8096 即可' },
                  { id: 'emby_hint3', title: '账户需有音乐库访问权限', subtitle: '管理员账号最容易排查' }
                ]
              }
            ]
          };
        }
      }
      if (p === '/albums' || p === '/newest') return buildAlbumWallPage(cfg, 'newest');
      if (p === '/frequent') return buildAlbumWallPage(cfg, 'frequent');
      if (p === '/starred') return buildStarredPage(cfg);
      if (p === '/playlists') return buildPlaylistsPage(cfg);
      return buildSongsPage(cfg, 1);
    },

    async getHomeSections() {
      const cfg = await loadConfig();
      if (!cfg.serverUrl || !cfg.username) return [];
      if (isEmby(cfg)) return embyGetHomeSections(cfg);
      try {
        const data = await subsonicGet(cfg, 'getAlbumList2.view', { type: 'recent', size: '12' });
        const albums = asList(data.albumList2 && data.albumList2.album);
        if (!albums.length) return [];
        return [
          {
            id: 'navidrome_albums',
            type: 'horizontal_shelf',
            title: 'Navidrome · 最近专辑',
            items: albums.map(a => ({
              id: 'album:' + String(a.id),
              title: String(a.name || a.title || ''),
              subtitle: String(a.artist || ''),
              coverUrl: buildCoverArtUrl(cfg, a.coverArt || a.id, 600),
              actionId: 'playAlbumDirect',
              payload: { albumId: String(a.id) },
              presentation: { coverShape: 'square' }
            }))
          }
        ];
      } catch (_) {
        return [];
      }
    },

    async search(arg) {
      const cfg = await loadConfig();
      const q = String((arg && arg.query) || '').trim();
      const searchType = String((arg && arg.type) || 'song').toLowerCase();
      if (!cfg.serverUrl || !cfg.username || !q) {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }
      if (isEmby(cfg)) return embySearch(cfg, arg);
      const page = Math.max(1, Number((arg && arg.page) || 1));
      const limit = Math.max(1, Number((arg && arg.limit) || 30));
      if (searchType === 'artist' || searchType === 'singer') {
        const data = await subsonicGet(cfg, 'search3.view', {
          query: q,
          songCount: '0',
          albumCount: '0',
          artistCount: String(limit),
          artistOffset: String((page - 1) * limit)
        });
        const list = asList(data.searchResult3 && data.searchResult3.artist);
        return {
          artists: list.map(a => ({
            id: String(a.id || ''),
            sourceId: 'navidrome',
            name: String(a.name || '未知歌手'),
            coverUrl: buildCoverArtUrl(cfg, a.coverArt || a.id, 600),
            albumCount: Number(a.albumCount || 0) || null,
            actionId: 'openArtist',
            actionPayload: { artistId: String(a.id || ''), name: String(a.name || '') }
          })).filter(a => a.id),
          hasMore: list.length >= limit
        };
      }
      if (searchType === 'album') {
        const data = await subsonicGet(cfg, 'search3.view', {
          query: q,
          songCount: '0',
          albumCount: String(limit),
          albumOffset: String((page - 1) * limit),
          artistCount: '0'
        });
        const list = asList(data.searchResult3 && data.searchResult3.album);
        return {
          albums: list.map(a => ({
            id: String(a.id || ''),
            sourceId: 'navidrome',
            name: String(a.name || a.title || '未知专辑'),
            artist: String(a.artist || ''),
            coverUrl: buildCoverArtUrl(cfg, a.coverArt || a.id, 600),
            songCount: Number(a.songCount || 0) || null,
            publishTime: a.year ? String(a.year) : null,
            actionId: 'openAlbum',
            actionPayload: { albumId: String(a.id || ''), name: String(a.name || a.title || '') }
          })).filter(a => a.id),
          hasMore: list.length >= limit
        };
      }
      if (searchType === 'playlist' || searchType === 'songlist' || searchType === 'mv' || searchType === 'video') {
        return { playlists: [], mvs: [], total: 0, hasMore: false };
      }
      const data = await subsonicGet(cfg, 'search3.view', {
        query: q,
        songCount: String(limit),
        songOffset: String((page - 1) * limit),
        albumCount: '0',
        artistCount: '0'
      });
      const songs = asList(data.searchResult3 && data.searchResult3.song);
      return {
        tracks: songs.map(s => mapSong(cfg, s)),
        hasMore: songs.length >= limit
      };
    },

    async resolveStream(arg) {
      const cfg = await loadConfig();
      const track = (arg && arg.track) || {};
      const extra = track.pluginExtra || {};
      if (isEmby(cfg)) {
        if (!cfg.serverUrl || !cfg.username) return null;
        await getEmbyAuth(cfg, false);
        return embyResolveStream(cfg, track, arg);
      }
      const subsonicId = extra.subsonicId || String(track.id || '').replace(/^navidrome:/, '');
      if (!cfg.serverUrl || !cfg.username || !subsonicId) return null;

      const requestedQuality = String((arg && arg.quality) || '');
      const params = { id: subsonicId };
      if (cfg.transcodeFormat && cfg.transcodeFormat !== 'raw') {
        params.format = cfg.transcodeFormat;
      } else if (requestedQuality === '128k') {
        params.format = 'mp3';
        params.maxBitRate = '128';
      } else {
        params.format = 'raw';
      }
      if (cfg.maxBitRate && cfg.maxBitRate !== '0' && !params.maxBitRate) {
        params.maxBitRate = cfg.maxBitRate;
      }

      const streamUrl = buildRestUrl(cfg, 'stream.view', params);
      const mime = params.format === 'mp3'
        ? 'audio/mpeg'
        : (extra.contentType || (params.format === 'flac' ? 'audio/flac' : 'audio/flac'));
      return {
        url: streamUrl,
        headers: {},
        quality: params.format === 'raw' ? (track.quality || 'flac') : params.format,
        mimeType: mime
      };
    },

    async getLyrics(arg) {
      const cfg = await loadConfig();
      if (isEmby(cfg)) return null;
      const track = (arg && arg.track) || {};
      const extra = track.pluginExtra || {};
      const subsonicId = extra.subsonicId || String(track.id || '').replace(/^navidrome:/, '');
      if (!cfg.serverUrl || !cfg.username || !subsonicId) return null;

      // Prefer OpenSubsonic structured synced lyrics (`getLyricsBySongId.view`)
      try {
        const data = await subsonicGet(cfg, 'getLyricsBySongId.view', { id: subsonicId });
        const list = (data.lyricsList && data.lyricsList.structuredLyrics) || [];
        if (list.length) {
          const picked = list.find(l => l.synced) || list[0];
          const lines = picked.line || [];
          if (lines.length) {
            const lrc = lines
              .map(ln => (ln.start != null ? formatLrcTimestamp(ln.start) : '') + String(ln.value || ''))
              .join('\n');
            if (lrc.trim()) return { lyric: lrc };
          }
        }
      } catch (_) {}

      // Fallback to classic Subsonic `getLyrics.view`
      try {
        const data = await subsonicGet(cfg, 'getLyrics.view', {
          artist: track.artist || '',
          title: track.title || ''
        });
        const text = data.lyrics && data.lyrics.value;
        if (text) return { lyric: String(text) };
      } catch (_) {}

      return null;
    },

    async onScrobble(arg) {
      const cfg = await loadConfig();
      if (isEmby(cfg)) return { ok: true, skipped: true };
      const track = (arg && arg.track) || {};
      const extra = track.pluginExtra || {};
      const subsonicId = extra.subsonicId || String(track.id || '').replace(/^navidrome:/, '');
      if (!cfg.serverUrl || !cfg.username || !subsonicId) return null;
      const event = arg && arg.event ? String(arg.event).toLowerCase() : '';
      if (event === 'progress') return { ok: true, skipped: true };

      const reason = String((arg && arg.reason) || '').toLowerCase();
      const playedMs = Math.max(0, Number((arg && arg.playedMs) || 0));
      const durationMs = Math.max(0, Number((arg && arg.durationMs) || track.durationMs || 0));

      let submissionStr;
      if (event === 'start') {
        submissionStr = 'false';
      } else if (event === 'end') {
        if (reason === 'pause') return { ok: true, skipped: true };
        const enough = playedMs >= 30000 || (durationMs > 0 && playedMs * 2 >= durationMs) || reason === 'finished';
        if (!enough) return { ok: true, skipped: true };
        submissionStr = 'true';
      } else {
        submissionStr = arg && arg.submission === false ? 'false' : 'true';
      }

      try {
        await subsonicGet(cfg, 'scrobble.view', {
          id: subsonicId,
          submission: submissionStr,
          time: String((arg && arg.timestampMs) || Date.now())
        });
        return { ok: true };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        if (/wrong username|password|token authentication|40\b|41\b|unauthorized|401/i.test(msg)) {
          return {
            ok: false,
            cookieExpired: true,
            message: 'Navidrome 账号认证失败或凭证已失效，请在插件设置中检查用户名和密码'
          };
        }
        return { ok: false };
      }
    },

    async onToggleFavorite(arg) {
      const cfg = await loadConfig();
      if (isEmby(cfg)) return { ok: true, skipped: true };
      const track = (arg && arg.track) || {};
      const extra = track.pluginExtra || {};
      const subsonicId = extra.subsonicId || String(track.id || '').replace(/^navidrome:/, '');
      if (!cfg.serverUrl || !cfg.username || !subsonicId) return null;
      const endpoint = (arg && arg.isFavorite) ? 'star.view' : 'unstar.view';
      try {
        await subsonicGet(cfg, endpoint, { id: subsonicId });
        return { ok: true, endpoint };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        if (/wrong username|password|token authentication|40\b|41\b|unauthorized|401/i.test(msg)) {
          return {
            ok: false,
            cookieExpired: true,
            message: 'Navidrome 账号认证失败或凭证已失效，无法同步收藏，请检查服务器配置'
          };
        }
        return { ok: false, message: 'Navidrome 收藏同步失败：' + msg };
      }
    },

    async invokeAction(arg) {
      const actionId = arg && arg.actionId;
      const payload = (arg && arg.payload) || {};
      const cfg = await loadConfig();

      if (actionId === 'openSettings') {
        return { openSettings: true };
      }
      if (!cfg.serverUrl || !cfg.username) {
        return { openSettings: true, toast: '请先配置音乐服务器' };
      }
      if (isEmby(cfg)) return embyInvokeAction(cfg, actionId, payload);
      if (actionId === 'switchTab') {
        const tab = payload.tab || 'songs';
        if (tab === 'songs') return { page: await buildSongsPage(cfg, Number(payload.page || 1)) };
        if (tab === 'starred') return { page: await buildStarredPage(cfg) };
        if (tab === 'playlists') return { page: await buildPlaylistsPage(cfg) };
        return { page: await buildAlbumWallPage(cfg, tab) };
      }
      if (actionId === 'loadSongsPage') {
        return { page: await buildSongsPage(cfg, Number(payload.page || 1)) };
      }
      if (actionId === 'playAllSongs') {
        const page = Math.max(1, Number(payload.page || 1));
        let tracks = songsPageCache[page];
        if (!tracks || !tracks.length) {
          const res = await fetchSongsPage(cfg, page, SONGS_PAGE_SIZE);
          tracks = res.tracks || [];
          songsPageCache[page] = tracks;
        }
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || '');
        if (!artistId) return {};
        const data = await subsonicGet(cfg, 'getArtist.view', { id: artistId });
        const artistObj = data.artist || {};
        const albums = asList(artistObj.album);
        return {
          page: {
            id: 'navi_artist_' + artistId,
            title: String(artistObj.name || payload.name || '歌手'),
            subtitle: '共 ' + albums.length + ' 张专辑',
            blocks: [
              albums.length
                ? {
                    id: 'navi_artist_albums_' + artistId,
                    type: 'dial_grid',
                    title: '专辑列表',
                    columns: 2,
                    items: albums.map(a => ({
                      id: String(a.id),
                      title: String(a.name || a.title || '专辑'),
                      subtitle: (a.year ? String(a.year) + ' · ' : '') + String(a.songCount || 0) + ' 首',
                      coverUrl: buildCoverArtUrl(cfg, a.coverArt || a.id, 600),
                      actionId: 'openAlbum',
                      payload: { albumId: String(a.id) },
                      presentation: { coverShape: 'square' }
                    }))
                  }
                : { id: 'navi_artist_empty', type: 'empty_state', title: '暂无专辑', subtitle: '该歌手下没有曲目' }
            ]
          }
        };
      }
      if (actionId === 'openAlbum') {
        return { page: await buildAlbumDetailPage(cfg, String(payload.albumId || '')) };
      }
      if (actionId === 'playAlbumDirect') {
        const albId = String(payload.albumId || '');
        const data = await subsonicGet(cfg, 'getAlbum.view', { id: albId });
        const songs = asList(data.album && data.album.song);
        const tracks = songs.map(s => mapSong(cfg, s));
        albumTrackCache[albId] = tracks;
        return { playTracks: tracks, startIndex: 0 };
      }
      if (actionId === 'playAlbumTrack') {
        const albId = String(payload.albumId || '');
        let tracks = albumTrackCache[albId];
        if (!tracks) {
          const data = await subsonicGet(cfg, 'getAlbum.view', { id: albId });
          tracks = asList(data.album && data.album.song).map(s => mapSong(cfg, s));
          albumTrackCache[albId] = tracks;
        }
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openPlaylist') {
        return { page: await buildPlaylistDetailPage(cfg, String(payload.playlistId || '')) };
      }
      if (actionId === 'playPlaylistTrack') {
        const plId = String(payload.playlistId || '');
        let tracks = playlistTrackCache[plId];
        if (!tracks) {
          const data = await subsonicGet(cfg, 'getPlaylist.view', { id: plId });
          tracks = asList(data.playlist && data.playlist.entry).map(s => mapSong(cfg, s));
          playlistTrackCache[plId] = tracks;
        }
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'playStarred') {
        if (!starredTrackCache.length) {
          const data = await subsonicGet(cfg, 'getStarred2.view', {});
          starredTrackCache = asList(data.starred2 && data.starred2.song).map(s => mapSong(cfg, s));
        }
        return { playTracks: starredTrackCache, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'syncLibrary') {
        const dedup = {};
        try {
          const starred = await subsonicGet(cfg, 'getStarred2.view', {});
          for (const s of asList(starred.starred2 && starred.starred2.song)) {
            const t = mapSong(cfg, s);
            dedup[t.id] = t;
          }
        } catch (_) {}
        try {
          const res = await fetchSongsPage(cfg, 1, 200);
          for (const t of (res.tracks || [])) {
            const prev = dedup[t.id];
            if (prev && prev.isFavorite && !t.isFavorite) {
              t.isFavorite = true;
            }
            dedup[t.id] = t;
          }
        } catch (_) {}
        if (Object.keys(dedup).length === 0) {
          try {
            const albRes = await subsonicGet(cfg, 'getAlbumList2.view', { type: 'newest', size: '12' });
            const albums = asList(albRes.albumList2 && albRes.albumList2.album);
            for (const a of albums.slice(0, 8)) {
              const detail = await subsonicGet(cfg, 'getAlbum.view', { id: String(a.id) });
              for (const s of asList(detail.album && detail.album.song)) {
                const t = mapSong(cfg, s);
                dedup[t.id] = t;
              }
            }
          } catch (_) {}
        }
        const all = Object.values(dedup);
        const count = await host.library.upsertTracks(all);
        return {
          toast: '已将 ' + count + ' 首 Navidrome 曲目同步至统一曲库'
        };
      }
      return {};
    }
  };

  // V6 home presentation layer; only decorates the root library page.
  (function(){
    var plugin = globalThis.sollinPlugin;
    if (!plugin || typeof plugin.getLibraryPage !== 'function') return;
    var originalGetLibraryPage = plugin.getLibraryPage.bind(plugin);
    plugin.getLibraryPage = async function(arg) {
      var page = await originalGetLibraryPage(arg);
      var path = String((arg && arg.path) || '/');
      if (!page || !Array.isArray(page.blocks) || (path !== '/' && path !== '/albums' && path !== '/newest')) return page;
      page.subtitle = page.subtitle || "连接 Navidrome 或 Emby，浏览专辑、歌单与收藏，并可同步到 Sollin 统一曲库。";
      var intro = { id: "provider-navidrome_v6_intro", type: 'grouped_cards', title: "私人音乐库", items: [{"id": "navidrome_home_hint", "title": "私人曲库中心", "subtitle": "专辑墙、收藏、歌单与曲目同步集中管理", "presentation": {"badges": [{"text": "私有音乐库"}]}}] };
      if (!page.blocks.some(function(x){ return x && x.id === intro.id; })) page.blocks.unshift(intro);
      return page;
    };
  })();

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

;/* V3-UI-PAGER: 长列表就地换页（与 platform-wy 同一实现，逐字节同源）。
   任何 block 的 items 超过 PAGE_SIZE 时自动切片，并在其后插入 chips_bar 翻页条
   （← 上一页 / 第 n / m 页 / 下一页 →）；翻页走内置动作 v3uiPage，直接从 pageCache
   重渲染同一页（page.id 带 _v3p<n> 后缀），不发网络请求、不压新页面栈——
   因此不需要为每一页新增返回按钮。作者业务代码零改动。 */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__v3UiPolish) return;
  var PAGE_SIZE = 30;
  var PAGE_ACTION = 'v3uiPage';
  var MAX_ENTRIES = 24;
  var pageCache = new Map();
  var pageSeq = 0;

  // 本插件不改写既有版式（网易云的「封面 3 列网格」只在音乐平台启用）
  function normalizeBlock(b) {
    return b;
  }
  function cloneBlock(b) {
    var c = {};
    for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) c[k] = b[k];
    return c;
  }
  function unitOf(b) {
    var t = String(b.type || '');
    if (t === 'media_list' || t === 'ranked_list') return ' 首';
    if (t === 'dial_grid') return ' 个';
    return ' 项';
  }
  function buildPager(key, cur, totalPages, total, unit, token) {
    var chips = [];
    if (cur > 1) chips.push({ id: key + '_prev', label: '← 上一页', selected: false, actionId: PAGE_ACTION, payload: { token: token, key: key, page: cur - 1 } });
    chips.push({ id: key + '_cur', label: '第 ' + cur + ' / ' + totalPages + ' 页（共 ' + total + unit + '）', selected: true, actionId: PAGE_ACTION, payload: { token: token, key: key, page: cur } });
    if (cur < totalPages) chips.push({ id: key + '_next', label: '下一页 →', selected: false, actionId: PAGE_ACTION, payload: { token: token, key: key, page: cur + 1 } });
    return { id: key + '_v3pager', type: 'chips_bar', chips: chips };
  }
  function renderPage(entry, token, target) {
    if (target && target.key) entry.pages[target.key] = Math.max(1, Number(target.page) || 1);
    var base = entry.base || {};
    var page = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) page[k] = base[k];
    var blocks = Array.isArray(base.blocks) ? base.blocks : [];
    var out = [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b || typeof b !== 'object') { out.push(b); continue; }
      var nb = normalizeBlock(cloneBlock(b));
      if (Array.isArray(nb.items) && nb.items.length > PAGE_SIZE) {
        var key = String(b.id || ('block' + i));
        var total = nb.items.length;
        var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        var cur = Math.min(Math.max(1, Number(entry.pages[key]) || 1), totalPages);
        entry.pages[key] = cur;
        var start = (cur - 1) * PAGE_SIZE;
        nb.items = nb.items.slice(start, start + PAGE_SIZE);
        out.push(nb);
        out.push(buildPager(key, cur, totalPages, total, unitOf(b), token));
      } else {
        out.push(nb);
      }
    }
    page.blocks = out;
    if (target) {
      page.id = String(page.id || 'page') + '_v3p' + (Number(target.page) || 1);
    }
    return page;
  }
  function decoratePage(page) {
    if (!page || !Array.isArray(page.blocks)) return page;
    var token = 'v3p' + (++pageSeq) + '_' + Date.now();
    var entry = { base: page, pages: {} };
    pageCache.set(token, entry);
    while (pageCache.size > MAX_ENTRIES) {
      var first = pageCache.keys().next().value;
      if (first === undefined) break;
      pageCache.delete(first);
    }
    return renderPage(entry, token, null);
  }
  function decorateHome(sections) {
    if (!Array.isArray(sections)) return sections;
    var out = [];
    for (var i = 0; i < sections.length; i++) {
      var b = sections[i];
      out.push(b && typeof b === 'object' ? normalizeBlock(cloneBlock(b)) : b);
    }
    return out;
  }

  if (typeof p.getHomeSections === 'function' && !p.__v3PolishHome) {
    var rawHome = p.getHomeSections.bind(p);
    p.getHomeSections = async function () {
      return decorateHome(await rawHome.apply(p, arguments));
    };
    p.__v3PolishHome = true;
  }
  if (typeof p.getLibraryPage === 'function' && !p.__v3PolishLib) {
    var rawLib = p.getLibraryPage.bind(p);
    p.getLibraryPage = async function (args) {
      return decoratePage(await rawLib(args));
    };
    p.__v3PolishLib = true;
  }
  if (typeof p.invokeAction === 'function' && !p.__v3PolishAct) {
    var rawAct = p.invokeAction.bind(p);
    p.invokeAction = async function (args) {
      if (args && args.actionId === PAGE_ACTION) {
        var pl = args.payload || {};
        var token = String(pl.token || '');
        var entry = pageCache.get(token);
        if (!entry) return { toast: '列表已刷新，请重新打开页面' };
        return { page: renderPage(entry, token, { key: String(pl.key || ''), page: Number(pl.page) || 1 }) };
      }
      var result = await rawAct(args);
      if (result && result.page) result.page = decoratePage(result.page);
      return result;
    };
    p.__v3PolishAct = true;
  }
  p.__v3UiPolish = true;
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
