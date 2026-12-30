#!/usr/bin/env node
/**
 * InnerTubeX server — a local YouTube Music backend for Punjabi Beats.
 *
 * Implements the exact API the app's `src/api/innertubex.ts` expects:
 *   GET /api/health          -> text containing "ok"
 *   GET /api/search?q=...&filter=songs|videos
 *                            -> { items: [{ id, type, title, thumbnail, artists, album, durationSeconds }] }
 *   GET /api/audio/:id       -> 302 redirect to the resolved audio stream
 *                               (add ?proxy=1 to stream through this server instead —
 *                                useful for web CORS; add ?format=json to get the URL as JSON)
 *   GET /stream?id=yt:ID     -> same as /api/audio (cloud-function compatible alias)
 *
 * No dependencies. Node 18+ (uses global fetch).
 */

import http from 'node:http';

const PORT = Number.parseInt(process.env.PORT ?? '8080', 10);
const HOST = process.env.HOST ?? '127.0.0.1';
const YT_COOKIE = process.env.YT_COOKIE ?? '';

const YT_WEB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range, X-Request-ID',
  'Access-Control-Expose-Headers': 'Content-Type, Content-Length, Accept-Ranges, Location',
};

const FETCH_TIMEOUT_SEARCH = 12_000;
const FETCH_TIMEOUT_PLAYER = 6_000;
const FETCH_TIMEOUT_FALLBACK = 6_000;

async function timedFetch(url, init = {}, timeoutMs = FETCH_TIMEOUT_PLAYER) {
  const signal = AbortSignal.timeout(timeoutMs);
  const callerSignal = init.signal;
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  callerSignal?.addEventListener('abort', onAbort, { once: true });
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: ac.signal });
  } finally {
    callerSignal?.removeEventListener('abort', onAbort);
    signal.removeEventListener('abort', onAbort);
  }
}

function runsText(node) {
  if (!node || typeof node !== 'object') return '';
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((r) => r.text ?? '').join('');
  return '';
}

function parseDurationSec(raw) {
  const parts = String(raw).trim().split(':').map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function collectVideoRenderers(obj, out, seen, limit) {
  if (!obj || typeof obj !== 'object' || out.length >= limit) return;
  if (Array.isArray(obj)) {
    for (const item of obj) collectVideoRenderers(item, out, seen, limit);
    return;
  }
  const rec = obj;
  const vr = rec.videoRenderer;
  if (vr && typeof vr.videoId === 'string' && !seen.has(vr.videoId)) {
    const id = vr.videoId;
    const title = runsText(vr.title).trim();
    const byline = (
      runsText(vr.ownerText) || runsText(vr.shortBylineText) || runsText(vr.longBylineText) || 'YouTube'
    ).trim();
    const duration = parseDurationSec(runsText(vr.lengthText));
    const thumbs = vr.thumbnail?.thumbnails ?? [];
    const thumbnail = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    if (id && title && duration > 0) {
      seen.add(id);
      out.push({
        id,
        type: 'song',
        title,
        artists: [byline.replace(/\s*-\s*Topic$/i, '')],
        album: '',
        durationSeconds: duration,
        thumbnail,
      });
    }
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') collectVideoRenderers(val, out, seen, limit);
  }
}

async function innerTubeSearch(query, limit, reqSignal) {
  const res = await timedFetch(
    'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      method: 'POST',
      signal: reqSignal,
      headers: { 'Content-Type': 'application/json', 'User-Agent': YT_WEB_UA },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'IN' } },
        query,
      }),
    },
    FETCH_TIMEOUT_SEARCH,
  );
  if (!res.ok) throw new Error(`search HTTP ${res.status}`);
  const data = await res.json();
  const items = [];
  collectVideoRenderers(data, items, new Set(), limit);
  return items;
}

const PIPED = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];
const INVIDIOUS = ['https://inv.nadeko.net', 'https://invidious.nerdvpn.de'];

