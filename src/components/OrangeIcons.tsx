import { StyleSheet, View } from 'react-native';

const S = 26; // icon box
const B = 2.4; // stroke

/** Speech-bubble-with-quotes icon (lyrics) — line style, orange. */
export function IconBubble({ color, scale = 1 }: { color: string; scale?: number }) {
  return (
    <View style={{ transform: [{ scale }] }}>
      <View style={[s.bubble, { borderColor: color }]}>
        <View style={s.quotesRow}>
          <View style={[s.quote, { backgroundColor: color }]} />
          <View style={[s.quote, { backgroundColor: color }]} />
        </View>
        <View style={[s.tail, { borderTopColor: color }]} />
      </View>
    </View>
  );
}

/** Headphones icon — arc + earcups. */
export function IconHeadphones({ color, scale = 1 }: { color: string; scale?: number }) {
  return (
    <View style={[s.hp, { transform: [{ scale }] }]}>
      <View style={[s.hpArc, { borderTopColor: color, borderLeftColor: 'transparent', borderRightColor: 'transparent' }]} />
      <View style={[s.hpCup, s.hpCupLeft, { backgroundColor: color }]} />
      <View style={[s.hpCup, s.hpCupRight, { backgroundColor: color }]} />
    </View>
  );
}

/** List icon — three rows with bullets. */
export function IconList({ color, scale = 1 }: { color: string; scale?: number }) {
  return (
    <View style={[s.list, { transform: [{ scale }] }]}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={s.listRow}>
          <View style={[s.dot, { backgroundColor: color }]} />
          <View style={[s.bar, { backgroundColor: color, opacity: i === 2 ? 0.55 : 1 }]} />
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  bubble: {
    width: S, height: S - 4,
    borderWidth: B, borderRadius: 7,
    alignItems: 'center', justifyContent: 'center',
  },
  quotesRow: { flexDirection: 'row', gap: 4, marginTop: -3 },
  quote: { width: 3.4, height: 7, borderRadius: 2, transform: [{ skewX: '-8deg' }] },
  tail: {
    position: 'absolute', bottom: -6, left: 5,
    width: 0, height: 0,
    borderLeftWidth: 4, borderRightWidth: 1, borderTopWidth: 7,
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
  },
  hp: { width: S, height: S, alignItems: 'center' },
  hpArc: {
    width: S - 2, height: (S - 2) / 2,
    borderTopWidth: B,
    borderTopLeftRadius: (S - 2) / 2, borderTopRightRadius: (S - 2) / 2,
  },
  hpCup: { position: 'absolute', bottom: 0, width: 7, height: 12, borderRadius: 3.5 },
  hpCupLeft: { left: 0 },
  hpCupRight: { right: 0 },
  list: { width: S, height: S, justifyContent: 'center', gap: 4.5 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 3.4, height: 3.4, borderRadius: 1.7 },
  bar: { width: S - 8, height: 3.4, borderRadius: 1.7 },
});

/** Orange line speaker icon with one sound wave. */
export function SpeakerIcon({ color, size = 26 }: { color: string; size?: number }) {
  const k = size / 26;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 6 * k, height: 9 * k, backgroundColor: color }} />
      <View
        style={{
          width: 0, height: 0,
          borderLeftWidth: 7 * k, borderTopWidth: 8 * k, borderBottomWidth: 8 * k,
          borderLeftColor: color, borderTopColor: 'transparent', borderBottomColor: 'transparent',
        }}
      />
      <View style={{ width: 3 * k, height: 13 * k, borderRadius: 2 * k, backgroundColor: color, marginLeft: 3 * k }} />
    </View>
  );
}
