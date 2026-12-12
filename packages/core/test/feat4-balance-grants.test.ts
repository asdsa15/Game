import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  apply,
  cmdCreate,
  cmdRedeemGrant,
  cmdStart,
  cmdWorldAction,
  createGame,
  eventsOfType,
  gameView,
  type GameState,
} from '../src/index.ts';

const NOW = 1_700_000_000_000;
const opts = { content: CONTENT, now: () => NOW };

function startedState(seed = 'feat4-test', contentDraw = true): GameState {
  let state = createGame({ seed, contentVersion: '0.3.0', now: NOW });
  state = apply(
    state,
    cmdCreate,
    { mode: 'random', choiceIndex: 0 },
    { ...opts, contentDraw },
  ).state;
  state = apply(state, cmdStart, undefined, { ...opts, contentDraw }).state;
  return state;
}

describe('Feat-4 数值平衡与授权创角机制', () => {
  it('符箓回售价走 COMBAT_BALANCE 封顶（压住炼符刷灵石），黄金对照 contentDraw:false 保持原价', () => {
    const live = startedState('tal-cap-live', true);
    const liveView = gameView(live);
    (liveView.talismans as Record<string, number>).fuHuo = 2;
    (liveView.talismans as Record<string, number>).juxian = 1;
    const beforeStones = Number(liveView.stones);

    const afterHuo = apply(
      live,
      cmdWorldAction,
      { name: 'do_selltal', args: ['fuHuo'] },
      opts,
    ).state;
    expect(Number(gameView(afterHuo).stones) - beforeStones).toBe(18);

    const afterJuxian = apply(
      afterHuo,
      cmdWorldAction,
      { name: 'do_selltal', args: ['juxian'] },
      opts,
    ).state;
    expect(
      Number(gameView(afterJuxian).stones) - Number(gameView(afterHuo).stones),
    ).toBeLessThanOrEqual(620);

    const golden = startedState('tal-cap-golden', false);
    (gameView(golden).talismans as Record<string, number>).fuHuo = 1;
    const goldenBefore = Number(gameView(golden).stones);
    const goldenAfter = apply(
      golden,
      cmdWorldAction,
      { name: 'do_selltal', args: ['fuHuo'] },
      { ...opts, contentDraw: false },
    ).state;
    // contentDraw:false 不应用新压价上限，保持旧版回收价 44
    expect(Number(gameView(goldenAfter).stones) - goldenBefore).toBe(44);
  });

  it('宗门兑逆命符（do_sectniming）与拍卖拍品 lot_niming 可稳定产出逆命符', () => {
    const base = startedState('niming-sources', true);
    const sectView = gameView(base);
    sectView.sect = { id: 'qingyun', rank: 1, contrib: 200 };
    sectView.stones = 5000;

    const afterExchange = apply(
      base,
      cmdWorldAction,
      { name: 'do_sectniming', args: [] },
      opts,
    ).state;
    expect((gameView(afterExchange).bagMat as Record<string, number>).nimingFu).toBe(1);
    expect((gameView(afterExchange).sect as { contrib: number }).contrib).toBe(20);

    // 拍卖行 lot_niming 竞拍得手后同样落入 bagMat.nimingFu
    const aucView = gameView(afterExchange);
    aucView.aucLot = 'lot_niming';
    aucView.aucYear = 0;
    const aucYearState = {
      ...afterExchange,
      meta: { ...afterExchange.meta, year: 3, month: 6 },
    };
    const won = apply(
      aucYearState,
      cmdWorldAction,
      { name: 'do_aucbid', args: [2000] },
      opts,
    ).state;
    expect((gameView(won).bagMat as Record<string, number>).nimingFu).toBe(2);
  });

  it('逆命符转世（rebor）至多保留 2 枚至下局创角并解锁 +2 次重掷', () => {
    const s = startedState('niming-reroll', true);
    const view = gameView(s);
    (view.bagMat as Record<string, number>).nimingFu = 3;
    view.pages = 0;

    const reborn = apply(s, cmdWorldAction, { name: 'do_rebor', args: [] }, opts).state;
    expect(reborn.meta.phase).toBe('create');
    expect(gameView(reborn).legacyMemory).toMatchObject({ nimingCharms: 2 });

    let cur = reborn;
    for (let i = 0; i < 5; i += 1) {
      cur = apply(cur, cmdCreate, { mode: 'random', preview: true, reroll: true }, opts).state;
    }
    expect(cur.domains.meta).toMatchObject({ createRerolls: 5 });
    expect(gameView(cur).legacyMemory).toMatchObject({ nimingCharms: 0 });
    expect(() =>
      apply(cur, cmdCreate, { mode: 'random', preview: true, reroll: true }, opts),
    ).toThrow(/上限/);
  });

  it('redeem-grant 与 create 对接：codec / admin / codec-unverified 与校验拦截', () => {
    const xuanDao = (CONTENT.GONGFA as { id: string; role?: string; tier?: string }[]).find(
      (g) => g.role === 'dao' && g.tier === 'xuan',
    );
    expect(xuanDao).toBeDefined();
    const s0 = createGame({ seed: 'grant-codec', contentVersion: '0.3.0', now: NOW });
    const redeemed = apply(
      s0,
      cmdRedeemGrant,
      {
        nonce: 'nonce-abc123',
        origin: 'codec',
        grants: { root: 'heaven', body: 'sword', gongfa: xuanDao!.id },
        exp: NOW + 60_000,
        verified: true,
        tokenHash: 'hash01',
      },
      opts,
    );
    expect(eventsOfType(redeemed.events, 'notice')[0]?.text).toContain('授权已核销');

    // 幂等重复 nonce 不重复覆写
    const dup = apply(
      redeemed.state,
      cmdRedeemGrant,
      {
        nonce: 'nonce-abc123',
        origin: 'codec',
        grants: { root: 'pseudo' },
        verified: true,
      },
      opts,
    );
    expect(eventsOfType(dup.events, 'notice')[0]?.text).toContain('已在当前局核销');

    const created = apply(
      redeemed.state,
      cmdCreate,
      { name: '令狐冲', mode: 'random', choiceIndex: 0 },
      opts,
    ).state;
    expect(created.domains.cultivate).toMatchObject({
      root: 'heaven',
      body: 'sword',
      daogong: xuanDao!.id,
    });
    expect(created.domains.meta).toMatchObject({
      grants: null,
      creationOrigin: 'codec',
    });
    expect(Array.isArray(gameView(created).chronicle)).toBe(true);
    expect((gameView(created).chronicle as { kind?: string }[])[0]?.kind).toBe('grant');

    // 兑换码禁止混沌体 / 天阶功法，仅 admin 可用
    expect(() =>
      apply(
        createGame({ seed: 'grant-forbid', contentVersion: '0.3.0', now: NOW }),
        cmdRedeemGrant,
        {
          nonce: 'nonce-badbody',
          origin: 'codec',
          grants: { body: 'chaos' },
          verified: true,
        },
        opts,
      ),
    ).toThrow(/混沌体/);

    const tianDao = (CONTENT.GONGFA as { id: string; role?: string; tier?: string }[]).find(
      (g) => g.role === 'dao' && g.tier === 'tian',
    );
    expect(tianDao).toBeDefined();
    const adminState = apply(
      createGame({ seed: 'grant-admin', contentVersion: '0.3.0', now: NOW }),
      cmdRedeemGrant,
      {
        nonce: 'nonce-admin1',
        origin: 'admin',
        grants: { body: 'chaos', gongfa: tianDao!.id },
        verified: true,
      },
      opts,
    ).state;
    const adminCreated = apply(
      adminState,
      cmdCreate,
      { mode: 'random', choiceIndex: 0 },
      opts,
    ).state;
    expect(adminCreated.domains.cultivate).toMatchObject({
      body: 'chaos',
      daogong: tianDao!.id,
    });
    expect(adminCreated.domains.meta).toMatchObject({ creationOrigin: 'admin' });

    // 未验签 -> codec-unverified
    const unverifiedState = apply(
      createGame({ seed: 'grant-unverified', contentVersion: '0.3.0', now: NOW }),
      cmdRedeemGrant,
      {
        nonce: 'nonce-unv1',
        origin: 'codec',
        grants: { root: 'true' },
        verified: false,
      },
      opts,
    ).state;
    const unverifiedCreated = apply(
      unverifiedState,
      cmdCreate,
      { mode: 'random', choiceIndex: 0 },
      opts,
    ).state;
    expect(unverifiedCreated.domains.meta).toMatchObject({ creationOrigin: 'codec-unverified' });

    // 过期校验
    expect(() =>
      apply(
        createGame({ seed: 'grant-exp', contentVersion: '0.3.0', now: NOW }),
        cmdRedeemGrant,
        {
          nonce: 'nonce-exp1',
          origin: 'codec',
          grants: { root: 'heaven' },
          exp: NOW - 1000,
          verified: true,
        },
        opts,
      ),
    ).toThrow(/过期/);
  });
});
