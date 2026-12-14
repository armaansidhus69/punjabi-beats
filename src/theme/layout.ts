import { useWindowDimensions } from 'react-native';
import { usePlayer } from '../store/player';

/** Sizes are designed for a 393px wide screen; scale with width, clamped for tablets/desktop. */
export function useScale(): number {
  const { width } = useWindowDimensions();
  return Math.min(1.2, Math.max(0.85, width / 393));
}

/** Bottom scroll clearance above NavDock (and MiniPlayer when a track is loaded). */
export function useBottomInsetPadding(): number {
  const k = useScale();
  const hasCurrent = usePlayer((s) => Boolean(s.current));
  return (hasCurrent ? 196 : 116) * k;
}
