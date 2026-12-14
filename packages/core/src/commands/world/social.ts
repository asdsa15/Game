// 世界社会域：门派/家族/人情/恩怨。
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, table } from '../../rules/cultivate.ts';
import {
  addMat,
  advance,
  applyEffect,
  arr,
  bump,
  hasXian,
  ledger,
  log,
  n,
  notice,
  pick,
  rec,
  set,
  spend,
  stat,
  v,
  vn,
} from '../../rules/world.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { sectGrowth, sectPromotionGaps } from '../../rules/sect.ts';
import { npcLifeBlockReason } from '../../rules/npc-life.ts';
import { clanPopCap } from '../../rules/clan.ts';
import { rows, arg, integer, learnGongfa } from './shared.ts';
import type { Rows } from './shared.ts';

export function doSect(ctx: CmdCtx, args: unknown[], action: string): void {
  const sect = rec(v(ctx).sect);
  const data = rec(table<Record<string, unknown>>(ctx, 'SECT'));
  if (action === 'join') {
    const hall = clamp(integer(args), 0, arr(data.halls).length - 1);
    set(ctx, 'sect', {
      rank: 0,
      contrib: 0,
      hall,
      peak: null,
      joinedTurn: ctx.s.meta.turn,
      sworn: true,
    });
    set(ctx, 'fame', vn(ctx, 'fame') + 10);
    log(ctx, `入${arr(data.halls)[hall]}做记名弟子，立下玄景之誓。`, 'good', 'npc');
    return;
  }
  if (!v(ctx).sect) {
    notice(ctx, '尚未加入宗门');
    return;
  }
  if (action === 'task') {
    const list = arr(data.tasks).map(rec);
    const task = list[clamp(integer(args), 0, list.length - 1)] ?? list[0];
    if (!task) return;
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
    const gain = n(task.contrib) + Math.floor(stat(ctx, 'insight') * 1.5);
    sect.contrib = n(sect.contrib) + gain;
    set(ctx, 'sect', sect);
    set(ctx, 'stones', vn(ctx, 'stones') + Math.round(n(task.contrib) * 0.3));
    const drops: Record<string, [string, number][]> = {
      caoyao: [
        ['lanyouCao', 3],
        ['buqiCao', 2],
        ['gulingHua', 1],
      ],
      liandan: [
        ['heshenHua', 2],
        ['buqiCao', 1],
        ['gulingHua', 1],
      ],
      xunshan: [
        ['tieMu', 2],
        ['fuZhi', 3],
        ['zhuSha', 3],
      ],
      lieyao: [
        ['mudanYao', 1],
        ['huanShi', 1],
        ['longYan', 1],
      ],
      zhensou: [
        ['zhenQi', 1],
        ['jinLing', 2],
        ['starSand', 1],
      ],
    };
    for (const [id, count] of drops[String(task.id)] ?? drops.caoyao ?? []) addMat(ctx, id, count);
    log(ctx, `完成${task.name}：贡献 +${gain}。`, '', 'npc');
    if (ctx.rng.next() < n(task.risk)) {
      const damage = Math.round(vn(ctx, 'hpMax') * (0.1 + ctx.rng.next() * 0.2));
      set(ctx, 'hp', Math.max(1, vn(ctx, 'hp') - damage));
      log(ctx, `任务中受了伤，气血 −${damage}。`, 'danger', 'npc');
    }
  } else if (action === 'up') {
    const ranks = arr(data.ranks).map(rec);
    const next = ranks[n(sect.rank) + 1];
    if (!next) {
      notice(ctx, '已至最高职位');
      return;
    }
    const gaps = sectPromotionGaps(ctx);
    if (gaps.length) {
      notice(ctx, `晋升还需：${gaps.join('、')}`);
      return;
    }
    sect.rank = n(sect.rank) + 1;
    if (n(sect.rank) >= 2 && sect.peak == null)
      sect.peak = Math.floor(ctx.rng.next() * arr(data.peaks).length);
    set(ctx, 'sect', sect);
    log(ctx, `晋升${next.name}。`, 'good', 'npc');
    advance(ctx);
  } else if (action === 'faction') {
    const row = sectGrowth(ctx, 'faction').find((item) => item.id === arg(args));
    if (!row) {
      notice(ctx, '无此派系');
      return;
    }
    if (n(sect.rank) < 1) {
      notice(ctx, '内门以下不议派系');
      return;
    }
    if (String(sect.faction ?? '')) {
      notice(ctx, '派系已定，改换要等下一次大比');
      return;
    }
    sect.faction = row.id;
    set(ctx, 'sect', sect);
    log(ctx, `入「${String(row.name)}」一脉。`, 'good', 'npc');
  } else if (action === 'duty') {
    const turn = ctx.s.meta.turn;
    const dutyTurn = n(rec(sect.duty).turn);
    if (dutyTurn > 0 && dutyTurn === turn) {
      notice(ctx, '本月差事已领');
      return;
    }
    const gain = 20 + n(sect.rank) * 15;
    sect.contrib = n(sect.contrib) + gain;
    sect.prestige = n(sect.prestige) + 4;
    sect.dutyDone = n(sect.dutyDone) + 1;
    sect.duty = { turn };
    set(ctx, 'sect', sect);
    log(ctx, `领了一桩差事：贡献 +${gain}，声望 +4。`, 'good', 'npc');
    advance(ctx);
  } else if (action === 'build') {
    const row = sectGrowth(ctx, 'building').find((item) => item.id === arg(args));
    if (!row) {
      notice(ctx, '无此建筑');
      return;
    }
    const levels = arr(row.levels).map(rec);
    const buildings = rec(sect.buildings);
    const current = clamp(Math.trunc(n(buildings[String(row.id)])), 0, levels.length);
    if (current >= levels.length) {
      notice(ctx, '已至顶层');
      return;
    }
    const cost = n(levels[current]?.cost);
    if (n(sect.contrib) < cost) {
      notice(ctx, `贡献不足 ${cost}`);
      return;
    }
    buildings[String(row.id)] = current + 1;
    sect.buildings = buildings;
    sect.contrib = n(sect.contrib) - cost;
    set(ctx, 'sect', sect);
    log(
      ctx,
      `重修${String(row.name)}至 ${current + 1} 级：${String(levels[current]?.effect ?? '')}。`,
      'good',
      'npc',
    );
    advance(ctx);
  } else if (action === 'tournament') {
    const year = Math.floor((ctx.s.meta.turn - 1) / 12) + 1;
    const history = arr(sect.tournaments).map(rec);
    if (history.some((item) => n(item.year) === year)) {
      notice(ctx, '今年大比已过');
      return;
    }
    const rounds = sectGrowth(ctx, 'tournament').sort((a, b) => n(a.round) - n(b.round));
    const arena = clamp(Math.trunc(n(rec(sect.buildings).arena)), 0, 3);
    const score =
      n(sect.prestige) +
      stat(ctx, 'heart') * 6 +
      n(sect.rank) * 25 +
      arena * 10 +
      ctx.rng.next() * 40;
    let myRank = clamp(Math.round(60 - (score - 120) * 0.5), 1, 40);
    let prestige = 0;
    let stones = 0;
    for (const round of rounds) {
      if (score < 90 + n(round.foeRealm) * 45) break;
      prestige += n(round.prestige);
      stones += n(round.reward);
      myRank = Math.min(
        myRank,
        clamp(Math.round(n(round.round) * 2.5 + ctx.rng.next() * 2), 1, 40),
      );
    }
    if (arena >= 3) myRank = Math.max(1, myRank - 2);
    history.push({ year, rank: myRank });
    sect.tournaments = history;
    sect.prestige = n(sect.prestige) + prestige;
    set(ctx, 'sect', sect);
    set(ctx, 'stones', vn(ctx, 'stones') + stones);
    log(ctx, `大比第 ${myRank} 名：声望 +${prestige}，灵石 +${stones}。`, 'good', 'npc');
    advance(ctx);
  } else if (action === 'quit') {
    const betray = rec(data.betray);
    const c = requireCultivate(ctx.s);
    c.xRealm = Math.max(0, c.xRealm + n(betray.realm, -1));
    c.xStage = 0;
    c.xiuwei = 0;
    const stats = rec(v(ctx).stats);
    stats.heart = clamp(n(stats.heart) + n(betray.heart, -3), 1, 20);
    set(ctx, 'stats', stats);
    set(ctx, 'sect', null);
    set(ctx, 'enemySect', true);
    set(ctx, 'karma', vn(ctx, 'karma') + 20);
    bump(ctx, 'leftSect');
    log(ctx, '玄景破碎。一身修为如同流水一般倾泻而出。', 'danger', 'npc');
  } else if (action === 'lib') {
    const id = arg(args);
    const g = rows<Rows[number]>(ctx, 'GONGFA').find((row) => row.id === id);
    if (!g) return;
    const price =
      ({ huang: 200, xuan: 700, di: 2600, tian: 9000, xian: 30000 } as Record<string, number>)[
        String(g.tier)
      ] ?? 200;
    if (n(sect.contrib) < price) {
      notice(ctx, '贡献不足');
      return;
    }
    sect.contrib = n(sect.contrib) - price;
    set(ctx, 'sect', sect);
    learnGongfa(ctx, id);
    log(ctx, `以 ${price} 贡献换得《${g.name}》。`, 'good', 'npc');
    advance(ctx);
  }
}
export function doClan(ctx: CmdCtx, args: unknown[], action: string): void {
  const clan = rec(v(ctx).clan);
  const data = rec(table<Record<string, unknown>>(ctx, 'CLAN'));
  if (action === 'found') {
    const c = requireCultivate(ctx.s);
    if (
      !hasXian(ctx) ||
      c.xRealm < n(data.foundRealm, 2) ||
      !spend(ctx, n(data.foundCost), '立族')
    ) {
      notice(ctx, '条件不足');
      return;
    }
    const pool = arr(data.rules)
      .map((row) => rec(row).id)
      .filter(Boolean) as string[];
    const rules: string[] = [];
    for (let i = 0; i < 3 && pool.length; i++)
      rules.push(String(pool.splice(Math.floor(ctx.rng.next() * pool.length), 1)[0]));
    set(ctx, 'clan', {
      name: String(v(ctx).name ?? '李').slice(0, 1),
      lv: 1,
      pop: 120,
      luck: 60,
      ident: 'di',
      rules,
      founded: ctx.s.meta.turn,
      peaks: null,
      ind: { farm: 0, work: 0, trade: 0, study: 0 },
      elder: pick(['shou', 'jin', 'li'], ctx.rng.next),
      projects: {},
    });
    log(ctx, '立祠堂，开族府。', 'good', 'npc');
    advance(ctx);
  } else if (v(ctx).clan) {
    if (action === 'up') {
      const ranks = arr(data.hallRanks).map(rec);
      const next = ranks[n(clan.lv) + 1];
      if (!next || !spend(ctx, n(next.cost), '扩建祠堂')) {
        notice(ctx, '灵石不足');
        return;
      }
      clan.lv = n(clan.lv) + 1;
      set(ctx, 'clan', clan);
      log(ctx, `祠堂扩为${next.name}。`, 'good', 'npc');
      advance(ctx);
    } else if (action === 'absorb') {
      if (n(clan.luck) < 300) {
        notice(ctx, '族运不足');
        return;
      }
      clan.luck = n(clan.luck) - 300;
      const add = 40 + Math.floor(ctx.rng.next() * 80);
      clan.pop = n(clan.pop) + add;
      set(ctx, 'clan', clan);
      set(ctx, 'merit', vn(ctx, 'merit') + 10);
      log(ctx, `族人 +${add}。`, 'good', 'npc');
      advance(ctx);
    } else if (action === 'luck') {
      if (n(clan.luck) < 100) {
        notice(ctx, '族运不足');
        return;
      }
      clan.luck = n(clan.luck) - 100;
      set(ctx, 'clan', clan);
      if (arg(args) === 'shen') set(ctx, 'followers', vn(ctx, 'followers') + 60);
      else set(ctx, 'xiuwei', vn(ctx, 'xiuwei') + 10);
      log(ctx, '族运化作一线助力。', 'good', 'npc');
    } else if (action === 'project') {
      const id = arg(args);
      const row = table<Record<string, unknown>[]>(ctx, 'CLAN_GROWTH').find(
        (item) => item.id === id,
      );
      if (!row) {
        notice(ctx, '没有这个族中项目');
        return;
      }
      const projects = rec(clan.projects);
      const current = rec(projects[id]);
      if (current.left !== undefined || current.done) {
        notice(ctx, current.done ? '这个项目已经建成' : '这个项目已在建');
        return;
      }
      if (!spend(ctx, n(row.cost), '族中项目')) return;
      projects[id] = { left: n(row.months), done: false };
      clan.projects = projects;
      set(ctx, 'clan', clan);
      // 家族项目立项词（增量文本第一批）：三项有定稿，其余沿用原式。
      log(
        ctx,
        String(rec(row.texts).start ?? '') || `族中动工：${String(row.name ?? id)}。`,
        'good',
        'npc',
      );
      advance(ctx);
    } else if (action === 'council') {
      if (!clan.councilPending) {
        notice(ctx, '尚未到五年族议之时');
        return;
      }
      const choice = arg(args);
      if (!['shou', 'jin', 'li'].includes(choice)) {
        notice(ctx, '无此族议方案');
        return;
      }
      clan.elder = choice;
      clan.councilPending = false;
      clan.lastCouncilTurn = ctx.s.meta.turn;
      if (choice === 'shou') {
        clan.luck = n(clan.luck) + 60;
        addMat(ctx, 'lanyouCao', 2);
        log(ctx, '五年族议定策「守旧稳脉」：族运 +60，蓝幽草 ×2。', 'good', 'npc');
      } else if (choice === 'jin') {
        const cap = clanPopCap(clan, ctx.c);
        const curPop = Math.max(0, Math.trunc(n(clan.pop)));
        const addPop = Math.min(30, Math.max(0, cap - curPop));
        clan.pop = curPop + addPop;
        const fameGain = addPop > 0 ? 6 : 10;
        set(ctx, 'fame', vn(ctx, 'fame') + fameGain);
        log(ctx, `五年族议定策「进取拓族」：族人 +${addPop}，声望 +${fameGain}。`, 'good', 'npc');
      } else {
        set(ctx, 'stones', vn(ctx, 'stones') + 300);
        ledger(ctx, 'in', '五年族议', 300);
        clan.luck = Math.max(0, n(clan.luck) - 20);
        log(ctx, '五年族议定策「兴商聚财」：灵石 +300，族运 −20。', 'good', 'npc');
      }
      set(ctx, 'clan', clan);
    }
  }
}
export function doNpc(ctx: CmdCtx, args: unknown[], action: string): void {
  const id = arg(args);
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[id]);
  if (action !== 'meet') {
    const blocked = npcLifeBlockReason(ctx, id);
    if (blocked) {
      notice(ctx, blocked);
      return;
    }
  }
  if (action === 'meet') {
    const unknown = rows<Rows[number]>(ctx, 'NPC_POOL').filter(
      (row) => !rec(npcs[String(row.id)]).met,
    );
    if (!unknown.length) {
      notice(ctx, '都见过了');
      return;
    }
    const fit = unknown.filter((row) => n(row.realm) <= requireCultivate(ctx.s).xRealm + 2);
    const chosen = pick(fit.length ? fit : unknown, ctx.rng.next);
    if (!chosen) return;
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
    npcs[String(chosen.id)] = {
      ...rec(npcs[String(chosen.id)]),
      met: true,
      fav: n(rec(npcs[String(chosen.id)]).fav),
    };
    set(ctx, 'npcs', npcs);
    log(ctx, `遇见${chosen.name}。`, '', 'npc');
  } else if (action === 'answer') {
    const person = rows<Rows[number]>(ctx, 'NPC_POOL').find((row) => row.id === id);
    const option = rec(arr(rec(person?.ask).opts)[integer(args, 1)]);
    if (!option.t) return;
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
    let delta = n(option.fav, 3);
    if (arr(v(ctx).talents).includes('peach')) delta = Math.round(delta * 1.2);
    const before = n(npc.fav);
    npc.fav = clamp(before + delta, 0, 120);
    npc.met = true;
    npcs[id] = npc;
    set(ctx, 'npcs', npcs);
    log(ctx, `${person?.name}记住了你的回答（好感 +${n(npc.fav) - before}）。`, 'good', 'npc');
  } else if (action === 'gift') {
    if (!spend(ctx, 80, '送礼')) {
      notice(ctx, '灵石不足');
      return;
    }
    const delta = 6 + Math.floor(ctx.rng.next() * 7);
    npc.fav = clamp(n(npc.fav) + delta, 0, 120);
    npc.met = true;
    npcs[id] = npc;
    set(ctx, 'npcs', npcs);
    log(ctx, `送礼（好感 +${delta}）。`, 'good', 'npc');
  }
}
export function doTransmission(ctx: CmdCtx, args: unknown[]): void {
  const id = arg(args);
  const opt = arg(args, 1);
  set(ctx, 'pendingTx', null);
  const transmission = rows<Rows[number]>(ctx, 'TRANSMISSIONS').find((row) => row.id === id);
  if (!transmission) return;
  const roll = 1 + Math.floor(ctx.rng.next() * 100);
  const chance = 45 + stat(ctx, 'insight') * 2 + stat(ctx, 'heart') * 1.5;
  if (opt === 'take') {
    set(ctx, 'txScroll', vn(ctx, 'txScroll') + 1);
    const stats = rec(v(ctx).stats);
    stats.insight = clamp(n(stats.insight) + 1, 1, 20);
    set(ctx, 'stats', stats);
    log(ctx, '你拓下碑文。悟性 +1。', 'good', 'npc');
    return;
  }
  if (opt === 'sit') {
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
  }
  if (opt === 'refuse') {
    set(ctx, 'merit', vn(ctx, 'merit') + 20);
    log(ctx, '他没答，只是笑了笑。功德 +20。', 'good', 'npc');
    return;
  }
  if (roll <= chance + (opt === 'sit' ? 25 : opt === 'ask' ? 10 : 0)) {
    const pool = rows<Rows[number]>(ctx, 'GONGFA_EXT').filter(
      (row) => row.tier === transmission.tier && !arr(v(ctx).ownedGongfa).includes(row.id),
    );
    if (pool.length) {
      const gongfa = pick(pool, ctx.rng.next);
      if (gongfa) {
        learnGongfa(ctx, String(gongfa.id));
        log(ctx, `法诀入心——「${gongfa.name}」。`, 'good', 'npc');
      }
    } else log(ctx, '你已领会其中法诀。', '', 'npc');
  } else {
    set(ctx, 'hp', Math.max(1, vn(ctx, 'hp') - Math.round(vn(ctx, 'hpMax') * 0.2)));
    const stats = rec(v(ctx).stats);
    stats.insight = Math.max(1, n(stats.insight) - 1);
    set(ctx, 'stats', stats);
    log(ctx, '强行参悟，气机逆冲，气血二成、悟性 −1。', 'danger', 'npc');
  }
}
export function doVengeance(ctx: CmdCtx, args: unknown[]): void {
  const choice = arg(args);
  const source = String(v(ctx).vengeanceSrc ?? 'person');
  if (choice === 'fight') {
    cmdStartCombat(ctx, { counter: true });
    const combat = rec(v(ctx).combat);
    const foe = rec(combat.foe);
    foe.name =
      source === 'sect'
        ? '宗门执法'
        : source === 'guowei'
          ? '夺位者'
          : String(v(ctx).enemyName ?? foe.name ?? '仇家');
    if (source === 'sect') {
      foe.power = Math.round(n(foe.power) * 1.15);
      foe.hpMax = Math.round(n(foe.hpMax) * 1.15);
      foe.hp = foe.hpMax;
    }
    if (source === 'guowei') foe.power = Math.round(n(foe.power) * 1.1);
    combat.foe = foe;
    combat.isVengeance = source;
    set(ctx, 'combat', combat);
    return;
  }
  const cost = Math.round(vn(ctx, 'stones') * 0.3);
  set(ctx, 'stones', Math.max(0, vn(ctx, 'stones') - cost));
  ledger(ctx, 'out', '了断旧怨', cost);
  if (source === 'guowei') set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) - 10, 0, 100));
  else set(ctx, 'followers', Math.round(vn(ctx, 'followers') * 0.9));
  set(ctx, 'enemy', false);
  set(ctx, 'pendingVengeance', false);
  log(ctx, `你把 ${cost} 块灵石推过去。他收了，什么也没说，走了。`, '', 'npc');
  advance(ctx);
}
export function doNpcCall(ctx: CmdCtx, args: unknown[]): void {
  const call = rec(v(ctx).npcCall);
  if (!call.id) return;
  const choice = arg(args);
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[String(call.id)]);
  set(ctx, 'npcCall', null);
  if (call.kind === 'hurt') {
    if (choice === 'heal') {
      if (n(rec(v(ctx).bag).heal) > 0) {
        const bag = rec(v(ctx).bag);
        bag.heal = n(bag.heal) - 1;
        set(ctx, 'bag', bag);
      } else if (vn(ctx, 'stones') >= 300) {
        set(ctx, 'stones', vn(ctx, 'stones') - 300);
        ledger(ctx, 'out', '抓药', 300);
      } else {
        set(ctx, 'npcCall', call);
        notice(ctx, '灵石不足');
        return;
      }
      npc.fav = clamp(n(npc.fav) + 14, 0, 120);
      npc.injured = false;
      set(ctx, 'merit', vn(ctx, 'merit') + 12);
    } else {
      npc.fav = Math.max(0, n(npc.fav) - 12);
      npc.injured = true;
      set(ctx, 'karma', vn(ctx, 'karma') + 6);
    }
  } else {
    npc.fav = clamp(n(npc.fav) + (choice === 'guard' ? 18 : 2), 0, 120);
    set(ctx, 'insightXp', vn(ctx, 'insightXp') + (choice === 'guard' ? 20 : 0));
  }
  npcs[String(call.id)] = npc;
  set(ctx, 'npcs', npcs);
  log(ctx, '故人的事已了结。', '', 'npc');
}
export function doFavor(ctx: CmdCtx): void {
  const pending = rec(v(ctx).favorPending);
  if (!pending.to) {
    notice(ctx, '此刻无人可援');
    return;
  }
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[String(pending.to)]);
  npc.fav = clamp(n(npc.fav) + 4, 0, 120);
  npcs[String(pending.to)] = npc;
  set(ctx, 'npcs', npcs);
  set(ctx, 'favorPending', null);
  log(ctx, '人情已还。', 'good', 'npc');
}
export function doHookPay(ctx: CmdCtx): void {
  const hook = rec(v(ctx).hookPending);
  if (!hook.from) {
    notice(ctx, '没有未了之事');
    return;
  }
  const cost = Math.max(1, Math.round(vn(ctx, 'stones') * 0.1));
  if (!spend(ctx, cost, '偿还人情')) return;
  set(ctx, 'hookPending', null);
  log(ctx, `你以 ${cost} 灵石了断这段人情。`, '', 'npc');
}

