import { useRef, useState } from 'react';
import { Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import * as FileSystem from 'expo-file-system/legacy';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import ViewShot from 'react-native-view-shot';
import type { Song } from '../api/saavn';
import { songShareUrl } from '../api/deepLinks';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useUi } from '../store/ui';
import { shareOrSavePngBase64 } from '../utils/recapImageExport';
import { buildShareCardSvg, isLightCardBg, SHARE_CARD_PALETTES, type ShareCardPayload } from '../utils/shareCardExport';

export type { ShareCardPayload };

const CARD_THEMES = SHARE_CARD_PALETTES.map((bg) => ({
  id: bg,
  bg,
  border: isLightCardBg(bg) ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.18)',
  swatch: bg,
}));

export function ShareCardModal({
  song,
  payload,
  visible,
  onClose,
}: {
  song?: Song | null;
  payload?: ShareCardPayload | null;
  visible: boolean;
  onClose: () => void;
}) {
  const [themeIdx, setThemeIdx] = useState(0);
  const [cardMode, setCardMode] = useState<'song' | 'lyrics'>('song');
  const showToast = useUi((s) => s.showToast);
  const exportSvgRef = useRef<Svg | null>(null);
  const cardShotRef = useRef<ViewShot | null>(null);

  const card: ShareCardPayload | null =
    payload ??
    (song
      ? {
          kind: 'song',
          title: song.title,
          subtitle: song.artist,
          artwork: song.artwork,
          url: songShareUrl(song),
        }
      : null);

  if (!card || !visible) return null;

  const theme = CARD_THEMES[themeIdx] ?? CARD_THEMES[0];
  const isLight = isLightCardBg(theme.bg);
  const cardFg = isLight ? '#111111' : '#FFFFFF';
  const cardMuted = isLight ? 'rgba(17,17,17,0.68)' : 'rgba(255,255,255,0.75)';
  const lyricLines = (card.lyrics || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);
  const shareUrl = card.url || '';
  const shareText = shareUrl
    ? `${card.title} — ${card.subtitle}\n${shareUrl}`
    : `${card.title}\n${card.subtitle}\n— Shared from Punjabi Beats`;

  const handleCopy = async () => {
    const textToCopy = shareUrl || shareText;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(textToCopy);
        showToast(shareUrl ? 'Share link copied' : 'Copied to clipboard');
        onClose();
        return;
      } catch {}
    }
    try {
      await Share.share({ title: card.title, message: shareText });
      onClose();
    } catch {
      showToast('Could not copy');
    }
  };

  const capturePng = (): Promise<string | null> =>
    new Promise((resolve) => {
      const node = exportSvgRef.current as (Svg & { toDataURL?: (cb: (b64: string) => void) => void }) | null;
      if (!node || typeof node.toDataURL !== 'function') {
        resolve(null);
        return;
      }
      try {
        node.toDataURL((b64: string) => resolve(b64 || null));
      } catch {
        resolve(null);
      }
    });

  const handleSaveCard = async () => {
    const pngBase64 = await capturePng();
    if (pngBase64) {
      try {
        await shareOrSavePngBase64(pngBase64, `punjabi-beats-${card.kind}.png`, 'save', shareText);
        showToast('Share card saved');
        onClose();
        return;
      } catch {}
    }
    const svg = buildShareCardSvg(card, theme.bg);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      try {
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `punjabi-beats-${card.kind}.svg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
        showToast('Share card saved');
        onClose();
        return;
      } catch {}
    }
    await handleNativeShare();
  };

  const captureCardFileUri = async (): Promise<string | null> => {
    if (Platform.OS === 'web') return null;
    try {
      const uri = await cardShotRef.current?.capture?.();
      if (uri) return uri.startsWith('file://') ? uri : `file://${uri}`;
    } catch {
      // fall through to SVG capture fallback
    }
    return null;
  };

  const handleShareTarget = async (target: 'snapchat' | 'instagram' | 'whatsapp' | 'more') => {
    if (Platform.OS !== 'web') {
      const uri = await captureCardFileUri();
      if (uri) {
        try {
          // Load lazily so web bundles never touch the native module
          const RNShare = require('react-native-share').default as {
            Social: { SNAPCHAT: string; INSTAGRAM_STORIES: string; WHATSAPP: string };
            shareSingle: (opts: Record<string, unknown>) => Promise<unknown>;
            open: (opts: Record<string, unknown>) => Promise<unknown>;
          };
          if (target === 'snapchat') {
            await RNShare.shareSingle({
              social: RNShare.Social.SNAPCHAT,
              url: uri,
              type: 'image/png',
              message: shareText,
            });
            onClose();
            return;
          }
          if (target === 'instagram') {
            await RNShare.shareSingle({
              social: RNShare.Social.INSTAGRAM_STORIES,
              stickerImage: uri,
              backgroundTopColor: theme.bg,
              backgroundBottomColor: theme.bg,
              attributionURL: shareUrl || undefined,
            });
            onClose();
            return;
          }
          if (target === 'whatsapp') {
            await RNShare.shareSingle({
              social: RNShare.Social.WHATSAPP,
              url: uri,
              type: 'image/png',
              message: shareText,
            });
            onClose();
            return;
          }
          await RNShare.open({
            url: uri,
            type: 'image/png',
            title: card.title,
            message: shareText,
          });
          onClose();
          return;
        } catch {
          // App not installed or user cancelled — fall back to standard share sheet
        }
      }
    }
    await handleNativeShare();
  };

  const handleNativeShare = async () => {
    if (Platform.OS === 'android') {
      const pngBase64 = await capturePng();
      if (pngBase64) {
        try {
          await shareOrSavePngBase64(pngBase64, `punjabi-beats-${card.kind}.png`, 'share', shareText);
          onClose();
          return;
        } catch {}
      }
    }
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: card.title, text: `${card.title} — ${card.subtitle}`, url: shareUrl || undefined });
        showToast('Shared');
        onClose();
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await Share.share({ title: card.title, message: shareText });
      onClose();
    } catch {
      showToast('Could not share');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={s.sheet}>
          <View style={s.handle} />

          {/* Preview Card (captured as PNG by react-native-view-shot) */}
          <ViewShot ref={cardShotRef} options={{ format: 'png', quality: 1, result: 'tmpfile' }}>
          <View style={[s.card, { backgroundColor: theme.bg, borderColor: theme.border }]}>
            {cardMode === 'lyrics' ? (
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)' }}>
                    {card.artwork ? (
                      <Image source={{ uri: card.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    ) : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[s.title, { fontSize: 14.5, color: cardFg }]}>{card.title}</Text>
                    <Text numberOfLines={1} style={[s.artist, { fontSize: 12, color: cardMuted }]}>{`Song · ${card.subtitle}`}</Text>
                  </View>
                </View>
                {lyricLines.length > 0 ? (
                  <View style={{ gap: 4, marginVertical: 8 }}>
                    {lyricLines.map((line, i) => (
                      <Text key={i} numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 17, lineHeight: 22, color: cardFg }}>
                        {line}
                      </Text>
                    ))}
                  </View>
                ) : (
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13.5, color: cardMuted, marginVertical: 18 }}>
                    Lyrics preview unavailable for this track.
                  </Text>
                )}
              </View>
            ) : (
              <>
                <View style={s.artworkWrap}>
                  {card.artwork ? (
                    <Image source={{ uri: card.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : null}
                </View>
                <Text numberOfLines={2} style={[s.title, { color: cardFg }]}>
                  {card.title}
                </Text>
                <Text numberOfLines={1} style={[s.artist, { color: cardMuted }]}>
                  {card.subtitle}
                </Text>
              </>
            )}
            <View style={s.brandRow}>
              <View style={[s.brandDot, isLight && { backgroundColor: '#111111' }]} />
              <Text style={[s.brandText, { color: cardFg }]}>Punjabi Beats</Text>
            </View>
          </View>
          </ViewShot>

          {/* Song | Lyrics toggle */}
          <View style={s.modeToggle}>
            {(['song', 'lyrics'] as const).map((m) => {
              const active = cardMode === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setCardMode(m)}
                  style={[s.modeTab, active && s.modeTabActive]}
                >
                  <Text style={[s.modeTabText, active && s.modeTabTextActive]}>
                    {m === 'song' ? 'Song' : 'Lyrics'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Theme Swatches */}
          <View style={s.swatches}>
            {CARD_THEMES.map((t, i) => (
              <Pressable
                key={t.id}
                onPress={() => setThemeIdx(i)}
                style={[
                  s.swatch,
                  { backgroundColor: t.swatch },
                  i === themeIdx && s.swatchActive,
                ]}
              />
            ))}
          </View>

          {/* Direct social share buttons */}
          <View style={[s.actions, { gap: 18 }]}>
            <Pressable
              testID="share-card-snapchat"
              onPress={() => void handleShareTarget('snapchat')}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={[s.actionCircle, { backgroundColor: '#FFFC00' }]}>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 16, color: '#111111' }}>S</Text>
              </View>
              <Text style={s.actionLabel}>Snapchat</Text>
            </Pressable>

            <Pressable
              testID="share-card-instagram"
              onPress={() => void handleShareTarget('instagram')}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={[s.actionCircle, { backgroundColor: '#E1306C' }]}>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 15, color: '#FFFFFF' }}>IG</Text>
              </View>
              <Text style={s.actionLabel}>Stories</Text>
            </Pressable>

            <Pressable
              testID="share-card-whatsapp"
              onPress={() => void handleShareTarget('whatsapp')}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={[s.actionCircle, { backgroundColor: '#25D366' }]}>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 15, color: '#FFFFFF' }}>WA</Text>
              </View>
              <Text style={s.actionLabel}>WhatsApp</Text>
            </Pressable>

            <Pressable
              testID="share-card-native"
              onPress={() => void handleShareTarget('more')}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={[s.actionCircle, { backgroundColor: '#FFFFFF' }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" stroke="#111111" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  <Path d="M16 6l-4-4-4 4M12 2v13" stroke="#111111" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </View>
              <Text style={s.actionLabel}>More</Text>
            </Pressable>
          </View>

          <View style={{ position: 'absolute', left: -9999, top: -9999, opacity: 0 }} pointerEvents="none">
            <Svg ref={exportSvgRef} width={400} height={500} viewBox="0 0 800 1000">
              <Rect width={800} height={1000} rx={40} fill={theme.bg} />
              <Rect x={80} y={90} width={640} height={560} rx={28} fill="rgba(255,255,255,0.08)" />
              <SvgText x={80} y={720} fill="#FA243C" fontSize={22} fontWeight="700">
                {card.kind.toUpperCase()}
              </SvgText>
              <SvgText x={80} y={780} fill="#FFFFFF" fontSize={44} fontWeight="800">
                {card.title}
              </SvgText>
              <SvgText x={80} y={835} fill="#C8C8D2" fontSize={28} fontWeight="500">
                {card.subtitle}
              </SvgText>
              <SvgText x={80} y={930} fill="#FFFFFF" fontSize={22}>
                Punjabi Beats
              </SvgText>
            </Svg>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: 'rgba(20,20,24,0.96)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 28,
    alignItems: 'center',
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginBottom: 20,
  },
  card: {
    width: 248,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  artworkWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginBottom: 14,
  },
  title: {
    fontFamily: FONT_BOLD,
    fontSize: 17,
    color: '#FFFFFF',
    lineHeight: 22,
  },
  artist: {
    fontFamily: FONT_MED,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.72)',
    marginTop: 3,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFE08A',
  },
  brandText: {
    fontFamily: FONT_SEMI,
    fontSize: 12,
    color: 'rgba(255,255,255,0.86)',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 999,
    padding: 3,
    marginTop: 16,
    width: 220,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 999,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: '#FFFFFF',
  },
  modeTabText: {
    fontFamily: FONT_SEMI,
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
  },
  modeTabTextActive: {
    color: '#111111',
  },
  swatches: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  swatchActive: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.1 }],
  },
  actions: {
    flexDirection: 'row',
    gap: 28,
    marginTop: 22,
  },
  actionBtn: {
    alignItems: 'center',
    gap: 8,
  },
  actionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontFamily: FONT_MED,
    fontSize: 12,
    color: 'rgba(255,255,255,0.86)',
  },
});
