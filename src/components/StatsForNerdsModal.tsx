import { BlurView } from 'expo-blur';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Song } from '../api/saavn';
import { useUi } from '../store/ui';
import { resolveBlurIntensity } from '../store/uiLogic';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';
import { extractTrackNerdsStats } from '../utils/statsForNerdsLogic';

export function StatsForNerdsModal({
  song,
  visible,
  onClose,
}: {
  song: Song | null;
  visible: boolean;
  onClose: () => void;
}) {
  const reduceBlur = useUi((s) => s.reduceBlur);

  if (!song || !visible) return null;

  const stats = extractTrackNerdsStats(song);
  const rows: [string, string][] = [
    ['Source', stats.source],
    ['Format', stats.format],
    ['Bitrate', stats.bitrate],
    ['Duration', stats.duration],
    ['Stream Host', stats.host],
    ['Track ID', song.id || 'Unavailable'],
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop} testID="stats-for-nerds-modal">
        {!reduceBlur && (
          <BlurView intensity={resolveBlurIntensity(45, reduceBlur)} tint="dark" style={StyleSheet.absoluteFill} />
        )}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={s.card}>
          <Text style={s.eyebrow}>STATS FOR NERDS</Text>
          <Text numberOfLines={1} style={s.title}>
            {song.title || 'Unknown Track'}
          </Text>

          <View style={s.table}>
            {rows.map(([label, value], i) => (
              <View key={label}>
                {i > 0 && <View style={s.divider} />}
                <View style={s.row}>
                  <Text style={s.label}>{label}</Text>
                  <Text numberOfLines={1} style={[s.value, value === 'Unavailable' && s.unavailable]}>
                    {value}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <Pressable
            testID="stats-for-nerds-close"
            onPress={onClose}
            style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={s.closeText}>Close</Text>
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
  eyebrow: {
    color: '#FFE08A',
    fontSize: 10.5,
    fontFamily: FONT_BOLD,
    letterSpacing: 1.1,
    marginBottom: 4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 17,
    fontFamily: FONT_BOLD,
    marginBottom: 14,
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
    paddingVertical: 10,
    gap: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginLeft: 14,
  },
  label: {
    color: '#8E8E93',
    fontSize: 12.5,
    fontFamily: FONT_MED,
  },
  value: {
    flex: 1,
    textAlign: 'right',
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: FONT_SEMI,
  },
  unavailable: {
    color: 'rgba(255,255,255,0.45)',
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
