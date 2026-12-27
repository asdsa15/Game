#!/usr/bin/env node
/**
 * 问道长生 · 大改版无头复跑/验收 CLI（story/combat 工具线）。
 *
 * 不启动浏览器 / dev server，不读写真实存档；Node 24 直接加载 core 源码与内容表。
 * 口径是「策略重算（policy re-simulation）」：从新局按当前规则与脚本内置确定性策略逐步重算，
 * 不读取历史存档、不回放历史命令流；不是命令流回放，也不是真实浏览器 e2e。
 *
 * 用法：
 *   node scripts/replay-story.mjs                      # 全部：基线 + B0 + 关键战例 + 能力探测
 *   node scripts/replay-story.mjs b0                   # 三路线目标 / 自然首篇 / 推进放弃 / 两种收束
 *   node scripts/replay-story.mjs baseline --json      # 12 种子基线（机器可读）
 *   node scripts/replay-story.mjs key-battle           # 第 10 拍分岔
 *   node scripts/replay-story.mjs features             # auto policy / journey query 能力探测
 * 选项：--seed <seed>  --policy <attack-first|defend-first>  --seeds <12|yaolu-01,yaolu-02>
 *       --json  --out <file>  --update-baseline（显式更新黄金快照）  --check（基线漂移时退出码 1）
 */
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const map = {
  '@wendao/core': path.join(root, 'packages/core/src/index.ts'),
  '@wendao/content': path.join(root, 'packages/content/src/index.ts'),
  '@wendao/contracts': path.join(root, 'packages/contracts/src/index.ts'),
};
registerHooks({
  resolve(spec, ctx, next) {
    const target = map[spec];
    return target ? { url: pathToFileURL(target).href, shortCircuit: true } : next(spec, ctx);
  },
});

const mod = await import('../packages/sim/src/story-replay.ts');
const {
  BASELINE_SNAPSHOT_REL,
  REPLAY_METHOD,
  compareBaselineSnapshots,
  detectFeatures,
  runB0,
  runBaseline,
  runKeyBattle,
} = mod;

function parseArgs(argv) {
  const opts = {
    scenario: null,
    json: false,
    seed: 'yaolu-01',
    policy: undefined,
    seeds: undefined,
    out: null,
    updateBaseline: false,
    check: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--update-baseline') opts.updateBaseline = true;
    else if (a === '--check') opts.check = true;
    else if (a === '--scenario') opts.scenario = argv[++i];
    else if (a === '--seed') opts.seed = argv[++i];
    else if (a === '--policy') opts.policy = argv[++i];
    else if (a === '--seeds') {
      const raw = argv[++i] ?? '';
      opts.seeds = /^\d+$/.test(raw)
        ? Number(raw)
        : raw
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);
    } else if (a === '--out') opts.out = argv[++i];
    else if (!a.startsWith('-') && !opts.scenario) opts.scenario = a;
    else throw new Error(`未知参数：${a}（用 --help 查看用法）`);
  }
  opts.scenario ??= 'all';
  return opts;
}

const HELP = `问道长生 · 大改版无头复跑/验收工具

用法：node scripts/replay-story.mjs [场景] [选项]
场景：all（默认）| baseline | b0 | key-battle | features
选项：
  --json                       输出机器可读 JSON（不混人类摘要）
  --seed <seed>                关键战例/B0 种子（默认 yaolu-01）
  --policy <name>              基线打法：attack-first（默认）| defend-first
  --seeds <N|a,b,c>            基线种子数（默认 12 → yaolu-01..12）或逗号分隔种子
  --out <file>                 额外把 JSON 结果写入文件
  --update-baseline            显式重写 ${BASELINE_SNAPSHOT_REL}（仅在有意改变基线时）
  --check                      基线快照有漂移时退出码为 1（不写入）
  --help                       显示本帮助

口径：本工具是「策略重算（policy re-simulation）」——从新局按当前规则与脚本内置确定性策略
重新计算，不读取/回放任何历史存档或历史命令流，也不是浏览器 e2e。
commands 只统计战斗内 apply 的 combat-action / combat-wait；每局另有 6 条
create/start/do_chain 开局接取命令，单独列在 setupCommands。不读写真实存档。`;

const OUTCOME_LABEL = {
  act4: '进入第四幕',
  'still-act3': '仍在第三幕',
  'broken-injury': '重伤断线',
  'broken-other': '断线(其他)',
  dying: '濒死',
  'in-combat': '战斗中(超时)',
  other: '其他',
};

