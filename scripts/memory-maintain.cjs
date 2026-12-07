#!/usr/bin/env node
/**
 * AI 记忆层整理工具（方案 §4）：生成 INDEX / 归档失效条目 / 体检。
 *
 *   node scripts/memory-maintain.cjs                    # 三项全做，dry-run
 *   node scripts/memory-maintain.cjs --index --write    # 重生成 INDEX
 *   node scripts/memory-maintain.cjs --compact --write  # 归档失效超 60 天的条目
 *   node scripts/memory-maintain.cjs --audit            # 只体检
 *
 * 默认 dry-run；只有 --write 才落盘。无依赖、无网络，目标 < 1s。
 */
const fs = require('node:fs');
const path = require('node:path');
const {
  MEM_DIR,
  KINDS,
  ARCHIVE_FILE,
  INDEX_FILE,
  today,
  readIfExists,
  loadActive,
  loadArchive,
  readState,
  writeState,
  dateDaysAgo,
} = require('./lib/memory-parse.cjs');

const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const ONLY = ['--index', '--compact', '--audit'].filter((flag) => args.includes(flag));
const modes = ONLY.length ? ONLY : ['--index', '--compact', '--audit'];
const state = readState();
const store = loadActive();
const archive = loadArchive();
const changed = [];

function entryBlock(entry, extra = []) {
  return [...entry.lines, ...extra].join('\n').trimEnd();
}

// ── --index：INDEX 是生成物，人不要手改表格 ────────────────────
if (modes.includes('--index')) {
  const counts = {};
  const sections = [];
  for (const [prefix, meta] of Object.entries(KINDS)) {
    const items = store.entries.filter((entry) => entry.kind === prefix);
    counts[prefix] = items.length;
    const rows = items.length
      ? items.map((entry) => `| ${entry.id} | ${entry.title} | ${entry.date} | active |`).join('\n')
      : '| — | （暂无条目） | — | — |';
    sections.push(`### ${meta.label} · ${meta.file}\n\n| ID | 标题 | 日期 | 状态 |\n|---|---|---|---|\n${rows}`);
  }
  const content = `# AI 记忆索引（INDEX）

<!-- memory-state
last-compact: ${state.lastCompact || ''}
last-review: ${state.lastReview || ''}
-->

> 生成物：\`npm run memory:index\` 重生成，不要手改下方表格。
> 本文件是**历史经验**入口；当前状态看 \`docs/00_项目地图.md\`，硬规则看 \`agents.md\`。
> 当前 active：决策 ${counts.D} / 死路 ${counts.G} / 经验 ${counts.L}；归档 ${archive.entries.length} 条。

## 一、读取顺序

1. \`agents.md\`（规则层，含高频环境坑）
2. \`docs/00_项目地图.md\`（当前状态与基线，唯一真源）
3. 本文件（历史经验全貌，≤ 80 行）
4. 按需下钻三类文件；细节证据再去 \`docs/99_归档/\`

## 二、三类边界

| 文件 | 存什么 | 不存什么 |
|---|---|---|
| \`DECISIONS.md\` | 架构 / 工具 / 流程选择的理由 | 当前状态数字（引项目地图） |
| \`GRAVEYARD.md\` | 已证伪路径、失败原因、复现条件 | 高频环境坑（留 agents.md §七） |
| \`LESSONS.md\` | 验证过的做法 + 适用边界 | 硬约束（写进 ESLint / 测试 / CI） |

判定优先级：能机制化 → 写进工具；不能机制化但高频 → agents.md §七；低频决策级 → 本目录。
无 commit / 文档指针的条目不写。

## 三、条目总表（自动生成）

${sections.join('\n\n')}

## 四、追加格式

\`\`\`markdown
### D-20261207-01 · 动宾短语标题
- 日期：YYYY-MM-DD
- 关联：commit abc1234 / docs/99_归档/xxx.md
- 背景：一句话处境
- 结论：一句话，可证伪、可执行
- 适用边界：什么情况成立，什么情况别套用
- 最后验证：YYYY-MM-DD
\`\`\`

前缀：D=决策、G=死路、L=经验；序号按当日递增。每天 ≤ 3 条，同主题 7 天冷却。

## 五、维护节拍

| 频率 | 命令 | 做什么 |
|---|---|---|
| 每次提交 | \`npm run check:ai-memory\` | 格式 / ID / 体量 / 指针校验（非阻塞） |
| 每天 22:30 | 每日蒸馏任务 | 预筛提交 → 产出 \`_pending/YYYY-MM-DD.md\` 候选 |
| 新增 ≥ 10 条或距上次 ≥ 14 天 | \`npm run memory:compact\` | 归档失效条目、重生成 INDEX |
| 每月 / 发版前 | \`npm run memory:audit\` | 查 stale / 无指针 / 超限 / 候选堆积 |
`;
  const target = path.join(MEM_DIR, INDEX_FILE);
  if (WRITE) {
    fs.writeFileSync(target, content, 'utf8');
    changed.push(`生成 ${INDEX_FILE}`);
  } else {
    console.log(`[dry-run] 将生成 ${INDEX_FILE}（${content.split('\n').length} 行）`);
  }
}

