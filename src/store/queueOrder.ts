import type { Song } from '../api/saavn';

/** Pure queue-order helpers for shuffle. `queue` is the real play order. */

function shuffleArr<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Keep played songs and the current song; shuffle only what comes after. */
export function shuffleUpcoming(queue: Song[], index: number): Song[] {
  return [...queue.slice(0, index + 1), ...shuffleArr(queue.slice(index + 1))];
}

/**
 * Restore the original order for upcoming songs, continuing from the current one.
 * Songs added while shuffled (not in `orig`) stay right after the song they followed.
 */
export function unshuffleUpcoming(queue: Song[], index: number, orig: Song[]): Song[] {
  if (orig.length === 0) return queue;
  const head = queue.slice(0, index + 1);
  const upcoming = queue.slice(index + 1);
  const upIds = new Set(upcoming.map((s) => s.id));
  const origIds = new Set(orig.map((s) => s.id));
  // Continue the original order from the current song; unplayed songs that sit before it wrap to the end.
  const pivot = head.length ? orig.findIndex((s) => s.id === head[head.length - 1].id) : -1;
  const pos = (s: Song) => {
    const i = orig.findIndex((o) => o.id === s.id);
    return pivot >= 0 && i <= pivot ? i + orig.length : i;
  };
  const result = orig.filter((s) => upIds.has(s.id)).sort((x, y) => pos(x) - pos(y));
  upcoming.forEach((s, k) => {
    if (origIds.has(s.id)) return;
    const prev = k === 0 ? head[head.length - 1] : upcoming[k - 1];
    const at = prev ? result.findIndex((r) => r.id === prev.id) + 1 : 0;
    result.splice(at, 0, s);
  });
  return [...head, ...result];
}