function visualWidth(s) {
  let w = 0;
  for (const ch of s) {
    w +=
      /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(
        ch,
      )
        ? 2
        : 1;
  }
  return w;
}

function padEndVisual(s, width) {
  return s + ' '.repeat(Math.max(0, width - visualWidth(s)));
}

function printBaseline(b) {
  const s = b.summary;
  console.log(
    `\n[基线] 固定仙道种子 × ${b.policy} → 《青岳药路》至中止（策略重算，不自动疗伤/收束）`,
  );
  console.log(
    `口径：只计战斗内命令（不含每局 ${b.setupCommandsPerRun} 条 create/start/do_chain 开局接取命令）。`,
  );
  console.log(
    `合计：总命令 ${s.commands} · 等待 ${s.waits}（恢复中 ${s.waitsRecovering} / 敌方将出手 ${s.waitsEnemy} / 主动等待 ${s.waitsActive} / 其他 ${s.waitsOther}）`,
  );
  console.log(
    `结局：进入第四幕 ${s.entersAct4} · 仍在第三幕 ${s.stillInAct3} · 重伤断线 ${s.brokenInjury} · 断线其他 ${s.brokenOther} · 濒死 ${s.dying} · 战斗超时 ${s.inCombat} · 其他 ${s.other}`,
  );
  console.log(
    `${padEndVisual('种子', 11)}${'命令'.padStart(5)}${'等待'.padStart(6)}  ${padEndVisual('恢复/敌/主动/其他', 20)}${padEndVisual('结局', 14)}${'气血'.padStart(5)}  ${padEndVisual('回合', 6)}${padEndVisual('旬', 4)}chain`,
  );
  for (const r of b.runs) {
    const label = OUTCOME_LABEL[r.outcome] ?? r.outcome;
    console.log(
      `${padEndVisual(r.seed, 11)}${String(r.commands).padStart(5)}${String(r.waits).padStart(6)}  ${padEndVisual(`${r.waitsRecovering}/${r.waitsEnemy}/${r.waitsActive}/${r.waitsOther}`, 20)}${padEndVisual(label, 14)}${String(r.hp).padStart(5)}  ${String(r.turn).padStart(4)}  ${String(r.xun).padStart(2)}  ${r.chain.id || '-'}:${r.chain.active ? 'active' : 'inactive'}:step${r.chain.step}`,
    );
  }
  const c = b.comparison;
  if (!c) return;
  if (c.written) {
    console.log(`已写入基线快照：${BASELINE_SNAPSHOT_REL}`);
    if (c.found && !c.identical) printDrift(c);
    return;
  }
  if (c.identical) {
    console.log(`与提交基线快照一致 ✓（${BASELINE_SNAPSHOT_REL}）`);
    return;
  }
  if (!c.found) {
    console.log('未找到基线快照（首次运行；有意固化时用 --update-baseline）');
    return;
  }
  console.log('⚠ 与提交基线快照存在差异：');
  printDrift(c);
}

function printDrift(c) {
  const entries = Object.entries(c.summaryDelta);
  if (entries.length) {
    console.log(
      '  汇总：' +
        entries
          .map(([k, v]) => `${k} ${v.previous}→${v.current}(${v.delta > 0 ? '+' : ''}${v.delta})`)
          .join('；'),
    );
  }
  for (const run of c.changedRuns) {
    console.log(
      `  ${run.seed}：` +
        Object.entries(run.changes)
          .map(([k, v]) => `${k} ${JSON.stringify(v.previous)}→${JSON.stringify(v.current)}`)
          .join('；'),
    );
  }
  if (c.missingInCurrent.length) console.log(`  当前缺失种子：${c.missingInCurrent.join(', ')}`);
  if (c.newInCurrent.length) console.log(`  当前新增种子：${c.newInCurrent.join(', ')}`);
}

