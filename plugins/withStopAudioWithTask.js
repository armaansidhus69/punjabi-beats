const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const SERVICE_NAME = 'expo.modules.audio.service.AudioControlsService';
const MEDIA_SESSION_SERVICE_ACTION = 'androidx.media3.session.MediaSessionService';
const PATCH_MARKER = '// PB_STOP_AUDIO_WITH_TASK_V2';
const DESTROY_SIGNATURE = 'override fun onDestroy() {';

/**
 * Finds the closing brace matching the first `{` at or after `openBraceIndex`,
 * skipping string literals and comments.
 */
function findBlockEnd(src, openBraceIndex) {
  let depth = 0;
  let i = openBraceIndex;
  let inString = false;
  let inRawString = false;
  let inChar = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
    } else if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
    } else if (inRawString) {
      if (ch === '"' && next === '"' && src[i + 2] === '"') {
        inRawString = false;
        i += 2;
      }
    } else if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
    } else if (inChar) {
      if (ch === '\\') i += 1;
      else if (ch === "'") inChar = false;
    } else if (inBacktick) {
      if (ch === '`') inBacktick = false;
    } else if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
    } else if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
    } else if (ch === '"' && next === '"' && src[i + 2] === '"') {
      inRawString = true;
      i += 2;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === "'") {
      inChar = true;
    } else if (ch === '`') {
      inBacktick = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

function removeFunction(src, signature) {
  let result = src;
  let idx = result.indexOf(signature);
  while (idx !== -1) {
    const lineStart = result.lastIndexOf('\n', idx) + 1;
    const brace = result.indexOf('{', idx);
    if (brace === -1) break;
    const end = findBlockEnd(result, brace);
    if (end === -1) break;
    let tail = result.indexOf('\n', end);
    tail = tail === -1 ? result.length : tail + 1;
    result = (result.slice(0, lineStart) + result.slice(tail)).replace(/\n{3,}/g, '\n\n');
    idx = result.indexOf(signature);
  }
  return result;
}

/**
 * Patches expo-audio's AudioControlsService so removing the app from recents
 * stops playback and removes the notification + lock-screen card:
 * - onTaskRemoved() stops the player, hides the notification (before
 *   clearSessionInternal clears `currentPlayable`), clears the media session,
 *   drops the foreground notification and stops the service.
 * - onDestroy() also stops the player before super.onDestroy(), so a service
 *   torn down by the system cannot keep audio alive.
 * Idempotent: running prebuild again leaves an already-patched file untouched.
 */
function patchAudioControlsService(projectRoot) {
  const target = path.join(
    projectRoot,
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
  if (!fs.existsSync(target)) {
    throw new Error(
      `[withStopAudioWithTask] ${target} not found. expo-audio's Android service moved or was removed; update plugins/withStopAudioWithTask.js so swipe-away still stops playback.`,
    );
  }
  let src = fs.readFileSync(target, 'utf8');
  if (src.includes(PATCH_MARKER)) {
    if (!src.includes('override fun onTaskRemoved(') || !src.includes('super.onDestroy()')) {
      throw new Error(
        '[withStopAudioWithTask] patched AudioControlsService.kt no longer contains the expected onTaskRemoved/onDestroy code. Re-apply the patch for the current expo-audio version.',
      );
    }
    return;
  }
  if (!src.includes(DESTROY_SIGNATURE)) {
    throw new Error(
      `[withStopAudioWithTask] AudioControlsService.kt is missing "${DESTROY_SIGNATURE}". expo-audio likely changed onDestroy(); update plugins/withStopAudioWithTask.js.`,
    );
  }

  // Drop any previous onTaskRemoved override (old patch version or upstream).
  src = removeFunction(src, 'override fun onTaskRemoved');

  // Normalize the onDestroy prologue (handles both the pristine upstream
  // `super.onDestroy()` first line and the old patched prologue).
  const destroyIdx = src.indexOf(DESTROY_SIGNATURE);
  const openBrace = destroyIdx + DESTROY_SIGNATURE.length - 1;
  const superIdx = src.indexOf('super.onDestroy()', openBrace);
  if (superIdx === -1) {
    throw new Error(
      '[withStopAudioWithTask] could not find super.onDestroy() inside onDestroy(); update plugins/withStopAudioWithTask.js.',
    );
  }
  const prologue =
    '\n' +
    '    ' +
    PATCH_MARKER +
    ': stop playback and clear UI when the service is destroyed\n' +
    '    try { currentPlayable?.player?.stop() } catch (_: Exception) {}\n' +
    '    try { hideNotification() } catch (_: Exception) {}\n' +
    '    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}\n' +
    '    ';
  // Prepend the stop prologue while keeping any existing onDestroy cleanup code.
  src = src.slice(0, openBrace + 1) + prologue + src.slice(openBrace + 1);

  const canonicalTaskRemoved = `  ${PATCH_MARKER}
  override fun onTaskRemoved(rootIntent: Intent?) {
    // Swipe-away from recents: stop playback, then remove the notification and
    // lock-screen card. hideNotification() must run before clearSessionInternal()
    // because clearing nulls currentPlayable (which changes notificationId).
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    try { clearSessionInternal() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

`;
  const destroyLineStart = src.lastIndexOf('\n', src.indexOf(DESTROY_SIGNATURE)) + 1;
  src = src.slice(0, destroyLineStart) + canonicalTaskRemoved + src.slice(destroyLineStart);

  // Fail the prebuild if the expected result is not actually present.
  const hiddenBeforeClear =
    src.includes('override fun onTaskRemoved(rootIntent: Intent?)') &&
    src.indexOf('hideNotification()', src.indexOf('override fun onTaskRemoved(')) <
      src.indexOf('clearSessionInternal()', src.indexOf('override fun onTaskRemoved('));
  if (!hiddenBeforeClear || !src.includes(PATCH_MARKER)) {
    throw new Error(
      '[withStopAudioWithTask] failed to verify the AudioControlsService.kt patch (onTaskRemoved/hideNotification).',
    );
  }

  fs.writeFileSync(target, src, 'utf8');
}

function ensurePlaybackService(manifest) {
  const app = manifest.manifest.application?.[0];
  if (!app) return;

  app.service = app.service || [];
  let service = app.service.find((s) => s.$?.['android:name'] === SERVICE_NAME);
  if (!service) {
    service = { $: { 'android:name': SERVICE_NAME } };
    app.service.push(service);
  }
  service.$ = service.$ || {};

  // stopWithTask="false" lets onTaskRemoved() run when the task is swiped away.
  service.$['android:stopWithTask'] = 'false';
  // Media3 MediaSessionService requirements (expo-audio only adds these when it
  // creates a brand new service entry, so stale manifests need them enforced).
  service.$['android:exported'] = 'false';
  service.$['android:foregroundServiceType'] = 'mediaPlayback';
  delete service.$['tools:node'];

  const filters = service['intent-filter'] || [];
  const hasMediaSessionAction = filters.some((filter) =>
    (filter.action || []).some((action) => action.$?.['android:name'] === MEDIA_SESSION_SERVICE_ACTION),
  );
  if (!hasMediaSessionAction) {
    filters.push({
      action: [{ $: { 'android:name': MEDIA_SESSION_SERVICE_ACTION } }],
    });
  }
  service['intent-filter'] = filters;
}

function withStopAudioWithTask(config) {
  config = withAndroidManifest(config, (cfg) => {
    ensurePlaybackService(cfg.modResults);
    return cfg;
  });

  return withDangerousMod(config, [
    'android',
    (cfg) => {
      patchAudioControlsService(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);
}

module.exports = withStopAudioWithTask;
module.exports._internal = {
  findBlockEnd,
  removeFunction,
  patchAudioControlsService,
  ensurePlaybackService,
  PATCH_MARKER,
};
