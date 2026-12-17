/// <reference path="../sdk-types/index.d.ts" />
(function () {
  const SOURCE_ID = 'jo';
  const OPENJOOX_ORIGIN = 'https://cache.api.joox.com';
  const WEB_API_ORIGIN = 'https://api.joox.com';
  const KV_COUNTRY = 'country';
  const KV_THEME = 'jo_playlist_theme_v1';

  const REGIONS = [
    { id: 'hk', label: '香港', lang: 'zh_CN' },
    { id: 'my', label: '马来西亚', lang: 'zh_CN' },
    { id: 'sg', label: '新加坡', lang: 'zh_CN' },
    { id: 'th', label: '泰国', lang: 'en' },
    { id: 'id', label: '印尼', lang: 'en' }
  ];

  const PLAYLIST_THEMES = [
    { id: '粤语', label: '粤语热歌', query: '粵語' },
    { id: '华语', label: '华语精选', query: '華語' },
    { id: 'K-Pop', label: 'K-Pop', query: 'K-Pop' },
    { id: '欧美', label: '欧美流行', query: 'Pop' },
    { id: '日语', label: '日语动漫', query: 'J-Pop' },
    { id: '经典', label: '怀旧金曲', query: '經典' },
    { id: '纯音乐', label: '轻音乐', query: 'Relax' },
    { id: '运动', label: '运动健身', query: 'Workout' }
  ];

  const COMMON_HEADERS = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    Origin: 'https://www.joox.com',
    Referer: 'https://www.joox.com/',
    'x-forwarded-for': '36.73.34.109'
  };

  const cache = {
    charts: Object.create(null),
    playlists: Object.create(null),
    playlistDetails: Object.create(null),
    albums: Object.create(null),
    artists: Object.create(null)
  };

  function getRegionInfo(overrideCountry) {
    const raw = String(overrideCountry || host.storage.kvGet(KV_COUNTRY) || 'hk')
      .trim()
      .toLowerCase();
    for (let i = 0; i < REGIONS.length; i++) {
      if (REGIONS[i].id === raw) return REGIONS[i];
    }
    return REGIONS[0];
  }

  function setCountry(country) {
    const clean = String(country || '').trim().toLowerCase();
    for (let i = 0; i < REGIONS.length; i++) {
      if (REGIONS[i].id === clean) {
        host.storage.kvSet(KV_COUNTRY, clean);
        return clean;
      }
    }
    return getRegionInfo().id;
  }

  function getSelectedTheme() {
    const saved = String(host.storage.kvGet(KV_THEME) || '粤语').trim();
    for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
      if (PLAYLIST_THEMES[i].id === saved) return PLAYLIST_THEMES[i];
    }
    return PLAYLIST_THEMES[0];
  }

  function setSelectedTheme(themeId) {
    const clean = String(themeId || '').trim();
    for (let i = 0; i < PLAYLIST_THEMES.length; i++) {
      if (PLAYLIST_THEMES[i].id === clean) {
        host.storage.kvSet(KV_THEME, clean);
        return PLAYLIST_THEMES[i];
      }
    }
    return getSelectedTheme();
  }

  function decodeBase64Utf8(str) {
    if (typeof str !== 'string' || !str) return '';
    try {
      const bytes = host.utils.buffer.from(str, 'base64');
      return host.utils.buffer.bufToString(bytes, 'utf8');
    } catch (_) {
      return str;
    }
  }

  function buildQuery(params) {
    const parts = [];
    const keys = Object.keys(params || {});
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = params[k];
      if (v === undefined || v === null || v === '') continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.join('&');
  }

  function parseJsonpOrJson(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch (_) {}
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch (_) {}
    }
    return null;
  }

  async function requestJson(url) {
    const resp = await host.net.request({
      url,
      method: 'GET',
      timeoutMs: 20000,
      headers: COMMON_HEADERS
    });
    if (resp.statusCode >= 400) {
      throw new Error('JOOX 接口请求失败 (HTTP ' + resp.statusCode + ')');
    }
    // JO-NUM-FIX: open 接口对业务错误（如 Invalid num. / country or lang is error.）
    // 返回 HTTP 200 + {error, error_code<0, status>=400}，此前会被当成「空结果」
    // 静默处理并固化空白页面；这里显式抛错，让上层走失败页/重试路径自愈。
    // 注意：body 可能已是对象（宿主直接给 JSON），检查必须放在对象分支之前。
    const parsed = resp.body && typeof resp.body === 'object' ? resp.body : parseJsonpOrJson(resp.bodyText);
    if (!parsed) throw new Error('JOOX 返回数据格式异常');
    if (parsed && typeof parsed === 'object' && parsed.error && parsed.error_code) {
      throw new Error('JOOX 接口错误: ' + parsed.error);
    }
    return parsed;
  }

  function pickImage(images, fallback) {
    if (Array.isArray(images) && images.length) {
      let best = images[0];
      for (let i = 1; i < images.length; i++) {
        const cur = images[i];
        if (cur && cur.url && Number(cur.width || 0) > Number((best && best.width) || 0)) {
          best = cur;
        }
      }
      if (best && best.url) return String(best.url);
    }
    if (typeof fallback === 'string' && /^https?:\/\//i.test(fallback)) {
      return fallback;
    }
    return null;
  }

  // VIP-BADGE-FIX2: 3 列网格封面用 300px 紧凑图，避免 1000px 大图批量加载拖慢
  function pickImageCompact(images, fallback) {
    if (Array.isArray(images) && images.length) {
      let best = null;
      for (let i = 0; i < images.length; i++) {
        const cur = images[i];
        if (!cur || !cur.url) continue;
        if (!best || Math.abs(Number(cur.width || 0) - 300) < Math.abs(Number(best.width || 0) - 300)) {
          best = cur;
        }
      }
      if (best && best.url) return String(best.url);
    }
    return pickImage(images, fallback);
  }

  function mapOpenTrack(item, country) {
    if (!item || typeof item !== 'object') return null;
    const id = String(item.id || item.songid || item.song_id || item.songmid || item.aes_songid || '').trim();
    if (!id) return null;
    const artistRows = item.artist_list || item.singer_list || item.artists;
    const artists = Array.isArray(artistRows)
      ? artistRows.map((a) => String((a && (a.name || a.singer_name)) || '').trim()).filter(Boolean).join(' / ')
      : String(item.singer_name || item.singername || item.artist || item.artist_name || '').trim();
    const durationSec = Number(item.play_duration || item.playtime || item.duration || 0);
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(item.name || item.songname || item.title || item.track_name || '未知歌曲'),
      artist: artists || '未知歌手',
      album: String(item.album_name || item.albumname || item.album || ''),
      durationMs: durationSec > 0 ? Math.round(durationSec * 1000) : 0,
      coverUrl: pickImage(item.images || item.image_list, item.album_url || item.albumurl || item.cover_url || item.pic_url),
      quality: item.has_hifi ? 'flac' : '320k',
      pluginExtra: {
        id,
        // VIP-BADGE: open 接口行 vip_flag=1 为 VIP 曲目（榜单行无该字段，不标）
        vip: item.vip_flag === 1 || item.vip_flag === '1',
        songmid: String(item.songmid || id),
        songId: id,
        trackId: id,
        albumId: item.album_id || item.albumid ? String(item.album_id || item.albumid) : undefined,
        country: country || getRegionInfo().id
      }
    };
  }

  function mapToplistTrack(item, country) {
    if (!item || typeof item !== 'object') return null;
    const aesId = String(item.aes_songid || item.songid || '').trim();
    const rawMid = String(item.songmid || '').trim();
    const id = aesId || rawMid;
    if (!id) return null;
    const title = decodeBase64Utf8(item.songname || '') || String(item.songname || '未知歌曲');
    const album = decodeBase64Utf8(item.albumname || '') || '';
    let artist = '';
    if (Array.isArray(item.singer_list) && item.singer_list.length) {
      artist = item.singer_list
        .map((s) => decodeBase64Utf8((s && s.name) || '') || String((s && s.name) || ''))
        .filter(Boolean)
        .join(' / ');
    }
    if (!artist && item.singername) {
      artist = decodeBase64Utf8(item.singername) || String(item.singername);
    }
    const durationSec = Number(item.playtime || 0);
    const coverUrl =
      (item.album_url && /^https?:\/\//i.test(item.album_url) ? item.album_url : null) ||
      (item.albumurl && /^https?:\/\//i.test(item.albumurl) ? item.albumurl : null);
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title,
      artist: artist || '未知歌手',
      album,
      durationMs: durationSec > 0 ? Math.round(durationSec * 1000) : 0,
      coverUrl,
      quality: 'flac',
      pluginExtra: {
        id,
        // JO-MID-FIX: 播放解析唯一有效标识是媒体 mid（CDN 文件名 M800<mid>.mp3，
        // aes 加密 ID 直链 403、解析服务按 aes 查不到）。songmid 必须放真媒体 mid，
        // aes 加密 ID 只留在 id/songId（目录身份与 getLyrics 链路不变）。
        songmid: rawMid || id,
        songId: id,
        trackId: id,
        strMediaMid: rawMid || undefined,
        rawSongMid: rawMid || undefined,
        albumId: item.albumid ? String(item.albumid) : undefined,
        country: country || getRegionInfo().id
      }
    };
  }

  function mapOpenAlbum(item, country) {
    const id = String((item && item.id) || '').trim();
    const name = String((item && item.name) || '未知专辑');
    const artist = Array.isArray(item && item.artist_list)
      ? item.artist_list
          .map((a) => String((a && a.name) || '').trim())
          .filter(Boolean)
          .join(' / ')
      : String((item && item.artist_name) || '');
    const coverUrl = pickImage(item && item.images);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      artist,
      coverUrl,
      coverUrlCompact: pickImageCompact(item && item.images),
      publishTime: (item && (item.release_date || item.publish_date)) || null,
      actionId: 'openAlbum',
      actionPayload: { albumId: id, country: country || getRegionInfo().id, name, artist, coverUrl }
    };
  }

  function mapOpenArtist(item, country) {
    const id = String((item && item.id) || '').trim();
    const name = String((item && item.name) || '未知歌手');
    const coverUrl = pickImage(item && item.images);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      coverUrl,
      actionId: 'openArtist',
      actionPayload: { artistId: id, country: country || getRegionInfo().id, name, coverUrl }
    };
  }

  function extractPlaylistRows(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== 'object') return [];
    const containers = [data, data.data, data.result, data.response];
    const keys = ['playlists', 'playlist', 'playlist_list', 'playlistList', 'songlists', 'song_lists', 'list', 'items'];
    for (let i = 0; i < containers.length; i++) {
      const obj = containers[i];
      if (!obj || typeof obj !== 'object') continue;
      for (let j = 0; j < keys.length; j++) {
        const value = obj[keys[j]];
        if (Array.isArray(value)) return value.reduce((all, row) => all.concat(Array.isArray(row) ? row : [row]), []);
      }
    }
    return [];
  }

  function mapOpenPlaylist(item, country) {
    if (!item || typeof item !== 'object') return null;
    const rawId = item.id || item.playlist_id || item.playlistId || item.pid || item.list_id || item.listId || item.dissid || item.diss_id || item.songlist_id || item.specialid;
    const id = String(rawId || '').trim();
    if (!id) return null;
    const name = String(item.name || item.title || item.playlist_name || item.listname || item.dissname || 'JOOX 歌单').trim();
    const coverUrl = pickImage(item.images || item.image_list, item.cover_url || item.coverUrl || item.pic_url || item.pic || item.image);
    const author = String(item.editor_name || item.creator || item.author || item.nickname || item.username || 'JOOX');
    const description = String(item.description || item.desc || item.intro || '');
    const count = Number(item.track_count || item.song_count || item.total || item.count || 0);
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author,
      coverUrl,
      coverUrlCompact: pickImageCompact(item.images || item.image_list),
      trackCount: count > 0 ? count : null,
      description: description || null,
      actionId: 'openPlaylist',
      actionPayload: { playlistId: id, country: country || getRegionInfo().id, name, author, coverUrl, description }
    };
  }

  // ---------------------------------------------------------------------------
  // Fetchers
  // ---------------------------------------------------------------------------

  async function fetchCharts(country) {
    const region = getRegionInfo(country);
    const key = region.id;
    if (cache.charts[key] && cache.charts[key].expiresAt > Date.now()) {
      return cache.charts[key].items;
    }
    const url =
      WEB_API_ORIGIN +
      '/web-fcgi-bin/web_get_toplist?' +
      buildQuery({ country: region.id, lang: region.lang });
    const data = await requestJson(url);
    const groups = Array.isArray(data && data.Group) ? data.Group : [];
    const items = [];
    for (let i = 0; i < groups.length; i++) {
      const list = Array.isArray(groups[i] && groups[i].List) ? groups[i].List : [];
      for (let j = 0; j < list.length; j++) {
        const ch = list[j];
        if (!ch || !ch.RecID) continue;
        const chartId = String(ch.RecID);
        const name = decodeBase64Utf8(ch.RecName || '') || String(ch.RecName || 'JOOX 榜单');
        const desc = decodeBase64Utf8(ch.description || '') || '';
        const coverUrl = String(ch.PicUrl || ch.SmallPicUrl || '').trim() || null;
        const rawSongs = Array.isArray(ch.songlist) ? ch.songlist : [];
        const tracks = rawSongs.map((s) => mapToplistTrack(s, region.id)).filter(Boolean);
        items.push({
          chartId,
          name,
          description: desc,
          updateTime: ch.UpdateTime || '',
          coverUrl: coverUrl || (tracks[0] ? tracks[0].coverUrl : null),
          tracks
        });
      }
    }
    cache.charts[key] = { items, expiresAt: Date.now() + 15 * 60 * 1000 };
    return items;
  }

  async function fetchThemePlaylists(country, theme) {
    const region = getRegionInfo(country);
    const chosen = theme || getSelectedTheme();
    const key = region.id + ':' + chosen.id;
    if (cache.playlists[key] && cache.playlists[key].expiresAt > Date.now()) {
      return cache.playlists[key].items;
    }
    const url =
      OPENJOOX_ORIGIN +
      '/openjoox/v2/search_type?' +
      buildQuery({
        country: region.id,
        lang: region.lang,
        key: chosen.query,
        type: '3'
      });
    const data = await requestJson(url);
    const rows = extractPlaylistRows(data);
    const items = rows.map((p) => mapOpenPlaylist(p, region.id)).filter(Boolean);
    // Empty responses are only held briefly, so a transient API response cannot hide playlists for 10 minutes.
    cache.playlists[key] = { items, expiresAt: Date.now() + (items.length ? 10 * 60 * 1000 : 30 * 1000) };
    return items;
  }

  function extractTrackRows(data) {
    if (!data || typeof data !== 'object') return [];
    const queue = [data];
    const seen = new Set();
    const rowKeys = ['tracks', 'track_list', 'trackList', 'songlist', 'song_list', 'songs', 'music_list', 'items'];
    for (let depth = 0; depth < 3 && queue.length; depth++) {
      const next = [];
      for (let i = 0; i < queue.length; i++) {
        const obj = queue[i];
        if (!obj || typeof obj !== 'object' || seen.has(obj)) continue;
        seen.add(obj);
        for (let j = 0; j < rowKeys.length; j++) {
          const value = obj[rowKeys[j]];
          if (Array.isArray(value)) {
            if (value.length && value[0] && typeof value[0] === 'object') return value.reduce((all, row) => all.concat(Array.isArray(row) ? row : [row]), []);
            if (!value.length) return value;
          } else if (value && typeof value === 'object') {
            if (Array.isArray(value.items)) return value.items;
            next.push(value);
          }
        }
        ['data', 'result', 'response', 'playlist', 'detail'].forEach((key) => {
          if (obj[key] && typeof obj[key] === 'object') next.push(obj[key]);
        });
      }
      queue.splice(0, queue.length, ...next);
    }
    return [];
  }

  async function fetchPlaylistDetail(country, playlistId, metaHint) {
    const region = getRegionInfo(country);
    const id = String(playlistId || '').trim();
    const key = region.id + ':' + id;
    if (cache.playlistDetails[key] && cache.playlistDetails[key].expiresAt > Date.now()) {
      return cache.playlistDetails[key].data;
    }
    // JO-NUM-FIX: open 接口 num 上限 50（num=100 报 Invalid num.，HTTP 200 包裹，
    // 此前被当作空结果缓存固化，对应「专辑/歌单页面加载不出来」）。改用 num=50，
    // 并按响应 tracks.next_index + index 参数翻页（上限 6 页），长歌单不再截断。
    const tracks = [];
    const seenIds = new Set();
    let index = null;
    let data = null;
    for (let page = 0; page < 6; page++) {
      data = await requestJson(
        OPENJOOX_ORIGIN +
          '/openjoox/v1/playlist/' +
          encodeURIComponent(id) +
          '/tracks?' +
          buildQuery({ country: region.id, lang: region.lang, num: 50, index: index === null ? undefined : index })
      );
      const rows = extractTrackRows(data);
      for (let i = 0; i < rows.length; i++) {
        const t = mapOpenTrack(rows[i], region.id);
        if (t && !seenIds.has(t.id)) {
          seenIds.add(t.id);
          tracks.push(t);
        }
      }
      const next = data && data.tracks && typeof data.tracks === 'object' ? data.tracks.next_index : null;
      if (!rows.length || next == null || next === index) break;
      index = next;
    }
    const out = {
      id,
      name: String((data && data.name) || (metaHint && metaHint.name) || 'JOOX 歌单'),
      author: String((metaHint && metaHint.author) || 'JOOX'),
      description: String((data && data.description) || (metaHint && metaHint.description) || ''),
      coverUrl: pickImage(data && data.images, metaHint && metaHint.coverUrl),
      tracks
    };
    cache.playlistDetails[key] = { data: out, expiresAt: Date.now() + (tracks.length ? 10 * 60 * 1000 : 30 * 1000) };
    return out;
  }

  async function fetchAlbumDetail(country, albumId, metaHint) {
    const region = getRegionInfo(country);
    const id = String(albumId || '').trim();
    const key = region.id + ':' + id;
    if (cache.albums[key] && cache.albums[key].expiresAt > Date.now()) {
      return cache.albums[key].data;
    }
    // JO-NUM-FIX: 专辑接口同歌单接口——num=50 起步并按 next_index 翻页（上限 6 页），
    // 业务错误由 requestJson 抛错，不再固化空白页。
    const tracks = [];
    const seenIds = new Set();
    let index = null;
    let data = null;
    for (let page = 0; page < 6; page++) {
      data = await requestJson(
        OPENJOOX_ORIGIN +
          '/openjoox/v1/album/' +
          encodeURIComponent(id) +
          '/tracks?' +
          buildQuery({ country: region.id, lang: region.lang, num: 50, index: index === null ? undefined : index })
      );
      const rows = extractTrackRows(data);
      for (let i = 0; i < rows.length; i++) {
        const t = mapOpenTrack(rows[i], region.id);
        if (t && !seenIds.has(t.id)) {
          seenIds.add(t.id);
          tracks.push(t);
        }
      }
      const next = data && data.tracks && typeof data.tracks === 'object' ? data.tracks.next_index : null;
      if (!rows.length || next == null || next === index) break;
      index = next;
    }
    const artist = Array.isArray(data && data.artist_list)
      ? data.artist_list
          .map((a) => String((a && a.name) || '').trim())
          .filter(Boolean)
          .join(' / ')
      : String((metaHint && metaHint.artist) || '');
    const out = {
      id,
      name: String((data && data.name) || (metaHint && metaHint.name) || 'JOOX 专辑'),
      artist,
      coverUrl: pickImage(data && data.images, metaHint && metaHint.coverUrl),
      tracks
    };
    if (tracks.length) cache.albums[key] = { data: out, expiresAt: Date.now() + 10 * 60 * 1000 };
    return out;
  }

  async function fetchArtistDetail(country, artistId, metaHint) {
    const region = getRegionInfo(country);
    const id = String(artistId || '').trim();
    const key = region.id + ':' + id;
    if (cache.artists[key] && cache.artists[key].expiresAt > Date.now()) {
      return cache.artists[key].data;
    }
    const url =
      OPENJOOX_ORIGIN +
      '/openjoox/v1/artist/' +
      encodeURIComponent(id) +
      '/tracks?' +
      buildQuery({ country: region.id, lang: region.lang, num: 50 });
    const data = await requestJson(url);
    const rows = extractTrackRows(data);
    const tracks = rows.map((t) => mapOpenTrack(t, region.id)).filter(Boolean);
    const out = {
      id,
      name: String((metaHint && metaHint.name) || 'JOOX 歌手'),
      coverUrl: (metaHint && metaHint.coverUrl) || (tracks[0] ? tracks[0].coverUrl : null),
      tracks
    };
    if (tracks.length) cache.artists[key] = { data: out, expiresAt: Date.now() + 10 * 60 * 1000 };
    return out;
  }

  // ---------------------------------------------------------------------------
  // SDUI Builders (strictly using SduiBlockType: media_list, ranked_list, etc.)
  // ---------------------------------------------------------------------------

  function buildTrackPage(id, title, subtitle, tracks, playActionId, basePayload, meta, ranked) {
    const coverUrl =
      (meta && meta.coverUrl) || (tracks && tracks[0] ? tracks[0].coverUrl : null);
    const description = (meta && meta.description) || subtitle;
    const blocks = [];
    if (coverUrl || description) {
      blocks.push({
        id: id + '_hero',
        type: 'hero_banner',
        title,
        subtitle: description,
        items: [
          {
            id: id + '_hero_item',
            title,
            subtitle: description,
            coverUrl,
            actionId: tracks && tracks.length ? playActionId : undefined,
            payload: Object.assign({ index: 0 }, basePayload || {})
          }
        ]
      });
    }
    if (tracks && tracks.length) {
      blocks.push({
        id: id + '_list',
        type: ranked ? 'ranked_list' : 'media_list',
        title: '曲目列表（共 ' + tracks.length + ' 首）',
        items: tracks.map((t, idx) => ({
          id: t.id,
          title: t.title,
          subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
          coverUrl: t.coverUrl,
          actionId: playActionId,
          payload: Object.assign({ index: idx }, basePayload || {}),
          presentation: {
            rank: idx + 1,
            badges: (t.pluginExtra && t.pluginExtra.vip ? [{ text: 'VIP' }, { text: t.quality === 'flac' ? 'FLAC' : 'JOOX' }] : [{ text: t.quality === 'flac' ? 'FLAC' : 'JOOX' }])
          }
        }))
      });
    } else {
      blocks.push({
        id: id + '_empty',
        type: 'empty_state',
        title: '暂无曲目',
        subtitle: '当前列表没有可展示的歌曲'
      });
    }
    const headerActions = [];
    if (tracks && tracks.length) {
      headerActions.push({
        id: playActionId,
        label: '播放全部',
        iconName: 'play_fill',
        isPrimary: true,
        payload: Object.assign({ index: 0 }, basePayload || {})
      });
    }
    if (ranked) {
      headerActions.push({
        id: 'openBoards',
        label: '返回榜单',
        iconName: 'back',
        payload: { country: (basePayload && basePayload.country) || getRegionInfo().id }
      });
    }
    return {
      id,
      title,
      subtitle,
      headerActions,
      blocks
    };
  }

  // JO-DISCOVER: 专辑/歌单速览——openjoox/v2/search_type type=1(专辑)/3(歌单)，实测可用。
  // 宿主侧无页面开关，专辑/歌单入口由插件在资料库根页与发现页自行提供。
  const DISCOVER_CHIPS = [
    { kind: 'album', key: 'Cantonpop', label: '粤语热碟' },
    { kind: 'album', key: 'Mandopop', label: '华语新碟' },
    { kind: 'album', key: 'K-Pop', label: 'K-Pop' },
    { kind: 'playlist', key: 'Cantonpop', label: '粤语精选' },
    { kind: 'playlist', key: 'Mandopop', label: '华语歌单' },
    { kind: 'playlist', key: 'Pop', label: '流行热榜' }
  ];
  const DISCOVER_PAGE_SIZE = 18;

  async function fetchDiscover(kind, key, country) {
    const region = getRegionInfo(country);
    const url =
      OPENJOOX_ORIGIN +
      '/openjoox/v2/search_type?' +
      buildQuery({
        country: region.id,
        lang: region.lang,
        key: String(key || ''),
        type: kind === 'album' ? '1' : '3'
      });
    const data = await requestJson(url);
    if (kind === 'album') {
      const rows = Array.isArray(data && data.albums) ? data.albums : [];
      return rows.slice(0, DISCOVER_PAGE_SIZE).map((a) => mapOpenAlbum(a, region.id)).filter((a) => a && a.id);
    }
    const rows = extractPlaylistRows(data);
    return rows.slice(0, DISCOVER_PAGE_SIZE).map((p) => mapOpenPlaylist(p, region.id)).filter(Boolean);
  }

  function discoverChips(selected) {
    return DISCOVER_CHIPS.map((c) => ({
      id: 'discover_' + c.kind + '_' + c.key,
      label: (c.kind === 'album' ? '专辑 · ' : '歌单 · ') + c.label,
      selected: Boolean(selected && c.kind === selected.kind && c.key === selected.key),
      actionId: 'openDiscover',
      payload: { kind: c.kind, key: c.key, label: c.label }
    }));
  }

  function buildDiscoverPage(region, theme, kind, payload, items) {
    const label = String((payload && payload.label) || (payload && payload.key) || '');
    const blocks = [
      {
        id: 'jo_discover_chips',
        type: 'chips_bar',
        title: '专辑 / 歌单速览',
        chips: discoverChips({ kind: kind, key: payload && payload.key })
      }
    ];
    if (items.length) {
      blocks.push({
        id: 'jo_discover_grid',
        type: 'grouped_cards',
        title: kind === 'album' ? '共 ' + items.length + ' 张专辑' : '共 ' + items.length + ' 个歌单',
        columns: 3,
        items: items.map((it) => ({
          id: (kind === 'album' ? 'alb_' : 'pl_') + it.id,
          title: it.name,
          subtitle: kind === 'album' ? it.artist : it.author,
          coverUrl: it.coverUrlCompact || it.coverUrl,
          actionId: it.actionId,
          payload: it.actionPayload,
          presentation: { badges: [{ text: kind === 'album' ? '专辑' : '歌单' }] }
        }))
      });
    } else {
      blocks.push({
        id: 'jo_discover_empty',
        type: 'empty_state',
        title: '暂无内容',
        subtitle: '该分类暂时没有可展示的' + (kind === 'album' ? '专辑' : '歌单')
      });
    }
    return {
      id: 'jo_discover_' + kind + '_' + String((payload && payload.key) || ''),
      title: (kind === 'album' ? 'JOOX 专辑 · ' : 'JOOX 歌单 · ') + label,
      subtitle: region.label + ' (' + region.id.toUpperCase() + ')',
      blocks
    };
  }

  function buildLibraryRootPage(region, theme, charts, playlists) {
    const regionChips = REGIONS.map((r) => ({
      id: 'region:' + r.id,
      label: r.label + ' (' + r.id.toUpperCase() + ')',
      selected: r.id === region.id,
      actionId: 'switchRegion',
      payload: { country: r.id }
    }));

    const blocks = [
      {
        id: 'jo_region_chips',
        type: 'chips_bar',
        title: 'JOOX 曲库地区 (' + region.label + ')',
        chips: regionChips
      }
    ];

    // JO-DISCOVER: 资料库根页提供专辑/歌单速览入口
    blocks.push({
      id: 'jo_discover_chips',
      type: 'chips_bar',
      title: '专辑 / 歌单速览',
      chips: discoverChips(null)
    });

    if (charts && charts.length) {
      blocks.push({
        id: 'jo_charts_grid',
        type: 'grouped_cards',
        title: region.label + ' · 官方排行榜',
        columns: 2,
        items: charts.map((ch) => ({
          id: 'chart_' + region.id + '_' + ch.chartId,
          title: ch.name,
          subtitle: '共 ' + ch.tracks.length + ' 首' + (ch.updateTime ? ' · ' + ch.updateTime : ''),
          coverUrl: ch.coverUrl,
          actionId: 'openBoard',
          payload: { country: region.id, chartId: ch.chartId, name: ch.name },
          presentation: { badges: [{ text: '榜单' }] }
        }))
      });
    }

    return {
      id: 'jo_library_' + region.id + '_' + theme.id,
      title: 'JOOX',
      subtitle: region.label + ' (' + region.id.toUpperCase() + ')',
      blocks
    };
  }

  async function loadLibraryRootPage(region, theme) {
    const charts = await fetchCharts(region.id).catch(() => []);
    return buildLibraryRootPage(region, theme, charts, []);
  }

  // ---------------------------------------------------------------------------
  // Exported Plugin Hooks
  // ---------------------------------------------------------------------------

  globalThis.sollinPlugin = {
    async onSettingsChanged(values) {
      if (values && typeof values.country === 'string') {
        setCountry(values.country);
      }
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      if (!q || searchType === 'mv' || searchType === 'video') {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }
      const region = getRegionInfo();
      const apiType =
        searchType === 'album'
          ? '1'
          : searchType === 'artist' || searchType === 'singer'
            ? '2'
            : searchType === 'playlist' || searchType === 'songlist'
              ? '3'
              : '0';
      const url =
        OPENJOOX_ORIGIN +
        '/openjoox/v2/search_type?' +
        buildQuery({
          country: region.id,
          lang: region.lang,
          key: q,
          type: apiType
        });
      const data = await requestJson(url);
      const hasMore = Boolean(data && data.has_more);

      if (apiType === '1') {
        const rows = Array.isArray(data && data.albums) ? data.albums : [];
        return { albums: rows.map((a) => mapOpenAlbum(a, region.id)), hasMore };
      }
      if (apiType === '2') {
        const rows = Array.isArray(data && data.artists) ? data.artists : [];
        return { artists: rows.map((a) => mapOpenArtist(a, region.id)), hasMore };
      }
      if (apiType === '3') {
        const rows = extractPlaylistRows(data);
        return { playlists: rows.map((p) => mapOpenPlaylist(p, region.id)).filter(Boolean), hasMore };
      }

      const rawTracks = Array.isArray(data && data.tracks) ? data.tracks : [];
      const flat = [];
      for (let i = 0; i < rawTracks.length; i++) {
        const entry = rawTracks[i];
        if (Array.isArray(entry)) {
          for (let j = 0; j < entry.length; j++) flat.push(entry[j]);
        } else if (entry && typeof entry === 'object') {
          flat.push(entry);
        }
      }
      return {
        tracks: flat.map((t) => mapOpenTrack(t, region.id)).filter(Boolean),
        hasMore
      };
    },

    async getHotSearch() {
      try {
        const charts = await fetchCharts();
        const first = charts[0];
        if (!first || !first.tracks.length) return { words: [] };
        return {
          words: first.tracks.slice(0, 15).map((t, idx) => ({
            keyword: t.title,
            subtitle: t.artist,
            badge: idx < 3 ? 'TOP ' + (idx + 1) : undefined
          }))
        };
      } catch (_) {
        return { words: [] };
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const musicId = String(
        extra.id || extra.songId || extra.songmid || extra.trackId || (track && track.id) || ''
      )
        .replace(/^(jo|joox):/i, '')
        .trim();
      if (!musicId) return null;
      const region = getRegionInfo(extra.country);
      const url =
        WEB_API_ORIGIN +
        '/web-fcgi-bin/web_lyric?' +
        buildQuery({
          musicid: musicId,
          country: region.id,
          lang: region.lang
        });
      const data = await requestJson(url);
      if (!data || Number(data.code) !== 0 || !data.lyric) return null;
      const lrc = decodeBase64Utf8(String(data.lyric)).trim();
      if (!lrc) return null;
      return { lyric: lrc };
    },

    async getHomeSections() {
      const region = getRegionInfo();
      const sections = [];
      try {
        const charts = await fetchCharts(region.id);
        const top = charts[0];
        if (top && top.tracks.length) {
          sections.push({
            id: 'jo.charts',
            type: 'horizontal_shelf',
            title: 'JOOX · ' + top.name,
            items: top.tracks.slice(0, 10).map((t, idx) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playChartTrack',
              payload: { country: region.id, chartId: top.chartId, index: idx },
              presentation: { badges: [{ text: 'JOOX' }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage() {
      const region = getRegionInfo();
      const theme = getSelectedTheme();
      return loadLibraryRootPage(region, theme);
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};
      const region = getRegionInfo(payload.country);

      if (actionId === 'switchRegion') {
        const nextCountry = setCountry(payload.country);
        const nextRegion = getRegionInfo(nextCountry);
        const theme = getSelectedTheme();
        return { page: await loadLibraryRootPage(nextRegion, theme), replacePage: true };
      }

      if (actionId === 'switchTheme') {
        const nextTheme = setSelectedTheme(payload.themeId);
        return { page: await loadLibraryRootPage(region, nextTheme), replacePage: true };
      }

      if (actionId === 'openBoards') {
        const theme = getSelectedTheme();
        return { page: await loadLibraryRootPage(region, theme), replacePage: true };
      }

      if (actionId === 'openDiscover') {
        const kind = payload.kind === 'album' ? 'album' : 'playlist';
        const theme = getSelectedTheme();
        const items = await fetchDiscover(kind, payload.key, region.id);
        return { page: buildDiscoverPage(region, theme, kind, payload, items) };
      }

      if (actionId === 'openBoard') {
        const chartId = String(payload.chartId || '');
        const charts = await fetchCharts(region.id);
        const found = charts.find((c) => c.chartId === chartId) || charts[0];
        if (!found) return {};
        return {
          page: buildTrackPage(
            'jo_chart_' + region.id + '_' + found.chartId,
            String(payload.name || found.name),
            'JOOX ' + region.label + ' · 共 ' + found.tracks.length + ' 首',
            found.tracks,
            'playChartTrack',
            { country: region.id, chartId: found.chartId },
            found,
            true
          )
        };
      }

      if (actionId === 'playChartTrack') {
        const chartId = String(payload.chartId || '');
        const charts = await fetchCharts(region.id);
        const found = charts.find((c) => c.chartId === chartId) || charts[0];
        if (!found) return {};
        return { playTracks: found.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || payload.id || '');
        if (!playlistId) return {};
        const detail = await fetchPlaylistDetail(region.id, playlistId, payload);
        return {
          page: buildTrackPage(
            'jo_pl_' + playlistId,
            detail.name,
            detail.author + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playPlaylistTrack',
            { country: region.id, playlistId },
            detail,
            false
          )
        };
      }

      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const detail = await fetchPlaylistDetail(region.id, playlistId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openAlbum') {
        const albumId = String(payload.albumId || payload.id || '');
        if (!albumId) return {};
        const detail = await fetchAlbumDetail(region.id, albumId, payload);
        return {
          page: buildTrackPage(
            'jo_album_' + albumId,
            detail.name,
            (detail.artist || 'JOOX 专辑') + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playAlbumTrack',
            { country: region.id, albumId },
            detail,
            false
          )
        };
      }

      if (actionId === 'playAlbumTrack') {
        const albumId = String(payload.albumId || '');
        const detail = await fetchAlbumDetail(region.id, albumId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      if (actionId === 'openArtist') {
        const artistId = String(payload.artistId || payload.id || '');
        if (!artistId) return {};
        const detail = await fetchArtistDetail(region.id, artistId, payload);
        return {
          page: buildTrackPage(
            'jo_artist_' + artistId,
            detail.name,
            'JOOX 热门单曲 · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playArtistTrack',
            { country: region.id, artistId },
            detail,
            false
          )
        };
      }

      if (actionId === 'playArtistTrack') {
        const artistId = String(payload.artistId || '');
        const detail = await fetchArtistDetail(region.id, artistId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }

      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '周杰伦', type: 'song' });
      const count = (res && res.tracks && res.tracks.length) || 0;
      return {
        ok: count > 0,
        message:
          count > 0
            ? 'JOOX 曲库连通正常：已返回「' + res.tracks[0].title + '」'
            : 'JOOX 搜索未返回结果'
      };
    }
  };

  // V17: preserve square cover presentation without duplicating native region/theme navigation.
  (function(p){
    if(!p || p.__jooxCoverPolishV17) return;
    p.__jooxCoverPolishV17=true;
    function polish(blocks){
      if(!Array.isArray(blocks)) return blocks;
      blocks.forEach(function(b){
        if(b && Array.isArray(b.items)) b.items.forEach(function(it){
          if(it && it.coverUrl) it.presentation=Object.assign({},it.presentation||{},{coverShape:'square'});
        });
      });
      return blocks;
    }
    if(typeof p.getHomeSections==='function'){
      var home=p.getHomeSections.bind(p);
      p.getHomeSections=async function(){var blocks=await home();return polish(Array.isArray(blocks)?blocks:[]);};
    }
    if(typeof p.getLibraryPage==='function'){
      var library=p.getLibraryPage.bind(p);
      p.getLibraryPage=async function(args){var page=await library(args);if(page&&Array.isArray(page.blocks))polish(page.blocks);return page;};
    }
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
