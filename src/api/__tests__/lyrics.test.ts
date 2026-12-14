import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../saavn.ts';
import {
  cleanTrackTitle,
  fetchLyricsFromLrclib,
  type LyricsStorage,
} from '../lyrics.ts';

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 'song-1',
    title: 'Tauba Tauba (From "Bad Newz")',
    artist: 'Karan Aujla, IKKY',
    album: 'Bad Newz',
    duration: 207,
    artwork: '',
    streamUrl: 'https://example.test/1.mp3',
    ...overrides,
  };
}

function makeMemoryStorage(): LyricsStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, val) {
      map.set(key, val);
    },
  };
}

describe('cleanTrackTitle', () => {
  it('removes From "...", feat., Official Video, and trailing separators', () => {
    assert.equal(cleanTrackTitle('Tauba Tauba (From "Bad Newz")'), 'Tauba Tauba');
    assert.equal(cleanTrackTitle('Soch (feat. Karan Aujla)'), 'Soch');
    assert.equal(cleanTrackTitle('Lover [ft. Someone] (Official Video)'), 'Lover');
    assert.equal(cleanTrackTitle('295 - Single'), '295');
  });
});

describe('fetchLyricsFromLrclib', () => {
  it('passes title, artist, and duration to /api/get and caches found lyrics', async () => {
    const urls: string[] = [];
    const storage = makeMemoryStorage();
    const song = makeSong({ id: 'cache-test-1', title: 'Lover', artist: 'Diljit Dosanjh', duration: 190 });

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      return new Response(JSON.stringify({ syncedLyrics: '[00:10.00] Lover line', plainLyrics: 'Lover line' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const first = await fetchLyricsFromLrclib(song, { fetchImpl: fakeFetch, storage });
    assert.equal(first.synced, '[00:10.00] Lover line');
    assert.equal(urls.length, 1);
    assert.match(urls[0], /track_name=Lover/);
    assert.match(urls[0], /artist_name=Diljit%20Dosanjh/);
    assert.match(urls[0], /duration=190/);

    // Second call must hit cache without calling fetchImpl again
    const second = await fetchLyricsFromLrclib(song, { fetchImpl: fakeFetch, storage });
    assert.equal(second.synced, '[00:10.00] Lover line');
    assert.equal(urls.length, 1);
  });

  it('falls back to cleaned title + primary artist and /api/search with duration check', async () => {
    const urls: string[] = [];
    const storage = makeMemoryStorage();
    const song = makeSong({
      id: 'fallback-1',
      title: 'Brown Munde (feat. Gurinder Gill) (From "Single")',
      artist: 'AP Dhillon, Gminxr',
      duration: 254,
    });

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/api/get')) {
        return new Response('Not found', { status: 404 });
      }
      if (url.includes('/api/search?track_name=Brown%20Munde')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              trackName: 'Brown Munde',
              artistName: 'AP Dhillon',
              duration: 999, // wrong duration -> rejected
              syncedLyrics: '[00:01.00] Wrong',
            },
            {
              id: 2,
              trackName: 'Brown Munde',
              artistName: 'AP Dhillon, Gurinder Gill',
              duration: 256, // within 15s -> picked
              syncedLyrics: '[00:05.00] Brown munde',
              plainLyrics: 'Brown munde',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200 });
    };

    const res = await fetchLyricsFromLrclib(song, { fetchImpl: fakeFetch, storage });
    assert.equal(res.synced, '[00:05.00] Brown munde');
    assert.ok(urls.some((u) => u.includes('track_name=Brown%20Munde&artist_name=AP%20Dhillon')));
  });

  it('returns null lyrics without caching when nothing matches', async () => {
    const storage = makeMemoryStorage();
    const song = makeSong({ id: 'miss-1', title: 'Unknown Song', artist: 'Nobody', duration: 180 });
    const fakeFetch: typeof fetch = async () => new Response('[]', { status: 404 });

    const res = await fetchLyricsFromLrclib(song, { fetchImpl: fakeFetch, storage });
    assert.deepEqual(res, { synced: null, plain: null });
    assert.equal(storage.map.size, 0);
  });
});
