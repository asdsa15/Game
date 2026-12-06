import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { cultivate, openBreakPreparation, prepareGuest, seedFailedBreak } from './support';

const webRoot = resolve(import.meta.dirname, '..');
const launcher = pathToFileURL(resolve(import.meta.dirname, '../../../开始游戏.html')).href;
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

async function serveBuild(buildDir = 'dist'): Promise<{ url: string; close: () => Promise<void> }> {
  const root = resolve(webRoot, buildDir);
  const server = createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!file.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const info = await stat(file);
      const body = await readFile(info.isDirectory() ? resolve(file, 'index.html') : file);
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res
        .writeHead(404, { 'content-type': 'application/json' })
        .end('{"error":{"message":"not found"}}');
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('测试静态服务未绑定端口');
  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

test('@smoke 生产单文件可离线直开、创角并在刷新后恢复进度', async ({ page }) => {
  await prepareGuest(page);
  const html = await readFile(resolve(webRoot, 'dist-portable/index.html'), 'utf8');
  expect(html).not.toContain('src="./assets/');
  expect(html).not.toContain('WXCS3');

  await page.goto(launcher);
  await expect(page).toHaveURL(/#\/play$/);
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  await page.getByLabel('道号', { exact: true }).fill('单机青玄');
  await page.getByRole('button', { name: '踏入仙途', exact: true }).click();
  await expect(page.getByRole('heading', { name: '单机青玄', exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: '单机青玄', exact: true })).toBeVisible();
  await expect(page.locator('#app')).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('wendao.play.v1'))).toBe(true);
});

test('生产单文件破境失败后可关闭结果并继续行动', async ({ page }) => {
  await seedFailedBreak(page);
  await page.goto(launcher);
  const preparation = await openBreakPreparation(page);
  await preparation.getByRole('button', { name: '尝试破境', exact: true }).click();

  const result = page.getByRole('dialog', { name: /^破境未成 · / });
  await expect(result).toBeVisible();
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await result.getByRole('button', { name: '继续', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await cultivate(page, 'xun');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const save = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
        return save.state?.meta?.xun as number;
      }),
    )
    .toBeGreaterThan(1);
});

test('标准目录构建外置脚本、样式和图片并按需加载路由', async ({ page }) => {
  await prepareGuest(page);
  const html = await readFile(resolve(webRoot, 'dist/index.html'), 'utf8');
  expect(html).toContain('src="./assets/');
  expect(html).not.toMatch(/data:image\/(?:jpeg|webp);base64,/);
  const server = await serveBuild('dist');
  try {
    await page.goto(server.url);
    await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
    const initialScripts = await page.evaluate(
      () =>
        performance.getEntriesByType('resource').filter((entry) => entry.name.endsWith('.js'))
          .length,
    );
    expect(initialScripts).toBeGreaterThan(1);
    await page.getByTestId('home-start').click();
    await expect(page.getByTestId('create-submit')).toBeVisible();
    await page.getByTestId('create-name').fill('分包青玄');
    await page.getByTestId('create-submit').click();
    await expect(page.getByRole('heading', { name: '分包青玄', exact: true })).toBeVisible();
  } finally {
    await server.close();
  }
});

test('@smoke 生产 PWA 成功安装 Service Worker 并在断网刷新后恢复进度', async ({
  page,
  context,
}) => {
  await prepareGuest(page);
  const server = await serveBuild();
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  try {
    await page.goto(server.url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 })
      .toBe(true);

    await page.getByTestId('home-start').click();
    await page.getByTestId('create-name').fill('PWA青玄');
    await page.getByTestId('create-submit').click();
    await expect(page.getByRole('heading', { name: 'PWA青玄', exact: true })).toBeVisible();

    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error('CACHE_ALL timeout')), 30_000);
          const onMessage = (event: MessageEvent) => {
            if (event.data?.type === 'CACHE_ALL_DONE') {
              window.clearTimeout(timeout);
              navigator.serviceWorker.removeEventListener('message', onMessage);
              resolve();
            }
            if (event.data?.type === 'CACHE_ALL_ERROR') {
              window.clearTimeout(timeout);
              navigator.serviceWorker.removeEventListener('message', onMessage);
              reject(new Error(String(event.data.message ?? 'CACHE_ALL failed')));
            }
          };
          navigator.serviceWorker.addEventListener('message', onMessage);
          void navigator.serviceWorker.ready.then((registration) => {
            registration.active?.postMessage({ type: 'CACHE_ALL' });
          });
        }),
    );

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'PWA青玄', exact: true })).toBeVisible();
    expect(pageErrors).toEqual([]);
  } finally {
    await server.close();
  }
});

test('离线立册后刷新归来（S36/S41/S42）', async ({ page }) => {
  await prepareGuest(page);
  const portable = pathToFileURL(resolve(webRoot, 'dist-portable/index.html')).href;
  await page.goto(`${portable}#/login`);
  await expect(page.getByTestId('auth-title')).toBeVisible();
  await expect(page.getByTestId('auth-offline-hint')).toBeVisible();

  await page.getByTestId('auth-mode-switch').click();
  await expect(page.getByTestId('auth-nickname')).toBeVisible();
  await page.getByTestId('auth-nickname').fill('离线青玄');
  await page.getByTestId('auth-email').fill('offline@local.test');
  await page.getByTestId('auth-password').fill('password123');
  await page.getByTestId('auth-submit').click();

  await expect(page).toHaveURL(/#\/home$/);
  await expect(page.getByTestId('home-user-name')).toHaveText('离线青玄');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('wendao-local-session')))
    .toBe('offline@local.test');

  await page.reload();
  await expect(page.getByTestId('home-user-name')).toHaveText('离线青玄');
});
