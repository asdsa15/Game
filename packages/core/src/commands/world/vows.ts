import type { CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { advance, log, n, notice, rec, set, v, vn } from '../../rules/world.ts';
import { clamp, table } from '../../rules/base.ts';
import { recordXiesiRedirect } from '../../rules/orthodoxy.ts';

type Row = Record<string, unknown>;

function rows(ctx: CmdCtx, key: string): Row[] {
  const value = table<Row[]>(ctx, key);
  return Array.isArray(value) ? value : [];
}

function optionRows(row: Row | undefined): Row[] {
  return Array.isArray(row?.options) ? (row.options as Row[]) : [];
}

/** 显圣应愿：抽一条 VOWS，发三选一 prompt；真正结算在 do_vowpick。 */
export function doVow(ctx: CmdCtx): void {
  const cultivation = String(v(ctx).cultivation ?? 'xian');
  if (cultivation === 'xian') {
    notice(ctx, '仙道之身不显圣');
    return;
  }
  const pending = rec(v(ctx).vowPending);
  if (pending.id) {
    notice(ctx, '上一桩愿还未应');
    return;
  }
  const pool = rows(ctx, 'VOWS');
  if (!pool.length) {
    notice(ctx, '香火无声');
    return;
  }
  const row = pool[Math.floor(ctx.rng.next() * pool.length)]!;
  set(ctx, 'vowPending', { id: String(row.id) });
  ctx.emit({
    type: 'prompt',
    promptId: 'vow-choice',
    title: `显圣 · ${String(row.name ?? row.id)}`,
    payload: {
      id: row.id,
      name: row.name,
      text: row.text,
      art: row.art,
      options: optionRows(row).map((option) => ({
        id: option.id,
        label: option.label,
        effect: option.effect,
      })),
    },
  });
}

export function doVowPick(ctx: CmdCtx, args: unknown[]): void {
  const id = String(args[0] ?? '');
  const pending = rec(v(ctx).vowPending);
  if (!pending.id) {
    notice(ctx, '当前没有待应的愿');
    return;
  }
  const row = rows(ctx, 'VOWS').find((item) => item.id === pending.id);
  const option = optionRows(row).find((item) => item.id === id);
  if (!option) throw new CoreError('COMMAND_PRECONDITION', `未知应愿方式：${id}`);
  const delta = rec(option.delta);
  if (n(delta.followers))
    set(ctx, 'followers', Math.max(0, vn(ctx, 'followers') + n(delta.followers)));
  if (n(delta.piety)) set(ctx, 'piety', clamp(vn(ctx, 'piety', 1) + n(delta.piety), 0.5, 2));
  if (n(delta.vowDebt)) set(ctx, 'vowDebt', Math.max(0, vn(ctx, 'vowDebt') + n(delta.vowDebt)));
  if (n(delta.resentment))
    set(ctx, 'resentment', Math.max(0, vn(ctx, 'resentment') + n(delta.resentment)));
  if (n(delta.merit)) set(ctx, 'merit', Math.max(0, vn(ctx, 'merit') + n(delta.merit)));
  if (n(delta.karma)) set(ctx, 'karma', Math.max(0, vn(ctx, 'karma') + n(delta.karma)));
  if (n(delta.xianghuo)) set(ctx, 'xianghuo', Math.max(0, vn(ctx, 'xianghuo') + n(delta.xianghuo)));
  set(ctx, 'vowPending', null);
  log(ctx, `显圣：${String(option.label ?? id)}。${String(option.effect ?? '')}`, 'good', 'npc');
  if (id === 'redirect') recordXiesiRedirect(ctx);
  advance(ctx);
}

/** 还愿：以香火抵一桩愿债，压一压怨念。 */
export function doVowPay(ctx: CmdCtx): void {
  const debt = Math.max(0, n(v(ctx).vowDebt));
  if (debt <= 0) {
    notice(ctx, '没有未还的愿');
    return;
  }
  if (vn(ctx, 'xianghuo') < 20) {
    notice(ctx, '香火不足，还不了愿');
    return;
  }
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 20);
  set(ctx, 'vowDebt', debt - 1);
  set(ctx, 'resentment', Math.max(0, vn(ctx, 'resentment') - 2));
  log(ctx, '你还了一桩愿，怨念淡了一分。', 'good', 'npc');
  advance(ctx);
}
