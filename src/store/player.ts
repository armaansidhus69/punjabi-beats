import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import * as Haptics from 'expo-haptics';
import { AppState, Platform } from 'react-native';
import { audiusFallback, type Song } from '../api/saavn';
import { searchSongsWithFallback } from '../api/engineFallback';
import { innerTubeFallbackStream } from '../api/innertubex';
import { useLibrary } from './library';
import { useUi } from './ui';
import { shuffleUpcoming, unshuffleUpcoming } from './queueOrder';

export type RepeatMode = 'off' | 'all' | 'one';

/**
 * Global playback engine — one AudioPlayer for the whole app (mirrors the
 * Android app's single Media3 ExoPlayer + PlayerViewModel pattern).
 */

interface PlayerState {
  current: Song | null;
  queue: Song[];
  index: number;
  playing: boolean;
  position: number; // seconds
  duration: number;
  buffering: boolean;
  error: string | null;
  expanded: boolean; // full player deck open
  from: string; // "Search" | "Home" | … for the deck caption
  autoplay: boolean; // AutoDJ — endless queue from related artists
  volume: number; // 0..1
  shuffle: boolean; // upcoming songs are shuffled (persisted)
  repeat: RepeatMode; // off → all → one (persisted)
  preShuffle: Song[]; // queue order before shuffle was turned on
  likeVersion: number; // bumped when library likes change so isLiked selectors re-render
  sleepTimerEndAt: number | null; // epoch ms when sleep timer triggers
  sleepTimerEndOfTrack: boolean; // pause when current track finishes
  outputDeviceId: string; // 'default' or Web audiooutput deviceId
  outputDeviceName: string; // displayed output label
}

interface PlayerActions {
  playSong: (song: Song, queue?: Song[], from?: string) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setExpanded: (v: boolean) => void;
  toggleLike: (song: Song) => void;
  isLiked: (id: string) => boolean;
  insertNext: (song: Song) => void;
  appendQueue: (song: Song) => void;
  jumpTo: (index: number) => void;
  /** Reorder the queue only — the playing track keeps playing; index follows it. */
  moveQueue: (from: number, to: number) => void;
  setAutoplay: (v: boolean) => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  onEnded: () => void;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  cancelSleepTimer: () => void;
  setOutputDevice: (id: string, name: string) => Promise<boolean>;
}

let player: AudioPlayer | null = null;
let progressTimer: ReturnType<typeof setInterval> | null = null;
let playbackEpoch = 0;
let sleepTimeout: ReturnType<typeof setTimeout> | null = null;
let sleepFadeInterval: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;

function clearSleepHandles() {
  if (sleepTimeout) {
    clearTimeout(sleepTimeout);
    sleepTimeout = null;
  }
  if (sleepFadeInterval) {
    clearInterval(sleepFadeInterval);
    sleepFadeInterval = null;
  }
}

function triggerSleepFadeOut() {
  clearSleepHandles();
  const st = usePlayer.getState();
  usePlayer.setState({ sleepTimerEndAt: null, sleepTimerEndOfTrack: false });
  if (!player || !st.playing) {
    usePlayer.setState({ playing: false });
    return;
  }
  const restoreVol = Math.max(0, Math.min(1, st.volume));
  const steps = 6;
  let step = 0;
  sleepFadeInterval = setInterval(() => {
    step += 1;
    if (!player) {
      clearSleepHandles();
      usePlayer.setState({ playing: false });
      return;
    }
    const nextVol = Math.max(0, restoreVol * (1 - step / steps));
    player.volume = nextVol;
    if (step >= steps) {
      clearSleepHandles();
      player.pause();
      player.volume = restoreVol;
      usePlayer.setState({ playing: false });
    }
  }, 200);
}

