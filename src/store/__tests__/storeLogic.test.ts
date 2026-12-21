import test from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../../api/saavn.ts';
import { withJamAuthToken } from '../../api/jamClient.ts';
import { shuffleUpcoming, unshuffleUpcoming } from '../queueOrder.ts';
import { sortPlaylistSongs } from '../playlistSort.ts';
import { addSearchHistoryItem, removeSearchHistoryItem } from '../searchHistoryLogic.ts';

function makeSong(id: string, title = id, artist = 'Artist'): Song {
  return {
    id,
    title,
    artist,
    album: 'Album',
    duration: 200,
    artwork: '',
    streamUrl: `https://example.com/${id}.mp3`,
  };
}

test('shuffleUpcoming keeps played and current tracks fixed and unshuffleUpcoming restores order', () => {
  const orig = [makeSong('1'), makeSong('2'), makeSong('3'), makeSong('4'), makeSong('5')];
  const shuffled = shuffleUpcoming(orig, 1);
  assert.deepEqual(
    shuffled.slice(0, 2).map((s) => s.id),
    ['1', '2'],
  );
  assert.equal(shuffled.length, orig.length);

  const restored = unshuffleUpcoming(shuffled, 1, orig);
  assert.deepEqual(
    restored.map((s) => s.id),
    ['1', '2', '3', '4', '5'],
  );
});

test('sortPlaylistSongs handles date_added, alpha_asc, alpha_desc, and default', () => {
  const songs = [
    { ...makeSong('a', 'Zebra', 'B'), addedAt: 100 },
    { ...makeSong('b', 'Alpha', 'A'), addedAt: 300 },
    { ...makeSong('c', 'Mango', 'C'), addedAt: 200 },
  ];

  assert.deepEqual(
    sortPlaylistSongs(songs, 'date_added').map((s) => s.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    sortPlaylistSongs(songs, 'alpha_asc').map((s) => s.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    sortPlaylistSongs(songs, 'alpha_desc').map((s) => s.id),
    ['a', 'c', 'b'],
  );
  assert.deepEqual(
    sortPlaylistSongs(songs, 'default').map((s) => s.id),
    ['a', 'b', 'c'],
  );
});

test('searchHistoryLogic dedupes case-insensitively, respects limit, and removes cleanly', () => {
  let list = addSearchHistoryItem([], '  Sidhu Moose Wala  ', 10, 2);
  list = addSearchHistoryItem(list, 'Diljit', 20, 2);
  list = addSearchHistoryItem(list, 'sidhu moose wala', 30, 2);

  assert.equal(list.length, 2);
  assert.equal(list[0].query, 'sidhu moose wala');
  assert.equal(list[1].query, 'Diljit');

  const afterRemove = removeSearchHistoryItem(list, 'DILJIT');
  assert.deepEqual(
    afterRemove.map((x) => x.query),
    ['sidhu moose wala'],
  );
});

test('withJamAuthToken appends token only to supabase.co URLs', () => {
  const supa = withJamAuthToken('wss://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/jam', 'jwt123');
  assert.equal(supa, 'wss://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/jam?token=jwt123');

  const custom = withJamAuthToken('wss://jam.example.com/ws', 'jwt123');
  assert.equal(custom, 'wss://jam.example.com/ws');
});
