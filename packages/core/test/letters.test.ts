import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  readLetterBox,
  toLegacyView,
  LETTER_QUEUE_LIMIT,
  type GameState,
  type WorldLetter,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      year: 388,
      month: 1,
      turn: 0,
      xun: 0,
      timed: null,
      timedDone: {},
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'letters' },
  );
}

function advance(state: GameState, xun: number): GameState {
  let next = state;
  let left = xun;
  while (left > 0) {
    const step = Math.min(12, left);
    next = apply(next, cmdAdvanceXun, { n: step }, { content: CONTENT, now: () => 0 }).state;
    left -= step;
  }
  return next;
}

function run(state: GameState, name: string, args: unknown[]): GameState {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 }).state;
}

const base = {
  stones: 100,
  bagMat: { buqiCao: 4 },
  npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
};

describe('F3 书信往来：真实事件触发、在途与回信动作', () => {
  it('供药成交后药师来信，先在后一月入信箱；读信零成本', () => {
    let state = advance(fresh(base), 12); // 1月 → 5月，青岳药缺口补足
    let box = readLetterBox(state.domains.event as Record<string, unknown>);
    const sent = box.letters.find((letter) => letter.from === 'yaochenzi');
    expect(sent).toBeDefined();
    expect(sent).toMatchObject({ kind: 'thanks', status: 'transit' });
    expect(sent?.text).toContain('药已入炉');

    const stateBefore = JSON.stringify(state);
    state = advance(state, 3); // 到 6 月，信到期
    box = readLetterBox(state.domains.event as Record<string, unknown>);
    const arrived = box.letters.find((letter) => letter.from === 'yaochenzi');
    expect(arrived?.status).toBe('unread');

    const read = run(state, 'do_letter_read', [arrived!.id]);
    const rngBefore = state.meta.rngState;
    expect(read.meta.rngState).toBe(rngBefore);
    expect(read.meta.turn).toBe(state.meta.turn);
    expect(readLetterBox(read.domains.event as Record<string, unknown>).letters[0]?.status).toBe(
      'read',
    );
    expect(stateBefore).not.toBe(JSON.stringify(read));
  });

  it('回信是真实动作：寄药消耗材料并加好感，且不可重复回信', () => {
    let state = advance(fresh(base), 18); // 到 6 月，信已入信箱
    const letter = readLetterBox(state.domains.event as Record<string, unknown>).letters.find(
      (item) => item.from === 'yaochenzi',
    )!;
    const favBefore = Number(
      ((toLegacyView(state).npcs as Record<string, { fav: number }>).yaochenzi as { fav: number })
        .fav,
    );
    state = run(state, 'do_letter_reply', [letter.id, 'medicine']);
    const view = toLegacyView(state);
    const replied = readLetterBox(state.domains.event as Record<string, unknown>).letters.find(
      (item) => item.id === letter.id,
    )!;
    expect(replied).toMatchObject({ status: 'replied', reply: 'medicine' });
    expect((view.bagMat as Record<string, number>).buqiCao).toBe(3);
    const favAfter = Number(
      ((view.npcs as Record<string, { fav: number }>).yaochenzi as { fav: number }).fav,
    );
    expect(favAfter).toBeGreaterThan(favBefore);

    const again = run(state, 'do_letter_reply', [letter.id, 'medicine']);
    expect(
      readLetterBox(again.domains.event as Record<string, unknown>).letters.find(
        (item) => item.id === letter.id,
      )?.reply,
    ).toBe('medicine');
    expect((toLegacyView(again).bagMat as Record<string, number>).buqiCao).toBe(3);
  });

  it('故人坐化后在途信成遗信，后续邀约终止', () => {
    const state = fresh({
      ...base,
      domains: { event: {} },
    });
    state.domains.npc = {
      ...(state.domains.npc ?? {}),
      npcs: { yaochenzi: { met: true, alive: false, fav: 40, name: '药尘子' } },
    };
    const box = {
      version: 1,
      letters: [
        {
          id: 'letter:manual',
          from: 'yaochenzi',
          fromName: '药尘子',
          kind: 'invite',
          text: '改日再约。',
          sentTurn: 0,
          arriveTurn: 1,
          status: 'transit',
        } satisfies WorldLetter,
      ],
    };
    state.domains.event = { ...(state.domains.event ?? {}), letters: box };
    const next = advance(state, 3);
    const after = readLetterBox(next.domains.event as Record<string, unknown>);
    expect(after.letters.find((letter) => letter.id === 'letter:manual')?.status).toBe('expired');
    expect(run(next, 'do_letter_reply', ['letter:manual', 'meet']).meta.turn).toBe(next.meta.turn);
  });

  it('信箱有界：超窗已回复信件折叠进因果簿，队列不超过 20', () => {
    const state = fresh(base);
    const letters: WorldLetter[] = Array.from({ length: 26 }, (_, index) => ({
      id: `letter:old:${index}`,
      from: 'yaochenzi',
      fromName: '药尘子',
      kind: 'thanks',
      text: `旧信 ${index}`,
      sentTurn: 0,
      arriveTurn: 0,
      status: 'replied',
      reply: 'decline',
    }));
    state.domains.event = { ...(state.domains.event ?? {}), letters: { version: 1, letters } };
    const next = advance(state, 3);
    const box = readLetterBox(next.domains.event as Record<string, unknown>);
    expect(box.letters.length).toBeLessThanOrEqual(LETTER_QUEUE_LIMIT);
  });

  it('黄金对照（contentDraw:false）不写信箱', () => {
    const state = fresh(base);
    const next = apply(
      state,
      cmdAdvanceXun,
      { n: 12 },
      {
        content: CONTENT,
        now: () => 0,
        contentDraw: false,
      },
    ).state;
    expect(readLetterBox(next.domains.event as Record<string, unknown>).letters).toEqual([]);
  });
});
