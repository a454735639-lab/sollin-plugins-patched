(function () {
  const PLUGIN_VERSION = '1.0.3'; // 与 manifest.json 的 version 保持一致，由打包脚本同步
  const PROPFIND_BODY =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<d:propfind xmlns:d="DAV:">' +
    '<d:prop>' +
    '<d:resourcetype/>' +
    '<d:getcontentlength/>' +
    '<d:getcontenttype/>' +
    '<d:getlastmodified/>' +
    '<d:displayname/>' +
    '</d:prop>' +
    '</d:propfind>';

  const AUDIO_EXT_MAP = {
    flac: { quality: 'flac', badge: 'FLAC', mime: 'audio/flac' },
    wav: { quality: 'flac', badge: 'WAV', mime: 'audio/wav' },
    alac: { quality: 'flac', badge: 'ALAC', mime: 'audio/mp4' },
    aiff: { quality: 'flac', badge: 'AIFF', mime: 'audio/aiff' },
    aif: { quality: 'flac', badge: 'AIFF', mime: 'audio/aiff' },
    ape: { quality: 'flac', badge: 'APE', mime: 'audio/ape' },
    dsf: { quality: 'flac24bit', badge: 'DSD', mime: 'audio/dsf' },
    dff: { quality: 'flac24bit', badge: 'DSD', mime: 'audio/dff' },
    mp3: { quality: '320k', badge: 'MP3', mime: 'audio/mpeg' },
    m4a: { quality: '320k', badge: 'M4A', mime: 'audio/mp4' },
    aac: { quality: '320k', badge: 'AAC', mime: 'audio/aac' },
    ogg: { quality: '320k', badge: 'OGG', mime: 'audio/ogg' },
    opus: { quality: '320k', badge: 'OPUS', mime: 'audio/opus' },
    wma: { quality: '128k', badge: 'WMA', mime: 'audio/x-ms-wma' }
  };

  const COVER_NAMES = new Set([
    'cover.jpg', 'cover.jpeg', 'cover.png', 'cover.webp',
    'folder.jpg', 'folder.jpeg', 'folder.png',
    'front.jpg', 'front.png', 'album.jpg', 'album.png'
  ]);

  const dirCache = {};
  const proxiedCoverCache = {};
  const proxiedCoverCacheKeys = [];
  const proxiedCoverPending = {};
  const MAX_PROXIED_COVERS = 128;

  async function loadConfig() {
    const rawBase = String((await host.storage.kvGet('baseUrl')) || '').trim();
    const baseUrl = rawBase.replace(/\/+$/, '');
    const rawRoot = String((await host.storage.kvGet('rootPath')) || '/').trim();
    const rootPath = normalizeRelPath(rawRoot || '/');
    const username = String((await host.storage.kvGet('username')) || '').trim();
    const authMode = String((await host.storage.kvGet('authMode')) || 'Basic').trim();
    const syncDepth = Math.max(1, Math.min(3, parseInt(String((await host.storage.kvGet('syncDepth')) || '2'), 10) || 2));
    const password = String((await host.storage.secretGet('password')) || '');
    return { baseUrl, rootPath, username, password, authMode, syncDepth };
  }

  function buildAuthHeaders(cfg) {
    if (cfg.authMode === 'None') return {};
    if (cfg.authMode === 'Bearer') {
      return cfg.password ? { Authorization: 'Bearer ' + cfg.password } : {};
    }
    if (cfg.username || cfg.password) {
      const token = host.utils.buffer.bufToString(
        host.utils.buffer.from(cfg.username + ':' + cfg.password, 'utf8'),
        'base64'
      );
      return { Authorization: 'Basic ' + token };
    }
    return {};
  }

  function parseBaseOriginAndPath(baseUrl) {
    const m = /^(https?:\/\/[^\/]+)(\/.*)?$/i.exec(baseUrl);
    if (!m) return { origin: baseUrl, basePath: '' };
    const origin = m[1];
    const basePath = (m[2] || '').replace(/\/+$/, '');
    return { origin, basePath };
  }

  function normalizeRelPath(p) {
    const cleaned = '/' + String(p || '/').replace(/^\/+/, '').replace(/\/+$/, '');
    return cleaned === '/' ? '/' : cleaned;
  }

  function safeDecode(segment) {
    try {
      return decodeURIComponent(segment);
    } catch (_) {
      return segment;
    }
  }

  function encodePathSegments(pathStr) {
    const parts = String(pathStr || '/').split('/').filter(Boolean);
    if (!parts.length) return '/';
    return '/' + parts.map(seg => encodeURIComponent(safeDecode(seg))).join('/');
  }

  function joinUrl(baseUrl, relPath, isDir) {
    const rel = normalizeRelPath(relPath);
    if (rel === '/') return baseUrl + '/';
    return baseUrl + encodePathSegments(rel) + (isDir ? '/' : '');
  }

  function resolveHrefToRelPath(href, baseUrl) {
    const { origin, basePath } = parseBaseOriginAndPath(baseUrl);
    let raw = String(href || '').trim();
    if (/^https?:\/\//i.test(raw)) {
      if (raw.toLowerCase().startsWith(origin.toLowerCase())) {
        raw = raw.slice(origin.length);
      } else {
        const idx = raw.indexOf('/', raw.indexOf('://') + 3);
        raw = idx >= 0 ? raw.slice(idx) : '/';
      }
    }
    raw = raw.split('?')[0].split('#')[0];
    const decodedPath = raw.split('/').map(safeDecode).join('/');
    const decodedBase = basePath.split('/').map(safeDecode).join('/');

    let rel = decodedPath;
    if (decodedBase && rel.startsWith(decodedBase)) {
      rel = rel.slice(decodedBase.length) || '/';
    }
    return normalizeRelPath(rel);
  }

  function findChild(node, localName) {
    if (!node || !Array.isArray(node.children)) return null;
    const target = localName.toLowerCase();
    for (const c of node.children) {
      if (String(c.name || '').toLowerCase() === target) return c;
    }
    return null;
  }

  function findChildren(node, localName) {
    if (!node || !Array.isArray(node.children)) return [];
    const target = localName.toLowerCase();
    return node.children.filter(c => String(c.name || '').toLowerCase() === target);
  }

  function findDeep(node, localName) {
    if (!node || !Array.isArray(node.children)) return null;
    const target = localName.toLowerCase();
    for (const c of node.children) {
      if (String(c.name || '').toLowerCase() === target) return c;
      const nested = findDeep(c, localName);
      if (nested) return nested;
    }
    return null;
  }

  function formatBytes(num) {
    const n = Number(num || 0);
    if (!n || n <= 0) return '';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(0) + ' KB';
    return n + ' B';
  }

  function parseTrackName(fileName, parentDirName) {
    const dot = fileName.lastIndexOf('.');
    const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
    const cleanStem = stem.replace(/^\d{1,3}[\.\-\s_]+/, '').trim() || stem;
    const sep = cleanStem.indexOf(' - ');
    if (sep > 0) {
      return {
        artist: cleanStem.slice(0, sep).trim() || 'WebDAV',
        title: cleanStem.slice(sep + 3).trim() || cleanStem,
        album: parentDirName || 'WebDAV 云盘'
      };
    }
    return {
      artist: parentDirName || 'WebDAV 云盘',
      title: cleanStem,
      album: parentDirName || 'WebDAV 云盘'
    };
  }

  function extOf(name) {
    const dot = String(name || '').lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  }

  function stemOf(name) {
    const dot = String(name || '').lastIndexOf('.');
    return (dot > 0 ? name.slice(0, dot) : name).toLowerCase();
  }

  async function resolveProxiedCover(upstreamUrl, mimeType, authHeaders) {
    if (!upstreamUrl) return null;
    const headers = authHeaders || {};
    const hasAuth = Object.keys(headers).length > 0;
    if (!hasAuth) return upstreamUrl;

    // 有鉴权的 WebDAV 封面必须经宿主代理；缓存采用有上限的 LRU，
    // 避免浏览大量目录后持续累积 URL，同时合并同一封面的并发注册。
    if (Object.prototype.hasOwnProperty.call(proxiedCoverCache, upstreamUrl)) {
      const oldIndex = proxiedCoverCacheKeys.indexOf(upstreamUrl);
      if (oldIndex !== -1) proxiedCoverCacheKeys.splice(oldIndex, 1);
      proxiedCoverCacheKeys.push(upstreamUrl);
      return proxiedCoverCache[upstreamUrl];
    }
    if (proxiedCoverPending[upstreamUrl]) return proxiedCoverPending[upstreamUrl];

    const pending = (async function () {
      try {
        const proxied = await host.streamProxy.register({
          url: upstreamUrl,
          headers: headers,
          quality: 'cover',
          mimeType: mimeType || 'image/jpeg'
        });
        if (!proxied) return null;
        proxiedCoverCache[upstreamUrl] = proxied;
        proxiedCoverCacheKeys.push(upstreamUrl);
        while (proxiedCoverCacheKeys.length > MAX_PROXIED_COVERS) {
          const expired = proxiedCoverCacheKeys.shift();
          delete proxiedCoverCache[expired];
        }
        return proxied;
      } catch (_) {
        return null;
      } finally {
        delete proxiedCoverPending[upstreamUrl];
      }
    })();
    proxiedCoverPending[upstreamUrl] = pending;
    return pending;
  }

  async function propfindDir(cfg, relPath) {
    const normPath = normalizeRelPath(relPath);
    const url = joinUrl(cfg.baseUrl, normPath, true);
    const authHeaders = buildAuthHeaders(cfg);
    const resp = await host.net.request({
      url,
      method: 'PROPFIND',
      headers: Object.assign({
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8'
      }, authHeaders),
      body: PROPFIND_BODY
    });

    if (resp.statusCode === 401 || resp.statusCode === 403) {
      throw new Error('WebDAV 鉴权失败 (HTTP ' + resp.statusCode + ')，请检查用户名与密码');
    }
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      throw new Error('WebDAV PROPFIND 失败 (HTTP ' + resp.statusCode + ')');
    }

    const parsed = host.utils.xml.parse(resp.bodyText || '');
    const responses = findChildren(parsed, 'response');
    const dirs = [];
    const rawFiles = [];
    const lrcMap = {};
    let folderCoverEntry = null;

    for (const node of responses) {
      const hrefNode = findChild(node, 'href');
      if (!hrefNode || !hrefNode.text) continue;
      const itemRel = resolveHrefToRelPath(hrefNode.text, cfg.baseUrl);
      if (itemRel === normPath) continue;

      const propstat = findChild(node, 'propstat') || node;
      const prop = findChild(propstat, 'prop') || propstat;
      const resType = findChild(prop, 'resourcetype');
      const isCol = Boolean(
        (resType && findDeep(resType, 'collection')) ||
        String(hrefNode.text).trim().endsWith('/')
      );
      const displayNode = findChild(prop, 'displayname');
      const lengthNode = findChild(prop, 'getcontentlength');
      const mimeNode = findChild(prop, 'getcontenttype');

      const segments = itemRel.split('/').filter(Boolean);
      const baseName = segments.length ? segments[segments.length - 1] : '/';
      const name = (displayNode && displayNode.text) ? safeDecode(displayNode.text) : baseName;

      if (isCol) {
        dirs.push({ name, path: itemRel });
        continue;
      }

      const lowerName = name.toLowerCase();
      const ext = extOf(name);
      const upstreamUrl = joinUrl(cfg.baseUrl, itemRel, false);

      const LYRIC_EXT_RANK = { ttml: 6, elrc: 5, yrc: 4, qrc: 3, krc: 2, lrc: 1 };
      const lyricRank = LYRIC_EXT_RANK[ext] || 0;
      if (lyricRank > 0) {
        const stem = stemOf(name);
        const prev = lrcMap[stem];
        if (!prev || lyricRank > prev.rank) {
          lrcMap[stem] = { url: upstreamUrl, rank: lyricRank };
        }
      } else if (COVER_NAMES.has(lowerName) && !folderCoverEntry) {
        folderCoverEntry = {
          url: upstreamUrl,
          mime: (mimeNode && mimeNode.text) || (ext === 'png' ? 'image/png' : 'image/jpeg')
        };
      } else if (AUDIO_EXT_MAP[ext]) {
        rawFiles.push({
          name,
          ext,
          path: itemRel,
          sizeBytes: Number((lengthNode && lengthNode.text) || 0),
          mime: (mimeNode && mimeNode.text) || AUDIO_EXT_MAP[ext].mime,
          upstreamUrl
        });
      }
    }

    dirs.sort((a, b) => a.name.localeCompare(b.name));
    rawFiles.sort((a, b) => a.name.localeCompare(b.name));

    const parentParts = normPath.split('/').filter(Boolean);
    const parentName = parentParts.length ? parentParts[parentParts.length - 1] : 'WebDAV';
    const coverUrl = folderCoverEntry
      ? await resolveProxiedCover(folderCoverEntry.url, folderCoverEntry.mime, authHeaders)
      : null;

    const tracks = rawFiles.map(f => {
      const info = AUDIO_EXT_MAP[f.ext];
      const meta = parseTrackName(f.name, parentName);
      const lrcEntry = lrcMap[stemOf(f.name)];
      const lrcUrl = (lrcEntry && lrcEntry.url) || null;
      const trackId = 'webdav:' + host.utils.crypto.md5(f.path);
      return {
        id: trackId,
        sourceId: 'webdav',
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        durationMs: 0,
        coverUrl: coverUrl,
        quality: info.quality,
        pluginExtra: {
          davPath: f.path,
          upstreamUrl: f.upstreamUrl,
          mimeType: f.mime,
          sizeLabel: formatBytes(f.sizeBytes),
          formatBadge: info.badge,
          lrcUrl: lrcUrl
        }
      };
    });

    const listing = { path: normPath, dirs, tracks, coverUrl };
    dirCache[normPath] = listing;
    return listing;
  }

  function buildBreadcrumbs(rootPath, currentPath) {
    const normRoot = normalizeRelPath(rootPath);
    const normCur = normalizeRelPath(currentPath);
    const crumbs = [{ label: normRoot === '/' ? '根目录' : normRoot.split('/').filter(Boolean).pop(), path: normRoot }];
    if (normCur === normRoot) return crumbs;
    const relSuffix = normRoot === '/' ? normCur : (normCur.startsWith(normRoot) ? normCur.slice(normRoot.length) : normCur);
    const parts = relSuffix.split('/').filter(Boolean);
    let acc = normRoot === '/' ? '' : normRoot;
    for (const part of parts) {
      acc += '/' + part;
      crumbs.push({ label: part, path: acc });
    }
    return crumbs;
  }

  let syncedCacheMemo = null;

  function loadSyncedCache() {
    return Array.isArray(syncedCacheMemo) ? syncedCacheMemo : [];
  }

  // 宿主 KV 为异步：入口处 await 预热 memo，之后同步代码读 memo。
  async function ensureSyncedCache() {
    if (Array.isArray(syncedCacheMemo)) return syncedCacheMemo;
    try {
      const raw = await host.storage.kvGet('synced_tracks_json');
      const arr = raw ? JSON.parse(raw) : null;
      syncedCacheMemo = Array.isArray(arr) ? arr : [];
    } catch (_) {
      syncedCacheMemo = [];
    }
    return syncedCacheMemo;
  }

  async function saveSyncedCache(tracks) {
    await ensureSyncedCache();
    const map = {};
    for (const t of syncedCacheMemo) map[t.id] = t;
    for (const t of tracks) map[t.id] = t;
    const merged = Object.values(map).slice(0, 500);
    syncedCacheMemo = merged;
    try { host.storage.kvSet('synced_tracks_json', JSON.stringify(merged)); } catch (_) {}
    return merged;
  }

  async function collectRecursiveTracks(cfg, startPath, maxDepth) {
    const collected = [];
    async function walk(curPath, depth) {
      if (collected.length >= 400) return;
      const listing = await propfindDir(cfg, curPath);
      for (const t of listing.tracks) {
        if (collected.length < 400) collected.push(t);
      }
      if (depth < maxDepth) {
        for (const d of listing.dirs) {
          await walk(d.path, depth + 1);
        }
      }
    }
    await walk(startPath, 1);
    return collected;
  }

  function buildUnconfiguredPage() {
    return {
      title: 'WebDAV 云盘音乐',
      blocks: [
        {
          id: 'webdav_setup',
          type: 'grouped_cards',
          title: '连接你的 WebDAV 私有云盘',
          items: [
            {
              id: 'setup_btn',
              title: '配置 WebDAV 服务器地址与密钥',
              subtitle: '支持 Alist / 群晖 / Nextcloud / 坚果云，密码加密保存于系统密钥链',
              actionId: 'openSettings',
              payload: {}
            }
          ]
        }
      ]
    };
  }

  function buildDirectoryPage(cfg, listing) {
    const items = [];
    for (const d of listing.dirs) {
      items.push({
        id: 'dir:' + d.path,
        title: d.name,
        subtitle: d.path,
        actionId: 'openDir',
        payload: { path: d.path },
        presentation: {
          coverShape: 'folderIcon',
          metadataLine: '文件夹'
        }
      });
    }
    for (let i = 0; i < listing.tracks.length; i++) {
      const t = listing.tracks[i];
      const extra = t.pluginExtra || {};
      const meta = [t.artist, extra.sizeLabel].filter(Boolean).join(' · ');
      items.push({
        id: t.id,
        title: t.title,
        subtitle: t.artist,
        coverUrl: t.coverUrl,
        actionId: 'playDirTrack',
        payload: { path: listing.path, index: i },
        presentation: {
          coverShape: 'square',
          metadataLine: meta,
          badges: extra.formatBadge ? [{ text: extra.formatBadge }] : []
        }
      });
    }

    return {
      title: 'WebDAV · ' + (listing.path === '/' ? '根目录' : listing.path.split('/').filter(Boolean).pop()),
      blocks: [
        {
          id: 'webdav_actions',
          type: 'chips_bar',
          chips: [
            {
              id: 'sync_dir',
              label: '同步当前目录至曲库',
              selected: true,
              actionId: 'syncCurrentDir',
              payload: { path: listing.path }
            },
            {
              id: 'open_cfg',
              label: '服务器配置',
              selected: false,
              actionId: 'openSettings',
              payload: {}
            }
          ]
        },
        {
          id: 'webdav_tree',
          type: 'directory_tree',
          title: listing.dirs.length + ' 个目录 · ' + listing.tracks.length + ' 首音频',
          breadcrumbs: buildBreadcrumbs(cfg.rootPath, listing.path),
          items: items
        }
      ]
    };
  }

  globalThis.sollinPlugin = {
    async onActivate() {
      host.log('info', 'WebDAV provider plugin v' + PLUGIN_VERSION + ' activated');
    },

    async testConnection() {
      const cfg = await loadConfig();
      if (!cfg.baseUrl) {
        return { message: '请先填写 WebDAV 服务器地址' };
      }
      const listing = await propfindDir(cfg, cfg.rootPath);
      return {
        message: 'WebDAV 连接成功：发现 ' + listing.dirs.length + ' 个目录，' + listing.tracks.length + ' 首音频'
      };
    },

    async getLibraryPage(arg) {
      const cfg = await loadConfig();
      if (!cfg.baseUrl) return buildUnconfiguredPage();
      await ensureSyncedCache();
      const targetPath = (arg && arg.path && arg.path !== '/') ? arg.path : cfg.rootPath;
      const listing = await propfindDir(cfg, targetPath);
      return buildDirectoryPage(cfg, listing);
    },

    async getHomeSections() {
      const cached = await ensureSyncedCache();
      if (!cached.length) return [];
      return [
        {
          id: 'webdav_recent',
          type: 'horizontal_shelf',
          title: 'WebDAV · 云盘无损',
          items: cached.slice(0, 12).map((t, i) => ({
            id: t.id,
            title: t.title,
            subtitle: t.artist,
            coverUrl: t.coverUrl,
            actionId: 'playCached',
            payload: { index: i },
            presentation: {
              coverShape: 'square',
              badges: [{ text: (t.pluginExtra && t.pluginExtra.formatBadge) || 'DAV' }]
            }
          }))
        }
      ];
    },

    async search(arg) {
      const q = String((arg && arg.query) || '').trim().toLowerCase();
      if (!q) return { tracks: [], total: 0, hasMore: false };
      const page = Math.max(1, Number((arg && arg.page) || 1));
      const limit = Math.max(1, Number((arg && arg.limit) || 30));
      let pool = await ensureSyncedCache();
      if (!pool.length) {
        const cfg = await loadConfig();
        if (cfg.baseUrl) {
          try {
            const listing = await propfindDir(cfg, cfg.rootPath);
            pool = listing.tracks;
          } catch (_) {}
        }
      }
      const matched = pool.filter(t =>
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.artist || '').toLowerCase().includes(q) ||
        String(t.album || '').toLowerCase().includes(q)
      );
      const start = (page - 1) * limit;
      return {
        tracks: matched.slice(start, start + limit),
        total: matched.length,
        hasMore: start + limit < matched.length
      };
    },

    async resolveStream(arg) {
      const track = (arg && arg.track) || {};
      const extra = track.pluginExtra || {};
      const cfg = await loadConfig();
      if (!cfg.baseUrl) return null;
      const upstreamUrl = extra.upstreamUrl || (extra.davPath ? joinUrl(cfg.baseUrl, extra.davPath, false) : null);
      if (!upstreamUrl) return null;
      return {
        url: upstreamUrl,
        headers: buildAuthHeaders(cfg),
        quality: track.quality || 'flac',
        mimeType: extra.mimeType || 'audio/flac'
      };
    },

    async getLyrics(arg) {
      const track = (arg && arg.track) || {};
      const extra = track.pluginExtra || {};
      if (!extra.lrcUrl) return null;
      const cfg = await loadConfig();
      const resp = await host.net.request({
        url: extra.lrcUrl,
        method: 'GET',
        headers: buildAuthHeaders(cfg)
      });
      if (resp.statusCode >= 200 && resp.statusCode < 300 && resp.bodyText) {
        return { lyric: resp.bodyText };
      }
      return null;
    },

    async invokeAction(arg) {
      const actionId = arg && arg.actionId;
      const payload = (arg && arg.payload) || {};
      const cfg = await loadConfig();

      if (actionId === 'openSettings') {
        return { openSettings: true };
      }
      if (!cfg.baseUrl) {
        return { openSettings: true, toast: '请先配置 WebDAV 服务器' };
      }
      if (actionId === 'openDir') {
        const listing = await propfindDir(cfg, payload.path || cfg.rootPath);
        return { page: buildDirectoryPage(cfg, listing) };
      }
      if (actionId === 'playDirTrack') {
        const dirPath = normalizeRelPath(payload.path || cfg.rootPath);
        const listing = dirCache[dirPath] || (await propfindDir(cfg, dirPath));
        return {
          playTracks: listing.tracks,
          startIndex: Number(payload.index || 0)
        };
      }
      if (actionId === 'playCached') {
        const cached = await ensureSyncedCache();
        return {
          playTracks: cached,
          startIndex: Number(payload.index || 0)
        };
      }
      if (actionId === 'syncCurrentDir') {
        const target = normalizeRelPath(payload.path || cfg.rootPath);
        const discovered = await collectRecursiveTracks(cfg, target, cfg.syncDepth);
        await saveSyncedCache(discovered);
        const syncedCount = await host.library.upsertTracks(discovered);
        return {
          toast: '已将 ' + syncedCount + ' 首 WebDAV 曲目同步至统一曲库'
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
      page.subtitle = page.subtitle || "浏览云盘中的音乐文件夹，支持多种无损音频格式与曲库同步。";
      var intro = { id: "provider-webdav_v6_intro", type: 'grouped_cards', title: "WebDAV 私人音乐库", items: [{"id": "webdav_home_hint", "title": "云端音乐空间", "subtitle": "按文件夹浏览、连续播放，并可同步到统一曲库", "presentation": {"badges": [{"text": "云盘音乐"}]}}] };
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
