import { Pressable, View } from 'react-native';
import Svg, { Polygon, Rect } from 'react-native-svg';

/**
 * Transport — prev/next: filled rounded double triangles 48×28,
 * pause: two thick rounded bars 32×40, play: rounded triangle 32×40.
 * prev dims to 40% only when disabled.
 */
export function Controls({
  playing,
  canPrev,
  onPrev,
  onToggle,
  onNext,
  scale,
  width,
}: {
  playing: boolean;
  canPrev: boolean;
  onPrev: () => void;
  onToggle: () => void;
  onNext: () => void;
  scale: number;
  width: number;
}) {
  const col = [0.262, 0.5, 0.738].map((f) => width * f);
  const cellW = 64 * scale;
  const g = (x: number) => ({ position: 'absolute' as const, left: x - cellW / 2, top: 0, width: cellW, bottom: 0, alignItems: 'center' as const, justifyContent: 'center' as const });
  const R = 3; // corner rounding via stroke-linejoin
  return (
    <View style={{ width, height: 52 * scale }}>
      <Pressable hitSlop={12} onPress={onPrev} style={g(col[0])}>
        <View style={{ opacity: canPrev ? 1 : 0.4 }}>
          <Svg width={48 * scale} height={28 * scale} viewBox="0 0 48 28">
            <Polygon points="23,4 4,14 23,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
            <Polygon points="44,4 25,14 44,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
          </Svg>
        </View>
      </Pressable>
      <Pressable hitSlop={12} onPress={onToggle} style={g(col[1])}>
        {playing ? (
          <Svg width={32 * scale} height={40 * scale} viewBox="0 0 32 40">
            <Rect x="0" y="0" width="10" height="40" rx="5" fill="#fff" />
            <Rect x="22" y="0" width="10" height="40" rx="5" fill="#fff" />
          </Svg>
        ) : (
          <Svg width={32 * scale} height={40 * scale} viewBox="0 0 32 40">
            <Polygon points="5,6 28,20 5,34" fill="#fff" stroke="#fff" strokeWidth={8} strokeLinejoin="round" />
          </Svg>
        )}
      </Pressable>
      <Pressable hitSlop={12} onPress={onNext} style={g(col[2])}>
        <Svg width={48 * scale} height={28 * scale} viewBox="0 0 48 28">
          <Polygon points="25,4 44,14 25,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
          <Polygon points="4,4 23,14 4,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
        </Svg>
      </Pressable>
    </View>
  );
}
