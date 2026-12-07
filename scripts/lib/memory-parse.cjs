#!/usr/bin/env node
/**
 * AI 记忆层的公共解析工具（check / maintain 共用）。
 * 纯文件读写，无依赖、无网络、无 git 调用。
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const MEM_DIR = path.join(ROOT, 'docs', '00_AI记忆');
const PENDING_DIR = path.join(MEM_DIR, '_pending');

/** 三类主文件：前缀、文件名、中文标签、active 条数上限（只降不升）。 */
const KINDS = {
  D: { file: 'DECISIONS.md', label: '决策', max: 60 },
  G: { file: 'GRAVEYARD.md', label: '死路', max: 40 },
  L: { file: 'LESSONS.md', label: '经验', max: 40 },
};

const ARCHIVE_FILE = 'ARCHIVE.md';
const INDEX_FILE = 'INDEX.md';
const ID_RE = /^### ([DGL])-(\d{8})-(\d{2}) · (.+)$/;
const REQUIRED_FIELDS = ['日期', '关联', '适用边界', '最后验证'];

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const hh = p(Math.floor(Math.abs(off) / 60));
  const mm = p(Math.abs(off) % 60);
  return `${today()}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${hh}:${mm}`;
}

function readIfExists(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** 拆出条目块，保留文件头（第一个条目之前的内容）。 */
function splitEntries(text) {
  const lines = text.split(/\r?\n/);
  const head = [];
  const entries = [];
  let current = null;
  let i = 0;
  for (; i < lines.length; i += 1) {
    const line = lines[i];
    const match = ID_RE.exec(line);
    if (match) {
      if (current) entries.push(current);
      current = {
        id: `${match[1]}-${match[2]}-${match[3]}`,
        kind: match[1],
        date: match[2],
        seq: match[3],
        title: match[4],
        lines: [line],
      };
      continue;
    }
    if (current) {
      if (/^##\s/.test(line)) {
        entries.push(current);
        current = null;
        continue;
      }
      current.lines.push(line);
    } else {
      head.push(line);
    }
  }
  if (current) entries.push(current);
  for (const entry of entries) {
    entry.body = entry.lines.slice(1).join('\n');
    entry.field = (name) => {
      const match = new RegExp(`^- ${name}：(.+)$`, 'm').exec(entry.body);
      return match ? match[1].trim() : '';
    };
    entry.isSuperseded = /superseded by/i.test(entry.body);
    entry.invalidAt = entry.field('失效于') || entry.date;
  }
  return { head: head.join('\n').replace(/\n+$/, ''), entries };
}

function loadActive() {
  const out = { head: {}, entries: [] };
  for (const [prefix, meta] of Object.entries(KINDS)) {
    const text = readIfExists(path.join(MEM_DIR, meta.file));
    const parsed = text === null ? { head: '', entries: [] } : splitEntries(text);
    out.head[prefix] = parsed.head;
    out.entries.push(...parsed.entries);
  }
  return out;
}

function loadArchive() {
  const text = readIfExists(path.join(MEM_DIR, ARCHIVE_FILE));
  return text === null ? { head: '', entries: [] } : splitEntries(text);
}

function readState() {
  const text = readIfExists(path.join(MEM_DIR, INDEX_FILE)) || '';
  const block = /<!-- memory-state\n([\s\S]*?)-->/.exec(text);
  const state = { lastCompact: '', lastReview: '' };
  if (!block) return state;
  for (const line of block[1].split('\n')) {
    const pair = /^\s*(last-compact|last-review):\s*(.+)$/.exec(line);
    if (!pair) continue;
    if (pair[1] === 'last-compact') state.lastCompact = pair[2].trim();
    else state.lastReview = pair[2].trim();
  }
  return state;
}

function writeState(state) {
  const file = path.join(MEM_DIR, INDEX_FILE);
  const text = readIfExists(file);
  if (text === null) throw new Error('INDEX.md 不存在，先跑 npm run memory:index');
  const block = `<!-- memory-state\nlast-compact: ${state.lastCompact || ''}\nlast-review: ${state.lastReview || ''}\n-->`;
  const updated = /<!-- memory-state\n[\s\S]*?-->/.test(text)
    ? text.replace(/<!-- memory-state\n[\s\S]*?-->/, block)
    : `${block}\n${text}`;
  fs.writeFileSync(file, updated, 'utf8');
}

function dateDaysAgo(dateStr, todayStr = today()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return Infinity;
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round((Date.UTC(...[Number(todayStr.slice(0, 4)), Number(todayStr.slice(5, 7)), Number(todayStr.slice(8, 10))]) - Date.UTC(y, m, d)) / 86400000);
}

module.exports = {
  ROOT,
  MEM_DIR,
  PENDING_DIR,
  KINDS,
  ARCHIVE_FILE,
  INDEX_FILE,
  ID_RE,
  REQUIRED_FIELDS,
  today,
  stamp,
  readIfExists,
  splitEntries,
  loadActive,
  loadArchive,
  readState,
  writeState,
  dateDaysAgo,
};
