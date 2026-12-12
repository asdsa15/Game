import { CoreError } from '../errors.ts';
import { makeRng, type Rng } from '../engine/rng.ts';
import type { GameState } from '../state/types.ts';

/**
 * 创角随机池（R2）。
 *
 * 设计约束（创角方案 §一·二/§四·一）：
 * - 只走内核 RNG，同 seed + 同游标必出同结果；
 * - 候选池不落存档：由 `meta.rngState` 推导，`create` 只带 `choiceIndex`；
 * - 三组完整候选（灵根 + 五行 + 体质 + 功法 + 出身 + 法相）供 UI 三选一。
 */
export interface CreationCandidate {
  root: string;
  rootEls: string[];
  body: string;
  gongfa: string;
  origin: string;
  faxiang: string | null;
}

export interface CreationPool {
  candidates: CreationCandidate[];
  draws: number;
}

type Row = Record<string, unknown>;

function rows(content: Readonly<Record<string, unknown>>, key: string): Row[] {
  const value = content[key];
  return Array.isArray(value) ? (value as Row[]) : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function weightedPick<T extends { id: string; w?: unknown }>(
  rng: Rng,
  pool: T[],
  fallback: string,
): string {
  const usable = pool.filter((row) => Number(row.w) > 0);
  if (!usable.length) return fallback;
  const total = usable.reduce((sum, row) => sum + Number(row.w), 0);
  let roll = rng.next() * total;
  for (const row of usable) {
    roll -= Number(row.w);
    if (roll <= 0) return row.id;
  }
  return usable[usable.length - 1]!.id;
}

function pick<T>(rng: Rng, values: T[]): T {
  const value = values[Math.floor(rng.next() * values.length)];
  if (value === undefined) throw new CoreError('COMMAND_PRECONDITION', '创角随机池为空');
  return value;
}

function sample<T>(rng: Rng, values: T[], count: number): T[] {
  const pool = [...values];
  const out: T[] = [];
  while (out.length < count && pool.length) {
    out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]!);
  }
  return out;
}

function rootElements(
  rng: Rng,
  content: Readonly<Record<string, unknown>>,
  root: string,
  roots: Record<string, Row>,
): string[] {
  const cap = Math.max(1, Math.trunc(Number(roots[root]?.els ?? 1)));
  if (root === 'mutate') {
    const mut = Object.keys(record(content.MUT_ELEMENTS));
    return mut.length ? [pick(rng, mut)] : [];
  }
  const elements = Object.keys(record(content.ELEMENTS));
  return sample(rng, elements, Math.min(cap, elements.length));
}

export function elementsForRoot(
  rng: Rng,
  content: Readonly<Record<string, unknown>>,
  root: string,
): string[] {
  return rootElements(rng, content, root, record(content.ROOTS) as Record<string, Row>);
}

/** R1 旁路：创角增量行（负面体质 / 引香诀）来自 plan-b 的 CREATION_EXTRA，不改 legacy 真源。 */
function extraRows(content: Readonly<Record<string, unknown>>, kind: string): Row[] {
  return rows(content, 'CREATION_EXTRA').filter((row) => row.kind === kind);
}

function gongfaPool(
  content: Readonly<Record<string, unknown>>,
  rootEls: string[],
  extra = true,
): { id: string; tier: string }[] {
  const sheng = record(content.SHENG);
  const main = rootEls[0];
  const all = extra
    ? [...rows(content, 'GONGFA'), ...extraRows(content, 'gongfa')]
    : rows(content, 'GONGFA');
  return all
    .filter((row) => row.role === 'dao' && (row.tier === 'huang' || row.tier === 'xuan'))
    .filter((row) => {
      const el = typeof row.el === 'string' ? row.el : null;
      if (!el || !main) return true;
      return el === main || sheng[el] === main || sheng[main] === el;
    })
    .map((row) => ({ id: String(row.id), tier: String(row.tier) }));
}

