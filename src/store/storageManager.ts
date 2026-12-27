import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import { Platform } from 'react-native';
import { useDownloads } from './downloads';
import { isLowDiskSpace } from './storageManagerLogic';
import { logger } from '../utils/logger';

export interface StorageStats {
  cacheBytes: number;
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

    if (FileSystem.cacheDirectory) {
      cacheBytes += await getDirectoryBytes(FileSystem.cacheDirectory);
    }

    try {
      freeDiskBytes = await FileSystem.getFreeDiskStorageAsync();
    } catch {
      freeDiskBytes = null;
    }
  }

  return {
    cacheBytes,
    downloadsBytes,
    downloadedCount,
    freeDiskBytes,
    isLowDisk: isLowDiskSpace(freeDiskBytes),
  };
}

export async function clearAppCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter((k) => k.startsWith('lyrics:'));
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
