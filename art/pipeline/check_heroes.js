/* 问道长生 · 英雄插画自检
   ------------------------------------------------------------
   node art/pipeline/check_heroes.js --structure-only  # 只验 13 项清单
   node art/pipeline/check_heroes.js                  # 再验源图、交付图、尺寸与体积

   不依赖 Pillow；直接读取 PNG / JPEG / WebP 文件头。
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'art', 'pipeline', 'hero_manifest.json');
const structureOnly = process.argv.includes('--structure-only');
const errors = [];
const fail = message => errors.push(message);

const EXPECTED = [
  // natal 五键：v3 批次 A 重绘（源图 v3_batchA_20261204，768×768），交付 webp（spec natal.json）。
  // 格式：[key, group, class, 源尺寸, 源目录覆盖（空 = manifest.source_dir）, 交付扩展名]
  ['natal_sword', 'natal', 'portrait', '768x768', 'v3_batchA_20261204', '.webp'],
  ['natal_seal', 'natal', 'portrait', '768x768', 'v3_batchA_20261204', '.webp'],
  ['natal_mirror', 'natal', 'portrait', '768x768', 'v3_batchA_20261204', '.webp'],
  ['natal_bell', 'natal', 'portrait', '768x768', 'v3_batchA_20261204', '.webp'],
  ['natal_banner', 'natal', 'portrait', '768x768', 'v3_batchA_20261204', '.webp'],
  ['tx_di', 'transmission', 'banner', '2560x1080', '', '.jpg'],
  ['tx_di2', 'transmission', 'banner', '2560x1080', '', '.jpg'],
  ['tx_tian', 'transmission', 'banner', '2560x1080', '', '.jpg'],
  ['tx_tian2', 'transmission', 'banner', '2560x1080', '', '.jpg'],
  ['tx_xian', 'transmission', 'banner', '2560x1080', '', '.jpg'],
  ['artifact_jiuzhuan', 'artifact', 'artifact', '1024x1024', '', '.jpg'],
  ['artifact_taiyin', 'artifact', 'artifact', '1024x1024', '', '.jpg'],
  ['artifact_wanling', 'artifact', 'artifact', '1024x1024', '', '.jpg']
];
const SPECS = {
  portrait: { width: 768, height: 768, quality: 82 },
  banner: { width: 1320, height: 570, quality: 80 },
  artifact: { width: 640, height: 640, quality: 82 }
};
const SOURCE_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];
const SOURCE_MIN = 1024;
const SOURCE_MAX = 25 * 1024 * 1024;
const DELIVERY_MIN = 3 * 1024;
const DELIVERY_MAX = 2 * 1024 * 1024;

function localDir(value, label) {
  if (typeof value !== 'string' || !value || path.isAbsolute(value)) {
    fail(label + ' 必须是项目内的相对目录');
    return null;
  }
  const abs = path.resolve(ROOT, value);
  const rel = path.relative(ROOT, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    fail(label + ' 越出项目根目录：' + value);
    return null;
  }
  return abs;
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
} catch (e) {
  console.error('✗ 无法读取 hero_manifest.json：' + e.message);
  process.exit(1);
}
const items = manifest.data;
if (!Array.isArray(items)) {
  console.error('✗ hero_manifest.json 缺少 data 数组');
  process.exit(1);
}
if (manifest.version !== 1) fail('manifest version 应为 1');
if (items.length !== 13) fail('manifest data 应为 13 项，实际 ' + items.length);
const sourceDir = localDir(manifest.source_dir, 'source_dir');
const deliveryDir = localDir(manifest.delivery_dir, 'delivery_dir');
const byKey = new Map();
items.forEach(function (item, index) {
  const at = '第 ' + (index + 1) + ' 项';
  if (!item || typeof item !== 'object' || Array.isArray(item)) { fail(at + ' 不是对象'); return; }
  if (typeof item.key !== 'string' || !/^[a-z0-9_]+$/.test(item.key)) fail(at + ' key 无效');
  if (byKey.has(item.key)) fail('manifest 键重复：' + item.key);
  byKey.set(item.key, item);
  if (typeof item.title !== 'string' || !item.title.trim()) fail(at + ' 缺标题');
  if (typeof item.subject !== 'string' || item.subject.trim().length < 7) fail(item.key + ' 主体描述过短');
  if (typeof item.prompt !== 'string' || item.prompt.trim().length < 80) fail(item.key + ' prompt 过短');
  if (typeof item.size !== 'string' || !/^\d+x\d+$/.test(item.size)) fail(item.key + ' size 必须为 宽x高');
  const d = item.delivery;
  if (!d || typeof d !== 'object' || !SPECS[d.class]) { fail(item.key + ' delivery.class 无效'); return; }
  const spec = SPECS[d.class];
  ['width', 'height', 'quality'].forEach(function (field) {
    if (!Number.isInteger(d[field])) fail(item.key + ' delivery.' + field + ' 必须为整数');
  });
  if (d.width !== spec.width || d.height !== spec.height || d.quality !== spec.quality) {
    fail(item.key + ' 交付规格与 ' + d.class + ' 不一致');
  }
});
EXPECTED.forEach(function (want) {
  const item = byKey.get(want[0]);
  if (!item) { fail('manifest 缺键：' + want[0]); return; }
  if (item.group !== want[1]) fail(want[0] + ' group 应为 ' + want[1]);
  if (!item.delivery || item.delivery.class !== want[2]) fail(want[0] + ' class 应为 ' + want[2]);
  if (item.size !== want[3]) fail(want[0] + ' 源图规格应为 ' + want[3]);
});
byKey.forEach(function (_item, key) {
  if (!EXPECTED.some(function (e) { return e[0] === key; })) fail('manifest 多出键：' + key);
});
if (new Set(items.map(function (i) { return i && i.prompt; })).size !== 13) fail('13 张 prompt 必须逐张独立');

/* 图片头读取：够用于尺寸验收，但不把损坏文件误判为有效图片。 */
function jpegSize(b) {
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let pos = 2;
  while (pos < b.length) {
    if (b[pos] !== 0xFF) { pos++; continue; }
    while (b[pos] === 0xFF) pos++;
    const marker = b[pos++];
    if (marker === 0xD9 || marker === 0xDA) break;
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) continue;
    if (pos + 2 > b.length) return null;
    const len = b.readUInt16BE(pos);
    if (len < 2 || pos + len > b.length) return null;
    if ([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF].includes(marker)) {
      if (pos + 7 > b.length) return null;
      return { width: b.readUInt16BE(pos + 5), height: b.readUInt16BE(pos + 3) };
    }
    pos += len;
  }
  return null;
}

