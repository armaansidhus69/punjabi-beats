import type { IndexedMatchResult } from './resumableMatcher.ts';
import type { Song } from './saavn.ts';

const PACKAGING_STRIP_RE =
  /\b(remaster(?:ed)?|deluxe|explicit|clean|radio\s+edit|bonus\s+track|anniversary|expanded|standard|mono|stereo|official\s+(?:video|audio|lyric\s+video)|lyric\s+video|lyrics|single\s+version|album\s+version)\b/gi;

function normalizeKeyPart(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[&×+]/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitleKey(raw: string): string {
  const stripped = raw
    .replace(/\((?:feat\.?|ft\.?|with|from)\b[^)]*\)/gi, ' ')
    .replace(/\[(?:feat\.?|ft\.?|with|from)\b[^\]]*\]/gi, ' ')
    .replace(/\s-\s*(?:feat\.?|ft\.?|with|from)\b.*$/gi, ' ')
    .replace(PACKAGING_STRIP_RE, ' ');
  return normalizeKeyPart(stripped) || normalizeKeyPart(raw);
}

export function extractPrimaryArtistKey(raw: string): string {
  const primary = raw.split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\//i)[0] ?? raw;
  return normalizeKeyPart(primary);
}

function durationBucket(durationSec: number): number {
  return durationSec > 0 ? Math.round(durationSec / 5) : 0;
}

function makeKey(titleKey: string, artistKey: string, bucket: number): string {
  return `${titleKey}|${artistKey}|${bucket}`;
}

/**
 * Builds a Set from existing library songs keyed on normalized
 * `title|primaryArtist|durationBucket(±5s)`. Never keys by songId/videoId.
 */
export function buildLibraryTrackKeySet(songs: Song[]): Set<string> {
  const set = new Set<string>();
  for (const s of songs) {
    const titleKey = normalizeTitleKey(s.title);
    if (!titleKey) continue;
    const artistKey = extractPrimaryArtistKey(s.artist);
    const bucket = durationBucket(s.duration);
    set.add(makeKey(titleKey, artistKey, bucket));
  }
  return set;
}

export function isTrackEntryInLibrary(
  librarySet: Set<string>,
  title: string,
  artist: string,
  durationSec: number,
): boolean {
  if (!librarySet.size) return false;
  const titleKey = normalizeTitleKey(title);
  if (!titleKey) return false;
  const artistKey = extractPrimaryArtistKey(artist);

  if (durationSec > 0) {
    const b = durationBucket(durationSec);
    return (
      librarySet.has(makeKey(titleKey, artistKey, b)) ||
      librarySet.has(makeKey(titleKey, artistKey, b - 1)) ||
      librarySet.has(makeKey(titleKey, artistKey, b + 1)) ||
      librarySet.has(makeKey(titleKey, artistKey, 0))
    );
  }
  return librarySet.has(makeKey(titleKey, artistKey, 0));
}

export function isMatchInLibrary(
  librarySet: Set<string>,
  spotify: { title: string; artist: string; artists?: string[]; durationSec: number },
  chosenSong?: Song,
): boolean {
  if (!librarySet.size) return false;
  const spArtist = spotify.artists?.[0] || spotify.artist;
  if (isTrackEntryInLibrary(librarySet, spotify.title, spArtist, spotify.durationSec)) {
    return true;
  }
  if (chosenSong && isTrackEntryInLibrary(librarySet, chosenSong.title, chosenSong.artist, chosenSong.duration)) {
    return true;
  }
  return false;
}

export interface SavePartitionResult {
  toSave: Song[];
  alreadyInLibrary: IndexedMatchResult[];
  duplicateIndices: Set<number>;
}

/**
 * Filters selected songs on Save against the existing-library Set.
 * Matches found in the Set are routed to `alreadyInLibrary` and excluded from `toSave`.
 */
export function partitionSaveAgainstLibrary(
  results: Array<IndexedMatchResult | null>,
  excludedMatched: Record<number, boolean>,
  pickedReview: Record<number, Song>,
  librarySet: Set<string>,
): SavePartitionResult {
  const toSave: Song[] = [];
  const alreadyInLibrary: IndexedMatchResult[] = [];
  const duplicateIndices = new Set<number>();
  const seenInPlaylist = new Set<string>();

  for (let i = 0; i < results.length; i++) {
    const entry = results[i];
    if (!entry) continue;

    let chosen: Song | undefined;
    if (entry.result.status === 'matched') {
      if (!excludedMatched[entry.index]) chosen = entry.result.song;
    } else if (entry.result.status === 'needs_review') {
      chosen = pickedReview[entry.index];
    }

    if (!chosen) continue;

    if (isMatchInLibrary(librarySet, entry.result.spotify, chosen)) {
      duplicateIndices.add(entry.index);
      alreadyInLibrary.push({
        index: entry.index,
        result: { ...entry.result, song: chosen },
      });
      continue;
    }

    if (!seenInPlaylist.has(chosen.id)) {
      seenInPlaylist.add(chosen.id);
      toSave.push(chosen);
    }
  }

  return { toSave, alreadyInLibrary, duplicateIndices };
}
