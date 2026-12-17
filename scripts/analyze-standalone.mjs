import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.svg']);
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.css', '.json', '.webmanifest']);
const DATA_URI = /data:image\/(jpeg|jpg|png|webp|avif|svg\+xml);base64,([A-Za-z0-9+/=]+)/g;

async function filesUnder(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = join(root, entry.name);
      return entry.isDirectory() ? filesUnder(full) : [full];
    }),
  );
  return nested.flat();
}

async function sourceHashCategories() {
  const categories = new Map();
  const roots = [
    ['plan-b', join(PROJECT_ROOT, 'art/plan-b')],
    ['batch9', join(PROJECT_ROOT, 'art/batch9')],
    ['brand', join(PROJECT_ROOT, 'art/brand')],
    ['scenes', join(PROJECT_ROOT, 'art/scenes')],
    ['icons', join(PROJECT_ROOT, 'art/icons')],
  ];
  for (const [category, root] of roots) {
    let files = [];
    try {
      files = await filesUnder(root);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!IMAGE_EXTENSIONS.has(extname(file).toLowerCase())) continue;
      const hash = createHash('sha256')
        .update(await readFile(file))
        .digest('hex');
      categories.set(hash, category);
    }
  }
  return categories;
}

function referencedAssets(html) {
  const assets = new Set();
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
    assets.add(match[1]);
  }
  for (const match of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["']/gi)) {
    if (/stylesheet|modulepreload/i.test(match[0])) assets.add(match[1]);
  }
  return [...assets];
}

function normalizeReference(root, reference) {
  const clean = reference.replace(/^\.\//, '').split(/[?#]/)[0];
  return resolve(root, clean);
}

export async function analyzeBuild(buildRoot = join(PROJECT_ROOT, 'apps/web/dist')) {
  const root = resolve(buildRoot);
  const files = (await filesUnder(root)).sort();
  const html = await readFile(join(root, 'index.html'), 'utf8');
  let info = {};
  try {
    info = JSON.parse(await readFile(join(root, 'build-info.json'), 'utf8'));
  } catch {
    // 分析脚本也可用于尚未生成 build-info 的临时目录。
  }
  const hashCategories = await sourceHashCategories();
  const totals = {
    html: Buffer.byteLength(html),
    js: 0,
    css: 0,
    images: 0,
    other: 0,
    dataUriCount: 0,
    dataUriBytes: 0,
    externalImageCount: 0,
  };
  const categories = {};
  const shellFiles = [join(root, 'index.html')];
  const shellReferences = referencedAssets(html);

  for (const reference of shellReferences) {
    const file = normalizeReference(root, reference);
    if (file.startsWith(root + '/') || file.startsWith(root + '\\')) shellFiles.push(file);
  }

  for (const file of files) {
    const extension = extname(file).toLowerCase();
    const size = (await stat(file)).size;
    if (extension === '.js') totals.js += size;
    else if (extension === '.css') totals.css += size;
    else if (IMAGE_EXTENSIONS.has(extension)) {
      totals.images += size;
      totals.externalImageCount += 1;
      const hash = createHash('sha256')
        .update(await readFile(file))
        .digest('hex');
      const category = hashCategories.get(hash) ?? 'other-images';
      categories[category] = (categories[category] ?? 0) + size;
    } else if (extension !== '.html') totals.other += size;

    if (TEXT_EXTENSIONS.has(extension)) {
      const text = await readFile(file, 'utf8');
      for (const match of text.matchAll(DATA_URI)) {
        const bytes = Buffer.from(match[2], 'base64');
        totals.dataUriCount += 1;
        totals.dataUriBytes += bytes.length;
        const hash = createHash('sha256').update(bytes).digest('hex');
        const category = hashCategories.get(hash) ?? 'other-images';
        categories[category] = (categories[category] ?? 0) + bytes.length;
      }
    }
  }

  const shellBytes = shellFiles.reduce(
    (sum, file) => sum + (file.endsWith('.html') ? totals.html : 0),
    0,
  );
  let shellRaw = shellBytes;
  let shellGzip = gzipSync(html).length;
  for (const file of shellFiles) {
    if (file.endsWith('.html')) continue;
    try {
      const body = await readFile(file);
      shellRaw += body.length;
      shellGzip += gzipSync(body).length;
    } catch {
      // HTML 中引用的公共资源不存在时由构建校验负责报告。
    }
  }

  const mode = info.mode ?? (info.standalone ? 'portable' : 'directory');
  // 桌面端放宽（v1.2 §0 / M1）：directory 首屏预算管加载性能，保留不动；
  // portable 离线包体配额按桌面端实际体量上调（2026-12-17 决策记录见
  // docs/05_架构方案/门禁预算放宽决策记录_20261217.md），不再按移动端 20 MiB 卡。
  const budget =
    mode === 'portable'
      ? {
          shellRaw: 160 * 1024 * 1024,
          shellGzip: 160 * 1024 * 1024,
          dataUriBytes: 160 * 1024 * 1024,
        }
      : { shellRaw: 4 * 1024 * 1024, shellGzip: 1.5 * 1024 * 1024, dataUriBytes: 64 * 1024 };
  const checks = {
    shellRaw: shellRaw <= budget.shellRaw,
    shellGzip: shellGzip <= budget.shellGzip,
    dataUriBytes: totals.dataUriBytes <= budget.dataUriBytes,
  };

  return {
    root,
    mode,
    buildId: info.buildId ?? null,
    totals,
    categories,
    shell: {
      files: shellFiles.map((file) => relative(root, file).replaceAll('\\', '/')),
      rawBytes: shellRaw,
      gzipBytes: shellGzip,
    },
    budget,
    checks,
    ok: Object.values(checks).every(Boolean),
  };
}

function formatBytes(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

async function main() {
  const args = process.argv.slice(2);
  const root = args.find((arg) => !arg.startsWith('--')) ?? join(PROJECT_ROOT, 'apps/web/dist');
  const json = args.includes('--json');
  const enforce = args.includes('--budget');
  const result = await analyzeBuild(root);
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`构建分析：${result.root}`);
    console.log(`模式：${result.mode} ｜ buildId：${result.buildId ?? 'n/a'}`);
    console.log(
      `首屏壳：${formatBytes(result.shell.rawBytes)} 原始 / ${formatBytes(result.shell.gzipBytes)} gzip`,
    );
    console.log(
      `JS：${formatBytes(result.totals.js)} ｜ CSS：${formatBytes(result.totals.css)} ｜ 外部图片：${result.totals.externalImageCount} 张 / ${formatBytes(result.totals.images)}`,
    );
    console.log(
      `Data URI：${result.totals.dataUriCount} 张 / ${formatBytes(result.totals.dataUriBytes)}`,
    );
    console.log(
      `分类：${
        Object.entries(result.categories)
          .map(([key, value]) => `${key}=${formatBytes(value)}`)
          .join('，') || '无'
      }`,
    );
    console.log(`预算：${result.ok ? '通过' : '未通过'}`);
  }
  if (enforce && !result.ok) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
