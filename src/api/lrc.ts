export interface Line {
  t: number;
  text: string;
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

/** Parse an LRC file ("[mm:ss.xx] text", supporting CRLF and multi-timestamp lines) into sorted timed lines. */
export function parseLrc(lrc: string): Line[] {
  const out: Line[] = [];

  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let lastEnd = 0;
    TIMESTAMP_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TIMESTAMP_RE.exec(rawLine)) !== null) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const frac = m[3] ? parseFloat(`0.${m[3]}`) : 0;
      timestamps.push(mins * 60 + secs + frac);
      lastEnd = m.index + m[0].length;
    }
    if (!timestamps.length) continue;
    const text = rawLine.slice(lastEnd).trim();
    for (const t of timestamps) {
      out.push({ t, text });
    }
  }

  return out.sort((a, b) => a.t - b.t);
}

export interface ActiveLineOptions {
  prevIndex?: number;
  /** Backward jitter tolerance in seconds (default 0.12s when prevIndex is given). */
  toleranceSec?: number;
  /** Hold previous line steady while audio is buffering unless position jumped (seek). */
  buffering?: boolean;
}

export function activeLineIndex(
  lines: Line[],
  position: number,
  offsetMs = 0,
  options?: ActiveLineOptions,
): number {
  if (!lines.length) return -1;
  const prevIndex = options?.prevIndex;
  if (!Number.isFinite(position)) {
    return typeof prevIndex === 'number' && prevIndex >= -1 && prevIndex < lines.length ? prevIndex : -1;
  }

  const effectivePos = position + offsetMs / 1000;

  // Binary search for the last line with t <= effectivePos
  let lo = 0;
  let hi = lines.length - 1;
  let rawIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= effectivePos) {
      rawIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (typeof prevIndex === 'number' && prevIndex >= 0 && prevIndex < lines.length) {
    if (options?.buffering && Math.abs(effectivePos - lines[prevIndex].t) < 0.75) {
      return prevIndex;
    }
    const tol = options?.toleranceSec ?? 0.12;
    if (rawIdx < prevIndex && effectivePos >= lines[prevIndex].t - tol) {
      return prevIndex;
    }
  }

  return rawIdx;
}

/** Audio seek position (seconds) corresponding to a lyric line with a per-song offset. */
export function seekTimeForLine(lineTimeSec: number, offsetMs = 0): number {
  return Math.max(0, lineTimeSec - offsetMs / 1000);
}