/**
 * 因果钩「接受/拒绝」结算（do_hook accept|refuse）。
 *
 * 到期的因果钩（`hookPending`，由 rules/hook-draw.ts 送到玩家面前）到此了断：
 * - accept：兑现 `claim.effect`（修为/寿元/业力/名声/功德/气血的代价，或 `die`/`takeGuowei` 终局）；
 * - refuse：兑现 `claim.refuse`（业力/气血代价 + 一条 `HOOK_DEBUFF`，按既有 `hasDebuff` 读侧
 *   期望的形状写 `refused` / `refuseDebuff`），因果并未了结，只是延后。
 * 两条路都把该钩标记 `settled` 并清空 `hookPending`。
 */
export function doHook(ctx: CmdCtx, args: unknown[]): void {
  const choice = arg(args);
  const pending = rec(v(ctx).hookPending);
  const id = String(pending.id ?? '');
  if (!id) {
    notice(ctx, '没有未了之事');
    return;
  }
  const row = rows<Rows[number]>(ctx, 'HOOKS').find((value) => value.id === id);
  const claim = rec(row?.claim);
  const wasOverdue = pending.overdue === true;
  if (choice === 'accept') {
    applyHookEffect(ctx, rec(claim.effect), String(claim.text ?? ''));
  } else {
    const refuse = rec(claim.refuse);
    applyHookEffect(ctx, refuse, '');
    if (refuse.debuff) {
      const hooks = arr(v(ctx).hooks).map(rec);
      const index = hooks.findIndex((hook) => hook.id === id);
      if (index >= 0) {
        hooks[index] = { ...hooks[index], refused: true, refuseDebuff: String(refuse.debuff) };
        set(ctx, 'hooks', hooks);
      }
    }
    log(ctx, '你退了半步。可欠下的东西并不会因此消失。', 'danger', 'npc');
  }
  markHookSettled(ctx, id, wasOverdue);
  if (ctx.s.meta.phase !== 'over') set(ctx, 'hookPending', null);
}

