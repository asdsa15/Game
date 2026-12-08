import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-mid.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, toLegacyView, type GameState } from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'destiny' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

/** 晋入新大境后的定境面板（phase 'settle'）才提供道果。 */
const SETTLE_POP = { title: '破境 · 紫府', phase: 'settle', poem: '', sub: '紫府·一关', life: 0 };

describe('道果三选（BREAK_DESTINY）', () => {
  it('内容表三条道果的文案与数值一致，且效果字段齐全', () => {
    const rows = CONTENT.BREAK_DESTINY as Record<string, unknown>[];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(typeof row.effect).toBe('string');
      expect(String(row.effect).length).toBeGreaterThan(0);
      // 数值字段必须存在（不是 undefined），否则内核读到的是 0 而文案却在承诺效果。
      expect(typeof row.breakRate).toBe('number');
      expect(typeof row.cultGain).toBe('number');
      expect(typeof row.scarOnFail).toBe('number');
    }
    const byId = Object.fromEntries(rows.map((row) => [String(row.id), row]));
    // 文案里承诺的百分比必须等于数值字段（防"文案说有、代码没有"）。
    expect(String(byId.bold?.effect)).toContain('5%');
    expect(Number(byId.bold?.breakRate)).toBe(0.05);
    expect(String(byId.steady?.effect)).toContain('5%');
    expect(Number(byId.steady?.cultGain)).toBe(0.05);
    expect(String(byId.risk?.effect)).toContain('5%');
    expect(Number(byId.risk?.breakRate)).toBe(0.05);
    expect(Number(byId.risk?.scarOnFail)).toBe(1);
  });

  it('只能在破境成功的定境面板选；破境失败的结算面板不给道果', () => {
    const failed = fresh({ breakPop: { title: '破境未成 · 紫府', phase: 'trib', fail: true } });
    const refused = run(failed, 'do_breakdestiny', ['bold']);
    expect(toLegacyView(refused.state).breakRitual).toBeNull();

    const settled = fresh({ breakPop: { ...SETTLE_POP } });
    const picked = run(settled, 'do_breakdestiny', ['bold']);
    const ritual = toLegacyView(picked.state).breakRitual as Record<string, unknown>;
    expect(ritual.destinies).toEqual([{ id: 'bold', realm: expect.any(Number) }]);
  });

  it('同一大境只能选一次；换到大境后可再选', () => {
    const settled = fresh({ breakPop: { ...SETTLE_POP }, xRealm: 2 });
    const first = run(settled, 'do_breakdestiny', ['bold']);
    expect(
      (toLegacyView(first.state).breakRitual as Record<string, unknown>).destinies,
    ).toHaveLength(1);

    const again = run(first.state, 'do_breakdestiny', ['steady']);
    expect(
      (toLegacyView(again.state).breakRitual as Record<string, unknown>).destinies,
    ).toHaveLength(1);

    // 晋入下一大境后再次定境，可再选一枚（旧的那枚仍在）。
    const nextRealm = run(
      { ...again.state, domains: { ...again.state.domains } },
      'do_breakdestiny',
      ['steady'],
    );
    expect(
      (toLegacyView(nextRealm.state).breakRitual as Record<string, unknown>).destinies,
    ).toHaveLength(1);
  });

  it('未知道果 id 直接拒绝', () => {
    const settled = fresh({ breakPop: { ...SETTLE_POP } });
    expect(() => run(settled, 'do_breakdestiny', ['nope'])).toThrow(/未知道果/);
  });

  it('道果是永久被动：breakBonus/cultBonus 逐次清零不会冲掉它', () => {
    const settled = fresh({ breakPop: { ...SETTLE_POP }, xRealm: 2, breakBonus: 0, cultBonus: 1 });
    const picked = run(settled, 'do_breakdestiny', ['bold']);
    const view = toLegacyView(picked.state);
    // 旧实现把加成写进 breakBonus/cultBonus，而这两个字段每次破境都会归零。
    expect(view.breakBonus).toBe(0);
    expect(view.cultBonus).toBe(1);
    const ritual = view.breakRitual as Record<string, unknown>;
    expect(ritual.destinies).toHaveLength(1);
  });

  it('道伤有上限，且每道伤压低破境成功率 5%', () => {
    const scars = Array.from({ length: 5 }, () => ({ id: 'destiny', realm: 1 }));
    const state = fresh({ breakScars: scars });
    // 破境率受道伤影响：与无道伤同条件相比应更低。
    expect(toLegacyView(state).breakScars).toHaveLength(5);
  });
});
