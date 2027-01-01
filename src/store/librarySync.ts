import { supabase } from '../api/supabase';
import { useLibrary } from './library';
import { useListeningHistory, type PlayEvent } from './listeningHistory';
import {
  buildSyncSignature,
  mergeLibrarySnapshots,
  type LibraryPlaylist,
  type LibrarySnapshot,
} from './librarySyncLogic';
import type { Song } from '../api/saavn';
import { createRequestId, logger } from '../utils/logger';

const PUSH_DEBOUNCE_MS = 2500;
const MAX_SYNC_HISTORY = 2000;

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let applyingRemote = false;
let lastPushedSig = '';
let historyColumnAvailable = true;

function mergePlayEvents(local: PlayEvent[], remote: PlayEvent[]): PlayEvent[] {
  const byId = new Map<string, PlayEvent>();
  for (const e of [...remote, ...local]) {
    if (!e?.id) continue;
    const prev = byId.get(e.id);
    if (!prev || (e.playedSec ?? 0) > (prev.playedSec ?? 0)) {
      byId.set(e.id, e);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))
    .slice(0, MAX_SYNC_HISTORY);
}

function buildFullSignature(snapshot: LibrarySnapshot, events: PlayEvent[]): string {
  const evSig = events.length > 0 ? `${events.length}:${events[0]?.id ?? ''}:${events[0]?.playedSec ?? 0}` : '0';
  return `${buildSyncSignature(snapshot)}|ev:${evSig}`;
}

function getLocalSnapshot(): LibrarySnapshot {
  const st = useLibrary.getState();
  return {
    likes: st.likes,
    recent: st.recent,
    playlists: st.playlists,
  };
}

async function upsertSnapshot(userId: string, snapshot: LibrarySnapshot): Promise<void> {
  const events = useListeningHistory.getState().events;
  const sig = buildFullSignature(snapshot, historyColumnAvailable ? events : []);
  if (sig === lastPushedSig) return;
  const requestId = createRequestId('sync');
  const start = Date.now();
  const payload: Record<string, unknown> = {
    user_id: userId,
    likes: snapshot.likes,
    recent: snapshot.recent,
    playlists: snapshot.playlists,
    updated_at: new Date().toISOString(),
  };
  if (historyColumnAvailable) {
    payload.listening_history = events.slice(0, MAX_SYNC_HISTORY);
  }
  let { error } = await supabase.from('user_library').upsert(payload, { onConflict: 'user_id' });
  if (error && historyColumnAvailable && (error.code === '42703' || /listening_history/i.test(error.message))) {
    historyColumnAvailable = false;
    delete payload.listening_history;
    ({ error } = await supabase.from('user_library').upsert(payload, { onConflict: 'user_id' }));
  }
  if (!error) {
    lastPushedSig = sig;
    logger.info('db', 'library_sync.upsert_ok', {
      requestId,
      durationMs: Date.now() - start,
    });
  } else {
    logger.error('db', 'library_sync.upsert_failed', {
      requestId,
      durationMs: Date.now() - start,
      context: { code: error.code, message: error.message },
    });
  }
}

export async function pullAndMergeLibrary(userId: string): Promise<void> {
  if (!userId) return;
  const requestId = createRequestId('sync');
  const start = Date.now();
  try {
    let data: Record<string, unknown> | null = null;
    let error: { code?: string; message: string } | null = null;
    const selectCols = historyColumnAvailable
      ? 'likes, recent, playlists, listening_history'
      : 'likes, recent, playlists';
    const res = await supabase
      .from('user_library')
      .select(selectCols)
      .eq('user_id', userId)
      .maybeSingle();
    data = (res.data as Record<string, unknown> | null) ?? null;
    error = res.error;

    if (error && historyColumnAvailable && (error.code === '42703' || /listening_history/i.test(error.message))) {
      historyColumnAvailable = false;
      const fallback = await supabase
        .from('user_library')
        .select('likes, recent, playlists')
        .eq('user_id', userId)
        .maybeSingle();
      data = (fallback.data as Record<string, unknown> | null) ?? null;
      error = fallback.error;
    }

    if (error) {
      logger.error('db', 'library_sync.pull_failed', {
        requestId,
        durationMs: Date.now() - start,
        context: { code: error.code, message: error.message },
      });
      return;
    }

    const local = getLocalSnapshot();
    const localEvents = useListeningHistory.getState().events;
    if (!data) {
      if (local.likes.length > 0 || local.recent.length > 0 || local.playlists.length > 0 || localEvents.length > 0) {
        await upsertSnapshot(userId, local);
      }
      return;
    }

    const remote: LibrarySnapshot = {
      likes: Array.isArray(data.likes) ? (data.likes as Song[]) : [],
      recent: Array.isArray(data.recent) ? (data.recent as Song[]) : [],
      playlists: Array.isArray(data.playlists) ? (data.playlists as LibraryPlaylist[]) : [],
    };
    const remoteEvents = Array.isArray(data.listening_history) ? (data.listening_history as PlayEvent[]) : [];
    const mergedEvents = historyColumnAvailable ? mergePlayEvents(localEvents, remoteEvents) : localEvents;

    const merged = mergeLibrarySnapshots(local, remote);
    const localSig = buildSyncSignature(local);
    const remoteSig = buildSyncSignature(remote);
    const mergedSig = buildSyncSignature(merged);

    if (mergedSig !== localSig || (historyColumnAvailable && mergedEvents.length !== localEvents.length)) {
      applyingRemote = true;
      try {
        if (mergedSig !== localSig) {
          useLibrary.setState({
            likes: merged.likes,
            recent: merged.recent,
            playlists: merged.playlists,
          });
        }
        if (historyColumnAvailable && mergedEvents.length !== localEvents.length) {
          useListeningHistory.setState({ events: mergedEvents });
        }
      } finally {
        applyingRemote = false;
      }
    }

    const fullMergedSig = buildFullSignature(merged, historyColumnAvailable ? mergedEvents : []);
    if (mergedSig !== remoteSig || (historyColumnAvailable && mergedEvents.length !== remoteEvents.length)) {
      await upsertSnapshot(userId, merged);
    } else {
      lastPushedSig = fullMergedSig;
    }
  } catch (err) {
    // offline or transient Supabase error; keep local state intact
    logger.warn('db', 'library_sync.exception', {
      requestId,
      durationMs: Date.now() - start,
      error: err,
    });
  }
}

export function scheduleLibraryPush(userId: string): void {
  if (!userId || applyingRemote) return;
  if (pushTimer) {
    clearTimeout(pushTimer);
  }
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void upsertSnapshot(userId, getLocalSnapshot()).catch(() => {});
  }, PUSH_DEBOUNCE_MS);
}

export function clearLibrarySyncTimer(): void {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  lastPushedSig = '';
}
