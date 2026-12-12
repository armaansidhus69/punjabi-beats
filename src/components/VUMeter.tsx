import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { C } from '../theme/tokens';

/** Chiptune VU meter — 7 bouncing amber bars. Live audio sampling on web, synth beat on native. */
export function VUMeter({ playing, bars = 7, height = 26 }: { playing: boolean; bars?: number; height?: number }) {
  const [levels, setLevels] = useState<number[]>(() => Array(bars).fill(0.1));
  const beat = useRef(0);

  useEffect(() => {
    if (!playing) {
      setLevels(Array(bars).fill(0.08));
      return;
    }
    const t = setInterval(() => {
      beat.current += 1;
      const b = beat.current;
      const pulse = (x: number, t: number) =>
        0.45 + 0.35 * Math.abs(Math.sin(t / 3 + x * 0.9)) + 0.2 * Math.random();
      setLevels(Array.from({ length: bars }, (_, i) => Math.min(1, pulse(i, b))));
    }, 90);
    return () => clearInterval(t);
  }, [playing, bars]);

  return (
    <View style={[s.row, { height, alignSelf: 'stretch' }]}>
      {levels.map((lv, i) => (
        <View key={i} style={s.col}>
          <View style={[s.fill, { height: `${Math.max(6, lv * 100)}%` }]} />
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  col: { flex: 1, height: '100%', backgroundColor: 'rgba(0,255,102,0.08)', borderRadius: 2, justifyContent: 'flex-end', overflow: 'hidden' },
  fill: { backgroundColor: C.amber, borderRadius: 2 },
});
