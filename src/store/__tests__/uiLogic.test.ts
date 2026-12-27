import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeThemeMode,
  resolveBlurIntensity,
  resolveEffectiveReducedMotion,
} from '../uiLogic.ts';

test('normalizeThemeMode maps legacy default and unknown values to system', () => {
  assert.equal(normalizeThemeMode('light'), 'light');
  assert.equal(normalizeThemeMode('dark'), 'dark');
  assert.equal(normalizeThemeMode('system'), 'system');
  assert.equal(normalizeThemeMode('default'), 'system');
  assert.equal(normalizeThemeMode(undefined), 'system');
});

test('resolveEffectiveReducedMotion combines OS preference and in-app toggle', () => {
  assert.equal(resolveEffectiveReducedMotion(false, false), false);
  assert.equal(resolveEffectiveReducedMotion(true, false), true);
  assert.equal(resolveEffectiveReducedMotion(false, true), true);
  assert.equal(resolveEffectiveReducedMotion(true, true), true);
});

test('resolveBlurIntensity zeroes intensity when reduceBlur is enabled', () => {
  assert.equal(resolveBlurIntensity(40, false), 40);
  assert.equal(resolveBlurIntensity(40, true), 0);
});
