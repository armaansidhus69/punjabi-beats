export type SpotifyImportErrorCode =
  | 'INVALID_URL'
  | 'WEB_UNSUPPORTED'
  | 'NOT_FOUND_OR_PRIVATE'
  | 'FORMAT_CHANGED'
  | 'NETWORK';

export type SpotifyResourceKind = 'playlist' | 'album';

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
  album?: string;
  isExplicit?: boolean;
}

export interface SpotifyPlaylistResult {
  id: string;
  kind?: SpotifyResourceKind;
  name: string;
  tracks: SpotifyTrack[];
  maybeTruncated: boolean;
}

const EMBED_TRUNCATION_THRESHOLD = 100;
const PATHFINDER_URL = 'https://api-partner.spotify.com/pathfinder/v1/query';
const FETCH_PLAYLIST_HASH = '19ff1327c29e99c208c86d7a9d8f1929cfdf3d3202a0ff4253c821f1901aa94d';

/** Extracts kind (`playlist` | `album`) and ID from a Spotify URL or URI. */
export function parseSpotifyResource(input: string): { kind: SpotifyResourceKind; id: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const uriMatch = trimmed.match(/^spotify:(playlist|album):([A-Za-z0-9]{10,})$/i);
  if (uriMatch) {
    return { kind: uriMatch[1].toLowerCase() as SpotifyResourceKind, id: uriMatch[2] };
  }
  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:open|play)\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album)\/([A-Za-z0-9]{10,})(?:[/?#].*)?$/i,
  );
  if (!urlMatch) return null;
  return { kind: urlMatch[1].toLowerCase() as SpotifyResourceKind, id: urlMatch[2] };
}

/** Extracts a Spotify playlist ID from a web link or spotify:playlist: URI. */
export function parseSpotifyPlaylistId(input: string): string | null {
  const res = parseSpotifyResource(input);
  return res && res.kind === 'playlist' ? res.id : null;
}

interface EmbedTrackItem {
  title?: string;
  subtitle?: string;
  duration?: number;
  isExplicit?: boolean;
}

interface EmbedNextData {
  props?: {
    pageProps?: {
      status?: number;
      settings?: { session?: { accessToken?: string } };
      state?: {
        settings?: { session?: { accessToken?: string } };
        data?: {
          entity?: {
            type?: string;
            id?: string;
            name?: string;
            title?: string;
            totalTracks?: number;
            trackList?: EmbedTrackItem[];
          };
        };
      };
    };
  };
}

interface ParsedEmbedInternal extends SpotifyPlaylistResult {
  pageToken: string | null;
  totalTracks: number;
}

function splitArtists(raw: string): string[] {
  return raw ? raw.split(',').map((a) => a.trim()).filter(Boolean) : [];
}

function parseSpotifyEmbedInternal(html: string): ParsedEmbedInternal {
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
      'Playlist not found or is private. Check that the Spotify link is public.',
    );
  }

  const entity = pageProps?.state?.data?.entity;
  if (
    !entity ||
    (entity.type !== 'playlist' && entity.type !== 'album') ||
    !Array.isArray(entity.trackList)
  ) {
    throw new SpotifyImportError(
      'FORMAT_CHANGED',
      "Spotify's playlist page format changed or could not be read.",
    );
  }

  const albumName = entity.type === 'album' ? (entity.name || entity.title || '').replace(/\u00a0/g, ' ').trim() : '';
  const tracks: SpotifyTrack[] = entity.trackList
    .map((item) => {
      const title = (item.title ?? '').replace(/\u00a0/g, ' ').trim();
      const artist = (item.subtitle ?? '').replace(/\u00a0/g, ' ').trim();
      const track: SpotifyTrack = {
        title,
        artist,
        artists: splitArtists(artist),
        durationSec: Math.max(0, Math.round((item.duration ?? 0) / 1000)),
      };
      if (albumName) track.album = albumName;
      if (typeof item.isExplicit === 'boolean') track.isExplicit = item.isExplicit;
      return track;
    })
    .filter((t) => t.title.length > 0);

  const totalTracks = Number(entity.totalTracks) || 0;
  const pageToken =
    pageProps?.state?.settings?.session?.accessToken ??
    pageProps?.settings?.session?.accessToken ??
    null;

  return {
    id: entity.id ?? '',
    kind: entity.type,
    name: (entity.name || entity.title || 'Spotify Playlist').replace(/\u00a0/g, ' ').trim(),
    tracks,
    maybeTruncated:
      totalTracks > tracks.length || tracks.length >= EMBED_TRUNCATION_THRESHOLD,
    pageToken,
    totalTracks,
  };
}

