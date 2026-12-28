import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const plugin = require('../../../plugins/withStopAudioWithTask.js');
const { findBlockEnd, removeFunction, patchAudioControlsService, PATCH_MARKER } = plugin._internal;

const SERVICE_REL = path.join(
  'node_modules',
  'expo-audio',
  'android',
  'src',
  'main',
  'java',
  'expo',
  'modules',
  'audio',
  'service',
  'AudioControlsService.kt',
);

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

function makeFixture(contents: string | null = PRISTINE_SERVICE) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-stop-audio-'));
  const target = path.join(root, SERVICE_REL);
  if (contents !== null) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents, 'utf8');
  }
  return { root, target };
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

  // Idempotent: patching again leaves the file unchanged.
  const before = patched;
  patchAudioControlsService(root);
  patched = fs.readFileSync(target, 'utf8');
  assert.equal(patched, before);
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
