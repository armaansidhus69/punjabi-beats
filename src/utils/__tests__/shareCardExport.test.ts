import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareCardSvg } from '../shareCardExport.ts';

test('buildShareCardSvg escapes XML and includes kind, title, and subtitle for album/playlist/stats', () => {
  const svg = buildShareCardSvg({
    kind: 'album',
    title: 'GOAT & More',
    subtitle: 'Diljit Dosanjh',
  }, '#0D4F52');
  assert.ok(svg.includes('ALBUM'));
  assert.ok(svg.includes('GOAT &amp; More'));
  assert.ok(svg.includes('Diljit Dosanjh'));
  assert.ok(svg.includes('#0D4F52'));
});
