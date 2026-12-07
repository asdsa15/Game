#!/usr/bin/env node
/**
 * L1 批次门禁（维护提速方案 T1）。
 *
 *   npm run verify:quick            # 按改动映射受影响 workspace 跑 typecheck + 单测
 *   npm run verify:quick -- --dry-run   # 只打印将要执行的命令
 *
 * 设计原则（与 AGENTS.md 第四节一致）：
 * 1. 只跑受影响的包，全量交给 CI（L2）与发布门禁（L3）。
 * 2. 依赖连坐：core / content / contracts 是双端共享的基础包，改动必须连坐 web + api。
 * 3. 不跑 build：产物只在 L2/L3 验证，L1 越短越好。
 * 4. 前置校验：`@smoke` 标签不足 smokeMin 条时拒绝启动——grep 空匹配会静默通过，等于没验。
 *    门槛配置化且只升不降（scripts/verify-quick.config.json，清理审查 C2）。
 *
 * 退出码：0 通过；1 有检查失败；2 前置条件不满足（未开跑）。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const DRY_RUN = process.argv.includes('--dry-run');

/** @smoke 下限：读配置并与 HEAD 比对做「只升不降」棘轮，魔数不再散落在脚本里。 */
function loadSmokeMin() {
  const configFile = resolve(ROOT, 'scripts/verify-quick.config.json');
  let current;
  try {
    current = JSON.parse(readFileSync(configFile, 'utf8')).smokeMin;
  } catch {
    console.error('[verify:quick] 缺少 scripts/verify-quick.config.json 或其中没有 smokeMin。');
    process.exit(2);
  }
  if (!Number.isInteger(current) || current < 1) {
    console.error(`[verify:quick] smokeMin 必须是 ≥ 1 的整数，当前：${current}`);
    process.exit(2);
  }
  try {
    const raw = execFileSync('git', ['show', 'HEAD:scripts/verify-quick.config.json'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const previous = JSON.parse(raw).smokeMin;
    if (Number.isInteger(previous) && current < previous && !process.env.WENDAO_ALLOW_SMOKE_DROP) {
      console.error(
        `[verify:quick] 拒绝启动：smokeMin 被下调（${previous} → ${current}）。\n` +
          '  冒烟门槛只升不降；确需下调时设 WENDAO_ALLOW_SMOKE_DROP=1，并在提交信息写明理由。',
      );
      process.exit(2);
    }
  } catch {
    // 首次入库或不在 git 仓库：没有可比基线，跳过棘轮比对。
  }
  return current;
}

const SMOKE_MIN = loadSmokeMin();

/** 包名 → 目录（用于打印与定位）。 */
const WORKSPACES = {
  contracts: '@wendao/contracts',
  content: '@wendao/content',
  core: '@wendao/core',
  sim: '@wendao/sim',
  api: '@wendao/api',
  web: '@wendao/web',
};

/** 基础包改动 → 必须连坐的消费者。宁可多跑一个包的单测，也不放过跨端回归。 */
const DEPENDENTS = {
  contracts: ['contracts', 'core', 'sim', 'content', 'api', 'web'],
  content: ['content', 'core', 'sim', 'api', 'web'],
  core: ['core', 'sim', 'api', 'web'],
  sim: ['sim'],
  api: ['api'],
  web: ['web'],
};

/** 根级共享配置一改，所有包都可能受影响。 */
const ROOT_TRIGGERS = [
  /^package\.json$/,
  /^package-lock\.json$/,
  /^tsconfig\.base\.json$/,
  /^eslint\.config\.mjs$/,
  /^\.prettierrc/,
  /^\.prettierignore$/,
  /^scripts\//,
  /^\.github\//,
];

/** art 子域 → 对应的对账脚本（只跑改动域，避免每次四套抠图都跑一遍）。 */
const ART_CHECKS = [
  [/^art\/ui\//, 'check:art:ui'],
  [/^art\/plan-b\//, 'check:art:plan-b'],
  [/^art\/brand\//, 'check:art:brand'],
  [/^art\/batch9\//, 'check:art:batch9'],
  [/^art\/pipeline\//, 'check:art:scenes:keys'],
];

function git(args) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function changedFiles() {
  try {
    const tracked = git(['diff', '--name-only', 'HEAD']).split('\n');
    const untracked = git(['ls-files', '--others', '--exclude-standard']).split('\n');
    return [...new Set([...tracked, ...untracked].map((line) => line.trim()).filter(Boolean))].map(
      (file) => file.replaceAll('\\', '/'),
    );
  } catch {
    // 没有 HEAD（全新仓库）或不在 git 仓库：退回全量，安全优先。
    return null;
  }
}

/** 改动清单 → 受影响 workspace + 额外检查。 */
export function planFor(files) {
  const workspaces = new Set();
  const extras = [];
  const skipped = [];

  for (const file of files) {
    if (file.startsWith('packages/')) {
      const name = file.split('/')[1];
      for (const target of DEPENDENTS[name] ?? []) workspaces.add(target);
      if (name === 'content') extras.push('check:content', 'check:content:fresh');
      continue;
    }
    if (file.startsWith('apps/web/')) {
      workspaces.add('web');
      continue;
    }
    if (file.startsWith('apps/api/')) {
      workspaces.add('api');
      continue;
    }
    if (ROOT_TRIGGERS.some((rule) => rule.test(file))) {
      for (const name of Object.keys(WORKSPACES)) workspaces.add(name);
      continue;
    }
    if (file.startsWith('art/')) {
      for (const [rule, script] of ART_CHECKS) if (rule.test(file)) extras.push(script);
      continue;
    }
    // docs/**、mobile/**、desktop/**、AGENTS.md 等：不影响代码门禁。
    skipped.push(file);
  }

  return { workspaces, extras: [...new Set(extras)], skipped };
}

function smokeCount() {
  const result = spawnSync(
    NPM,
    ['-w', '@wendao/web', 'run', 'test:e2e', '--', '--grep', '@smoke', '--list'],
    { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' },
  );
  if (result.status !== 0) {
    throw new Error(`无法统计 @smoke 用例：\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
  const match = /Total:\s*(\d+)\s+tests?/i.exec(result.stdout ?? '');
  return match ? Number(match[1]) : 0;
}

function run(label, command, args) {
  const started = Date.now();
  process.stdout.write(`\n▶ ${label}\n  ${command} ${args.join(' ')}\n`);
  if (DRY_RUN) return { ok: true, skipped: true, ms: 0 };
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  const ms = Date.now() - started;
  process.stdout.write(
    `  ${result.status === 0 ? '✓' : '✗'} ${label} · ${(ms / 1000).toFixed(1)}s\n`,
  );
  return { ok: result.status === 0, skipped: false, ms };
}

function main() {
  const files = changedFiles();
  if (files === null) {
    console.log('[verify:quick] 拿不到 git 改动清单，退回全量 typecheck + test。');
    const fallback = { workspaces: new Set(Object.keys(WORKSPACES)), extras: [], skipped: [] };
    return execute(fallback);
  }
  if (files.length === 0) {
    console.log('[verify:quick] 工作树干净，无改动可验。');
    return 0;
  }
  const plan = planFor(files);
  console.log(
    `[verify:quick] 改动 ${files.length} 个文件 → 受影响 workspace：${
      plan.workspaces.size ? [...plan.workspaces].join(', ') : '（无）'
    }`,
  );
  if (plan.extras.length) console.log(`[verify:quick] 附加检查：${plan.extras.join(', ')}`);
  if (plan.skipped.length)
    console.log(`[verify:quick] 跳过代码门禁：${plan.skipped.length} 个文档/产物文件`);
  return execute(plan);
}

function execute(plan) {
  const workspaces = [...plan.workspaces];
  const needsWeb = plan.workspaces.has('web');

  // 前置校验：@smoke 不足 smokeMin 条时 grep 会空跑，quick 等于没验。
  if (needsWeb) {
    const count = smokeCount();
    if (count < SMOKE_MIN) {
      console.error(
        `[verify:quick] 拒绝启动：@smoke 用例只有 ${count} 条（要求 ≥ ${SMOKE_MIN}）。\n` +
          '  grep 空匹配会静默通过，等于没验。先给黄金路径补 @smoke 标签（见 AGENTS.md 第四节）。',
      );
      return 2;
    }
    console.log(`[verify:quick] @smoke 用例 ${count} 条，满足 ≥ ${SMOKE_MIN} 的前置要求。`);
  }

  const failures = [];
  const timings = [];

  for (const name of workspaces) {
    const pkg = WORKSPACES[name];
    const typecheck = run(`${pkg} · typecheck`, NPM, ['-w', pkg, 'run', 'typecheck']);
    timings.push(typecheck);
    if (!typecheck.ok) failures.push(`${pkg} typecheck`);

    const testScript = pkg === '@wendao/api' ? 'test:quick' : 'test';
    const test = run(`${pkg} · ${testScript}`, NPM, ['-w', pkg, 'run', testScript]);
    timings.push(test);
    if (!test.ok) failures.push(`${pkg} test`);
  }

  for (const script of plan.extras) {
    const check = run(`root · ${script}`, NPM, ['run', script]);
    timings.push(check);
    if (!check.ok) failures.push(script);
  }

  if (needsWeb && !failures.length) {
    const smoke = run('web · e2e @smoke', NPM, [
      '-w',
      '@wendao/web',
      'run',
      'test:e2e',
      '--',
      '--grep',
      '@smoke',
    ]);
    timings.push(smoke);
    if (!smoke.ok) failures.push('web e2e @smoke');
  }

  // 记忆层提醒：与 check-doc-sync 同款非阻塞语义——只负责"别忘了看"，不进 failures。
  if (!DRY_RUN) {
    const memory = spawnSync(process.execPath, [resolve(ROOT, 'scripts/check-ai-memory.cjs')], {
      cwd: ROOT,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
    if (memory.stdout?.trim()) process.stdout.write(`${memory.stdout.trimEnd()}\n`);
    if (memory.stderr?.trim()) process.stderr.write(`${memory.stderr.trimEnd()}\n`);
  }

  const total = timings.reduce((sum, item) => sum + item.ms, 0);
  console.log(
    `\n[verify:quick] ${failures.length ? '失败' : '通过'} · 合计 ${(total / 1000).toFixed(1)}s`,
  );
  if (failures.length) {
    console.log(`  未通过：${failures.join('、')}`);
    return 1;
  }
  if (!DRY_RUN) console.log('  提交前只需这一层；全量（build + 52 条 e2e）交给 CI / 发布门禁。');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
