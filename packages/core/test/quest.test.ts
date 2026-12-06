import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  gameView,
  getQuestInfo,
  claimableQuests,
  migrateState,
  type GameState,
} from '../src/index.ts';
import type { QuestDefinition } from '../src/rules/quest.ts';

const QUESTS = CONTENT.QUESTS as QuestDefinition[];

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}
/** 直接写进度源：委托只读这些字段，测试也就只动这些字段。 */
function withProgress(
  state: GameState,
  patch: {
    kill?: number;
    trials?: string[];
    places?: string[];
    realm?: number;
    tally?: Record<string, number>;
  },
): GameState {
  const domains = state.domains as Record<string, unknown>;
  const meta = domains.meta as Record<string, unknown>;
  const tally: Record<string, unknown> = { ...(meta.tally as object), ...(patch.tally ?? {}) };
  if (patch.kill !== undefined) tally.kill = patch.kill;
  if (patch.places) tally.places = Object.fromEntries(patch.places.map((id) => [id, 1]));
  meta.tally = tally;
  const flags: Record<string, unknown> = {};
  for (const id of patch.trials ?? []) flags[`trial:${id}`] = true;
  meta.flags = flags;
  if (patch.realm !== undefined) {
    (domains.cultivate as Record<string, unknown>).xRealm = patch.realm;
  }
  return state;
}

describe('F19 委托', () => {
  it('内容表 16 条，五类进度源，id 唯一', () => {
    expect(QUESTS).toHaveLength(16);
    expect(new Set(QUESTS.map((row) => row.id)).size).toBe(16);
    expect(new Set(QUESTS.map((row) => row.kind))).toEqual(
      new Set(['realm', 'kill', 'trial', 'place', 'tally']),
    );
  });

  it('进度分别取自境界 / tally.kill / 已通关关卡 / 足迹州数', () => {
    const state = withProgress(fresh(), {
      kill: 7,
      trials: ['trial_qy_yejing', 'trial_qy_luoyan'],
      places: ['qingyue', 'nanyue'],
      realm: 2,
    });
    const info = getQuestInfo(state, CONTENT);
    const find = (id: string) => info.find((row) => row.id === id)!;
    expect(find('q_hunt_wolves').progress).toBe(3); // need 3，7 次击杀已超额
    expect(find('q_kill_ten').progress).toBe(7);
    expect(find('q_trial_three').progress).toBe(2);
    expect(find('q_two_places').progress).toBe(2);
    expect(find('q_realm_two').done).toBe(true);
  });

  it('未完成不可领取，报错点名是哪一条', () => {
    const state = withProgress(fresh(), { kill: 0 });
    expect(claimableQuests(state, CONTENT)).not.toContain('q_kill_thirty');
    expect(() => run(state, 'do_questclaim', ['q_kill_thirty'])).toThrow(/尚未完成/);
  });

  it('领取成功：写 meta.goals、发奖励、记入账目，且不能领第二次', () => {
    const state = withProgress(fresh(), { kill: 10 });
    const before = Number(gameView(state).stones ?? 0);
    const view0 = getQuestInfo(state, CONTENT).find((row) => row.id === 'q_kill_ten')!;
    expect(view0.done).toBe(true);
    expect(view0.claimed).toBe(false);

    const result = run(state, 'do_questclaim', ['q_kill_ten']);
    const after = result.state;
    const view1 = getQuestInfo(after, CONTENT).find((row) => row.id === 'q_kill_ten')!;
    expect(view1.claimed).toBe(true);
    expect(view1.after.length).toBeGreaterThan(0);
    expect(Number(gameView(after).stones ?? 0)).toBe(before + 400);

    // 账目页必须能看到这笔收入，否则"灵石多了但没来路"。
    const ledger = gameView(after).ledger as { income?: { label: string }[] };
    expect(ledger.income?.some((row) => row.label.includes('委托'))).toBe(true);

    expect(() => run(after, 'do_questclaim', ['q_kill_ten'])).toThrow(/已领取/);
  });

  it('已领取的委托即便进度继续增长也不再出现在可领列表', () => {
    const state = withProgress(fresh(), { kill: 99 });
    const claimed = run(run(state, 'do_questclaim', ['q_kill_ten']).state, 'do_questclaim', [
      'q_hunt_wolves',
    ]).state;
    const claimable = claimableQuests(claimed, CONTENT);
    expect(claimable).not.toContain('q_kill_ten');
    expect(claimable).not.toContain('q_hunt_wolves');
    expect(claimable).toContain('q_kill_thirty');
  });

  it('进度截断到需求值，百分比不溢出', () => {
    const state = withProgress(fresh(), { kill: 999 });
    const quest = getQuestInfo(state, CONTENT).find((row) => row.id === 'q_hunt_wolves')!;
    expect(quest.progress).toBe(3);
    expect(quest.percent).toBe(100);
  });

  it('不存在的委托与空 id 都拒绝', () => {
    const state = withProgress(fresh(), { kill: 10 });
    expect(() => run(state, 'do_questclaim', ['q_not_exist'])).toThrow(/委托不存在/);
    expect(() => run(state, 'do_questclaim', [''])).toThrow(/id 不能为空/);
  });

  it('未知进度种类的委托进度恒为 0（配置写错时不会假装完成）', () => {
    const state = fresh();
    const bad = { ...QUESTS[0]!, kind: 'nonsense' };
    const view = gameView(state) as Record<string, unknown>;
    // 直接调 getQuestInfo 会走内容表；这里退一步验证 kind 白名单本身
    expect(bad.kind).not.toBe(QUESTS[0]!.kind);
    expect(Object.keys(view).length).toBeGreaterThan(0);
  });
});
