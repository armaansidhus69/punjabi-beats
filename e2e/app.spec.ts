import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gJ+4bJQGAAAAABJRU5ErkJggg==',
  'base64',
);

async function mockWebApp(page: Page) {
  // InnerTubeX local engine (not running in tests): answer health and searches with
  // empty results so requests don't hit the network and log console errors.
  await page.route('**127.0.0.1:8080/api/health**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true }) }),
  );
  await page.route('**127.0.0.1:8080/api/search**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [] }) }),
  );
  await page.route('**/api/search/songs**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { results: songs } }) }),
  );
  await page.route('**jiosavan-api-with-playlist.vercel.app/api/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/search/songs')) {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { results: songs } }) });
    } else {
      await route.fulfill({ contentType: 'application/json', body: '{}' });
    }
  });
  await page.route('**saavnx.vercel.app/api/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { results: songs } }) }),
  );
  await page.route('**lrclib.net/api/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ syncedLyrics: null, plainLyrics: 'Test lyrics' }) }),
  );
  await page.route('**discoveryprovider.audius.co/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) }),
  );
  await page.route('**audius-discovery-1.altego.net/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) }),
  );
  await page.route(/https:\/\/.*(?:jpg|jpeg|png|webp)(?:\\?.*)?$/i, (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG }),
  );
  await page.route('**/test-tone.wav', (route) =>
    route.fulfill({ contentType: 'audio/wav', body: toneWav }),
  );
}

// A real, playable 1s 8kHz tone so the audio element reports duration and position.
const toneWav = readFileSync(join(__dirname, 'fixtures', 'tone.wav'));

const songs = [
  {
    id: 'test-song-1',
    name: 'Test Song',
    album: { name: 'Test Album' },
    duration: '180',
    image: [{ quality: '500x500', url: 'https://example.test/artwork.png' }],
    downloadUrl: [{ quality: '320kbps', url: 'https://example.test/test-tone.wav' }],
    artists: { primary: [{ name: 'Test Artist' }] },
  },
  {
    id: 'test-song-2',
    name: 'Second Song',
    album: { name: 'Test Album' },
    duration: '210',
    image: [{ quality: '500x500', url: 'https://example.test/artwork.png' }],
    downloadUrl: [{ quality: '320kbps', url: 'https://example.test/test-tone.wav' }],
    artists: { primary: [{ name: 'Test Artist' }] },
  },
];

async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: `e2e/screenshots/${name}-${page.viewportSize()?.width}x${page.viewportSize()?.height}.png`, fullPage: true });
}

test.beforeEach(async ({ page }) => {
  await mockWebApp(page);
});

