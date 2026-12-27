export type ThemeMode = 'system' | 'light' | 'dark';

export function normalizeThemeMode(raw: unknown): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'system';
}

export function resolveEffectiveReducedMotion(osReduced: boolean, userReduced: boolean): boolean {
  return Boolean(osReduced || userReduced);
}

export function resolveBlurIntensity(baseIntensity: number, reduceBlur: boolean): number {
  if (reduceBlur) return 0;
  return Math.max(0, baseIntensity);
}
