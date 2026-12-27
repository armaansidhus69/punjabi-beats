import * as FileSystem from 'expo-file-system/legacy';
import { Platform, Share } from 'react-native';
import { formatListeningDuration, type ReplayHubStats, type YearlyReplayStats } from '../store/listeningStatsLogic';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildReplayRecapSvg(replay: YearlyReplayStats): string {
  const topArtistLines = replay.topArtists
    .slice(0, 3)
    .map(
      (a, i) =>
        `<text x="80" y="${540 + i * 52}" fill="#FFFFFF" font-family="sans-serif" font-size="32" font-weight="600">${i + 1}. ${escXml(a.name)}</text>`,
    )
    .join('\n');

  const topSongLines = replay.topSongs
    .slice(0, 3)
    .map(
      (s, i) =>
        `<text x="80" y="${800 + i * 52}" fill="#FFE08A" font-family="sans-serif" font-size="30" font-weight="600">${i + 1}. ${escXml(s.title)} — ${escXml(s.artist)}</text>`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#191922" />
      <stop offset="100%" stop-color="#09090C" />
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" rx="48" fill="url(#bg)" />
  <text x="80" y="130" fill="#FA243C" font-family="sans-serif" font-size="28" font-weight="700" letter-spacing="4">PUNJABI BEATS REPLAY</text>
  <text x="80" y="240" fill="#FFFFFF" font-family="sans-serif" font-size="112" font-weight="800">${replay.year}</text>
  <text x="80" y="340" fill="#FFFFFF" font-family="sans-serif" font-size="52" font-weight="700">${escXml(formatListeningDuration(replay.totalListeningSec))} · ${replay.totalPlays} plays</text>
  <text x="80" y="400" fill="#B0B0BA" font-family="sans-serif" font-size="28">Peak month: ${escXml(replay.topMonthLabel)} · ${replay.activeDays} active days</text>
  <text x="80" y="485" fill="#8E8E93" font-family="sans-serif" font-size="24" font-weight="700" letter-spacing="2">TOP ARTISTS</text>
  ${topArtistLines || '<text x="80" y="540" fill="#8E8E93" font-family="sans-serif" font-size="28">No artists yet</text>'}
  <text x="80" y="745" fill="#8E8E93" font-family="sans-serif" font-size="24" font-weight="700" letter-spacing="2">TOP SONGS</text>
  ${topSongLines || '<text x="80" y="800" fill="#8E8E93" font-family="sans-serif" font-size="28">No songs yet</text>'}
  <text x="80" y="1260" fill="#FFFFFF" font-family="sans-serif" font-size="26" opacity="0.65">Punjabi Beats · On-Device Replay</text>
</svg>`;
}

export async function shareOrSaveReplayRecap(replay: YearlyReplayStats): Promise<'shared' | 'saved' | 'copied'> {
  const svg = buildReplayRecapSvg(replay);
  const summary = `My Punjabi Beats ${replay.year} Replay: ${formatListeningDuration(replay.totalListeningSec)} across ${replay.totalPlays} plays`;

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    try {
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `punjabi-beats-replay-${replay.year}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return 'saved';
    } catch {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
        return 'copied';
      }
    }
  }

  if (FileSystem.cacheDirectory) {
    const fileUri = `${FileSystem.cacheDirectory}punjabi-beats-replay-${replay.year}.svg`;
    await FileSystem.writeAsStringAsync(fileUri, svg);
    await Share.share({
      title: `Punjabi Beats ${replay.year} Replay`,
      message: summary,
      url: fileUri,
    });
    return 'shared';
  }

  await Share.share({ title: `Punjabi Beats ${replay.year} Replay`, message: summary });
  return 'shared';
}

export async function shareOrSaveReplayHubRecap(stats: ReplayHubStats): Promise<'shared' | 'saved' | 'copied'> {
  return shareOrSaveReplayRecap({
    year: new Date().getFullYear(),
    totalPlays: stats.totalPlays,
    totalListeningSec: stats.totalListeningSec,
    topSongs: stats.topSongs,
    topArtists: stats.topArtists,
    topMonthLabel: stats.periodLabel,
    activeDays: stats.totalPlays,
  });
}
