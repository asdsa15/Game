import { expect, test, type Page } from '@playwright/test';
import {
  createCharacter,
  cultivate,
  gameNav,
  openBreakPreparation,
  prepareGuest,
  seedGame,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

async function lastCommand(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const parsed = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
    const commands = parsed.commands ?? [];
    return commands[commands.length - 1];
  });
}

/** 行囊模态入口已在 B3 收口撤下，按 ModalHost 原约定直接走 modal store 验证挂载。 */
async function openModalFromStore(page: Page, id: string): Promise<void> {
  await page.evaluate((modalId) => {
    const host = document.querySelector('#app') as unknown as {
      __vue_app__?: {
        config: {
          globalProperties: {
            $pinia?: { _s: Map<string, { open(id: string): void }> };
          };
        };
      };
    };
    host.__vue_app__?.config.globalProperties.$pinia?._s.get('modals')?.open(modalId);
  }, id);
}

test('八个工具弹层均能由原入口打开，关闭后回到原页', async ({ page }) => {
  await createCharacter(page);

  await openModalFromStore(page, 'bag');
  const bag = page.getByTestId('dialog-bag');
  await expect(bag).toBeVisible();
  await expect(bag.getByTestId('bag-tray')).toBeVisible();
  await bag.getByTestId('modal-close').click();
  await expect(bag).toHaveCount(0);
  await expect(page.getByTestId('cultivate-card')).toBeVisible();

  await page.getByTestId('link-world-map').click();
  const map = page.getByTestId('dialog-map');
  await expect(map).toBeVisible();
  await map.getByTestId('modal-close').click();
  await expect(map).toHaveCount(0);
  await expect(page.getByTestId('link-world-map')).toBeVisible();

  await page.getByTestId('link-encounter').click();
  const encounter = page.getByTestId('dialog-encounter');
  await expect(encounter).toBeVisible();
  await encounter.getByTestId('modal-close').click();
  await expect(encounter).toHaveCount(0);

  await page.getByTestId('open-save').click();
  const save = page.getByTestId('dialog-save');
  await expect(save).toBeVisible();
  await save.getByTestId('modal-close').click();
  await expect(save).toHaveCount(0);

  const preparation = await openBreakPreparation(page);
  await expect(preparation).toBeVisible();
  await expect(preparation.getByTestId('break-confirm')).toBeVisible();
  await preparation.getByTestId('modal-close').click();
  await expect(preparation).toHaveCount(0);

  await gameNav(page, 'craft');
  await page.getByTestId('link-arts').click();
  const arts = page.getByTestId('dialog-arts');
  await expect(arts).toBeVisible();
  await arts.getByTestId('modal-close').click();
  await expect(arts).toHaveCount(0);
  await expect(page.getByTestId('link-arts')).toBeVisible();

  await gameNav(page, 'relations');
  await page.getByTestId('link-social').click();
  const social = page.getByTestId('dialog-social');
  await expect(social).toBeVisible();
  await social.getByTestId('modal-close').click();
  await expect(social).toHaveCount(0);
  await expect(page.getByTestId('link-social')).toBeVisible();

  await gameNav(page, 'chronicle');
  await page.getByTestId('chronicle-read').click();
  const chronicle = page.getByTestId('dialog-chronicle');
  await expect(chronicle).toBeVisible();
  await chronicle.getByTestId('modal-close').click();
  await expect(chronicle).toHaveCount(0);
  await expect(page.getByTestId('chronicle-tab-log')).toBeVisible();
});

test('跨大境立基推进到天劫单途并显示渡劫成功率', async ({ page }) => {
  await seedGame(page, {
    cultivation: 'xian',
    xRealm: 1,
    xStage: 8,
    xiuwei: 150,
    holdEvent: false,
    trib: null,
    breakRitual: null,
  });
  await page.goto('/play');
  const preparation = await openBreakPreparation(page);
  await preparation.getByTestId('break-confirm').click();

  const foundation = page.getByTestId('break-phase-foundation');
  await expect(foundation).toBeVisible();
  await foundation.getByTestId('break-phase-advance').click();

  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('trib-confirm')).toBeVisible();
  await expect(prompt.getByRole('img', { name: /渡劫成功率/ })).toBeVisible();
});

