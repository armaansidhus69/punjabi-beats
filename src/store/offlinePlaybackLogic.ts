export const MAX_RETRIES_PER_TRACK = 1;
export const MAX_CONSECUTIVE_AUTO_SKIPS = 2;
export const MAX_OFFLINE_SONGS = 2; // current song + 1 prepared next song ahead

export interface FailureDecisionInput {
  isOffline: boolean;
  isLocalDownloaded: boolean;
  retryCount: number;
  consecutiveAutoSkips: number;
  autoplay: boolean;
  queueLength: number;
}

export type FailureAction =
  | { kind: 'retry' }
  | { kind: 'auto_skip' }
  | { kind: 'pause'; errorMessage: string };

/**
 * Decides whether a failed track load should retry once, auto-skip (at most twice in a row),
 * or pause with an error message so offline/broken streams never cause an infinite skip loop.
 */
export function decideTrackFailureAction(input: FailureDecisionInput): FailureAction {
  if (input.isOffline && !input.isLocalDownloaded) {
    return { kind: 'pause', errorMessage: 'No internet connection' };
  }
  if (input.retryCount < MAX_RETRIES_PER_TRACK) {
    return { kind: 'retry' };
  }
  if (input.autoplay && input.queueLength > 1 && input.consecutiveAutoSkips < MAX_CONSECUTIVE_AUTO_SKIPS) {
    return { kind: 'auto_skip' };
  }
  return {
    kind: 'pause',
    errorMessage: input.isOffline ? 'No internet connection' : 'Playback unavailable',
  };
}

/**
 * Determines whether advancing to the next track while offline is allowed:
 * - Locally downloaded tracks can always play.
 * - Otherwise, allow at most 2 songs total while offline (current + 1 prepared next ahead).
 */
export function canPlayNextOffline(opts: {
  isOffline: boolean;
  isNextDownloaded: boolean;
  offlineSongsPlayed: number;
}): boolean {
  if (!opts.isOffline || opts.isNextDownloaded) return true;
  return opts.offlineSongsPlayed < MAX_OFFLINE_SONGS;
}
