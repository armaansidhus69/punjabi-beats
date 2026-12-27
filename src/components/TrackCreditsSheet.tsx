import { BlurView } from 'expo-blur';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Song } from '../api/saavn';
import { useUi } from '../store/ui';
import { fmtTime } from '../theme/tokens';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

export function inferSongSource(song: Song): 'YouTube' | 'Saavn' | 'Audius' | 'Local' {
  const id = (song.id || '').toLowerCase();
  const url = (song.streamUrl || '').toLowerCase();
  if (id.startsWith('yt_') || url.includes('youtube') || url.includes('innertube') || url.includes('googlevideo')) {
    return 'YouTube';
  }
  if (url.includes('audius')) return 'Audius';
  if (url.startsWith('file://')) return 'Local';
  return 'Saavn';
}

export function TrackCreditsSheet({
  song,
  visible,
  onClose,
}: {
  song: Song | null;
  visible: boolean;
  onClose: () => void;
}) {
  const musicLanguage = useUi((s) => s.musicLanguage);

  if (!song || !visible) return null;

  const source = inferSongSource(song);
  const rawMeta = song as Song & { year?: string | number; language?: string };
  const albumYearMatch = song.album?.match(/\b(19\d{2}|20\d{2})\b/);
  const year = rawMeta.year ? String(rawMeta.year) : albumYearMatch ? albumYearMatch[1] : '—';
  const language =
    rawMeta.language ||
    (musicLanguage !== 'global'
      ? musicLanguage.charAt(0).toUpperCase() + musicLanguage.slice(1)
      : 'Punjabi / Global');

  const rows: [string, string][] = [
    ['Title', song.title || 'Unknown'],
    ['Artists', song.artist || 'Unknown Artist'],
    ['Album', song.album || 'Single'],
    ['Year', year],
    ['Duration', song.duration ? fmtTime(song.duration) : '—'],
    ['Language', language],
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop} testID="track-credits-sheet">
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={s.card}>
          <View style={s.header}>
            {song.artwork ? (
              <Image source={{ uri: song.artwork }} style={s.artwork} />
            ) : (
              <View style={[s.artwork, s.artworkFallback]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>TRACK CREDITS</Text>
              <Text numberOfLines={2} style={s.title}>
                {song.title}
              </Text>
              <View
                style={[
                  s.badge,
                  source === 'YouTube' ? s.badgeYt : s.badgeSaavn,
                ]}
              >
                <Text style={s.badgeText}>{source}</Text>
              </View>
            </View>
          </View>

          <View style={s.table}>
            {rows.map(([label, value], i) => (
              <View key={label}>
                {i > 0 && <View style={s.divider} />}
                <View style={s.row}>
                  <Text style={s.label}>{label}</Text>
                  <Text numberOfLines={2} style={s.value}>
                    {value}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <Pressable
            testID="track-credits-close"
            onPress={onClose}
            style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={s.closeText}>Done</Text>
          </Pressable>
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
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: UI.dialogBg,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  artwork: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  artworkFallback: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  eyebrow: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 10,
    fontFamily: FONT_BOLD,
    letterSpacing: 1.1,
    marginBottom: 3,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 17,
    fontFamily: FONT_BOLD,
    marginBottom: 6,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeSaavn: {
    backgroundColor: 'rgba(48,209,88,0.16)',
    borderColor: 'rgba(48,209,88,0.45)',
  },
  badgeYt: {
    backgroundColor: 'rgba(250,36,60,0.2)',
    borderColor: 'rgba(250,36,60,0.5)',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontFamily: FONT_SEMI,
  },
  table: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginLeft: 14,
  },
  label: {
    color: '#8E8E93',
    fontSize: 13,
    fontFamily: FONT_MED,
  },
  value: {
    flex: 1,
    textAlign: 'right',
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FONT_SEMI,
  },
  closeBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: '#111111',
    fontSize: 14,
    fontFamily: FONT_BOLD,
  },
});
