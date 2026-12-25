(function () {
  const SOURCE_ID = 'sp';
  const CLIENT_ID = '65b708073fc0480ea92a077233ca87bd';
  const REDIRECT_URI = 'http://127.0.0.1:5588/login';
  const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
  const TOKEN_URL = 'https://accounts.spotify.com/api/token';
  const GRAPHQL_URL = 'https://api-partner.spotify.com/pathfinder/v2/query';
  const SPCLIENT_URL = 'https://spclient.wg.spotify.com';
  const EMBED_URL = 'https://open.spotify.com/embed/playlist/';
  const SCOPES = [
    'playlist-read',
    'playlist-read-private',
    'playlist-read-collaborative',
    'playlist-modify',
    'playlist-modify-private',
    'playlist-modify-public',
    'user-library-read',
    'user-library-modify',
    'user-read-private'
  ].join(' ');

  const ACCOUNT_SECRET_KEY = 'sp_account_cred';
  const PKCE_KV_KEY = 'sp_pending_pkce_v1';
  const RENEW_AHEAD_MS = 60 * 1000;
  const MADE_FOR_ACCOUNT = 'spotify:page:0JQ5DAt0tbjZptfcdMSKl3';
  const DAILY_MIX_RE = /^37i9dQZF1E3/;
  const ID_RE = /^[0-9A-Za-z]{22}$/;
  const LINKED_PLAYLIST_RE = /(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?playlist\/|spotify:(?:user:[^:\s]+:)?playlist:)([0-9A-Za-z]{22})(?![0-9A-Za-z])/;

  const QUERIES = {
    profileAttributes: '53bcb064f6cd18c23f752bc324a791194d20df612d8e1239c735144ab0399ced',
    libraryV3: '390c78e5b951029bad359785e69b07b536a509c581cbcd0aded5e5067f187455',
    fetchLibraryTracks: '087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240',
    fetchPlaylist: 'cd2275433b29f7316176e7b5b5e098ae7744724e1a52d63549c76636b3257749',
    getAlbum: 'b9bfabef66ed756e5e13f68a942deb60bd4125ec1f1be8cc42769dc0259b4b10',
    queryArtistOverview: '7f86ff63e38c24973a2842b672abe44c910c1973978dc8a4a0cb648edef34527',
    queryArtistDiscographyAll: '5e07d323febb57b4a56a42abbf781490e58764aa45feb6e3dc0591564fc56599',
    searchTracks: 'bc1ca2fcd0ba1013a0fc88e6cc4f190af501851e3dafd3e1ef85840297694428',
    getTrack: '612585ae06ba435ad26369870deaae23b5c8800a256cd8a57e08eddc25a37294',
    areEntitiesInLibrary: '134337999233cc6fdd6b1e6dbf94841409f04a946c5c7b744b09ba0dfe5a85ed',
    home: '3357ffed7961629ba92b4e0a41514e4d5004a14355c964c23ce442205c9e44a1',
    homeSection: 'd62af2714f2623c923cc9eeca4b9545b4363abaa9188a9e94e2b63b823419a2c',
    browsePage: 'f5c4e6d668f5716464a231c1cc8b22c1cbf6ad68b09929fd7de813a30581298b',
    queryWhatsNewFeed: '3b53dede3c6054e8b7c962dd280eb6761c5d1c82b06b039f4110d76a62b4966b',
    addToLibrary: '896ebcb47815681340860d121cb5d494e157e2a78d3950385cd54e0393c67148',
    removeFromLibrary: '896ebcb47815681340860d121cb5d494e157e2a78d3950385cd54e0393c67148',
    addItemsToRootlist: 'bd9c5cae1ee80ebca05d7ed12fd394216f49a20ce72d9dc762868df0f14522ea',
    removeItemsFromRootlist: '3422f1866532820a1d8d0560f88542dbdbd35d0377ee5ecd49593590f5f1e86b',
    addToPlaylist: '47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990',
    removeFromPlaylist: '47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990'
  };

  const LOGIN_METHODS = [
    { id: 'oauth', label: 'Spotify OAuth 授权登录', kind: 'form', subtitle: '复制授权链接在浏览器登录，粘贴回调地址换取可自动续期令牌' },
    { id: 'token', label: '导入 Refresh Token', kind: 'cookie', subtitle: '粘贴已有 Spotify refresh_token 或令牌 JSON' }
  ];

  let renewInFlight = null;
  const cachedSpCollections = Object.create(null);
  const cachedKids = Object.create(null);
  let kidsState = { mode: 'hot', page: 1 };
  let fmState = { seeds: [], asked: Object.create(null), gone: Object.create(null), songs: [] };

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function toBase64Url(bytes) {
    return host.utils.buffer
      .bufToString(bytes, 'base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function pkceChallenge(verifier) {
    const hex = host.utils.crypto.sha256(String(verifier));
    return toBase64Url(host.utils.buffer.from(hex, 'hex'));
  }

  function buildAuthorizeUrl(challenge, state) {
    const pairs = [
      ['response_type', 'code'],
      ['client_id', CLIENT_ID],
      ['redirect_uri', REDIRECT_URI],
      ['scope', SCOPES],
      ['code_challenge_method', 'S256'],
      ['code_challenge', challenge],
      ['state', state]
    ];
    return AUTHORIZE_URL + '?' + pairs.map(p => encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1])).join('&');
  }

  function parseQueryFromUrl(rawUrl) {
    const out = {};
    const cleaned = String(rawUrl || '').trim().split('#')[0];
    const qIdx = cleaned.indexOf('?');
    const qs = qIdx >= 0 ? cleaned.slice(qIdx + 1) : cleaned;
    for (const part of qs.split('&')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = decodeURIComponent(part.slice(0, idx).replace(/\+/g, ' '));
      const v = decodeURIComponent(part.slice(idx + 1).replace(/\+/g, ' '));
      out[k] = v;
    }
    return out;
  }

  function idOf(uri, kind) {
    const m = new RegExp('^spotify:(?:user:[^:]+:)?' + kind + ':([0-9A-Za-z]{22})$').exec(String(uri || ''));
    return m ? m[1] : '';
  }

  function uriOf(kind, id) {
    const clean = String(id || '').trim();
    if (!ID_RE.test(clean)) return '';
    return 'spotify:' + kind + ':' + clean;
  }

  function extractLinkedPlaylistId(text) {
    const m = LINKED_PLAYLIST_RE.exec(String(text || ''));
    return m ? m[1] : '';
  }

  function plainText(html) {
    return String(html || '')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .trim();
  }

  function pickPicture(sources) {
    if (!Array.isArray(sources) || !sources.length) return null;
    let best = null;
    let bestW = -1;
    for (const s of sources) {
      if (!s || !s.url) continue;
      const w = Number(s.width || 0);
      if (w >= bestW) {
        bestW = w;
        best = String(s.url);
      }
    }
    return best;
  }

  function mapArtistsList(rows) {
    if (!Array.isArray(rows)) return [];
    const out = [];
    for (const r of rows) {
      const name = r && r.profile && r.profile.name ? String(r.profile.name).trim() : '';
      if (!name) continue;
      out.push({ id: idOf(r.uri, 'artist'), name });
    }
    return out;
  }

  function mapSong(track, beside) {
    if (!track || !track.name) return null;
    if (track.__typename && track.__typename !== 'Track') return null;
    const id = idOf(track.uri || (beside && beside.uri), 'track');
    if (!id) return null;
    const arts = mapArtistsList(track.artists && track.artists.items);
    const artistStr = arts.map(a => a.name).join('、') || 'Unknown Artist';
    const albumObj = beside && beside.album
      ? { id: beside.album.id, name: beside.album.name || beside.album.title || '' }
      : { id: idOf(track.albumOfTrack && track.albumOfTrack.uri, 'album'), name: String((track.albumOfTrack && track.albumOfTrack.name) || '') };
    const coverUrl = (beside && beside.album && beside.album.coverUrl)
      ? beside.album.coverUrl
      : pickPicture(track.albumOfTrack && track.albumOfTrack.coverArt && track.albumOfTrack.coverArt.sources);
    const durMs = Math.max(0, Number(((track.duration || track.trackDuration) && (track.duration || track.trackDuration).totalMilliseconds) || 0));
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(track.name),
      artist: artistStr,
      album: albumObj.name,
      durationMs: durMs,
      coverUrl,
      quality: '320k',
      pluginExtra: {
        id,
        songmid: id,
        songId: id,
        trackId: id,
        uri: 'spotify:track:' + id,
        albumId: albumObj.id || '',
        artistId: arts[0] ? arts[0].id : ''
      }
    };
  }

  function mapPlaylist(item) {
    if (!item || (item.__typename && item.__typename !== 'Playlist')) return null;
    const id = idOf(item.uri, 'playlist');
    if (!id) return null;
    const name = String(item.name || 'Spotify Playlist');
    const coverUrl = pickPicture(item.images && item.images.items && item.images.items[0] && item.images.items[0].sources);
    const author = String((item.ownerV2 && item.ownerV2.data && item.ownerV2.data.name) || 'Spotify');
    const desc = plainText(item.description || '');
    const trackCount = item.content && typeof item.content.totalCount === 'number' ? item.content.totalCount : null;
    const isOwned = Boolean(item.currentUserCapabilities && item.currentUserCapabilities.canEditItems);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author,
      coverUrl,
      trackCount,
      description: desc || null,
      isOwned,
      actionId: 'openPlaylist',
      actionPayload: { playlistId: id, name, coverUrl, author, description: desc }
    };
  }

  function mapAlbum(item) {
    if (!item || (item.__typename && item.__typename !== 'Album')) return null;
    const id = idOf(item.uri, 'album');
    if (!id) return null;
    const name = String(item.name || 'Spotify Album');
    const arts = mapArtistsList(item.artists && item.artists.items);
    const artist = arts.map(a => a.name).join('、');
    const coverUrl = pickPicture(item.coverArt && item.coverArt.sources);
    const tr = item.tracksV2 || item.tracks;
    const songCount = tr && typeof tr.totalCount === 'number' ? tr.totalCount : null;
    const publishTime = (item.date && item.date.isoString)
      ? String(item.date.isoString).slice(0, 10)
      : (item.date && item.date.year ? String(item.date.year) : null);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      artist,
      coverUrl,
      songCount,
      publishTime,
      actionId: 'openAlbum',
      actionPayload: { albumId: id, name, artist, coverUrl }
    };
  }

  function maskId(val) {
    const s = String(val || '').trim();
    if (!s) return '';
    if (s.length <= 6) return s;
    return s.slice(0, 3) + '…' + s.slice(-3);
  }

  async function loadAccountWithRev() {
    if (!host.storage || !host.storage.secretGetWithRev) {
      const raw = host.storage && host.storage.secretGet ? await host.storage.secretGet(ACCOUNT_SECRET_KEY) : null;
      return { cred: raw ? JSON.parse(raw) : null, revision: '' };
    }
    try {
      const res = await host.storage.secretGetWithRev(ACCOUNT_SECRET_KEY);
      if (!res || !res.value) return { cred: null, revision: (res && res.revision) || '' };
      return { cred: JSON.parse(res.value), revision: res.revision || '' };
    } catch (_) {
      return { cred: null, revision: '' };
    }
  }

  async function saveAccount(cred) {
    await host.storage.secretSet(ACCOUNT_SECRET_KEY, JSON.stringify(cred));
  }

  async function clearAccount() {
    await host.storage.secretDelete(ACCOUNT_SECRET_KEY);
    fmState = { seeds: [], asked: Object.create(null), gone: Object.create(null), songs: [] };
  }

  async function exchangeToken(formObj) {
    const resp = await host.net.request({
      url: TOKEN_URL,
      method: 'POST',
      followRedirects: false,
      timeoutMs: 20000,
      headers: { Accept: 'application/json' },
      form: formObj
    });
    const body = (resp.body && typeof resp.body === 'object') ? resp.body : JSON.parse(resp.bodyText || '{}');
    if (body.error === 'invalid_grant') {
      const err = new Error('Spotify 授权已失效，请重新登录');
      err.kind = 'auth';
      throw err;
    }
    if (resp.statusCode >= 400 || !body.access_token) {
      const err = new Error(String(body.error_description || body.error || ('Spotify 令牌接口错误 (' + resp.statusCode + ')')));
      err.kind = resp.statusCode === 401 ? 'auth' : 'network';
      throw err;
    }
    const expiresInSec = Math.max(60, Number(body.expires_in) || 3600);
    return {
      accessToken: String(body.access_token),
      refreshToken: body.refresh_token ? String(body.refresh_token) : '',
      expiresAtMs: Date.now() + expiresInSec * 1000
    };
  }

  async function ensureFreshToken(force, staleToken) {
    const { cred, revision } = await loadAccountWithRev();
    if (!cred || !cred.refreshToken) {
      const err = new Error('请先登录 Spotify 账号');
      err.kind = 'auth';
      throw err;
    }
    const needsRefresh = force ||
      !cred.accessToken ||
      (staleToken && cred.accessToken === staleToken) ||
      (Number(cred.expiresAtMs || 0) - Date.now() <= RENEW_AHEAD_MS);
    if (!needsRefresh) return cred.accessToken;

    if (renewInFlight) return renewInFlight;
    renewInFlight = (async () => {
      try {
        const res = await exchangeToken({
          client_id: CLIENT_ID,
          grant_type: 'refresh_token',
          refresh_token: cred.refreshToken
        });
        const nextCred = Object.assign({}, cred, {
          accessToken: res.accessToken,
          refreshToken: res.refreshToken || cred.refreshToken,
          expiresAtMs: res.expiresAtMs,
          status: 'healthy',
          lastRenewedAt: nowSec(),
          lastVerifiedAt: nowSec(),
          failReason: ''
        });
        if (host.storage.secretCas && revision) {
          const cas = await host.storage.secretCas(ACCOUNT_SECRET_KEY, revision, JSON.stringify(nextCred));
          if (!cas || !cas.ok) await saveAccount(nextCred);
        } else {
          await saveAccount(nextCred);
        }
        return nextCred.accessToken;
      } finally {
        renewInFlight = null;
      }
    })();
    return renewInFlight;
  }

  async function authedFetch(url, opts, retry) {
    const token = await ensureFreshToken(Boolean(retry), retry ? opts._staleToken : null);
    const headers = Object.assign({
      Accept: 'application/json',
      'Accept-Language': 'zh-CN',
      Authorization: 'Bearer ' + token
    }, (opts && opts.headers) || {});
    if (opts && opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const resp = await host.net.request({
      url,
      method: (opts && opts.method) || 'GET',
      followRedirects: false,
      timeoutMs: 25000,
      headers,
      body: opts && opts.body !== undefined ? opts.body : undefined
    });
    if (resp.statusCode === 401 && !retry) {
      return authedFetch(url, Object.assign({}, opts, { _staleToken: token }), true);
    }
    if (resp.statusCode === 404 && opts && opts.allow404) {
      return { statusCode: 404, body: null };
    }
    if (resp.statusCode === 401) {
      const err = new Error('Spotify 登录凭证已失效');
      err.kind = 'auth';
      throw err;
    }
    if (resp.statusCode === 429) {
      throw new Error('Spotify 请求过于频繁，请稍后再试');
    }
    if (resp.statusCode >= 400) {
      throw new Error('Spotify 接口请求失败 (' + resp.statusCode + ')');
    }
    const parsed = (resp.body && typeof resp.body === 'object') ? resp.body : (resp.bodyText ? JSON.parse(resp.bodyText) : {});
    return { statusCode: resp.statusCode, body: parsed };
  }

  async function gql(operationName, variables, isWrite) {
    const sha256Hash = QUERIES[operationName];
    if (!sha256Hash) throw new Error('未知 Pathfinder 查询: ' + operationName);
    const res = await authedFetch(GRAPHQL_URL, {
      method: 'POST',
      body: {
        variables: variables || {},
        operationName,
        extensions: { persistedQuery: { version: 1, sha256Hash } }
      }
    });
    const body = res.body || {};
    if (Array.isArray(body.errors) && body.errors.length) {
      const msg = String(body.errors[0].message || 'Spotify GraphQL error');
      throw new Error(msg);
    }
    if (!body.data) throw new Error('Spotify 返回空数据');
    if (isWrite) {
      const vals = Object.values(body.data);
      if (!vals.length || vals.some(v => v === null)) {
        throw new Error('Spotify 拒绝了写入操作');
      }
    }
    return body.data;
  }

  async function fetchProfile() {
    const data = await gql('profileAttributes', {});
    const prof = (data && data.me && data.me.profile) || {};
    const username = String(prof.username || '').trim();
    return {
      username,
      userIdHash: username ? host.utils.crypto.sha256('spotify-user:' + username).slice(0, 24) : '',
      nickname: String(prof.name || username || 'Spotify 用户'),
      avatarUrl: pickPicture(prof.avatar && prof.avatar.sources)
    };
  }

  async function fetchLibraryPlaylists() {
    const playlists = [];
    const seen = Object.create(null);
    // Synthetic Liked Songs entry
    try {
      const likedHead = await gql('fetchLibraryTracks', { offset: 0, limit: 1 });
      const tr = likedHead && likedHead.me && likedHead.me.library && likedHead.me.library.tracks;
      const total = tr && typeof tr.totalCount === 'number' ? tr.totalCount : 0;
      const firstSong = tr && Array.isArray(tr.items) && tr.items[0] ? mapSong(tr.items[0].track && tr.items[0].track.data, { uri: tr.items[0].track && tr.items[0].track._uri }) : null;
      playlists.push({
        id: 'liked',
        sourceId: SOURCE_ID,
        name: '已点赞的歌曲',
        author: 'Spotify',
        coverUrl: firstSong ? firstSong.coverUrl : null,
        trackCount: total,
        isOwned: true,
        actionId: 'openLikedSongs',
        actionPayload: {}
      });
    } catch (_) {}

    for (let offset = 0; offset < 500; offset += 100) {
      const data = await gql('libraryV3', {
        filters: ['Playlists'],
        order: null,
        textFilter: '',
        features: [],
        limit: 100,
        offset,
        flatten: true,
        expandedFolders: [],
        folderUri: null,
        includeFoldersWhenFlattening: true
      });
      const lib = (data && data.me && data.me.libraryV3) || {};
      const items = Array.isArray(lib.items) ? lib.items : [];
      for (const row of items) {
        const pl = mapPlaylist(row && row.item && row.item.data);
        if (!pl || seen[pl.id]) continue;
        seen[pl.id] = true;
        playlists.push(pl);
      }
      if (items.length < 100 || (typeof lib.totalCount === 'number' && offset + items.length >= lib.totalCount)) break;
    }
    return playlists;
  }

  async function fetchLibraryAlbums() {
    const albums = [];
    const seen = Object.create(null);
    for (let offset = 0; offset < 500; offset += 100) {
      const data = await gql('libraryV3', {
        filters: ['Albums'],
        order: null,
        textFilter: '',
        features: [],
        limit: 100,
        offset,
        flatten: true,
        expandedFolders: [],
        folderUri: null,
        includeFoldersWhenFlattening: true
      });
      const lib = (data && data.me && data.me.libraryV3) || {};
      const items = Array.isArray(lib.items) ? lib.items : [];
      for (const row of items) {
        const al = mapAlbum(row && row.item && row.item.data);
        if (!al || seen[al.id]) continue;
        seen[al.id] = true;
        albums.push(al);
      }
      if (items.length < 100 || (typeof lib.totalCount === 'number' && offset + items.length >= lib.totalCount)) break;
    }
    return albums;
  }

  async function fetchLikedSongs(maxRows) {
    const cap = Math.min(2000, Number(maxRows || 1000));
    const tracks = [];
    const seen = Object.create(null);
    for (let offset = 0; offset < cap; offset += 500) {
      const data = await gql('fetchLibraryTracks', { offset, limit: Math.min(500, cap - offset) });
      const tr = (data && data.me && data.me.library && data.me.library.tracks) || {};
      const rows = Array.isArray(tr.items) ? tr.items : [];
      for (const r of rows) {
        const mapped = mapSong(r && r.track && r.track.data, { uri: r && r.track && r.track._uri });
        if (!mapped || seen[mapped.id]) continue;
        seen[mapped.id] = true;
        tracks.push(mapped);
      }
      if (rows.length < 500 || (typeof tr.totalCount === 'number' && offset + rows.length >= tr.totalCount)) break;
    }
    return tracks;
  }

  async function fetchEmbedPlaylist(playlistId) {
    const resp = await host.net.request({
      url: EMBED_URL + encodeURIComponent(playlistId),
      method: 'GET',
      followRedirects: true,
      timeoutMs: 20000,
      headers: { Accept: 'text/html' }
    });
    const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(String(resp.bodyText || ''));
    if (!m || !m[1]) throw new Error('无法解析公开歌单页面');
    const json = JSON.parse(m[1]);
    const entity = json && json.props && json.props.pageProps && json.props.pageProps.state &&
      json.props.pageProps.state.data && json.props.pageProps.state.data.entity;
    if (!entity || !Array.isArray(entity.trackList)) throw new Error('该歌单不可访问或为私密歌单');
    const coverUrl = pickPicture(entity.coverArt && entity.coverArt.sources);
    const tracks = [];
    for (const t of entity.trackList) {
      const id = idOf(t && t.uri, 'track');
      if (!id || !t.title) continue;
      const artist = String(t.subtitle || '').split(/,\u00A0/).filter(Boolean).join('、') || 'Unknown Artist';
      tracks.push({
        id: SOURCE_ID + ':' + id,
        sourceId: SOURCE_ID,
        title: String(t.title),
        artist,
        album: '',
        durationMs: Math.max(0, Number(t.duration) || 0),
        coverUrl,
        quality: '320k',
        pluginExtra: { id, songmid: id, songId: id, trackId: id, uri: 'spotify:track:' + id }
      });
    }
    return {
      id: playlistId,
      name: String(entity.name || entity.title || 'Spotify 公开歌单'),
      author: String(entity.subtitle || 'Spotify'),
      coverUrl,
      description: entity.trackList.length >= 100 ? '未登录模式下仅展示前 100 首曲目' : '',
      tracks
    };
  }

  async function fetchPlaylistDetail(playlistId, metaHint) {
    const id = String(playlistId || '').trim();
    const { cred } = await loadAccountWithRev();
    if (!cred || !cred.refreshToken) {
      return fetchEmbedPlaylist(id);
    }
    const uri = uriOf('playlist', id);
    if (!uri) throw new Error('无效的 Spotify 歌单 ID');
    const tracks = [];
    let card = null;
    for (let offset = 0; offset < 1500; offset += 500) {
      const data = await gql('fetchPlaylist', { uri, offset, limit: 500, enableWatchFeedEntrypoint: false });
      const pl = data && data.playlistV2;
      if (!pl) break;
      if (!card) card = mapPlaylist(pl);
      const items = (pl.content && Array.isArray(pl.content.items)) ? pl.content.items : [];
      for (const row of items) {
        const s = mapSong(row && row.itemV2 && row.itemV2.data);
        if (s) tracks.push(s);
      }
      const total = pl.content && typeof pl.content.totalCount === 'number' ? pl.content.totalCount : 0;
      if (items.length < 500 || (total > 0 && offset + items.length >= total)) break;
    }
    return {
      id,
      name: (card && card.name) || (metaHint && metaHint.name) || 'Spotify 歌单',
      author: (card && card.author) || (metaHint && metaHint.author) || 'Spotify',
      coverUrl: (card && card.coverUrl) || (metaHint && metaHint.coverUrl) || null,
      description: (card && card.description) || '',
      tracks
    };
  }

  async function fetchAlbumDetail(albumId, metaHint) {
    const uri = uriOf('album', albumId);
    if (!uri) throw new Error('无效的 Spotify 专辑 ID');
    const tracks = [];
    let card = null;
    for (let offset = 0; offset < 500; offset += 100) {
      const data = await gql('getAlbum', { uri, locale: '', offset, limit: 100 });
      const al = data && data.albumUnion;
      if (!al) break;
      if (!card) card = mapAlbum(al);
      const items = (al.tracksV2 && Array.isArray(al.tracksV2.items)) ? al.tracksV2.items : [];
      for (const row of items) {
        const s = mapSong(row && row.track, { album: card });
        if (s) tracks.push(s);
      }
      const total = al.tracksV2 && typeof al.tracksV2.totalCount === 'number' ? al.tracksV2.totalCount : 0;
      if (items.length < 100 || (total > 0 && offset + items.length >= total)) break;
    }
    return {
      id: albumId,
      name: (card && card.name) || (metaHint && metaHint.name) || 'Spotify 专辑',
      artist: (card && card.artist) || (metaHint && metaHint.artist) || '',
      coverUrl: (card && card.coverUrl) || (metaHint && metaHint.coverUrl) || null,
      tracks
    };
  }

  async function fetchArtistDetail(artistId, metaHint) {
    const uri = uriOf('artist', artistId);
    if (!uri) throw new Error('无效的 Spotify 歌手 ID');
    const data = await gql('queryArtistOverview', { uri, locale: '', preReleaseV2: false });
    const ar = (data && data.artistUnion) || {};
    const topRows = (ar.discography && ar.discography.topTracks && ar.discography.topTracks.items) || [];
    const tracks = topRows.map(r => mapSong(r && r.track)).filter(Boolean);
    return {
      id: artistId,
      name: String((ar.profile && ar.profile.name) || (metaHint && metaHint.name) || 'Spotify 歌手'),
      coverUrl: pickPicture(ar.visuals && ar.visuals.avatarImage && ar.visuals.avatarImage.sources) || (metaHint && metaHint.coverUrl) || null,
      tracks
    };
  }

  function parseShelfPlaylists(sections) {
    const shelves = [];
    for (const sec of (sections || [])) {
      if (!sec) continue;
      const title = String((sec.data && sec.data.title && sec.data.title.transformedLabel) || '').trim();
      const rawItems = (sec.sectionItems && Array.isArray(sec.sectionItems.items)) ? sec.sectionItems.items : [];
      const playlists = [];
      for (const row of rawItems) {
        const pl = mapPlaylist(row && row.content && row.content.data);
        if (pl) playlists.push(pl);
      }
      if (playlists.length) shelves.push({ uri: sec.uri || '', title: title || '推荐歌单', playlists });
    }
    return shelves;
  }

  async function fetchMadeForYou() {
    const data = await gql('browsePage', {
      uri: MADE_FOR_ACCOUNT,
      pagePagination: { offset: 0, limit: 20 },
      sectionPagination: { offset: 0, limit: 20 },
      browseEndUserIntegration: 'INTEGRATION_WEB_PLAYER',
      includeEpisodeContentRatingsV2: true
    });
    const sections = (data && data.browse && data.browse.sections && data.browse.sections.items) || [];
    const shelves = parseShelfPlaylists(sections);
    let dailyMixId = '';
    for (const sh of shelves) {
      for (const pl of sh.playlists) {
        if (DAILY_MIX_RE.test(pl.id)) { dailyMixId = pl.id; break; }
      }
      if (dailyMixId) break;
    }
    return { shelves, dailyMixId };
  }

  async function fetchWhatsNewAlbums() {
    const data = await gql('queryWhatsNewFeed', {
      offset: 0,
      limit: 20,
      onlyUnPlayedItems: false,
      includedContentTypes: ['ALBUM']
    });
    const items = (data && data.whatsNewFeedItems && Array.isArray(data.whatsNewFeedItems.items)) ? data.whatsNewFeedItems.items : [];
    return items.map(r => mapAlbum(r && r.content && r.content.data)).filter(Boolean);
  }

  async function fetchSeedRadioTracks(trackId) {
    const res = await authedFetch(
      SPCLIENT_URL + '/inspiredby-mix/v2/seed_to_playlist/spotify:track:' + encodeURIComponent(trackId) + '?response-format=json',
      { method: 'GET', allow404: true }
    );
    if (res.statusCode === 404 || !res.body) return [];
    const plId = idOf(res.body.mediaItems && res.body.mediaItems[0] && res.body.mediaItems[0].uri, 'playlist');
    if (!plId) return [];
    const detail = await fetchPlaylistDetail(plId);
    return (detail.tracks || []).filter(t => t.pluginExtra && t.pluginExtra.id !== trackId);
  }

  async function nextPersonalFmBatch() {
    if (!fmState.seeds.length) {
      fmState.seeds = await fetchLikedSongs(50);
    }
    const out = [];
    for (let tries = 0; tries < 3 && out.length < 3; tries++) {
      while (fmState.songs.length && out.length < 3) {
        const candidate = fmState.songs.shift();
        if (candidate && !fmState.gone[candidate.id]) {
          fmState.gone[candidate.id] = true;
          out.push(candidate);
        }
      }
      if (out.length >= 3) break;
      const unasked = fmState.seeds.filter(s => s && !fmState.asked[s.id]);
      if (!unasked.length) {
        fmState.asked = Object.create(null);
        if (!fmState.seeds.length) break;
      }
      const pool = unasked.length ? unasked : fmState.seeds;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!pick || !pick.pluginExtra || !pick.pluginExtra.id) break;
      fmState.asked[pick.id] = true;
      const rad = await fetchSeedRadioTracks(pick.pluginExtra.id).catch(() => []);
      for (const r of rad) {
        if (r && !fmState.gone[r.id]) fmState.songs.push(r);
      }
    }
    return out;
  }

  function buildSummary(cred, revision) {
    if (!cred || !cred.refreshToken) {
      return {
        pluginName: 'Spotify (SP)',
        loggedIn: false,
        status: 'loggedOut',
        description: '通过 Spotify OAuth PKCE 或 Refresh Token 登录后，可同步个人资料库、每日推荐、私人漫游 FM 与同步歌词',
        supportsRenewal: true,
        canRenew: false,
        renewBeforeHours: 1,
        revision: revision || '',
        loginMethods: LOGIN_METHODS
      };
    }
    const details = { '账号': cred.username ? maskId(cred.username) : 'Spotify' };
    details['续期能力'] = '支持 OAuth Refresh Token 自动续期';
    return {
      pluginName: 'Spotify (SP)',
      loggedIn: true,
      status: cred.status || 'healthy',
      accountIdMasked: cred.userIdHash ? maskId(cred.userIdHash) : maskId(cred.username),
      nickname: cred.nickname || 'Spotify 用户',
      avatarUrl: cred.avatarUrl || null,
      description: '已连接 Spotify 个人资料库',
      details,
      supportsRenewal: true,
      canRenew: true,
      expiresAt: cred.expiresAtMs ? Math.floor(cred.expiresAtMs / 1000) : null,
      lastVerifiedAt: cred.lastVerifiedAt || null,
      lastRenewedAt: cred.lastRenewedAt || null,
      renewBeforeHours: 1,
      revision: revision || '',
      loginMethods: LOGIN_METHODS
    };
  }

  function startLoginFlow(method) {
    const m = String(method || 'oauth').toLowerCase();
    if (m === 'token') {
      return {
        formAuth: {
          sessionId: 'sp_tok_' + Date.now(),
          title: '导入 Spotify Refresh Token',
          subtitle: '支持粘贴纯 refresh_token 字符串或 JSON',
          allowPasteFieldKey: 'token',
          submitActionId: 'completeTokenLogin',
          submitLabel: '验证并登录',
          fields: [
            { key: 'token', label: 'Refresh Token / JSON', placeholder: '粘贴 refresh_token 或 {"refresh_token":"..."}', multiline: true }
          ]
        }
      };
    }
    const verifier = toBase64Url(host.utils.crypto.randomBytes(64));
    const state = toBase64Url(host.utils.crypto.randomBytes(16));
    const challenge = pkceChallenge(verifier);
    const authUrl = buildAuthorizeUrl(challenge, state);
    host.storage.kvSet(PKCE_KV_KEY, JSON.stringify({ verifier, state, authUrl, createdAt: Date.now() }));
    return {
      formAuth: {
        sessionId: 'sp_oauth_' + Date.now(),
        title: 'Spotify OAuth 授权登录',
        subtitle: '1. 点击「复制授权链接」并在浏览器打开登录；2. 跳转到 127.0.0.1:5588/login?code=... 后复制完整地址粘贴到下方',
        helperText: '浏览器跳转本地地址显示无法访问属正常现象，直接复制地址栏中的完整回调链接即可完成授权。',
        allowPasteFieldKey: 'callbackUrl',
        submitActionId: 'completeOAuthLogin',
        submitLabel: '完成授权登录',
        extraActions: [
          { id: 'copy_sp_url', label: '复制授权链接', actionId: 'copySpotifyAuthUrl', isPrimary: false }
        ],
        fields: [
          { key: 'authUrl', label: 'Spotify 授权链接（可复制后在浏览器打开）', defaultValue: authUrl, multiline: false },
          { key: 'callbackUrl', label: '授权回调链接 (http://127.0.0.1:5588/login?code=...)', placeholder: '粘贴浏览器地址栏中的回调 URL', multiline: true }
        ]
      }
    };
  }

  const accountApi = {
    async getSummary() {
      const { cred, revision } = await loadAccountWithRev();
      return buildSummary(cred, revision);
    },
    async startLogin(args) {
      return startLoginFlow(args && args.method);
    },
    async checkHealth() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred || !cred.refreshToken) {
        return { outcome: 'needsLogin', message: '尚未登录 Spotify 账号', summary: buildSummary(null, '') };
      }
      try {
        const prof = await fetchProfile();
        const latest = (await loadAccountWithRev()).cred || cred;
        const next = Object.assign({}, latest, {
          username: prof.username || latest.username,
          userIdHash: prof.userIdHash || latest.userIdHash,
          nickname: prof.nickname || latest.nickname,
          avatarUrl: prof.avatarUrl || latest.avatarUrl,
          status: 'healthy',
          lastVerifiedAt: nowSec(),
          failReason: ''
        });
        await saveAccount(next);
        return { outcome: 'success', message: 'Spotify 登录态正常', summary: buildSummary(next, revision) };
      } catch (e) {
        if (e && e.kind === 'auth') {
          cred.status = 'expired';
          await saveAccount(cred);
          return { outcome: 'needsLogin', message: String(e.message || 'Spotify 凭证已失效'), summary: buildSummary(cred, revision) };
        }
        return { outcome: 'failed', message: '校验失败：' + String(e), summary: buildSummary(cred, revision) };
      }
    },
    async renew() {
      const { cred, revision } = await loadAccountWithRev();
      if (!cred || !cred.refreshToken) {
        return { outcome: 'needsLogin', message: '尚未登录 Spotify 账号', summary: buildSummary(null, '') };
      }
      try {
        await ensureFreshToken(true, cred.accessToken);
        const updated = await loadAccountWithRev();
        return { outcome: 'renewed', message: 'Spotify 令牌续期成功', retryAfterSec: 3000, summary: buildSummary(updated.cred, updated.revision) };
      } catch (e) {
        if (e && e.kind === 'auth') {
          cred.status = 'expired';
          await saveAccount(cred);
          return { outcome: 'needsLogin', message: String(e.message || '授权已过期，请重新登录'), summary: buildSummary(cred, revision) };
        }
        return { outcome: 'failed', message: '续期失败：' + String(e), summary: buildSummary(cred, revision) };
      }
    },
    async logout() {
      await clearAccount();
      return { outcome: 'success', message: '已退出 Spotify 账号', summary: buildSummary(null, '') };
    }
  };

  function buildTrackPage(id, title, subtitle, tracks, playActionId, payloadBase) {
    return {
      id,
      title,
      subtitle,
      headerActions: tracks.length
        ? [{ id: playActionId, label: '播放全部（' + tracks.length + '首）', iconName: 'play', isPrimary: true, payload: Object.assign({ index: 0 }, payloadBase || {}) }]
        : [],
      blocks: tracks.length
        ? [{
            id: id + '_list',
            type: 'media_list',
            title: title + '（共 ' + tracks.length + ' 首）',
            items: tracks.map((t, i) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
              coverUrl: t.coverUrl,
              actionId: playActionId,
              payload: Object.assign({ index: i }, payloadBase || {}),
              presentation: { badges: [{ text: 'SP' }] }
            }))
          }]
        : [{ id: id + '_empty', type: 'empty_state', title: '暂无曲目', subtitle: '当前列表为空' }]
    };
  }

  async function buildLibraryPage() {
    const { cred } = await loadAccountWithRev();
    if (!cred || !cred.refreshToken) {
      return {
        id: 'sp_guest_page',
        title: 'Spotify',
        subtitle: '登录解锁个人资料库与每日推荐（未登录可在搜索框粘贴公开歌单链接）',
        headerActions: [{ id: 'openAccountPanel', label: '登录账号', iconName: 'account', isPrimary: true }],
        blocks: [
          {
            id: 'sp_login_guide',
            type: 'empty_state',
            title: '尚未登录 Spotify 账号',
            subtitle: 'Spotify 曲库接口需要登录后访问。完成后可同步已点赞歌曲、个人歌单、收藏专辑、Daily Mix、新碟动态与私人漫游 FM。'
          },
          {
            id: 'sp_login_chips',
            type: 'chips_bar',
            title: '选择登录方式',
            chips: LOGIN_METHODS.map(m => ({ id: 'sp_login_' + m.id, label: m.label, selected: false, actionId: 'startLogin', payload: { method: m.id } }))
          }
        ]
      };
    }

    const [playlists, made, whatsNew] = await Promise.all([
      fetchLibraryPlaylists().catch(() => []),
      fetchMadeForYou().catch(() => ({ shelves: [], dailyMixId: '' })),
      fetchWhatsNewAlbums().catch(() => [])
    ]);

    const blocks = [
      {
        id: 'sp_account_hero',
        type: 'hero_banner',
        items: [{
          id: 'sp_user',
          title: cred.nickname || 'Spotify 用户',
          subtitle: '已连接个人资料库 · 歌单 ' + playlists.length,
          coverUrl: cred.avatarUrl || null,
          actionId: 'openAccountPanel',
          payload: {},
          presentation: { coverShape: 'circle', badges: [{ text: 'Spotify' }] }
        }]
      },
      {
        id: 'sp_quick_chips',
        type: 'chips_bar',
        title: '快捷入口',
        chips: [
          { id: 'sp_liked', label: '已点赞的歌曲', selected: false, actionId: 'openLikedSongs', payload: {} },
          { id: 'sp_daily', label: '每日推荐 (Daily Mix)', selected: false, actionId: 'openDailyMix', payload: { playlistId: made.dailyMixId } },
          { id: 'sp_fm', label: '私人漫游 FM', selected: false, actionId: 'startPersonalFm', payload: {} },
          { id: 'sp_albums', label: '收藏专辑', selected: false, actionId: 'openCollectedAlbums', payload: {} },
          { id: 'sp_kids', label: '儿童专区', selected: false, actionId: 'openKids', payload: { mode: 'hot', page: 1 } }
        ]
      }
    ];

    for (let i = 0; i < Math.min(3, made.shelves.length); i++) {
      const sh = made.shelves[i];
      blocks.push({
        id: 'sp_made_' + i,
        type: 'horizontal_shelf',
        title: sh.title || '为你打造',
        items: sh.playlists.slice(0, 14).map(pl => ({
          id: 'made_' + pl.id,
          title: pl.name,
          subtitle: pl.author,
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: pl.actionPayload
        }))
      });
    }

    if (whatsNew.length) {
      blocks.push({
        id: 'sp_whats_new',
        type: 'horizontal_shelf',
        title: '关注歌手新碟',
        items: whatsNew.slice(0, 14).map(a => ({
          id: 'new_alb_' + a.id,
          title: a.name,
          subtitle: a.artist,
          coverUrl: a.coverUrl,
          actionId: 'openAlbum',
          payload: a.actionPayload
        }))
      });
    }

    if (playlists.length) {
      blocks.push({
        id: 'sp_my_playlists',
        type: 'dial_grid',
        title: '我的资料库歌单（' + playlists.length + '）',
        columns: 3,
        items: playlists.slice(0, 30).map(pl => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.trackCount ? pl.trackCount + ' 首' : pl.author,
          coverUrl: pl.coverUrl,
          actionId: pl.actionId || 'openPlaylist',
          payload: pl.actionPayload || { playlistId: pl.id, name: pl.name }
        }))
      });
    }

    return {
      id: 'sp_library_page',
      title: 'Spotify',
      subtitle: cred.nickname || '个人资料库',
      headerActions: [{ id: 'openAccountPanel', label: '账号管理', iconName: 'account' }],
      blocks
    };
  }

  // ====== 儿歌：仿「歌单广场」模式（排序 chips + 单一内容区 + 分页 chips，同 action 靠 payload 切换）======
  const sp_KIDS_PAGE_SIZE = 20;
  const sp_KIDS_SPECS = {
    hot: { type: 'song', query: '儿歌' },
    new: { type: 'song', query: '儿童歌曲' },
    songs: { type: 'song', query: '儿歌 热门' }
  };

  const SP_KIDS_TREND_INTERVAL_MS = 6 * 60 * 60 * 1000;
  async function sp_kidsTrend(page, items) {
    try {
      if (!host.storage || !host.storage.kvGet || !host.storage.kvSet) return;
      const now = Date.now();
      const key = 'sp_kids_trend_' + page;
      let prev = null;
      try { prev = JSON.parse((await host.storage.kvGet(key)) || 'null'); } catch (_) {}
      if (prev && Array.isArray(prev.ids) && now - Number(prev.ts || 0) >= SP_KIDS_TREND_INTERVAL_MS) {
        const idx = Object.create(null);
        for (let i = 0; i < prev.ids.length; i++) {
          if (idx[prev.ids[i]] === undefined) idx[prev.ids[i]] = i;
        }
        for (let i = 0; i < items.length; i++) {
          const old = idx[String(items[i].id)];
          if (old === undefined) items[i].trend = '\u65b0';
          else if (i < old) items[i].trend = '\u2191' + (old - i);
          else if (i > old) items[i].trend = '\u2193' + (i - old);
        }
      }
      try {
        host.storage.kvSet(key, JSON.stringify({ ts: now, ids: items.map(t => String(t.id)).slice(0, 60) }));
      } catch (_) {}
    } catch (_) {}
  }

  async function sp_kidsFetch(mode, page) {
    const spec = sp_KIDS_SPECS[mode] || sp_KIDS_SPECS.hot;
    const cacheKey = 'kids:' + mode + ':' + page;
    const cached = cachedKids[cacheKey];
    if (cached) return cached;
    let out = { list: [], hasMore: false, rawTracks: [] };
    try {
      const res = await globalThis.sollinPlugin.search({ query: spec.query, type: spec.type, page: page, limit: sp_KIDS_PAGE_SIZE }).catch(() => ({}));
      const isSong = spec.type === 'song';
      const raw = isSong ? ((res && res.tracks) || []) : ((res && res.playlists) || []);
      const list = isSong
        ? raw.map((t, i) => ({
            id: t.id, title: t.title, artist: t.artist, album: t.album,
            coverUrl: t.coverUrl, quality: t.quality,
            actionId: 'playKidsTrack', payload: { page: page, index: i }
          }))
        : raw.map((p) => ({
            id: p.id, title: p.name, artist: p.author, playCount: p.playCount,
            coverUrl: p.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: p.id, name: p.name, coverUrl: p.coverUrl, origin: 'kids' }
          }));
      out = {
        list: list,
        rawTracks: isSong ? raw : [],
        hasMore: !!(res && res.hasMore)
      };
    } catch (_) {}
    if (out.list && out.list.length && out.rawTracks && out.rawTracks.length) await sp_kidsTrend(page, out.list);
    cachedKids[cacheKey] = out;
    return out;
  }

  function sp_buildKidsPage(mode, page, data) {
    kidsState = { mode: mode || 'hot', page: Number(page || 1) };
    const list = (data && data.list) || [];
    const hasMore = !!(data && data.hasMore);
    const isSong = true;
    const labels = { hot: '最热儿歌', new: '最新儿歌', songs: '儿歌榜' };
    const modeLabel = labels[kidsState.mode] || labels.hot;
    // 快照趋势需间隔 6 小时以上的两次拉取才有基准：首次进入（无任何趋势徽章）时给出说明，避免误判为功能失效。
    const trendHint = kidsState.mode === 'songs' && !list.some((t) => t && t.trend)
      ? modeLabel + ' · 趋势徽章需隔 6 小时以上再次进入后显示'
      : modeLabel;
    const sortChips = {
      id: 'sp_kids_sort_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_hot', label: '最热儿歌', selected: kidsState.mode === 'hot', actionId: 'openKids', payload: { mode: 'hot', page: 1 } },
        { id: 'kids_new', label: '最新儿歌', selected: kidsState.mode === 'new', actionId: 'openKids', payload: { mode: 'new', page: 1 } },
        { id: 'kids_songs', label: '儿歌榜', selected: kidsState.mode === 'songs', actionId: 'openKids', payload: { mode: 'songs', page: 1 } }
      ]
    };
    const blocks = [
    {
      id: 'sp_kids_mode_chips',
      type: 'chips_bar',
      chips: [
        { id: 'kids_cur', label: '儿童专区 · 单曲', selected: true, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page } }
      ]
    },
      sortChips
    ];
    if (list.length) {
      if (isSong) {
        blocks.push({
          id: 'sp_kids_songs',
          type: 'ranked_list',
          title: modeLabel + '（第 ' + kidsState.page + ' 页）',
          items: list.map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
            coverUrl: t.coverUrl,
            actionId: 'playKidsTrack',
            payload: { page: kidsState.page, index: i },
            presentation: {
              rank: (kidsState.page - 1) * 20 + i + 1,
              badges: [].concat(
                t.trend ? [{ text: t.trend }] : [],
                t.quality ? [{ text: String(t.quality).toUpperCase() }] : []
              )
            }
          }))
        });
      } else {
        blocks.push({
          id: 'sp_kids_grid',
          type: 'dial_grid',
          title: modeLabel + '（第 ' + kidsState.page + ' 页）',
          columns: 3,
          items: list.map((p) => ({
            id: 'kpl_' + p.id,
            title: p.title,
            subtitle: p.playCount ? ('▶ ' + p.playCount) : p.artist,
            coverUrl: p.coverUrl,
            actionId: 'openPlaylist',
            payload: { playlistId: p.id, name: p.title, coverUrl: p.coverUrl, origin: 'kids' },
            presentation: { badges: p.playCount ? [{ text: '▶ ' + p.playCount }] : [] }
          }))
        });
      }
      const pager = [];
      if (kidsState.page > 1) {
        pager.push({ id: 'kids_prev', label: '← 上一页', selected: false, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page - 1 } });
      }
      pager.push({ id: 'kids_cur', label: '第 ' + kidsState.page + ' 页', selected: true, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page } });
      if (hasMore) {
        pager.push({ id: 'kids_next', label: '下一页 →', selected: false, actionId: 'openKids', payload: { mode: kidsState.mode, page: kidsState.page + 1 } });
      }
      blocks.push({ id: 'sp_kids_pager', type: 'chips_bar', chips: pager });
    } else {
      blocks.push({ id: 'sp_kids_empty', type: 'empty_state', title: '儿童专区内容暂不可用', subtitle: '请检查网络后重试' });
    }
    return {
      id: 'sp_kids_' + kidsState.mode + '_' + kidsState.page,
      title: 'Spotify 音乐 · 儿童专区',
      subtitle: trendHint,
      blocks: blocks
    };
  }
  globalThis.sollinPlugin = {
    account: accountApi,

    async onToggleFavorite(args) {
      const { cred } = await loadAccountWithRev();
      if (!cred || !cred.refreshToken) return null;
      if (cred.status === 'expired') {
        return { ok: false, cookieExpired: true, message: 'Spotify 登录态已失效，无法同步收藏，请重新登录' };
      }
      const track = (args && args.track) || {};
      const id = String((track.pluginExtra && track.pluginExtra.id) || track.id || '').replace(/^sp:/i, '').trim();
      const uri = uriOf('track', id);
      if (!uri) return { ok: false, message: '缺少 Spotify 曲目 ID' };
      try {
        await gql(args && args.isFavorite ? 'addToLibrary' : 'removeFromLibrary', { libraryItemUris: [uri] }, true);
        return { ok: true };
      } catch (e) {
        const msg = String((e && e.message) || e || '');
        if (/401|403|expired|invalid_grant|unauthorized|登录.*失效/i.test(msg)) {
          cred.status = 'expired';
          await saveAccount(cred).catch(() => {});
          return { ok: false, cookieExpired: true, message: 'Spotify 登录态已失效，无法同步收藏，请重新登录' };
        }
        return { ok: false, message: 'Spotify 收藏同步失败：' + msg };
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Math.min(50, Number((args && args.limit) || 25)));
      if (!q) return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };

      if (searchType === 'playlist' || searchType === 'songlist') {
        const linkedId = extractLinkedPlaylistId(q);
        if (!linkedId) return { playlists: [], total: 0, hasMore: false };
        try {
          const detail = await fetchPlaylistDetail(linkedId);
          return {
            playlists: [{
              id: detail.id,
              sourceId: SOURCE_ID,
              name: detail.name,
              author: detail.author,
              coverUrl: detail.coverUrl,
              trackCount: detail.tracks.length,
              actionId: 'openPlaylist',
              actionPayload: { playlistId: detail.id, name: detail.name, coverUrl: detail.coverUrl }
            }],
            total: 1,
            hasMore: false
          };
        } catch (_) {
          return { playlists: [], total: 0, hasMore: false };
        }
      }

      if (searchType !== 'song' && searchType !== 'all') {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }

      const { cred } = await loadAccountWithRev();
      if (!cred || !cred.refreshToken) {
        return { tracks: [], total: 0, hasMore: false };
      }
      const offset = (page - 1) * limit;
      const data = await gql('searchTracks', {
        searchTerm: q,
        offset,
        limit,
        includePreReleases: false,
        numberOfTopResults: 20,
        includeAudiobooks: true,
        includeAuthors: false
      });
      const rows = (data && data.searchV2 && data.searchV2.tracksV2 && Array.isArray(data.searchV2.tracksV2.items))
        ? data.searchV2.tracksV2.items
        : [];
      const seen = Object.create(null);
      const tracks = [];
      for (const row of rows) {
        const mapped = mapSong(row && row.item && row.item.data);
        if (!mapped || seen[mapped.id]) continue;
        seen[mapped.id] = true;
        tracks.push(mapped);
      }
      return { tracks, hasMore: rows.length >= limit };
    },

    async getLyrics(args) {
      const { cred } = await loadAccountWithRev();
      if (!cred || !cred.refreshToken) return null;
      const track = (args && args.track) || {};
      const id = String((track.pluginExtra && track.pluginExtra.id) || track.id || '').replace(/^sp:/i, '').trim();
      if (!ID_RE.test(id)) return null;
      try {
        const res = await authedFetch(
          SPCLIENT_URL + '/color-lyrics/v2/track/' + encodeURIComponent(id) + '?format=json&vocalRemoval=false&market=from_token',
          { method: 'GET', headers: { 'app-platform': 'WebPlayer' }, allow404: true }
        );
        if (res.statusCode === 404 || !res.body || !res.body.lyrics) return null;
        const lyr = res.body.lyrics;
        if (lyr.syncType !== 'LINE_SYNCED' || !Array.isArray(lyr.lines)) return null;
        const lines = [];
        for (const row of lyr.lines) {
          const words = String((row && row.words) || '').replace(/\s*\n\s*/g, ' ').trim();
          const at = Number(row && row.startTimeMs);
          if (!words || isNaN(at) || at < 0) continue;
          const mm = String(Math.floor(at / 60000)).padStart(2, '0');
          const ss = String(Math.floor((at % 60000) / 1000)).padStart(2, '0');
          const cc = String(Math.floor(at / 10) % 100).padStart(2, '0');
          lines.push('[' + mm + ':' + ss + '.' + cc + ']' + words);
        }
        if (!lines.length) return null;
        return { lyric: lines.join('\n') };
      } catch (_) {
        return null;
      }
    },

    async getHomeSections() {
      const { cred } = await loadAccountWithRev();
      if (!cred || !cred.refreshToken) return [];
      const sections = [];
      try {
        const made = await fetchMadeForYou();
        if (made.shelves.length && made.shelves[0].playlists.length) {
          sections.push({
            id: 'sp.made_for_you',
            type: 'horizontal_shelf',
            title: 'Spotify · ' + (made.shelves[0].title || '为你打造'),
            items: made.shelves[0].playlists.slice(0, 10).map(pl => ({
              id: 'sp_m_' + pl.id,
              title: pl.name,
              subtitle: pl.author,
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: pl.actionPayload,
              presentation: { badges: [{ text: 'Spotify' }] }
            }))
          });
        }
        if (made.dailyMixId) {
          const daily = await fetchPlaylistDetail(made.dailyMixId);
          cachedSpCollections.daily = daily.tracks;
          if (daily.tracks.length) {
            sections.push({
              id: 'sp.daily',
              type: 'horizontal_shelf',
              title: 'Spotify · Daily Mix',
              items: daily.tracks.slice(0, 10).map((t, i) => ({
                id: t.id,
                title: t.title,
                subtitle: t.artist,
                coverUrl: t.coverUrl,
                actionId: 'playCachedSp',
                payload: { key: 'daily', index: i },
                presentation: { badges: [{ text: 'SP' }] }
              }))
            });
          }
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage() {
      return buildLibraryPage();
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      if (actionId === 'openAccountPanel') return { openAccountPanel: true };
      if (actionId === 'startLogin') return startLoginFlow(payload.method || 'oauth');
      if (actionId === 'copySpotifyAuthUrl') {
        const raw = await host.storage.kvGet(PKCE_KV_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        const url = (parsed && parsed.authUrl) || String(payload.authUrl || '');
        if (!url) return { toast: '请重新发起 OAuth 登录' };
        if (host.clipboard && host.clipboard.copy) await host.clipboard.copy(url);
        return { toast: '已复制授权链接，请在系统浏览器打开并完成 Spotify 授权', copyText: url };
      }
      if (actionId === 'completeOAuthLogin') {
        const callbackUrl = String(payload.callbackUrl || '').trim();
        if (!callbackUrl) return { toast: '请粘贴浏览器跳转后的回调地址 (http://127.0.0.1:5588/login?code=...)' };
        const rawPkce = await host.storage.kvGet(PKCE_KV_KEY);
        const pkce = rawPkce ? JSON.parse(rawPkce) : null;
        if (!pkce || !pkce.verifier) return { toast: '授权会话已失效，请重新发起 OAuth 登录' };
        const q = parseQueryFromUrl(callbackUrl);
        if (q.error === 'access_denied') return { toast: '已取消 Spotify 授权' };
        if (!q.code) return { toast: '回调链接中缺少 code 参数，请确认粘贴了完整地址' };
        if (q.state && pkce.state && q.state !== pkce.state) return { toast: 'state 校验不匹配，请重新发起 OAuth 登录' };
        try {
          const tok = await exchangeToken({
            client_id: CLIENT_ID,
            grant_type: 'authorization_code',
            code: q.code,
            redirect_uri: REDIRECT_URI,
            code_verifier: pkce.verifier
          });
          if (!tok.refreshToken) return { toast: 'Spotify 未返回 refresh_token' };
          const base = {
            accessToken: tok.accessToken,
            refreshToken: tok.refreshToken,
            expiresAtMs: tok.expiresAtMs,
            status: 'healthy',
            lastVerifiedAt: nowSec(),
            lastRenewedAt: nowSec()
          };
          await saveAccount(base);
          const prof = await fetchProfile().catch(() => ({}));
          const hydrated = Object.assign(base, prof);
          await saveAccount(hydrated);
          host.storage.kvDelete(PKCE_KV_KEY);
          return { accountChanged: true, refreshView: true, toast: 'Spotify 登录成功：' + (hydrated.nickname || '已登录') };
        } catch (e) {
          return { toast: 'Spotify 授权换取令牌失败：' + String(e) };
        }
      }
      if (actionId === 'completeTokenLogin') {
        const raw = String(payload.token || '').trim();
        if (!raw) return { toast: '请输入 Spotify refresh_token 或令牌 JSON' };
        let rt = raw;
        if (raw.startsWith('{')) {
          try {
            const obj = JSON.parse(raw);
            rt = String(obj.refresh_token || obj.refreshToken || '').trim();
          } catch (_) {}
        }
        if (!rt) return { toast: '未找到有效的 refresh_token' };
        try {
          const tok = await exchangeToken({ client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: rt });
          const base = {
            accessToken: tok.accessToken,
            refreshToken: tok.refreshToken || rt,
            expiresAtMs: tok.expiresAtMs,
            status: 'healthy',
            lastVerifiedAt: nowSec(),
            lastRenewedAt: nowSec()
          };
          await saveAccount(base);
          const prof = await fetchProfile().catch(() => ({}));
          const hydrated = Object.assign(base, prof);
          await saveAccount(hydrated);
          return { accountChanged: true, refreshView: true, toast: 'Spotify 凭证已验证并保存：' + (hydrated.nickname || '已登录') };
        } catch (e) {
          return { toast: 'Refresh Token 校验失败：' + String(e) };
        }
      }
      if (actionId === 'openKids') {
        const mode = String(payload.mode || kidsState.mode || 'hot');
        const page = Math.max(1, Number(payload.page || 1));
        const data = await sp_kidsFetch(mode, page);
        return { page: sp_buildKidsPage(mode, page, data) };
      }
      if (actionId === 'playKidsTrack') {
        const page = Math.max(1, Number(payload.page || 1));
        const d = cachedKids['kids:songs:' + page];
        const tracks = (d && d.rawTracks) || [];
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openLikedSongs') {
        const tracks = await fetchLikedSongs(1000);
        cachedSpCollections.liked = tracks;
        return { page: buildTrackPage('sp_liked_page', 'Spotify · 已点赞的歌曲', '共 ' + tracks.length + ' 首', tracks, 'playCachedSp', { key: 'liked' }) };
      }
      if (actionId === 'openDailyMix') {
        let plId = String(payload.playlistId || '').trim();
        if (!plId) {
          const made = await fetchMadeForYou();
          plId = made.dailyMixId;
        }
        if (!plId) return { toast: '未在当前账号的 Made For You 中找到 Daily Mix' };
        const detail = await fetchPlaylistDetail(plId);
        cachedSpCollections.daily = detail.tracks;
        return { page: buildTrackPage('sp_daily_page', detail.name, 'Spotify 每日推荐 · 共 ' + detail.tracks.length + ' 首', detail.tracks, 'playCachedSp', { key: 'daily' }) };
      }
      if (actionId === 'startPersonalFm') {
        const tracks = await nextPersonalFmBatch();
        if (!tracks.length) return { toast: '暂未获取到私人漫游推荐，请先点赞几首歌曲' };
        return {
          playTracks: tracks,
          startIndex: 0,
          toast: 'Spotify 私人漫游 FM 已开始播放',
          queueContinuation: {
            sessionId: 'sp_fm_' + Date.now(),
            label: 'Spotify · 私人漫游 FM',
            nextBatchActionId: 'nextPersonalFmBatch',
            payload: {}
          }
        };
      }
      if (actionId === 'nextPersonalFmBatch') {
        const tracks = await nextPersonalFmBatch().catch(() => []);
        return { playTracks: tracks };
      }
      if (actionId === 'openCollectedAlbums') {
        const albums = await fetchLibraryAlbums();
        return {
          page: {
            id: 'sp_col_albums',
            title: 'Spotify · 收藏专辑',
            subtitle: '共 ' + albums.length + ' 张专辑',
            blocks: albums.length
              ? [{
                  id: 'sp_albums_grid',
                  type: 'dial_grid',
                  title: '收藏的专辑（' + albums.length + '）',
                  columns: 3,
                  items: albums.map(a => ({ id: 'alb_' + a.id, title: a.name, subtitle: a.artist, coverUrl: a.coverUrl, actionId: 'openAlbum', payload: a.actionPayload }))
                }]
              : [{ id: 'sp_alb_empty', type: 'empty_state', title: '暂无收藏专辑', subtitle: '在 Spotify 收藏专辑后会同步显示' }]
          }
        };
      }
      if (actionId === 'openPlaylist') {
        const id = String(payload.playlistId || payload.id || '').trim();
        if (!id) return {};
        const detail = await fetchPlaylistDetail(id, payload);
        cachedSpCollections['pl_' + id] = detail.tracks;
        return { page: buildTrackPage('sp_pl_' + id, detail.name, detail.author + ' · 共 ' + detail.tracks.length + ' 首', detail.tracks, 'playCachedSp', { key: 'pl_' + id }) };
      }
      if (actionId === 'openAlbum') {
        const id = String(payload.albumId || payload.id || '').trim();
        if (!id) return {};
        const detail = await fetchAlbumDetail(id, payload);
        cachedSpCollections['alb_' + id] = detail.tracks;
        return { page: buildTrackPage('sp_alb_' + id, detail.name, detail.artist + ' · 共 ' + detail.tracks.length + ' 首', detail.tracks, 'playCachedSp', { key: 'alb_' + id }) };
      }
      if (actionId === 'openArtist') {
        const id = String(payload.artistId || payload.id || '').trim();
        if (!id) return {};
        const detail = await fetchArtistDetail(id, payload);
        cachedSpCollections['art_' + id] = detail.tracks;
        return { page: buildTrackPage('sp_art_' + id, detail.name, 'Spotify 热门歌曲 · 共 ' + detail.tracks.length + ' 首', detail.tracks, 'playCachedSp', { key: 'art_' + id }) };
      }
      if (actionId === 'playCachedSp') {
        const list = cachedSpCollections[String(payload.key || '')] || [];
        return { playTracks: list, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const { cred } = await loadAccountWithRev();
      if (cred && cred.refreshToken) {
        const prof = await fetchProfile();
        return { ok: Boolean(prof.username), message: 'Spotify 已连接账号：' + prof.nickname };
      }
      return { ok: true, message: 'Spotify 插件已就绪（请先登录账号，或在歌单搜索粘贴公开歌单链接）' };
    }
  };
})();
;/* V3-UI (3.x 改版 UI 线): 官方风格首页头图（不含快捷入口）.
   Append-only patch: wraps the exported plugin object, never edits author business code.
   V10 (action error feedback) / V16 (page cache) intentionally NOT restored. */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p) return;
  var BRAND = {
  "id": "sp.brand",
  "type": "hero_banner",
  "items": [
    {
      "id": "sp_brand_item",
      "title": "Spotify · 听见好音乐",
      "subtitle": "Daily Mix · 私人漫游 · 收藏专辑",
      "actionId": "openAccountPanel",
      "payload": {},
      "presentation": {
        "badges": [
          {
            "text": "Spotify"
          }
        ]
      }
    }
  ]
};

  /* L1: official-style home header (quick-entry chips intentionally removed) */
  if (typeof p.getHomeSections === 'function' && !p.__v3HomeUi) {
    var rawHome = p.getHomeSections.bind(p);
    p.getHomeSections = async function () {
      var sections = await rawHome.apply(p, arguments);
      if (!Array.isArray(sections)) return sections;
      if (!sections.some(function (b) { return b && b.id === BRAND.id; })) {
        sections.unshift(BRAND);
      }
      return sections;
    };
    p.__v3HomeUi = true;
  }
})();