test('all screens open and respond at the phone viewport', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Unexpected text node: . A text node cannot be a child')) {
      consoleErrors.push(`${message.text()} @ ${message.location().url}:${message.location().lineNumber}`);
    }
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.getByText('Home', { exact: true }).first()).toBeVisible();
  await screenshot(page, 'home');

  await page.getByText('Explore', { exact: true }).first().click();
  await expect(page.getByText('Explore', { exact: true }).first()).toBeVisible();
  await page.getByTestId('explore-mood-chill').click();
  await screenshot(page, 'explore');

  await page.getByText('Radio', { exact: true }).first().click();
  await expect(page.getByText('AutoPlay', { exact: true })).toBeVisible();
  await page.getByText('On', { exact: true }).click();
  await screenshot(page, 'radio');

  await page.getByText('Library', { exact: true }).first().click();
  await expect(page.getByText('Library', { exact: true }).first()).toBeVisible();
  await screenshot(page, 'library');

  await page.getByText('Search', { exact: true }).first().click();
  await expect(page.getByPlaceholder('Songs, artists, albums')).toBeVisible();
  await page.getByPlaceholder('Songs, artists, albums').fill('Test');
  await expect(page.getByPlaceholder('Songs, artists, albums')).toHaveValue('Test');
  await screenshot(page, 'search');

  await page.goto('/settings');
  await expect(page.getByText('Settings', { exact: true }).first()).toBeVisible();
  await screenshot(page, 'settings');

  await page.goto('/album?name=Test%20Album');
  await expect(page.getByTestId('album-screen-title')).toBeVisible();
  await page.getByTestId('album-play-all').click();
  await expect(page.getByTestId('album-screen-title')).toBeVisible();
  await screenshot(page, 'album');

  // Jam screen: lobby + room flow with a mocked Jam server (UI matches the original app).
  await page.goto('/jam');
  await expect(page.getByText('Jam together', { exact: true })).toBeVisible();
  await screenshot(page, 'jam-menu');
  await page.getByTestId('jam-name-input').fill('Tester');
  await page.getByTestId('jam-code-input').fill('WAVE88');
  const sent: string[] = [];
  const syncState = {
    type: 'sync_state',
    payload: {
      room_code: 'WAVE88',
      user_id: 'usr_test',
      name: 'Tester',
      is_host: true,
      room_mode: 'host_only',
      playback: {
        current_track: { id: 't1', title: 'Test Song', artist: 'Test Artist', duration_ms: 180000 },
        position_ms: 5000,
        server_time_ms: Date.now(),
        is_playing: false,
        queue: [],
        revision: 1,
      },
      participants: [{ user_id: 'usr_test', name: 'Tester', is_host: true }],
      chat_history: [],
    },
  };
  await page.routeWebSocket(/jam\.clashprojects\.qd\.je\/ws/, (client) => {
    client.onMessage((data) => {
      sent.push(String(data));
      const parsed = JSON.parse(String(data)) as { type: string };
      if (parsed.type === 'join_room' || parsed.type === 'create_room') client.send(JSON.stringify(syncState));
    });
  });
  await page.getByTestId('jam-join').click();
  await expect(page.getByTestId('jam-room-code')).toHaveText('Room WAVE88');
  await expect(page.getByText('You are the host 👑')).toBeVisible();
  await expect(page.getByTestId('jam-play-pause')).toBeVisible();
  await page.getByTestId('jam-queue-search').fill('Test');
  await page.getByTestId(`jam-add-test-song-1`).click();
  await expect.poll(() => sent.some((d) => d.includes('"queue_update"'))).toBe(true);
  await screenshot(page, 'jam-room');

  await page.goto('/lyrics');
  await expect(page.getByText(/NO_TRACK|Test Song/).first()).toBeVisible();
  await screenshot(page, 'lyrics');

  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
});

