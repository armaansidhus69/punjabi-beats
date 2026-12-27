import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyMixes } from '../dailyMixLogic.ts';
import type { Song } from '../../api/saavn.ts';
import type { PlayEvent } from '../listeningHistoryLogic.ts';

function song(id: string, title: string, artist: string): Song {
  return { id, title, artist, album: 'Album', duration: 200, artwork: '', streamUrl: '' };
}

test('buildDailyMixes builds 3 mixes from liked + most played songs with clear explanations', () => {
  const likes = [
    song('s1', '295', 'Sidhu Moose Wala'),
    song('s2', 'Lover', 'Diljit Dosanjh'),
  ];
  const history: PlayEvent[] = [
    { id: 'p1', songId: 's3', title: 'Softly', artist: 'Karan Aujla', songDurationSec: 180, playedSec: 170, playedAt: 1000 },
    { id: 'p2', songId: 's3', title: 'Softly', artist: 'Karan Aujla', songDurationSec: 180, playedSec: 180, playedAt: 2000 },
  ];
  const recent = [song('s4', 'Excuses', 'AP Dhillon')];

  const mixes = buildDailyMixes(likes, history, recent);
  assert.equal(mixes.length, 3);
  assert.ok(mixes.every((m) => m.explanation.length > 15));
  assert.equal(mixes[0].seedSongs[0]?.id, 's3');
  assert.ok(mixes[1].explanation.includes('Built around'));
});

test('buildDailyMixes falls back cleanly to catalogue tracks when user has no history or likes', () => {
  const fallback = [
    song('c1', 'Track 1', 'Artist A'),
    song('c2', 'Track 2', 'Artist B'),
    song('c3', 'Track 3', 'Artist C'),
  ];
  const mixes = buildDailyMixes([], [], [], fallback);
  assert.equal(mixes.length, 3);
  assert.ok(mixes[0].seedSongs.length > 0);
  assert.ok(mixes[0].explanation.includes('catalogue'));
});
