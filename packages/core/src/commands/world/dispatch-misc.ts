// 世界动作分发·misc 域（从 dispatch.ts 拆出；神道/人事域已分别下沉 dispatch-shen / dispatch-relations）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, recalcCaps, syncLifeBonus, table } from '../../rules/cultivate.ts';
import {
  advance,
  applyEffect,
  arr,
  bump,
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
import { cmdBreakPhase, cmdChooseBreakDestiny } from '../cultivate/index.ts';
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
import { cmdCaveHarvest, cmdCavePlant } from './cave.ts';
import { setDaotraceMain, setDaotraceSub } from '../../rules/daotrace.ts';
import { rows, arg, integer, maybeAcquireSpirit, usePill } from './handlers.ts';
import type { Rows } from './handlers.ts';
import { dispatchRelations } from './dispatch-relations.ts';
import { dispatchShen } from './dispatch-shen.ts';

export function dispatchMisc(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  if (dispatchShen(ctx, name, values)) return true;
  if (dispatchRelations(ctx, name, values)) return true;

  switch (name) {
    case 'do_breakphase':
      cmdBreakPhase(ctx, values);
      return true;
    case 'do_breakdestiny':
      cmdChooseBreakDestiny(ctx, {
        id: String(values[0] ?? ''),
        ...(values[1] === 'shen' || values[1] === 'xian' ? { path: values[1] } : {}),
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
    case 'do_claim':
    case 'do_retry':
      ctx.emit({ type: 'notice', text: '此刻没有可处理之事' });
      return true;
  }
  return false;
}
