import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  migrateState,
  npcLifeStateOf,
  npcLifeViewOf,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'npc-life' },
  );
}

const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state) as Record<string, unknown>;

function findState(id: string, state: string, from = 18, to = 240): number {
  for (let turn = from; turn <= to; turn += 1) {
    if (npcLifeStateOf(id, turn) === state) return turn;
  }
  throw new Error(`没有找到 ${id} 的 ${state} 周期`);
}

describe('Feat-5 · NPC 自主生命线', () => {
  it('状态由 id 与半年周期确定性推演，四态均在合法集合内', () => {
    const seen = new Set<string>();
    for (let turn = 0; turn <= 60; turn += 1) {
      const state = npcLifeStateOf('luzhiwei', turn);
      expect(['secluded', 'traveling', 'settled', 'fallen']).toContain(state);
      seen.add(state);
    }
    expect(seen.size).toBeGreaterThan(1);
    // 同一个 id 与周期，任何端读到的都一样
    expect(npcLifeStateOf('luzhiwei', 37)).toBe(npcLifeStateOf('luzhiwei', 37));
  });

  it('状态文案可追溯到 NPC 姓名与身份，已坐化者永久坐化', () => {
    const life = npcLifeViewOf(CONTENT, 'luzhiwei', 40, { name: '陆知微' });
    expect(life.role.length).toBeGreaterThan(0);
    expect(life.note).toContain('陆知微');
    expect(life.note).not.toContain('{name}');

    const dead = npcLifeViewOf(CONTENT, 'luzhiwei', 0, {
      name: '陆知微',
      alive: false,
    });
    expect(dead.state).toBe('fallen');
    expect(dead.alive).toBe(false);
  });

  it('探听近况才落盘；坐化者标记 alive=false 并留下纪事', () => {
    const turn = findState('luzhiwei', 'fallen');
    const state = fresh({
      turn,
      npcs: { luzhiwei: { met: true, fav: 12, name: '陆知微' } },
    });
    const result = apply(state, cmdWorldAction, { name: 'do_npclife', args: ['sync'] }, options);
    const npc = (view(result.state).npcs as Record<string, Record<string, unknown>>).luzhiwei!;
    expect(npc.alive).toBe(false);
    expect((npc.life as Record<string, unknown>).state).toBe('fallen');
    const logs = (view(result.state).log as Record<string, unknown>[]) ?? [];
    expect(logs.some((row) => String(row.txt ?? '').includes('探听故人近况'))).toBe(true);
  });
});
