import { searchSongs, type Song } from './saavn.ts';
import { pickStrictSongMatch } from './strictTrackMatch.ts';
import { resolveStreamViaPlaybackBridge } from './playbackBridge.ts';
import { createRequestId, logger } from '../utils/logger.ts';

export const DEFAULT_INNERTUBEX_URL = 'http://127.0.0.1:8080';
export const CLOUD_INNERTUBEX_URL = 'https://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/yt-music';
const HEALTH_TIMEOUT_MS = 2500;
const SEARCH_TIMEOUT_MS = 8000;

interface MediaItemDto {
  id: string;
  type: string;
  title: string;
  thumbnail?: string | null;
  artists?: string[];
  album?: string | null;
  durationSeconds?: number | null;
  subtitle?: string | null;
}

interface SearchResponseDto {
  items?: MediaItemDto[];
  sections?: Array<{ title?: string; items?: MediaItemDto[] }>;
}

export function normalizeInnerTubeBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return `${u.origin}${u.pathname === '/' ? '' : u.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export async function checkInnerTubeHealth(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const base = normalizeInnerTubeBase(baseUrl);
  if (!base) return false;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), HEALTH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${base}/api/health`, { signal: ac.signal });
    if (!res.ok) return false;
    const txt = await res.text();
    return txt.toLowerCase().includes('ok');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface InnerTubeSearchOptions {
  limit?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  filter?: 'songs' | 'videos';
}

