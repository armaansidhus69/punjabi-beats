import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SpotifyImportError,
  fetchRemainingSpotifyTracks,
  fetchSpotifyPlaylist,
  parseSpotifyEmbedHtml,
  parseSpotifyPlaylistId,
  parseSpotifyResource,
} from '../spotify.ts';

const SAMPLE_HTML = fs.readFileSync(
  path.join(import.meta.dirname, 'fixtures', 'spotify-embed-sample.html'),
  'utf8',
);

describe('parseSpotifyPlaylistId', () => {
  it('extracts ID from web URLs with query params and spotify URIs', () => {
    assert.equal(
      parseSpotifyPlaylistId('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=12345'),
      '37i9dQZF1DXcBWIGoYBM5M',
    );
    assert.equal(
      parseSpotifyPlaylistId('  open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd/  '),
      '37i9dQZF1DX0XUsuxWHRQd',
    );
    assert.equal(
      parseSpotifyPlaylistId('spotify:playlist:5ABHKGoOzxkaa28ttQV9sE'),
      '5ABHKGoOzxkaa28ttQV9sE',
    );
  });

  it('returns null for invalid links or non-playlist Spotify URLs', () => {
    assert.equal(parseSpotifyPlaylistId(''), null);
    assert.equal(parseSpotifyPlaylistId('not a link'), null);
    assert.equal(parseSpotifyPlaylistId('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC'), null);
    assert.equal(parseSpotifyPlaylistId('https://example.com/playlist/12345'), null);
  });

  it('parses both playlist and album links via parseSpotifyResource', () => {
    assert.deepEqual(
      parseSpotifyResource('https://open.spotify.com/album/45Cy9Q5f0Y3vZ7L7n8lG7Y?si=1'),
      { kind: 'album', id: '45Cy9Q5f0Y3vZ7L7n8lG7Y' },
    );
    assert.deepEqual(
      parseSpotifyResource('spotify:album:45Cy9Q5f0Y3vZ7L7n8lG7Y'),
      { kind: 'album', id: '45Cy9Q5f0Y3vZ7L7n8lG7Y' },
    );
    assert.deepEqual(
      parseSpotifyResource('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'),
      { kind: 'playlist', id: '37i9dQZF1DXcBWIGoYBM5M' },
    );
  });
});

describe('parseSpotifyEmbedHtml', () => {
  it('parses playlist name and normalized tracks from saved sample HTML', () => {
    const res = parseSpotifyEmbedHtml(SAMPLE_HTML);
    assert.equal(res.name, 'Punjabi Mix');
    assert.equal(res.maybeTruncated, false);
    assert.equal(res.tracks.length, 3);
    assert.deepEqual(res.tracks[0], {
      title: 'Kaali Hoodie',
      artist: 'Sidhu Moose Wala, Bohemia, The Kidd',
      artists: ['Sidhu Moose Wala', 'Bohemia', 'The Kidd'],
      durationSec: 187,
    });
  });

  it('flags maybeTruncated when trackList reaches 100 items', () => {
    const trackList = Array.from({ length: 100 }, (_, i) => ({
      title: `Track ${i + 1}`,
      subtitle: 'Artist',
      duration: 180000,
    }));
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { state: { data: { entity: { type: 'playlist', name: 'Big List', trackList } } } } },
    })}</script>`;
    const res = parseSpotifyEmbedHtml(html);
    assert.equal(res.tracks.length, 100);
    assert.equal(res.maybeTruncated, true);
  });

  it('throws NOT_FOUND_OR_PRIVATE when embed payload reports status 404', () => {
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { status: 404, title: 'Page not found' } },
    })}</script>`;
    assert.throws(
      () => parseSpotifyEmbedHtml(html),
      (err: unknown) => err instanceof SpotifyImportError && err.code === 'NOT_FOUND_OR_PRIVATE',
    );
  });

  it('throws FORMAT_CHANGED when __NEXT_DATA__ or trackList is missing', () => {
    assert.throws(
      () => parseSpotifyEmbedHtml('<html><body>Changed layout</body></html>'),
      (err: unknown) => err instanceof SpotifyImportError && err.code === 'FORMAT_CHANGED',
    );
    assert.throws(
      () => parseSpotifyEmbedHtml('<script id="__NEXT_DATA__">{"props":{"pageProps":{}}}</script>'),
      (err: unknown) => err instanceof SpotifyImportError && err.code === 'FORMAT_CHANGED',
    );
  });
});

