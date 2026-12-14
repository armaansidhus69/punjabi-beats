import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkInnerTubeHealth,
  innerTubeFallbackStream,
  normalizeInnerTubeBase,
  searchInnerTubeSongs,
  searchParallelEngines,
} from '../innertubex.ts';

describe('innertubex client', () => {
  it('normalizes base URLs cleanly and rejects invalid protocols', () => {
    assert.equal(normalizeInnerTubeBase('http://127.0.0.1:8080/'), 'http://127.0.0.1:8080');
    assert.equal(normalizeInnerTubeBase(' https://music.local:8443/// '), 'https://music.local:8443');
    assert.equal(normalizeInnerTubeBase('ftp://bad.local'), '');
    assert.equal(normalizeInnerTubeBase('not a url'), '');
  });

  it('checks /api/health and reports true only when healthy', async () => {
    const ok = await checkInnerTubeHealth('http://127.0.0.1:8080', async () => new Response('ok: innertubex engine ready', { status: 200 }));
    assert.equal(ok, true);

    const down = await checkInnerTubeHealth('http://127.0.0.1:8080', async () => {
      throw new Error('ECONNREFUSED');
    });
    assert.equal(down, false);
  });

  it('maps SearchResponseDto songs to Song objects with /api/audio streamUrl', async () => {
    const songs = await searchInnerTubeSongs('295 Sidhu', 'http://127.0.0.1:8080/', {
      limit: 5,
      fetchImpl: async (url) => {
        assert.equal(String(url), 'http://127.0.0.1:8080/api/search?q=295%20Sidhu&filter=songs');
        return new Response(
          JSON.stringify({
            query: '295 Sidhu',
            sections: [],
            items: [
              {
                id: 'n_u9-123',
                type: 'song',
                title: '295',
                thumbnail: 'https://lh3.googleusercontent.com/art',
                artists: ['Sidhu Moose Wala'],
                album: 'Moosetape',
                durationSeconds: 270,
              },
              {
                id: 'pl_999',
                type: 'playlist',
                title: 'Ignore Playlist',
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    assert.equal(songs.length, 1);
    assert.equal(songs[0].id, 'yt:n_u9-123');
    assert.equal(songs[0].title, '295');
    assert.equal(songs[0].artist, 'Sidhu Moose Wala');
    assert.equal(songs[0].album, 'Moosetape');
    assert.equal(songs[0].duration, 270);
    assert.equal(songs[0].streamUrl, 'http://127.0.0.1:8080/api/audio/n_u9-123');
  });

  it('returns fallback stream URL from innerTubeFallbackStream or null on error', async () => {
    const stream = await innerTubeFallbackStream(
      { title: 'Lover', artist: 'Diljit Dosanjh' },
      'http://127.0.0.1:8080',
      async () =>
        new Response(
          JSON.stringify({
            items: [{ id: 'vid_abc', type: 'song', title: 'Lover', artists: ['Diljit Dosanjh'], durationSeconds: 190 }],
          }),
          { status: 200 },
        ),
    );
    assert.equal(stream, 'http://127.0.0.1:8080/api/audio/vid_abc');

    const fail = await innerTubeFallbackStream({ title: 'Lover', artist: 'Diljit' }, 'http://127.0.0.1:8080', async () => {
      throw new Error('offline');
    });
    assert.equal(fail, null);
  });

  it('runs primary and secondary search engines in parallel and merges results', async () => {
    const events: string[] = [];
    const results = await searchParallelEngines(
      async () => {
        events.push('primary:start');
        await new Promise((r) => setTimeout(r, 15));
        events.push('primary:end');
        return [{ id: 's1', title: '295', artist: 'Sidhu', album: '', duration: 270, artwork: '', streamUrl: 'u1' }];
      },
      async () => {
        events.push('secondary:start');
        await new Promise((r) => setTimeout(r, 15));
        events.push('secondary:end');
        return [{ id: 'yt:abc', title: '295', artist: 'Sidhu', album: '', duration: 270, artwork: '', streamUrl: 'u2' }];
      },
    );

    // Both engines started before either finished (true parallel execution)
    assert.deepEqual(events.slice(0, 2), ['primary:start', 'secondary:start']);
    assert.deepEqual(results.map((r) => r.id), ['s1', 'yt:abc']);
  });
});
