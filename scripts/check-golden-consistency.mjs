#!/usr/bin/env node
/**
 * 三端黄金存档一致性比对（架构优化方案 · 方向六）。
 *
 * 三个用途，都不依赖构建产物（不读 apps/web/dist、mobile/dist、desktop/app）：
 *
 *   node scripts/check-golden-consistency.mjs
 *     校验 packages/sim/golden/ 全部基线未漂移，打印每份的帧数与判定。
 *
 *   node scripts/check-golden-consistency.mjs --emit test-results/golden-saves
 *     为每个剧本生成一份 WDS2 黄金存档（与游戏内「导出文本码」同格式、同签名密钥）
 *     及清单 golden-manifest.json，供真机三端导入同一份档做端到端比对。
 *
 *   node scripts/check-golden-consistency.mjs --save <文件或目录> [--expect <指纹>]
 *     解码真机导出的 WDS2 文本码，用内核迁移链还原后输出规范化指纹与完整指纹。
 *     三端各导出一次时，两个指纹都必须逐位相同。
 *
 * 退出码：0 = 全部一致；1 = 有漂移或输入不合法。
 */
import { readdirSync, readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// 源码别名：绕开各包 dist，避免比对的是上次构建的内核（T3 共用同一份注册器）。
import './source-alias.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const core = await import('@wendao/core');
const content = await import('@wendao/content');
const sim = await import(pathToFileURL(join(ROOT, 'packages/sim/src/golden.ts')).href);
const story = await import(pathToFileURL(join(ROOT, 'packages/sim/src/story-replay.ts')).href);
const saveCode = await import(pathToFileURL(join(ROOT, 'apps/web/src/save-code.ts')).href);

const GOLDEN_DIR = join(ROOT, 'packages/sim/golden');
const FIXTURE_DIR = join(ROOT, 'packages/sim/fixtures');
const TACTICAL = 'combat-tactical-clock';
/** 故事复跑基线：12 个种子的策略重算结果，不是同名旧引擎剧本档（无 fixture）。 */
const STORY_BASELINE = 'story-baseline';
/** 与 apps/web/vite.shared.ts 的 LOCAL_SAVE_SIGN_KEY 一致；可用环境变量覆盖。 */
const SIGN_KEY = process.env.WENDAO_SAVE_SIGN_KEY || 'wendao-local-save-sign-key-change-me';

/** 规范化指纹：与 packages/sim 黄金基线同一口径（旧引擎视图 + 固定键序）。 */
function canonicalPrint(state) {
  return core.hashString(core.stableStringify(sim.stateForTest(state)));
}

/** 完整状态指纹：覆盖方案 B 新域与 meta，三端一致性以它为主判据。 */
function fullPrint(state) {
  return core.hashState(state);
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function loadGoldenNames() {
  return readdirSync(GOLDEN_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replace(/\.json$/, ''))
    .sort();
}

/** 校验单份基线；口径与 packages/sim 的 vitest 逐条对齐。 */
function verifyBaseline(name) {
  const golden = readJson(join(GOLDEN_DIR, name + '.json'));
  if (name === STORY_BASELINE) {
    const actual = story.runBaseline();
    const compared = story.compareBaselineSnapshots(golden, actual);
    return {
      ok: compared.found && compared.identical,
      detail: compared.identical
        ? '一致'
        : {
            summaryDelta: compared.summaryDelta,
            changedRuns: compared.changedRuns.slice(0, 3),
            missingInCurrent: compared.missingInCurrent,
            newInCurrent: compared.newInCurrent,
          },
      frames: actual.runs.length,
    };
  }
  if (name === TACTICAL) {
    const diffs = sim.firstFieldDiffs(golden, sim.generateTacticalCombatGoldenFile(), 3);
    const digestOk = golden.contentDigest === content.CONTENT_DIGEST;
    return {
      ok: diffs.length === 0 && digestOk,
      detail: diffs.length ? diffs : digestOk ? '一致' : { contentDigest: golden.contentDigest },
      frames: golden.frames.length,
    };
  }
  const fixture = readJson(join(FIXTURE_DIR, name + '.json'));
  if (name === 'combat-heavy') {
    // 历史战斗样本只对旧引擎基线负责（见 packages/sim/test/combat-golden.test.ts）。
    const diffs = sim.firstFieldDiffs(golden.frames, sim.runLegacyGolden(fixture).frames, 3);
    return {
      ok: diffs.length === 0,
      detail: diffs.length ? diffs : '一致',
      frames: golden.frames.length,
    };
  }
  const mismatches = sim.verifyGoldenFile(fixture, golden);
  return {
    ok: mismatches.length === 0,
    detail: mismatches.length ? mismatches.slice(0, 1) : '一致',
    frames: golden.frames.length,
  };
}

/**
 * 读档同化：apps/web 的 applyLoaded() 在"破境后续未结算"时会补一条
 * continue-after-break 命令，读档与导出因此差一步。这里先做同一件事，
 * 让"内存态 / localStorage 回读 / WDS2 导入"三种路径落到同一个状态上。
 * 幂等：结算后 holdEvent 已清，再跑一次不再变化。
 */
function settleState(state) {
  const cultivate = state.domains.cultivate ?? {};
  const hasAfterBreak = Array.isArray(cultivate.afterBreak) && cultivate.afterBreak.length > 0;
  const pop = cultivate.breakPop;
  const pending =
    state.meta.phase === 'play' &&
    cultivate.holdEvent === true &&
    !hasAfterBreak &&
    (!pop || typeof pop !== 'object' || Array.isArray(pop));
  return pending
    ? core.apply(state, core.cmdContinueAfterBreak, undefined, { content: content.CONTENT }).state
    : state;
}

/** 把剧本规整成 v2 信封：与游戏内导入走同一条 importSave 迁移链，并先做读档同化。 */
function goldenEnvelope(name) {
  const fixture = readJson(join(FIXTURE_DIR, name + '.json'));
  const restored = core.importSave(fixture.state, { now: 0 });
  return {
    format: 'wendao-save',
    version: 2,
    contentVersion: content.CONTENT_VERSION,
    savedAt: 0,
    seed: restored.envelope.seed,
    state: settleState(restored.state),
    meta: { golden: name, fixtureSeed: fixture.seed },
  };
}

function decodeSave(text) {
  return saveCode.decodeSaveCode(text.trim(), SIGN_KEY);
}

async function runSaves(saveTarget, expect) {
  const target = resolve(ROOT, saveTarget);
  const files = statSync(target).isDirectory()
    ? readdirSync(target)
        .filter((name) => /\.(txt|wds2)$/i.test(name))
        .sort()
        .map((name) => join(target, name))
    : [target];
  const rows = [];
  let failed = false;
  for (const file of files) {
    const label = file.slice(ROOT.length + 1);
    try {
      // .wds2/.txt 是 WDS2 文本码；.json 直接当 v2 信封读（便于从云存档导出后核对）。
      const envelope = file.toLowerCase().endsWith('.json')
        ? readJson(file)
        : await decodeSave(readFileSync(file, 'utf8'));
      const restored = core.importSave(envelope, { now: 0 });
      const state = settleState(restored.state);
      const canonical = canonicalPrint(state);
      const full = fullPrint(state);
      const matched = !expect || expect === canonical || expect === full;
      if (!matched) failed = true;
      rows.push({
        来源: label,
        内容版本: envelope.contentVersion,
        规范化指纹: canonical,
        完整指纹: full,
        判定: expect ? (matched ? '命中' : '不一致') : '已解码',
      });
    } catch (error) {
      failed = true;
      rows.push({
        来源: label,
        内容版本: '-',
        规范化指纹: '解码失败',
        完整指纹: String(error.message).slice(0, 56),
        判定: '失败',
      });
    }
  }
  console.table(rows);
  if (expect) console.log('期望指纹：' + expect);
  process.exitCode = failed ? 1 : 0;
}

async function runEmit(emitDir) {
  const out = resolve(ROOT, emitDir);
  mkdirSync(out, { recursive: true });
  const manifest = {
    format: 'wendao-golden-saves',
    version: 1,
    appVersion: readJson(join(ROOT, 'package.json')).version,
    contentVersion: content.CONTENT_VERSION,
    contentDigest: content.CONTENT_DIGEST,
    savedAt: 0,
    note: 'same golden saves must be imported on web/PWA/APK/desktop; compare canonicalHash and fullHash',
    saves: [],
  };
  for (const name of loadGoldenNames()) {
    // 动态战斗基线是"命令脚本 + 战斗态"、故事复跑基线是"种子 × 策略重算"，
    // 都没有同名的旧引擎剧本档，不作为导入样本。
    if (name === TACTICAL || name === STORY_BASELINE) continue;
    const code = await saveCode.encodeSaveCode(goldenEnvelope(name), SIGN_KEY);
    const file = 'golden-' + name + '.wds2.txt';
    writeFileSync(join(out, file), code + '\n', 'utf8');
    const restored = core.importSave(await decodeSave(code), { now: 0 });
    const state = settleState(restored.state);
    manifest.saves.push({
      name,
      file,
      bytes: Buffer.byteLength(code),
      canonicalHash: canonicalPrint(state),
      fullHash: fullPrint(state),
    });
  }
  writeFileSync(
    join(out, 'golden-manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8',
  );
  console.table(
    manifest.saves.map((item) => ({
      剧本: item.name,
      字节: item.bytes,
      规范化指纹: item.canonicalHash,
      完整指纹: item.fullHash,
    })),
  );
  console.log('已生成 ' + manifest.saves.length + ' 份黄金存档：' + out.slice(ROOT.length + 1));
}

async function runBaseline() {
  const rows = [];
  let failed = false;
  for (const name of loadGoldenNames()) {
    const result = verifyBaseline(name);
    if (!result.ok) failed = true;
    rows.push({
      剧本: name,
      帧数: result.frames,
      基线: result.ok ? '一致' : '漂移',
      备注: result.ok ? '' : JSON.stringify(result.detail).slice(0, 120),
    });
  }
  console.table(rows);
  console.log(
    '应用 ' +
      readJson(join(ROOT, 'package.json')).version +
      ' ｜ 内容 ' +
      content.CONTENT_VERSION +
      ' ｜ 指纹 ' +
      content.CONTENT_DIGEST,
  );
  console.log(failed ? '黄金基线存在漂移。' : '全部 ' + rows.length + ' 份黄金基线一致。');
  process.exitCode = failed ? 1 : 0;
}

const args = process.argv.slice(2);
const take = (flag) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

if (take('--save')) await runSaves(take('--save'), take('--expect'));
else if (take('--emit')) await runEmit(take('--emit'));
else await runBaseline();
