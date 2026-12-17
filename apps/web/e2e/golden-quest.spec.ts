import { expect, test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';

/**
 * F19 委托：据点页的「案头之事」。
 *
 * 进度只读既有状态（境界 / 击杀 / 历练 / 足迹），所以这里直接用 seedGame 造进度，
 * 再验"未完成不可领、完成可领、领过不再出现在可领列表"。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 委托面板列出案头之事，并按真实进度判定可否领取', async ({ page }) => {
  await seedGame(page, {
    place: 'qingyue',
    xRealm: 2,
    tally: { kill: 10, places: { qingyue: 1 } },
  });
  await page.goto('/play');
  await gameNav(page, 'build');
  await page.getByTestId('quest-drawer-open').click();

  const panel = page.getByTestId('quest-panel');
  await expect(panel).toBeVisible();

  // 击杀 10 → 「十步一人」可领；「血未曾干」（30 杀）仍不可领。
  await expect(panel.getByTestId('quest-progress-q_kill_ten')).toHaveText('10 / 10');
  await expect(panel.getByTestId('quest-claim-q_kill_ten')).toBeEnabled();
  await expect(panel.getByTestId('quest-claim-q_kill_thirty')).toBeDisabled();
});

test('@smoke 领取委托后按钮消失、进入已了之事', async ({ page }) => {
  await seedGame(page, { place: 'qingyue', xRealm: 2, tally: { kill: 10 } });
  await page.goto('/play');
  await gameNav(page, 'build');
  await page.getByTestId('quest-drawer-open').click();

  const panel = page.getByTestId('quest-panel');
  const claim = panel.getByTestId('quest-claim-q_kill_ten');
  await expect(claim).toBeEnabled();
  await claim.click();

  // 领取后该条从"活跃"列表移出，仍可在已了之事里看到。
  await expect(panel.getByTestId('quest-claim-q_kill_ten')).toHaveCount(0);
  await expect(panel.getByText('已了之事')).toBeVisible();
});