test('mini player opens above the dock, AutoDJ persists and BitChord migrates to Glass', async ({ page }) => {
  // A previously saved BitChord preference must come back as Glass.
  await page.addInitScript(() => {
    localStorage.setItem('pb-ui', JSON.stringify({ state: { mode: 'bitchord' }, version: 0 }));
  });
  await page.goto('/settings');
  await expect(page.getByText('Settings', { exact: true }).first()).toBeVisible();

  // The Glass/BitChord switch is gone.
  await expect(page.getByText('Player style', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('settings-style-bitchord')).toHaveCount(0);

  await page.getByTestId('settings-autodj-toggle').click();
  await page.reload();
  const persisted = await page.evaluate(() => ({
    ui: JSON.parse(localStorage.getItem('pb-ui') || '{}'),
    player: JSON.parse(localStorage.getItem('pb-player') || '{}'),
  }));
  expect(persisted.ui.state?.mode).toBe('glass');
  expect(persisted.player.state?.autoplay).toBe(false);

  await page.goto('/');
  await page.getByText('Test Song', { exact: true }).first().click();
  const mini = page.getByTestId('mini-player');
  await expect(mini).toBeVisible();

  const box = await mini.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await screenshot(page, 'mini-glass');

  await page.getByTestId('mini-player-toggle').click();
  await expect(page.getByTestId('mini-player-toggle')).toBeVisible();

  await page.getByTestId('mini-player-open').click();
  await expect(page.getByTestId('glass-full-player')).toBeVisible();
  await screenshot(page, 'full-player');

  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    window.history.pushState({}, '', '/lyrics');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.waitForTimeout(500);
  await expect(page.getByTestId('mini-player')).toBeVisible();
  const lyricsMiniBox = await page.getByTestId('mini-player').boundingBox();
  expect(lyricsMiniBox).not.toBeNull();
  expect(lyricsMiniBox!.y + lyricsMiniBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

async function getVerticalOrder(page: Page, labels: string[]): Promise<string[]> {
  const positioned = await Promise.all(
    labels.map(async (label) => {
      const box = await page.getByText(label, { exact: true }).first().boundingBox();
      expect(box, `expected "${label}" to have a bounding box`).not.toBeNull();
      return { label, y: box!.y };
    }),
  );
  return positioned.sort((a, b) => a.y - b.y).map((item) => item.label);
}

test('R1: Playlist Detail sort popover sorts tracks deterministically and dismisses cleanly', async ({ page }) => {
  await page.addInitScript(() => {
    const libraryState = {
      state: {
        likes: [],
        recent: [],
        playlists: [
          {
            id: 'pl_sort_test',
            name: 'Sort Check Mix',
            songs: [
              {
                id: 's-b',
                title: 'Bravo Beat',
                artist: 'Artist B',
                album: 'Sort Album',
                duration: 180,
                artwork: 'https://example.test/artwork.png',
                url: 'https://example.test/test-tone.wav',
                addedAt: 1000,
              },
              {
                id: 's-c',
                title: 'Charlie Vibe',
                artist: 'Artist C',
                album: 'Sort Album',
                duration: 190,
                artwork: 'https://example.test/artwork.png',
                url: 'https://example.test/test-tone.wav',
                addedAt: 3000,
              },
              {
                id: 's-a',
                title: 'Alpha Groove',
                artist: 'Artist A',
                album: 'Sort Album',
                duration: 200,
                artwork: 'https://example.test/artwork.png',
                url: 'https://example.test/test-tone.wav',
                addedAt: 2000,
              },
            ],
          },
        ],
      },
      version: 0,
    };
    localStorage.setItem('pb-library', JSON.stringify(libraryState));
  });

  await page.goto('/library');
  await expect(page.getByTestId('playlist-tile-pl_sort_test')).toBeVisible();
  await page.getByTestId('playlist-tile-pl_sort_test').click();
  await expect(page.getByTestId('playlist-detail-view')).toBeVisible();

  const titles = ['Bravo Beat', 'Charlie Vibe', 'Alpha Groove'];
  expect(await getVerticalOrder(page, titles)).toEqual(['Bravo Beat', 'Charlie Vibe', 'Alpha Groove']);

  await page.getByTestId('detail-sort-toggle').click();
  await expect(page.getByTestId('detail-sort-menu')).toBeVisible();
  await expect(page.getByTestId('detail-sort-date_added')).toContainText('Date added');
  await expect(page.getByTestId('detail-sort-default')).toContainText('Default order');
  await expect(page.getByTestId('detail-sort-alpha_asc')).toContainText('Alphabetical (A to Z)');
  await expect(page.getByTestId('detail-sort-alpha_desc')).toContainText('Alphabetical (Z to A)');
  await expect(page.getByTestId('detail-sort-check-default')).toBeVisible();
  await expect(page.getByTestId('detail-sort-check-date_added')).toHaveCount(0);

  await page.getByTestId('detail-sort-alpha_asc').click();
  await expect(page.getByTestId('detail-sort-menu')).toHaveCount(0);
  expect(await getVerticalOrder(page, titles)).toEqual(['Alpha Groove', 'Bravo Beat', 'Charlie Vibe']);

  await page.getByTestId('detail-sort-toggle').click();
  await expect(page.getByTestId('detail-sort-check-alpha_asc')).toBeVisible();
  await expect(page.getByTestId('detail-sort-check-default')).toHaveCount(0);
  await page.getByTestId('detail-sort-alpha_desc').click();
  expect(await getVerticalOrder(page, titles)).toEqual(['Charlie Vibe', 'Bravo Beat', 'Alpha Groove']);

  await page.getByTestId('detail-sort-toggle').click();
  await expect(page.getByTestId('detail-sort-check-alpha_desc')).toBeVisible();
  await page.getByTestId('detail-sort-date_added').click();
  expect(await getVerticalOrder(page, titles)).toEqual(['Charlie Vibe', 'Alpha Groove', 'Bravo Beat']);

  await page.getByTestId('detail-sort-toggle').click();
  await expect(page.getByTestId('detail-sort-check-date_added')).toBeVisible();
  await page.getByTestId('detail-sort-default').click();
  expect(await getVerticalOrder(page, titles)).toEqual(['Bravo Beat', 'Charlie Vibe', 'Alpha Groove']);

  await page.getByTestId('detail-sort-toggle').click();
  await expect(page.getByTestId('detail-sort-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('detail-sort-menu')).toHaveCount(0);

  await page.getByTestId('detail-sort-toggle').click();
  await expect(page.getByTestId('detail-sort-menu')).toBeVisible();
  await page.getByTestId('detail-sort-backdrop').click({ position: { x: 12, y: 12 } });
  await expect(page.getByTestId('detail-sort-menu')).toHaveCount(0);
});

test('R2: Software Update frosted-glass modal handles available, downloading, up-to-date, and error states', async ({ page }) => {
  await page.route('**/repos/armaansidhus69/punjabi-beats/releases/latest', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        tag_name: 'v2.4.0',
        html_url: 'https://github.com/armaansidhus69/punjabi-beats/releases/tag/v2.4.0',
        body: "## What's new\n- Playlist sorting popover\n- Search history persistence\n- Glass update modal",
        assets: [
          {
            name: 'PunjabiBeats-Setup-2.4.0.exe',
            size: 15_728_640,
            browser_download_url: 'https://example.test/PunjabiBeats-Setup-2.4.0.exe',
          },
        ],
      }),
    }),
  );

  await page.goto('/settings');
  await expect(page.getByTestId('settings-check-update')).toBeVisible();
  await page.getByTestId('settings-check-update').click();

  await expect(page.getByTestId('update-modal-title')).toHaveText('Software Update');
  await expect(page.getByTestId('update-modal-status')).toContainText('2.4.0');
  await expect(page.getByText("What's new", { exact: true })).toBeVisible();
  await expect(page.getByText('Top Features', { exact: true })).toBeVisible();
  await expect(page.getByText('Playlist sorting popover', { exact: true })).toBeVisible();
  await expect(page.getByText('Search history persistence', { exact: true })).toBeVisible();
  await expect(page.getByText('Punjabi Beats', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/BitChord/i)).toHaveCount(0);

  await page.getByTestId('update-later-btn').click();
  await expect(page.getByTestId('update-modal-title')).toHaveCount(0);

  await page.evaluate(() => {
    const store = (globalThis as { __pbAppUpdate?: { setState: (next: unknown) => void } }).__pbAppUpdate;
    if (!store) throw new Error('__pbAppUpdate seam missing');
    store.setState({
      phase: {
        kind: 'downloading',
        info: {
          versionName: '2.4.0',
          apkUrl: 'https://example.test/PunjabiBeats-2.4.0.apk',
          apkName: 'PunjabiBeats-2.4.0.apk',
          releaseNotes: '- Live download progress\n- Smooth cancel action',
          sizeBytes: 10 * 1024 * 1024,
        },
        progress: 0.45,
        downloadedBytes: 4.5 * 1024 * 1024,
        totalBytes: 10 * 1024 * 1024,
      },
    });
  });

  await expect(page.getByTestId('update-modal-title')).toHaveText('Software Update');
  await expect(page.getByTestId('update-modal-status')).toContainText('Downloading Punjabi Beats 2.4.0');
  await expect(page.getByTestId('update-progress-fill')).toBeVisible();
  const fillBox = await page.getByTestId('update-progress-fill').boundingBox();
  expect(fillBox).not.toBeNull();
  expect(fillBox!.width).toBeGreaterThan(20);
  await expect(page.getByText('Live download progress', { exact: true })).toBeVisible();
  await page.getByTestId('update-cancel-btn').click();
  await expect(page.getByTestId('update-modal-title')).toHaveCount(0);

  await page.unroute('**/repos/armaansidhus69/punjabi-beats/releases/latest');
  await page.route('**/repos/armaansidhus69/punjabi-beats/releases/latest', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ tag_name: 'v1.0.0', body: '' }),
    }),
  );
  await page.getByTestId('settings-check-update').click();
  await expect(page.getByTestId('update-modal-status')).toContainText('up to date');
  await page.getByTestId('update-ok-btn').click();
  await expect(page.getByTestId('update-modal-title')).toHaveCount(0);

  await page.unroute('**/repos/armaansidhus69/punjabi-beats/releases/latest');
  await page.route('**/repos/armaansidhus69/punjabi-beats/releases/latest', (route) => route.abort('failed'));
  await page.getByTestId('settings-check-update').click();
  await expect(page.getByTestId('update-modal-title')).toHaveText('Software Update');
  await expect(page.getByTestId('update-modal-status')).not.toContainText('up to date');
  await expect(page.getByTestId('update-retry-btn')).toBeVisible();
  await page.getByTestId('update-cancel-btn').click();
  await expect(page.getByTestId('update-modal-title')).toHaveCount(0);
});

