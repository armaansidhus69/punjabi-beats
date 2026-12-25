import { createRequestId, logger } from '../utils/logger.ts';

export type UpdatePlatform = 'android' | 'ios' | 'windows' | 'web' | 'macos' | 'linux';

export interface AppUpdateInfo {
  versionName: string;
  apkUrl: string;
  apkName: string;
  releaseNotes: string;
  sizeBytes: number;
  downloadUrl?: string;
  assetName?: string;
  releaseUrl?: string;
}

export type ReleaseCheckResult =
  | { status: 'update_available'; info: AppUpdateInfo }
  | { status: 'up_to_date' }
  | { status: 'error'; message: string };

interface GitHubAssetDto {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

interface GitHubReleaseDto {
  tag_name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubAssetDto[];
}

export const LATEST_RELEASE_URL =
  'https://api.github.com/repos/armaansidhus69/punjabi-beats/releases/latest';

const LATEST_RELEASE_PAGE_URL =
  'https://github.com/armaansidhus69/punjabi-beats/releases/latest';

export function normalizeVersionTag(tag: string): string {
  return tag.trim().replace(/^v/i, '');
}

function parseVersionParts(version: string): number[] {
  const core = normalizeVersionTag(version).split('-')[0] ?? '';
  if (!core) return [];
  const parts = core.split('.').map((p) => Number.parseInt(p.trim(), 10));
  return parts.some((n) => Number.isNaN(n)) ? [] : parts;
}

export function isNewerVersion(remoteTag: string, currentVersion: string): boolean {
  const remoteParts = parseVersionParts(remoteTag);
  const currentParts = parseVersionParts(currentVersion);
  if (remoteParts.length === 0 || currentParts.length === 0) return false;
  const maxLen = Math.max(remoteParts.length, currentParts.length);
  for (let i = 0; i < maxLen; i++) {
    const r = remoteParts[i] ?? 0;
    const c = currentParts[i] ?? 0;
    if (r !== c) return r > c;
  }
  return false;
}

function safeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return undefined;
  return trimmed;
}

type ValidGitHubAsset = Required<Pick<GitHubAssetDto, 'name' | 'browser_download_url'>> & GitHubAssetDto;

function isValidAsset(asset: GitHubAssetDto): asset is ValidGitHubAsset {
  return (
    typeof asset.name === 'string' &&
    asset.name.trim().length > 0 &&
    Boolean(safeHttpsUrl(asset.browser_download_url))
  );
}

function findAssetByExtensions(
  assets: GitHubAssetDto[],
  extensions: readonly string[],
): ValidGitHubAsset | undefined {
  for (const ext of extensions) {
    for (const a of assets) {
      if (isValidAsset(a) && a.name.toLowerCase().endsWith(ext)) {
        return a;
      }
    }
  }
  return undefined;
}

function getPlatformExtensions(platform: Exclude<UpdatePlatform, 'android'>): readonly string[] {
  switch (platform) {
    case 'windows':
    case 'web':
      return ['.exe', '.msi'];
    case 'macos':
      return ['.dmg', '.pkg'];
    case 'linux':
      return ['.appimage', '.deb'];
    case 'ios':
      return ['.ipa'];
  }
}

export function parseReleaseFeatures(releaseNotes: string): string[] {
  const lines = releaseNotes.split(/\r?\n/);
  const features: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^#{1,6}\s*/.test(trimmed)) continue;
    if (/^[-*_]{3,}$/.test(trimmed)) continue;

    const cleaned = trimmed
      .replace(/\*\*/g, '')
      .replace(/__/g, '')
      .replace(/`/g, '')
      .trim();

    if (!cleaned) continue;
    if (/^(?:what'?s\s+new|top\s+features|features|changelog|release\s+notes)\s*:?$/i.test(cleaned)) {
      continue;
    }

    const stripped = cleaned
      .replace(/^(?:[-*•+]+|\d+[.)])\s+/, '')
      .trim();

    if (!stripped) continue;
    if (/^full\s+changelog\s*:/i.test(stripped) || /^https?:\/\//i.test(stripped)) continue;
    features.push(stripped);
  }

  return features.length > 0
    ? features.slice(0, 8)
    : ['Performance improvements and bug fixes'];
}

export async function fetchLatestReleaseStatus(
  currentVersion: string,
  platform: UpdatePlatform = 'android',
  signal?: AbortSignal,
): Promise<ReleaseCheckResult> {
  try {
    if (signal?.aborted) {
      return { status: 'error', message: 'Update check cancelled.' };
    }

    const res = await fetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    });
    if (!res.ok) {
      const message =
        res.status === 403 || res.status === 429
          ? 'GitHub rate limit reached. Please try again later.'
          : `Update check failed (HTTP ${res.status}).`;
      logger.warn('update', 'release_check.http_error', {
        context: { status: res.status, platform, currentVersion },
      });
      return { status: 'error', message };
    }

    const release = (await res.json()) as GitHubReleaseDto;
    if (release.draft || release.prerelease) {
      return { status: 'up_to_date' };
    }

    const tag = normalizeVersionTag(release.tag_name ?? '');
    if (!tag || !isNewerVersion(tag, currentVersion)) {
      return { status: 'up_to_date' };
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apkAsset = findAssetByExtensions(assets, ['.apk']);
    const releaseUrl = safeHttpsUrl(release.html_url);
    const releaseNotes = (release.body ?? '').trim();

    if (platform === 'android') {
      if (!apkAsset) {
        return { status: 'up_to_date' };
      }
      return {
        status: 'update_available',
        info: {
          versionName: tag,
          apkUrl: apkAsset.browser_download_url,
          apkName: apkAsset.name,
          releaseNotes,
          sizeBytes: typeof apkAsset.size === 'number' ? apkAsset.size : 0,
          downloadUrl: apkAsset.browser_download_url,
          assetName: apkAsset.name,
          releaseUrl,
        },
      };
    }

    const platformAsset = findAssetByExtensions(assets, getPlatformExtensions(platform));
    const downloadUrl = platformAsset?.browser_download_url ?? releaseUrl ?? LATEST_RELEASE_PAGE_URL;

    return {
      status: 'update_available',
      info: {
        versionName: tag,
        apkUrl: apkAsset?.browser_download_url ?? '',
        apkName: apkAsset?.name ?? '',
        releaseNotes,
        sizeBytes: typeof platformAsset?.size === 'number' ? platformAsset.size : 0,
        downloadUrl,
        assetName: platformAsset?.name,
        releaseUrl: releaseUrl ?? LATEST_RELEASE_PAGE_URL,
      },
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return { status: 'error', message: 'Update check cancelled.' };
    }
    logger.warn('update', 'release_check.failed', {
      requestId: createRequestId('upd'),
      context: { platform, currentVersion },
      error: err,
    });
    return {
      status: 'error',
      message:
        err instanceof Error && err.message
          ? err.message
          : 'Could not check for updates. Please try again.',
    };
  }
}

export async function fetchLatestRelease(
  currentVersion: string,
  platform: UpdatePlatform = 'android',
): Promise<AppUpdateInfo | null> {
  const result = await fetchLatestReleaseStatus(currentVersion, platform);
  return result.status === 'update_available' ? result.info : null;
}
