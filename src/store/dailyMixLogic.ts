import type { Song } from '../api/saavn';
import type { PlayEvent } from './listeningHistoryLogic';

export interface DailyMixDefinition {
  id: string;
  title: string;
  subtitle: string;
  explanation: string;
  seedArtists: string[];
  seedSongs: Song[];
  accent: string;
}

function primaryArtist(artist: string): string {
  return (artist || '').split(',')[0]?.trim() || '';
}

function dedupeSongs(songs: Song[]): Song[] {
  const seen = new Set<string>();
  const out: Song[] = [];
  for (const s of songs) {
    if (!s?.id || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

export function buildDailyMixes(
  likes: Song[],
  historyEvents: PlayEvent[],
  recent: Song[],
  catalogueFallback: Song[] = [],
): DailyMixDefinition[] {
  // Rank songs by play count from 30s+ listening history
  const playCounts = new Map<string, { count: number; song: Song }>();
  for (const ev of historyEvents) {
    const cur = playCounts.get(ev.songId);
    if (cur) {
      cur.count += 1;
    } else {
      playCounts.set(ev.songId, {
        count: 1,
        song: {
          id: ev.songId,
          title: ev.title,
          artist: ev.artist,
          album: ev.album || 'Single',
          duration: ev.songDurationSec || 0,
          artwork: ev.artwork || '',
          streamUrl: '',
        },
      });
    }
  }
  const mostPlayed = [...playCounts.values()]
    .sort((a, b) => b.count - a.count)
    .map((x) => x.song);

  // Rank artists across likes + history + recent
  const artistScores = new Map<string, number>();
  const addScore = (artist: string, weight: number) => {
    const name = primaryArtist(artist);
    if (!name) return;
    artistScores.set(name, (artistScores.get(name) ?? 0) + weight);
  };
  likes.forEach((s) => addScore(s.artist, 3));
  historyEvents.forEach((e) => addScore(e.artist, 2));
  recent.forEach((s) => addScore(s.artist, 1));

  const rankedArtists = [...artistScores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);

  const hasPersonalData = likes.length > 0 || mostPlayed.length > 0 || recent.length > 0;

  if (!hasPersonalData) {
    const fallbackArtists = [...new Set(catalogueFallback.map((s) => primaryArtist(s.artist)).filter(Boolean))];
    return [
      {
        id: 'daily_mix_1',
        title: 'Daily Mix 1',
        subtitle: fallbackArtists[0] ? `${fallbackArtists[0]} & Hits` : 'Punjabi Hits',
        explanation: 'Built from today’s catalogue — like or play tracks (30s+) to personalize.',
        seedArtists: fallbackArtists.slice(0, 2),
        seedSongs: catalogueFallback.slice(0, 8),
        accent: '#FA243C',
      },
      {
        id: 'daily_mix_2',
        title: 'Daily Mix 2',
        subtitle: fallbackArtists[1] ? `${fallbackArtists[1]} & More` : 'Trending Vibes',
        explanation: 'Picked from trending catalogue artists — play tracks (30s+) to tailor.',
        seedArtists: fallbackArtists.slice(1, 3),
        seedSongs: catalogueFallback.slice(6, 14),
        accent: '#0EA5E9',
      },
      {
        id: 'daily_mix_3',
        title: 'Daily Mix 3',
        subtitle: fallbackArtists[2] ? `${fallbackArtists[2]} & Chill` : 'Fresh Discovery',
        explanation: 'Selected from the active catalogue so you can jump straight into a fresh mix.',
        seedArtists: fallbackArtists.slice(2, 4),
        seedSongs: catalogueFallback.slice(12, 20),
        accent: '#F59E0B',
      },
    ];
  }

  // Mix 1: Most played + liked songs
  const mix1Seeds = dedupeSongs([...mostPlayed.slice(0, 6), ...likes.slice(0, 6)]);
  const mix1Artists = rankedArtists.slice(0, 2);

  // Mix 2: Spotlight on top artist (or 2nd artist if Mix 1 already centers on #1)
  const spotlightArtist = rankedArtists[1] ?? rankedArtists[0] ?? '';
  const mix2Seeds = dedupeSongs(
    [...likes, ...mostPlayed, ...recent].filter(
      (s) => primaryArtist(s.artist).toLowerCase() === spotlightArtist.toLowerCase(),
    ),
  );

  // Mix 3: Recent & discovery artists not leading Mix 2
  const discoveryArtists = rankedArtists.filter((a) => a !== spotlightArtist).slice(1, 4);
  const mix3Pool = dedupeSongs([...recent.slice(0, 8), ...likes.slice(4, 12)]);
  const mix3Seeds = mix3Pool.length > 0 ? mix3Pool : mix1Seeds;

  return [
    {
      id: 'daily_mix_1',
      title: 'Daily Mix 1',
      subtitle: mix1Artists.length ? mix1Artists.join(' · ') : 'Your Favorites',
      explanation: 'Picked from your most-played tracks (30s+) and liked songs, plus similar catalogue tracks.',
      seedArtists: mix1Artists,
      seedSongs: mix1Seeds.length ? mix1Seeds : catalogueFallback.slice(0, 6),
      accent: '#FA243C',
    },
    {
      id: 'daily_mix_2',
      title: 'Daily Mix 2',
      subtitle: spotlightArtist || 'Artist Spotlight',
      explanation: spotlightArtist
        ? `Built around ${spotlightArtist} from your likes and listening history, plus related catalogue tracks.`
        : 'Built from your top artists and related catalogue tracks.',
      seedArtists: spotlightArtist ? [spotlightArtist] : rankedArtists.slice(0, 2),
      seedSongs: mix2Seeds.length ? mix2Seeds : mix1Seeds,
      accent: '#0EA5E9',
    },
    {
      id: 'daily_mix_3',
      title: 'Daily Mix 3',
      subtitle: discoveryArtists.length ? discoveryArtists.join(' · ') : 'Recent & Discovery',
      explanation: 'Selected from artists you played recently and liked, mixed with similar catalogue songs.',
      seedArtists: discoveryArtists.length ? discoveryArtists : rankedArtists.slice(0, 2),
      seedSongs: mix3Seeds.length ? mix3Seeds : catalogueFallback.slice(0, 6),
      accent: '#F59E0B',
    },
  ];
}
