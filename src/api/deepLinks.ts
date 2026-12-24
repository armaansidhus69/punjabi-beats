export const WEB_APP_BASE_URL = 'https://armaansidhus69.github.io/punjabi-beats/app';

export type DeepLinkTarget =
  | { kind: 'song'; id: string; title: string; artist: string }
  | { kind: 'jam'; code: string }
  | { kind: 'artist'; name: string }
  | { kind: 'album'; name: string };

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

export function artistShareUrl(name: string): string {
  const params = new URLSearchParams({ name: name.trim() });
  return `${WEB_APP_BASE_URL}/artist?${params.toString()}`;
}

export function albumShareUrl(name: string): string {
  const params = new URLSearchParams({ name: name.trim() });
  return `${WEB_APP_BASE_URL}/album?${params.toString()}`;
}

function normalizeRoutePath(urlObj: URL): string {
  const raw = urlObj.protocol === 'punjabibeats:'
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

  if (route === 'artist') {
    const name = (qp.get('name') || '').trim();
    return name ? { kind: 'artist', name } : null;
  }

  if (route === 'album') {
    const name = (qp.get('name') || '').trim();
    return name ? { kind: 'album', name } : null;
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
