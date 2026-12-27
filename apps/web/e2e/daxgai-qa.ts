/**
 * 大改版首卷 QA 专用辅助（只给 `golden-daxgai-*.spec.ts` 用，不改 support.ts 的既有语义）。
 *
 * 只做两件事：
 * 1. 只读解析本地存档封套（`localStorage['wendao.play.v1']`），用于核对
 *    「只发一条命令 / 只扣一次 / 同旬 / 两选择真实改数」这类 UI 不一定全量展示的事实；
 * 2. 少量等待与数值工具，避免每条 spec 重复写轮询。
 *
 * 交互动作一律仍走 `data-testid`，这里不提供任何文案选择器。
 */
import { expect, type Page } from '@playwright/test';

export interface SaveCommand {
  name: string;
  args?: unknown;
}

interface RawEnvelope {
  format?: string;
  version?: number;
  rev?: number;
  state?: Record<string, unknown>;
  commands?: SaveCommand[];
}

export interface GameSnapshot {
  envelope: RawEnvelope;
  meta: {
    phase?: string;
    year?: number;
    month?: number;
    xun?: number;
    turn?: number;
    [key: string]: unknown;
  };
  flags: Record<string, unknown>;
  chain: { id?: string; step?: number; startedAt?: number } | null;
  chainDone: string[];
  stones: number;
  merit: number;
  karma: number;
  xiuwei: number;
  lingqi: number;
  hp: number;
  hpMax: number;
  xRealm: number;
  xStage: number;
  /** 新卷规则版本标记（唯一真源 `state.domains.meta.storyRules`；未迁移的旧档为 null）。 */
  storyRules: { version?: number } | null;
  commands: SaveCommand[];
}

/** 读取当前本地存档；尚未落盘时返回 null（调用方自行用 `waitSave`）。 */
export async function readSave(page: Page): Promise<GameSnapshot | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as {
        state?: {
          meta?: Record<string, unknown>;
          domains?: Record<string, Record<string, unknown>>;
        };
        commands?: Array<{ name: string; args?: unknown }>;
      };
      const st = env.state;
      if (!st) return null;
      const meta = (st.meta ?? {}) as GameSnapshot['meta'];
      const d = (st.domains ?? {}) as Record<string, Record<string, unknown>>;
      const flags = (d.meta?.flags ?? {}) as Record<string, unknown>;
      const chain = (flags.eventChain ?? null) as GameSnapshot['chain'];
      const done = Array.isArray(flags.eventChainDone) ? (flags.eventChainDone as string[]) : [];
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      return {
        envelope: env as RawEnvelope,
        meta,
        flags,
        chain: chain && chain.id ? chain : null,
        chainDone: done,
        stones: num(d.economy?.stones),
        merit: num(d.shinto?.merit),
        karma: num(d.shinto?.karma),
        xiuwei: num(d.cultivate?.xiuwei),
        lingqi: num(d.economy?.lingqi),
        hp: num(d.meta?.hp),
        hpMax: num(d.meta?.hpMax),
        xRealm: num(d.cultivate?.xRealm),
        xStage: num(d.cultivate?.xStage),
        storyRules: (d.meta?.storyRules ?? null) as GameSnapshot['storyRules'],
        commands: env.commands ?? [],
      };
    } catch {
      return null;
    }
  });
}

/** 轮询等待存档满足条件（本地写盘经 pinia → localStorage 同步落墨，通常一次轮询即满足）。 */
export async function waitSave(
  page: Page,
  predicate: (save: GameSnapshot) => boolean,
  timeout = 8_000,
): Promise<GameSnapshot> {
  await expect
    .poll(
      async () => {
        const save = await readSave(page);
        return !!save && predicate(save);
      },
      { timeout },
    )
    .toBe(true);
  const save = await readSave(page);
  if (!save) throw new Error('等待存档超时：localStorage 中仍无存档');
  return save;
}

/** 存档里已记录的命令名序列（如 `['event-chain', 'event-chain']`）。 */
export function commandNames(save: GameSnapshot): string[] {
  return save.commands.map((c) => c.name);
}

