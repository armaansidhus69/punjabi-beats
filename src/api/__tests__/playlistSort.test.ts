import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYLIST_SORT_OPTIONS,
  sortPlaylistSongs,
  type SortablePlaylistSong,
} from '../../store/playlistSort.ts';

function makeSong(
  id: string,
  title: string,
  artist: string,
  addedAt?: number,
): SortablePlaylistSong {
  return addedAt === undefined ? { id, title, artist } : { id, title, artist, addedAt };
}

describe('PLAYLIST_SORT_OPTIONS', () => {
  it('defines the 4 sort options in exact UI order', () => {
    assert.deepEqual(PLAYLIST_SORT_OPTIONS, [
      { mode: 'date_added', label: 'Date added' },
      { mode: 'default', label: 'Default order' },
      { mode: 'alpha_asc', label: 'Alphabetical (A to Z)' },
      { mode: 'alpha_desc', label: 'Alphabetical (Z to A)' },
    ]);
  });
});

describe('sortPlaylistSongs', () => {
  it('never mutates the input array and handles empty arrays across all modes', () => {
    const empty: SortablePlaylistSong[] = [];
    for (const opt of PLAYLIST_SORT_OPTIONS) {
      const out = sortPlaylistSongs(empty, opt.mode);
      assert.deepEqual(out, []);
      assert.notEqual(out, empty);
    }

    const original = [
      makeSong('1', 'Zebra', 'Artist B', 100),
      makeSong('2', 'Alpha', 'Artist A', 200),
    ];
    const snapshot = [...original];

    for (const opt of PLAYLIST_SORT_OPTIONS) {
      const out = sortPlaylistSongs(original, opt.mode);
      assert.notEqual(out, original);
      assert.deepEqual(original, snapshot);
    }
  });

  it('preserves exact stored order in default mode', () => {
    const songs = [
      makeSong('a', 'Golden', 'Ranjit Bawa', 300),
      makeSong('b', 'Born Free', 'Ranjit Bawa', 100),
      makeSong('c', 'Tareekan', 'Kaur B'),
    ];
    assert.deepEqual(
      sortPlaylistSongs(songs, 'default').map((s) => s.id),
      ['a', 'b', 'c'],
    );
  });

  it('sorts date_added newest first, ranks dated ahead of legacy, and reverses legacy order', () => {
    const songs = [
      makeSong('legacy-1', 'Legacy Oldest', 'Artist'),
      makeSong('dated-old', 'Dated Old', 'Artist', 1000),
      makeSong('legacy-2', 'Legacy Newer', 'Artist'),
      makeSong('dated-tie-1', 'Tie First', 'Artist', 2000),
      makeSong('dated-tie-2', 'Tie Second', 'Artist', 2000),
      makeSong('non-finite', 'NaN Date', 'Artist', Number.NaN),
      makeSong('dated-newest', 'Dated Newest', 'Artist', 5000),
    ];

    assert.deepEqual(
      sortPlaylistSongs(songs, 'date_added').map((s) => s.id),
      [
        'dated-newest',
        'dated-tie-1',
        'dated-tie-2',
        'dated-old',
        'non-finite',
        'legacy-2',
        'legacy-1',
      ],
    );
  });

  it('sorts alpha_asc case-insensitively with whitespace trim and artist/index tie-breakers', () => {
    const songs = [
      makeSong('1', '  charlie', 'Zed'),
      makeSong('2', 'Alpha', 'Beta'),
      makeSong('3', 'alpha', 'alpha'),
      makeSong('4', 'Bravo', 'Artist'),
      makeSong('5', 'Alpha', 'Alpha'),
    ];

    assert.deepEqual(
      sortPlaylistSongs(songs, 'alpha_asc').map((s) => s.id),
      ['3', '5', '2', '4', '1'],
    );
  });

  it('sorts alpha_desc in reverse alphabetical order with artist/index tie-breakers', () => {
    const songs = [
      makeSong('1', 'Alpha', 'Artist B'),
      makeSong('2', '  charlie ', 'Artist C'),
      makeSong('3', 'bravo', 'Artist A'),
      makeSong('4', 'Alpha', 'Artist A'),
      makeSong('5', 'Alpha', 'Artist A'),
    ];

    assert.deepEqual(
      sortPlaylistSongs(songs, 'alpha_desc').map((s) => s.id),
      ['2', '3', '4', '5', '1'],
    );
  });

  it('sorts a 2,000-track playlist across alpha_asc and alpha_desc with deterministic tie-breaking', () => {
    const titles = ['  Zebra', 'alpha', 'Mango', 'Bravo', 'Alpha'];
    const artists = ['Artist C', 'Artist A', 'Artist B', '  artist b'];
    const songs: SortablePlaylistSong[] = Array.from({ length: 2000 }, (_, i) =>
      makeSong(
        `track-${String(i).padStart(4, '0')}`,
        titles[(i * 7) % titles.length],
        artists[(i * 3) % artists.length],
        i,
      ),
    );

    const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

    const asc = sortPlaylistSongs(songs, 'alpha_asc');
    assert.equal(asc.length, 2000);
    for (let i = 1; i < asc.length; i++) {
      const prev = asc[i - 1];
      const curr = asc[i];
      const tCmp = collator.compare(prev.title.trim(), curr.title.trim());
      assert.ok(tCmp <= 0, `alpha_asc title order violated at ${i}`);
      if (tCmp === 0) {
        const aCmp = collator.compare(prev.artist.trim(), curr.artist.trim());
        assert.ok(aCmp <= 0, `alpha_asc artist tie-breaker violated at ${i}`);
        if (aCmp === 0) {
          assert.ok((prev.addedAt ?? 0) < (curr.addedAt ?? 0), `alpha_asc index tie-breaker violated at ${i}`);
        }
      }
    }

    const desc = sortPlaylistSongs(songs, 'alpha_desc');
    assert.equal(desc.length, 2000);
    for (let i = 1; i < desc.length; i++) {
      const prev = desc[i - 1];
      const curr = desc[i];
      const tCmp = collator.compare(curr.title.trim(), prev.title.trim());
      assert.ok(tCmp <= 0, `alpha_desc title order violated at ${i}`);
      if (tCmp === 0) {
        const aCmp = collator.compare(prev.artist.trim(), curr.artist.trim());
        assert.ok(aCmp <= 0, `alpha_desc artist tie-breaker violated at ${i}`);
        if (aCmp === 0) {
          assert.ok((prev.addedAt ?? 0) < (curr.addedAt ?? 0), `alpha_desc index tie-breaker violated at ${i}`);
        }
      }
    }
  });
});
