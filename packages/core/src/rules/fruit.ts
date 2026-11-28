import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';

const LABELS: Record<string, [string, string]> = {
  craft: ['丹火余温', '开局多一张四艺配方'],
  school: ['门墙旧信', '开局收到一封旧部来信，多一个故人'],
  shen: ['残香旧庙', '一处旧庙仍有信众，但每月要出一份香火'],
  blood: ['血途旧怨', '开局多一个仇家，破境时多见一道血债命格'],
  relic: ['古径残图', '开局得到一处遗迹方位或一页道书'],
  free: ['无牵无挂', '命格候选多一道，不带组织与旧债'],
};
function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'story' });
}
function starterRecipe(ctx: CmdCtx, view: Record<string, unknown>): string {
  const recipes = Array.isArray(ctx.c.RECIPES) ? ctx.c.RECIPES : [];
  for (const id of arr(view.learnedRecipes)) {
    const row = rec(recipes.find((value) => rec(value).id === id));
    if (row.tier === 'huang' && num(row.lv, 1) <= 1) return String(row.id);
  }
  const craft = rec(view.craft);
  if (
    num(craft.fu) >= num(craft.dan) &&
    num(craft.fu) >= num(craft.qi) &&
    num(craft.fu) >= num(craft.zhen)
  )
    return 'fu_huo';
  if (num(craft.qi) >= num(craft.dan) && num(craft.qi) >= num(craft.zhen)) return 'qi_qingye';
  if (num(craft.zhen) >= num(craft.dan)) return 'zhen_juling';
  return 'dan_huichun';
}
function bestFollower(
  ctx: CmdCtx,
  view: Record<string, unknown>,
): { npcId: string; npcName: string } | null {
  const pool = Array.isArray(ctx.c.NPC_POOL) ? ctx.c.NPC_POOL.map(rec) : [];
  const npcs = rec(view.npcs);
  const candidates: { id: string; name: string; score: number }[] = [];
  for (const value of arr(view.disciples)) {
    const disciple = rec(value);
    if (disciple.alive === false) continue;
    const id = String(disciple.npcId ?? pool.find((row) => row.name === disciple.name)?.id ?? '');
    if (id)
      candidates.push({
        id,
        name: String(disciple.name ?? id),
        score: num(rec(npcs[id]).fav) + 20,
      });
  }
  for (const value of arr(view.disciplesOut)) {
    const disciple = rec(value);
    if (disciple.npcId)
      candidates.push({
        id: String(disciple.npcId),
        name: String(disciple.name ?? disciple.npcId),
        score: 50,
      });
  }
  for (const [id, value] of Object.entries(npcs)) {
    const npc = rec(value);
    if (num(npc.fav) >= 40)
      candidates.push({ id, name: String(npc.name ?? id), score: num(npc.fav) });
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates[0]) return { npcId: candidates[0].id, npcName: candidates[0].name };
  const first = pool[0];
  return first?.id ? { npcId: String(first.id), npcName: String(first.name ?? first.id) } : null;
}

export function captureFruit(ctx: CmdCtx): Record<string, unknown> | null {
  const view = gameView(ctx.s);
  if (!ctx.s.meta.started) return null;
  const tally = rec(view.tally);
  const craft = rec(view.craft);
  const scores = {
    craft:
      num(tally.craft) * 3 +
      arr(view.learnedRecipes).length * 2 +
      arr(view.learnedArts).length * 5 +
      Math.round((num(craft.dan) + num(craft.qi) + num(craft.fu) + num(craft.zhen)) / 30),
    school: view.school
      ? 25 + Math.round(num(rec(view.school).rep) * 0.5) + arr(view.disciplesOut).length * 3
      : arr(view.disciples).length * 5 + arr(view.disciplesOut).length * 4,
    shen:
      num(view.merit) +
      Math.round(num(view.followers) / 50) +
      (ctx.s.domains.cultivate && rec(ctx.s.domains.cultivate).cultivation !== 'xian' ? 8 : 0),
    blood: Math.round(
      num(view.karma) * 0.6 +
        num(tally.kill) * 4 +
        num(tally.bloodRite) * 5 +
        num(view.bloodDebt) * 25,
    ),
    relic:
      arr(view.relics).length * 18 +
      num(tally.relic) * 4 +
      arr(view.books).length * 4 +
      Object.values(rec(view.bookRead)).reduce<number>((sum, value) => sum + num(value), 0) * 3 +
      num(tally.enc) * 0.5,
  };
  let kind = 'free';
  let best = -1;
  for (const key of ['craft', 'school', 'shen', 'blood', 'relic'] as const) {
    if (scores[key] > best) {
      best = scores[key];
      kind = key;
    }
  }
  if (best < 18) kind = 'free';
  const label = LABELS[kind] ?? LABELS.free!;
  const fruit: Record<string, unknown> = {
    kind,
    label: label[0],
    note: label[1],
    score: Math.round(Math.max(0, best)),
    applied: false,
  };
  if (kind === 'craft') fruit.recipe = starterRecipe(ctx, view);
  if (kind === 'school') {
    const follower = bestFollower(ctx, view);
    if (follower) Object.assign(fruit, follower);
    fruit.schoolName = rec(view.school).name ?? null;
  }
  if (kind === 'shen') {
    fruit.templeName = view.miaoHao || view.miao || '旧庙';
    fruit.merit = Math.min(20, Math.round(num(view.merit) / 10));
  }
  if (kind === 'blood') {
    fruit.karma = Math.min(20, Math.round(num(view.karma) / 10));
    const pool = (Array.isArray(ctx.c.NPC_POOL) ? ctx.c.NPC_POOL.map(rec) : []).filter(
      (row) => !rec(view.npcs)[String(row.id)],
    );
    const enemy = pool[0] ?? (Array.isArray(ctx.c.NPC_POOL) ? rec(ctx.c.NPC_POOL[0]) : {});
    if (enemy.id) {
      fruit.enemyId = enemy.id;
      fruit.enemyName = enemy.name ?? enemy.id;
    }
  }
  if (kind === 'relic') {
    fruit.mode = arr(view.relics).length % 2 === 1 ? 'book' : 'site';
    fruit.book = 'xuanjing';
  }
  return fruit;
}

