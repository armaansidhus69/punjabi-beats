import { useCallback, useSyncExternalStore } from 'react';
import { activeLineIndex, type Line } from '../api/lrc';
import { usePlayer } from './player';
import {
  advanceLiveClock,
  extrapolateLivePosition,
  initLiveClock,
  LIVE_TICK_MS,
  type LiveClockInput,
  type LiveClockState,
} from './livePositionLogic';

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

function readInput(): LiveClockInput {
  const s = usePlayer.getState();
  return {
    position: s.position,
    playing: s.playing,
    buffering: s.buffering,
    duration: s.duration,
    songId: s.current?.id ?? null,
    seekEpoch: s.seekEpoch ?? 0,
  };
}

let clock: LiveClockState = initLiveClock(readInput(), nowMs());
let lastInput: LiveClockInput = readInput();
let snapshot = clock.anchorPos;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function emitIfChanged() {
  const next = extrapolateLivePosition(clock, nowMs());
  if (Math.abs(next - snapshot) < 0.004) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

function handleStoreChange() {
  const input = readInput();
  if (
    input.position === lastInput.position &&
    input.playing === lastInput.playing &&
    input.buffering === lastInput.buffering &&
    input.duration === lastInput.duration &&
    input.songId === lastInput.songId &&
    input.seekEpoch === lastInput.seekEpoch
  ) {
    return;
  }
  lastInput = input;
  clock = advanceLiveClock(clock, input, nowMs());
  emitIfChanged();
}

// Stay attached to the player store for the app's lifetime so the clock is
// always anchored to the latest real position, even while no screen shows
// lyrics. The 40 ms sampler only runs while something is subscribed.
usePlayer.subscribe(handleStoreChange);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    snapshot = extrapolateLivePosition(clock, nowMs());
    timer = setInterval(emitIfChanged, LIVE_TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Latest live playback position in seconds (cheap to read outside React). */
export function getLivePosition(): number {
  return snapshot;
}

/**
 * Smooth playback position in seconds: anchored to every real player update
 * and extrapolated between them while playing. This keeps lyric lines (and
 * anything else time-based) locked to the audio clock instead of lagging
 * behind the next status tick. Snaps immediately on seeks and track changes.
 *
 * @param stepSec Optional quantization step (e.g. 0.25 → re-render at most 4×/s).
 */
export function useLivePosition(stepSec = 0): number {
  const getSnapshot = useCallback(() => {
    const pos = getLivePosition();
    return stepSec > 0 ? Math.floor(pos / stepSec) * stepSec : pos;
  }, [stepSec]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Index of the active timed lyric line, evaluated against the live clock.
 * Subscribers only re-render when the line actually changes, so line switches
 * happen exactly on their LRC/JSON timestamps rather than on the next player
 * status poll.
 */
export function useActiveLineIndex(lines: Line[], offsetMs = 0): number {
  const getSnapshot = useCallback(
    () => activeLineIndex(lines, getLivePosition(), offsetMs),
    [lines, offsetMs],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
