import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceLiveClock,
  extrapolateLivePosition,
  initLiveClock,
  TICK_BACKSTEP_TOLERANCE_SEC,
  type LiveClockInput,
} from '../livePositionLogic.ts';

const base: LiveClockInput = {
  position: 10,
  playing: true,
  buffering: false,
  duration: 200,
  songId: 'song-a',
  seekEpoch: 0,
};

describe('live playback clock', () => {
  it('extrapolates between coarse position ticks while playing', () => {
    const clock = initLiveClock(base, 1000);
    assert.equal(extrapolateLivePosition(clock, 1000), 10);
    assert.ok(Math.abs(extrapolateLivePosition(clock, 1500) - 10.5) < 1e-9);
    assert.ok(Math.abs(extrapolateLivePosition(clock, 2400) - 11.4) < 1e-9);
  });

  it('freezes while paused or buffering and clamps to duration', () => {
    const paused = initLiveClock({ ...base, playing: false }, 1000);
    assert.equal(extrapolateLivePosition(paused, 5000), 10);

    const buffering = initLiveClock({ ...base, buffering: true }, 1000);
    assert.equal(extrapolateLivePosition(buffering, 5000), 10);

    const nearEnd = initLiveClock({ ...base, position: 199.8 }, 1000);
    assert.equal(extrapolateLivePosition(nearEnd, 3000), 200);
  });

  it('ignores small backward status noise instead of stepping the clock backwards', () => {
    const clock = initLiveClock(base, 1000);
    // 600ms later the clock is at 10.6s; a late status tick reports 10.35s (behind by 0.25s)
    const next = advanceLiveClock(clock, { ...base, position: 10.35 }, 1600);
    assert.ok(next.anchorPos > 10.6 - 1e-9, `expected hold at ~10.6, got ${next.anchorPos}`);
    assert.equal(next.anchorAt, 1600);
    // Continues forward from the held position
    assert.ok(Math.abs(extrapolateLivePosition(next, 1900) - (next.anchorPos + 0.3)) < 1e-9);
    // A backward discrepancy beyond the tolerance is a real jump and snaps
    const jumped = advanceLiveClock(clock, { ...base, position: 9.5 }, 1600);
    assert.equal(jumped.anchorPos, 9.5);
    assert.ok(TICK_BACKSTEP_TOLERANCE_SEC > 0 && TICK_BACKSTEP_TOLERANCE_SEC < 0.5);
  });

  it('snaps forward when the audio advances further than extrapolated', () => {
    const clock = initLiveClock(base, 1000);
    // 1s later clock is 11.0s; status reports 11.4s → take the real position
    const next = advanceLiveClock(clock, { ...base, position: 11.4 }, 2000);
    assert.equal(next.anchorPos, 11.4);
    assert.equal(next.anchorAt, 2000);
  });

  it('snaps on explicit seeks, even tiny backward scrubs', () => {
    const clock = initLiveClock(base, 1000);
    // 100ms later, a 1.5s backward scrub: position 8.6 with bumped seekEpoch
    const next = advanceLiveClock(clock, { ...base, position: 8.6, seekEpoch: 1 }, 2100);
    assert.equal(next.anchorPos, 8.6);
    assert.equal(extrapolateLivePosition(next, 2100), 8.6);

    // A seek that lands at the same stored position still snaps through seekEpoch
    const samePos = advanceLiveClock(clock, { ...base, position: 9.99, seekEpoch: 2 }, 1600);
    assert.equal(samePos.anchorPos, 9.99);
  });

  it('snaps on large jumps without an explicit seek epoch (remote seek / replay)', () => {
    const clock = initLiveClock(base, 1000);
    // Repeat-one restart: same song, position jumps back to 0
    const restarted = advanceLiveClock(clock, { ...base, position: 0 }, 1500);
    assert.equal(restarted.anchorPos, 0);
    // Remote forward seek larger than the backstep tolerance
    const forward = advanceLiveClock(clock, { ...base, position: 42 }, 1500);
    assert.equal(forward.anchorPos, 42);
    // And a large backward jump (jump > tolerance)
    const backward = advanceLiveClock(clock, { ...base, position: 3 }, 1500);
    assert.equal(backward.anchorPos, 3);
  });

  it('snaps immediately when the track changes', () => {
    const clock = initLiveClock(base, 1000);
    const next = advanceLiveClock(clock, { ...base, songId: 'song-b', position: 0.2 }, 1200);
    assert.equal(next.anchorPos, 0.2);
    assert.equal(next.songId, 'song-b');
  });

  it('holds the extrapolated stop point on pause, then snaps to the real paused tick', () => {
    const clock = initLiveClock(base, 1000);
    // Paused 500ms later, position field unchanged (stale tick still 10.0)
    const paused = advanceLiveClock(clock, { ...base, playing: false }, 1500);
    assert.ok(Math.abs(paused.anchorPos - 10.5) < 1e-9);
    // Frozen while paused
    assert.equal(extrapolateLivePosition(paused, 9000), paused.anchorPos);
    // A fresh paused tick reports the actual stop point 40ms earlier → snap to it
    const settled = advanceLiveClock(paused, { ...base, playing: false, position: 10.46 }, 1550);
    assert.equal(settled.anchorPos, 10.46);
    assert.equal(extrapolateLivePosition(settled, 9000), 10.46);
    // Repeated polls with the same position keep the clock frozen at the stop point
    const held = advanceLiveClock(settled, { ...base, playing: false, position: 10.46 }, 6000);
    assert.equal(held.anchorPos, 10.46);
  });

  it('resumes from the held stop point without snapping back to the stale position', () => {
    const clock = initLiveClock(base, 1000);
    const paused = advanceLiveClock(clock, { ...base, playing: false }, 1500);
    // Resume: store position is still the stale 10.0 value, only the flag flips
    const resumed = advanceLiveClock(paused, { ...base, playing: true }, 10000);
    assert.ok(Math.abs(resumed.anchorPos - paused.anchorPos) < 1e-9);
    assert.equal(resumed.awaitingReading, true);
    assert.ok(Math.abs(extrapolateLivePosition(resumed, 10300) - (paused.anchorPos + 0.3)) < 1e-9);
    // Next real tick re-anchors to the audio clock (10.85 > extrapolated 10.8)
    const tick = advanceLiveClock(resumed, { ...base, playing: true, position: 10.85 }, 10300);
    assert.equal(tick.anchorPos, 10.85);
    assert.equal(tick.awaitingReading, false);
    assert.ok(Math.abs(extrapolateLivePosition(tick, 10400) - 10.95) < 1e-9);
  });

  it('cancels startup latency on the first real tick after resume', () => {
    const clock = initLiveClock(base, 1000);
    const paused = advanceLiveClock(clock, { ...base, playing: false }, 1500);
    // Resumed at t=10000; clock extrapolates from the held 10.5s stop point
    const resumed = advanceLiveClock(paused, { ...base, playing: true }, 10000);
    // First real poll 500ms later: audio only just started, so it reads 10.68s
    // (0.32s behind the extrapolated 11.0s because play() had startup latency).
    // Without the awaiting flag this 0.32s lag would either snap anyway or, if
    // within tolerance, leave a permanent lead. It must snap to the real value.
    const tick = advanceLiveClock(resumed, { ...base, playing: true, position: 10.68 }, 10500);
    assert.equal(tick.anchorPos, 10.68);
    assert.equal(tick.awaitingReading, false);
    // Subsequent small backward tick noise (80ms) is held again
    const noisy = advanceLiveClock(tick, { ...base, playing: true, position: 11.1 }, 11000);
    assert.ok(Math.abs(noisy.anchorPos - 11.18) < 1e-9);
  });

  it('cancels seek latency on the first real tick after an explicit seek', () => {
    const clock = initLiveClock(base, 1000);
    // Seek to 20s: clock jumps to 20 and awaits the real audio reading
    const seeked = advanceLiveClock(clock, { ...base, position: 20, seekEpoch: 1 }, 1100);
    assert.equal(seeked.anchorPos, 20);
    assert.equal(seeked.awaitingReading, true);
    // 300ms later the audio actually landed 120ms late at 20.18s (extrapolated 20.3s)
    const landed = advanceLiveClock(seeked, { ...base, position: 20.18, seekEpoch: 1 }, 1400);
    assert.equal(landed.anchorPos, 20.18);
    assert.equal(landed.awaitingReading, false);
    // Continuous playback from there stays exact
    assert.ok(Math.abs(extrapolateLivePosition(landed, 1900) - 20.68) < 1e-9);
  });

  it('freezes at the fresh stop reading when buffering starts and resumes cleanly after', () => {
    const clock = initLiveClock(base, 1000);
    // 1s later a fresh status tick reports buffering at 10.8s → freeze exactly there
    const stalled = advanceLiveClock(clock, { ...base, buffering: true, position: 10.8 }, 2000);
    assert.equal(stalled.anchorPos, 10.8);
    // Frozen for as long as buffering lasts
    assert.equal(extrapolateLivePosition(stalled, 8000), 10.8);
    // Buffering ends with a fresh position reading → continues from the audio clock
    const resumed = advanceLiveClock(stalled, { ...base, buffering: false, position: 10.85 }, 8000);
    assert.equal(resumed.anchorPos, 10.85);
    assert.ok(Math.abs(extrapolateLivePosition(resumed, 8400) - 11.25) < 1e-9);
  });

  it('ignores flag-only buffering updates without snapping backwards', () => {
    const clock = initLiveClock(base, 1000);
    // Buffering flag flips on without a new position (still stale 10.0 while clock is at 10.6)
    const held = advanceLiveClock(clock, { ...base, buffering: true }, 1600);
    assert.ok(Math.abs(held.anchorPos - 10.6) < 1e-9);
    assert.equal(extrapolateLivePosition(held, 5000), held.anchorPos);
  });
});
