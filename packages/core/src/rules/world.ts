import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { gameView } from '../state/view.ts';
import { advanceCultivationTime, clamp, monthXiuwei, num, table } from './cultivate.ts';
import { settleTimedMonth } from './timed.ts';
import { settleRelationsMonth } from './relations.ts';
import { settleCompanionsMonth } from './companions.ts';
import { alignedFavorDelta, alignmentAxis } from './alignment.ts';
import { recordCodexSeen } from './codex.ts';
import { acquireSpirit } from './spirits.ts';

export function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
export function n(value: unknown, fallback = 0): number {
  return num(value, fallback);
}
export function v(ctx: CmdCtx): Record<string, unknown> {
  return gameView(ctx.s);
}
export function vn(ctx: CmdCtx, key: string, fallback = 0): number {
  return n(v(ctx)[key], fallback);
}
export function set(ctx: CmdCtx, key: string, value: unknown): void {
  v(ctx)[key] = value;
}
export function log(
  ctx: CmdCtx,
  text: string,
  cls: '' | 'good' | 'danger' = '',
  cat: 'cult' | 'combat' | 'trade' | 'craft' | 'npc' | 'enc' | 'story' | 'misc' = 'misc',
): void {
  ctx.emit({ type: 'log', text, cls, cat });
}
export function notice(ctx: CmdCtx, text: string): void {
  ctx.emit({ type: 'notice', text, cls: 'danger' });
}
export function pick<T>(rows: T[], rng: () => number): T {
  return rows[Math.floor(rng() * rows.length)] ?? (rows[0] as T);
}
export function ledger(ctx: CmdCtx, kind: 'in' | 'out', label: string, amount: number): void {
  const book = rec(v(ctx).ledger);
  const key = kind === 'in' ? 'income' : 'expense';
  const rows = arr(book[key]);
  rows.push({ label, amount });
  book[key] = rows;
  set(ctx, 'ledger', book);
}
export function spend(ctx: CmdCtx, amount: number, label: string): boolean {
  if (vn(ctx, 'stones') < amount) return false;
  set(ctx, 'stones', vn(ctx, 'stones') - amount);
  ledger(ctx, 'out', label, amount);
  return true;
}
export function addMat(ctx: CmdCtx, id: string, count: number): void {
  const bag = rec(v(ctx).bagMat);
  const was = n(bag[id]);
  bag[id] = was + count;
  set(ctx, 'bagMat', bag);
  recordCodexSeen(ctx, id, count);
  const item = table<Record<string, unknown>[]>(ctx, 'MATERIAL_EXT').find((row) => row.id === id);
  const queue = arr(v(ctx).gainQueue);
  queue.push({
    fresh: was === 0,
    name: String(item?.name ?? id),
    note: String(item?.eff ?? '新材料'),
    num: count,
  });
  set(ctx, 'gainQueue', queue);
}
export function addBag(ctx: CmdCtx, id: string, count: number): void {
  const bag = rec(v(ctx).bag);
  bag[id] = n(bag[id]) + count;
  set(ctx, 'bag', bag);
  recordCodexSeen(ctx, id, count);
}
export function addTalisman(ctx: CmdCtx, id: string, count: number): void {
  const bag = rec(v(ctx).talismans);
  bag[id] = n(bag[id]) + count;
  set(ctx, 'talismans', bag);
  recordCodexSeen(ctx, id, count);
}
export function bump(ctx: CmdCtx, key: string, count = 1): void {
  const tally = rec(v(ctx).tally);
  tally[key] = n(tally[key]) + count;
  set(ctx, 'tally', tally);
}
export function advance(ctx: CmdCtx, count = 1): void {
  advanceCultivationTime(ctx, count);
}
export function stat(ctx: CmdCtx, key: string, fallback = 8): number {
  return n(rec(v(ctx).stats)[key], fallback);
}
export function hasShen(ctx: CmdCtx): boolean {
  return requireCultivate(ctx.s).cultivation !== 'xian';
}
export function hasXian(ctx: CmdCtx): boolean {
  return requireCultivate(ctx.s).cultivation !== 'shen';
}

