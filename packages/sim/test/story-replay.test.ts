import { describe, expect, it } from 'vitest';
import baselineSnapshot from '../golden/story-baseline.json' with { type: 'json' };
import {
  compareBaselineSnapshots,
  detectFeatures,
  runB0,
  runBaseline,
  runKeyBattle,
  type BaselineReport,
} from '../src/story-replay.ts';

// 固定种子、固定打法（普攻优先；不可出招才 combat-wait），无头、无时钟/随机源依赖。
const baseline = runBaseline();
const secondRun = runBaseline();
const b0 = runB0({
  seed: 'yaolu-01',
  winnerSeed: baseline.runs.find((r) => r.outcome === 'act4')?.seed,
});
const keyBattle = runKeyBattle('yaolu-01');

interface EndingBranch {
  before: { stones: number; merit: number; karma: number; turn: number; xun: number };
  after: {
    stones: number;
    merit: number;
    karma: number;
    turn: number;
    xun: number;
    done: string[];
    chain: { id: string; active: boolean; done: boolean; step: number };
  };
}

describe('B0 基线：12 个仙道种子 × attack-first 无头复跑', () => {
  it('两次复跑完全一致：命令序列与终局哈希可重复', () => {
    expect(baseline.seeds).toHaveLength(12);
    expect(secondRun).toEqual(baseline);
    const hashes = new Set(baseline.runs.map((r) => r.stateHash));
    expect(hashes.size).toBe(baseline.runs.length);
  });

  it('每局都在命令上限内收束，命令/等待计数与汇总自洽', () => {
    for (const r of baseline.runs) {
      expect(r.commands).toBeGreaterThan(0);
      expect(r.commands).toBeLessThanOrEqual(120);
      expect(r.waits).toBe(r.waitsRecovering + r.waitsEnemy + r.waitsActive + r.waitsOther);
      expect(r.waits).toBeLessThanOrEqual(r.commands);
      // 纯 attack-first 打法（只普攻/防御/等待）不会在可出招时主动等待。
      expect(r.waitsActive).toBe(0);
      expect(r.waitsOther).toBe(0);
      expect(['act4', 'still-act3', 'broken-injury', 'dying']).toContain(r.outcome);
    }
    const sum = (key: keyof (typeof baseline.runs)[number]) =>
      baseline.runs.reduce((acc, r) => acc + Number(r[key]), 0);
    expect(baseline.summary.seeds).toBe(baseline.runs.length);
    expect(baseline.summary.commands).toBe(sum('commands'));
    expect(baseline.summary.waits).toBe(sum('waits'));
    expect(baseline.summary.waitsRecovering).toBe(sum('waitsRecovering'));
    expect(baseline.summary.waitsEnemy).toBe(sum('waitsEnemy'));
    expect(
      baseline.summary.entersAct4 +
        baseline.summary.stillInAct3 +
        baseline.summary.brokenInjury +
        baseline.summary.brokenOther +
        baseline.summary.dying +
        baseline.summary.inCombat +
        baseline.summary.other,
    ).toBe(baseline.summary.seeds);
  });

  it('与提交的黄金快照一致（有意漂移时用 --update-baseline 显式更新并复核报告）', () => {
    const cmp = compareBaselineSnapshots(baselineSnapshot as unknown as BaselineReport, baseline);
    if (!cmp.identical) {
      throw new Error(
        '基线相对 packages/sim/golden/story-baseline.json 发生漂移：\n' +
          JSON.stringify(
            {
              summaryDelta: cmp.summaryDelta,
              changedRuns: cmp.changedRuns,
              missingInCurrent: cmp.missingInCurrent,
              newInCurrent: cmp.newInCurrent,
              snapshotPolicy: (baselineSnapshot as unknown as BaselineReport).policy,
              currentPolicy: baseline.policy,
            },
            null,
            2,
          ) +
          '\n若为 story/combat 实现线带来的有意改变：先人工核对 B0 验收项与报告，再运行 node scripts/replay-story.mjs --update-baseline 并提交新快照。',
      );
    }
    expect(cmp.found).toBe(true);
    expect(cmp.identical).toBe(true);
  });
});

