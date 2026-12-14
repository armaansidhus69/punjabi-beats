import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Song } from '../api/saavn';
import { fetchLyricsFromLrclib, type LyricsResult } from '../api/lyrics';

/** Fetches LRCLIB lyrics backed by persistent AsyncStorage cache. */
export function fetchLyricsCached(song: Song): Promise<LyricsResult> {
  return fetchLyricsFromLrclib(song, { storage: AsyncStorage });
}