function printB0(b0) {
  console.log('\n[B0 · 三路线新局目标与破境口径]');
  for (const r of b0.routes) {
    console.log(
      `- ${r.cultivation.padEnd(4)} goal="${r.goal.text}" cta=${r.goal.cta.kind}:${r.goal.cta.ref} | breakReady=${r.breakReady.any}(仙${r.breakReady.xian}/神${r.breakReady.shen}) breakGate.ok=${r.breakGate.ok} blocked=[${r.breakGate.blocked.join(',')}] rows=${r.breakGate.rows.length} | xiuwei=${r.stats.xiuwei} xRealm=${r.stats.xRealm} pillar=${r.stats.pillar} xianghuo=${r.stats.xianghuo}`,
    );
    if (r.shenGateRows.length) {
      console.log(
        `         神道门槛行：${r.shenGateRows.map((x) => `${x.id}(${x.ok ? 'ok' : 'blocked'}):${x.text}`).join(' | ')}`,
      );
    }
  }
  const goals = [...new Set(b0.routes.map((r) => r.goal.text))];
  const readyValues = [...new Set(b0.routes.map((r) => String(r.breakReady.any)))];
  const goalText = goals.join(' / ');
  const goalStillCultivation = goals.some((g) => g.includes('闭关'));
  console.log(
    `现状：三路线新局主目标文本${goals.length === 1 ? '相同' : '不同'}（${goalText}）；breakReady(any)=${readyValues.join('/')}，而 breakGate.ok=${b0.routes.map((r) => r.breakGate.ok).join('/')}。` +
      (goalStillCultivation
        ? '主目标仍含仙道「闭关」达标口径；神道门槛另看香火（见 shenGateRows）。'
        : '主目标已由故事引导线接管，不再显示仙道「闭关」达标文本；神道门槛另看香火（见 shenGateRows）。'),
  );
  if (!goals.some((g) => g.includes(b0.naturalFirstChain.title))) {
    console.log(
      `- 口径提示：自然链视图回落《${b0.naturalFirstChain.title}》(active=${b0.naturalFirstChain.active})，主目标却是「${goalText}」；两者不同源（目标/链卡分别读故事引导线与链视图，不互相推导）。`,
    );
  }

  console.log('\n[B0 · 自然新局首篇与行事页排序]');
  console.log(
    `- eventChainView(自然新局) → ${b0.naturalFirstChain.id}《${b0.naturalFirstChain.title}》 active=${b0.naturalFirstChain.active} done=${b0.naturalFirstChain.done} step=${b0.naturalFirstChain.step}/${b0.naturalFirstChain.stepsTotal}（无在途链时回落表中首条未完成链）`,
  );
  const so = b0.staticOrder;
  console.log(
    `- 静态模板排序：${so.source} 中 <CultivateCard> 行 ${so.cultivateCardLine}，<EventChainCard> 行 ${so.eventChainCardLine} → 修炼卡先于事件链卡 = ${so.cultivateBeforeChain}（仅源码核对，未启动浏览器）`,
  );

  console.log('\n[B0 · 药路推进中的目标 / 灵石]');
  for (const st of b0.chainProgress) {
    console.log(
      `- ${st.label.padEnd(10)} chain=${st.chain.id || '-'} active=${st.chain.active} step=${st.chain.step}/${st.chain.stepsTotal} | goal="${st.goal.text}" | 灵石=${st.stones} 回合=${st.turn} 旬=${st.xun}`,
    );
  }
  const a = b0.abandonLoss;
  console.log(
    `- 放弃：灵石 ${a.initialStones} → ${a.before.stones}（推进已花）→ ${a.after.stones}（放弃后；累计消耗 ${a.spentStones}，退回=${a.refunded}）；chain.active=${a.after.chain.active}（回落 ${a.after.chain.id}《${a.after.chain.title}》）；goal="${a.after.goal.text}"`,
  );

  console.log('\n[B0 · 两种收束]');
  const eb = b0.endings;
  if (!eb.branches) {
    console.log(`- 未找到可达第四幕的固定胜局（winnerSeed=${eb.winnerSeed ?? '无'}），收束未测。`);
  } else {
    console.log(`- 胜局种子：${eb.winnerSeed}（attack-first；胜后停在第四幕再手动 choose）`);
    for (const [choice, br] of Object.entries(eb.branches)) {
      console.log(
        `- ${choice.padEnd(7)} 灵石 ${br.before.stones}→${br.after.stones} · 功德 ${br.before.merit}→${br.after.merit} · 业力 ${br.before.karma}→${br.after.karma} · done=[${br.after.done.join(',')}] · 链 active=${br.after.chain.active}（回落 ${br.after.chain.id}）· 回合 ${br.before.turn}→${br.after.turn} · 旬 ${br.before.xun}→${br.after.xun} · goal="${br.after.goal}"`,
      );
    }
  }
}

