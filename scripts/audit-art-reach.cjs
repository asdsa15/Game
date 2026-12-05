// 接线审计 v2：按「映射函数 → 组件调用」判定真实可达性
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'apps/web/src');
const CONTENT = path.join(ROOT, 'packages/content');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules') continue;
      walk(p, out);
    } else out.push(p);
  }
  return out;
}

const srcFiles = walk(SRC).filter((f) => /\.(ts|vue)$/.test(f) && !f.endsWith('.test.ts'));
const contentFiles = walk(CONTENT).filter((f) => /\.json$/.test(f));
const srcBlob = srcFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const contentBlob = contentFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

const MAPPERS = [
  'natalSceneKey',
  'transmissionSceneKey',
  'artifactSceneKey',
  'wuxingSceneKey',
  'dungeonSceneKey',
  'dungeonBossSceneKey',
  'ruinSceneKey',
  'ruinGuardSceneKey',
  'beastSceneKey',
  'eventSceneKey',
  'placeSceneKey',
  'eventThemeSceneKey',
  'sceneKey',
  'breakSceneKey',
  'tribSceneKey',
  'endingSceneKey',
  'pillarSceneKey',
  'regionSceneKey',
  'npcExtSceneKey',
  'foeArtKey',
];

console.log('=== 映射函数调用点（组件/视图层）===');
for (const m of MAPPERS) {
  const callers = [];
  for (const f of srcFiles) {
    if (f.endsWith('scene-assets.ts') || f.endsWith('combat-art.ts')) continue;
    const text = fs.readFileSync(f, 'utf8');
    if (new RegExp(`\\b${m}\\s*\\(`).test(text)) callers.push(path.relative(ROOT, f));
  }
  const status = callers.length ? `已接线(${callers.length})` : '❌ 0 引用';
  console.log(`${m.padEnd(24)} ${status}  ${callers.join(', ')}`);
}

console.log('\n=== 内容表里直接出现的 front_ 键（LOCATIONS.art 等）===');
const contentKeys = [...new Set([...contentBlob.matchAll(/front_[a-z0-9_]+/g)].map((m) => m[0]))];
console.log(`内容表引用 ${contentKeys.length} 个键`);
const groups = {};
for (const k of contentKeys) {
  const g = (k.match(/^front_([a-z]+)/) || [, 'other'])[1];
  (groups[g] = groups[g] || []).push(k);
}
for (const g of Object.keys(groups).sort()) console.log(`  [${g}] ${groups[g].length}`);
