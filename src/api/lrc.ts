export interface Line {
  t: number;
  text: string;
}

/**
 * Matches LRC timestamps in all common shapes:
 *   [mm:ss], [mm:ss.xx], [mm:ss.xxx], [mm:ss:xx] (legacy colon-centiseconds),
 *   [m:ss.x], [mmm:ss.xx]. Hours-style "[h:mm:ss.xx]" is not part of the LRC
 *   convention and is read as minutes:seconds:centiseconds instead.
 */
const TIMESTAMP_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,4}))?\]/g;
const OFFSET_TAG_RE = /^\s*\[offset:\s*([+-]?\d+)\s*\]\s*$/gim;
/** Enhanced LRC inline word timestamps, e.g. "<00:12.34>" — stripped from display text. */
const WORD_TAG_RE = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,4})?>/g;

function toSeconds(mins: string, secs: string, frac?: string): number {
  const fracSec = frac ? parseFloat(`0.${frac}`) : 0;
  return parseInt(mins, 10) * 60 + parseInt(secs, 10) + fracSec;
}

/** Global "[offset:+500]" tag. Positive values make lyrics appear sooner (per the LRC spec). */
function readLrcOffsetSec(lrc: string): number {
  let offsetMs = 0;
  OFFSET_TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OFFSET_TAG_RE.exec(lrc)) !== null) {
    offsetMs += parseInt(m[1], 10);
  }
  return offsetMs / 1000;
}

/** Parse an LRC file ("[mm:ss.xx] text", supporting CRLF, multi-timestamp lines, [offset:] and enhanced tags). */
export function parseLrc(lrc: string): Line[] {
  const out: Line[] = [];
  lrc = lrc.replace(/^\uFEFF/, '');
  // [offset:+500] means "show lyrics 500 ms earlier" → shift timestamps back by 0.5s.
  const offsetSec = readLrcOffsetSec(lrc);

  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let lastEnd = 0;
    TIMESTAMP_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TIMESTAMP_RE.exec(rawLine)) !== null) {
      timestamps.push(Math.max(0, toSeconds(m[1], m[2], m[3]) - offsetSec));
      lastEnd = m.index + m[0].length;
    }
    if (!timestamps.length) continue;
    const text = rawLine.slice(lastEnd).replace(WORD_TAG_RE, '').replace(/\s+/g, ' ').trim();
    for (const t of timestamps) {
      out.push({ t, text });
    }
  }

  return out.sort((a, b) => a.t - b.t);
}

function parseTimeString(raw: string): number | null {
  const trimmed = raw.trim();
  // Timestamp strings follow LRC convention: "mm:ss", "mm:ss.xx", "mm:ss:xx", "mm:ss.xxx".
  const m = /^(\d{1,3}):(\d{1,2})(?:[.:](\d{1,4}))?$/.exec(trimmed);
  if (!m) return null;
  return toSeconds(m[1], m[2], m[3]);
}

