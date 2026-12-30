import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanTrackTitle, pickStrictSongMatch } from '../strictTrackMatch.ts';

test('cleanTrackTitle strips brackets, pipe suffixes, and trailing artist', () => {
  assert.equal(
    cleanTrackTitle('DEMISE - OtaaL | NO REMORSE (Official Audio)'),
    'DEMISE',
  );
  assert.equal(
    cleanTrackTitle('Bandook (Official Video) | RG CASH'),
    'Bandook',
  );
});

test('pickStrictSongMatch rejects wrong artist with same title word', () => {
  const target = {
    title: 'DEMISE - OtaaL | NO REMORSE (Official Audio)',
    artist: 'OtaaL',
    duration: 196,
  };
  const candidates = [
    {
      id: 'wrong',
      title: 'DEMISE',
      artist: 'Someone Else',
      duration: 195,
      streamUrl: 'https://aac.saavncdn.com/wrong.mp4',
    },
    {
      id: 'right',
      title: 'DEMISE',
      artist: 'OtaaL',
      duration: 196,
      streamUrl: 'https://aac.saavncdn.com/right.mp4',
    },
  ];
  assert.equal(pickStrictSongMatch(target, candidates)?.id, 'right');
});

test('pickStrictSongMatch returns null when no candidate matches artist/duration', () => {
  const target = {
    title: 'Bandook - OtaaL | RG CASH (Official Video)',
    artist: 'OtaaL',
    duration: 185,
  };
  const candidates = [
    {
      id: 'wrong1',
      title: 'Bandook',
      artist: 'Other Singer',
      duration: 185,
      streamUrl: 'https://aac.saavncdn.com/1.mp4',
    },
    {
      id: 'wrong2',
      title: 'Bandook Remix',
      artist: 'OtaaL',
      duration: 280,
      streamUrl: 'https://aac.saavncdn.com/2.mp4',
    },
  ];
  assert.equal(pickStrictSongMatch(target, candidates), null);
});

test('pickStrictSongMatch ignores broken proxy streamUrl', () => {
  const target = { title: 'DEMISE', artist: 'OtaaL', duration: 196 };
  const candidates = [
    {
      id: 'proxy',
      title: 'DEMISE',
      artist: 'OtaaL',
      duration: 196,
      streamUrl: 'https://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/yt-music/stream?v=123',
    },
    {
      id: 'direct',
      title: 'DEMISE',
      artist: 'OtaaL',
      duration: 196,
      streamUrl: 'https://aac.saavncdn.com/demise.mp4',
    },
  ];
  assert.equal(pickStrictSongMatch(target, candidates)?.id, 'direct');
});
