import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SpeakerPlainIcon, SpeakerWavesIcon } from './VolumeIcons';

const ICON_LEFT = '#FFE08A';
const ICON_RIGHT = '#FFA850';

/**
 * Volume bar — 6px pill. Filled part is a gradient #FFE08A → #FFA850 whose
 * width follows the real volume (0–1); remainder translucent white.
 * 20px speaker icons on both ends. Tap segments set level.
 */
export function VolumeBar({
  volume,
  onVolume,
  scale,
}: {
  volume: number;
  onVolume: (v: number) => void;
  scale: number;
}) {
  const barW = 262 * scale;
  const h = 6 * scale;
  const icon = 20 * scale;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 * scale, height: 26 * scale }}>
      <SpeakerPlainIcon size={icon} color={ICON_LEFT} />
      <View style={{ width: barW, height: h, borderRadius: h / 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' }}>
        <View style={{ width: `${volume * 100}%`, height: h, overflow: 'hidden' }}>
          <LinearGradient
            colors={[ICON_LEFT, ICON_RIGHT]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </View>
      <SpeakerWavesIcon size={icon} color={ICON_RIGHT} />
      {/* invisible hit strip */}
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
        {Array.from({ length: 20 }, (_, i) => (
          <Pressable key={i} style={{ flex: 1 }} onPress={() => onVolume((i + 1) / 20)} />
        ))}
      </View>
    </View>
  );
}
