import { describe, expect, it } from 'vitest';
import { runtimeContent } from '@wendao/content';
import { eventArtKey, eventThemeSceneKey } from './scene-assets';
import {
  EVENT_THEME_SLOTS,
  eventThemeOf,
  withEventTheme,
  type EventThemeRow,
} from './event-theme';

const rows = runtimeContent.EVENT_THEMES as EventThemeRow[];

describe('F14 事件主题', () => {
  it('八个主题槽位与注册表里的图数量一致', () => {
    const themes = Object.keys(EVENT_THEME_SLOTS).sort();
    expect(themes).toEqual([
      'calamity',
      'danger',
      'enlighten',
      'hermit',
      'human',
      'market',
      'secret',
      'spirit',
    ]);
    // 每个槽位都必须真的注册了对应的图，否则主题表指向空气。
    for (const [theme, count] of Object.entries(EVENT_THEME_SLOTS)) {
      for (let index = 1; index <= count; index += 1) {
        expect(eventThemeSceneKey(theme, index), `${theme}_${index}`).not.toBeNull();
      }
      expect(eventThemeSceneKey(theme, count + 1)).toBeNull();
    }
  });

  it('主题表覆盖全部 135 条事件，且每条都落在八主题内', () => {
    expect(rows).toHaveLength(135);
    const events = (runtimeContent.EVENTS as { id: string }[]).length;
    const encounters = (runtimeContent.ENCOUNTERS as { id: string }[]).length;
    expect(events + encounters).toBe(135);
    const slots = new Set(Object.keys(EVENT_THEME_SLOTS));
    for (const row of rows) expect(slots.has(row.theme), row.sourceId).toBe(true);
  });

  it('按源表查主题：同名 id 不会串表（EVENTS.storm ≠ ENCOUNTERS 的同名条目）', () => {
    expect(eventThemeOf('EVENTS', 'storm').theme).toBe('calamity');
    expect(eventThemeOf('ENCOUNTERS', 'storm').theme).toBe('calamity');
    expect(eventThemeOf('EVENTS', 'not-exist')).toEqual({ theme: '', art: '' });
    expect(eventThemeOf('ENCOUNTERS', '')).toEqual({ theme: '', art: '' });
  });

  it('合并后的行能用它自己的主题取到确定的图', () => {
    const row = withEventTheme('ENCOUNTERS', { id: 'jade', name: '溪底玉匣' } as Record<
      string,
      unknown
    >);
    const art = eventArtKey(row);
    expect(art).not.toBeNull();
    expect(art!.startsWith('front_event_secret_')).toBe(true);
    // 同一条永远同一张：散列稳定。
    expect(eventArtKey(withEventTheme('ENCOUNTERS', { id: 'jade' }))).toBe(art);
  });

  it('显式专图优先于主题随机图（鬼修借体 / 传道碑）', () => {
    expect(eventThemeOf('ENCOUNTERS', 'byGhostBorrow').art).toBe('front_event_by_ghost_borrow');
    const art = eventArtKey(withEventTheme('ENCOUNTERS', { id: 'byGhostBorrow' }));
    expect(art).toBe('front_event_by_ghost_borrow');
  });

  it('查不到主题时原样返回，交给关键词兜底', () => {
    const row = { id: 'unknown-event', name: '某件怪事', text: '有人在雨后捡到一枚铜钱' };
    expect(withEventTheme('EVENTS', row)).toBe(row);
  });
});