/** 按命令名过滤（如 `'event-chain'`）；参数形状各线自定，只数条数时够用。 */
export function commandsNamed(save: GameSnapshot, name: string): SaveCommand[] {
  return save.commands.filter((c) => c.name === name);
}

/** 可用的本地时间快照字段：同一旬 = year/month/xun 三者全等。 */
export function xunOf(save: GameSnapshot): { year: number; month: number; xun: number } {
  return { year: save.meta.year ?? -1, month: save.meta.month ?? -1, xun: save.meta.xun ?? -1 };
}

export interface CombatSnapshot {
  /** 战术时钟拍数（存档 `domains.combat.combat.clock`）。 */
  clock: number;
  /** 敌方当前气血。 */
  foeHp: number;
  foeHpMax: number;
  /** core 战斗阶段（player/cast/enemy/settle）。 */
  phase: string;
  /** 战斗域里的行动列表长度（出招窗口）。 */
  actions: number;
}

/**
 * 只读读取进行中的战斗事实（`state.domains.combat.combat`）。不在战斗中返回 null。
 * 这是存档里的真值，用来核对「暂停后时钟/敌血不变」「只发一条命令」而不依赖界面文案。
 */
export async function readCombat(page: Page): Promise<CombatSnapshot | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as {
        state?: { domains?: { combat?: { combat?: Record<string, unknown> | null } } };
      };
      const c = env.state?.domains?.combat?.combat;
      if (!c || typeof c !== 'object') return null;
      const foe = (c.foe ?? {}) as { hp?: unknown; hpMax?: unknown };
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      return {
        clock: num(c.clock),
        foeHp: num(foe.hp),
        foeHpMax: num(foe.hpMax),
        phase: typeof c.phase === 'string' ? c.phase : '',
        actions: Array.isArray(c.actions) ? c.actions.length : 0,
      };
    } catch {
      return null;
    }
  });
}

/** 战斗界面敌方气血条的 aria-valuenow（CombatStage 的 progressbar；界面真值，不用于点击）。 */
export async function foeHpFromStage(page: Page): Promise<number | null> {
  const bar = page.locator('[role="progressbar"][aria-label="敌方气血"]').first();
  if ((await bar.count()) === 0) return null;
  const raw = await bar.getAttribute('aria-valuenow');
  return raw === null ? null : Number(raw);
}

export interface CombatStock {
  /** 符箓消耗品（`domains.combat.talismans`）。 */
  talismans: Record<string, number>;
  /** 丹药（`domains.economy.bag`）。 */
  pills: Record<string, number>;
  /** 药材（`domains.economy.bagMat`）。 */
  materials: Record<string, number>;
}

/**
 * 只读读取战斗前/中可能被消耗的丹符药材库存。
 * 自动策略只发 `combat-action` / `combat-wait`，不应替玩家吃丹用符；用于核验「无丹符消耗」。
 */
export async function readCombatStock(page: Page): Promise<CombatStock> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    const empty: CombatStock = { talismans: {}, pills: {}, materials: {} };
    if (!raw) return empty;
    try {
      const env = JSON.parse(raw) as {
        state?: {
          domains?: {
            combat?: { talismans?: Record<string, number> };
            economy?: {
              bag?: Record<string, number>;
              bagMat?: Record<string, number>;
              talismans?: Record<string, number>;
            };
          };
        };
      };
      const d = env.state?.domains;
      return {
        talismans: { ...(d?.combat?.talismans ?? d?.economy?.talismans ?? {}) },
        pills: { ...(d?.economy?.bag ?? {}) },
        materials: { ...(d?.economy?.bagMat ?? {}) },
      };
    } catch {
      return empty;
    }
  });
}

/** 只读查看某 testid 的数值属性（`data-cur` / `data-clock` / `data-value` 等）。 */
export async function dataAttr(page: Page, testId: string, attr: string): Promise<string | null> {
  const loc = page.getByTestId(testId).first();
  if ((await loc.count()) === 0) return null;
  return loc.getAttribute(attr);
}

/** 只读查看某 testid 的数值属性并转成数字。 */
export async function dataNum(page: Page, testId: string, attr: string): Promise<number> {
  const raw = await dataAttr(page, testId, attr);
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${testId}[${attr}] 不是数字：${String(raw)}`);
  return n;
}
