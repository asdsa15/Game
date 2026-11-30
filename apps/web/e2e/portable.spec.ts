import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { actionCard, prepareGuest, seedFailedBreak } from './support';

const webRoot = resolve(import.meta.dirname, '..');
const launcher = pathToFileURL(resolve(import.meta.dirname, '../../../开始游戏.html')).href;
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
};

async function serveBuild(): Promise<{ url: string; close: () => Promise<void> }> {
  const root = resolve(webRoot, 'dist');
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

test('生产单文件可离线直开、创角并在刷新后恢复进度', async ({ page }) => {
  await prepareGuest(page);
  const html = await readFile(resolve(webRoot, 'dist/index.html'), 'utf8');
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
  await actionCard(page, '破境准备').click();
  const preparation = page.getByRole('dialog', { name: '破境准备', exact: true });
  await preparation.getByRole('button', { name: '尝试破境', exact: true }).click();

  const result = page.getByRole('dialog', { name: /^破境未成 · / });
  await expect(result).toBeVisible();
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await result.getByRole('button', { name: '继续', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await actionCard(page, '过一旬').click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const save = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
        return save.state?.meta?.xun as number;
      }),
    )
    .toBeGreaterThan(1);
});

test('生产 PWA 成功安装 Service Worker 并在断网刷新后恢复进度', async ({ page, context }) => {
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

    await page.getByRole('link', { name: '直接开始 · 离线可玩', exact: true }).click();
    await page.getByLabel('道号', { exact: true }).fill('PWA青玄');
    await page.getByRole('button', { name: '踏入仙途', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'PWA青玄', exact: true })).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'PWA青玄', exact: true })).toBeVisible();
    expect(pageErrors).toEqual([]);
  } finally {
    await server.close();
  }
});
