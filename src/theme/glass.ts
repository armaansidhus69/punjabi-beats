import { C, F } from './tokens';

/** Liquid Glass palette — frosted panels over blurred artwork, light borders. */
export const G = {
  bg: '#0B0D12',
  panel: 'rgba(255,255,255,0.07)',
  panelStrong: 'rgba(255,255,255,0.12)',
  border: 'rgba(255,255,255,0.16)',
  borderStrong: 'rgba(255,255,255,0.30)',
  text: '#F4F6FB',
  muted: '#9AA3B5',
  accent: '#8AB4FF',
  pink: '#FF6EC7',
  spec: 'rgba(255,255,255,0.35)', // specular top rim
};

/**
 * Standard Monochrome Frosted Glass UI tokens used across modals, sheets, and controls.
 * Primary actions use crisp white capsules (#FFFFFF / #111111) over translucent dark glass.
 */
export const UI = {
  backdrop: 'rgba(0,0,0,0.68)',
  dialogBg: 'rgba(24,24,28,0.88)',
  sheetBg: 'rgba(18,18,22,0.94)',
  footerBg: 'rgba(14,14,18,0.96)',
  cardBg: 'rgba(255,255,255,0.05)',
  cardBorder: 'rgba(255,255,255,0.08)',
  border: 'rgba(255,255,255,0.14)',
  hairline: 'rgba(255,255,255,0.10)',
  pillBg: 'rgba(255,255,255,0.08)',
  pillActiveBg: '#FFFFFF',
  pillActiveText: '#111111',
  primaryBg: '#FFFFFF',
  primaryText: '#111111',
  text: '#FFFFFF',
  muted: '#8E8E93',
  danger: '#FF6961',
} as const;

export interface Skin {
  isGlass: boolean;
  bg: string;
  text: string;
  muted: string;
  accent: string;
  panel: { backgroundColor: string; borderColor: string; borderWidth: number; borderRadius: number };
  chip: { color: string };
  title: { color: string };
  sub: { color: string };
  font: string;
}

export function makeSkin(isGlass: boolean): Skin {
  return isGlass
    ? {
        isGlass: true,
        bg: G.bg,
        text: G.text,
        muted: G.muted,
        accent: G.pink,
        panel: { backgroundColor: G.panel, borderColor: G.border, borderWidth: 1, borderRadius: 18 },
        chip: { color: G.text },
        title: { color: G.text },
        sub: { color: G.muted },
        font: F.mono,
      }
    : {
        isGlass: false,
        bg: C.bg,
        text: C.green,
        muted: C.muted,
        accent: C.amber,
        panel: { backgroundColor: C.bgPanel, borderColor: C.greenDim, borderWidth: 1, borderRadius: 10 },
        chip: { color: C.amber },
        title: { color: C.green },
        sub: { color: C.amber },
        font: F.mono,
      };
}
