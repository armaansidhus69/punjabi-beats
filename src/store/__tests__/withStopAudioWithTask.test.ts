import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const plugin = require('../../../plugins/withStopAudioWithTask.js');
const {
  findBlockEnd,
  removeFunction,
  assertAudioBuiltFromSource,
  isAudioBuiltFromSource,
  patchAudioControlsService,
  patchAudioRecords,
  PATCH_MARKER,
  NATIVE_RESUME_FIELD,
} = plugin._internal;

const AUDIO_REL = path.join(
  'node_modules',
  'expo-audio',
  'android',
  'src',
  'main',
  'java',
  'expo',
  'modules',
  'audio',
);
const SERVICE_REL = path.join(AUDIO_REL, 'service', 'AudioControlsService.kt');
const RECORDS_REL = path.join(AUDIO_REL, 'AudioRecords.kt');

const PRISTINE_SERVICE = `package expo.modules.audio.service

class AudioControlsService : MediaSessionService() {
  override fun onCreate() {
    super.onCreate()
  }

  override fun onDestroy() {
    mediaSession.release()
    super.onDestroy()
  }
}
`;

const PRISTINE_RECORDS = `package expo.modules.audio

@OptimizedRecord
class Metadata(
  @Field val title: String?,
  @Field val artist: String?,
  @Field val albumTitle: String?,
  @Field val artworkUrl: URL?
) : Record

@OptimizedRecord
class AudioLockScreenOptions(
  @Field val showSeekForward: Boolean,
  @Field val showSeekBackward: Boolean
) : Record
`;

function makeFixture(
  contents: string | null = PRISTINE_SERVICE,
  recordsContents: string | null = PRISTINE_RECORDS,
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-stop-audio-'));
  const target = path.join(root, SERVICE_REL);
  if (contents !== null) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents, 'utf8');
  }
  const recordsTarget = path.join(root, RECORDS_REL);
  if (recordsContents !== null) {
    fs.mkdirSync(path.dirname(recordsTarget), { recursive: true });
    fs.writeFileSync(recordsTarget, recordsContents, 'utf8');
  }
  return { root, target, recordsTarget };
}

test('findBlockEnd ignores braces in strings, raw strings, char literals and comments', () => {
  const src =
    'fun f() { val a = "}" + \'{\' + """ } } """ // }\n /* } */ if (x) { y() } } tail';
  const open = src.indexOf('{');
  const end = findBlockEnd(src, open);
  assert.equal(src.slice(end, end + 4), '} ta');
});

test('removeFunction removes an old onTaskRemoved override without touching onDestroy', () => {
  const src = `class S {
  override fun onTaskRemoved(rootIntent: Intent?) {
    try { foo("}") } catch (_: Exception) {}
    if (x) {
      bar()
    }
  }

  override fun onDestroy() {
    super.onDestroy()
  }
}
`;
  const out = removeFunction(src, 'override fun onTaskRemoved');
  assert.ok(!out.includes('onTaskRemoved'));
  assert.ok(out.includes('override fun onDestroy()'));
  assert.ok(out.includes('super.onDestroy()'));
});

test('patchAudioControlsService adds swipe-away stop, hides notification before clearing, and preserves onDestroy cleanup', () => {
  const { root, target } = makeFixture();
  patchAudioControlsService(root);

  let patched = fs.readFileSync(target, 'utf8');
  assert.ok(patched.includes(PATCH_MARKER));
  assert.ok(patched.includes('override fun onTaskRemoved(rootIntent: Intent?)'));
  const taskStart = patched.indexOf('override fun onTaskRemoved(');
  const hideIdx = patched.indexOf('hideNotification()', taskStart);
  const clearIdx = patched.indexOf('clearSessionInternal()', taskStart);
  const stopForegroundIdx = patched.indexOf('stopForeground(STOP_FOREGROUND_REMOVE)', clearIdx);
  const stopSelfIdx = patched.indexOf('stopSelf()', clearIdx);
  const superTaskIdx = patched.indexOf('super.onTaskRemoved(rootIntent)', clearIdx);
  assert.ok(hideIdx > taskStart && hideIdx < clearIdx, 'hideNotification before clearSessionInternal');
  assert.ok(stopForegroundIdx > clearIdx && stopForegroundIdx < stopSelfIdx);
  assert.ok(stopSelfIdx > clearIdx && stopSelfIdx < superTaskIdx);
  assert.ok(
    patched.indexOf('currentPlayable?.player?.stop()', patched.indexOf('override fun onDestroy()')) <
      patched.indexOf('super.onDestroy()'),
  );
  assert.ok(patched.includes('mediaSession.release()'), 'existing onDestroy cleanup is preserved');

  // Native position snapshot is saved before stopping playback, both on
  // swipe-away and when the service is destroyed.
  const saveTaskIdx = patched.indexOf('saveNativeResumeSnapshot("taskRemoved")', taskStart);
  const stopTaskIdx = patched.indexOf('currentPlayable?.player?.stop()', taskStart);
  const destroyStart = patched.indexOf('override fun onDestroy()');
  const saveDestroyIdx = patched.indexOf('saveNativeResumeSnapshot("destroy")', destroyStart);
  const stopDestroyIdx = patched.indexOf('currentPlayable?.player?.stop()', destroyStart);
  assert.ok(saveTaskIdx > taskStart && saveTaskIdx < stopTaskIdx);
  assert.ok(saveDestroyIdx > destroyStart && saveDestroyIdx < stopDestroyIdx);
  assert.ok(patched.includes('private fun saveNativeResumeSnapshot(reason: String)'));
  assert.ok(patched.includes('pb-native-resume.json'));
  assert.ok(patched.includes('.put("songId", songId)'));
  assert.ok(patched.includes('.put("reason", reason)'));
  assert.equal(patched.split('private fun saveNativeResumeSnapshot(').length - 1, 1);

  // Idempotent: patching again leaves the file unchanged.
  const before = patched;
  patchAudioControlsService(root);
  patched = fs.readFileSync(target, 'utf8');
  assert.equal(patched, before);
});

