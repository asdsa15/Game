/* 问道长生 · 仪式插画自检
   ------------------------------------------------------------
   默认完整验收：manifest / 数据键 / 管线键 / art 键 / 交付 JPG / 尺寸。
   图片尚未落盘时可只验结构：node art/pipeline/check_ritual.js --structure-only

   用法：
     node art/pipeline/check_ritual.js --structure-only
     node art/pipeline/check_ritual.js
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const { manifest: legacyManifest } = require('../../tools/legacy-loader');
const dataFile = legacyManifest.core.find(function (item) { return item.role === 'data'; }).file;
const artFile = legacyManifest.core.find(function (item) { return item.role === 'art'; }).file;
const structureOnly = process.argv.includes('--structure-only');
const errors = [];

function fail(message) { errors.push(message); }

/* ---- manifest ---- */
const manifestPath = path.join(ROOT, 'art', 'pipeline', 'ritual_manifest.json');
let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
} catch (e) {
  console.error('✗ 无法读取 ritual_manifest.json：' + e.message);
  process.exit(1);
}
const items = manifest.data;
if (!Array.isArray(items)) {
  console.error('✗ ritual_manifest.json 缺少 data 数组');
  process.exit(1);
}

/* ---- 真实数据键（唯一权威） ---- */
const dataSrc = fs.readFileSync(path.join(ROOT, dataFile), 'utf8');
global.window = global;
eval(dataSrc);
const D = global.WXCS3_DATA;
const expected = [];
D.XIAN_REALMS.forEach(function (r) {
  expected.push({ key: 'break_' + r.idx, title: r.name, group: 'break', index: r.idx });
});
D.PILLARS.forEach(function (p) {
  expected.push({ key: 'pillar_' + p.idx, title: p.title, group: 'pillar', index: p.idx });
});
D.TRIBULATION.forEach(function (t, index) {
  expected.push({ key: 'trib_' + t.id, title: t.name, group: 'trib', index: index });
});

if (items.length !== 19) fail('manifest data 应为 19 项，实际 ' + items.length);
const byKey = new Map();
items.forEach(function (item, i) {
  if (!item || typeof item !== 'object') { fail('manifest 第 ' + (i + 1) + ' 项不是对象'); return; }
  if (byKey.has(item.key)) fail('manifest 键重复：' + item.key);
  byKey.set(item.key, item);
});
expected.forEach(function (want) {
  const item = byKey.get(want.key);
  if (!item) { fail('manifest 缺键：' + want.key); return; }
  if (item.title !== want.title) fail('标题与数据不一致：' + want.key + '（应为 ' + want.title + '）');
  if (item.group !== want.group) fail('分组与数据不一致：' + want.key);
  if (item.index !== want.index) fail('序号与数据不一致：' + want.key);
  if (!item.subject || String(item.subject).trim().length < 7) fail('主体描述过短：' + want.key);
  const prompt = String(item.prompt || '');
  ['水墨淡彩', '墨线为骨', '青金淡彩', '米白宣纸', '21:9横幅构图',
    '主体不贴边', '中央安全区', '适配上下裁切', '无文字', '无印章', '无UI'].forEach(function (phrase) {
    if (!prompt.includes(phrase)) fail('prompt 缺少统一约束「' + phrase + '」：' + want.key);
  });
  if (prompt.trim().length < 80) fail('prompt 过短：' + want.key);
});
byKey.forEach(function (_item, key) {
  if (!expected.some(function (e) { return e.key === key; })) fail('manifest 多出数据中不存在的键：' + key);
});
if (new Set(items.map(function (i) { return i && i.prompt; })).size !== 19) fail('19 张 prompt 必须逐张独立');

/* ---- wxcs3-art.js KEYS ---- */
const artSrc = fs.readFileSync(path.join(ROOT, artFile), 'utf8');
const artBlock = artSrc.match(/var KEYS = \[([\s\S]*?)\n  \];/);
const artKeys = artBlock ? Array.from(artBlock[1].matchAll(/'([^']+)'/g), function (m) { return m[1]; })
  .filter(function (k) { return /^(break_|pillar_|trib_)/.test(k); }) : [];
