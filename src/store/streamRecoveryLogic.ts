/**
 * Pure decision logic for the StreamRecoveryController (network-reconnection
 * recovery). Kept free of React Native / expo-audio imports so every branch
 * below is unit-testable with plain objects. The imperative controller in
 * streamRecovery.ts wires these decisions to the real player.
 */

/** A snapshot of everything needed to rebuild + resume a stream. */
export interface RecoverySnapshot {
  songId: string;
  streamUrl: string;
  /** Last valid currentTime in seconds (never a zeroed/reset value). */
  lastPositionSec: number;
  /** True when the user intends playback; false when they paused. */
  shouldBePlaying: boolean;
  /** Queue context: upcoming song ids so the queue survives the reload. */
  queueSongIds: string[];
  /** Queue context: the index of the recovered song. */
  queueIndex: number;
  /** Where the recovery was triggered from (for logging/UI copy). */
  trigger: RecoveryTrigger;
}

export type RecoveryTrigger =
  | 'offline' // connectivity loss (online/offline event or probe)
  | 'stall' // playback stalled/buffering timeout
  | 'mediaError' // player error event
  | 'manualRetry';

export interface BackoffConfig {
  /** First retry delay in ms. */
  baseMs: number;
  /** Upper bound on the delay between retries. */
  maxMs: number;
  /** Fraction of the computed delay used as ± jitter (0..0.5). */
  jitter: number;
}

export const DEFAULT_BACKOFF: BackoffConfig = {
  baseMs: 1000,
  maxMs: 30000,
  jitter: 0.25,
};

/**
 * Jittered exponential backoff: delay for attempt n (0-based) is
 * base * 2^n capped at maxMs, then ±jitter. Attempt 5+ stays at the cap.
 */
export function computeBackoffDelayMs(attempt: number, config: BackoffConfig = DEFAULT_BACKOFF, rng: () => number = Math.random): number {
  const n = Math.max(0, Math.floor(attempt));
  const exponential = Math.min(config.baseMs * 2 ** n, config.maxMs);
  const jitterSpan = exponential * config.jitter;
  const delay = exponential + (rng() * 2 - 1) * jitterSpan;
  return Math.max(0, Math.round(delay));
}

/** A connectivity/health report used to decide whether to retry. */
export interface ConnectivityReport {
  isOffline: boolean;
  /** Probe succeeded (stream fetch or connectivity probe). */
  probeOk: boolean;
}

export type RetryDecision =
  | { action: 'retry' }
  | { action: 'wait'; reason: 'stillOffline' | 'probeFailed' }
  | { action: 'giveUp' };

/**
 * Decide whether a recovery attempt should fire now. Only fires when we
 * believe connectivity is back (online flag cleared AND a probe succeeded).
 */
export function decideRetry(report: ConnectivityReport, attempt: number, maxAttempts: number): RetryDecision {
  if (report.isOffline) return { action: 'wait', reason: 'stillOffline' };
  if (!report.probeOk) return { action: 'wait', reason: 'probeFailed' };
  if (attempt >= maxAttempts) return { action: 'giveUp' };
  return { action: 'retry' };
}

/**
 * Resume position after a stream rebuild: clamp the saved position to the
 * (possibly different) reported duration. Handles the "saved position is
 * beyond the new duration" and "zeroed timestamps" cases.
 */
export function clampResumePosition(savedSec: number, durationSec: number): number {
  if (!Number.isFinite(savedSec) || savedSec < 0) return 0;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  return Math.min(savedSec, durationSec - 0.5);
}

/**
 * Whether a user-initiated pause should survive a reconnection: the user
 * paused while offline, so when connectivity returns we restore the stream
 * but keep playback paused (no auto-resume against their intent).
 */
export function shouldAutoResume(snapshot: RecoverySnapshot): boolean {
  return snapshot.shouldBePlaying;
}

/**
 * A "sustained playback" threshold: after this many seconds of continuous
 * playback, the retry counter resets so the next network drop starts from
 * attempt 0 (a fresh backoff ladder, not a stale one).
 */
export const SUSTAINED_PLAYBACK_RESET_SEC = 10;

/**
 * Given the last known position and a new status position, return the last
 * VALID position — rejects zeroed/reset timestamps from a dying audio element
 * (position collapses to 0 while the song was actually mid-playback).
 */
export function pickValidPosition(prevValidSec: number, candidateSec: number, playing: boolean): number {
  if (!Number.isFinite(candidateSec) || candidateSec < 0) return prevValidSec;
  // While playing, a candidate that collapses to ~0 after we were mid-track
  // is a reset artifact, not a real seek-back.
  if (playing && prevValidSec > 5 && candidateSec < prevValidSec / 4) {
    return prevValidSec;
  }
  return candidateSec;
}