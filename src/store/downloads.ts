import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { audiusFallback, type Song } from '../api/saavn';
import { innerTubeFallbackStream } from '../api/innertubex';
import { nonBlockingStorage } from './asyncPersistStorage';
import { useUi } from './ui';

export interface DownloadJob {
  playlistId: string;
  playlistName: string;
  total: number;
  done: number;
  failed: number;
  currentTitle: string | null;
}

export interface DownloadedSong {
  song: Song;
  localUri: string;
  downloadedAt: number;
}

interface DownloadsState {
  job: DownloadJob | null;
  lastResult: string | null;
  songs: Record<string, DownloadedSong>;
  downloadingIds: Record<string, boolean>;
  downloadSong: (song: Song) => Promise<boolean>;
  removeDownload: (songId: string) => Promise<void>;
  clearAllDownloads: () => Promise<void>;
  getLocalUri: (songId: string) => string | null;
  startPlaylistDownload: (playlistId: string, playlistName: string, songs: Song[]) => Promise<void>;
  cancelDownload: () => void;
  clearResult: () => void;
}

let runId = 0;

function sanitizeName(name: string): string {
  return (
    name
      .replace(/[^A-Za-z0-9 _.-]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'song'
  );
}

async function resolveFallbackDownloadUrl(song: Song): Promise<string | null> {
  try {
    const { innerTubeEnabled, innerTubeUrl } = useUi.getState();
    if (innerTubeEnabled && innerTubeUrl) {
      const ytUrl = await innerTubeFallbackStream(song, innerTubeUrl);
      if (ytUrl) return ytUrl;
    }
    return await audiusFallback(song);
  } catch {
    return null;
  }
}

async function downloadWithFallback(song: Song, localUri: string): Promise<void> {
  if (song.streamUrl) {
    try {
      await FileSystem.downloadAsync(song.streamUrl, localUri);
      return;
    } catch {
      // fall through to backup stream
    }
  }
  const altUrl = await resolveFallbackDownloadUrl(song);
  if (!altUrl) {
    throw new Error('No stream URL available');
  }
  await FileSystem.downloadAsync(altUrl, localUri);
}

export const useDownloads = create<DownloadsState>()(
  persist(
    (set, get) => ({
      job: null,
      lastResult: null,
      songs: {},
      downloadingIds: {},

      getLocalUri: (songId) => get().songs[songId]?.localUri ?? null,

      downloadSong: async (song) => {
        if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
          useUi.getState().showToast('Offline downloads only work in the app');
          return false;
        }
        if (get().downloadingIds[song.id]) {
          useUi.getState().showToast('Already downloading this song');
          return false;
        }

        const dir = `${FileSystem.documentDirectory}Downloads/songs/`;
        try {
          await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        } catch {
          // directory may already exist
        }

        const fileName = `${sanitizeName(song.id)}_${sanitizeName(song.title)}.mp3`;
        const localUri = dir + fileName;

        set((st) => ({ downloadingIds: { ...st.downloadingIds, [song.id]: true } }));
        try {
          const existing = await FileSystem.getInfoAsync(localUri);
          if (!existing.exists) {
            await downloadWithFallback(song, localUri);
          }
          set((st) => {
            const nextDownloading = { ...st.downloadingIds };
            delete nextDownloading[song.id];
            return {
              downloadingIds: nextDownloading,
              songs: {
                ...st.songs,
                [song.id]: { song, localUri, downloadedAt: Date.now() },
              },
            };
          });
          useUi.getState().showToast(`Downloaded "${song.title}" for offline play`);
          return true;
        } catch {
          set((st) => {
            const nextDownloading = { ...st.downloadingIds };
            delete nextDownloading[song.id];
            return { downloadingIds: nextDownloading };
          });
          useUi.getState().showToast('Download failed');
          return false;
        }
      },

      removeDownload: async (songId) => {
        const entry = get().songs[songId];
        if (!entry) return;
        try {
          await FileSystem.deleteAsync(entry.localUri, { idempotent: true });
        } catch {
          // ignore missing file cleanup errors
        }
        set((st) => {
          const next = { ...st.songs };
          delete next[songId];
          return { songs: next };
        });
        useUi.getState().showToast('Removed from downloads');
      },

      clearAllDownloads: async () => {
        const entries = Object.values(get().songs);
        for (const entry of entries) {
          try {
            await FileSystem.deleteAsync(entry.localUri, { idempotent: true });
          } catch {
            // ignore missing file cleanup errors
          }
        }
        set({ songs: {} });
        useUi.getState().showToast('Cleared all offline downloads');
      },

      startPlaylistDownload: async (playlistId, playlistName, songs) => {
        if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
          useUi.getState().showToast('Downloads only work in the Android app');
          return;
        }
        if (get().job) {
          useUi.getState().showToast('A download is already running');
          return;
        }
        if (songs.length === 0) {
          useUi.getState().showToast('This playlist has no songs');
          return;
        }

        const dir = `${FileSystem.documentDirectory}Downloads/${sanitizeName(playlistName)}/`;
        try {
          await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        } catch {
          // directory may already exist
        }

        const id = ++runId;
        set({
          job: {
            playlistId,
            playlistName,
            total: songs.length,
            done: 0,
            failed: 0,
            currentTitle: songs[0]?.title ?? null,
          },
          lastResult: null,
        });
        useUi.getState().showToast(`Downloading ${songs.length} ${songs.length === 1 ? 'song' : 'songs'}…`);

        let done = 0;
        let failed = 0;
        for (let i = 0; i < songs.length; i++) {
          if (id !== runId) return;
          const song = songs[i];
          set({
            job: { playlistId, playlistName, total: songs.length, done, failed, currentTitle: song.title },
          });

          const fileName = `${String(i + 1).padStart(2, '0')} - ${sanitizeName(`${song.title} - ${song.artist}`)}.mp3`;
          const localUri = dir + fileName;
          try {
            const existing = await FileSystem.getInfoAsync(localUri);
            if (!existing.exists) {
              if (!song.streamUrl) throw new Error('no stream url');
              await FileSystem.downloadAsync(song.streamUrl, localUri);
            }
            done += 1;
            set((st) => ({
              songs: {
                ...st.songs,
                [song.id]: { song, localUri, downloadedAt: Date.now() },
              },
            }));
          } catch {
            failed += 1;
          }

          if (id !== runId) return;
          set({
            job: {
              playlistId,
              playlistName,
              total: songs.length,
              done,
              failed,
              currentTitle: i + 1 < songs.length ? songs[i + 1].title : null,
            },
          });
        }

        if (id !== runId) return;
        set({
          job: null,
          lastResult:
            failed === 0
              ? `Downloaded ${done} ${done === 1 ? 'song' : 'songs'} to the Music folder`
              : `Downloaded ${done} songs · ${failed} failed`,
        });
        useUi
          .getState()
          .showToast(
            failed === 0
              ? `Downloaded ${done} ${done === 1 ? 'song' : 'songs'} to the Music folder`
              : `Downloaded ${done} songs · ${failed} failed`,
          );
      },

      cancelDownload: () => {
        runId += 1;
        set({ job: null });
      },

      clearResult: () => set({ lastResult: null }),
    }),
    {
      name: 'pb-downloads-v1',
      storage: createJSONStorage(() => nonBlockingStorage),
      partialize: (st) => ({ songs: st.songs }),
    },
  ),
);
