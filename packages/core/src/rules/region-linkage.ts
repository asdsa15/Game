import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, log, n, notice, num, rec } from './base.ts';
import { readBodyRootState } from './body-root.ts';
import { appendLedger } from './world-ledger.ts';
import { addMat } from './world.ts';
import { readFocus, writeFocusState, type FocusSlot } from './world-focus.ts';

/**
 * 地区联动扩加（v1.2 §4.2）：北原断剑 · 归墟水患。
 *
 * 两张焦点层槽位并入现有 `worldFocus` / `worldLedger`（只加 kind 与字段，不升
 * STATE_VERSION，不改既有槽位语义）：
 *   · 北原断剑：四月现世、十月由守剑人收回；玩家可自用（剑体 / 金灵根 / 剑意灵兽共鸣加成）、
 *     补本命器或传给弟子，三种归宿都落因果簿；
 *   · 归墟水患：六月起水、乡人每月自垒一道沙堤，十月前平息；玩家可走仙道引水、神道履愿或
 *     遣水系灵兽探查加速，平息后舆图印标熄灭并在州域近闻留下地貌恢复记录。
 * 零 RNG、零新存档键，全部走确定性顺序；没有玩家参与也能自行收束。
 */

export const SWORD_LEGACY_REGION = 'beiyuan';
export const SWORD_LEGACY_PLACE = 'jianzhong_gate';
export const FLOOD_REGION_ID = 'xisha';
export const FLOOD_PLACE = 'guixu_gate';
export const FLOOD_IMMORTAL_COST = 30;

export type SwordLegacyChoice = 'self' | 'benming' | 'disciple';
export type FloodRoute = 'immortal' | 'divine' | 'beast';

export interface RegionLinkageOption {
  id: string;
  label: string;
  hint: string;
  available: boolean;
  reason: string;
}

export interface RegionLinkageSlotView {
  id: string;
  kind: 'sword_legacy' | 'flood';
  region: string;
  place: string;
  title: string;
  desc: string;
  status: string;
  open: boolean;
  outcome: string;
  outcomeText: string;
  have: number;
  need: number;
  deadlineYear: number;
  deadlineMonth: number;
  options: RegionLinkageOption[];
}

export interface RegionLinkageView {
  region: string;
  slots: RegionLinkageSlotView[];
}

const SWORD_CHOICES: SwordLegacyChoice[] = ['self', 'benming', 'disciple'];
const FLOOD_ROUTES: FloodRoute[] = ['immortal', 'divine', 'beast'];

function currentBeast(view: Record<string, unknown>): Record<string, unknown> | null {
  const list = arr(view.barn);
  if (!list.length) return null;
  const index = Math.max(0, Math.min(list.length - 1, Math.trunc(num(view.warBeast))));
  const beast = rec(list[index]);
  return beast.id ? beast : null;
}

function beastEl(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): string {
  const beast = currentBeast(view);
  if (!beast) return '';
  const direct = String(beast.el ?? '');
  if (direct) return direct;
  const stock = arr(content.BEAST_STOCK)
    .map(rec)
    .find((row) => row.id === beast.id);
  return String(stock?.el ?? '');
}

function hasSwordBody(view: Record<string, unknown>): boolean {
  const state = readBodyRootState(view);
  return (
    state.activeBodyId === 'broken_sword_body' || state.acquiredBodies.includes('broken_sword_body')
  );
}

function hasMetalRoot(view: Record<string, unknown>): boolean {
  return arr(view.rootEls).map(String).includes('metal');
}

function swordBeastResonance(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): boolean {
  return beastEl(view, content) === 'metal';
}

function hasShenPath(view: Record<string, unknown>): boolean {
  const cultivation = String(view.cultivation ?? 'xian');
  return cultivation === 'shen' || cultivation === 'both';
}

function aliveDisciple(view: Record<string, unknown>): Record<string, unknown> | null {
  const hit = arr(view.disciples)
    .map(rec)
    .find((row) => row.alive !== false && row.name);
  return hit ?? null;
}

