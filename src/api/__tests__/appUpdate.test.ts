import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchLatestRelease,
  fetchLatestReleaseStatus,
  isNewerVersion,
  normalizeVersionTag,
  parseReleaseFeatures,
} from '../appUpdate.ts';

function mockFetchOnce(impl: typeof globalThis.fetch) {
  const prev = globalThis.fetch;
  globalThis.fetch = impl;
  return () => {
    globalThis.fetch = prev;
  };
}

test('normalizeVersionTag strips leading v', () => {
  assert.equal(normalizeVersionTag('v1.5.0'), '1.5.0');
  assert.equal(normalizeVersionTag(' V1.5.0 '), '1.5.0');
  assert.equal(normalizeVersionTag('1.0.0'), '1.0.0');
});

test('isNewerVersion detects higher versions', () => {
  assert.equal(isNewerVersion('v1.5.0', '1.0.0'), true);
  assert.equal(isNewerVersion('v1.0.1', '1.0.0'), true);
  assert.equal(isNewerVersion('2.0.0', '1.0.0'), true);
});

test('isNewerVersion ignores equal or older versions', () => {
  assert.equal(isNewerVersion('v1.0.0', '1.0.0'), false);
  assert.equal(isNewerVersion('1.0.0-debug', '1.0.0'), false);
  assert.equal(isNewerVersion('v0.9.9', '1.0.0'), false);
  assert.equal(isNewerVersion('', '1.0.0'), false);
});

test('parseReleaseFeatures strips headings, bullets, and falls back cleanly', () => {
  const notes = [
    "# What's new",
    '## Top Features',
    '---',
    '- **Frosted-glass modal**: updated Software Update dialog',
    '* Search history: save and tap recent searches',
    '• Playlist sort dropdown popover',
    '1. Listen Together moved into `Settings`',
    '',
  ].join('\n');

  assert.deepEqual(parseReleaseFeatures(notes), [
    'Frosted-glass modal: updated Software Update dialog',
    'Search history: save and tap recent searches',
    'Playlist sort dropdown popover',
    'Listen Together moved into Settings',
  ]);

  assert.deepEqual(parseReleaseFeatures('## Top Features\n\n'), [
    'Performance improvements and bug fixes',
  ]);
  assert.deepEqual(parseReleaseFeatures(''), [
    'Performance improvements and bug fixes',
  ]);
});

test('parseReleaseFeatures filters bold and backtick section headers', () => {
  const notes = [
    '**What\'s new**',
    '**Top Features:**',
    '__Changelog__',
    '`Release Notes:`',
    '***',
    '- Offline playback',
  ].join('\n');

  assert.deepEqual(parseReleaseFeatures(notes), ['Offline playback']);
});

test('fetchLatestReleaseStatus selects Android APK and rejects missing APK on Android', async () => {
  const restore = mockFetchOnce(async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v1.2.0',
        html_url: 'https://github.com/armaansidhus69/punjabi-beats/releases/tag/v1.2.0',
        body: '- Offline sync improvements',
        assets: [
          {
            name: 'punjabi-beats-1.2.0.apk',
            size: 42_000_000,
            browser_download_url:
              'https://github.com/armaansidhus69/punjabi-beats/releases/download/v1.2.0/punjabi-beats-1.2.0.apk',
          },
          {
            name: 'PunjabiBeats-Setup-1.2.0.exe',
            size: 85_000_000,
            browser_download_url:
              'https://github.com/armaansidhus69/punjabi-beats/releases/download/v1.2.0/PunjabiBeats-Setup-1.2.0.exe',
          },
        ],
      }),
      { status: 200 },
    ),
  );

  try {
    const res = await fetchLatestReleaseStatus('1.0.0', 'android');
    assert.equal(res.status, 'update_available');
    if (res.status === 'update_available') {
      assert.equal(res.info.versionName, '1.2.0');
      assert.equal(res.info.apkName, 'punjabi-beats-1.2.0.apk');
      assert.equal(res.info.assetName, 'punjabi-beats-1.2.0.apk');
      assert.equal(res.info.downloadUrl, res.info.apkUrl);
      assert.equal(res.info.sizeBytes, 42_000_000);
      assert.equal(
        res.info.releaseUrl,
        'https://github.com/armaansidhus69/punjabi-beats/releases/tag/v1.2.0',
      );
    }
  } finally {
    restore();
  }

  const restoreNoApk = mockFetchOnce(async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v1.2.0',
        html_url: 'https://github.com/armaansidhus69/punjabi-beats/releases/tag/v1.2.0',
        assets: [
          {
            name: 'PunjabiBeats-Setup-1.2.0.exe',
            size: 85_000_000,
            browser_download_url:
              'https://github.com/armaansidhus69/punjabi-beats/releases/download/v1.2.0/PunjabiBeats-Setup-1.2.0.exe',
          },
        ],
      }),
      { status: 200 },
    ),
  );

  try {
    const androidRes = await fetchLatestReleaseStatus('1.0.0', 'android');
    assert.deepEqual(androidRes, { status: 'up_to_date' });
    const legacyRes = await fetchLatestRelease('1.0.0', 'android');
    assert.equal(legacyRes, null);
  } finally {
    restoreNoApk();
  }
});

