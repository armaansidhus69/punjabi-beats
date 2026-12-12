import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { G } from '../theme/glass';
import { F } from '../theme/tokens';

/** Audio output sheet — This device row, volume slider, pipeline info. */
export function AudioOutputSheet({
  visible,
  onClose,
  volume,
  setVolume,
}: {
  visible: boolean;
  onClose: () => void;
  volume: number;
  setVolume: (v: number) => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <View style={s.handle} />
          <Text style={s.title}>Audio output</Text>

          <View style={[s.row, s.rowActive]}>
            <Text style={s.rowIcon}>📱</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>This device</Text>
              <Text style={s.rowSub}>Playing here</Text>
            </View>
            <Text style={s.check}>✓</Text>
          </View>

          <View style={s.volRow}>
            <Text style={{ fontSize: 15 }}>🔈</Text>
            <View style={s.volBar}>
              {Array.from({ length: 10 }, (_, i) => (
                <Pressable key={i} style={s.volSeg} onPress={() => setVolume((i + 1) / 10)}>
                  <View style={[s.volFill, { height: `${Math.max(0, volume * 10 - i) * 100}%` }]} />
                </Pressable>
              ))}
            </View>
            <Text style={{ fontSize: 15 }}>🔊</Text>
          </View>

          <View style={s.row}>
            <Text style={s.rowIcon}>📊</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>Audio Pipeline</Text>
              <Text style={s.rowSub}>16-bit PCM · 48 kHz · ExpoAudio</Text>
            </View>
            <Text style={s.chev}>›</Text>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#2E2A25',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 34,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)', marginBottom: 14 },
  title: { color: G.text, fontSize: 19, fontWeight: '800', marginBottom: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  rowActive: { backgroundColor: 'rgba(255,255,255,0.16)' },
  rowIcon: { fontSize: 18, width: 26, textAlign: 'center' },
  rowTitle: { color: G.text, fontSize: 15.5, fontWeight: '700' },
  rowSub: { color: G.muted, fontSize: 12, marginTop: 2 },
  check: { color: G.text, fontSize: 17, fontWeight: '800' },
  chev: { color: G.muted, fontSize: 18, fontWeight: '700' },
  volRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 16, padding: 14, marginBottom: 10 },
  volBar: { flex: 1, flexDirection: 'row', height: 26, borderRadius: 5, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)' },
  volSeg: { flex: 1, justifyContent: 'flex-end' },
  volFill: { backgroundColor: '#E0A458' },
});
