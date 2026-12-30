import type { Song } from '../api/saavn';
import type { PlayEvent } from './listeningHistoryLogic';
import type { PlaylistSong } from './librarySyncLogic';
import { groupRecentByDay } from './recentGrouping.ts';

export type StatsRange = 'week' | 'month' | 'all';
export type ReplayPeriod = 'weekly' | 'monthly' | 'yearly' | 'lifetime';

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
  artwork?: string;
}

export interface TopAlbumStat {
  album: string;
  artist: string;
  artwork?: string;
  plays: number;
  totalSec: number;
}

export interface ReplayHubStats {
  period: ReplayPeriod;
  periodLabel: string;
  totalPlays: number;
  uniqueTracks: number;
  totalMinutes: number;
  totalListeningSec: number;
  peakHourLabel: string;
  memberSinceLabel: string;
  topSongs: TopSongStat[];
  topArtists: RangeArtistStat[];
  topAlbums: TopAlbumStat[];
  recentPlays: PlayEvent[];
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
        if (!existingArtist.artwork && e.artwork) existingArtist.artwork = e.artwork;
      } else {
        artistMap.set(name, { name, plays: 1, totalSec: e.playedSec || 0, artwork: e.artwork });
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

const PERIOD_LABELS: Record<ReplayPeriod, string> = {
  weekly: 'This week',
  monthly: 'This month',
  yearly: 'This year',
  lifetime: 'All time',
};

function formatHourLabel(hour24: number): string {
  const h = hour24 % 12 || 12;
  const suffix = hour24 < 12 ? 'AM' : 'PM';
  return `${h} ${suffix}`;
}

export function formatReplayDuration(totalSec: number): string {
  const mins = Math.max(0, Math.round(totalSec / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
  }
  return `${mins} min`;
}

export function formatRelativePlayTime(playedAtMs: number, nowMs = Date.now()): string {
  if (!Number.isFinite(playedAtMs) || playedAtMs <= 0) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - playedAtMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDays = Math.floor(dayStartMs(nowMs) - dayStartMs(playedAtMs)) / 86_400_000;
  if (Math.round(diffDays) === 1) return 'Yesterday';
  if (diffDays < 7) return `${Math.round(diffDays)} days ago`;
  const d = new Date(playedAtMs);
  return `${d.getDate()} ${FULL_MONTHS[d.getMonth()].slice(0, 3)}`;
}

export function getReplayHeadlineParts(period: ReplayPeriod): { prefix: string; boldWord: string; suffix: string } {
  switch (period) {
    case 'weekly':
      return { prefix: 'Your ', boldWord: 'week', suffix: ' in music.' };
    case 'monthly':
      return { prefix: 'Your ', boldWord: 'month', suffix: ' in music.' };
    case 'yearly':
      return { prefix: 'Your ', boldWord: 'year', suffix: ' in music.' };
    case 'lifetime':
      return { prefix: 'Your ', boldWord: 'all time', suffix: ' in music.' };
  }
}

export function computeReplayHubStats(
  events: PlayEvent[],
  period: ReplayPeriod,
  nowMs = Date.now(),
  topSongsLimit = 100,
): ReplayHubStats {
  const nowDate = new Date(nowMs);
  const mondayOffset = (nowDate.getDay() + 6) % 7;
  const startOfWeek = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - mondayOffset).getTime();
  const startOfMonth = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime();
  const startOfYear = new Date(nowDate.getFullYear(), 0, 1).getTime();

  const cutoffMs =
    period === 'weekly'
      ? startOfWeek
      : period === 'monthly'
        ? startOfMonth
        : period === 'yearly'
          ? startOfYear
          : 0;

  const filtered = cutoffMs > 0 ? events.filter((e) => e.playedAt >= cutoffMs) : events;
  const rangeStats = computeRangeListeningStats(filtered, 'all', nowMs);

  const songMap = new Map<string, TopSongStat>();
  const albumMap = new Map<string, TopAlbumStat>();
  const hourCounts = new Array<number>(24).fill(0);
  let earliestMs = Infinity;

  for (const e of events) {
    if (Number.isFinite(e.playedAt) && e.playedAt > 0 && e.playedAt < earliestMs) {
      earliestMs = e.playedAt;
    }
  }

  for (const e of filtered) {
    if (Number.isFinite(e.playedAt) && e.playedAt > 0) {
      hourCounts[new Date(e.playedAt).getHours()] += 1;
    }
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
    const albumName = (e.album || '').trim();
    if (albumName) {
      const key = albumName.toLowerCase();
      const cur = albumMap.get(key);
      if (cur) {
        cur.plays += 1;
        cur.totalSec += e.playedSec || 0;
        if (!cur.artwork && e.artwork) cur.artwork = e.artwork;
      } else {
        albumMap.set(key, {
          album: albumName,
          artist: e.artist,
          artwork: e.artwork,
          plays: 1,
          totalSec: e.playedSec || 0,
        });
      }
    }
  }

  let peakHour = -1;
  let peakCount = 0;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > peakCount) {
      peakCount = hourCounts[h];
      peakHour = h;
    }
  }

  const sinceDate = Number.isFinite(earliestMs) ? new Date(earliestMs) : nowDate;
  const memberSinceLabel = `${sinceDate.getMonth() + 1}/${String(sinceDate.getFullYear()).slice(-2)}`;

  const topSongs = [...songMap.values()]
    .sort((a, b) => b.plays - a.plays || b.totalSec - a.totalSec)
    .slice(0, Math.max(1, topSongsLimit));

  const topAlbums = [...albumMap.values()]
    .sort((a, b) => b.plays - a.plays || b.totalSec - a.totalSec)
    .slice(0, 5);

  const recentPlays = [...filtered]
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, 20);

  return {
    period,
    periodLabel: PERIOD_LABELS[period],
    totalPlays: rangeStats.totalPlays,
    uniqueTracks: songMap.size,
    totalMinutes: Math.round(rangeStats.totalListeningSec / 60),
    totalListeningSec: rangeStats.totalListeningSec,
    peakHourLabel: peakHour >= 0 ? formatHourLabel(peakHour) : '—',
    memberSinceLabel,
    topSongs,
    topArtists: rangeStats.topArtists,
    topAlbums,
    recentPlays,
  };
}
