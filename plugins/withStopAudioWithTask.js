const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const SERVICE_NAME = 'expo.modules.audio.service.AudioControlsService';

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
  if (!fs.existsSync(target)) return;
  let src = fs.readFileSync(target, 'utf8');
  if (src.includes('override fun onTaskRemoved')) return;

  src = src.replace(
    '  override fun onDestroy() {\n    super.onDestroy()',
    `  override fun onTaskRemoved(rootIntent: Intent?) {
    try { currentPlayable?.player?.stop() } catch (_: Exception) {}
    try { clearSessionInternal() } catch (_: Exception) {}
    try { hideNotification() } catch (_: Exception) {}
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    try { hideNotification() } catch (_: Exception) {}
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    super.onDestroy()`,
  );
  fs.writeFileSync(target, src, 'utf8');
}

module.exports = function withStopAudioWithTask(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    manifest.manifest.$ = manifest.manifest.$ || {};
    if (!manifest.manifest.$['xmlns:tools']) {
      manifest.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const app = manifest.manifest.application?.[0];
    if (!app) return cfg;

    app.service = app.service || [];
    const existing = app.service.find(
      (s) => s.$?.['android:name'] === SERVICE_NAME,
    );

    if (existing) {
      existing.$['android:stopWithTask'] = 'true';
    } else {
      app.service.push({
        $: {
          'android:name': SERVICE_NAME,
          'android:stopWithTask': 'true',
          'tools:node': 'merge',
        },
      });
    }

    return cfg;
  });

  return withDangerousMod(config, [
    'android',
    (cfg) => {
      patchAudioControlsService(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);
};
