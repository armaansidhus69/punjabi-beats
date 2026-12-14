import type { Song } from './saavn';
import type { SpotifyTrack } from './spotify';

export type MatchStatus = 'matched' | 'needs_review' | 'not_found';

export type MatchReason = 'exact' | 'duration_override';

export interface TrackMatchResult {
  spotify: SpotifyTrack;
  status: MatchStatus;
  song?: Song;
  candidates: Song[];
  index?: number;
  matchReason?: MatchReason;
}

export interface PlaylistMatchSummary {
  matched: TrackMatchResult[];
  needsReview: TrackMatchResult[];
  notFound: TrackMatchResult[];
  results?: TrackMatchResult[];
}

export type SearchSongsFn = (query: string, limit?: number) => Promise<Song[]>;

const VERSION_PHRASE_TEST_RE =
  /\b(lo-?fi|sped\s+up|a\s+capella|club\s+mix|extended\s+mix|dj\s+mix|bass\s+boosted|dhol(?:\s+(?:mix|version))?|sad\s+version|female\s+version|male\s+version|reprise|refix|bootleg|remix|slowed|reverb|acoustic|unplugged|live|instrumental|cover|karaoke|8d|acapella|mashup|vip|dub|nightcore)\b/i;

const VERSION_PHRASE_RE = new RegExp(VERSION_PHRASE_TEST_RE.source, 'gi');

const PACKAGING_TAG_TEST_RE =
  /\b(remaster(?:ed)?|deluxe|explicit|clean|radio\s+edit|bonus\s+track|anniversary|expanded|standard|mono|stereo|official\s+(?:video|audio|lyric\s+video)|visual\s+video|full\s+video|music\s+video|lyric\s+video|lyrics|single\s+version|album\s+version|title\s+track|origi?nal(?:\s+version)?)\b/i;

const PACKAGING_TAG_RE = new RegExp(PACKAGING_TAG_TEST_RE.source, 'gi');

const DURATION_TIGHT_SEC = 3;
const DURATION_LIMIT_SEC = 30;

interface ParsedTitle {
  core: string;
  versions: Set<string>;
}

function normalizeVersionToken(raw: string): string {
  const lower = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  if (lower === 'lofi' || lower === 'lo fi') return 'lo-fi';
  if (lower === 'a capella') return 'acapella';
  if (lower.startsWith('dhol')) return 'dhol';
  return lower;
}

function extractVersions(raw: string): Set<string> {
  const versions = new Set<string>();
  const matches = raw.match(VERSION_PHRASE_RE);
  if (!matches) return versions;
  for (const m of matches) {
    versions.add(normalizeVersionToken(m));
  }
  return versions;
}

const PIPE_NOISE_SEGMENT_RE =
  /^\s*(?:(?:new|latest)\s+(?:punjabi|hindi|indian)?\s*songs?(?:\s+\d{4})?|(?:official\s+(?:music\s+)?(?:video|audio)|full\s+(?:song|video)|lyric\s+video|teaser|trailer|shorts?)(?:\s+\d{4})?|\d{4}|[^|]*\b(?:records|productions|entertainment|media|music)\b[^|]*)\s*$/i;

function stripPipeNoise(raw: string): string {
  if (!raw.includes('|')) return raw;
  const parts = raw
    .split('|')
    .map((p) => p.trim())
    .filter((p) => p && !PIPE_NOISE_SEGMENT_RE.test(p));
  return parts.length ? parts[0] : raw.split('|')[0].trim();
}

function stripMetadataTags(raw: string): string {
  return stripPipeNoise(raw)
    .replace(/\((?:feat\.?|ft\.?|with|from)\b[^)]*\)/gi, ' ')
    .replace(/\[(?:feat\.?|ft\.?|with|from)\b[^\]]*\]/gi, ' ')
    .replace(/\s-\s*(?:feat\.?|ft\.?|with|from)\b.*$/gi, ' ')
    .replace(/\(([^)]*)\)/g, (full, inner: string) =>
      PACKAGING_TAG_TEST_RE.test(inner) || VERSION_PHRASE_TEST_RE.test(inner) ? ' ' : full,
    )
    .replace(/\[([^\]]*)\]/g, (full, inner: string) =>
      PACKAGING_TAG_TEST_RE.test(inner) || VERSION_PHRASE_TEST_RE.test(inner) ? ' ' : full,
    )
    .replace(
      /\s-\s*(?:remaster(?:ed)?|single|live|deluxe|acoustic|unplugged|remix|slowed|reverb|lo-?fi|instrumental|karaoke|title\s+track|origi?nal(?:\s+version)?).*$/i,
      ' ',
    )
    .replace(PACKAGING_TAG_RE, ' ')
    .replace(VERSION_PHRASE_RE, ' ');
}

