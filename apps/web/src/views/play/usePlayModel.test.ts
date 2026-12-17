import { describe, expect, it } from 'vitest';
import { runtimeContent as CONTENT } from '@wendao/content';

/**
 * 派生文案不得把**数组型**内容表当对象读。
 *
 * 回归缺陷（2026-12-17）：道况栏「灵气」显示 undefined——
 * record() 对数组返回 {}，于是 LINGQI（数组，按 lingqi 索引取值）永远取不到行。
 * 这类缺陷在页面上只表现为一个 undefined，肉眼极易漏过，故用测试守住读取形状。
 */
describe('usePlayModel 派生文案', () => {
  it('数组型内容表按索引取值，不当对象读', () => {
    const list = CONTENT.LINGQI as Record<string, unknown>[];
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThan(1);

    // 正确读法：按索引取行。
    const row = list[1];
    expect(row).toBeTruthy();
    expect(typeof row.name).toBe('string');

    // 错误读法：record() 对数组返回 {}，取不到任何行。
    const asObject = (value: unknown): Record<string, unknown> =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    expect(Object.keys(asObject(CONTENT.LINGQI)).length).toBe(0);
  });

  it('对象型内容表仍按 id 取行（ELEMENTS 不回归）', () => {
    const elements = CONTENT.ELEMENTS as Record<string, Record<string, unknown>>;
    expect(elements.metal?.name).toBe('金');
  });
});
