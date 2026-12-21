import test from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../saavn.ts';
import {
  buildSyncSignature,
  LIKED_PLAYLIST_ID,
  mergeLibrarySnapshots,
} from '../../store/librarySyncLogic.ts';

function song(id: string, title = id): Song {
  return {
    id,
    title,
    artist: 'Test Artist',
    album: 'Test Album',
    duration: 180,
    artwork: '',
    streamUrl: `https://example.com/${id}.mp3`,
  };
}

test('mergeLibrarySnapshots preserves offline playlists, merges shared playlists, and rebuilds Liked Songs', () => {
  const local = {
    likes: [song('s1'), song('s2')],
    recent: [song('s2'), song('s3')],
    playlists: [
      { id: 'pl_1', name: 'Gym Mix', songs: [song('s1'), song('s4')], pinned: true },
      { id: 'pl_local', name: 'Offline Only', songs: [song('s5')] },
    ],
  };

  const remote = {
    likes: [song('s2'), song('s6')],
    recent: [song('s3'), song('s7')],
    playlists: [
      { id: LIKED_PLAYLIST_ID, name: 'Liked Songs', songs: [song('s6')] },
      { id: 'pl_1', name: 'Gym Mix', songs: [song('s4'), song('s8')] },
      { id: 'pl_remote', name: 'Cloud Playlist', songs: [song('s9')] },
    ],
  };

  const merged = mergeLibrarySnapshots(local, remote);

  assert.deepEqual(
    merged.likes.map((s) => s.id),
    ['s1', 's2', 's6'],
  );
  assert.deepEqual(
    merged.recent.map((s) => s.id),
    ['s2', 's3', 's7'],
  );

  const likedPl = merged.playlists.find((p) => p.id === LIKED_PLAYLIST_ID);
  assert.ok(likedPl);
  assert.deepEqual(
    likedPl.songs.map((s) => s.id),
    ['s1', 's2', 's6'],
  );

  const gymPl = merged.playlists.find((p) => p.id === 'pl_1');
  assert.ok(gymPl);
  assert.equal(gymPl.pinned, true);
  assert.deepEqual(
    gymPl.songs.map((s) => s.id),
    ['s1', 's4', 's8'],
  );

  assert.ok(merged.playlists.some((p) => p.id === 'pl_local'));
  assert.ok(merged.playlists.some((p) => p.id === 'pl_remote'));
});

test('buildSyncSignature changes when likes, playlists, or names change', () => {
  const base = {
    likes: [song('s1')],
    recent: [song('s2')],
    playlists: [{ id: 'pl_1', name: 'Drive', songs: [song('s1')] }],
  };
  const same = {
    likes: [song('s1')],
    recent: [song('s2')],
    playlists: [{ id: 'pl_1', name: 'Drive', songs: [song('s1')] }],
  };
  const renamed = {
    ...base,
    playlists: [{ id: 'pl_1', name: 'Night Drive', songs: [song('s1')] }],
  };

  assert.equal(buildSyncSignature(base), buildSyncSignature(same));
  assert.notEqual(buildSyncSignature(base), buildSyncSignature(renamed));
});