describe('fetchSpotifyPlaylist', () => {
  it('rejects plain web browsers with a phone/desktop-only message before fetching', async () => {
    let called = false;
    await assert.rejects(
      () =>
        fetchSpotifyPlaylist('https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd', {
          platformOS: 'web',
          userAgent: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36',
          fetchImpl: async () => {
            called = true;
            throw new Error('should not fetch');
          },
        }),
      (err: unknown) =>
        err instanceof SpotifyImportError &&
        err.code === 'WEB_UNSUPPORTED' &&
        /phone or desktop app/i.test(err.message),
    );
    assert.equal(called, false);
  });

  it('uses Electron local proxy on desktop Electron', async () => {
    let requestedUrl = '';
    const res = await fetchSpotifyPlaylist('https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd', {
      platformOS: 'web',
      userAgent: 'Mozilla/5.0 Electron/45.7.0 Chrome/130.0.0.0',
      fetchImpl: async (url) => {
        requestedUrl = String(url);
        return new Response(JSON.stringify({ status: 200, html: SAMPLE_HTML }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    assert.equal(requestedUrl, '/api/spotify-playlist?id=37i9dQZF1DX0XUsuxWHRQd&kind=playlist');
    assert.equal(res.name, 'Punjabi Mix');
    assert.equal(res.tracks.length, 3);
  });

  it('pages past 100 tracks via Pathfinder GraphQL when embed provides pageToken', async () => {
    const first100 = Array.from({ length: 100 }, (_, i) => ({
      title: `Track ${i + 1}`,
      subtitle: 'Artist A',
      duration: 180000,
    }));
    const embedHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          state: {
            settings: { session: { accessToken: 'anon-token-123' } },
            data: { entity: { type: 'playlist', name: '120 Songs', totalTracks: 120, trackList: first100 } },
          },
        },
      },
    })}</script>`;

    const res = await fetchSpotifyPlaylist('https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd', {
      platformOS: 'android',
      userAgent: '',
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes('open.spotify.com/embed/')) {
          return new Response(embedHtml, { status: 200 });
        }
        if (u.includes('api-partner.spotify.com/pathfinder')) {
          const items = Array.from({ length: 20 }, (_, i) => ({
            itemV2: {
              data: {
                name: `Track ${101 + i}`,
                artists: { items: [{ profile: { name: 'Artist B' } }] },
                duration: { totalMilliseconds: 200000 },
                albumOfTrack: { name: 'Album X' },
              },
            },
          }));
          return new Response(
            JSON.stringify({ data: { playlistV2: { content: { totalCount: 120, items } } } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        throw new Error(`Unexpected URL ${u}`);
      },
    });

    assert.equal(res.tracks.length, 120);
    assert.equal(res.tracks[100].title, 'Track 101');
    assert.equal(res.tracks[100].album, 'Album X');
    assert.equal(res.maybeTruncated, false);
  });

  it('keeps first 100 tracks with maybeTruncated=true when Pathfinder paging refuses', async () => {
    const first100 = Array.from({ length: 100 }, (_, i) => ({
      title: `Track ${i + 1}`,
      subtitle: 'Artist A',
      duration: 180000,
    }));
    const embedHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          state: {
            settings: { session: { accessToken: 'anon-token-123' } },
            data: { entity: { type: 'playlist', name: '150 Songs', totalTracks: 150, trackList: first100 } },
          },
        },
      },
    })}</script>`;

    const res = await fetchSpotifyPlaylist('https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd', {
      platformOS: 'android',
      userAgent: '',
      fetchImpl: async (url) => {
        if (String(url).includes('open.spotify.com/embed/')) {
          return new Response(embedHtml, { status: 200 });
        }
        return new Response('Unauthorized', { status: 401 });
      },
    });

    assert.equal(res.tracks.length, 100);
    assert.equal(res.maybeTruncated, true);
  });

  it('fetches Spotify embed directly on native mobile', async () => {
    let requestedUrl = '';
    const res = await fetchSpotifyPlaylist('spotify:playlist:37i9dQZF1DX0XUsuxWHRQd', {
      platformOS: 'android',
      userAgent: '',
      fetchImpl: async (url) => {
        requestedUrl = String(url);
        return new Response(SAMPLE_HTML, { status: 200 });
      },
    });
    assert.equal(requestedUrl, 'https://open.spotify.com/embed/playlist/37i9dQZF1DX0XUsuxWHRQd');
    assert.equal(res.tracks.length, 3);
  });

  it('reports HTTP 429 from Electron proxy as NETWORK rate-limit error instead of FORMAT_CHANGED', async () => {
    await assert.rejects(
      () =>
        fetchSpotifyPlaylist('https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd', {
          platformOS: 'web',
          userAgent: 'Electron/33.0.0',
          fetchImpl: async () => new Response(JSON.stringify({ status: 429, html: '<html>Rate limited</html>' }), { status: 200 }),
        }),
      (err: unknown) => err instanceof SpotifyImportError && err.code === 'NETWORK' && /429/.test(err.message),
    );
  });
});

