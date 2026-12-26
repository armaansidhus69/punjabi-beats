import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../../api/saavn.ts';
import { blendPlaylists } from '../playlistBlend.ts';

function makeSong(id: string, title: string, artist = 'Artist'): Song {
  return {
    id,
    title,
    artist,
    album: '',
    duration: 180,
    artwork: '',
    streamUrl: `https://example.com/${id}.mp3`,
  };
}

describe('blendPlaylists', () => {
  it('interleaves two playlists and deduplicates by id and title+artist', () => {
    const a = [
      makeSong('1', 'Song A1', 'OtaaL'),
      makeSong('2', 'Shared Track', 'Diljit'),
      makeSong('3', 'Song A2', 'AP'),
    ];
    const b = [
      makeSong('4', 'Song B1', 'Karan'),
      makeSong('99', 'shared track', 'diljit'),
      makeSong('5', 'Song B2', 'Sidhu'),
    ];

    const blended = blendPlaylists(a, b);
    assert.deepEqual(
      blended.map((s) => s.id),
      ['1', '4', '2', '3', '5'],
    );
  });
});
