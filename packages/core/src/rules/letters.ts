import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, n, num, rec } from './base.ts';
import { alignedNpcFavor } from './alignment.ts';
import { appendLedger, readLedger } from './world-ledger.ts';

/**
 * 书信往来（v1.2 F3，规则批）。
 *
 * 焦点层的真实事件（供药成交 / 大比落幕）会让在世人物写信；信有在途时间，
 * 到期入信箱；回信是真实动作（寄药 / 应约 / 婉拒），走现有材料与好感结算。
 * 零 RNG、零新 `SaveEnvelopeV2Schema` 字段、只加 `letters` 键 + 旧档补默认；
 * 月结写入统一走 `contentDraw !== false` 守卫，黄金对照零漂移。
 */

export const LETTER_QUEUE_LIMIT = 20;
export const LETTER_EXPIRE_TURNS = 12;
export const LETTER_TRANSIT_TURNS = 1;

export type LetterKind = 'thanks' | 'invite' | 'death';
export type LetterStatus = 'transit' | 'unread' | 'read' | 'replied' | 'expired';

export interface WorldLetter {
  id: string;
  from: string;
  fromName: string;
  kind: LetterKind;
  text: string;
  sentTurn: number;
  arriveTurn: number;
  status: LetterStatus;
  reply?: 'medicine' | 'meet' | 'decline';
  repliedTurn?: number;
}

export interface WorldLetterBox {
  version: number;
  letters: WorldLetter[];
}

export function emptyLetterBox(): WorldLetterBox {
  return { version: 1, letters: [] };
}

export function readLetterBox(view: Record<string, unknown>): WorldLetterBox {
  const raw = rec(view.letters);
  if (num(raw.version) < 1) return emptyLetterBox();
  const letters = arr(raw.letters).flatMap((value): WorldLetter[] => {
    const row = rec(value);
    if (typeof row.id !== 'string' || !row.id || typeof row.text !== 'string') return [];
    const status = row.status;
    const valid: LetterStatus[] = ['transit', 'unread', 'read', 'replied', 'expired'];
    return [
      {
        id: row.id,
        from: String(row.from ?? ''),
        fromName: String(row.fromName ?? row.from ?? '故人'),
        kind: (['thanks', 'invite', 'death'] as const).includes(row.kind as LetterKind)
          ? (row.kind as LetterKind)
          : 'thanks',
        text: row.text,
        sentTurn: num(row.sentTurn),
        arriveTurn: num(row.arriveTurn),
        status: valid.includes(status as LetterStatus) ? (status as LetterStatus) : 'unread',
        ...(row.reply ? { reply: String(row.reply) as WorldLetter['reply'] } : {}),
        ...(row.repliedTurn !== undefined ? { repliedTurn: num(row.repliedTurn) } : {}),
      },
    ];
  });
  return { version: 1, letters };
}

function writeLetterBox(ctx: CmdCtx, box: WorldLetterBox): void {
  ctx.s.domains.event = {
    ...rec(ctx.s.domains.event),
    letters: box,
  };
}

function npcNameOf(content: Readonly<Record<string, unknown>>, id: string): string {
  const pools = [content.NPC_POOL, content.NPC_EXT];
  for (const pool of pools) {
    const row = arr(pool)
      .map(rec)
      .find((item) => item.id === id);
    if (row) return String(row.name ?? id);
  }
  return id;
}

function isAlive(view: Record<string, unknown>, id: string): boolean {
  const npc = rec(rec(view.npcs)[id]);
  return !!npc && npc.alive !== false && rec(npc.life).state !== 'fallen';
}

/** 供药感谢信正文：玩家真实交了多少就写多少，不把 NPC 补齐的份数算到玩家头上。 */
function supplyThanksText(
  content: Readonly<Record<string, unknown>>,
  from: string,
  playerContributed: number,
): string {
  const name = npcNameOf(content, from);
  return playerContributed > 0
    ? `${name}托人带来一封信：药已入炉，你送来的${playerContributed}份补气草已用上，欠你一句多谢。`
    : `${name}托人带来一封信：药已入炉，欠你一句多谢。`;
}