describe('fetchRemainingSpotifyTracks retry handling', () => {
  it('sleeps (Retry-After + 1) * 1000 ms on HTTP 429 and retries the same offset up to 3 attempts', async () => {
    const offsets: number[] = [];
    const sleeps: number[] = [];
    let attemptOnPage1 = 0;

    const page1Ok = {
      data: {
        playlistV2: {
          content: {
            totalCount: 250,
            items: [
              {
                itemV2: {
                  data: {
                    name: 'Track 101',
                    artists: { items: [{ profile: { name: 'Artist A' } }] },
                    duration: { totalMilliseconds: 180000 },
                  },
                },
              },
            ],
          },
        },
      },
    };

    const tracks = await fetchRemainingSpotifyTracks(
      'playlist',
      '37i9dQZF1DX0XUsuxWHRQd',
      'tok-initial',
      100,
      async (url) => {
        const u = new URL(String(url));
        const vars = JSON.parse(u.searchParams.get('variables') || '{}') as { offset: number };
        offsets.push(vars.offset);

        if (vars.offset === 100) {
          attemptOnPage1++;
          if (attemptOnPage1 < 3) {
            return new Response('Rate limited', { status: 429, headers: { 'Retry-After': '2' } });
          }
          return new Response(JSON.stringify(page1Ok), { status: 200 });
        }

        // Next offset stays 429 across all 3 attempts -> breaks keeping Track 101
        return new Response('Rate limited', { status: 429, headers: { 'Retry-After': '1' } });
      },
      {
        sleepFn: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.deepEqual(offsets, [100, 100, 100, 101, 101, 101]);
    assert.deepEqual(sleeps, [3000, 3000, 2000, 2000]);
    assert.equal(tracks.length, 1);
    assert.equal(tracks[0].title, 'Track 101');
  });

  it('refreshes embed accessToken once on 401/403 and retries the same offset', async () => {
    const tokensSeen: string[] = [];
    const refreshedEmbed = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { state: { settings: { session: { accessToken: 'tok-fresh' } } } } },
    })}</script>`;

    const tracks = await fetchRemainingSpotifyTracks(
      'playlist',
      '37i9dQZF1DX0XUsuxWHRQd',
      'tok-stale',
      100,
      async (url, init) => {
        const u = String(url);
        if (u.includes('open.spotify.com/embed/')) {
          return new Response(refreshedEmbed, { status: 200 });
        }
        const auth = (init?.headers as Record<string, string> | undefined)?.Authorization || '';
        tokensSeen.push(auth);
        if (auth === 'Bearer tok-stale') {
          return new Response('Expired', { status: 401 });
        }
        return new Response(
          JSON.stringify({
            data: {
              playlistV2: {
                content: {
                  totalCount: 101,
                  items: [
                    {
                      itemV2: {
                        data: {
                          name: 'Track 101',
                          artists: { items: [{ profile: { name: 'Artist A' } }] },
                          duration: { totalMilliseconds: 190000 },
                        },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 },
        );
      },
    );

    assert.deepEqual(tokensSeen, ['Bearer tok-stale', 'Bearer tok-fresh']);
    assert.equal(tracks.length, 1);
    assert.equal(tracks[0].title, 'Track 101');
  });
});
