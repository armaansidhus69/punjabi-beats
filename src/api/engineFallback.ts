import { searchSongs, type Song } from './saavn';
import { searchInnerTubeSongs } from './innertubex';
import { useUi } from '../store/ui';

/** Searches JioSaavn first and falls back to the optional InnerTubeX server if enabled. */
export async function searchSongsWithFallback(
  query: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<Song[]> {
  let primaryError: unknown = null;
  try {
    const primary = await searchSongs(query, limit, signal);
    if (primary.length > 0) return primary;
  } catch (err) {
    if (signal?.aborted) throw err;
    primaryError = err;
  }

  const { innerTubeEnabled, innerTubeUrl } = useUi.getState();
  if (innerTubeEnabled && innerTubeUrl) {
    try {
      const ytHits = await searchInnerTubeSongs(query, innerTubeUrl, { limit, signal });
      if (ytHits.length > 0) return ytHits;
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  if (primaryError) throw primaryError;
  return [];
}
