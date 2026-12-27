import type { Song } from '../api/saavn.ts';

export type CollaboratorRole = 'owner' | 'editor' | 'viewer';
export type CollaboratorPermission = 'edit' | 'view';

export interface UserData {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface MemberData {
  user: UserData;
  role: CollaboratorRole;
  permission: CollaboratorPermission;
  joinedAt?: number;
}

export interface GenreData {
  name: string;
  count: number;
  percentage: number;
}

export interface StoryData {
  playlistId: string;
  playlistName: string;
  coverUrl: string | null;
  songCount: number;
  inviteToken: string;
  inviteUrl: string;
  owner: UserData;
  members: MemberData[];
  genres: GenreData[];
}

export interface ClaimDialogPageParameters {
  inviteToken: string;
  playlistId: string;
  requestedPermission: CollaboratorPermission;
  playlistName?: string;
  inviterName?: string;
}

export interface InviteEmptyState {
  isEmpty: boolean;
  title: string;
  subtitle: string;
}

const GENRE_HINTS: Array<{ genre: string; pattern: RegExp }> = [
  { genre: 'Punjabi Pop', pattern: /\b(diljit|karan aujla|ap dhillon|gurinder|shubh|nimrat|ammy)\b/i },
  { genre: 'Punjabi Hip-Hop', pattern: /\b(sidhu|moose wala|otaal|arjan|bohemia|raf|badshah|divine|hip[- ]?hop|trap)\b/i },
  { genre: 'Bollywood', pattern: /\b(arijit|pritam|atif|shreya|jubin|bollywood|romance)\b/i },
  { genre: 'Lo-Fi & Chill', pattern: /\b(lofi|lo-fi|chill|acoustic|unplugged|soft)\b/i },
  { genre: 'Global Pop', pattern: /\b(weeknd|taylor|drake|billie|pop|dance)\b/i },
];

export function extractTopGenres(songs: Song[], maxGenres = 4): GenreData[] {
  if (!songs.length) {
    return [{ name: 'Punjabi Beats', count: 0, percentage: 100 }];
  }

  const counts = new Map<string, number>();
  for (const song of songs) {
    const haystack = `${song.title} ${song.artist} ${song.album}`;
    let matched = false;
    for (const hint of GENRE_HINTS) {
      if (hint.pattern.test(haystack)) {
        counts.set(hint.genre, (counts.get(hint.genre) ?? 0) + 1);
        matched = true;
      }
    }
    if (!matched) {
      counts.set('Punjabi', (counts.get('Punjabi') ?? 0) + 1);
    }
  }

  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxGenres);

  const total = sorted.reduce((sum, [, c]) => sum + c, 0) || 1;
  return sorted.map(([name, count]) => ({
    name,
    count,
    percentage: Math.round((count / total) * 100),
  }));
}

export function getInviteEmptyState(members: MemberData[]): InviteEmptyState {
  const collaborators = members.filter((m) => m.role !== 'owner');
  if (collaborators.length === 0) {
    return {
      isEmpty: true,
      title: 'No collaborators yet',
      subtitle: 'Invite friends so they can add, reorder, and listen to songs together.',
    };
  }
  return {
    isEmpty: false,
    title: `${collaborators.length} ${collaborators.length === 1 ? 'collaborator' : 'collaborators'}`,
    subtitle: 'Everyone with edit access can update this playlist.',
  };
}

export function buildInviteStoryData(input: {
  playlistId: string;
  playlistName: string;
  songs: Song[];
  owner: UserData;
  members: MemberData[];
  inviteToken: string;
  inviteUrl: string;
}): StoryData {
  const coverUrl = input.songs.find((s) => Boolean(s.artwork))?.artwork ?? null;
  return {
    playlistId: input.playlistId,
    playlistName: input.playlistName,
    coverUrl,
    songCount: input.songs.length,
    inviteToken: input.inviteToken,
    inviteUrl: input.inviteUrl,
    owner: input.owner,
    members: input.members,
    genres: extractTopGenres(input.songs),
  };
}

export function applyCollaborationClaim(
  members: MemberData[],
  claimant: UserData,
  params: ClaimDialogPageParameters,
  expectedToken?: string,
): { accepted: boolean; reason?: string; members: MemberData[] } {
  if (!params.inviteToken.trim()) {
    return { accepted: false, reason: 'Missing invite token.', members };
  }
  if (expectedToken && expectedToken !== params.inviteToken) {
    return { accepted: false, reason: 'Invite token is invalid or expired.', members };
  }
  const existingIdx = members.findIndex((m) => m.user.id === claimant.id);
  const role: CollaboratorRole = params.requestedPermission === 'edit' ? 'editor' : 'viewer';
  if (existingIdx >= 0) {
    if (members[existingIdx].role === 'owner') {
      return { accepted: true, members };
    }
    const next = [...members];
    next[existingIdx] = {
      ...next[existingIdx],
      role,
      permission: params.requestedPermission,
      joinedAt: next[existingIdx].joinedAt ?? Date.now(),
    };
    return { accepted: true, members: next };
  }
  return {
    accepted: true,
    members: [
      ...members,
      {
        user: claimant,
        role,
        permission: params.requestedPermission,
        joinedAt: Date.now(),
      },
    ],
  };
}
