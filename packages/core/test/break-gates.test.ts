import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-mid.json' with { type: 'json' };
import {
  apply,
  cmdBreakXian,
  cmdWorldAction,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function ready(): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      xRealm: 1,
      xStage: 8,
      xiuwei: 999,
      root: 'true_',
      rootEls: ['water'],
      gongfa: ['juqi'],
      daogong: 'juqi',
      body: 'plain',
      trib: null,
      breakRitual: null,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'gates' },
  );
}
const opts = { content: CONTENT, now: () => 0, contentDraw: true };
const run = (state: GameState, name: string, args: unknown[] = []) =>
  apply(state, cmdWorldAction, { name, args }, opts);

describe('三关：立基 → 渡劫 → 定境', () => {
  it('大境破境先发立基 prompt，确认后才引劫', () => {
    const first = apply(ready(), cmdBreakXian, undefined, opts);
    const prompt = first.events.find((event) => event.type === 'prompt');
    expect(prompt).toMatchObject({ promptId: 'break-phase:foundation' });
    const payload =
      prompt?.type === 'prompt' ? (prompt.payload as Record<string, unknown>) : undefined;
    expect(Array.isArray(payload?.rows)).toBe(true);
    expect(toLegacyView(first.state).trib).toBeNull();

    const second = run(first.state, 'do_breakphase');
    const trib = second.events.find((event) => event.type === 'prompt');
    expect(trib).toMatchObject({ promptId: 'tribulation' });
    expect(toLegacyView(second.state).trib).not.toBeNull();
    expect((toLegacyView(second.state).breakRitual as Record<string, unknown>).phase).toBe(
      'tribulation',
    );
  });

  it('旧黄金路径 contentDraw:false 仍是一键定劫', () => {
    const first = apply(ready(), cmdBreakXian, undefined, {
      content: CONTENT,
      now: () => 0,
      contentDraw: false,
    });
    const prompt = first.events.find((event) => event.type === 'prompt');
    expect(prompt).toMatchObject({ promptId: 'tribulation' });
  });
});
