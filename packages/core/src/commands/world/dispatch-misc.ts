// 世界动作分发·misc 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, followLimit, recalcCaps, syncLifeBonus, table } from '../../rules/cultivate.ts';
import { fateMul } from '../../rules/fate.ts';
import {
  advance,
  applyEffect,
  arr,
  bump,
  hasShen,
  ledger,
  log,
  n,
  notice,
  rec,
  set,
  spend,
  stat,
  v,
  vn,
} from '../../rules/world.ts';
import { cmdExplore, cmdIndustry, cmdUseArt } from './misc.ts';
import { doVow, doVowPay, doVowPick } from './vows.ts';
import { cmdChooseBreakDestiny } from '../cultivate/index.ts';
import { cmdBreakXian } from '../cultivate/index.ts';
import { cmdXiangQi } from '../cultivate/index.ts';
import {
  addAuctionItem,
  bidAuction,
  openAuction,
  removeAuctionItem,
  setAuctionFloor,
  startAuction,
} from '../../rules/auction.ts';
import {
  cmdBenmingAdvance,
  cmdBenmingDomain,
  cmdBenmingForge,
  cmdBenmingName,
  cmdBenmingPath,
  cmdBenmingRepair,
  cmdBenmingTemper,
  cmdBenmingTrial,
} from './companions.ts';
import {
  cmdDiscipleAdd,
  cmdDiscipleBetray,
  cmdDiscipleGraduate,
  cmdDiscipleSend,
  cmdDiscipleStay,
  cmdDiscipleTeach,
  cmdMasterTaken,
  cmdSchoolFound,
  cmdSchoolLecture,
  cmdSchoolMove,
  cmdSchoolRule,
} from './relations.ts';
import { cmdCaveHarvest, cmdCavePlant } from './cave.ts';
import { setDaotraceMain, setDaotraceSub } from '../../rules/daotrace.ts';
import {
  rows,
  arg,
  integer,
  maybeAcquireSpirit,
  learnSkill,
  usePill,
  doSect,
  doNpc,
  doTransmission,
  doVengeance,
  doEncounter,
  doShinto,
} from './handlers.ts';
import type { Rows } from './handlers.ts';
import { doShenOrder } from './world.ts';
import { cmdShenClaim, cmdShenEnter, cmdShenExit } from './shendomain.ts';
import { cmdShenTrib } from './shenfaith-trib.ts';
import { cmdTianjiang } from './tianjiang.ts';

