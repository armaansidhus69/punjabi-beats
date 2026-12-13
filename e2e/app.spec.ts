import { test, expect, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gJ+4bJQGAAAAABJRU5ErkJggg==',
  'base64',
);

async function mockWebApp(page: Page) {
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
    route.fulfill({ contentType: 'audio/wav', body: Buffer.alloc(44) }),
  );
}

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

  await page.goto('/lyrics');
  await expect(page.getByText(/NO_TRACK|Test Song/).first()).toBeVisible();
  await screenshot(page, 'lyrics');

  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
});

test('mini player opens above the dock and Settings persist', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByText('Settings', { exact: true }).first()).toBeVisible();

  await page.getByTestId('settings-style-bitchord').click();
  await page.getByTestId('settings-autodj-toggle').click();
  await page.reload();
  await expect(page.getByTestId('settings-style-bitchord')).toBeVisible();
  const persisted = await page.evaluate(() => ({
    ui: JSON.parse(localStorage.getItem('pb-ui') || '{}'),
    player: JSON.parse(localStorage.getItem('pb-player') || '{}'),
  }));
  expect(persisted.ui.state?.mode).toBe('bitchord');
  expect(persisted.player.state?.autoplay).toBe(false);

  await page.goto('/');
  await page.getByText('Test Song', { exact: true }).first().click();
  const mini = page.getByTestId('mini-player');
  await expect(mini).toBeVisible();

  const box = await mini.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  await page.goto('/settings');
  await page.getByTestId('settings-style-glass').click();
  await page.goto('/');
  await page.getByText('Test Song', { exact: true }).first().click();
  await expect(mini).toBeVisible();
  await screenshot(page, 'mini-glass');

  await page.goto('/settings');
  await page.getByTestId('settings-style-bitchord').click();
  await page.goto('/');
  await page.getByText('Test Song', { exact: true }).first().click();
  await expect(mini).toBeVisible();
  await screenshot(page, 'mini-bitchord');

  await page.getByTestId('mini-player-open').click();
  await expect(page.getByTestId('bitchord-full-player')).toBeVisible();
  await page.getByTestId('bitchord-seek-10').evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByText(/01:30|1:30/)).toBeVisible();
  await page.getByText('[\\/]', { exact: true }).click();
  const progressWidth = await page.getByTestId('mini-player-progress-fill').evaluate((el) =>
    el.getBoundingClientRect().width,
  );
  expect(progressWidth).toBeGreaterThan(0);

  await page.getByTestId('mini-player-toggle').click();
  await expect(page.getByTestId('mini-player-toggle')).toBeVisible();
  await page.getByTestId('mini-player-open').click();
  await expect(page.getByText('[BITCHORD_DECK_v2]', { exact: true })).toBeVisible();
  await screenshot(page, 'full-player');
});
