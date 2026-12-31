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
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:8787';
const API_PREFIXES = [
  '/auth',
  '/saves',
  '/runs',
  '/leaderboard',
  '/me',
  '/healthz',
  '/content',
  '/analytics',
  // 管理端只代理接口前缀：`/admin` 本身是前端路由，整段代理会吞掉 /admin 页面直开。
  '/admin/content',
  '/admin/backup',
  '/admin/stats',
  '/admin/audit',
  '/admin/grants',
];
const PUBLIC_ICONS = [
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

interface BuildShape {
  portable: boolean;
  outDir: string;
}

interface PwaBuildOptions extends BuildShape {
  releaseLock?: () => Promise<void>;
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = join(dir, entry.name);
      return entry.isDirectory() ? filesUnder(full) : [full];
    }),
  );
  return nested.flat();
}

function htmlAssetReferences(html: string): string[] {
  const references = new Set<string>();
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
    references.add(match[1]);
  }
  for (const match of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["']/gi)) {
    if (/stylesheet|modulepreload/i.test(match[0])) references.add(match[1]);
  }
  return [...references];
}

function localAssetPath(outDir: string, reference: string): string {
  const file = resolve(outDir, reference);
  if (!file.startsWith(outDir + sep) || file === join(outDir, 'index.html')) {
    throw new Error(`构建入口引用了 dist 之外的文件：${reference}`);
  }
  return file;
}

