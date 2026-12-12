import { Platform } from 'react-native';

/** SF Pro on iOS, Inter elsewhere (loaded via @expo-google-fonts/inter). */
export const FONT = Platform.select({ ios: 'System', default: 'Inter_400Regular' })!;
export const FONT_MED = Platform.select({ ios: 'System', default: 'Inter_500Medium' })!;
export const FONT_SEMI = Platform.select({ ios: 'System', default: 'Inter_600SemiBold' })!;
export const FONT_BOLD = Platform.select({ ios: 'System', default: 'Inter_700Bold' })!;

/** Base design screen: 393 × 873 dp. */
export const BASE_H = 873;
export const BASE_W = 393;
