export type EqPresetId = 'flat' | 'bass_boost' | 'vocal' | 'treble_boost' | 'punjabi_bass' | 'custom';

export interface EqBands {
  bass: number;   // -12 to +12 dB
  mid: number;    // -12 to +12 dB
  treble: number; // -12 to +12 dB
}

export interface EqPreset {
  id: EqPresetId;
  label: string;
  bands: EqBands;
}

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', label: 'Flat', bands: { bass: 0, mid: 0, treble: 0 } },
  { id: 'bass_boost', label: 'Bass Boost', bands: { bass: 6, mid: 0, treble: 1 } },
  { id: 'punjabi_bass', label: 'Punjabi Bass', bands: { bass: 8, mid: 2, treble: 3 } },
  { id: 'vocal', label: 'Vocal', bands: { bass: -2, mid: 5, treble: 2 } },
  { id: 'treble_boost', label: 'Treble Boost', bands: { bass: 0, mid: 1, treble: 6 } },
];

export function clampEqDb(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-12, Math.min(12, Math.round(value)));
}

export function getPresetBands(presetId: EqPresetId): EqBands {
  const found = EQ_PRESETS.find((p) => p.id === presetId);
  return found ? { ...found.bands } : { bass: 0, mid: 0, treble: 0 };
}
