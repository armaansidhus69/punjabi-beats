import type { LyricLine } from './lyricsEngineLogic';

export type BestPartSource = 'lyrics' | 'fallback';

export interface BestPartStart {
  startMs: number;
  source: BestPartSource;
}

const SKIP_HEAD_MS = 5_000;
const SKIP_TAIL_MS = 30_000;
const MIN_SONG_MS = 60_000;
const FALLBACK_SHARE = 0.3;
const FALLBACK_MIN_MS = 20_000;
const FALLBACK_UNKNOWN_MS = 45_000;

function normalizeLine(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u0A00-\u0A7F]/g, '');
}

export function findChorusMs(lines: LyricLine[], durationMs: number): number | null {
  if (durationMs > 0 && durationMs < MIN_SONG_MS) return null;
  const timed = lines.filter((l) => l.timeMs >= 0 && l.text.trim().length > 0);
  if (timed.length < 4) return null;

  const keys = timed.map((l) => normalizeLine(l.text));
  const counts = new Map<string, number>();
  for (const k of keys) {
    if (k.length >= 4) counts.set(k, (counts.get(k) ?? 0) + 1);
  }

  let most = 0;
  for (const c of counts.values()) {
    if (c > most) most = c;
  }
  if (most < 2) return null;

  const limit = durationMs > 0 ? durationMs - SKIP_TAIL_MS : Number.MAX_SAFE_INTEGER;
  const firstIdx = keys.findIndex(
    (k, i) => counts.get(k) === most && timed[i].timeMs >= SKIP_HEAD_MS && timed[i].timeMs <= limit,
  );
  if (firstIdx < 0) return null;

  let start = firstIdx;
  while (start - 1 >= 0) {
    const c = counts.get(keys[start - 1]) ?? 0;
    if (c < 2 || c < most - 1) break;
    if (timed[start - 1].timeMs < SKIP_HEAD_MS || firstIdx - start >= 4) break;
    start -= 1;
  }
  return timed[start].timeMs;
}

export function fallbackBestPartMs(durationMs: number): number {
  if (durationMs <= 0) return FALLBACK_UNKNOWN_MS;
  if (durationMs < MIN_SONG_MS) return 0;
  return Math.min(durationMs - SKIP_TAIL_MS, Math.max(FALLBACK_MIN_MS, Math.round(durationMs * FALLBACK_SHARE)));
}

export function pickBestPartStart(lines: LyricLine[], durationMs: number): BestPartStart {
  const chorus = findChorusMs(lines, durationMs);
  if (chorus !== null) {
    return { startMs: Math.max(0, chorus - 250), source: 'lyrics' };
  }
  return { startMs: fallbackBestPartMs(durationMs), source: 'fallback' };
}
