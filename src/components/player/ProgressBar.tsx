import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtTime } from '../../theme/tokens';
import { FONT_SEMI } from '../../theme/fonts';

/**
 * Progress bar — 7px fully round track: warm-tinted unplayed part, white played
 * part, round dot the same height as the bar. Tap-to-seek segments on top.
 */
export function ProgressBar({
  position,
  duration,
  onSeek,
  scale,
}: {
  position: number;
  duration: number;
  onSeek: (sec: number) => void;
  scale: number;
}) {
  const pct = duration > 0 ? Math.max(0, Math.min(100, (position / duration) * 100)) : 0;
  const h = 7 * scale;
  return (
    <View style={{ height: 30 * scale, justifyContent: 'center' }}>
      <View style={{ height: h }}>
        <View style={[StyleSheet.absoluteFill, { borderRadius: h / 2, backgroundColor: 'rgba(255,224,196,0.3)' }]} />
        <View style={[StyleSheet.absoluteFill, { width: `${pct}%`, borderRadius: h / 2, backgroundColor: '#fff' }]} />
        <View style={{ position: 'absolute', left: `${pct}%`, top: 0, width: h, height: h, borderRadius: h / 2, backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)', marginLeft: -h / 2 }} />
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {Array.from({ length: 24 }, (_, i) => (
            <Pressable key={i} testID={`glass-seek-${i}`} style={{ flex: 1 }} onPress={() => { if (duration > 0) onSeek((duration * (i + 0.5)) / 24); }} />
          ))}
        </View>
      </View>
    </View>
  );
}

/** Elapsed (left) and remaining (right) times, rendered below the bar. */
export function ProgressTimes({ position, duration, scale }: { position: number; duration: number; scale: number }) {
  return (
    <View style={{ height: 16 * scale, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * scale, color: '#fff' }}>{fmtTime(position)}</Text>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * scale, color: '#fff' }}>-{fmtTime(Math.max(0, duration - position))}</Text>
    </View>
  );
}
