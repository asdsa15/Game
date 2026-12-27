import { expect, test } from '@playwright/test';
import { npcLifeStateOf } from '@wendao/core';
import { createCharacter, gameNav, openSavePanel, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke Feat-5 故人自主生命线：近况可推演、探听后落盘', async ({ page }) => {
  const turn = Array.from({ length: 60 }, (_, index) => index + 18).find(
    (value) => npcLifeStateOf('luzhiwei', value) === 'secluded',
  );
  expect(turn).toBeTruthy();

  await seedGame(page, {
    turn,
    npcs: { luzhiwei: { met: true, fav: 12, name: '陆知微' } },
  });
  await page.goto('/play');

  await gameNav(page, 'relations');
  const link = page.getByTestId('link-social');
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.locator('.social-modal')).toBeVisible();

  const card = page.getByTestId('npc-luzhiwei');
  await expect(card).toHaveAttribute('data-life', 'secluded');
  await expect(card).toHaveAttribute('data-life-saved', '');

  await page.getByTestId('npc-life-sync').click();
  await expect(card).toHaveAttribute('data-life-saved', 'secluded');
});

test('@smoke Feat-5B 多幕事件链：引子→追踪→斗法逐幕推进', async ({ page }) => {
  await seedGame(page, { stones: 100 });
  await page.goto('/play');
  await gameNav(page, 'actions');

  const progress = page.getByTestId('chain-progress');
  // 旧档（无 storyRules v2 标记）走 EventChainCard，入口为统一的 StoryCard 选项 chain-start。
  await expect(page.getByTestId('chain-start')).toBeVisible();
  await page.getByTestId('chain-start').click();
  await expect(progress).toContainText('第 1 / 4 幕');

  await page.getByTestId('chain-advance').click();
  await expect(progress).toContainText('第 2 / 4 幕');
  await page.getByTestId('chain-advance').click();
  await expect(progress).toContainText('第 3 / 4 幕');

  await page.getByTestId('chain-fight').click();
  await expect(page.locator('.combat-shell')).toBeVisible();
});

test('@smoke Feat-5C 前世留影：人物页可发起切磋并进入斗法', async ({ page }) => {
  await seedGame(page, {
    stones: 100,
    flags: { pastShadow: { name: '旧我', realmName: '练气', power: 20, at: 1 } },
  });
  await page.goto('/play');
  await gameNav(page, 'foundation');

  const card = page.getByTestId('past-shadow');
  await expect(card).toBeVisible();
  await page.getByTestId('past-shadow-spar').click();
  await expect(page.locator('.combat-shell')).toBeVisible();
});

test('@smoke Feat-5C 前世留影：WDS2 存档码可录为本世留影', async ({ page }) => {
  await seedGame(page, { stones: 100, name: '旧我', xRealm: 2 });
  await page.goto('/play');

  const savePanel = await openSavePanel(page);
  await page.getByTestId('save-export').click();
  await expect(page.getByTestId('save-code')).toHaveValue(/^WDS2\./);
  await page.getByTestId('save-shadow').click();
  await expect(savePanel.getByRole('status')).toContainText('已录下');
  await savePanel.getByRole('button', { name: '关闭弹窗', exact: true }).click();

  await gameNav(page, 'foundation');
  const card = page.getByTestId('past-shadow');
  await expect(card).toBeVisible();
  await expect(card).toContainText('筑基');
});

test('@smoke Feat-5C 二周目道痕：创角页承接前世结局，领取后清除本机道痕', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'wendao.inheritance.v1',
      JSON.stringify({ ending: '兵解', name: '旧我', at: 1 }),
    );
  });
  await page.goto('/play');

  const card = page.getByTestId('inherit-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('inherit-accept')).toBeChecked();

  await createCharacter(page, { name: '承痕者' });
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('wendao.inheritance.v1')))
    .toBeNull();
});