function hasWaterBeast(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): boolean {
  const beast = currentBeast(view);
  if (!beast) return false;
  if (['jiaolong', 'xuangui'].includes(String(beast.id ?? ''))) return true;
  return beastEl(view, content) === 'water';
}

function swordOptions(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): RegionLinkageOption[] {
  const resonance: string[] = [];
  if (hasSwordBody(view)) resonance.push('断剑之体');
  if (hasMetalRoot(view)) resonance.push('金灵根');
  if (swordBeastResonance(view, content)) resonance.push('剑意灵兽');
  const benmingReady = !!rec(view.benming).form;
  const disciple = aliveDisciple(view);
  return [
    {
      id: 'self',
      label: '自用 · 收起断剑残锋',
      hint: resonance.length
        ? `${resonance.join(' / ')}共鸣：悟性经验与残锋加成`
        : '收入行囊（得断剑残锋），可日后炼成断剑之体',
      available: true,
      reason: '',
    },
    {
      id: 'benming',
      label: '补本命器',
      hint: '断锋熔补本命器 · 伤害 +6',
      available: benmingReady,
      reason: benmingReady ? '' : '需已铸本命器',
    },
    {
      id: 'disciple',
      label: disciple ? `传给弟子${String(disciple.name ?? '')}` : '传给弟子',
      hint: '断剑归弟子 · 亲密 +6 · 声望 +3',
      available: !!disciple,
      reason: disciple ? '' : '需有在世弟子',
    },
  ];
}

function floodOptions(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): RegionLinkageOption[] {
  const stones = n(view.stones);
  const shen = hasShenPath(view);
  const water = hasWaterBeast(view, content);
  return [
    {
      id: 'immortal',
      label: '仙道引水破禁',
      hint: `灵石 −${FLOOD_IMMORTAL_COST} · 沙堤 +1`,
      available: stones >= FLOOD_IMMORTAL_COST,
      reason: stones >= FLOOD_IMMORTAL_COST ? '' : `灵石不足（需 ${FLOOD_IMMORTAL_COST}）`,
    },
    {
      id: 'divine',
      label: '神道履愿',
      hint: '以神道愿力稳住水眼 · 沙堤 +1',
      available: shen,
      reason: shen ? '' : '需走神道',
    },
    {
      id: 'beast',
      label: '遣水系灵兽探流',
      hint: '水系灵兽探得暗流 · 沙堤 +1 · 亲密 −1',
      available: water,
      reason: water ? '' : '需水系灵兽（蛟 / 玄龟）',
    },
  ];
}

function outcomeTextOf(slot: FocusSlot): string {
  if (slot.status === 'open') return '';
  if (slot.kind === 'sword_legacy') {
    if (slot.outcome === 'self') return '断剑残锋已被你收起';
    if (slot.outcome === 'benming') return '断锋已补入本命器';
    if (slot.outcome === 'disciple') return '断锋已传给弟子';
    return '无人接剑，守剑人把断锋重新埋回剑丘';
  }
  if (slot.status === 'expired') return '水势漫过沙堤，归墟暂难通行';
  if (slot.outcome === 'immortal') return '你以仙道引水破禁，水眼回落，沙路重新露出';
  if (slot.outcome === 'divine') return '神道履愿既成，水眼回落，沙路重新露出';
  if (slot.outcome === 'beast') return '水系灵兽探得暗流，水眼回落，沙路重新露出';
  return '沙堤合拢，水眼回落，沙路重新露出';
}

/** 某州当前可参与的联动槽位（open 或当年已收束），纯只读、零 RNG。 */
export function regionLinkageView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  region: string,
): RegionLinkageView {
  const year = n(view.year);
  const slots = readFocus(view).slots.filter(
    (slot) =>
      slot.region === region &&
      (slot.kind === 'sword_legacy' || slot.kind === 'flood') &&
      (slot.status === 'open' || slot.deadlineYear === year),
  );
  return {
    region,
    slots: slots.map((slot) => ({
      id: slot.id,
      kind: slot.kind as 'sword_legacy' | 'flood',
      region: slot.region,
      place: slot.place,
      title: slot.title,
      desc: slot.desc,
      status: slot.status,
      open: slot.status === 'open',
      outcome: slot.outcome ?? '',
      outcomeText: outcomeTextOf(slot),
      have: slot.have,
      need: slot.need,
      deadlineYear: slot.deadlineYear,
      deadlineMonth: slot.deadlineMonth,
      options:
        slot.status !== 'open'
          ? []
          : slot.kind === 'sword_legacy'
            ? swordOptions(view, content)
            : floodOptions(view, content),
    })),
  };
}

