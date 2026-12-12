import { Platform } from 'react-native';

/** TV mode: Android TV / Fire TV / Apple TV, or a TV browser on web. */
export const IS_TV =
  Platform.isTV ||
  (Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    /\b(TV|CrKey|Android TV|AppleTV|FireTV)\b/i.test(navigator.userAgent));

/** 10-foot UI scale — bump sizes when running on a TV. */
export function tv(n: number): number {
  return IS_TV ? Math.round(n * 1.35) : n;
}

/** BitChord Section 7 chiptune/terminal palette, ported from the Android deck. */
export const C = {
  bg: '#050805', // near-black terminal panel
  bgPanel: '#0A100A',
  green: '#00FF66', // matrix green
  greenDim: 'rgba(0,255,102,0.5)',
  greenFaint: 'rgba(0,255,102,0.14)',
  amber: '#FFB800',
  red: '#FF4D4D',
  text: '#BFFFD6',
  muted: '#5E8F6E',
};

export const F = {
  mono: Platform.select({
    web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }) as string,
};

/** ASCII progress bar: [|||||||||......] */
export function asciiBar(pos: number, dur: number, width = 18): string {
  if (!dur || !isFinite(dur)) return '[' + '·'.repeat(width) + ']';
  const filled = Math.min(width, Math.round((pos / dur) * width));
  return '[' + '|'.repeat(filled) + '·'.repeat(width - filled) + ']';
}

export function fmtTime(sec: number): string {
  if (!sec || !isFinite(sec)) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
