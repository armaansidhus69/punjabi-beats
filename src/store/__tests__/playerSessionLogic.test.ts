import test from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../../api/saavn.ts';
import { unshuffleUpcoming } from '../queueOrder.ts';
import {
  MAX_PERSISTED_QUEUE,
  RESUME_TAIL_SECONDS,
  arePersistSnapshotsEqual,
  mergePersistedPlayerState,
  parseNativeResumeSnapshot,
  parsePersistedSession,
  parseSavedPosition,
  pickPersistedSession,
  pickResumePosition,
  resolveResumePosition,
  sanitizeSong,
  serializePersistedSession,
  serializeSavedPosition,
  validatePlayerSession,
  type PersistedPlayerData,
} from '../playerSessionLogic.ts';

function makeSong(id: string, duration = 200): Song {
  return {
    id,
    title: `Song ${id}`,
    artist: 'Artist',
    album: 'Album',
    duration,
    artwork: `https://example.com/${id}.jpg`,
    streamUrl: `https://example.com/${id}.mp3`,
  };
}

function makeDefaults(): PersistedPlayerData {
  return {
    shuffle: false,
    repeat: 'off',
    autoplay: true,
    volume: 1,
    crossfadeSeconds: 4,
    audioQuality: 'auto',
    normalizeVolume: true,
    resumeOnOpen: false,
    current: null,
    queue: [],
    index: -1,
    duration: 0,
    from: 'Home',
    preShuffle: [],
  };
}

function makeQueue(count: number): Song[] {
  return Array.from({ length: count }, (_, i) => makeSong(`s${i}`));
}

test('mergePersistedPlayerState restores valid settings and a 1600-song session', () => {
  const defaults = makeDefaults();
  const queue = makeQueue(1600);
  const current = queue[1234];
  const persisted = {
    shuffle: true,
    repeat: 'all',
    autoplay: false,
    volume: 0.42,
    crossfadeSeconds: 6,
    audioQuality: 'high',
    normalizeVolume: false,
    resumeOnOpen: true,
    current,
    queue,
    index: 1234,
    duration: 187.5,
    from: 'Library',
  };

  const start = performance.now();
  const raw = JSON.stringify({ state: persisted, version: 2 });
  const parsed = JSON.parse(raw) as { state: unknown };
  const merged = mergePersistedPlayerState(parsed.state, defaults);
  const elapsedMs = performance.now() - start;

  assert.equal(merged.resumeOnOpen, true);
  assert.equal(merged.shuffle, true);
  assert.equal(merged.repeat, 'all');
  assert.equal(merged.autoplay, false);
  assert.equal(merged.volume, 0.42);
  assert.equal(merged.crossfadeSeconds, 6);
  assert.equal(merged.audioQuality, 'high');
  assert.equal(merged.normalizeVolume, false);
  assert.equal(merged.queue.length, 1600);
  assert.equal(merged.index, 1234);
  assert.equal(merged.current?.id, 's1234');
  assert.equal(merged.duration, 187.5);
  assert.equal(merged.from, 'Library');
  // Generous bound: catches accidental quadratic work on large queues.
  assert.ok(elapsedMs < 2000, `1600-song restore took ${elapsedMs.toFixed(1)}ms`);
});

