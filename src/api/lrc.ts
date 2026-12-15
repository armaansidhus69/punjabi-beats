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

export function activeLineIndex(lines: Line[], position: number, offsetMs = 0): number {
  const effectivePos = position + offsetMs / 1000;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (effectivePos >= lines[i].t) idx = i;
  }
  return idx;
}

/** Audio seek position (seconds) corresponding to a lyric line with a per-song offset. */
export function seekTimeForLine(lineTimeSec: number, offsetMs = 0): number {
  return Math.max(0, lineTimeSec - offsetMs / 1000);
}
