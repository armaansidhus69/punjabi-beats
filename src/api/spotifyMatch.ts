export interface SpotifyMatchInput {
  name: string;
  artists: { name: string }[];
  duration_ms: number;
  external_ids?: { isrc?: string };
}

export interface YtMatchCandidate {
  videoId: string;
  title: string;
  channel?: string;
  durationSec?: number;
  isrc?: string;
}

export interface RankedYtCandidate {
  candidate: YtMatchCandidate;
  score: number;
  exactIsrc: boolean;
}

export interface PickBestYtMatchOptions {
  minScore?: number;
  maxProbes?: number;
  resolveStream?: (videoId: string) => Promise<string | null>;
}

const BAD_WORDS_RE =
  /\b(live|cover|remix|sped\s+up|slowed|nightcore|karaoke|instrumental|lyrics?\b|reaction|shorts?|teaser|trailer|mix|playlist|mashup)\b/i;

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const A = new Set(norm(a).split(' ').filter(Boolean));
  const B = new Set(norm(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const t of A) {
    if (B.has(t)) hit++;
  }
  return hit / Math.max(A.size, B.size);
}

function normalizeIsrc(raw?: string): string {
  return (raw ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function scoreSpotifyYtCandidate(
  spotify: SpotifyMatchInput,
  candidate: YtMatchCandidate,
): { score: number; exactIsrc: boolean; rejected: boolean } {
  const targetIsrc = normalizeIsrc(spotify.external_ids?.isrc);
  const candIsrc = normalizeIsrc(candidate.isrc);
  if (targetIsrc && candIsrc && targetIsrc === candIsrc) {
    return { score: 1000, exactIsrc: true, rejected: false };
  }

  const targetSec = spotify.duration_ms > 0 ? spotify.duration_ms / 1000 : 0;
  const candSec = candidate.durationSec ?? 0;

  // Hard reject shorts (<60s) when Spotify track is full length, or way-too-long mixes/playlists
  if (candSec > 0 && candSec < 60 && (targetSec === 0 || targetSec >= 90)) {
    return { score: -100, exactIsrc: false, rejected: true };
  }
  if (targetSec > 0 && candSec > 0 && (candSec > targetSec + 90 || candSec > targetSec * 2)) {
    return { score: -100, exactIsrc: false, rejected: true };
  }

  let score = 0;

  // Title token similarity
  score += tokenOverlap(candidate.title, spotify.name) * 50;

  // Artist match in title or channel
  const primaryArtist = spotify.artists[0]?.name ?? '';
  const artistNorm = norm(primaryArtist);
  const titleNorm = norm(candidate.title);
  const channelNorm = norm(candidate.channel ?? '');
  if (artistNorm && (titleNorm.includes(artistNorm) || channelNorm.includes(artistNorm))) {
    score += 25;
  }

  // Official label / topic bonuses
  if (/-\s*topic$/i.test((candidate.channel ?? '').trim())) score += 15;
  if (/\bofficial\s+audio\b/i.test(candidate.title)) score += 10;

  // Duration match against Spotify duration_ms
  if (candSec > 0 && targetSec > 0) {
    const diff = Math.abs(candSec - targetSec);
    if (diff <= 2) score += 40;
    else if (diff <= 5) score += 20;
    else if (diff <= 10) score += 5;
    else if (diff > 30) score -= 30;
  }

  // Penalize undesired variants (unless Spotify title itself has the word)
  const spotifyHasBad = BAD_WORDS_RE.test(spotify.name);
  if (!spotifyHasBad && BAD_WORDS_RE.test(candidate.title)) {
    score -= 40;
  }

  return { score, exactIsrc: false, rejected: false };
}

export function rankYtCandidates(
  spotify: SpotifyMatchInput,
  candidates: YtMatchCandidate[],
  minScore = 50,
): RankedYtCandidate[] {
  return candidates
    .map((candidate) => {
      const { score, exactIsrc, rejected } = scoreSpotifyYtCandidate(spotify, candidate);
      return { candidate, score, exactIsrc, rejected };
    })
    .filter((r) => !r.rejected && (r.exactIsrc || r.score >= minScore))
    .sort((a, b) => b.score - a.score)
    .map(({ candidate, score, exactIsrc }) => ({ candidate, score, exactIsrc }));
}

export async function pickBestYtMatch(
  spotify: SpotifyMatchInput,
  searchYt: (query: string) => Promise<YtMatchCandidate[]>,
  options: PickBestYtMatchOptions = {},
): Promise<{ videoId: string; streamUrl?: string; score: number } | null> {
  const minScore = options.minScore ?? 50;
  const maxProbes = options.maxProbes ?? 3;
  const primaryArtist = spotify.artists[0]?.name ?? '';
  const query = `${spotify.name} ${primaryArtist}`.trim();
  if (!query) return null;

  let results: YtMatchCandidate[] = [];
  const isrc = normalizeIsrc(spotify.external_ids?.isrc);
  if (isrc) {
    try {
      results = await searchYt(isrc);
    } catch {
      results = [];
    }
  }
  const hasExactIsrc =
    isrc.length > 0 && results.some((c) => normalizeIsrc(c.isrc) === isrc);

  if (!hasExactIsrc) {
    try {
      const queryHits = await searchYt(query);
      const seen = new Set(results.map((r) => r.videoId));
      for (const h of queryHits) {
        if (!seen.has(h.videoId)) {
          results.push(h);
          seen.add(h.videoId);
        }
      }
    } catch {
      // fall through with whatever ISRC returned
    }
  }

  const ranked = rankYtCandidates(spotify, results, minScore);
  if (!ranked.length) return null;

  if (!options.resolveStream) {
    const top = ranked[0];
    return { videoId: top.candidate.videoId, score: top.score };
  }

  for (const item of ranked.slice(0, maxProbes)) {
    try {
      const streamUrl = await options.resolveStream(item.candidate.videoId);
      if (streamUrl) {
        return { videoId: item.candidate.videoId, streamUrl, score: item.score };
      }
    } catch {
      // try next ranked candidate
    }
  }

  return null;
}
