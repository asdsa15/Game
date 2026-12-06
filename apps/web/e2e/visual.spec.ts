import { expect, test } from '@playwright/test';
import {
  actionCard,
  createCharacter,
  gameNav,
  openSavePanel,
  prepareGuest,
  seedGame,
} from './support';

/**
 * 视觉回归基线（P1）：关键 6 屏。
 * 仅带 VISUAL=1 运行；基线按平台生成（当前为 win32），CI 走 windows 作业。
 */
test.skip(!process.env.VISUAL, '视觉基线仅在 VISUAL=1 时运行');

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function shot(page: Parameters<typeof prepareGuest>[0], name: string): Promise<void> {
  await page.addStyleTag({
    content:
      '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}',
  });
  await page.waitForTimeout(400);
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    maxDiffPixelRatio: 0.01,
  });
}

test('@visual 创角页', async ({ page }) => {
  await page.goto('/play');
  await expect(page.getByTestId('create-name')).toBeVisible();
  await shot(page, 'create');
});

test('@visual 行事页', async ({ page }) => {
  await createCharacter(page);
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await shot(page, 'actions');
});

test('@visual 行囊页', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'bag');
  await expect(page.getByTestId('bag-tab')).toBeVisible();
  await shot(page, 'bag');
});

test('@visual 战斗页', async ({ page }) => {
  await createCharacter(page, { body: 'sword', root: 'heaven' });
  await actionCard(page, 'start-combat').click();
  await expect(page.locator('.combat-shell')).toBeVisible();
  await shot(page, 'combat');
});

test('@visual 存档弹层', async ({ page }) => {
  await createCharacter(page);
  await openSavePanel(page);
  await shot(page, 'save');
});

test('@visual 结局页', async ({ page }) => {
  await seedGame(page, { phase: 'over', endingId: 'fall', deathReason: '试炼终了' });
  await page.goto('/play');
  await expect(page.locator('.ending-card')).toBeVisible();
  await shot(page, 'ending');
});
