import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173';
mkdirSync('C:/Users/armaa/AppData/Local/Temp/pb_home', { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(6000); // let home feed load
await page.screenshot({ path: 'C:/Users/armaa/AppData/Local/Temp/pb_home/1_home.png', fullPage: false });
await page.mouse.wheel(0, 760);
await page.waitForTimeout(600);
await page.screenshot({ path: 'C:/Users/armaa/AppData/Local/Temp/pb_home/2_home_mid.png' });
await page.mouse.wheel(0, 950);
await page.waitForTimeout(600);
await page.screenshot({ path: 'C:/Users/armaa/AppData/Local/Temp/pb_home/3_home_low.png' });
await browser.close();
console.log('done');
