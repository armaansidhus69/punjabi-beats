import test from 'node:test';
import assert from 'node:assert/strict';
import {
  albumShareUrl,
  artistShareUrl,
  jamShareUrl,
  parseDeepLink,
  songShareUrl,
} from '../deepLinks.ts';

test('share URL builders generate GitHub Pages app links', () => {
  assert.equal(
    songShareUrl({ id: 'abc', title: '295', artist: 'Sidhu Moose Wala' }),
    'https://armaansidhus69.github.io/punjabi-beats/app/song?id=abc&title=295&artist=Sidhu+Moose+Wala',
  );
  assert.equal(
    jamShareUrl('abc123'),
    'https://armaansidhus69.github.io/punjabi-beats/app/jam?code=ABC123',
  );
  assert.equal(
    artistShareUrl('Diljit Dosanjh'),
    'https://armaansidhus69.github.io/punjabi-beats/app/artist?name=Diljit+Dosanjh',
  );
  assert.equal(
    albumShareUrl('GOAT'),
    'https://armaansidhus69.github.io/punjabi-beats/app/album?name=GOAT',
  );
});

test('parseDeepLink parses song, jam, artist, and album across custom scheme and web URLs', () => {
  assert.deepEqual(
    parseDeepLink('punjabibeats://song?id=s1&title=295&artist=Sidhu'),
    { kind: 'song', id: 's1', title: '295', artist: 'Sidhu' },
  );
  assert.deepEqual(
    parseDeepLink('https://armaansidhus69.github.io/punjabi-beats/app/song?songId=s2&title=Guzarish'),
    { kind: 'song', id: 's2', title: 'Guzarish', artist: '' },
  );
  assert.deepEqual(
    parseDeepLink('punjabibeats://jam?code=ab12cd'),
    { kind: 'jam', code: 'AB12CD' },
  );
  assert.deepEqual(
    parseDeepLink('https://armaansidhus69.github.io/punjabi-beats/app/artist?name=Satinder+Sartaaj'),
    { kind: 'artist', name: 'Satinder Sartaaj' },
  );
  assert.deepEqual(
    parseDeepLink('https://armaansidhus69.github.io/punjabi-beats/app/album?name=Moosetape'),
    { kind: 'album', name: 'Moosetape' },
  );
  assert.equal(parseDeepLink('punjabibeats://auth/callback#access_token=xyz'), null);
});
