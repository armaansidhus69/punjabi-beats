import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advancePlayTracker,
  INITIAL_PLAY_TRACKER,
  PLAY_THRESHOLD_SECONDS,
} from '../listeningHistoryLogic.ts';

const SAMPLE_SONG = {
  id: 's_295',
  title: '295',
  artist: 'Sidhu Moose Wala',
  duration: 240,
};

test('advancePlayTracker does not record plays under 30 seconds or from seeking', () => {
  let tracker = INITIAL_PLAY_TRACKER;

  // Initial tick starts tracking
  let res = advancePlayTracker(tracker, SAMPLE_SONG, 0, true, 1000);
  assert.equal(res.action, 'none');
  tracker = res.nextTracker;

  // Seek jump from 0 -> 120s should be ignored (not 30s of actual listening)
  res = advancePlayTracker(tracker, SAMPLE_SONG, 120, true, 2000);
  assert.equal(res.action, 'none');
  assert.equal(res.nextTracker.accumulatedSec, 0);
  tracker = res.nextTracker;

  // 20 seconds of real playback (in 4s ticks) still under 30s
  for (let i = 1; i <= 5; i++) {
    res = advancePlayTracker(tracker, SAMPLE_SONG, 120 + i * 4, true, 2000 + i * 4000);
    assert.equal(res.action, 'none');
    tracker = res.nextTracker;
  }
  assert.equal(tracker.accumulatedSec, 20);
});

test('advancePlayTracker records once at 30s and updates playedSec thereafter', () => {
  let tracker = INITIAL_PLAY_TRACKER;
  tracker = advancePlayTracker(tracker, SAMPLE_SONG, 0, true, 1000).nextTracker;

  let recordedId = '';
  for (let sec = 4; sec <= PLAY_THRESHOLD_SECONDS + 2; sec += 4) {
    const res = advancePlayTracker(tracker, SAMPLE_SONG, sec, true, 1000 + sec * 1000);
    tracker = res.nextTracker;
    if (res.action === 'record') {
      recordedId = res.event.id;
      assert.equal(res.event.songId, 's_295');
      assert.equal(res.event.title, '295');
      assert.equal(res.event.artist, 'Sidhu Moose Wala');
      assert.ok(res.event.playedSec >= 30);
    }
  }
  assert.ok(recordedId.length > 0);

  // Continuing playback past +5s updates the same event instead of duplicating
  let updated = false;
  for (let sec = 36; sec <= 44; sec += 4) {
    const res = advancePlayTracker(tracker, SAMPLE_SONG, sec, true, 1000 + sec * 1000);
    tracker = res.nextTracker;
    if (res.action === 'update') {
      updated = true;
      assert.equal(res.id, recordedId);
      assert.ok(res.playedSec >= 36);
    }
    assert.notEqual(res.action, 'record');
  }
  assert.equal(updated, true);
});

test('advancePlayTracker commits exactly at the 30s boundary', () => {
  let tracker = INITIAL_PLAY_TRACKER;
  tracker = advancePlayTracker(tracker, SAMPLE_SONG, 0, true, 1000).nextTracker;

  let recordedSec = 0;
  // 2s playback ticks: the tick that reaches exactly 30s must commit.
  for (let sec = 2; sec <= 30; sec += 2) {
    const res = advancePlayTracker(tracker, SAMPLE_SONG, sec, true, 1000 + sec * 1000);
    tracker = res.nextTracker;
    if (res.action === 'record') {
      recordedSec = res.event.playedSec;
      assert.ok(res.event.playedSec >= 30);
    } else {
      assert.ok(sec < 30, `no play should be recorded before 30s (got action at ${sec}s)`);
    }
  }
  assert.equal(recordedSec, 30);
});

test('advancePlayTracker ignores scrubbing while paused and resumes cleanly', () => {
  let tracker = INITIAL_PLAY_TRACKER;
  tracker = advancePlayTracker(tracker, SAMPLE_SONG, 0, true, 1000).nextTracker;

  // 8s of real playback
  for (let sec = 4; sec <= 8; sec += 4) {
    tracker = advancePlayTracker(tracker, SAMPLE_SONG, sec, true, 1000 + sec * 1000).nextTracker;
  }
  assert.equal(tracker.accumulatedSec, 8);

  // Pause, then seek forward while paused: paused time never counts.
  tracker = advancePlayTracker(tracker, SAMPLE_SONG, 100, false, 9000).nextTracker;
  assert.equal(tracker.accumulatedSec, 8);
  tracker = advancePlayTracker(tracker, SAMPLE_SONG, 104, false, 10000).nextTracker;
  assert.equal(tracker.accumulatedSec, 8);

  // Resume from the scrubbed position: only new playing time accumulates.
  const res = advancePlayTracker(tracker, SAMPLE_SONG, 108, true, 11000);
  tracker = res.nextTracker;
  assert.equal(res.action, 'none');
  assert.equal(tracker.accumulatedSec, 12);
});

test('advancePlayTracker backward seek never reduces listened seconds or double-records', () => {
  let tracker = INITIAL_PLAY_TRACKER;
  tracker = advancePlayTracker(tracker, SAMPLE_SONG, 0, true, 1000).nextTracker;

  // Commit a play by 32s of playback.
  for (let sec = 4; sec <= 32; sec += 4) {
    tracker = advancePlayTracker(tracker, SAMPLE_SONG, sec, true, 1000 + sec * 1000).nextTracker;
  }
  assert.ok(tracker.committedId);
  const accumulatedAtCommit = tracker.accumulatedSec;

  // Seek back from 32s to 20s mid-playback: nothing is lost or re-counted.
  let res = advancePlayTracker(tracker, SAMPLE_SONG, 20, true, 40000);
  tracker = res.nextTracker;
  assert.equal(res.action, 'none');
  assert.equal(tracker.accumulatedSec, accumulatedAtCommit);

  // Continue playing from 20s: new seconds add on top; no duplicate record.
  res = advancePlayTracker(tracker, SAMPLE_SONG, 24, true, 44000);
  tracker = res.nextTracker;
  assert.notEqual(res.action, 'record');
  assert.equal(tracker.accumulatedSec, accumulatedAtCommit + 4);
});
