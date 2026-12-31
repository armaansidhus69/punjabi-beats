export const PRESS_SCALE = 0.97;

/** Shared spring configs: small (~300 ms settle) and large (~500 ms settle), low bounce. */
export const SPRING_SMALL = {
  stiffness: 280,
  damping: 26,
  mass: 0.9,
} as const;

export const SPRING_LARGE = {
  stiffness: 180,
  damping: 24,
  mass: 1.0,
} as const;

/** Short fade timing when reduced motion is enabled. */
export const REDUCED_FADE_MS = 140;

/** Skeleton handoff thresholds. */
export const SKELETON_DELAY_MS = 200;
export const SKELETON_CROSSFADE_MS = 200;
export const SKELETON_STAGGER_MS = 50;

export interface HeartAnimationConfig {
  peakScale: number;
  durationMs: number;
  showBurst: boolean;
}

export interface EntranceConfig {
  durationMs: number;
  translateY: number;
  initialScale: number;
}

/** Short, crisp heart pop config; disabled when reduced motion is enabled. */
export function getHeartAnimationConfig(liked: boolean, reducedMotion: boolean): HeartAnimationConfig {
  if (reducedMotion) {
    return { peakScale: 1, durationMs: 0, showBurst: false };
  }
  return liked
    ? { peakScale: 1.28, durationMs: 180, showBurst: true }
    : { peakScale: 0.88, durationMs: 120, showBurst: false };
}

/** Subtle modal/bar entrance timing; zeroed when reduced motion is enabled. */
export function getEntranceConfig(reducedMotion: boolean): EntranceConfig {
  if (reducedMotion) {
    return { durationMs: 0, translateY: 0, initialScale: 1 };
  }
  return { durationMs: 160, translateY: 10, initialScale: 0.96 };
}
