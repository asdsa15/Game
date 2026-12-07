#!/usr/bin/env node
/**
 * 每日蒸馏的输入预筛（方案 §4 / 每日任务提示词）。
 *
 *   node scripts/memory-digest.mjs                    # 打印候选，不落盘
 *   node scripts/memory-digest.mjs --write            # 写 _pending/YYYY-MM-DD.input.md + 候选骨架
 *   node scripts/memory-digest.mjs --mark <sha|date>  # 推进 INDEX 的 last-review
 *
 * 只做确定性的活：读 git log、筛提交、写输入包。不调用 AI、不改三份主文件、不 push。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import memory from './lib/memory-parse.cjs';

const { MEM_DIR, today, stamp } = memory;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const markIndex = args.indexOf('--mark');
const markValue = markIndex >= 0 ? args[markIndex + 1] : undefined;
const MARK =
  markIndex >= 0 ? (markValue && !markValue.startsWith('--') ? markValue : stamp()) : undefined;

function git(argList) {
  return execFileSync('git', argList, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function state() {
  const index = join(MEM_DIR, 'INDEX.md');
  const text = existsSync(index) ? readFileSync(index, 'utf8') : '';
  const block = /<!-- memory-state\n([\s\S]*?)-->/.exec(text);
  const out = { lastCompact: '', lastReview: '' };
  if (!block) return out;
  for (const line of block[1].split('\n')) {
    const pair = /^\s*(last-compact|last-review):\s*(.+)$/.exec(line);
    if (!pair) continue;
    if (pair[1] === 'last-compact') out.lastCompact = pair[2].trim();
    else out.lastReview = pair[2].trim();
  }
  return out;
}

function setState(next) {
  const index = join(MEM_DIR, 'INDEX.md');
  if (!existsSync(index)) throw new Error('INDEX.md 不存在，先跑 npm run memory:index');
  const block = `<!-- memory-state\nlast-compact: ${next.lastCompact || ''}\nlast-review: ${next.lastReview || ''}\n-->`;
  const original = readFileSync(index, 'utf8');
  const updated = /<!-- memory-state\n[\s\S]*?-->/.test(original)
    ? original.replace(/<!-- memory-state\n[\s\S]*?-->/, block)
    : `${block}\n${original}`;
  writeFileSync(index, updated, 'utf8');
}

const current = state();

if (MARK !== undefined) {
  current.lastReview = MARK || stamp();
  setState(current);
  console.log(`[digest] last-review → ${current.lastReview}`);
  process.exit(0);
}

const since = current.lastReview || '14 days ago';
let raw = '';
try {
  raw = git([
    'log',
    `--since=${since}`,
    '--date=short',
    '--pretty=format:%H%x1f%ad%x1f%s%x1f%b%x1e',
  ]);
} catch (error) {
  console.error(`[digest] git log 失败：${error.message}`);
  process.exit(1);
}

const commits = raw
  .split('\x1e')
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const [sha, date, subject, body = ''] = line.split('\x1f');
    return { sha, date, subject: subject || '', body: body.trim() };
  });

const CANDIDATE_SUBJECT = /^(fix|revert|perf)(\(|!|:)/i;
const CANDIDATE_BODY = /根因|踩坑|回滚|教训|漂移|误报|推翻|别再试/;
const candidates = commits.filter(
  (commit) => CANDIDATE_SUBJECT.test(commit.subject) || CANDIDATE_BODY.test(commit.body),
);

console.log(
  `[digest] ${since} 以来 ${commits.length} 次提交，预筛出 ${candidates.length} 条候选。`,
);
if (!candidates.length) {
  console.log('[digest] 今日无新增。把结果记为"无新增"即可，不要为了产出而写条目。');
}

const lines = [
  `# 每日蒸馏输入包 · ${today()}`,
  '',
  `- 上次 last-review：${current.lastReview || '无（按 14 天回溯）'}`,
  `- 提交总数：${commits.length}；预筛候选：${candidates.length}`,
  '- 预筛规则：`fix/revert/perf` 开头，或 body 含根因/踩坑/回滚/教训/漂移/误报/推翻/别再试',
  '- 注意：预筛只是候选，不是结论。逐条判断是否真的产生了可复用认知。',
  '',
];

for (const commit of candidates.slice(0, 12)) {
  let files = '';
  try {
    files = git(['show', '--pretty=format:', '--name-only', commit.sha])
      .split('\n')
      .map((file) => file.trim())
      .filter(Boolean)
      .slice(0, 12)
      .join(', ');
  } catch {
    files = '（无法读取文件清单）';
  }
  lines.push(
    `### ${commit.sha.slice(0, 7)} · ${commit.subject}`,
    '',
    `- 日期：${commit.date}`,
    `- 改动文件：${files}`,
    `- 提交正文：${commit.body.replace(/\n/g, ' / ') || '（无）'}`,
    '- 待判断：这是重复踩过的坑、被推翻的决策，还是可复用做法？没有认知就跳过。',
    '',
  );
}

const inputText = `${lines.join('\n').trimEnd()}\n`;
if (WRITE) {
  const inputFile = join(MEM_DIR, '_pending', `${today()}.input.md`);
  const candidateFile = join(MEM_DIR, '_pending', `${today()}.md`);
  writeFileSync(inputFile, inputText, 'utf8');
  if (!existsSync(candidateFile)) {
    const firstSha = candidates[0]?.sha.slice(0, 7) || '';
    const skeleton = [
      `# 每日蒸馏候选 · ${today()}`,
      '',
      `> 输入包：${today()}.input.md。最多 3 条；无新增就把本文件改成一行“今日无新增”。`,
      '> 合并进主文件前必须补齐：日期 / 关联(commit 指针) / 背景 / 结论或做法 / 适用边界 / 最后验证。',
      '',
      candidates.length
        ? [
            `### D-${today().replaceAll('-', '')}-01 · 待填标题`,
            `- 日期：${today()}`,
            `- 关联：commit ${firstSha}`,
            '- 背景：',
            '- 结论：',
            '- 适用边界：',
            `- 最后验证：${today()}`,
          ].join('\n')
        : '今日无新增。',
      '',
    ].join('\n');
    writeFileSync(candidateFile, skeleton, 'utf8');
  }
  console.log(`[digest] 已写入 _pending/${today()}.input.md 与 _pending/${today()}.md`);
} else {
  console.log('[dry-run] 加 --write 才写入 _pending/。');
  console.log(inputText);
}