async function pipedSearch(query, limit, reqSignal) {
  for (const base of PIPED) {
    try {
      const res = await timedFetch(
        `${base}/search?q=${encodeURIComponent(query)}&filter=music_songs`,
        { signal: reqSignal, headers: { 'User-Agent': YT_WEB_UA } },
        FETCH_TIMEOUT_FALLBACK,
      );
      if (!res.ok) continue;
      const json = await res.json();
      const out = [];
      for (const it of json.items ?? []) {
        const vid = String(it.url ?? '').match(/[?&]v=([A-Za-z0-9_-]{6,})/)?.[1];
        if (!vid || !it.title) continue;
        out.push({
          id: vid,
          type: 'song',
          title: it.title,
          artists: [it.uploaderName ?? 'YouTube Music'],
          album: '',
          durationSeconds: it.duration > 0 ? it.duration : 0,
          thumbnail: it.thumbnail ?? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        });
        if (out.length >= limit) break;
      }
      if (out.length) return out;
    } catch {
      /* next instance */
    }
  }
  return [];
}

async function searchAll(query, limit, reqSignal) {
  try {
    const items = await innerTubeSearch(query, limit, reqSignal);
    if (items.length) return items;
  } catch (err) {
    if (reqSignal?.aborted) throw err;
  }
  const piped = await pipedSearch(query, limit, reqSignal);
  if (piped.length) return piped;
  return [];
}

const PLAYER_CLIENTS = [
  {
    clientName: 'VISIONOS',
    clientVersion: '0.1',
    headers: { 'Content-Type': 'application/json' },
  },
  {
    clientName: 'ANDROID_VR',
    clientVersion: '1.60.19',
    androidSdkVersion: 33,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 13; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip',
    },
  },
  {
    clientName: 'IOS',
    clientVersion: '19.45.4',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
    },
  },
  {
    clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    clientVersion: '2.0',
    headers: { 'Content-Type': 'application/json' },
  },
  {
    clientName: 'WEB',
    clientVersion: '2.20241126.01.00',
    headers: { 'Content-Type': 'application/json', 'User-Agent': YT_WEB_UA },
  },
];

function pickBestAudioUrl(data) {
  const adaptive = data?.streamingData?.adaptiveFormats ?? [];
  const audio = adaptive
    .filter((f) => f.url && String(f.mimeType ?? '').startsWith('audio/'))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  if (audio[0]?.url) return audio[0].url;
  const fallback = (data?.streamingData?.formats ?? []).find((f) => f.url);
  return fallback?.url ?? null;
}

let cachedVisitorData = null;
let visitorDataExpiresAt = 0;