export function applyEffect(ctx: CmdCtx, eff: Record<string, unknown>): string[] {
  const out: string[] = [];
  const add = (label: string, value: number): void => {
    if (value) out.push(`${label} ${value > 0 ? '+' : ' '}${value}`);
  };
  if (n(eff.xiuweiMul) && hasXian(ctx)) {
    const gain = Math.round(monthXiuwei(ctx) * n(eff.xiuweiMul));
    if (gain > 0) {
      set(ctx, 'xiuwei', vn(ctx, 'xiuwei') + gain);
      add('修为', gain);
    }
  }
  if (n(eff.stones)) {
    const amount = n(eff.stones);
    set(ctx, 'stones', Math.max(0, vn(ctx, 'stones') + amount));
    add('灵石', amount);
    ledger(ctx, amount > 0 ? 'in' : 'out', '闲事', Math.abs(amount));
  }
  if (n(eff.hp)) {
    const amount = n(eff.hp);
    set(ctx, 'hp', clamp(vn(ctx, 'hp') + amount, 0, vn(ctx, 'hpMax')));
    add('气血', amount);
  }
  if (n(eff.hpPct)) {
    const amount = Math.round(vn(ctx, 'hpMax') * n(eff.hpPct));
    set(ctx, 'hp', clamp(vn(ctx, 'hp') + amount, 0, vn(ctx, 'hpMax')));
    add('气血', amount);
  }
  if (n(eff.xh)) {
    const amount = n(eff.xh);
    set(ctx, 'xianghuo', Math.max(0, vn(ctx, 'xianghuo') + amount));
    add('香火', amount);
  }
  if (n(eff.followers)) {
    const amount = n(eff.followers);
    set(ctx, 'followers', Math.max(0, vn(ctx, 'followers') + amount));
    add('信众', amount);
  }
  if (n(eff.piety)) {
    const amount = n(eff.piety);
    set(ctx, 'piety', clamp(vn(ctx, 'piety', 1) + amount, 0.5, 2));
    out.push(`虔诚 ${amount > 0 ? '+' : ''}${amount}`);
  }
  for (const key of ['merit', 'karma', 'fame', 'insightXp'] as const)
    if (n(eff[key])) {
      const amount = n(eff[key]);
      set(ctx, key, Math.max(0, vn(ctx, key) + amount));
      add(key, amount);
    }
  if (vn(ctx, 'wuXinBuff') > 0 && (n(eff.insightXp) || n(eff.insight))) {
    const amount = vn(ctx, 'wuXinBuff');
    set(ctx, 'insightXp', vn(ctx, 'insightXp') + amount);
    set(ctx, 'wuXinBuff', 0);
    add('悟道', amount);
  }
  const labels: Record<string, string> = {
    heart: '道心',
    insight: '悟性',
    qualify: '资质',
    fate: '机缘',
    sense: '神识',
    speed: '身法',
  };
  for (const [key, label] of Object.entries(labels))
    if (n(eff[key])) {
      const amount = n(eff[key]);
      const stats = rec(v(ctx).stats);
      stats[key] = clamp(n(stats[key], 8) + amount, 1, 20);
      set(ctx, 'stats', stats);
      add(label, amount);
    }
  if (Array.isArray(eff.mat)) {
    const id = String(eff.mat[0]);
    const count = n(eff.mat[1], 1);
    addMat(ctx, id, count);
    out.push(`得${id}×${count}`);
  }
  if (n(eff.fav)) {
    const npcs = rec(v(ctx).npcs);
    const ids = Object.keys(npcs).filter(
      (id) => rec(npcs[id]).met && rec(npcs[id]).alive !== false,
    );
    if (ids.length) {
      const id = pick(ids, ctx.rng.next);
      const npc = rec(npcs[id]);
      const npcDef = table<Record<string, unknown>[]>(ctx, 'NPC_POOL').find((row) => row.id === id);
      const preference = String(npcDef?.pref ?? 'none') as 'zheng' | 'mo' | 'none';
      const delta = alignedFavorDelta(
        alignmentAxis(vn(ctx, 'merit'), vn(ctx, 'karma')),
        preference,
        n(eff.fav),
      );
      npc.fav = clamp(n(npc.fav) + delta, -100, 120);
      npcs[id] = npc;
      set(ctx, 'npcs', npcs);
      out.push(`故人好感 ${delta > 0 ? '+' : ''}${delta}`);
    }
  }
  const effectId = (value: unknown): string => {
    if (Array.isArray(value)) return String(value[0] ?? '');
    if (value && typeof value === 'object') return String(rec(value).id ?? '');
    return String(value ?? '');
  };
  const addCollection = (key: string, contentKey: string, value: unknown): boolean => {
    const id = effectId(value);
    if (!id || !table<Record<string, unknown>[]>(ctx, contentKey).some((row) => row.id === id))
      return false;
    const current = arr(v(ctx)[key]);
    const owned = current.some((entry) => {
      const ownedId = typeof entry === 'string' ? entry : String(rec(entry).id ?? '');
      return ownedId === id;
    });
    if (owned) return true;
    current.push(key === 'disks' ? { id } : id);
    set(ctx, key, current);
    recordCodexSeen(ctx, id);
    out.push(`得${id}`);
    return true;
  };
  const artifact = eff.artifact ?? eff.art;
  if (artifact) {
    const id = effectId(artifact);
    if (
      !addCollection('arts', 'ARTIFACT_EXT', artifact) &&
      table<Record<string, unknown>[]>(ctx, 'TALISMANS').some((row) => row.id === id)
    ) {
      addTalisman(ctx, id, 1);
      out.push(`得${id}`);
    }
  }
  if (eff.gongfa) addCollection('ownedGongfa', 'GONGFA_EXT', eff.gongfa);
  if (eff.book) addCollection('books', 'DAOSHU', eff.book);
  if (eff.disk) addCollection('disks', 'ARRAY_DISKS', eff.disk);
  if (eff.recipe) addCollection('learnedRecipes', 'RECIPES', eff.recipe);
  if (eff.spirit) {
    const id = effectId(eff.spirit);
    const count = Array.isArray(eff.spirit) ? n(eff.spirit[1], 1) : n(rec(eff.spirit).count, 1);
    if (id && count > 0 && acquireSpirit(ctx, id, count)) {
      recordCodexSeen(ctx, id, count);
      out.push(`得${id}×${count}`);
    }
  }
  if (eff.flag) {
    const flags = rec(v(ctx).flags);
    flags[String(eff.flag)] = 1;
    set(ctx, 'flags', flags);
  }
  if (eff.ruinClue) {
    set(ctx, 'stones', vn(ctx, 'stones') + 200);
    out.push('灵石 +200（遗迹线索折价）');
  }
  return out;
}