/**
 * 玩家亲自补足时即时投递感谢信（交货可能跨月，月结时该笔因果已不在当前 turn）。
 * 与月结感谢信共用 `letter:${ledgerEntryId}`，重复调用不会重复发信。
 */
export function enqueueThanksLetter(
  ctx: CmdCtx,
  ledgerEntryId: string,
  from: string,
  playerContributed: number,
): boolean {
  if (ctx.contentDraw === false || !from) return false;
  if (!isAlive(gameView(ctx.s), from)) return false;
  const box = readLetterBox(rec(ctx.s.domains.event));
  const id = `letter:${ledgerEntryId}`;
  if (box.letters.some((letter) => letter.id === id)) return false;
  box.letters.push({
    id,
    from,
    fromName: npcNameOf(ctx.c, from),
    kind: 'thanks',
    text: supplyThanksText(ctx.c, from, playerContributed),
    sentTurn: ctx.s.meta.turn,
    arriveTurn: ctx.s.meta.turn + LETTER_TRANSIT_TURNS,
    status: 'transit',
  });
  writeLetterBox(ctx, box);
  return true;
}

/** 月结：按本月因果明细生成真实来信 → 在途到期 → 过期/超窗折叠。 */
export function settleLetters(ctx: CmdCtx): void {
  if (ctx.contentDraw === false) return;
  const view = gameView(ctx.s);
  const box = readLetterBox(rec(ctx.s.domains.event));
  const ledger = readLedger(view);
  const turn = ctx.s.meta.turn;
  const ids = new Set(box.letters.map((letter) => letter.id));
  let changed = false;

  for (const entry of ledger.detail) {
    if (entry.turn !== turn) continue;
    let from = '';
    let kind: LetterKind = 'thanks';
    let text = '';
    if (entry.kind === 'supply_filled' || entry.kind === 'supply_filled_by_player') {
      const data = rec(entry.data);
      const recorded = num(data.playerContributed);
      // 旧格式 supply_filled 缺少贡献字段：保守视为玩家未参与，不补发感谢信。
      // 旧格式 supply_filled_by_player 缺新字段时只回退到它真实记录的旧 contributed。
      const legacyContributed =
        entry.kind === 'supply_filled_by_player' ? num(data.contributed) : 0;
      const playerContributed = recorded > 0 ? recorded : legacyContributed;
      if (playerContributed <= 0) continue;
      from = entry.actorIds?.find((id) => id !== 'self') ?? entry.actorIds?.[0] ?? '';
      kind = 'thanks';
      text = supplyThanksText(ctx.c, from, playerContributed);
    } else if (entry.kind === 'sect_meet') {
      from = entry.actorIds?.[0] ?? '';
      kind = 'invite';
      text = `${npcNameOf(ctx.c, from)}在信里说：大比既了，改日再约一场。`;
    }
    if (!from || !isAlive(view, from)) continue;
    const id = `letter:${entry.id}`;
    if (ids.has(id)) continue;
    box.letters.push({
      id,
      from,
      fromName: npcNameOf(ctx.c, from),
      kind,
      text,
      sentTurn: turn,
      arriveTurn: turn + LETTER_TRANSIT_TURNS,
      status: 'transit',
    });
    ids.add(id);
    changed = true;
  }

  for (const letter of box.letters) {
    if (letter.status === 'transit' && turn >= letter.arriveTurn) {
      letter.status = 'unread';
      changed = true;
    }
    if (letter.status === 'unread' || letter.status === 'read' || letter.status === 'transit') {
      if (!isAlive(view, letter.from)) {
        letter.status = 'expired';
        changed = true;
        appendLedger(ctx, {
          id: `ledger:letter_expired:${letter.id}`,
          kind: 'letter_expired',
          actorIds: [letter.from],
          summary: `${letter.fromName}的来信成了遗信，后续邀约就此终止。`,
          data: { letterId: letter.id },
        });
      } else if (turn - letter.sentTurn >= LETTER_EXPIRE_TURNS) {
        letter.status = 'expired';
        changed = true;
        appendLedger(ctx, {
          id: `ledger:letter_expired:${letter.id}`,
          kind: 'letter_expired',
          actorIds: [letter.from],
          summary: `${letter.fromName}的信搁久了，没有再等回音。`,
          data: { letterId: letter.id },
        });
      }
    }
  }

  // 队列有界：超窗已回复/已过期信件折叠进因果簿，永久摘要保留。
  const folded = box.letters.filter(
    (letter) => letter.status === 'expired' || letter.status === 'replied',
  );
  if (box.letters.length > LETTER_QUEUE_LIMIT && folded.length > 4) {
    const drop = folded.slice(0, box.letters.length - LETTER_QUEUE_LIMIT);
    for (const letter of drop) {
      appendLedger(ctx, {
        id: `ledger:letter_folded:${letter.id}`,
        kind: 'letter_folded',
        actorIds: [letter.from],
        summary: `${letter.fromName}的信（${letter.kind === 'invite' ? '邀约' : '道谢'}）已归档。`,
        data: { letterId: letter.id, reply: letter.reply },
      });
    }
    const dropped = new Set(drop.map((letter) => letter.id));
    box.letters = box.letters.filter((letter) => !dropped.has(letter.id));
    changed = true;
  }

  if (changed) writeLetterBox(ctx, box);
}

