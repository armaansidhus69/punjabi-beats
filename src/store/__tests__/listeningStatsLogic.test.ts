import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeListeningStats,
  computeRangeListeningStats,
  computeReplayHubStats,
  computeYearlyReplay,
  formatListeningDuration,
} from '../listeningStatsLogic.ts';
import type { PlayEvent } from '../listeningHistoryLogic.ts';
import type { PlaylistSong } from '../librarySyncLogic.ts';

const DAY_MS = 86_400_000;

function makeSong(id: string, title: string, artist: string, duration: number, addedAt?: number): PlaylistSong {
  return {
    id,
    title,
    artist,
    album: 'Album',
    duration,
    artwork: '',
    streamUrl: '',
    addedAt,
  };
}

test('formatListeningDuration formats minutes and hours cleanly', () => {
  assert.equal(formatListeningDuration(0), '0m');
  assert.equal(formatListeningDuration(900), '15m');
  assert.equal(formatListeningDuration(3600), '1h');
  assert.equal(formatListeningDuration(5400), '1h 30m');
});

test('computeListeningStats computes totals, top artists, top songs, and consecutive day streak', () => {
  const now = new Date(2026, 11, 27, 15, 0, 0).getTime();
  const recent: PlaylistSong[] = [
    makeSong('s1', '295', 'Sidhu Moose Wala', 240, now),
    makeSong('s2', 'Levels', 'Sidhu Moose Wala, Sunny Malton', 210, now - DAY_MS),
    makeSong('s3', 'Softly', 'Karan Aujla', 180, now - 2 * DAY_MS),
    // gap on day -3, so streak stops at 3
    makeSong('s4', 'GOAT', 'Diljit Dosanjh', 200, now - 4 * DAY_MS),
  ];
  const likes = [makeSong('l1', 'So High', 'Sidhu Moose Wala', 220)];

  const stats = computeListeningStats(recent, likes, now);
  assert.equal(stats.totalTracks, 4);
  assert.equal(stats.totalDurationSec, 830);
  assert.equal(stats.streakDays, 3);
  assert.equal(stats.activeDays, 4);
  assert.equal(stats.topArtists[0]?.name, 'Sidhu Moose Wala');
  assert.equal(stats.topArtists[0]?.count, 3);
  assert.deepEqual(
    stats.topSongs.map((s) => s.id),
    ['s1', 's2', 's3'],
  );
});

test('computeRangeListeningStats filters week, month, and all-time from play history and handles empty state', () => {
  const now = new Date(2026, 11, 27, 15, 0, 0).getTime();
  const events: PlayEvent[] = [
    { id: '1', songId: 's1', title: '295', artist: 'Sidhu Moose Wala', songDurationSec: 240, playedSec: 180, playedAt: now - 2 * DAY_MS },
    { id: '2', songId: 's1', title: '295', artist: 'Sidhu Moose Wala', songDurationSec: 240, playedSec: 200, playedAt: now - 15 * DAY_MS },
    { id: '3', songId: 's2', title: 'Softly', artist: 'Karan Aujla', songDurationSec: 180, playedSec: 150, playedAt: now - 45 * DAY_MS },
  ];

  const week = computeRangeListeningStats(events, 'week', now);
  assert.equal(week.totalPlays, 1);
  assert.equal(week.totalListeningSec, 180);
  assert.equal(week.topSongs[0]?.songId, 's1');

  const month = computeRangeListeningStats(events, 'month', now);
  assert.equal(month.totalPlays, 2);
  assert.equal(month.totalListeningSec, 380);

  const all = computeRangeListeningStats(events, 'all', now);
  assert.equal(all.totalPlays, 3);
  assert.equal(all.totalListeningSec, 530);
  assert.equal(all.topArtists[0]?.name, 'Sidhu Moose Wala');

  const empty = computeRangeListeningStats([], 'week', now);
  assert.equal(empty.totalPlays, 0);
  assert.equal(empty.topSongs.length, 0);
  assert.equal(empty.topArtists.length, 0);

  const replay2026 = computeYearlyReplay(events, 2026);
  assert.equal(replay2026.year, 2026);
  assert.equal(replay2026.totalPlays, 3);
  assert.equal(replay2026.topArtists[0]?.name, 'Sidhu Moose Wala');
  assert.equal(replay2026.activeDays, 3);

  const hubLifetime = computeReplayHubStats(events, 'lifetime', now);
  assert.equal(hubLifetime.periodLabel, 'All time');
  assert.equal(hubLifetime.totalPlays, 3);
  assert.equal(hubLifetime.totalMinutes, 9);
  assert.equal(hubLifetime.peakHourLabel, '3 PM');
  assert.equal(hubLifetime.topArtists[0]?.name, 'Sidhu Moose Wala');
});
