export type LyricsStatus = 'idle' | 'loading' | 'synced' | 'plain' | 'not_found' | 'offline';

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsEngineState {
  status: LyricsStatus;
  lines: LyricLine[];
  activeIndex: number;
  offsetMs: number;
  error?: string;
}

export interface TrackFingerprintInput {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
}

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\u0A00-\u0A7F\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTrackFingerprint(track: TrackFingerprintInput): string {
  const title = normalizeText(track.title || '');
  const artist = normalizeText(track.artist || '');
  const dur = Math.round(track.durationSec || 0);
  return `${title}::${artist}::${dur}`;
}

export function isDurationWithinTolerance(
  candidateSec: number | undefined,
  targetSec: number | undefined,
  toleranceSec = 3,
): boolean {
  if (!candidateSec || !targetSec || candidateSec <= 0 || targetSec <= 0) return true;
  return Math.abs(candidateSec - targetSec) <= toleranceSec;
}

export function parseLrcWithOffset(lrcText: string): { lines: LyricLine[]; offsetMs: number } {
  const lines: LyricLine[] = [];
  let offsetMs = 0;
  const rawLines = lrcText.split(/\r?\n/);

  for (const raw of rawLines) {
    const offsetMatch = raw.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (offsetMatch) {
      offsetMs = Number(offsetMatch[1]) || 0;
      continue;
    }

    const timestamps: number[] = [];
    const tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    let match: RegExpExecArray | null;
    let lastIndex = 0;
    while ((match = tagRe.exec(raw)) !== null) {
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const ms = fracRaw.length === 3 ? Number(fracRaw) : Number(fracRaw) * 10;
      timestamps.push(min * 60_000 + sec * 1000 + ms);
      lastIndex = tagRe.lastIndex;
    }

    if (timestamps.length === 0) continue;
    const text = raw.slice(lastIndex).trim();
    for (const timeMs of timestamps) {
      lines.push({ timeMs, text });
    }
  }

  lines.sort((a, b) => a.timeMs - b.timeMs);
  return { lines, offsetMs };
}

export function findActiveLyricIndex(
  lines: LyricLine[],
  currentTimeMs: number,
  offsetMs = 0,
): number {
  if (lines.length === 0) return -1;
  const target = currentTimeMs + offsetMs;
  if (target < lines[0].timeMs) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
