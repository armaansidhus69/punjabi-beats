import { searchSongs, type Song } from './saavn';
import { searchInnerTubeSongs, searchParallelEngines } from './innertubex';
import { useUi } from '../store/ui';

/**
 * Searches JioSaavn (and InnerTubeX in parallel when enabled) so playlist matching
 * and interactive search get results from all active engines in one round-trip.
 */
export async function searchSongsWithFallback(
  query: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<Song[]> {
  const { innerTubeEnabled, innerTubeUrl } = useUi.getState();
  const useYt = Boolean(innerTubeEnabled && innerTubeUrl);
  return searchParallelEngines(
    () => searchSongs(query, limit, signal),
    useYt ? () => searchInnerTubeSongs(query, innerTubeUrl, { limit, signal }) : null,
  );
}