function numericValue(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const ts = parseTimeString(trimmed);
    if (ts !== null) return ts;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

interface JsonLyricEntry {
  time?: unknown;
  t?: unknown;
  start?: unknown;
  startTime?: unknown;
  startTimeMs?: unknown;
  timeMs?: unknown;
  ms?: unknown;
  text?: unknown;
  words?: unknown;
  line?: unknown;
  content?: unknown;
  lyric?: unknown;
  value?: unknown;
}

/**
 * Extract lines from structured/gettext-style JSON lyrics. Supports:
 *   [{ time: 12.34, text: "..." }]                     (seconds)
 *   [{ t: 12.34, text: "..." }] / { start, line } etc.
 *   [{ startTimeMs: "12340", words: "..." }]           (milliseconds, Spotify-like)
 *   { lines: [...] } / { lyrics: [...] } / { synced: [...] }
 */
function extractJsonLines(data: unknown, depth = 0): Line[] | null {
  if (depth > 2 || data === null || typeof data !== 'object') return null;

  if (Array.isArray(data)) {
    const out: Line[] = [];
    for (const raw of data) {
      if (!raw || typeof raw !== 'object') continue;
      const e = raw as JsonLyricEntry;
      let t: number | null = null;

      if (e.startTimeMs !== undefined) {
        const n = numericValue(e.startTimeMs);
        if (n !== null) t = n / 1000;
      } else if (e.timeMs !== undefined) {
        const n = numericValue(e.timeMs);
        if (n !== null) t = n / 1000;
      } else if (e.ms !== undefined) {
        const n = numericValue(e.ms);
        if (n !== null) t = n / 1000;
      } else if (e.time !== undefined) t = numericValue(e.time);
      else if (e.t !== undefined) t = numericValue(e.t);
      else if (e.start !== undefined) t = numericValue(e.start);
      else if (e.startTime !== undefined) t = numericValue(e.startTime);

      const rawText = e.text ?? e.words ?? e.line ?? e.content ?? e.lyric ?? e.value;
      if (t === null || !Number.isFinite(t) || typeof rawText !== 'string') continue;
      const text = rawText.replace(WORD_TAG_RE, '').replace(/\s+/g, ' ').trim();
      out.push({ t: Math.max(0, t), text });
    }
    return out.length ? out.sort((a, b) => a.t - b.t) : null;
  }

  const obj = data as Record<string, unknown>;
  for (const key of ['lines', 'lyrics', 'synced', 'syncedLyrics', 'data']) {
    const value = obj[key];
    if (Array.isArray(value)) {
      const lines = extractJsonLines(value, depth + 1);
      if (lines) return lines;
    } else if (typeof value === 'string' && value.trim()) {
      const nested = parseLyrics(value);
      if (nested.length) return nested;
    }
  }
  return null;
}

/**
 * Parse any synced lyrics payload — an LRC text block or a JSON document with
 * timestamped lines (LRC / JSON) — into sorted timed lines. Falls back to LRC
 * when the input is not valid structured JSON.
 */
export function parseLyrics(raw: string): Line[] {
  if (!raw) return [];
  const cleaned = raw.replace(/^\uFEFF/, '');
  const trimmed = cleaned.trim();
  if (!trimmed) return [];
  if (trimmed[0] === '[' || trimmed[0] === '{') {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const lines = extractJsonLines(parsed);
      if (lines && lines.length) return lines;
    } catch {
      // Not JSON — treat as LRC text below.
    }
  }
  return parseLrc(cleaned);
}

export interface ActiveLineOptions {
  prevIndex?: number;
  /**
   * Optional backward-hold tolerance in seconds. Off by default so playback
   * and scrubbing always resolve to the exact line for the current time.
   */
  toleranceSec?: number;
  /** Hold the previous line while audio is buffering unless the position seeked away. */
  buffering?: boolean;
  /** How far before the previous line's timestamp the buffering hold still applies (default 0.75s). */
  bufferingHoldSec?: number;
}

/**
 * Index of the line active at `position` (seconds) plus per-song offset, i.e. the
 * last line whose timestamp is <= position + offset. Exact by default: the live
 * clock smooths position jitter, so this function never needs to lag behind.
 */
export function activeLineIndex(
  lines: Line[],
  position: number,
  offsetMs = 0,
  options?: ActiveLineOptions,
): number {
  if (!lines.length) return -1;
  const prevIndex = options?.prevIndex;
  const hasPrev = typeof prevIndex === 'number' && prevIndex >= 0 && prevIndex < lines.length;
  if (!Number.isFinite(position)) {
    return hasPrev ? prevIndex! : -1;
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

  if (hasPrev && rawIdx < prevIndex!) {
    const prevStart = lines[prevIndex!].t;
    const bufferingHold = options?.buffering === true
      ? (options.bufferingHoldSec ?? 0.75)
      : 0;
    const tolerance = Math.max(options?.toleranceSec ?? 0, bufferingHold);
    if (tolerance > 0 && effectivePos >= prevStart - tolerance) {
      return prevIndex!;
    }
  }

  return rawIdx;
}

/** Audio seek position (seconds) corresponding to a lyric line with a per-song offset. */
export function seekTimeForLine(lineTimeSec: number, offsetMs = 0): number {
  return Math.max(0, lineTimeSec - offsetMs / 1000);
}
