export const WEB_APP_BASE_URL = 'https://armaansidhus69.github.io/punjabi-beats/app';

export type DeepLinkTarget =
  | { kind: 'song'; id: string; title: string; artist: string }
  | { kind: 'jam'; code: string }
  | { kind: 'blend_join'; code: string }
  | { kind: 'artist'; name: string }
  | { kind: 'album'; name: string }
  | {
      kind: 'collaboration_invite';
      playlistId: string;
      inviteToken: string;
      requestedPermission: 'edit' | 'view';
      playlistName?: string;
      inviterName?: string;
    };

export function songShareUrl(song: { id: string; title: string; artist?: string }): string {
  const params = new URLSearchParams({
    id: song.id,
    title: song.title,
    artist: song.artist || '',
  });
  return `${WEB_APP_BASE_URL}/song?${params.toString()}`;
}

export function jamShareUrl(code: string): string {
  const params = new URLSearchParams({ code: code.trim().toUpperCase() });
  return `${WEB_APP_BASE_URL}/jam?${params.toString()}`;
}

export function blendShareUrl(code: string): string {
  const params = new URLSearchParams({ code: code.trim().toUpperCase() });
  return `${WEB_APP_BASE_URL}/blend/join?${params.toString()}`;
}

export function artistShareUrl(name: string): string {
  const params = new URLSearchParams({ name: name.trim() });
  return `${WEB_APP_BASE_URL}/artist?${params.toString()}`;
}

export function albumShareUrl(name: string): string {
  const params = new URLSearchParams({ name: name.trim() });
  return `${WEB_APP_BASE_URL}/album?${params.toString()}`;
}

export function collaborationInviteShareUrl(opts: {
  playlistId: string;
  inviteToken: string;
  permission?: 'edit' | 'view';
  playlistName?: string;
  inviterName?: string;
}): string {
  const params = new URLSearchParams({
    playlistId: opts.playlistId,
    token: opts.inviteToken,
    permission: opts.permission ?? 'edit',
  });
  if (opts.playlistName) params.set('playlistName', opts.playlistName);
  if (opts.inviterName) params.set('inviterName', opts.inviterName);
  return `${WEB_APP_BASE_URL}/playlist/collaboration/story?${params.toString()}`;
}

function normalizeRoutePath(urlObj: URL): string {
  const raw = urlObj.protocol === 'punjabibeats:' || urlObj.protocol === 'app:'
    ? `/${urlObj.hostname}${urlObj.pathname}`
    : urlObj.pathname;
  return raw
    .replace(/^\/punjabi-beats\/app(?=\/|$)/, '')
    .replace(/^\/punjabi-beats(?=\/|$)/, '')
    .replace(/^\/+/, '')
    .toLowerCase();
}

export function parseDeepLink(rawUrl: string | null | undefined): DeepLinkTarget | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const route = normalizeRoutePath(parsed);
  const qp = parsed.searchParams;

  if (route === 'jam') {
    const code = (qp.get('code') || '').trim().toUpperCase();
    return code.length >= 4 ? { kind: 'jam', code } : null;
  }

  if (route === 'blend/join' || route === 'blend') {
    const code = (qp.get('code') || '').trim().toUpperCase();
    return code.length >= 4 ? { kind: 'blend_join', code } : null;
  }

  if (route === 'artist') {
    const name = (qp.get('name') || '').trim();
    return name ? { kind: 'artist', name } : null;
  }

  if (route === 'album') {
    const name = (qp.get('name') || '').trim();
    return name ? { kind: 'album', name } : null;
  }

  if (route === 'playlist/collaboration/story' || route === 'playlist/collaboration/claim') {
    const playlistId = (qp.get('playlistId') || '').trim();
    const inviteToken = (qp.get('token') || qp.get('inviteToken') || '').trim();
    if (!playlistId || !inviteToken) return null;
    const rawPerm = (qp.get('permission') || 'edit').trim().toLowerCase();
    const requestedPermission = rawPerm === 'view' ? 'view' : 'edit';
    const playlistName = (qp.get('playlistName') || '').trim() || undefined;
    const inviterName = (qp.get('inviterName') || '').trim() || undefined;
    return {
      kind: 'collaboration_invite',
      playlistId,
      inviteToken,
      requestedPermission,
      playlistName,
      inviterName,
    };
  }

  const songId = (qp.get('songId') || qp.get('id') || '').trim();
  const title = (qp.get('title') || '').trim();
  const artist = (qp.get('artist') || '').trim();
  if (route === 'song' || songId) {
    if (!songId && !title) return null;
    return { kind: 'song', id: songId, title, artist };
  }

  return null;
}
