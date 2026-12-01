/* 临时截图脚本：vite preview 起的 dist 站点，创角后逐页截图。 */
const { chromium } = require('playwright');
const path = require('node:path');

const BASE = 'http://127.0.0.1:4173';
const OUT = path.join(__dirname, '_shots');

const pages = [
  { file: 'p2-nav-nest.png', main: '蛊巢', sub: null },
  { file: 'p2-nav-nest-combo.png', main: '蛊巢', sub: '合击' },
  { file: 'p2-nav-expansion.png', main: '仙窍', sub: '道藏' },
  { file: 'p2-nav-base.png', main: '据点', sub: '构筑' },
  { file: 'p2-nav-foundation.png', main: '人物', sub: '道基' },
  { file: 'p2-nav-titles.png', main: '人物', sub: '道号' },
  { file: 'p2-nav-shinto.png', main: '仙窍', sub: '神道' },
];

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('wendao:theme', 'dark'));
  await page.goto(`${BASE}/play`, { waitUntil: 'networkidle' });
  const enter = page.getByRole('button', { name: '踏入仙途' });
  if (await enter.count()) {
    await page.locator('input').first().fill('青玄');
    await enter.click();
    await page.waitForTimeout(1200);
  }
  const nav = page.getByRole('navigation', { name: '游戏页面' });
  for (const item of pages) {
    await nav.getByRole('button', { name: item.main, exact: true }).click();
    await page.waitForTimeout(400);
    if (item.sub) {
      const outer = page.getByRole('navigation', { name: '当前分类' });
      const inner = page.getByRole('navigation', { name: '仙途分类' });
      const chips = (await outer.count()) ? outer : inner;
      await chips.getByRole('button', { name: item.sub, exact: true }).click();
      await page.waitForTimeout(600);
    }
    await page.screenshot({ path: path.join(OUT, item.file) });
    console.log(item.file, await page.locator('main.center-col').boundingBox());
  }
  await browser.close();
})();