function openSlotOf(
  focus: ReturnType<typeof readFocus>,
  kind: 'sword_legacy' | 'flood',
): FocusSlot | null {
  return focus.slots.find((slot) => slot.kind === kind && slot.status === 'open') ?? null;
}

/** 北原断剑归宿：自用 / 补本命器 / 传弟子，三种都落因果簿并收束槽位。 */
export function resolveSwordLegacy(ctx: CmdCtx, choice: string): boolean {
  if (!SWORD_CHOICES.includes(choice as SwordLegacyChoice)) {
    notice(ctx, '断剑无此归宿');
    return false;
  }
  const act = choice as SwordLegacyChoice;
  const view = gameView(ctx.s);
  const focus = readFocus(view);
  const slot = openSlotOf(focus, 'sword_legacy');
  if (!slot) {
    notice(ctx, '北原眼下没有待接的断剑');
    return false;
  }
  const disciple = aliveDisciple(view);
  if (act === 'benming' && !rec(view.benming).form) {
    notice(ctx, '尚未铸成本命器');
    return false;
  }
  if (act === 'disciple' && !disciple) {
    notice(ctx, '身边没有可传剑的弟子');
    return false;
  }
  const data: Record<string, unknown> = { slotId: slot.id, choice: act };
  let text = '';
  if (act === 'self') {
    const body = hasSwordBody(view);
    const metalRoot = hasMetalRoot(view);
    const beastRes = swordBeastResonance(view, ctx.c);
    const gain = 4 + (body ? 4 : 0) + (metalRoot ? 2 : 0) + (beastRes ? 4 : 0);
    addMat(ctx, 'duanjian_canfeng', 1);
    view.insightXp = num(view.insightXp) + gain;
    let beastNote = '';
    if (beastRes) {
      const list = arr(view.barn);
      const index = Math.max(0, Math.min(list.length - 1, Math.trunc(num(view.warBeast))));
      const beast = rec(list[index]);
      const name = String(beast.name ?? beast.id ?? '灵兽');
      beast.bond = Math.min(100, num(beast.bond) + 1);
      view.barn = list;
      beastNote = `「${name}」在剑鸣声里应了一声（亲密 +1）。`;
    }
    const tags = [body ? '断剑之体' : '', metalRoot ? '金灵根' : '', beastRes ? '剑意灵兽' : '']
      .filter(Boolean)
      .join(' / ');
    text = `你收起断剑残锋，剑意顺着指尖入骨。${beastNote}${tags ? `（${tags}共鸣）` : ''}悟性经验 +${gain}。`;
    data.resonance = { body, metalRoot, metalBeast: beastRes };
    data.insightXp = gain;
  } else if (act === 'benming') {
    const benming = rec(view.benming);
    benming.dmg = num(benming.dmg) + 6;
    view.benming = benming;
    text = `你将断锋熔补进${String(benming.name ?? '本命器')}，器身多了一道冷光：本命伤害 +6。`;
  } else {
    const list = arr(view.disciples);
    const target = list.map(rec).find((row) => row.alive !== false && row.name);
    if (target) target.bond = Math.min(100, num(target.bond) + 6);
    view.disciples = list;
    view.fame = num(view.fame) + 3;
    text = `你把断剑交给${String(target?.name ?? '弟子')}。握剑的手很稳：弟子亲密 +6，声望 +3。`;
  }
  slot.status = 'resolved';
  slot.outcome = act;
  slot.filler = 'self';
  slot.have = slot.need;
  slot.closedTurn = ctx.s.meta.turn;
  writeFocusState(ctx, focus);
  appendLedger(ctx, {
    id: `ledger:${slot.id}:resolved`,
    kind: 'sword_legacy',
    region: slot.region,
    place: slot.place,
    actorIds: slot.holder ? [slot.holder] : [],
    summary: `${slot.title}：${text}`,
    data,
  });
  log(ctx, text, 'good', 'story');
  return true;
}

