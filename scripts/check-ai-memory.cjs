#!/usr/bin/env node
/**
 * AI 记忆层门禁（方案 §4）。
 *
 *   node scripts/check-ai-memory.cjs              # 提醒，退出 0
 *   node scripts/check-ai-memory.cjs --strict     # 有硬性违规退出 1
 *
 * 设计取舍：与 check-doc-sync.cjs 一致，默认非阻塞。脚本负责"别忘了看"，
 * 不替人判断一条经验值不值得写。纯文件扫描，无网络 / 无依赖 / 无 git log，目标 < 1s。
 */
const fs = require('node:fs');
const path = require('node:path');
const {
  ROOT,
  MEM_DIR,
  PENDING_DIR,
  KINDS,
  INDEX_FILE,
  REQUIRED_FIELDS,
  today,
  readIfExists,
  loadActive,
  loadArchive,
  readState,
  dateDaysAgo,
} = require('./lib/memory-parse.cjs');

const STRICT = process.argv.includes('--strict');
const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

// ── 目录与文件 ────────────────────────────────────────────────
if (!fs.existsSync(MEM_DIR)) {
  console.error(`[ai-memory] 目录不存在：docs/00_AI记忆`);
  process.exit(STRICT ? 1 : 0);
}
for (const meta of Object.values(KINDS)) {
  if (readIfExists(path.join(MEM_DIR, meta.file)) === null) fail(`缺少文件 docs/00_AI记忆/${meta.file}`);
}
if (readIfExists(path.join(MEM_DIR, INDEX_FILE)) === null) fail('缺少文件 docs/00_AI记忆/INDEX.md（跑 npm run memory:index）');

const { entries } = loadActive();
const archived = loadArchive().entries;

// ── 条目格式 ──────────────────────────────────────────────────
for (const entry of entries) {
  for (const field of REQUIRED_FIELDS) {
    if (!entry.field(field)) fail(`${entry.id} 缺字段「${field}」`);
  }
  if (!/结论：|做法：/.test(entry.body)) fail(`${entry.id} 缺字段「结论或做法」`);
  if (!/(?:[0-9a-f]{7,40}|docs\/99_归档|docs\/0\d_|agents\.md|方案)/i.test(entry.field('关联'))) {
    fail(`${entry.id} 关联段没有可追溯指针`);
  }
  const lines = entry.lines.filter((line) => line.trim()).length;
  if (lines > 12) fail(`${entry.id} 单条 ${lines} 行，超过 12 行上限`);
  const age = dateDaysAgo(entry.field('最后验证'));
  if (age > 90) warn(`${entry.id} 最后验证于 ${entry.field('最后验证')}，超过 90 天未复核`);
}

// ── ID 唯一 ───────────────────────────────────────────────────
const seen = new Set();
for (const entry of [...entries, ...archived]) {
  if (seen.has(entry.id)) fail(`ID 重复：${entry.id}`);
  seen.add(entry.id);
}

// ── 单文件上限 ────────────────────────────────────────────────
for (const [prefix, meta] of Object.entries(KINDS)) {
  const count = entries.filter((entry) => entry.kind === prefix).length;
  if (count > meta.max) fail(`${meta.file} 有 ${count} 条，超过上限 ${meta.max}`);
}

// ── INDEX 与三文件同步（INDEX 是生成物）────────────────────────
const indexText = readIfExists(path.join(MEM_DIR, INDEX_FILE)) || '';
const indexIds = new Set([...indexText.matchAll(/^\| ([DGL]-\d{8}-\d{2}) \|/gm)].map((m) => m[1]));
for (const entry of entries) {
  if (!indexIds.has(entry.id)) fail(`INDEX.md 缺 ${entry.id}，跑 npm run memory:index`);
}
for (const id of indexIds) {
  if (!seen.has(id)) fail(`INDEX.md 有多余条目 ${id}，跑 npm run memory:index`);
}

// ── 规则文件入口 ──────────────────────────────────────────────
// 仓库里的文件名是 AGENTS.md（大写）；Linux runner 区分大小写，不能只按小写读。
const RULE_FILES = ['AGENTS.md', 'agents.md'];
const ruleFile = RULE_FILES.find((name) => fs.existsSync(path.join(ROOT, name)));
if (!ruleFile) {
  fail('找不到 AGENTS.md');
} else if (!(readIfExists(path.join(ROOT, ruleFile)) || '').includes('00_AI记忆/INDEX.md')) {
  fail(`${ruleFile} 第三节缺少 docs/00_AI记忆/INDEX.md 指针`);
}

// ── 数字不重复（基线动态解析，非硬编码）───────────────────────
const map = readIfExists(path.join(ROOT, 'docs', '00_项目地图.md')) || '';
const baseline = new Set();
const section = /## 一、当前基线([\s\S]*?)\n## /.exec(map);
if (section) {
  for (const match of section[1].matchAll(/(\d+)\s*(表|条|项|张)/g)) baseline.add(match[0].replace(/\s+/g, ''));
}
for (const entry of entries) {
  for (const line of entry.lines) {
    const compact = line.replace(/\s+/g, '');
    for (const number of baseline) {
      if (compact.includes(number) && !compact.includes('项目地图')) {
        warn(`${entry.id} 出现基线数字「${number}」且无项目地图指针`);
      }
    }
  }
}

// ── 重复标题 ──────────────────────────────────────────────────
const titles = new Map();
for (const entry of entries) {
  const key = entry.title.replace(/[\s·，,。]/g, '');
  if (titles.has(key)) warn(`标题疑似重复：${titles.get(key)} / ${entry.id}`);
  else titles.set(key, entry.id);
}

// ── 候选区堆积 ────────────────────────────────────────────────
if (fs.existsSync(PENDING_DIR)) {
  for (const file of fs.readdirSync(PENDING_DIR)) {
    const match = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(file);
    if (match && dateDaysAgo(match[1]) > 14) warn(`候选 ${file} 超过 14 天未处理`);
  }
}

// ── 整理到期 ──────────────────────────────────────────────────
const state = readState();
const compactByDate = !state.lastCompact || dateDaysAgo(state.lastCompact) >= 14;
const compactByCount = entries.length >= 10 + archived.length;
if (compactByDate || compactByCount) {
  warn(`该跑 npm run memory:compact 了（距上次 ${state.lastCompact || '从未'}，active ${entries.length} 条）`);
}

// ── 输出 ──────────────────────────────────────────────────────
const tag = STRICT ? '[ai-memory:strict]' : '[ai-memory]';
if (errors.length) {
  console.error(`${tag} 硬性违规 ${errors.length} 项：`);
  for (const item of errors) console.error(`  ✗ ${item}`);
} else {
  console.log(`${tag} 硬性违规 0 项（active ${entries.length} / archive ${archived.length}，${today()}）`);
}
if (warnings.length) {
  console.log(`${tag} 提醒 ${warnings.length} 项：`);
  for (const item of warnings) console.log(`  · ${item}`);
}
process.exit(STRICT && errors.length ? 1 : 0);
