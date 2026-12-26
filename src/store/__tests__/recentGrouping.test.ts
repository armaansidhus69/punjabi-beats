import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PlaylistSong } from '../librarySyncLogic.ts';
import { groupRecentByDay } from '../recentGrouping.ts';

function makeRecent(id: string, addedAt?: number): PlaylistSong {
  return {
    id,
    title: `Song ${id}`,
    artist: 'Artist',
    album: '',
    duration: 180,
    artwork: '',
    streamUrl: `https://example.com/${id}.mp3`,
    addedAt,
  };
}

describe('groupRecentByDay', () => {
  it('sorts last_played vs first_played and groups into Today, Yesterday, and earlier dates', () => {
    const now = new Date(2026, 11, 26, 18, 0, 0).getTime(); // 26 Dec 2026
    const todaySong = makeRecent('t1', new Date(2026, 11, 26, 14, 0, 0).getTime());
    const yestSong = makeRecent('y1', new Date(2026, 11, 25, 20, 0, 0).getTime());
    const oldSong = makeRecent('o1', new Date(2026, 11, 20, 10, 0, 0).getTime());
    const legacySong = makeRecent('l1');

    const lastPlayed = groupRecentByDay([oldSong, todaySong, legacySong, yestSong], 'last_played', now);
    assert.deepEqual(
      lastPlayed.map((g) => [g.label, g.songs.map((s) => s.id)]),
      [
        ['Today', ['t1']],
        ['Yesterday', ['y1']],
        ['20 Dec 2026', ['o1']],
        ['Earlier', ['l1']],
      ],
    );

    const firstPlayed = groupRecentByDay([oldSong, todaySong, yestSong], 'first_played', now);
    assert.deepEqual(
      firstPlayed.map((g) => [g.label, g.songs.map((s) => s.id)]),
      [
        ['20 Dec 2026', ['o1']],
        ['Yesterday', ['y1']],
        ['Today', ['t1']],
      ],
    );
  });
});
