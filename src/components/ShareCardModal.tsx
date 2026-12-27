import { useRef, useState } from 'react';
import { Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import * as FileSystem from 'expo-file-system/legacy';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Song } from '../api/saavn';
import { songShareUrl } from '../api/deepLinks';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useUi } from '../store/ui';
import { shareOrSavePngBase64 } from '../utils/recapImageExport';
import { buildShareCardSvg, type ShareCardPayload } from '../utils/shareCardExport';

export type { ShareCardPayload };

const CARD_THEMES = [
  { id: 'obsidian', bg: '#16161B', border: 'rgba(255,255,255,0.16)', swatch: '#1E1E24' },
  { id: 'teal', bg: '#0D4F52', border: 'rgba(130,235,235,0.28)', swatch: '#0D6E73' },
  { id: 'amber', bg: '#3B2810', border: 'rgba(255,210,125,0.28)', swatch: '#6B481B' },
] as const;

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
  const showToast = useUi((s) => s.showToast);
  const exportSvgRef = useRef<Svg | null>(null);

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

          {/* Preview Card */}
          <View style={[s.card, { backgroundColor: theme.bg, borderColor: theme.border }]}>
            <View style={s.artworkWrap}>
              {card.artwork ? (
                <Image source={{ uri: card.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : null}
            </View>
            <Text numberOfLines={2} style={s.title}>
              {card.title}
            </Text>
            <Text numberOfLines={1} style={s.artist}>
              {card.subtitle}
            </Text>
            <View style={s.brandRow}>
              <View style={s.brandDot} />
              <Text style={s.brandText}>Punjabi Beats</Text>
            </View>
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

          {/* Actions */}
          <View style={s.actions}>
            <Pressable
              testID="share-card-copy"
              onPress={() => void handleCopy()}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={s.actionCircle}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" fill="none" />
                  <Path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" fill="none" />
                </Svg>
              </View>
              <Text style={s.actionLabel}>{shareUrl ? 'Copy link' : 'Copy'}</Text>
            </Pressable>

            <Pressable
              testID="share-card-save"
              onPress={() => void handleSaveCard()}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={s.actionCircle}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Path d="M12 3v12M8 11l4 4 4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </View>
              <Text style={s.actionLabel}>Save card</Text>
            </Pressable>

            <Pressable
              testID="share-card-native"
              onPress={() => void handleNativeShare()}
              style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.75 }]}
            >
              <View style={[s.actionCircle, { backgroundColor: '#FFFFFF' }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" stroke="#111111" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  <Path d="M16 6l-4-4-4 4M12 2v13" stroke="#111111" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </View>
              <Text style={s.actionLabel}>Share</Text>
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
