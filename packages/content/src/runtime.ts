import { CONTENT, CONTENT_TABLE_NAMES, CONTENT_VERSION } from './content.ts';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function freezeDeep<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) freezeDeep(child);
  }
  return value;
}

/** 玩家端启动前可整体替换的运行时内容；静态 CONTENT 仍保持只读并用于构建/校验。 */
export const runtimeContent: Record<string, unknown> = clone(CONTENT);
let runtimeVersion = CONTENT_VERSION;

export function getRuntimeContentVersion(): string {
  return runtimeVersion;
}

export function replaceRuntimeContent(tables: Record<string, unknown>, version: string): void {
  const keys = Object.keys(tables);
  if (
    keys.length !== CONTENT_TABLE_NAMES.length ||
    CONTENT_TABLE_NAMES.some((name) => !(name in tables))
  ) {
    throw new Error(`运行时内容必须包含完整的 ${CONTENT_TABLE_NAMES.length} 张表`);
  }
  for (const key of Object.keys(runtimeContent)) delete runtimeContent[key];
  for (const [key, value] of Object.entries(tables)) runtimeContent[key] = freezeDeep(clone(value));
  runtimeVersion = version;
}
