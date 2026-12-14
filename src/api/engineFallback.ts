import { searchSongs, type Song } from './saavn';
import { searchInnerTubeSongs, searchParallelEngines } from './innertubex';
import { useUi } from '../store/ui';

let ytDownUntil = 0;

/**
 * Searches JioSaavn (and InnerTubeX in parallel when enabled and reachable) so playlist
 * matching and interactive search get results from both catalogs in one round-trip.
 */
export async function searchSongsWithFallback(
  query: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<Song[]> {
  const { innerTubeEnabled, innerTubeUrl } = useUi.getState();
  const useYt = Boolean(innerTubeEnabled && innerTubeUrl && Date.now() >= ytDownUntil);
  return searchParallelEngines(
    () => searchSongs(query, limit, signal),
    useYt
      ? async () => {
          try {
            return await searchInnerTubeSongs(query, innerTubeUrl, { limit, signal });
          } catch (err) {
            if (!(err instanceof Error && err.name === 'AbortError')) {
              // Back off briefly if the local InnerTubeX server isn't running.
              ytDownUntil = Date.now() + 15000;
            }
            throw err;
          }
        }
      : null,
  );
}
