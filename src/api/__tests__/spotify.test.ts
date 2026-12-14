import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SpotifyImportError,
  fetchSpotifyPlaylist,
  parseSpotifyEmbedHtml,
  parseSpotifyPlaylistId,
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
    assert.equal(requestedUrl, '/api/spotify-playlist?id=37i9dQZF1DX0XUsuxWHRQd');
    assert.equal(res.name, 'Punjabi Mix');
    assert.equal(res.tracks.length, 3);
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
});
