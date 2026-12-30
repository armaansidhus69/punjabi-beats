import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { nonBlockingStorage } from './asyncPersistStorage';
import type { Song } from '../api/saavn';
import type { PlaylistSortMode } from './playlistSort';
import {
  LIKED_PLAYLIST_ID,
  syncLikedPlaylist,
  type LibraryPlaylist,
  type PlaylistSong,
} from './librarySyncLogic';

export type { LibraryPlaylist, PlaylistSong, PlaylistSortMode };
export { LIKED_PLAYLIST_ID, syncLikedPlaylist };

interface LibraryState {
  likes: Song[];
  recent: PlaylistSong[];
  recentSort: 'last_played' | 'first_played';
  playlists: LibraryPlaylist[];
  toggleLike: (song: Song) => void;
  togglePin: (playlistId: string) => void;
  pushRecent: (song: Song) => void;
  setRecentSort: (sort: 'last_played' | 'first_played') => void;
  createPlaylist: (name: string, songs?: PlaylistSong[], source?: 'user' | 'spotify' | 'device') => void;
  addToPlaylist: (playlistId: string, song: PlaylistSong) => void;
  removeFromPlaylist: (playlistId: string, songId: string) => void;
  renamePlaylist: (playlistId: string, name: string) => void;
  setPlaylistSortMode: (playlistId: string, sortMode: PlaylistSortMode) => void;
  setPlaylistCover: (playlistId: string, coverUri: string | null) => void;
  deletePlaylist: (playlistId: string) => void;
  clearRecent: () => void;
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      likes: [],
      recent: [],
      recentSort: 'last_played',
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
        const stamped: PlaylistSong = { ...song, addedAt: Date.now() };
        set({ recent: [stamped, ...get().recent.filter((s) => s.id !== song.id)].slice(0, 100) });
      },

      setRecentSort: (recentSort) => set({ recentSort }),

      createPlaylist: (name, songs = [], source = 'user') => {
        set({
          playlists: [
            ...get().playlists,
            { id: `pl_${Date.now()}`, name: name || 'UNTITLED', songs: [...songs], source },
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

      setPlaylistCover: (playlistId, coverUri) =>
        set({
          playlists: get().playlists.map((p) => {
            if (p.id !== playlistId) return p;
            if (!coverUri) {
              const { customCoverUri: _, ...rest } = p;
              return rest;
            }
            return { ...p, customCoverUri: coverUri };
          }),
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
