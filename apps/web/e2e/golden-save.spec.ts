import { expect, test } from '@playwright/test';
import {
  createCharacter,
  openSavePanel,
  seedGame,
  prepareAuthenticatedHome,
  prepareGuest,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('主页以封面画卷与三章卷宗展示存档、结局和榜单', async ({ page }) => {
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
          id: 'e2e',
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
  await page.route('**/healthz', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"ok":true,"version":"e2e","env":"test"}',
    }),
  );

  await page.goto('/home');
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await expect(page.locator('.hero__art img')).toBeVisible();
  await expect
    .poll(() =>
      page.locator('.hero__art img').evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  const logo = page.locator('.hero__logo');
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.locator('.hero__corner svg')).toHaveCount(1);
  await expect(page.locator('.hero__divider svg')).toHaveCount(1);
  const heroBrush = page.locator('.hero__brush');
  await expect(heroBrush).toBeVisible();
  await expect
    .poll(() => heroBrush.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
    'webp',
  );
  await expect(page.locator('.ink-bloom')).toBeVisible();
  expect(
    await page.locator('.ink-bloom').evaluate((node) => getComputedStyle(node).animationName),
  ).toMatch(/^ink-bloom/);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    'href',
    /(?:^|\/)\.?\/?icons\/favicon-32\.png$/,
  );
  const tabs = page.getByRole('tablist', { name: '仙途卷宗' });
  await expect(tabs.getByRole('tab')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: '存档洞天', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '签名备份码', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '前世今生', exact: true })).toHaveCount(0);

  await page.getByTestId('home-section-runs').click();
  await expect(page.getByRole('heading', { name: '前世今生', exact: true })).toBeVisible();
  await expect(page.getByText('此世未完')).toBeVisible();
  await expect(page.getByRole('heading', { name: '群仙谱', exact: true })).toHaveCount(0);

  await page.getByTestId('home-section-board').click();
  await expect(page.getByRole('heading', { name: '群仙谱', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '存档洞天', exact: true })).toHaveCount(0);
});

test('@smoke 存档文本码可导出，篡改后拒收且保留当前角色', async ({ page }) => {
  await createCharacter(page, { name: '文本码守卫' });
  await openSavePanel(page);
  await page.getByTestId('save-export').click();
  const input = page.getByTestId('save-code');
  await expect(input).toHaveValue(/^WDS2\./);
  const code = await input.inputValue();
  await input.fill(`${code[0] === 'A' ? 'B' : 'A'}${code.slice(1)}`);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('save-import').click();
  await expect(page.getByRole('alert')).toContainText(/文码残缺|签名无效|格式无效/);
  await expect(page.getByRole('heading', { name: '文本码守卫', exact: true })).toBeVisible();
});

test('@smoke 重开先确认，取消保留本地档，确认后才删除并回到创角', async ({ page }) => {
  await createCharacter(page);
  const before = await page.evaluate(() => localStorage.getItem('wendao.play.v1'));
  expect(before).not.toBeNull();
  // P5 收尾：重开终态入口在存档弹层（规格书 §5.2），顶栏与道况卡不再常驻。
  const savePanel = await openSavePanel(page);
  const restart = savePanel.getByTestId('save-restart');

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('重开此世？');
    await dialog.dismiss();
  });
  await restart.click();
  await savePanel.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 取消重开后仍停在游戏内且可操作（页头改版后不再有「行事」h2）。
  await expect(page.getByTestId('cultivate-card')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wendao.play.v1'))).toBe(before);

  const savePanelAgain = await openSavePanel(page);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('重开此世？');
    await dialog.accept();
  });
  await savePanelAgain.getByTestId('save-restart').click();
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  // R2 起创角页会预建「投胎预览」并落盘（phase=create / started=false），所以重开后本地
  // 不再是 null，而是**新一世未开局的草稿**。断言改判语义而不是判空：旧档必须消失、
  // 草稿必须是创角态，否则等于「重开没生效」或「重开直接开局了」。
  const draft = await page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { meta?: Record<string, unknown> } };
    return { phase: parsed.state?.meta?.phase, started: parsed.state?.meta?.started };
  });
  expect(draft).not.toBeNull();
  expect(draft?.phase).toBe('create');
  expect(draft?.started).toBe(false);
});

test('结局成功标记按用户和种子持久化，去主页再进入不会重复上报', async ({ page }) => {
  await prepareAuthenticatedHome(page);
  await page.addInitScript(() => {
    localStorage.setItem('wendao.submitted-runs.v1', JSON.stringify({ 'guest:e2e-seed': true }));
  });
  let posts = 0;
  await page.route('**/runs', async (route) => {
    posts += 1;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'run-e2e',
        seed: 'e2e-seed',
        ending: 'fall',
        realm: 0,
        age: 16,
        score: 10,
        verified: true,
        endedAt: '2026-01-01T00:00:00.000Z',
      }),
    });
  });
  await seedGame(page, { phase: 'over', endingId: 'fall', deathReason: '试炼终了' });
  await page.goto('/play');
  await expect(page.locator('.ending-card')).toContainText('结局已上报：陨落');
  await expect.poll(() => posts).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('wendao.submitted-runs.v1') ?? '{}')),
    )
    .toEqual({ 'guest:e2e-seed': true, 'e2e-user:e2e-seed': true });

  const savePanel = await openSavePanel(page);
  await savePanel.getByTestId('save-cloud').click();
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await page.getByTestId('home-start').click();
  await expect(page.locator('.ending-card')).toContainText('此世结局已上报');
  await expect.poll(() => posts).toBe(1);
});

test('结局上报失败不写成功标记，可显式重试', async ({ page }) => {
  await prepareAuthenticatedHome(page);
  let posts = 0;
  await page.route('**/runs', async (route) => {
    posts += 1;
    if (posts === 1) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'E2E', message: '暂时无法上报' } }),
      });
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'run-retry',
        seed: 'e2e-seed',
        ending: 'fall',
        realm: 0,
        age: 16,
        score: 10,
        verified: true,
        endedAt: '2026-01-01T00:00:00.000Z',
      }),
    });
  });
  await seedGame(page, { phase: 'over', endingId: 'fall', deathReason: '试炼终了' });
  await page.goto('/play');
  const ending = page.locator('.ending-card');
  await expect(ending.locator('.err')).toHaveText('暂时无法上报');
  await expect(ending.locator('.ok')).toHaveCount(0);
  await expect(ending).not.toContainText('此世结局已上报');
  expect(await page.evaluate(() => localStorage.getItem('wendao.submitted-runs.v1'))).toBeNull();
  const retry = ending.getByTestId('ending-retry');
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(ending.locator('.err')).toHaveCount(0);
  await expect(ending.locator('.ok')).toContainText('结局已上报：陨落');
  await expect.poll(() => posts).toBe(2);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('wendao.submitted-runs.v1') ?? '{}')),
    )
    .toEqual({ 'e2e-user:e2e-seed': true });
});
