import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { parseReleaseFeatures } from '../api/appUpdate';
import { useAppUpdate } from '../store/appUpdate';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';
import { useScale } from '../theme/layout';
import { IS_TV, tv } from '../theme/tokens';

type ActionKey =
  | 'cancel'
  | 'later'
  | 'confirm'
  | 'close'
  | 'install'
  | 'retry'
  | 'ok';

const tvPreferredFocus = (v: boolean): Partial<PressableProps> =>
  IS_TV && v
    ? ({ hasTVPreferredFocus: true } as Partial<PressableProps>)
    : {};

function formatMb(bytes: number): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function PunjabiBeatsPreviewBanner({
  versionName,
  k,
}: {
  versionName: string;
  k: number;
}) {
  const barHeights = [14, 24, 18, 28, 16, 22];
  return (
    <View
      style={[
        s.banner,
        {
          height: tv(112 * k),
          borderRadius: 12 * k,
          padding: 12 * k,
        },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255,255,255,0.11)',
          'rgba(24,24,30,0.88)',
          'rgba(10,10,14,0.96)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.bannerTopRow}>
        <View style={[s.bannerBrand, { gap: 8 * k }]}>
          <View
            style={[
              s.bannerIconWrap,
              {
                width: 24 * k,
                height: 24 * k,
                borderRadius: 6 * k,
              },
            ]}
          >
            <Image
              source={require('../../assets/icon.png')}
              style={s.bannerIcon}
              contentFit="cover"
            />
          </View>
          <Text
            style={{
              fontFamily: FONT_SEMI,
              fontSize: tv(13 * k),
              color: UI.text,
            }}
          >
            Punjabi Beats
          </Text>
        </View>

        <View
          style={[
            s.versionPill,
            {
              paddingHorizontal: 9 * k,
              paddingVertical: 3 * k,
              borderRadius: 999,
            },
          ]}
        >
          <Text
            style={{
              fontFamily: FONT_SEMI,
              fontSize: tv(11 * k),
              color: UI.text,
            }}
          >
            {`v${versionName}`}
          </Text>
        </View>
      </View>

      <View style={[s.bannerVisualRow, { gap: 12 * k, marginTop: 10 * k }]}>
        <View
          style={[
            s.waveBox,
            {
              borderRadius: 10 * k,
              paddingHorizontal: 10 * k,
              paddingVertical: 8 * k,
              gap: 4 * k,
            },
          ]}
        >
          {barHeights.map((h, idx) => (
            <View
              key={idx}
              style={{
                width: 3.5 * k,
                height: h * k,
                borderRadius: 999,
                backgroundColor:
                  idx % 2 === 0
                    ? 'rgba(255,255,255,0.88)'
                    : 'rgba(255,255,255,0.38)',
              }}
            />
          ))}
        </View>

        <View style={[s.lyricPreviewCard, { borderRadius: 10 * k, padding: 10 * k, gap: 6 * k }]}>
          <View style={s.lyricPreviewRow}>
            <View style={{ flex: 1, gap: 5 * k }}>
              <View style={[s.previewBar, { width: '78%', height: 5 * k, backgroundColor: 'rgba(255,255,255,0.82)' }]} />
              <View style={[s.previewBar, { width: '56%', height: 4 * k, backgroundColor: 'rgba(255,255,255,0.34)' }]} />
              <View style={[s.previewBar, { width: '66%', height: 4 * k, backgroundColor: 'rgba(255,255,255,0.20)' }]} />
            </View>
            <View
              style={[
                s.miniPlayDot,
                { width: 24 * k, height: 24 * k, borderRadius: 12 * k },
              ]}
            >
              <Svg width={10 * k} height={10 * k} viewBox="0 0 24 24">
                <Path d="M8 5v14l11-7z" fill={UI.primaryText} />
              </Svg>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

export function AppUpdateModal() {
  const k = useScale();
  const phase = useAppUpdate((st) => st.phase);
  const checkForUpdates = useAppUpdate((st) => st.checkForUpdates);
  const startDownload = useAppUpdate((st) => st.startDownload);
  const cancelDownload = useAppUpdate((st) => st.cancelDownload);
  const installReady = useAppUpdate((st) => st.installReady);
  const dismiss = useAppUpdate((st) => st.dismiss);

  const checkedRef = useRef(false);
  const [focusedBtn, setFocusedBtn] = useState<ActionKey | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hostname !== '127.0.0.1') return;
    if (checkedRef.current) return;
    checkedRef.current = true;
    void checkForUpdates(false);
  }, [checkForUpdates]);

  useEffect(() => {
    setFocusedBtn(null);
  }, [phase.kind]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      phase.kind === 'hidden' ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (phase.kind === 'downloading') {
          void cancelDownload();
        } else {
          dismiss();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [phase.kind, cancelDownload, dismiss]);

  const featureInfo =
    phase.kind === 'available' ||
    phase.kind === 'downloading' ||
    phase.kind === 'ready'
      ? phase.info
      : phase.kind === 'error'
        ? phase.info
        : null;

  const features = useMemo(
    () => (featureInfo ? parseReleaseFeatures(featureInfo.releaseNotes) : []),
    [featureInfo],
  );

  if (phase.kind === 'hidden') {
    return null;
  }

  const handleCloseRequest = () => {
    if (phase.kind === 'downloading') {
      void cancelDownload();
    } else {
      dismiss();
    }
  };

  let statusText = '';
  switch (phase.kind) {
    case 'checking':
      statusText = 'Checking for updates…';
      break;
    case 'available': {
      const mb = formatMb(phase.info.sizeBytes);
      statusText = mb
        ? `Punjabi Beats ${phase.info.versionName} is available (${mb})`
        : `Punjabi Beats ${phase.info.versionName} is available`;
      break;
    }
    case 'downloading':
      statusText = `Downloading Punjabi Beats ${phase.info.versionName}...`;
      break;
    case 'ready':
      statusText = `Ready to install v${phase.info.versionName}`;
      break;
    case 'up_to_date':
      statusText = `Punjabi Beats v${phase.currentVersion} is up to date`;
      break;
    case 'error':
      statusText = phase.message;
      break;
  }

  const pct =
    phase.kind === 'downloading'
      ? Math.round(Math.min(1, Math.max(0, phase.progress)) * 100)
      : 0;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={handleCloseRequest}
    >
      <View style={[s.backdrop, { padding: 24 * k }]}>
        <View
          style={[
            s.card,
            {
              maxWidth: tv(348 * k),
              borderRadius: 24 * k,
            },
          ]}
        >
          <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
          <LinearGradient
            pointerEvents="none"
            colors={[
              'rgba(255,255,255,0.09)',
              'rgba(255,255,255,0.01)',
              'rgba(255,255,255,0.06)',
            ]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
          />

          <View
            style={{
              paddingHorizontal: 20 * k,
              paddingTop: 22 * k,
              paddingBottom: 18 * k,
              gap: 14 * k,
              flexShrink: 1,
              minHeight: 0,
            }}
          >
            <View style={{ alignItems: 'center', gap: 6 * k }}>
              <Text
                testID="update-modal-title"
                style={{
                  fontFamily: FONT_BOLD,
                  fontSize: tv(19 * k),
                  color: UI.text,
                  textAlign: 'center',
                }}
              >
                Software Update
              </Text>
              <Text
                testID="update-modal-status"
                style={{
                  fontFamily: FONT_MED,
                  fontSize: tv(13.5 * k),
                  color:
                    phase.kind === 'error'
                      ? UI.danger
                      : 'rgba(255,255,255,0.78)',
                  textAlign: 'center',
                  lineHeight: tv(19 * k),
                }}
              >
                {statusText}
              </Text>
            </View>

            {phase.kind === 'checking' && (
              <View style={{ paddingVertical: 8 * k, alignItems: 'center' }}>
                <ActivityIndicator color={UI.text} size="small" />
              </View>
            )}

            {phase.kind === 'downloading' && (
              <View style={{ gap: 7 * k }}>
                <View
                  style={[
                    s.progressTrack,
                    { height: 5 * k, borderRadius: 999 },
                  ]}
                >
                  <View
                    testID="update-progress-fill"
                    style={[
                      s.progressFill,
                      { width: `${pct}%`, borderRadius: 999 },
                    ]}
                  />
                </View>
                {phase.totalBytes > 0 && (
                  <Text
                    style={{
                      fontFamily: FONT_MED,
                      fontSize: tv(11.5 * k),
                      color: UI.muted,
                      textAlign: 'center',
                    }}
                  >
                    {`${pct}% · ${formatMb(phase.downloadedBytes) ?? '0.0 MB'} / ${formatMb(phase.totalBytes) ?? ''}`}
                  </Text>
                )}
              </View>
            )}

            {featureInfo && (
              <View style={{ gap: 10 * k, flexShrink: 1, minHeight: 0 }}>
                <Text
                  style={{
                    fontFamily: FONT_MED,
                    fontSize: tv(13 * k),
                    color: 'rgba(255,255,255,0.72)',
                  }}
                >
                  What's new
                </Text>

                <PunjabiBeatsPreviewBanner
                  versionName={featureInfo.versionName}
                  k={k}
                />

                <Text
                  style={{
                    fontFamily: FONT_BOLD,
                    fontSize: tv(18 * k),
                    color: UI.text,
                    marginTop: 2 * k,
                  }}
                >
                  Top Features
                </Text>

                <ScrollView
                  style={{ flexShrink: 1, minHeight: 0, maxHeight: tv(116 * k) }}
                  showsVerticalScrollIndicator={false}
                >
                  <View style={{ gap: 6 * k }}>
                    {features.map((feat, idx) => (
                      <View
                        key={`${idx}-${feat.slice(0, 16)}`}
                        style={[s.featureRow, { gap: 8 * k }]}
                      >
                        <Text
                          style={{
                            fontFamily: FONT_BOLD,
                            fontSize: tv(14 * k),
                            color: UI.text,
                            lineHeight: tv(20 * k),
                          }}
                        >
                          •
                        </Text>
                        <Text
                          style={{
                            flex: 1,
                            fontFamily: FONT_MED,
                            fontSize: tv(13.5 * k),
                            color: 'rgba(255,255,255,0.88)',
                            lineHeight: tv(20 * k),
                          }}
                        >
                          {feat}
                        </Text>
                      </View>
                    ))}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>

          <View style={s.actionBar}>
            {phase.kind === 'downloading' && (
              <Pressable
                testID="update-cancel-btn"
                accessibilityRole="button"
                accessibilityLabel="Cancel update download"
                onPress={() => void cancelDownload()}
                onFocus={() => setFocusedBtn('cancel')}
                onBlur={() => setFocusedBtn((cur) => (cur === 'cancel' ? null : cur))}
                {...tvPreferredFocus(true)}
                style={({ pressed }) => [
                  s.actionBtn,
                  { height: tv(50 * k) },
                  focusedBtn === 'cancel' && s.actionBtnFocused,
                  pressed && s.actionBtnPressed,
                ]}
              >
                <Text
                  style={{
                    fontFamily: FONT_MED,
                    fontSize: tv(16 * k),
                    color: UI.text,
                  }}
                >
                  Cancel
                </Text>
              </Pressable>
            )}

            {phase.kind === 'checking' && (
              <Pressable
                testID="update-cancel-btn"
                accessibilityRole="button"
                accessibilityLabel="Cancel update check"
                onPress={dismiss}
                onFocus={() => setFocusedBtn('cancel')}
                onBlur={() => setFocusedBtn((cur) => (cur === 'cancel' ? null : cur))}
                {...tvPreferredFocus(true)}
                style={({ pressed }) => [
                  s.actionBtn,
                  { height: tv(50 * k) },
                  focusedBtn === 'cancel' && s.actionBtnFocused,
                  pressed && s.actionBtnPressed,
                ]}
              >
                <Text
                  style={{
                    fontFamily: FONT_MED,
                    fontSize: tv(16 * k),
                    color: UI.text,
                  }}
                >
                  Cancel
                </Text>
              </Pressable>
            )}

            {phase.kind === 'up_to_date' && (
              <Pressable
                testID="update-ok-btn"
                accessibilityRole="button"
                accessibilityLabel="OK"
                onPress={dismiss}
                onFocus={() => setFocusedBtn('ok')}
                onBlur={() => setFocusedBtn((cur) => (cur === 'ok' ? null : cur))}
                {...tvPreferredFocus(true)}
                style={({ pressed }) => [
                  s.actionBtn,
                  { height: tv(50 * k) },
                  focusedBtn === 'ok' && s.actionBtnFocused,
                  pressed && s.actionBtnPressed,
                ]}
              >
                <Text
                  style={{
                    fontFamily: FONT_SEMI,
                    fontSize: tv(16 * k),
                    color: UI.text,
                  }}
                >
                  OK
                </Text>
              </Pressable>
            )}

            {phase.kind === 'available' && (
              <>
                <Pressable
                  testID="update-later-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Later"
                  onPress={dismiss}
                  onFocus={() => setFocusedBtn('later')}
                  onBlur={() => setFocusedBtn((cur) => (cur === 'later' ? null : cur))}
                  style={({ pressed }) => [
                    s.actionBtn,
                    { height: tv(50 * k) },
                    focusedBtn === 'later' && s.actionBtnFocused,
                    pressed && s.actionBtnPressed,
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_MED,
                      fontSize: tv(16 * k),
                      color: 'rgba(255,255,255,0.78)',
                    }}
                  >
                    Later
                  </Text>
                </Pressable>
                <View style={s.actionDivider} />
                <Pressable
                  testID="update-confirm-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Update"
                  onPress={() => void startDownload(phase.info)}
                  onFocus={() => setFocusedBtn('confirm')}
                  onBlur={() => setFocusedBtn((cur) => (cur === 'confirm' ? null : cur))}
                  {...tvPreferredFocus(true)}
                  style={({ pressed }) => [
                    s.actionBtn,
                    { height: tv(50 * k) },
                    focusedBtn === 'confirm' && s.actionBtnFocused,
                    pressed && s.actionBtnPressed,
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_SEMI,
                      fontSize: tv(16 * k),
                      color: UI.text,
                    }}
                  >
                    Update
                  </Text>
                </Pressable>
              </>
            )}

            {phase.kind === 'ready' && (
              <>
                <Pressable
                  testID="update-close-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={dismiss}
                  onFocus={() => setFocusedBtn('close')}
                  onBlur={() => setFocusedBtn((cur) => (cur === 'close' ? null : cur))}
                  style={({ pressed }) => [
                    s.actionBtn,
                    { height: tv(50 * k) },
                    focusedBtn === 'close' && s.actionBtnFocused,
                    pressed && s.actionBtnPressed,
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_MED,
                      fontSize: tv(16 * k),
                      color: 'rgba(255,255,255,0.78)',
                    }}
                  >
                    Close
                  </Text>
                </Pressable>
                <View style={s.actionDivider} />
                <Pressable
                  testID="update-install-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Install Now"
                  onPress={() => void installReady()}
                  onFocus={() => setFocusedBtn('install')}
                  onBlur={() => setFocusedBtn((cur) => (cur === 'install' ? null : cur))}
                  {...tvPreferredFocus(true)}
                  style={({ pressed }) => [
                    s.actionBtn,
                    { height: tv(50 * k) },
                    focusedBtn === 'install' && s.actionBtnFocused,
                    pressed && s.actionBtnPressed,
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_SEMI,
                      fontSize: tv(16 * k),
                      color: UI.text,
                    }}
                  >
                    Install Now
                  </Text>
                </Pressable>
              </>
            )}

            {phase.kind === 'error' && (
              <>
                <Pressable
                  testID="update-cancel-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  onPress={dismiss}
                  onFocus={() => setFocusedBtn('cancel')}
                  onBlur={() => setFocusedBtn((cur) => (cur === 'cancel' ? null : cur))}
                  style={({ pressed }) => [
                    s.actionBtn,
                    { height: tv(50 * k) },
                    focusedBtn === 'cancel' && s.actionBtnFocused,
                    pressed && s.actionBtnPressed,
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_MED,
                      fontSize: tv(16 * k),
                      color: 'rgba(255,255,255,0.78)',
                    }}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <View style={s.actionDivider} />
                <Pressable
                  testID="update-retry-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Retry"
                  onPress={() =>
                    phase.info
                      ? void startDownload(phase.info)
                      : void checkForUpdates(true)
                  }
                  onFocus={() => setFocusedBtn('retry')}
                  onBlur={() => setFocusedBtn((cur) => (cur === 'retry' ? null : cur))}
                  {...tvPreferredFocus(true)}
                  style={({ pressed }) => [
                    s.actionBtn,
                    { height: tv(50 * k) },
                    focusedBtn === 'retry' && s.actionBtnFocused,
                    pressed && s.actionBtnPressed,
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_SEMI,
                      fontSize: tv(16 * k),
                      color: UI.text,
                    }}
                  >
                    Retry
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: UI.backdrop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxHeight: '100%',
    backgroundColor: UI.dialogBg,
    borderWidth: 1,
    borderColor: UI.border,
    overflow: 'hidden',
  },
  progressTrack: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  banner: {
    width: '100%',
    backgroundColor: 'rgba(14,14,18,0.92)',
    borderWidth: 1,
    borderColor: UI.border,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bannerIconWrap: {
    overflow: 'hidden',
    backgroundColor: UI.pillBg,
    borderWidth: 1,
    borderColor: UI.border,
  },
  bannerIcon: {
    width: '100%',
    height: '100%',
  },
  versionPill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  bannerVisualRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    flex: 1,
  },
  waveBox: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  lyricPreviewCard: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  lyricPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewBar: {
    borderRadius: 999,
  },
  miniPlayDot: {
    backgroundColor: UI.primaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  actionDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnFocused: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  actionBtnPressed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
});
