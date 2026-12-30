import http from 'node:http';
import { URL } from 'node:url';

const PORT = Number(process.env.PORT || 8080);
const YT_COOKIE = process.env.YT_COOKIE || '';

const YT_CLIENTS = [
  {
    name: 'VISIONOS',
    client: { clientName: 'VISIONOS', clientVersion: '0.1', osName: 'visionOS', osVersion: '1.0' },
    headers: { 'Content-Type': 'application/json' },
  },
  {
    name: 'ANDROID_VR',
    client: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', androidSdkVersion: 33 },
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 13; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip',
      'X-YouTube-Client-Name': '28',
      'X-YouTube-Client-Version': '1.60.19',
    },
  },
  {
    name: 'IOS',
    client: { clientName: 'IOS', clientVersion: '19.45.4' },
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
      'X-YouTube-Client-Name': '5',
      'X-YouTube-Client-Version': '19.45.4',
    },
  },
  {
    name: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    client: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0' },
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '85',
      'X-YouTube-Client-Version': '2.0',
    },
  },
];

function corsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
}

function sendJson(res, status, data) {
  corsHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function fetchWithTimeout(url, opts = {}, ms = 4000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ac.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function isComplete(streamUrl) {
  if (/\.m3u8($|\?)|manifest|\.mpd($|\?)/i.test(streamUrl)) return true;
  try {
    const res = await fetchWithTimeout(
      streamUrl,
      { headers: { Range: 'bytes=1048576-1049599' } },
      1200,
    );
    return res.status === 206;
  } catch {
    return false;
  }
}

async function resolveAudioUrl(videoId) {
  const cleanId = String(videoId || '').replace(/^yt:/, '').trim();
  if (!cleanId) return null;

  for (const spec of YT_CLIENTS) {
    try {
      const headers = { ...spec.headers };
      if (YT_COOKIE) headers.Cookie = YT_COOKIE;

      const res = await fetchWithTimeout(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            videoId: cleanId,
            context: { client: spec.client },
            contentCheckOk: true,
            racyOk: true,
          }),
        },
        3500,
      );
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') {
        console.log(`[resolve] ${cleanId} ${spec.name}: ${data.playabilityStatus.status} (${data.playabilityStatus.reason || ''})`);
        continue;
      }
      const formats = [
        ...(data?.streamingData?.adaptiveFormats || []),
        ...(data?.streamingData?.formats || []),
      ];
      const audio = formats
        .filter((f) => typeof f.url === 'string' && f.url.length > 0 && String(f.mimeType || '').includes('audio'))
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

      for (const candidate of audio.slice(0, 2)) {
        if (await isComplete(candidate.url)) {
          console.log(`[resolve] ${cleanId} -> OK (${spec.name})`);
          return { url: candidate.url, mimeType: candidate.mimeType || 'audio/mp4', client: spec.name };
        }
      }
    } catch {
      // try next client
    }
  }
  return null;
}

async function searchYouTubeMusic(query) {
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  };
  if (YT_COOKIE) headers.Cookie = YT_COOKIE;

  const res = await fetchWithTimeout(
    'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query,
        params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D',
        context: {
          client: { clientName: 'WEB_REMIX', clientVersion: '1.20241201.01.00', hl: 'en', gl: 'IN' },
        },
      }),
    },
    5000,
  );
  if (!res.ok) return [];
  const data = await res.json();
  const songs = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.musicResponsiveListItemRenderer) {
      const item = node.musicResponsiveListItemRenderer;
      const videoId = item?.playlistItemData?.videoId || item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
      if (videoId && songs.length < 15) {
        const title = item?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text || '';
        const metaRuns = item?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
        const artist = metaRuns.map((r) => r.text).join('').split('•')[0]?.trim() || '';
        const thumbs = item?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        const artwork = thumbs[thumbs.length - 1]?.url || '';
        if (title) songs.push({ id: `yt:${videoId}`, videoId, title, artist, artwork });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const x of node) walk(x);
    } else {
      for (const k of Object.keys(node)) walk(node[k]);
    }
  };
  walk(data);
  return songs;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    corsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = parsed.pathname;

  if (pathname === '/api/health' || pathname === '/health') {
    return sendJson(res, 200, { ok: true, service: 'innertubex-local', cookie: Boolean(YT_COOKIE) });
  }

  if (pathname === '/api/search') {
    const q = parsed.searchParams.get('q') || '';
    if (!q.trim()) return sendJson(res, 400, { error: 'Missing q parameter' });
    try {
      const songs = await searchYouTubeMusic(q);
      return sendJson(res, 200, { songs });
    } catch (err) {
      return sendJson(res, 502, { error: err?.message || 'Search failed' });
    }
  }

  if (pathname.startsWith('/api/audio/') || pathname === '/stream') {
    const rawId = pathname === '/stream'
      ? parsed.searchParams.get('id') || parsed.searchParams.get('v') || ''
      : decodeURIComponent(pathname.slice('/api/audio/'.length));
    const proxy = parsed.searchParams.get('proxy') === '1';

    const resolved = await resolveAudioUrl(rawId);
    if (!resolved) return sendJson(res, 404, { error: 'Stream unavailable' });

    if (!proxy) {
      corsHeaders(res);
      res.writeHead(302, { Location: resolved.url });
      res.end();
      return;
    }

    try {
      const range = req.headers.range;
      const upstream = await fetchWithTimeout(
        resolved.url,
        { headers: range ? { Range: range } : {} },
        8000,
      );
      corsHeaders(res);
      const outHeaders = {
        'Content-Type': upstream.headers.get('content-type') || resolved.mimeType,
        'Accept-Ranges': 'bytes',
      };
      const cr = upstream.headers.get('content-range');
      const cl = upstream.headers.get('content-length');
      if (cr) outHeaders['Content-Range'] = cr;
      if (cl) outHeaders['Content-Length'] = cl;
      res.writeHead(upstream.status, outHeaders);
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.end(buf);
    } catch (err) {
      sendJson(res, 502, { error: err?.message || 'Proxy error' });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`InnerTubeX local server listening on http://0.0.0.0:${PORT}`);
});
