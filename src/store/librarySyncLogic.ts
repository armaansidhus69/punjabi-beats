import type { Song } from '../api/saavn';
import type { PlaylistSortMode } from './playlistSort';

export type PlaylistSong = Song & { addedAt?: number };

export interface LibraryPlaylist {
  id: string;
  name: string;
  songs: PlaylistSong[];
  source?: 'user' | 'spotify' | 'device';
  sortMode?: PlaylistSortMode;
  pinned?: boolean;
  customCoverUri?: string;
}

export interface LibrarySnapshot {
  likes: Song[];
  recent: Song[];
  playlists: LibraryPlaylist[];
}

export const LIKED_PLAYLIST_ID = 'pl_liked_songs';

export function syncLikedPlaylist(
  playlists: LibraryPlaylist[],
  likes: Song[],
): LibraryPlaylist[] {
  const existing = playlists.find((p) => p.id === LIKED_PLAYLIST_ID);
  const others = playlists.filter((p) => p.id !== LIKED_PLAYLIST_ID);
  if (likes.length === 0) return others;
  const likedPl: LibraryPlaylist = {
    ...(existing ?? {}),
    id: LIKED_PLAYLIST_ID,
    name: existing?.name ?? 'Liked Songs',
    songs: likes,
  };
  return existing
    ? playlists.map((p) => (p.id === LIKED_PLAYLIST_ID ? likedPl : p))
    : [likedPl, ...others];
}

function dedupeSongs<T extends Song>(primary: T[], secondary: T[], limit: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of [primary, secondary]) {
    for (const song of list) {
      if (!song?.id || seen.has(song.id)) continue;
      seen.add(song.id);
      out.push(song);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * Merges local and remote library snapshots without dropping offline-created
 * playlists, likes, or recent tracks.
 */
export function mergeLibrarySnapshots(
  local: LibrarySnapshot,
  remote: LibrarySnapshot,
): LibrarySnapshot {
  const likes = dedupeSongs(local.likes ?? [], remote.likes ?? [], 500);
  const recent = dedupeSongs(local.recent ?? [], remote.recent ?? [], 50);

  const byId = new Map<string, LibraryPlaylist>();
  const orderedIds: string[] = [];

  for (const pl of remote.playlists ?? []) {
    if (!pl?.id || pl.id === LIKED_PLAYLIST_ID) continue;
    byId.set(pl.id, { ...pl, songs: dedupeSongs(pl.songs ?? [], [], 5000) });
    orderedIds.push(pl.id);
  }

  for (const pl of local.playlists ?? []) {
    if (!pl?.id || pl.id === LIKED_PLAYLIST_ID) continue;
    const existing = byId.get(pl.id);
    if (!existing) {
      byId.set(pl.id, { ...pl, songs: dedupeSongs(pl.songs ?? [], [], 5000) });
      orderedIds.push(pl.id);
    } else {
      byId.set(pl.id, {
        ...existing,
        name: pl.name || existing.name,
        pinned: pl.pinned ?? existing.pinned,
        sortMode: pl.sortMode ?? existing.sortMode,
        songs: dedupeSongs(pl.songs ?? [], existing.songs ?? [], 5000),
      });
    }
  }

  const mergedPlaylists = orderedIds
    .map((id) => byId.get(id))
    .filter((pl): pl is LibraryPlaylist => Boolean(pl));

  return {
    likes,
    recent,
    playlists: syncLikedPlaylist(mergedPlaylists, likes),
  };
}

export function buildSyncSignature(snapshot: LibrarySnapshot): string {
  const likeIds = snapshot.likes.map((s) => s.id).join(',');
  const recentIds = snapshot.recent.map((s) => s.id).join(',');
  const plSig = snapshot.playlists
    .map((p) => `${p.id}:${p.name}:${Boolean(p.pinned)}:${p.sortMode ?? ''}:${p.songs.map((s) => s.id).join(',')}`)
    .join('|');
  return `${likeIds}#${recentIds}#${plSig}`;
}