test('显圣应愿给出带后果的选项并派发真实施愿命令', async ({ page }) => {
  await seedGame(page, { cultivation: 'shen', xianghuo: 600, followers: 300, pillar: 1 });
  await page.goto('/play');
  await gameNav(page, 'shinto');
  await page.getByTestId('ap-action-do_vow').click();

  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('vow-panel')).toBeVisible();
  const options = prompt.locator('button[data-testid^="vow-"]');
  expect(await options.count()).toBeGreaterThan(1);
  await expect(options.first().locator('small')).not.toHaveCount(0);
  await options.first().click();
  await expect
    .poll(() => lastCommand(page))
    .toMatchObject({ name: 'world-action', args: { name: 'do_vowpick' } });
  await expect(prompt).toHaveCount(0);
});

test('重悟命格展示候选并在选择后关闭提示', async ({ page }) => {
  await seedGame(page, {
    fate: { id: 'danhuo', tier: 1 },
    fateReroll: 0,
    xRealm: 1,
    xiuwei: 0,
  });
  await page.goto('/play');
  await gameNav(page, 'build');
  await page.getByTestId('build-mode-build').click();
  await page.getByTestId('fate-reroll').click();

  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('fate-choice-panel')).toBeVisible();
  const choices = prompt.locator('button[data-testid^="fate-choice-"]');
  expect(await choices.count()).toBeGreaterThan(0);
  await choices.first().click();
  await expect
    .poll(() => lastCommand(page))
    .toMatchObject({ name: 'world-action', args: { name: 'do_fatepick' } });
  await expect(prompt).toHaveCount(0);
});

test('心魔三选保留并推进破境而不留下旧提示', async ({ page }) => {
  await seedGame(page, {
    xRealm: 1,
    xStage: 0,
    xiuwei: 150,
    karma: 50,
    holdEvent: false,
    rngState: 7,
  });
  await page.goto('/play');
  const preparation = await openBreakPreparation(page);
  await preparation.getByTestId('break-confirm').click();

  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('heart-admit')).toBeVisible();
  await expect(prompt.getByTestId('heart-fight')).toBeVisible();
  await expect(prompt.getByTestId('heart-borrow')).toBeVisible();
  await prompt.getByTestId('heart-fight').click();
  await expect
    .poll(() => lastCommand(page))
    .toMatchObject({ name: 'answer-heart-demon', args: { choice: 'fight' } });
  await expect(page.getByTestId('heart-fight')).toHaveCount(0);
});

test('人情债上门可散财还情或搁下', async ({ page }) => {
  await seedGame(page, { debt: 5, arrears: 1, stones: 10000 });
  await page.goto('/play');
  await cultivate(page, 'month');

  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('debt-pay')).toBeVisible();
  await expect(prompt.getByTestId('debt-hold')).toBeVisible();
  await prompt.getByTestId('debt-pay').click();
  await expect
    .poll(() => lastCommand(page))
    .toMatchObject({ name: 'world-action', args: { name: 'do_paydebt' } });
  await expect(prompt).toHaveCount(0);
});

test('破境后续铸器提示在铸成后收束', async ({ page }) => {
  await seedGame(page, {
    cultivation: 'xian',
    xRealm: 2,
    benming: null,
    afterBreak: ['forge'],
    holdEvent: true,
  });
  await page.goto('/play');
  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('benming-confirm')).toBeVisible();
  await prompt.getByTestId('benming-confirm').click();
  await expect
    .poll(() => lastCommand(page))
    .toMatchObject({ name: 'world-action', args: { name: 'do_bmforge' } });
  await expect(prompt).toHaveCount(0);
});
