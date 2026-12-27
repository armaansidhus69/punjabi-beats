import test from 'node:test';
import assert from 'node:assert/strict';
import {
  albumShareUrl,
  artistShareUrl,
  blendShareUrl,
  collaborationInviteShareUrl,
  jamShareUrl,
  parseDeepLink,
  songShareUrl,
} from '../deepLinks.ts';

test('share URL builders generate Spotify-style GitHub Pages app links', () => {
  assert.equal(
    songShareUrl({ id: 'abc', title: '295', artist: 'Sidhu Moose Wala' }),
    'https://armaansidhus69.github.io/punjabi-beats/app/track/abc?title=295&artist=Sidhu+Moose+Wala',
  );
  assert.equal(
    jamShareUrl('abc123'),
    'https://armaansidhus69.github.io/punjabi-beats/app/jam/ABC123',
  );
  assert.equal(
    blendShareUrl('xy7890'),
    'https://armaansidhus69.github.io/punjabi-beats/app/blend/XY7890',
  );
  assert.equal(
    artistShareUrl('Diljit Dosanjh'),
    'https://armaansidhus69.github.io/punjabi-beats/app/artist/Diljit%20Dosanjh',
  );
  assert.equal(
    albumShareUrl('GOAT'),
    'https://armaansidhus69.github.io/punjabi-beats/app/album/GOAT',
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
  assert.deepEqual(
    parseDeepLink('app://playlist/collaboration/story?playlistId=pl_1&token=TOK123&permission=edit&playlistName=Gedi'),
    {
      kind: 'collaboration_invite',
      playlistId: 'pl_1',
      inviteToken: 'TOK123',
      requestedPermission: 'edit',
      playlistName: 'Gedi',
      inviterName: undefined,
    },
  );
  const shareUrl = collaborationInviteShareUrl({
    playlistId: 'pl_1',
    inviteToken: 'TOK123',
    permission: 'view',
  });
  assert.equal(parseDeepLink(shareUrl)?.kind, 'collaboration_invite');
  assert.deepEqual(
    parseDeepLink('punjabibeats://blend/join?code=ab12cd'),
    { kind: 'blend_join', code: 'AB12CD' },
  );
  assert.deepEqual(
    parseDeepLink(blendShareUrl('zx9012')),
    { kind: 'blend_join', code: 'ZX9012' },
  );
  assert.deepEqual(
    parseDeepLink('punjabibeats:track:yt_295'),
    { kind: 'song', id: 'yt_295', title: '', artist: '' },
  );
  assert.deepEqual(
    parseDeepLink('punjabibeats:artist:Karan%20Aujla'),
    { kind: 'artist', name: 'Karan Aujla' },
  );
  assert.deepEqual(
    parseDeepLink('https://armaansidhus69.github.io/punjabi-beats/app/track/s99?title=Softly&artist=Karan+Aujla'),
    { kind: 'song', id: 's99', title: 'Softly', artist: 'Karan Aujla' },
  );
});
