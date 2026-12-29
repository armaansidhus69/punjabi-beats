import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { FONT_BOLD } from '../../theme/fonts';

export type RepeatMode = 'off' | 'all' | 'one';

const GREEN = '#1ED760';
const SLEEP_ACTIVE = '#FFC46A';
const OFF_WHITE = 'rgba(255,255,255,0.72)';

/**
 * Transport row.
 * - With extras (full player): Shuffle far left · Prev · Play/Pause · Next · Repeat · Sleep timer far right.
 *   Active shuffle/repeat turn green with a dot indicator; active sleep timer turns warm amber.
 * - Without extras (legacy QueueView): prev/play/next keep the original 3-column layout.
 */
export function Controls({
  playing,
  canPrev,
  onPrev,
  onToggle,
  onNext,
  scale,
  width,
  shuffle = false,
  onShuffle,
  repeat = 'off',
  onRepeat,
  sleepActive = false,
  onSleep,
}: {
  playing: boolean;
  canPrev: boolean;
  onPrev: () => void;
  onToggle: () => void;
  onNext: () => void;
  scale: number;
  width: number;
  shuffle?: boolean;
  onShuffle?: () => void;
  repeat?: RepeatMode;
  onRepeat?: () => void;
  sleepActive?: boolean;
  onSleep?: () => void;
}) {
  const extras = Boolean(onShuffle || onRepeat || onSleep);
  const cols = extras
    ? [0.135, 0.34, 0.525, 0.71, 0.89].map((f) => width * f)
    : [0.262, 0.5, 0.738].map((f) => width * f);
  const prevX = extras ? cols[1] : cols[0];
  const playX = extras ? cols[2] : cols[1];
  const nextX = extras ? cols[3] : cols[2];
  const fusedX = cols[0];
  const sleepX = cols[4];

  const transportW = 64 * scale;
  const utilW = 40 * scale;
  const fusedW = 72 * scale;
  const g = (x: number, w: number) => ({
    position: 'absolute' as const,
    left: x - w / 2,
    top: 0,
    width: w,
    bottom: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  });
  const R = 3; // corner rounding via stroke-linejoin

  const utilIcon = 21 * scale;
  const dot = { position: 'absolute' as const, bottom: 1 * scale, width: 4 * scale, height: 4 * scale, borderRadius: 2 * scale };

  const shuffleColor = shuffle ? GREEN : OFF_WHITE;
  const repeatColor = repeat !== 'off' ? GREEN : OFF_WHITE;
  const sleepColor = sleepActive ? SLEEP_ACTIVE : OFF_WHITE;

  return (
    <View style={{ width, height: 52 * scale }}>
      {extras && (onShuffle || onRepeat) ? (
        <View
          testID="player-shuffle-repeat-fused"
          style={[
            g(fusedX, fusedW),
            {
              flexDirection: 'row',
              height: 36 * scale,
              top: 8 * scale,
              bottom: undefined,
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.14)',
              overflow: 'hidden',
            },
          ]}
        >
          {onShuffle ? (
            <Pressable
              testID="player-shuffle"
              accessibilityRole="button"
              accessibilityLabel={shuffle ? 'Shuffle on' : 'Shuffle'}
              accessibilityState={{ selected: shuffle }}
              onPress={onShuffle}
              style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' }}
            >
              <Svg width={17 * scale} height={17 * scale} viewBox="0 0 24 24">
                <Path
                  d="M3 7h3.1c4.7 0 6.7 10 11.4 10H21M3 17h3.1c4.7 0 6.7-10 11.4-10H21"
                  fill="none"
                  stroke={shuffleColor}
                  strokeWidth={2.05}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Path
                  d="M18 4l3 3-3 3M18 14l3 3-3 3"
                  fill="none"
                  stroke={shuffleColor}
                  strokeWidth={2.05}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </Pressable>
          ) : null}
          {onShuffle && onRepeat ? (
            <View style={{ width: 1, height: 18 * scale, backgroundColor: 'rgba(255,255,255,0.16)' }} />
          ) : null}
          {onRepeat ? (
            <Pressable
              testID="player-repeat"
              accessibilityRole="button"
              accessibilityLabel={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat off'}
              accessibilityState={{ selected: repeat !== 'off' }}
              onPress={onRepeat}
              style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' }}
            >
              <Svg width={17 * scale} height={17 * scale} viewBox="0 0 24 24">
                <Path
                  d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"
                  fill="none"
                  stroke={repeatColor}
                  strokeWidth={2.05}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
              {repeat === 'one' ? (
                <Text
                  style={{
                    position: 'absolute',
                    fontFamily: FONT_BOLD,
                    fontSize: 7.5 * scale,
                    color: repeatColor,
                  }}
                >
                  1
                </Text>
              ) : null}
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Pressable testID="player-prev" accessibilityRole="button" accessibilityLabel="Previous track" hitSlop={12} onPress={onPrev} style={g(prevX, transportW)}>
        <View style={{ opacity: canPrev ? 1 : 0.4 }}>
          <Svg width={48 * scale} height={28 * scale} viewBox="0 0 48 28">
            <Polygon points="23,4 4,14 23,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
            <Polygon points="44,4 25,14 44,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
          </Svg>
        </View>
      </Pressable>

      <Pressable testID="player-toggle" accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} hitSlop={12} onPress={onToggle} style={g(playX, transportW + 12 * scale)}>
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

      <Pressable testID="player-next" accessibilityRole="button" accessibilityLabel="Next track" hitSlop={12} onPress={onNext} style={g(nextX, transportW)}>
        <Svg width={48 * scale} height={28 * scale} viewBox="0 0 48 28">
          <Polygon points="25,4 44,14 25,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
          <Polygon points="4,4 23,14 4,24" fill="#fff" stroke="#fff" strokeWidth={R * 2} strokeLinejoin="round" />
        </Svg>
      </Pressable>

      {extras && onSleep ? (
        <Pressable
          testID="player-sleep-timer"
          accessibilityRole="button"
          accessibilityLabel={sleepActive ? 'Sleep timer running' : 'Sleep timer'}
          accessibilityState={{ selected: sleepActive }}
          hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
          onPress={onSleep}
          style={g(sleepX, utilW)}
        >
          <View style={{ alignItems: 'center', justifyContent: 'center', marginBottom: 5 * scale }}>
            <Svg width={utilIcon} height={utilIcon} viewBox="0 0 24 24">
              <Circle cx="12" cy="13.5" r="7.5" fill="none" stroke={sleepColor} strokeWidth={2} />
              <Path
                d="M12 9.8v3.9l2.5 1.6M9.5 2.5h5M12 2.5v2.4"
                fill="none"
                stroke={sleepColor}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
          {sleepActive ? <View style={[dot, { backgroundColor: SLEEP_ACTIVE }]} /> : null}
        </Pressable>
      ) : null}
    </View>
  );
}