function stripAllParens(raw: string): string {
  return normalizeText(stripMetadataTags(raw).replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' '));
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[&×+]/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTitle(raw: string): ParsedTitle {
  const versions = extractVersions(raw);
  const core = normalizeText(stripMetadataTags(raw));
  return { core, versions };
}

function versionsAgree(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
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

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeWords(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExp(needle)}(?:$|\\s)`).test(haystack);
}

function squeezeRepeats(raw: string): string {
  return raw.replace(/([a-z])\1+/g, '$1');
}

function compactText(raw: string): string {
  return raw.replace(/\s+/g, '');
}

function isOneEditOrRepeatMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const sa = squeezeRepeats(a);
  const sb = squeezeRepeats(b);
  if (sa === sb && sa.length >= 2) return true;
  if (Math.min(sa.length, sb.length) < 4 || Math.abs(sa.length - sb.length) > 1) return false;
  // Single-character insertion/deletion/substitution after repeat-collapsing (e.g. mutiar/mattiar, julm/julam)
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < sa.length && j < sb.length) {
    if (sa[i] === sb[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (sa.length > sb.length) i++;
      else if (sb.length > sa.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < sa.length || j < sb.length) edits++;
  return edits <= 1;
}

function fuzzyTokenOverlap(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (!ta.length || !tb.length) return 0;
  const used = new Set<number>();
  let shared = 0;
  for (const wa of ta) {
    for (let j = 0; j < tb.length; j++) {
      if (used.has(j)) continue;
      if (isOneEditOrRepeatMatch(wa, tb[j])) {
        used.add(j);
        shared++;
        break;
      }
    }
  }
  return shared / Math.max(ta.length, tb.length);
}

function normalizeShorthand(raw: string): string {
  return raw.replace(/\bu\b/g, 'you').replace(/\bur\b/g, 'your');
}

function scoreTitle(spotifyTitle: string, candidateTitle: string): number {
  const sParsed = parseTitle(spotifyTitle);
  const cParsed = parseTitle(candidateTitle);
  const sClean = sParsed.core;
  const cClean = cParsed.core;
  if (!sClean || !cClean) return 0;

  const variantMismatch = !versionsAgree(sParsed.versions, cParsed.versions);

  if (sClean === cClean) return variantMismatch ? 0.65 : 1;

  const minLen = Math.min(sClean.length, cClean.length);
  if (!variantMismatch && minLen > 3 && compactText(sClean) === compactText(cClean)) {
    return 0.98;
  }
  if (!variantMismatch && normalizeShorthand(sClean) === normalizeShorthand(cClean)) {
    return 0.97;
  }

  let score = tokenOverlap(sClean, cClean);

  // Short titles (e.g. "295", "9:45", "18") must match as full tokens rather than substrings of "2959".
  if (minLen > 3) {
    score = Math.max(score, fuzzyTokenOverlap(sClean, cClean));
  }
  const allowsContainment =
    minLen > 3 ? cClean.includes(sClean) || sClean.includes(cClean) : containsWholeWords(cClean, sClean) || containsWholeWords(sClean, cClean);

  if (allowsContainment) {
    const ratio = minLen / Math.max(sClean.length, cClean.length);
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

const ARTIST_AFFIX_RE = /\b(?:bhai|ji|ustad|sant|pandit|jatha|records?|productions?|entertainment|music|official)\b/gi;

function stripArtistAffixes(artistNorm: string): string {
  return artistNorm.replace(ARTIST_AFFIX_RE, ' ').replace(/\s+/g, ' ').trim();
}

function sharedFullNameTokens(a: string, b: string): number {
  const ta = tokenize(stripArtistAffixes(a)).filter((t) => t.length >= 2);
  const tb = new Set(tokenize(stripArtistAffixes(b)).filter((t) => t.length >= 2));
  if (ta.length < 2 || tb.size < 2) return 0;
  let shared = 0;
  for (const t of ta) {
    if (tb.has(t)) shared++;
  }
  return shared;
}

function scoreArtist(spotifyArtists: string[], spotifyArtistRaw: string, candidateArtistRaw: string): { score: number; bonus: number } {
  const sList = (spotifyArtists.length ? spotifyArtists : splitArtists(spotifyArtistRaw))
    .map((a) => normalizeText(a))
    .filter(Boolean);
  const cList = splitArtists(candidateArtistRaw);
  if (!sList.length || !cList.length) return { score: 0, bonus: 0 };

  const primary = sList[0];
  const pCompact = compactText(primary);
  if (cList.some((c) => c === primary)) return { score: 1, bonus: 25 };
  if (pCompact.length >= 3 && cList.some((c) => compactText(c) === pCompact)) return { score: 0.96, bonus: 22 };
  if (cList.some((c) => squeezeRepeats(c) === squeezeRepeats(primary))) return { score: 0.95, bonus: 22 };
  if (sList.some((s) => cList.includes(s))) return { score: 0.85, bonus: 10 };
  if (sList.some((s) => cList.some((c) => compactText(c) === compactText(s) || squeezeRepeats(c) === squeezeRepeats(s)))) {
    return { score: 0.82, bonus: 8 };
  }

  // Match full-name artist credits even when honorifics/group words or city affixes are attached (e.g. "Bhai Mehal Singh Ji" vs "Mehal Singh Chandigarh Jatha").
  if (
    sList.some((s) => {
      const sCore = stripArtistAffixes(s);
      return cList.some((c) => {
        const cCore = stripArtistAffixes(c);
        return (sCore.length >= 4 && sCore === cCore) || sharedFullNameTokens(s, c) >= 2;
      });
    })
  ) {
    return { score: 0.85, bonus: 12 };
  }

  const cJoined = normalizeText(candidateArtistRaw);
  if (primary.length >= 3 && containsWholeWords(cJoined, primary)) return { score: 0.8, bonus: 8 };

  let best = 0;
  for (const s of sList) {
    for (const c of cList) {
      best = Math.max(best, tokenOverlap(s, c), fuzzyTokenOverlap(s, c) * 0.9);
    }
  }
  return { score: best, bonus: best < 0.35 ? -30 : best * 10 };
}

function normalizeAlbum(raw: string): string {
  return normalizeText(
    raw
      .replace(/\((?:deluxe|remaster(?:ed)?|explicit|clean|expanded|standard|ep|single)[^)]*\)/gi, ' ')
      .replace(PACKAGING_TAG_RE, ' '),
  );
}

function scoreAlbumBonus(spotifyAlbum: string | undefined, candidateAlbum: string | undefined): number {
  if (!spotifyAlbum || !candidateAlbum) return 0;
  const s = normalizeAlbum(spotifyAlbum);
  const c = normalizeAlbum(candidateAlbum);
  if (!s || !c) return 0;
  if (s === c) return 35;
  if (Math.min(s.length, c.length) > 4 && (c.includes(s) || s.includes(c))) return 25;
  const overlap = tokenOverlap(s, c);
  return overlap >= 0.7 ? 15 : 0;
}

function titleContainsArtistPhrase(titleNorm: string, artistNorm: string): boolean {
  if (!titleNorm || artistNorm.length < 4) return false;
  if (containsWholeWords(titleNorm, artistNorm)) return true;
  const aTokens = tokenize(artistNorm);
  const tTokens = tokenize(titleNorm);
  if (!aTokens.length || tTokens.length < aTokens.length) return false;
  for (let start = 0; start <= tTokens.length - aTokens.length; start++) {
    let allMatch = true;
    for (let k = 0; k < aTokens.length; k++) {
      if (!isOneEditOrRepeatMatch(tTokens[start + k], aTokens[k])) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }
  return false;
}

function stripArtistPrefixFromTitle(cCore: string, artistNorm: string): string {
  const cTokens = tokenize(cCore);
  const aTokens = tokenize(artistNorm);
  if (!aTokens.length || cTokens.length <= aTokens.length) return cCore;
  let allMatch = true;
  for (let k = 0; k < aTokens.length; k++) {
    if (!isOneEditOrRepeatMatch(cTokens[k], aTokens[k])) {
      allMatch = false;
      break;
    }
  }
  return allMatch ? cTokens.slice(aTokens.length).join(' ') : cCore;
}

function scoreCandidate(
  track: SpotifyTrack,
  candidate: Song,
): { total: number; titleScore: number; artistScore: number; durationOk: boolean } {
  let titleScore = scoreTitle(track.title, candidate.title);
  const artist = scoreArtist(track.artists, track.artist, candidate.artist);
  let artistScore = artist.score;
  let artistBonus = artist.bonus;

  const sParsed = parseTitle(track.title);
  const cParsed = parseTitle(candidate.title);
  const versionsMatch = versionsAgree(sParsed.versions, cParsed.versions);
  const sArtists = (track.artists.length ? track.artists : splitArtists(track.artist))
    .map((a) => normalizeText(a))
    .filter((a) => a.length >= 4);

  const cCoreWithoutArtistPrefix = sArtists.reduce(
    (acc, a) => stripArtistPrefixFromTitle(acc, a),
    cParsed.core,
  );
  const prefixTitleMatch =
    sParsed.core.length > 3 &&
    versionsMatch &&
    (cParsed.core === cCoreWithoutArtistPrefix
      ? cParsed.core.startsWith(`${sParsed.core} `)
      : cCoreWithoutArtistPrefix === sParsed.core || cCoreWithoutArtistPrefix.startsWith(`${sParsed.core} `));

  // Label channels on YouTube often put the label name in `artist` and the real artist in `title`.
  if (artistScore < 0.8 && candidate.id.startsWith('yt:') && (titleScore >= 0.85 || prefixTitleMatch)) {
    const cTitleNorm = normalizeText(candidate.title);
    if (sArtists.some((a) => titleContainsArtistPhrase(cTitleNorm, a))) {
      artistScore = 0.85;
      artistBonus = 12;
    }
  }

  // YouTube video titles often append artist/handle after the song title ("Golden Lane Koshik @kanwar_Ji5 ...").
  if (titleScore < 0.85 && artistScore >= 0.8 && prefixTitleMatch) {
    titleScore = Math.max(titleScore, 0.9);
  }

  // Parenthetical subtitle (e.g. "Hold Your Horses (Ghodiyan)" vs "Hold Your Horses") when artist matches and versions match.
  if (titleScore < 0.85 && artistScore >= 0.85 && versionsMatch) {
    const sNoParen = stripAllParens(track.title);
    const cNoParen = stripAllParens(candidate.title);
    if (sNoParen.length >= 4 && sNoParen === cNoParen) {
      titleScore = Math.max(titleScore, 0.95);
    }
  }

  let durationBonus = 0;
  let durationOk = true;
  if (track.durationSec > 0 && candidate.duration > 0) {
    const diff = Math.abs(track.durationSec - candidate.duration);
    if (diff <= DURATION_TIGHT_SEC) durationBonus = 40;
    else if (diff <= DURATION_LIMIT_SEC) durationBonus = 15;
    else {
      durationBonus = -40;
      durationOk = false;
    }
  }

  const albumBonus = scoreAlbumBonus(track.album, candidate.album);
  const total = titleScore * 100 + artistScore * 60 + artistBonus + durationBonus + albumBonus;
  return { total, titleScore, artistScore, durationOk };
}

function rankCandidates(track: SpotifyTrack, candidates: Song[]) {
  return candidates
    .map((candidate) => ({ candidate, ...scoreCandidate(track, candidate) }))
    .sort((a, b) => b.total - a.total);
}

type RankedCandidate = ReturnType<typeof rankCandidates>[number];

function isStandardMatch(best: RankedCandidate | undefined): boolean {
  return Boolean(best && best.titleScore >= 0.85 && best.artistScore >= 0.8 && best.durationOk);
}

function isAutoMatch(best: RankedCandidate | undefined): boolean {
  return isStandardMatch(best);
}

/** Matches a single Spotify track on title, version markers, artist credits, duration, and album. */
export async function matchSpotifyTrack(
  track: SpotifyTrack,
  searchFn: SearchSongsFn,
  options: { throwOnError?: boolean } = {},
): Promise<TrackMatchResult> {
  const cleanTitle = stripMetadataTags(track.title).replace(/\s+/g, ' ').trim() || track.title;
  const primaryArtist = track.artists[0] ?? track.artist.split(',')[0]?.trim() ?? '';

  let results: Song[] = [];
  const primaryQuery = primaryArtist ? `${cleanTitle} ${primaryArtist}` : cleanTitle;
  try {
    results = await searchFn(primaryQuery, 8);
  } catch (err) {
    if (options.throwOnError) throw err;
    return { spotify: track, status: 'not_found', candidates: [] };
  }

  let ranked = rankCandidates(track, results);

  // Build ordered fallback queries: full multi-artist credit first, then cleanTitle alone.
  const fullArtistsStr = track.artists.join(' ').trim();
  const altQueries: string[] = [];
  if (track.artists.length > 1 && fullArtistsStr) {
    const multiArtistQuery = `${cleanTitle} ${fullArtistsStr}`.trim();
    if (multiArtistQuery !== primaryQuery) altQueries.push(multiArtistQuery);
  }
  if (primaryArtist && primaryQuery !== cleanTitle) {
    altQueries.push(cleanTitle);
  }

  for (const altQuery of altQueries) {
    if (ranked.some(isAutoMatch)) break;
    try {
      const alt = await searchFn(altQuery, 8);
      if (alt.length > 0) {
        const seen = new Set(results.map((s) => s.id));
        results = [...results, ...alt.filter((s) => !seen.has(s.id))];
        ranked = rankCandidates(track, results);
      }
    } catch (err) {
      if (options.throwOnError && results.length === 0) throw err;
    }
  }

  if (!ranked.length) {
    return { spotify: track, status: 'not_found', candidates: [] };
  }

  const standardMatch = ranked.find(isStandardMatch);
  if (standardMatch) {
    return {
      spotify: track,
      status: 'matched',
      matchReason: 'exact',
      song: standardMatch.candidate,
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
        const res = await matchSpotifyTrack(tracks[idx], searchFn);
        results[idx] = { ...res, index: idx };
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

  return { matched, needsReview, notFound, results };
}
