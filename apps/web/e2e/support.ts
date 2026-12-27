import { expect, type Locator, type Page } from '@playwright/test';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import { migrateState } from '@wendao/core';
import { PLAY_TABS, mainNavTestId, mainTabOf, subNavTestId, type PlayTab } from '../src/play-tabs';
import fixture from '../../../packages/sim/fixtures/economy-heavy.json' with { type: 'json' };

/** 游客路径不依赖账号服务；仅拦截登录探针，游戏规则仍走真实前端与 core。 */
/** 已登录态主页：拦截鉴权与空存档，供结局上报类用例复用。 */
export async function prepareAuthenticatedHome(page: Page): Promise<void> {
  await page.unroute('**/auth/**');
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"accessToken":"e2e"}' }),
  );
  await page.route('**/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'e2e-user',
          email: 'e2e@local',
          nickname: '青玄',
          role: 'player',
          createdAt: '2026-01-01',
        },
      }),
    }),
  );
  await page.route('**/saves', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"saves":[]}' }),
  );
  await page.route('**/runs/mine', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"total":0,"runs":[]}' }),
  );
  await page.route('**/leaderboard?*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"board":"score","entries":[]}',
    }),
  );
}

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

/** 用真实迁移链构造 v3 本地存档；`gotoPlay` 直接进入默认行事页，供需继续操作触发按钮的测试使用。 */
export async function seedGame(
  page: Page,
  overrides: Record<string, unknown>,
  options: { gotoPlay?: boolean } = {},
): Promise<void> {
  const { rngState, domains, ...legacyOverrides } = overrides;
  const state = migrateState(
    { ...(fixture.state as Record<string, unknown>), ...legacyOverrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'e2e-seed' },
  );
  if (typeof rngState === 'number') state.meta.rngState = rngState >>> 0;
  if (domains && typeof domains === 'object' && !Array.isArray(domains)) {
    // 逐域**浅合并**：`{ cave: { grade: 2 } }` 的意思是"只改 grade"。
    // 整域替换会把 foundation 这类必填字段一起抹掉，读档时被 parseGameState 拒收。
    const target = state.domains as Record<string, unknown>;
    for (const [key, value] of Object.entries(domains)) {
      const current = target[key];
      const mergeable =
        !!current &&
        typeof current === 'object' &&
        !Array.isArray(current) &&
        !!value &&
        typeof value === 'object' &&
        !Array.isArray(value);
      target[key] = mergeable
        ? { ...(current as Record<string, unknown>), ...(value as Record<string, unknown>) }
        : value;
    }
  }
  await page.addInitScript((nextState) => {
    if (sessionStorage.getItem('wendao.e2e.seeded')) return;
    sessionStorage.setItem('wendao.e2e.seeded', '1');
    const raw = JSON.stringify({
      format: 'wendao-play',
      version: 1,
      state: nextState,
      commands: [],
    });
    localStorage.setItem('wendao.play.v1', raw);
    localStorage.setItem('wendao.play.v1.u.e2e-user', raw);
  }, state);
  if (options.gotoPlay) await page.goto('/play');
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
  await expect(page.getByTestId('create-submit')).toBeVisible();
}

/**
 * 创角（R2 随机投胎）：三张投胎帖由 seed 推导，同 seed 同池。
 *
 * 旧实现有 `create-body` / `create-root` 下拉，字面参数已在 W0-1 收进内核、
 * 创角页改为投胎帖三选一，两个 testid 不复存在——这里不再按字面选体质/灵根，
 * 改为选第几张投胎帖（poolIndex）。需要固定体质/灵根的用例改用
 * `seedGame` 直接播种状态，而不是走创角 UI。
 */
export async function createCharacter(
  page: Page,
  options: {
    name?: string;
    gender?: '男' | '女';
    /** 选第几张投胎帖（0 起，默认第一张）。 */
    poolIndex?: number;
    beforeSubmit?: () => Promise<void>;
  } = {},
): Promise<void> {
  await openCharacterCreation(page);
  await page.getByTestId('create-name').fill(options.name ?? '黄金散修');
  if (options.gender) await page.getByTestId('create-gender').selectOption(options.gender);
  // 投胎帖是异步推演出来的（onMounted → previewCreation），必须等它出现再选。
  const index = options.poolIndex ?? 0;
  const card = page.getByTestId(`create-pool-${index}`);
  await expect(card).toBeVisible();
  await card.click();
  await options.beforeSubmit?.();
  await page.getByTestId('create-submit').click();

  await expect(page.getByTestId('nav-main')).toBeVisible();
  await expect(page.getByTestId('nav-sub')).toBeVisible();
}

