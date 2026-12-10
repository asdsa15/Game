import { expect, test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 本命合道后展示器域卡片并可执行器劫预兆与渡劫', async ({ page }) => {
  await seedGame(page, {
    xRealm: 4,
    benming: {
      form: 'sword',
      el: 'metal',
      name: '照影剑',
      tier: 4,
      xp: 0,
      dmg: 0,
      temper: 100,
      domain: 0,
      domainXp: 100,
      scar: 0,
    },
    bagMat: { tianQueJin: 5 },
    rngState: 1,
  });
  await page.goto('/play');
  await gameNav(page, 'companions');

  const card = page.getByTestId('benming-domain-card');
  await expect(card).toBeVisible();
  const trialBtn = page.getByTestId('benming-trial');
  const domainBtn = page.getByTestId('benming-domain');
  await expect(trialBtn).toBeEnabled();
  await expect(domainBtn).toBeEnabled();

  await trialBtn.click();
  await domainBtn.click();
  await expect(card).toContainText(/器域 [01] \/ 3/);
});

test('@smoke 兽苑统一收纳灵虫、合击与主战灵兽并可切换', async ({ page }) => {
  await seedGame(page, {
    barn: [{ id: 'jiaolong', name: '蛟', el: 'water', bond: 60, power: 1, evol: 1 }],
    warBeast: 0,
  });
  await page.goto('/play');
  await gameNav(page, 'spirits');

  const nav = page.getByRole('navigation', { name: '仙途分类' });
  await expect(nav.getByRole('button')).toHaveCount(3);
  await nav.getByTestId('panel-chip-warBeasts').click();
  const warPanel = page.getByTestId('war-beast-panel');
  await expect(warPanel).toBeVisible();
  await expect(warPanel).toContainText('蛟');

  await nav.getByTestId('panel-chip-spirits').click();
  await expect(page.getByTestId('war-beast-panel')).toHaveCount(0);
});

test('@smoke 宗门归入据点独立页签且家族展示月产预览与项目动工', async ({ page }) => {
  await seedGame(page, {
    stones: 5000,
    clan: {
      name: '李',
      lv: 1,
      pop: 120,
      luck: 100,
      ident: 'di',
      rules: ['noKill'],
      founded: 1,
      ind: { farm: 40, work: 20, trade: 0, study: 20 },
      elder: 'shou',
      projects: {},
    },
  });
  await page.goto('/play');

  await gameNav(page, 'sect');
  await expect(page.getByRole('heading', { name: '宗门', exact: true })).toBeVisible();

  await gameNav(page, 'craft');
  await expect(page.getByTestId('panel-tab-sect')).toHaveCount(0);

  await gameNav(page, 'family');
  const family = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(family).toContainText('预计月产');
  await expect(family).toContainText('灵石 +');
  await expect(family.getByRole('button', { name: '动工' }).first()).toBeEnabled();
});
