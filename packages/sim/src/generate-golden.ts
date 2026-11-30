import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createViteServer } from 'vitest/node';
import type { GoldenFile, TacticalCombatGoldenFile } from './golden.ts';
import type { LegacyFixture } from './legacy.ts';

const name = process.argv[2] ?? 'xian-early';
const output = fileURLToPath(new URL(`../golden/${name}.json`, import.meta.url));
// 直接 node 执行会让 @wendao/core 命中 dist；黄金校验使用 vitest.config.ts 的源码别名。
// 生成器必须走同一套 Vite 解析，避免“生成时一套、测试时另一套”的假漂移。
const server = await createViteServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  configFile: fileURLToPath(new URL('../vitest.config.ts', import.meta.url)),
  server: { middlewareMode: true },
  appType: 'custom',
});
try {
  const { generateGoldenFile, generateTacticalCombatGoldenFile, runNewFixture } =
    (await server.ssrLoadModule('/src/golden.ts')) as typeof import('./golden.ts');
  let golden: GoldenFile | TacticalCombatGoldenFile;
  if (name === 'combat-tactical-clock') {
    golden = generateTacticalCombatGoldenFile();
  } else {
    const fixturePath = fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url));
    const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as LegacyFixture;
    golden = process.argv.includes('--new')
      ? {
          fixture: name,
          seed: fixture.seed,
          comparison: 'new',
          frames: runNewFixture(fixture).frames,
        }
      : generateGoldenFile(name, fixture);
  }
  fs.mkdirSync(new URL('../golden/', import.meta.url), { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify(golden, null, 2)}\n`, 'utf8');
  console.log(`已生成 ${golden.frames.length} 帧黄金样本：${output}`);
} finally {
  await server.close();
}
