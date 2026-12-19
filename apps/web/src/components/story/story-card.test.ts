import { describe, expect, it } from 'vitest';
import {
  calendarTextOf,
  clueLabel,
  deltaEntries,
  timedShotArtKey,
  timedShotStage,
} from './story-card';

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

  it('时限结果分支映射到对应镜头位，大比亲自上场取擂台镜', () => {
    expect(timedShotStage('go')).toBe('go');
    expect(timedShotStage('rush')).toBe('go');
    expect(timedShotStage('fate_enter')).toBe('fate_enter');
    expect(timedShotStage('fate_warm')).toBe('fate_warm');
    expect(timedShotStage('beast_scout')).toBe('beast_scout');
    expect(timedShotStage('meet_win')).toBe('manual');
    expect(timedShotStage('meet_lose')).toBe('manual');
    expect(timedShotStage('meet_retry_win')).toBe('manual');
    expect(timedShotStage('meet_retry_lose')).toBe('manual');
    expect(timedShotStage('skip')).toBe('miss');
    expect(timedShotStage('expired')).toBe('miss');
  });

  it('按 stage 取镜头图键，缺图返回 null 交回落链', () => {
    const story = {
      shots: [
        { id: 'R01', stage: 'intro', artKey: 'front_story_ruin_r01' },
        { id: 'R02', stage: 'go', artKey: 'front_story_ruin_r02' },
      ],
    };
    expect(timedShotArtKey(story, 'intro')).toBe('front_story_ruin_r01');
    expect(timedShotArtKey(story, 'go')).toBe('front_story_ruin_r02');
    expect(timedShotArtKey(story, 'miss')).toBeNull();
    expect(timedShotArtKey(undefined, 'intro')).toBeNull();
  });
});