/** 把某条因果钩标记为已了结（accept/refuse 两条路共用）。 */
function markHookSettled(ctx: CmdCtx, id: string, overdue: boolean): void {
  const hooks = arr(v(ctx).hooks).map(rec);
  const index = hooks.findIndex((hook) => hook.id === id);
  if (index >= 0) {
    hooks[index] = { ...hooks[index], settled: true, done: true, overdue };
    set(ctx, 'hooks', hooks);
  }
}

/**
 * 因果钩效果结算：覆盖内容表 `claim.effect` / `claim.refuse` 实际用到的键。
 * 复用 `applyEffect` 处理通用键（karma / merit / fame / hpPct）；其余键本地兑现。
 * 返回 true 表示此效果使角色身死（`die`），调用方据此不清 `hookPending`（已进 ending）。
 */
function applyHookEffect(ctx: CmdCtx, effect: Record<string, unknown>, text: string): void {
  applyEffect(ctx, effect);
  // xiuweiPct：抽走一成修为（仙道当前境进度）。
  if (n(effect.xiuweiPct)) {
    const c = requireCultivate(ctx.s);
    const loss = Math.round(n(c.xiuwei) * n(effect.xiuweiPct));
    c.xiuwei = Math.max(0, n(c.xiuwei) - Math.abs(loss));
    log(ctx, `修为被抽走 ${Math.abs(loss)}。`, 'danger', 'npc');
  }
  // lifePct：削减寿元上限（因果讨的是寿数，不是气血）。
  if (n(effect.lifePct)) {
    const c = requireCultivate(ctx.s);
    const loss = Math.round(n(c.lifeMax) * Math.abs(n(effect.lifePct)));
    c.lifeMax = Math.max(20, n(c.lifeMax) - loss);
    log(ctx, `寿元上限折了 ${loss} 年。`, 'danger', 'npc');
  }
  // takeGuowei：宗门收回果位。
  if (effect.takeGuowei === true) {
    set(ctx, 'guowei', null);
    log(ctx, '果位归了宗门。你两手空空，站在原地。', 'danger', 'npc');
  }
  // die：因果了结即身死（如「道化」）。
  if (effect.die) {
    set(ctx, 'endingId', 'daohua');
    ctx.s.meta.phase = 'over';
    set(ctx, 'deathReason', String(effect.die));
    log(ctx, String(effect.die), 'danger', 'story');
  }
  if (text) log(ctx, text, '', 'npc');
}
export function doPayDebt(ctx: CmdCtx): void {
  const debt = vn(ctx, 'debt');
  const arrears = vn(ctx, 'arrears');
  if (debt <= 0 && arrears <= 0) {
    notice(ctx, '并无亏欠');
    return;
  }
  // 每单位欠账折 60 灵石，向上取整。
  const cost = Math.max(60, Math.round((debt + arrears) * 60));
  if (!spend(ctx, cost, '还清人情')) {
    notice(ctx, '灵石不足，还得再攒些');
    return;
  }
  set(ctx, 'arrears', 0);
  set(ctx, 'debt', 0);
  log(ctx, `你散去 ${cost} 灵石，把欠下的人情一一补上。行走时腰杆直了几分。`, 'good', 'npc');
}
