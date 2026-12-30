import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pickBestYtMatch,
  rankYtCandidates,
  scoreSpotifyYtCandidate,
  type YtMatchCandidate,
} from '../spotifyMatch.ts';

test('prefers exact ISRC match over higher-looking title hits', async () => {
  const spotify = {
    name: 'DEMISE',
    artists: [{ name: 'OtaaL' }],
    duration_ms: 196_000,
    external_ids: { isrc: 'IN-A12-26-00001' },
  };
  const candidates: YtMatchCandidate[] = [
    { videoId: 'wrong1', title: 'DEMISE - OtaaL (Official Audio)', channel: 'OtaaL - Topic', durationSec: 196 },
    { videoId: 'isrc_ok', title: 'Demise', channel: 'Label Channel', durationSec: 196, isrc: 'INA122600001' },
  ];
  const res = await pickBestYtMatch(spotify, async () => candidates);
  assert.equal(res?.videoId, 'isrc_ok');
  assert.equal(res?.score, 1000);
});

test('ranks Topic / Official Audio with matching duration above remix/live/short', () => {
  const spotify = {
    name: 'Bandook',
    artists: [{ name: 'OtaaL' }],
    duration_ms: 180_000,
  };
  const candidates: YtMatchCandidate[] = [
    { videoId: 'short1', title: 'Bandook - OtaaL', channel: 'OtaaL', durationSec: 40 },
    { videoId: 'remix1', title: 'Bandook (Remix) - OtaaL', channel: 'DJ X', durationSec: 180 },
    { videoId: 'topic1', title: 'Bandook', channel: 'OtaaL - Topic', durationSec: 181 },
    { videoId: 'mix1', title: 'Bandook Full Mix Playlist', channel: 'Punjabi Mix', durationSec: 1200 },
  ];
  const ranked = rankYtCandidates(spotify, candidates);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].candidate.videoId, 'topic1');
  assert.equal(ranked[1].candidate.videoId, 'remix1');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('rejects low-confidence matches by returning null', async () => {
  const spotify = {
    name: 'DEMISE',
    artists: [{ name: 'OtaaL' }],
    duration_ms: 196_000,
  };
  const res = await pickBestYtMatch(spotify, async () => [
    { videoId: 'bad1', title: 'Completely Different Song (Live)', channel: 'Random', durationSec: 260 },
  ]);
  assert.equal(res, null);
});

test('probes top candidates in order and skips failed stream URLs', async () => {
  const spotify = {
    name: 'DEMISE',
    artists: [{ name: 'OtaaL' }],
    duration_ms: 196_000,
  };
  const candidates: YtMatchCandidate[] = [
    { videoId: 'best_but_blocked', title: 'DEMISE - OtaaL (Official Audio)', channel: 'OtaaL - Topic', durationSec: 196 },
    { videoId: 'second_ok', title: 'DEMISE - OtaaL', channel: 'OtaaL', durationSec: 197 },
  ];
  const tried: string[] = [];
  const res = await pickBestYtMatch(spotify, async () => candidates, {
    resolveStream: async (id) => {
      tried.push(id);
      return id === 'second_ok' ? 'https://googlevideo.com/ok' : null;
    },
  });
  assert.deepEqual(tried, ['best_but_blocked', 'second_ok']);
  assert.equal(res?.videoId, 'second_ok');
  assert.equal(res?.streamUrl, 'https://googlevideo.com/ok');
});

test('scores duration tiers ±2s, ±5s, ±10s, >30s accurately', () => {
  const spotify = { name: 'Song', artists: [{ name: 'Artist' }], duration_ms: 200_000 };
  const s2 = scoreSpotifyYtCandidate(spotify, { videoId: 'a', title: 'Song', channel: 'Artist', durationSec: 201 }).score;
  const s5 = scoreSpotifyYtCandidate(spotify, { videoId: 'b', title: 'Song', channel: 'Artist', durationSec: 204 }).score;
  const s10 = scoreSpotifyYtCandidate(spotify, { videoId: 'c', title: 'Song', channel: 'Artist', durationSec: 209 }).score;
  const s40 = scoreSpotifyYtCandidate(spotify, { videoId: 'd', title: 'Song', channel: 'Artist', durationSec: 240 }).score;
  assert.equal(s2 - s5, 20);
  assert.equal(s5 - s10, 15);
  assert.equal(s10 - s40, 35);
});
