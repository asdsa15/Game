#!/usr/bin/env node
/**
 * 统一的 Python 解释器入口（维护提速方案 T7）。
 *
 * 背景：本机 `python` 指向 3.13 且没有 Pillow/scipy，`npm run verify` 会在美术对账处必停；
 * 而 CI 的 ubuntu 用 `python3`。把「用哪个解释器」从每个脚本里的硬编码散文，
 * 变成一次探测 + 明确报错。
 *
 *   node scripts/py.mjs -X utf8 -m unittest discover -s mobile/tests
 *   node scripts/py.mjs art/pipeline/prepare_ui_art.py --check
 *
 * 可用 `WENDAO_PYTHON` 指定解释器（可含参数，如 `py -3.12`）。
 */
import { spawnSync } from 'node:child_process';

const REQUIRED = 'import PIL, numpy, scipy';
const ENV_OVERRIDE = process.env.WENDAO_PYTHON?.trim();

/** 候选解释器：Windows 优先 py 启动器，其余平台优先 python3。 */
const CANDIDATES =
  process.platform === 'win32'
    ? [
        ['py', ['-3.12']],
        ['py', ['-3']],
        ['python', []],
        ['python3', []],
      ]
    : [
        ['python3', []],
        ['python', []],
      ];

function probe(command, prefix) {
  const result = spawnSync(command, [...prefix, '-c', REQUIRED], {
    stdio: 'ignore',
    windowsHide: true,
  });
  return result.status === 0;
}

function resolveInterpreter() {
  if (ENV_OVERRIDE) {
    const parts = ENV_OVERRIDE.split(/\s+/);
    const [command, ...prefix] = parts;
    if (probe(command, prefix)) return parts;
    console.error(`[py] WENDAO_PYTHON=${ENV_OVERRIDE} 不可用：需要能 import PIL、numpy、scipy。`);
    process.exit(2);
  }
  for (const [command, prefix] of CANDIDATES) {
    if (probe(command, prefix)) return [command, ...prefix];
  }
  console.error(
    '[py] 找不到带美术依赖的 Python 解释器（需要 Pillow / numpy / scipy）。\n' +
      '  修复：py -3.12 -m pip install Pillow numpy scipy\n' +
      '  或指定：set WENDAO_PYTHON=py -3.12\n' +
      '  注意本机 `python` 可能是 3.13 且未装 Pillow——这正是本脚本存在的原因。',
  );
  process.exit(2);
}

const [command, ...prefix] = resolveInterpreter();
const args = [...prefix, ...process.argv.slice(2)];
const result = spawnSync(command, args, { stdio: 'inherit', windowsHide: true });
process.exit(result.status ?? 1);