export async function searchInnerTubeSongs(
  query: string,
  baseUrl: string,
  options: InnerTubeSearchOptions = {},
): Promise<Song[]> {
  const base = normalizeInnerTubeBase(baseUrl);
  const q = query.trim();
  if (!base || !q) return [];

  const fetchImpl = options.fetchImpl ?? fetch;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), SEARCH_TIMEOUT_MS);
  const onCallerAbort = () => ac.abort();
  options.signal?.addEventListener('abort', onCallerAbort, { once: true });

  const requestId = createRequestId('yt');
  const start = Date.now();
  try {
    const filterParam = options.filter ? `&filter=${encodeURIComponent(options.filter)}` : '';
    const res = await fetchImpl(`${base}/api/search?q=${encodeURIComponent(q)}${filterParam}`, {
      signal: ac.signal,
      headers: { 'X-Request-ID': requestId },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as SearchResponseDto;
    const limit = options.limit ?? 20;
    const direct = Array.isArray(json.items) ? json.items : [];
    const fromSections = Array.isArray(json.sections)
      ? json.sections.flatMap((sec) => (Array.isArray(sec?.items) ? sec.items : []))
      : [];
    const seenIds = new Set<string>();
    const items = [...direct, ...fromSections].filter((it) => {
      if (!it || !it.id || !it.title || (it.type !== 'song' && it.type !== 'video')) return false;
      if (seenIds.has(it.id)) return false;
      seenIds.add(it.id);
      return true;
    });

    return items
      .slice(0, limit)
      .map((it) => ({
        id: `yt:${it.id}`,
        title: it.title,
        artist: it.artists?.length ? it.artists.join(', ') : it.subtitle || 'YouTube Music',
        album: it.album || '',
        duration: typeof it.durationSeconds === 'number' && it.durationSeconds > 0 ? it.durationSeconds : 0,
        artwork: it.thumbnail || '',
        streamUrl: `${base}/api/audio/${encodeURIComponent(it.id)}`,
      }));
  } catch (err) {
    if (!options.signal?.aborted) {
      logger.warn('innertubex', 'search.failed', {
        requestId,
        durationMs: Date.now() - start,
        context: { base },
        error: err,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * Queries YouTube's InnerTube search endpoint directly from the device's own IP
 * (avoids Supabase cloud IP HTTP 403 blocks on Android/iOS).
 */
async function searchDirectYouTubeSongs(
  query: string,
  limit = 20,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<Song[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetchImpl('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'IN' } },
      query: q,
    }),
  });
  if (!res.ok) throw new Error(`YT direct HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  const out: Song[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object' || out.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, any>;
    const vr = obj.videoRenderer;
    if (vr && typeof vr.videoId === 'string' && !seen.has(vr.videoId)) {
      const title = String(
        vr.title?.simpleText || (Array.isArray(vr.title?.runs) ? vr.title.runs.map((r: any) => r?.text || '').join('') : ''),
      ).trim();
      const artist = String(
        vr.ownerText?.simpleText ||
          (Array.isArray(vr.ownerText?.runs) ? vr.ownerText.runs.map((r: any) => r?.text || '').join('') : '') ||
          vr.shortBylineText?.simpleText ||
          (Array.isArray(vr.shortBylineText?.runs) ? vr.shortBylineText.runs.map((r: any) => r?.text || '').join('') : '') ||
          'YouTube',
      )
        .replace(/\s*-\s*Topic$/i, '')
        .trim();
      const lenStr = String(
        vr.lengthText?.simpleText ||
          (Array.isArray(vr.lengthText?.runs) ? vr.lengthText.runs.map((r: any) => r?.text || '').join('') : ''),
      ).trim();
      const parts = lenStr.split(':').map((n) => parseInt(n, 10));
      const dur =
        parts.length === 2 && parts.every((n) => !Number.isNaN(n))
          ? parts[0] * 60 + parts[1]
          : parts.length === 3 && parts.every((n) => !Number.isNaN(n))
            ? parts[0] * 3600 + parts[1] * 60 + parts[2]
            : 0;
      const thumbs = Array.isArray(vr.thumbnail?.thumbnails) ? vr.thumbnail.thumbnails : [];
      const artwork = thumbs.length
        ? String(thumbs[thumbs.length - 1]?.url || '')
        : `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
      if (title && dur > 0) {
        seen.add(vr.videoId);
        out.push({
          id: `yt:${vr.videoId}`,
          title,
          artist,
          album: '',
          duration: dur,
          artwork,
          streamUrl: `${CLOUD_INNERTUBEX_URL}/stream?id=${encodeURIComponent(`yt:${vr.videoId}`)}`,
        });
      }
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  };
  walk(data);
  return out;
}

export async function searchCloudYouTubeSongs(
  query: string,
  limit = 20,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<Song[]> {
  const q = query.trim();
  if (!q) return [];
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), SEARCH_TIMEOUT_MS);
  const onCallerAbort = () => ac.abort();
  signal?.addEventListener('abort', onCallerAbort, { once: true });
  const requestId = createRequestId('ytc');
  const start = Date.now();
  try {
    // On native Android/iOS (no browser CORS), query YouTube InnerTube directly from
    // the user's IP so Supabase cloud IP 403 blocks never break Punjabi/artist search.
    const isNative = typeof window === 'undefined' || typeof document === 'undefined';
    if (isNative) {
      try {
        const direct = await searchDirectYouTubeSongs(q, limit, ac.signal, fetchImpl);
        if (direct.length > 0) return direct;
      } catch {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      }
    }
    const res = await fetchImpl(
      `${CLOUD_INNERTUBEX_URL}/search?q=${encodeURIComponent(q)}&limit=${limit}`,
      { signal: ac.signal, headers: { 'X-Request-ID': requestId } },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      items?: Array<{
        id?: string;
        title?: string;
        artist?: string;
        album?: string;
        duration?: number;
        artwork?: string;
      }>;
    };
    const items = Array.isArray(json.items) ? json.items : [];
    return items
      .filter((it) => it?.id && it?.title)
      .slice(0, limit)
      .map((it) => ({
        id: String(it.id),
        title: String(it.title),
        artist: String(it.artist || 'YouTube'),
        album: String(it.album || ''),
        duration: typeof it.duration === 'number' && it.duration > 0 ? it.duration : 0,
        artwork: String(it.artwork || ''),
        streamUrl: `${CLOUD_INNERTUBEX_URL}/stream?id=${encodeURIComponent(String(it.id))}`,
      }));
  } catch (err) {
    if (!signal?.aborted) {
      logger.warn('innertubex', 'cloud_search.failed', {
        requestId,
        durationMs: Date.now() - start,
        error: err,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}

async function isStreamUrlComplete(streamUrl: string, fetchImpl: typeof fetch): Promise<boolean> {
  if (/\.m3u8($|\?)|manifest|\.mpd($|\?)/i.test(streamUrl)) return true;
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && fetchImpl === fetch) {
    return true;
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 2500);
  try {
    const res = await fetchImpl(streamUrl, {
      headers: { Range: 'bytes=1048576-1049599' },
      signal: ac.signal,
    });
    if (res.status === 206) return true;
    if (res.status === 403 || res.status === 404 || res.status === 410) return false;
    return false;
  } catch {
    // Do not falsely reject a valid VISIONOS URL on a slow network/probe timeout
    return true;
  } finally {
    clearTimeout(timer);
  }
}

let cachedVisitorData: string | null = null;
let visitorDataExpiresAt = 0;

async function getOrMintVisitorData(fetchImpl: typeof fetch): Promise<string | null> {
  const now = Date.now();
  if (cachedVisitorData && now < visitorDataExpiresAt) return cachedVisitorData;
  try {
    const res = await fetchImpl('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241201.01.00', hl: 'en', gl: 'IN' } },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { responseContext?: { visitorData?: string } };
    const visitor = data.responseContext?.visitorData;
    if (visitor) {
      cachedVisitorData = visitor;
      visitorDataExpiresAt = now + 3_600_000;
      return visitor;
    }
  } catch {
    // ignore visitor_id mint errors
  }
  return null;
}

export async function resolveDirectYouTubeStream(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const cleanId = videoId.replace(/^yt:/, '').trim();
  if (!cleanId) return null;

  // Try shared cross-platform bridge first (Expo Modules Kotlin bridge on Android, Electron IPC on Windows)
  if (fetchImpl === fetch) {
    try {
      const bridged = await resolveStreamViaPlaybackBridge(cleanId);
      if (bridged?.url) return bridged.url;
    } catch {
      // fall through to JS/fetch resolution
    }
  }

  // Browser CORS blocks direct POSTs to www.youtube.com/youtubei/v1/player
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined' && fetchImpl === fetch;

  if (!isBrowser) {
    const clients: {
      client: Record<string, unknown>;
      headers: Record<string, string>;
    }[] = [
      {
        client: { clientName: 'VISIONOS', clientVersion: '0.1', osName: 'visionOS', osVersion: '1.0' },
        headers: {
          'Content-Type': 'application/json',
        },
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

    const visitorData = fetchImpl === fetch ? await getOrMintVisitorData(fetchImpl) : null;
    for (const { client, headers } of clients) {
      try {
        const reqHeaders = visitorData ? { ...headers, 'X-Goog-Visitor-Id': visitorData } : headers;
        const clientPayload = visitorData ? { ...client, visitorData } : client;
        const res = await fetchImpl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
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
        const data = (await res.json()) as {
          playabilityStatus?: { status?: string };
          streamingData?: {
            adaptiveFormats?: { url?: string; mimeType?: string; bitrate?: number }[];
            formats?: { url?: string; mimeType?: string; bitrate?: number }[];
          };
        };
        if (data.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') continue;
        const all = [
          ...(data.streamingData?.adaptiveFormats ?? []),
          ...(data.streamingData?.formats ?? []),
        ];
        const audio = all
          .filter((f) => typeof f.url === 'string' && f.url.length > 0 && (f.mimeType ?? '').includes('audio'))
          .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
        if (audio[0]?.url) {
          if (fetchImpl === fetch && !(await isStreamUrlComplete(audio[0].url, fetchImpl))) {
            continue;
          }
          return audio[0].url;
        }
      } catch {
        // try next client
      }
    }
  }

  // Piped API fallback (works on both Android and Web with CORS)
  const pipedBases = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.adminforge.de',
  ];
  for (const base of pipedBases) {
    try {
      const res = await fetchImpl(`${base}/streams/${encodeURIComponent(cleanId)}`);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        audioStreams?: { url?: string; bitrate?: number; mimeType?: string }[];
      };
      const audio = (data.audioStreams ?? [])
        .filter((s) => typeof s.url === 'string' && s.url.length > 0)
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (audio[0]?.url) return audio[0].url;
    } catch {
      // try next Piped instance
    }
  }

  // Invidious API fallback
  const invidiousBases = [
    'https://inv.nadeko.net',
    'https://yewtu.be',
  ];
  for (const base of invidiousBases) {
    try {
      const res = await fetchImpl(`${base}/api/v1/videos/${encodeURIComponent(cleanId)}`);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        adaptiveFormats?: { url?: string; type?: string; bitrate?: string | number }[];
      };
      const audio = (data.adaptiveFormats ?? [])
        .filter((f) => typeof f.url === 'string' && f.url.length > 0 && (f.type ?? '').includes('audio'))
        .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));
      if (audio[0]?.url) return audio[0].url;
    } catch {
      // try next Invidious instance
    }
  }
  return null;
}

export async function innerTubeFallbackStream(
  song: { id?: string; title: string; artist: string },
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  // Clean the YouTube title for the search fallback: strip bracketed qualifiers
  // ("(Official Video)", "[Audio]") and pipe-suffixes so the query matches.
  const cleanTitle = song.title
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\s*\|.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const query = `${cleanTitle} ${song.artist}`.trim();

  // YouTube-track song: resolve the stream directly from its video id first.
  if (song.id?.startsWith('yt:')) {
    try {
      const direct = await resolveDirectYouTubeStream(song.id, fetchImpl);
      if (direct) return direct;
    } catch {
      // fall through to search fallback below
    }
  }

  // Search fallback: InnerTubeX primary, then cloud YouTube (fetch-only).
  // Use strict title+artist+duration matching so we never play a different song.
  try {
    const hits = await searchInnerTubeSongs(query, baseUrl, { limit: 6, fetchImpl });
    const matched = pickStrictSongMatch(song, hits);
    if (matched?.streamUrl) return matched.streamUrl;
  } catch {
    // fall through to cloud YouTube fallback
  }
  if (fetchImpl === fetch) {
    try {
      const cloudHits = await searchCloudYouTubeSongs(query, 6);
      const matched = pickStrictSongMatch(song, cloudHits);
      if (matched?.streamUrl && !matched.streamUrl.includes('/functions/v1/yt-music/stream')) {
        return matched.streamUrl;
      }
      if (matched?.id?.startsWith('yt:')) {
        return await resolveDirectYouTubeStream(matched.id, fetchImpl);
      }
      return null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Queries primary (InnerTubeX / YouTube Music) and optional secondary (JioSaavn) engines in parallel,
 * merging unique songs (primary results first) and failing only if all active engines fail.
 */
export async function searchParallelEngines(
  primaryFn: () => Promise<Song[]>,
  secondaryFn?: (() => Promise<Song[]>) | null,
): Promise<Song[]> {
  if (!secondaryFn) return primaryFn();

  const [primaryRes, secondaryRes] = await Promise.allSettled([primaryFn(), secondaryFn()]);
  const out: Song[] = [];
  const seen = new Set<string>();

  for (const res of [primaryRes, secondaryRes]) {
    if (res.status === 'fulfilled') {
      for (const s of res.value) {
        if (!seen.has(s.id)) {
          seen.add(s.id);
          out.push(s);
        }
      }
    }
  }

  if (out.length > 0 || primaryRes.status === 'fulfilled' || secondaryRes.status === 'fulfilled') {
    return out;
  }

  throw primaryRes.reason;
}

let ytDownUntil = 0;

export function resetInnerTubeBackoffForTest() {
  ytDownUntil = 0;
}

/**
 * Runs InnerTubeX (YouTube Music) as the primary search engine and JioSaavn in parallel
 * as fallback, or JioSaavn alone if InnerTubeX is disabled/temporarily backed off.
 */
export async function searchWithPrimaryInnerTube(
  query: string,
  opts: {
    limit?: number;
    signal?: AbortSignal;
    innerTubeEnabled: boolean;
    innerTubeUrl: string;
    now?: number;
    searchInnerTubeFn?: typeof searchInnerTubeSongs;
    searchSaavnFn?: typeof searchSongs;
  },
): Promise<Song[]> {
  const limit = opts.limit ?? 20;
  const now = opts.now ?? Date.now();
  const searchYt = opts.searchInnerTubeFn ?? searchInnerTubeSongs;
  const searchSaavn = opts.searchSaavnFn ?? searchSongs;
  const useYt = Boolean(opts.innerTubeEnabled && opts.innerTubeUrl && now >= ytDownUntil);
  const allowCloudFallback = !opts.searchInnerTubeFn;

  if (!useYt) {
    if (allowCloudFallback) {
      return searchParallelEngines(
        () => searchCloudYouTubeSongs(query, limit, opts.signal),
        () => searchSaavn(query, limit, opts.signal),
      );
    }
    return searchSaavn(query, limit, opts.signal);
  }

  return searchParallelEngines(
    async () => {
      const [songsRes, allRes] = await Promise.allSettled([
        searchYt(query, opts.innerTubeUrl, { limit, signal: opts.signal, filter: 'songs' }),
        searchYt(query, opts.innerTubeUrl, { limit, signal: opts.signal }),
      ]);
      const merged: Song[] = [];
      const seen = new Set<string>();
      for (const r of [songsRes, allRes]) {
        if (r.status === 'fulfilled') {
          for (const s of r.value) {
            if (!seen.has(s.id)) {
              seen.add(s.id);
              merged.push(s);
            }
          }
        }
      }
      if (songsRes.status === 'fulfilled' || allRes.status === 'fulfilled') {
        return merged;
      }
      const err = songsRes.reason ?? allRes.reason;
      if (!(err instanceof Error && err.name === 'AbortError')) {
        ytDownUntil = Date.now() + 60_000;
        if (allowCloudFallback) {
          return searchCloudYouTubeSongs(query, limit, opts.signal);
        }
      }
      throw err;
    },
    () => searchSaavn(query, limit, opts.signal),
  );
}
