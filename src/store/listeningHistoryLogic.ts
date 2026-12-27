export const PLAY_THRESHOLD_SECONDS = 30;
const MAX_TICK_DELTA_SECONDS = 5;

export interface PlayEvent {
  id: string;
  songId: string;
  title: string;
  artist: string;
  artwork?: string;
  album?: string;
  songDurationSec: number;
  playedSec: number;
  playedAt: number;
}

export interface PlayTrackerState {
  songId: string | null;
  accumulatedSec: number;
  lastPosition: number;
  committedId: string | null;
  lastSavedPlayedSec: number;
}

export const INITIAL_PLAY_TRACKER: PlayTrackerState = {
  songId: null,
  accumulatedSec: 0,
  lastPosition: 0,
  committedId: null,
  lastSavedPlayedSec: 0,
};

export type PlayTrackerResult =
  | { nextTracker: PlayTrackerState; action: 'none' }
  | { nextTracker: PlayTrackerState; action: 'record'; event: PlayEvent }
  | { nextTracker: PlayTrackerState; action: 'update'; id: string; playedSec: number };

export function advancePlayTracker(
  tracker: PlayTrackerState,
  song: { id: string; title: string; artist: string; artwork?: string; album?: string; duration?: number },
  positionSec: number,
  isPlaying: boolean,
  nowMs = Date.now(),
): PlayTrackerResult {
  const safePos = Number.isFinite(positionSec) && positionSec >= 0 ? positionSec : 0;

  if (tracker.songId !== song.id) {
    return {
      nextTracker: {
        songId: song.id,
        accumulatedSec: 0,
        lastPosition: safePos,
        committedId: null,
        lastSavedPlayedSec: 0,
      },
      action: 'none',
    };
  }

  let accumulatedSec = tracker.accumulatedSec;
  if (isPlaying && safePos > tracker.lastPosition) {
    const delta = safePos - tracker.lastPosition;
    // Ignore large jumps from manual seeking so seeking past 30s does not fake a play
    if (delta <= MAX_TICK_DELTA_SECONDS) {
      accumulatedSec += delta;
    }
  }

  const roundedPlayed = Math.round(accumulatedSec);

  if (!tracker.committedId && accumulatedSec >= PLAY_THRESHOLD_SECONDS) {
    const id = `play_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
    return {
      nextTracker: {
        songId: song.id,
        accumulatedSec,
        lastPosition: safePos,
        committedId: id,
        lastSavedPlayedSec: roundedPlayed,
      },
      action: 'record',
      event: {
        id,
        songId: song.id,
        title: song.title,
        artist: song.artist,
        artwork: song.artwork,
        album: song.album,
        songDurationSec: song.duration ?? 0,
        playedSec: roundedPlayed,
        playedAt: nowMs,
      },
    };
  }

  if (tracker.committedId && roundedPlayed >= tracker.lastSavedPlayedSec + 5) {
    return {
      nextTracker: {
        ...tracker,
        accumulatedSec,
        lastPosition: safePos,
        lastSavedPlayedSec: roundedPlayed,
      },
      action: 'update',
      id: tracker.committedId,
      playedSec: roundedPlayed,
    };
  }

  return {
    nextTracker: {
      ...tracker,
      accumulatedSec,
      lastPosition: safePos,
    },
    action: 'none',
  };
}