function oneCandidate(
  rng: Rng,
  content: Readonly<Record<string, unknown>>,
  weights: Record<string, unknown>,
  extra = true,
): CreationCandidate {
  const roots = record(content.ROOTS) as Record<string, Row>;
  const bodies = rows(content, 'BODIES').map((row) => ({
    id: String(row.id),
    w: Number(row.w ?? 1),
  }));
  const origins = rows(content, 'ORIGINS').map((row) => ({ id: String(row.id), w: 1 }));
  const faxiang = rows(content, 'FAXIANG').map((row) => ({ id: String(row.id), w: 1 }));
  const bodyWeights = new Map(
    (Array.isArray(weights.bodies) ? (weights.bodies as Row[]) : []).map((row) => [
      String(row.id),
      Number(row.w ?? 0),
    ]),
  );
  const rootWeights = new Map(
    (Array.isArray(weights.roots) ? (weights.roots as Row[]) : []).map((row) => [
      String(row.id),
      Number(row.w ?? 0),
    ]),
  );
  const originWeights = new Map(
    (Array.isArray(weights.origins) ? (weights.origins as Row[]) : []).map((row) => [
      String(row.id),
      Number(row.w ?? 0),
    ]),
  );
  const faxiangWeights = new Map(
    (Array.isArray(weights.faxiang) ? (weights.faxiang as Row[]) : []).map((row) => [
      String(row.id),
      Number(row.w ?? 0),
    ]),
  );

  const root = weightedPick(
    rng,
    Object.keys(roots).map((id) => ({ id, w: rootWeights.get(id) ?? 0 })),
    'pseudo',
  );
  const rootEls = rootElements(rng, content, root, roots);
  const extraBodies = extra
    ? extraRows(content, 'body').map((row) => ({ id: String(row.id), w: Number(row.w ?? 0) }))
    : [];
  const bodyPool = [
    ...bodies.map((row) => ({ ...row, w: bodyWeights.get(row.id) ?? 0 })),
    ...extraBodies,
  ];
  const body = weightedPick(rng, bodyPool, 'plain');
  const origin = weightedPick(
    rng,
    origins.map((row) => ({ ...row, w: originWeights.get(row.id) ?? 0 })),
    'farm',
  );
  const fx = weightedPick(
    rng,
    faxiang.map((row) => ({ ...row, w: faxiangWeights.get(row.id) ?? 0 })),
    'g1',
  );

  const pool = gongfaPool(content, rootEls, extra);
  const tierWeights = record(weights.gongfa);
  const gongfa = weightedPick(
    rng,
    pool.map((row) => ({ id: row.id, w: Number(tierWeights[row.tier] ?? 1) })),
    'juqi',
  );

  return { root, rootEls, body, gongfa, origin, faxiang: fx };
}

function buildPool(
  rng: Rng,
  content: Readonly<Record<string, unknown>>,
  count = 3,
  extra = true,
): CreationPool {
  const weights = record(content.CREATION_WEIGHTS);
  const candidates: CreationCandidate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < count * 4 && candidates.length < count; i++) {
    const candidate = oneCandidate(rng, content, weights, extra);
    const key = [
      candidate.root,
      candidate.rootEls.join('+'),
      candidate.body,
      candidate.gongfa,
      candidate.origin,
      candidate.faxiang,
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(candidate);
  }
  while (candidates.length < count) {
    candidates.push(oneCandidate(rng, content, weights, extra));
  }
  return { candidates, draws: rng.draws() };
}

/** 纯选择器：UI 预览与命令结算共用同一推导，不写存档。 */
export function creationPool(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
  extra = true,
): CreationPool {
  return buildPool(makeRng(state.meta.rngState >>> 0), content, 3, extra);
}

/** 命令内结算：消费 ctx.rng 的同一段随机序列，保证重放逐位一致。 */
export function rollCreationPool(
  rng: Rng,
  content: Readonly<Record<string, unknown>>,
  extra = true,
): CreationPool {
  return buildPool(rng, content, 3, extra);
}

export function creationCandidateAt(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
  index: number,
  extra = true,
): CreationCandidate {
  const pool = creationPool(state, content, extra);
  const candidate = pool.candidates[index];
  if (!candidate) throw new CoreError('COMMAND_PRECONDITION', '创角候选不存在');
  return candidate;
}