function ensurePlayer(uri: string): AudioPlayer {
  if (!player) {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {});
    player = createAudioPlayer({ uri });
    player.volume = usePlayer.getState().volume;
    player.addListener('playbackStatusUpdate', (s) => {
      const st = usePlayer.getState();
      if (st.current === null) return;
      const statusDuration = Number(s.duration);
      const duration = statusDuration > 0
        ? statusDuration
        : (st.current.duration > 0 ? st.current.duration : st.duration);
      const statusPosition = Number(s.currentTime);
      const position = Number.isFinite(statusPosition) ? statusPosition : st.position;
      usePlayer.setState({
        position,
        duration,
        buffering: Boolean(s.isBuffering),
        playing: typeof s.playing === 'boolean' ? s.playing : st.playing,
        error: typeof s.error === 'string' && s.error ? s.error : null,
      });
      if (st.sleepTimerEndAt !== null && Date.now() >= st.sleepTimerEndAt) {
        triggerSleepFadeOut();
      }
      if (s.didJustFinish) usePlayer.getState().onEnded();
    });
    if (Platform.OS === 'web' && progressTimer === null) {
      progressTimer = setInterval(() => {
        if (!player) return;
        const st = usePlayer.getState();
        if (!st.current) return;
        const pollPosition = Number(player.currentTime);
        const pollDuration = Number(player.duration);
        const duration = pollDuration > 0
          ? pollDuration
          : (st.current.duration > 0 ? st.current.duration : st.duration);
        usePlayer.setState({
          position: Number.isFinite(pollPosition) ? pollPosition : st.position,
          duration,
          playing: typeof (player as AudioPlayer & { paused?: boolean }).paused === 'boolean'
            ? !(player as AudioPlayer & { paused: boolean }).paused
            : st.playing,
        });
      }, 500);
    }
    if (Platform.OS !== 'web' && !appStateSub) {
      appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          const st = usePlayer.getState();
          if (st.sleepTimerEndAt !== null && Date.now() >= st.sleepTimerEndAt) {
            triggerSleepFadeOut();
          }
        }
      });
    }
    return player;
  }
  if (uri) {
    player.replace({ uri });
  }
  return player;
}

function load(song: Song, url: string) {
  if (sleepFadeInterval) {
    clearInterval(sleepFadeInterval);
    sleepFadeInterval = null;
  }
  const p = ensurePlayer(url);
  p.volume = usePlayer.getState().volume;
  if (Platform.OS !== 'web') {
    try {
      p.setActiveForLockScreen?.(true, {
        title: song.title,
        artist: song.artist,
        albumTitle: song.album || undefined,
        artworkUrl: song.artwork || undefined,
      });
    } catch {
      // ignore if lockscreen metadata is unsupported on this runtime
    }
  }
  p.play();
}

async function resolveFallbackStream(song: Song): Promise<string | null> {
  const { innerTubeEnabled, innerTubeUrl } = useUi.getState();
  if (innerTubeEnabled && innerTubeUrl) {
    const ytAlt = await innerTubeFallbackStream(song, innerTubeUrl);
    if (ytAlt) return ytAlt;
  }
  return audiusFallback(song);
}

function loadForCurrentBrowser(song: Song, epoch: number) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    load(song, song.streamUrl);
    return;
  }

  const probe = document.createElement('audio');
  const mp4AacSupported = probe.canPlayType('audio/mp4; codecs="mp4a.40.2"');
  if (mp4AacSupported) {
    load(song, song.streamUrl);
    return;
  }

  resolveFallbackStream(song).then((alt) => {
    if (playbackEpoch !== epoch || usePlayer.getState().current?.id !== song.id) return;
    if (alt) {
      load(song, alt);
    } else {
      usePlayer.setState({ playing: false, buffering: false, error: 'Stream unavailable in this browser.' });
    }
  });
}

function startPlaybackWithFallback(song: Song) {
  const epoch = ++playbackEpoch;
  loadForCurrentBrowser(song, epoch);

  // Sanity-check the stream shortly after start; fall back to Audius / InnerTubeX on failure.
  setTimeout(() => {
    if (playbackEpoch !== epoch) return;
    const st = usePlayer.getState();
    if (st.current?.id === song.id && st.position < 0.3 && st.buffering) {
      resolveFallbackStream(song).then((alt) => {
        if (playbackEpoch === epoch && alt && usePlayer.getState().current?.id === song.id) {
          load(song, alt);
        }
      });
    }
  }, 4000);
}

