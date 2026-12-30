export interface MatchableTrack {
  id?: string;
  title: string;
  artist: string;
  duration?: number;
  streamUrl?: string;
}

const GENERIC_ARTISTS = new Set([
  'unknown',
  'youtube',
  'youtube music',
  'various artists',
  'music',
  '',
]);

const BAD_VARIANT_RE =
  /\b(remix|cover|live|karaoke|instrumental|sped\s+up|slowed|nightcore|mashup|reaction|shorts?|teaser|trailer)\b/i;

export function cleanTrackTitle(raw: string): string {
  return (raw || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .replace(/\s*\|.*$/, '')
    .replace(/\s*[-–—]\s*(?:official|audio|video|lyric|lyrics|full\s+song|hd|4k).*$/i, '')
    .replace(/\s*[-–—]\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMatchText(raw: string): string {
  return (raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[&×+,/]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(raw: string): string[] {
  return normalizeMatchText(raw).split(' ').filter(Boolean);
}

function overlapRatio(aTokens: string[], bTokens: string[]): number {
  if (!aTokens.length || !bTokens.length) return 0;
  const bSet = new Set(bTokens);
  let hits = 0;
  for (const t of new Set(aTokens)) {
    if (bSet.has(t)) hits++;
  }
  return hits / Math.max(new Set(aTokens).size, 1);
}

function isGenericArtist(artist: string): boolean {
  return GENERIC_ARTISTS.has(normalizeMatchText(artist));
}

function isPlayableUrl(url?: string): boolean {
  return Boolean(
    url &&
      /^https?:\/\//i.test(url) &&
      !url.includes('/functions/v1/yt-music/stream') &&
      !/preview|sample|trial/i.test(url),
  );
}

/**
 * Picks the candidate that strictly matches target title, artist, and duration.
 * Returns null rather than a wrong/mismatched song.
 */
export function pickStrictSongMatch<T extends MatchableTrack>(
  target: MatchableTrack,
  candidates: T[],
): T | null {
  const targetTitleClean = cleanTrackTitle(target.title);
  const targetTitleTokens = tokens(targetTitleClean);
  const targetTitleNorm = normalizeMatchText(targetTitleClean);
  if (!targetTitleTokens.length) return null;

  const targetArtistClean = isGenericArtist(target.artist) ? '' : target.artist;
  const targetArtistTokens = tokens(targetArtistClean);
  const targetDuration = target.duration && target.duration > 0 ? target.duration : 0;
  const targetHasVariant = BAD_VARIANT_RE.test(target.title);

  // Extract artist hint from "Title - Artist | Label" when target.artist is generic/missing
  const dashSplit = (target.title || '').replace(/\s*\|.*$/, '').split(/\s+[-–—]\s+/);
  const hintArtistTokens =
    !targetArtistTokens.length && dashSplit.length > 1
      ? tokens(dashSplit[1].replace(/\([^)]*\)|\[[^\]]*\]/g, ''))
      : [];
  const effectiveArtistTokens = targetArtistTokens.length ? targetArtistTokens : hintArtistTokens;

  let best: { item: T; score: number } | null = null;

  for (const c of candidates) {
    if (c.streamUrl !== undefined && !isPlayableUrl(c.streamUrl)) continue;

    const candTitleClean = cleanTrackTitle(c.title);
    const candTitleNorm = normalizeMatchText(candTitleClean);
    const candTitleTokens = tokens(candTitleClean);
    const candAllTokens = tokens(`${c.title} ${c.artist}`);
    const candArtistTokens = tokens(c.artist);

    const exactTitle = candTitleNorm === targetTitleNorm && targetTitleNorm.length > 0;
    const titleCov = Math.max(
      overlapRatio(targetTitleTokens, candTitleTokens),
      overlapRatio(targetTitleTokens, tokens(c.title)),
    );
    const reverseCov = overlapRatio(candTitleTokens, targetTitleTokens);

    // Must strongly match the requested title
    if (!exactTitle && (titleCov < 0.75 || reverseCov < 0.5)) continue;

    // Must match artist when known (in either candidate artist or full title)
    const artistCov = effectiveArtistTokens.length
      ? Math.max(
          overlapRatio(effectiveArtistTokens, candArtistTokens),
          overlapRatio(effectiveArtistTokens, candAllTokens),
        )
      : 1;
    if (effectiveArtistTokens.length && artistCov < 0.5) continue;

    // Reject huge duration mismatches when both durations are known
    const candDuration = c.duration && c.duration > 0 ? c.duration : 0;
    let durationScore = 0;
    if (targetDuration > 0 && candDuration > 0) {
      const diff = Math.abs(targetDuration - candDuration);
      if (diff > 25) continue;
      if (diff <= 3) durationScore = 30;
      else if (diff <= 8) durationScore = 18;
      else if (diff <= 15) durationScore = 8;
    }

    // Penalize unwanted remix/live/cover versions unless target itself asks for one
    let variantPenalty = 0;
    if (!targetHasVariant && BAD_VARIANT_RE.test(c.title)) {
      variantPenalty = -25;
    }

    // Penalize short preview clips
    const shortPenalty = candDuration > 0 && candDuration < 90 && targetDuration >= 90 ? -40 : 0;

    const score =
      (exactTitle ? 50 : titleCov * 40) +
      (effectiveArtistTokens.length ? artistCov * 30 : 0) +
      durationScore +
      variantPenalty +
      shortPenalty;

    if (!best || score > best.score) {
      best = { item: c, score };
    }
  }

  return best && best.score >= 45 ? best.item : null;
}
