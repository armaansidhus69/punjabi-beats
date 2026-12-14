import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CsvParseError, parseExportifyCsv } from '../csv.ts';

describe('parseExportifyCsv', () => {
  it('parses BOM, CRLF, quoted commas, escaped quotes, and Duration (ms)', () => {
    const csv =
      '\uFEFFTrack URI,Track Name,Album Name,Artist Name(s),Release Date,Duration (ms)\r\n' +
      'spotify:track:1,"Kaali Hoodie",No Name,"Sidhu Moose Wala, Bohemia, The Kidd",2022-04-25,187906\r\n' +
      'spotify:track:2,"Lover ""Acoustic""","MoonChild Era",Diljit Dosanjh,2021-08-22,190000\r\n';

    const rows = parseExportifyCsv(csv);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], {
      index: 0,
      track: {
        title: 'Kaali Hoodie',
        artist: 'Sidhu Moose Wala, Bohemia, The Kidd',
        artists: ['Sidhu Moose Wala', 'Bohemia', 'The Kidd'],
        durationSec: 188,
      },
    });
    assert.equal(rows[1].index, 1);
    assert.equal(rows[1].track.title, 'Lover "Acoustic"');
    assert.deepEqual(rows[1].track.artists, ['Diljit Dosanjh']);
  });

  it('does not silently skip rows with missing track names', () => {
    const csv =
      'Track Name,Artist Name(s)\n' +
      'Valid Song,Diljit Dosanjh\n' +
      ',Some Artist\n' +
      'Third Song,AP Dhillon\n';

    const rows = parseExportifyCsv(csv);
    assert.equal(rows.length, 3);
    assert.equal(rows[1].index, 1);
    assert.ok(rows[1].issue && /missing track name/i.test(rows[1].issue));
  });

  it('throws CsvParseError when Track Name or Artist Name(s) column is missing', () => {
    assert.throws(
      () => parseExportifyCsv('Song,Singer\nA,B\n'),
      (err: unknown) => err instanceof CsvParseError,
    );
    assert.throws(
      () => parseExportifyCsv(''),
      (err: unknown) => err instanceof CsvParseError,
    );
  });

  it('parses a 1600-row Exportify CSV preserving exact order', () => {
    const header = 'Track URI,Track Name,Album Name,Artist Name(s),Duration (ms)\n';
    const lines = Array.from({ length: 1600 }, (_, i) =>
      `spotify:track:${i},"Song #${i + 1}","Album ${i % 20}","Artist ${i % 50}, Guest ${i % 10}",${180000 + (i % 60) * 1000}`,
    );
    const rows = parseExportifyCsv(header + lines.join('\n'));
    assert.equal(rows.length, 1600);
    assert.equal(rows[0].index, 0);
    assert.equal(rows[0].track.title, 'Song #1');
    assert.equal(rows[1599].index, 1599);
    assert.equal(rows[1599].track.title, 'Song #1600');
    assert.deepEqual(rows[1599].track.artists, ['Artist 49', 'Guest 9']);
  });
});
