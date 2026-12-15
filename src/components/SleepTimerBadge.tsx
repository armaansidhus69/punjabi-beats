import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePlayer } from '../store/player';
import { FONT_SEMI } from '../theme/fonts';

export function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Live sleep-timer status for UI indicators and OptionsSheet countdowns. */
export function useSleepCountdown(): { active: boolean; label: string } {
  const endAt = usePlayer((s) => s.sleepTimerEndAt);
  const endOfTrack = usePlayer((s) => s.sleepTimerEndOfTrack);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endAt]);

  if (endOfTrack) return { active: true, label: 'End of track' };
  if (endAt !== null) return { active: true, label: formatRemaining(endAt - now) };
  return { active: false, label: '' };
}

/** Compact glass pill shown while a sleep timer is active. */
export function SleepTimerBadge({ scale = 1 }: { scale?: number }) {
  const { active, label } = useSleepCountdown();
  if (!active) return null;
  return (
    <View testID="sleep-timer-badge" style={[s.pill, { borderRadius: 999, paddingHorizontal: 8 * scale, paddingVertical: 3 * scale }]}>
      <Text numberOfLines={1} style={[s.text, { fontSize: 10.5 * scale }]}>
        Sleep {label}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  pill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
  },
  text: {
    fontFamily: FONT_SEMI,
    color: '#FFF4EA',
  },
});
