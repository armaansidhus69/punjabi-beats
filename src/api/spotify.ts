export type SpotifyImportErrorCode =
  | 'INVALID_URL'
  | 'WEB_UNSUPPORTED'
  | 'NOT_FOUND_OR_PRIVATE'
  | 'FORMAT_CHANGED'
  | 'NETWORK';

export class SpotifyImportError extends Error {
  code: SpotifyImportErrorCode;
  constructor(code: SpotifyImportErrorCode, message: string) {
    super(message);
    this.name = 'SpotifyImportError';
    this.code = code;
  }
}

export interface SpotifyTrack {
  title: string;
  artist: string;
  artists: string[];
  durationSec: number;
}

export interface SpotifyPlaylistResult {
  id: string;
  name: string;
  tracks: SpotifyTrack[];
  maybeTruncated: boolean;
}

const EMBED_TRUNCATION_THRESHOLD = 100;

/** Extracts a Spotify playlist ID from a web link or spotify:playlist: URI. */
export function parseSpotifyPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const uriMatch = trimmed.match(/^spotify:playlist:([A-Za-z0-9]{10,})$/i);
  if (uriMatch) return uriMatch[1];
  const urlMatch = trimmed.match(/^(?:https?:\/\/)?(?:open|play)\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9]{10,})(?:[/?#].*)?$/i);
  return urlMatch ? urlMatch[1] : null;
}

interface EmbedTrackItem {
  title?: string;
  subtitle?: string;
  duration?: number;
}

interface EmbedNextData {
  props?: {
    pageProps?: {
      status?: number;
      state?: {
        data?: {
          entity?: {
            type?: string;
            id?: string;
            name?: string;
            title?: string;
            trackList?: EmbedTrackItem[];
          };
        };
      };
    };
  };
}

/** Parses Spotify embed HTML (`__NEXT_DATA__`) into normalized playlist metadata and tracks. */
export function parseSpotifyEmbedHtml(html: string): SpotifyPlaylistResult {
  const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) {
    throw new SpotifyImportError(
      'FORMAT_CHANGED',
      "Spotify's playlist page format changed or could not be read.",
    );
  }

  let data: EmbedNextData;
  try {
    data = JSON.parse(match[1]) as EmbedNextData;
  } catch {
    throw new SpotifyImportError(
      'FORMAT_CHANGED',
      "Spotify's playlist page format changed or could not be read.",
    );
  }

  const pageProps = data.props?.pageProps;
  if (pageProps?.status === 404 || pageProps?.status === 403 || pageProps?.status === 401) {
    throw new SpotifyImportError(
      'NOT_FOUND_OR_PRIVATE',
      'Playlist not found or is private. Check that the Spotify playlist is public.',
    );
  }

  const entity = pageProps?.state?.data?.entity;
  if (!entity || entity.type !== 'playlist' || !Array.isArray(entity.trackList)) {
    throw new SpotifyImportError(
      'FORMAT_CHANGED',
      "Spotify's playlist page format changed or could not be read.",
    );
  }

  const tracks: SpotifyTrack[] = entity.trackList
    .map((item) => {
      const title = (item.title ?? '').replace(/\u00a0/g, ' ').trim();
      const artist = (item.subtitle ?? '').replace(/\u00a0/g, ' ').trim();
      const artists = artist ? artist.split(',').map((a) => a.trim()).filter(Boolean) : [];
      return {
        title,
        artist,
        artists,
        durationSec: Math.max(0, Math.round((item.duration ?? 0) / 1000)),
      };
    })
    .filter((t) => t.title.length > 0);

  return {
    id: entity.id ?? '',
    name: (entity.name || entity.title || 'Spotify Playlist').replace(/\u00a0/g, ' ').trim(),
    tracks,
    maybeTruncated: tracks.length >= EMBED_TRUNCATION_THRESHOLD,
  };
}

export interface FetchSpotifyOptions {
  fetchImpl?: typeof fetch;
  platformOS?: string;
  userAgent?: string;
}

export function isPlainWebEnvironment(platformOS?: string, userAgent?: string): boolean {
  const isWeb = platformOS
    ? platformOS === 'web'
    : typeof document !== 'undefined';
  if (!isWeb) return false;
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return !/Electron\//i.test(ua);
}

/** Fetches and parses a public Spotify playlist on native mobile or Electron desktop. */
export async function fetchSpotifyPlaylist(
  input: string,
  options: FetchSpotifyOptions = {},
): Promise<SpotifyPlaylistResult> {
  const id = parseSpotifyPlaylistId(input);
  if (!id) {
    throw new SpotifyImportError(
      'INVALID_URL',
      'Enter a valid public Spotify playlist link (for example, https://open.spotify.com/playlist/...).',
    );
  }

  if (isPlainWebEnvironment(options.platformOS, options.userAgent)) {
    throw new SpotifyImportError(
      'WEB_UNSUPPORTED',
      'Spotify playlist import works only in the phone or desktop app.',
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const isWeb = options.platformOS ? options.platformOS === 'web' : typeof document !== 'undefined';

  let html: string;
  if (isWeb) {
    let res: Response;
    try {
      res = await fetchImpl(`/api/spotify-playlist?id=${encodeURIComponent(id)}`);
    } catch {
      throw new SpotifyImportError('NETWORK', 'Could not reach the local desktop proxy to load this playlist.');
    }
    if (res.status === 404 || res.status === 403 || res.status === 401) {
      throw new SpotifyImportError(
        'NOT_FOUND_OR_PRIVATE',
        'Playlist not found or is private. Check that the Spotify playlist is public.',
      );
    }
    if (!res.ok) {
      throw new SpotifyImportError('NETWORK', `Could not load Spotify playlist (HTTP ${res.status}).`);
    }
    const payload = (await res.json()) as { status?: number; html?: string; error?: string };
    if (payload.status === 404 || payload.status === 403 || payload.status === 401) {
      throw new SpotifyImportError(
        'NOT_FOUND_OR_PRIVATE',
        'Playlist not found or is private. Check that the Spotify playlist is public.',
      );
    }
    if (!payload.html) {
      throw new SpotifyImportError(
        'FORMAT_CHANGED',
        payload.error || "Spotify's playlist page format changed or could not be read.",
      );
    }
    html = payload.html;
  } else {
    let res: Response;
    try {
      res = await fetchImpl(`https://open.spotify.com/embed/playlist/${encodeURIComponent(id)}`);
    } catch {
      throw new SpotifyImportError('NETWORK', 'Network error while fetching the Spotify playlist.');
    }
    if (res.status === 404 || res.status === 403 || res.status === 401) {
      throw new SpotifyImportError(
        'NOT_FOUND_OR_PRIVATE',
        'Playlist not found or is private. Check that the Spotify playlist is public.',
      );
    }
    if (!res.ok) {
      throw new SpotifyImportError('NETWORK', `Could not load Spotify playlist (HTTP ${res.status}).`);
    }
    html = await res.text();
  }

  const parsed = parseSpotifyEmbedHtml(html);
  return { ...parsed, id: parsed.id || id };
}