/** Parses Spotify embed HTML (`__NEXT_DATA__`) into normalized playlist/album metadata and tracks. */
export function parseSpotifyEmbedHtml(html: string): SpotifyPlaylistResult {
  const { id, name, tracks, maybeTruncated } = parseSpotifyEmbedInternal(html);
  return { id, name, tracks, maybeTruncated };
}

interface PathfinderResponse {
  data?: {
    playlistV2?: { content?: PathfinderContent };
    album?: { tracks?: PathfinderContent };
    albumUnion?: { tracks?: PathfinderContent };
  };
}

interface PathfinderContent {
  totalCount?: number;
  items?: Array<{
    itemV2?: { data?: PathfinderTrackData };
    name?: string;
    artists?: { items?: Array<{ profile?: { name?: string }; name?: string }> } | Array<{ name?: string }>;
    duration?: { totalMilliseconds?: number };
    albumOfTrack?: { name?: string };
    contentRating?: { label?: string };
    isExplicit?: boolean;
  }>;
}

interface PathfinderTrackData {
  name?: string;
  artists?: { items?: Array<{ profile?: { name?: string }; name?: string }> } | Array<{ name?: string }>;
  duration?: { totalMilliseconds?: number };
  trackDuration?: { totalMilliseconds?: number };
  albumOfTrack?: { name?: string };
  contentRating?: { label?: string };
  isExplicit?: boolean;
}

export interface PagingRetryOptions {
  sleepFn?: (ms: number) => Promise<void>;
  refreshTokenFn?: () => Promise<string | null>;
}

const defaultPagingSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function extractEmbedTokenFromHtml(html: string): string | null {
  try {
    const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match) return null;
    const data = JSON.parse(match[1]) as EmbedNextData;
    const pageProps = data?.props?.pageProps;
    return pageProps?.state?.settings?.session?.accessToken || pageProps?.settings?.session?.accessToken || null;
  } catch {
    return null;
  }
}