test('R3 & R5: Listen Together moved to Settings, removed from main screens, and desktop/TV viewport works', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Unexpected text node: . A text node cannot be a child')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.setViewportSize({ width: 1280, height: 720 });

  for (const route of ['/', '/explore', '/radio', '/library', '/search']) {
    await page.goto(route);
    await expect(page.getByTestId('home-jam-entry')).toHaveCount(0);
    await expect(page.getByTestId('settings-jam-entry')).toHaveCount(0);
    await expect(page.getByText(/Jam — Listen Together/)).toHaveCount(0);
  }

  await page.goto('/settings');
  await expect(page.getByTestId('settings-jam-entry')).toBeVisible();
  await expect(page.getByText('Jam — Listen Together', { exact: true })).toBeVisible();

  await page.evaluate(() => {
    const store = (globalThis as { __pbAppUpdate?: { setState: (next: unknown) => void } }).__pbAppUpdate;
    store?.setState({ phase: { kind: 'up_to_date', currentVersion: '1.0.0' } });
  });
  await expect(page.getByTestId('update-modal-title')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('update-modal-title')).toHaveCount(0);

  await page.getByTestId('settings-jam-entry').click();
  await expect(page).toHaveURL(/\/jam/);
  await expect(page.getByText('Jam together', { exact: true })).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('R4: Search history persists across reload, re-searches on tap, and supports item remove & clear all', async ({ page }) => {
  await page.goto('/search');
  const input = page.getByTestId('search-input');
  await expect(input).toBeVisible();

  await input.fill('Diljit');
  await input.press('Enter');
  await expect(input).toHaveValue('Diljit');
  await expect(page.getByText('Test Song', { exact: true }).first()).toBeVisible();

  await page.getByTestId('search-clear').click();
  await expect(page.getByTestId('search-history-section')).toBeVisible();
  await expect(page.getByTestId('search-history-item-0')).toContainText('Diljit');

  await page.getByText('AP Dhillon', { exact: true }).click();
  await expect(input).toHaveValue('AP Dhillon');
  await expect(page.getByText('Test Song', { exact: true }).first()).toBeVisible();

  // Clearing by editing input back to empty must also clean results and reveal Recent searches.
  await input.fill('');
  await expect(page.getByTestId('search-history-section')).toBeVisible();
  await expect(page.getByTestId('search-history-item-0')).toContainText('AP Dhillon');
  await expect(page.getByTestId('search-history-item-1')).toContainText('Diljit');

  await page.reload();
  await expect(page.getByTestId('search-history-section')).toBeVisible();
  await expect(page.getByTestId('search-history-item-0')).toContainText('AP Dhillon');
  await expect(page.getByTestId('search-history-item-1')).toContainText('Diljit');

  await page.getByTestId('search-history-item-1').click();
  await expect(page.getByTestId('search-input')).toHaveValue('Diljit');
  await expect(page.getByText('Test Song', { exact: true }).first()).toBeVisible();

  await page.getByTestId('search-clear').click();
  await expect(page.getByTestId('search-history-item-0')).toContainText('Diljit');
  await expect(page.getByTestId('search-history-item-1')).toContainText('AP Dhillon');

  await page.getByTestId('search-history-remove-0').click();
  await expect(page.getByTestId('search-history-item-0')).toContainText('AP Dhillon');
  await expect(page.getByTestId('search-history-item-1')).toHaveCount(0);

  await page.getByTestId('search-history-clear').click();
  await expect(page.getByTestId('search-history-section')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('search-history-section')).toHaveCount(0);
});
