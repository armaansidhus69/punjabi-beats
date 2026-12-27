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
    title: song.title,
    artist: song.artist || '',
  });
  return `${WEB_APP_BASE_URL}/track/${encodeURIComponent(song.id)}?${params.toString()}`;
}

export function jamShareUrl(code: string): string {
  return `${WEB_APP_BASE_URL}/jam/${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function blendShareUrl(code: string): string {
  return `${WEB_APP_BASE_URL}/blend/${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function artistShareUrl(name: string): string {
  return `${WEB_APP_BASE_URL}/artist/${encodeURIComponent(name.trim())}`;
}

export function albumShareUrl(name: string): string {
  return `${WEB_APP_BASE_URL}/album/${encodeURIComponent(name.trim())}`;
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

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

export function parseDeepLink(rawUrl: string | null | undefined): DeepLinkTarget | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();

  // Spotify-style colon URI: punjabeats:track:<id>, punjabibeats:artist:<name>, etc.
  const colonMatch = trimmed.match(/^punjabibeats:(track|song|artist|album|jam|blend):(.+)$/i);
  if (colonMatch) {
    const kind = colonMatch[1].toLowerCase();
    const value = safeDecode(colonMatch[2]).trim();
    if (!value) return null;
    if (kind === 'track' || kind === 'song') return { kind: 'song', id: value, title: '', artist: '' };
    if (kind === 'artist') return { kind: 'artist', name: value };
    if (kind === 'album') return { kind: 'album', name: value };
    if (kind === 'jam') {
      const code = value.toUpperCase();
      return code.length >= 4 ? { kind: 'jam', code } : null;
    }
    if (kind === 'blend') {
      const code = value.toUpperCase();
      return code.length >= 4 ? { kind: 'blend_join', code } : null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const route = normalizeRoutePath(parsed);
  const segments = route.split('/').filter(Boolean);
  const head = segments[0] ?? '';
  const tail = segments.slice(1).join('/');
  const qp = parsed.searchParams;

  if (head === 'jam') {
    const code = (safeDecode(tail) || qp.get('code') || '').trim().toUpperCase();
    return code.length >= 4 ? { kind: 'jam', code } : null;
  }

  if (head === 'blend') {
    const pathCode = segments[1] === 'join' ? (segments[2] ?? '') : (segments[1] ?? '');
    const code = (safeDecode(pathCode) || qp.get('code') || '').trim().toUpperCase();
    return code.length >= 4 ? { kind: 'blend_join', code } : null;
  }

  if (head === 'artist') {
    const name = (safeDecode(tail) || qp.get('name') || '').trim();
    return name ? { kind: 'artist', name } : null;
  }

  if (head === 'album') {
    const name = (safeDecode(tail) || qp.get('name') || '').trim();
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

  const pathSongId = head === 'track' || head === 'song' ? safeDecode(tail).trim() : '';
  const songId = pathSongId || (qp.get('songId') || qp.get('id') || '').trim();
  const title = (qp.get('title') || '').trim();
  const artist = (qp.get('artist') || '').trim();
  if (head === 'track' || head === 'song' || songId) {
    if (!songId && !title) return null;
    return { kind: 'song', id: songId, title, artist };
  }

  return null;
}