describe('B0 现状：三路线目标 / 破境口径 / 自然首篇 / 放弃损失 / 两种收束', () => {
  it('三路线新局目标同为「闭关 0/30」，而 breakReady=false、breakGate.ok=true，神道门槛看香火', () => {
    expect(b0.routes.map((r) => r.cultivation)).toEqual(['xian', 'shen', 'both']);
    for (const r of b0.routes) {
      expect(r.stats).toMatchObject({ xiuwei: 0, xRealm: 0, pillar: 0, xianghuo: 0 });
      expect(r.goal.text).toBe('闭关 0/30');
      expect(r.goal.cta).toEqual({ kind: 'tab', ref: 'trial·actions' });
      expect(r.breakReady.any).toBe(false);
      expect(r.breakGate.ok).toBe(true);
      expect(r.breakGate.blocked).toEqual([]);
    }
    const shen = b0.routes.find((r) => r.cultivation === 'shen')!;
    // 神道门槛另有香火 400 的 pillar 折抵行，但主目标文本仍是仙道「闭关」修为口径。
    expect(shen.shenGateRows.length).toBeGreaterThan(0);
    expect(shen.shenGateRows.some((row) => row.text.includes('香火'))).toBe(true);
    expect(shen.goal.text).not.toContain('香火');
  });

  it('自然新局首篇回落《青蚨引》（非在途链）；行事页模板修炼卡先于事件链卡（仅静态核对）', () => {
    expect(b0.naturalFirstChain).toMatchObject({
      id: 'qingfu',
      title: '青蚨引',
      active: false,
      done: false,
      step: 1,
      stepsTotal: 4,
    });
    expect(b0.staticOrder).toMatchObject({
      source: 'apps/web/src/views/play/ActionsTab.vue',
      found: true,
      cultivateBeforeChain: true,
    });
    expect(typeof b0.staticOrder.cultivateCardLine).toBe('number');
    expect(typeof b0.staticOrder.eventChainCardLine).toBe('number');
    expect(b0.staticOrder.cultivateCardLine!).toBeLessThan(b0.staticOrder.eventChainCardLine!);
  });

  it('药路接取/推进后主目标仍为「闭关 0/30」；放弃不退推进已花的 20 灵石，链回落到首篇', () => {
    expect(b0.chainProgress.map((s) => s.label)).toEqual([
      'new-game',
      'started',
      'advanced-2',
      'advanced-3',
    ]);
    for (const stage of b0.chainProgress) expect(stage.goal.text).toBe('闭关 0/30');
    const [freshStage, startedStage, advanced2, advanced3] = b0.chainProgress;
    expect(startedStage, '药路接取阶段缺失').toBeDefined();
    expect(advanced2, '药路第二次推进阶段缺失').toBeDefined();
    expect(advanced3, '药路第三次推进阶段缺失').toBeDefined();
    expect(freshStage, '新局阶段缺失').toBeDefined();
    expect(startedStage!.chain).toMatchObject({
      id: 'qingyue_yaolu',
      active: true,
      step: 1,
    });
    expect(advanced2!.chain).toMatchObject({
      id: 'qingyue_yaolu',
      active: true,
      step: 2,
    });
    expect(advanced3!.chain).toMatchObject({
      id: 'qingyue_yaolu',
      active: true,
      step: 3,
    });
    // 第二步 advance 花费 20 灵石；第三步不再扣费。
    expect(freshStage!.stones - advanced2!.stones).toBe(20);
    expect(advanced3!.stones).toBe(advanced2!.stones);

    const loss = b0.abandonLoss;
    expect(loss.spentStones).toBe(20);
    expect(loss.refunded).toBe(false);
    expect(loss.after.stones).toBe(loss.before.stones);
    expect(loss.chainCleared).toBe(true);
    expect(loss.after.chain.active).toBe(false);
    expect(loss.after.chain.id).toBe('qingfu');
    expect(loss.after.goal.text).toBe('闭关 0/30');
  });

  it('胜后停在第四幕再手动收束：deliver 得功德、keep 得灵石与业力，灵石/回合/旬符合 B0 记录', () => {
    const branches = b0.endings.branches as { deliver: EndingBranch; keep: EndingBranch } | null;
    expect(branches, '需要有固定种子在 attack-first 下打到药路第四幕').not.toBeNull();
    const deliver = branches!.deliver;
    const keep = branches!.keep;
    expect(deliver.before).toMatchObject({ stones: 180, merit: 0, karma: 0 });
    expect(deliver.after).toMatchObject({
      stones: 180,
      merit: 10,
      karma: 0,
      turn: deliver.before.turn,
      xun: deliver.before.xun,
      done: ['qingyue_yaolu'],
    });
    expect(deliver.after.chain.active).toBe(false);
    expect(keep.before).toMatchObject({ stones: 180, merit: 0, karma: 0 });
    expect(keep.after).toMatchObject({
      stones: 300,
      merit: 0,
      karma: 8,
      turn: keep.before.turn,
      xun: keep.before.xun,
      done: ['qingyue_yaolu'],
    });
    expect(keep.after.chain.active).toBe(false);
  });
});

