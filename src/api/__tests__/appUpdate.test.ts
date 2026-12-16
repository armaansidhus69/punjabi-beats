import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewerVersion, normalizeVersionTag } from '../appUpdate.ts';

test('normalizeVersionTag strips leading v', () => {
  assert.equal(normalizeVersionTag('v1.5.0'), '1.5.0');
  assert.equal(normalizeVersionTag(' V1.5.0 '), '1.5.0');
  assert.equal(normalizeVersionTag('1.0.0'), '1.0.0');
});

test('isNewerVersion detects higher versions', () => {
  assert.equal(isNewerVersion('v1.5.0', '1.0.0'), true);
  assert.equal(isNewerVersion('v1.0.1', '1.0.0'), true);
  assert.equal(isNewerVersion('2.0.0', '1.0.0'), true);
});

test('isNewerVersion ignores equal or older versions', () => {
  assert.equal(isNewerVersion('v1.0.0', '1.0.0'), false);
  assert.equal(isNewerVersion('1.0.0-debug', '1.0.0'), false);
  assert.equal(isNewerVersion('v0.9.9', '1.0.0'), false);
  assert.equal(isNewerVersion('', '1.0.0'), false);
});
