import type { Song } from './saavn';
import { searchWithPrimaryInnerTube } from './innertubex';
import { useUi } from '../store/ui';

/**
 * Searches InnerTubeX (YouTube Music) as primary and JioSaavn in parallel as fallback
 * so playlist matching, radio, and interactive search prioritize YouTube Music.
 */
export async function searchSongsWithFallback(
  query: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<Song[]> {
  const { innerTubeEnabled, innerTubeUrl } = useUi.getState();
  return searchWithPrimaryInnerTube(query, {
    limit,
    signal,
    innerTubeEnabled,
    innerTubeUrl,
  });
}
