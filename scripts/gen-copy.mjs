/**
 * 文案包转写器：把 C 线 `copy_pack.json` 转成前端可 import 的 TS 数据模块。
 *
 * 用法（仓库根）：`node scripts/gen-copy.mjs`
 * 只做结构转写：不改文案、不改键名、不补条目、不删 note 之外的任何字段。
 * 文案有变更时先取 C 线新交付，再重跑本脚本；`apps/web/src/copy-data.ts` 不要手改。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const src = resolve(root, 'docs/06_界面视觉/并行分工_20261201/文案交付/copy_pack.json');
const out = resolve(root, 'apps/web/src/copy-data.ts');

const pack = JSON.parse(readFileSync(src, 'utf8'));
if (pack.version !== 1) throw new Error(`unexpected copy pack version: ${pack.version}`);

/** 生成 TS 单引号字面量，和仓库 Prettier 配置（singleQuote: true）保持一致。 */
const q = (value) =>
  `'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'`;

const lines = [];
lines.push('/**');
lines.push(' * C 线文案包（copy_pack.json · version 1）的前端镜像。');
lines.push(' * 本文件由 `node scripts/gen-copy.mjs` 从文案交付生成，**请勿手改**；');
lines.push(' * 改文案请回到 C 线交付目录，再重跑生成器。');
lines.push(' * 运行时只取 text/next/target/variants；note 是评审追溯，不上屏也不入包。');
lines.push(' */');
lines.push('');
lines.push('export interface CopyVariant {');
lines.push('  scene?: string;');
lines.push('  text: string;');
lines.push('  next?: string;');
lines.push('  target?: string;');
lines.push('  inPanel?: boolean;');
lines.push('}');
lines.push('');
lines.push('export interface CopyEntry {');
lines.push('  scene: string;');
lines.push('  text: string;');
lines.push('  next?: string;');
lines.push('  target?: string;');
lines.push('  variants?: Record<string, CopyVariant>;');
lines.push('}');
lines.push('');
lines.push('export const COPY_VERSION = 1;');
lines.push('');
lines.push(
  "export const COPY_SOURCE = 'docs/06_界面视觉/并行分工_20261201/文案交付/copy_pack.json';",
);
lines.push('');
lines.push('export const COPY_ENTRIES: Readonly<Record<string, CopyEntry>> = {');

for (const entry of pack.entries) {
  const body = [`    scene: ${q(entry.scene)},`, `    text: ${q(entry.text)},`];
  if (entry.next) body.push(`    next: ${q(entry.next)},`);
  if (entry.target) body.push(`    target: ${q(entry.target)},`);
  if (entry.variants) {
    body.push('    variants: {');
    for (const [name, variant] of Object.entries(entry.variants)) {
      const v = [
        `        scene: ${q(variant.scene ?? '')},`,
        `        text: ${q(variant.text)},`,
      ];
      if (variant.next) v.push(`        next: ${q(variant.next)},`);
      if (variant.target) v.push(`        target: ${q(variant.target)},`);
      if (variant.inPanel) v.push('        inPanel: true,');
      body.push(`      ${name}: {`);
      body.push(...v);
      body.push('      },');
    }
    body.push('    },');
  }
  lines.push(`  ${q(entry.key)}: {`);
  lines.push(...body);
  lines.push('  },');
}

lines.push('};');
lines.push('');

writeFileSync(out, lines.join('\n'), 'utf8');
console.log(`wrote ${out} (${pack.entries.length} entries)`);
