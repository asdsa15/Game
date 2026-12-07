#!/usr/bin/env node
/**
 * 文档同步提醒（README 维护约定第 1 条：改结构要更新项目地图）。
 *
 * 判定：一次改动触及 `packages/**` 或 `apps/**` 的源码，却没有同时更新
 * `docs/00_项目地图.md`、`README.md` 或 `架构分析文档.md` 之一 → 提醒。
 *
 * 用法：
 *   node scripts/check-doc-sync.cjs                 # 提醒，退出码 0
 *   node scripts/check-doc-sync.cjs --strict        # 有漂移即退出 1
 *   DOC_SYNC_BASE=origin/master node scripts/...    # 指定比对基线
 *
 * 设计取舍：默认非阻塞。文档该不该改是判断题，脚本只负责"别忘了看"，
 * 不替人判断这次改动是否真的需要动文档。
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const STRICT = process.argv.includes('--strict');

const DOC_TARGETS = ['docs/00_项目地图.md', 'README.md', '架构分析文档.md'];
const CODE_PREFIXES = ['packages/', 'apps/'];
/** 纯测试/纯产物改动不要求动文档。 */
const CODE_IGNORES = [/\.test\.ts$/, /\/e2e\//, /\/dist\//, /\.snap$/];

function git(args) {
  // core.quotepath=false：否则中文路径会被 git 输出成 "docs/00_\351..."，
  // 与 DOC_TARGETS 的字面路径对不上，已同步的文档也会被误报为未同步。
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function resolveBase() {
  const explicit = process.env.DOC_SYNC_BASE;
  if (explicit) return explicit;
  for (const candidate of ['origin/master', 'origin/main', 'HEAD~1']) {
    try {
      git(['rev-parse', '--verify', '--quiet', `${candidate}^{commit}`]);
      return candidate;
    } catch {
      // 继续尝试下一个
    }
  }
  return '';
}

const base = resolveBase();
if (!base) {
  console.log('[doc-sync] 找不到可比对的基线（无 origin/master、无 HEAD~1），跳过。');
  process.exit(0);
}

let changed = [];
try {
  // 两参数形式比对「基线 → 工作树」，既覆盖已提交改动，也覆盖未提交改动。
  changed = git(['diff', '--name-only', base])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  // 未跟踪的新文件也算改动（git diff 看不到它们）。
  const untracked = git(['ls-files', '--others', '--exclude-standard'])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  changed = [...new Set([...changed, ...untracked])];
} catch {
  console.log(`[doc-sync] 无法比对 ${base}，跳过。`);
  process.exit(0);
}

const code = changed.filter(
  (file) =>
    CODE_PREFIXES.some((prefix) => file.startsWith(prefix)) &&
    !CODE_IGNORES.some((rule) => rule.test(file)),
);
const docs = changed.filter((file) => DOC_TARGETS.includes(file));

if (!code.length || docs.length) {
  console.log(`[doc-sync] 通过：源码改动 ${code.length} 个，文档改动 ${docs.length} 个。`);
  process.exit(0);
}

console.log(`[doc-sync] 提醒：相对 ${base} 改了 ${code.length} 个源码文件，但没有同步文档。`);
for (const file of code.slice(0, 12)) console.log(`  · ${file}`);
if (code.length > 12) console.log(`  … 另有 ${code.length - 12} 个`);
console.log(`  可选文档：${DOC_TARGETS.join(' / ')}`);
process.exit(STRICT ? 1 : 0);
