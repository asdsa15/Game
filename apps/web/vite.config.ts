import { createHash } from 'node:crypto';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

const require = createRequire(import.meta.url);
const { acquireBuildLock } = require('../../scripts/build-lock.cjs');
const WEB_ROOT = fileURLToPath(new URL('.', import.meta.url));
// 仅用于本地开箱即用的签名；会进入客户端 bundle，不能视为服务端机密。
const LOCAL_SAVE_SIGN_KEY = 'wendao-local-save-sign-key-change-me';

/**
 * 开发时把接口代理到本地服务端，浏览器只面对 5173 一个源。
 *
 * 为什么必须代理而不是直接请求 8787：
 * 刷新令牌放在 httpOnly cookie 里，SameSite=Lax。localhost:5173 → 127.0.0.1:8787
 * 在浏览器看来是跨站，跨站 XHR 不会带 Lax cookie，登录会"成功但刷新不了"。
 * 走代理后同源，cookie 正常，连 CORS 都不需要。
 */
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:8787';
const prefixes = [
  '/auth',
  '/saves',
  '/runs',
  '/leaderboard',
  '/me',
  '/healthz',
  '/content',
  '/analytics',
  '/admin',
];

/** 把本次构建的带指纹产物写入 sw.js，确保首次安装即可完整离线。 */
function pwaBuild(releaseLock: (() => Promise<void>) | undefined = undefined): Plugin {
  let root = '';

  async function filesUnder(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map(async (entry) => {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) return filesUnder(full);
        return [full];
      }),
    );
    return nested.flat();
  }

  return {
    name: 'wendao-pwa-build',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    buildEnd(error) {
      if (error) void releaseLock?.();
    },
    async closeBundle() {
      try {
        const outDir = resolve(root, 'dist');
        const entry = join(outDir, 'index.html');
        const inlined = new Set<string>();
        const assetFile = (reference: string) => {
          const file = resolve(outDir, reference);
          if (!file.startsWith(outDir + sep) || file === entry) {
            throw new Error(`构建入口引用了 dist 之外的文件：${reference}`);
          }
          inlined.add(file);
          return file;
        };
        let html = await readFile(entry, 'utf8');
        const scriptPattern = /<script type="module" crossorigin src="([^"]+)"><\/script>/g;
        const scripts = [...html.matchAll(scriptPattern)];
        if (scripts.length !== 1) throw new Error('单文件构建未找到唯一入口脚本');
        for (const match of scripts) {
          const code = await readFile(assetFile(match[1]), 'utf8');
          html = html.replace(
            match[0],
            () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script>`,
          );
        }
        const stylePattern = /<link rel="stylesheet" crossorigin href="([^"]+)">/g;
        for (const match of [...html.matchAll(stylePattern)]) {
          const css = await readFile(assetFile(match[1]), 'utf8');
          html = html.replace(
            match[0],
            () => `<style>${css.replaceAll('</style', '<\\/style')}</style>`,
          );
        }
        await writeFile(entry, html);
        // 只移除本次已内联的入口文件；不删除 assets 目录或并发构建的共享产物。
        await Promise.all([...inlined].map((file) => rm(file, { force: true })));
        const files = (await filesUnder(outDir))
          .map((file) => file.slice(outDir.length + 1).replaceAll('\\', '/'))
          .filter((file) => !file.endsWith('.map') && !['sw.js', 'build-info.json'].includes(file))
          .sort();
        const hash = createHash('sha256');
        for (const file of files) {
          hash.update(file);
          hash.update(await readFile(join(outDir, file)));
        }
        const buildId = hash.digest('hex').slice(0, 12);
        const appPackage = JSON.parse(
          await readFile(resolve(root, '../../package.json'), 'utf8'),
        ) as {
          version: string;
        };
        const contentPackage = JSON.parse(
          await readFile(resolve(root, '../../packages/content/package.json'), 'utf8'),
        ) as { version: string };
        const buildInfo = {
          format: 'wendao-build',
          appVersion: appPackage.version,
          contentVersion: contentPackage.version,
          buildId,
          builtAt: new Date().toISOString(),
          standalone: true,
        };
        await writeFile(join(outDir, 'build-info.json'), `${JSON.stringify(buildInfo, null, 2)}\n`);
        const template = await readFile(resolve(root, 'public/sw.js'), 'utf8');
        const precacheAssets = [
          ...new Set([
            './',
            './index.html',
            './build-info.json',
            './manifest.webmanifest',
            './icons/icon-192.png',
            './icons/icon-512.png',
            './icons/icon-maskable-512.png',
            './icons/apple-touch-icon.png',
            ...files.map((file) => `./${file}`),
          ]),
        ];
        const sw = template
          .replace('__BUILD_ID__', buildId)
          .replace('__PRECACHE_ASSETS__', JSON.stringify(precacheAssets));
        await writeFile(join(outDir, 'sw.js'), sw);
      } finally {
        await releaseLock?.();
      }
    },
  };
}

export default defineConfig(async ({ command, mode }) => {
  const env = loadEnv(mode, WEB_ROOT, '');
  const config = {
    base: './',
    define: {
      __WENDAO_SAVE_SIGN_KEY__: JSON.stringify(env.WENDAO_SAVE_SIGN_KEY || LOCAL_SAVE_SIGN_KEY),
    },
    server: {
      // 显式绑 IPv4：只写 localhost 时 Vite 可能只监听 ::1，脚本与手机预览都会连不上
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: Object.fromEntries(
        prefixes.map((p) => [p, { target: API_TARGET, changeOrigin: false }]),
      ),
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      assetsInlineLimit: 100 * 1024 * 1024,
      cssCodeSplit: false,
      chunkSizeWarningLimit: 10_000,
      rolldownOptions: {
        output: { codeSplitting: false },
      },
    },
  };

  if (command !== 'build') return { ...config, plugins: [vue(), pwaBuild()] };

  // 必须在 Vite 清空 outDir 之前取得跨进程锁；closeBundle / buildEnd 都会释放。
  const releaseLock = await acquireBuildLock(join(WEB_ROOT, '.wendao-build.lock'));
  return { ...config, plugins: [vue(), pwaBuild(releaseLock)] };
});
