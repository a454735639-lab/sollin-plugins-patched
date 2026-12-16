/// <reference path="../sdk-types/index.d.ts" />
(function () {
  const SOURCE_ID = 'am';
  const APPLE_ORIGIN = 'https://music.apple.com';
  const API_ORIGIN = 'https://amp-api.music.apple.com';
  const DEFAULT_API_ORIGIN = '';
  const DEFAULT_STOREFRONT = 'cn';
  const DEFAULT_LOCALE = 'zh-CN';
  const TOKEN_TTL_MS = 45 * 60 * 1000;
  const STOREFRONTS = [
    { id: 'cn', label: '中国大陆' },
    { id: 'hk', label: '香港' },
    { id: 'tw', label: '台湾' },
    { id: 'us', label: '美国' },
    { id: 'jp', label: '日本' },
    { id: 'kr', label: '韩国' },
    { id: 'sg', label: '新加坡' },
    { id: 'gb', label: '英国' },
    { id: 'ca', label: '加拿大' },
    { id: 'au', label: '澳大利亚' },
    { id: 'de', label: '德国' },
    { id: 'fr', label: '法国' }
  ];
  const FEATURED_CHART_REGIONS = [
    { id: 'cn', label: '中国大陆' },
    { id: 'hk', label: '香港' },
    { id: 'tw', label: '台湾' },
    { id: 'us', label: '美国' },
    { id: 'jp', label: '日本' },
    { id: 'kr', label: '韩国' },
    { id: 'gb', label: '英国' },
    { id: 'sg', label: '新加坡' }
  ];
  const PLAYLIST_THEMES = [
    { id: 'all', label: '精选推荐', term: '' },
    { id: 'theme:华语', label: '华语', term: '华语' },
    { id: 'theme:粤语', label: '粤语', term: '粤语' },
    { id: 'theme:K-Pop', label: 'K-Pop', term: 'K-Pop' },
    { id: 'theme:日语', label: '日语', term: '日语' },
    { id: 'theme:欧美', label: '欧美', term: '欧美' },
    { id: 'theme:爵士', label: '爵士', term: '爵士' },
    { id: 'theme:古典', label: '古典', term: '古典' },
    { id: 'theme:电子', label: '电子', term: '电子' },
    { id: 'theme:嘻哈', label: '嘻哈', term: '嘻哈' },
    { id: 'theme:Lo-Fi', label: 'Lo-Fi', term: 'Lo-Fi' },
    { id: 'theme:健身', label: '健身', term: '健身' },
    { id: 'theme:睡眠', label: '睡眠', term: '睡眠' },
    { id: 'theme:学习', label: '学习', term: '学习' },
    { id: 'theme:儿歌', label: '儿歌', term: '儿歌' },
    { id: 'theme:圣诞', label: '圣诞', term: '圣诞' }
  ];
  const KV_PLAYLIST_THEME = 'am_playlist_theme_v1';

  const KV_STOREFRONT = 'storefront';
  const KV_TOKEN_CACHE = 'am_token_cache_v1';
  const KV_API_ORIGIN = 'apiOrigin';
  const SECRET_API_KEY = 'apiKey';

  const BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

  let tokenCache = null;
  let tokenInFlight = null;
  const cache = {
    playlists: Object.create(null),
    themePlaylists: Object.create(null),
    playlistDetails: Object.create(null),
    playlistStorefronts: Object.create(null),
    genres: Object.create(null),
    charts: Object.create(null),
    chartTracks: Object.create(null),
    albums: Object.create(null),
    artists: Object.create(null)
  };

  function getRegionLabel(sf) {
    for (let i = 0; i < STOREFRONTS.length; i++) {
      if (STOREFRONTS[i].id === sf) return STOREFRONTS[i].label;
    }
    return String(sf || 'cn').toUpperCase();
  }

  function getSelectedTheme() {
    const raw = String(host.storage.kvGet(KV_PLAYLIST_THEME) || 'all').trim();
    for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
      if (PLAYLIST_THEMES[i].id === raw) return raw;
    }
    return 'all';
  }

  function setSelectedTheme(themeId) {
    const raw = String(themeId || 'all').trim();
    for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
      if (PLAYLIST_THEMES[i].id === raw) {
        host.storage.kvSet(KV_PLAYLIST_THEME, raw);
        return raw;
      }
    }
    return getSelectedTheme();
  }

  function isValidStorefront(sf) {
    return /^[a-z]{2}$/.test(String(sf || '').trim().toLowerCase());
  }

  function getStorefront() {
    const raw = host.storage.kvGet(KV_STOREFRONT);
    const clean = String(raw || '').trim().toLowerCase();
    return isValidStorefront(clean) ? clean : DEFAULT_STOREFRONT;
  }

  function setStorefront(sf) {
    const clean = String(sf || '').trim().toLowerCase();
    if (isValidStorefront(clean)) {
      host.storage.kvSet(KV_STOREFRONT, clean);
      return clean;
    }
    return getStorefront();
  }

  function buildQuery(params) {
    if (!params || typeof params !== 'object') return '';
    const parts = [];
    const keys = Object.keys(params);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = params[k];
      if (v === undefined || v === null || v === '') continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.join('&');
  }

  function decodeBase64UrlJson(segment) {
    try {
      let b64 = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4 !== 0) b64 += '=';
      const bytes = host.utils.buffer.from(b64, 'base64');
      const text = host.utils.buffer.bufToString(bytes, 'utf8');
      return JSON.parse(text);
    } catch (_) {
      return null;
    }
  }

  function extractMainScriptUrl(html) {
    const match = /<script[^>]+src="(\/assets\/index[^"]+\.js)"/.exec(String(html || ''));
    if (!match || !match[1]) return null;
    const path = match[1].startsWith('/') ? match[1] : '/' + match[1];
    return APPLE_ORIGIN + path;
  }

  function extractDeveloperToken(scriptText) {
    const tokens = String(scriptText || '').match(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g);
    if (!tokens || !tokens.length) return null;
    for (let i = 0; i < tokens.length; i++) {
      const parts = tokens[i].split('.');
      if (parts.length !== 3) continue;
      const payload = decodeBase64UrlJson(parts[1]);
      if (payload && payload.iss === 'AMPWebPlay') {
        return tokens[i];
      }
    }
    return tokens[0];
  }

  function loadPersistedToken(sf) {
    if (tokenCache && tokenCache.storefront === sf && tokenCache.expiresAt > Date.now()) {
      return tokenCache;
    }
    try {
      const raw = host.storage.kvGet(KV_TOKEN_CACHE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.token && parsed.storefront === sf && Number(parsed.expiresAt || 0) > Date.now()) {
        tokenCache = parsed;
        return tokenCache;
      }
    } catch (_) {}
    return null;
  }

  function invalidateToken() {
    tokenCache = null;
    try {
      host.storage.kvDelete(KV_TOKEN_CACHE);
    } catch (_) {}
  }

  async function fetchDeveloperToken(sf) {
    const htmlResp = await host.net.request({
      url: APPLE_ORIGIN + '/' + sf + '/browse',
      method: 'GET',
      timeoutMs: 20000,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/javascript,*/*'
      }
    });
    if (htmlResp.statusCode >= 400 || !htmlResp.bodyText) {
      throw new Error('Apple Music 网页请求失败 (' + htmlResp.statusCode + ')');
    }
    const scriptUrl = extractMainScriptUrl(htmlResp.bodyText);
    if (!scriptUrl) {
      throw new Error('无法定位 Apple Music 网页主脚本');
    }
    const jsResp = await host.net.request({
      url: scriptUrl,
      method: 'GET',
      timeoutMs: 30000,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/javascript,*/*'
      }
    });
    if (jsResp.statusCode >= 400 || !jsResp.bodyText) {
      throw new Error('Apple Music 主脚本加载失败 (' + jsResp.statusCode + ')');
    }
    const token = extractDeveloperToken(jsResp.bodyText);
    if (!token) {
      throw new Error('无法从 Apple Music 网页脚本提取开发者令牌');
    }
    const entry = {
      token,
      storefront: sf,
      expiresAt: Date.now() + TOKEN_TTL_MS
    };
    tokenCache = entry;
    try {
      host.storage.kvSet(KV_TOKEN_CACHE, JSON.stringify(entry));
    } catch (_) {}
    return entry;
  }

  async function ensureToken(sf, forceRefresh) {
    if (!forceRefresh) {
      const existing = loadPersistedToken(sf);
      if (existing) return existing.token;
    }
    if (tokenInFlight && tokenInFlight.storefront === sf) {
      const entry = await tokenInFlight.promise;
      return entry.token;
    }
    const promise = fetchDeveloperToken(sf).finally(function () {
      if (tokenInFlight && tokenInFlight.promise === promise) {
        tokenInFlight = null;
      }
    });
    tokenInFlight = { storefront: sf, promise };
    const entry = await promise;
    return entry.token;
  }

  async function catalogGet(sf, path, query, retry) {
    const token = await ensureToken(sf, Boolean(retry));
    const qs = buildQuery(query);
    const url = API_ORIGIN + path + (qs ? '?' + qs : '');
    const resp = await host.net.request({
      url,
      method: 'GET',
      timeoutMs: 20000,
      headers: {
        Authorization: 'Bearer ' + token,
        Origin: APPLE_ORIGIN,
        Referer: APPLE_ORIGIN + '/',
        'User-Agent': BROWSER_UA,
        Accept: 'application/json'
      }
    });
    if ((resp.statusCode === 401 || resp.statusCode === 403) && !retry) {
      invalidateToken();
      return catalogGet(sf, path, query, true);
    }
    if (resp.statusCode === 404) {
      throw new Error('Apple Music 未找到该内容 (404)');
    }
    if (resp.statusCode >= 400) {
      throw new Error('Apple Music 接口请求失败 (' + resp.statusCode + ')');
    }
    if (resp.body && typeof resp.body === 'object') return resp.body;
    try {
      return JSON.parse(resp.bodyText || '{}');
    } catch (_) {
      throw new Error('Apple Music 返回了无效的 JSON 响应');
    }
  }

  function artworkUrl(artwork, size) {
    if (!artwork || !artwork.url) return null;
    const s = String(size || 600);
    return String(artwork.url).replace(/\{w\}/g, s).replace(/\{h\}/g, s);
  }

  function mapSong(song, sf) {
    const attrs = (song && song.attributes) || {};
    const id = String((song && song.id) || '');
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(attrs.name || '未知歌曲'),
      artist: String(attrs.artistName || '未知歌手'),
      album: String(attrs.albumName || ''),
      durationMs: Number(attrs.durationInMillis || 0),
      coverUrl: artworkUrl(attrs.artwork, 600),
      quality: 'flac',
      pluginExtra: {
        id: id,
        songmid: id,
        songId: id,
        trackId: id,
        track_id: id,
        storefront: sf || getStorefront(),
        isrc: attrs.isrc || '',
        albumName: attrs.albumName || ''
      }
    };
  }

  function mapAlbum(album) {
    const attrs = (album && album.attributes) || {};
    const id = String((album && album.id) || '');
    const name = String(attrs.name || '未知专辑');
    const artist = String(attrs.artistName || '');
    const coverUrl = artworkUrl(attrs.artwork, 600);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      artist,
      coverUrl,
      songCount: Number(attrs.trackCount || 0) || null,
      publishTime: attrs.releaseDate || null,
      actionId: 'openAlbum',
      actionPayload: { albumId: id, name, artist, coverUrl }
    };
  }

  function mapArtist(artist) {
    const attrs = (artist && artist.attributes) || {};
    const id = String((artist && artist.id) || '');
    const name = String(attrs.name || '未知歌手');
    const coverUrl = artworkUrl(attrs.artwork, 600);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      coverUrl,
      actionId: 'openArtist',
      actionPayload: { artistId: id, name, coverUrl }
    };
  }

  function mapPlaylist(pl, sf) {
    const attrs = (pl && pl.attributes) || {};
    const id = String((pl && pl.id) || '');
    const storefront = sf || getStorefront();
    if (id && storefront) {
      cache.playlistStorefronts[id] = storefront;
    }
    const name = String(attrs.name || '未命名歌单');
    const coverUrl = artworkUrl(attrs.artwork, 600);
    const author = String(attrs.curatorName || 'Apple Music');
    const desc = (attrs.description && (attrs.description.standard || attrs.description.short)) || '';
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author,
      coverUrl,
      trackCount: Number(attrs.trackCount || 0) || null,
      description: desc || null,
      actionId: 'openPlaylist',
      actionPayload: { playlistId: id, storefront, name, coverUrl, author, description: desc }
    };
  }

  async function fetchFeaturedPlaylists(sf) {
    if (cache.playlists[sf] && cache.playlists[sf].expiresAt > Date.now()) {
      return cache.playlists[sf].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/charts', {
      types: 'playlists',
      limit: 30,
      l: DEFAULT_LOCALE
    });
    const groups = (body.results && body.results.playlists) || [];
    const items = [];
    const seen = Object.create(null);
    for (let i = 0; i < groups.length; i++) {
      const list = (groups[i] && groups[i].data) || [];
      for (let j = 0; j < list.length; j++) {
        const pl = mapPlaylist(list[j], sf);
        if (!pl.id || seen[pl.id]) continue;
        seen[pl.id] = true;
        items.push(pl);
      }
    }
    cache.playlists[sf] = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchThemePlaylists(sf, themeId) {
    if (!themeId || themeId === 'all') {
      return fetchFeaturedPlaylists(sf);
    }
    const term = String(themeId).replace(/^theme:/, '').trim();
    if (!term) return fetchFeaturedPlaylists(sf);
    const key = sf + ':' + term;
    if (cache.themePlaylists[key] && cache.themePlaylists[key].expiresAt > Date.now()) {
      return cache.themePlaylists[key].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/search', {
      term,
      types: 'playlists',
      limit: 25,
      l: DEFAULT_LOCALE
    });
    const list = (body.results && body.results.playlists && body.results.playlists.data) || [];
    const items = [];
    const seen = Object.create(null);
    for (let i = 0; i < list.length; i++) {
      const pl = mapPlaylist(list[i], sf);
      if (!pl.id || seen[pl.id]) continue;
      seen[pl.id] = true;
      items.push(pl);
    }
    cache.themePlaylists[key] = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchGenres(sf) {
    if (cache.genres[sf] && cache.genres[sf].expiresAt > Date.now()) {
      return cache.genres[sf].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/genres', {
      limit: 50,
      l: DEFAULT_LOCALE
    });
    const rows = Array.isArray(body && body.data) ? body.data : [];
    const items = [];
    for (let i = 0; i < rows.length; i++) {
      const g = rows[i];
      const id = String((g && g.id) || '').trim();
      const name = String((g && g.attributes && g.attributes.name) || '').trim();
      // Genre 34 is the root "Music" genre equivalent to overall chart
      if (!id || id === '34' || !name) continue;
      items.push({ id, name });
    }
    cache.genres[sf] = { items, expiresAt: Date.now() + 30 * 60 * 1000 };
    return items;
  }

  async function fetchPlaylistDetail(sf, playlistId, metaHint) {
    let rawId = String(playlistId || '').trim();
    let explicitSf = '';
    if (rawId.length > 3 && rawId[2] === ':' && isValidStorefront(rawId.slice(0, 2))) {
      explicitSf = rawId.slice(0, 2).toLowerCase();
      rawId = rawId.slice(3).trim();
    }
    const primarySf = explicitSf || cache.playlistStorefronts[rawId] || sf || getStorefront();
    const key = primarySf + ':' + rawId;
    if (cache.playlistDetails[key] && cache.playlistDetails[key].expiresAt > Date.now()) {
      return cache.playlistDetails[key].data;
    }
    async function loadFor(targetSf) {
      const [metaResp, tracksResp] = await Promise.all([
        catalogGet(targetSf, '/v1/catalog/' + targetSf + '/playlists/' + encodeURIComponent(rawId), {
          l: DEFAULT_LOCALE
        }).catch(function () {
          return null;
        }),
        catalogGet(targetSf, '/v1/catalog/' + targetSf + '/playlists/' + encodeURIComponent(rawId) + '/tracks', {
          offset: 0,
          limit: 100,
          l: DEFAULT_LOCALE
        })
      ]);
      const rawMeta = metaResp && metaResp.data && metaResp.data[0];
      const attrs = (rawMeta && rawMeta.attributes) || {};
      const rawTracks = (tracksResp && tracksResp.data) || [];
      const tracks = rawTracks.map(function (song) { return mapSong(song, targetSf); });
      return {
        id: rawId,
        name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 歌单'),
        author: String(attrs.curatorName || (metaHint && metaHint.author) || 'Apple Music'),
        description: String((attrs.description && (attrs.description.standard || attrs.description.short)) || (metaHint && metaHint.description) || ''),
        coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
        tracks
      };
    }
    let data;
    try {
      data = await loadFor(primarySf);
    } catch (err) {
      if (primarySf !== 'us' && String(err && err.message || '').indexOf('404') >= 0) {
        data = await loadFor('us');
      } else {
        throw err;
      }
    }
    cache.playlistDetails[key] = { data, expiresAt: Date.now() + 10 * 60 * 1000 };
    return data;
  }

  async function fetchCharts(sf) {
    if (cache.charts[sf] && cache.charts[sf].expiresAt > Date.now()) {
      return cache.charts[sf].items;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/charts', {
      types: 'songs',
      chart: 'most-played',
      limit: 50,
      l: DEFAULT_LOCALE
    });
    const groups = (body.results && body.results.songs) || [];
    const items = [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (!g || !Array.isArray(g.data) || !g.data.length) continue;
      const chartId = String(g.chart || 'most-played');
      const tracks = g.data.map(function (song) { return mapSong(song, sf); });
      cache.chartTracks[sf + ':' + chartId + ':'] = {
        name: String(g.name || chartId),
        tracks,
        expiresAt: Date.now() + 10 * 60 * 1000
      };
      items.push({
        chartId,
        name: String(g.name || chartId),
        coverUrl: tracks[0] ? tracks[0].coverUrl : null,
        tracks
      });
    }
    cache.charts[sf] = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchChartTracks(sf, chartId, genreId) {
    const cleanGenre = String(genreId || '').trim();
    const cleanChart = String(chartId || 'most-played').trim() || 'most-played';
    const key = sf + ':' + cleanChart + ':' + cleanGenre;
    if (cache.chartTracks[key] && cache.chartTracks[key].expiresAt > Date.now()) {
      return cache.chartTracks[key];
    }
    const query = {
      types: 'songs',
      chart: cleanChart,
      limit: 100,
      l: DEFAULT_LOCALE
    };
    if (cleanGenre) query.genre = cleanGenre;
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/charts', query);
    const groups = (body.results && body.results.songs) || [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g && Array.isArray(g.data) && g.data.length) {
        const res = {
          name: String(g.name || cleanChart),
          tracks: g.data.map(function (song) { return mapSong(song, sf); }),
          expiresAt: Date.now() + 10 * 60 * 1000
        };
        cache.chartTracks[key] = res;
        return res;
      }
    }
    return { name: cleanChart, tracks: [] };
  }

  async function fetchAlbumDetail(sf, albumId, metaHint) {
    const key = sf + ':' + albumId;
    if (cache.albums[key] && cache.albums[key].expiresAt > Date.now()) {
      return cache.albums[key].data;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/albums/' + encodeURIComponent(albumId), {
      include: 'tracks'
    });
    const rawAlbum = body && body.data && body.data[0];
    const attrs = (rawAlbum && rawAlbum.attributes) || {};
    const rawTracks = (rawAlbum && rawAlbum.relationships && rawAlbum.relationships.tracks && rawAlbum.relationships.tracks.data) ||
      (body.relationships && body.relationships.tracks && body.relationships.tracks.data) || [];
    const tracks = rawTracks.map(function (song) { return mapSong(song, sf); });
    const data = {
      id: albumId,
      name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 专辑'),
      artist: String(attrs.artistName || (metaHint && metaHint.artist) || ''),
      coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
      tracks
    };
    cache.albums[key] = { data, expiresAt: Date.now() + 10 * 60 * 1000 };
    return data;
  }

  async function fetchArtistDetail(sf, artistId, metaHint) {
    const key = sf + ':' + artistId;
    if (cache.artists[key] && cache.artists[key].expiresAt > Date.now()) {
      return cache.artists[key].data;
    }
    const body = await catalogGet(sf, '/v1/catalog/' + sf + '/artists/' + encodeURIComponent(artistId), {
      include: 'songs',
      limit: 30
    });
    const rawArtist = body && body.data && body.data[0];
    const attrs = (rawArtist && rawArtist.attributes) || {};
    const rawSongs = (rawArtist && rawArtist.relationships && rawArtist.relationships.songs && rawArtist.relationships.songs.data) ||
      (body.relationships && body.relationships.songs && body.relationships.songs.data) || [];
    const tracks = rawSongs.map(function (song) { return mapSong(song, sf); });
    const data = {
      id: artistId,
      name: String(attrs.name || (metaHint && metaHint.name) || 'Apple Music 歌手'),
      coverUrl: artworkUrl(attrs.artwork, 600) || (metaHint && metaHint.coverUrl) || null,
      tracks
    };
    cache.artists[key] = { data, expiresAt: Date.now() + 10 * 60 * 1000 };
    return data;
  }

  // ---------------------------------------------------------------------------
  // TTML -> LRC / LXLYRIC Parser (via host.utils.xml.parse)
  // ---------------------------------------------------------------------------

  function localName(tag) {
    const s = String(tag || '');
    const idx = s.indexOf(':');
    return (idx >= 0 ? s.slice(idx + 1) : s).toLowerCase();
  }

  function getAttr(node, name) {
    if (!node || !node.attributes) return undefined;
    if (Object.prototype.hasOwnProperty.call(node.attributes, name)) {
      return node.attributes[name];
    }
    const target = localName(name);
    const keys = Object.keys(node.attributes);
    for (let i = 0; i < keys.length; i++) {
      if (localName(keys[i]) === target) return node.attributes[keys[i]];
    }
    return undefined;
  }

  function collectText(node) {
    if (!node) return '';
    let out = node.text ? String(node.text) : '';
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      out += collectText(children[i]);
    }
    return out;
  }

  function nodeLocalName(node) {
    return localName((node && (node.name || node.tag)) || '');
  }

  function findDescendants(node, targetLocalName, out) {
    const list = out || [];
    if (!node) return list;
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (nodeLocalName(child) === targetLocalName) {
        list.push(child);
      }
      findDescendants(child, targetLocalName, list);
    }
    return list;
  }

  function parseTtmlTimeMs(raw) {
    if (raw === undefined || raw === null) return null;
    const val = String(raw).trim();
    if (!val) return null;
    const clock = /^(?:(\d+):)?(\d+):([0-5]?\d(?:\.\d+)?)$/.exec(val);
    if (clock) {
      const h = Number(clock[1] || 0);
      const m = Number(clock[2]);
      const s = Number(clock[3]);
      return Math.round((h * 3600 + m * 60 + s) * 1000);
    }
    const offset = /^(\d+(?:\.\d+)?|\.\d+)(ms|s|m|h)?$/.exec(val);
    if (offset) {
      const num = Number(offset[1]);
      const unit = offset[2] || 's';
      const mult = unit === 'ms' ? 1 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 1000;
      return Math.round(num * mult);
    }
    return null;
  }

  function formatLrcTag(ms) {
    const totalMs = Math.max(0, Math.round(ms));
    const min = Math.floor(totalMs / 60000);
    const sec = Math.floor((totalMs % 60000) / 1000);
    const cs = Math.floor((totalMs % 1000) / 10);
    const mm = min < 10 ? '0' + min : String(min);
    const ss = sec < 10 ? '0' + sec : String(sec);
    const xx = cs < 10 ? '0' + cs : String(cs);
    return '[' + mm + ':' + ss + '.' + xx + ']';
  }

  function parseTtmlToPayload(ttmlText) {
    const input = String(ttmlText || '').replace(/^\uFEFF/, '').trim();
    if (!input) return null;
    let root;
    try {
      root = host.utils.xml.parse(input);
    } catch (_) {
      return null;
    }
    if (!root) return null;

    const transByKey = Object.create(null);
    const romanByKey = Object.create(null);

    const translationsNodes = findDescendants(root, 'translations');
    for (let i = 0; i < translationsNodes.length; i++) {
      const textNodes = findDescendants(translationsNodes[i], 'text');
      for (let j = 0; j < textNodes.length; j++) {
        const key = getAttr(textNodes[j], 'for');
        const txt = collectText(textNodes[j]).trim();
        if (key && txt && !transByKey[key]) transByKey[key] = txt;
      }
    }

    const translitNodes = findDescendants(root, 'transliterations');
    for (let i = 0; i < translitNodes.length; i++) {
      const textNodes = findDescendants(translitNodes[i], 'text');
      for (let j = 0; j < textNodes.length; j++) {
        const key = getAttr(textNodes[j], 'for');
        const txt = collectText(textNodes[j]).trim();
        if (key && txt && !romanByKey[key]) romanByKey[key] = txt;
      }
    }

    const paragraphs = findDescendants(root, 'p');
    if (!paragraphs.length) return null;

    const lrcLines = [];
    const tLrcLines = [];
    const rLrcLines = [];
    const lxLines = [];
    let hasWordSync = false;

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      const pKey = getAttr(p, 'key');
      const pBegin = parseTtmlTimeMs(getAttr(p, 'begin'));
      const pEnd = parseTtmlTimeMs(getAttr(p, 'end'));

      const spans = p.children || [];
      const wordSpans = [];
      let inlineTrans = '';
      let inlineRoman = '';

      for (let j = 0; j < spans.length; j++) {
        const sp = spans[j];
        if (nodeLocalName(sp) !== 'span') continue;
        const role = getAttr(sp, 'role');
        if (role === 'x-translation') {
          const t = collectText(sp).trim();
          if (t) inlineTrans = t;
          continue;
        }
        if (role === 'x-roman') {
          const r = collectText(sp).trim();
          if (r) inlineRoman = r;
          continue;
        }
        if (role === 'x-bg') continue;
        const wBegin = parseTtmlTimeMs(getAttr(sp, 'begin'));
        const wEnd = parseTtmlTimeMs(getAttr(sp, 'end'));
        const wText = collectText(sp);
        if (wBegin !== null && wText) {
          wordSpans.push({
            text: wText,
            begin: wBegin,
            end: wEnd !== null && wEnd >= wBegin ? wEnd : null
          });
        }
      }

      const lineStart = pBegin !== null ? pBegin : (wordSpans.length ? wordSpans[0].begin : null);
      if (lineStart === null) {
        const plain = collectText(p).trim();
        if (plain) lrcLines.push('[00:00.00]' + plain);
        continue;
      }

      let lineText = '';
      if (wordSpans.length) {
        lineText = wordSpans.map(function (w) { return w.text; }).join('').trim();
      } else {
        lineText = (p.text ? String(p.text) : collectText(p)).trim();
      }
      if (!lineText) continue;

      const tag = formatLrcTag(lineStart);
      lrcLines.push(tag + lineText);

      const trans = inlineTrans || (pKey && transByKey[pKey]) || '';
      if (trans) tLrcLines.push(tag + trans);

      const roman = inlineRoman || (pKey && romanByKey[pKey]) || '';
      if (roman) rLrcLines.push(tag + roman);

      if (wordSpans.length > 1) {
        hasWordSync = true;
        const lastEnd = wordSpans[wordSpans.length - 1].end;
        const lineEnd = pEnd !== null ? pEnd : (lastEnd !== null ? lastEnd : lineStart + 1000);
        const lineDur = Math.max(100, lineEnd - lineStart);
        let lx = '[' + lineStart + ',' + lineDur + ']';
        for (let k = 0; k < wordSpans.length; k++) {
          const w = wordSpans[k];
          const nextBegin = k + 1 < wordSpans.length ? wordSpans[k + 1].begin : lineEnd;
          const wEnd = w.end !== null ? w.end : Math.max(w.begin + 100, nextBegin);
          const relOffset = Math.max(0, w.begin - lineStart);
          const wDur = Math.max(20, wEnd - w.begin);
          lx += '<' + relOffset + ',' + wDur + ',0>' + w.text;
        }
        lxLines.push(lx);
      }
    }

    if (!lrcLines.length) return null;
    const out = { lyric: lrcLines.join('\n') };
    if (tLrcLines.length) out.tlyric = tLrcLines.join('\n');
    if (rLrcLines.length) out.rlyric = rLrcLines.join('\n');
    if (hasWordSync && lxLines.length) out.lxlyric = lxLines.join('\n');
    return out;
  }

  async function fetchCardLyricFallback(songId) {
    let apiKey = '';
    try {
      apiKey = String((await host.storage.secretGet(SECRET_API_KEY)) || '').trim();
    } catch (_) {}
    if (!apiKey) return null;

    const rawOrigin = String(host.storage.kvGet(KV_API_ORIGIN) || DEFAULT_API_ORIGIN).trim();
    const origin = rawOrigin.replace(/\/+$/, '');
    if (!origin) return null;
    try {
      const resp = await host.net.request({
        url: origin + '/api/music/lyric',
        method: 'POST',
        timeoutMs: 30000,
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'x-api-key': apiKey
        },
        body: { source: 'am', musicId: songId }
      });
      if (resp.statusCode >= 400) return null;
      const envelope = (resp.body && typeof resp.body === 'object') ? resp.body : JSON.parse(resp.bodyText || '{}');
      if (envelope.code !== undefined && envelope.code !== 200) return null;
      const ttml = envelope.data && (envelope.data.lyric || envelope.data.ttml);
      return typeof ttml === 'string' && ttml.trim() ? ttml : null;
    } catch (_) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // SDUI Page Builders
  // ---------------------------------------------------------------------------

  function buildTrackCollectionPage(id, title, subtitle, tracks, playActionId, extraPayload) {
    return {
      id,
      title,
      subtitle,
      headerActions: tracks.length
        ? [
            {
              id: playActionId,
              label: '播放全部',
              iconName: 'play_fill',
              isPrimary: true,
              payload: Object.assign({ index: 0 }, extraPayload || {})
            }
          ]
        : [],
      blocks: tracks.length
        ? [
            {
              id: id + '_list',
              type: 'media_list',
              items: tracks.map(function (t, idx) {
                return {
                  id: t.id,
                  title: t.title,
                  subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
                  coverUrl: t.coverUrl,
                  actionId: playActionId,
                  payload: Object.assign({ index: idx }, extraPayload || {}),
                  presentation: {
                    rank: idx + 1,
                    badges: [{ text: 'AM' }]
                  }
                };
              })
            }
          ]
        : [
            {
              id: id + '_empty',
              type: 'empty_state',
              title: '暂无曲目',
              subtitle: '当前列表没有可展示的歌曲'
            }
          ]
    };
  }

  function buildLibraryRootPage(sf, themeId, playlists, charts, genres) {
    const sfChips = STOREFRONTS.map(function (item) {
      return {
        id: item.id,
        label: item.label + ' (' + item.id.toUpperCase() + ')',
        selected: item.id === sf,
        actionId: 'switchStorefront',
        payload: { storefront: item.id }
      };
    });

    const themeChips = PLAYLIST_THEMES.map(function (item) {
      return {
        id: item.id,
        label: item.label,
        selected: item.id === themeId,
        actionId: 'switchTheme',
        payload: { storefront: sf, themeId: item.id }
      };
    });

    const blocks = [
      {
        id: 'am_storefront_chips',
        type: 'chips_bar',
        title: '曲库地区 (' + getRegionLabel(sf) + ')',
        chips: sfChips
      },
      {
        id: 'am_theme_chips',
        type: 'chips_bar',
        title: '歌单广场主题',
        chips: themeChips
      }
    ];

    if (playlists && playlists.length) {
      let themeLabel = '精选歌单';
      for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
        if (PLAYLIST_THEMES[i].id === themeId) {
          themeLabel = themeId === 'all'
            ? (getRegionLabel(sf) + ' · 精选歌单')
            : ('歌单广场 · ' + PLAYLIST_THEMES[i].label);
          break;
        }
      }
      blocks.push({
        id: 'am_featured_playlists',
        type: 'horizontal_shelf',
        title: themeLabel,
        items: playlists.slice(0, 24).map(function (pl) {
          return {
            id: 'pl_' + pl.id,
            title: pl.name,
            subtitle: pl.author || 'Apple Music',
            coverUrl: pl.coverUrl,
            actionId: 'openPlaylist',
            payload: pl.actionPayload,
            presentation: { badges: [{ text: '歌单' }] }
          };
        })
      });
    }

    const regionBoardItems = FEATURED_CHART_REGIONS.map(function (r) {
      const matchedCover = r.id === sf && charts && charts[0] ? charts[0].coverUrl : null;
      return {
        id: 'am_region_board_' + r.id,
        title: r.id === sf ? (r.label + '热门歌曲榜') : (r.label + '热门歌曲'),
        subtitle: 'Apple Music ' + r.id.toUpperCase() + ' Top 100',
        coverUrl: matchedCover,
        actionId: 'openBoard',
        payload: {
          storefront: r.id,
          chartId: 'most-played',
          name: r.label + '热门歌曲榜'
        },
        presentation: { badges: [{ text: r.id.toUpperCase() }] }
      };
    });

    blocks.push({
      id: 'am_regional_boards',
      type: 'grouped_cards',
      title: '全球地区热门榜',
      columns: 2,
      items: regionBoardItems
    });

    if (genres && genres.length) {
      blocks.push({
        id: 'am_genre_boards',
        type: 'grouped_cards',
        title: getRegionLabel(sf) + ' · 官方流派排行榜',
        columns: 2,
        items: genres.slice(0, 24).map(function (g) {
          return {
            id: 'am_genre_' + sf + '_' + g.id,
            title: g.name + '榜',
            subtitle: getRegionLabel(sf) + '官方分类榜',
            actionId: 'openBoard',
            payload: {
              storefront: sf,
              chartId: 'most-played',
              genreId: g.id,
              name: g.name + '榜'
            },
            presentation: { badges: [{ text: '流派榜' }] }
          };
        })
      });
    } else if (charts && charts.length) {
      blocks.push({
        id: 'am_charts_grid',
        type: 'grouped_cards',
        title: '官方排行榜',
        columns: 2,
        items: charts.map(function (ch) {
          return {
            id: 'chart_' + ch.chartId,
            title: ch.name,
            subtitle: '共 ' + ch.tracks.length + ' 首',
            coverUrl: ch.coverUrl,
            actionId: 'openBoard',
            payload: { storefront: sf, chartId: ch.chartId, name: ch.name },
            presentation: { badges: [{ text: '榜单' }] }
          };
        })
      });
    }

    return {
      id: 'am_library_' + sf + '_' + themeId,
      title: 'Apple Music',
      subtitle: getRegionLabel(sf) + ' (' + sf.toUpperCase() + ')',
      blocks
    };
  }

  async function resolveStreamViaCardKey(args) {
    let apiKey = '';
    try {
      apiKey = String((await host.storage.secretGet(SECRET_API_KEY)) || '').trim();
    } catch (_) {}
    if (!apiKey) return null;

    const origin = String(host.storage.kvGet(KV_API_ORIGIN) || DEFAULT_API_ORIGIN)
      .trim()
      .replace(/\/+$/, '');
    if (!origin) return null;
    const track = (args && args.track) || {};
    const extra = track.pluginExtra || {};
    const songId = String(
      (args && args.songId) ||
        extra.songmid ||
        extra.songId ||
        extra.trackId ||
        track.songId ||
        track.id ||
        ''
    )
      .replace(/^am:/i, '')
      .trim();
    if (!songId) return null;

    const qualityOrder = ['hires', 'flac24bit', 'flac', '320k', '128k'];
    const reqQ = String((args && args.quality) || 'flac').trim().toLowerCase();
    const explicitQuality = Boolean(args && args.explicitQuality);
    const backgroundMode = Boolean(args && args.backgroundMode);
    const candidates = [];
    if (explicitQuality || backgroundMode) {
      candidates.push(reqQ);
    } else {
      const idx = qualityOrder.indexOf(reqQ);
      if (idx >= 0) {
        for (let i = idx; i < qualityOrder.length; i++) candidates.push(qualityOrder[i]);
      } else {
        candidates.push(reqQ, ...qualityOrder);
      }
    }

    for (let i = 0; i < candidates.length; i++) {
      const q = candidates[i];
      const reqUrl =
        origin +
        '/api/music/url?source=am&songId=' +
        encodeURIComponent(songId) +
        '&quality=' +
        encodeURIComponent(q) +
        '&key=' +
        encodeURIComponent(apiKey);
      try {
        const resp = await host.net.request({
          url: reqUrl,
          method: 'GET',
          timeoutMs: backgroundMode ? 6000 : 15000,
          headers: {
            Accept: 'application/json',
            'x-api-key': apiKey
          }
        });
        if (resp.statusCode < 200 || resp.statusCode >= 300) {
          if (resp.statusCode === 401 || resp.statusCode === 403) return null;
          continue;
        }
        let body = resp.body;
        if (!body || typeof body !== 'object') {
          try { body = JSON.parse(resp.bodyText || '{}'); } catch (_) { body = null; }
        }
        if (!body || (body.code !== undefined && Number(body.code) >= 400)) continue;
        const payload = body.data && typeof body.data === 'object' ? body.data : body;
        const playUrl = String(
          typeof body.data === 'string'
            ? body.data
            : (payload.url || payload.hlsPlaylistUrl || payload.m3u8 || '')
        ).trim();
        if (!/^https?:\/\//i.test(playUrl)) continue;
        const keyEndpoint = String(
          payload.keyEndpoint || payload.key_endpoint || ''
        ).trim();
        const isHls =
          String(payload.kind || '').toLowerCase() === 'hls' ||
          /\.m3u8(\?|$)/i.test(playUrl) ||
          Boolean(keyEndpoint);
        const out = {
          url: playUrl,
          headers: payload.headers && typeof payload.headers === 'object' ? payload.headers : {},
          quality: String(payload.quality || q),
          requestedQuality: reqQ,
          wasQualityFallback: String(payload.quality || q).toLowerCase() !== reqQ,
          cacheKey: 'am_' + songId + '_' + q
        };
        if (isHls) {
          out.encryption = {
            scheme: 'apple-hls',
            adamId: String(payload.adamId || payload.adam_id || songId),
            keyEndpoint: keyEndpoint || (origin + '/api/music/key'),
            apiKey,
            codec: String(payload.codec || (q === '320k' || q === '128k' ? 'aac' : 'alac'))
          };
        }
        return out;
      } catch (_) {}
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Exported Plugin Hooks
  // ---------------------------------------------------------------------------

  globalThis.sollinPlugin = {
    async onSettingsChanged(values) {
      if (values && typeof values.storefront === 'string') {
        setStorefront(values.storefront);
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Math.min(25, Number((args && args.limit) || 25)));
      if (!q) {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }
      const sf = getStorefront();
      const offset = (page - 1) * limit;

      if (searchType === 'mv' || searchType === 'video') {
        return { mvs: [], total: 0, hasMore: false };
      }

      const apiType =
        searchType === 'album'
          ? 'albums'
          : searchType === 'artist' || searchType === 'singer'
            ? 'artists'
            : searchType === 'playlist' || searchType === 'songlist'
              ? 'playlists'
              : 'songs';

      const body = await catalogGet(sf, '/v1/catalog/' + sf + '/search', {
        term: q,
        types: apiType,
        limit,
        offset
      });

      const group = (body.results && body.results[apiType]) || {};
      const list = Array.isArray(group.data) ? group.data : [];
      const hasMore = Boolean(group.next);

      if (apiType === 'albums') {
        return { albums: list.map(mapAlbum), hasMore };
      }
      if (apiType === 'artists') {
        return { artists: list.map(mapArtist), hasMore };
      }
      if (apiType === 'playlists') {
        return { playlists: list.map(mapPlaylist), hasMore };
      }
      return {
        tracks: list.map(function (song) { return mapSong(song, sf); }),
        hasMore
      };
    },

    async getHotSearch() {
      try {
        const sf = getStorefront();
        const charts = await fetchCharts(sf);
        const first = charts[0];
        if (!first || !first.tracks.length) return { words: [] };
        const words = first.tracks.slice(0, 15).map(function (t, idx) {
          return {
            keyword: t.title,
            subtitle: t.artist,
            badge: idx < 3 ? 'TOP ' + (idx + 1) : undefined
          };
        });
        return { words };
      } catch (_) {
        return { words: [] };
      }
    },

    async getSearchTips(args) {
      const q = String((args && args.query) || '').trim();
      if (!q) return { tips: [] };
      try {
        const sf = getStorefront();
        const body = await catalogGet(sf, '/v1/catalog/' + sf + '/search/suggestions', {
          term: q,
          kinds: 'terms',
          limit: 10
        });
        const raw = (body.results && body.results.suggestions) || [];
        const tips = [];
        for (let i = 0; i < raw.length; i++) {
          const term = String((raw[i] && (raw[i].searchTerm || raw[i].displayTerm)) || '').trim();
          if (term) tips.push(term);
        }
        return { tips: tips.slice(0, 10) };
      } catch (_) {
        return { tips: [] };
      }
    },

    async getHomeSections() {
      const sf = getStorefront();
      const sections = [];
      try {
        const playlists = await fetchFeaturedPlaylists(sf);
        if (playlists.length) {
          sections.push({
            id: 'am.playlists',
            type: 'horizontal_shelf',
            title: 'Apple Music · 精选歌单',
            items: playlists.slice(0, 10).map(function (pl) {
              return {
                id: 'pl_' + pl.id,
                title: pl.name,
                subtitle: pl.author || 'Apple Music',
                coverUrl: pl.coverUrl,
                actionId: 'openPlaylist',
                payload: pl.actionPayload,
                presentation: { badges: [{ text: 'AM 歌单' }] }
              };
            })
          });
        }
      } catch (_) {}

      try {
        const charts = await fetchCharts(sf);
        const top = charts[0];
        if (top && top.tracks.length) {
          sections.push({
            id: 'am.charts',
            type: 'horizontal_shelf',
            title: 'Apple Music · ' + top.name,
            items: top.tracks.slice(0, 10).map(function (t, idx) {
              return {
                id: t.id,
                title: t.title,
                subtitle: t.artist,
                coverUrl: t.coverUrl,
                actionId: 'playChartTrack',
                payload: { storefront: sf, chartId: top.chartId, index: idx },
                presentation: { badges: [{ text: 'AM' }] }
              };
            })
          });
        }
      } catch (_) {}
      return sections;
    },

    async getSupportedQualities() {
      let apiKey = '';
      try {
        apiKey = String((await host.storage.secretGet(SECRET_API_KEY)) || '').trim();
      } catch (_) {}
      if (!apiKey) return { bySource: {} };
      return {
        activeScriptName: 'Apple Music 直解',
        bySource: {
          am: ['hires', 'flac24bit', 'flac', '320k', '128k']
        }
      };
    },

    async resolveStream(args) {
      return resolveStreamViaCardKey(args);
    },

    async getLibraryPage(args) {
      let sf = getStorefront();
      let themeId = getSelectedTheme();
      if (args && args.filterChipId) {
        if (isValidStorefront(args.filterChipId)) {
          sf = setStorefront(args.filterChipId);
        } else if (String(args.filterChipId).startsWith('theme:') || args.filterChipId === 'all') {
          themeId = setSelectedTheme(args.filterChipId);
        }
      }
      const results = await Promise.all([
        fetchThemePlaylists(sf, themeId).catch(function () { return []; }),
        fetchCharts(sf).catch(function () { return []; }),
        fetchGenres(sf).catch(function () { return []; })
      ]);
      return buildLibraryRootPage(sf, themeId, results[0], results[1], results[2]);
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const songId = String(extra.songmid || extra.songId || (track && track.id) || '').replace(/^am:/, '').trim();
      if (!songId) return null;

      const sf = isValidStorefront(extra.storefront) ? String(extra.storefront) : getStorefront();
      let ttml = null;
      try {
        const body = await catalogGet(sf, '/v1/catalog/' + sf + '/songs/' + encodeURIComponent(songId), {
          include: 'lyrics'
        });
        const song = body && body.data && body.data[0];
        const lyrData = song && song.relationships && song.relationships.lyrics && song.relationships.lyrics.data;
        if (Array.isArray(lyrData) && lyrData[0] && lyrData[0].attributes && lyrData[0].attributes.ttml) {
          ttml = String(lyrData[0].attributes.ttml);
        }
      } catch (_) {}

      if (!ttml) {
        ttml = await fetchCardLyricFallback(songId);
      }
      if (!ttml) return null;
      return parseTtmlToPayload(ttml);
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      const sf = isValidStorefront(payload.storefront) ? String(payload.storefront) : getStorefront();

      if (actionId === 'switchStorefront') {
        const nextSf = setStorefront(payload.storefront);
        const themeId = getSelectedTheme();
        const results = await Promise.all([
          fetchThemePlaylists(nextSf, themeId).catch(function () { return []; }),
          fetchCharts(nextSf).catch(function () { return []; }),
          fetchGenres(nextSf).catch(function () { return []; })
        ]);
        return {
          page: buildLibraryRootPage(nextSf, themeId, results[0], results[1], results[2]),
          replacePage: true
        };
      }

      if (actionId === 'switchTheme') {
        const nextTheme = setSelectedTheme(payload.themeId);
        const results = await Promise.all([
          fetchThemePlaylists(sf, nextTheme).catch(function () { return []; }),
          fetchCharts(sf).catch(function () { return []; }),
          fetchGenres(sf).catch(function () { return []; })
        ]);
        return {
          page: buildLibraryRootPage(sf, nextTheme, results[0], results[1], results[2]),
          replacePage: true
        };
      }

      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || payload.id || '');
        if (!playlistId) return {};
        const detail = await fetchPlaylistDetail(sf, playlistId, payload);
        return {
          page: buildTrackCollectionPage(
            'am_pl_' + playlistId,
            detail.name,
            detail.author + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playPlaylistTrack',
            { storefront: sf, playlistId }
          )
        };
      }

      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const detail = await fetchPlaylistDetail(sf, playlistId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openBoard') {
        const chartId = String(payload.chartId || 'most-played');
        const genreId = String(payload.genreId || '');
        const detail = await fetchChartTracks(sf, chartId, genreId);
        return {
          page: buildTrackCollectionPage(
            'am_chart_' + sf + '_' + chartId + (genreId ? '_' + genreId : ''),
            String(payload.name || detail.name || 'Apple Music 榜单'),
            'Apple Music ' + getRegionLabel(sf) + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playChartTrack',
            { storefront: sf, chartId, genreId }
          )
        };
      }

      if (actionId === 'playChartTrack') {
        const chartId = String(payload.chartId || 'most-played');
        const genreId = String(payload.genreId || '');
        const detail = await fetchChartTracks(sf, chartId, genreId);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        const detail = await fetchAlbumDetail(sf, albumId, payload);
        return {
          page: buildTrackCollectionPage(
            'am_album_' + albumId,
            detail.name,
            (detail.artist || 'Apple Music 专辑') + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playAlbumTrack',
            { storefront: sf, albumId }
          )
        };
      }

      if (actionId === 'playAlbumTrack') {
        const albumId = String(payload.albumId || '');
        const detail = await fetchAlbumDetail(sf, albumId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || payload.id || '');
        if (!artistId) return {};
        const detail = await fetchArtistDetail(sf, artistId, payload);
        return {
          page: buildTrackCollectionPage(
            'am_artist_' + artistId,
            detail.name,
            'Apple Music 热门单曲 · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playArtistTrack',
            { storefront: sf, artistId }
          )
        };
      }

      if (actionId === 'playArtistTrack') {
        const artistId = String(payload.artistId || '');
        const detail = await fetchArtistDetail(sf, artistId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '晴天', limit: 1 });
      const count = (res && res.tracks && res.tracks.length) || 0;
      return {
        ok: count > 0,
        message: count > 0
          ? 'Apple Music 接口连通正常：已返回「' + res.tracks[0].title + '」'
          : 'Apple Music 搜索未返回结果'
      };
    }
  };

  // V5: 官方风格快捷导航 + 统一封面比例（只处理首页/内容卡片，不碰数据与播放逻辑）
  (function(p){
    if(!p || p.__officialHomeV5) return; p.__officialHomeV5=true;
    function quick(){ return {id:'am_v5_quick',type:'chips_bar',title:'快捷入口',chips:[
      {id:'am_v5_cn',label:'中国区',selected:false,actionId:'switchStorefront',payload:{storefront:'cn'}},
      {id:'am_v5_us',label:'美国区',selected:false,actionId:'switchStorefront',payload:{storefront:'us'}},
      {id:'am_v5_theme',label:'主题歌单',selected:false,actionId:'switchTheme',payload:{themeId:'all'}}
    ]}; }
    function polish(blocks){ if(!Array.isArray(blocks)) return blocks; blocks.forEach(function(b){ if(b && Array.isArray(b.items)) b.items.forEach(function(it){ if(it && it.coverUrl){it.presentation=Object.assign({},it.presentation||{},{coverShape:'square'});} }); }); return blocks; }
    if(typeof p.getHomeSections==='function'){var h=p.getHomeSections.bind(p);p.getHomeSections=async function(){var a=await h();a=Array.isArray(a)?a:[];if(!a.some(function(x){return x&&x.id==='am_v5_quick'}))a.unshift(quick());return polish(a);};}
    if(typeof p.getLibraryPage==='function'){var g=p.getLibraryPage.bind(p);p.getLibraryPage=async function(args){var page=await g(args);if(page&&Array.isArray(page.blocks)){var root=!(args&&args.filterChipId&&args.filterChipId!=='all')&&!((args&&args.path)&&args.path!=='/');if(root&&!page.blocks.some(function(x){return x&&x.id==='am_v5_quick'}))page.blocks.unshift(quick());polish(page.blocks);}return page;};}
  })(globalThis.sollinPlugin);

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
