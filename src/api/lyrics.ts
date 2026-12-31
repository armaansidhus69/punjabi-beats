import type { Song } from './saavn';

export interface LyricsResult {
  synced: string | null;
  plain: string | null;
}

export interface LyricsStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

interface LrclibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
}

const CACHE_PREFIX = 'pb-lyrics:v2:';
const memCache = new Map<string, LyricsResult>();

/** Removes soundtrack tags ("From ..."), featuring credits ("feat./ft./with"), and video/edition suffixes. */
export function cleanTrackTitle(raw: string): string {
  return raw
    .split('|')[0]
    .replace(/\((?:from|feat\.?|ft\.?|featuring|with)\b[^)]*\)/gi, ' ')
    .replace(/\[(?:from|feat\.?|ft\.?|featuring|with)\b[^\]]*\]/gi, ' ')
    .replace(/\((?:official\s+(?:music\s+)?(?:video|audio)|lyric(?:s|\s+video)|full\s+(?:song|video|audio)|audio|video|visualizer|hd|4k|remaster(?:ed)?(?:\s+\d+)?|explicit|clean|deluxe|single)[^)]*\)/gi, ' ')
    .replace(/\[(?:official\s+(?:music\s+)?(?:video|audio)|lyric(?:s|\s+video)|full\s+(?:song|video|audio)|audio|video|visualizer|hd|4k|remaster(?:ed)?(?:\s+\d+)?)\]/gi, ' ')
    .replace(/\s+-\s+(?:from\s+["']?[^-]+["']?|single|remaster(?:ed)?(?:\s+\d+)?|official\s+(?:video|audio)).*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[-|]+$/, '')
    .trim();
}

export function extractPrimaryArtist(raw: string): string {
  return raw.split(/,|&|\bfeat\.?\b|\bft\.?\b|\//i)[0]?.trim() || raw.trim();
}

function norm(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(raw: string): string {
  return norm(raw).replace(/\s+/g, '');
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(norm(a).split(' ').filter(Boolean));
  const tb = new Set(norm(b).split(' ').filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / Math.max(ta.size, tb.size);
}

function artistMatches(songArtist: string, candidateArtist: string): boolean {
  const sArtists = songArtist.split(/,|&|\bfeat\.?\b|\bft\.?\b|\//i).map((s) => s.trim()).filter(Boolean);
  const cNorm = norm(candidateArtist);
  const cComp = compact(candidateArtist);
  if (!cNorm) return false;
  for (const a of sArtists) {
    const aNorm = norm(a);
    const aComp = compact(a);
    if (!aNorm) continue;
    if (cNorm === aNorm || cComp === aComp) return true;
    if (aNorm.length >= 3 && (cNorm.includes(aNorm) || cComp.includes(aComp))) return true;
    if (tokenOverlap(a, candidateArtist) >= 0.7) return true;
  }
  return false;
}

function scoreCandidate(song: Song, cleanedTitle: string, rec: LrclibRecord): number | null {
  const synced = rec.syncedLyrics?.trim() || null;
  const plain = rec.plainLyrics?.trim() || null;
  if (!synced && !plain) return null;

  const recTitle = cleanTrackTitle(rec.trackName || '');
  const titleSim = Math.max(
    tokenOverlap(cleanedTitle, recTitle),
    compact(cleanedTitle) && compact(cleanedTitle) === compact(recTitle) ? 1 : 0,
  );
  if (titleSim < 0.65) return null;

  const recArtistNorm = norm(rec.artistName || '');
  const artistOk = artistMatches(song.artist, rec.artistName || '');
  const artistInRawTitle = recArtistNorm.length >= 3 && norm(song.title).includes(recArtistNorm);
  const labelChannel = /\b(music|records|entertainment|productions?|films|official|topic|studio|label)\b/i.test(song.artist);
  if (!artistOk && !artistInRawTitle && !(labelChannel && titleSim >= 0.9)) return null;

  let durScore = 0;
  if (song.duration > 0 && typeof rec.duration === 'number' && rec.duration > 0) {
    const diff = Math.abs(rec.duration - song.duration);
    if (diff > 15) return null;
    durScore = 1 - diff / 15;
  }

  const syncBonus = synced ? 0.5 : 0;
  return titleSim * 2 + durScore + syncBonus;
}

async function fetchJsonOrNull<T>(url: string, fetchImpl: typeof fetch): Promise<T | null> {
  try {
    const res = await fetchImpl(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function extractResult(rec: LrclibRecord | null): LyricsResult | null {
  if (!rec) return null;
  const synced = rec.syncedLyrics?.trim() || null;
  const plain = rec.plainLyrics?.trim() || null;
  if (!synced && !plain) return null;
  return { synced, plain };
}

function buildCacheKey(song: Song, cleanedTitle: string, primaryArtist: string): string {
  if (song.id) return `${CACHE_PREFIX}id:${song.id}`;
  return `${CACHE_PREFIX}q:${compact(cleanedTitle)}:${compact(primaryArtist)}`;
}

async function getFromGetEndpoint(
  trackName: string,
  artistName: string,
  durationSec: number,
  fetchImpl: typeof fetch,
): Promise<LyricsResult | null> {
  let qs = `track_name=${encodeURIComponent(trackName)}&artist_name=${encodeURIComponent(artistName)}`;
  if (durationSec > 0) {
    qs += `&duration=${Math.round(durationSec)}`;
  }
  const rec = await fetchJsonOrNull<LrclibRecord>(
    `https://lrclib.net/api/get?${qs}`,
    fetchImpl,
  );
  return extractResult(rec);
}

/**
 * Fetches lyrics from LRCLIB matching by title, artist, and duration, with cleaned-title
 * and search fallbacks. Caches found lyrics in memory and optional persistent storage.
 */
export async function fetchLyricsFromLrclib(
  song: Song,
  options: { fetchImpl?: typeof fetch; storage?: LyricsStorage } = {},
): Promise<LyricsResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const cleanedTitle = cleanTrackTitle(song.title) || song.title.trim();
  const primary = extractPrimaryArtist(song.artist);
  const cacheKey = buildCacheKey(song, cleanedTitle, primary);

  if (memCache.has(cacheKey)) {
    return memCache.get(cacheKey)!;
  }
  if (options.storage) {
    try {
      const raw = await options.storage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as LyricsResult;
        if (parsed.synced || parsed.plain) {
          memCache.set(cacheKey, parsed);
          return parsed;
        }
      }
    } catch { /* ignore corrupted cache */ }
  }

  const saveCache = async (result: LyricsResult) => {
    memCache.set(cacheKey, result);
    if (options.storage) {
      try {
        await options.storage.setItem(cacheKey, JSON.stringify(result));
      } catch { /* ignore storage quota */ }
    }
  };

  let fallbackPlain: LyricsResult | null = null;

  // 1. Exact /api/get with title, artist, and duration
  const exact = await getFromGetEndpoint(song.title, song.artist, song.duration, fetchImpl);
  if (exact?.synced) {
    await saveCache(exact);
    return exact;
  }
  if (exact?.plain && !fallbackPlain) fallbackPlain = exact;

  // 2. Cleaned title + primary artist /api/get fallback
  if (cleanedTitle !== song.title || primary !== song.artist) {
    const cleaned = await getFromGetEndpoint(cleanedTitle, primary, song.duration, fetchImpl);
    if (cleaned?.synced) {
      await saveCache(cleaned);
      return cleaned;
    }
    if (cleaned?.plain && !fallbackPlain) fallbackPlain = cleaned;
  }

  // 3. /api/search by cleaned title + primary artist, scored on title + artist + duration
  const searchUrls = [
    `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanedTitle)}&artist_name=${encodeURIComponent(primary)}`,
    `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanedTitle} ${primary}`.trim())}`,
  ];

  for (const url of searchUrls) {
    const candidates = await fetchJsonOrNull<LrclibRecord[]>(url, fetchImpl);
    if (!Array.isArray(candidates) || !candidates.length) continue;

    let bestRec: LrclibRecord | null = null;
    let bestScore = -1;
    for (const c of candidates) {
      const score = scoreCandidate(song, cleanedTitle, c);
      if (score !== null && score > bestScore) {
        bestScore = score;
        bestRec = c;
      }
    }
    const picked = extractResult(bestRec);
    if (picked?.synced) {
      await saveCache(picked);
      return picked;
    }
    if (picked?.plain && !fallbackPlain) fallbackPlain = picked;
  }

  if (fallbackPlain) {
    await saveCache(fallbackPlain);
    return fallbackPlain;
  }

  return { synced: null, plain: null };
}
