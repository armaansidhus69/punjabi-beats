import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173';
mkdirSync('C:/Users/armaa/AppData/Local/Temp/pb_detail', { recursive: true });

const mkSong = (i) => ({
  id: `song-${i}`,
  title: i === 0 ? 'Born Free' : i === 1 ? 'Golden' : i === 2 ? 'Taur Vehm Fire' : i === 3 ? 'Kutt Maar' : i === 4 ? 'Slap Up' : `Track ${i + 1}`,
  artist: i < 3 ? 'Ranjit Bawa, Black Virus' : i === 3 ? 'Zafar' : i === 4 ? 'Fateh Shergill, Bandzo3rd' : 'Test Artist',
  artwork: '',
  duration: 150 + i * 17,
});

const seed = {
  state: {
    likes: [],
    recent: [],
    playlists: [{ id: 'pl-1', name: 'Born Free', songs: Array.from({ length: 40 }, (_, i) => mkSong(i)) }],
  },
  version: 0,
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.addInitScript((v) => localStorage.setItem('pb-library', JSON.stringify(v)), seed);
await page.goto(BASE, { waitUntil: 'networkidle' });

// open Library tab
await page.getByTestId('tab-library').click().catch(async () => { await page.getByText('Library', { exact: true }).first().click(); });
await page.waitForTimeout(600);
await page.getByTestId('playlist-tile-pl-1').click({ timeout: 10000 });
await page.waitForTimeout(900);
await page.screenshot({ path: 'C:/Users/armaa/AppData/Local/Temp/pb_detail/1_detail.png' });

// menu
await page.getByTestId('detail-menu-toggle').click({ timeout: 10000 });
await page.waitForTimeout(500);
await page.screenshot({ path: 'C:/Users/armaa/AppData/Local/Temp/pb_detail/2_menu.png' });
await page.getByTestId('detail-menu-playnext').click({ timeout: 10000 });
await page.waitForTimeout(500);

// search
await page.getByTestId('detail-search-toggle').click({ timeout: 10000 });
await page.waitForTimeout(600);
await page.getByTestId('detail-search-input').fill('Golden', { timeout: 10000 });
await page.waitForTimeout(500);
await page.screenshot({ path: 'C:/Users/armaa/AppData/Local/Temp/pb_detail/3_search.png' });

await browser.close();
console.log('done');