test('patchAudioControlsService upgrades an older v2 patch without duplicating onTaskRemoved or onDestroy prologues', () => {
  const v2 = `package expo.modules.audio.service

class AudioControlsService : MediaSessionService() {
  override fun onDestroy() {
    // // PB_STOP_AUDIO_WITH_TASK_V2: stop playback and clear UI when the service is destroyed
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    super.onDestroy()
    mediaSession.release()
  }

  // PB_STOP_AUDIO_WITH_TASK_V2
  override fun onTaskRemoved(rootIntent: Intent?) {
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    try { clearSessionInternal() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }
}
`;
  const { root, target } = makeFixture(v2);
  patchAudioControlsService(root);
  const patched = fs.readFileSync(target, 'utf8');
  assert.ok(!patched.includes('PB_STOP_AUDIO_WITH_TASK_V2'));
  assert.ok(patched.includes(PATCH_MARKER));
  assert.equal(patched.split('override fun onTaskRemoved(').length - 1, 1);
  assert.equal(patched.split('private fun saveNativeResumeSnapshot(').length - 1, 1);
  assert.equal(patched.split('super.onDestroy()').length - 1, 1);
  // Only the new onDestroy prologue remains (one stop, one save before super).
  const destroyIdx = patched.indexOf('override fun onDestroy()');
  const superIdx = patched.indexOf('super.onDestroy()', destroyIdx);
  const beforeSuper = patched.slice(destroyIdx, superIdx);
  assert.equal(beforeSuper.split('currentPlayable?.player?.stop()').length - 1, 1);
  assert.equal(beforeSuper.split('saveNativeResumeSnapshot("destroy")').length - 1, 1);
  assert.ok(patched.includes('mediaSession.release()'));
});

test('patchAudioControlsService upgrades an earlier no-argument v3 snapshot patch cleanly', () => {
  // Simulates the first V3 patch written before snapshots recorded a reason.
  const v3 = `package expo.modules.audio.service

class AudioControlsService : MediaSessionService() {
  override fun onDestroy() {
    // PB_STOP_AUDIO_WITH_TASK_V3: save position, stop playback, and clear UI when the service is destroyed
    try { saveNativeResumeSnapshot() } catch (_: Exception) {}
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    super.onDestroy()
    mediaSession.release()
  }

  // PB_STOP_AUDIO_WITH_TASK_V3
  private fun saveNativeResumeSnapshot() {
    try {
      val playable = currentPlayable ?: return
    } catch (_: Exception) {
    }
  }

  // PB_STOP_AUDIO_WITH_TASK_V3
  override fun onTaskRemoved(rootIntent: Intent?) {
    try { saveNativeResumeSnapshot() } catch (_: Exception) {}
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    try { clearSessionInternal() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }
}
`;
  const { root, target } = makeFixture(v3);
  patchAudioControlsService(root);
  const patched = fs.readFileSync(target, 'utf8');
  assert.equal(patched.split('private fun saveNativeResumeSnapshot(').length - 1, 1);
  assert.ok(patched.includes('private fun saveNativeResumeSnapshot(reason: String)'));
  assert.ok(!patched.includes('PB_STOP_AUDIO_WITH_TASK_V3'));
  assert.ok(!/saveNativeResumeSnapshot\(\)/.test(patched));
  assert.equal(patched.split('override fun onTaskRemoved(').length - 1, 1);
  const destroyIdx = patched.indexOf('override fun onDestroy()');
  const superIdx = patched.indexOf('super.onDestroy()', destroyIdx);
  assert.equal(
    patched.slice(destroyIdx, superIdx).split('saveNativeResumeSnapshot(').length - 1,
    1,
  );
  assert.ok(patched.includes('saveNativeResumeSnapshot("taskRemoved")'));
  assert.ok(patched.includes('mediaSession.release()'));
});

