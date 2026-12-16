export type PlaylistSortMode = 'date_added' | 'default' | 'alpha_asc' | 'alpha_desc';

export interface PlaylistSortOption {
  mode: PlaylistSortMode;
  label: string;
}

export const PLAYLIST_SORT_OPTIONS: readonly PlaylistSortOption[] = [
  { mode: 'date_added', label: 'Date added' },
  { mode: 'default', label: 'Default order' },
  { mode: 'alpha_asc', label: 'Alphabetical (A to Z)' },
  { mode: 'alpha_desc', label: 'Alphabetical (Z to A)' },
];

export interface SortablePlaylistSong {
  id: string;
  title: string;
  artist: string;
  addedAt?: number;
}

const ALPHA_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' });

export function sortPlaylistSongs<T extends SortablePlaylistSong>(
  songs: readonly T[],
  mode: PlaylistSortMode,
): T[] {
  if (mode === 'default') {
    return [...songs];
  }

  if (mode === 'date_added') {
    const indexed = songs.map((song, index) => ({ song, index }));
    indexed.sort((a, b) => {
      const aAdded = a.song.addedAt;
      const bAdded = b.song.addedAt;
      if (typeof aAdded === 'number' && Number.isFinite(aAdded)) {
        if (typeof bAdded === 'number' && Number.isFinite(bAdded)) {
          if (bAdded !== aAdded) return bAdded - aAdded;
          return a.index - b.index;
        }
        return -1;
      }
      if (typeof bAdded === 'number' && Number.isFinite(bAdded)) {
        return 1;
      }
      return b.index - a.index;
    });
    return indexed.map((entry) => entry.song);
  }

  const indexed = songs.map((song, index) => ({
    song,
    index,
    title: song.title.trim(),
    artist: song.artist.trim(),
  }));

  indexed.sort((a, b) => {
    const titleCmp =
      mode === 'alpha_asc'
        ? ALPHA_COLLATOR.compare(a.title, b.title)
        : ALPHA_COLLATOR.compare(b.title, a.title);
    if (titleCmp !== 0) return titleCmp;

    const artistCmp = ALPHA_COLLATOR.compare(a.artist, b.artist);
    if (artistCmp !== 0) return artistCmp;

    return a.index - b.index;
  });

  return indexed.map((entry) => entry.song);
}
