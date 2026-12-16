import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { AppUpdateInfo, fetchLatestRelease } from '../api/appUpdate';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { G } from '../theme/glass';
import { C } from '../theme/tokens';

type ModalPhase =
  | { kind: 'hidden' }
  | { kind: 'available'; info: AppUpdateInfo }
  | {
      kind: 'downloading';
      info: AppUpdateInfo;
      progress: number;
      downloadedBytes: number;
      totalBytes: number;
    }
  | { kind: 'ready'; info: AppUpdateInfo; contentUri: string }
  | { kind: 'error'; info: AppUpdateInfo; message: string };

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const FLAG_ACTIVITY_NEW_TASK = 268435456;
const APK_MIME_TYPE = 'application/vnd.android.package-archive';

function formatMb(bytes: number): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function launchApkInstaller(contentUri: string): Promise<void> {
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
    type: APK_MIME_TYPE,
  });
}

export function AppUpdateModal() {
  const [phase, setPhase] = useState<ModalPhase>({ kind: 'hidden' });
  const checkedRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (checkedRef.current) return;
    checkedRef.current = true;

    const currentVersion = Constants.expoConfig?.version ?? '1.0.0';
    let cancelled = false;
    fetchLatestRelease(currentVersion).then((info) => {
      if (!cancelled && info) {
        setPhase({ kind: 'available', info });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (Platform.OS !== 'android' || phase.kind === 'hidden') {
    return null;
  }

  const startDownload = async (info: AppUpdateInfo) => {
    if (!FileSystem.cacheDirectory) {
      setPhase({
        kind: 'error',
        info,
        message: 'Storage cache directory is unavailable.',
      });
      return;
    }
    const safeName = info.apkName.replace(/[^A-Za-z0-9._-]/g, '_');
    const localUri = `${FileSystem.cacheDirectory}${safeName}`;
    setPhase({
      kind: 'downloading',
      info,
      progress: 0,
      downloadedBytes: 0,
      totalBytes: info.sizeBytes,
    });

    try {
      const existing = await FileSystem.getInfoAsync(localUri);
      if (existing.exists) {
        await FileSystem.deleteAsync(localUri, { idempotent: true });
      }
      const resumable = FileSystem.createDownloadResumable(
        info.apkUrl,
        localUri,
        {},
        (progressData) => {
          const total =
            progressData.totalBytesExpectedToWrite > 0
              ? progressData.totalBytesExpectedToWrite
              : info.sizeBytes;
          const downloaded = progressData.totalBytesWritten;
          const pct = total > 0 ? Math.min(1, Math.max(0, downloaded / total)) : 0;
          setPhase({
            kind: 'downloading',
            info,
            progress: pct,
            downloadedBytes: downloaded,
            totalBytes: total,
          });
        },
      );
      const result = await resumable.downloadAsync();
      if (!result?.uri) {
        throw new Error('Download did not return a file.');
      }
      const contentUri = await FileSystem.getContentUriAsync(result.uri);
      setPhase({ kind: 'ready', info, contentUri });
      await launchApkInstaller(contentUri);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Download failed. Please try again.';
      setPhase({ kind: 'error', info, message: msg });
    }
  };

  const isDownloading = phase.kind === 'downloading';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isDownloading) setPhase({ kind: 'hidden' });
      }}
    >
      <View style={s.backdrop}>
        <View style={s.card}>
          <Text style={s.title}>
            {phase.kind === 'available' && `Update Available (v${phase.info.versionName})`}
            {phase.kind === 'downloading' && 'Downloading Update…'}
            {phase.kind === 'ready' && 'Ready to Install'}
            {phase.kind === 'error' && 'Update Failed'}
          </Text>

          {phase.kind === 'available' && (
            <>
              <Text style={s.subtitle}>
                {formatMb(phase.info.sizeBytes)
                  ? `A new version of Punjabi Beats is ready (${formatMb(phase.info.sizeBytes)}).`
                  : 'A new version of Punjabi Beats is ready.'}
              </Text>
              {phase.info.releaseNotes.length > 0 && (
                <ScrollView style={s.notesScroll}>
                  <Text style={s.notes}>{phase.info.releaseNotes}</Text>
                </ScrollView>
              )}
            </>
          )}

          {phase.kind === 'downloading' && (
            <View style={s.progressWrap}>
              <View style={s.progressTrack}>
                <View
                  style={[
                    s.progressFill,
                    { width: `${Math.round(phase.progress * 100)}%` },
                  ]}
                />
              </View>
              <Text style={s.subtitle}>
                {phase.totalBytes > 0
                  ? `${Math.round(phase.progress * 100)}%  •  ${formatMb(phase.downloadedBytes) ?? '0.0 MB'} / ${formatMb(phase.totalBytes) ?? ''}`
                  : `Downloading v${phase.info.versionName}…`}
              </Text>
            </View>
          )}

          {phase.kind === 'ready' && (
            <Text style={s.subtitle}>
              v{phase.info.versionName} is downloaded. Tap Install Now if the Android installer did not open automatically.
            </Text>
          )}

          {phase.kind === 'error' && <Text style={s.errorText}>{phase.message}</Text>}

          {!isDownloading && (
            <View style={s.actions}>
              <Pressable
                style={s.secondaryBtn}
                onPress={() => setPhase({ kind: 'hidden' })}
              >
                <Text style={s.secondaryLabel}>
                  {phase.kind === 'ready' ? 'Close' : 'Later'}
                </Text>
              </Pressable>

              {phase.kind === 'available' && (
                <Pressable
                  style={s.primaryBtn}
                  onPress={() => startDownload(phase.info)}
                >
                  <Text style={s.primaryLabel}>Update</Text>
                </Pressable>
              )}

              {phase.kind === 'ready' && (
                <Pressable
                  style={s.primaryBtn}
                  onPress={() => {
                    launchApkInstaller(phase.contentUri).catch((e) => {
                      setPhase({
                        kind: 'error',
                        info: phase.info,
                        message:
                          e instanceof Error
                            ? e.message
                            : 'Could not open installer.',
                      });
                    });
                  }}
                >
                  <Text style={s.primaryLabel}>Install Now</Text>
                </Pressable>
              )}

              {phase.kind === 'error' && (
                <Pressable
                  style={s.primaryBtn}
                  onPress={() => startDownload(phase.info)}
                >
                  <Text style={s.primaryLabel}>Retry</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: G.panelStrong,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    padding: 20,
    gap: 12,
  },
  title: {
    fontFamily: FONT_BOLD,
    fontSize: 18,
    color: '#FFFFFF',
  },
  subtitle: {
    fontFamily: FONT_MED,
    fontSize: 14,
    color: 'rgba(255,255,255,0.78)',
    lineHeight: 20,
  },
  notesScroll: {
    maxHeight: 160,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    padding: 12,
  },
  notes: {
    fontFamily: FONT_MED,
    fontSize: 13,
    color: 'rgba(255,255,255,0.72)',
    lineHeight: 19,
  },
  progressWrap: {
    gap: 8,
    paddingVertical: 6,
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: C.green,
  },
  errorText: {
    fontFamily: FONT_MED,
    fontSize: 13,
    color: C.red,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  secondaryLabel: {
    fontFamily: FONT_SEMI,
    fontSize: 14,
    color: 'rgba(255,255,255,0.78)',
  },
  primaryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: C.green,
  },
  primaryLabel: {
    fontFamily: FONT_BOLD,
    fontSize: 14,
    color: '#050805',
  },
});