export function applyFruit(ctx: CmdCtx): void {
  const view = gameView(ctx.s);
  const fruit = rec(view.daoFruit);
  if (!fruit.kind || fruit.applied) return;
  fruit.applied = true;
  view.daoFruit = fruit;
  if (fruit.kind === 'craft') {
    const recipes = arr(view.learnedRecipes);
    const row = (Array.isArray(ctx.c.RECIPES) ? ctx.c.RECIPES : [])
      .map(rec)
      .find((item) => item.id === fruit.recipe);
    if (row && !recipes.includes(row.id)) {
      recipes.push(row.id);
      view.learnedRecipes = recipes;
      log(ctx, `前世的火候还在指尖：你无师自通，开局记得「${String(row.name)}」的配法。`, 'good');
    } else {
      view.insightXp = num(view.insightXp) + 4;
      log(ctx, '前世的四艺只剩一点手感：悟性经验 +4。');
    }
    return;
  }
  if (fruit.kind === 'school') {
    const pool = Array.isArray(ctx.c.NPC_POOL) ? ctx.c.NPC_POOL.map(rec) : [];
    const id = String(fruit.npcId ?? pool[0]?.id ?? '');
    if (id) {
      const npcs = rec(view.npcs);
      const npc = rec(npcs[id]);
      npc.fav = Math.max(num(npc.fav), 35);
      npc.met = true;
      npc.oldBond = true;
      npcs[id] = npc;
      view.npcs = npcs;
      view.oldLetter = { id, name: fruit.npcName ?? id, from: fruit.schoolName ?? '旧部' };
      log(
        ctx,
        `清早门缝里塞进一封信，落款是${String(fruit.schoolName ?? '旧山门')}的旧人（${String(fruit.npcName ?? id)}）。信上说：山还在，人还剩几个。`,
        'good',
      );
    }
    return;
  }
  if (fruit.kind === 'shen') {
    view.merit = num(view.merit) + Math.max(1, num(fruit.merit, 1));
    view.oldTemple = fruit.templeName ?? '旧庙';
    const cultivation = rec(ctx.s.domains.cultivate).cultivation;
    if (cultivation === 'shen' || cultivation === 'both') {
      view.followers = num(view.followers) + 60;
      view.xianghuo = num(view.xianghuo) + 60;
      fruit.temple = true;
      log(
        ctx,
        '山那头的旧庙还有人上香，香案上压着你的旧名。信众 +60，香火 +60；每月得供一份香火。',
        'good',
      );
    } else {
      fruit.temple = false;
      log(
        ctx,
        `山那头的旧庙还有一点残香，但你此生不坐庙。功德 +${Math.max(1, num(fruit.merit, 1))}。`,
      );
    }
    return;
  }
  if (fruit.kind === 'blood') {
    view.karma = num(view.karma) + Math.max(4, num(fruit.karma, 4));
    const id = String(fruit.enemyId ?? '');
    if (id) {
      const npcs = rec(view.npcs);
      const npc = rec(npcs[id]);
      npc.fav = Math.min(num(npc.fav), -45);
      npc.met = true;
      npc.grudge = true;
      npcs[id] = npc;
      view.npcs = npcs;
      log(
        ctx,
        `你还没下山，就听说有人在打听你的名字——${String(fruit.enemyName ?? id)}。前世的血债跟过来了。`,
        'danger',
      );
    }
    return;
  }
  if (fruit.kind === 'relic') {
    const books = arr(view.books);
    const row =
      (Array.isArray(ctx.c.DAOSHU) ? ctx.c.DAOSHU : [])
        .map(rec)
        .find((item) => item.id === fruit.book) ??
      (Array.isArray(ctx.c.DAOSHU) ? rec(ctx.c.DAOSHU[0]) : {});
    if (row.id && !books.includes(row.id)) {
      books.push(row.id);
      view.books = books;
      log(ctx, `你枕下多了一卷${String(row.name)}，不知是谁放的。`, 'good');
    } else {
      view.insightXp = num(view.insightXp) + 6;
      log(ctx, '你记得几段旧路，却暂时用不上：悟性经验 +6。', 'good');
    }
    return;
  }
  log(ctx, '前世没有留下什么，也没有追来什么。这一世轻装上路。');
}