/** Best-effort paging past 100 tracks via Spotify's Pathfinder GraphQL endpoint using the embed token. */
export async function fetchRemainingSpotifyTracks(
  kind: SpotifyResourceKind,
  id: string,
  token: string,
  startOffset: number,
  fetchImpl: typeof fetch = fetch,
  options: PagingRetryOptions = {},
): Promise<SpotifyTrack[]> {
  const out: SpotifyTrack[] = [];
  let offset = startOffset;
  let activeToken = token;
  const sleepFn = options.sleepFn ?? defaultPagingSleep;

  const refreshEmbedToken = async (): Promise<string | null> => {
    if (options.refreshTokenFn) return options.refreshTokenFn();
    try {
      const embedRes = await fetchImpl(`https://open.spotify.com/embed/${kind}/${encodeURIComponent(id)}`);
      if (!embedRes.ok) return null;
      return extractEmbedTokenFromHtml(await embedRes.text());
    } catch {
      return null;
    }
  };

  for (let page = 0; page < 50; page++) {
    const variables = JSON.stringify({ uri: `spotify:${kind}:${id}`, offset, limit: 100 });
    const extensions = JSON.stringify({ persistedQuery: { version: 1, sha256Hash: FETCH_PLAYLIST_HASH } });
    const url = `${PATHFINDER_URL}?operationName=${encodeURIComponent(kind === 'album' ? 'fetchAlbum' : 'fetchPlaylist')}&variables=${encodeURIComponent(variables)}&extensions=${encodeURIComponent(extensions)}`;

    let res: Response | null = null;
    let rateAttempts = 0;
    let refreshedAuth = false;

    while (true) {
      let attemptRes: Response;
      try {
        attemptRes = await fetchImpl(url, {
          headers: {
            Authorization: `Bearer ${activeToken}`,
            'App-platform': 'WebPlayer',
            Accept: 'application/json',
          },
        });
      } catch {
        res = null;
        break;
      }

      if (attemptRes.status === 429) {
        rateAttempts++;
        if (rateAttempts >= 3) {
          res = null;
          break;
        }
        const raRaw = attemptRes.headers?.get?.('retry-after');
        const raSec = raRaw ? Number.parseFloat(raRaw) : 0;
        const waitSec = Number.isFinite(raSec) && raSec > 0 ? raSec : 0;
        await sleepFn((waitSec + 1) * 1000);
        continue;
      }

      if ((attemptRes.status === 401 || attemptRes.status === 403) && !refreshedAuth) {
        refreshedAuth = true;
        const freshToken = await refreshEmbedToken();
        if (freshToken) {
          activeToken = freshToken;
          continue;
        }
        res = null;
        break;
      }

      res = attemptRes;
      break;
    }

    if (!res || !res.ok) {
      if (res && (res.status === 400 || res.status === 404)) {
        // Spotify may have rotated its Pathfinder persisted query hash; caller falls back to embed tracks or CSV import.
        throw new SpotifyImportError(
          'FORMAT_CHANGED',
          'Spotify changed its playlist API format. Use CSV import (Exportify) for full playlists.',
        );
      }
      break;
    }

    let body: PathfinderResponse;
    try {
      body = (await res.json()) as PathfinderResponse;
    } catch {
      break;
    }

    const content =
      body?.data?.playlistV2?.content ||
      body?.data?.album?.tracks ||
      body?.data?.albumUnion?.tracks;
    const items = content?.items;
    if (!Array.isArray(items) || !items.length) break;

    for (const item of items) {
      const d = (item?.itemV2?.data ?? item) as PathfinderTrackData;
      const title = (d?.name ?? '').replace(/\u00a0/g, ' ').trim();
      if (!title) continue;
      const rawArtists = (Array.isArray(d?.artists) ? d.artists : d?.artists?.items ?? []) as Array<{
        profile?: { name?: string };
        name?: string;
      }>;
      const artistList = rawArtists
        .map((a) => (a?.profile?.name ?? a?.name ?? '').replace(/\u00a0/g, ' ').trim())
        .filter(Boolean);
      const durMs = d?.trackDuration?.totalMilliseconds ?? d?.duration?.totalMilliseconds ?? 0;
      const track: SpotifyTrack = {
        title,
        artist: artistList.join(', '),
        artists: artistList,
        durationSec: Math.max(0, Math.round(durMs / 1000)),
      };
      const alb = (d?.albumOfTrack?.name ?? '').replace(/\u00a0/g, ' ').trim();
      if (alb) track.album = alb;
      if (d?.contentRating?.label === 'EXPLICIT' || typeof d?.isExplicit === 'boolean') {
        track.isExplicit = Boolean(d?.contentRating?.label === 'EXPLICIT' || d?.isExplicit);
      }
      out.push(track);
    }

    const total = Number(content?.totalCount) || 0;
    offset += items.length;
    if (total && offset >= total) break;
  }

  return out;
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

/** Fetches and parses a public Spotify playlist or album on native mobile or Electron desktop. */
export async function fetchSpotifyPlaylist(
  input: string,
  options: FetchSpotifyOptions = {},
): Promise<SpotifyPlaylistResult> {
  const resource = parseSpotifyResource(input);
  if (!resource) {
    throw new SpotifyImportError(
      'INVALID_URL',
      'Enter a valid public Spotify playlist or album link (for example, https://open.spotify.com/playlist/...).',
    );
  }
  const { kind, id } = resource;

  if (isPlainWebEnvironment(options.platformOS, options.userAgent)) {
    throw new SpotifyImportError(
      'WEB_UNSUPPORTED',
      'Spotify link import works only in the phone or desktop app (use CSV import on web).',
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const isWeb = options.platformOS ? options.platformOS === 'web' : typeof document !== 'undefined';

  let html: string;
  let proxyExtraTracks: SpotifyTrack[] | undefined;

  if (isWeb) {
    let res: Response;
    try {
      res = await fetchImpl(`/api/spotify-playlist?id=${encodeURIComponent(id)}&kind=${encodeURIComponent(kind)}`);
    } catch {
      throw new SpotifyImportError('NETWORK', 'Could not reach the local desktop proxy to load this link.');
    }
    if (res.status === 404 || res.status === 403 || res.status === 401) {
      throw new SpotifyImportError(
        'NOT_FOUND_OR_PRIVATE',
        'Playlist or album not found or is private. Check that the link is public.',
      );
    }
    if (!res.ok) {
      throw new SpotifyImportError('NETWORK', `Could not load Spotify link (HTTP ${res.status}).`);
    }
    const payload = (await res.json()) as {
      status?: number;
      html?: string;
      extraTracks?: SpotifyTrack[];
      error?: string;
    };
    if (payload.status === 404 || payload.status === 403 || payload.status === 401) {
      throw new SpotifyImportError(
        'NOT_FOUND_OR_PRIVATE',
        'Playlist or album not found or is private. Check that the link is public.',
      );
    }
    if (payload.status === 429) {
      throw new SpotifyImportError(
        'NETWORK',
        'Spotify rate limited this request (HTTP 429). Wait a minute and try again.',
      );
    }
    if (payload.status && payload.status >= 400) {
      throw new SpotifyImportError('NETWORK', `Could not load Spotify link (HTTP ${payload.status}).`);
    }
    if (!payload.html) {
      throw new SpotifyImportError(
        'FORMAT_CHANGED',
        payload.error || "Spotify's page format changed or could not be read.",
      );
    }
    html = payload.html;
    proxyExtraTracks = Array.isArray(payload.extraTracks) ? payload.extraTracks : undefined;
  } else {
    let res: Response;
    try {
      res = await fetchImpl(`https://open.spotify.com/embed/${kind}/${encodeURIComponent(id)}`);
    } catch {
      throw new SpotifyImportError('NETWORK', 'Network error while fetching from Spotify.');
    }
    if (res.status === 404 || res.status === 403 || res.status === 401) {
      throw new SpotifyImportError(
        'NOT_FOUND_OR_PRIVATE',
        'Playlist or album not found or is private. Check that the link is public.',
      );
    }
    if (res.status === 429) {
      throw new SpotifyImportError(
        'NETWORK',
        'Spotify rate limited this request (HTTP 429). Wait a minute and try again.',
      );
    }
    if (!res.ok) {
      throw new SpotifyImportError('NETWORK', `Could not load Spotify link (HTTP ${res.status}).`);
    }
    html = await res.text();
  }

  const parsed = parseSpotifyEmbedInternal(html);
  let tracks = parsed.tracks;

  if (proxyExtraTracks && proxyExtraTracks.length > 0) {
    tracks = [...tracks, ...proxyExtraTracks];
  } else if (
    !isWeb &&
    parsed.pageToken &&
    (parsed.totalTracks > tracks.length || tracks.length >= EMBED_TRUNCATION_THRESHOLD)
  ) {
    const extra = await fetchRemainingSpotifyTracks(kind, id, parsed.pageToken, tracks.length, fetchImpl);
    if (extra.length > 0) tracks = [...tracks, ...extra];
  }

  const maybeTruncated =
    parsed.totalTracks > 0
      ? tracks.length < parsed.totalTracks
      : tracks.length === EMBED_TRUNCATION_THRESHOLD;

  return {
    id: parsed.id || id,
    kind,
    name: parsed.name,
    tracks,
    maybeTruncated,
  };
}