function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 16) return null;
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    if (b.toString('ascii', 12, 16) !== 'IHDR') return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b[0] === 0xFF && b[1] === 0xD8) return jpegSize(b);
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const type = b.toString('ascii', 12, 16);
    if (type === 'VP8X') {
      if (b.length < 30) return null;
      return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    }
    if (type === 'VP8 ') {
      // start code 0x9d 0x01 0x2a 必须按字节比较：toString('ascii') 会把 0x9d 截成 0x1d 导致永远不匹配。
      if (b.length < 30 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
      return { width: b.readUInt16LE(26) & 0x3FFF, height: b.readUInt16LE(28) & 0x3FFF };
    }
    if (type === 'VP8L') {
      if (b.length < 25 || b[20] !== 0x2F) return null;
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3FFF) + 1, height: ((bits >>> 14) & 0x3FFF) + 1 };
    }
  }
  return null;
}

function checkFile(file, width, height, min, max, label) {
  let stat;
  try { stat = fs.statSync(file); } catch (_) { fail('缺' + label + '：' + path.relative(ROOT, file)); return null; }
  if (!stat.isFile()) { fail(label + '不是文件：' + path.relative(ROOT, file)); return null; }
  if (stat.size < min || stat.size > max) {
    fail(label + '体积异常（' + (stat.size / 1024).toFixed(1) + ' KB，允许 ' +
      (min / 1024).toFixed(0) + '~' + (max / 1024).toFixed(0) + ' KB）：' + path.relative(ROOT, file));
  }
  let size;
  try { size = imageSize(file); } catch (e) { fail(label + '无法读取：' + e.message); return null; }
  if (!size || size.width !== width || size.height !== height) {
    fail(label + '尺寸应为 ' + width + '×' + height + '：' + path.relative(ROOT, file) +
      (size ? '（实际 ' + size.width + '×' + size.height + '）' : '（格式无效或损坏）'));
    return null;
  }
  return stat.size;
}

let sources = 0;
let delivered = 0;
if (!structureOnly && sourceDir && deliveryDir) {
  EXPECTED.forEach(function (want) {
    const item = byKey.get(want[0]);
    if (!item) return;
    const srcBase = want[4] ? path.join(ROOT, 'art', 'generated', want[4]) : sourceDir;
    const source = SOURCE_EXTS.map(function (ext) { return path.join(srcBase, want[0] + ext); })
      .find(function (file) { return fs.existsSync(file); });
    const parts = item.size.split('x').map(Number);
    const sourceBytes = checkFile(source || path.join(srcBase, want[0] + '.png'),
      parts[0], parts[1], SOURCE_MIN, SOURCE_MAX, '源图');
    if (sourceBytes !== null) sources++;
    const deliveryBytes = checkFile(path.join(deliveryDir, want[0] + want[5]),
      item.delivery.width, item.delivery.height, DELIVERY_MIN, DELIVERY_MAX, '交付图');
    if (deliveryBytes !== null) delivered++;
    if (sourceBytes !== null && deliveryBytes !== null && deliveryBytes >= sourceBytes * 0.95) {
      fail('交付图未体现有效压缩：' + want[0]);
    }
  });
}

console.log('英雄清单   manifest ' + items.length + ' 项 / 预期 ' + EXPECTED.length + ' 项');
console.log('分组       本命 5 / 传道 5 / 法宝 3');
console.log('规格       768×768 q82 / 1320×570 q80 / 640×640 q82');
if (!structureOnly) console.log('文件       源图 ' + sources + ' / 交付图 ' + delivered + '（共 13 项）');
if (errors.length) {
  console.error('\n✗ 英雄插画' + (structureOnly ? '结构' : '完整') + '自检未过：');
  errors.forEach(function (e) { console.error('   ' + e); });
  process.exit(1);
}
console.log('\n✔ 英雄插画' + (structureOnly ? '结构自检通过（未检查图片文件）' : '完整自检通过'));
