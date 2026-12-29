/**
 * BitChord Theme.kt color & typography tokens ported to React Native / Expo.
 */
export const ACCENT_RED = '#FA2D48';

export const BITCHORD_DARK_COLORS = {
  primary: '#FFFFFF',
  onPrimary: '#000000',
  background: '#000000',
  onBackground: '#FFFFFF',
  surface: '#0D0D0F',
  onSurface: '#FFFFFF',
  surfaceVariant: '#1C1C1E',
  onSurfaceVariant: '#8E8E93',
  outline: '#2C2C2E',
} as const;

export const BITCHORD_LIGHT_COLORS = {
  primary: '#000000',
  onPrimary: '#FFFFFF',
  background: '#FFFFFF',
  onBackground: '#000000',
  surface: '#F7F7F9',
  onSurface: '#000000',
  surfaceVariant: '#F2F2F7',
  onSurfaceVariant: '#6E6E73',
  outline: '#E5E5EA',
} as const;

export const BITCHORD_TYPOGRAPHY = {
  displayLarge: { fontSize: 34, letterSpacing: -0.5 },
  headlineLarge: { fontSize: 30, letterSpacing: -0.4 },
  headlineMedium: { fontSize: 22, letterSpacing: -0.25 },
  titleLarge: { fontSize: 20, letterSpacing: -0.2 },
  titleMedium: { fontSize: 16, letterSpacing: 0.05 },
  bodyLarge: { fontSize: 16, letterSpacing: 0.2 },
  bodyMedium: { fontSize: 14, letterSpacing: 0.3 },
  labelMedium: { fontSize: 12, letterSpacing: 0.25 },
  labelSmall: { fontSize: 11, letterSpacing: 0.3 },
} as const;
