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
  await page.getByText('Chill', { exact: true }).click();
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

  // Jam screen: menu, create-room flow with a mocked Jam server.
  await page.goto('/jam');
  await expect(page.getByText('Jam', { exact: true }).first()).toBeVisible();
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
      const parsed = JSON.parse(String(data)) as { type: string; payload?: { text?: string } };
      if (parsed.type === 'join_room' || parsed.type === 'create_room') client.send(JSON.stringify(syncState));
      if (parsed.type === 'send_chat') {
        const text = parsed.payload?.text ?? '';
        if (text === 'echo-pal') {
          client.send(JSON.stringify({ type: 'chat_message', payload: { id: 'm1', user_id: 'usr_other', user_name: 'Pal', is_host: false, text: 'Hi from Pal', timestamp: Date.now() } }));
        }
      }
    });
  });
  await page.getByTestId('jam-join').click();
  await expect(page.getByTestId('jam-room-code')).toHaveText('WAVE88');
  await expect(page.getByTestId('jam-play-pause')).toBeVisible();
  await page.getByTestId('jam-chat-input').fill('Hello room');
  await page.getByTestId('jam-chat-send').click();
  await expect.poll(() => sent.some((d) => d.includes('"send_chat"') && d.includes('Hello room'))).toBe(true);
  await page.getByTestId('jam-chat-input').fill('echo-pal');
  await page.getByTestId('jam-chat-send').click();
  await expect(page.getByText('Hi from Pal')).toBeVisible();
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
