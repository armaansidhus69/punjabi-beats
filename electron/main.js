/* global __dirname, process */
/**
 * Punjabi Beats — desktop shell (Windows / Linux / macOS).
 * Serves the exported Expo web bundle from dist/ on a loopback port and
 * opens a frameless-ish window. No external server needed.
 */
const { app, BrowserWindow, globalShortcut, ipcMain, nativeTheme, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Improve smooth scrolling and backdrop-blur performance on Windows/Linux PCs
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

const DIST = path.join(__dirname, '..', 'dist');
const PORT = 41731;
let activePort = PORT;

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.map': 'application/json',
};

const PATHFINDER_URL = 'https://api-partner.spotify.com/pathfinder/v1/query';
const FETCH_PLAYLIST_HASH = '19ff1327c29e99c208c86d7a9d8f1929cfdf3d3202a0ff4253c821f1901aa94d';
const SPOTIFY_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

function elog(level, event, context) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    env: app.isPackaged ? 'production' : 'development',
    service: 'electron-main',
    event,
    ...(context || {}),
  });
  if (level === 'error' || level === 'fatal') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}

process.on('uncaughtException', (err) => {
  elog('fatal', 'process.uncaught_exception', { message: err?.message, stack: err?.stack });
});
process.on('unhandledRejection', (reason) => {
  elog('error', 'process.unhandled_rejection', { reason: String(reason) });
});

function extractEmbedToken(html) {
  try {
    const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!m) return null;
    const pageProps = JSON.parse(m[1])?.props?.pageProps;
    return pageProps?.state?.settings?.session?.accessToken || pageProps?.settings?.session?.accessToken || null;
  } catch {
    return null;
  }
}