async function getOrMintVisitorData(reqSignal) {
  const now = Date.now();
  if (cachedVisitorData && now < visitorDataExpiresAt) return cachedVisitorData;
  try {
    const res = await timedFetch(
      'https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false',
      {
        method: 'POST',
        signal: reqSignal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241201.01.00', hl: 'en', gl: 'IN' } },
        }),
      },
      3000,
    );
    if (!res.ok) return null;
    const data = await res.json();
    const visitor = data?.responseContext?.visitorData;
    if (typeof visitor === 'string' && visitor.length > 0) {
      cachedVisitorData = visitor;
      visitorDataExpiresAt = now + 3_600_000;
      return visitor;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function resolveViaInnerTubePlayer(videoId, reqSignal) {
  const visitorData = await getOrMintVisitorData(reqSignal);
  for (const { clientName, clientVersion, androidSdkVersion, headers } of PLAYER_CLIENTS) {
    try {
      const reqHeaders = {
        ...headers,
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
        ...(YT_COOKIE ? { Cookie: YT_COOKIE } : {}),
      };
      const res = await timedFetch(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        {
          method: 'POST',
          signal: reqSignal,
          headers: reqHeaders,
          body: JSON.stringify({
            context: {
              client: {
                clientName,
                clientVersion,
                ...(androidSdkVersion ? { androidSdkVersion } : {}),
                ...(visitorData ? { visitorData } : {}),
              },
              thirdParty: { embedUrl: 'https://www.youtube.com/' },
            },
            videoId,
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        },
        FETCH_TIMEOUT_PLAYER,
      );
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') continue;
      const url = pickBestAudioUrl(data);
      if (url) return url;
    } catch {
      /* next client */
    }
  }
  return null;
}

async function resolveViaInvidious(videoId, reqSignal) {
  for (const base of INVIDIOUS) {
    try {
      const res = await timedFetch(
        `${base}/api/v1/videos/${encodeURIComponent(videoId)}`,
        { signal: reqSignal, headers: { 'User-Agent': YT_WEB_UA } },
        FETCH_TIMEOUT_FALLBACK,
      );
      if (!res.ok) continue;
      const data = await res.json();
      const streams = (data.adaptiveFormats ?? [])
        .filter((f) => f.url && String(f.type ?? '').startsWith('audio/'))
        .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));
      if (streams[0]?.url) return streams[0].url;
    } catch {
      /* next instance */
    }
  }
  return null;
}

async function resolveViaPiped(videoId, reqSignal) {
  for (const base of PIPED) {
    try {
      const res = await timedFetch(
        `${base}/streams/${encodeURIComponent(videoId)}`,
        { signal: reqSignal, headers: { 'User-Agent': YT_WEB_UA } },
        FETCH_TIMEOUT_FALLBACK,
      );
      if (!res.ok) continue;
      const data = await res.json();
      const streams = (data.audioStreams ?? [])
        .filter((s) => s.url)
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (streams[0]?.url) return streams[0].url;
    } catch {
      /* next instance */
    }
  }
  return null;
}

async function resolveStreamUrl(videoId, reqSignal) {
  const viaPlayer = await resolveViaInnerTubePlayer(videoId, reqSignal);
  if (viaPlayer) return viaPlayer;
  const viaInvidious = await resolveViaInvidious(videoId, reqSignal);
  if (viaInvidious) return viaInvidious;
  return resolveViaPiped(videoId, reqSignal);
}

function sendJson(res, status, obj) {
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

async function proxyStream(res, url, req) {
  const upstream = await timedFetch(url, {
    headers: req.headers.range ? { Range: req.headers.range } : {},
  });
  const headers = {
    ...CORS,
    'Content-Type': upstream.headers.get('content-type') ?? 'audio/mp4',
  };
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(h);
    if (v) headers[h] = v;
  }
  res.writeHead(upstream.status, headers);
  if (upstream.body) {
    for await (const chunk of upstream.body) {
      if (res.destroyed) return;
      res.write(chunk);
    }
  }
  res.end();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;
  const { searchParams } = url;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  if (path === '/api/health' || path === '/health') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'innertubex-local' }));
    return;
  }

  if (path === '/api/search' || path === '/search') {
    const q = (searchParams.get('q') ?? '').trim();
    const limit = Math.min(30, Math.max(1, Number.parseInt(searchParams.get('limit') ?? '20', 10) || 20));
    if (!q) {
      sendJson(res, 200, { items: [] });
      return;
    }
    try {
      const items = await searchAll(q, limit, req.socket.errored ? AbortSignal.abort() : undefined);
      sendJson(res, 200, { items });
    } catch (err) {
      sendJson(res, 502, { items: [], error: err instanceof Error ? err.message : 'search failed' });
    }
    return;
  }

  let videoId = null;
  const audioMatch = path.match(/^\/api\/audio\/([^/?]+)/);
  if (audioMatch) {
    videoId = decodeURIComponent(audioMatch[1]).replace(/^yt:/, '').trim();
  } else if (path === '/stream' || path === '/api/stream') {
    videoId = (searchParams.get('id') ?? '').replace(/^yt:/, '').trim();
  }

  if (videoId) {
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      sendJson(res, 400, { error: 'Invalid video id' });
      return;
    }
    let streamUrl;
    try {
      streamUrl = await resolveStreamUrl(videoId);
    } catch {
      streamUrl = null;
    }
    if (!streamUrl) {
      sendJson(res, 502, { error: 'Stream unavailable (try running this server on a home network IP)' });
      return;
    }
    if (searchParams.get('format') === 'json') {
      sendJson(res, 200, { streamUrl });
      return;
    }
    if (searchParams.get('proxy') === '1') {
      await proxyStream(res, streamUrl, req);
      return;
    }
    res.writeHead(302, { ...CORS, Location: streamUrl });
    res.end();
    return;
  }

  sendJson(res, 404, { error: 'Not found', endpoints: ['/api/health', '/api/search?q=', '/api/audio/:id', '/stream?id='] });
});

server.listen(PORT, HOST, () => {
  console.log(`InnerTubeX local server listening on http://${HOST}:${PORT}`);
  console.log(`Set this as the InnerTubeX URL in Punjabi Beats (Settings -> InnerTubeX).`);
});
