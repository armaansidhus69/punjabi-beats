import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPrimaryArtist } from '../artistLink.ts';

test('extractPrimaryArtist returns first artist or empty string', () => {
  assert.equal(extractPrimaryArtist('Sidhu Moose Wala, Sunny Malton'), 'Sidhu Moose Wala');
  assert.equal(extractPrimaryArtist('Diljit Dosanjh'), 'Diljit Dosanjh');
  assert.equal(extractPrimaryArtist('   '), '');
  assert.equal(extractPrimaryArtist(null), '');
});