async function fetchRemainingSpotifyTracks(kind, id, token, startOffset) {
  const out = [];
  let offset = startOffset;
  let activeToken = token;

  for (let page = 0; page < 50; page++) {
    const variables = JSON.stringify({ uri: `spotify:${kind}:${id}`, offset, limit: 100 });
    const extensions = JSON.stringify({ persistedQuery: { version: 1, sha256Hash: FETCH_PLAYLIST_HASH } });
    const u = `${PATHFINDER_URL}?operationName=${encodeURIComponent(kind === 'album' ? 'fetchAlbum' : 'fetchPlaylist')}&variables=${encodeURIComponent(variables)}&extensions=${encodeURIComponent(extensions)}`;
    let res = null;
    let rateAttempts = 0;
    let refreshedAuth = false;

    while (true) {
      let attemptRes;
      try {
        attemptRes = await fetch(u, {
          headers: {
            'User-Agent': SPOTIFY_UA,
            Authorization: `Bearer ${activeToken}`,
            'App-platform': 'WebPlayer',
            Accept: 'application/json',
          },
        });
      } catch {
        res = null;
        break;
      }

      if (attemptRes.status === 429) {
        rateAttempts++;
        elog('warn', 'spotify.rate_limited', { kind, id, attempt: rateAttempts });
        if (rateAttempts >= 3) {
          res = null;
          break;
        }
        const raRaw = attemptRes.headers?.get?.('retry-after');
        const raSec = raRaw ? Number.parseFloat(raRaw) : 0;
        const waitSec = Number.isFinite(raSec) && raSec > 0 ? raSec : 0;
        await sleepMs((waitSec + 1) * 1000);
        continue;
      }

      if ((attemptRes.status === 401 || attemptRes.status === 403) && !refreshedAuth) {
        refreshedAuth = true;
        try {
          const embedRes = await fetch(`https://open.spotify.com/embed/${kind}/${encodeURIComponent(id)}`, {
            headers: {
              'User-Agent': SPOTIFY_UA,
              Accept: 'text/html,application/xhtml+xml',
            },
          });
          const fresh = embedRes.ok ? extractEmbedToken(await embedRes.text()) : null;
          if (fresh) {
            activeToken = fresh;
            continue;
          }
        } catch { /* fall through */ }
        res = null;
        break;
      }

      res = attemptRes;
      break;
    }

    if (!res || !res.ok) break;
    let body;
    try { body = await res.json(); } catch { break; }
    const content = body?.data?.playlistV2?.content || body?.data?.album?.tracks || body?.data?.albumUnion?.tracks;
    const items = content?.items;
    if (!Array.isArray(items) || !items.length) break;
    for (const item of items) {
      const d = item?.itemV2?.data || item;
      const title = String(d?.name || '').replace(/\u00a0/g, ' ').trim();
      if (!title) continue;
      const rawArtists = Array.isArray(d?.artists) ? d.artists : d?.artists?.items || [];
      const artists = rawArtists
        .map((a) => String(a?.profile?.name || a?.name || '').replace(/\u00a0/g, ' ').trim())
        .filter(Boolean);
      const durMs = d?.trackDuration?.totalMilliseconds ?? d?.duration?.totalMilliseconds ?? 0;
      const track = {
        title,
        artist: artists.join(', '),
        artists,
        durationSec: Math.max(0, Math.round(durMs / 1000)),
      };
      const alb = String(d?.albumOfTrack?.name || '').replace(/\u00a0/g, ' ').trim();
      if (alb) track.album = alb;
      if (d?.contentRating?.label === 'EXPLICIT' || typeof d?.isExplicit === 'boolean') {
        track.isExplicit = Boolean(d?.contentRating?.label === 'EXPLICIT' || d?.isExplicit);
      }
      out.push(track);
    }
    const total = Number(content?.totalCount) || 0;
    offset += items.length;
    if (total && offset >= total) break;
  }
  return out;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const reqId = (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()) || `el_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${activePort}`);
      if (reqUrl.pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Request-ID': reqId });
        res.end(JSON.stringify({ status: 'ok', service: 'electron-main', port: activePort, uptimeSec: Math.round(process.uptime()) }));
        return;
      }
      if (reqUrl.pathname === '/api/spotify-playlist') {
        const id = reqUrl.searchParams.get('id') || '';
        const kind = reqUrl.searchParams.get('kind') === 'album' ? 'album' : 'playlist';
        if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
          elog('warn', 'spotify.invalid_id', { requestId: reqId, kind });
          res.writeHead(400, { 'Content-Type': 'application/json', 'X-Request-ID': reqId });
          res.end(JSON.stringify({ error: 'Invalid Spotify playlist or album ID.' }));
          return;
        }
        try {
          const upstream = await fetch(`https://open.spotify.com/embed/${kind}/${encodeURIComponent(id)}`, {
            headers: {
              'User-Agent': SPOTIFY_UA,
              Accept: 'text/html,application/xhtml+xml',
            },
          });
          const html = await upstream.text();
          let extraTracks = [];
          const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
          if (m) {
            try {
              const pageProps = JSON.parse(m[1])?.props?.pageProps;
              const entity = pageProps?.state?.data?.entity;
              const token = pageProps?.state?.settings?.session?.accessToken || pageProps?.settings?.session?.accessToken;
              const firstLen = Array.isArray(entity?.trackList) ? entity.trackList.length : 0;
              const total = Number(entity?.totalTracks) || 0;
              if (token && (total > firstLen || firstLen >= 100)) {
                extraTracks = await fetchRemainingSpotifyTracks(kind, id, token, firstLen);
              }
            } catch { /* fallback to embed tracks */ }
          }
          res.writeHead(200, { 'Content-Type': 'application/json', 'X-Request-ID': reqId });
          res.end(JSON.stringify({ status: upstream.status, html, extraTracks }));
        } catch (err) {
          elog('error', 'spotify.upstream_failed', { requestId: reqId, kind, id, message: err?.message });
          res.writeHead(502, { 'Content-Type': 'application/json', 'X-Request-ID': reqId });
          res.end(JSON.stringify({ error: 'Could not reach Spotify.' }));
        }
        return;
      }

      if (reqUrl.pathname === '/auth/callback') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><html><body style="background:#09090b;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p id="m">Completing sign-in...</p><script>fetch('/auth/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hash:location.hash,search:location.search})}).then(()=>{document.getElementById('m').textContent='Signed in! You can close this tab and return to Punjabi Beats.';});</script></body></html>`);
        return;
      }

      if (reqUrl.pathname === '/auth/complete' && req.method === 'POST') {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          try {
            const { hash = '', search = '' } = JSON.parse(body || '{}');
            if (win) {
              const sep = search ? '&' : '?';
              win.loadURL(`http://127.0.0.1:${activePort}/${search}${sep}auth_ts=${Date.now()}${hash}`);
              if (win.isMinimized()) win.restore();
              win.focus();
            }
          } catch {}
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{"ok":true}');
        });
        return;
      }

      let urlPath = decodeURIComponent(reqUrl.pathname);
      if (urlPath === '/') urlPath = '/index.html';
      const file = path.join(DIST, urlPath);
      if (!file.startsWith(DIST)) {
        elog('warn', 'static.forbidden_path', { urlPath });
        res.writeHead(403);
        res.end();
        return;
      }
      fs.readFile(file, (err, data) => {
        if (err) {
          // SPA fallback
          fs.readFile(path.join(DIST, 'index.html'), (e2, html) => {
            if (e2) { res.writeHead(404); res.end('not found'); return; }
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(html);
          });
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.once('error', () => {
      server.listen(0, '127.0.0.1', () => {
        activePort = server.address().port;
        resolve(server);
      });
    });
    server.listen(PORT, '127.0.0.1', () => {
      activePort = server.address().port;
      elog('info', 'server.listening', { port: activePort });
      resolve(server);
    });
  });
}

