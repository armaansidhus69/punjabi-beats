export const LOW_DISK_THRESHOLD_BYTES = 500 * 1024 * 1024; // 500 MB

export type CacheLimitMb = 500 | 1024 | 2048 | 0;

export const CACHE_LIMIT_OPTIONS: { mb: CacheLimitMb; label: string }[] = [
  { mb: 500, label: '500 MB' },
  { mb: 1024, label: '1 GB' },
  { mb: 2048, label: '2 GB' },
  { mb: 0, label: 'Unlimited' },
];

export function isOverCacheLimit(cacheBytes: number, limitMb: CacheLimitMb): boolean {
  if (!limitMb || limitMb <= 0) return false;
  return cacheBytes > limitMb * 1024 * 1024;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return value >= 100 ? `${Math.round(value)} ${units[unitIdx]}` : `${value.toFixed(1)} ${units[unitIdx]}`;
}

export function isLowDiskSpace(
  freeBytes: number | null | undefined,
  thresholdBytes = LOW_DISK_THRESHOLD_BYTES,
): boolean {
  if (typeof freeBytes !== 'number' || !Number.isFinite(freeBytes) || freeBytes < 0) {
    return false;
  }
  return freeBytes < thresholdBytes;
}
