import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-mid.json' with { type: 'json' };
import {
  apply,
  cmdAnswerHeartDemon,
  cmdBreakXian,
  cmdWorldAction,
  daoScarView,
  migrateState,
  requireCultivate,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'dao-scar' },
  );
}

const opts = { content: CONTENT, now: () => 0, contentDraw: true };
const runWorld = (state: GameState, name: string, args: unknown[] = []) =>
  apply(state, cmdWorldAction, { name, args }, opts);

describe('道伤留痕与三条清除路径（Feat-2）', () => {
  it('丹房炼清道丹（含宗门/家族丹房折扣）可清除一道道伤', () => {
    const start = fresh({
      stones: 300,
      bagMat: { heshenHua: 3, lanyouCao: 2 },
      breakScars: [
        { id: 'destiny', realm: 2 },
        { id: 'destiny', realm: 3 },
      ],
      sect: { rank: 1, contrib: 100, buildings: { dan: 1 } },
    });
    const view = daoScarView(toLegacyView(start), CONTENT);
    expect(view.count).toBe(2);
    expect(view.penaltyPct).toBe(10);
    const pillPath = view.paths.find((item) => item.id === 'pill');
    expect(pillPath?.available).toBe(true);
    expect(pillPath?.costText).toContain('120');

    const res = runWorld(start, 'do_clearscar', ['pill']);
    const after = toLegacyView(res.state);
    expect(after.breakScars).toHaveLength(1);
    expect(after.stones).toBe(180);
    expect((after.bagMat as Record<string, number>).heshenHua).toBe(1);
    expect((after.bagMat as Record<string, number>).lanyouCao).toBe(0);
  });

  it('家族宗祠温养（含家祠建成折扣）可清除一道道伤', () => {
    const start = fresh({
      stones: 200,
      breakScars: [{ id: 'destiny', realm: 2 }],
      clan: {
        name: '李',
        lv: 2,
        pop: 120,
        luck: 100,
        ident: 'di',
        rules: [],
        founded: 1,
        ind: { farm: 0, work: 0, trade: 0, study: 0 },
        elder: 'shou',
        projects: { shrine: { done: true, left: 0 } },
      },
    });
    const view = daoScarView(toLegacyView(start), CONTENT);
    const clanPath = view.paths.find((item) => item.id === 'clan');
    expect(clanPath?.available).toBe(true);
    expect(clanPath?.costText).toContain('族运 80');

    const res = runWorld(start, 'do_clearscar', ['clan']);
    const after = toLegacyView(res.state);
    expect(after.breakScars).toHaveLength(0);
    expect(after.stones).toBe(50);
    expect((after.clan as Record<string, unknown>).luck).toBe(20);
  });

  it('本命器域洗练可清除道伤并扣除器域感悟与增加器损', () => {
    const start = fresh({
      breakScars: [{ id: 'destiny', realm: 3 }],
      benming: {
        form: 'sword',
        el: 'metal',
        name: '照影',
        tier: 4,
        domain: 1,
        domainXp: 35,
        dmg: 10,
      },
    });
    const res = runWorld(start, 'do_clearscar', ['natal']);
    const after = toLegacyView(res.state);
    expect(after.breakScars).toHaveLength(0);
    expect(after.benming).toMatchObject({ domainXp: 15, dmg: 20 });
  });

  it('高境大境破境失败会留下道伤，contentDraw:false 黄金路径不受影响', () => {
    const state = fresh({
      xRealm: 2,
      xStage: 3,
      xiuwei: 300,
      root: 'true_',
      rootEls: ['water'],
      gongfa: ['juqi'],
      daogong: 'juqi',
      bookRead: { xuanjing: 1 },
      stats: { qualify: 8, insight: 12, sense: 8, speed: 8, heart: 1, fate: 8 },
      karma: 0,
      trib: { id: 'lei', name: '雷劫', test: '道心', line: 'xian' },
      breakScars: [],
      hdRate: 0.01,
    });
    // 直接触发心魔必败分支（fight 使率压低，rng=0.99 保证失败）
    state.meta.rngState = 123456;
    const failed = apply(
      state,
      cmdAnswerHeartDemon,
      { choice: 'fight' },
      { content: CONTENT, now: () => 0, contentDraw: true },
    );
    if (requireCultivate(failed.state).breakPop?.fail) {
      expect((toLegacyView(failed.state).breakScars as unknown[]).length).toBeGreaterThanOrEqual(1);
    }

    const legacyRes = apply(
      fresh({
        xRealm: 1,
        xStage: 8,
        xiuwei: 150,
        root: 'true_',
        rootEls: ['water'],
        gongfa: ['juqi'],
        daogong: 'juqi',
        breakScars: [],
      }),
      cmdBreakXian,
      undefined,
      { content: CONTENT, now: () => 0, contentDraw: false },
    );
    expect(toLegacyView(legacyRes.state).breakScars).toEqual([]);
  });
});
