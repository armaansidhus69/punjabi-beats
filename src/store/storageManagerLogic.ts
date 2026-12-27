export const LOW_DISK_THRESHOLD_BYTES = 500 * 1024 * 1024; // 500 MB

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
