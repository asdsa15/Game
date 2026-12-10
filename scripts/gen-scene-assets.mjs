#!/usr/bin/env node
/**
 * 场景美术注册表代码生成器（Arch-2 · A2-1）。
 *
 * 读取：
 *   - art/pipeline/specs/*.json + 各自 manifest（尺寸/形状/规格）
 *   - art/pipeline/scene-registry.json（leadingKeys / staticAssets / alt&mark 元数据）
 * 产出：
 *   - apps/web/src/scene-assets.generated.ts
 *
 * 用法：
 *   node scripts/gen-scene-assets.mjs           # 生成并写入
 *   node scripts/gen-scene-assets.mjs --check   # 仅校验新鲜度，不写盘
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPECS_DIR = path.join(ROOT, 'art/pipeline/specs');
const REGISTRY_PATH = path.join(ROOT, 'art/pipeline/scene-registry.json');
const OUT_PATH = path.join(ROOT, 'apps/web/src/scene-assets.generated.ts');
const CHECK = process.argv.includes('--check');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function escapeSingleQuote(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

function visualWidth(text) {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 0xff ? 2 : 1;
  }
  return width;
}

function formatEntry(key, item) {
  const args = [
    `'${escapeSingleQuote(item.filename)}'`,
    `'${escapeSingleQuote(item.alt)}'`,
    `'${escapeSingleQuote(item.mark)}'`,
    String(item.width),
    String(item.height),
    `'${escapeSingleQuote(item.shape)}'`,
  ];
  const inline = `  ${key}: def(${args.join(', ')}),`;
  if (visualWidth(inline) <= 100) return [inline];
  return [`  ${key}: def(`, ...args.map((arg) => `    ${arg},`), '  ),'];
}

function main() {
  const registry = readJson(REGISTRY_PATH);
  const ignoreSpecKeys = new Set(registry.ignoreSpecKeys ?? []);
  const shapeMap = registry.shapeMap ?? {};
  const meta = registry.meta ?? {};
  const staticAssets = registry.staticAssets ?? {};
  const leadingKeys = registry.leadingKeys ?? [];

  const definitions = new Map();
  const specFiles = fs
    .readdirSync(SPECS_DIR)
    .filter((file) => file.endsWith('.json'))
    .sort();

  for (const file of specFiles) {
    const spec = readJson(path.join(SPECS_DIR, file));
    const manifestPath = path.join(ROOT, spec.manifest);
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`缺少清单文件：${spec.manifest}（来自 ${file}）`);
    }
    const manifest = readJson(manifestPath);
    const manifestAssets = manifest.assets ?? {};
    const batches = spec.batches ? Object.values(spec.batches) : [{ assets: spec.assets ?? {} }];

    for (const batch of batches) {
      for (const [key, entry] of Object.entries(batch.assets ?? {})) {
        if (ignoreSpecKeys.has(key)) continue;
        const shapeSpec = spec.shapes?.[entry.shape];
        if (!shapeSpec) {
          throw new Error(`${file} 中 ${key} 的 shape "${entry.shape}" 未在 shapes 中定义`);
        }
        const mappedShape = shapeMap[entry.shape];
        if (!mappedShape) {
          throw new Error(
            `scene-registry.json 的 shapeMap 缺少 "${entry.shape}"（${file}:${key}）`,
          );
        }
        const mEntry = manifestAssets[key];
        if (!mEntry) {
          throw new Error(`${spec.manifest} 缺少 ${key}`);
        }
        if (mEntry.width !== shapeSpec.width || mEntry.height !== shapeSpec.height) {
          throw new Error(
            `${key} 尺寸与清单不一致：spec=${shapeSpec.width}x${shapeSpec.height} vs manifest=${mEntry.width}x${mEntry.height}`,
          );
        }

        const metaPair = meta[key];
        const alt = entry.alt ?? metaPair?.[0];
        const mark = entry.mark ?? metaPair?.[1];
        if (typeof alt !== 'string' || !alt.trim() || typeof mark !== 'string' || !mark.trim()) {
          throw new Error(
            `${key}（来自 ${file}）缺少 alt/mark：请在 spec 条目或 scene-registry.json 的 meta 中补充`,
          );
        }

        const nextDef = {
          filename: key,
          alt,
          mark,
          width: shapeSpec.width,
          height: shapeSpec.height,
          shape: mappedShape,
        };
        const prev = definitions.get(key);
        if (prev) {
          if (
            prev.width !== nextDef.width ||
            prev.height !== nextDef.height ||
            prev.shape !== nextDef.shape
          ) {
            throw new Error(`多个 spec 中的 ${key} 尺寸或形状冲突`);
          }
        } else {
          definitions.set(key, nextDef);
        }
      }
    }
  }

  for (const key of Object.keys(meta)) {
    if (!definitions.has(key)) {
      throw new Error(`scene-registry.json 的 meta 存在多余键（未出现在任何 spec 中）：${key}`);
    }
  }

  for (const [key, tuple] of Object.entries(staticAssets)) {
    if (definitions.has(key)) {
      throw new Error(`staticAssets 与 spec 键冲突：${key}`);
    }
    const [alt, mark, width, height, shape] = tuple;
    definitions.set(key, { filename: key, alt, mark, width, height, shape });
  }

  const leadingSet = new Set(leadingKeys);
  for (const key of leadingKeys) {
    if (!definitions.has(key)) {
      throw new Error(`leadingKeys 中的键不存在：${key}`);
    }
  }
  const restKeys = [...definitions.keys()]
    .filter((key) => !leadingSet.has(key))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const orderedKeys = [...leadingKeys, ...restKeys];

  const lines = [
    '// AUTO-GENERATED by scripts/gen-scene-assets.mjs — 不要手改。',
    '// 真源位于 art/pipeline/specs/*.json 与 art/pipeline/scene-registry.json。',
    '',
    "export type SceneShape = 'square' | 'banner' | 'portrait';",
    '',
    'export interface SceneDefinition {',
    '  filename: string;',
    '  alt: string;',
    '  mark: string;',
    '  width: number;',
    '  height: number;',
    '  shape: SceneShape;',
    '}',
    '',
    'function def(',
    '  filename: string,',
    '  alt: string,',
    '  mark: string,',
    '  width: number,',
    '  height: number,',
    '  shape: SceneShape,',
    '): SceneDefinition {',
    '  return { filename, alt, mark, width, height, shape };',
    '}',
    '',
    'export const SCENE_ASSET_DEFINITIONS = {',
    ...orderedKeys.flatMap((key) => formatEntry(key, definitions.get(key))),
    '} as const satisfies Record<string, SceneDefinition>;',
    '',
    'export type SceneAssetKey = keyof typeof SCENE_ASSET_DEFINITIONS;',
    '',
  ];

  const nextContent = lines.join('\n');
  const prevContent = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : null;

  if (CHECK) {
    if (prevContent !== nextContent) {
      console.error(
        '[gen-scene-assets] apps/web/src/scene-assets.generated.ts 已过期；请运行 npm run gen:scene-assets',
      );
      process.exit(1);
    }
    console.log(`[gen-scene-assets] 校验通过（${orderedKeys.length} 个场景键）。`);
    return;
  }

  if (prevContent !== nextContent) {
    fs.writeFileSync(OUT_PATH, nextContent, 'utf8');
    console.log(`[gen-scene-assets] 已写入 ${OUT_PATH}（${orderedKeys.length} 个场景键）。`);
  } else {
    console.log(`[gen-scene-assets] 无变化（${orderedKeys.length} 个场景键）。`);
  }
}

main();
