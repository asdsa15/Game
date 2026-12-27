import { expect, type Page, test } from '@playwright/test';
import { expectNoHorizontalOverflow, prepareGuest, seedGame } from './support';

async function expectInFirstScreen(page: Page, testId: string): Promise<void> {
  const box = await page.getByTestId(testId).boundingBox();
  const viewport = page.viewportSize();
  expect(box, `${testId} 应渲染`).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(box!.y, `${testId} 顶边应在首屏内`).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height, `${testId} 底边应在首屏内`).toBeLessThanOrEqual(viewport!.height);
}

test.describe('D3 进入与退出一局', () => {
  test.beforeEach(async ({ page }) => {
    await prepareGuest(page);
  });

  test('390×844 登录页首屏先给表单与游客入口', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');

    await expectInFirstScreen(page, 'auth-email');
    await expectInFirstScreen(page, 'auth-password');
    await expectInFirstScreen(page, 'auth-submit');
    await expectInFirstScreen(page, 'auth-guest-start');
    await expectNoHorizontalOverflow(page);

    // 表单在前，世界氛围退居其后。
    const card = await page.locator('.auth > form.card').boundingBox();
    const scroll = await page.locator('.auth > .scroll').boundingBox();
    expect(card!.y).toBeLessThan(scroll!.y);

    // 昵称仅注册显示；模式切换保留。
    await expect(page.getByTestId('auth-nickname')).toHaveCount(0);
    await page.getByTestId('auth-mode-switch').click();
    await expect(page.getByTestId('auth-nickname')).toBeVisible();
    await page.getByTestId('auth-mode-switch').click();
    await expect(page.getByTestId('auth-nickname')).toHaveCount(0);

    await page.getByTestId('auth-guest-start').click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByTestId('create-name')).toBeVisible();
  });

  test('桌面登录页保留左氛围右表单与游客直入', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
    const scroll = await page.locator('.auth > .scroll').boundingBox();
    const card = await page.locator('.auth > form.card').boundingBox();
    expect(scroll!.x + scroll!.width).toBeLessThanOrEqual(card!.x);
    await expect(page.getByTestId('auth-guest-start')).toBeVisible();
  });

  test('1366×768 创角左右分栏，选帖更新命格详情', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/play');
    await expect(page.getByTestId('create-pool-0')).toBeVisible();
    await expect(page.locator('.create-scene img')).toBeVisible();

    // 左侧道籍字段与右侧候选帖同屏，提交无需滚动。
    await expectInFirstScreen(page, 'create-name');
    await expectInFirstScreen(page, 'create-pool-0');
    await expectInFirstScreen(page, 'create-submit');
    const nameBox = await page.getByTestId('create-name').boundingBox();
    const poolBox = await page.getByTestId('create-pool-0').boundingBox();
    expect(nameBox!.x).toBeLessThan(poolBox!.x);

    // 选中第二帖，详情随业务选择更新。
    const detail = page.getByTestId('create-detail');
    await expect(detail).toBeVisible();
    const second = page.getByTestId('create-pool-1');
    const secondRoot = (await second.locator('.fate-root').innerText()).trim();
    await second.click();
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('create-pool-0')).toHaveAttribute('aria-pressed', 'false');
    await expect(detail).toContainText(secondRoot);
    await expect(detail).toContainText('本命功法');

    // 授权码入口与重掷仍在。
    await page.getByTestId('create-redeem-toggle').click();
    await expect(page.getByTestId('create-redeem-input')).toBeVisible();
    await expect(page.getByTestId('create-reroll')).toBeVisible();
  });

  test('390×844 创角先选候选再展开详情，提交可达', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/play');
    await expect(page.getByTestId('create-pool-0')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const pool = await page.getByTestId('create-pool-0').boundingBox();
    const detail = await page.getByTestId('create-detail').boundingBox();
    const name = await page.getByTestId('create-name').boundingBox();
    expect(pool!.y).toBeLessThan(detail!.y);
    expect(detail!.y).toBeLessThan(name!.y);

    const submit = page.getByTestId('create-submit');
    await submit.scrollIntoViewIfNeeded();
    const box = await submit.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    // 入场动效（≤840ms）会短暂盖住整页，等它退场后再验按钮中心可命中。
    await expect(page.locator('.game-intro')).toHaveCount(0);
    expect(
      await submit.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        return !!hit && (hit === el || el.contains(hit));
      }),
    ).toBe(true);
  });

  test('濒死卡独占视线，闭目进入结局并保留传承与重开', async ({ page }) => {
    await seedGame(page, { phase: 'dying', hp: 0 });
    await page.goto('/play');
    const dying = page.getByTestId('dying-card');
    await expect(dying).toBeVisible();
    await expect(page.getByTestId('game-prompt')).toHaveCount(0);
    await expect(dying.getByTestId('dying-stand')).toBeVisible();
    await expect(dying.getByTestId('dying-close')).toBeVisible();
    await expect(dying).toContainText('强撑得返');
    await expect(dying).toContainText('道消身殒');

    await dying.getByTestId('dying-close').click();
    await expect(page.locator('.play')).toHaveAttribute('data-phase', 'over');
    const ending = page.getByTestId('ending-card');
    await expect(ending).toBeVisible();
    await expect(page.getByTestId('game-prompt')).toHaveCount(0);
    await expect(ending).toContainText('寿元');
    await expect(ending).toContainText('境界');
    await expect(ending).toContainText('道命令');

    // 传记、传承、再入轮回并列同排。
    const actionTops = await Promise.all(
      ['chronicle-read', 'ending-inherit', 'ending-restart'].map(async (id) => {
        const box = await page.getByTestId(id).boundingBox();
        return Math.round(box!.y);
      }),
    );
    expect(new Set(actionTops).size).toBe(1);

    await page.getByTestId('ending-inherit').click();
    await expect(page.getByTestId('ending-inherit')).toBeDisabled();
    await expect(page.getByTestId('ending-inherit')).toContainText('道痕已刻');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = localStorage.getItem('wendao.inheritance.v1');
          if (!raw) return null;
          const mark = JSON.parse(raw) as { ending?: string; name?: string };
          return { ending: mark.ending ?? '', name: mark.name ?? '' };
        }),
      )
      .toEqual({ ending: '你闭上眼，风把道袍吹干。', name: '无名' });

    await page.getByTestId('chronicle-read').click();
    await expect(page.getByTestId('dialog-chronicle')).toBeVisible();
    await page
      .getByTestId('dialog-chronicle')
      .getByRole('button', { name: '关闭弹窗', exact: true })
      .click();
    await expect(page.getByTestId('dialog-chronicle')).toHaveCount(0);

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByTestId('ending-restart').click();
    await expect(page.getByTestId('create-submit')).toBeVisible();
  });

  test('濒死卡最后一搏离开濒死态，且不被提示弹层遮盖', async ({ page }) => {
    await seedGame(page, { phase: 'dying', hp: 0 });
    await page.goto('/play');
    await expect(page.getByTestId('dying-card')).toBeVisible();
    await page.getByTestId('dying-stand').click();
    await expect(page.locator('.play')).not.toHaveAttribute('data-phase', 'dying');
    await expect(page.getByTestId('game-prompt')).toHaveCount(0);
    await expect(page.locator('.ending-card, [data-testid="nav-main"]').first()).toBeVisible();
  });

  test('390×844 濒死卡两项选择同屏可点且无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedGame(page, { phase: 'dying', hp: 0 });
    await page.goto('/play');
    await expectInFirstScreen(page, 'dying-stand');
    await expectInFirstScreen(page, 'dying-close');
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('D3 管理端工作台', () => {
  const releaseId = '11111111-1111-4111-8111-111111111111';
  const release = {
    id: releaseId,
    version: '6.2.0',
    note: '初始发布',
    publishedAt: '2026-12-18T08:00:00.000Z',
    authorId: 'admin-1',
    authorNickname: '天官',
    rolloutPercent: 100,
    digest: '0123456789abcdef',
  };

  async function prepareAdmin(page: Page, options: { failVersionOnce?: boolean } = {}) {
    let versionCalls = 0;
    let created = 0;
    let createdBody: Record<string, unknown> | null = null;
    await page.route('**/auth/refresh', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"accessToken":"e2e-admin"}',
      }),
    );
    await page.route('**/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'admin-1',
            email: 'admin@local',
            nickname: '天官',
            role: 'admin',
            createdAt: '2026-01-01',
          },
        }),
      }),
    );
    await page.route('**/content/version', (route) => {
      versionCalls += 1;
      // 首次加载页面时，main.ts 的 hydrateContent 会先消费一次版本请求（路由懒加载
      // 管理端组件后，AdminView 的 loadVersion 才是第二次），这里让管理端自身的请求失败。
      if (options.failVersionOnce && versionCalls === 2) {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'E2E', message: '版本读取失败' } }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ version: '6.2.0', tables: 131, digest: '0123456789abcdef' }),
      });
    });
    await page.route('**/admin/content/releases', (route) => {
      if (route.request().method() === 'POST') {
        created += 1;
        createdBody = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            ...release,
            id: '22222222-2222-4222-8222-222222222222',
            version: String(createdBody.version),
            note: String(createdBody.note ?? ''),
            payload: createdBody.payload,
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ releases: [release] }),
      });
    });
    await page.route('**/admin/content/releases/*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...release, payload: { tables: { A: 1 }, text: { k: 'v' } } }),
      }),
    );
    await page.route('**/admin/stats', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          users: 3,
          active30d: 2,
          starts: 5,
          runs: 1,
          verifiedRuns: 1,
          funnel: [{ step: '开局', count: 5 }],
          endings: [{ ending: '陨落', count: 1 }],
          note: '模拟数据',
        }),
      }),
    );
    await page.route('**/admin/audit', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          audit: [
            {
              id: 'a1',
              action: 'content.release',
              target: '6.2.0',
              detail: { version: '6.2.0' },
              createdAt: '2026-12-18T08:00:00.000Z',
              actorId: 'admin-1',
              actorNickname: '天官',
            },
          ],
        }),
      }),
    );
    return {
      created: () => created,
      createdBody: () => createdBody,
    };
  }

  test('1366×768 工作台：顶部版本与环境、左列表右详情、查看不触发发布', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const mock = await prepareAdmin(page);
    await page.goto('/admin');

    const topbar = page.locator('.admin-topbar');
    await expect(topbar.getByTestId('admin-version')).toContainText('6.2.0');
    await expect(topbar.getByTestId('admin-env')).toContainText('本地开发');
    await expect(topbar.getByRole('link', { name: '返回首页' })).toBeVisible();
    await expect(topbar.getByRole('button', { name: '刷新' })).toBeVisible();

    const list = page.locator('.admin-list');
    const detail = page.locator('#release-detail');
    await expect(list).toContainText('6.2.0');
    await expect(detail).toContainText('从发布列表选择一个版本');

    const listBox = await list.boundingBox();
    const detailBox = await detail.boundingBox();
    expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(detailBox!.x);
    expect(Math.abs(listBox!.y - detailBox!.y)).toBeLessThan(4);

    await list.getByRole('button', { name: '查看详情' }).click();
    await expect(detail).toContainText('内容载荷');
    await expect(detail).toContainText('"tables"');
    expect(mock.created()).toBe(0);

    // 创建发布在独立区，提交后显示状态并只派发一次。
    const create = page.locator('.admin-create');
    await create.locator('#release-version').fill('6.3.0');
    await create.locator('#release-note').fill('补充内容');
    await create.locator('#release-payload').fill('{"tables":{}}');
    await create.getByRole('button', { name: '发布内容' }).click();
    await expect(topbar.getByTestId('admin-notice')).toContainText('6.3.0');
    expect(mock.created()).toBe(1);
    expect(mock.createdBody()?.version).toBe('6.3.0');
    await expect(page.locator('.admin-audit')).toContainText('content.release');
  });

  test('版本读取失败时顶部就地报错并可重试', async ({ page }) => {
    await prepareAdmin(page, { failVersionOnce: true });
    await page.goto('/admin');
    const topbar = page.locator('.admin-topbar');
    await expect(topbar.locator('.err')).toContainText('版本读取失败');
    await topbar.getByRole('button', { name: '重试' }).click();
    await expect(topbar.getByTestId('admin-version')).toContainText('6.2.0');
    await expect(topbar.locator('.err')).toHaveCount(0);
  });

  test('390×844 窄屏先列表后详情且无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareAdmin(page);
    await page.goto('/admin');
    const list = page.locator('.admin-list');
    const detail = page.locator('#release-detail');
    await expect(list).toBeVisible();
    await expect(detail).toBeVisible();
    const listBox = await list.boundingBox();
    const detailBox = await detail.boundingBox();
    expect(listBox!.y).toBeLessThan(detailBox!.y);
    await expectNoHorizontalOverflow(page);

    await list.getByRole('button', { name: '查看详情' }).click();
    const json = detail.locator('pre.json');
    await expect(json).toBeVisible();
    const jsonBox = await json.boundingBox();
    expect(jsonBox!.x + jsonBox!.width).toBeLessThanOrEqual(390);
    await expectNoHorizontalOverflow(page);
  });
});
