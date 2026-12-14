import type { Song } from './saavn';
import type { SpotifyTrack } from './spotify';

export type MatchStatus = 'matched' | 'needs_review' | 'not_found';

export interface TrackMatchResult {
  spotify: SpotifyTrack;
  status: MatchStatus;
  song?: Song;
  candidates: Song[];
}

export interface PlaylistMatchSummary {
  matched: TrackMatchResult[];
  needsReview: TrackMatchResult[];
  notFound: TrackMatchResult[];
}

export type SearchSongsFn = (query: string, limit?: number) => Promise<Song[]>;

const VARIANT_RE = /\b(remix|lofi|lo-fi|slowed|reverb|acoustic|unplugged|live|instrumental|cover|sped up|karaoke|8d)\b/i;

function stripMetadataTags(raw: string): string {
  return raw
    .replace(/\((?:feat\.?|ft\.?|with|from)\b[^)]*\)/gi, ' ')
    .replace(/\[(?:feat\.?|ft\.?|with|from)\b[^\]]*\]/gi, ' ')
    .replace(/\((?:remaster(?:ed)?|deluxe|explicit|clean|radio edit|bonus track)[^)]*\)/gi, ' ')
    .replace(/\s-\s*(?:remaster(?:ed)?|single|live|deluxe).*$/i, ' ');
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[&×+]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text: string): string[] {
  return text ? text.split(' ').filter(Boolean) : [];
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) {
    if (tb.has(t)) shared++;
  }
  return shared / Math.max(ta.size, tb.size);
}

function scoreTitle(spotifyTitle: string, candidateTitle: string): number {
  const sClean = normalizeText(stripMetadataTags(spotifyTitle));
  const cClean = normalizeText(stripMetadataTags(candidateTitle));
  if (!sClean || !cClean) return 0;

  const sHasVariant = VARIANT_RE.test(spotifyTitle);
  const cHasVariant = VARIANT_RE.test(candidateTitle);
  const variantMismatch = sHasVariant !== cHasVariant;

  if (sClean === cClean) return variantMismatch ? 0.65 : 1;

  let score = tokenOverlap(sClean, cClean);
  if (cClean.includes(sClean) || sClean.includes(cClean)) {
    const ratio = Math.min(sClean.length, cClean.length) / Math.max(sClean.length, cClean.length);
    score = Math.max(score, 0.55 + ratio * 0.35);
  }
  return variantMismatch ? Math.min(score, 0.65) : score;
}

function splitArtists(raw: string): string[] {
  return raw
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\//i)
    .map((a) => normalizeText(a))
    .filter(Boolean);
}

function scoreArtist(spotifyArtists: string[], spotifyArtistRaw: string, candidateArtistRaw: string): number {
  const sList = (spotifyArtists.length ? spotifyArtists : splitArtists(spotifyArtistRaw))
    .map((a) => normalizeText(a))
    .filter(Boolean);
  const cList = splitArtists(candidateArtistRaw);
  if (!sList.length || !cList.length) return 0;

  const primary = sList[0];
  if (cList.some((c) => c === primary)) return 1;
  if (sList.some((s) => cList.includes(s))) return 0.85;

  const cJoined = normalizeText(candidateArtistRaw);
  if (primary.length >= 3 && cJoined.includes(primary)) return 0.8;

  let best = 0;
  for (const s of sList) {
    for (const c of cList) {
      best = Math.max(best, tokenOverlap(s, c));
    }
  }
  return best;
}

function scoreCandidate(track: SpotifyTrack, candidate: Song): { total: number; titleScore: number; artistScore: number } {
  const titleScore = scoreTitle(track.title, candidate.title);
  const artistScore = scoreArtist(track.artists, track.artist, candidate.artist);
  let durationPenalty = 0;
  if (track.durationSec > 0 && candidate.duration > 0) {
    const diff = Math.abs(track.durationSec - candidate.duration);
    if (diff > 25) durationPenalty = 0.2;
  }
  const total = titleScore * 0.55 + artistScore * 0.45 - durationPenalty;
  return { total, titleScore, artistScore };
}

/** Matches a single Spotify track on both title and artist, sending uncertain hits to `needs_review`. */
export async function matchSpotifyTrack(
  track: SpotifyTrack,
  searchFn: SearchSongsFn,
  options: { throwOnError?: boolean } = {},
): Promise<TrackMatchResult> {
  const cleanTitle = stripMetadataTags(track.title).trim() || track.title;
  const primaryArtist = track.artists[0] ?? track.artist.split(',')[0]?.trim() ?? '';

  let results: Song[] = [];
  try {
    const query = primaryArtist ? `${cleanTitle} ${primaryArtist}` : cleanTitle;
    results = await searchFn(query, 8);
    if (!results.length && primaryArtist) {
      results = await searchFn(cleanTitle, 8);
    }
  } catch (err) {
    if (options.throwOnError) throw err;
    return { spotify: track, status: 'not_found', candidates: [] };
  }

  if (!results.length) {
    return { spotify: track, status: 'not_found', candidates: [] };
  }

  const ranked = results
    .map((candidate) => ({ candidate, ...scoreCandidate(track, candidate) }))
    .sort((a, b) => b.total - a.total);

  const best = ranked[0];
  const durationOk =
    track.durationSec <= 0 ||
    best.candidate.duration <= 0 ||
    Math.abs(track.durationSec - best.candidate.duration) <= 25;

  if (best.titleScore >= 0.85 && best.artistScore >= 0.8 && durationOk) {
    return {
      spotify: track,
      status: 'matched',
      song: best.candidate,
      candidates: ranked.slice(0, 3).map((r) => r.candidate),
    };
  }

  const plausible = ranked
    .filter((r) => r.titleScore >= 0.45 || (r.titleScore >= 0.3 && r.artistScore >= 0.5))
    .slice(0, 3)
    .map((r) => r.candidate);

  if (plausible.length > 0) {
    return {
      spotify: track,
      status: 'needs_review',
      candidates: plausible,
    };
  }

  return { spotify: track, status: 'not_found', candidates: [] };
}

/** Matches all tracks in a playlist with bounded concurrency and progress updates. */
export async function matchSpotifyPlaylist(
  tracks: SpotifyTrack[],
  searchFn: SearchSongsFn,
  onProgress?: (done: number, total: number) => void,
): Promise<PlaylistMatchSummary> {
  const results: TrackMatchResult[] = new Array(tracks.length);
  let nextIdx = 0;
  let done = 0;
  const workers = Math.min(3, Math.max(1, tracks.length));

  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (nextIdx < tracks.length) {
        const idx = nextIdx++;
        results[idx] = await matchSpotifyTrack(tracks[idx], searchFn);
        done++;
        onProgress?.(done, tracks.length);
      }
    }),
  );

  const matched: TrackMatchResult[] = [];
  const needsReview: TrackMatchResult[] = [];
  const notFound: TrackMatchResult[] = [];

  for (const r of results) {
    if (r.status === 'matched') matched.push(r);
    else if (r.status === 'needs_review') needsReview.push(r);
    else notFound.push(r);
  }

  return { matched, needsReview, notFound };
}
