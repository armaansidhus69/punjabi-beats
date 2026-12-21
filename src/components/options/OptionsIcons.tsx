import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'share'
  | 'radio'
  | 'next'
  | 'queue'
  | 'album'
  | 'artist'
  | 'info'
  | 'sleep'
  | 'offset'
  | 'log'
  | 'playlist'
  | 'download';

/** Outline icons, 24-unit viewBox, matching the monochrome frosted-glass sheet. */
export function RowIcon({ name, size, color }: { name: IconName; size: number; color: string; filled?: boolean }) {
  const common = {
    fill: 'none' as const,
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'share' && (
        <>
          <Path {...common} d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
          <Path {...common} d="M16 6l-4-4-4 4M12 2v13" />
        </>
      )}
      {name === 'radio' && (
        <>
          <Circle {...common} cx="12" cy="12" r="2" />
          <Path {...common} d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
        </>
      )}
      {name === 'next' && (
        <>
          <Path {...common} d="M4 6h12M4 11h12M4 16h8" />
          <Path {...common} d="M16 15l5 3-5 3z" />
        </>
      )}
      {name === 'queue' && <Path {...common} d="M4 6h12M4 12h12M4 18h8M18 15v6M15 18h6" />}
      {name === 'album' && (
        <>
          <Rect {...common} x="5" y="6" width="14" height="14" rx="2.5" />
          <Path {...common} d="M8 3.5h8" />
        </>
      )}
      {name === 'artist' && (
        <>
          <Path {...common} d="M15.5 5.5a3 3 0 1 1 3 3L10 17l-4 1 1-4z" />
          <Path {...common} d="M13 8l3 3" />
        </>
      )}
      {name === 'info' && (
        <>
          <Circle {...common} cx="12" cy="12" r="9" />
          <Path {...common} d="M12 11v5M12 8v.01" />
        </>
      )}
      {name === 'sleep' && (
        <>
          <Path {...common} d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />
          <Path {...common} d="M15 4h4l-4 4h4" />
        </>
      )}
      {name === 'offset' && (
        <>
          <Path {...common} d="M4 7h16M4 12h16M4 17h16" />
          <Circle cx="9" cy="7" r="2" fill={color} />
          <Circle cx="15" cy="12" r="2" fill={color} />
          <Circle cx="10" cy="17" r="2" fill={color} />
        </>
      )}
      {name === 'log' && (
        <>
          <Rect {...common} x="7" y="7" width="10" height="11" rx="5" />
          <Path {...common} d="M9 7V5a3 3 0 0 1 6 0v2M4 11h3M17 11h3M4 15h3M17 15h3M12 7v11" />
        </>
      )}
      {name === 'playlist' && (
        <>
          <Path {...common} d="M9 18V6l10-2v12" />
          <Circle {...common} cx="6.5" cy="18" r="2.5" />
          <Circle {...common} cx="16.5" cy="16" r="2.5" />
        </>
      )}
      {name === 'download' && (
        <>
          <Circle {...common} cx="12" cy="12" r="9" />
          <Path {...common} d="M12 8v7M9 12.5l3 3 3-3" />
        </>
      )}
    </Svg>
  );
}

function withAlpha(rgb: string, a: number) {
  return rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`);
}

const PANEL_ALPHA = 0.72;
const MAX_ALPHA = 0.78;
const TEXT_RGB = [255, 255, 255];
const MIN_CONTRAST = 4.5;

function relLum([r, g, b]: number[]) {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/**
 * Panel fill as rgba. Opacity starts at PANEL_ALPHA and goes up to MAX_ALPHA only if
 * needed. Past that, the tint is darkened at MAX_ALPHA. Contrast is checked against a
 * white backdrop (worst case: bright artwork behind the blur).
 */
export function panelFill(rgb: string): string {
  const c = rgb.match(/\d+/g)?.map(Number);
  if (!c || c.length !== 3) return 'rgba(18,18,22,0.88)';
  const textL = relLum(TEXT_RGB);
  const passes = (rgbC: number[], a: number) => {
    const panelL = relLum(rgbC.map((v) => a * v + (1 - a) * 255));
    return (Math.max(textL, panelL) + 0.05) / (Math.min(textL, panelL) + 0.05) >= MIN_CONTRAST;
  };
  for (const a of [PANEL_ALPHA, MAX_ALPHA]) {
    if (passes(c, a)) return withAlpha(rgb, a);
  }
  let dark = c;
  while (!passes(dark, MAX_ALPHA) && dark.some((v) => v > 0)) dark = dark.map((v) => Math.floor(v * 0.97));
  return withAlpha(`rgb(${dark.join(',')})`, MAX_ALPHA);
}