function printKeyBattle(kb) {
  console.log(`\n[关键战例] 《青岳药路》劫道散修 · seed=${kb.seed} · 分岔前按 attack-first`);
  console.log('分岔前轨迹：');
  for (const t of kb.pre) {
    console.log(
      `  t${String(t.clockBefore).padStart(2)} ${t.sub.padEnd(7)} → clock ${String(t.clockAfter).padStart(2)} ${t.phaseAfter.padEnd(6)} hp ${String(t.hpAfter).padStart(3)} foe ${String(t.foeHpAfter ?? '-').padStart(3)} ready=[${t.readySubsBefore.join(',') || '-'}]${t.logs.length ? '  log=' + t.logs[t.logs.length - 1] : ''}`,
    );
  }
  console.log(
    `第 8 拍：attackFitsWindow=${kb.attackAt8?.attackFitsWindow}，ready=[${kb.attackAt8?.readySubs.join(',') ?? '-'}]，实际出招=${kb.pre.find((t) => t.clockBefore === 8)?.sub ?? '-'}`,
  );
  if (kb.afterDefendAt10) {
    console.log(
      `第 10 拍敌方蓄势后 / 等待前：hp=${kb.afterDefendAt10.hp} foeHp=${kb.afterDefendAt10.foeHp} phase=${kb.afterDefendAt10.phase} defending=${kb.afterDefendAt10.defending} effects=[${kb.afterDefendAt10.effectTypes.me.join(',')}]`,
    );
  }
  if (kb.at10) {
    console.log(
      `第 10 拍可行动：hp=${kb.at10.hp} foeHp=${kb.at10.foeHp} defending=${kb.at10.defending} observed=${kb.at10.observed} effects.me=[${kb.at10.effectTypes.me.join(',')}] 下一意图=[${kb.at10.intentQueue.map((i) => `${i.at}:${i.type}/${i.name ?? ''}`).join(', ')}]`,
    );
  }
  for (const [label, pathKey] of [
    ['a) 第 10 拍普攻', 'pathA'],
    ['b) 第 10 拍防御 + 第 12 拍主动等待', 'pathB'],
  ]) {
    const p = kb[pathKey];
    for (const t of p.trace) {
      console.log(
        `  ${label.slice(0, 2)} t${String(t.clockBefore).padStart(2)} ${t.sub.padEnd(7)} → clock ${String(t.clockAfter).padStart(2)} ${t.phaseAfter.padEnd(6)} hp ${String(t.hpAfter).padStart(3)} foe ${String(t.foeHpAfter ?? '-').padStart(3)}${t.waitKind ? ' wait=' + t.waitKind : ''}${t.logs.length ? '  log=' + t.logs[t.logs.length - 1] : ''}`,
      );
    }
    const f = p.at14;
    console.log(
      `  → ${label}：t14 到达=${p.reachedTick14} | 我方气血 ${f.hp} / 敌方气血 ${f.foeHp} | mp ${f.mp} | 看破 observed=${f.observed} | 守势 defending=${f.defending} | effects.me=[${f.effectTypes.me.join(',')}]`,
    );
  }
  if (kb.activeWaitAt12) {
    console.log(
      `  第 12 拍主动等待核验：clock=${kb.activeWaitAt12.clock} phase=${kb.activeWaitAt12.phase} 可出招 ready=[${kb.activeWaitAt12.readySubs.join(',')}] → wasActive=${kb.activeWaitAt12.wasActive}`,
    );
  }
  const c = kb.comparison;
  console.log(
    `对比：我方气血(b-a)=${c.hpGainB > 0 ? '+' : ''}${c.hpGainB} · 敌方气血(b-a)=${c.foeHpGainB > 0 ? '+' : ''}${c.foeHpGainB} · 看破仅 b 出现=${c.observedOnlyInB} · 第 10 拍守势已清=${c.guardClearedAt10} · 路径结果不同=${c.pathsDiffer}`,
  );
}

