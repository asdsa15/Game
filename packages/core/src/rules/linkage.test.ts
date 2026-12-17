import { describe, expect, it } from 'vitest';
import { apply } from '../engine/apply.ts';
import { cmdCreate } from '../commands/create.ts';
import { cmdStart } from '../commands/meta.ts';
import { cmdWorldAction } from '../commands/world/dispatch.ts';
import { createGame } from '../create.ts';
import { runtimeContent as CONTENT } from '@wendao/content';
import { daoScarView, sortDaoScarPaths } from './dao-scar.ts';
import { deriveGoalOverview } from './goal.ts';
import { shintoVowPreview } from './shinto-vow.ts';
import { caveDisasterPreview, settleCaveDisaster } from './cave.ts';
import type { CmdCtx } from '../engine/ctx.ts';
import type { GameState } from '../state/types.ts';
import type { GameEvent } from '../engine/events.ts';
import { makeRng } from '../engine/rng.ts';
import { gameView } from '../state/view.ts';
import { finishPracticeCombat, capturePracticeSnapshot } from './combat-practice.ts';
import type { CombatState } from '../state/combat.ts';

function makeCtx(s: GameState, emit: (e: GameEvent) => void = () => {}): CmdCtx {
  return { s, c: CONTENT, rng: makeRng(s.meta.rngState), emit, now: () => 0 };
}

function startPlay(seed: string | number = '20261216') {
  let state = createGame({ seed: String(seed), contentVersion: 'test' });
  state = apply(
    state,
    cmdCreate,
    { mode: 'random', name: '测试修者', gender: '女' },
    { content: CONTENT },
  ).state;
  state = apply(state, cmdStart, undefined, { content: CONTENT }).state;
  return state;
}

