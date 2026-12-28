const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const SERVICE_NAME = 'expo.modules.audio.service.AudioControlsService';
const MEDIA_SESSION_SERVICE_ACTION = 'androidx.media3.session.MediaSessionService';
const PATCH_MARKER = '// PB_STOP_AUDIO_WITH_TASK_V4';
const LEGACY_MARKER_PATTERN =
  /^[ \t]*\/\/[ \t]*(?:\/\/[ \t]*)?PB_STOP_AUDIO_WITH_TASK[^\n]*\r?\n?/gm;
const DESTROY_SIGNATURE = 'override fun onDestroy() {';
const NATIVE_RESUME_FIELD = '@Field val songId: String? = null';
const NATIVE_RESUME_FILENAME = 'pb-native-resume.json';
const LEGACY_DESTROY_PROLOGUE_LINES = new Set([
  'try { currentPlayable?.player?.stop() } catch (_: Exception) {}',
  'try { hideNotification() } catch (_: Exception) {}',
  'try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}',
]);

function audioJavaDir(projectRoot) {
  return path.join(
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
  );
}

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
 * Adds an optional songId field to expo-audio's Android Metadata record so the
 * playback service knows which JS song id the native player is currently on.
 * (The JS metadata object carries the extra field; other platforms ignore it.)
 */
function patchAudioRecords(projectRoot) {
  const target = path.join(audioJavaDir(projectRoot), 'AudioRecords.kt');
  if (!fs.existsSync(target)) {
    throw new Error(
      `[withStopAudioWithTask] ${target} not found. expo-audio's Android records moved or were removed; update plugins/withStopAudioWithTask.js so the native swipe-away snapshot can identify the current song.`,
    );
  }
  let src = fs.readFileSync(target, 'utf8');
  const metadataMatch = src.match(/class Metadata\(([\s\S]*?)\)\s*:\s*Record/);
  if (!metadataMatch) {
    throw new Error(
      '[withStopAudioWithTask] AudioRecords.kt is missing "class Metadata(...) : Record"; update plugins/withStopAudioWithTask.js.',
    );
  }
  const body = metadataMatch[1];
  if (body.includes('val songId')) {
    if (!body.includes(NATIVE_RESUME_FIELD)) {
      throw new Error(
        '[withStopAudioWithTask] AudioRecords.kt Metadata already has a songId field with an unexpected type; update plugins/withStopAudioWithTask.js.',
      );
    }
    return;
  }
  const trimmed = body.replace(/\s+$/, '');
  const separator = /,\s*$/.test(trimmed) ? '' : ',';
  const nextBody =
    `${trimmed}${separator}\n` +
    '  // PB_NATIVE_RESUME_V3: song id passed from JS for the native swipe-away snapshot\n' +
    `  ${NATIVE_RESUME_FIELD}\n`;
  src =
    src.slice(0, metadataMatch.index) +
    `class Metadata(${nextBody}) : Record` +
    src.slice(metadataMatch.index + metadataMatch[0].length);
  if (!/class Metadata\([\s\S]*?val songId: String\? = null[\s\S]*?\)\s*:\s*Record/.test(src)) {
    throw new Error(
      '[withStopAudioWithTask] failed to verify the AudioRecords.kt Metadata songId patch.',
    );
  }
  fs.writeFileSync(target, src, 'utf8');
}

