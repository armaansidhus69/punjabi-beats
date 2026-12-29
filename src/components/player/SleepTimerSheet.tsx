import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Path } from 'react-native-svg';
import { usePlayer } from '../../store/player';
import { useUi } from '../../store/ui';
import { UI } from '../../theme/glass';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../../theme/fonts';
import { useScale } from '../../theme/layout';
import { useSleepCountdown } from '../SleepTimerBadge';

const PRESETS = [15, 30, 45, 60] as const;

/** One-tap sleep timer picker, opened from the clock/stopwatch button in the transport row. */
export function SleepTimerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const k = useScale();
  const setSleepTimerMinutes = usePlayer((s) => s.setSleepTimerMinutes);
  const setSleepTimerEndOfTrack = usePlayer((s) => s.setSleepTimerEndOfTrack);
  const cancelSleepTimer = usePlayer((s) => s.cancelSleepTimer);
  const showToast = useUi((s) => s.showToast);
  const { active, label } = useSleepCountdown();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} testID="sleep-sheet-backdrop">
        <Pressable
          style={[s.sheet, { paddingHorizontal: 20 * k, paddingBottom: 30 * k }]}
          onPress={() => {}}
          testID="sleep-sheet"
        >
          <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: UI.sheetBg }]} />
          <View style={s.handle} />

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k, marginBottom: 16 * k }}>
            <View
              style={{
                width: 40 * k,
                height: 40 * k,
                borderRadius: 20 * k,
                backgroundColor: active ? 'rgba(255,196,106,0.18)' : 'rgba(255,255,255,0.08)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Svg width={22 * k} height={22 * k} viewBox="0 0 24 24">
                <Circle cx="12" cy="13.5" r="7.5" fill="none" stroke={active ? '#FFC46A' : '#FFFFFF'} strokeWidth={2} />
                <Path
                  d="M12 9.8v3.9l2.5 1.6M9.5 2.5h5M12 2.5v2.4"
                  fill="none"
                  stroke={active ? '#FFC46A' : '#FFFFFF'}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.title, { fontSize: 20 * k }]}>Sleep timer</Text>
              <Text numberOfLines={1} style={[s.sub, { fontSize: 12.5 * k }]}>
                {active ? `Playback pauses in ${label}` : 'Pause playback automatically'}
              </Text>
            </View>
          </View>

          <Text style={[s.section, { fontSize: 11 * k, marginBottom: 8 * k }]}>SET A TIMER</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 * k }}>
            {PRESETS.map((mins) => (
              <Pressable
                key={mins}
                testID={`sleep-preset-${mins}`}
                onPress={() => {
                  setSleepTimerMinutes(mins);
                  showToast(`Sleep timer: ${mins} min`);
                  onClose();
                }}
                style={({ pressed }) => [s.preset, { paddingVertical: 12 * k, borderRadius: 14 * k }, pressed && { opacity: 0.75 }]}
              >
                <Text style={[s.presetText, { fontSize: 15 * k }]}>{mins} min</Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            testID="sleep-preset-eot"
            onPress={() => {
              setSleepTimerEndOfTrack();
              showToast('Sleep timer: End of track');
              onClose();
            }}
            style={({ pressed }) => [s.eotRow, { paddingVertical: 13 * k, paddingHorizontal: 14 * k, borderRadius: 14 * k, marginTop: 10 * k }, pressed && { opacity: 0.75 }]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.eotTitle, { fontSize: 14.5 * k }]}>End of track</Text>
              <Text style={[s.sub, { fontSize: 12 * k, marginTop: 2 * k }]}>Pause when the current song finishes</Text>
            </View>
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Path d="M5 5v14l9-7-9-7zM18 5v14" fill="none" stroke="rgba(255,255,255,0.78)" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>

          {active ? (
            <Pressable
              testID="sleep-cancel"
              onPress={() => {
                cancelSleepTimer();
                showToast('Sleep timer cancelled');
                onClose();
              }}
              style={({ pressed }) => [s.cancelBtn, { paddingVertical: 12 * k, borderRadius: 14 * k, marginTop: 14 * k }, pressed && { opacity: 0.75 }]}
            >
              <Text style={[s.cancelText, { fontSize: 14 * k }]}>Cancel timer</Text>
            </Pressable>
          ) : null}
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
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: UI.border,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.45)',
    marginBottom: 14,
  },
  title: { fontFamily: FONT_BOLD, color: UI.text },
  sub: { fontFamily: FONT_MED, color: UI.muted, marginTop: 2 },
  section: { fontFamily: FONT_SEMI, color: 'rgba(255,255,255,0.55)', letterSpacing: 0.8 },
  preset: {
    flexGrow: 1,
    flexBasis: '45%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: UI.cardBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  presetText: { fontFamily: FONT_SEMI, color: UI.text },
  eotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: UI.cardBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  eotTitle: { fontFamily: FONT_SEMI, color: UI.text },
  cancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,105,97,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,97,0.3)',
  },
  cancelText: { fontFamily: FONT_SEMI, color: UI.danger },
});
