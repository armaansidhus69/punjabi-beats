import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getEntranceConfig, getHeartAnimationConfig } from '../motionConfig.ts';

describe('getHeartAnimationConfig', () => {
  it('returns short pop and ring burst when liking with motion enabled', () => {
    const cfg = getHeartAnimationConfig(true, false);
    assert.ok(cfg.peakScale > 1.15 && cfg.peakScale <= 1.35);
    assert.ok(cfg.durationMs > 0 && cfg.durationMs <= 220);
    assert.equal(cfg.showBurst, true);
  });

  it('returns subtle dip without burst when unliking with motion enabled', () => {
    const cfg = getHeartAnimationConfig(false, false);
    assert.ok(cfg.peakScale < 1 && cfg.peakScale >= 0.85);
    assert.ok(cfg.durationMs > 0 && cfg.durationMs <= 160);
    assert.equal(cfg.showBurst, false);
  });

  it('disables scale and burst when reduced motion is enabled', () => {
    for (const liked of [true, false]) {
      const cfg = getHeartAnimationConfig(liked, true);
      assert.equal(cfg.peakScale, 1);
      assert.equal(cfg.durationMs, 0);
      assert.equal(cfg.showBurst, false);
    }
  });
});

describe('getEntranceConfig', () => {
  it('returns short duration when motion enabled and zero duration when reduced', () => {
    const normal = getEntranceConfig(false);
    assert.ok(normal.durationMs > 0 && normal.durationMs <= 200);
    assert.ok(normal.translateY > 0);

    const reduced = getEntranceConfig(true);
    assert.equal(reduced.durationMs, 0);
    assert.equal(reduced.translateY, 0);
  });
});