test('mergePersistedPlayerState falls back to empty session for corrupt or outdated data', () => {
  const defaults = makeDefaults();

  for (const persisted of [null, undefined, 'garbage', 42, [], {}]) {
    const merged = mergePersistedPlayerState(persisted, defaults);
    assert.equal(merged.current, null);
    assert.deepEqual(merged.queue, []);
    assert.equal(merged.index, -1);
    assert.equal(merged.duration, 0);
    assert.equal(merged.from, 'Home');
    assert.equal(merged.resumeOnOpen, false);
  }

  // Old pb-player payload: valid settings only, no session fields.
  const oldSettings = {
    shuffle: true,
    repeat: 'one',
    autoplay: false,
    volume: 0.7,
    crossfadeSeconds: 2,
    audioQuality: 'low',
    normalizeVolume: false,
  };
  const migrated = mergePersistedPlayerState(oldSettings, defaults);
  assert.equal(migrated.shuffle, true);
  assert.equal(migrated.repeat, 'one');
  assert.equal(migrated.volume, 0.7);
  assert.equal(migrated.audioQuality, 'low');
  assert.equal(migrated.resumeOnOpen, false);
  assert.equal(migrated.current, null);
  assert.deepEqual(migrated.queue, []);
  assert.equal(migrated.index, -1);

  // Valid settings with a corrupt session should keep settings but empty the player.
  const corruptSession = {
    ...oldSettings,
    resumeOnOpen: true,
    playing: true,
    position: 90,
    current: makeSong('missing'),
    queue: [makeSong('a'), makeSong('b')],
    index: 0,
  };
  const mergedCorrupt = mergePersistedPlayerState(corruptSession, defaults);
  assert.equal(mergedCorrupt.volume, 0.7);
  assert.equal(mergedCorrupt.resumeOnOpen, true);
  assert.equal(mergedCorrupt.current, null);
  assert.deepEqual(mergedCorrupt.queue, []);
  assert.equal(mergedCorrupt.index, -1);
  assert.equal((mergedCorrupt as unknown as Record<string, unknown>).playing, undefined);
});

test('mergePersistedPlayerState sanitizes invalid fields and non-finite settings', () => {
  const defaults = makeDefaults();
  const merged = mergePersistedPlayerState(
    {
      shuffle: 'yes',
      repeat: 'shuffle',
      autoplay: null,
      volume: 9,
      crossfadeSeconds: -4,
      audioQuality: 'ultra',
      normalizeVolume: 'no',
      resumeOnOpen: 1,
    },
    defaults,
  );
  assert.equal(merged.shuffle, defaults.shuffle);
  assert.equal(merged.repeat, 'off');
  assert.equal(merged.autoplay, defaults.autoplay);
  assert.equal(merged.volume, 1);
  assert.equal(merged.crossfadeSeconds, 0);
  assert.equal(merged.audioQuality, 'auto');
  assert.equal(merged.normalizeVolume, defaults.normalizeVolume);
  assert.equal(merged.resumeOnOpen, false);
});

test('validatePlayerSession filters corrupt songs and remaps a stale index by song id', () => {
  const a = makeSong('a');
  const b = makeSong('b');
  const c = makeSong('c');
  const session = validatePlayerSession({
    current: c,
    queue: [a, null, { id: '' }, { id: 'broken' }, b, { ...c, duration: -5 }],
    index: 5,
    duration: -10,
    from: '',
  });

  assert.ok(session);
  assert.deepEqual(session.queue.map((s) => s.id), ['a', 'b', 'c']);
  assert.equal(session.current.id, 'c');
  assert.equal(session.index, 2);
  assert.equal(session.duration, 0);
  assert.equal(session.from, 'Home');
});

test('validatePlayerSession uses a matching persisted index and rejects missing current', () => {
  const a = makeSong('a');
  const b = makeSong('b');
  const session = validatePlayerSession({ current: b, queue: [a, b], index: 1, duration: 210, from: 'Search' });
  assert.ok(session);
  assert.equal(session.index, 1);
  assert.equal(session.current.id, 'b');
  assert.equal(session.duration, 210);
  assert.equal(session.from, 'Search');

  assert.equal(validatePlayerSession({ current: makeSong('x'), queue: [a, b], index: 0 }), null);
  assert.equal(validatePlayerSession({ current: a, queue: [], index: 0 }), null);
  // A non-numeric index is recovered by locating the current song id in the queue.
  const remapped = validatePlayerSession({ current: a, queue: [a], index: '0' });
  assert.ok(remapped);
  assert.equal(remapped.index, 0);
});