/** 标准构建只预缓存壳；便携构建保留全内联并预缓存全部文件。 */
function pwaBuild(options: PwaBuildOptions): Plugin {
  let root = '';
  let buildFailed = false;

  return {
    name: 'wendao-pwa-build',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    buildStart() {
      buildFailed = false;
    },
    buildEnd(error) {
      if (error) {
        buildFailed = true;
        void options.releaseLock?.();
      }
    },
    async closeBundle() {
      await options.releaseLock?.();
    },
    async writeBundle() {
      if (buildFailed) return;
      try {
        const outDir = resolve(root, options.outDir);
        const entry = join(outDir, 'index.html');
        let html = await readFile(entry, 'utf8');

        if (options.portable) {
          const inlined = new Set<string>();
          const scriptPattern = /<script type="module" crossorigin src="([^"]+)"><\/script>/g;
          const scripts = [...html.matchAll(scriptPattern)];
          if (scripts.length !== 1) throw new Error('便携构建未找到唯一入口脚本');
          for (const match of scripts) {
            const file = localAssetPath(outDir, match[1]);
            const code = await readFile(file, 'utf8');
            inlined.add(file);
            html = html.replace(
              match[0],
              () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script>`,
            );
          }
          const stylePattern = /<link rel="stylesheet" crossorigin href="([^"]+)">/g;
          for (const match of [...html.matchAll(stylePattern)]) {
            const file = localAssetPath(outDir, match[1]);
            const css = await readFile(file, 'utf8');
            inlined.add(file);
            html = html.replace(
              match[0],
              () => `<style>${css.replaceAll('</style', '<\\/style')}</style>`,
            );
          }
          await writeFile(entry, html);
          await Promise.all([...inlined].map((file) => rm(file, { force: true })));
        } else {
          // directory 产物要能被 file:// 直开（桌面壳 desktop/app、单机直开、PWA 草稿）。
          // Chromium 在 file: 源下会以 CORS 拒绝 crossorigin 的 module script 与 stylesheet，
          // 结果整页白屏（#app 为空）。同源本地文件不需要 CORS 语义，去掉属性即可。
          const stripped = html
            .replace(/<script\b([^>]*?)\scrossorigin(?:="[^"]*")?(?=[\s>])/gi, '<script$1')
            .replace(/<link\b([^>]*?)\scrossorigin(?:="[^"]*")?(?=[\s>])/gi, '<link$1');
          if (stripped !== html) await writeFile(entry, stripped);
        }

        const files = (await filesUnder(outDir))
          .map((file) => file.slice(outDir.length + 1).replaceAll('\\', '/'))
          .filter((file) => !file.endsWith('.map') && !['sw.js', 'build-info.json'].includes(file))
          .sort();
        const hash = createHash('sha256');
        hash.update(options.portable ? 'portable' : 'directory');
        for (const file of files) {
          hash.update(file);
          hash.update(await readFile(join(outDir, file)));
        }
        const buildId = hash.digest('hex').slice(0, 12);
        const appPackage = JSON.parse(
          await readFile(resolve(root, '../../package.json'), 'utf8'),
        ) as { version: string };
        const contentPackage = JSON.parse(
          await readFile(resolve(root, '../../packages/content/package.json'), 'utf8'),
        ) as { version: string };
        const buildInfo = {
          format: 'wendao-build',
          appVersion: appPackage.version,
          contentVersion: contentPackage.version,
          buildId,
          builtAt: new Date().toISOString(),
          standalone: options.portable,
          mode: options.portable ? 'portable' : 'directory',
        };
        await writeFile(join(outDir, 'build-info.json'), `${JSON.stringify(buildInfo, null, 2)}\n`);

        const shellReferences = options.portable ? [] : htmlAssetReferences(html);
        const precacheAssets = [
          ...new Set([
            './',
            './index.html',
            './build-info.json',
            './manifest.webmanifest',
            ...PUBLIC_ICONS,
            ...shellReferences.map((reference) => `./${reference.replace(/^\.\//, '')}`),
            ...(options.portable ? files.map((file) => `./${file}`) : []),
          ]),
        ];
        const precacheSet = new Set(precacheAssets.map((asset) => asset.replace(/^\.\//, '')));
        const runtimeAssets = options.portable
          ? []
          : files.filter((file) => !precacheSet.has(file)).map((file) => `./${file}`);
        const template = await readFile(resolve(root, 'public/sw.js'), 'utf8');
        const sw = template
          .replace('__BUILD_ID__', buildId)
          .replace('__PRECACHE_ASSETS__', JSON.stringify(precacheAssets))
          .replace('__RUNTIME_ASSETS__', JSON.stringify(runtimeAssets));
        await writeFile(join(outDir, 'sw.js'), sw);
      } finally {
        await options.releaseLock?.();
      }
    },
  };
}

/**
 * art 子域 → chunk 名。顺序即优先级（先匹配先返回），更具体的前缀排在前面。
 * 路径统一按 `/` 归一化后再匹配，Windows 的反斜杠不会漏。
 */
const ART_CHUNK_RULES: ReadonlyArray<{ name: string; test: RegExp }> = [
  { name: 'art-ui-banner', test: /\/art\/ui\/banner\// },
  { name: 'art-ui-empty', test: /\/art\/ui\/empty\// },
  { name: 'art-ui-fx', test: /\/art\/ui\/fx\// },
  { name: 'art-plan-b', test: /\/art\/plan-b\// },
  { name: 'art-scenes', test: /\/art\/scenes\// },
  { name: 'art-icons', test: /\/art\/icons\// },
  { name: 'art-brand', test: /\/art\/brand\// },
  { name: 'art-batch9', test: /\/art\/batch9\// },
];

/**
 * 模块 id 的纯路径部分。
 * `?url` 之类查询串必须剥掉：资源模块 id 长成 `.../x.webp?url`，拿整串匹配会让规则
 * 永远不命中——这是分包规则"看起来生效其实没生效"的常见原因。
 */
function modulePath(id: string): string {
  const query = id.indexOf('?');
  const hash = id.indexOf('#');
  let cut = id.length;
  if (query !== -1) cut = Math.min(cut, query);
  if (hash !== -1) cut = Math.min(cut, hash);
  return id.slice(0, cut).replaceAll('\\', '/');
}

/**
 * 分包规则（方向三·步骤 1「图片按域分包」）：只作用于 **directory 产物**。
 * 便携单文件必须全内联——Chromium 在 file:// 下会以 CORS 拦掉外置 module 脚本，
 * 那是本仓修过的 P0 白屏根因；所以这里被 `codeSplitting: !shape.portable` 与
 * `shape.portable ? {} : {...}` 双层挡住，portable 分支一个字节都不受影响。
 *
 * 收益口径：图片本来就是独立文件 + `loading="lazy"` 按需取，这里动的是 **URL 表** 所在
 * chunk 的归属。把 251 张方案 B 图的 URL 表从 PlayView 那个 249 KB 的页面 chunk 里挪出来，
 * 换来"页面 chunk 改动不再连坐美术表缓存，美术换图也不连坐页面 chunk"，不是减少下载量。
 *
 * 导出成纯函数是为了可测：真实 build 才会跑到这里，写错的表现是**静默不分包**
 * （构建照样成功，chunk 名回不到预期），只能靠单测钉住。
 */
export function manualChunks(id: string): string | undefined {
  if (typeof id !== 'string' || id.length === 0) return undefined;
  const path = modulePath(id);
  if (path.includes('/node_modules/') && /(?:^|\/)(?:vue|pinia|vue-router|@vue)\//.test(path)) {
    return 'vendor';
  }
  for (const rule of ART_CHUNK_RULES) {
    if (rule.test.test(path)) return rule.name;
  }
  return undefined;
}

/** 让"分包了哪些域"可枚举，而不是散落在正则里。 */
export const ART_CHUNK_NAMES = ART_CHUNK_RULES.map((rule) => rule.name);

export function defineWebConfig(shape: BuildShape) {
  return defineConfig(async ({ command, mode }) => {
    const env = loadEnv(mode, WEB_ROOT, '');
    const config = {
      base: './',
      define: {
        __WENDAO_SAVE_SIGN_KEY__: JSON.stringify(env.WENDAO_SAVE_SIGN_KEY || LOCAL_SAVE_SIGN_KEY),
      },
      server: {
        // 显式绑 IPv4：只写 localhost 时 Vite 可能只监听 ::1，脚本与手机预览都会连不上。
        host: '127.0.0.1',
        port: 5173,
        strictPort: true,
        proxy: Object.fromEntries(
          API_PREFIXES.map((prefix) => [prefix, { target: API_TARGET, changeOrigin: false }]),
        ),
      },
      /**
       * 开发态源码直连（维护提速方案 T3）：仅 serve / vitest 生效。
       * 没有这段时，workspace symlink 把 `@wendao/core` 解析到 dist——改内核要手动重建才能看到效果。
       * build 分支一个字节都不加：产物仍走各包 exports，口径与 CI 指纹一致。
       */
      ...(command === 'build'
        ? {}
        : {
            resolve: {
              alias: {
                '@wendao/core': resolve(WEB_ROOT, '../../packages/core/src/index.ts'),
                '@wendao/content': resolve(WEB_ROOT, '../../packages/content/src/index.ts'),
                '@wendao/contracts': resolve(WEB_ROOT, '../../packages/contracts/src/index.ts'),
              },
            },
          }),
      build: {
        outDir: shape.outDir,
        sourcemap: false,
        assetsInlineLimit: shape.portable ? 100 * 1024 * 1024 : 4 * 1024,
        cssCodeSplit: !shape.portable,
        chunkSizeWarningLimit: shape.portable ? 10_000 : 1_000,
        rolldownOptions: {
          output: {
            codeSplitting: !shape.portable,
            ...(shape.portable
              ? {}
              : {
                  manualChunks,
                }),
          },
        },
      },
    };

    if (command !== 'build') return { ...config, plugins: [vue(), pwaBuild(shape)] };

    // 必须在 Vite 清空 outDir 之前取得跨进程锁；closeBundle / buildEnd 都会释放。
    const releaseLock = await acquireBuildLock(join(WEB_ROOT, '.wendao-build.lock'));
    return { ...config, plugins: [vue(), pwaBuild({ ...shape, releaseLock })] };
  });
}