test('patchAudioRecords adds an optional songId field to Metadata and is idempotent', () => {
  const { root, recordsTarget } = makeFixture();
  patchAudioRecords(root);
  const patched = fs.readFileSync(recordsTarget, 'utf8');
  assert.ok(patched.includes(NATIVE_RESUME_FIELD));
  const metadataBlock = patched.slice(patched.indexOf('class Metadata('), patched.indexOf(') : Record'));
  assert.ok(metadataBlock.includes('@Field val artworkUrl: URL?,'));
  assert.ok(metadataBlock.includes('@Field val songId: String? = null'));
  assert.ok(!metadataBlock.includes('val title: String??'));
  // Other records are untouched.
  assert.ok(patched.includes('@Field val showSeekForward: Boolean,'));

  patchAudioRecords(root);
  assert.equal(fs.readFileSync(recordsTarget, 'utf8'), patched);
});

test('plugin fails prebuild unless expo-audio is built from source', () => {
  const { root } = makeFixture();
  assert.equal(isAudioBuiltFromSource(root), false);
  assert.throws(() => assertAudioBuiltFromSource(root), /prebuilt AAR/);

  const writePkg = (expo: unknown) =>
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'x', expo }), 'utf8');

  // Android-specific option (what the repo uses).
  writePkg({ autolinking: { android: { buildFromSource: ['expo-audio'] } } });
  assert.equal(isAudioBuiltFromSource(root), true);
  assert.doesNotThrow(() => assertAudioBuiltFromSource(root));

  // Top-level option applies too, and regex patterns follow Gradle full-match semantics.
  writePkg({ autolinking: { buildFromSource: ['^expo-audio$'] } });
  assert.equal(isAudioBuiltFromSource(root), true);
  writePkg({ autolinking: { buildFromSource: ['expo-aud'] } });
  assert.equal(isAudioBuiltFromSource(root), false);

  // Unrelated modules do not count.
  writePkg({ autolinking: { android: { buildFromSource: ['expo-file-system'] } } });
  assert.equal(isAudioBuiltFromSource(root), false);

  // The platform map overrides the top-level list, matching autolinking.
  writePkg({
    autolinking: { buildFromSource: ['expo-audio'], android: { buildFromSource: ['expo-blur'] } },
  });
  assert.equal(isAudioBuiltFromSource(root), false);
  writePkg({
    autolinking: { buildFromSource: ['expo-audio'], android: { buildFromSource: ['expo-audio'] } },
  });
  assert.equal(isAudioBuiltFromSource(root), true);

  // Malformed package.json / config fails closed.
  fs.writeFileSync(path.join(root, 'package.json'), '{oops', 'utf8');
  assert.equal(isAudioBuiltFromSource(root), false);
  writePkg({ autolinking: { buildFromSource: ['('] } });
  assert.equal(isAudioBuiltFromSource(root), false);

  // The real project package.json opts expo-audio into a source build.
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  assert.doesNotThrow(() => assertAudioBuiltFromSource(repoRoot));
});

test('patchAudioRecords fails loudly if Metadata is missing or has an incompatible songId', () => {
  const missing = makeFixture(PRISTINE_SERVICE, null);
  assert.throws(() => patchAudioRecords(missing.root), /not found/);

  const noMetadata = makeFixture(PRISTINE_SERVICE, 'package expo.modules.audio\nclass Other\n');
  assert.throws(() => patchAudioRecords(noMetadata.root), /missing "class Metadata/);

  const incompatible = makeFixture(
    PRISTINE_SERVICE,
    PRISTINE_RECORDS.replace(
      '@Field val artworkUrl: URL?',
      '@Field val artworkUrl: URL?,\n  @Field val songId: Int?',
    ),
  );
  assert.throws(() => patchAudioRecords(incompatible.root), /unexpected type/);
});

test('patchAudioControlsService fails loudly when expo-audio changes or is missing', () => {
  const missing = makeFixture(null);
  assert.throws(() => patchAudioControlsService(missing.root), /not found/);

  const changed = makeFixture('class AudioControlsService { fun onDestroy() { super.onDestroy() } }');
  assert.throws(() => patchAudioControlsService(changed.root), /missing .*onDestroy/);
});

test('ensurePlaybackService enforces stopWithTask=false and Media3 intent filter', () => {
  const { ensurePlaybackService } = plugin._internal;
  const manifest = {
    manifest: {
      application: [
        {
          service: [
            {
              $: {
                'android:name': 'expo.modules.audio.service.AudioControlsService',
                'tools:node': 'replace',
              },
            },
          ],
        },
      ],
    },
  };
  ensurePlaybackService(manifest);
  const svc = manifest.manifest.application[0].service[0] as {
    $: Record<string, string | undefined>;
    'intent-filter'?: { action?: { $: Record<string, string> }[] }[];
  };
  assert.equal(svc.$['android:stopWithTask'], 'false');
  assert.equal(svc.$['android:exported'], 'false');
  assert.equal(svc.$['android:foregroundServiceType'], 'mediaPlayback');
  assert.equal(svc.$['tools:node'], undefined);
  assert.ok(
    svc['intent-filter']?.[0].action?.some(
      (a) => a.$['android:name'] === 'androidx.media3.session.MediaSessionService',
    ),
  );
});
