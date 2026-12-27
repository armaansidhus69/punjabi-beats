import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { nonBlockingStorage } from './asyncPersistStorage';
import { collaborationInviteShareUrl } from '../api/deepLinks';
import type { Song } from '../api/saavn';
import {
  applyCollaborationClaim,
  buildInviteStoryData,
  type ClaimDialogPageParameters,
  type CollaboratorPermission,
  type MemberData,
  type StoryData,
  type UserData,
} from './collaborationInviteLogic';

export type {
  ClaimDialogPageParameters,
  CollaboratorPermission,
  CollaboratorRole,
  GenreData,
  MemberData,
  StoryData,
  UserData,
} from './collaborationInviteLogic';
export { buildInviteStoryData, extractTopGenres, getInviteEmptyState } from './collaborationInviteLogic';

export interface PlaylistCollaborationRecord {
  playlistId: string;
  inviteToken: string;
  requestedPermission: CollaboratorPermission;
  owner: UserData;
  members: MemberData[];
  declinedTokens: string[];
  updatedAt: number;
}

interface CollaborationInviteState {
  records: Record<string, PlaylistCollaborationRecord>;
  pendingClaim: ClaimDialogPageParameters | null;
  ensureInvite: (opts: {
    playlistId: string;
    playlistName: string;
    owner?: UserData;
    permission?: CollaboratorPermission;
  }) => PlaylistCollaborationRecord;
  getStoryData: (opts: {
    playlistId: string;
    playlistName: string;
    songs: Song[];
    owner?: UserData;
  }) => StoryData;
  openClaimDialog: (params: ClaimDialogPageParameters) => void;
  closeClaimDialog: () => void;
  acceptClaim: (claimant: UserData) => { accepted: boolean; reason?: string };
  declineClaim: () => void;
}

function makeInviteToken(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `COL_${Date.now().toString(36).toUpperCase()}_${rand}`;
}

const DEFAULT_OWNER: UserData = {
  id: 'local_owner',
  displayName: 'You',
  avatarUrl: null,
};

export const useCollaborationInvite = create<CollaborationInviteState>()(
  persist(
    (set, get) => ({
      records: {},
      pendingClaim: null,

      ensureInvite: ({ playlistId, playlistName, owner = DEFAULT_OWNER, permission = 'edit' }) => {
        const existing = get().records[playlistId];
        if (existing) return existing;

        const record: PlaylistCollaborationRecord = {
          playlistId,
          inviteToken: makeInviteToken(),
          requestedPermission: permission,
          owner,
          members: [{ user: owner, role: 'owner', permission: 'edit', joinedAt: Date.now() }],
          declinedTokens: [],
          updatedAt: Date.now(),
        };
        set((state) => ({
          records: { ...state.records, [playlistId]: record },
        }));
        return record;
      },

      getStoryData: ({ playlistId, playlistName, songs, owner = DEFAULT_OWNER }) => {
        const record = get().ensureInvite({ playlistId, playlistName, owner });
        const inviteUrl = collaborationInviteShareUrl({
          playlistId,
          inviteToken: record.inviteToken,
          permission: record.requestedPermission,
          playlistName,
          inviterName: record.owner.displayName,
        });
        return buildInviteStoryData({
          playlistId,
          playlistName,
          songs,
          owner: record.owner,
          members: record.members,
          inviteToken: record.inviteToken,
          inviteUrl,
        });
      },

      openClaimDialog: (params) => set({ pendingClaim: params }),

      closeClaimDialog: () => set({ pendingClaim: null }),

      acceptClaim: (claimant) => {
        const params = get().pendingClaim;
        if (!params) return { accepted: false, reason: 'No active invite.' };
        const existing = get().records[params.playlistId];
        const baseRecord: PlaylistCollaborationRecord = existing ?? {
          playlistId: params.playlistId,
          inviteToken: params.inviteToken,
          requestedPermission: params.requestedPermission,
          owner: {
            id: `inviter_${params.playlistId}`,
            displayName: params.inviterName || 'Playlist Owner',
            avatarUrl: null,
          },
          members: [
            {
              user: {
                id: `inviter_${params.playlistId}`,
                displayName: params.inviterName || 'Playlist Owner',
                avatarUrl: null,
              },
              role: 'owner',
              permission: 'edit',
            },
          ],
          declinedTokens: [],
          updatedAt: Date.now(),
        };

        const result = applyCollaborationClaim(
          baseRecord.members,
          claimant,
          params,
          existing?.inviteToken,
        );
        if (!result.accepted) {
          return { accepted: false, reason: result.reason };
        }

        set((state) => ({
          pendingClaim: null,
          records: {
            ...state.records,
            [params.playlistId]: {
              ...baseRecord,
              members: result.members,
              updatedAt: Date.now(),
            },
          },
        }));
        return { accepted: true };
      },

      declineClaim: () => {
        const params = get().pendingClaim;
        if (!params) return;
        set((state) => {
          const existing = state.records[params.playlistId];
          if (!existing) return { pendingClaim: null };
          return {
            pendingClaim: null,
            records: {
              ...state.records,
              [params.playlistId]: {
                ...existing,
                declinedTokens: [...existing.declinedTokens, params.inviteToken],
                updatedAt: Date.now(),
              },
            },
          };
        });
      },
    }),
    {
      name: 'pb-collaboration-invites-v1',
      storage: createJSONStorage(() => nonBlockingStorage),
      partialize: (state) => ({ records: state.records }),
    },
  ),
);
