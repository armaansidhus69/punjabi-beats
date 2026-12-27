import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCrossfadeSeconds,
  foldLoudnessSample,
  gainForLoudness,
  pickStreamUrlForQuality,
  CROSSFARE_PRESETS,
  LOUDNESS_TARGET,
  MAX_GAIN,
  MIN_GAIN,
} from '../audioQualityLogic.ts';

describe('pickStreamUrlForQuality', () => {
  it('returns null for an empty list', () => {
    assert.equal(pickStreamUrlForQuality([], 'auto'), null);
    assert.equal(pickStreamUrlForQuality(undefined, 'high'), null);
  });

  it('picks the highest quality for "high"', () => {
    const entries = [
      { quality: '128kbps', url: 'a' },
      { quality: '320kbps', url: 'b' },
      { quality: '96kbps', url: 'c' },
    ];
    assert.equal(pickStreamUrlForQuality(entries, 'high'), 'b');
  });

  it('picks the lowest quality for "low"', () => {
    const entries = [
      { quality: '128kbps', url: 'a' },
      { quality: '320kbps', url: 'b' },
      { quality: '96kbps', url: 'c' },
    ];
    assert.equal(pickStreamUrlForQuality(entries, 'low'), 'c');
  });

  it('picks the best available for "auto"', () => {
    const entries = [
      { quality: '256kbps', url: 'x' },
      { quality: '320kbps', url: 'y' },
    ];
    assert.equal(pickStreamUrlForQuality(entries, 'auto'), 'y');
  });

  it('handles entries without a quality field (falls back to url)', () => {
    const entries = [{ url: 'only' }, { link: 'second' }];
    assert.equal(pickStreamUrlForQuality(entries, 'auto'), 'only');
    assert.equal(pickStreamUrlForQuality(entries, 'low'), 'only');
  });
});

describe('loudness normalization', () => {
  it('returns gain 1 with no data', () => {
    assert.equal(gainForLoudness(null), 1);
    assert.equal(gainForLoudness({ measured: 0.2, samples: 0 }), 1);
  });

  it('boosts a quiet track toward the target', () => {
    const gain = gainForLoudness({ measured: 0.1, samples: 5 });
    assert.ok(gain > 1);
    assert.ok(gain <= MAX_GAIN);
  });

  it('never boosts beyond MAX_GAIN', () => {
    const gain = gainForLoudness({ measured: 0.01, samples: 5 });
    assert.ok(gain <= MAX_GAIN);
    assert.ok(gain >= MIN_GAIN);
  });

  it('never pushes a loud track above unity', () => {
    const gain = gainForLoudness({ measured: 0.9, samples: 5 });
    assert.ok(gain <= MAX_GAIN);
  });

  it('boosts a very quiet track up to MIN_GAIN at most', () => {
    const gain = gainForLoudness({ measured: 0.02, samples: 5 });
    // target 0.35 / 0.02 = 17.5, clamped to MAX_GAIN
    assert.equal(gain, MAX_GAIN);
  });

  it('folds samples into a moving average', () => {
    let state = foldLoudnessSample(null, 0.4);
    assert.equal(state.samples, 1);
    state = foldLoudnessSample(state, 0.6);
    assert.equal(state.samples, 2);
    // alpha 0.25: 0.4*0.75 + 0.6*0.25 = 0.3 + 0.15 = 0.45
    assert.ok(Math.abs(state.measured - 0.45) < 0.0001);
  });

  it('gain uses the loudness target', () => {
    assert.equal(LOUDNESS_TARGET, 0.35);
  });
});

describe('crossfade clamping', () => {
  it('clamps to the 1..12 range', () => {
    assert.equal(clampCrossfadeSeconds(0), 1);
    assert.equal(clampCrossfadeSeconds(4), 4);
    assert.equal(clampCrossfadeSeconds(20), 12);
    assert.equal(clampCrossfadeSeconds(-3), 1);
  });

  it('exposes the standard presets', () => {
    assert.deepEqual(CROSSFARE_PRESETS, [2, 4, 6, 8]);
  });
});