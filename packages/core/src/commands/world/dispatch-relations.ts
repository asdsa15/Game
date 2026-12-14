// 世界动作分发·师徒/道统/NPC/藏经/奇遇域（从 dispatch-misc.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { table } from '../../rules/cultivate.ts';
import { advance, arr, log, n, notice, rec, set, v } from '../../rules/world.ts';
import {
  arg,
  doEncounter,
  doNpc,
  doSect,
  doTransmission,
  doVengeance,
  learnSkill,
  rows,
} from './handlers.ts';
import type { Rows } from './handlers.ts';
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
import { cmdNpcLife } from './npc-life.ts';

export function dispatchRelations(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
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
    case 'do_npclife':
      cmdNpcLife(ctx, { action: arg(values) || 'sync' });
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
    case 'do_tx':
      doTransmission(ctx, values);
      return true;
    case 'do_veng':
      doVengeance(ctx, values);
      return true;
    default:
      return false;
  }
}
