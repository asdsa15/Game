import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { hasShen, log, n, rec, set, vn } from '../../rules/world.ts';
import { shenOrderPerks } from '../../rules/shenorder.ts';
import {
  TIANJIANG_SLOTS,
  dutyRowForOffice,
  rosterRowById,
  setTianjiangDutyIds,
  setTianjiangIds,
  tianjiangDutyIds,
  tianjiangDutySlots,
  tianjiangIds,
  tianjiangRow,
} from '../../rules/tianjiang.ts';

/**
 * W6-3 天将敕封：`do_tianjiang <grant|revoke> <id>`。
 *
 * - grant：需神道之身；扣香火与功德（司刑在任时香火 −20%）；已封满 3 位则拒绝；同一将不可重复封；
 * - revoke：解封一位，不返还香火（敕封是消耗，不是租借）。
 *
 * Feat-3 四司差事：`do_tianjiang <duty|unduty> <僚属 id>`。
 * 位阶 1/3/5 各开一席；同一司只容一员当值；月供由 `settleTianjiangMonth` 扣除。
 *
 * 每日/每月供养由 `settleTianjiangMonth` 在月结里扣，香火不继者自归天界。
 */
export const cmdTianjiang: Command<{ action?: string; id?: string }> = (ctx, args) => {
  requirePlay(ctx);
  const action = String(args?.action ?? 'grant');
  const id = String(args?.id ?? '');
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '须指明哪一部天将');

  if (action === 'duty' || action === 'unduty') {
    const officer = rosterRowById(ctx.c, id);
    if (!officer) throw new CoreError('COMMAND_PRECONDITION', `四司名录无此僚属：${id}`);
    const office = String(officer.office ?? '');
    const duty = dutyRowForOffice(ctx.c, office);
    if (!duty) throw new CoreError('COMMAND_PRECONDITION', `${office}暂无可领差事`);
    const current = tianjiangDutyIds(ctx);
    const sameOffice = current.filter((item) => {
      const row = rosterRowById(ctx.c, item);
      return String(row?.office ?? '') === office;
    });
    if (action === 'unduty') {
      if (!current.includes(id)) throw new CoreError('COMMAND_PRECONDITION', '此员未领差事');
      setTianjiangDutyIds(
        ctx,
        current.filter((item) => item !== id),
      );
      log(ctx, `${String(officer.name ?? id)}交还差事，归${office}候命。`, '', 'npc');
      return;
    }
    if (!hasShen(ctx)) throw new CoreError('COMMAND_PRECONDITION', '须神道之身方可遣将当值');
    const slots = tianjiangDutySlots(ctx);
    if (slots <= 0) throw new CoreError('COMMAND_PRECONDITION', '神廷位阶不足，尚无差事可领');
    if (current.includes(id)) throw new CoreError('COMMAND_PRECONDITION', '此员已在当值');
    if (sameOffice.length > 0)
      throw new CoreError('COMMAND_PRECONDITION', `${office}已有僚属当值，须先召回`);
    if (current.length >= slots)
      throw new CoreError('COMMAND_PRECONDITION', `差事席位已满 ${slots} 席`);
    setTianjiangDutyIds(ctx, [...current, id]);
    log(
      ctx,
      `${String(officer.name ?? id)}领${office}差事「${duty.name}」：${duty.effect}（月供香火 ${String(n(rec(duty.upkeep).xianghuo))}）。`,
      'good',
      'npc',
    );
    return;
  }

  const ids = tianjiangIds(ctx);
  const row = tianjiangRow(ctx, id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `没有这一部天将：${id}`);

  if (action === 'revoke') {
    if (!ids.includes(id)) throw new CoreError('COMMAND_PRECONDITION', '此将未受敕封');
    setTianjiangIds(
      ctx,
      ids.filter((item) => item !== id),
    );
    log(ctx, `${String(row.name ?? id)}解印归天。`, '', 'npc');
    return;
  }

  if (action !== 'grant') throw new CoreError('COMMAND_PRECONDITION', `未知的天将动作：${action}`);
  if (!hasShen(ctx)) throw new CoreError('COMMAND_PRECONDITION', '须神道之身方可行敕');
  if (ids.includes(id)) throw new CoreError('COMMAND_PRECONDITION', '此将已在坛前');
  if (ids.length >= TIANJIANG_SLOTS)
    throw new CoreError('COMMAND_PRECONDITION', `坛位已满 ${TIANJIANG_SLOTS} 位`);

  const cost = rec(row.cost);
  const incenseNeed = Math.round(n(cost.xianghuo) * (1 - shenOrderPerks(ctx).tianjiangDiscount));
  const meritNeed = n(cost.merit);
  if (vn(ctx, 'xianghuo') < incenseNeed)
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `香火不足 ${incenseNeed}（现 ${vn(ctx, 'xianghuo')}）`,
    );
  if (vn(ctx, 'merit') < meritNeed)
    throw new CoreError('COMMAND_PRECONDITION', `功德不足 ${meritNeed}（现 ${vn(ctx, 'merit')}）`);

  setTianjiangIds(ctx, [...ids, id]);
  // 扣款走既有 set（XM 记在同一域），不新增账本字段；日志里把两位成本写全，便于核对。
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - incenseNeed);
  set(ctx, 'merit', vn(ctx, 'merit') - meritNeed);
  log(
    ctx,
    `敕封${String(row.name ?? id)}：${String(row.effect ?? '')}（月供香火 ${String(n(rec(row.upkeep).xianghuo))}）。`,
    'good',
    'npc',
  );
};
