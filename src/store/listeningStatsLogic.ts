import type { Song } from '../api/saavn';
import type { PlaylistSong } from './librarySyncLogic';
import { groupRecentByDay } from './recentGrouping.ts';

export interface TopArtistStat {
  name: string;
  count: number;
}

export interface ListeningStats {
  totalTracks: number;
  totalDurationSec: number;
  topSongs: PlaylistSong[];
  topArtists: TopArtistStat[];
  streakDays: number;
  activeDays: number;
}

function dayStartMs(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatListeningDuration(totalSec: number): string {
  const mins = Math.max(0, Math.round(totalSec / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export function computeListeningStats(
  recent: PlaylistSong[],
  likes: Song[],
  nowMs = Date.now(),
): ListeningStats {
  const totalTracks = recent.length;
  const totalDurationSec = recent.reduce((sum, s) => sum + (s.duration || 0), 0);

  const artistCounts = new Map<string, number>();
  for (const s of [...recent, ...likes]) {
    const parts = (s.artist || '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    for (const name of parts) {
      artistCounts.set(name, (artistCounts.get(name) ?? 0) + 1);
    }
  }
  const topArtists = [...artistCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 3);

  const topSongs = recent.slice(0, 3);

  const dayGroups = groupRecentByDay(recent, 'last_played', nowMs).filter((g) => g.key !== 'earlier');
  const activeDays = dayGroups.length;

  const daySet = new Set(
    recent
      .map((s) => s.addedAt)
      .filter((ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && ts > 0)
      .map((ts) => dayStartMs(ts)),
  );

  const today = dayStartMs(nowMs);
  const yesterday = today - 86_400_000;
  let cursor = daySet.has(today) ? today : daySet.has(yesterday) ? yesterday : -1;
  let streakDays = 0;
  while (cursor > 0 && daySet.has(cursor)) {
    streakDays += 1;
    cursor -= 86_400_000;
  }

  return {
    totalTracks,
    totalDurationSec,
    topSongs,
    topArtists,
    streakDays,
    activeDays,
  };
}
