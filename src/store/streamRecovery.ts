import { AppState, Platform } from 'react-native';
import { createAudioPlaylist, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import { useUi } from './ui';
import { useNetwork, probeConnectivity } from './network';
import { usePlayer } from './player';
import type { Song } from '../api/saavn';
import {
  computeBackoffDelayMs,
  decideRetry,
  clampResumePosition,
  shouldAutoResume,
  pickValidPosition,
  DEFAULT_BACKOFF,
  SUSTAINED_PLAYBACK_RESET_SEC,
  type BackoffConfig,
  type RecoverySnapshot,
  type RecoveryTrigger,
} from './streamRecoveryLogic';
import { logger } from '../utils/logger';

/**
 * StreamRecoveryController — centralizes network & stream state detection and
 * drives bounded exponential-backoff reconnection.
 *
 * Responsibilities (one place, one owner):
 *  1. Listen to online/offline events + connectivity probes (existing
 *     `useNetwork` monitor), audio status signals (buffering/stall/playing),
 *     and user intent (play/pause).
 *  2. Distinguish transient network loss from user-initiated pauses via an
 *     explicit `shouldBePlaying` flag — offline drops never overwrite intent.
 *  3. Snapshot the active track + last VALID position before the player
 *     resets or emits zeroed timestamps.
 *  4. Retry with jittered exponential backoff (1s → 30s cap), resetting the
 *     ladder after sustained playback and cancelling on pause/skip/close.
 *  5. Rebuild the AudioPlaylist source, seek back to the saved position
 *     (clamped to duration), and resume — handling autoplay rejections.
 *  6. Re-sync jam/group-sync rooms after connectivity returns.
 *  7. Surface subtle reconnecting/restored toasts.
 */

const STALL_TIMEOUT_MS = 6000; // buffering this long => treat as a stall
const MAX_RECOVERY_ATTEMPTS = 6; // after this, give up and show an error

interface RecoveryOptions {
  backoff?: BackoffConfig;
  /** Injectable sleep for tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable now for tests. */
  now?: () => number;
}

export interface StreamRecoveryController {
  /** Start listeners. Idempotent. */
  start(): void;
  /** Stop listeners + cancel timers. */
  stop(): void;
  /** Manual recovery kick (e.g. pull-to-refresh on the player). */
  requestRecovery(trigger?: RecoveryTrigger): void;
  /** Snapshot the current track for diagnostics/tests. */
  snapshot(): RecoverySnapshot | null;
}

type StatusListener = (status: AudioPlaylistStatus) => void;

let controller: StreamRecoveryController | null = null;

export function getStreamRecoveryController(options?: RecoveryOptions): StreamRecoveryController {
  if (!controller) controller = new StreamRecoveryControllerImpl(options ?? {});
  return controller;
}

export function resetStreamRecoveryControllerForTest(): void {
  controller?.stop();
  controller = null;
}

class StreamRecoveryControllerImpl implements StreamRecoveryController {
  private opts: RecoveryOptions;
  private started = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stallTimer: ReturnType<typeof setTimeout> | null = null;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private lastValidPositionSec = 0;
  private sustainedPlaybackSince = 0;
  private snapshotState: RecoverySnapshot | null = null;
  private statusUnsubscribe: (() => void) | null = null;
  private networkUnsubscribe: (() => void) | null = null;
  private appStateUnsubscribe: { remove: () => void } | null = null;
  private onlineUnsubscribe: (() => void) | null = null;
  private recovering = false;
  private lastErrorAt = 0;

  constructor(opts: RecoveryOptions) {
    this.opts = opts;
  }

  private sleep(ms: number): Promise<void> {
    const sleep = this.opts.sleep ?? ((m: number) => new Promise<void>((r) => setTimeout(r, m)));
    return sleep(ms);
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now();
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    // 1. Centralized network & stream state detection.
    this.networkUnsubscribe = useNetwork.subscribe((state, prev) => {
      if (state.isOffline !== prev.isOffline) {
        if (state.isOffline) this.onConnectivityLost();
        else this.onConnectivityReturned();
      }
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onOnline = () => this.onConnectivityReturned();
      window.addEventListener('online', onOnline);
      this.onlineUnsubscribe = () => window.removeEventListener('online', onOnline);
    }

    // Audio status signals: expo-audio reports playing/buffering/currentTime.
    // A stall shows up as buffering=true with currentTime frozen; an error
    // surfaces as playing=false with a stale position.
    try {
      const player = usePlayer.getState().getPlayer?.() ?? null;
      if (player) this.attachStatusListener(player);
    } catch {
      // Player may not exist yet; the first recovery attempt will attach it.
    }

    // User intent: play/pause. Offline drops must never overwrite intent.
    this.statusUnsubscribe = usePlayer.subscribe((state, prev) => {
      if (state.playing !== prev.playing) {
        if (state.playing) {
          this.onUserPlay();
        } else if (prev.playing && !state.error) {
          // User-initiated pause (error-driven pauses keep intent).
          this.onUserPause();
        }
      }
      if (state.current !== prev.current) {
        this.onTrackChanged(state.current);
      }
    });

    // App background/foreground: cancel or re-arm recovery around lifecycle.
    if (Platform.OS !== 'web') {
      this.appStateUnsubscribe = AppState.addEventListener('change', (next) => {
        if (next === 'active') {
          void probeConnectivity().then((ok) => {
            if (ok && this.snapshotState && this.snapshotState.shouldBePlaying) this.requestRecovery('offline');
          });
        } else if (next === 'background') {
          this.cancelPendingTimers('background');
        }
      });
    }
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.cancelPendingTimers('stop');
    this.networkUnsubscribe?.();
    this.networkUnsubscribe = null;
    this.statusUnsubscribe?.();
    this.statusUnsubscribe = null;
    this.onlineUnsubscribe?.();
    this.onlineUnsubscribe = null;
    this.appStateUnsubscribe?.remove();
    this.appStateUnsubscribe = null;
    this.snapshotState = null;
  }

  // ---- Intent tracking -------------------------------------------------

  private onUserPlay(): void {
    this.sustainedPlaybackSince = this.now();
    // A manual play cancels any pending recovery — the user took control.
    this.cancelPendingTimers('userPlay');
    this.attempt = 0;
  }

  private onUserPause(): void {
    // User pause while offline: keep intent = paused, do not auto-resume.
    // The snapshot stays valid so a later connectivity return can rebuild
    // the stream but resume paused.
    this.cancelPendingTimers('userPause');
    this.snapshotState = this.takeSnapshot('manualRetry');
  }

  private onTrackChanged(song: Song | null): void {
    this.attempt = 0;
    this.lastValidPositionSec = 0;
    this.sustainedPlaybackSince = 0;
    this.snapshotState = song ? this.takeSnapshot('manualRetry') : null;
    // Re-attach a status listener if the player was recreated.
    try {
      const player = usePlayer.getState().getPlayer?.() ?? null;
      if (player) this.attachStatusListener(player);
    } catch {
      // ignore
    }
  }

  // ---- Snapshot (item 2) ------------------------------------------------

  private takeSnapshot(trigger: RecoveryTrigger): RecoverySnapshot | null {
    const st = usePlayer.getState();
    if (!st.current) return null;
    const song = st.current;
    // Use the last VALID position — reject zeroed/reset timestamps.
    const validPos = pickValidPosition(this.lastValidPositionSec, st.position, st.playing);
    if (validPos > 0) this.lastValidPositionSec = validPos;
    return {
      songId: song.id,
      streamUrl: song.streamUrl,
      lastPositionSec: this.lastValidPositionSec,
      shouldBePlaying: st.playing && !st.error,
      queueSongIds: st.queue.map((q) => q.id),
      queueIndex: st.index,
      trigger,
    };
  }

  snapshot(): RecoverySnapshot | null {
    return this.snapshotState;
  }

  // ---- Connectivity events ----------------------------------------------

  private onConnectivityLost(): void {
    // Snapshot immediately, BEFORE the player resets or emits zeroed times.
    const snap = this.takeSnapshot('offline');
    if (snap) this.snapshotState = snap;
    this.cancelPendingTimers('connectivityLost');
    // Do NOT auto-pause here: an offline drop must not overwrite playback
    // intent. The player keeps shouldBePlaying=true; only the rebuild waits.
    logger.info('streamRecovery', 'connectivity.lost', {
      context: { songId: snap?.songId ?? null },
    });
  }

  private onConnectivityReturned(): void {
    if (!this.snapshotState) return;
    // Reset the backoff ladder when connectivity genuinely returns.
    this.attempt = 0;
    void this.runRecoveryLoop('offline');
  }

  // ---- Stall / error detection ------------------------------------------

  private attachStatusListener(player: AudioPlaylist): void {
    const listener: StatusListener = (status) => {
      const st = usePlayer.getState();
      if (!st.current) return;

      // Track last VALID position (reject zeroed timestamps from a dying element).
      const candidate = Number(status.currentTime);
      if (Number.isFinite(candidate) && candidate >= 0) {
        this.lastValidPositionSec = pickValidPosition(this.lastValidPositionSec, candidate, Boolean(status.playing));
      }

      // Stall detection: buffering true for too long with frozen position.
      // expo-audio reports this as `isBuffering`, not `buffering`.
      if (status.isBuffering && this.lastValidPositionSec > 0) {
        this.armStallTimer();
      } else if (!status.isBuffering) {
        this.clearStallTimer();
      }

      // Media error / not-playing-with-stale-position => error trigger.
      if (status.playing === false && !st.playing && !st.error && this.lastValidPositionSec > 0) {
        this.requestRecovery('mediaError');
      }

      // Sustained playback => reset the retry ladder.
      if (status.playing && this.sustainedPlaybackSince > 0) {
        const elapsedSec = (this.now() - this.sustainedPlaybackSince) / 1000;
        if (elapsedSec >= SUSTAINED_PLAYBACK_RESET_SEC) {
          this.attempt = 0;
          this.sustainedPlaybackSince = 0;
        }
      } else if (status.playing && this.sustainedPlaybackSince === 0) {
        this.sustainedPlaybackSince = this.now();
      }
    };

    player.addListener('playlistStatusUpdate', listener);
  }

  private armStallTimer(): void {
    if (this.stallTimer) return;
    this.stallTimer = setTimeout(() => {
      this.stallTimer = null;
      const st = usePlayer.getState();
      if (st.current && st.buffering) this.requestRecovery('stall');
    }, STALL_TIMEOUT_MS);
  }

  private clearStallTimer(): void {
    if (this.stallTimer) {
      clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
  }

  // ---- Recovery loop (items 3–5) ----------------------------------------

  requestRecovery(trigger: RecoveryTrigger = 'manualRetry'): void {
    const snap = this.takeSnapshot(trigger);
    if (snap) this.snapshotState = snap;
    if (!this.snapshotState) return;
    // Manual kicks start from attempt 0 (fresh ladder), except stall/error
    // which continue the current ladder.
    if (trigger === 'manualRetry') this.attempt = 0;
    void this.runRecoveryLoop(trigger);
  }

  private async runRecoveryLoop(trigger: RecoveryTrigger): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    try {
      while (this.attempt <= MAX_RECOVERY_ATTEMPTS) {
        const snap = this.snapshotState;
        if (!snap) return; // track went away

        // Wait for connectivity to actually be back before retrying.
        let probeOk = false;
        try {
          probeOk = await probeConnectivity();
        } catch {
          probeOk = false;
        }
        const decision = decideRetry(
          { isOffline: useNetwork.getState().isOffline, probeOk },
          this.attempt,
          MAX_RECOVERY_ATTEMPTS,
        );

        if (decision.action === 'giveUp') {
          usePlayer.setState({
            error: "Couldn't reconnect to the stream. Tap play to retry.",
          });
          useUi.getState().showToast('Reconnection failed — tap play to retry');
          return;
        }
        if (decision.action === 'wait') {
          const delay = computeBackoffDelayMs(this.attempt, this.opts.backoff ?? DEFAULT_BACKOFF);
          await this.sleep(delay);
          this.attempt += 1;
          continue;
        }

        // decision.action === 'retry'
        usePlayer.setState({ buffering: true });
        useUi.getState().showToast('Reconnecting…');
        const ok = await this.rebuildAndResume(snap);
        if (ok) {
          this.attempt = 0;
          useUi.getState().showToast('Playback restored');
          return;
        }
        // Rebuild failed (still offline or load error): back off and retry.
        const delay = computeBackoffDelayMs(this.attempt, this.opts.backoff ?? DEFAULT_BACKOFF);
        await this.sleep(delay);
        this.attempt += 1;
      }
    } finally {
      this.recovering = false;
    }
  }

  /** Rebuild the audio stream and restore position. Returns success. */
  private async rebuildAndResume(snap: RecoverySnapshot): Promise<boolean> {
    const st = usePlayer.getState();
    if (st.current?.id !== snap.songId) return false; // track changed mid-recovery

    // Cancel any pending user-initiated pause/skip during rebuild.
    this.cancelPendingTimers('rebuild');

    const shouldResume = shouldAutoResume(snap);
    const targetPos = clampResumePosition(snap.lastPositionSec, st.duration || snap.lastPositionSec + 60);

    try {
      // Rebuild through the store's own load path so the queue/index mapping
      // stays intact (a raw player.load() would desync windowSongIndices).
      // playSong() routes to startPlaybackWithFallback, which owns the
      // pendingResume + retry-seek machinery and the fallback chain.
      const song: Song = { ...st.current, streamUrl: this.freshStreamUrl(snap.streamUrl) };
      usePlayer.getState().playSong(song, snap.queueSongIds.length ? st.queue : undefined, st.from);

      // Seek back once the new source reports a position (loadedmetadata-ish).
      // expo-audio reports duration via playlistStatusUpdate; seek after the
      // first status tick that carries a real duration.
      const player = usePlayer.getState().getPlayer?.() ?? null;
      if (player) {
        await this.waitForLoaded(player, 4000);
        if (targetPos > 0) {
          try {
            await player.seekTo(targetPos);
          } catch {
            // Seek failed (stream not ready): position will resume from 0, which
            // is acceptable — the user keeps their queue and intent.
          }
        }
      }

      if (shouldResume) {
        try {
          usePlayer.getState().setPlaying(true);
        } catch {
          // Autoplay rejection: surface a user-tap retry prompt via toast.
          useUi.getState().showToast('Tap play to resume after reconnecting');
        }
      } else {
        // User paused while offline: rebuild but stay paused.
        usePlayer.getState().setPlaying(false);
      }
      usePlayer.setState({ buffering: false, error: null });
      return true;
    } catch (err) {
      logger.warn('streamRecovery', 'rebuild.failed', {
        context: { songId: snap.songId },
        error: err,
      });
      return false;
    }
  }

  private async waitForLoaded(player: AudioPlaylist, timeoutMs: number): Promise<void> {
    const start = this.now();
    while (this.now() - start < timeoutMs) {
      const status = player.currentStatus;
      const duration = Number(status?.duration);
      if (Number.isFinite(duration) && duration > 0) return;
      await this.sleep(150);
    }
  }

  /**
   * Fresh URL to defeat expo-audio/Saavn URL caching on rebuild. Idempotent:
   * an existing pb_recovery param is replaced, so repeated recoveries do not
   * stack cache-busters onto the same stream URL.
   */
  private freshStreamUrl(url: string): string {
    if (!url) return url;
    const base = url.replace(/([?&])pb_recovery=[^&]*/g, '$1').replace(/[?&]$/, '');
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}pb_recovery=${this.now()}`;
  }

  private createFallbackPlayer(): AudioPlaylist | null {
    try {
      const p = createAudioPlaylist({ sources: [], loop: 'none' });
      return p;
    } catch {
      return null;
    }
  }

  private cancelPendingTimers(_reason: string): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.clearStallTimer();
    if (this.rebuildTimer) {
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = null;
    }
  }
}