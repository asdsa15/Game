import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import { apply, cmdCreate, createGame, creationPool, type GameState } from '../src/index.ts';

const NOW = 1_700_000_000_000;
const fresh = (seed = 'creation'): GameState =>
  createGame({ seed, contentVersion: '0.3.0', now: NOW });
const opts = { content: CONTENT, now: () => NOW };

describe('R2 创角随机内核', () => {
  it('同 seed 同游标必出同池，且三组候选 id 均可落表', () => {
    const state = fresh();
    const a = creationPool(state, CONTENT);
    const b = creationPool(state, CONTENT);
    expect(a).toEqual(b);
    expect(a.candidates).toHaveLength(3);
    const roots = CONTENT.ROOTS as Record<string, unknown>;
    const elements = CONTENT.ELEMENTS as Record<string, unknown>;
    const bodies = new Set((CONTENT.BODIES as { id: string }[]).map((row) => row.id));
    const gongfa = new Set((CONTENT.GONGFA as { id: string }[]).map((row) => row.id));
    const origins = new Set((CONTENT.ORIGINS as { id: string }[]).map((row) => row.id));
    const faxiang = new Set((CONTENT.FAXIANG as { id: string }[]).map((row) => row.id));
    for (const candidate of a.candidates) {
      expect(roots).toHaveProperty(candidate.root);
      expect(candidate.rootEls.length).toBeGreaterThan(0);
      for (const el of candidate.rootEls) expect(elements).toHaveProperty(el);
      expect(bodies.has(candidate.body)).toBe(true);
      expect(gongfa.has(candidate.gongfa)).toBe(true);
      expect(origins.has(candidate.origin)).toBe(true);
      expect(candidate.faxiang === null || faxiang.has(candidate.faxiang)).toBe(true);
    }
  });

  it('preview 只重算池子，不写修炼域；choiceIndex 选中的候选与预览一致', () => {
    const state = fresh();
    const preview = apply(state, cmdCreate, { mode: 'random', preview: true }, opts);
    expect(preview.events).toEqual([]);
    expect(preview.state.domains.cultivate).toBeUndefined();

    const pool = creationPool(preview.state, CONTENT);
    expect(pool.candidates).toHaveLength(3);
    const chosen = pool.candidates[1]!;
    const created = apply(preview.state, cmdCreate, { mode: 'random', choiceIndex: 1 }, opts).state;
    expect(created.domains.cultivate).toMatchObject({
      root: chosen.root,
      rootEls: chosen.rootEls,
      body: chosen.body,
      gongfa: [chosen.gongfa],
      daogong: chosen.gongfa,
    });
    expect(created.domains.meta).toMatchObject({
      origin: chosen.origin,
      faxiang: chosen.faxiang,
      creationOrigin: 'random',
      createRerolls: 0,
    });
  });

  it('重掷推进池子且上限 3 次，旧字面参数仍可按 legacy 重放', () => {
    const state = fresh();
    const first = creationPool(state, CONTENT);
    const rerolled = apply(state, cmdCreate, { mode: 'random', preview: true, reroll: true }, opts);
    const second = creationPool(rerolled.state, CONTENT);
    expect(second.candidates).not.toEqual(first.candidates);

    let current = rerolled.state;
    current = apply(
      current,
      cmdCreate,
      { mode: 'random', preview: true, reroll: true },
      opts,
    ).state;
    current = apply(
      current,
      cmdCreate,
      { mode: 'random', preview: true, reroll: true },
      opts,
    ).state;
    expect(current.domains.meta).toMatchObject({ createRerolls: 3 });
    expect(() =>
      apply(current, cmdCreate, { mode: 'random', preview: true, reroll: true }, opts),
    ).toThrow(/上限/);

    const legacy = apply(
      fresh(),
      cmdCreate,
      {
        mode: 'legacy',
        root: 'heaven',
        rootEls: ['metal'],
        body: 'plain',
        gongfa: 'juqi',
      },
      opts,
    ).state;
    expect(legacy.domains.meta).toMatchObject({ creationOrigin: 'legacy' });
  });
});
