import { expect, type Locator, type Page } from '@playwright/test';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import { migrateState } from '@wendao/core';
import fixture from '../../../packages/sim/fixtures/economy-heavy.json' with { type: 'json' };

/** 游客路径不依赖账号服务；仅拦截登录探针，游戏规则仍走真实前端与 core。 */
export async function prepareGuest(page: Page): Promise<void> {
  await page.route('**/auth/**', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: '游客' } }),
    }),
  );
  await page.route('**/healthz', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false }),
    }),
  );

  // 固定 randomSeed 的八个字节，避免斗法、破境和月度事件随浏览器熵波动。
  await page.addInitScript(() => {
    const seed = [103, 111, 108, 100, 101, 110, 48, 49];
    Object.defineProperty(window.crypto, 'getRandomValues', {
      configurable: true,
      value: (array: Uint8Array) => {
        for (let index = 0; index < array.length; index += 1) {
          array[index] = seed[index % seed.length];
        }
        return array;
      },
    });
  });
}

/** 用真实迁移链构造 v3 本地存档，覆盖普通 UI 难以到达的后期状态。 */
export async function seedGame(page: Page, overrides: Record<string, unknown>): Promise<void> {
  const { rngState, domains, ...legacyOverrides } = overrides;
  const state = migrateState(
    { ...(fixture.state as Record<string, unknown>), ...legacyOverrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'e2e-seed' },
  );
  if (typeof rngState === 'number') state.meta.rngState = rngState >>> 0;
  if (domains && typeof domains === 'object' && !Array.isArray(domains)) {
    Object.assign(state.domains, domains);
  }
  await page.addInitScript((nextState) => {
    if (sessionStorage.getItem('wendao.e2e.seeded')) return;
    sessionStorage.setItem('wendao.e2e.seeded', '1');
    localStorage.setItem(
      'wendao.play.v1',
      JSON.stringify({ format: 'wendao-play', version: 1, state: nextState, commands: [] }),
    );
  }, state);
}

export async function seedFailedBreak(page: Page): Promise<void> {
  await seedGame(page, {
    xRealm: 1,
    xStage: 3,
    xiuwei: Number((CONTENT.XIAN_REALMS as { need?: number }[])[1]?.need ?? 150),
    hp: 1,
    hpMax: 100,
    karma: 0,
    holdEvent: false,
    rngState: 2,
    stats: { qualify: 0, insight: 0, sense: 0, speed: 0, heart: 0, fate: 0 },
  });
}

export async function openCharacterCreation(page: Page): Promise<void> {
  await page.goto('/play');
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '踏入仙途', exact: true })).toBeVisible();
}

export async function createCharacter(
  page: Page,
  options: {
    name?: string;
    gender?: '男' | '女';
    body?: string;
    root?: string;
    beforeSubmit?: () => Promise<void>;
  } = {},
): Promise<void> {
  await openCharacterCreation(page);
  await page.getByLabel('道号', { exact: true }).fill(options.name ?? '黄金散修');
  if (options.gender) await page.getByLabel('性别', { exact: true }).selectOption(options.gender);
  if (options.body) await page.getByLabel('体质', { exact: true }).selectOption(options.body);
  if (options.root) await page.getByLabel('灵根', { exact: true }).selectOption(options.root);
  await options.beforeSubmit?.();
  await page.getByRole('button', { name: '踏入仙途', exact: true }).click();

  await expect(page.getByRole('navigation', { name: '游戏页面' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
}

export function gameNav(page: Page, label: string): Locator {
  return page
    .getByRole('navigation', { name: '游戏页面' })
    .getByRole('button', { name: label, exact: true });
}

/** 行动卡位于主界面“行事”页，按稳定的标题文本定位，避免与弹窗内同名按钮混淆。 */
export function actionCard(page: Page, label: string): Locator {
  return page
    .locator('main.center-col .action-grid button.action-card')
    .filter({ has: page.getByText(label, { exact: true }) });
}

export function statusValue(page: Page, label: string): Locator {
  const status = page.getByRole('complementary').filter({
    has: page.getByRole('heading', { name: '状态', exact: true }),
  });
  return status.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]');
}

export async function numericValue(locator: Locator): Promise<number> {
  const text = (await locator.textContent()) ?? '';
  const value = Number(text.replaceAll(',', '').split('/')[0]?.trim());
  if (!Number.isFinite(value)) throw new Error(`无法读取数值：${text}`);
  return value;
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <= window.innerWidth &&
            document.body.scrollWidth <= window.innerWidth,
        ),
      { message: '页面不应出现横向溢出' },
    )
    .toBe(true);
}
