import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { create } from 'zustand';
import type { Song } from '../api/saavn';
import { useUi } from './ui';

export interface DownloadJob {
  playlistId: string;
  playlistName: string;
  total: number;
  done: number;
  failed: number;
  currentTitle: string | null;
}

interface DownloadsState {
  job: DownloadJob | null;
  lastResult: string | null;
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
      .slice(0, 80) || 'playlist'
  );
}

export const useDownloads = create<DownloadsState>((set, get) => ({
  job: null,
  lastResult: null,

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
}));