export const usePlayer = create<PlayerState & PlayerActions>()(persist((set, get) => ({
  current: null,
  queue: [],
  index: -1,
  playing: false,
  position: 0,
  duration: 0,
  buffering: false,
  error: null,
  expanded: false,
  from: 'Home',
  autoplay: true,
  volume: 1,
  shuffle: false,
  repeat: 'off',
  preShuffle: [],
  likeVersion: 0,
  sleepTimerEndAt: null,
  sleepTimerEndOfTrack: false,
  outputDeviceId: 'default',
  outputDeviceName: 'This device',

  playSong: (song, queue, from) => {
    if (useUi.getState().haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    let q = queue && queue.length ? queue : [song];
    const index = Math.max(0, q.findIndex((s) => s.id === song.id));
    let preShuffle: Song[] = [];
    if (get().shuffle) {
      preShuffle = q;
      q = shuffleUpcoming(q, index);
    }
    set({ current: song, queue: q, index, preShuffle, playing: true, position: 0, duration: song.duration, error: null, from: from || 'Punjabi Beats' });
    useLibrary.getState().pushRecent(song);
    startPlaybackWithFallback(song);
  },

  toggle: () => {
    if (!player) return;
    if (sleepFadeInterval) {
      clearInterval(sleepFadeInterval);
      sleepFadeInterval = null;
      player.volume = get().volume;
    }
    if (get().playing) {
      player.pause();
      set({ playing: false });
    } else {
      player.play();
      set({ playing: true, error: null });
    }
  },

  onEnded: () => {
    if (get().sleepTimerEndOfTrack) {
      set({ sleepTimerEndOfTrack: false, playing: false });
      return;
    }
    if (get().repeat === 'one') {
      player?.seekTo(0);
      player?.play();
      set({ position: 0, playing: true });
      return;
    }
    get().next();
  },

  next: () => {
    const { queue, index, autoplay, repeat } = get();
    if (queue.length === 0) return;
    const nextIndex = index + 1;
    if (nextIndex < queue.length) {
      const song = queue[nextIndex];
      set({ current: song, index: nextIndex, playing: true, position: 0, duration: song.duration, error: null });
      useLibrary.getState().pushRecent(song);
      startPlaybackWithFallback(song);
      return;
    }
    if (repeat === 'all') {
      const song = queue[0];
      set({ current: song, index: 0, playing: true, position: 0, duration: song.duration, error: null });
      useLibrary.getState().pushRecent(song);
      startPlaybackWithFallback(song);
      return;
    }
    if (!autoplay) {
      // Repeat off: stop after the last song.
      player?.pause();
      set({ playing: false });
      return;
    }
    // AutoDJ: queue ran dry — extend with tracks related to the last song.
    const seed = queue[queue.length - 1];
    searchSongsWithFallback(seed.artist || seed.title, 10)
      .then((related) => {
        const st = get();
        const fresh = related.filter((r) => !st.queue.some((q) => q.id === r.id)).slice(0, 8);
        if (!fresh.length) {
          // Nothing new — wrap cleanly to the start of the queue without recursing into AutoDJ.
          const fallbackSong = st.queue[0];
          if (!fallbackSong) { set({ playing: false }); return; }
          set({ current: fallbackSong, index: 0, playing: true, position: 0, duration: fallbackSong.duration, error: null });
          useLibrary.getState().pushRecent(fallbackSong);
          startPlaybackWithFallback(fallbackSong);
          return;
        }
        const q2 = [...st.queue, ...fresh];
        const song = q2[st.index + 1];
        set({ queue: q2, current: song, index: st.index + 1, playing: true, position: 0, duration: song.duration, error: null });
        useLibrary.getState().pushRecent(song);
        startPlaybackWithFallback(song);
      })
      .catch(() => {
        const { queue: q } = get();
        const song = q[0];
        if (!song) { set({ playing: false }); return; }
        set({ current: song, index: 0, playing: true, position: 0, duration: song.duration, error: null });
        useLibrary.getState().pushRecent(song);
        startPlaybackWithFallback(song);
      });
  },

  insertNext: (song) => {
    const { queue, index, current } = get();
    if (current?.id === song.id) return;
    const existingIdx = queue.findIndex((q) => q.id === song.id);
    if (existingIdx !== -1) {
      if (existingIdx === index) return;
      const without = queue.filter((q) => q.id !== song.id);
      const adjustedIndex = existingIdx < index ? index - 1 : index;
      const targetPos = Math.min(without.length, adjustedIndex + 1);
      const q2 = [...without.slice(0, targetPos), song, ...without.slice(targetPos)];
      set({ queue: q2, index: adjustedIndex });
      return;
    }
    const targetPos = Math.min(queue.length, Math.max(0, index + 1));
    const q2 = [...queue.slice(0, targetPos), song, ...queue.slice(targetPos)];
    set({ queue: q2 });
  },

  appendQueue: (song) => {
    const { queue } = get();
    if (queue.some((q) => q.id === song.id)) return;
    set({ queue: [...queue, song] });
  },

  jumpTo: (index) => {
    const { queue } = get();
    const song = queue[index];
    if (!song) return;
    set({ current: song, index, playing: true, position: 0, duration: song.duration, error: null });
    useLibrary.getState().pushRecent(song);
    startPlaybackWithFallback(song);
  },

  moveQueue: (from, to) => {
    const { queue, index } = get();
    if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return;
    const q = [...queue];
    const [moved] = q.splice(from, 1);
    q.splice(to, 0, moved);
    let idx = index;
    if (index === from) idx = to;
    else if (from < index && to >= index) idx = index - 1;
    else if (from > index && to <= index) idx = index + 1;
    set({ queue: q, index: idx });
  },

  setAutoplay: (v) => set({ autoplay: v }),

  setVolume: (v) => {
    if (player) player.volume = Math.max(0, Math.min(1, v));
    set({ volume: Math.max(0, Math.min(1, v)) });
  },

  toggleShuffle: () => {
    const { shuffle, queue, index, preShuffle } = get();
    if (!shuffle) {
      set({ shuffle: true, preShuffle: queue, queue: shuffleUpcoming(queue, index) });
    } else {
      set({ shuffle: false, preShuffle: [], queue: unshuffleUpcoming(queue, index, preShuffle) });
    }
  },

  cycleRepeat: () => {
    const next = { off: 'all', all: 'one', one: 'off' } as const;
    set({ repeat: next[get().repeat] });
  },

  prev: () => {
    const { queue, index, position } = get();
    if (position > 5) {
      get().seek(0);
      return;
    }
    if (queue.length === 0) return;
    const prevIndex = (index - 1 + queue.length) % queue.length;
    const song = queue[prevIndex];
    set({ current: song, index: prevIndex, playing: true, position: 0, duration: song.duration, error: null });
    useLibrary.getState().pushRecent(song);
    startPlaybackWithFallback(song);
  },

  seek: (seconds) => {
    if (!player) return;
    player.seekTo(seconds);
    set({ position: seconds });
  },

  setExpanded: (v) => set({ expanded: v }),

  toggleLike: (song) => {
    // wired to library store via subscription in library.ts
    useLibrary.getState().toggleLike(song);
  },

  isLiked: (id) => useLibrary.getState().likes.some((s) => s.id === id),

  setSleepTimerMinutes: (minutes) => {
    clearSleepHandles();
    const delayMs = Math.max(200, Math.round(minutes * 60 * 1000));
    const endAt = Date.now() + delayMs;
    set({ sleepTimerEndAt: endAt, sleepTimerEndOfTrack: false });
    sleepTimeout = setTimeout(() => {
      triggerSleepFadeOut();
    }, delayMs);
  },

  setSleepTimerEndOfTrack: () => {
    clearSleepHandles();
    set({ sleepTimerEndAt: null, sleepTimerEndOfTrack: true });
  },

  cancelSleepTimer: () => {
    clearSleepHandles();
    if (player) player.volume = get().volume;
    set({ sleepTimerEndAt: null, sleepTimerEndOfTrack: false });
  },

  setOutputDevice: async (id, name) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const audios = Array.from(document.querySelectorAll('audio'));
      for (const el of audios) {
        const mediaEl = el as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
        if (typeof mediaEl.setSinkId === 'function') {
          try {
            await mediaEl.setSinkId(id);
          } catch {
            return false;
          }
        }
      }
    }
    set({ outputDeviceId: id, outputDeviceName: name || 'This device' });
    return true;
  },
}), {
  name: 'pb-player',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ shuffle: s.shuffle, repeat: s.repeat, autoplay: s.autoplay, volume: s.volume }),
}));

useLibrary.subscribe((st, prev) => {
  if (st.likes !== prev.likes) {
    usePlayer.setState((p) => ({ likeVersion: p.likeVersion + 1 }));
  }
});
