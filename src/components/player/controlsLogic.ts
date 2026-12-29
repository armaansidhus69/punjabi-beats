export type RepeatMode = 'off' | 'all' | 'one';

/**
 * What a single tap on the fused shuffle/repeat pill should toggle.
 */
export type FusedToggle = 'shuffle-on' | 'repeat-cycle' | 'reset-both';

/**
 * Resolves a tap on the fused shuffle/repeat pill (Spotify-style single toggle).
 *
 * Shuffle lights first, then repeat cycles off → all → one; once both are
 * active the next tap clears both.
 */
export function resolveFusedToggle(shuffle: boolean, repeat: RepeatMode): FusedToggle {
  if (!shuffle) return 'shuffle-on';
  if (repeat !== 'one') return 'repeat-cycle';
  return 'reset-both';
}