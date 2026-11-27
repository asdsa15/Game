import { useGame, type CommandName } from '../../stores/game';
import type { ModalAction } from '../modal-model';

const CORE_COMMANDS = new Set<CommandName>([
  'equip-skill',
  'equip-shentong',
  'prepare-break',
  'break-xian',
  'quench',
]);

function commandPayload(command: CommandName, args: unknown[]): unknown {
  if (command === 'equip-skill' || command === 'equip-shentong') return { id: args[0] };
  if (command === 'prepare-break') return args[0];
  return undefined;
}

/** 弹窗动作统一走 game store，以保留命令历史、事件、本地存档与云同步。 */
export function runModalAction(action: ModalAction | null): boolean {
  if (!action || action.disabledReason) return false;
  const game = useGame();
  if (action.kind === 'world') {
    return game.dispatch('world-action', { name: action.command, args: [...action.args] });
  }
  if (!game.state || game.phase !== 'play') {
    game.error = game.state ? '当前阶段不可执行此操作' : '请先创角';
    return false;
  }
  if (!CORE_COMMANDS.has(action.command as CommandName)) {
    game.error = `未知弹窗命令：${action.command}`;
    return false;
  }
  const command = action.command as CommandName;
  return game.dispatch(command, commandPayload(command, action.args));
}