test('sanitizeSong drops invalid entries and normalizes optional fields', () => {
  assert.equal(sanitizeSong(null), null);
  assert.equal(sanitizeSong({ id: '   ', title: 'x' }), null);
  assert.equal(sanitizeSong({ id: 'x', title: '' }), null);
  assert.deepEqual(sanitizeSong({ id: 'x', title: 'T', duration: 'long', streamUrl: 5 }), {
    id: 'x',
    title: 'T',
    artist: '',
    album: '',
    duration: 0,
    artwork: '',
    streamUrl: '',
  });
});

test('resolveResumePosition applies the last-5-seconds rule and needs a known duration', () => {
  assert.equal(RESUME_TAIL_SECONDS, 5);
  assert.equal(resolveResumePosition(120, 200), 120);
  assert.equal(resolveResumePosition(194.99, 200), 194.99);
  assert.equal(resolveResumePosition(195, 200), 0);
  assert.equal(resolveResumePosition(196, 200), 0);
  assert.equal(resolveResumePosition(250, 200), 0);
  assert.equal(resolveResumePosition(0, 200), 0);
  assert.equal(resolveResumePosition(-5, 200), 0);
  assert.equal(resolveResumePosition(Number.NaN, 200), 0);
  assert.equal(resolveResumePosition(120, 0), 0);
  assert.equal(resolveResumePosition(2, 4), 0);
});

test('position key serialization round-trips and rejects corrupt values', () => {
  const raw = serializeSavedPosition('song-1', 123.4567, 1700000000000);
  assert.deepEqual(parseSavedPosition(raw), {
    songId: 'song-1',
    position: 123.457,
    savedAt: 1700000000000,
  });
  assert.deepEqual(parseSavedPosition(serializeSavedPosition('song-1', -3, 1700000000000)), {
    songId: 'song-1',
    position: 0,
    savedAt: 1700000000000,
  });
  // Default timestamp is a plausible positive epoch ms.
  const auto = parseSavedPosition(serializeSavedPosition('song-1', 10));
  assert.ok(auto && auto.savedAt !== undefined && auto.savedAt > 1600000000000);
  // Legacy positions without savedAt still parse.
  assert.deepEqual(parseSavedPosition(JSON.stringify({ songId: 'legacy', position: 42 })), {
    songId: 'legacy',
    position: 42,
  });
  assert.deepEqual(parseSavedPosition(JSON.stringify({ songId: 'legacy', position: 42, savedAt: -1 })), {
    songId: 'legacy',
    position: 42,
  });
  assert.equal(parseSavedPosition(null), null);
  assert.equal(parseSavedPosition(''), null);
  assert.equal(parseSavedPosition('{oops'), null);
  assert.equal(parseSavedPosition('[]'), null);
  assert.equal(parseSavedPosition(JSON.stringify({ songId: '', position: 5 })), null);
  assert.equal(parseSavedPosition(JSON.stringify({ songId: 'a', position: '5' })), null);
  assert.equal(parseSavedPosition(JSON.stringify({ songId: 'a', position: -1 })), null);
});

