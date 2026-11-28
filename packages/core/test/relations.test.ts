import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  discipleSendRisk,
  discipleStage,
  migrateState,
  relationMaintenanceCosts,
  schoolUpkeep,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}
const npc = { guqingxuan: { met: true, alive: true, fav: 30, name: '顾清玄' } };
const student = {
  id: 'dp_1',
  name: '顾清玄',
  days: 0,
  bond: 30,
  alive: true,
  stage: 'ru',
  npcId: 'guqingxuan',
};

describe('P3b 师徒与道统域', () => {
  it('收徒校验好感、上限并建立共享 NPC 身份', () => {
    const result = run(fresh({ npcs: npc, disciples: [] }), 'do_dpadd', ['guqingxuan']);
    const view = toLegacyView(result.state);
    expect(view.disciples).toHaveLength(1);
    expect((view.npcs as Record<string, { disciple: boolean }>).guqingxuan?.disciple).toBe(true);
    expect(result.state.meta.xun).toBe(1);
    expect(() =>
      run(fresh({ npcs: { guqingxuan: { met: true, fav: 10 } } }), 'do_dpadd', ['guqingxuan']),
    ).toThrow();
  });

  it('授业增加三十日与八点亲密并更新阶段', () => {
    const result = run(fresh({ disciples: [student] }), 'do_dpteach', ['dp_1']);
    const value = (toLegacyView(result.state).disciples as Record<string, unknown>[])[0]!;
    expect(value.days).toBe(30);
    expect(value.bond).toBe(38);
    expect(value.stage).toBe(discipleStage(toLegacyView(result.state), value, CONTENT).key);
  });

  it('出师要求最终阶段，给予束脩并写入仙谱', () => {
    const rows = CONTENT.DISCIPLE_STAGE as Record<string, unknown>[];
    const last = rows[rows.length - 1]!;
    const ready = { ...student, days: last.need };
    const result = run(fresh({ disciples: [ready], disciplesOut: [], stones: 0 }), 'do_dpgrad', [
      'dp_1',
    ]);
    const view = toLegacyView(result.state);
    expect(view.disciples).toEqual([]);
    expect(view.disciplesOut).toEqual([
      expect.objectContaining({ kind: 'graduate', name: '顾清玄' }),
    ]);
    expect(view.stones).toBe(300);
  });

  it('留山与遣出历练使用完整进度、亲密和风险口径', () => {
    const trained = { ...student, days: 100, stage: 'cheng' };
    const stayed = run(fresh({ disciples: [trained] }), 'do_dpstay', ['dp_1']);
    expect((toLegacyView(stayed.state).disciples as Record<string, unknown>[])[0]?.stay).toBe(true);
    expect(discipleSendRisk({ arrears: 1, school: { rule: 'yan' } }, { bond: -10 })).toBeCloseTo(
      0.33,
    );
    const sent = run(fresh({ disciples: [trained] }), 'do_dpsend', ['dp_1']);
    const view = toLegacyView(sent.state);
    expect([0, 1]).toContain((view.disciples as unknown[]).length);
    expect(resultStateXun(sent.state)).toBe(1);
  });

  it('立道统扣款、讲道推进弟子并增加声望', () => {
    const founded = run(fresh({ stones: 1000, disciples: [student] }), 'do_schfound', [
      'kuan',
      '青庐',
    ]);
    expect(toLegacyView(founded.state).school).toMatchObject({
      name: '青庐',
      rule: 'kuan',
      rep: 0,
    });
    expect(toLegacyView(founded.state).stones).toBe(200);
    const lecture = run(founded.state, 'do_schlecture');
    const view = toLegacyView(lecture.state);
    expect((view.school as Record<string, unknown>).rep).toBe(2);
    expect((view.disciples as Record<string, unknown>[])[0]?.days).toBe(10);
  });

  it('门规与留山供奉进入月度维护成本', () => {
    const view = {
      school: { name: '青庐', rule: 'zhong', rep: 20 },
      disciples: [{ ...student, stay: true }],
    };
    expect(schoolUpkeep(view)).toBe(18);
    expect(relationMaintenanceCosts(view)).toEqual([
      { name: '山门维护 · 青庐', stones: 18 },
      { name: '弟子供奉 · 顾清玄', stones: 10 },
    ]);
  });
});

function resultStateXun(state: GameState): number {
  return state.meta.xun;
}
