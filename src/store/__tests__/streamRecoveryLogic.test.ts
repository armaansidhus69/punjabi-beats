import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBackoffDelayMs,
  decideRetry,
  clampResumePosition,
  shouldAutoResume,
  pickValidPosition,
  DEFAULT_BACKOFF,
  SUSTAINED_PLAYBACK_RESET_SEC,
  type BackoffConfig,
  type RecoverySnapshot,
} from '../streamRecoveryLogic.ts';

const snap = (over: Partial<RecoverySnapshot> = {}): RecoverySnapshot => ({
  songId: 'song-1',
  streamUrl: 'https://example.com/a.mp3',
  lastPositionSec: 42,
  shouldBePlaying: true,
  queueSongIds: ['song-1', 'song-2'],
  queueIndex: 0,
  trigger: 'offline',
  ...over,
});

describe('computeBackoffDelayMs', () => {
  it('doubles the delay per attempt up to the cap with no jitter', () => {
    const cfg: BackoffConfig = { baseMs: 1000, maxMs: 30000, jitter: 0 };
    const noJitter = () => 0.5; // maps to exactly the exponential value
    assert.equal(computeBackoffDelayMs(0, cfg, noJitter), 1000);
    assert.equal(computeBackoffDelayMs(1, cfg, noJitter), 2000);
    assert.equal(computeBackoffDelayMs(2, cfg, noJitter), 4000);
    assert.equal(computeBackoffDelayMs(3, cfg, noJitter), 8000);
  });

  it('clamps the exponential term at maxMs on later attempts', () => {
    const cfg: BackoffConfig = { baseMs: 1000, maxMs: 8000, jitter: 0 };
    const noJitter = () => 0.5;
    assert.equal(computeBackoffDelayMs(6, cfg, noJitter), 8000);
    assert.equal(computeBackoffDelayMs(20, cfg, noJitter), 8000);
  });

  it('applies jitter symmetrically around the computed delay', () => {
    const cfg: BackoffConfig = { baseMs: 1000, maxMs: 30000, jitter: 0.25 };
    // rng()=0 -> -25% ; rng()=1 -> +25%
    assert.equal(computeBackoffDelayMs(0, cfg, () => 0), 750);
    assert.equal(computeBackoffDelayMs(0, cfg, () => 1), 1250);
  });

  it('never returns a negative delay and floors negative attempts to 0', () => {
    const cfg: BackoffConfig = { baseMs: 1000, maxMs: 30000, jitter: 0.5 };
    const d = computeBackoffDelayMs(-3, cfg, () => 0);
    assert.ok(d >= 0, `expected non-negative delay, got ${d}`);
    assert.equal(computeBackoffDelayMs(0, cfg, () => 0), computeBackoffDelayMs(-3, cfg, () => 0));
  });

  it('defaults to the shipped backoff config', () => {
    assert.equal(DEFAULT_BACKOFF.baseMs, 1000);
    assert.equal(DEFAULT_BACKOFF.maxMs, 30000);
    assert.equal(DEFAULT_BACKOFF.jitter, 0.25);
  });
});

describe('decideRetry', () => {
  it('waits while still offline, regardless of the probe', () => {
    assert.deepEqual(
      decideRetry({ isOffline: true, probeOk: true }, 0, 6),
      { action: 'wait', reason: 'stillOffline' },
    );
  });

  it('waits when online but the probe failed', () => {
    assert.deepEqual(
      decideRetry({ isOffline: false, probeOk: false }, 0, 6),
      { action: 'wait', reason: 'probeFailed' },
    );
  });

  it('retries when online and the probe succeeds below the attempt cap', () => {
    assert.deepEqual(decideRetry({ isOffline: false, probeOk: true }, 5, 6), { action: 'retry' });
  });

  it('gives up once attempts reach the cap even when connectivity is fine', () => {
    assert.deepEqual(decideRetry({ isOffline: false, probeOk: true }, 6, 6), { action: 'giveUp' });
    assert.deepEqual(decideRetry({ isOffline: false, probeOk: true }, 99, 6), { action: 'giveUp' });
  });

  it('prefers the offline signal over the attempt cap', () => {
    assert.deepEqual(
      decideRetry({ isOffline: true, probeOk: true }, 99, 6),
      { action: 'wait', reason: 'stillOffline' },
    );
  });
});

describe('clampResumePosition', () => {
  it('keeps a saved position that fits inside the new duration', () => {
    assert.equal(clampResumePosition(42, 200), 42);
  });

  it('clamps a saved position that overruns the new duration', () => {
    assert.equal(clampResumePosition(500, 200), 199.5);
  });

  it('returns 0 for a non-positive or non-finite saved position', () => {
    assert.equal(clampResumePosition(-5, 200), 0);
    assert.equal(clampResumePosition(NaN, 200), 0);
    assert.equal(clampResumePosition(Infinity, 200), 0);
  });

  it('returns 0 when the new duration is unknown, so playback starts from the top', () => {
    assert.equal(clampResumePosition(42, 0), 0);
    assert.equal(clampResumePosition(42, -1), 0);
    assert.equal(clampResumePosition(42, NaN), 0);
  });
});

describe('shouldAutoResume', () => {
  it('resumes only when the user intended playback', () => {
    assert.equal(shouldAutoResume(snap({ shouldBePlaying: true })), true);
    assert.equal(shouldAutoResume(snap({ shouldBePlaying: false })), false);
  });

  it('preserves intent across every recovery trigger', () => {
    for (const trigger of ['offline', 'stall', 'mediaError', 'manualRetry'] as const) {
      assert.equal(shouldAutoResume(snap({ trigger, shouldBePlaying: true })), true);
    }
  });
});

describe('pickValidPosition', () => {
  it('accepts a normal advancing position', () => {
    assert.equal(pickValidPosition(10, 15, true), 15);
  });

  it('rejects a position that collapses to near zero while playing mid-track', () => {
    // Was at 60s, a dying element reports 0.5s — a reset artifact, not a seek.
    assert.equal(pickValidPosition(60, 0.5, true), 60);
  });

  it('accepts a collapse while paused, since that is a real restart', () => {
    assert.equal(pickValidPosition(60, 0, false), 0);
  });

  it('keeps the last valid position for non-finite or negative candidates', () => {
    assert.equal(pickValidPosition(30, NaN, true), 30);
    assert.equal(pickValidPosition(30, -1, true), 30);
    assert.equal(pickValidPosition(30, Infinity, true), 30);
  });

  it('treats a small collapse early in a track as a real position, not an artifact', () => {
    // prevValidSec must exceed 5 for the artifact rule to apply.
    assert.equal(pickValidPosition(4, 1, true), 1);
  });
});

describe('SUSTAINED_PLAYBACK_RESET_SEC', () => {
  it('resets the retry ladder after sustained playback', () => {
    assert.equal(SUSTAINED_PLAYBACK_RESET_SEC, 10);
  });
});