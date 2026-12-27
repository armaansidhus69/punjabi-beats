import type { Song } from '../api/saavn';
import { searchSongsWithFallback } from '../api/engineFallback';
import { useLibrary } from './library';
import { buildRadioQueries, dedupeRadioTracks } from './radioMixLogic';
import { useUi } from './ui';
import { logger } from '../utils/logger';

let radioCycle = 0;

/**
 * Generates similar tracks for Endless Radio / AutoDJ using the seed song's
 * artist, inferred mood, and active Music Language setting (`yt-music` primary + `saavn.ts` fallback),
 * deduplicating against recently played tracks and the active queue.
 */
export async function generateRadioMix(
  seed: Song,
  existingQueue: Song[] = [],
  limit = 18,
): Promise<Song[]> {
  const language = useUi.getState().musicLanguage;
  const recent = useLibrary.getState().recent;

  const queries = buildRadioQueries(seed, language, radioCycle);
  radioCycle += 1;

  const settled = await Promise.all(
    queries.map((q) => searchSongsWithFallback(q, 15).catch(() => [] as Song[])),
  );
  const combined = settled.flat();

  const excludeIds = new Set<string>([
    seed.id,
    ...existingQueue.map((s) => s.id),
    ...recent.slice(0, 40).map((s) => s.id),
  ]);

  let fresh = dedupeRadioTracks(combined, excludeIds, limit);

  // If aggressive recent-history filtering left too few tracks, relax recent exclusion while keeping queue exclusion
  if (fresh.length < 5) {
    const queueOnlyIds = new Set<string>([seed.id, ...existingQueue.map((s) => s.id)]);
    fresh = dedupeRadioTracks(combined, queueOnlyIds, limit);
  }

  logger.info('radio', 'mix.generated', {
    context: {
      seedId: seed.id,
      language,
      queries,
      count: fresh.length,
    },
  });

  return fresh;
}
