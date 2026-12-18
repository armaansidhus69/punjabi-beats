const { withAndroidManifest } = require('expo/config-plugins');

const SERVICE_NAME = 'expo.modules.audio.service.AudioControlsService';

module.exports = function withStopAudioWithTask(config) {
  return withAndroidManifest(config, (cfg) => {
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
};