test('fetchLatestReleaseStatus selects desktop installers and falls back to releaseUrl on non-Android', async () => {
  const payload = {
    tag_name: 'v1.3.0',
    html_url: 'https://github.com/armaansidhus69/punjabi-beats/releases/tag/v1.3.0',
    body: '- Desktop glass modal',
    assets: [
      {
        name: 'PunjabiBeats-Setup-1.3.0.exe',
        size: 90_000_000,
        browser_download_url:
          'https://github.com/armaansidhus69/punjabi-beats/releases/download/v1.3.0/PunjabiBeats-Setup-1.3.0.exe',
      },
      {
        name: 'PunjabiBeats-1.3.0.dmg',
        size: 95_000_000,
        browser_download_url:
          'https://github.com/armaansidhus69/punjabi-beats/releases/download/v1.3.0/PunjabiBeats-1.3.0.dmg',
      },
      {
        name: 'PunjabiBeats-1.3.0.AppImage',
        size: 88_000_000,
        browser_download_url:
          'https://github.com/armaansidhus69/punjabi-beats/releases/download/v1.3.0/PunjabiBeats-1.3.0.AppImage',
      },
    ],
  };

  const restore = mockFetchOnce(async () =>
    new Response(JSON.stringify(payload), { status: 200 }),
  );

  try {
    const winRes = await fetchLatestReleaseStatus('1.0.0', 'windows');
    assert.equal(winRes.status, 'update_available');
    if (winRes.status === 'update_available') {
      assert.equal(winRes.info.apkUrl, '');
      assert.equal(winRes.info.apkName, '');
      assert.equal(winRes.info.assetName, 'PunjabiBeats-Setup-1.3.0.exe');
      assert.ok(winRes.info.downloadUrl?.endsWith('.exe'));
    }

    const webRes = await fetchLatestReleaseStatus('1.0.0', 'web');
    assert.equal(webRes.status, 'update_available');
    if (webRes.status === 'update_available') {
      assert.equal(webRes.info.assetName, 'PunjabiBeats-Setup-1.3.0.exe');
    }

    const macRes = await fetchLatestReleaseStatus('1.0.0', 'macos');
    assert.equal(macRes.status, 'update_available');
    if (macRes.status === 'update_available') {
      assert.equal(macRes.info.assetName, 'PunjabiBeats-1.3.0.dmg');
    }

    const linuxRes = await fetchLatestReleaseStatus('1.0.0', 'linux');
    assert.equal(linuxRes.status, 'update_available');
    if (linuxRes.status === 'update_available') {
      assert.equal(linuxRes.info.assetName, 'PunjabiBeats-1.3.0.AppImage');
    }

    const iosRes = await fetchLatestReleaseStatus('1.0.0', 'ios');
    assert.equal(iosRes.status, 'update_available');
    if (iosRes.status === 'update_available') {
      assert.equal(iosRes.info.assetName, undefined);
      assert.equal(
        iosRes.info.downloadUrl,
        'https://github.com/armaansidhus69/punjabi-beats/releases/tag/v1.3.0',
      );
    }
  } finally {
    restore();
  }
});

test('fetchLatestReleaseStatus distinguishes up_to_date, HTTP/network errors, and abort', async () => {
  const restoreSame = mockFetchOnce(async () =>
    new Response(
      JSON.stringify({ tag_name: 'v1.0.0', assets: [] }),
      { status: 200 },
    ),
  );
  try {
    assert.deepEqual(await fetchLatestReleaseStatus('1.0.0', 'windows'), {
      status: 'up_to_date',
    });
  } finally {
    restoreSame();
  }

  const restoreDraft = mockFetchOnce(async () =>
    new Response(
      JSON.stringify({ tag_name: 'v2.0.0', draft: true, assets: [] }),
      { status: 200 },
    ),
  );
  try {
    assert.deepEqual(await fetchLatestReleaseStatus('1.0.0', 'windows'), {
      status: 'up_to_date',
    });
  } finally {
    restoreDraft();
  }

  const restore403 = mockFetchOnce(async () =>
    new Response('rate limited', { status: 403 }),
  );
  try {
    const errRes = await fetchLatestReleaseStatus('1.0.0', 'windows');
    assert.equal(errRes.status, 'error');
    if (errRes.status === 'error') {
      assert.match(errRes.message, /rate limit/i);
    }
    assert.equal(await fetchLatestRelease('1.0.0', 'windows'), null);
  } finally {
    restore403();
  }

  const restoreNetwork = mockFetchOnce(async () => {
    throw new Error('Network offline');
  });
  try {
    const errRes = await fetchLatestReleaseStatus('1.0.0', 'android');
    assert.equal(errRes.status, 'error');
    if (errRes.status === 'error') {
      assert.equal(errRes.message, 'Network offline');
    }
  } finally {
    restoreNetwork();
  }

  const controller = new AbortController();
  const restoreAbort = mockFetchOnce(async (_input, init) => {
    assert.equal(init?.signal, controller.signal);
    controller.abort();
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  });
  try {
    const abortRes = await fetchLatestReleaseStatus(
      '1.0.0',
      'android',
      controller.signal,
    );
    assert.equal(abortRes.status, 'error');
    if (abortRes.status === 'error') {
      assert.match(abortRes.message, /cancelled/i);
    }
  } finally {
    restoreAbort();
  }
});
