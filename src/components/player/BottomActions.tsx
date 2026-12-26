import { Pressable, View } from 'react-native';
import { IconBubble, IconHeadphones, IconList } from '../OrangeIcons';

/**
 * Bottom actions — lyrics bubble / headphones / queue list,
 * yellow-orange (#FFE08A→#FFA850 family), 25px, same x columns as transport.
 */
export function BottomActions({
  onLyrics,
  onOutput,
  onQueue,
  queueActive,
  scale,
  width,
  bright = false,
}: {
  onLyrics: () => void;
  onOutput: () => void;
  onQueue: () => void;
  queueActive: boolean;
  scale: number;
  width: number;
  bright?: boolean;
}) {
  const cols = [0.262, 0.5, 0.738].map((f) => width * f);
  const k = scale;
  const cellW = 56 * k;
  const cell = (x: number, child: React.ReactNode, onPress: () => void) => (
    <Pressable hitSlop={10} onPress={onPress} style={{ position: 'absolute', left: x - cellW / 2, top: 0, bottom: 0, width: cellW, alignItems: 'center', justifyContent: 'center' }}>
      {child}
    </Pressable>
  );
  return (
    <View style={{ width, height: 30 * k }}>
      {cell(cols[0], <IconBubble color={bright ? '#fff' : '#FFC46A'} scale={k} />, onLyrics)}
      {cell(cols[1], <IconHeadphones color={bright ? '#fff' : '#FFB061'} scale={k} />, onOutput)}
      {cell(cols[2], <IconList color={queueActive ? '#FF8A8A' : bright ? '#fff' : '#FFC46A'} scale={k} />, onQueue)}
    </View>
  );
}