export function dispatchMisc(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_breakphase':
      cmdBreakXian(ctx);
      return true;
    case 'do_breakdestiny':
      cmdChooseBreakDestiny(ctx, { id: String(values[0] ?? '') });
      return true;
    case 'do_tianjiang':
      cmdTianjiang(ctx, { action: String(values[0] ?? 'grant'), id: arg(values, 1) });
      return true;
    case 'do_vow':
      doVow(ctx);
      return true;
    case 'do_vowpick':
      doVowPick(ctx, values);
      return true;
    case 'do_vowpay':
      doVowPay(ctx);
      return true;
    case 'do_xiangqi':
      cmdXiangQi(ctx, {
        amount: arg(values) === 'max' ? 'max' : Number(values[0] ?? values[0] ?? 0),
      });
      return true;
    case 'do_plant':
      cmdCavePlant(ctx, { plantId: arg(values), n: integer(values, 1, 1) });
      return true;
    case 'do_harvest':
      cmdCaveHarvest(ctx);
      return true;
    case 'do_daotrace_main':
      setDaotraceMain(ctx, arg(values));
      return true;
    case 'do_daotrace_sub':
      setDaotraceSub(ctx, arg(values));
      return true;
    case 'do_bmforge':
      cmdBenmingForge(ctx, {
        form: arg(values),
        el: arg(values, 1),
        name: arg(values, 2) || undefined,
      });
      return true;
    case 'do_bmadv':
      cmdBenmingAdvance(ctx);
      return true;
    case 'do_bmpath':
      cmdBenmingPath(ctx, { path: arg(values) });
      return true;
    case 'do_bmtemper':
      cmdBenmingTemper(ctx);
      return true;
    case 'do_bmdomain':
      cmdBenmingDomain(ctx);
      return true;
    case 'do_bmtrial':
      cmdBenmingTrial(ctx);
      return true;
    case 'do_bmrepair':
      cmdBenmingRepair(ctx);
      return true;
    case 'do_bmname':
      cmdBenmingName(ctx, { name: arg(values) });
      return true;
    case 'do_useart':
      cmdUseArt(ctx, { id: arg(values) });
      return true;
    case 'do_xing':
      cmdExplore(ctx, { where: arg(values) });
      return true;
    case 'do_ind':
      cmdIndustry(ctx, { id: arg(values), direction: arg(values, 1) });
      return true;
    case 'do_aucopen':
      openAuction(ctx);
      return true;
    case 'do_aucfloor':
      setAuctionFloor(ctx, arg(values));
      return true;
    case 'do_aucadd':
      addAuctionItem(ctx, arg(values), arg(values, 1), arg(values, 2));
      return true;
    case 'do_aucdel':
      removeAuctionItem(ctx, Number(values[0]));
      return true;
    case 'do_aucbid':
      bidAuction(ctx, Number(values[0]));
      return true;
    case 'do_aucgo':
      startAuction(ctx);
      if (!ctx.isolateWorld) maybeAcquireSpirit(ctx, 'auction', 0.1);
      return true;
    case 'do_setgf': {
      const id = arg(values);
      const g = rows<Rows[number]>(ctx, 'GONGFA').find((row) => row.id === id);
      if (!g || g.role === 'fa' || !arr(v(ctx).ownedGongfa).includes(id)) return true;
      const c = requireCultivate(ctx.s);
      if (c.gongfa[0] !== id) bump(ctx, 'gfChanged');
      const caps = rec(table<Record<string, unknown>>(ctx, 'DAOGONG_CAP'));
      const cap = rec(caps[String(g.tier)]);
      c.gongfa[0] = id;
      c.daogong = id;
      set(ctx, 'topGongfaTier', ['huang', 'xuan', 'di', 'tian', 'xian'].indexOf(String(g.tier)));
      log(ctx, `改修《${g.name}》为道基（修炼功法）。`, '', 'cult');
      if (n(cap.cap) < c.xRealm)
        log(
          ctx,
          `此功法只供得起${cap.to}，你已在更远处——路被这篇法诀重新钉死了。`,
          'danger',
          'combat',
        );
      recalcCaps(ctx, true);
      syncLifeBonus(ctx);
      advance(ctx);
      return true;
    }
    case 'do_use': {
      const id = arg(values);
      const bag = rec(v(ctx).bag);
      if (n(bag[id]) < 1) {
        notice(ctx, '没有此物');
        return true;
      }
      const item = [
        ...rows<Rows[number]>(ctx, 'SHOP'),
        ...rows<Rows[number]>(ctx, 'PILL_EXT'),
      ].find((row) => row.id === id);
      if (!item || item.cat === 'mat' || item.type === 'mat') {
        notice(ctx, '无法使用');
        return true;
      }
      bag[id] = n(bag[id]) - 1;
      set(ctx, 'bag', bag);
      bump(ctx, 'pillUsed');
      set(ctx, 'pillThisMonth', true);
      const note = usePill(ctx, item);
      log(ctx, `用了${item.name}：${note}。`, 'good', 'misc');
      return true;
    }
    case 'do_free': {
      const text = arg(values);
      advance(ctx);
      if (ctx.s.meta.phase !== 'play') return true;
      const intents = rows<Rows[number]>(ctx, 'INTENTS');
      let best: Rows[number] | null = null;
      let score = 0;
      for (const intent of intents)
        for (const key of arr(intent.keys).map(String)) {
          const at = text.indexOf(key);
          if (at >= 0) {
            const value = key.length * 10 + (at === 0 ? 6 : 0);
            if (value > score) {
              score = value;
              best = intent;
            }
          }
        }
      if (!best) {
        log(ctx, `你${text}。`, '', 'story');
        return true;
      }
      const outs = arr(best.outs)
        .map(rec)
        .filter((out) => out.minT == null || requireCultivate(ctx.s).xRealm >= n(out.minT));
      const total = outs.reduce((sum, out) => sum + n(out.w, 1), 0);
      let roll = ctx.rng.next() * total;
      const chosen =
        outs.find((out) => {
          roll -= n(out.w, 1);
          return roll <= 0;
        }) ?? outs[outs.length - 1];
      if (!chosen) return true;
      const notes = applyEffect(ctx, rec(chosen.eff));
      log(
        ctx,
        `${chosen.text ?? '事已了结'}${notes.length ? `（${notes.join('，')}）` : ''}`,
        String(chosen.cls ?? '') as '' | 'good' | 'danger',
        'story',
      );
      return true;
    }
    case 'do_rest': {
      const count = clamp(integer(values, 0, 1), 1, 12);
      for (let i = 0; i < count; i++) {
        advance(ctx);
        if (ctx.s.meta.phase !== 'play') break;
      }
      log(
        ctx,
        `静养 ${count} 月，气血复至 ${Math.round(vn(ctx, 'hp'))}/${Math.round(vn(ctx, 'hpMax'))}。`,
        '',
        'story',
      );
      return true;
    }
    case 'do_upqi': {
      const up = Math.max(integer([vn(ctx, 'lingqiUp')]), integer([vn(ctx, 'lingqi')]));
      const cost = (up + 1) * 800;
      if (up >= rows(ctx, 'LINGQI').length - 1 || !spend(ctx, cost, '灵脉升档')) {
        notice(ctx, '灵石不足');
        return true;
      }
      set(ctx, 'lingqiUp', up + 1);
      set(ctx, 'lingqi', up + 1);
      log(ctx, `灵脉升至${rows<Rows[number]>(ctx, 'LINGQI')[up + 1]?.name}。`, 'good', 'trade');
      advance(ctx);
      return true;
    }
    case 'do_buildfac': {
      const id = arg(values);
      if (!rows<Rows[number]>(ctx, 'CRAFT_ARTS').some((row) => row.id === id)) return true;
      const cave = rec(v(ctx).cave);
      const facilities = rec(cave.facilities);
      if (facilities[id] || !spend(ctx, 800, '兴建作坊')) return true;
      facilities[id] = 1;
      cave.facilities = facilities;
      set(ctx, 'cave', cave);
      log(ctx, '洞府里多了一间作坊。', 'good', 'craft');
      advance(ctx);
      return true;
    }
    case 'do_repair':
      if (vn(ctx, 'xianghuo') < 300) {
        notice(ctx, '香火不足');
        return true;
      }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 300);
      set(ctx, 'templeBroken', false);
      log(ctx, '塑像重修，庙墙补齐。', 'good', 'craft');
      advance(ctx);
      return true;
    case 'do_dart': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'DIVINE_ARTIFACTS').find((row) => row.id === id);
      if (!item) return true;
      const arts = rec(v(ctx).dArt);
      const level = n(arts[id]);
      if (level >= n(item.max)) {
        notice(ctx, '已至顶');
        return true;
      }
      const price = Math.round(n(item.price) * Math.pow(1.6, level));
      if (!spend(ctx, price, '请神器')) {
        notice(ctx, '灵石不足');
        return true;
      }
      arts[id] = level + 1;
      set(ctx, 'dArt', arts);
      log(ctx, `请回${item.name}（${level + 1} 级）。`, 'good', 'trade');
      return true;
    }
    case 'do_votc': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'VOTIVE_ITEMS').find((row) => row.id === id);
      if (!item || vn(ctx, 'xianghuo') < n(item.xianghuo) || vn(ctx, 'stones') < n(item.stones)) {
        notice(ctx, '本钱不足');
        return true;
      }
      const stock = rec(v(ctx).votive);
      for (const [key, count] of Object.entries(rec(item.mats)))
        if (n(stock[key]) < n(count)) {
          notice(ctx, '缺料');
          return true;
        }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - n(item.xianghuo));
      set(ctx, 'stones', vn(ctx, 'stones') - n(item.stones));
      for (const [key, count] of Object.entries(rec(item.mats)))
        stock[key] = n(stock[key]) - n(count);
      stock[id] = n(stock[id]) + n(item.out, 1);
      set(ctx, 'votive', stock);
      set(ctx, 'votMade', vn(ctx, 'votMade') + 1);
      log(ctx, `开炉制成 ${item.name}。`, 'good', 'craft');
      return true;
    }
    case 'do_vots': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'VOTIVE_ITEMS').find((row) => row.id === id);
      const stock = rec(v(ctx).votive);
      if (!item || n(stock[id]) < 1) {
        notice(ctx, '仓里没有');
        return true;
      }
      stock[id] = n(stock[id]) - 1;
      set(ctx, 'votive', stock);
      set(ctx, 'stones', vn(ctx, 'stones') + n(item.price));
      ledger(ctx, 'in', '愿物', n(item.price));
      set(ctx, 'votSold', vn(ctx, 'votSold') + 1);
      set(ctx, 'fame', vn(ctx, 'fame') + 1);
      log(ctx, `香客请走${item.name}，得灵石 ${item.price}。`, 'good', 'trade');
      return true;
    }
    case 'do_miaochan': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'MIAO_UP').find((row) => row.id === id);
      const upgrades = rec(v(ctx).miaoUp);
      if (
        !item ||
        n(upgrades[id]) >= n(item.max) ||
        !spend(ctx, n(item.price), String(item.name))
      ) {
        notice(ctx, '灵石不足');
        return true;
      }
      upgrades[id] = n(upgrades[id]) + 1;
      set(ctx, 'miaoUp', upgrades);
      log(ctx, `庙市置办「${item.name}」。`, 'good', 'trade');
      return true;
    }
    case 'do_exch':
      doShinto(ctx, values, 'exchange');
      return true;
    case 'do_libb':
      doSect(ctx, values, 'lib');
      return true;
    case 'do_libskill': {
      const id = arg(values);
      const skill = rows<Rows[number]>(ctx, 'SKILLS').find((row) => row.id === id);
      const sect = rec(v(ctx).sect);
      const price = n(table<Record<string, number>>(ctx, 'SKILL_PRICE')[String(skill?.lvl)]);
      if (!skill || n(sect.contrib) < price || arr(v(ctx).skillsKnown).includes(id)) {
        notice(ctx, '贡献不足');
        return true;
      }
      sect.contrib = n(sect.contrib) - price;
      set(ctx, 'sect', sect);
      learnSkill(ctx, id);
      log(ctx, `学得术法「${skill.name}」。`, 'good', 'npc');
      advance(ctx);
      return true;
    }
    case 'do_dpadd':
      cmdDiscipleAdd(ctx, { id: arg(values) });
      return true;
    case 'do_dpmaster':
      cmdMasterTaken(ctx, { id: arg(values) });
      return true;
    case 'do_dpteach':
      cmdDiscipleTeach(ctx, { id: arg(values) });
      return true;
    case 'do_dpgrad':
      cmdDiscipleGraduate(ctx, { id: arg(values) });
      return true;
    case 'do_dpbetray':
      cmdDiscipleBetray(ctx, { id: arg(values) });
      return true;
    case 'do_dpstay':
      cmdDiscipleStay(ctx, { id: arg(values), stay: true });
      return true;
    case 'do_dpunstay':
      cmdDiscipleStay(ctx, { id: arg(values), stay: false });
      return true;
    case 'do_dpsend':
      cmdDiscipleSend(ctx, { id: arg(values) });
      return true;
    case 'do_schfound':
      cmdSchoolFound(ctx, { ruleId: arg(values), name: arg(values, 1) || undefined });
      return true;
    case 'do_schlecture':
      cmdSchoolLecture(ctx);
      return true;
    case 'do_schrule':
      cmdSchoolRule(ctx, { id: arg(values) });
      return true;
    case 'do_schmove':
      cmdSchoolMove(ctx);
      return true;
    case 'do_meetnp':
      doNpc(ctx, values, 'meet');
      return true;
    case 'do_ask':
      return true;
    case 'do_iaans':
      doNpc(ctx, values, 'answer');
      return true;
    case 'do_ia':
      doNpc(ctx, values, arg(values, 1) === 'gift' ? 'gift' : 'answer');
      return true;
    case 'do_enc':
      doEncounter(ctx, values);
      return true;
    case 'do_gate':
      doShinto(ctx, values, 'gate');
      return true;
    case 'do_lu':
      doShinto(ctx, values, 'lu');
      return true;
    case 'do_yin':
      doShinto(ctx, values, 'yin');
      return true;
    case 'do_st':
      doShinto(ctx, values, 'shentong');
      return true;
    case 'do_zhenjun':
      doShinto(ctx, values, 'zhenjun');
      return true;
