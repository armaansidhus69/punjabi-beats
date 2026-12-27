import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlayNextOffline,
  decideTrackFailureAction,
  MAX_CONSECUTIVE_AUTO_SKIPS,
  MAX_OFFLINE_SONGS,
  MAX_RETRIES_PER_TRACK,
} from '../offlinePlaybackLogic.ts';

describe('offlinePlaybackLogic', () => {
  it('pauses immediately with No internet connection when offline and track is not downloaded', () => {
    const action = decideTrackFailureAction({
      isOffline: true,
      isLocalDownloaded: false,
      retryCount: 0,
      consecutiveAutoSkips: 0,
      autoplay: true,
      queueLength: 10,
    });
    assert.deepEqual(action, { kind: 'pause', errorMessage: 'No internet connection' });
  });

  it('allows at most 1 retry and 2 consecutive auto-skips before pausing', () => {
    assert.equal(MAX_RETRIES_PER_TRACK, 1);
    assert.equal(MAX_CONSECUTIVE_AUTO_SKIPS, 2);

    const retry = decideTrackFailureAction({
      isOffline: false,
      isLocalDownloaded: false,
      retryCount: 0,
      consecutiveAutoSkips: 0,
      autoplay: true,
      queueLength: 5,
    });
    assert.equal(retry.kind, 'retry');

    const skip1 = decideTrackFailureAction({
      isOffline: false,
      isLocalDownloaded: false,
      retryCount: 1,
      consecutiveAutoSkips: 0,
      autoplay: true,
      queueLength: 5,
    });
    assert.equal(skip1.kind, 'auto_skip');

    const skip2 = decideTrackFailureAction({
      isOffline: false,
      isLocalDownloaded: false,
      retryCount: 1,
      consecutiveAutoSkips: 1,
      autoplay: true,
      queueLength: 5,
    });
    assert.equal(skip2.kind, 'auto_skip');

    const stopAfter2 = decideTrackFailureAction({
      isOffline: false,
      isLocalDownloaded: false,
      retryCount: 1,
      consecutiveAutoSkips: 2,
      autoplay: true,
      queueLength: 5,
    });
    assert.equal(stopAfter2.kind, 'pause');
  });

  it('allows 2 songs total when offline (current + 1 next), then stops unless downloaded', () => {
    assert.equal(MAX_OFFLINE_SONGS, 2);
    // Current song = 1st; advancing to 2nd song (offlineSongsPlayed = 1) is allowed
    assert.equal(canPlayNextOffline({ isOffline: true, isNextDownloaded: false, offlineSongsPlayed: 1 }), true);
    // Advancing to 3rd song (offlineSongsPlayed = 2) is blocked
    assert.equal(canPlayNextOffline({ isOffline: true, isNextDownloaded: false, offlineSongsPlayed: 2 }), false);
    // Rapid 20-tap stress check stays blocked after 2 songs
    for (let tap = 2; tap < 22; tap++) {
      assert.equal(canPlayNextOffline({ isOffline: true, isNextDownloaded: false, offlineSongsPlayed: tap }), false);
    }
    // Downloaded tracks always play offline
    assert.equal(canPlayNextOffline({ isOffline: true, isNextDownloaded: true, offlineSongsPlayed: 10 }), true);
  });
});
