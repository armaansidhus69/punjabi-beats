import { createRequestId, logger } from '../utils/logger.ts';
import { pickStreamUrlForQuality, type AudioQuality } from '../store/audioQualityLogic.ts';

/**
 * JioSaavn catalogue + streams via the public saavn.dev-format API — the same
 * primary source chain the Android app uses (StreamResolver: source-first).
 * Audius is the fallback stream host when a Saavn URL fails.
 * saavn.dev itself no longer resolves; we use format-compatible mirrors and
 * fail over automatically.
 */

const BASES = [
  'https://jiosavan-api-with-playlist.vercel.app/api',
  'https://saavnx.vercel.app/api',
];
let activeBase: string | null = null;

const MIRROR_TIMEOUT_MS = 3500;
const MIRROR_COOLDOWN_MS = 30_000;
const CACHE_TTL_MS = 180_000;
const MAX_CACHE_ENTRIES = 60;

const mirrorCooldownUntil = new Map<string, number>();
const responseCache = new Map<string, { data: unknown; expiresAt: number }>();

/**
 * Audio-quality preference used when mapping Saavn results to streams. The
 * player store pushes changes here via setAudioQualityPreference() so the API
 * layer stays free of store imports (avoids a circular dependency).
 */
let audioQualityPreference: AudioQuality = 'auto';
export function setAudioQualityPreference(q: AudioQuality): void {
  audioQualityPreference = q;
}
function currentAudioQuality(): AudioQuality {
  return audioQualityPreference;
}

