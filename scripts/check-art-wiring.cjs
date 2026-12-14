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
/**
 * 注册表延伸文件（P0 批次七/八解析器下沉，file-budget）：与 scene-assets.ts 同属
 * 解析层，helpers 提取与「外部引用」排除都按同一组文件处理。
 */
const REGISTRY_EXTRA = [path.join(WEB_SRC, 'scene-art-front.ts')];
const REGISTRY_FILES = [REGISTRY, ...REGISTRY_EXTRA];
const GENERATED_REGISTRY = path.join(WEB_SRC, 'scene-assets.generated.ts');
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

const source = REGISTRY_FILES.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const generatedSource = fs.readFileSync(GENERATED_REGISTRY, 'utf8');

// 1) 注册键全集（从生成文件读取）
const keys = [...generatedSource.matchAll(/^\s{2}(front_[a-z0-9_]+):/gm)].map((m) => m[1]);
if (!keys.length)
  throw new Error('未从 scene-assets.generated.ts 解析到任何 front_* 注册键，解析规则已失效');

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
// 函数体按**大括号配平**截取：正则到第一个 \n} 会在多行参数
// （locationSceneKey(place: { ... })）处提前截断，导致漏判它调用的子解析函数。
function extractFunctions(text) {
  const found = [];
  const re = /export function (\w+)\s*\(/g;
  let m;
  while ((m = re.exec(text))) {
    // 先跨过参数表：locationSceneKey(place: { ... }) 的 {` 属于类型字面量，
    // 直接取第一个 {\ 会把类型当函数体，后面的调用全部漏判。
    let parens = 0;
    let afterParams = m.index + 'export function '.length;
    for (let i = text.indexOf('(', m.index); i < text.length; i += 1) {
      if (text[i] === '(') parens += 1;
      else if (text[i] === ')') {
        parens -= 1;
        if (parens === 0) {
          afterParams = i + 1;
          break;
        }
      }
    }
    const open = text.indexOf('{', afterParams);
    if (open < 0) continue;
    let depth = 0;
    let end = open;
    for (let i = open; i < text.length; i += 1) {
      if (text[i] === '{') depth += 1;
      else if (text[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    found.push({ name: m[1], body: text.slice(open, end + 1) });
  }
  return found;
}

for (const parsed of extractFunctions(source)) {
  const m = [parsed.body, parsed.name];
  const body = parsed.body;
  const mapsUsed = new Set(
    [...maps.keys()].filter((name) => new RegExp('\\b' + name + '\\b').test(body)),
  );
  const literals = new Set();
  const prefixes = new Set();
  for (const hit of body.matchAll(/front_[a-z0-9_]+/g)) {
    if (hit[0].endsWith('_')) prefixes.add(hit[0]);
    else literals.add(hit[0]);
  }
  helpers.set(m[1], { maps: mapsUsed, literals, prefixes, body });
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

/** 去注释：只在注释里出现的键 / 函数名不算接线（否则"删掉渲染"也能靠一句注释骗过门禁）。 */
function stripComments(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

// 3.6) 模块可达：从 main.ts 顺着相对 import 走一遍。
// 不做这一步的话，一个**没被任何页面挂载**的组件仍会因为"文件里调用了取图函数"被算作已接线，
// 而玩家根本看不到。变异测试（删掉 <BaseNodeMap />）会因此不红。
function reachableModules() {
  const seen = new Set();
  const queue = [path.join(WEB_SRC, 'main.ts')];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);
    const raw = fs.readFileSync(file, 'utf8');
    const text = stripComments(raw);
    // 静态 import 与路由懒加载（import('./views/PlayView.vue')）都要跟。
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      const base = path.resolve(path.dirname(file), m[1]);
      // .vue 组件还必须**真的被模板用上**：只 import 不渲染，玩家同样看不到。
      const lineStart = text.lastIndexOf('\n', m.index) + 1;
      const lineEnd = text.indexOf('\n', m.index);
      const statement = text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
      const bind = /\b(?:import\s+(\w+)\s+from|const\s+(\w+)\s*=)/.exec(statement);
      const component = bind ? bind[1] || bind[2] : '';
      // "用上"的判据：**去掉 import 行之后**，标识符还出现过至少一次。
      // 不能直接在原文里数：`import Foo from './Foo.vue'` 这行的路径本身就含 Foo，
      // 会让"只 import 不渲染"也算接线（变异测试抓不到）。
      const bodyNoImports = text.replace(/^\s*import\s[^\n]*$/gm, '');
      const used = !component || new RegExp('\\b' + component + '\\b').test(bodyNoImports);
      if (!used) continue;
      for (const candidate of [base, base + '.ts', base + '.vue', path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile() && !seen.has(candidate)) {
          queue.push(candidate);
        }
      }
    }
  }
  return seen;
}
const mounted = reachableModules();
const unmounted = new Set(
  walk(WEB_SRC, [])
    .filter((f) => /\.(ts|vue)$/.test(f) && !mounted.has(f) && !/\.(test|spec)\.ts$/.test(f))
    .map((f) => path.relative(ROOT, f).replace(/\\/g, '/')),
);

// 4) 外部引用
const external = new Map();
const helperUsers = new Map();
for (const file of [...walk(WEB_SRC, []), ...walk(E2E, [])]) {
  if (REGISTRY_FILES.includes(file) || file === GENERATED_REGISTRY || file === REGISTRY_TEST)
    continue;
  const text = stripComments(fs.readFileSync(file, 'utf8'));
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  // 没被 main.ts 链到的文件（孤儿组件 / 死工具）不算接线依据。
  if (unmounted.has(rel)) continue;
  for (const m of text.matchAll(/front_[a-z0-9_]+/g)) {
    if (!external.has(m[0])) external.set(m[0], new Set());
    external.get(m[0]).add(rel);
  }
  for (const fn of helpers.keys()) {
    // 必须真的**调用**才算接线：只 import 或只在注释里提到，一张图也取不到。
    if (new RegExp('\\b' + fn + '\\s*\\(').test(text)) {
      if (!helperUsers.has(fn)) helperUsers.set(fn, new Set());
      helperUsers.get(fn).add(rel);
    }
  }
}

// 4.5) 传递可达：解析函数之间也会互相调用（eventThemeSceneKey 被 eventArtKey 调用）。
//      只认"函数体里真的调用了xx("，不是函数体里提到过这个名字——否则注释里写一句
//      "这里用 loadingSceneKey()" 就能把死键洗成接线。
const callsIn = new Map(); // fn -> Set<被它调用的解析函数>
for (const [fn, spec] of helpers) {
  const called = new Set();
  for (const other of helpers.keys()) {
    if (other === fn) continue;
    if (new RegExp('\\b' + other + '\\s*\\(').test(spec.body)) called.add(other);
  }
  callsIn.set(fn, called);
}
if (process.argv.includes('--spec')) {
  const want = process.argv[process.argv.indexOf('--spec') + 1] || '';
  for (const [fn, spec] of helpers) {
    if (!fn.includes(want)) continue;
    console.log(fn, 'maps=', [...spec.maps].join(','), 'lits=', [...spec.literals].join(','));
  }
}
if (process.argv.includes('--calls')) {
  for (const [fn, callees] of callsIn) {
    if (callees.size) console.log(fn + ' -> ' + [...callees].join(', '));
  }
}
let changed = true;
while (changed) {
  changed = false;
  for (const [fn] of helpers) {
    if (helperUsers.has(fn)) continue;
    for (const [caller, callees] of callsIn) {
      if (!helperUsers.has(caller) || !callees.has(fn)) continue;
      helperUsers.set(fn, new Set(['(via ' + caller + ')']));
      changed = true;
      break;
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
    if (spec.literals.has(key)) {
      reasons.push('helper:' + fn + '@' + [...helperUsers.get(fn)].join(','));
    }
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
if (process.argv.includes('--helpers')) {
  for (const [fn, users] of helperUsers) {
    console.log(fn + ' <- ' + [...users].join(', '));
  }
}
const why = process.argv.indexOf('--why');
if (why > 0) {
  const want = process.argv[why + 1] || '';
  for (const row of rows.filter((r) => r.key.includes(want))) {
    console.log(row.key + ' -> ' + (row.reasons.join(' | ') || '(未接线)'));
  }
}
if (unmounted.size) {
  console.log('[art] 未被 main.ts 链到的源码文件（不作为接线依据，' + unmounted.size + ' 个）：');
  console.log('  ' + [...unmounted].join(' '));
}
for (const [g, list] of [...byGroup].sort((a, b) => b[1].length - a[1].length)) {
  console.log('  ' + g.padEnd(10) + String(list.length).padStart(3) + '  ' + list.join(' '));
}

if (process.argv.includes('--check')) {
  // 白名单双向校验：漏接新图 → 红；白名单条目已经接了 → 也红（不许腐烂）。
  const allowPath = path.join(ROOT, 'scripts/art-wiring-allowlist.json');
  const allowed = new Set(
    Object.keys(JSON.parse(fs.readFileSync(allowPath, 'utf8')).entries ?? {}),
  );
  const unexpected = dead.filter((key) => !allowed.has(key));
  const stale = [...allowed].filter((key) => !dead.includes(key));
  if (unexpected.length || stale.length) {
    if (unexpected.length) {
      console.error('[art] 新出现的未接线键 ' + unexpected.length + ' 个：' + unexpected.join(' '));
    }
    if (stale.length) {
      console.error(
        '[art] 白名单里已接线的键 ' +
          stale.length +
          ' 个（请从 art-wiring-allowlist.json 删除）：' +
          stale.join(' '),
      );
    }
    process.exit(1);
  }
  console.log('[art] 未接线 ' + dead.length + ' 个，全部在白名单内；白名单无过期条目');
}
