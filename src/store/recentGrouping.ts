import type { PlaylistSong } from './librarySyncLogic';

export type RecentSortMode = 'last_played' | 'first_played';

export interface RecentDayGroup {
  key: string;
  label: string;
  songs: PlaylistSong[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function startOfDayMs(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatDayLabel(ts: number | undefined, nowMs = Date.now()): { key: string; label: string } {
  if (!ts || !Number.isFinite(ts) || ts <= 0) {
    return { key: 'earlier', label: 'Earlier' };
  }
  const dayStart = startOfDayMs(ts);
  const todayStart = startOfDayMs(nowMs);
  const diffDays = Math.round((todayStart - dayStart) / 86_400_000);

  if (diffDays === 0) return { key: String(dayStart), label: 'Today' };
  if (diffDays === 1) return { key: String(dayStart), label: 'Yesterday' };

  const d = new Date(ts);
  const label = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return { key: String(dayStart), label };
}

export function groupRecentByDay(
  songs: PlaylistSong[],
  sortMode: RecentSortMode,
  nowMs = Date.now(),
): RecentDayGroup[] {
  const sorted = [...songs].sort((a, b) => {
    const ta = a.addedAt ?? 0;
    const tb = b.addedAt ?? 0;
    return sortMode === 'last_played' ? tb - ta : ta - tb;
  });

  const groups: RecentDayGroup[] = [];
  const byKey = new Map<string, RecentDayGroup>();

  for (const song of sorted) {
    const { key, label } = formatDayLabel(song.addedAt, nowMs);
    let grp = byKey.get(key);
    if (!grp) {
      grp = { key, label, songs: [] };
      byKey.set(key, grp);
      groups.push(grp);
    }
    grp.songs.push(song);
  }

  return groups;
}
