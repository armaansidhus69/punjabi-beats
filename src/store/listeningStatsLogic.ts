import type { Song } from '../api/saavn';
import type { PlayEvent } from './listeningHistoryLogic';
import type { PlaylistSong } from './librarySyncLogic';
import { groupRecentByDay } from './recentGrouping.ts';

export type StatsRange = 'week' | 'month' | 'all';

export interface TopSongStat {
  songId: string;
  title: string;
  artist: string;
  artwork?: string;
  plays: number;
  totalSec: number;
}

export interface RangeArtistStat {
  name: string;
  plays: number;
  totalSec: number;
}

export interface RangeListeningStats {
  range: StatsRange;
  totalPlays: number;
  totalListeningSec: number;
  topSongs: TopSongStat[];
  topArtists: RangeArtistStat[];
}

export interface YearlyReplayStats {
  year: number;
  totalPlays: number;
  totalListeningSec: number;
  topSongs: TopSongStat[];
  topArtists: RangeArtistStat[];
  topMonthLabel: string;
  activeDays: number;
}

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

export function computeRangeListeningStats(
  events: PlayEvent[],
  range: StatsRange,
  nowMs = Date.now(),
): RangeListeningStats {
  const cutoffMs =
    range === 'week'
      ? nowMs - 7 * 86_400_000
      : range === 'month'
        ? nowMs - 30 * 86_400_000
        : 0;

  const filtered = cutoffMs > 0 ? events.filter((e) => e.playedAt >= cutoffMs) : events;

  const totalPlays = filtered.length;
  const totalListeningSec = filtered.reduce((sum, e) => sum + Math.max(0, e.playedSec || 0), 0);

  const songMap = new Map<string, TopSongStat>();
  const artistMap = new Map<string, RangeArtistStat>();

  for (const e of filtered) {
    const existingSong = songMap.get(e.songId);
    if (existingSong) {
      existingSong.plays += 1;
      existingSong.totalSec += e.playedSec || 0;
      if (!existingSong.artwork && e.artwork) existingSong.artwork = e.artwork;
    } else {
      songMap.set(e.songId, {
        songId: e.songId,
        title: e.title,
        artist: e.artist,
        artwork: e.artwork,
        plays: 1,
        totalSec: e.playedSec || 0,
      });
    }

    const artists = (e.artist || '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    for (const name of artists) {
      const existingArtist = artistMap.get(name);
      if (existingArtist) {
        existingArtist.plays += 1;
        existingArtist.totalSec += e.playedSec || 0;
      } else {
        artistMap.set(name, { name, plays: 1, totalSec: e.playedSec || 0 });
      }
    }
  }

  const topSongs = [...songMap.values()]
    .sort((a, b) => b.plays - a.plays || b.totalSec - a.totalSec)
    .slice(0, 5);
  const topArtists = [...artistMap.values()]
    .sort((a, b) => b.plays - a.plays || b.totalSec - a.totalSec)
    .slice(0, 5);

  return {
    range,
    totalPlays,
    totalListeningSec,
    topSongs,
    topArtists,
  };
}

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export function getAvailableReplayYears(
  events: PlayEvent[],
  fallbackYear = new Date().getFullYear(),
): number[] {
  const years = new Set<number>([fallbackYear]);
  for (const e of events) {
    if (Number.isFinite(e.playedAt) && e.playedAt > 0) {
      years.add(new Date(e.playedAt).getFullYear());
    }
  }
  return [...years].sort((a, b) => b - a);
}

export function computeYearlyReplay(events: PlayEvent[], year: number): YearlyReplayStats {
  const inYear = events.filter((e) => new Date(e.playedAt).getFullYear() === year);
  const rangeStats = computeRangeListeningStats(inYear, 'all');

  const monthSeconds = new Array<number>(12).fill(0);
  const dayKeys = new Set<string>();
  for (const e of inYear) {
    const d = new Date(e.playedAt);
    monthSeconds[d.getMonth()] += e.playedSec || 0;
    dayKeys.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
  }

  let bestMonth = -1;
  let bestMonthSec = 0;
  for (let m = 0; m < 12; m++) {
    if (monthSeconds[m] > bestMonthSec) {
      bestMonthSec = monthSeconds[m];
      bestMonth = m;
    }
  }

  return {
    year,
    totalPlays: rangeStats.totalPlays,
    totalListeningSec: rangeStats.totalListeningSec,
    topSongs: rangeStats.topSongs,
    topArtists: rangeStats.topArtists,
    topMonthLabel: bestMonth >= 0 ? FULL_MONTHS[bestMonth] : '—',
    activeDays: dayKeys.size,
  };
}
