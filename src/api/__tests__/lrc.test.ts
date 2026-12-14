import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { activeLineIndex, parseLrc } from '../lrc.ts';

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

  it('finds the active line index for a playback position', () => {
    const lines = parseLrc('[00:05.00] One\n[00:12.50] Two\n[00:20.00] Three');
    assert.equal(activeLineIndex(lines, 2), -1);
    assert.equal(activeLineIndex(lines, 5), 0);
    assert.equal(activeLineIndex(lines, 15), 1);
    assert.equal(activeLineIndex(lines, 25), 2);
  });
});