const YT_CLIENTS = [
  {
    client: { clientName: 'VISIONOS', clientVersion: '0.1', osName: 'visionOS', osVersion: '1.0' },
    headers: { 'Content-Type': 'application/json' },
  },
  {
    client: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', androidSdkVersion: 33 },
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 13; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip',
      'X-YouTube-Client-Name': '28',
      'X-YouTube-Client-Version': '1.60.19',
    },
  },
  {
    client: { clientName: 'IOS', clientVersion: '19.45.4' },
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
      'X-YouTube-Client-Name': '5',
      'X-YouTube-Client-Version': '19.45.4',
    },
  },
  {
    client: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0' },
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '85',
      'X-YouTube-Client-Version': '2.0',
    },
  },
];

ipcMain.handle('innertube:status', async () => ({
  available: true,
  platform: 'windows',
  bridge: 'electron-ipc',
  activeRequests: 0,
  clients: YT_CLIENTS.map((c) => c.client.clientName),
}));

ipcMain.handle('innertube:search', async (_event, query, limit = 10) => {
  const q = String(query || '').trim();
  if (!q) return [];
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'IN' } },
        query: q,
      }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const out = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object' || out.length >= limit) return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      const vr = node.videoRenderer;
      if (vr && typeof vr.videoId === 'string' && !seen.has(vr.videoId)) {
        const title = (vr.title?.simpleText || (vr.title?.runs || []).map((r) => r.text || '').join('')).trim();
        const byline = (
          vr.ownerText?.simpleText ||
          (vr.ownerText?.runs || []).map((r) => r.text || '').join('') ||
          vr.shortBylineText?.simpleText ||
          (vr.shortBylineText?.runs || []).map((r) => r.text || '').join('') ||
          'YouTube'
        ).replace(/\s*-\s*Topic$/i, '').trim();
        const lenStr = vr.lengthText?.simpleText || (vr.lengthText?.runs || []).map((r) => r.text || '').join('');
        const parts = String(lenStr).trim().split(':').map((n) => parseInt(n, 10));
        const dur = parts.length === 2 && parts.every((n) => !Number.isNaN(n))
          ? parts[0] * 60 + parts[1]
          : parts.length === 3 && parts.every((n) => !Number.isNaN(n))
            ? parts[0] * 3600 + parts[1] * 60 + parts[2]
            : 0;
        const thumbs = vr.thumbnail?.thumbnails || [];
        const artwork = thumbs.length ? thumbs[thumbs.length - 1].url || '' : `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
        if (title && dur > 0) {
          seen.add(vr.videoId);
          out.push({ id: `yt:${vr.videoId}`, title, artist: byline, album: '', duration: dur, artwork });
        }
      }
      for (const val of Object.values(node)) {
        if (val && typeof val === 'object') walk(val);
      }
    };
    walk(data);
    return out;
  } catch {
    return [];
  }
});

let cachedVisitorData = null;
let visitorDataExpiresAt = 0;

async function getOrMintVisitorData() {
  const now = Date.now();
  if (cachedVisitorData && now < visitorDataExpiresAt) return cachedVisitorData;
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241201.01.00', hl: 'en', gl: 'IN' } },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const visitor = data?.responseContext?.visitorData;
    if (typeof visitor === 'string' && visitor.length > 0) {
      cachedVisitorData = visitor;
      visitorDataExpiresAt = now + 3_600_000;
      return visitor;
    }
  } catch {
    // ignore visitor_id mint errors
  }
  return null;
}

ipcMain.handle('innertube:resolve', async (_event, videoId) => {
  const cleanId = String(videoId || '').replace(/^yt:/, '').trim();
  if (!cleanId) return null;
  const visitorData = await getOrMintVisitorData();
  for (const { client, headers } of YT_CLIENTS) {
    try {
      const reqHeaders = visitorData ? { ...headers, 'X-Goog-Visitor-Id': visitorData } : headers;
      const clientPayload = visitorData ? { ...client, visitorData } : client;
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          videoId: cleanId,
          context: { client: clientPayload },
          contentCheckOk: true,
          racyOk: true,
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') continue;
      const all = [
        ...(data?.streamingData?.adaptiveFormats ?? []),
        ...(data?.streamingData?.formats ?? []),
      ];
      const audio = all
        .filter((f) => typeof f.url === 'string' && f.url.length > 0 && (f.mimeType ?? '').includes('audio'))
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (audio[0]?.url) return audio[0].url;
    } catch {
      // try next client
    }
  }
  return null;
});

let win;

async function createWindow() {
  const server = await startServer();
  win = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 380,
    minHeight: 560,
    show: false,
    backgroundColor: '#050805',
    title: 'Punjabi Beats',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(`http://127.0.0.1:${activePort}`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { server.close(); win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  createWindow();
  const sendMedia = (action) => {
    if (win && !win.isDestroyed()) {
      win.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('pb-media-key',{detail:'${action}'}))`).catch(() => {});
    }
  };
  globalShortcut.register('MediaPlayPause', () => sendMedia('toggle'));
  globalShortcut.register('MediaNextTrack', () => sendMedia('next'));
  globalShortcut.register('MediaPreviousTrack', () => sendMedia('prev'));
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('will-quit', () => {
  elog('info', 'app.will_quit');
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
