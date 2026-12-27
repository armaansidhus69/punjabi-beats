import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Song } from '../api/saavn';
import { searchSongsWithFallback } from '../api/engineFallback';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

export function VideoPlayerModal({
  song,
  visible,
  onClose,
}: {
  song: Song | null;
  visible: boolean;
  onClose: () => void;
}) {
  const [videoId, setVideoId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible || !song) return;
    let alive = true;
    const directId = song.id.startsWith('yt_') ? song.id.slice(3) : null;
    if (directId) {
      setVideoId(directId);
      setLoading(false);
      return;
    }
    setLoading(true);
    setVideoId(null);
    searchSongsWithFallback(`${song.title} ${song.artist}`.trim(), 5)
      .then((res) => {
        if (!alive) return;
        const first = res.find((r) => r.id.startsWith('yt_'));
        setVideoId(first ? first.id.slice(3) : null);
      })
      .catch(() => {
        if (alive) setVideoId(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, song?.id]);

  if (!visible || !song) return null;

  const watchUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop} testID="video-player-modal">
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={s.card}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>VIDEO MODE</Text>
              <Text numberOfLines={1} style={s.title}>{song.title}</Text>
              <Text numberOfLines={1} style={s.artist}>{song.artist}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={s.closeIcon}>
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
              </Svg>
            </Pressable>
          </View>

          <View style={s.videoBox}>
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : !videoId ? (
              <Text style={s.emptyText}>No matching video found for this track.</Text>
            ) : Platform.OS === 'web' ? (
              <iframe
                src={`https://www.youtube.com/embed/${videoId}?autoplay=1`}
                style={{ width: '100%', height: '100%', border: 'none', borderRadius: 12 }}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <View style={s.nativePrompt}>
                <Text style={s.nativeTitle}>Ready to watch on YouTube</Text>
                <Pressable
                  onPress={() => {
                    if (watchUrl) void Linking.openURL(watchUrl);
                  }}
                  style={({ pressed }) => [s.openBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={s.openBtnText}>Open Video Player</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: UI.backdrop, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 480, backgroundColor: UI.dialogBg, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', padding: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  eyebrow: { fontFamily: FONT_BOLD, fontSize: 10.5, color: '#FA243C', letterSpacing: 1.1 },
  title: { fontFamily: FONT_BOLD, fontSize: 17, color: '#FFFFFF', marginTop: 2 },
  artist: { fontFamily: FONT_MED, fontSize: 13, color: '#8E8E93', marginTop: 1 },
  closeIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  videoBox: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: FONT_MED, fontSize: 13, color: '#8E8E93', textAlign: 'center', paddingHorizontal: 16 },
  nativePrompt: { alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  nativeTitle: { fontFamily: FONT_SEMI, fontSize: 14.5, color: '#FFFFFF' },
  openBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  openBtnText: { fontFamily: FONT_BOLD, fontSize: 13.5, color: '#111111' },
});