function isAudioBuiltFromSource(projectRoot) {
  const pkgPath = path.join(projectRoot, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch {
    return false;
  }
  const autolinking =
    pkg && pkg.expo && typeof pkg.expo === 'object' ? pkg.expo.autolinking : null;
  if (!autolinking || typeof autolinking !== 'object') return false;
  const android =
    autolinking.android && typeof autolinking.android === 'object' ? autolinking.android : {};
  // Same merge order as expo-modules-autolinking's parsePackageJsonOptions.
  const merged = { ...autolinking, ...android };
  const patterns = Array.isArray(merged.buildFromSource) ? merged.buildFromSource : [];
  return patterns.some((pattern) => {
    if (typeof pattern !== 'string') return false;
    try {
      // Gradle's Regex.matches() is a full-string match.
      return new RegExp(`^(?:${pattern})$`).test('expo-audio');
    } catch {
      return false;
    }
  });
}

/**
 * Expo SDK 58 ships expo-audio as a prebuilt AAR (local-maven-repo) unless
 * package.json opts the module into a source build. Without this the Kotlin
 * patches below are silently ignored, so fail the prebuild instead.
 */
function assertAudioBuiltFromSource(projectRoot) {
  if (isAudioBuiltFromSource(projectRoot)) return;
  throw new Error(
    '[withStopAudioWithTask] expo-audio is consumed as a prebuilt AAR by default, so patching its Kotlin sources would have no effect. Add "expo": { "autolinking": { "android": { "buildFromSource": ["expo-audio"] } } } to package.json.',
  );
}

/**
 * Patches expo-audio's AudioControlsService so removing the app from recents
 * saves the exact native position for the next launch, stops playback and
 * removes the notification + lock-screen card:
 * - onTaskRemoved() / onDestroy() first write the current song id + native
 *   position to filesDir/pb-native-resume.json (read and deleted by the JS
 *   restore path), then stop playback.
 * - onTaskRemoved() hides the notification before clearSessionInternal clears
 *   `currentPlayable`, clears the media session, drops the foreground
 *   notification and stops the service.
 * - onDestroy() also stops the player before super.onDestroy(), so a service
 *   torn down by the system cannot keep audio alive.
 * Handles upgrading files patched by older plugin versions and is idempotent.
 */
function patchAudioControlsService(projectRoot) {
  const target = path.join(audioJavaDir(projectRoot), 'service', 'AudioControlsService.kt');
  if (!fs.existsSync(target)) {
    throw new Error(
      `[withStopAudioWithTask] ${target} not found. expo-audio's Android service moved or was removed; update plugins/withStopAudioWithTask.js so swipe-away still stops playback.`,
    );
  }
  let src = fs.readFileSync(target, 'utf8');
  if (src.includes(PATCH_MARKER)) {
    if (
      !src.includes('override fun onTaskRemoved(') ||
      !src.includes('private fun saveNativeResumeSnapshot(reason: String)') ||
      !src.includes('saveNativeResumeSnapshot("taskRemoved")') ||
      !src.includes('saveNativeResumeSnapshot("destroy")') ||
      !src.includes('super.onDestroy()')
    ) {
      throw new Error(
        '[withStopAudioWithTask] patched AudioControlsService.kt no longer contains the expected onTaskRemoved/onDestroy/snapshot code. Re-apply the patch for the current expo-audio version.',
      );
    }
    return;
  }
  if (!src.includes(DESTROY_SIGNATURE)) {
    throw new Error(
      `[withStopAudioWithTask] AudioControlsService.kt is missing "${DESTROY_SIGNATURE}". expo-audio likely changed onDestroy(); update plugins/withStopAudioWithTask.js.`,
    );
  }

  // Drop any previous onTaskRemoved override (old patch version or upstream)
  // and any earlier snapshot helper (e.g. the no-argument V2/V3 variants).
  src = removeFunction(src, 'override fun onTaskRemoved');
  src = removeFunction(src, 'private fun saveNativeResumeSnapshot(');
  // Remove comment markers left behind by older patch versions (the old
  // onTaskRemoved marker sits above the function just removed; the old
  // onDestroy marker is handled with the prologue below).
  src = src.replace(LEGACY_MARKER_PATTERN, '');

  // Normalize the onDestroy prologue: pristine upstream has only whitespace
  // before super.onDestroy(); older plugin versions had a stop prologue there.
  const destroyIdx = src.indexOf(DESTROY_SIGNATURE);
  const openBrace = destroyIdx + DESTROY_SIGNATURE.length - 1;
  const superIdx = src.indexOf('super.onDestroy()', openBrace);
  if (superIdx === -1) {
    throw new Error(
      '[withStopAudioWithTask] could not find super.onDestroy() inside onDestroy(); update plugins/withStopAudioWithTask.js.',
    );
  }
  const between = src.slice(openBrace + 1, superIdx);
  // Keep any pre-existing upstream cleanup code before super.onDestroy(), but
  // drop lines from older plugin prologues so upgrades never duplicate them.
  const keptLines = between
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (trimmed === '' || LEGACY_DESTROY_PROLOGUE_LINES.has(trimmed)) return false;
      // Drop snapshot calls from earlier plugin versions (no-arg / other reasons).
      if (/^try \{ saveNativeResumeSnapshot\(.*\) \} catch \(_: Exception\) \{\}$/.test(trimmed)) {
        return false;
      }
      return true;
    });
  const destroyPrologue =
    '\n' +
    '    ' +
    PATCH_MARKER +
    ': save position, stop playback, and clear UI when the service is destroyed\n' +
    '    try { saveNativeResumeSnapshot("destroy") } catch (_: Exception) {}\n' +
    '    try { currentPlayable?.player?.stop() } catch (_: Exception) {}\n' +
    '    try { hideNotification() } catch (_: Exception) {}\n' +
    '    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}\n' +
    '    ' +
    (keptLines.length > 0
      ? keptLines.map((line) => `    ${line.trim()}`).join('\n') + '\n    '
      : '');
  src = src.slice(0, openBrace + 1) + destroyPrologue + src.slice(superIdx);

  const snapshotHelper = `  ${PATCH_MARKER}
  private fun saveNativeResumeSnapshot(reason: String) {
    try {
      val playable = currentPlayable ?: return
      val metadata = currentMetadata ?: playable.metadata
      val songId = metadata?.songId ?: return
      if (songId.isBlank()) return
      val positionSeconds = playable.player.currentPosition.coerceAtLeast(0L) / 1000.0
      val payload = org.json.JSONObject()
        .put("v", 1)
        .put("songId", songId)
        .put("position", positionSeconds)
        .put("savedAt", System.currentTimeMillis())
        .put("reason", reason)
        .toString()
      val directory = filesDir
      val tempFile = java.io.File(directory, "${NATIVE_RESUME_FILENAME}.tmp")
      val targetFile = java.io.File(directory, "${NATIVE_RESUME_FILENAME}")
      tempFile.writeText(payload, Charsets.UTF_8)
      if (!tempFile.renameTo(targetFile)) {
        targetFile.writeText(payload, Charsets.UTF_8)
        tempFile.delete()
      }
    } catch (_: Exception) {
    }
  }

`;
  const canonicalTaskRemoved = `  ${PATCH_MARKER}
  override fun onTaskRemoved(rootIntent: Intent?) {
    // Swipe-away from recents: save the exact native position for restore,
    // then stop playback and remove the notification and lock-screen card.
    // hideNotification() must run before clearSessionInternal() because
    // clearing nulls currentPlayable (which changes notificationId).
    try { saveNativeResumeSnapshot("taskRemoved") } catch (_: Exception) {}
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    try { clearSessionInternal() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

`;
  const destroyLineStart = src.lastIndexOf('\n', src.indexOf(DESTROY_SIGNATURE)) + 1;
  src =
    src.slice(0, destroyLineStart) +
    snapshotHelper +
    canonicalTaskRemoved +
    src.slice(destroyLineStart);

  // Fail the prebuild if the expected result is not actually present.
  const taskStart = src.indexOf('override fun onTaskRemoved(');
  const saveTaskIdx = src.indexOf('saveNativeResumeSnapshot("taskRemoved")', taskStart);
  const stopTaskIdx = src.indexOf('currentPlayable?.player?.stop()', taskStart);
  const hideIdx = src.indexOf('hideNotification()', taskStart);
  const clearIdx = src.indexOf('clearSessionInternal()', taskStart);
  const stopSelfIdx = src.indexOf('stopSelf()', clearIdx);
  const superTaskIdx = src.indexOf('super.onTaskRemoved(rootIntent)', clearIdx);
  const finalDestroyIdx = src.indexOf(DESTROY_SIGNATURE);
  const saveDestroyIdx = src.indexOf('saveNativeResumeSnapshot("destroy")', finalDestroyIdx);
  const superDestroyIdx = src.indexOf('super.onDestroy()', finalDestroyIdx);
  const helperCount = src.split('private fun saveNativeResumeSnapshot(reason: String)').length - 1;
  const hiddenBeforeClear =
    taskStart !== -1 &&
    saveTaskIdx !== -1 &&
    saveTaskIdx < stopTaskIdx &&
    hideIdx !== -1 &&
    hideIdx < clearIdx &&
    stopSelfIdx > clearIdx &&
    superTaskIdx > stopSelfIdx;
  const savesBeforeDestroyStop =
    finalDestroyIdx !== -1 &&
    saveDestroyIdx !== -1 &&
    saveDestroyIdx < superDestroyIdx;
  if (!hiddenBeforeClear || !savesBeforeDestroyStop || helperCount !== 1 || !src.includes(PATCH_MARKER)) {
    throw new Error(
      '[withStopAudioWithTask] failed to verify the AudioControlsService.kt patch (onTaskRemoved/hideNotification/native resume snapshot).',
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
      assertAudioBuiltFromSource(cfg.modRequest.projectRoot);
      patchAudioRecords(cfg.modRequest.projectRoot);
      patchAudioControlsService(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);
}

module.exports = withStopAudioWithTask;
module.exports._internal = {
  findBlockEnd,
  removeFunction,
  isAudioBuiltFromSource,
  assertAudioBuiltFromSource,
  patchAudioRecords,
  patchAudioControlsService,
  ensurePlaybackService,
  PATCH_MARKER,
  NATIVE_RESUME_FIELD,
};
