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
