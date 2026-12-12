import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { consumeQuality } from '../cultivate/shared.ts';
import { advance, log, n, rec, set, stat, v, vn } from '../../rules/world.ts';
import { seasonFactors } from '../../rules/season.ts';
import { drawEncounter } from '../../rules/encounter-draw.ts';
import { drawEvent } from '../../rules/event-draw.ts';
import { tianjiangDutyPerks } from '../../rules/tianjiang.ts';
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const cmdTrustee: Command = (ctx) => {
  requirePlay(ctx);
  if (v(ctx).trustee) throw new CoreError('COMMAND_PRECONDITION', '已有人替你守庙');
  const npcs = rec(v(ctx).npcs);
  const id = Object.keys(npcs).find((key) => rec(npcs[key]).met && n(rec(npcs[key]).fav) >= 40);
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '需一位好感≥40的人替你守庙');
  set(ctx, 'trustee', true);
  const anchors = rec(v(ctx).anchors);
  anchors.ren = 1;
  set(ctx, 'anchors', anchors);
  log(ctx, '故人答应替你守庙，人锚由此稳固。', 'good', 'npc');
};

export const cmdUseArt: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const id = args?.id ?? '';
  const row = (Array.isArray(ctx.c.TALISMANS) ? ctx.c.TALISMANS : []).find(
    (value) => rec(value).id === id && rec(value).use === 'outCombat',
  );
  const bag = rec(v(ctx).talismans);
  if (!row || n(bag[id]) < 1)
    throw new CoreError('COMMAND_PRECONDITION', '此符已不在身上或不能在平时使用');
  if (id === 'jinchuan') {
    const npcs = rec(v(ctx).npcs);
    const ids = Object.keys(npcs).filter((key) => rec(npcs[key]).met);
    if (!ids.length) throw new CoreError('COMMAND_PRECONDITION', '尚无相识之人，符传不到');
    advance(ctx, 1);
    if (ctx.s.meta.phase !== 'play') return;
    const target = ids[Math.floor(ctx.rng.next() * ids.length)]!;
    const npc = rec(npcs[target]);
    const before = n(npc.fav);
    npc.fav = clamp(before + 5, 0, 120);
    npcs[target] = npc;
    set(ctx, 'npcs', npcs);
    bag[id] = n(bag[id]) - 1;
    set(ctx, 'talismans', bag);
    consumeQuality(ctx, id);
    log(
      ctx,
      `传音符化作一道轻烟，故人收到了你的问候（好感 +${n(npc.fav) - before}）。`,
      'good',
      'npc',
    );
  } else if (id === 'hanhuo') {
    if (ctx.s.domains.cultivate && rec(ctx.s.domains.cultivate).cultivation === 'xian') {
      throw new CoreError('COMMAND_PRECONDITION', '祈雨符箓唯神道受用');
    }
    bag[id] = n(bag[id]) - 1;
    set(ctx, 'talismans', bag);
    consumeQuality(ctx, id);
    const pre = rec(v(ctx).preBuff);
    pre.freeXiansheng = true;
    set(ctx, 'preBuff', pre);
    log(ctx, '祈雨符箓焚化，下一场显圣不耗香火。', 'good');
  }
};

