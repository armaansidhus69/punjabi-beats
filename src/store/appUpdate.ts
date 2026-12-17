import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { create } from 'zustand';
import {
  type AppUpdateInfo,
  fetchLatestReleaseStatus,
  type UpdatePlatform,
} from '../api/appUpdate';

export type UpdatePhase =
  | { kind: 'hidden' }
  | { kind: 'checking' }
  | { kind: 'available'; info: AppUpdateInfo }
  | {
      kind: 'downloading';
      info: AppUpdateInfo;
      progress: number;
      downloadedBytes: number;
      totalBytes: number;
    }
  | { kind: 'ready'; info: AppUpdateInfo; contentUri: string }
  | { kind: 'up_to_date'; currentVersion: string }
  | { kind: 'error'; info: AppUpdateInfo | null; message: string };

export interface AppUpdateState {
  phase: UpdatePhase;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  startDownload: (info: AppUpdateInfo) => Promise<void>;
  cancelDownload: () => Promise<void>;
  installReady: () => Promise<void>;
  dismiss: () => void;
}

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const FLAG_ACTIVITY_NEW_TASK = 268435456;
const APK_MIME_TYPE = 'application/vnd.android.package-archive';
const FALLBACK_RELEASE_URL =
  'https://github.com/armaansidhus69/punjabi-beats/releases/latest';

let activeDownload: FileSystem.DownloadResumable | null = null;
let activeLocalUri: string | null = null;
let activeCheckController: AbortController | null = null;
let downloadRunId = 0;
let checkRunId = 0;

function isSafeHttpsUrl(url: string): boolean {
  if (!url.startsWith('https://')) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function resolveUpdatePlatform(): UpdatePlatform {
  if (Platform.OS === 'android') return 'android';
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'windows') return 'windows';
  if (Platform.OS === 'macos') return 'macos';

  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const hint = `${nav.userAgentData?.platform ?? ''} ${nav.platform ?? ''} ${nav.userAgent ?? ''}`;
    if (/win/i.test(hint)) return 'windows';
    if (/mac/i.test(hint)) return 'macos';
    if (!/android/i.test(hint) && /linux|x11/i.test(hint)) return 'linux';
  }

  return 'web';
}

async function cleanupFile(uri: string | null): Promise<void> {
  if (!uri) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Ignore cleanup errors on already-removed or inaccessible cache files.
  }
}

async function cancelResumable(dl: FileSystem.DownloadResumable | null): Promise<void> {
  if (!dl) return;
  try {
    await dl.cancelAsync();
    return;
  } catch {
    // Fall back to pauseAsync if cancelAsync is unsupported on a given runtime.
  }
  try {
    await dl.pauseAsync();
  } catch {
    // Ignore cancellation errors.
  }
}

let installerActive = false;

async function launchApkInstaller(contentUri: string): Promise<void> {
  if (installerActive) return;
  installerActive = true;
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
      type: APK_MIME_TYPE,
    });
  } finally {
    installerActive = false;
  }
}