export function encOp(ctx: CmdCtx, op: unknown[]): void {
  const key = String(op[0]);
  const value = n(op[1]);
  if (key === 'mat') {
    addMat(ctx, String(op[1]), n(op[2], 1));
    return;
  }
  if (key === 'flag') {
    const flags = rec(v(ctx).flags);
    flags[String(op[1])] = 1;
    set(ctx, 'flags', flags);
    return;
  }
  if (key === 'enemy') {
    set(ctx, 'enemy', true);
    set(ctx, 'enemyName', String(op[1] ?? '仇家'));
    return;
  }
  if (key === 'bagPill') {
    const id = String(table<Record<string, unknown>[]>(ctx, 'PILL_EXT')[0]?.id ?? 'pillHp');
    addBag(ctx, id, value);
    return;
  }
  if (key === 'loseArt') {
    const arts = arr(v(ctx).arts);
    if (arts.length) arts.splice(Math.floor(ctx.rng.next() * arts.length), 1);
    set(ctx, 'arts', arts);
    return;
  }
  if (key === 'gongfa') {
    const pool = table<Record<string, unknown>[]>(ctx, 'GONGFA_EXT').filter(
      (g) => ['huang', 'xuan'].includes(String(g.tier)) && !arr(v(ctx).ownedGongfa).includes(g.id),
    );
    if (pool.length) {
      const owned = arr(v(ctx).ownedGongfa);
      owned.push(pick(pool, ctx.rng.next)?.id);
      set(ctx, 'ownedGongfa', owned);
    } else set(ctx, 'stones', vn(ctx, 'stones') + 300);
    return;
  }
  if (key === 'ruinClue') {
    set(ctx, 'stones', vn(ctx, 'stones') + 200);
    return;
  }
  if (key === 'stab') {
    if (v(ctx).guowei) set(ctx, 'guoweiStab', clamp(n(v(ctx).guoweiStab, 60) + value, 0, 100));
    return;
  }
  if (key === 'breakBonus') {
    set(ctx, 'breakBonus', n(v(ctx).breakBonus) + value / 100);
    return;
  }
  if (key.startsWith('craft')) {
    const craft = rec(v(ctx).craft);
    const art = key.slice(5).toLowerCase();
    craft[art] = n(craft[art]) + value;
    set(ctx, 'craft', craft);
    return;
  }
  const map: Record<string, string> = {
    stones: 'stones',
    merit: 'merit',
    fame: 'fame',
    karma: 'karma',
    xiuwei: 'xiuwei',
    hp: 'hp',
    mp: 'mp',
    life: 'lifeMax',
    xianghuo: 'xianghuo',
    followers: 'followers',
    insightXp: 'insightXp',
  };
  if (map[key]) {
    const target = map[key] ?? key;
    if (target === 'xiuwei' && value > 0) {
      const c = requireCultivate(ctx.s);
      const need = n(table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS')[c.xRealm]?.need);
      set(ctx, target, need ? Math.min(need, vn(ctx, target) + value) : vn(ctx, target) + value);
    } else
      set(
        ctx,
        target,
        key === 'fame' ? vn(ctx, target) + value : Math.max(0, vn(ctx, target) + value),
      );
    return;
  }
  if (['insight', 'heart', 'fate'].includes(key)) {
    const stats = rec(v(ctx).stats);
    stats[key] = clamp(n(stats[key], 8) + value, 1, 20);
    set(ctx, 'stats', stats);
    return;
  }
  if (key === 'piety') set(ctx, 'piety', clamp(vn(ctx, 'piety', 1) + value, 0.5, 2));
}

export function settleWorldMonth(ctx: CmdCtx): void {
  const fate = rec(v(ctx).fate);
  if (fate.id === 'fuxin') spend(ctx, 15, '负薪问道 · 负薪之资');
  const fruit = rec(v(ctx).daoFruit);
  if (fruit.applied && fruit.temple) {
    if (vn(ctx, 'xianghuo') >= 15) set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 15);
    else {
      set(ctx, 'xianghuo', 0);
      set(ctx, 'arrears', vn(ctx, 'arrears') + 1);
      log(ctx, '旧庙残香供不上，山门外的香火淡了一分。', 'danger', 'trade');
    }
  }
  set(ctx, 'dishes', { dan: 0, qi: 0, fu: 0, zhen: 0 });
  set(ctx, 'votMade', 0);
  set(ctx, 'votSold', 0);
  set(ctx, 'xiangExchangeMonth', 0);
  set(ctx, 'sellMonth', { market: 0 });
  if (!ctx.isolateWorld) {
    settleTimedMonth(ctx);
    settleRelationsMonth(ctx);
    settleCompanionsMonth(ctx);
  }
  if (ctx.s.meta.month === 1) {
    const market = rec(v(ctx).market);
    const mul = rec(market.mul);
    const buy = rec(market.buy);
    for (const key of ['dan', 'qi', 'fu', 'zhen', 'mat']) {
      mul[key] = Math.min(1.5, Math.max(0.7, n(mul[key], 1) + (ctx.rng.next() - 0.5) * 0.2));
      buy[key] = Math.min(1.25, Math.max(0.92, n(buy[key], 1) + (ctx.rng.next() - 0.5) * 0.16));
    }
    market.mul = mul;
    market.buy = buy;
    set(ctx, 'market', market);
  }
}
