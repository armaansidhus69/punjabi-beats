import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import { Platform } from 'react-native';
import { useDownloads } from './downloads';
import { isLowDiskSpace } from './storageManagerLogic';
import { clearStreamCache } from '../api/sourceMemory';
import { logger } from '../utils/logger';

const LAST_APP_VERSION_KEY = 'pb:lastAppVersion';
const CACHE_KEY_PREFIXES = ['lyrics:', 'pb-lyrics:', 'pb-search', 'pb:sourcePref:'];

function isVolatileCacheKey(key: string): boolean {
  return CACHE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export interface StorageStats {
  cacheBytes: number;
  songCacheBytes: number;
  imageCacheBytes: number;
  downloadsBytes: number;
  downloadedCount: number;
  freeDiskBytes: number | null;
  isLowDisk: boolean;
}

async function getDirectoryBytes(dirUri: string, maxDepth = 3): Promise<number> {
  if (maxDepth < 0) return 0;
  try {
    const entries = await FileSystem.readDirectoryAsync(dirUri);
    let total = 0;
    for (const name of entries) {
      const childUri = dirUri.endsWith('/') ? `${dirUri}${name}` : `${dirUri}/${name}`;
      try {
        const info = await FileSystem.getInfoAsync(childUri);
        if (!info.exists) continue;
        if (info.isDirectory) {
          total += await getDirectoryBytes(childUri, maxDepth - 1);
        } else if (typeof info.size === 'number') {
          total += info.size;
        }
      } catch {
        // ignore unreadable entries
      }
    }
    return total;
  } catch {
    return 0;
  }
}

async function estimateAsyncStorageCacheBytes(): Promise<number> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter((k) => k.startsWith('lyrics:') || k.startsWith('pb-search'));
    if (cacheKeys.length === 0) return 0;
    const values = await Promise.all(cacheKeys.map((k) => AsyncStorage.getItem(k)));
    let total = 0;
    for (let i = 0; i < cacheKeys.length; i++) {
      const k = cacheKeys[i];
      const v = values[i];
      total += k.length * 2 + (v ? v.length * 2 : 0);
    }
    return total;
  } catch {
    return 0;
  }
}

export async function inspectStorageStats(): Promise<StorageStats> {
  const downloadedSongs = Object.values(useDownloads.getState().songs);
  const downloadedCount = downloadedSongs.length;

  let downloadsBytes = 0;
  let cacheBytes = await estimateAsyncStorageCacheBytes();
  let freeDiskBytes: number | null = null;

  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') {
          cacheBytes = Math.max(cacheBytes, est.usage);
        }
        if (typeof est.quota === 'number' && typeof est.usage === 'number') {
          freeDiskBytes = Math.max(0, est.quota - est.usage);
        }
      } catch {
        // ignore unsupported storage estimate
      }
    }
  } else {
    for (const entry of downloadedSongs) {
      try {
        const info = await FileSystem.getInfoAsync(entry.localUri);
        if (info.exists && !info.isDirectory && typeof info.size === 'number') {
          downloadsBytes += info.size;
        }
      } catch {
        // ignore missing file
      }
    }

    let dirCacheBytes = 0;
    if (FileSystem.cacheDirectory) {
      dirCacheBytes = await getDirectoryBytes(FileSystem.cacheDirectory);
      cacheBytes += dirCacheBytes;
    }

    try {
      freeDiskBytes = await FileSystem.getFreeDiskStorageAsync();
    } catch {
      freeDiskBytes = null;
    }

    return {
      cacheBytes,
      songCacheBytes: Math.max(0, cacheBytes - dirCacheBytes),
      imageCacheBytes: Math.max(0, Math.round(dirCacheBytes)),
      downloadsBytes,
      downloadedCount,
      freeDiskBytes,
      isLowDisk: isLowDiskSpace(freeDiskBytes),
    };
  }

  return {
    cacheBytes,
    songCacheBytes: cacheBytes,
    imageCacheBytes: 0,
    downloadsBytes,
    downloadedCount,
    freeDiskBytes,
    isLowDisk: isLowDiskSpace(freeDiskBytes),
  };
}

export async function clearSongCache(): Promise<void> {
  try {
    clearStreamCache();
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter(isVolatileCacheKey);
    if (cacheKeys.length > 0) {
      await Promise.all(cacheKeys.map((k) => AsyncStorage.removeItem(k)));
    }
    logger.info('storage', 'song_cache.cleared', { context: { removedKeys: cacheKeys.length } });
  } catch (err) {
    logger.warn('storage', 'song_cache.clear_failed', { error: err });
  }
}

export async function clearImageCache(): Promise<void> {
  try {
    await Image.clearDiskCache?.();
    await Image.clearMemoryCache?.();
    logger.info('storage', 'image_cache.cleared');
  } catch (err) {
    logger.warn('storage', 'image_cache.clear_failed', { error: err });
  }
}

export async function clearAppCache(): Promise<void> {
  try {
    clearStreamCache();
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter(isVolatileCacheKey);
    if (cacheKeys.length > 0) {
      await Promise.all(cacheKeys.map((k) => AsyncStorage.removeItem(k)));
    }
  } catch (err) {
    logger.warn('storage', 'cache.asyncstorage_clear_failed', { error: err });
  }

  try {
    await Image.clearMemoryCache?.();
    await Image.clearDiskCache?.();
  } catch {
    // ignore image cache clear failure
  }

  if (Platform.OS !== 'web' && FileSystem.cacheDirectory) {
    try {
      const entries = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory);
      for (const name of entries) {
        const target = FileSystem.cacheDirectory.endsWith('/')
          ? `${FileSystem.cacheDirectory}${name}`
          : `${FileSystem.cacheDirectory}/${name}`;
        await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
      }
    } catch (err) {
      logger.warn('storage', 'cache.fs_clear_failed', { error: err });
    }
  }

  logger.info('storage', 'cache.cleared');
}

/**
 * Automatically clears volatile playback/search/lyrics caches whenever a new
 * app version is installed so stale cached URLs never break playback after an
 * update. User data (likes, playlists, downloads, settings, login) is untouched.
 */
export async function clearCachesOnVersionChange(currentVersion: string): Promise<boolean> {
  const normalized = (currentVersion || '').trim();
  if (!normalized) return false;
  try {
    const prev = await AsyncStorage.getItem(LAST_APP_VERSION_KEY);
    if (prev === normalized) return false;
    await clearAppCache();
    await AsyncStorage.setItem(LAST_APP_VERSION_KEY, normalized);
    logger.info('storage', 'cache.auto_cleared_on_update', {
      context: { from: prev ?? 'none', to: normalized },
    });
    return true;
  } catch (err) {
    logger.warn('storage', 'cache.version_check_failed', { error: err });
    return false;
  }
}
