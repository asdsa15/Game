// 世界动作分发·神道与果位域（从 dispatch-misc.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, followLimit } from '../../rules/cultivate.ts';
import { fateMul } from '../../rules/fate.ts';
import {
  advance,
  arr,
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
import { cmdXiangQi } from '../cultivate/index.ts';
import { arg, doShinto, rows } from './handlers.ts';
import type { Rows } from './handlers.ts';
import { cmdShenClaim, cmdShenEnter, cmdShenExit } from './shendomain.ts';
import { cmdShenTrib } from './shenfaith-trib.ts';
import { cmdTianjiang } from './tianjiang.ts';
import { doVow, doVowPay, doVowPick } from './vows.ts';
import { doShenOrder } from './world.ts';
import { cmdXiesi, cmdYinsi } from '../../rules/orthodoxy.ts';

export function dispatchShen(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_tianjiang':
      cmdTianjiang(ctx, { action: String(values[0] ?? 'grant'), id: arg(values, 1) });
      return true;
    case 'do_xiesi':
      cmdXiesi(ctx, arg(values));
      return true;
    case 'do_yinsi':
      cmdYinsi(ctx, arg(values));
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
        amount: arg(values) === 'max' ? 'max' : Number(values[0] ?? 0),
      });
      return true;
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
      const qbName = decodeURIComponent(arg(values));
      const list = arr(v(ctx).benmingQuanbing);
      list.push(qbName);
      set(ctx, 'benmingQuanbing', list);
      log(ctx, `得本命权柄：${qbName}`, 'good', 'story');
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
    default:
      return false;
  }
}
