import type { Song } from '../api/saavn';
import { searchSongsWithFallback } from '../api/engineFallback';
import type { DailyMixDefinition } from './dailyMixLogic';
import { dedupeRadioTracks } from './radioMixLogic';

export async function hydrateDailyMixSongs(mix: DailyMixDefinition, limit = 20): Promise<Song[]> {
  const artistQueries = mix.seedArtists.filter(Boolean).slice(0, 2);
  const fetched = await Promise.all(
    artistQueries.map((artist) => searchSongsWithFallback(artist, 12).catch(() => [] as Song[])),
  );
  const combined = [...mix.seedSongs, ...fetched.flat()];
  return dedupeRadioTracks(combined, [], limit);
}
