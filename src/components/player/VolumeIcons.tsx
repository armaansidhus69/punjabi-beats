import Svg, { Path, Polygon, Rect } from 'react-native-svg';

/** 20px speaker — plain (left) and with sound waves (right). */
export function SpeakerPlainIcon({ size = 20, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Rect x="2" y="7" width="4" height="6" fill={color} />
      <Polygon points="6,7 11,3 11,17 6,13" fill={color} />
    </Svg>
  );
}

export function SpeakerWavesIcon({ size = 20, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Rect x="2" y="7" width="4" height="6" fill={color} />
      <Polygon points="6,7 11,3 11,17 6,13" fill={color} />
      <Path d="M13.5 7 Q15 10 13.5 13" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      <Path d="M16 4.5 Q19 10 16 15.5" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
    </Svg>
  );
}
