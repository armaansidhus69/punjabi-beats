import type { Song } from '../api/saavn';

function normalizeKey(song: Song): string {
  const t = song.title.trim().toLowerCase();
  const a = song.artist.trim().toLowerCase();
  return `${t}::${a}`;
}

/**
 * Interleaves two song lists (A1, B1, A2, B2, …) while deduplicating by ID
 * and normalized title+artist so a blended playlist flows evenly.
 */
export function blendPlaylists(listA: Song[], listB: Song[]): Song[] {
  const out: Song[] = [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();

  const pushUnique = (song: Song) => {
    if (!song?.id) return;
    const key = normalizeKey(song);
    if (seenIds.has(song.id) || seenKeys.has(key)) return;
    seenIds.add(song.id);
    seenKeys.add(key);
    out.push(song);
  };

  const maxLen = Math.max(listA.length, listB.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < listA.length) pushUnique(listA[i]);
    if (i < listB.length) pushUnique(listB[i]);
  }
  return out;
}