export const cmdExplore: Command<{ where: string }> = (ctx, args) => {
  requirePlay(ctx);
  const where = args?.where === 'market' ? 'market' : 'wild';
  advance(ctx, 1);
  if (ctx.s.meta.phase !== 'play') return;
  if (where === 'market') {
    // 接水：坊市先尝试抽一条地区事件（EVENTS），抽到即弹事件面板；
    // 抽不到再回落到原来的 3 条硬编码传言，保留兜底。
    if (drawEvent(ctx)) return;
    const lines = [
      '坊市传言：南疆赤炎火脉出现异动，有地阶功法残卷流出。',
      '有人低声说，上古的「结晶」境残卷在古洞府里出现过。',
      '老者议论：灵气潮汐将近，各宗都在暗中备赛。',
    ];
    log(ctx, lines[Math.floor(ctx.rng.next() * lines.length)]!, '', 'story');
    return;
  }
  const realm = n(rec(ctx.s.domains.cultivate).xRealm);
  // 接水：先按季节系数尝试抽一条内容表奇遇（ENCOUNTERS）。
  // 抽到就写 pendingEnc（前端弹 EncounterPanel），否则继续走下面的硬编码分支兜底。
  // 山野遇人概率随季节 encounter 系数波动；抽到即返回，不再消耗后续 roll 分支。
  // （contentDraw 关闭时——如黄金样本对照——整段跳过，不消耗 RNG，roll 序列不变。）
  const encChance = Math.min(
    1,
    seasonFactors(ctx.s.meta).encounter * 0.35 * (1 - tianjiangDutyPerks(ctx).encounterCut),
  );
  if (ctx.contentDraw !== false && ctx.rng.next() < encChance && drawEncounter(ctx)) return;
  const roll = 1 + Math.floor(ctx.rng.next() * 100);
  if (roll <= 45) {
    const gain = Math.round(8 + realm * 7 + stat(ctx, 'fate') * 2);
    const need = n((Array.isArray(ctx.c.XIAN_REALMS) ? ctx.c.XIAN_REALMS : [])[realm]?.need);
    set(ctx, 'xiuwei', Math.min(need, vn(ctx, 'xiuwei') + gain));
    log(ctx, `山野采气，修为 +${gain}`, '', 'cult');
  } else if (roll <= 65) {
    const gain = 30 + realm * 45;
    set(ctx, 'stones', vn(ctx, 'stones') + gain);
    log(ctx, `拾得散修遗落的灵石 ${gain}。`, '', 'story');
  } else if (roll <= 100 - 18 * (ctx.isolateWorld ? 1 : seasonFactors(ctx.s.meta).encounter)) {
    if (roll <= 82) {
      const gain = 6 + 1 + Math.floor(ctx.rng.next() * 6) + realm * 4;
      const need = n((Array.isArray(ctx.c.XIAN_REALMS) ? ctx.c.XIAN_REALMS : [])[realm]?.need);
      set(ctx, 'xiuwei', Math.min(need, vn(ctx, 'xiuwei') + gain));
      log(ctx, `偶遇同门切磋，修为 +${gain}`, '', 'cult');
    } else {
      log(ctx, '山风掠过，你平安归来。', '', 'story');
    }
  } else {
    cmdStartCombat(ctx, undefined);
  }
};

export const cmdIndustry: Command<{ id: string; direction: string }> = (ctx, args) => {
  requirePlay(ctx);
  const clan = rec(v(ctx).clan);
  if (!clan.name && !clan.lv) throw new CoreError('COMMAND_PRECONDITION', '尚未创立家族');
  const industries = rec(clan.ind);
  const valid = (Array.isArray(ctx.c.CLAN_INDUSTRIES) ? ctx.c.CLAN_INDUSTRIES : []).some(
    (value) => rec(value).id === args?.id,
  );
  if (!valid) throw new CoreError('COMMAND_PRECONDITION', '无此产业');
  const population = Math.max(0, n(clan.pop));
  const used = Object.values(industries).reduce<number>(
    (sum, value) => sum + Math.max(0, n(value)),
    0,
  );
  const step = Math.max(1, Math.round(population * 0.1));
  if (args?.direction === 'minus') industries[args.id] = Math.max(0, n(industries[args.id]) - step);
  else {
    if (used >= population) throw new CoreError('COMMAND_PRECONDITION', '族人都派满了');
    industries[args.id] = n(industries[args.id]) + Math.min(step, population - used);
  }
  clan.ind = industries;
  set(ctx, 'clan', clan);
  log(ctx, '族人分工已调整。', '', 'npc');
};