describe('B0 关键战例：《青岳药路》劫道散修第 10 拍分岔（固定种子 + 宽松不变量）', () => {
  it('第 8 拍普攻被时间窗拦下而改出防御；第 10 拍可行动时蓄势守势已清', () => {
    expect(keyBattle.reachedTick10).toBe(true);
    expect(keyBattle.attackAt8).not.toBeNull();
    expect(keyBattle.attackAt8!.attackFitsWindow).toBe(false);
    expect(keyBattle.attackAt8!.readySubs).toContain('defend');
    expect(keyBattle.pre.find((t) => t.clockBefore === 8)?.sub).toBe('defend');
    // 防御后（clock 10 / 敌方蓄势动作已结算、尚待玩家行动）守势仍在；玩家可行动时已清。
    expect(keyBattle.afterDefendAt10?.defending).toBe(true);
    expect(keyBattle.at10).not.toBeNull();
    expect(keyBattle.at10!.clock).toBe(10);
    expect(keyBattle.at10!.phase).toBe('player');
    expect(keyBattle.at10!.defending).toBe(false);
    expect(keyBattle.at10!.effectTypes.me).not.toContain('defending');
    expect(keyBattle.comparison.guardClearedAt10).toBe(true);
  });

  it('a 普攻 / b 防御+主动等待两条合法路径都到第 14 拍且结果不同；看破仅在 b 出现', () => {
    expect(keyBattle.pathA.reachedTick14).toBe(true);
    expect(keyBattle.pathB.reachedTick14).toBe(true);
    expect(keyBattle.pathA.at14).toMatchObject({ clock: 14, phase: 'player' });
    expect(keyBattle.pathB.at14).toMatchObject({ clock: 14, phase: 'player' });
    // 宽松不变量：不把 49/87、72/95 这类当前平衡数值写死在断言里。
    expect(keyBattle.pathA.at14.hp).toBeGreaterThan(0);
    expect(keyBattle.pathB.at14.hp).toBeGreaterThan(0);
    expect(keyBattle.pathB.at14.hp).toBeGreaterThan(keyBattle.pathA.at14.hp);
    expect(keyBattle.pathB.at14.foeHp!).toBeGreaterThan(keyBattle.pathA.at14.foeHp!);
    expect(keyBattle.pathA.at14.observed).toBe(false);
    expect(keyBattle.pathB.at14.observed).toBe(true);
    expect(keyBattle.pathB.at14.effectTypes.me).toContain('observed');
    expect(keyBattle.comparison.observedOnlyInB).toBe(true);
    expect(keyBattle.comparison.pathsDiffer).toBe(true);
  });

  it('第 12 拍等待属于主动等待（有可出招式仍 combat-wait），且 a/b 命令序列确实不同', () => {
    expect(keyBattle.activeWaitAt12).not.toBeNull();
    expect(keyBattle.activeWaitAt12).toMatchObject({ clock: 12, phase: 'player', wasActive: true });
    expect(keyBattle.activeWaitAt12!.readySubs.length).toBeGreaterThan(0);
    const wait = keyBattle.pathB.trace.find((t) => t.clockBefore === 12);
    expect(wait).toMatchObject({ command: 'combat-wait', sub: 'wait', waitKind: 'active' });
    expect(keyBattle.pathA.trace[0]).toMatchObject({
      clockBefore: 10,
      command: 'combat-action',
      sub: 'attack',
    });
    expect(keyBattle.pathB.trace[0]).toMatchObject({
      clockBefore: 10,
      command: 'combat-action',
      sub: 'defend',
    });
  });
});

describe('模式能力探测（auto policy / journey query）', () => {
  it('探测始终返回结构化报告，不因尚未合并实现而抛错', () => {
    const f = detectFeatures();
    expect(typeof f.autoPolicy.implemented).toBe('boolean');
    expect(Array.isArray(f.autoPolicy.symbols)).toBe(true);
    expect(Array.isArray(f.autoPolicy.commandNames)).toBe(true);
    expect(f.autoPolicy.note.length).toBeGreaterThan(0);
    expect(typeof f.journeyQuery.implemented).toBe('boolean');
    expect(Array.isArray(f.journeyQuery.symbols)).toBe(true);
    expect(Array.isArray(f.journeyQuery.chainViewExtraFields)).toBe(true);
    expect(typeof f.journeyQuery.goalMentionsChain).toBe('boolean');
    expect(f.journeyQuery.note.length).toBeGreaterThan(0);
    // 存在与否只报告、不当作失败：未合并时脚本输出“未实现”，合并后按探测到的符号/字段复核。
    if (!f.autoPolicy.implemented) {
      expect(f.autoPolicy.symbols).toEqual([]);
      expect(f.autoPolicy.commandNames).toEqual([]);
      expect(f.autoPolicy.combatStateFields).toEqual([]);
    }
    if (!f.journeyQuery.implemented) {
      expect(f.journeyQuery.symbols).toEqual([]);
      expect(f.journeyQuery.chainViewExtraFields).toEqual([]);
    }
  });
});
