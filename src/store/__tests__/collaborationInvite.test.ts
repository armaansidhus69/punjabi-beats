import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../../api/saavn.ts';
import {
  applyCollaborationClaim,
  buildInviteStoryData,
  getInviteEmptyState,
  type ClaimDialogPageParameters,
  type MemberData,
  type UserData,
} from '../collaborationInviteLogic.ts';
import { DEFAULT_FEATURE_FLAGS, isFeatureEnabled } from '../featureFlags.ts';

function makeSong(id: string, title: string, artist: string): Song {
  return {
    id,
    title,
    artist,
    album: '',
    duration: 180,
    artwork: `https://example.com/${id}.jpg`,
    streamUrl: `https://example.com/${id}.mp3`,
  };
}

describe('playlist collaboration invite', () => {
  const owner: UserData = { id: 'u_owner', displayName: 'Arman', avatarUrl: null };
  const friend: UserData = { id: 'u_friend', displayName: 'Simran', avatarUrl: 'https://example.com/a.jpg' };

  it('detects empty state when only owner is present and builds StoryData with genres', () => {
    const ownerOnly: MemberData[] = [{ user: owner, role: 'owner', permission: 'edit' }];
    const empty = getInviteEmptyState(ownerOnly);
    assert.equal(empty.isEmpty, true);
    assert.equal(empty.title, 'No collaborators yet');

    const story = buildInviteStoryData({
      playlistId: 'pl_1',
      playlistName: 'Gedi Mix',
      songs: [
        makeSong('1', 'Born to Shine', 'Diljit Dosanjh'),
        makeSong('2', 'Softly', 'Karan Aujla'),
        makeSong('3', '295', 'Sidhu Moose Wala'),
      ],
      owner,
      members: ownerOnly,
      inviteToken: 'COL_123',
      inviteUrl: 'https://example.com/story',
    });

    assert.equal(story.playlistId, 'pl_1');
    assert.equal(story.coverUrl, 'https://example.com/1.jpg');
    assert.equal(story.owner.displayName, 'Arman');
    assert.ok(story.genres.some((g) => g.name === 'Punjabi Pop'));
    assert.ok(story.genres.some((g) => g.name === 'Punjabi Hip-Hop'));
  });

  it('claims invite with ClaimDialogPageParameters and clears empty state', () => {
    const ownerOnly: MemberData[] = [{ user: owner, role: 'owner', permission: 'edit' }];
    const params: ClaimDialogPageParameters = {
      inviteToken: 'TOK_99',
      playlistId: 'pl_1',
      requestedPermission: 'edit',
    };

    const invalid = applyCollaborationClaim(ownerOnly, friend, { ...params, inviteToken: 'WRONG' }, 'TOK_99');
    assert.equal(invalid.accepted, false);

    const claimed = applyCollaborationClaim(ownerOnly, friend, params, 'TOK_99');
    assert.equal(claimed.accepted, true);
    assert.equal(claimed.members.length, 2);
    assert.equal(claimed.members[1].role, 'editor');
    assert.equal(getInviteEmptyState(claimed.members).isEmpty, false);
  });

  it('gates feature behind playlist_collaboration_invite_enabled flag', () => {
    assert.equal(isFeatureEnabled(DEFAULT_FEATURE_FLAGS, 'playlist_collaboration_invite_enabled'), true);
    assert.equal(isFeatureEnabled({ playlist_collaboration_invite_enabled: false }, 'playlist_collaboration_invite_enabled'), false);
  });
});
