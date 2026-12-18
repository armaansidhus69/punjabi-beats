import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { nonBlockingStorage } from './asyncPersistStorage';
import type { Song } from '../api/saavn';
import type { PlaylistSortMode } from './playlistSort';

export type PlaylistSong = Song & { addedAt?: number };
export type { PlaylistSortMode };

interface LibraryState {
  likes: Song[];
  recent: Song[];
  playlists: { id: string; name: string; songs: PlaylistSong[]; sortMode?: PlaylistSortMode; pinned?: boolean }[];
  toggleLike: (song: Song) => void;
  togglePin: (playlistId: string) => void;
  pushRecent: (song: Song) => void;
  createPlaylist: (name: string, songs?: PlaylistSong[]) => void;
  addToPlaylist: (playlistId: string, song: PlaylistSong) => void;
  removeFromPlaylist: (playlistId: string, songId: string) => void;
  renamePlaylist: (playlistId: string, name: string) => void;
  setPlaylistSortMode: (playlistId: string, sortMode: PlaylistSortMode) => void;
  deletePlaylist: (playlistId: string) => void;
  clearRecent: () => void;
}

export const LIKED_PLAYLIST_ID = 'pl_liked_songs';

function syncLikedPlaylist(
  playlists: LibraryState['playlists'],
  likes: Song[],
): LibraryState['playlists'] {
  const existing = playlists.find((p) => p.id === LIKED_PLAYLIST_ID);
  const others = playlists.filter((p) => p.id !== LIKED_PLAYLIST_ID);
  if (likes.length === 0) return others;
  const likedPl = {
    ...(existing ?? {}),
    id: LIKED_PLAYLIST_ID,
    name: existing?.name ?? 'Liked Songs',
    songs: likes,
  };
  return existing ? playlists.map((p) => (p.id === LIKED_PLAYLIST_ID ? likedPl : p)) : [likedPl, ...others];
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      likes: [],
      recent: [],
      playlists: [],

      toggleLike: (song) => {
        const likes = get().likes;
        const nextLikes = likes.some((s) => s.id === song.id)
          ? likes.filter((s) => s.id !== song.id)
          : [song, ...likes].slice(0, 500);
        set({
          likes: nextLikes,
          playlists: syncLikedPlaylist(get().playlists, nextLikes),
        });
      },

      pushRecent: (song) => {
        set({ recent: [song, ...get().recent.filter((s) => s.id !== song.id)].slice(0, 50) });
      },

      createPlaylist: (name, songs = []) => {
        set({
          playlists: [
            ...get().playlists,
            { id: `pl_${Date.now()}`, name: name || 'UNTITLED', songs: [...songs] },
          ],
        });
      },

      addToPlaylist: (playlistId, song) =>
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId && !p.songs.some((s) => s.id === song.id)
              ? { ...p, songs: [...p.songs, { ...song, addedAt: song.addedAt ?? Date.now() }] }
              : p,
          ),
        }),

      removeFromPlaylist: (playlistId, songId) => {
        if (playlistId === LIKED_PLAYLIST_ID) {
          const nextLikes = get().likes.filter((s) => s.id !== songId);
          set({
            likes: nextLikes,
            playlists: syncLikedPlaylist(get().playlists, nextLikes),
          });
          return;
        }
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId ? { ...p, songs: p.songs.filter((s) => s.id !== songId) } : p,
          ),
        });
      },

      togglePin: (playlistId) =>
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId ? { ...p, pinned: !p.pinned } : p,
          ),
        }),

      renamePlaylist: (playlistId, name) =>
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId ? { ...p, name: name.trim() || p.name } : p,
          ),
        }),

      setPlaylistSortMode: (playlistId, sortMode) =>
        set({
          playlists: get().playlists.map((p) => (p.id === playlistId ? { ...p, sortMode } : p)),
        }),

      deletePlaylist: (playlistId) =>
        set({ playlists: get().playlists.filter((p) => p.id !== playlistId) }),

      clearRecent: () => set({ recent: [] }),
    }),
    {
      name: 'pb-library',
      storage: createJSONStorage(() => nonBlockingStorage),
      onRehydrateStorage: () => (state) => {
        if (!state || state.likes.length === 0) return;
        setTimeout(() => {
          try {
            const cur = useLibrary.getState();
            useLibrary.setState({ playlists: syncLikedPlaylist(cur.playlists, cur.likes) });
          } catch {
            // ignore rehydration sync errors
          }
        }, 0);
      },
    },
  ),
);