test('native swipe-away snapshot parsing and resume position selection', () => {
  const nativeRaw = JSON.stringify({
    v: 1,
    songId: 'song-1',
    position: 87.25,
    savedAt: 2000,
    reason: 'taskRemoved',
  });
  assert.deepEqual(parseNativeResumeSnapshot(nativeRaw), {
    songId: 'song-1',
    position: 87.25,
    savedAt: 2000,
    reason: 'taskRemoved',
  });
  assert.equal(
    parseNativeResumeSnapshot(nativeRaw.replace('taskRemoved', 'destroy'))?.reason,
    'destroy',
  );
  assert.equal(parseNativeResumeSnapshot(null), null);
  assert.equal(parseNativeResumeSnapshot('{oops'), null);
  assert.equal(
    parseNativeResumeSnapshot(JSON.stringify({ v: 2, songId: 'a', position: 1, savedAt: 2, reason: 'destroy' })),
    null,
  );
  assert.equal(
    parseNativeResumeSnapshot(JSON.stringify({ v: 1, songId: '', position: 1, savedAt: 2, reason: 'destroy' })),
    null,
  );
  assert.equal(
    parseNativeResumeSnapshot(JSON.stringify({ v: 1, songId: 'a', position: -1, savedAt: 2, reason: 'destroy' })),
    null,
  );
  assert.equal(
    parseNativeResumeSnapshot(JSON.stringify({ v: 1, songId: 'a', position: 1, savedAt: 0, reason: 'destroy' })),
    null,
  );
  assert.equal(
    parseNativeResumeSnapshot(JSON.stringify({ v: 1, songId: 'a', position: '1', savedAt: 2, reason: 'destroy' })),
    null,
  );
  // Missing/unknown reason is rejected (snapshot format is owned end-to-end).
  assert.equal(
    parseNativeResumeSnapshot(JSON.stringify({ v: 1, songId: 'a', position: 1, savedAt: 2 })),
    null,
  );
  assert.equal(
    parseNativeResumeSnapshot(
      JSON.stringify({ v: 1, songId: 'a', position: 1, savedAt: 2, reason: 'other' }),
    ),
    null,
  );

  const saved = { songId: 'song-1', position: 80, savedAt: 1000 };
  const destroySnapshot = {
    songId: 'song-1',
    position: 87,
    savedAt: 2000,
    reason: 'destroy' as const,
  };
  // Newer native destroy snapshot wins for the same song.
  assert.equal(pickResumePosition(saved, destroySnapshot, 'song-1'), 87);
  // A later JS save (e.g. pause after an early service onDestroy) wins.
  assert.equal(
    pickResumePosition({ songId: 'song-1', position: 95, savedAt: 3000 }, destroySnapshot, 'song-1'),
    95,
  );
  // Legacy JS positions without a timestamp lose to a matching native snapshot.
  assert.equal(pickResumePosition({ songId: 'song-1', position: 80 }, destroySnapshot, 'song-1'), 87);
  // A swipe-away (taskRemoved) snapshot always wins when it matches the song,
  // even if a JS flush raced in with a newer timestamp and staler position.
  const taskSnapshot = { ...destroySnapshot, reason: 'taskRemoved' as const };
  assert.equal(
    pickResumePosition({ songId: 'song-1', position: 70, savedAt: 9000 }, taskSnapshot, 'song-1'),
    87,
  );
  // Mismatched song ids are ignored.
  assert.equal(pickResumePosition(saved, destroySnapshot, 'song-2'), 0);
  assert.equal(pickResumePosition(saved, { ...destroySnapshot, songId: 'song-2' }, 'song-1'), 80);
  assert.equal(pickResumePosition(null, destroySnapshot, 'song-1'), 87);
  assert.equal(pickResumePosition(saved, null, 'song-1'), 80);
  assert.equal(pickResumePosition(null, null, 'song-1'), 0);
});

test('pickPersistedSession keeps a 1600-song queue intact and bounds larger queues around the current song', () => {
  const full = makeQueue(1600);
  const kept = pickPersistedSession(makeSession(full, 1234));
  assert.equal(kept.queue.length, 1600);
  assert.equal(kept.index, 1234);
  assert.equal(kept.queue[kept.index].id, 's1234');

  const huge = makeQueue(3000);
  const bounded = pickPersistedSession(makeSession(huge, 2500));
  assert.equal(MAX_PERSISTED_QUEUE, 2000);
  assert.equal(bounded.queue.length, 2000);
  assert.equal(bounded.queue[bounded.index].id, 's2500');
  assert.equal(bounded.current?.id, 's2500');
  assert.equal(bounded.queue[0].id, 's1000');

  // Near the start and end of the queue the window is clamped, never oversized.
  const atStart = pickPersistedSession(makeSession(huge, 5));
  assert.equal(atStart.queue.length, 2000);
  assert.equal(atStart.queue[atStart.index].id, 's5');
  const atEnd = pickPersistedSession(makeSession(huge, 2999));
  assert.equal(atEnd.queue.length, 2000);
  assert.equal(atEnd.queue[atEnd.index].id, 's2999');

  // With shuffle on, preShuffle is windowed to the ids that remain persisted.
  const boundedWithShuffle = pickPersistedSession(
    makeSession(huge, 2500, [...huge].reverse()),
  );
  assert.equal(boundedWithShuffle.preShuffle.length, MAX_PERSISTED_QUEUE);
  const windowIds = new Set(boundedWithShuffle.queue.map((s) => s.id));
  assert.ok(boundedWithShuffle.preShuffle.every((s) => windowIds.has(s.id)));
  assert.equal(boundedWithShuffle.preShuffle[0].id, 's2999');
  assert.equal(boundedWithShuffle.preShuffle[boundedWithShuffle.preShuffle.length - 1].id, 's1000');
});