function printFeatures(f) {
  console.log('\n[模式能力探测]（未实现只报告，不报错）');
  console.log(
    `- auto policy：${f.autoPolicy.implemented ? '已发现相关符号/行为（需复核）' : '未实现'} · symbols=[${f.autoPolicy.symbols.join(',')}] commands=[${f.autoPolicy.commandNames.join(',')}] combatStateFields=[${f.autoPolicy.combatStateFields.join(',')}]`,
  );
  if (f.autoPolicy.behavior) {
    const b = f.autoPolicy.behavior;
    console.log(
      `  只读行为探测 combatPolicyView(steady)：state=${b.probeState} policies=[${b.exportedPolicies.join(',')}] active=${b.active} pace=${b.pace} decision=${b.decisionKind} legalActions=${b.legalActionCount} waitAuto=${b.waitAuto}${b.error ? ` error=${b.error}` : ''}`,
    );
  }
  console.log(`  ${f.autoPolicy.note}`);
  console.log(
    `- journey query：${f.journeyQuery.implemented ? '已发现相关符号/行为（需复核）' : '未实现'} · symbols=[${f.journeyQuery.symbols.join(',')}] chainViewExtraFields=[${f.journeyQuery.chainViewExtraFields.join(',')}] goalMentionsChain=${f.journeyQuery.goalMentionsChain}`,
  );
  console.log(`  ${f.journeyQuery.note}`);
  console.log(
    `  药路第 2 幕主目标：${f.context.goalAtYaoluStep2?.text ?? '-'}（CTA ${f.context.goalAtYaoluStep2?.ctaPreview ?? '-'}）`,
  );
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(String(err instanceof Error ? err.message : err));
    process.exitCode = 1;
    return;
  }
  if (opts.help) {
    console.log(HELP);
    return;
  }
  const scenarios = ['all', 'baseline', 'b0', 'key-battle', 'features'];
  if (!scenarios.includes(opts.scenario)) {
    console.error(`未知场景：${opts.scenario}（可选 ${scenarios.join(' | ')}）`);
    process.exitCode = 1;
    return;
  }
  if (opts.policy !== undefined && !['attack-first', 'defend-first'].includes(opts.policy)) {
    console.error('--policy 只支持 attack-first | defend-first');
    process.exitCode = 1;
    return;
  }
  if (opts.updateBaseline && !['all', 'baseline'].includes(opts.scenario)) {
    console.error('--update-baseline 只能与 baseline/all 场景一起使用');
    process.exitCode = 1;
    return;
  }

  const result = {
    tool: 'scripts/replay-story.mjs',
    method: REPLAY_METHOD,
    node: process.version,
    scenario: opts.scenario,
    defaultPolicy: opts.policy ?? 'attack-first',
    baseline: undefined,
    b0: undefined,
    keyBattle: undefined,
    features: undefined,
  };
  const wantsBaseline = opts.scenario === 'all' || opts.scenario === 'baseline';
  if (wantsBaseline) {
    const baseline = runBaseline({ seeds: opts.seeds, policy: opts.policy ?? 'attack-first' });
    const snapshotAbs = path.join(root, BASELINE_SNAPSHOT_REL);
    let previous = null;
    if (fs.existsSync(snapshotAbs)) {
      previous = JSON.parse(fs.readFileSync(snapshotAbs, 'utf8'));
    }
    if (opts.updateBaseline) {
      const payload = JSON.parse(JSON.stringify(baseline));
      fs.mkdirSync(path.dirname(snapshotAbs), { recursive: true });
      fs.writeFileSync(snapshotAbs, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    }
    const comparison = compareBaselineSnapshots(previous, baseline);
    comparison.written = opts.updateBaseline;
    baseline.comparison = comparison;
    result.baseline = baseline;
  }
  if (opts.scenario === 'all' || opts.scenario === 'b0') {
    const winnerSeed = result.baseline?.runs.find((r) => r.outcome === 'act4')?.seed;
    result.b0 = runB0({ seed: opts.seed, winnerSeed });
  }
  if (opts.scenario === 'all' || opts.scenario === 'key-battle') {
    result.keyBattle = runKeyBattle(opts.seed);
  }
  if (opts.scenario === 'all' || opts.scenario === 'features') {
    result.features = detectFeatures(opts.seed);
  }

  if (opts.out) {
    const outAbs = path.resolve(process.cwd(), opts.out);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, JSON.stringify(result, null, 2) + '\n', 'utf8');
  }

  if (opts.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    console.log('问道长生 · 大改版无头复跑/验收工具');
    console.log(`Node ${process.version} · 场景 ${opts.scenario}`);
    console.log(`口径：${REPLAY_METHOD.label} — ${REPLAY_METHOD.what}`);
    console.log(`      ${REPLAY_METHOD.not}`);
    if (result.baseline) printBaseline(result.baseline);
    if (result.b0) printB0(result.b0);
    if (result.keyBattle) printKeyBattle(result.keyBattle);
    if (result.features) printFeatures(result.features);
    if (opts.out) console.log(`\nJSON 已写入：${path.resolve(process.cwd(), opts.out)}`);
  }

  if (opts.check) {
    const c = result.baseline?.comparison;
    if (!c || !c.found || !c.identical) {
      console.error(
        '\n[check] 基线快照缺失或存在漂移（见上）。如为有意改变，请复核后显式 --update-baseline。',
      );
      process.exitCode = 1;
    }
  }
}

await main();
