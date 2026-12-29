import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { FONT_MED } from '../../theme/fonts';
import { SleepTimerBadge } from '../SleepTimerBadge';

function DeviceGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M3.5 9.2v5.6h3.4L12 18.8V5.2L6.9 9.2H3.5z" fill={color} />
      <Path
        d="M15.2 9a4.4 4.4 0 0 1 0 6M18 6.3a8.2 8.2 0 0 1 0 11.4"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function ShareGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 15V3.8M8.4 7.2 12 3.6l3.6 3.6M5.5 12.2v6.2a1.8 1.8 0 0 0 1.8 1.8h9.4a1.8 1.8 0 0 0 1.8-1.8v-6.2"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function QueueGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M4 6.5h12M4 11.5h12M4 16.5h7"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Polygon points="15.5,13.2 21,16.5 15.5,19.8" fill={color} />
    </Svg>
  );
}

/**
 * Bottom utility row — connected device name on the left (tap to change output),
 * share and queue buttons side-by-side on the right (queue at the outer corner).
 */
export function UtilityBar({
  deviceName,
  onDevice,
  onShare,
  onQueue,
  onMenu,
  queueActive = false,
  scale,
  width,
  bright = false,
  showSleepBadge = true,
}: {
  deviceName: string;
  onDevice: () => void;
  onShare: () => void;
  onQueue: () => void;
  onMenu?: () => void;
  queueActive?: boolean;
  scale: number;
  width: number;
  bright?: boolean;
  showSleepBadge?: boolean;
}) {
  const btn = 36 * scale;
  const glyph = 18 * scale;
  const deviceColor = bright ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.8)';
  return (
    <View style={{ width, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 * scale }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 * scale }}>
        <Pressable
          testID="player-this-device"
          accessibilityRole="button"
          accessibilityLabel={`Audio output: ${deviceName}`}
          onPress={onDevice}
          hitSlop={8}
          style={({ pressed }) => [{ flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 * scale }, pressed && { opacity: 0.7 }]}
        >
          <DeviceGlyph size={17 * scale} color={deviceColor} />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: FONT_MED, fontSize: 12.5 * scale, color: deviceColor }}>
            {deviceName}
          </Text>
        </Pressable>
        {showSleepBadge ? <SleepTimerBadge scale={scale} /> : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * scale }}>
        <Pressable
          testID="player-share"
          accessibilityRole="button"
          accessibilityLabel="Share song"
          onPress={onShare}
          hitSlop={6}
          style={({ pressed }) => [circle(btn), pressed && { opacity: 0.7 }]}
        >
          <ShareGlyph size={glyph} color="#FFFFFF" />
        </Pressable>
        <Pressable
          testID="player-queue"
          accessibilityRole="button"
          accessibilityLabel="Open queue"
          onPress={onQueue}
          hitSlop={6}
          style={({ pressed }) => [circle(btn), queueActive && s.active, pressed && { opacity: 0.7 }]}
        >
          <QueueGlyph size={glyph} color={queueActive ? '#FFE08A' : '#FFFFFF'} />
        </Pressable>
        {onMenu ? (
          <Pressable
            testID="player-menu"
            accessibilityRole="button"
            accessibilityLabel="More options"
            hitSlop={8}
            onPress={onMenu}
            style={({ pressed }) => [circle(btn), pressed && { opacity: 0.7 }]}
          >
            <Svg width={glyph} height={glyph} viewBox="0 0 24 24">
              <Circle cx={6} cy={12} r={1.8} fill="#FFFFFF" />
              <Circle cx={12} cy={12} r={1.8} fill="#FFFFFF" />
              <Circle cx={18} cy={12} r={1.8} fill="#FFFFFF" />
            </Svg>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function circle(size: number) {
  return {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
}

const s = StyleSheet.create({
  active: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderColor: 'rgba(255,255,255,0.38)',
  },
});
