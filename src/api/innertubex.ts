import type { Song } from './saavn.ts';

export const DEFAULT_INNERTUBEX_URL = 'http://127.0.0.1:8080';
const HEALTH_TIMEOUT_MS = 2500;
const SEARCH_TIMEOUT_MS = 5000;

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

  try {
    const res = await fetchImpl(`${base}/api/search?q=${encodeURIComponent(q)}`, {
      signal: ac.signal,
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
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onCallerAbort);
  }
}

export async function innerTubeFallbackStream(
  song: { title: string; artist: string },
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const query = `${song.title} ${song.artist}`.trim();
    const hits = await searchInnerTubeSongs(query, baseUrl, { limit: 3, fetchImpl });
    return hits[0]?.streamUrl ?? null;
  } catch {
    return null;
  }
}

/**
 * Queries primary (JioSaavn) and optional secondary (InnerTubeX) engines in parallel,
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
