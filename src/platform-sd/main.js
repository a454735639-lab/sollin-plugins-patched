/// <reference path="../sdk-types/index.d.ts" />
(function () {
  const SOURCE_ID = 'sd';
  const PREFIX = '/api/luna/v1/platform';
  const CLIENT_KEY = 'aw4bbxfujo741d09';
  const USER_AGENT = 'LunaOpenSDK/1.0.10';
  const QR_SIGNATURE = 'cf9024ea72d9c71813238b13ea107a3d';
  const QR_SCOPE =
    'user_info,luna.openapi.platform.interaction,luna.openapi.platform.me_tab,luna.commerce.openapi_platform.vip_info';

  const KV_DEVICE_ID = 'sd_device_id_v1';
  const SECRET_SESSION = 'sd_account_session_v1';
  const AUTH_ERROR_CODES = new Set([28001003, 28001007, 28001008, 10007]);
  const MEDIA_HOSTS = [
    '365yg.com',
    'douyinvod.com',
    'douyinscdn.com',
    'bytefcdn.com',
    'bytecdn.cn',
    'byteicdn.com',
    'ibytedtos.com',
    'pstatp.com',
    'snssdk.com',
    'bytedance.com',
    'bytetos.com',
    'volcvideo.com',
    'volccdn.com',
    'volces.com',
    'volcengineapi.com',
    'douyin.com',
    'qishui.com',
    'zijieapi.com',
    'zjcdn.com'
  ];

  let clientTokenCache = null;
  let clientTokenInFlight = null;
  let feedRequests = 0;
  let activeFeedKey = null;
  const feedStates = Object.create(null);
  const qrSessions = Object.create(null);
  const playlistOwners = Object.create(null);
  const cache = {
    feedModes: null,
    homeFeed: null,
    browsePlaylists: null,
    playlists: Object.create(null)
  };

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function createDeviceId() {
    // 19-digit decimal string in [1000000000000000000, 9999999999999999999]
    const bytes = host.utils.crypto.randomBytes(10);
    let out = String(1 + (bytes[0] % 9));
    for (let i = 1; i < 19; i++) {
      const b = bytes[i % bytes.length];
      out += String((b + i * 7) % 10);
    }
    return out;
  }

  function getDeviceId() {
    const saved = String(host.storage.kvGet(KV_DEVICE_ID) || '').trim();
    if (/^\d{19}$/.test(saved)) return saved;
    const created = createDeviceId();
    host.storage.kvSet(KV_DEVICE_ID, created);
    return created;
  }

  function getRenewBeforeHours() {
    const raw = Number(host.storage.kvGet('renewBeforeHours'));
    if (!Number.isFinite(raw) || raw < 1) return 2;
    return Math.min(24, Math.max(1, Math.round(raw)));
  }

  function buildQuery(params) {
    const parts = [];
    const keys = Object.keys(params || {});
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = params[k];
      if (v === undefined || v === null) continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.join('&');
  }

  function buildCommonParams(deviceId) {
    const dev = deviceId || getDeviceId();
    return {
      aid: '765213',
      app_id: '765213',
      app_name: 'byte_autoservice_lite',
      version_code: '100010',
      version_name: '1.0.10',
      channel: 'bydSong',
      sdk_aid: '753999',
      caller_name: 'luna_open_sdk',
      sdk_version_code: '100000100',
      sdk_version_name: '0.0.1',
      sdk_channel: 'Test',
      vehicle_type: 'BYD',
      device_brand: 'BYD',
      device_type: 'BYD',
      device_platform: 'android',
      resolution: '1920x1080',
      os_version: '13',
      ac: 'wifi',
      device_id: dev,
      did: dev,
      iid: dev,
      vehicle_id: 'qishui-' + dev,
      _timestamp: String(nowSec()),
      _nonce: String(Math.floor(Math.random() * 65536))
    };
  }

  function buildApiUrl(hostName, path, extras, deviceId) {
    const merged = Object.assign(buildCommonParams(deviceId), extras || {});
    return 'https://' + hostName + path + '?' + buildQuery(merged);
  }

  function repairQishuiImageUrl(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!/^https:\/\/[^/\s]+/i.test(trimmed)) return null;
    const hostMatch = /^https:\/\/([^/:]+)/i.exec(trimmed);
    const h = hostMatch ? hostMatch[1].toLowerCase() : '';
    if (h === 'douyinpic.com' || h.endsWith('.douyinpic.com')) {
      return trimmed.replace(
        /~(tplv-[a-zA-Z0-9]+)\.(image|jpe?g|png|webp)(?=\?|$)/,
        '~$1-obj.$2'
      );
    }
    return trimmed;
  }

  function qishuiImage(val) {
    if (typeof val === 'string') return repairQishuiImageUrl(val);
    if (!val || typeof val !== 'object') return null;
    const urls = val.urls || val.url_list;
    const uriObj = val.uri ? String(val.uri) : '';
    if (Array.isArray(urls)) {
      for (let i = 0; i < urls.length; i++) {
        const base = repairQishuiImageUrl(urls[i]);
        if (!base) continue;
        if (!uriObj || val.need_complete_url === true) return base;
        const prefix = val.template_prefix ? String(val.template_prefix) : '';
        const template = prefix.endsWith('-obj') ? prefix : prefix + '-obj';
        return base + uriObj + (prefix ? '~' + template + '.image' : '');
      }
    }
    return repairQishuiImageUrl(val.url);
  }

  function isAllowedMediaUrl(raw) {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (!/^https:\/\//i.test(trimmed)) return false;
    const m = /^https:\/\/([^/?#:]+)(?::(\d+))?/i.exec(trimmed);
    if (!m) return false;
    if (m[2] && m[2] !== '443') return false;
    const hostname = m[1].toLowerCase();
    for (let i = 0; i < MEDIA_HOSTS.length; i++) {
      const allowed = MEDIA_HOSTS[i];
      if (hostname === allowed || hostname.endsWith('.' + allowed)) {
        return true;
      }
    }
    return false;
  }

  function encodeBase64Utf8(str) {
    return host.utils.buffer.bufToString(host.utils.buffer.from(String(str), 'utf8'), 'base64');
  }

  function decodeBase64Utf8(b64) {
    return host.utils.buffer.bufToString(host.utils.buffer.from(String(b64), 'base64'), 'utf8');
  }

  function guardHeaders(cred, path) {
    if (!cred || !cred.ticket || !cred.guardKey || !cred.guardCert || !cred.guardTsSign) {
      throw new Error('汽水登录凭证无效');
    }
    const timestamp = nowSec();
    const content = 'ticket=' + cred.ticket + '&path=' + PREFIX + path + '&timestamp=' + timestamp;
    const sigBytes = host.utils.crypto.ecP256SignDer(cred.guardKey, content);
    const reqSign = host.utils.buffer.bufToString(sigBytes, 'base64');
    const clientData = encodeBase64Utf8(
      JSON.stringify({
        ts_sign: cred.guardTsSign,
        req_content: 'ticket,path,timestamp',
        req_sign: reqSign,
        timestamp
      })
    );
    return {
      'access-token': String(cred.ticket),
      'bd-ticket-guard-version': '1',
      'bd-ticket-guard-client-cert': String(cred.guardCert),
      'bd-ticket-guard-client-data': clientData
    };
  }

  async function qishuiHttp(url, opts) {
    const options = opts || {};
    const method = options.body !== undefined ? 'POST' : 'GET';
    const headers = Object.assign({ 'User-Agent': USER_AGENT }, options.headers || {});
    let bodyStr;
    if (options.body !== undefined) {
      if (options.form) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        bodyStr = buildQuery(options.body);
      } else {
        headers['Content-Type'] = 'application/json';
        bodyStr = JSON.stringify(options.body);
      }
    }
    const resp = await host.net.request({
      url,
      method,
      headers,
      body: bodyStr,
      followRedirects: false,
      timeoutMs: 25000
    });
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      const e = new Error('汽水请求失败（HTTP ' + resp.statusCode + '）');
      e.httpStatus = resp.statusCode;
      throw e;
    }
    let data = resp.body;
    if (!data || typeof data !== 'object') {
      try {
        data = JSON.parse(resp.bodyText || '{}');
      } catch (_) {
        throw new Error('汽水返回数据格式异常');
      }
    }
    const codeRaw =
      data.err_no !== undefined
        ? data.err_no
        : data.data && data.data.error_code !== undefined
          ? data.data.error_code
          : 0;
    const code = Number(codeRaw);
    if (!Number.isFinite(code) || code !== 0) {
      const authRequired = AUTH_ERROR_CODES.has(code);
      const err = new Error(
        authRequired
          ? '汽水授权已失效，请重新扫码登录'
          : '汽水暂时无法完成请求（' + code + '）'
      );
      err.code = code;
      err.authRequired = authRequired;
      throw err;
    }
    return { data, headers: resp.headers || {} };
  }

  async function loadSessionWithRev() {
    try {
      const entry = await host.storage.secretGetWithRev(SECRET_SESSION);
      if (!entry || !entry.value) {
        return { session: null, revision: entry ? entry.revision : '' };
      }
      const parsed = JSON.parse(entry.value);
      if (!parsed || typeof parsed !== 'object' || !parsed.ticket) {
        return { session: null, revision: entry.revision || '' };
      }
      return { session: parsed, revision: entry.revision || '' };
    } catch (_) {
      return { session: null, revision: '' };
    }
  }

  async function saveSession(session) {
    if (!session) {
      await host.storage.secretDelete(SECRET_SESSION);
      return;
    }
    await host.storage.secretSet(SECRET_SESSION, JSON.stringify(session));
  }

  async function getClientToken(force, deviceId) {
    const targetDev = deviceId || getDeviceId();
    if (!force && clientTokenCache && clientTokenCache.deviceId === targetDev) {
      return clientTokenCache.token;
    }
    if (clientTokenInFlight && clientTokenInFlight.deviceId === targetDev) {
      return clientTokenInFlight.promise;
    }
    const entry = { deviceId: targetDev, promise: null };
    const task = (async () => {
      const url = buildApiUrl(
        'open.qishui.com',
        PREFIX + '/client/token/get/',
        { trigger_type: 'cold_start' },
        targetDev
      );
      const resp = await qishuiHttp(url);
      const token = resp.data && resp.data.client_token;
      if (typeof token !== 'string' || !token) {
        throw new Error('汽水未返回访客令牌');
      }
      clientTokenCache = { deviceId: targetDev, token };
      return token;
    })().finally(() => {
      if (clientTokenInFlight === entry) clientTokenInFlight = null;
    });
    entry.promise = task;
    clientTokenInFlight = entry;
    return task;
  }

  const RETRYABLE_READS = new Set([
    '/search/',
    '/playlist/detail/',
    '/media/mget/',
    '/media/mcheck/',
    '/artist/detail/',
    '/artist/tracks/',
    '/feed/mode/',
    '/feed/song-tab/'
  ]);

  async function platformPost(path, body, requireAccount, explicitCred) {
    let session = explicitCred;
    if (session === undefined) {
      session = (await loadSessionWithRev()).session;
    }
    if (requireAccount && !session) {
      const err = new Error('请先登录汽水音乐');
      err.authRequired = true;
      throw err;
    }
    const useGuard = Boolean(requireAccount || explicitCred);
    const devId = (session && session.deviceId) || getDeviceId();

    async function send(headers) {
      const url = buildApiUrl('open.douyin.com', PREFIX + path, {}, devId);
      const payload = Object.assign({}, body || {}, {
        common_params: session && session.userId ? { user_id: session.userId } : {}
      });
      const resp = await qishuiHttp(url, { body: payload, headers });
      if (!resp.data || typeof resp.data.data !== 'object' || resp.data.data === null) {
        throw new Error('汽水未返回有效数据');
      }
      return resp.data.data;
    }

    if (useGuard) {
      const res = await send(guardHeaders(session, path));
      // Self-heal stale 'expired' status written by earlier versions once any
      // authenticated /me/* call succeeds.
      if (!explicitCred && session && session.status === 'expired') {
        try {
          await saveSession(Object.assign({}, session, { status: 'healthy', lastVerifiedAt: nowSec() }));
        } catch (_) {}
      }
      return res;
    }

    let token = await getClientToken(false, devId);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await send({ 'access-token': token });
      } catch (err) {
        if (err && err.code === 28001008 && attempt === 0 && RETRYABLE_READS.has(path)) {
          clientTokenCache = null;
          token = await getClientToken(true, devId);
          continue;
        }
        throw err;
      }
    }
    throw new Error('汽水请求失败');
  }

  function qrParams() {
    return {
      aid: '1128',
      client_key: CLIENT_KEY,
      scope: QR_SCOPE,
      state: '',
      next: '',
      jump_type: 'native',
      optional_scope_check: '',
      optional_scope_uncheck: '',
      customize_params: '{"source":"pc_auth","not_skip_confirm":"true"}',
      source_from: 'native',
      device_platform: 'android',
      app_identity: host.utils.crypto.md5('com.luna.music.car'),
      signature: QR_SIGNATURE
    };
  }

  async function exchangeTicket(access, opts) {
    if (!access || !access.access_code) {
      throw new Error('汽水授权未返回访问码');
    }
    const url =
      'https://open-client.douyin.com/passport/open/get_access_ticket/?' +
      buildQuery({
        aid: '1128',
        client_key: CLIENT_KEY,
        device_platform: 'android'
      });
    const headers = { 'bd-ticket-guard-version': '1' };
    if (opts.csr) {
      headers['bd-ticket-guard-client-csr'] = opts.csr;
    } else {
      headers['bd-ticket-guard-client-cert'] = opts.cert;
    }
    const resp = await qishuiHttp(url, {
      form: true,
      body: {
        access_code: access.access_code,
        open_id: access.open_id || access.open_uid || ''
      },
      headers
    });
    const rawServerData = resp.headers['bd-ticket-guard-server-data'] || '';
    let guard;
    try {
      guard = JSON.parse(decodeBase64Utf8(rawServerData));
    } catch (_) {
      throw new Error('汽水登录票据格式异常');
    }
    if (!guard || !guard.ticket || !guard.ts_sign || !guard.client_cert) {
      throw new Error('汽水未返回完整登录票据');
    }
    const rawExpiry = Number(access.expires_time || 0);
    const now = Date.now();
    const expiresAtMs =
      rawExpiry > 1e12
        ? rawExpiry
        : rawExpiry > 1e9
          ? rawExpiry * 1000
          : now + (rawExpiry > 0 ? rawExpiry * 1000 : 21600000);
    if (expiresAtMs <= now) {
      throw new Error('汽水登录票据已过期');
    }
    const certRaw = String(guard.client_cert);
    const guardCert = certRaw.indexOf('-----BEGIN') >= 0 ? encodeBase64Utf8(certRaw) : certRaw;
    return {
      deviceId: opts.deviceId,
      guardKey: opts.key,
      ticket: String(guard.ticket),
      guardTsSign: String(guard.ts_sign),
      guardCert,
      accessCode: String(access.access_code),
      openId: String(access.open_id || access.open_uid || ''),
      expiresAtMs: Math.floor(expiresAtMs)
    };
  }

  async function fetchUserProfile(cred) {
    const data = await platformPost('/me/info/', {}, true, cred);
    const myInfo = (data && data.my_info) || {};
    const id = String(myInfo.id || '').trim();
    if (!id) throw new Error('汽水未返回账号身份');
    return {
      id,
      nickname: String(myInfo.nickname || '汽水用户'),
      avatar: qishuiImage(
        myInfo.medium_avatar_url || myInfo.avatar_url || myInfo.thumb_avatar_url
      ),
      isVip: myInfo.is_vip === true
    };
  }

  async function ensureFreshSessionIfLoggedIn() {
    const { session } = await loadSessionWithRev();
    if (!session) return null;
    // Match V2 QishuiService: only auto-renew when within 1 hour of actual
    // expiry (Qishui issues ~2h access tickets, so a 2h window would renew on
    // every single request immediately after login).
    if (Number(session.expiresAtMs || 0) < Date.now() + 3600000) {
      try {
        const res = await accountApi.renew({ force: true });
        if (res && (res.outcome === 'renewed' || res.outcome === 'success')) {
          return (await loadSessionWithRev()).session;
        }
      } catch (_) {}
    }
    return session;
  }

  // ---------------------------------------------------------------------------
  // Entity Mappers
  // ---------------------------------------------------------------------------

  function unwrapTrack(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const entity = raw.entity && typeof raw.entity === 'object' ? raw.entity : {};
    const media = entity.media && typeof entity.media === 'object' ? entity.media : {};
    return (
      raw.track_entity ||
      media.track_entity ||
      entity.track ||
      raw.track ||
      raw
    );
  }

  function mapTrack(raw) {
    const track = unwrapTrack(raw);
    const base = (track && track.base_info) || {};
    const related = (track && track.related_info) || {};
    const display = (track && track.display_info) || {};
    const album = related.album_link || {};
    const id = String(base.id || track.id || '').trim();
    if (!/^\d{1,30}$/.test(id)) return null;
    const artists = Array.isArray(related.artist_links)
      ? related.artist_links
          .map((a) => String((a && a.name) || '').trim())
          .filter(Boolean)
          .join(' / ')
      : '';
    return {
      id: SOURCE_ID + ':' + id,
      sourceId: SOURCE_ID,
      title: String(base.name || '未知歌曲'),
      artist: artists || '未知歌手',
      album: String(album.name || ''),
      durationMs: Number(base.duration_ms || 0) || 0,
      coverUrl: qishuiImage(display.cover_url),
      quality: 'flac',
      pluginExtra: {
        id,
        songId: id,
        songmid: id,
        trackId: id,
        track_id: id,
        albumId: album.id ? String(album.id) : undefined
      }
    };
  }

  function mapPlaylist(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const pl =
      raw.playlist ||
      (raw.entity && raw.entity.playlist) ||
      (raw.media && raw.media.playlist) ||
      raw;
    const base = pl.base_info || {};
    const display = pl.display_info || {};
    const id = String(base.id || '').trim();
    if (!id) return null;
    const ownerId = String(base.owner_id || '').trim();
    if (ownerId) playlistOwners[id] = ownerId;
    const ownerName =
      (pl.relation_info && pl.relation_info.owner && pl.relation_info.owner.nickname) ||
      (pl.owner_info && pl.owner_info.nickname) ||
      '汽水音乐';
    const trackCount = Number(
      (pl.resource_cnt && pl.resource_cnt.track_cnt) ||
        base.count_tracks ||
        base.track_count ||
        0
    );
    const coverUrl = qishuiImage(display.url_cover || display.cover_url || base.cover_url);
    const name = String(base.title || base.name || '汽水歌单');
    const description = String(base.desc || base.description || '');
    return {
      id,
      sourceId: SOURCE_ID,
      name,
      author: String(ownerName),
      coverUrl,
      trackCount: trackCount > 0 ? trackCount : null,
      description: description || null,
      type: base.type !== undefined ? String(base.type) : '',
      actionId: 'openPlaylist',
      actionPayload: {
        playlistId: id,
        ownerId,
        name,
        author: String(ownerName),
        coverUrl,
        description
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Catalog, Roaming Feed, Playlists, Lyrics, and CENC Media Resolution
  // ---------------------------------------------------------------------------

  async function searchRaw(query, type, limit, offset) {
    const searchId = createDeviceId();
    let cursor = Math.max(0, Number(offset) || 0);
    const targetLimit = Math.max(1, Number(limit) || 20);
    const items = [];
    let hasMore = false;
    const seen = new Set();
    while (items.length < targetLimit) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const data = await platformPost('/search/', {
        q: query,
        cursor: String(cursor),
        search_id: searchId,
        from_search_id: searchId,
        search_method: 'input',
        search_type: type,
        search_scene: 'normal',
        scene_name: 'search',
        ab_param: '',
        last_viewed_media: {}
      });
      const groups = Array.isArray(data.result_groups) ? data.result_groups : [];
      if (!groups.length) break;
      let group = groups[0];
      for (let i = 0; i < groups.length; i++) {
        if (groups[i] && groups[i].id === type + 's') {
          group = groups[i];
          break;
        }
      }
      const rows = Array.isArray(group && group.data) ? group.data : [];
      const batch = [];
      for (let i = 0; i < rows.length; i++) {
        const ent = rows[i] && rows[i].entity;
        if (ent && ent[type]) batch.push(ent[type]);
      }
      const remaining = targetLimit - items.length;
      for (let i = 0; i < Math.min(batch.length, remaining); i++) {
        items.push(batch[i]);
      }
      hasMore = batch.length > remaining || Boolean(group && group.has_more);
      const next = Number(group && group.next_cursor);
      if (!batch.length || !hasMore || items.length >= targetLimit) break;
      if (!Number.isFinite(next) || next <= cursor) break;
      cursor = next;
    }
    return { items, hasMore: hasMore && items.length > 0 };
  }

  async function fetchFeedModes() {
    if (cache.feedModes && cache.feedModes.expiresAt > Date.now()) {
      return cache.feedModes.items;
    }
    const data = await platformPost('/feed/mode/', {});
    const blocks = Array.isArray(data.feed_mode_block) ? data.feed_mode_block : [];
    const modes = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i] || {};
      const title = String(b.title || '');
      const list = Array.isArray(b.feed_mode) ? b.feed_mode : [];
      for (let j = 0; j < list.length; j++) {
        const fm = list[j] && list[j].entity && list[j].entity.feed_mode;
        if (!fm || !fm.scene_mode || !fm.scene_mode.scene_mode_id) continue;
        modes.push({
          id: String(fm.scene_mode.scene_mode_id),
          name: String(fm.text || ''),
          group: title,
          coverUrl: qishuiImage(fm.url_info)
        });
      }
    }
    cache.feedModes = { items: modes, expiresAt: Date.now() + 15 * 60 * 1000 };
    return modes;
  }

  async function fetchFeedSongs(sceneId, first, count) {
    const key = sceneId ? String(sceneId) : 'default';
    const prev = feedStates[key];
    const state =
      first || !prev || activeFeedKey !== key
        ? { count: 0, selectedAt: Date.now() }
        : prev;
    // Match V2 QishuiService: /feed/song-tab/ authenticates with public
    // client_token (NOT bd-ticket-guard), while platformPost automatically
    // attaches deviceId + common_params.user_id when logged in.
    const data = await platformPost(
      '/feed/song-tab/',
      {
        played_media: [],
        is_first_request: state.count === 0,
        with_client_cache: state.count !== 0,
        is_did_first_request: false,
        count: Math.max(1, Math.min(50, Number(count) || 20)),
        feed_preference: {
          scene_mode_id: sceneId ? Number(sceneId) : null,
          scene_mode_select_time: sceneId ? state.selectedAt : null,
          preference_mode: null,
          total_request_count: ++feedRequests,
          preference_mode_request_count: state.count + 1,
          current_mode_request_count: state.count + 1
        }
      },
      false
    );
    const rows = Array.isArray(data.items) ? data.items : [];
    const tracks = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r && r.type && r.type !== 'track') continue;
      const mapped = mapTrack(r);
      if (mapped) tracks.push(mapped);
    }
    activeFeedKey = key;
    feedStates[key] = { count: state.count + 1, selectedAt: state.selectedAt };
    return { tracks, hasMore: Boolean(data.has_more) };
  }

  async function fetchHotPlaylists() {
    if (cache.browsePlaylists && cache.browsePlaylists.expiresAt > Date.now()) {
      return cache.browsePlaylists.items;
    }
    const res = await searchRaw('热门', 'playlist', 24, 0);
    const items = [];
    const seen = Object.create(null);
    for (let i = 0; i < res.items.length; i++) {
      const pl = mapPlaylist(res.items[i]);
      if (!pl || seen[pl.id]) continue;
      seen[pl.id] = true;
      items.push(pl);
    }
    cache.browsePlaylists = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    return items;
  }

  async function fetchPlaylistDetail(playlistId, ownerHint, metaHint) {
    const id = String(playlistId || '').trim();
    const cached = cache.playlists[id];
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const owner = String(ownerHint || playlistOwners[id] || '');
    let cursor = '0';
    const seen = new Set();
    const tracks = [];
    let playlistMeta = null;
    for (let page = 0; page < 15; page++) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      // Match V2 QishuiService: /playlist/detail/ uses client_token +
      // common_params.user_id (NOT bd-ticket-guard).
      const data = await platformPost(
        '/playlist/detail/',
        {
          playlist_id: id,
          owner_id: owner,
          count: 100,
          cursor,
          type: null
        },
        false
      );
      if (!playlistMeta && data.playlist) {
        playlistMeta = mapPlaylist(data.playlist);
      }
      const rows = Array.isArray(data.media_entities) ? data.media_entities : [];
      for (let i = 0; i < rows.length; i++) {
        const t = mapTrack(rows[i]);
        if (t) tracks.push(t);
      }
      const next = String(data.next_cursor || '');
      if (!data.has_more || !next || !rows.length) break;
      cursor = next;
    }
    const out = {
      id,
      name: (playlistMeta && playlistMeta.name) || (metaHint && metaHint.name) || '汽水歌单',
      author: (playlistMeta && playlistMeta.author) || (metaHint && metaHint.author) || '汽水音乐',
      coverUrl: (playlistMeta && playlistMeta.coverUrl) || (metaHint && metaHint.coverUrl) || null,
      description:
        (playlistMeta && playlistMeta.description) || (metaHint && metaHint.description) || '',
      tracks
    };
    cache.playlists[id] = { data: out, expiresAt: Date.now() + 5 * 60 * 1000 };
    return out;
  }

  async function fetchUserPlaylists() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先扫码登录汽水音乐');
    const result = [];
    const seen = Object.create(null);
    const specs = [
      { path: '/me/playlist/', key: 'playlists', body: { count: 100 }, required: true },
      {
        path: '/me/collection/mixed/',
        key: 'mixed_collections',
        body: { count: 100, item_types: ['playlist'] },
        required: false
      }
    ];
    for (let s = 0; s < specs.length; s++) {
      let cursor = '';
      const visited = new Set();
      try {
        for (let page = 0; page < 10; page++) {
          if (visited.has(cursor)) break;
          visited.add(cursor);
          const data = await platformPost(
            specs[s].path,
            Object.assign({}, specs[s].body, { cursor }),
            true,
            session
          );
          const rows = data[specs[s].key] || data.playlist_list || data.playlists;
          if (!Array.isArray(rows)) break;
          for (let i = 0; i < rows.length; i++) {
            const pl = mapPlaylist(rows[i]);
            if (pl && !seen[pl.id]) {
              seen[pl.id] = true;
              result.push(pl);
            }
          }
          if (!data.has_more || !data.next_cursor || !rows.length) break;
          cursor = String(data.next_cursor);
        }
      } catch (err) {
        if (specs[s].required) throw err;
      }
    }
    return result;
  }

  async function fetchLikedSongs() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先扫码登录汽水音乐');
    // Match V2 QishuiService: discover the type-1 liked playlist via /me/playlist/
    // then fetch tracks via /playlist/detail/ (client_token + user_id).
    let cursor = '';
    const visited = new Set();
    let fallbackPl = null;
    for (let page = 0; page < 10; page++) {
      if (visited.has(cursor)) break;
      visited.add(cursor);
      const data = await platformPost(
        '/me/playlist/',
        { count: 100, cursor },
        true,
        session
      );
      const rows = data.playlists || data.playlist_list;
      if (!Array.isArray(rows)) break;
      for (let i = 0; i < rows.length; i++) {
        const pl = mapPlaylist(rows[i]);
        if (!pl) continue;
        if (pl.type === '1') {
          const detail = await fetchPlaylistDetail(
            pl.id,
            pl.actionPayload && pl.actionPayload.ownerId,
            pl
          );
          return { playlist: pl, tracks: detail.tracks };
        }
        if (!fallbackPl && pl.name && pl.name.indexOf('喜欢') >= 0) {
          fallbackPl = pl;
        }
      }
      if (!data.has_more || !data.next_cursor || !rows.length) break;
      cursor = String(data.next_cursor);
    }
    if (fallbackPl) {
      const detail = await fetchPlaylistDetail(
        fallbackPl.id,
        fallbackPl.actionPayload && fallbackPl.actionPayload.ownerId,
        fallbackPl
      );
      return { playlist: fallbackPl, tracks: detail.tracks };
    }
    return { playlist: null, tracks: [] };
  }

  async function fetchRecentSongs() {
    const session = await ensureFreshSessionIfLoggedIn();
    if (!session) throw new Error('请先扫码登录汽水音乐');
    const data = await platformPost(
      '/me/recent-played/',
      { count: 100, cursor: '', media_type: 'track', scene: 'me_tab' },
      true,
      session
    );
    const rows = Array.isArray(data.media) ? data.media : [];
    const tracks = [];
    for (let i = 0; i < rows.length; i++) {
      const m = rows[i] && rows[i].media;
      if (!m || !m.track_entity) continue;
      const mapped = mapTrack(m);
      if (mapped) tracks.push(mapped);
    }
    return tracks;
  }

  async function fetchTrackDetail(songId) {
    // Match V2 QishuiService: /media/mget/ uses client_token + common_params.user_id.
    const data = await platformPost(
      '/media/mget/',
      {
        media_list: [{ id: String(songId), type: 'track' }],
        card_context: {}
      },
      false
    );
    const list = Array.isArray(data.media_list) ? data.media_list : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || !m.track_entity) continue;
      const mid = String(
        m.media_id || (m.track_entity.base_info && m.track_entity.base_info.id) || ''
      );
      if (mid === String(songId) || list.length === 1) {
        return m.track_entity;
      }
    }
    return null;
  }

  function qualityRankFromBitrate(bitrate, codecStr, defStr) {
    const lower = String(codecStr || '').toLowerCase() + ' ' + String(defStr || '').toLowerCase();
    if (lower.includes('hires') || lower.includes('hi_res')) return { wire: 'hires', rank: 750 };
    if (lower.includes('flac') || lower.includes('lossless') || Number(bitrate) >= 600000) {
      return { wire: 'flac', rank: 600 };
    }
    if (lower.includes('high') || Number(bitrate) >= 240000) {
      return { wire: '320k', rank: 400 };
    }
    return { wire: '128k', rank: 200 };
  }

  function targetRankForQuality(q) {
    const lower = String(q || 'flac').toLowerCase();
    if (lower.includes('hires') || lower.includes('24bit') || lower.includes('master')) return 760;
    if (lower.includes('flac')) return 600;
    if (lower.includes('320')) return 400;
    return 200;
  }

  async function resolveNativeMedia(args) {
    const track = (args && args.track) || {};
    const extra = track.pluginExtra || {};
    const songId = String(
      (args && args.songId) ||
        extra.track_id ||
        extra.trackId ||
        extra.songmid ||
        extra.songId ||
        track.songId ||
        track.id ||
        ''
    )
      .replace(/^(sd|qs):/i, '')
      .trim();
    if (!/^\d{1,30}$/.test(songId)) return null;

    const detail = await fetchTrackDetail(songId);
    if (!detail) return null;
    const player = detail.player_info || {};
    const full = player.full || {};
    const vmi = full.video_model_info || {};
    const expireSec = Number(vmi.expire_at || 0);
    const expiresAt = expireSec > 1e9 ? expireSec * 1000 : undefined;

    const candidates = [];

    function collectItem(item, isUrlPlayerInfo) {
      if (!item || typeof item !== 'object') return;
      const url = String(
        isUrlPlayerInfo ? item.MainPlayUrl || item.BackupPlayUrl || '' : item.main_url || item.backup_url || ''
      ).trim();
      if (!isAllowedMediaUrl(url)) return;
      const encInfo = item.encrypt_info || {};
      const spadeA = String(
        encInfo.spade_a || encInfo.spadeA || item.SpadeA || item.spade_a || item.PlayAuth || ''
      ).trim();
      const encryptedFlag =
        encInfo.encrypt === true ||
        Number(encInfo.encrypt || 0) !== 0 ||
        Number(item.Encrypt || 0) !== 0 ||
        Boolean(spadeA);
      // Skip encrypted items that lack a valid spade_a key token.
      if (encryptedFlag && !spadeA) return;
      const bitrate = Number(item.bitrate || item.Bitrate || 0);
      const codec = item.codec_type || item.Codec || '';
      const def = item.definition || item.Definition || item.quality || '';
      const qInfo = qualityRankFromBitrate(bitrate, codec, def);
      candidates.push({
        url,
        bitrate,
        quality: qInfo.wire,
        rank: qInfo.rank,
        encrypted: encryptedFlag,
        spadeA: encryptedFlag ? spadeA : '',
        keyId: encInfo.kid ? String(encInfo.kid) : ''
      });
    }

    if (vmi.video_model) {
      let model = vmi.video_model;
      if (typeof model === 'string') {
        try {
          model = JSON.parse(model);
        } catch (_) {
          model = null;
        }
      }
      if (model && model.video_list) {
        const list = Array.isArray(model.video_list)
          ? model.video_list
          : Object.values(model.video_list);
        for (let i = 0; i < list.length; i++) collectItem(list[i], false);
      }
    }

    if (!candidates.length && vmi.url_player_info && isAllowedMediaUrl(vmi.url_player_info)) {
      try {
        const resp = await qishuiHttp(vmi.url_player_info);
        const d = resp.data || {};
        const rows =
          (d.Result && d.Result.Data && d.Result.Data.PlayInfoList) ||
          (d.data && d.data.PlayInfoList) ||
          d.PlayInfoList ||
          [];
        if (Array.isArray(rows)) {
          for (let i = 0; i < rows.length; i++) collectItem(rows[i], true);
        }
      } catch (_) {}
    }

    if (!candidates.length) return null;

    const reqQuality = String((args && args.quality) || 'flac').trim().toLowerCase();
    const targetRank = targetRankForQuality(reqQuality);
    const excludeUrls = new Set(
      Array.isArray(args && args.excludeAttempts)
        ? args.excludeAttempts.map((x) => (x && x.url ? String(x.url) : '')).filter(Boolean)
        : []
    );
    const available = candidates.filter((c) => !excludeUrls.has(c.url));
    if (!available.length) return null;

    // Sort: prefer highest rank <= targetRank (preferring unencrypted on tie),
    // otherwise closest available quality.
    available.sort((a, b) => {
      const aOk = a.rank <= targetRank ? 1 : 0;
      const bOk = b.rank <= targetRank ? 1 : 0;
      if (aOk !== bOk) return bOk - aOk;
      if (a.rank !== b.rank) return b.rank - a.rank;
      if (a.encrypted !== b.encrypted) return a.encrypted ? 1 : -1;
      return b.bitrate - a.bitrate;
    });

    const chosen = available[0];
    const out = {
      url: chosen.url,
      quality: chosen.quality,
      requestedQuality: reqQuality,
      wasQualityFallback: chosen.quality.toLowerCase() !== reqQuality,
      cacheKey: 'sd_' + songId + '_' + chosen.quality,
      ...(expiresAt ? { expiresAt } : {})
    };
    if (chosen.encrypted && chosen.spadeA) {
      out.encryption = {
        scheme: 'qishui-cenc',
        spadeA: chosen.spadeA,
        ...(chosen.keyId ? { keyId: chosen.keyId } : {})
      };
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Account Capability (Douyin QR Login + bd-ticket-guard Auto Renewal)
  // ---------------------------------------------------------------------------

  function maskId(raw) {
    const s = String(raw || '');
    if (s.length <= 4) return s;
    return s.slice(0, 2) + '****' + s.slice(-3);
  }

  function buildAccountSummary(session, revision) {
    const renewBeforeHours = getRenewBeforeHours();
    const loginMethods = [
      {
        id: 'qr',
        label: '抖音扫码登录',
        kind: 'qr',
        subtitle: '使用抖音 App 扫码授权汽水音乐并支持自动续期'
      }
    ];
    if (!session) {
      return {
        loggedIn: false,
        status: 'loggedOut',
        supportsRenewal: true,
        canRenew: false,
        renewBeforeHours,
        revision: revision || '',
        loginMethods
      };
    }
    const user = session.user || {};
    const canRenew = Boolean(session.accessCode && session.guardKey && session.guardCert);
    const expiresSec = Math.floor(Number(session.expiresAtMs || 0) / 1000);
    const isExpired = expiresSec > 0 && expiresSec <= nowSec();
    const status = session.status === 'expired' || isExpired ? 'expired' : session.status || 'healthy';
    return {
      loggedIn: true,
      status,
      accountIdMasked: maskId(session.userId || user.id),
      nickname: String(user.nickname || '汽水用户'),
      avatarUrl: user.avatar || null,
      description: user.isVip ? '汽水音乐 VIP 会员' : '汽水音乐已登录',
      details: {
        '登录方式': '抖音扫码',
        '会员状态': user.isVip ? 'VIP' : '普通用户',
        '续期能力': canRenew ? '支持自动续期（提前 ' + renewBeforeHours + ' 小时）' : '请重新扫码登录'
      },
      supportsRenewal: true,
      canRenew,
      expiresAt: expiresSec > 0 ? expiresSec : null,
      lastVerifiedAt: session.lastVerifiedAt || null,
      lastRenewedAt: session.lastRenewedAt || null,
      renewBeforeHours,
      revision: revision || '',
      loginMethods
    };
  }

  const accountApi = {
    async getSummary() {
      const { session, revision } = await loadSessionWithRev();
      return buildAccountSummary(session, revision);
    },

    async startLogin() {
      const url = 'https://open.douyin.com/oauth/get_qrcode/?' + buildQuery(qrParams());
      const resp = await qishuiHttp(url);
      const data = (resp.data && resp.data.data) || {};
      const token = String(data.token || '').trim();
      const image = String(data.qrcode || '').trim();
      if (!token || !image) {
        return { toast: '获取汽水音乐抖音登录二维码失败，请稍后重试' };
      }
      const sid = 'sd_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
      qrSessions[sid] = {
        token,
        expiresAt: Date.now() + 5 * 60 * 1000
      };
      return {
        qrAuth: {
          sessionId: sid,
          title: '汽水音乐 · 抖音扫码登录',
          subtitle: '请打开抖音 App 扫一扫确认授权登录',
          qrData: '',
          qrImageBase64: image,
          pollActionId: 'account.pollLogin'
        }
      };
    },

    async pollLogin(args) {
      const sid = String((args && args.sessionId) || '');
      const pending = qrSessions[sid];
      if (!pending || Date.now() > pending.expiresAt) {
        delete qrSessions[sid];
        return { status: 'expired', message: '二维码已过期，请刷新重试' };
      }
      const url =
        'https://open.douyin.com/oauth/check_qrcode/?' +
        buildQuery(
          Object.assign(qrParams(), {
            token: pending.token,
            timestamp: String(Date.now())
          })
        );
      const resp = await qishuiHttp(url);
      const data = (resp.data && resp.data.data) || {};
      const st = String(data.status || '');
      if (st === 'new') {
        return { status: 'waiting', message: '请使用抖音 App 扫码登录' };
      }
      if (st === 'scanned') {
        return { status: 'scanned', message: '已扫码，请在抖音 App 中确认授权' };
      }
      if (st === 'expired' || st === 'refused') {
        delete qrSessions[sid];
        return {
          status: 'expired',
          message: st === 'refused' ? '已拒绝授权，请重新扫码' : '二维码已过期'
        };
      }
      if (st !== 'confirmed') {
        return { status: 'waiting', message: '等待确认中…' };
      }
      const authCode = String(data.code || data.auth_code || '').trim();
      if (!authCode) {
        return { status: 'error', message: '抖音未返回授权码，请重试' };
      }
      const deviceId = getDeviceId();
      const accessUrl = buildApiUrl(
        'open.qishui.com',
        PREFIX + '/access/code/get/',
        { auth_code: authCode },
        deviceId
      );
      const accessResp = await qishuiHttp(accessUrl);
      const access = (accessResp.data && accessResp.data.data) || accessResp.data || {};
      const guard = host.utils.crypto.ecP256CreateGuard('bd-ticket-guard');
      const cred = await exchangeTicket(access, {
        key: guard.key,
        csr: guard.csr,
        deviceId
      });
      const user = await fetchUserProfile(cred);
      const now = nowSec();
      const session = Object.assign(cred, {
        userId: user.id,
        user,
        status: 'healthy',
        lastVerifiedAt: now,
        lastRenewedAt: now
      });
      await saveSession(session);
      delete qrSessions[sid];
      return {
        status: 'authenticated',
        message: '登录成功：' + user.nickname,
        accountChanged: true
      };
    },

    async checkHealth() {
      const { session, revision } = await loadSessionWithRev();
      if (!session) {
        return {
          outcome: 'unavailable',
          message: '尚未登录汽水音乐',
          summary: buildAccountSummary(null, revision)
        };
      }
      // Opportunistically renew if within renewal window.
      if (Number(session.expiresAtMs || 0) < Date.now() + 3600000) {
        return accountApi.renew({ force: true });
      }
      try {
        const user = await fetchUserProfile(session);
        const updated = Object.assign({}, session, {
          userId: user.id,
          user,
          status: 'healthy',
          lastVerifiedAt: nowSec()
        });
        await saveSession(updated);
        const next = await loadSessionWithRev();
        return {
          outcome: 'success',
          message: '汽水账号登录态正常（' + user.nickname + '）',
          summary: buildAccountSummary(next.session, next.revision)
        };
      } catch (err) {
        if (err && err.authRequired) {
          const expiredSession = Object.assign({}, session, { status: 'expired' });
          await saveSession(expiredSession);
          const next = await loadSessionWithRev();
          return {
            outcome: 'needs_login',
            message: '汽水授权已失效，请重新扫码登录',
            summary: buildAccountSummary(next.session, next.revision)
          };
        }
        return {
          outcome: 'failed',
          message: '检查汽水登录态失败：' + ((err && err.message) || err),
          summary: buildAccountSummary(session, revision)
        };
      }
    },

    async renew(args) {
      const { session, revision } = await loadSessionWithRev();
      if (!session) {
        return {
          outcome: 'unavailable',
          message: '尚未登录汽水音乐',
          summary: buildAccountSummary(null, revision)
        };
      }
      if (!session.accessCode || !session.guardKey || !session.guardCert) {
        return {
          outcome: 'needs_login',
          message: '缺少续期票据，请重新扫码登录',
          summary: buildAccountSummary(session, revision)
        };
      }
      const force = Boolean(args && args.force);
      const renewWindowMs = getRenewBeforeHours() * 3600 * 1000;
      if (!force && Number(session.expiresAtMs || 0) > Date.now() + renewWindowMs) {
        return {
          outcome: 'skipped',
          message: '汽水凭证仍在有效期内，暂无需续期',
          summary: buildAccountSummary(session, revision)
        };
      }
      try {
        const refreshUrl = buildApiUrl(
          'open.qishui.com',
          PREFIX + '/access/code/refresh/',
          { access_code: session.accessCode },
          session.deviceId
        );
        const refreshResp = await qishuiHttp(refreshUrl);
        const access = Object.assign(
          {},
          (refreshResp.data && refreshResp.data.data) || refreshResp.data || {}
        );
        if (!access.open_id && !access.open_uid) {
          access.open_id = session.openId || '';
        }
        const nextCred = await exchangeTicket(access, {
          key: session.guardKey,
          cert: session.guardCert,
          deviceId: session.deviceId
        });
        const user = await fetchUserProfile(nextCred);
        const now = nowSec();
        const updated = Object.assign(nextCred, {
          userId: user.id,
          user,
          status: 'healthy',
          lastVerifiedAt: now,
          lastRenewedAt: now
        });
        await saveSession(updated);
        const next = await loadSessionWithRev();
        return {
          outcome: 'renewed',
          message: '汽水音乐登录凭证已续期成功',
          summary: buildAccountSummary(next.session, next.revision)
        };
      } catch (err) {
        if (err && err.authRequired) {
          // Verify whether the current ticket is still valid before marking
          // the session expired (e.g. if access_code refresh failed early).
          if (Number(session.expiresAtMs || 0) > Date.now() + 60000) {
            try {
              const user = await fetchUserProfile(session);
              const stillHealthy = Object.assign({}, session, {
                userId: user.id,
                user,
                status: 'healthy',
                lastVerifiedAt: nowSec()
              });
              await saveSession(stillHealthy);
              const nextOk = await loadSessionWithRev();
              return {
                outcome: 'success',
                message: '当前汽水登录态仍有效（' + user.nickname + '）',
                summary: buildAccountSummary(nextOk.session, nextOk.revision)
              };
            } catch (_) {}
          }
          const expiredSession = Object.assign({}, session, { status: 'expired' });
          await saveSession(expiredSession);
          const next = await loadSessionWithRev();
          return {
            outcome: 'needs_login',
            message: '汽水续期令牌已过期，请重新扫码登录',
            summary: buildAccountSummary(next.session, next.revision)
          };
        }
        return {
          outcome: 'failed',
          message: '汽水续期暂时失败，原凭证已保留：' + ((err && err.message) || err),
          summary: buildAccountSummary(session, revision)
        };
      }
    },

    async logout() {
      await saveSession(null);
      return { outcome: 'success', message: '已退出汽水音乐登录' };
    }
  };

  // ---------------------------------------------------------------------------
  // SDUI Pages (strictly using SduiBlockType: hero_banner, media_list, etc.)
  // ---------------------------------------------------------------------------

  function mapTracksToSduiItems(tracks, playActionId, basePayload) {
    return (tracks || []).map((t, idx) => ({
      id: t.id,
      title: t.title,
      subtitle: t.artist + (t.album ? ' · ' + t.album : ''),
      coverUrl: t.coverUrl,
      actionId: playActionId,
      payload: Object.assign({ index: idx }, basePayload || {}),
      presentation: {
        rank: idx + 1,
        badges: [{ text: '汽水' }]
      }
    }));
  }

  function buildTrackPage(id, title, subtitle, tracks, playActionId, basePayload, meta) {
    const blocks = [];
    if (meta && (meta.coverUrl || meta.description)) {
      blocks.push({
        id: id + '_hero',
        type: 'hero_banner',
        title,
        subtitle: meta.description || subtitle,
        items: [
          {
            id: id + '_hero_item',
            title,
            subtitle: meta.description || subtitle,
            actionId: tracks.length ? playActionId : undefined,
            payload: Object.assign({ index: 0 }, basePayload || {})
          }
        ]
      });
    }
    if (tracks && tracks.length) {
      blocks.push({
        id: id + '_list',
        type: 'media_list',
        title: '曲目列表（共 ' + tracks.length + ' 首）',
        items: mapTracksToSduiItems(tracks, playActionId, basePayload)
      });
    } else {
      blocks.push({
        id: id + '_empty',
        type: 'empty_state',
        title: '暂无歌曲',
        subtitle: '当前列表没有可展示的曲目'
      });
    }
    return {
      id,
      title,
      subtitle,
      headerActions: tracks && tracks.length
        ? [
            {
              id: playActionId,
              label: '播放全部',
              iconName: 'play_fill',
              isPrimary: true,
              payload: Object.assign({ index: 0 }, basePayload || {})
            }
          ]
        : [],
      blocks
    };
  }

  function buildRootPage(session, modes, selectedScene, selectedSceneName, feedTracks, playlists) {
    const blocks = [];
    const activeLabel = selectedSceneName || '默认漫游';
    const coverPreview = (feedTracks && feedTracks[0] && feedTracks[0].coverUrl) || null;

    if (session && session.user) {
      blocks.push({
        id: 'sd_account_banner',
        type: 'hero_banner',
        title: session.user.nickname + (session.user.isVip ? ' · VIP' : ''),
        subtitle: '已登录汽水账号，支持自动续期与同步',
        items: [
          {
            id: 'sd_account_hero',
            title: session.user.nickname + (session.user.isVip ? ' · VIP' : ''),
            subtitle: '已登录汽水音乐，点击管理账号或手动续期',
            coverUrl: session.user.avatar || coverPreview,
            actionId: 'openAccountPanel',
            payload: {},
            presentation: { badges: [{ text: session.user.isVip ? 'VIP' : '已登录' }] }
          }
        ]
      });
      blocks.push({
        id: 'sd_mine_shortcuts',
        type: 'grouped_cards',
        title: '我的汽水',
        columns: 2,
        items: [
          {
            id: 'sd_roam_start',
            title: '开启音乐漫游',
            subtitle: activeLabel + ' · 点击即放无限续播',
            coverUrl: coverPreview,
            actionId: 'playFeedTrack',
            payload: { sceneId: selectedScene || '', index: 0 },
            presentation: { badges: [{ text: '点击即放' }] }
          },
          {
            id: 'sd_liked',
            title: '我喜欢的音乐',
            subtitle: '同步汽水红心歌单',
            actionId: 'openLiked',
            payload: {},
            presentation: { badges: [{ text: '红心' }] }
          },
          {
            id: 'sd_my_playlists',
            title: '我的歌单',
            subtitle: '自建与收藏歌单',
            actionId: 'openUserPlaylists',
            payload: {},
            presentation: { badges: [{ text: '歌单' }] }
          },
          {
            id: 'sd_recent',
            title: '最近播放',
            subtitle: '汽水播放记录',
            actionId: 'openRecent',
            payload: {},
            presentation: { badges: [{ text: '历史' }] }
          }
        ]
      });
    } else {
      blocks.push({
        id: 'sd_login_banner',
        type: 'hero_banner',
        title: '登录汽水音乐（抖音扫码）',
        subtitle: '登录后可同步红心/歌单/最近播放，并解锁账号高品质与自动续期',
        items: [
          {
            id: 'sd_login_hero',
            title: '抖音扫码登录汽水音乐',
            subtitle: '同步我喜欢的音乐、歌单与最近播放，支持自动续期',
            coverUrl: coverPreview,
            actionId: 'startQrLogin',
            payload: {},
            presentation: { badges: [{ text: '抖音扫码' }] }
          }
        ]
      });
      blocks.push({
        id: 'sd_roam_card_guest',
        type: 'grouped_cards',
        title: '汽水漫游电台',
        columns: 2,
        items: [
          {
            id: 'sd_roam_start_guest',
            title: '开启音乐漫游',
            subtitle: activeLabel + ' · 点击即放无限续播',
            coverUrl: coverPreview,
            actionId: 'playFeedTrack',
            payload: { sceneId: selectedScene || '', index: 0 },
            presentation: { badges: [{ text: '点击即放' }] }
          },
          {
            id: 'sd_login_card_guest',
            title: '抖音扫码登录',
            subtitle: '解锁红心歌单与播放历史',
            actionId: 'startQrLogin',
            payload: {},
            presentation: { badges: [{ text: '登录' }] }
          }
        ]
      });
    }

    const modeChips = [
      {
        id: 'default',
        label: '默认漫游',
        selected: !selectedScene,
        actionId: 'selectFeedMode',
        payload: { sceneId: '', sceneName: '默认漫游' }
      }
    ].concat(
      (modes || []).slice(0, 16).map((m) => ({
        id: m.id,
        label: m.name,
        selected: String(selectedScene || '') === String(m.id),
        actionId: 'selectFeedMode',
        payload: { sceneId: m.id, sceneName: m.name }
      }))
    );

    blocks.push({
      id: 'sd_feed_modes',
      type: 'chips_bar',
      title: '音乐漫游模式（当前：' + activeLabel + '）',
      chips: modeChips
    });

    if (feedTracks && feedTracks.length) {
      blocks.push({
        id: 'sd_feed_tracks',
        type: 'media_list',
        title: '汽水漫游推荐 · ' + activeLabel + '（无线续播）',
        items: mapTracksToSduiItems(feedTracks, 'playFeedTrack', {
          sceneId: selectedScene || '',
          sceneName: activeLabel
        })
      });
    }

    if (playlists && playlists.length) {
      blocks.push({
        id: 'sd_hot_playlists',
        type: 'dial_grid',
        columns: 3,
        title: '热门歌单广场',
        items: playlists.slice(0, 12).map((pl) => ({
          id: 'pl_' + pl.id,
          title: pl.name,
          subtitle: pl.author || '汽水音乐',
          coverUrl: pl.coverUrl,
          actionId: 'openPlaylist',
          payload: pl.actionPayload,
          presentation: { badges: [{ text: '歌单' }] }
        }))
      });
    }

    return {
      id: 'sd_library_' + (selectedScene || 'default'),
      title: '汽水音乐',
      subtitle: session && session.user ? session.user.nickname : '音乐漫游与歌单',
      headerActions: [
        {
          id: 'playFeedTrack',
          label: '开启漫游',
          iconName: 'radio',
          isPrimary: true,
          payload: { sceneId: selectedScene || '', sceneName: activeLabel, index: 0 }
        }
      ],
      blocks
    };
  }

  function convertKrcToLrc(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const m = /^\[(\d+),(\d+)\](.*)$/.exec(lines[i].trim());
      if (!m) {
        if (lines[i].trim()) out.push(lines[i]);
        continue;
      }
      const startMs = Number(m[1]) || 0;
      const mins = Math.floor(startMs / 60000);
      const secs = Math.floor((startMs % 60000) / 1000);
      const ms = startMs % 1000;
      const ts =
        '[' +
        String(mins).padStart(2, '0') +
        ':' +
        String(secs).padStart(2, '0') +
        '.' +
        String(ms).padStart(3, '0') +
        ']';
      const text = m[3].replace(/<\d+,\d+,\d+>/g, '').trim();
      out.push(ts + text);
    }
    return out.join('\n').trim();
  }

  // ---------------------------------------------------------------------------
  // Exported Plugin Hooks
  // ---------------------------------------------------------------------------

  let lastFeedTracks = [];
  let lastSceneId = '';

  globalThis.sollinPlugin = {
    account: accountApi,

    async getSupportedQualities() {
      return {
        activeScriptName: '汽水原生',
        bySource: {
          sd: ['hires', 'flac', '320k', '128k'],
          qs: ['hires', 'flac', '320k', '128k']
        }
      };
    },

    async resolveStream(args) {
      return resolveNativeMedia(args);
    },

    async search(args) {
      const q = String((args && args.query) || '').trim();
      const searchType = String((args && args.type) || 'song').toLowerCase();
      const page = Math.max(1, Number((args && args.page) || 1));
      const limit = Math.max(1, Math.min(30, Number((args && args.limit) || 20)));
      if (!q) {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], total: 0, hasMore: false };
      }
      const offset = (page - 1) * limit;
      if (searchType === 'playlist' || searchType === 'songlist') {
        const res = await searchRaw(q, 'playlist', limit, offset);
        const playlists = res.items.map(mapPlaylist).filter(Boolean);
        return { playlists, hasMore: res.hasMore };
      }
      if (searchType === 'album' || searchType === 'artist' || searchType === 'mv') {
        return { tracks: [], artists: [], albums: [], playlists: [], mvs: [], hasMore: false };
      }
      const res = await searchRaw(q, 'track', limit, offset);
      const tracks = res.items.map(mapTrack).filter(Boolean);
      return { tracks, hasMore: res.hasMore };
    },

    async getHotSearch() {
      try {
        const feed = await fetchFeedSongs('', true, 12);
        return {
          words: feed.tracks.slice(0, 12).map((t, idx) => ({
            keyword: t.title,
            subtitle: t.artist,
            badge: idx < 3 ? 'HOT' : undefined
          }))
        };
      } catch (_) {
        return { words: [] };
      }
    },

    async getLyrics(args) {
      const track = args && args.track;
      const extra = (track && track.pluginExtra) || {};
      const songId = String(
        extra.track_id || extra.trackId || extra.songmid || extra.songId || (track && track.id) || ''
      )
        .replace(/^(sd|qs):/i, '')
        .trim();
      if (!/^\d{1,30}$/.test(songId)) return null;
      const detail = await fetchTrackDetail(songId);
      const info = detail && detail.display_info && detail.display_info.lyric_info;
      if (!info || typeof info !== 'object') return null;
      const entity = info.lyric_entity && typeof info.lyric_entity === 'object' ? info.lyric_entity : null;
      let lrc = String(info.lrc || info.lyric || info.content || (entity && entity.content) || '').trim();
      if (entity && String(entity.type || '').toLowerCase() === 'krc' && lrc) {
        lrc = convertKrcToLrc(lrc);
      }
      const tlrc = String(info.translate_lyric || info.tlyric || '').trim();
      if (!lrc) return null;
      return {
        lyric: lrc,
        ...(tlrc ? { tlyric: tlrc } : {})
      };
    },

    async getHomeSections() {
      const sections = [];

      // 顶部品牌位：模仿汽水音乐首页顶栏，点击进漫游与歌单广场。
      sections.push({
        id: 'sd.brand',
        type: 'hero_banner',
        items: [
          {
            id: 'sd_brand_item',
            title: '汽水音乐 · 发现好音乐',
            subtitle: '音乐漫游电台 · 热门歌单广场',
            actionId: 'openRecommend',
            payload: {},
            presentation: { badges: [{ text: '汽水音乐' }] }
          }
        ]
      });

      // 官方首页金刚区：常用入口一行直达，actionId 全部沿用现有能力。
      sections.push({
        id: 'sd.quick',
        type: 'chips_bar',
        chips: [
          { id: 'sd_q_roam', label: '音乐漫游', selected: false, actionId: 'playFeedTrack', payload: { sceneId: '', sceneName: '默认漫游', index: 0 } },
          { id: 'sd_q_liked', label: '我喜欢的音乐', selected: false, actionId: 'openLiked', payload: {} },
          { id: 'sd_q_pl', label: '我的歌单', selected: false, actionId: 'openUserPlaylists', payload: {} },
          { id: 'sd_q_recent', label: '最近播放', selected: false, actionId: 'openRecent', payload: {} }
        ]
      });

      try {
        const feed = await fetchFeedSongs('', true, 12);
        lastFeedTracks = feed.tracks;
        lastSceneId = '';
        if (feed.tracks.length) {
          sections.push({
            id: 'sd.feed',
            type: 'media_list',
            title: '汽水音乐 · 漫游推荐',
            items: feed.tracks.slice(0, 10).map((t, idx) => ({
              id: t.id,
              title: t.title,
              subtitle: t.artist,
              coverUrl: t.coverUrl,
              actionId: 'playFeedTrack',
              payload: { sceneId: '', index: idx, sceneName: '默认漫游' },
              presentation: { badges: [{ text: '漫游推荐' }] }
            }))
          });
        }
      } catch (_) {}
      try {
        const playlists = await fetchHotPlaylists();
        if (playlists.length) {
          sections.push({
            id: 'sd.playlists',
            type: 'dial_grid',
            columns: 3,
            title: '汽水音乐 · 热门歌单',
            items: playlists.slice(0, 9).map((pl) => ({
              id: 'pl_' + pl.id,
              title: pl.name,
              subtitle: pl.author || '汽水音乐',
              coverUrl: pl.coverUrl,
              actionId: 'openPlaylist',
              payload: pl.actionPayload,
              presentation: { badges: [{ text: '歌单' }] }
            }))
          });
        }
      } catch (_) {}
      return sections;
    },

    async getLibraryPage(args) {
      const sceneId =
        args && args.filterChipId && args.filterChipId !== 'default'
          ? String(args.filterChipId)
          : '';
      const [{ session }, modes, feedRes, playlists] = await Promise.all([
        loadSessionWithRev(),
        fetchFeedModes().catch(() => []),
        fetchFeedSongs(sceneId, true, 15).catch(() => ({ tracks: [], hasMore: false })),
        fetchHotPlaylists().catch(() => [])
      ]);
      lastFeedTracks = feedRes.tracks;
      lastSceneId = sceneId;
      const matched = modes.find((m) => String(m.id) === String(sceneId));
      return buildRootPage(
        session,
        modes,
        sceneId,
        matched ? matched.name : '默认漫游',
        feedRes.tracks,
        playlists
      );
    },

    async invokeAction(args) {
      const actionId = args && args.actionId;
      const payload = (args && args.payload) || {};

      if (actionId === 'startQrLogin') {
        return accountApi.startLogin({ method: 'qr' });
      }
      if (actionId === 'openAccountPanel') {
        return { openAccountPanel: true };
      }
      if (actionId === 'renewNow') {
        const res = await accountApi.renew({ force: true });
        return {
          toast: res.message || '续期完成',
          accountChanged: res.outcome === 'renewed',
          refreshView: res.outcome === 'renewed'
        };
      }
      if (actionId === 'selectFeedMode') {
        const sceneId = String(payload.sceneId || '');
        const sceneName = String(payload.sceneName || (sceneId ? '漫游模式' : '默认漫游'));
        const [{ session }, modes, feedRes, playlists] = await Promise.all([
          loadSessionWithRev(),
          fetchFeedModes().catch(() => []),
          fetchFeedSongs(sceneId, true, 15).catch(() => ({ tracks: [], hasMore: false })),
          fetchHotPlaylists().catch(() => [])
        ]);
        lastFeedTracks = feedRes.tracks;
        lastSceneId = sceneId;
        return {
          page: buildRootPage(session, modes, sceneId, sceneName, feedRes.tracks, playlists),
          replacePage: true,
          toast: feedRes.tracks.length
            ? '已切换至「' + sceneName + '」（' + feedRes.tracks.length + ' 首推荐）'
            : '已切换至「' + sceneName + '」'
        };
      }
      if (actionId === 'playFeedTrack') {
        const sceneId = String(payload.sceneId || lastSceneId || '');
        const sceneName = String(payload.sceneName || (sceneId ? '汽水漫游' : '汽水漫游'));
        let tracks = lastFeedTracks;
        if (!tracks.length || sceneId !== lastSceneId) {
          const res = await fetchFeedSongs(sceneId, true, 20);
          tracks = res.tracks;
          lastFeedTracks = tracks;
          lastSceneId = sceneId;
        }
        return {
          playTracks: tracks,
          startIndex: Number(payload.index || 0),
          queueContinuation: {
            label: sceneName,
            nextBatchActionId: 'nextFeedBatch',
            payload: { sceneId }
          }
        };
      }
      if (actionId === 'nextFeedBatch') {
        const sceneId = String(payload.sceneId || '');
        const res = await fetchFeedSongs(sceneId, false, 15);
        return { playTracks: res.tracks };
      }
      if (actionId === 'openPlaylist') {
        const playlistId = String(payload.playlistId || payload.id || '');
        if (!playlistId) return {};
        const detail = await fetchPlaylistDetail(playlistId, payload.ownerId, payload);
        return {
          page: buildTrackPage(
            'sd_pl_' + playlistId,
            detail.name,
            detail.author + ' · 共 ' + detail.tracks.length + ' 首',
            detail.tracks,
            'playPlaylistTrack',
            { playlistId, ownerId: payload.ownerId || '' },
            detail
          )
        };
      }
      if (actionId === 'playPlaylistTrack') {
        const playlistId = String(payload.playlistId || '');
        const detail = await fetchPlaylistDetail(playlistId, payload.ownerId, payload);
        return { playTracks: detail.tracks, startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openRecommend') {
        return {
          page: await globalThis.sollinPlugin.getLibraryPage({
            filterChipId: lastSceneId || 'default'
          }),
          replacePage: true
        };
      }
      if (actionId === 'openLiked') {
        const res = await fetchLikedSongs();
        const tracks = res.tracks || [];
        const page = buildTrackPage(
          'sd_liked_songs',
          (res.playlist && res.playlist.name) || '我喜欢的汽水音乐',
          '共 ' + tracks.length + ' 首',
          tracks,
          'playLikedTrack',
          {},
          res.playlist
        );
        page.headerActions = page.headerActions.concat([
          { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }
        ]);
        return { page };
      }
      if (actionId === 'playLikedTrack') {
        const res = await fetchLikedSongs();
        return { playTracks: res.tracks || [], startIndex: Number(payload.index || 0) };
      }
      if (actionId === 'openUserPlaylists') {
        const playlists = await fetchUserPlaylists();
        return {
          page: {
            id: 'sd_my_playlists_page',
            title: '我的汽水歌单',
            subtitle: '共 ' + playlists.length + ' 个歌单',
            headerActions: [
              { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }
            ],
            blocks: playlists.length
              ? [
                  {
                    id: 'sd_my_playlists_grid',
                    type: 'grouped_cards',
                    title: '自建与收藏歌单',
                    columns: 2,
                    items: playlists.map((pl) => ({
                      id: 'my_pl_' + pl.id,
                      title: pl.name,
                      subtitle: pl.trackCount ? pl.trackCount + ' 首' : pl.author,
                      coverUrl: pl.coverUrl,
                      actionId: 'openPlaylist',
                      payload: pl.actionPayload,
                      presentation: {
                        badges: [{ text: pl.type === '1' ? '红心' : '歌单' }]
                      }
                    }))
                  }
                ]
              : [
                  {
                    id: 'sd_my_playlists_empty',
                    type: 'empty_state',
                    title: '暂无歌单',
                    subtitle: '当前汽水账号下还没有可展示的歌单'
                  }
                ]
          }
        };
      }
      if (actionId === 'openRecent') {
        const tracks = await fetchRecentSongs();
        const page = buildTrackPage(
          'sd_recent_songs',
          '最近播放',
          '共 ' + tracks.length + ' 首',
          tracks,
          'playRecentTrack',
          {},
          { coverUrl: tracks[0] ? tracks[0].coverUrl : null }
        );
        page.headerActions = page.headerActions.concat([
          { id: 'openRecommend', label: '返回', iconName: 'back', payload: {} }
        ]);
        return { page };
      }
      if (actionId === 'playRecentTrack') {
        const tracks = await fetchRecentSongs();
        return { playTracks: tracks, startIndex: Number(payload.index || 0) };
      }
      return {};
    },

    async testConnection() {
      const res = await globalThis.sollinPlugin.search({ query: '周杰伦', limit: 1 });
      const count = (res && res.tracks && res.tracks.length) || 0;
      return {
        ok: count > 0,
        message:
          count > 0
            ? '汽水音乐连通正常：已返回「' + res.tracks[0].title + '」'
            : '汽水音乐搜索未返回结果'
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
  var PREFIX = 'sd';
  var ROOT_PREFIXES = ["sd_library_"];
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
 var original=p.getLibraryPage.bind(p); var actions=["openRecommend", "openUserPlaylists"]; var labels=["推荐", "我的歌单"]; var prefix="sd";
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
