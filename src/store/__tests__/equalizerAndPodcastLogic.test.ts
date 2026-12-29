import test from 'node:test';
import assert from 'node:assert/strict';
import { clampEqDb, getPresetBands } from '../equalizerLogic.ts';
import { episodeToSong, parsePodcastRss } from '../../api/podcasts.ts';

test('equalizerLogic clamps dB values and resolves preset bands', () => {
  assert.equal(clampEqDb(20), 12);
  assert.equal(clampEqDb(-25), -12);
  assert.equal(clampEqDb(4.6), 5);
  assert.equal(clampEqDb(Number.NaN), 0);

  assert.deepEqual(getPresetBands('punjabi_bass'), { bass: 8, mid: 2, treble: 3 });
  assert.deepEqual(getPresetBands('flat'), { bass: 0, mid: 0, treble: 0 });
});

test('parsePodcastRss extracts show metadata, episodes, and converts to playable Song', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
    <channel>
      <title>Punjabi Music Talks</title>
      <itunes:author>Host Name</itunes:author>
      <description><![CDATA[Weekly stories &amp; beats]]></description>
      <itunes:image href="https://example.com/show.jpg" />
      <item>
        <title>Ep 1: Sidhu Legacy</title>
        <description>Deep dive into rhythms</description>
        <pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate>
        <itunes:duration>15:30</itunes:duration>
        <guid>ep-1</guid>
        <enclosure url="https://example.com/ep1.mp3" type="audio/mpeg" />
      </item>
    </channel>
  </rss>`;

  const show = parsePodcastRss(xml, 'https://example.com/feed.xml');
  assert.equal(show.title, 'Punjabi Music Talks');
  assert.equal(show.author, 'Host Name');
  assert.equal(show.artwork, 'https://example.com/show.jpg');
  assert.equal(show.episodes.length, 1);
  assert.equal(show.episodes[0].durationSec, 930);
  assert.equal(show.episodes[0].audioUrl, 'https://example.com/ep1.mp3');

  const song = episodeToSong(show.episodes[0], show);
  assert.equal(song.id, 'pod:ep-1');
  assert.equal(song.streamUrl, 'https://example.com/ep1.mp3');
  assert.equal(song.album, 'Punjabi Music Talks');
  assert.equal(song.duration, 930);
});
