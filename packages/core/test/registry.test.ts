import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.ts';
import {
  CLIENT_COMMAND_NAMES,
  COMMAND_NAMES,
  COMMAND_REGISTRY,
  REPLAY_COMMAND_NAMES,
  commandOf,
  replayCommands,
} from '../src/index.ts';

/**
 * 命令注册表完整性：架构优化方向一。
 * 三端（core 导出 / web dispatch / api replay）从此表派生，这里守住表本身的性质。
 */
describe('命令注册表', () => {
  it('名字稳定且唯一（存档里的 commands[].name 依赖它）', () => {
    expect(COMMAND_NAMES).toHaveLength(23);
    expect(new Set(COMMAND_NAMES).size).toBe(23);
    for (const name of COMMAND_NAMES) expect(name).toMatch(/^[a-z][a-z-]*$/);
  });

  it('未注册的名字不可查，已注册的名字可取回同一函数', () => {
    expect(commandOf('does-not-exist')).toBeNull();
    expect(commandOf('')).toBeNull();
    for (const name of COMMAND_NAMES) {
      expect(commandOf(name), name).toBe(COMMAND_REGISTRY[name].fn);
    }
  });

  it('每个注册函数都在 core 的公开导出里（注册表 ⊆ core 导出）', () => {
    const exported = new Set(Object.values(core).filter((value) => typeof value === 'function'));
    for (const name of COMMAND_NAMES) {
      expect(exported.has(COMMAND_REGISTRY[name].fn), name).toBe(true);
    }
  });

  it('重放集合由 replay 标记派生，且与 replayCommands() 一致', () => {
    const expected = COMMAND_NAMES.filter((name) => !('replay' in COMMAND_REGISTRY[name]));
    expect(REPLAY_COMMAND_NAMES).toEqual(expected);
    const table = replayCommands();
    expect(Object.keys(table).sort()).toEqual([...expected].sort());
    for (const name of expected) expect(table[name]).toBe(COMMAND_REGISTRY[name].fn);
  });

  it('注册表注释里的命令数与实际条目一致（W0-3 防笔误）', () => {
    const source = readFileSync(new URL('../src/commands/registry.ts', import.meta.url), 'utf8');
    const match = source.match(/不在注册表里新增 Zod schema：(\d+) 条命令/);
    expect(match, '注册表头注释缺少命令数说明').not.toBeNull();
    expect(Number(match?.[1])).toBe(COMMAND_NAMES.length);
  });

  it('客户端命令集合排除重放/迁移专用的 log、set-flag', () => {
    expect(CLIENT_COMMAND_NAMES).toHaveLength(21);
    expect(CLIENT_COMMAND_NAMES).not.toContain('log');
    expect(CLIENT_COMMAND_NAMES).not.toContain('set-flag');
    expect(CLIENT_COMMAND_NAMES).toEqual(
      COMMAND_NAMES.filter((name) => !('client' in COMMAND_REGISTRY[name])),
    );
  });
});
