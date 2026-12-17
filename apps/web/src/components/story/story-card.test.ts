import { describe, expect, it } from 'vitest';
import { calendarTextOf, clueLabel, deltaEntries } from './story-card';

describe('StoryCard 只读模型辅助', () => {
  it('历日文本与 meta 同口径', () => {
    expect(calendarTextOf({ year: 388, month: 9, xun: 1 })).toBe('388年 · 九月中旬');
    expect(calendarTextOf(undefined)).toBe('');
  });

  it('收益/损失条目只列非零变化并带中文标签', () => {
    expect(deltaEntries({ stones: -50, fav: 8, hp: 0, unknown: 2 })).toEqual([
      { label: '灵石', value: '-50' },
      { label: '好感', value: '+8' },
      { label: 'unknown', value: '+2' },
    ]);
    expect(deltaEntries(undefined)).toEqual([]);
  });

  it('只读线索来源都有中文标签', () => {
    expect(clueLabel('beast')).toBe('灵兽');
    expect(clueLabel('scar')).toBe('道伤');
    expect(clueLabel('sense')).toBe('神识');
    expect(clueLabel('other')).toBe('感应');
  });
});
