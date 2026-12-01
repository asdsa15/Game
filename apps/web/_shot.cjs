/* 临时截图脚本：vite preview 起的 dist 站点，创角后逐页截图。 */
const { chromium } = require('playwright');
const path = require('node:path');

const BASE = 'http://127.0.0.1:4173';
const OUT = path.join(__dirname, '_shots');

const pages = [
  { file: 'p3-actions.png', main: '历练', sub: '行事' },
  { file: 'p3-craft.png', main: '炼艺', sub: '百工' },
  { file: 'p3-build.png', main: '据点', sub: '构筑' },
  { file: 'p3-cave.png', main: '据点', sub: '福地' },
  { file: 'p3-relations.png', main: '据点', sub: '人事' },
  { file: 'p3-dungeon.png', main: '历练', sub: '秘境' },
  { file: 'p3-chronicle.png', main: '据点', sub: '纪事' },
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
      // 只有一个子页签时不渲染子导航，直接视为已在目标页。
      if (await outer.count()) {
        const chip = outer.getByRole('button', { name: item.sub, exact: true });
        if (await chip.count()) {
          await chip.click();
          await page.waitForTimeout(600);
        }
      } else {
        console.log(`[skip-sub] ${item.sub}（无子导航，当前页即目标）`);
      }
    }
    if (item.gp) {
      const gpTabs = page.getByRole('navigation', { name: '玩法分类' });
      const chip = gpTabs.getByRole('button', { name: item.gp, exact: true });
      if (await chip.count()) {
        await chip.click();
        await page.waitForTimeout(600);
      }
      const spots = page.locator('#gp-spots-title');
      if (await spots.count()) {
        await spots.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
      }
    }
    if (item.file === 'p3-dungeon.png') {
      const art = page.locator('.dungeon-region-art');
      if (await art.count()) {
        await art.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
      }
    }
    await page.screenshot({ path: path.join(OUT, item.file), fullPage: true });
    console.log(item.file, await page.locator('main.center-col').boundingBox());
  }
  await browser.close();
})();
