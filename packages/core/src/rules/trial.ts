import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import type { GameState } from '../state/types.ts';
import { gameView } from '../state/view.ts';
import { table } from './base.ts';
import { recordCodexSeen } from './codex.ts';
import { addBag, addMat, addTalisman, bump, ledger, log, n, rec, set, v, vn } from './world.ts';

type Row = Record<string, unknown>;

export interface TrialDefinition {
  id: string;
  name: string;
  region: string;
  place: string;
  order: number;
  minRealm: number;
  steps: number;
  bossName: string;
  bossArt: string;
  bossPower: number;
  bossHp: number;
  star: number;
  cond: string;
  lock: string;
  reward: Array<{ kind: string; refId: string; count: number }>;
  desc: string;
}

export interface TrialView {
  id: string;
  name: string;
  region: string;
  place: string;
  order: number;
  steps: number;
  bossName: string;
  bossArt: string;
  star: number;
  desc: string;
  cleared: boolean;
  starRating: number;
  clearCount: number;
  locked: boolean;
  lockText: string;
}

export function trialDefinitions(ctx: CmdCtx): TrialDefinition[] {
  return table<TrialDefinition[]>(ctx, 'TRIALS');
}

/** 只读视图：供前端直接读 state + content，不经 CmdCtx。对标 getDungeonInfo。 */
export function getTrialInfo(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): TrialView[] {
  const rows = Array.isArray(content.TRIALS) ? (content.TRIALS as TrialDefinition[]) : [];
  // flags/tally 归 meta 域，但旧档可能仍留在 legacy：走 view 的域路由读取，与写入同一路径。
  const view = gameView(state);
  const flagsRec = rec(view.flags);
  const tallyRec = rec(view.tally);
  return rows.map((def) => {
    const cleared = flagsRec[`trial:${def.id}`] === true;
    const condOk =
      !def.cond ||
      (def.cond.startsWith('trial:')
        ? flagsRec[`trial:${def.cond.slice('trial:'.length)}`] === true
        : def.cond.startsWith('flag:')
          ? flagsRec[def.cond.slice('flag:'.length)] === true
          : true);
    const locked = !cleared && !condOk;
    return {
      id: def.id,
      name: def.name,
      region: def.region,
      place: def.place,
      order: def.order,
      steps: def.steps,
      bossName: def.bossName,
      bossArt: def.bossArt,
      star: def.star,
      desc: def.desc,
      cleared,
      starRating: n(flagsRec[`trial:star:${def.id}`]),
      clearCount: n(tallyRec[`trial:${def.id}`]),
      locked,
      lockText: locked ? def.lock || '须先攻克前一关卡' : '',
    };
  });
}

export function trialById(ctx: CmdCtx, id: string): TrialDefinition {
  const found = trialDefinitions(ctx).find((row) => row.id === id);
  if (!found) throw new CoreError('COMMAND_PRECONDITION', '历练关卡不存在');
  return found;
}

function flags(ctx: CmdCtx): Record<string, unknown> {
  return rec(v(ctx).flags);
}

function isCleared(ctx: CmdCtx, id: string): boolean {
  return flags(ctx)[`trial:${id}`] === true;
}

function starRating(ctx: CmdCtx, id: string): number {
  return n(flags(ctx)[`trial:star:${id}`]);
}

function clearCount(ctx: CmdCtx, id: string): number {
  return n(rec(v(ctx).tally)[`trial:${id}`]);
}

function condMet(ctx: CmdCtx, cond: string): boolean {
  if (!cond) return true;
  if (cond.startsWith('trial:')) return isCleared(ctx, cond.slice('trial:'.length));
  if (cond.startsWith('flag:')) return flags(ctx)[cond.slice('flag:'.length)] === true;
  return true;
}

