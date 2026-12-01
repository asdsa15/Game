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

const NAV_MAIN: Record<string, string> = {
  构筑: '据点',
  人事: '据点',
  纪事: '据点',
  账目: '据点',
  福地: '据点',
  人生: '据点',
  元系统: '据点',
  行事: '历练',
  秘境: '历练',
  遗迹: '历练',
  拍卖: '历练',
  时限: '历练',
  伴生: '仙窍',
  道藏: '仙窍',
  神道: '仙窍',
  蛊巢: '蛊巢',
  百工: '炼艺',
  道基: '人物',
  道号: '人物',
  家族: '人物',
};

const NAV_SUB: Record<string, string> = {
  构筑: '构筑',
  人事: '人事',
  纪事: '纪事',
  账目: '账目',
  福地: '福地',
  人生: '人生',
  元系统: '元系统',
  行事: '行事',
  秘境: '秘境',
  遗迹: '遗迹',
  拍卖: '拍卖',
  时限: '时限',
  伴生: '伴生',
  道藏: '道藏',
  神道: '神道',
  道基: '道基',
  道号: '道号',
  家族: '家族',
};

export async function gameNav(page: Page, label: string): Promise<void> {
  const main = NAV_MAIN[label] ?? label;
  await page
    .getByRole('navigation', { name: '游戏页面' })
    .getByRole('button', { name: main, exact: true })
    .click();
  const sub = NAV_SUB[label];
  if (sub) {
    await page
      .getByRole('navigation', { name: '当前分类' })
      .getByRole('button', { name: sub, exact: true })
      .click();
  }
}

/** 行动卡位于主界面“行事”页，按稳定的标题文本定位，避免与弹窗内同名按钮混淆。 */
export function actionCard(page: Page, label: string): Locator {
  return page
    .locator('main.center-col .action-grid button.action-card')
    .filter({ has: page.getByText(label, { exact: true }) });
}

/** 修炼主卡：先选时长段，再点唯一的行功键（对应原「打坐/过一旬/坐到此境满」三卡）。 */
export async function cultivate(
  page: Page,
  span: '一旬' | '一月' | '至此境满' = '一月',
): Promise<void> {
  const card = page.locator('main.center-col .cultivate-card');
  await card.getByRole('radio', { name: span }).click();
  await card.getByRole('button', { name: /^行功/ }).click();
}

/** 破境入口收在修炼卡内，点击即开破境准备弹窗（原「破境」直断与「破境准备」两键合一）。 */
export async function openBreakPreparation(page: Page): Promise<Locator> {
  await page
    .locator('main.center-col .cultivate-card')
    .getByRole('button', { name: /^破境/ })
    .click();
  return page.getByRole('dialog', { name: '破境准备', exact: true });
}

/** 顶栏「存档」是唯一存档入口，本地/云槽/文本码都在这一层。 */
export async function openSavePanel(page: Page): Promise<Locator> {
  await page.locator('.wd-statusbar').getByRole('button', { name: '存档', exact: true }).click();
  return page.getByRole('dialog', { name: '存档与备份', exact: true });
}

export function statusValue(page: Page, label: string): Locator {
  const status = page.getByRole('complementary').filter({
    has: page.getByRole('heading', { name: '道况', exact: true }),
  });
  return status.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]');
}

/** 行囊只留主导航一处（方案 B3）：账目里改文字链，弹窗入口已撤。 */
export async function openBagPanel(page: Page): Promise<Locator> {
  await gameNav(page, '行囊');
  return page.locator('main.center-col .bag-tab');
}

/** 术法神通改到炼艺页文字链（原行事「详览」卡已撤，方案 B6）。 */
export async function openArtsPanel(page: Page): Promise<Locator> {
  await gameNav(page, '百工');
  await page.locator('main.center-col .page-link').filter({ hasText: '术法神通' }).click();
  return page.getByRole('dialog', { name: '术法与神通', exact: true });
}

/** 人情关系改到人事页文字链（方案 B4：右栏只做摘要并跳人事）。 */
export async function openSocialPanel(page: Page): Promise<Locator> {
  await gameNav(page, '人事');
  await page.locator('main.center-col .page-link').filter({ hasText: '故人名册' }).click();
  return page.getByRole('dialog', { name: '人情关系', exact: true });
}

/** 奇遇事件改到行事页文字链（原「详览」卡已撤，方案 B6）。 */
export async function openEncounterPanel(page: Page): Promise<Locator> {
  await gameNav(page, '行事');
  await page.locator('main.center-col .page-link').filter({ hasText: '奇遇事件' }).click();
  return page.getByRole('dialog', { name: '奇遇与事件', exact: true });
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
