export interface AppUpdateInfo {
  versionName: string;
  apkUrl: string;
  apkName: string;
  releaseNotes: string;
  sizeBytes: number;
}

interface GitHubAssetDto {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

interface GitHubReleaseDto {
  tag_name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubAssetDto[];
}

export const LATEST_RELEASE_URL =
  'https://api.github.com/repos/armaansidhus69/punjabi-beats/releases/latest';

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

export async function fetchLatestRelease(
  currentVersion: string,
): Promise<AppUpdateInfo | null> {
  try {
    const res = await fetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const release = (await res.json()) as GitHubReleaseDto;
    if (release.draft || release.prerelease) return null;
    const tag = normalizeVersionTag(release.tag_name ?? '');
    if (!tag || !isNewerVersion(tag, currentVersion)) return null;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apkAsset = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.apk') &&
        typeof a.browser_download_url === 'string' &&
        a.browser_download_url.length > 0,
    );
    if (!apkAsset || !apkAsset.browser_download_url || !apkAsset.name) return null;
    return {
      versionName: tag,
      apkUrl: apkAsset.browser_download_url,
      apkName: apkAsset.name,
      releaseNotes: (release.body ?? '').trim(),
      sizeBytes: typeof apkAsset.size === 'number' ? apkAsset.size : 0,
    };
  } catch {
    return null;
  }
}