/** 读信：只读标记，不耗 RNG、不推进时间。 */
export function readLetter(ctx: CmdCtx, letterId: string): boolean {
  const box = readLetterBox(rec(ctx.s.domains.event));
  const letter = box.letters.find((item) => item.id === letterId && item.status === 'unread');
  if (!letter) return false;
  letter.status = 'read';
  writeLetterBox(ctx, box);
  return true;
}

/** 回信：三种真实动作，均不重复发放收益；婉拒不耗材料。 */
export function replyLetter(ctx: CmdCtx, letterId: string, action: string): boolean {
  const view = gameView(ctx.s);
  const box = readLetterBox(rec(ctx.s.domains.event));
  const letter = box.letters.find(
    (item) => item.id === letterId && (item.status === 'unread' || item.status === 'read'),
  );
  if (!letter || !['medicine', 'meet', 'decline'].includes(action)) return false;
  if (action === 'medicine') {
    const bag = rec(view.bagMat);
    if (n(bag.buqiCao) < 1) {
      ctx.emit({ type: 'notice', text: '回信需补气草 1 株' });
      return false;
    }
    bag.buqiCao = n(bag.buqiCao) - 1;
    view.bagMat = bag;
    const npcs = rec(view.npcs);
    const npc = rec(npcs[letter.from]);
    if (npc && typeof npc === 'object') {
      npc.fav = Math.max(0, Math.min(120, n(npc.fav) + alignedNpcFavor(ctx, letter.from, 3)));
      npcs[letter.from] = npc;
      view.npcs = npcs;
    }
  }
  letter.status = 'replied';
  letter.reply = action as WorldLetter['reply'];
  letter.repliedTurn = ctx.s.meta.turn;
  writeLetterBox(ctx, box);
  appendLedger(ctx, {
    id: `ledger:letter_reply:${letter.id}`,
    kind: 'letter_reply',
    actorIds: [letter.from],
    summary: `${letter.fromName}的来信已回：${{ medicine: '寄药', meet: '应约', decline: '婉拒' }[action] ?? action}。`,
    data: { letterId: letter.id, reply: action },
  });
  ctx.emit({
    type: 'log',
    text: `你给${letter.fromName}回了信：${{ medicine: '随信寄去一株补气草', meet: '应下这约', decline: '婉言谢绝' }[action] ?? action}。`,
    cls: 'good',
    cat: 'npc',
  });
  return true;
}
