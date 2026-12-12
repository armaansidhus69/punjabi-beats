export interface Line { t: number; text: string }

/** Parse an LRC file ("[mm:ss.xx] text") into timed lines. */
export function parseLrc(lrc: string): Line[] {
  return lrc
    .split('\n')
    .map((line) => {
      const m = /^\[(\d{1,2}):(\d{2})\.(\d{1,3})\]\s*(.*)$/.exec(line);
      if (!m) return null;
      return { t: parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + parseInt(m[3], 10) / 1000, text: m[4] };
    })
    .filter(Boolean) as Line[];
}

export function activeLineIndex(lines: Line[], position: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) if (position >= lines[i].t) idx = i;
  return idx;
}
