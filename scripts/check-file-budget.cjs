#!/usr/bin/env node
/**
 * 关键单体行数预算（维护提速方案 T6）。
 *
 *   npm run check:budget
 *   node scripts/check-file-budget.cjs --allow-raise   # 确需调高时显式放行（须在提交信息说明）
 *
 * 两条规则，缺一不可：
 * 1. 当前行数不得超过 `scripts/file-budget.json` 的上限。
 * 2. 上限本身不得高于 HEAD 版本——「只降不升」如果只写在文档里，下一个人加十行就会顺手调高。
 *
 * 与 analyze:dist --budget 同一思路：约束靠脚本执行，不靠自觉。
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const BUDGET_FILE = path.join(ROOT, 'scripts/file-budget.json');
const ALLOW_RAISE = process.argv.includes('--allow-raise');

function fail(message) {
  console.error(`[budget] ${message}`);
  process.exit(1);
}

if (!fs.existsSync(BUDGET_FILE)) fail('缺少 scripts/file-budget.json');

const budgets = JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8')).files ?? {};
const entries = Object.entries(budgets);
if (!entries.length) fail('预算表为空：至少列一个关键文件');

const rows = [];
let failed = false;

for (const [relative, cap] of entries) {
  const absolute = path.join(ROOT, relative);
  if (!fs.existsSync(absolute)) {
    rows.push([relative, '缺失', String(cap), '✗']);
    failed = true;
    continue;
  }
  const text = fs.readFileSync(absolute, 'utf8').replace(/\r\n/g, '\n');
  // 去掉文件末尾换行产生的空段，保持与编辑器行号一致。
  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  const actual = body.split('\n').length;
  if (actual > cap) {
    rows.push([relative, String(actual), String(cap), '✗']);
    failed = true;
  } else {
    rows.push([relative, String(actual), String(cap), '✓']);
  }
}

// 「只降不升」：上限只能往下调。
let previous = null;
try {
  const raw = execFileSync('git', ['show', 'HEAD:scripts/file-budget.json'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  previous = JSON.parse(raw).files ?? null;
} catch {
  // 首次入库或不在 git 仓库：没有可比基线，跳过。
}

if (previous && !ALLOW_RAISE) {
  for (const [relative, cap] of entries) {
    const before = previous[relative];
    if (typeof before === 'number' && cap > before) {
      console.error(`[budget] ${relative} 的上限被调高：${before} → ${cap}`);
      failed = true;
    }
  }
}

const width = Math.max(...rows.map((row) => row[0].length), 4);
console.log(`${'文件'.padEnd(width)}  ${'当前'.padStart(6)}  ${'上限'.padStart(6)}  结果`);
for (const [file, actual, cap, mark] of rows) {
  console.log(`${file.padEnd(width)}  ${actual.padStart(6)}  ${cap.padStart(6)}  ${mark}`);
}

if (failed) {
  console.error(
    '\n[budget] 未通过：关键文件不得超限，上限不得调高。\n' +
      '  正确做法是把这一段拆成独立组件 / 下沉样式，而不是改大数字。\n' +
      '  确有结构性理由要调高时：node scripts/check-file-budget.cjs --allow-raise，并在提交信息写明原因。',
  );
  process.exit(1);
}
console.log('\n[budget] 通过：关键文件体量未增长。');
