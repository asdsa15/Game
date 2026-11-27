import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import {
  advanceCultivationTime,
  emitLog,
  legacyOf,
  recalcCaps,
  sharedNum,
  table,
} from '../../rules/cultivate.ts';
import {
  breakGate,
  bumpUnlock,
  pillarRate,
  posRate,
  reciteLiturgy,
  realmName,
  rollTribulation,
  tribCounter,
  type BreakMode,
} from '../../rules/break.ts';
import { afterAction, requirePlay } from './shared.ts';

function bumpTally(ctx: CmdCtx, key: string): void {
  const current = legacyOf(ctx.s).tally;
  const tally =
    current && typeof current === 'object' && !Array.isArray(current)
      ? (current as Record<string, unknown>)
      : (legacyOf(ctx.s).tally = {});
  tally[key] = Number(tally[key] ?? 0) + 1;
}

function enterDying(ctx: CmdCtx, reason: string): void {
  ctx.s.meta.phase = 'dying';
  ctx.emit({ type: 'phase', from: 'play', to: 'dying' });
  ctx.emit({ type: 'prompt', promptId: 'dying', title: reason });
}

export const cmdBreakShenPosition: Command = (ctx) => {
  const c = requirePlay(ctx);
  if (ctx.rng.next() < posRate(ctx, c)) {
    c.pos += 1;
    recalcCaps(ctx, true, c);
    c.xianghuo = Math.round(c.xianghuo * 0.6);
    legacyOf(ctx.s).renGong = sharedNum(ctx, 'renGong') + 120;
    emitLog(ctx, `升位成功：晋 ${realmName(ctx, c)}。`, 'good');
  } else {
    c.xianghuo = Math.round(c.xianghuo * 0.75);
    emitLog(ctx, '升位失败，香火跌 25%，塑像裂了一道缝。', 'danger');
  }
  advanceCultivationTime(ctx, 1);
  afterAction(ctx, c);
};

export const cmdBreakShenPillar: Command<{ mode: BreakMode }> = (ctx, args) => {
  const c = requirePlay(ctx);
  const mode = args?.mode;
  if (!mode || !['self', 'borrow', 'seize'].includes(mode)) {
    throw new CoreError('COMMAND_PRECONDITION', '破柱模式必须是 self / borrow / seize');
  }
  const pillars = table<unknown[]>(ctx, 'PILLARS');
  if (c.pillar >= pillars.length - 1) {
    ctx.emit({ type: 'notice', text: '八柱正位已是终点' });
    return;
  }
  const gate = breakGate(ctx, c);
  if (!gate.ok) {
    ctx.emit({
      type: 'notice',
      text: `破境条件未足：${gate.blocked.map((row) => row.label).join('、')}`,
      cls: 'danger',
    });
    return;
  }
  if (c.tribLock > 0) {
    ctx.emit({ type: 'notice', text: `天劫余威未散，还需 ${c.tribLock} 旬`, cls: 'danger' });
    return;
  }
  const trib = rollTribulation(ctx, c);
  c.trib = { ...trib };
  const counter = tribCounter(ctx, trib.id, c);
  let rate = pillarRate(ctx, mode, c);
  rate = Math.max(5, Math.min(95, rate + counter.bonus * 100));
  emitLog(ctx, `破柱之日，天劫乃至：${trib.name}（${counter.text}）。`);
  if (Math.floor(ctx.rng.next() * 100) + 1 <= rate) {
    c.pillar += 1;
    c.pos = 0;
    c.xianghuo = 0;
    c.lastBreakMode = mode;
    const next = table<{ name: string; miao: string; life: number | null }[]>(ctx, 'PILLARS')[
      c.pillar
    ];
    if (!next) throw new CoreError('SAVE_STATE_INVALID', `破柱后的柱位不存在：${c.pillar}`);
    c.miao = next.miao;
    c.lifeMax = next.life ?? 0;
    recalcCaps(ctx, true, c);
    if (!c.miaoHao) {
      const first = ['清微', '玄裳', '沧溟', '白岩'][Math.floor(ctx.rng.next() * 4)] ?? '清微';
      const second =
        ['显应侯', '灵应公', '土地正神', '真君'][Math.floor(ctx.rng.next() * 4)] ?? '土地正神';
      c.miaoHao = first + second;
    }
    if (mode === 'seize') {
      bumpTally(ctx, 'seizeWin');
      legacyOf(ctx.s).karma = sharedNum(ctx, 'karma') + 15 + Math.floor(ctx.rng.next() * 15) + 1;
      legacyOf(ctx.s).enemy = true;
      legacyOf(ctx.s).enemyName =
        ['邻庙庙祝', '血奉执事', '游方邪修'][Math.floor(ctx.rng.next() * 3)] ?? '游方邪修';
      emitLog(ctx, `毁${legacyOf(ctx.s).enemyName}之庙，自是结一死仇。`, 'danger');
    }
    bumpUnlock(ctx, 'shen', Math.min(8, c.pillar + 1), c);
    emitLog(ctx, `破柱功成，晋入 ${realmName(ctx, c)}。`, 'good');
    legacyOf(ctx.s).followers = Math.round(sharedNum(ctx, 'followers') * 1.5);
    legacyOf(ctx.s).renGong = sharedNum(ctx, 'renGong') + 600;
    reciteLiturgy(ctx, 'breakShen', c);
    c.pendingQuanbing = true;
    ctx.emit({ type: 'notice', text: `破柱 · ${realmName(ctx, c)}`, cls: 'good' });
    if (!legacyOf(ctx.s).lu) {
      emitLog(ctx, '破柱已成，当受天箓——否则入洞天即为邪魔。', 'danger');
      ctx.emit({
        type: 'prompt',
        promptId: 'shen-lu',
        title: '受箓',
        payload: { pillar: c.pillar },
      });
      return;
    }
    c.pendingQuanbing = false;
    ctx.emit({
      type: 'prompt',
      promptId: 'shen-quanbing',
      title: '本命权柄',
      payload: { pillar: c.pillar },
    });
    return;
  }

  if (c.pillar <= 2) {
    c.xianghuo = Math.round(c.xianghuo * 0.7);
    legacyOf(ctx.s).followers = Math.round(sharedNum(ctx, 'followers') * 0.8);
    legacyOf(ctx.s).templeBroken = true;
    bumpTally(ctx, 'templeBroken');
    emitLog(ctx, '破柱未成：香火散 30%，庙墙颓其一角。', 'danger');
  } else if (c.pillar <= 5) {
    c.xianghuo = Math.round(c.xianghuo * 0.5);
    c.pos = Math.max(1, c.pos - 1);
    legacyOf(ctx.s).templeBroken = true;
    bumpTally(ctx, 'templeBroken');
    emitLog(ctx, '香火散 50%，塑像碎，退一阶。', 'danger');
  } else if (ctx.rng.next() < 0.5) {
    enterDying(ctx, '法相崩解，身化香灰。');
    return;
  } else {
    c.sui = true;
    legacyOf(ctx.s).karma = sharedNum(ctx, 'karma') + 20;
    emitLog(ctx, '遂堕为「祟」。', 'danger');
  }
  c.trib = null;
  c.tribLock = 4;
  emitLog(ctx, '天劫未渡：三旬之内不得再破柱。', 'danger');
  advanceCultivationTime(ctx, 1);
  afterAction(ctx, c);
};
