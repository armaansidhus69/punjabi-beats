import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { activeLineIndex, parseLrc, seekTimeForLine } from '../lrc.ts';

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

  it('shifts active line highlight and tap-to-seek time with offsetMs', () => {
    const lines = parseLrc('[00:05.00] One\n[00:10.00] Two\n[00:15.00] Three');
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

  it('absorbs small backward jitter and holds steady while buffering', () => {
    const lines = parseLrc('[00:05.00] One\n[00:10.00] Two\n[00:15.00] Three');
    // Line 1 starts at 10.00s; minor 50ms backward jitter to 9.95s holds line 1
    assert.equal(activeLineIndex(lines, 9.95, 0, { prevIndex: 1 }), 1);
    // Real backward seek (e.g. to 9.50s, > 120ms before 10.00s) jumps back to line 0
    assert.equal(activeLineIndex(lines, 9.50, 0, { prevIndex: 1 }), 0);
    // While buffering, hold prevIndex even on minor drift
    assert.equal(activeLineIndex(lines, 9.60, 0, { prevIndex: 1, buffering: true }), 1);
    // Non-finite position preserves prevIndex safely
    assert.equal(activeLineIndex(lines, Number.NaN, 0, { prevIndex: 1 }), 1);
  });
});