export const useAppUpdate = create<AppUpdateState>((set, get) => ({
  phase: { kind: 'hidden' },

  checkForUpdates: async (manual = false) => {
    const currentKind = get().phase.kind;
    if (currentKind === 'downloading' || currentKind === 'ready') {
      return;
    }

    const runId = ++checkRunId;
    activeCheckController?.abort();
    const controller = new AbortController();
    activeCheckController = controller;

    if (manual) {
      set({ phase: { kind: 'checking' } });
    }

    const currentVersion = Constants.expoConfig?.version ?? '1.0.0';
    const platform = resolveUpdatePlatform();
    const result = await fetchLatestReleaseStatus(
      currentVersion,
      platform,
      controller.signal,
    );

    if (activeCheckController === controller) {
      activeCheckController = null;
    }
    if (runId !== checkRunId || controller.signal.aborted) {
      return;
    }
    const latestKind = get().phase.kind;
    if (latestKind === 'downloading' || latestKind === 'ready') {
      return;
    }

    if (result.status === 'update_available') {
      set({ phase: { kind: 'available', info: result.info } });
      return;
    }

    if (manual) {
      if (result.status === 'up_to_date') {
        set({ phase: { kind: 'up_to_date', currentVersion } });
      } else {
        set({ phase: { kind: 'error', info: null, message: result.message } });
      }
    }
  },

  startDownload: async (info) => {
    if (get().phase.kind === 'downloading') {
      return;
    }

    if (Platform.OS !== 'android') {
      const targetUrl =
        info.downloadUrl || info.releaseUrl || FALLBACK_RELEASE_URL;
      if (!isSafeHttpsUrl(targetUrl)) {
        set({
          phase: {
            kind: 'error',
            info,
            message: 'Invalid update download URL.',
          },
        });
        return;
      }

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && typeof window.open === 'function') {
          window.open(targetUrl, '_blank', 'noopener,noreferrer');
        }
      } else {
        try {
          await Linking.openURL(targetUrl);
        } catch (err) {
          set({
            phase: {
              kind: 'error',
              info,
              message:
                err instanceof Error && err.message
                  ? err.message
                  : 'Could not open update download link.',
            },
          });
          return;
        }
      }

      set({ phase: { kind: 'hidden' } });
      return;
    }

    if (!isSafeHttpsUrl(info.apkUrl)) {
      set({
        phase: {
          kind: 'error',
          info,
          message: 'Invalid APK download URL.',
        },
      });
      return;
    }

    if (!FileSystem.cacheDirectory) {
      set({
        phase: {
          kind: 'error',
          info,
          message: 'Storage cache directory is unavailable.',
        },
      });
      return;
    }

    const runId = ++downloadRunId;
    const prevDownload = activeDownload;
    const prevUri = activeLocalUri;
    activeDownload = null;
    activeLocalUri = null;

    const rawName = info.apkName || `punjabi-beats-${info.versionName}.apk`;
    const safeName = rawName.replace(/[^A-Za-z0-9._-]/g, '_');
    const localUri = `${FileSystem.cacheDirectory}${safeName}`;

    set({
      phase: {
        kind: 'downloading',
        info,
        progress: 0,
        downloadedBytes: 0,
        totalBytes: info.sizeBytes,
      },
    });

    if (prevDownload) {
      await cancelResumable(prevDownload);
    }
    if (prevUri) {
      await cleanupFile(prevUri);
    }
    if (runId !== downloadRunId) {
      return;
    }

    activeLocalUri = localUri;
    let resumable: FileSystem.DownloadResumable | null = null;

    try {
      const existing = await FileSystem.getInfoAsync(localUri);
      if (runId !== downloadRunId) {
        if (activeLocalUri !== localUri) {
          await cleanupFile(localUri);
        }
        return;
      }
      if (existing.exists) {
        await FileSystem.deleteAsync(localUri, { idempotent: true });
      }
      if (runId !== downloadRunId) {
        if (activeLocalUri !== localUri) {
          await cleanupFile(localUri);
        }
        return;
      }

      resumable = FileSystem.createDownloadResumable(
        info.apkUrl,
        localUri,
        {},
        (progressData) => {
          if (runId !== downloadRunId) return;
          const total =
            progressData.totalBytesExpectedToWrite > 0
              ? progressData.totalBytesExpectedToWrite
              : info.sizeBytes;
          const downloaded = progressData.totalBytesWritten;
          const pct = total > 0 ? Math.min(1, Math.max(0, downloaded / total)) : 0;
          set({
            phase: {
              kind: 'downloading',
              info,
              progress: pct,
              downloadedBytes: downloaded,
              totalBytes: total,
            },
          });
        },
      );

      activeDownload = resumable;
      const result = await resumable.downloadAsync();
      if (activeDownload === resumable) {
        activeDownload = null;
      }

      if (runId !== downloadRunId) {
        if (activeLocalUri !== localUri) {
          await cleanupFile(localUri);
        }
        return;
      }

      if (!result?.uri) {
        throw new Error('Download did not return a file.');
      }

      const contentUri = await FileSystem.getContentUriAsync(result.uri);
      if (runId !== downloadRunId) {
        if (activeLocalUri !== localUri) {
          await cleanupFile(localUri);
        }
        return;
      }

      set({ phase: { kind: 'ready', info, contentUri } });
      await launchApkInstaller(contentUri);
    } catch (err) {
      if (resumable && activeDownload === resumable) {
        activeDownload = null;
      }
      if (runId !== downloadRunId) {
        if (activeLocalUri !== localUri) {
          await cleanupFile(localUri);
        }
        return;
      }
      if (activeLocalUri === localUri) {
        activeLocalUri = null;
      }
      await cleanupFile(localUri);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Download failed. Please try again.';
      set({ phase: { kind: 'error', info, message: msg } });
    }
  },

  cancelDownload: async () => {
    checkRunId += 1;
    activeCheckController?.abort();
    activeCheckController = null;

    downloadRunId += 1;
    const dl = activeDownload;
    const uri = activeLocalUri;
    activeDownload = null;
    activeLocalUri = null;

    set({ phase: { kind: 'hidden' } });

    await cancelResumable(dl);
    await cleanupFile(uri);
  },

  installReady: async () => {
    const current = get().phase;
    if (current.kind !== 'ready') return;
    try {
      await launchApkInstaller(current.contentUri);
    } catch (err) {
      set({
        phase: {
          kind: 'error',
          info: current.info,
          message:
            err instanceof Error && err.message
              ? err.message
              : 'Could not open installer.',
        },
      });
    }
  },

  dismiss: () => {
    checkRunId += 1;
    activeCheckController?.abort();
    activeCheckController = null;

    if (get().phase.kind === 'downloading') {
      void get().cancelDownload();
      return;
    }

    set({ phase: { kind: 'hidden' } });
  },
}));

(globalThis as { __pbAppUpdate?: typeof useAppUpdate }).__pbAppUpdate =
  useAppUpdate;