// ── --compact：失效超 60 天移入 ARCHIVE ────────────────────────
if (modes.includes('--compact')) {
  const moved = [];
  const keep = {};
  for (const entry of store.entries) {
    if (entry.isSuperseded && dateDaysAgo(entry.invalidAt) >= 60) moved.push(entry);
    else (keep[entry.kind] ||= []).push(entry);
  }
  for (const entry of moved) {
    console.log(`[compact] ${entry.id} → ${ARCHIVE_FILE}（失效于 ${entry.invalidAt}）`);
  }
  if (!moved.length) console.log('[compact] 没有失效超过 60 天的条目。');
  if (WRITE) {
    if (moved.length) {
      for (const [prefix, meta] of Object.entries(KINDS)) {
        const target = path.join(MEM_DIR, meta.file);
        const head = store.head[prefix] || `# ${meta.file}`;
        const blocks = (keep[prefix] || []).map((entry) => entryBlock(entry));
        fs.writeFileSync(target, `${head}\n\n${blocks.join('\n\n')}\n`, 'utf8');
      }
      const archiveText = readIfExists(path.join(MEM_DIR, ARCHIVE_FILE)) || '';
      const additions = moved.map((entry) => entryBlock(entry, [`- 归档于：${today()}`]));
      fs.writeFileSync(path.join(MEM_DIR, ARCHIVE_FILE), `${archiveText.trimEnd()}\n\n${additions.join('\n\n')}\n`, 'utf8');
      changed.push(`归档 ${moved.length} 条到 ${ARCHIVE_FILE}`);
    }
    // 即使没有条目可归档，也推进锚点，否则"该整理"提醒会一直挂着重演。
    state.lastCompact = today();
    writeState(state);
  }
}

// ── --audit：确定性体检，不用 AI ───────────────────────────────
if (modes.includes('--audit')) {
  const issues = [];
  const titles = new Map();
  for (const entry of store.entries) {
    const key = entry.title.replace(/[\s·，,。]/g, '');
    if (titles.has(key)) issues.push(`标题疑似重复 ${titles.get(key)} / ${entry.id}`);
    else titles.set(key, entry.id);
    const age = dateDaysAgo(entry.field('最后验证'));
    if (age > 90) issues.push(`${entry.id} 超 90 天未验证`);
    if (!entry.field('关联')) issues.push(`${entry.id} 无关联指针`);
  }
  for (const [prefix, meta] of Object.entries(KINDS)) {
    const count = store.entries.filter((entry) => entry.kind === prefix).length;
    if (count > meta.max) issues.push(`${meta.file} ${count} 条 > 上限 ${meta.max}`);
    console.log(`[audit] ${meta.file}：${count} / ${meta.max}`);
  }
  const pending = fs.existsSync(path.join(MEM_DIR, '_pending'))
    ? fs.readdirSync(path.join(MEM_DIR, '_pending')).filter((file) => /^\d{4}-\d{2}-\d{2}\.md$/.test(file))
    : [];
  console.log(`[audit] 候选未合并：${pending.length} 份；active ${store.entries.length} / archive ${archive.entries.length}`);
  console.log(`[audit] last-compact ${state.lastCompact || '从未'} / last-review ${state.lastReview || '从未'}`);
  if (!issues.length) console.log('[audit] 无异常。');
  for (const issue of issues) console.log(`[audit] ! ${issue}`);
}

console.log(WRITE ? `[memory] 已落盘：${changed.join('；') || '无变化'}` : `[memory] dry-run 完成，加 --write 才落盘。`);
