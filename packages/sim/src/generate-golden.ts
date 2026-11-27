import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateGoldenFile, type GoldenFile } from './golden.ts';
import type { LegacyFixture } from './legacy.ts';

const name = process.argv[2] ?? 'xian-early';
const fixturePath = fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url));
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as LegacyFixture;
const output = fileURLToPath(new URL(`../golden/${name}.json`, import.meta.url));
const golden: GoldenFile = generateGoldenFile(name, fixture);
fs.mkdirSync(new URL('../golden/', import.meta.url), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(golden, null, 2)}\n`, 'utf8');
console.log(`已生成 ${golden.frames.length} 帧黄金样本：${output}`);
