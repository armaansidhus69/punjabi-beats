import { supabase } from '../api/supabase';
import { useLibrary } from './library';
import {
  buildSyncSignature,
  mergeLibrarySnapshots,
  type LibraryPlaylist,
  type LibrarySnapshot,
} from './librarySyncLogic';
import type { Song } from '../api/saavn';
import { createRequestId, logger } from '../utils/logger';

const PUSH_DEBOUNCE_MS = 2500;

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let applyingRemote = false;
let lastPushedSig = '';

function getLocalSnapshot(): LibrarySnapshot {
  const st = useLibrary.getState();
  return {
    likes: st.likes,
    recent: st.recent,
    playlists: st.playlists,
  };
}

async function upsertSnapshot(userId: string, snapshot: LibrarySnapshot): Promise<void> {
  const sig = buildSyncSignature(snapshot);
  if (sig === lastPushedSig) return;
  const requestId = createRequestId('sync');
  const start = Date.now();
  const { error } = await supabase.from('user_library').upsert(
    {
      user_id: userId,
      likes: snapshot.likes,
      recent: snapshot.recent,
      playlists: snapshot.playlists,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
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
    const { data, error } = await supabase
      .from('user_library')
      .select('likes, recent, playlists')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      logger.error('db', 'library_sync.pull_failed', {
        requestId,
        durationMs: Date.now() - start,
        context: { code: error.code, message: error.message },
      });
      return;
    }

    const local = getLocalSnapshot();
    if (!data) {
      if (local.likes.length > 0 || local.recent.length > 0 || local.playlists.length > 0) {
        await upsertSnapshot(userId, local);
      }
      return;
    }

    const remote: LibrarySnapshot = {
      likes: Array.isArray(data.likes) ? (data.likes as Song[]) : [],
      recent: Array.isArray(data.recent) ? (data.recent as Song[]) : [],
      playlists: Array.isArray(data.playlists) ? (data.playlists as LibraryPlaylist[]) : [],
    };

    const merged = mergeLibrarySnapshots(local, remote);
    const localSig = buildSyncSignature(local);
    const remoteSig = buildSyncSignature(remote);
    const mergedSig = buildSyncSignature(merged);

    if (mergedSig !== localSig) {
      applyingRemote = true;
      try {
        useLibrary.setState({
          likes: merged.likes,
          recent: merged.recent,
          playlists: merged.playlists,
        });
      } finally {
        applyingRemote = false;
      }
    }

    if (mergedSig !== remoteSig) {
      await upsertSnapshot(userId, merged);
    } else {
      lastPushedSig = mergedSig;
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
