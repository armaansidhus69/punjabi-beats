import AsyncStorage from '@react-native-async-storage/async-storage';

export type SourceName = 'youtube' | 'jiosaavn' | 'audius';

const SOURCE_PREF_KEY = 'pb:sourcePref:v2';
const STREAM_TTL_MS = 30 * 60 * 1000;

const streamCache = new Map<string, { url: string; expiresAt: number }>();
const artistPref = new Map<string, SourceName>();

export function clearStreamCache(): void {
  streamCache.clear();
  artistPref.clear();
}

export function getCachedStream(trackId: string): string | null {
  const entry = streamCache.get(trackId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    streamCache.delete(trackId);
    return null;
  }
  return entry.url;
}

export function setCachedStream(trackId: string, url: string): void {
  if (!url) return;
  streamCache.set(trackId, { url, expiresAt: Date.now() + STREAM_TTL_MS });
  if (streamCache.size > 500) {
    const oldest = streamCache.keys().next().value;
    if (oldest) streamCache.delete(oldest);
  }
}

export function getPreferredSource(artist?: string): SourceName | null {
  if (!artist) return null;
  return artistPref.get(artist.trim().toLowerCase()) ?? null;
}

export function rememberSource(artist: string | undefined, source: SourceName): void {
  if (!artist) return;
  artistPref.set(artist.trim().toLowerCase(), source);
  void persist();
}

export function forgetSource(artist: string | undefined): void {
  if (!artist) return;
  artistPref.delete(artist.trim().toLowerCase());
  void persist();
}

async function persist(): Promise<void> {
  try {
    const obj: Record<string, SourceName> = {};
    artistPref.forEach((v, k) => {
      obj[k] = v;
    });
    await AsyncStorage.setItem(SOURCE_PREF_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage errors in tests/restricted environments
  }
}

export async function loadSourceMemory(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(SOURCE_PREF_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as Record<string, SourceName>;
    Object.entries(obj).forEach(([k, v]) => artistPref.set(k, v));
  } catch {
    // ignore parse/storage errors
  }
}
