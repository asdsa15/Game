import { expect, test } from '@playwright/test';
import { PLAY_TABS, MAIN_TABS, type PlayTab } from '../src/play-tabs';
import { gameNav, prepareGuest, seedGame } from './support';

/**
 * B4 按钮宽验收（§4.2 第2条）：≥1081 桌面视口下，无 >240px 单功能按钮，
 * 无通栏按钮 / 输入 / 分段（移动端豁免，本测试只在 1440 桌面视口跑）。
 * 遍历全部 21 页签的可交互控件宽度。
 */

const VIEWPORT = { width: 1440, height: 900 };
const MAX_BUTTON = 240;
const MAX_FIELD = 320;
// G2：分段控件整组 ≤360；G1：卡片容器 ≤340（action-card/bcard/节点卡本身是 button 元素但属卡片）。
const MAX_SEGMENT = 360;
const CARD_PATTERN =
  /(action-card|bcard|bm-node|node-card|qp-card|gp-card|ru-relic|cp-card|stat-cell|wd-item|ac-combat-row)\b/;

const ALL_TABS = MAIN_TABS.flatMap((main) => PLAY_TABS[main].map((t) => t.id)) as PlayTab[];

test.describe.configure({ mode: 'serial' });

for (const tab of ALL_TABS) {
  test(`页签 ${tab} 控件宽度合规（≥1081 桌面）`, async ({ page }) => {
    await page.setViewportSize(VIEWPORT);
    await prepareGuest(page);
    await seedGame(page, { place: 'qingyue' });
    await page.goto('/play');
    await expect(page.getByTestId('nav-main')).toBeVisible();
    await gameNav(page, tab);
    await expect(page.locator('.tab-page').first()).toBeVisible();

    const offenders = await page.evaluate(
      ([maxBtn, maxField, maxSegment, cardPattern]) => {
        const scope = document.querySelector('.tab-page');
        if (!scope) return [];
        const cardRe = new RegExp(cardPattern);
        const bad: string[] = [];
        const label = (el: Element) => {
          const cls = (el.className || el.tagName).toString().slice(0, 28);
          const txt = (el.textContent || '').trim().slice(0, 12);
          return `${cls}(${Math.round(el.getBoundingClientRect().width)})"${txt}"`;
        };
        const isCard = (el: Element) => cardRe.test((el.className || '').toString());
        // 单功能按钮：可见可点击 button；卡片容器（action-card/bcard 等本身是 button）按 G1 ≤340 豁免。
        for (const el of scope.querySelectorAll('button')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          if (isCard(el)) {
            if (r.width > 340) bad.push(`card>${label(el)}`);
            continue;
          }
          if (r.width > maxBtn) bad.push(`button>${label(el)}`);
        }
        // 输入 / 分段 / select：分段控件按 G2 ≤360，其它输入 ≤320。
        for (const el of scope.querySelectorAll('input, select, [role="radiogroup"], .segmented')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const isSegment =
            el.matches('[role="radiogroup"], .segmented') ||
            /(seg|segment|stepper|chiprow)/i.test((el.className || '').toString());
          const cap = isSegment ? maxSegment : maxField;
          if (r.width > cap) bad.push(`field>${label(el)}`);
        }
        return bad.slice(0, 8);
      },
      [MAX_BUTTON, MAX_FIELD, MAX_SEGMENT, CARD_PATTERN.source],
    );

    expect(offenders).toEqual([]);
  });
}
