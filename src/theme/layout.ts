import { useWindowDimensions } from 'react-native';

/** Sizes are designed for a 393px wide screen; scale with width, clamped for tablets/desktop. */
export function useScale(): number {
  const { width } = useWindowDimensions();
  return Math.min(1.2, Math.max(0.85, width / 393));
}