async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const now = Date.now();
  const cached = responseCache.get(path);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const ordered = activeBase ? [activeBase, ...BASES.filter((b) => b !== activeBase)] : [...BASES];
  const healthy = ordered.filter((b) => (mirrorCooldownUntil.get(b) ?? 0) <= now);
  const bases = healthy.length > 0 ? healthy : ordered;

  const requestId = createRequestId('saavn');
  let lastErr: unknown = null;
  for (const base of bases) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), MIRROR_TIMEOUT_MS);
    const onCallerAbort = () => ac.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    const start = Date.now();
    try {
      // Keep GET as a simple CORS request (custom headers like X-Request-ID trigger
      // an OPTIONS preflight that jiosavan-api-with-playlist.vercel.app answers with 404).
      const res = await fetch(base + path, {
        signal: ac.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as T;
      activeBase = base;
      mirrorCooldownUntil.delete(base);
      if (responseCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = responseCache.keys().next().value;
        if (firstKey !== undefined) responseCache.delete(firstKey);
      }
      responseCache.set(path, { data: json, expiresAt: Date.now() + CACHE_TTL_MS });
      return json;
    } catch (e) {
      if (signal?.aborted) throw e;
      mirrorCooldownUntil.set(base, Date.now() + MIRROR_COOLDOWN_MS);
      logger.warn('saavn', 'mirror.failed', {
        requestId,
        durationMs: Date.now() - start,
        context: { base, cooldownMs: MIRROR_COOLDOWN_MS },
        error: e,
      });
      lastErr = e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }
  if (cached) {
    return cached.data as T;
  }
  logger.error('saavn', 'all_mirrors_down', { requestId, error: lastErr });
  throw lastErr instanceof Error ? lastErr : new Error('ALL_MIRRORS_DOWN');
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  artwork: string; // 500x500
  streamUrl: string; // 320kbps mp3
}

export interface SearchSection {
  label: string;
  songs: Song[];
}

interface RawMedia {
  quality?: string;
  url?: string;
  link?: string;
}
interface RawSong {
  id: string;
  name: string;
  album?: { name?: string } | null;
  duration?: string | number;
  image?: RawMedia[];
  downloadUrl?: RawMedia[];
  artists?: { primary?: { name?: string }[] };
  primaryArtists?: string | { name?: string }[];
}

function media(list: RawMedia[] | undefined, suffix: string): string {
  if (!list?.length) return '';
  const sorted = [...list].sort((a, b) => (parseInt(b.quality || '0', 10) || 0) - (parseInt(a.quality || '0', 10) || 0));
  const any = sorted[0];
  return (any?.url || any?.link || '').replace('50x50', suffix).replace('150x150', suffix);
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

/**
 * Picks the stream URL for a song from its downloadUrl list using the user's
 * audio-quality preference (see src/store/audioQualityLogic.ts). Falls back to
 * the highest-quality URL when the list is empty.
 */
export function pickStreamUrl(
  list: RawMedia[] | undefined,
  quality: AudioQuality,
): string {
  const chosen = pickStreamUrlForQuality(list, quality);
  return chosen ?? media(list, '320kbps');
}

function mapSong(r: RawSong, quality: AudioQuality = 'auto'): Song {
  let artist = 'UNKNOWN';
  const prim = r.artists?.primary;
  if (prim?.length && prim[0]?.name) artist = prim.map((a) => a?.name).filter(Boolean).join(', ');
  else if (typeof r.primaryArtists === 'string') artist = r.primaryArtists;
  else if (Array.isArray(r.primaryArtists) && r.primaryArtists[0]?.name) artist = r.primaryArtists.map((a) => a?.name).join(', ');
  return {
    id: r.id,
    title: decodeHtmlEntities(r.name || 'SYSTEM_IDLE'),
    artist: decodeHtmlEntities(artist),
    album: decodeHtmlEntities(r.album?.name || ''),
    duration: parseInt(String(r.duration ?? '0'), 10) || 0,
    artwork: media(r.image, '500x500'),
    streamUrl: pickStreamUrl(r.downloadUrl, quality),
  };
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

interface AudiusTrack {
  id?: string;
  title?: string;
  duration?: number;
  artwork?: { '480x480'?: string; '1000x1000'?: string; '150x150'?: string };
  user?: { name?: string };
}

async function searchAudiusSongs(query: string, limit = 20, signal?: AbortSignal): Promise<Song[]> {
  const hosts = ['https://discoveryprovider.audius.co', 'https://audius-discovery-1.altego.net'];
  for (const host of hosts) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 8000);
    const onCallerAbort = () => ac.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    try {
      const res = await fetch(
        `${host}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=PunjabiBeats`,
        { signal: ac.signal },
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: AudiusTrack[] };
      const tracks = (json.data || [])
        .filter((t): t is AudiusTrack & { id: string; title: string } => Boolean(t?.id && t?.title))
        .slice(0, limit)
        .map((t) => ({
          id: `aud:${t.id}`,
          title: t.title,
          artist: t.user?.name || 'Artist',
          album: 'Audius',
          duration: Math.max(0, Math.round(Number(t.duration) || 0)),
          artwork: t.artwork?.['480x480'] || t.artwork?.['1000x1000'] || t.artwork?.['150x150'] || '',
          streamUrl: `${host}/v1/tracks/${t.id}/stream?app_name=PunjabiBeats`,
        }));
      if (tracks.length > 0) return tracks;
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }
  return [];
}

export async function searchSongs(query: string, limit = 20, signal?: AbortSignal): Promise<Song[]> {
  // Query JioSaavn and Audius in parallel so slow/empty JioSaavn mirrors never block search.
  const saavnPromise = apiGet<{ data?: { results?: RawSong[] } }>(
    `/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`,
    signal,
  )
    .then((json) => {
      const quality = currentAudioQuality();
      return (json.data?.results || []).map((r) => mapSong(r, quality)).filter((s) => s.streamUrl);
    })
    .catch((err) => {
      if (signal?.aborted) throw err;
      return [] as Song[];
    });

  const audiusPromise = searchAudiusSongs(query, limit, signal).catch((err) => {
    if (signal?.aborted) throw err;
    return [] as Song[];
  });

  const [saavnRes, audiusRes] = await Promise.all([saavnPromise, audiusPromise]);
  if (saavnRes.length > 0) return saavnRes;
  return audiusRes;
}

export type HomeLanguage = 'global' | 'punjabi' | 'hindi' | 'english';

const HOME_SEEDS: Record<HomeLanguage, [string, string][]> = {
  global: [
    ['[GLOBAL_TOP_HITS]', 'top hits 2025'],
    ['[ENGLISH_POP]', 'english pop hits'],
    ['[HINDI_BOLLYWOOD]', 'hindi top songs'],
    ['[PUNJABI_HITS]', 'punjabi hits'],
    ['[THE_WEEKND]', 'the weeknd'],
    ['[ARIJIT_SINGH]', 'arijit singh'],
    ['[DILJIT]', 'diljit dosanjh'],
    ['[KARAN_AUJLA]', 'karan aujla'],
    ['[HIP_HOP_GLOBAL]', 'global hip hop'],
    ['[CHILL_LOFI]', 'lofi chill beats'],
  ],
  punjabi: [
    ['[PUNJABI_HITS]', 'punjabi hits'],
    ['[TRENDING_NOW]', 'latest punjabi songs'],
    ['[DILJIT]', 'diljit dosanjh'],
    ['[KARAN_AUJLA]', 'karan aujla'],
    ['[SIDHU_MOOSE_WALA]', 'sidhu moose wala'],
    ['[AP_DHILLON]', 'ap dhillon'],
    ['[SHUBH]', 'shubh punjabi'],
    ['[ARJAN_DHILLON]', 'arjan dhillon'],
    ['[PUNJABI_HIP_HOP]', 'punjabi trap hip hop'],
    ['[ROMANTIC_PUNJABI]', 'punjabi romantic songs'],
    ['[CHARTBUSTERS]', 'punjabi top songs'],
  ],
  hindi: [
    ['[HINDI_TOP_HITS]', 'hindi top songs'],
    ['[ARIJIT_SINGH]', 'arijit singh'],
    ['[BOLLYWOOD_ROMANCE]', 'hindi romantic hits'],
    ['[PRITAM]', 'pritam hits'],
    ['[BOLLYWOOD_PARTY]', 'hindi party dance'],
    ['[ATIF_ASLAM]', 'atif aslam'],
    ['[HINDI_LOFI]', 'hindi lofi chill'],
    ['[INDIE_HINDI]', 'indian indie pop'],
  ],
  english: [
    ['[GLOBAL_TOP_50]', 'english top hits'],
    ['[POP_RISING]', 'english pop 2025'],
    ['[THE_WEEKND]', 'the weeknd'],
    ['[DRAKE]', 'drake hits'],
    ['[TAYLOR_SWIFT]', 'taylor swift'],
    ['[BILLIE_EILISH]', 'billie eilish'],
    ['[HIP_HOP_HITS]', 'english hip hop'],
    ['[CHILL_ELECTRONIC]', 'chill electronic'],
  ],
};

/** Home feed: parallel seed-query sections filtered by Music Language (defaults to Global). */
export async function fetchHome(
  signal?: AbortSignal,
  language: HomeLanguage = 'global',
): Promise<SearchSection[]> {
  const seeds = HOME_SEEDS[language] ?? HOME_SEEDS.global;
  const settled = await Promise.allSettled(seeds.map(([, q]) => searchSongs(q, 18, signal)));
  return settled
    .map((r, i) => (r.status === 'fulfilled' && r.value.length ? { label: seeds[i][0], songs: r.value } : null))
    .filter(Boolean) as SearchSection[];
}

/** Explore moods — each card is a themed search (mirrors the YT Music moods grid). */
export const MOODS: { label: string; query: string; color: string }[] = [
  { label: 'Chill', query: 'punjabi lofi chill', color: '#7BA3E8' },
  { label: 'Energize', query: 'punjabi pump up songs', color: '#C8B84A' },
  { label: 'Feel good', query: 'happy punjabi songs', color: '#63C88A' },
  { label: 'Focus', query: 'lofi study beats', color: '#8A8F98' },
  { label: 'Party', query: 'bollywood party dance', color: '#9B59D0' },
  { label: 'Romance', query: 'punjabi romantic songs', color: '#C0392B' },
  { label: 'Sad', query: 'sad punjabi songs', color: '#5D6470' },
  { label: 'Workout', query: 'gym workout punjabi mix', color: '#B0722E' },
  { label: 'Sleep', query: 'sleep soft instrumental', color: '#6E5BB8' },
  { label: 'Throwback', query: '90s bollywood hits', color: '#2E86C1' },
];

/** Audius fallback stream for a title/artist when the Saavn URL fails. */
export async function audiusFallback(song: Song): Promise<string | null> {
  try {
    const hosts = ['https://discoveryprovider.audius.co', 'https://audius-discovery-1.altego.net'];
    for (const host of hosts) {
      const res = await fetch(`${host}/v1/tracks/search?query=${encodeURIComponent(song.title + ' ' + song.artist)}&app_name=PunjabiBeats`);
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: { id: string }[] };
      const id = json.data?.[0]?.id;
      if (id) return `${host}/v1/tracks/${id}/stream?app_name=PunjabiBeats`;
    }
  } catch { /* ignore */ }
  return null;
}