case 'do_shenord':
      doShenOrder(ctx, values.slice(1), arg(values, 0));
      return true;
    case 'do_shenenter':
      cmdShenEnter(ctx);
      return true;
    case 'do_shenexit':
      cmdShenExit(ctx);
      return true;
    case 'do_shenclaim':
      cmdShenClaim(ctx);
      return true;
    case 'do_shentrib':
      cmdShenTrib(ctx, { kind: arg(values, 1) || arg(values) });
      return true;
    case 'do_anchor': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'ANCHOR_TYPES').find((row) => row.id === id);
      if (!item || !spend(ctx, n(item.fixStones), '维护' + String(item.name))) {
        notice(ctx, '灵石不足');
        return true;
      }
      const anchors = rec(v(ctx).anchors);
      anchors[id] = 1;
      set(ctx, 'anchors', anchors);
      log(ctx, `维护${item.name}，周期重计。`, 'good', 'story');
      return true;
    }
    case 'do_xs': {
      if (!hasShen(ctx)) {
        notice(ctx, '显圣唯神道可用');
        return true;
      }
      const level = arg(values);
      const spec = (
        {
          small: { cost: 50, chance: 0.75, followers: 20, range: 80, piety: 0.1 },
          mid: { cost: 200, chance: 0.6, followers: 120, range: 380, piety: 0.1 },
          big: { cost: 1000, chance: 0.42, followers: 600, range: 1400, piety: 0.2 },
        } as Record<
          string,
          { cost: number; chance: number; followers: number; range: number; piety: number }
        >
      )[level];
      if (!spec) {
        notice(ctx, '显圣规格无效');
        return true;
      }
      const upgrades = rec(v(ctx).miaoUp);
      const arts = rec(v(ctx).dArt);
      const mirrorCut = clamp(n(arts.mirror) * 0.08, 0, 0.6);
      const baseCost = Math.round(spec.cost * (n(upgrades.ling) > 0 ? 0.8 : 1) * (1 - mirrorCut));
      const pre = rec(v(ctx).preBuff);
      const free = !!pre.freeXiansheng;
      const cost = free ? 0 : baseCost;
      if (vn(ctx, 'xianghuo') < cost) {
        notice(ctx, '香火不足');
        return true;
      }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - cost);
      if (free) {
        pre.freeXiansheng = false;
        set(ctx, 'preBuff', pre);
        log(ctx, '祈雨符箓化作青烟，此次显圣不耗香火。', 'good');
      }
      advance(ctx);
      if (ctx.s.meta.phase !== 'play') return true;
      const cultivate = requireCultivate(ctx.s);
      const chance = clamp(
        spec.chance +
          stat(ctx, 'fate') * 0.015 +
          (arr(v(ctx).benmingQuanbing).length > 0 ? 0.05 : 0),
        0.15,
        0.95,
      );
      if (ctx.rng.next() < chance) {
        const limit = followLimit(ctx, cultivate);
        const scale = Math.max(1, limit / 3450);
        const raw = Math.round(
          (spec.followers + Math.floor(ctx.rng.next() * spec.range) + 1) *
            scale *
            (1 + n(arts.staff) * 0.2) *
            fateMul(v(ctx), 'xs'),
        );
        const before = vn(ctx, 'followers');
        const gain = Math.max(0, Math.min(limit, before + raw) - before);
        set(ctx, 'followers', before + gain);
        set(ctx, 'piety', Math.min(2, vn(ctx, 'piety') + spec.piety));
        set(ctx, 'renGong', vn(ctx, 'renGong') + 220);
        log(ctx, `显圣灵验，信众 +${gain}`, 'good');
      } else {
        set(ctx, 'piety', Math.max(0.5, vn(ctx, 'piety') - 0.2));
        set(ctx, 'renGong', vn(ctx, 'renGong') + 60);
        log(ctx, '神迹未显，虔诚 -0.2', 'danger');
      }
      return true;
    }
    case 'do_ritualDo':
      advance(ctx);
      if (ctx.rng.next() < 0.12) {
        const anchors = rec(v(ctx).anchors);
        anchors.ren = Math.min(n(anchors.ren), 0.5);
        set(ctx, 'anchors', anchors);
        set(ctx, 'hp', Math.round(vn(ctx, 'hp') * 0.7));
        const stats = rec(v(ctx).stats);
        stats.heart = Math.max(1, n(stats.heart) - 1);
        set(ctx, 'stats', stats);
        log(ctx, '法事为外人所扰，立断一锚，气血 −30%，道心 −1。', 'danger', 'story');
      } else {
        const anchors = rec(v(ctx).anchors);
        anchors.yi = 1;
        set(ctx, 'anchors', anchors);
        log(ctx, '法事如期举行，仪锚复固。', 'good', 'story');
      }
      return true;
    case 'do_qb': {
      const name = decodeURIComponent(arg(values));
      const list = arr(v(ctx).benmingQuanbing);
      list.push(name);
      set(ctx, 'benmingQuanbing', list);
      log(ctx, `得本命权柄：${name}`, 'good', 'story');
      advance(ctx);
      return true;
    }
    case 'do_preach':
      advance(ctx);
      if (ctx.s.meta.phase !== 'play') return true;
      set(ctx, 'followers', vn(ctx, 'followers') + 20);
      set(ctx, 'fame', vn(ctx, 'fame') + 2);
      log(ctx, '你讲了一篇常法，信众 +20，声望 +2。', 'good', 'story');
      return true;
    case 'do_zifu': {
      const c = requireCultivate(ctx.s);
      if (c.xRealm !== 3) return true;
      const gates = ['升阳关', '蒙昧关', '幻想关'];
      const gate = gates[clamp(c.xStage, 0, 2)] ?? gates[2];
      const rate = clamp(
        0.55 + stat(ctx, 'heart') * 0.02 + stat(ctx, 'insight') * 0.012 - c.xStage * 0.06,
        0.15,
        0.9,
      );
      if (ctx.rng.next() < rate) {
        c.xiuwei = 0;
        if (c.xStage >= 2) {
          c.xRealm = 4;
          c.xStage = 0;
          c.lifeMax = n(rows<Rows[number]>(ctx, 'XIAN_REALMS')[4]?.life);
          recalcCaps(ctx, true);
        } else c.xStage += 1;
        log(ctx, `渡过${gate}，晋入${c.xRealm === 4 ? '金丹' : '紫府下一关'}。`, 'good', 'story');
      } else {
        c.xiuwei =
          c.xStage >= 2 ? 0 : Math.round(n(rows<Rows[number]>(ctx, 'XIAN_REALMS')[3]?.need) * 0.5);
        log(ctx, `${gate}未渡，修为跌半。`, 'danger', 'story');
      }
      advance(ctx);
      return true;
    }
    case 'do_gw': {
      const kind = arg(values);
      if (!v(ctx).guowei) {
        notice(ctx, '尚无果位可经营');
        return true;
      }
      if (kind === 'fayi') {
        const stamp = ctx.s.meta.year * 12 + ctx.s.meta.month;
        const months = rec(v(ctx).gwMonth);
        if (n(months.fayi) === stamp) return true;
        if (!spend(ctx, 500, '果位法仪')) return true;
        months.fayi = stamp;
        set(ctx, 'gwMonth', months);
        set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) + 8, 0, 100));
        log(ctx, '你设坛行法仪，告天地此位有人主掌。果位稳固 +8。', 'good', 'combat');
      } else if (kind === 'xianxing') {
        if (hasShen(ctx)) {
          if (vn(ctx, 'xianghuo') < 300) return true;
          set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 300);
        } else {
          if (vn(ctx, 'merit') < 40) return true;
          set(ctx, 'merit', vn(ctx, 'merit') - 40);
        }
        set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) + 5, 0, 100));
        log(ctx, '你显圣于一方，凡人重新记起这一位的主名。果位稳固 +5。', 'good', 'misc');
      } else {
        set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) + 3, 0, 100));
        set(ctx, 'gwRiskBoost', n(v(ctx).gwRiskBoost) + 0.1);
        log(
          ctx,
          '你向凡人布道显灵，名声越响，盯着这个位子的人越多。果位稳固 +3（此后更易被觊觎）。',
          '',
          'combat',
        );
      }
      return true;
    }
    case 'do_tx':
      doTransmission(ctx, values);
      return true;
    case 'do_veng':
      doVengeance(ctx, values);
      return true;
    case 'do_claim':
    case 'do_retry':
      ctx.emit({ type: 'notice', text: '此刻没有可处理之事' });
      return true;
  }
  return false;
}
