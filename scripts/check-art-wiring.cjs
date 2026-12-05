#!/usr/bin/env node
/**
 * 注册键接线扫描（P2 验收工具）。
 *
 * 只看「注册表里有哪些 front_* 键」再 grep 一次会误报：场景表里的 front_ruin_* 只出现在
 * scene-assets.ts 的 ruinScenes 映射里，真正取图的是 ruinSceneKey()。所以判定必须穿透一层：
 *   键 -> 所属映射 -> 消费该映射的解析函数 -> 该函数是否被注册表以外的文件调用。
 *
 * 三种可达途径：
 *   1. 字面量：注册表以外的 .ts/.vue/e2e 出现该键；
 *   2. 映射：键在某个 const xScenes = {...} 里，且消费它的解析函数被外部调用；
 *   3. 前缀：键匹配某个解析函数内的 front_xxx_ 前缀模板，且该函数被外部调用。
 *
 * 用法：
 *   node scripts/check-art-wiring.cjs          报告（默认不红）
 *   node scripts/check-art-wiring.cjs --json   机器可读
 *   node scripts/check-art-wiring.cjs --check  未接线数超出预算即非零退出（接线完成后再开）
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const WEB_SRC = path.join(ROOT, 'apps/web/src');
const E2E = path.join(ROOT, 'apps/web/e2e');
const CONTENT = path.join(ROOT, 'packages/content');
const REGISTRY = path.join(WEB_SRC, 'scene-assets.ts');
const REGISTRY_TEST = path.join(WEB_SRC, 'scene-assets.test.ts');

function walk(dir, out, pattern) {
  const acc = out || [];
  const test = pattern || /\.(ts|vue|css)$/;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc, test);
    else if (test.test(entry.name)) acc.push(full);
  }
  return acc;
}

const source = fs.readFileSync(REGISTRY, 'utf8');

// 1) 注册键全集
const keys = [...source.matchAll(/^\s{2}(front_[a-z0-9_]+):/gm)].map((m) => m[1]);
if (!keys.length) throw new Error('未从 scene-assets.ts 解析到任何 front_* 注册键，解析规则已失效');

// 2) 映射表
const maps = new Map();
for (const m of source.matchAll(/const (\w+): Record<string, [\w |]+> = \{([\s\S]*?)\n\};/g)) {
  const members = new Set([...m[2].matchAll(/'(front_[a-z0-9_]+)'/g)].map((x) => x[1]));
  if (members.size) maps.set(m[1], members);
}
// 数组式映射：const sectDirectionScenes: readonly SceneAssetKey[] = ['front_sect_east', ...]
for (const m of source.matchAll(/const (\w+): readonly SceneAssetKey\[\] = \[([\s\S]*?)\n\];/g)) {
  const members = new Set([...m[2].matchAll(/'(front_[a-z0-9_]+)'/g)].map((x) => x[1]));
  if (members.size) maps.set(m[1], members);
}

// 3) 解析函数：export function fn(...) { ... }（粗粒度到下一个顶层 }）
const helpers = new Map();
for (const m of source.matchAll(/export function (\w+)\s*\(([\s\S]*?)\n\}/g)) {
  const body = m[0];
  const mapsUsed = new Set(
    [...maps.keys()].filter((name) => new RegExp('\\b' + name + '\\b').test(body)),
  );
  const literals = new Set();
  const prefixes = new Set();
  for (const hit of body.matchAll(/front_[a-z0-9_]+/g)) {
    if (hit[0].endsWith('_')) prefixes.add(hit[0]);
    else literals.add(hit[0]);
  }
  helpers.set(m[1], { maps: mapsUsed, literals, prefixes });
}

// 3.5) 内容表引用：LOCATIONS.art / TRIALS.bossArt 这类字符串由 sceneKey() 直接解析，
// 属于**数据驱动的可达**，不算死键（只看代码会把这批误判成未接线）。
const dataRefs = new Map();
for (const file of walk(CONTENT, [], /\.json$/)) {
  if (/node_modules|tables\.generated|tables\.schema|manifest/.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/"(front_[a-z0-9_]+)"/g)) {
    if (!dataRefs.has(m[1])) dataRefs.set(m[1], new Set());
    dataRefs.get(m[1]).add(path.relative(ROOT, file).replace(/\\/g, '/'));
  }
}

// 4) 外部引用
const external = new Map();
const helperUsers = new Map();
for (const file of [...walk(WEB_SRC, []), ...walk(E2E, [])]) {
  if (file === REGISTRY || file === REGISTRY_TEST) continue;
  const text = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  for (const m of text.matchAll(/front_[a-z0-9_]+/g)) {
    if (!external.has(m[0])) external.set(m[0], new Set());
    external.get(m[0]).add(rel);
  }
  for (const fn of helpers.keys()) {
    if (new RegExp('\\b' + fn + '\\b').test(text)) {
      if (!helperUsers.has(fn)) helperUsers.set(fn, new Set());
      helperUsers.get(fn).add(rel);
    }
  }
}

// 4.5) 传递可达：只被别的解析函数调用、而那个函数被外部调用的，同样算接线
//      （eventThemeSceneKey 被 eventArtKey 调用、eventArtKey 被 modal-model 调用）。
let changed = true;
while (changed) {
  changed = false;
  for (const [fn, spec] of helpers) {
    if (helperUsers.has(fn)) continue;
    for (const user of helpers.keys()) {
      if (!helperUsers.has(user)) continue;
      if (
        new RegExp('\\b' + fn + '\\b').test(
          fs.readFileSync(REGISTRY, 'utf8').split('export function ' + user)[1] || '',
        )
      ) {
        helperUsers.set(fn, new Set(['(via ' + user + ')']));
        changed = true;
        break;
      }
    }
  }
}

// 5) 判定
const rows = keys.map((key) => {
  const reasons = [];
  if (external.has(key)) reasons.push('literal:' + [...external.get(key)].join(','));
  if (dataRefs.has(key)) reasons.push('content:' + [...dataRefs.get(key)].join(','));
  for (const [fn, spec] of helpers) {
    if (!helperUsers.has(fn)) continue;
    if (spec.literals.has(key)) reasons.push('helper:' + fn);
    for (const prefix of spec.prefixes) if (key.startsWith(prefix)) reasons.push('prefix:' + fn);
    for (const mapName of spec.maps) {
      const members = maps.get(mapName);
      if (!members) continue;
      // 前缀式映射（craftProductPrefix: 'front_craft_pill' + '_1'）用前缀匹配覆盖。
      for (const member of members) {
        if (
          member === key ||
          (key.startsWith(member + '_') && /^\d+$/.test(key.slice(member.length + 1)))
        ) {
          reasons.push('map:' + fn);
        }
      }
    }
  }
  return { key, reachable: reasons.length > 0, reasons };
});

const dead = rows.filter((r) => !r.reachable).map((r) => r.key);
const byGroup = new Map();
for (const key of dead) {
  const g = key.split('_')[1] || 'other';
  if (!byGroup.has(g)) byGroup.set(g, []);
  byGroup.get(g).push(key);
}

if (process.argv.includes('--json')) {
  const groups = {};
  for (const [g, list] of byGroup) groups[g] = list;
  console.log(
    JSON.stringify(
      { total: keys.length, reachable: rows.length - dead.length, dead: dead.length, groups },
      null,
      2,
    ),
  );
  process.exit(0);
}

console.log(
  '[art] 注册键 ' +
    keys.length +
    ' · 已接线 ' +
    (rows.length - dead.length) +
    ' · 未接线 ' +
    dead.length,
);
for (const [g, list] of [...byGroup].sort((a, b) => b[1].length - a[1].length)) {
  console.log('  ' + g.padEnd(10) + String(list.length).padStart(3) + '  ' + list.join(' '));
}

const BUDGET = Number(process.env.ART_WIRING_BUDGET || 0);
if (process.argv.includes('--check')) {
  if (dead.length > BUDGET) {
    console.error(
      '[art] 未接线 ' + dead.length + ' 个，超出预算 ' + BUDGET + '（全接线后再开此门禁）',
    );
    process.exit(1);
  }
  console.log('[art] 未接线 ' + dead.length + ' <= 预算 ' + BUDGET + '，通过');
}