describe('联动玩法与可玩性核心规则', () => {
  it('Batch 0: do_buy 整单购买低余额不误扣，足额按 bundle*qty 到账', () => {
    const base = startPlay(101);
    const shopRow = (CONTENT.SHOP as Record<string, unknown>[]).find(
      (r) => r.cat === 'pill' && typeof r.price === 'number',
    )!;
    const id = String(shopRow.id);
    const price = Number(shopRow.price);
    const bundle = Math.max(1, Math.trunc(Number(shopRow.bundle ?? 1)));

    // 余额只够买 2 手，点买 5 手：绝不扣款也不加库存
    gameView(base).bag = {};
    gameView(base).stones = price * 2;
    const lowRes = apply(
      base,
      cmdWorldAction,
      { name: 'do_buy', args: [id, 5] },
      { content: CONTENT },
    );
    expect(Number(gameView(lowRes.state).stones)).toBe(price * 2);
    expect(Number(((gameView(lowRes.state).bag as Record<string, unknown>) ?? {})[id] ?? 0)).toBe(
      0,
    );

    // 足额买 3 手：扣除 price*3，库存增加 bundle*3
    gameView(base).stones = price * 4;
    const okRes = apply(
      base,
      cmdWorldAction,
      { name: 'do_buy', args: [id, 3] },
      { content: CONTENT },
    );
    expect(Number(gameView(okRes.state).stones)).toBe(price);
    expect(Number(((gameView(okRes.state).bag as Record<string, unknown>) ?? {})[id] ?? 0)).toBe(
      bundle * 3,
    );
  });

  it('Batch 1: deriveGoalOverview 保留主目标并按截止点与 id 固定排序临期提醒', () => {
    const state = startPlay(102);
    state.meta.turn = 10;
    (state.domains.cultivate as Record<string, unknown>).prep = { place: 'quiet' };
    state.domains.encounter = { dungeonWindow: { d_b: 13, d_a: 13 } };
    state.domains.event = { timed: { id: 'birthday', name: '故人生辰', exp: 12 } };

    const overview = deriveGoalOverview(state, CONTENT);
    expect(overview.primary.text).toBe('可破境');
    expect(overview.urgent?.id).toBe('timed:birthday');

    // 若只有秘境且同截止点，按 id 字典序稳定选择 d_a
    state.domains.event = {};
    const dunOverview = deriveGoalOverview(state, CONTENT);
    expect(dunOverview.urgent?.id).toBe('dungeon:d_a');
  });

  it('Batch 1: daoScarView 覆盖零伤/一条可行/三条可行/全部不可行四组档', () => {
    // 1. 零伤
    const zero = daoScarView({ breakScars: [], stones: 500 }, CONTENT);
    expect(zero.count).toBe(0);
    expect(zero.paths.every((p) => !p.available)).toBe(true);

    // 2. 仅一条可行（clan 可行，pill/natal 不可行）
    const one = daoScarView(
      {
        breakScars: ['s1'],
        stones: 200,
        bagMat: {},
        clan: { lv: 1, luck: 120 },
      },
      CONTENT,
    );
    const sortedOne = sortDaoScarPaths(one.paths);
    expect(sortedOne[0]?.id).toBe('clan');
    expect(sortedOne[0]?.available).toBe(true);
    expect(sortedOne[1]?.available).toBe(false);

    // 3. 三条全可行
    const three = daoScarView(
      {
        breakScars: ['s1', 's2'],
        stones: 500,
        bagMat: { heshenHua: 2, lanyouCao: 2 },
        clan: { lv: 1, luck: 200 },
        benming: { form: 'sword', domain: 1, domainXp: 30, dmg: 10 },
      },
      CONTENT,
    );
    expect(three.paths.every((p) => p.available)).toBe(true);

    // 4. 全部不可行
    const none = daoScarView(
      {
        breakScars: ['s1'],
        stones: 0,
        bagMat: { heshenHua: 1, lanyouCao: 0 },
      },
      CONTENT,
    );
    expect(none.paths.every((p) => !p.available && Boolean(p.missingText))).toBe(true);
  });

  it('Batch 2: 演武结束回滚气血灵力随机状态并发出最多两条真实复盘事实', () => {
    const state = startPlay(103);
    const events: unknown[] = [];
    const ctx = makeCtx(state, (e) => events.push(e));
    const snapshot = capturePracticeSnapshot(ctx);
    const c: CombatState = {
      origin: { kind: 'practice' },
      practiceSnapshot: snapshot,
      foe: { name: '木傀儡' },
      player: { hp: 40, hpMax: 100, mp: 10, mpMax: 50 },
      clock: 6,
      round: 2,
      log: [{ text: '灵力不足，未能施展御剑诀' }],
    } as unknown as CombatState;

    // 演武期间污染状态
    (state.domains.cultivate as Record<string, unknown>).stones = 99999;
    finishPracticeCombat(ctx, c, 'exit');

    // 资源与状态完整复原
    expect(Number((state.domains.cultivate as Record<string, unknown>).stones)).not.toBe(99999);
    const summary = events.find(
      (e) => (e as { promptId?: string }).promptId === 'practice-summary',
    ) as { payload?: { facts?: string[] } } | undefined;
    expect(summary).toBeDefined();
    expect(summary?.payload?.facts?.length).toBe(2);
  });

  it('Batch 3: 神道愿债月结预览与实际月结规则对齐（无债/普通月/宽限双月/三月生息）', () => {
    const baseView = { cultivation: 'shen', vowDebt: 0, xianghuo: 100 };
    expect(shintoVowPreview(baseView, 1, CONTENT).nextSettlementText).toContain('月结无催办');

    // 普通单月 -> nextMonth = 2（无宽限，应正常计罚）
    const p1 = shintoVowPreview({ cultivation: 'shen', vowDebt: 2, xianghuo: 30 }, 1, CONTENT);
    expect(p1.canPay).toBe(true);
    expect(p1.gracedNextMonth).toBe(false);
    expect(p1.nextSettlementText).toContain('怨念 +1');

    // 神廷司录 + 纠察双来源宽限在双月（nextMonth=2）生效但不叠加
    const graceOffice = (CONTENT.SHEN_ORDER as Record<string, unknown>[]).find(
      (r) => r.kind === 'office' && Number(r.vowGrace) > 0,
    );
    expect(graceOffice).toBeDefined();
    const p2 = shintoVowPreview(
      {
        cultivation: 'shen',
        vowDebt: 2,
        xianghuo: 30,
        miaoUp: { order: { office: graceOffice!.id } },
      },
      1,
      CONTENT,
    );
    expect(p2.gracedNextMonth).toBe(true);
    expect(p2.nextSettlementText).toContain('免罚免息');

    // 三月生息（nextMonth=3）
    const p3 = shintoVowPreview({ cultivation: 'shen', vowDebt: 2, xianghuo: 30 }, 2, CONTENT);
    expect(p3.nextSettlementText).toContain('愿债 +1');
  });

  it('Batch 3: 福地灾前调度校验防重入与低中高三档 30 种子数值对比', () => {
    const disasterId = String((CONTENT.DISASTER as Record<string, unknown>[])[0]!.id);
    for (const tier of ['low', 'mid', 'high'] as const) {
      const luckInit = tier === 'low' ? 60 : tier === 'mid' ? 140 : 300;
      for (let i = 0; i < 30; i += 1) {
        const sNormal = startPlay(3000 + i);
        const sClan = startPlay(3000 + i);
        for (const s of [sNormal, sClan]) {
          (s.domains.cave as Record<string, unknown>) = {
            grade: 1,
            foundation: 100,
            facilities: { lingquan: 2 },
            plants: {},
            disaster: { dueYear: 1, warned: true, activeId: disasterId },
            disastersSurvived: 0,
          };
          gameView(s).clan = { lv: 1, luck: luckInit };
          gameView(s).hp = 200;
          gameView(s).hpMax = 200;
        }
        const preview = caveDisasterPreview(sClan, CONTENT);
        expect(preview.active).toBe(true);
        expect(preview.clanDispatch.available).toBe(true);

        const ctxN = makeCtx(sNormal);
        const ctxC = makeCtx(sClan);
        const resN = settleCaveDisaster(ctxN, { succeeded: false, dispatch: 'normal' });
        const resC = settleCaveDisaster(ctxC, { succeeded: false, dispatch: 'clan' });
        expect(resC.hpLost).toBeLessThan(resN.hpLost);
        expect(resC.hpLost).toBeGreaterThan(0);
        // 结算后清空 activeId 防止重入
        expect(caveDisasterPreview(sClan, CONTENT).active).toBe(false);
      }
    }
  });
});
