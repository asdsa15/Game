import { expect, test } from '@playwright/test';
import { actionCard, gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke Feat-3 战术时钟双游标：开战即显示此刻/我方/敌方三游标', async ({ page }) => {
  await seedGame(page, { body: 'sword', root: 'heaven', rootEls: ['metal'] });
  await page.goto('/play');
  await actionCard(page, 'start-combat').click();

  const clock = page.getByTestId('combat-clock-bar');
  await expect(clock).toBeVisible();
  // 三游标按机器键断言（文案随视觉改版变动，不作为交互契约）。
  await expect(clock.getByTestId('combat-clock-now')).toHaveCount(1);
  await expect(clock.getByTestId('combat-clock-me')).toHaveCount(1);
  await expect(clock.getByTestId('combat-clock-foe')).toHaveCount(1);
});

test('@smoke Feat-3 历练累计星数：达门槛后一键领取并落账', async ({ page }) => {
  await seedGame(page, {
    stones: 100,
    flags: {
      'trial:star:trial_qy_yejing': 1,
      'trial:star:trial_qy_luoyan': 1,
      'trial:star:trial_qy_yaowang': 1,
      'trial:star:trial_ny_fentian': 1,
      'trial:star:trial_ny_yanmai': 1,
    },
  });
  await page.goto('/play');
  await gameNav(page, 'levels');

  // 里程碑区默认收起（单屏减滚动），领奖前先展开。
  await page.getByTestId('trial-milestone-toggle').click();
  const card = page.getByTestId('trial-milestone-stars_5');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-claimed', 'false');
  await page.getByTestId('trial-milestone-claim-stars_5').click();
  await expect(card).toHaveAttribute('data-claimed', 'true');
  await expect(page.getByTestId('trial-milestone-claim-stars_5')).toHaveCount(0);
});

test('@smoke Feat-3 神性人间修正与四司差事：人物卡显示 90%，差事可遣可召', async ({ page }) => {
  await seedGame(page, {
    cultivation: 'shen',
    followers: 900,
    piety: 1.6,
    shenxingPoints: 80,
    xianghuo: 5000,
    merit: 500,
    miaoUp: { order: { rank: 3 } },
  });
  await page.goto('/play');

  await gameNav(page, 'foundation');
  const mortal = page.getByTestId('shenxing-mortal');
  await expect(mortal).toBeVisible();
  await expect(mortal).toContainText('90%');

  await gameNav(page, 'shinto');
  const duty = page.getByTestId('tianjiang-duty-xuan_tan');
  await expect(duty).toHaveAttribute('data-duty', 'idle');
  await duty.click();
  await expect(page.getByTestId('tianjiang-duty-xuan_tan')).toHaveAttribute('data-duty', 'active');
  await page.getByTestId('tianjiang-duty-xuan_tan').click();
  await expect(page.getByTestId('tianjiang-duty-xuan_tan')).toHaveAttribute('data-duty', 'idle');
});