export function listTrials(ctx: CmdCtx): TrialView[] {
  return trialDefinitions(ctx).map((def) => {
    const cleared = isCleared(ctx, def.id);
    const locked = !cleared && !condMet(ctx, def.cond);
    return {
      id: def.id,
      name: def.name,
      region: def.region,
      place: def.place,
      order: def.order,
      steps: def.steps,
      bossName: def.bossName,
      bossArt: def.bossArt,
      star: def.star,
      desc: def.desc,
      cleared,
      starRating: starRating(ctx, def.id),
      clearCount: clearCount(ctx, def.id),
      locked,
      lockText: locked ? def.lock || '须先攻克前一关卡' : '',
    };
  });
}

/** 验证可进入：未通关、前置满足、在正确州。 */
export function enterTrial(ctx: CmdCtx, id: string): TrialDefinition {
  const def = trialById(ctx, id);
  if (!condMet(ctx, def.cond)) {
    throw new CoreError('COMMAND_PRECONDITION', def.lock || '须先攻克前一关卡');
  }
  const currentPlace = String(v(ctx).place ?? '');
  const locations = table<Row[]>(ctx, 'LOCATIONS');
  const place = locations.find((row: Row) => row.id === def.place);
  if (place && String(place.region) !== currentPlace) {
    const regions = table<Row[]>(ctx, 'REGIONS');
    const regionName = String(
      regions.find((r: Row) => r.id === String(place.region))?.name ?? place.region,
    );
    throw new CoreError('COMMAND_PRECONDITION', `须前往${regionName}`);
  }
  return def;
}

export function grantTrialReward(ctx: CmdCtx, def: TrialDefinition): string[] {
  const lines: string[] = [];
  for (const reward of def.reward) {
    const count = Math.max(1, Math.trunc(reward.count));
    switch (reward.kind) {
      case 'stones':
        set(ctx, 'stones', vn(ctx, 'stones') + count);
        ledger(ctx, 'in', `历练·${def.name}`, count);
        lines.push(`灵石 +${count}`);
        break;
      case 'material': {
        addMat(ctx, reward.refId, count);
        const mats = table<Row[]>(ctx, 'MATERIAL_EXT');
        const name = String(mats.find((r: Row) => r.id === reward.refId)?.name ?? reward.refId);
        lines.push(`得材料「${name}」×${count}`);
        break;
      }
      case 'pill':
        addBag(ctx, reward.refId, count);
        lines.push(`得丹药「${reward.refId}」×${count}`);
        break;
      case 'talisman':
        addTalisman(ctx, reward.refId, count);
        {
          const tals = table<Row[]>(ctx, 'TALISMANS');
          const name = String(tals.find((r: Row) => r.id === reward.refId)?.name ?? reward.refId);
          lines.push(`得符箓「${name}」×${count}`);
        }
        break;
      case 'artifact':
        set(ctx, 'arts', [
          ...(Array.isArray(v(ctx).arts) ? (v(ctx).arts as string[]) : []),
          reward.refId,
        ]);
        recordCodexSeen(ctx, reward.refId);
        lines.push(`得法宝「${reward.refId}」`);
        break;
      case 'disk':
        set(ctx, 'disks', [
          ...(Array.isArray(v(ctx).disks) ? (v(ctx).disks as string[]) : []),
          reward.refId,
        ]);
        lines.push(`得阵盘「${reward.refId}」`);
        break;
      default:
        break;
    }
  }
  return lines;
}

/** 通关结算：写 flags + tally，发奖励。*/
export function settleTrialVictory(ctx: CmdCtx, combat: Record<string, unknown>): boolean {
  const origin = rec(combat.origin);
  if (origin.kind !== 'trial') return false;
  const trialId = String(origin.trialId ?? '');
  const def = trialById(ctx, trialId);
  const wasCleared = isCleared(ctx, trialId);

  bump(ctx, `trial:${trialId}`);

  if (!wasCleared) {
    const nextFlags = { ...flags(ctx) };
    nextFlags[`trial:${trialId}`] = true;
    nextFlags[`trial:star:${trialId}`] = def.star;
    set(ctx, 'flags', nextFlags);
  }

  const rewardLines = grantTrialReward(ctx, def);
  log(ctx, `历练「${def.name}」通关！${rewardLines.join('，')}。`, 'good', 'story');
  return true;
}