/** 归墟水患：仙道 / 神道 / 水系灵兽三路援助，逐道垒堤直到水眼平息。 */
export function resolveFloodRelief(ctx: CmdCtx, route: string): boolean {
  if (!FLOOD_ROUTES.includes(route as FloodRoute)) {
    notice(ctx, '治水无此路数');
    return false;
  }
  const way = route as FloodRoute;
  const view = gameView(ctx.s);
  const focus = readFocus(view);
  const slot = openSlotOf(focus, 'flood');
  if (!slot) {
    notice(ctx, '归墟眼下无水患待援');
    return false;
  }
  let actText = '';
  if (way === 'immortal') {
    if (n(view.stones) < FLOOD_IMMORTAL_COST) {
      notice(ctx, `灵石不足（需 ${FLOOD_IMMORTAL_COST}）`);
      return false;
    }
    view.stones = n(view.stones) - FLOOD_IMMORTAL_COST;
    const book = rec(view.ledger);
    const expense = arr(book.expense);
    expense.push({ label: '归墟治水', amount: FLOOD_IMMORTAL_COST });
    book.expense = expense;
    view.ledger = book;
    actText = '你以仙道引水破禁，垒起一道沙堤';
  } else if (way === 'divine') {
    if (!hasShenPath(view)) {
      notice(ctx, '需走神道方可履愿');
      return false;
    }
    actText = '你以神道履愿，借香火愿力稳住一段水眼';
  } else {
    if (!hasWaterBeast(view, ctx.c)) {
      notice(ctx, '需水系灵兽（蛟 / 玄龟）');
      return false;
    }
    const list = arr(view.barn);
    const index = Math.max(0, Math.min(list.length - 1, Math.trunc(num(view.warBeast))));
    const beast = rec(list[index]);
    const name = String(beast.name ?? beast.id ?? '灵兽');
    beast.bond = num(beast.bond) - 1;
    view.barn = list;
    actText = `${name}潜入水眼探得暗流，你顺势垒起一道沙堤（亲密 −1）`;
  }
  slot.have = Math.min(slot.need, slot.have + 1);
  const resolved = slot.have >= slot.need;
  const text = resolved
    ? way === 'immortal'
      ? '最后一道沙堤合拢，水眼回落，归墟沙路重新露了出来。'
      : way === 'divine'
        ? '愿力落定，最后一道沙堤合拢，水眼回落，归墟沙路重新露了出来。'
        : '暗流被堵回水眼，最后一道沙堤合拢，归墟沙路重新露了出来。'
    : `${actText}。沙堤已垒 ${slot.have}/${slot.need} 道。`;
  if (resolved) {
    slot.status = 'resolved';
    slot.outcome = way;
    slot.filler = 'self';
    slot.closedTurn = ctx.s.meta.turn;
    writeFocusState(ctx, focus);
    appendLedger(ctx, {
      id: `ledger:${slot.id}:relieved`,
      kind: 'flood_relieved',
      region: slot.region,
      place: slot.place,
      actorIds: slot.holder ? [slot.holder] : [],
      summary: `${slot.title}：${text}（${way === 'immortal' ? '仙道' : way === 'divine' ? '神道' : '水系灵兽'}）`,
      data: { slotId: slot.id, outcome: way, have: slot.have, need: slot.need },
    });
  } else {
    writeFocusState(ctx, focus);
    appendLedger(ctx, {
      id: `ledger:${slot.id}:relief:${slot.have}`,
      kind: 'flood_relief',
      region: slot.region,
      place: slot.place,
      actorIds: slot.holder ? [slot.holder] : [],
      summary: `${slot.title}：${text}`,
      data: { slotId: slot.id, route: way, have: slot.have, need: slot.need },
    });
  }
  log(ctx, text, 'good', 'story');
  return true;
}
