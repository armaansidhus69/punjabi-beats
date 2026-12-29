import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { EQ_PRESETS, type EqBands, type EqPresetId } from '../store/equalizerLogic';
import { usePlayer } from '../store/player';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';

interface Props {
  visible: boolean;
  onClose: () => void;
}

const BAND_META: { key: keyof EqBands; label: string; range: string }[] = [
  { key: 'bass', label: 'Bass', range: '60 Hz – 250 Hz' },
  { key: 'mid', label: 'Mid', range: '500 Hz – 2 kHz' },
  { key: 'treble', label: 'Treble', range: '4 kHz – 16 kHz' },
];

export function EqualizerModal({ visible, onClose }: Props) {
  const k = useScale();
  const eqEnabled = usePlayer((s) => s.eqEnabled);
  const eqPreset = usePlayer((s) => s.eqPreset);
  const eqBands = usePlayer((s) => s.eqBands);
  const setEqEnabled = usePlayer((s) => s.setEqEnabled);
  const setEqPreset = usePlayer((s) => s.setEqPreset);
  const setEqBand = usePlayer((s) => s.setEqBand);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={[s.card, { borderTopLeftRadius: 24 * k, borderTopRightRadius: 24 * k, padding: 20 * k }]}>
          <View style={s.header}>
            <View>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: '#FFFFFF' }}>Equalizer</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
                Adjust Bass, Mid, and Treble DSP bands
              </Text>
            </View>
            <Switch value={eqEnabled} onValueChange={setEqEnabled} />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 * k, marginVertical: 14 * k }}>
            {EQ_PRESETS.map((preset) => {
              const active = eqPreset === preset.id;
              return (
                <Pressable
                  key={preset.id}
                  testID={`eq-preset-${preset.id}`}
                  onPress={() => setEqPreset(preset.id as EqPresetId)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 14 * k,
                      paddingVertical: 8 * k,
                      borderRadius: 999,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.09)',
                      borderWidth: 1,
                      borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                    },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: active ? '#111111' : '#FFFFFF' }}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ gap: 12 * k, opacity: eqEnabled ? 1 : 0.45 }}>
            {BAND_META.map((band) => {
              const val = eqBands[band.key];
              const pct = ((val + 12) / 24) * 100;
              return (
                <View key={band.key} style={s.bandRow}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 * k }}>
                    <View>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>{band.label}</Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#8E8E93' }}>{band.range}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                      <Pressable
                        testID={`eq-${band.key}-minus`}
                        disabled={!eqEnabled}
                        onPress={() => setEqBand(band.key, val - 2)}
                        style={s.stepBtn}
                      >
                        <Text style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, color: '#FFFFFF' }}>−</Text>
                      </Pressable>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFE08A', minWidth: 46 * k, textAlign: 'center' }}>
                        {`${val > 0 ? '+' : ''}${val} dB`}
                      </Text>
                      <Pressable
                        testID={`eq-${band.key}-plus`}
                        disabled={!eqEnabled}
                        onPress={() => setEqBand(band.key, val + 2)}
                        style={s.stepBtn}
                      >
                        <Text style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, color: '#FFFFFF' }}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${pct}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>

          <Pressable
            onPress={onClose}
            style={({ pressed }) => [
              {
                marginTop: 18 * k,
                paddingVertical: 12 * k,
                borderRadius: 999,
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#111111' }}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#16161A', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bandRow: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, padding: 12 },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { height: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: '#FFE08A', borderRadius: 999 },
});
