import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content/src/index.ts';
import { makeRng } from '../src/engine/rng.ts';
import { rollCreationPool } from '../src/rules/creation.ts';

const content = CONTENT as unknown as Record<string, unknown>;
const EXTRA_IDS = ['frail', 'leaden', 'yinxiang'];

function seenIds(extra: boolean): Set<string> {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 300; seed += 1) {
    const pool = rollCreationPool(makeRng(seed), content, extra);
    for (const candidate of pool.candidates) {
      seen.add(candidate.body);
      seen.add(candidate.gongfa);
    }
  }
  return seen;
}

describe('R1 新表旁路（CREATION_EXTRA）', () => {
  it('表结构：2 条负面体质 + 1 行引香诀', () => {
    const rows = (content.CREATION_EXTRA as Record<string, unknown>[]) ?? [];
    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => row.kind === 'body')).toHaveLength(2);
    const gongfa = rows.find((row) => row.kind === 'gongfa');
    expect(gongfa?.id).toBe('yinxiang');
    expect(gongfa?.tier).toBe('xuan');
    expect(gongfa?.role).toBe('dao');
    for (const row of rows.filter((item) => item.kind === 'body'))
      expect(Number(row.w)).toBeGreaterThan(0);
  });

  it('extra=true：三条增量真的会进创角池', () => {
    const seen = seenIds(true);
    for (const id of EXTRA_IDS) expect(seen.has(id), `${id} 未被抽到`).toBe(true);
  });

  it('extra=false：黄金口径保持旧池，一条增量都不出现', () => {
    const seen = seenIds(false);
    for (const id of EXTRA_IDS) expect(seen.has(id), `${id} 不应出现`).toBe(false);
    expect(seen.has('plain')).toBe(true);
  });
});
