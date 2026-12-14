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
