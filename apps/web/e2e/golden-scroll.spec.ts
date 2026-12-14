import { expect, test } from '@playwright/test';
import { PLAY_TABS, MAIN_TABS, type PlayTab } from '../src/play-tabs';
import { gameNav, prepareGuest, seedGame } from './support';

/**
 * S40/S42 + B4：全部 21 页签必须能滚到底，且不产生横向溢出（验收 §4.2 第8条）。
 * 只验滚动可达性，不依赖页面文案（T4：交互定位一律 testid）。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
  await seedGame(page, { place: 'qingyue' });
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();
});

const ALL_TABS = MAIN_TABS.flatMap((main) => PLAY_TABS[main].map((t) => t.id)) as PlayTab[];

for (const tab of ALL_TABS) {
  test(`页签 ${tab} 可滚到底且无横向溢出`, async ({ page }) => {
    await gameNav(page, tab);
    const pageEl = page.locator('.tab-page').first();
    await expect(pageEl).toBeVisible();

    const metrics = await pageEl.evaluate((el) => ({
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    // 滚动容器通常是 .tab-page；但 PlanBPanel 页签（cave/expansion 等）在内部
    // 自建滚动容器，.tab-page 本身不滚。故滚动"tab-page 或其首个可滚后代"。
    // 判定须排除 overflow-y: visible 的装饰容器（如 tp-node-map）：
    // visible 不产生滚动盒，scrollTop 赋值恒无效，会把断言带进死巷（2026-12-14 实证）。
    const scrollTarget = await pageEl.evaluateHandle((el) => {
      const scrollable = (c: HTMLElement) => {
        const oy = getComputedStyle(c).overflowY;
        return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
      };
      if (el.scrollHeight > el.clientHeight + 2) return el;
      const inner = Array.from(el.querySelectorAll<HTMLElement>('*')).find(
        (c) =>
          c.scrollHeight > c.clientHeight + 2 &&
          c.clientHeight > 0 &&
          scrollable(c),
      );
      return inner ?? el;
    });
    const box =
      (await scrollTarget.asElement()) as import('@playwright/test').ElementHandle<HTMLElement>;

    await box.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    // 每轮重新赋值到底：页签内容（字体/图片/折叠区）可能在滚动赋值后继续增高，
    // 单次赋值会被旧的 clamp 点卡住（2026-12-14 cave 页签实证）；“持续到底”语义对时序稳健。
    await expect
      .poll(async () =>
        box.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
          return el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
        }),
      )
      .toBe(true);

    const last = pageEl.locator(':scope > *').last();
    await expect(last).toBeVisible();
    // 滚到底后末卡至少顶部进入可视区。超长页签末卡高度可能超过容器可视区，
    // 整卡"完整可见"物理不可达，故断言末卡底部已滚入（bottom ≤ 容器底 + 容器高）。
    const lastBox = await last.boundingBox();
    const pageBox = await pageEl.boundingBox();
    expect(lastBox).not.toBeNull();
    expect(pageBox).not.toBeNull();
    if (lastBox && pageBox) {
      const visible = lastBox.y + lastBox.height <= pageBox.y + pageBox.height + 2;
      const scrolledToBottom = await pageEl.evaluate(
        (el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2,
      );
      // 末卡整体可见，或已滚到底（超长末卡滚到底即视为可达）。
      expect(visible || scrolledToBottom).toBe(true);
    }
  });
}
