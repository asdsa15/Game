import { expect, test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 道伤清除：破境准备面板三路径与宗祠/器域可消去道伤', async ({ page }) => {
  await seedGame(page, {
    xRealm: 3,
    stones: 1000,
    bagMat: { heshenHua: 3, lanyouCao: 3 },
    breakScars: [
      { id: 'destiny', realm: 2 },
      { id: 'destiny', realm: 3 },
    ],
    benming: {
      form: 'sword',
      el: 'metal',
      name: '照影剑',
      tier: 4,
      xp: 0,
      dmg: 0,
      temper: 100,
      domain: 1,
      domainXp: 40,
      scar: 0,
    },
  });
  await page.goto('/play');

  await page.getByTestId('open-break').click();
  const scarPanel = page.getByTestId('break-scar-panel');
  await expect(scarPanel).toBeVisible();
  await expect(scarPanel).toContainText('2 / 3 道');

  const clearPill = page.getByTestId('clear-scar-pill');
  await expect(clearPill).toBeEnabled();
  await clearPill.click();
  await expect(scarPanel).toContainText('1 / 3 道');
  await page.getByRole('button', { name: '关闭' }).click();

  await gameNav(page, 'companions');
  const natalClear = page.getByTestId('benming-clear-scar');
  await expect(natalClear).toBeEnabled();
  await natalClear.click();
  await expect(natalClear).toHaveCount(0);
});

test('@smoke 神道三关与双修混选：立愿/显圣/受敕三关与神性累积', async ({ page }) => {
  await seedGame(page, {
    cultivation: 'both',
    xRealm: 1,
    xStage: 8,
    xiuwei: 150,
    pillar: 1,
    piety: 1.6,
    root: 'true_',
    rootEls: ['water'],
    gongfa: ['juqi'],
    daogong: 'juqi',
    benming: {
      form: 'sword',
      el: 'metal',
      name: '照影剑',
      tier: 1,
      xp: 0,
      dmg: 0,
      temper: 100,
      domain: 0,
      domainXp: 0,
      scar: 0,
    },
    daoyin: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }, { id: 'd4' }],
    fate: { id: 'tianming', name: '天命' },
    shenxingPoints: 20,
    trib: null,
    breakRitual: null,
    rngState: 1,
  });
  await page.goto('/play');

  await page.getByTestId('open-break').click();
  await page.getByTestId('break-confirm').click();

  const foundation = page.getByTestId('break-phase-foundation');
  await expect(foundation).toBeVisible();
  await page.getByTestId('break-path-shen').click();
  await expect(foundation).toContainText('折抵「练气九层」');
  await page.getByTestId('break-phase-advance').click();

  await expect(page.getByTestId('trib-confirm-shen')).toBeVisible();
  await page.getByTestId('trib-confirm-shen').click();

  await expect(page.getByTestId('settle-path-shen')).toBeVisible();
  await page.getByTestId('settle-path-shen').click();
  await page.getByTestId('destiny-steady').click();
  await page.getByTestId('ritual-continue').click();

  const afterBreak = page.getByTestId('after-break-complete');
  await expect(afterBreak).toBeVisible();
  for (let i = 0; i < 3 && (await afterBreak.isVisible()); i += 1) {
    await afterBreak.click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await gameNav(page, 'shinto');
  await expect(page.locator('.ap-facts')).toContainText('35 / 100');
});

test('@smoke 邪祀两幕与淫祀之殇：立邪祀触发第一幕并经祀部缉拿达成 yinsi 结局', async ({ page }) => {
  await seedGame(page, {
    cultivation: 'shen',
    karma: 260,
    xianghuo: 500,
    stones: 1000,
    flags: {},
  });
  await page.goto('/play');
  await gameNav(page, 'shinto');

  await page.getByRole('button', { name: '燃起血香' }).click();
  await expect(page.getByTestId('xiesi-act-panel')).toBeVisible();
  await page.getByTestId('xiesi-act-ack').click();

  await page.getByRole('button', { name: '以业抗劫' }).click();
  await expect(page.getByTestId('xiesi-act-panel')).toBeVisible();
  await page.getByTestId('xiesi-act-ack').click();

  // 推进一月触发祀部缉拿
  await gameNav(page, 'actions');
  await page.getByTestId('cultivate-span-month').click();
  await page.getByTestId('cultivate-go').click();

  await expect(page.getByTestId('yinsi-arrest-panel')).toBeVisible();
  await page.getByTestId('yinsi-surrender').click();
  await expect(page.locator('.ending-card')).toContainText('淫祀之殇');
});