if (artKeys.slice().sort().join(',') !== expected.map(function (e) { return e.key; }).sort().join(',')) {
  fail('wxcs3-art.js 的 19 个仪式键与 manifest/data 不一致');
}

/* ---- compress_art.py RITUAL_KEYS（不能混入默认 KEYS） ---- */
const py = fs.readFileSync(path.join(ROOT, 'art', 'pipeline', 'compress_art.py'), 'utf8');
const ritualBlock = py.match(/RITUAL_KEYS = \[([\s\S]*?)\n\]/);
const ritualKeys = ritualBlock ? Array.from(ritualBlock[1].matchAll(/"([^"]+)"/g), function (m) { return m[1]; }) : [];
if (ritualKeys.slice().sort().join(',') !== expected.map(function (e) { return e.key; }).sort().join(',')) {
  fail('compress_art.py 的 RITUAL_KEYS 与 manifest/data 不一致');
}
const defaultBlock = py.match(/^KEYS = \[([\s\S]*?)^\]/m);
const defaultKeys = defaultBlock ? Array.from(defaultBlock[1].matchAll(/"([^"]+)"/g), function (m) { return m[1]; }) : [];
if (defaultKeys.length !== 33 || defaultKeys.some(function (k) { return /^(break_|pillar_|trib_)/.test(k); })) {
  fail('compress_art.py 默认 KEYS 必须保持 33 张且不包含仪式图');
}
if (!/--ritual[\s\S]*?ap\.error\("--ritual/.test(py) || !/if args\.ritual:\s*\n\s*cls = "banner"/.test(py)) {
  fail('compress_art.py 的 --ritual 未强制 banner 规格');
}

/* ---- JPG SOF 尺寸（只读文件头，不依赖 Pillow） ---- */
function jpegSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let pos = 2;
  while (pos < b.length) {
    if (b[pos] !== 0xFF) { pos++; continue; }
    while (b[pos] === 0xFF) pos++;
    const marker = b[pos++];
    if (marker === 0xD9 || marker === 0xDA) break;
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) continue;
    if (pos + 2 > b.length) break;
    const len = b.readUInt16BE(pos);
    if (len < 2 || pos + len > b.length) break;
    if ([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF].includes(marker)) {
      return { width: b.readUInt16BE(pos + 5), height: b.readUInt16BE(pos + 3) };
    }
    pos += len;
  }
  return null;
}

let delivered = 0;
if (!structureOnly) {
  expected.forEach(function (e) {
    const file = path.join(ROOT, 'art', 'scenes', e.key + '.jpg');
    if (!fs.existsSync(file)) { fail('缺交付图：art/scenes/' + e.key + '.jpg'); return; }
    const size = jpegSize(file);
    if (!size || size.width !== 1320 || size.height !== 570) {
      fail('交付图尺寸应为 1320×570：art/scenes/' + e.key + '.jpg' + (size ? '（实际 ' + size.width + '×' + size.height + '）' : '（非有效 JPEG）'));
      return;
    }
    if (fs.statSync(file).size < 500) { fail('交付图异常小：art/scenes/' + e.key + '.jpg'); return; }
    delivered++;
  });
}

/* ---- 报告 ---- */
const counts = {};
items.forEach(function (i) { if (i) counts[i.group] = (counts[i.group] || 0) + 1; });
console.log('仪式清单   manifest ' + items.length + ' 项 / data ' + expected.length + ' 项');
console.log('分组       破境 ' + (counts.break || 0) + ' / 破柱 ' + (counts.pillar || 0) + ' / 天劫 ' + (counts.trib || 0));
console.log('键名       wxcs3-art ' + artKeys.length + ' / compress RITUAL_KEYS ' + ritualKeys.length + ' / 默认场景 ' + defaultKeys.length);
if (!structureOnly) console.log('交付图     ' + delivered + ' / 19 张（1320×570 JPEG）');
if (errors.length) {
  console.error('\n✗ 仪式插画' + (structureOnly ? '结构' : '完整') + '自检未过：');
  errors.forEach(function (e) { console.error('   ' + e); });
  process.exit(1);
}
console.log('\n✔ 仪式插画' + (structureOnly ? '结构自检通过（未检查交付图）' : '完整自检通过'));
