import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { IndexedMatchResult } from '../resumableMatcher.ts';
import type { Song } from '../saavn.ts';
import { buildLibraryTrackKeySet, isMatchInLibrary, partitionSaveAgainstLibrary } from '../libraryDedupe.ts';

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 'lib-1',
    title: 'Kaali Hoodie',
    artist: 'Sidhu Moose Wala, Bohemia',
    album: 'Single',
    duration: 189,
    artwork: 'https://example.test/art.jpg',
    streamUrl: 'https://example.test/stream.mp3',
    ...overrides,
  };
}

describe('libraryDedupe', () => {
  it('matches normalized title + primaryArtist + ±5s duration bucket regardless of song ID', () => {
    const librarySet = buildLibraryTrackKeySet([
      makeSong({
        id: 'existing-saavn-id',
        title: 'Kaali Hoodie (feat. Bohemia)',
        artist: 'Sidhu Moose Wala, The Kidd',
        duration: 189,
      }),
    ]);

    // Slightly different duration within ±5s and completely different JioSaavn song ID
    const candidate = makeSong({
      id: 'different-imported-id',
      title: 'Kaali Hoodie',
      artist: 'Sidhu Moose Wala',
      duration: 192,
    });
    assert.equal(
      isMatchInLibrary(
        librarySet,
        { title: 'Kaali Hoodie (Official Video)', artist: 'Sidhu Moose Wala', artists: ['Sidhu Moose Wala'], durationSec: 191 },
        candidate,
      ),
      true,
    );

    // Different duration (>5s bucket gap, 189 vs 215) should NOT collide
    assert.equal(
      isMatchInLibrary(
        librarySet,
        { title: 'Kaali Hoodie', artist: 'Sidhu Moose Wala', artists: ['Sidhu Moose Wala'], durationSec: 215 },
        makeSong({ id: 'live-id', title: 'Kaali Hoodie', artist: 'Sidhu Moose Wala', duration: 215 }),
      ),
      false,
    );
  });

  it('partitions duplicates into alreadyInLibrary and skips them from toSave preserving order', () => {
    const librarySet = buildLibraryTrackKeySet([
      makeSong({ id: 'old-1', title: '295', artist: 'Sidhu Moose Wala', duration: 270 }),
    ]);

    const results: Array<IndexedMatchResult | null> = [
      {
        index: 0,
        result: {
          spotify: { title: '295', artist: 'Sidhu Moose Wala', artists: ['Sidhu Moose Wala'], durationSec: 271 },
          status: 'matched',
          song: makeSong({ id: 'new-1', title: '295', artist: 'Sidhu Moose Wala', duration: 270 }),
          candidates: [],
        },
      },
      {
        index: 1,
        result: {
          spotify: { title: 'Lover', artist: 'Diljit Dosanjh', artists: ['Diljit Dosanjh'], durationSec: 190 },
          status: 'matched',
          song: makeSong({ id: 'new-2', title: 'Lover', artist: 'Diljit Dosanjh', duration: 190 }),
          candidates: [],
        },
      },
      {
        index: 2,
        result: {
          spotify: { title: 'SO HIGH', artist: 'Sidhu Moose Wala', artists: ['Sidhu Moose Wala'], durationSec: 220 },
          status: 'needs_review',
          candidates: [makeSong({ id: 'rev-1', title: 'So High', artist: 'Sidhu Moose Wala', duration: 220 })],
        },
      },
    ];

    const out = partitionSaveAgainstLibrary(
      results,
      {},
      { 2: makeSong({ id: 'rev-1', title: 'So High', artist: 'Sidhu Moose Wala', duration: 220 }) },
      librarySet,
    );

    assert.equal(out.alreadyInLibrary.length, 1);
    assert.equal(out.alreadyInLibrary[0].index, 0);
    assert.deepEqual(
      out.toSave.map((s) => s.id),
      ['new-2', 'rev-1'],
    );
  });

  it('preserves Gurmukhi Unicode titles and artists without false collisions', () => {
    const set = buildLibraryTrackKeySet([
      makeSong({ id: 'g1', title: 'ਕਾਲੀ Hoodie', artist: 'ਮੂਸੇ ਵਾਲਾ', duration: 189 }),
    ]);
    assert.equal(
      isMatchInLibrary(set, { title: 'ਕਾਲੀ Hoodie', artist: 'ਮੂਸੇ ਵਾਲਾ', durationSec: 190 }),
      true,
    );
    assert.equal(
      isMatchInLibrary(set, { title: 'ਸੋਹਣਾ Hoodie', artist: 'ਮੂਸੇ ਵਾਲਾ', durationSec: 190 }),
      false,
    );
  });
});
