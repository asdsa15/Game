const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const FILE = 'file:///C:/Users/asus/Desktop/%E5%BC%80%E5%8F%91%E6%9D%BF/DSH/03_v6.2_%E4%BB%99%E9%81%93%E4%B8%BA%E4%B8%BB/apps/web/dist/index.html';
const OUT = path.resolve(__dirname, '_shots');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const routes = [
  { name: 'play', hash: '#/play' },
  { name: 'login', hash: '#/login' },
  { name: 'home', hash: '#/home' },
];

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:\\Users\\asus\\AppData\\Local\\ms-playwright\\chromium_headless_shell-1255\\chrome-headless-shell-win64\\chrome-headless-shell.exe',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

  for (const r of routes) {
    try {
      await page.goto(FILE + r.hash, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: path.join(OUT, r.name + '.png'), fullPage: false });
      console.log('OK', r.name, await page.title());
    } catch (e) {
      console.log('FAIL', r.name, String(e).slice(0, 200));
    }
  }
  await browser.close();
  console.log('DONE');
})();
