#!/usr/bin/env node
/**
 * 既有场景对账（P3 / §4.1）：
 * 1. 从 apps/web/src/scene-assets.ts 提取注册的 filename 集合；
 * 2. 检查 art/scenes/ 中对应文件存在（avif/webp/png/jpeg/jpg）；
 * 3. 报告 art/scenes/ 中未被注册引用的文件（不视为错误，供人工盘点）。
 *
 * 用法：node art/pipeline/check_scenes.js
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const SCENES_DIR = path.join(ROOT, 'art', 'scenes');
const REGISTRY = path.join(ROOT, 'apps', 'web', 'src', 'scene-assets.generated.ts');

const EXTENSIONS = ['.avif', '.webp', '.png', '.jpeg', '.jpg'];

const registryText = fs.readFileSync(REGISTRY, 'utf-8');
const filenames = new Set();
for (const match of registryText.matchAll(/filename:\s*'([a-zA-Z0-9_]+)'/g)) {
  filenames.add(match[1]);
}
// scene-assets.generated.ts 采用 def('filename', ...) 形式，一并收集。
for (const match of registryText.matchAll(/\bdef\(\s*'([a-zA-Z0-9_]+)'/g)) {
  filenames.add(match[1]);
}

let missing = 0;
for (const name of filenames) {
  const found = EXTENSIONS.some((ext) => fs.existsSync(path.join(SCENES_DIR, name + ext)));
  if (!found) {
    console.error(`  缺少场景文件：${name}（art/scenes/ 无匹配扩展名）`);
    missing += 1;
  }
}

const onDisk = fs
  .readdirSync(SCENES_DIR)
  .filter((file) => EXTENSIONS.includes(path.extname(file).toLowerCase()))
  .map((file) => path.basename(file, path.extname(file)));
const unregistered = onDisk.filter((name) => !filenames.has(name));

console.log(`注册场景键：${filenames.size} 个`);
if (missing) {
  console.error(`缺失文件：${missing} 个 → 对账失败`);
  process.exit(1);
}
console.log(`场景文件齐备，对账通过。`);

// 生成注册表新鲜度校验：specs 或 scene-registry.json 改动后未重跑 gen:scene-assets 时立即报错。
const { status: genStatus } = require('node:child_process').spawnSync(
  process.execPath,
  [path.join(ROOT, 'scripts', 'gen-scene-assets.mjs'), '--check'],
  { stdio: 'inherit' },
);
if ((genStatus ?? 1) !== 0) process.exit(genStatus ?? 1);

// P2 接线门禁：注册键必须可达（字面量 / 映射 / 前缀 / 内容表四条途径），否则就是"注册了但玩家看不到"。
const { status: wiringStatus } = require('node:child_process').spawnSync(
  process.execPath,
  [path.join(ROOT, 'scripts', 'check-art-wiring.cjs'), '--check'],
  { stdio: 'inherit' },
);
if ((wiringStatus ?? 1) !== 0) process.exit(wiringStatus ?? 1);
if (unregistered.length) {
  console.log(`未注册的既有文件（仅盘点，不算失败，共 ${unregistered.length} 个）：`);
  console.log('  ' + unregistered.join(', '));
}