function makeSession(queue: Song[], index: number, preShuffle: Song[] = []) {
  return {
    current: queue[index],
    queue,
    index,
    duration: queue[index].duration,
    from: 'Home',
    preShuffle,
  };
}

test('session serialization round-trips, caps large queues, and rejects corrupt payloads', () => {
  const queue = makeQueue(1600);
  const raw = serializePersistedSession(makeSession(queue, 900));
  const parsed = parsePersistedSession(raw);
  assert.ok(parsed);
  assert.equal(parsed.queue.length, 1600);
  assert.equal(parsed.index, 900);
  assert.equal(parsed.current.id, 's900');
  assert.equal(parsed.duration, 200);

  const huge = makeQueue(2600);
  const boundedRaw = serializePersistedSession(makeSession(huge, 2000));
  const bounded = parsePersistedSession(boundedRaw);
  assert.ok(bounded);
  assert.equal(bounded.queue.length, MAX_PERSISTED_QUEUE);
  assert.equal(bounded.current.id, 's2000');
  assert.equal(bounded.current.streamUrl, 'https://example.com/s2000.mp3');

  assert.equal(parsePersistedSession(null), null);
  assert.equal(parsePersistedSession(''), null);
  assert.equal(parsePersistedSession('{broken'), null);
  assert.equal(parsePersistedSession('null'), null);
  assert.equal(parsePersistedSession(JSON.stringify({ current: null, queue: [], index: -1 })), null);
  assert.equal(parsePersistedSession(JSON.stringify({ current: makeSong('x'), queue: makeQueue(3), index: 0 })), null);
});

test('serializePersistedSession reuses cached queue JSON across track changes and invalidates on new arrays', () => {
  const queue = makeQueue(1600);
  const base = makeSession(queue, 10, queue);
  const first = serializePersistedSession(base);
  const parsedFirst = parsePersistedSession(first);
  assert.ok(parsedFirst);
  assert.equal(parsedFirst.queue.length, 1600);
  assert.equal(parsedFirst.preShuffle.length, 1600);
  assert.equal(parsedFirst.current.id, 's10');

  // Same queue/preShuffle refs, new current/index: output must still be valid JSON.
  const next = serializePersistedSession({ ...base, current: queue[11], index: 11 });
  const parsedNext = parsePersistedSession(next);
  assert.ok(parsedNext);
  assert.equal(parsedNext.index, 11);
  assert.equal(parsedNext.current.id, 's11');
  assert.deepEqual(parsedNext.preShuffle.map((s) => s.id), queue.map((s) => s.id));

  // A replaced queue array (e.g. resolved stream URL update) must not use stale JSON.
  const updatedQueue = queue.map((s, i) =>
    i === 11 ? { ...s, streamUrl: 'https://fresh.example/s11.mp3' } : s,
  );
  const updated = parsePersistedSession(
    serializePersistedSession({ ...base, queue: updatedQueue, current: updatedQueue[11], index: 11 }),
  );
  assert.ok(updated);
  assert.equal(updated.current.streamUrl, 'https://fresh.example/s11.mp3');
  assert.equal(updated.queue[11].streamUrl, 'https://fresh.example/s11.mp3');

  // Note: preShuffle still holds the old queue reference, so it keeps its own cached JSON.
  const legacyNoPre = serializePersistedSession({
    current: queue[0],
    queue,
    index: 0,
    duration: 200,
    from: 'Home',
  } as unknown as Parameters<typeof serializePersistedSession>[0]);
  const parsedLegacy = parsePersistedSession(legacyNoPre);
  assert.ok(parsedLegacy);
  assert.deepEqual(parsedLegacy.preShuffle, []);
});

