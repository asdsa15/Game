/**
 * 顶层命令注册表（架构优化方向一）。
 *
 * 背景：此前"新增一个命令"要改三处——core 导出、web 的 dispatch switch、api 的 replay 白名单，
 * 漏改任一处都是**静默失效**（点了没反应 / 重放缺命令 / 榜单校验失败）。
 * 现在只有这一张表：
 *
 *   COMMAND_REGISTRY  ← 唯一真源
 *     ├─ web  dispatch()      按名字查表，不再写 switch
 *     ├─ api  replay 白名单    按 replay 标记过滤（默认全部可重放）
 *     └─ 单测                  名字/函数/replay 集合一致性
 *
 * 两个标记的含义：
 * - `client: false`：客户端不直接派发（由服务端重放或迁移链写入），web 的 CommandName 不含它。
 * - `replay: false`：不允许出现在结局重放链里（默认允许）。目前没有这样的命令，留作显式开关。
 *
 * 参数校验仍在各命令内部（命令自带 precondition 与 CoreError），注册表只负责"名字 → 函数"。
 * 不在注册表里新增 Zod schema：26 条命令的参数形状差异大，仓促统一会改变既有重放语义。
 */
import type { CmdCtx, Command } from '../engine/ctx.ts';
import { cmdCreate } from './create.ts';
import { cmdRedeemGrant } from './grant.ts';
import { cmdAdvanceXun, cmdLog, cmdSetFlag, cmdStart } from './meta.ts';
import {
  cmdAnswerHeartDemon,
  cmdBreakXian,
  cmdCompleteAfterBreak,
  cmdConfirmTribulation,
  cmdContinueAfterBreak,
  cmdCultivate,
  cmdCultivateTo,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
} from './cultivate/index.ts';
import { cmdWorldAction } from './world/index.ts';
import { cmdStartBreakTrial, cmdStepBreakTrial } from '../rules/break-trial-world.ts';
import {
  cmdCombatAction,
  cmdCombatPrepare,
  cmdCombatWait,
  cmdEquipShentong,
  cmdEquipSkill,
  cmdStartCombat,
  cmdUseTalisman,
} from './combat/index.ts';

/** 注册表只关心"能被 apply 调用"，不关心各命令自己的参数类型。 */
export type RegisteredCommand = (ctx: CmdCtx, args: never) => void;

interface CommandEntry {
  fn: RegisteredCommand;
  /** 客户端不直接派发（例如重放专用、迁移专用）。 */
  client?: false;
  /** 不允许进入结局重放链。默认允许。 */
  replay?: false;
}

/**
 * 注册表本体。键名就是存档里 `commands[].name` 的字符串，**不得随意改名**：
 * 改名等于让所有旧存档的命令链失效。
 */
export const COMMAND_REGISTRY = {
  create: { fn: cmdCreate },
  'redeem-grant': { fn: cmdRedeemGrant },
  start: { fn: cmdStart },
  'advance-xun': { fn: cmdAdvanceXun },
  log: { fn: cmdLog, client: false },
  'set-flag': { fn: cmdSetFlag, client: false },
  cultivate: { fn: cmdCultivate },
  'cultivate-to': { fn: cmdCultivateTo },
  meditate: { fn: cmdMeditate },
  'break-xian': { fn: cmdBreakXian },
  'confirm-tribulation': { fn: cmdConfirmTribulation },
  'answer-heart-demon': { fn: cmdAnswerHeartDemon },
  'continue-after-break': { fn: cmdContinueAfterBreak },
  'complete-after-break': { fn: cmdCompleteAfterBreak },
  'world-action': { fn: cmdWorldAction },
  'start-combat': { fn: cmdStartCombat },
  'combat-action': { fn: cmdCombatAction },
  'combat-prepare': { fn: cmdCombatPrepare },
  'combat-wait': { fn: cmdCombatWait },
  'use-talisman': { fn: cmdUseTalisman },
  'equip-skill': { fn: cmdEquipSkill },
  'equip-shentong': { fn: cmdEquipShentong },
  'prepare-break': { fn: cmdPrepareBreak },
  'start-break-trial': { fn: cmdStartBreakTrial },
  'step-break-trial': { fn: cmdStepBreakTrial },
  quench: { fn: cmdQuench },
} as const satisfies Record<string, CommandEntry>;

export type CommandName = keyof typeof COMMAND_REGISTRY;

/** 客户端可派发的命令名：去掉标了 `client: false` 的。 */
export type ClientCommandName = {
  [K in CommandName]: (typeof COMMAND_REGISTRY)[K] extends { client: false } ? never : K;
}[CommandName];

export const COMMAND_NAMES = Object.keys(COMMAND_REGISTRY) as CommandName[];

export const CLIENT_COMMAND_NAMES = COMMAND_NAMES.filter(
  (name) => !('client' in COMMAND_REGISTRY[name]),
) as ClientCommandName[];

export const REPLAY_COMMAND_NAMES = COMMAND_NAMES.filter(
  (name) => !('replay' in COMMAND_REGISTRY[name]),
);

/** 按名字取命令；未注册返回 null（调用方必须自己决定是报错还是回退，不得静默）。 */
export function commandOf(name: string): Command<unknown> | null {
  if (!Object.prototype.hasOwnProperty.call(COMMAND_REGISTRY, name)) return null;
  return COMMAND_REGISTRY[name as CommandName].fn as unknown as Command<unknown>;
}

/** 重放白名单：名字 → 命令。只含允许重放的条目。 */
export function replayCommands(): Record<string, Command<unknown>> {
  const table: Record<string, Command<unknown>> = {};
  for (const name of REPLAY_COMMAND_NAMES) {
    table[name] = COMMAND_REGISTRY[name].fn as unknown as Command<unknown>;
  }
  return table;
}
