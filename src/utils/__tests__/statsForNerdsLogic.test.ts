import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTrackNerdsStats } from '../statsForNerdsLogic.ts';

test('extractTrackNerdsStats extracts real Saavn format, bitrate, source, and duration', () => {
  const stats = extractTrackNerdsStats({
    id: 's1',
    streamUrl: 'https://aac.saavncdn.com/123/track_320.mp4',
    duration: 215,
  });
  assert.equal(stats.source, 'Saavn');
  assert.equal(stats.format, 'MP4');
  assert.equal(stats.bitrate, '320 kbps');
  assert.equal(stats.duration, '3:35 (215s)');
  assert.equal(stats.host, 'aac.saavncdn.com');
});

test('extractTrackNerdsStats extracts YouTube mime format and marks unknown bitrate as Unavailable', () => {
  const stats = extractTrackNerdsStats({
    id: 'yt_abc',
    streamUrl: 'https://rr1---sn.googlevideo.com/videoplayback?mime=audio%2Fwebm&itag=251',
    duration: 180,
  });
  assert.equal(stats.source, 'YouTube');
  assert.equal(stats.format, 'WEBM');
  assert.equal(stats.bitrate, 'Unavailable');
  assert.equal(stats.duration, '3:00 (180s)');
});

test('extractTrackNerdsStats marks missing streamUrl and zero duration as Unavailable', () => {
  const stats = extractTrackNerdsStats({
    id: 'unknown',
    streamUrl: '',
    duration: 0,
  });
  assert.equal(stats.source, 'Unavailable');
  assert.equal(stats.format, 'Unavailable');
  assert.equal(stats.bitrate, 'Unavailable');
  assert.equal(stats.duration, 'Unavailable');
  assert.equal(stats.host, 'Unavailable');
});
