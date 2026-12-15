import { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Path, Rect } from 'react-native-svg';
import { UI } from '../theme/glass';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';
import { usePlayer } from '../store/player';
import { useUi } from '../store/ui';

interface OutputDevice {
  id: string;
  label: string;
}

function DeviceIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x="6" y="3" width="12" height="18" rx="2.5" stroke={color} strokeWidth={1.8} fill="none" />
      <Path d="M10 18h4" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function SpeakerIcon({ size, color, loud }: { size: number; color: string; loud?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M11 5L6 9H3v6h3l5 4V5z" stroke={color} strokeWidth={1.8} strokeLinejoin="round" fill="none" />
      <Path d="M15.5 8.5a5 5 0 0 1 0 7" stroke={color} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      {loud && <Path d="M18.5 5.5a9 9 0 0 1 0 13" stroke={color} strokeWidth={1.8} strokeLinecap="round" fill="none" />}
    </Svg>
  );
}

function InfoWaveIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 14v-4M8 17V7M12 20V4M16 16V8M20 13v-2" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/** Audio output sheet — frosted glass output selector, volume bars, and pipeline info. */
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
  const k = useScale();
  const outputDeviceId = usePlayer((s) => s.outputDeviceId);
  const setOutputDevice = usePlayer((s) => s.setOutputDevice);
  const showToast = useUi((s) => s.showToast);

  const [devices, setDevices] = useState<OutputDevice[]>([{ id: 'default', label: 'This device' }]);

  const scanDevices = useCallback(async () => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      setDevices([{ id: 'default', label: 'This device' }]);
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const outs = list
        .filter((d) => d.kind === 'audiooutput' && d.deviceId)
        .map((d, idx) => ({
          id: d.deviceId,
          label: d.label?.trim() || (d.deviceId === 'default' ? 'This device' : `Audio output ${idx + 1}`),
        }));
      if (outs.length > 0) {
        const seen = new Set<string>();
        const unique = outs.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
        setDevices(unique);
      } else {
        setDevices([{ id: 'default', label: 'This device' }]);
      }
    } catch {
      setDevices([{ id: 'default', label: 'This device' }]);
    }
  }, []);

  useEffect(() => {
    if (visible) scanDevices();
  }, [visible, scanDevices]);

  const handleSelectDevice = async (dev: OutputDevice) => {
    const ok = await setOutputDevice(dev.id, dev.label);
    showToast(ok ? `Output: ${dev.label}` : 'Could not switch output');
    if (ok) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} testID="audio-output-backdrop">
        <Pressable
          style={[s.sheet, { borderTopLeftRadius: 26 * k, borderTopRightRadius: 26 * k, paddingHorizontal: 20 * k, paddingBottom: 34 * k }]}
          onPress={() => {}}
          testID="audio-output-sheet"
        >
          <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: UI.sheetBg }]} />

          <View style={s.handle} />
          <View style={s.headerRow}>
            <Text style={[s.title, { fontSize: 19 * k }]}>Audio output</Text>
            {Platform.OS === 'web' && (
              <Pressable
                testID="audio-output-refresh"
                onPress={() => {
                  scanDevices();
                  showToast('Refreshed outputs');
                }}
                style={({ pressed }) => [s.refreshPill, pressed && { opacity: 0.75 }]}
              >
                <Text style={[s.refreshText, { fontSize: 12 * k }]}>Refresh</Text>
              </Pressable>
            )}
          </View>

          <ScrollView style={{ maxHeight: 240 * k }} showsVerticalScrollIndicator={false}>
            {devices.map((dev) => {
              const active = dev.id === outputDeviceId || (devices.length === 1 && outputDeviceId === 'default');
              return (
                <Pressable
                  key={dev.id}
                  testID={`audio-device-${dev.id}`}
                  onPress={() => handleSelectDevice(dev)}
                  style={({ pressed }) => [
                    s.row,
                    active && s.rowActive,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <DeviceIcon size={20 * k} color={UI.text} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={[s.rowTitle, { fontSize: 15 * k }]}>
                      {dev.label}
                    </Text>
                    <Text numberOfLines={1} style={[s.rowSub, { fontSize: 12 * k }]}>
                      {active ? 'Active output' : Platform.OS === 'web' ? 'Tap to route audio here' : 'System audio routing'}
                    </Text>
                  </View>
                  {active ? <Text style={[s.check, { fontSize: 16 * k }]}>✓</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={s.volRow}>
            <SpeakerIcon size={18 * k} color={UI.muted} />
            <View style={s.volBar}>
              {Array.from({ length: 10 }, (_, i) => (
                <Pressable key={i} testID={`audio-vol-${i + 1}`} style={s.volSeg} onPress={() => setVolume((i + 1) / 10)}>
                  <View style={[s.volFill, { height: `${Math.min(1, Math.max(0, volume * 10 - i)) * 100}%` }]} />
                </Pressable>
              ))}
            </View>
            <SpeakerIcon size={18 * k} color={UI.text} loud />
            <Text style={[s.volPct, { fontSize: 12 * k }]}>{Math.round(volume * 100)}%</Text>
          </View>

          <View style={[s.row, { marginBottom: 0 }]}>
            <InfoWaveIcon size={19 * k} color={UI.text} />
            <View style={{ flex: 1 }}>
              <Text style={[s.rowTitle, { fontSize: 15 * k }]}>Audio Pipeline</Text>
              <Text style={[s.rowSub, { fontSize: 12 * k }]}>
                {Platform.OS === 'web' ? 'Web Audio · ExpoAudio' : 'Native Audio · Lockscreen enabled'}
              </Text>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: UI.backdrop, justifyContent: 'flex-end' },
  sheet: {
    overflow: 'hidden',
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: UI.border,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.45)',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: { fontFamily: FONT_BOLD, color: UI.text },
  refreshPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: UI.pillBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  refreshText: { fontFamily: FONT_SEMI, color: UI.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: UI.cardBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  rowActive: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: UI.border,
  },
  rowTitle: { fontFamily: FONT_SEMI, color: UI.text },
  rowSub: { fontFamily: FONT_MED, color: UI.muted, marginTop: 2 },
  check: { fontFamily: FONT_BOLD, color: UI.text },
  volRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: UI.cardBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  volBar: {
    flex: 1,
    flexDirection: 'row',
    height: 24,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.12)',
    gap: 2,
  },
  volSeg: { flex: 1, justifyContent: 'flex-end' },
  volFill: { backgroundColor: UI.primaryBg, borderRadius: 2 },
  volPct: { fontFamily: FONT_SEMI, color: UI.muted, minWidth: 36, textAlign: 'right' },
});