/**
 * 导航按 `play-tabs.ts` 的机器键点击（T4）。
 * testid 只由页签 id 派生，所以改文案不会让 e2e 变红。
 */
export async function gameNav(page: Page, tab: PlayTab): Promise<void> {
  const main = mainTabOf(tab);
  if (!main) throw new Error(`未知页签：${tab}`);
  await page.getByTestId('nav-main').getByTestId(mainNavTestId(main)).click();
  // 单页签分组（行囊 / 百工 / 兽苑）不渲染子导航。
  if (PLAY_TABS[main].length > 1) {
    await page.getByTestId('nav-sub').getByTestId(subNavTestId(tab)).click();
  }
}

/** 行动卡按动作 id 定位（testid），不再靠卡片内文字。 */
export function actionCard(page: Page, action: string): Locator {
  return page.getByTestId(`action-${action}`);
}

/** 修炼主卡：先选时长段，再点唯一的行功键。 */
export async function cultivate(
  page: Page,
  span: 'xun' | 'month' | 'full' = 'month',
): Promise<void> {
  const card = page.getByTestId('cultivate-card');
  await card.getByTestId(`cultivate-span-${span}`).click();
  await card.getByTestId('cultivate-go').click();
}

/** 破境入口收在修炼卡内，点击即开破境准备弹窗。 */
export async function openBreakPreparation(page: Page): Promise<Locator> {
  await page.getByTestId('open-break').click();
  return page.getByTestId('dialog-break');
}

/** A3 行事页：点修行台展开闭关年数面板（默认收起），可选填入年数。 */
export async function openSeclude(page: Page, years?: string): Promise<void> {
  if (!(await page.getByTestId('cultivate-seclude-panel').isVisible())) {
    await page.getByTestId('sanctuary-cultivate').click();
  }
  await expect(page.getByTestId('cultivate-seclude-panel')).toBeVisible();
  if (years !== undefined) await page.getByLabel('年', { exact: true }).fill(years);
}

/** 顶栏「存档」是唯一存档入口，本地/云槽/文本码都在这一层。 */
export async function openSavePanel(page: Page): Promise<Locator> {
  await page.getByTestId('open-save').click();
  return page.getByTestId('dialog-save');
}

/** 道况字段按机器键读取（xiuwei / lingqi / fame / life / stones）。 */
export function statusValue(
  page: Page,
  key: 'xiuwei' | 'lingqi' | 'fame' | 'life' | 'stones',
): Locator {
  return page.getByTestId(`status-${key}`);
}

/** 行囊只留主导航一处（方案 B3）：账目里改文字链，弹窗入口已撤。 */
export async function openBagPanel(page: Page): Promise<Locator> {
  await gameNav(page, 'bag');
  return page.getByTestId('bag-tab');
}

/** 术法神通改到炼艺页文字链（原行事「详览」卡已撤，方案 B6）。 */
export async function openArtsPanel(page: Page): Promise<Locator> {
  await gameNav(page, 'craft');
  await page.getByTestId('link-arts').click();
  return page.getByTestId('dialog-arts');
}

/** 人情关系改到人事页文字链（方案 B4：右栏只做摘要并跳人事）。 */
export async function openSocialPanel(page: Page): Promise<Locator> {
  await gameNav(page, 'relations');
  await page.getByTestId('link-social').click();
  return page.getByTestId('dialog-social');
}

/** 奇遇事件改到行事页文字链（原「详览」卡已撤，方案 B6）。 */
export async function openEncounterPanel(page: Page): Promise<Locator> {
  await gameNav(page, 'actions');
  await page.getByTestId('link-encounter').click();
  return page.getByTestId('dialog-encounter');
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

/**
 * 强制流程弹窗（破境未成等）的锁定断言：Esc 与遮罩都不得关闭，且页面保持锁滚。
 *
 * 两个用例（普通提示可关 / 强制提示不可关）共用这段；抽出来是为了让「不可关闭」
 * 的判定只有一处定义——散在用例里时，改一个行为要记得改两处断言。
 */
export async function expectForcedDialogLocked(page: Page, dialog: Locator): Promise<void> {
  const backdrop = page.locator('.game-modal-backdrop').filter({ has: dialog });
  await expect(backdrop).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await backdrop.click({ position: { x: 5, y: 5 } });
  await expect(dialog).toBeVisible();
}
