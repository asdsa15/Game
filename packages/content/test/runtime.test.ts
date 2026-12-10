import { describe, expect, it } from 'vitest';
import {
  CONTENT,
  CONTENT_TABLE_NAMES,
  TOTAL_TABLE_COUNT,
  getRuntimeContentVersion,
  replaceRuntimeContent,
  runtimeContent,
} from '../src/index.ts';

describe('运行时内容替换', () => {
  it('完整快照替换运行时内容且不污染静态构建内容', () => {
    const tables = JSON.parse(JSON.stringify(CONTENT)) as Record<string, unknown>;
    expect(Object.keys(tables)).toHaveLength(TOTAL_TABLE_COUNT);
    expect(CONTENT_TABLE_NAMES).toHaveLength(TOTAL_TABLE_COUNT);
    (tables.NPC_POOL as Record<string, unknown>[])[0]!.name = '运行时故人';
    replaceRuntimeContent(tables, 'runtime-test');
    expect(getRuntimeContentVersion()).toBe('runtime-test');
    expect((runtimeContent.NPC_POOL as Record<string, unknown>[])[0]!.name).toBe('运行时故人');
    expect((CONTENT.NPC_POOL as Record<string, unknown>[])[0]!.name).not.toBe('运行时故人');
    expect(Object.isFrozen(runtimeContent.NPC_POOL)).toBe(true);
  });

  it('拒绝缺表快照并保留当前运行时内容', () => {
    const before = runtimeContent.NPC_POOL;
    const incomplete = JSON.parse(JSON.stringify(CONTENT)) as Record<string, unknown>;
    delete incomplete.DAOTRACE_CAP;
    expect(() => replaceRuntimeContent(incomplete, 'bad')).toThrow(
      new RegExp(`完整的 ${TOTAL_TABLE_COUNT} 张表`),
    );
    expect(runtimeContent.NPC_POOL).toBe(before);
  });
});