;/* V3-UI-POLISH: 专辑/歌单封面统一三列中卡片 + 超过 50 条的列表自动换页.
   换页由内置动作 v3uiPage 完成（仅改写返回的展示页，不改作者业务代码与原始索引）。 */
(function () {
  var p = globalThis.sollinPlugin;
  if (!p || p.__v3UiPolish) return;
  var PAGE_SIZE = 50;
  var PAGE_ACTION = 'v3uiPage';
  var MAX_ENTRIES = 24;
  var pageCache = new Map();
  var pageSeq = 0;

  function isCoverItem(it) {
    if (!it || typeof it !== 'object') return false;
    var a = String(it.actionId || '');
    if (/^open(?:Sub)?(?:Album|Playlist)s?$/i.test(a)) return true;
    var pl = it.payload && typeof it.payload === 'object' ? it.payload : null;
    if (pl && pl.index == null && /(?:album|playlist)/i.test(a) && (pl.albumId || pl.playlistId)) return true;
    return false;
  }
  function isCoverBlock(b) {
    var t = String(b.type || '');
    if (t !== 'dial_grid' && t !== 'horizontal_shelf' && t !== 'grouped_cards') return false;
    var items = Array.isArray(b.items) ? b.items : [];
    if (items.length) {
      var hits = 0;
      for (var i = 0; i < items.length; i++) if (isCoverItem(items[i])) hits++;
      if (hits >= Math.max(1, Math.ceil(items.length * 0.6))) return true;
    }
    if (t === 'dial_grid' && items.some(function (x) { return x && (x.coverUrl || x.cover); })) return true;
    var label = String(b.id || '') + ' ' + String(b.title || '');
    return /(?:专辑|歌单)/.test(label) || /(?:album|playlist)/i.test(label);
  }
  function normalizeBlock(b) {
    if (!b || typeof b !== 'object') return b;
    var t = String(b.type || '');
    if (t === 'dial_grid') {
      b.columns = 3;
    } else if ((t === 'horizontal_shelf' || t === 'grouped_cards') && isCoverBlock(b)) {
      b.type = 'dial_grid';
      b.columns = 3;
    }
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
