(function () {
  const API_VERSION = '1.16.1';
  const CLIENT_NAME = 'OpenClient';
  const PLUGIN_VERSION = '1.3.2'; // 与 manifest.json 的 version 保持一致，由打包脚本同步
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
    return { serverUrl, username, password, transcodeFormat, maxBitRate };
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
      title: 'Navidrome / OpenSubsonic',
      blocks: [
        {
          id: 'navi_setup',
          type: 'grouped_cards',
          title: '连接你的 Navidrome 私有曲库',
          items: [
            {
              id: 'setup_navi',
              title: '配置 Navidrome 服务器与账号',
              subtitle: '使用 OpenSubsonic md5(password+salt) 安全令牌，不传输明文密码',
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

  globalThis.sollinPlugin = {
    async onActivate() {
      host.log('info', 'Navidrome / OpenSubsonic plugin v' + PLUGIN_VERSION + ' activated');
    },

    async testConnection() {
      const cfg = await loadConfig();
      if (!cfg.serverUrl || !cfg.username) {
        return { message: '请先填写 Navidrome 服务器地址与用户名' };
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
      if (p === '/albums' || p === '/newest') return buildAlbumWallPage(cfg, 'newest');
      if (p === '/frequent') return buildAlbumWallPage(cfg, 'frequent');
      if (p === '/starred') return buildStarredPage(cfg);
      if (p === '/playlists') return buildPlaylistsPage(cfg);
      return buildSongsPage(cfg, 1);
    },

    async getHomeSections() {
      const cfg = await loadConfig();
      if (!cfg.serverUrl || !cfg.username) return [];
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
        return { openSettings: true, toast: '请先配置 Navidrome 服务器' };
      }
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
      page.subtitle = page.subtitle || "连接自建音乐服务器，浏览专辑、歌单与收藏，并可同步到 Sollin 统一曲库。";
      var intro = { id: "provider-navidrome_v6_intro", type: 'grouped_cards', title: "Navidrome 私人音乐库", items: [{"id": "navidrome_home_hint", "title": "私人曲库中心", "subtitle": "专辑墙、收藏、歌单与曲目同步集中管理", "presentation": {"badges": [{"text": "私有音乐库"}]}}] };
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
