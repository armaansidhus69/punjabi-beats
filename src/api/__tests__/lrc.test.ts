import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { activeLineIndex, parseLrc, parseLyrics, seekTimeForLine } from '../lrc.ts';

describe('parseLrc', () => {
  it('parses 2-digit centiseconds and 3-digit milliseconds accurately', () => {
    const lines = parseLrc('[01:23.45] Centisecond line\r\n[02:05.500] Millisecond line\r\n');
    assert.equal(lines.length, 2);
    assert.ok(Math.abs(lines[0].t - 83.45) < 0.001, `expected 83.45, got ${lines[0].t}`);
    assert.ok(Math.abs(lines[1].t - 125.5) < 0.001, `expected 125.5, got ${lines[1].t}`);
  });

  it('supports multi-timestamp lines and sorts ascending by time', () => {
    const lines = parseLrc('[00:30.00][01:15.50] Chorus hook\n[00:10.00] Intro');
    assert.equal(lines.length, 3);
    assert.deepEqual(
      lines.map((l) => [l.t, l.text]),
      [
        [10, 'Intro'],
        [30, 'Chorus hook'],
        [75.5, 'Chorus hook'],
      ],
    );
  });

  it('parses legacy colon-centisecond stamps and strips enhanced word tags', () => {
    const lines = parseLrc('[00:12:50] Legacy stamp\n[00:20.25]<00:20.25>Word <00:20.60>timed <00:21.00>line\n');
    assert.equal(lines.length, 2);
    assert.ok(Math.abs(lines[0].t - 12.5) < 0.001, `expected 12.5, got ${lines[0].t}`);
    assert.equal(lines[0].text, 'Legacy stamp');
    assert.ok(Math.abs(lines[1].t - 20.25) < 0.001, `expected 20.25, got ${lines[1].t}`);
    assert.equal(lines[1].text, 'Word timed line');
  });

  it('ignores metadata tags and applies the global [offset:] tag (positive = earlier)', () => {
    const lrc = ['[ti:Song]', '[ar:Artist]', '[offset:+500]', '[00:10.00] Line A', '[00:20.00] Line B'].join('\n');
    const lines = parseLrc(lrc);
    assert.equal(lines.length, 2);
    assert.ok(Math.abs(lines[0].t - 9.5) < 0.001, `expected 9.5, got ${lines[0].t}`);
    assert.ok(Math.abs(lines[1].t - 19.5) < 0.001, `expected 19.5, got ${lines[1].t}`);
    // Negative offset delays lyrics by shifting timestamps later; never below zero
    const delayed = parseLrc('[offset:-1500]\n[00:01.00] Early\n[00:05.00] Later');
    assert.ok(Math.abs(delayed[0].t - 2.5) < 0.001, `expected 2.5, got ${delayed[0].t}`);
    assert.ok(Math.abs(delayed[1].t - 6.5) < 0.001, `expected 6.5, got ${delayed[1].t}`);
    const clamped = parseLrc('[offset:+5000]\n[00:01.00] Early');
    assert.equal(clamped[0].t, 0);
  });
});

describe('parseLyrics (LRC / JSON)', () => {
  it('parses JSON line arrays with seconds or timestamp strings', () => {
    const json = JSON.stringify([
      { time: 20.5, text: 'Second line' },
      { time: 5, text: 'First line' },
      { t: 12.25, text: 'Middle line' },
    ]);
    assert.deepEqual(parseLyrics(json), [
      { t: 5, text: 'First line' },
      { t: 12.25, text: 'Middle line' },
      { t: 20.5, text: 'Second line' },
    ]);
    const stamps = JSON.stringify([{ time: '00:07.50', line: 'Stamped' }]);
    assert.deepEqual(parseLyrics(stamps), [{ t: 7.5, text: 'Stamped' }]);
  });

  it('parses Spotify-style JSON ({ lines: [{ startTimeMs, words }] })', () => {
    const json = JSON.stringify({
      lines: [
        { startTimeMs: '12500', words: 'Second line' },
        { startTimeMs: '2500', words: 'First line' },
        { startTimeMs: '', words: 'Untimed' },
      ],
    });
    assert.deepEqual(parseLyrics(json), [
      { t: 2.5, text: 'First line' },
      { t: 12.5, text: 'Second line' },
    ]);
  });

  it('falls back to LRC when the payload is not structured JSON', () => {
    const lines = parseLyrics('[00:03.00] Plain LRC\n[00:09.00] Still LRC');
    assert.deepEqual(lines, [
      { t: 3, text: 'Plain LRC' },
      { t: 9, text: 'Still LRC' },
    ]);
    // JSON that parses but holds no timestamps falls back to LRC parsing too
    assert.deepEqual(parseLyrics('{"note":"no timestamps here"}'), []);
  });
});

describe('activeLineIndex', () => {
  const lines = parseLrc('[00:05.00] One\n[00:10.00] Two\n[00:15.00] Three');

  it('finds the exact active line for a playback position', () => {
    assert.equal(activeLineIndex(lines, 2), -1);
    assert.equal(activeLineIndex(lines, 5), 0);
    assert.equal(activeLineIndex(lines, 14.999), 1);
    assert.equal(activeLineIndex(lines, 15), 2);
    assert.equal(activeLineIndex(lines, 25), 2);
    // Just before a boundary the previous line is still the correct one
    assert.equal(activeLineIndex(lines, 9.999), 0);
    assert.equal(activeLineIndex(lines, 10), 1);
  });

  it('shifts active line highlight and tap-to-seek time with offsetMs', () => {
    // At position 9.8s, normally line 0 ("One") is active; +300 ms shifts highlight to line 1 ("Two")
    assert.equal(activeLineIndex(lines, 9.8, 0), 0);
    assert.equal(activeLineIndex(lines, 9.8, 300), 1);
    // At position 10.1s, -300 ms delays highlight back to line 0 ("One")
    assert.equal(activeLineIndex(lines, 10.1, 0), 1);
    assert.equal(activeLineIndex(lines, 10.1, -300), 0);
    // Tap-to-seek aligns with the shifted highlight
    const seekPos = seekTimeForLine(lines[1].t, 300);
    assert.ok(Math.abs(seekPos - 9.7) < 0.001);
    assert.equal(activeLineIndex(lines, seekPos, 300), 1);
  });

  it('resolves backward scrubs exactly by default (no stale-line hold)', () => {
    // Previously a 120 ms backwards hold kept line 1 active at 9.95s. Exact sync
    // must resolve 9.95s to line 0 so scrubbing lands on the right line at once.
    assert.equal(activeLineIndex(lines, 9.95, 0, { prevIndex: 1 }), 0);
    assert.equal(activeLineIndex(lines, 9.95, 0), 0);
    // Forward jumps resolve immediately as well
    assert.equal(activeLineIndex(lines, 15.001, 0, { prevIndex: 0 }), 2);
  });

  it('only holds the previous line while buffering or with an explicit tolerance', () => {
    assert.equal(activeLineIndex(lines, 9.95, 0, { prevIndex: 1, toleranceSec: 0.12 }), 1);
    // Buffering hold keeps line 1 while position drifts up to 0.75s before its timestamp
    assert.equal(activeLineIndex(lines, 9.60, 0, { prevIndex: 1, buffering: true }), 1);
    // A seek far before the previous line releases the hold
    assert.equal(activeLineIndex(lines, 8.50, 0, { prevIndex: 1, buffering: true }), 0);
    // Non-finite position preserves prevIndex safely
    assert.equal(activeLineIndex(lines, Number.NaN, 0, { prevIndex: 1 }), 1);
  });
});
