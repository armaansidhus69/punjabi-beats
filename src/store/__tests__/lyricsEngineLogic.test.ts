import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackFingerprint,
  findActiveLyricIndex,
  isDurationWithinTolerance,
  parseLrcWithOffset,
} from '../lyricsEngineLogic.ts';

test('parseLrcWithOffset parses mm:ss.xx, mm:ss.xxx, multi-timestamps, and [offset:ms]', () => {
  const lrc = `
[offset:500]
[00:10.00]Line one
[00:20.250][00:40.00]Chorus line
[00:30.50]Line three
`;
  const parsed = parseLrcWithOffset(lrc);
  assert.equal(parsed.offsetMs, 500);
  assert.equal(parsed.lines.length, 4);
  assert.deepEqual(
    parsed.lines.map((l) => l.timeMs),
    [10000, 20250, 30500, 40000],
  );
  assert.equal(parsed.lines[1].text, 'Chorus line');
  assert.equal(parsed.lines[3].text, 'Chorus line');
});

test('findActiveLyricIndex performs binary search with offset correction', () => {
  const { lines } = parseLrcWithOffset('[00:05.00]A\n[00:10.00]B\n[00:20.00]C');
  assert.equal(findActiveLyricIndex(lines, 3000, 0), -1);
  assert.equal(findActiveLyricIndex(lines, 5000, 0), 0);
  assert.equal(findActiveLyricIndex(lines, 15000, 0), 1);
  assert.equal(findActiveLyricIndex(lines, 19500, 600), 2);
});

test('buildTrackFingerprint normalizes title/artist and checks duration tolerance', () => {
  const fp1 = buildTrackFingerprint({ id: '1', title: '295 (Official Video)', artist: 'Sidhu Moose Wala', durationSec: 270 });
  const fp2 = buildTrackFingerprint({ id: '2', title: '295', artist: 'Sidhu Moose Wala', durationSec: 270 });
  assert.equal(fp1, fp2);
  assert.equal(isDurationWithinTolerance(272, 270, 3), true);
  assert.equal(isDurationWithinTolerance(280, 270, 3), false);
});
