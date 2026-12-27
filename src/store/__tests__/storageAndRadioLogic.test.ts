import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBytes, isLowDiskSpace } from '../storageManagerLogic.ts';
import { buildRadioQueries, dedupeRadioTracks, inferRadioMood } from '../radioMixLogic.ts';

test('formatBytes formats bytes, KB, MB, and GB cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatBytes(1.5 * 1024 * 1024 * 1024), '1.5 GB');
});

test('isLowDiskSpace detects free space below threshold and ignores null/negative', () => {
  assert.equal(isLowDiskSpace(null), false);
  assert.equal(isLowDiskSpace(undefined), false);
  assert.equal(isLowDiskSpace(200 * 1024 * 1024), true);
  assert.equal(isLowDiskSpace(900 * 1024 * 1024), false);
});

test('inferRadioMood and buildRadioQueries respect seed artist, mood, and active Music Language', () => {
  assert.equal(inferRadioMood({ title: 'Bewafa Yaad' }), 'sad');
  assert.equal(inferRadioMood({ title: 'Bhangra Beat' }), 'party');

  const punjabiQueries = buildRadioQueries(
    { title: '295', artist: 'Sidhu Moose Wala, Steel Banglez' },
    'punjabi',
    0,
  );
  assert.equal(punjabiQueries[0], 'Sidhu Moose Wala');
  assert.equal(punjabiQueries[1], 'Punjabi hits');

  const hindiQueries = buildRadioQueries(
    { title: 'Dil Diyan Gallan', artist: 'Atif Aslam' },
    'hindi',
    0,
  );
  assert.equal(hindiQueries[0], 'Atif Aslam');
  assert.equal(hindiQueries[1], 'Hindi romantic');
});

test('dedupeRadioTracks excludes recent/queue IDs and normalizes duplicate title/artist variants', () => {
  const candidates = [
    { id: '1', title: '295', artist: 'Sidhu Moose Wala' },
    { id: '2', title: '295 (Official Video)', artist: 'Sidhu Moose Wala, XYZ' },
    { id: '3', title: 'So High', artist: 'Sidhu Moose Wala' },
    { id: '4', title: 'Levels', artist: 'Sidhu Moose Wala' },
  ];
  const deduped = dedupeRadioTracks(candidates, ['4'], 10);
  assert.deepEqual(
    deduped.map((s) => s.id),
    ['1', '3'],
  );
});
