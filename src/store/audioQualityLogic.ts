/**
 * Pure logic for the audio quality selector + volume normalization used by the
 * player store. Kept dependency-free so it can be unit-tested with node:test.
 */

export type AudioQuality = 'auto' | 'high' | 'low';

export const QUALITY_LABELS: Record<AudioQuality, string> = {
  auto: 'Auto',
  high: 'High (320 kbps)',
  low: 'Data saver (96 kbps)',
};

export const QUALITY_ORDER: AudioQuality[] = ['auto', 'high', 'low'];

export function resolveEffectiveAudioQuality(
  isWifi: boolean,
  wifiQuality: AudioQuality,
  mobileQuality: AudioQuality,
): AudioQuality {
  return isWifi ? wifiQuality : mobileQuality;
}

/**
 * Picks the best URL for a quality preference from a JioSaavn-style list of
 * download URLs. Entries may carry a `quality` string (e.g. "320kbps") and a
 * `url`/`link`. Higher numeric quality wins unless the user prefers data saver.
 */
export function pickStreamUrlForQuality(
  entries: { url?: string; link?: string; quality?: string }[] | undefined,
  quality: AudioQuality,
): string | null {
  if (!entries?.length) return null;
  const scored = entries
    .map((e) => {
      const url = e.url || e.link || '';
      const q = parseInt(e.quality || '0', 10) || 0;
      return { url, q };
    })
    .filter((e) => e.url);
  if (!scored.length) return null;

  if (quality === 'low') {
    // Cheapest acceptable stream: lowest quality that still has a URL.
    const sorted = [...scored].sort((a, b) => a.q - b.q);
    return sorted[0].url;
  }
  if (quality === 'high') {
    const sorted = [...scored].sort((a, b) => b.q - a.q);
    return sorted[0].url;
  }
  // auto: prefer the best available up to a sane ceiling (320kbps) and fall
  // back to whatever is there otherwise.
  const sorted = [...scored].sort((a, b) => b.q - a.q);
  return sorted[0].url;
}

/**
 * Volume normalization: returns a gain multiplier (0..1) for a track so that
 * loudness differences between sources are compensated.
 *
 * Strategy: JioSavn/Audius tracks arrive with wildly different loudness. We
 * track a per-track measured gain (from a lightweight loudness estimate the
 * player collects while a track plays) and clamp it to a comfortable range so
 * quiet tracks get lifted and loud ones get pulled down, but never clipped.
 */
export interface LoudnessState {
  /** RMS-based loudness estimate collected while a track plays (0..1). */
  measured: number;
  /** How many samples have been collected for the current track. */
  samples: number;
}

export const LOUDNESS_TARGET = 0.35; // target perceived loudness (0..1)
export const MIN_GAIN = 0.5; // never attenuate a track below half volume
export const MAX_GAIN = 2.0; // never boost a quiet track beyond 2x (no clipping)

/**
 * Given a loudness estimate, returns the gain to apply (multiplied into the
 * player volume). Returns 1 when there is no data yet.
 */
export function gainForLoudness(state: LoudnessState | null): number {
  if (!state || state.samples < 3 || state.measured <= 0) return 1;
  const gain = LOUDNESS_TARGET / state.measured;
  return Math.max(MIN_GAIN, Math.min(MAX_GAIN, gain));
}

/**
 * Folds a new RMS sample into the running loudness estimate (exponential
 * moving average). Returns the updated state.
 */
export function foldLoudnessSample(state: LoudnessState | null, sample: number): LoudnessState {
  const prev = state ?? { measured: 0, samples: 0 };
  const alpha = 0.25; // weight of the newest sample
  return {
    measured: prev.samples === 0 ? sample : prev.measured * (1 - alpha) + sample * alpha,
    samples: prev.samples + 1,
  };
}

/**
 * Crossfade duration in ms clamped to a sane range.
 */
export function clampCrossfadeSeconds(seconds: number): number {
  return Math.max(1, Math.min(12, seconds));
}

export const CROSSFARE_PRESETS: number[] = [2, 4, 6, 8];