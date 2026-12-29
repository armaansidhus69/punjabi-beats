/**
 * Pure math behind the live playback clock used to keep lyrics (and other
 * time-based UI) in sync between coarse player position updates.
 * Kept free of React / store imports so it can be unit tested with node:test.
 */

export interface LiveClockInput {
  /** Coarse position (seconds) reported by the player store. */
  position: number;
  playing: boolean;
  buffering: boolean;
  duration: number;
  songId: string | null;
  /** Incremented by the player store on every explicit seek (even sub-second ones). */
  seekEpoch: number;
}

export interface LiveClockState extends LiveClockInput {
  /** Position (seconds) the clock is anchored to at `anchorAt`. */
  anchorPos: number;
  /** Monotonic timestamp (ms) at which `anchorPos` was valid. */
  anchorAt: number;
  /**
   * True after a seek/track start/resume until the next real position reading
   * arrives. That first reading is authoritative even if it lands a little
   * behind the extrapolated clock (audio startup/seek latency), so the clock
   * never carries a permanent lead.
   */
  awaitingReading: boolean;
}

/** How often subscribed UI components are sampled (ms). */
export const LIVE_TICK_MS = 40;
/**
 * Status-tick noise tolerance while playing: a fresh reading this far behind
 * the extrapolated clock is treated as tick latency, so the clock holds steady
 * instead of visibly stepping backwards. Anything larger is a real jump
 * (remote seek, repeat-one restart, track end) and snaps.
 */
export const TICK_BACKSTEP_TOLERANCE_SEC = 0.25;

export function initLiveClock(input: LiveClockInput, nowMs: number): LiveClockState {
  const pos = Number.isFinite(input.position) && input.position >= 0 ? input.position : 0;
  return { ...input, anchorPos: pos, anchorAt: nowMs, awaitingReading: false };
}

/** Position the clock should display at `nowMs`. */
export function extrapolateLivePosition(state: LiveClockState, nowMs: number): number {
  let pos = state.anchorPos;
  if (state.playing && !state.buffering) {
    const elapsed = Math.max(0, (nowMs - state.anchorAt) / 1000);
    pos += elapsed;
  }
  if (state.duration > 0) pos = Math.min(pos, state.duration);
  return Math.max(0, pos);
}

/**
 * Re-anchor the live clock when the player store reports new state.
 *
 * - Track changes and explicit seeks snap immediately to the reported position
 *   and mark the clock as awaiting a real audio reading.
 * - Updates that only flip a flag (pause / resume / buffering) without a new
 *   position reading keep the extrapolated clock where it was, so resuming
 *   never snaps back to a stale tick and pausing freezes at the real stop point.
 * - A fresh position reading while paused or buffering snaps to the audio
 *   position so the highlight freezes exactly where playback stopped.
 * - While playing, the first fresh reading after a seek/start/resume is
 *   authoritative (snaps even slightly backwards to cancel startup latency);
 *   after that, small backward discrepancies are treated as status-tick
 *   latency and the clock holds steady, while larger jumps snap.
 */
export function advanceLiveClock(prev: LiveClockState, input: LiveClockInput, nowMs: number): LiveClockState {
  const expected = extrapolateLivePosition(prev, nowMs);
  const raw = Number.isFinite(input.position) && input.position >= 0 ? input.position : expected;
  const sameSong = prev.songId === input.songId;
  const explicitSeek = input.seekEpoch !== prev.seekEpoch;
  const freshReading = !sameSong || explicitSeek || input.position !== prev.position;
  const playingNow = input.playing && !input.buffering;
  const wasPlaying = prev.playing && !prev.buffering;

  let base: number;
  let awaitingReading: boolean;
  if (!sameSong || explicitSeek) {
    base = raw;
    awaitingReading = playingNow;
  } else if (!freshReading) {
    base = expected;
    awaitingReading = prev.awaitingReading || (playingNow && !wasPlaying);
  } else if (playingNow) {
    if (prev.awaitingReading) {
      base = raw;
      awaitingReading = false;
    } else {
      base = raw < expected && expected - raw <= TICK_BACKSTEP_TOLERANCE_SEC ? expected : raw;
      awaitingReading = false;
    }
  } else {
    base = raw;
    awaitingReading = false;
  }

  return {
    ...input,
    duration: input.duration > 0 ? input.duration : prev.duration,
    anchorPos: base,
    anchorAt: nowMs,
    awaitingReading,
  };
}