test('restored session keeps preShuffle so shuffle can be turned off after reopen', () => {
  const orig = makeQueue(8);
  const byId = new Map(orig.map((s) => [s.id, s]));
  const shuffled = ['s0', 's5', 's2', 's7', 's1', 's3', 's6', 's4'].map((id) => byId.get(id)!);
  const raw = serializePersistedSession(makeSession(shuffled, 1, orig));
  const restored = parsePersistedSession(raw);
  assert.ok(restored);
  assert.deepEqual(restored.queue.map((s) => s.id), ['s0', 's5', 's2', 's7', 's1', 's3', 's6', 's4']);
  assert.deepEqual(restored.preShuffle.map((s) => s.id), orig.map((s) => s.id));

  const unshuffled = unshuffleUpcoming(restored.queue, restored.index, restored.preShuffle);
  assert.deepEqual(unshuffled.map((s) => s.id), ['s0', 's5', 's6', 's7', 's1', 's2', 's3', 's4']);

  // preShuffle entries that are corrupt, duplicated or not in the queue are dropped.
  const sanitized = validatePlayerSession({
    current: shuffled[1],
    queue: shuffled,
    index: 1,
    preShuffle: [orig[0], orig[0], null, { id: '', title: '' }, makeSong('ghost'), orig[2]],
  });
  assert.ok(sanitized);
  assert.deepEqual(sanitized.preShuffle.map((s) => s.id), ['s0', 's2']);

  // Older sessions with no preShuffle still restore with an empty array.
  const legacy = validatePlayerSession({ current: shuffled[1], queue: shuffled, index: 1 });
  assert.ok(legacy);
  assert.deepEqual(legacy.preShuffle, []);
});

test('mergePersistedPlayerState restores settings from a settings-only pb-player v3 payload with an empty session', () => {
  const defaults = makeDefaults();
  const merged = mergePersistedPlayerState(
    {
      shuffle: true,
      repeat: 'one',
      autoplay: false,
      volume: 0.35,
      crossfadeSeconds: 8,
      audioQuality: 'high',
      normalizeVolume: false,
      resumeOnOpen: true,
    },
    defaults,
  );
  assert.equal(merged.shuffle, true);
  assert.equal(merged.repeat, 'one');
  assert.equal(merged.autoplay, false);
  assert.equal(merged.volume, 0.35);
  assert.equal(merged.crossfadeSeconds, 8);
  assert.equal(merged.audioQuality, 'high');
  assert.equal(merged.normalizeVolume, false);
  assert.equal(merged.resumeOnOpen, true);
  assert.equal(merged.current, null);
  assert.deepEqual(merged.queue, []);
  assert.equal(merged.index, -1);
});

test('arePersistSnapshotsEqual skips status ticks that do not touch persisted fields', () => {
  const queue = makeQueue(1600);
  const current = queue[50];
  const before: PersistedPlayerData = {
    ...makeDefaults(),
    resumeOnOpen: true,
    current,
    queue,
    index: 50,
    duration: 200,
    from: 'Home',
  };
  const tickSnapshot: PersistedPlayerData = {
    ...before,
  };
  assert.equal(arePersistSnapshotsEqual(before as unknown as Record<string, unknown>, tickSnapshot as unknown as Record<string, unknown>), true);

  assert.equal(
    arePersistSnapshotsEqual(
      before as unknown as Record<string, unknown>,
      { ...before, index: 51 } as unknown as Record<string, unknown>,
    ),
    false,
  );
  assert.equal(
    arePersistSnapshotsEqual(
      before as unknown as Record<string, unknown>,
      { ...before, volume: 0.5 } as unknown as Record<string, unknown>,
    ),
    false,
  );
  assert.equal(arePersistSnapshotsEqual(null, null), true);
  assert.equal(arePersistSnapshotsEqual(null, {}), false);
});
