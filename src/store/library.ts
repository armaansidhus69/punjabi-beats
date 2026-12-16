import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Song } from '../api/saavn';
import type { PlaylistSortMode } from './playlistSort';

export type PlaylistSong = Song & { addedAt?: number };
export type { PlaylistSortMode };

interface LibraryState {
  likes: Song[];
  recent: Song[];
  playlists: { id: string; name: string; songs: PlaylistSong[]; sortMode?: PlaylistSortMode }[];
  toggleLike: (song: Song) => void;
  pushRecent: (song: Song) => void;
  createPlaylist: (name: string, songs?: PlaylistSong[]) => void;
  addToPlaylist: (playlistId: string, song: PlaylistSong) => void;
  removeFromPlaylist: (playlistId: string, songId: string) => void;
  renamePlaylist: (playlistId: string, name: string) => void;
  setPlaylistSortMode: (playlistId: string, sortMode: PlaylistSortMode) => void;
  deletePlaylist: (playlistId: string) => void;
  clearRecent: () => void;
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      likes: [],
      recent: [],
      playlists: [],

      toggleLike: (song) => {
        const likes = get().likes;
        set({
          likes: likes.some((s) => s.id === song.id)
            ? likes.filter((s) => s.id !== song.id)
            : [song, ...likes].slice(0, 500),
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

      removeFromPlaylist: (playlistId, songId) =>
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId ? { ...p, songs: p.songs.filter((s) => s.id !== songId) } : p,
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
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
