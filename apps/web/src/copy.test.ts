import { describe, expect, it } from 'vitest';
import {
  btnLabel,
  chronTag,
  COPY_ENTRIES,
  COPY_VERSION,
  copyText,
  emptyCopy,
  fillPlaceholders,
  isPlayTarget,
  microNotice,
  microText,
  parseTarget,
  PLAY_TARGETS,
} from './copy';
import { ENDING_TEXTS } from './ending-texts';

const keysOf = (prefix: string): string[] =>
  Object.keys(COPY_ENTRIES).filter((key) => key.startsWith(prefix));

/** 文案包评审口径：micro ≤18 字；其余短文案 ≤60 字（结局不受限）。 */
const charCount = (text: string): number => [...text].length;

describe('copy pack 结构', () => {
  it('版本与条目数与 C 线交付一致', () => {
    expect(COPY_VERSION).toBe(1);
    expect(keysOf('empty.')).toHaveLength(12);
    expect(keysOf('micro.')).toHaveLength(32);
    expect(keysOf('btn.')).toHaveLength(23);
    expect(keysOf('chron.')).toHaveLength(6);
    expect(keysOf('ending.')).toHaveLength(4);
    expect(keysOf('flavor.')).toHaveLength(10);
    expect(Object.keys(COPY_ENTRIES)).toHaveLength(87);
  });

  it('每条都有非空正文，且没有待核或开发痕迹', () => {
    for (const [key, entry] of Object.entries(COPY_ENTRIES)) {
      expect(entry.text.trim(), key).not.toBe('');
      expect(entry.text, key).not.toContain('[待核]');
      expect(entry.text, key).not.toMatch(/TODO|FIXME|lorem/i);
      expect(entry.text, key).not.toMatch(/[\u{1f300}-\u{1faff}\u{2700}-\u{27bf}]/u);
    }
  });

  it('空态 twelve 条的 next/target 成对且落在契约 §3.5 枚举内', () => {
    for (const key of keysOf('empty.')) {
      const entry = COPY_ENTRIES[key]!;
      expect(entry.next, key).toBeTruthy();
      expect(isPlayTarget(entry.target), `${key} → ${entry.target}`).toBe(true);
      for (const variant of Object.values(entry.variants ?? {})) {
        expect(isPlayTarget(variant.target), `${key} 变体`).toBe(true);
        expect(variant.next, `${key} 变体`).toBeTruthy();
      }
    }
  });

  it('微反馈不超过 18 字，其余短文案不超过 60 字', () => {
    for (const key of keysOf('micro.')) {
      expect(charCount(COPY_ENTRIES[key]!.text), key).toBeLessThanOrEqual(18);
    }
    for (const key of [...keysOf('empty.'), ...keysOf('btn.'), ...keysOf('chron.')]) {
      expect(charCount(COPY_ENTRIES[key]!.text), key).toBeLessThanOrEqual(60);
    }
  });
});

describe('占位符与页签解析', () => {
  it('占位符按变量填充，缺变量时不上屏', () => {
    expect(copyText('micro.buy_ok', { name: '回气丹', price: 30 })).toBe('购入回气丹，30石。');
    expect(copyText('micro.buy_ok')).toBe('');
    expect(copyText('micro.sell_ok', { name: '灵草', price: 12 })).toBe('已售灵草，12石。');
    expect(fillPlaceholders('{a}-{b}', { a: 'x' })).toBe('');
  });

  it('target 只认真实页签', () => {
    expect(PLAY_TARGETS).toHaveLength(23);
    expect(parseTarget('play/trial/dungeon')).toEqual({ main: 'trial', tab: 'dungeon' });
    expect(parseTarget('play/base/cave')).toEqual({ main: 'base', tab: 'cave' });
    expect(parseTarget('play/trial/nope')).toBeNull();
    expect(parseTarget('play/market')).toBeNull();
    expect(parseTarget(undefined)).toBeNull();
  });
});

describe('空态取值', () => {
  it('常规空态带可执行 CTA', () => {
    const empty = emptyCopy('empty.beastyard');
    expect(empty?.text).toContain('兽苑虚寂');
    expect(empty?.next).toBe('前往秘境');
    expect(empty?.target).toBe('play/trial/dungeon');
    expect(empty?.inPanel).toBe(false);
  });

  it('福地拆分态取变体并标记页内动作', () => {
    const unlocked = emptyCopy('empty.fudi', 'unlocked_empty');
    expect(unlocked?.text).toContain('福地已辟');
    expect(unlocked?.next).toBe('营造设施');
    expect(unlocked?.target).toBe('play/base/cave');
    expect(unlocked?.inPanel).toBe(true);
  });

  it('缺键返回 null，交给调用方 fallback', () => {
    expect(emptyCopy('empty.not-exist')).toBeNull();
    expect(emptyCopy('')).toBeNull();
  });

  it('按钮文案缺键时回退旧文案', () => {
    expect(btnLabel('btn.act', '行功')).toBe('行功');
    expect(btnLabel('btn.not-exist', '旧文案')).toBe('旧文案');
  });
});

describe('引擎提示映射', () => {
  it('只替换语义完全等价的提示', () => {
    expect(microNotice('灵石不足')).toBe('灵石不足，交易未成。');
    expect(microNotice('破境 · 筑基')).toBe('天关既破，境界一新。');
    expect(microNotice('此关未过')).toBe('破关未成，道基微损。');
    expect(microNotice('本境已年满——该去破境，不是再坐')).toBe('修为已满，可择机破境。');
  });

  it('带数值或场景不符的提示保留原文', () => {
    expect(microNotice('天劫余威未散，还需 3 旬')).toBe('天劫余威未散，还需 3 旬');
    expect(microNotice('灵石不足 300')).toBe('灵石不足 300');
    expect(microNotice('')).toBe('');
  });

  it('microText 不跨命名空间取值', () => {
    expect(microText('micro.import_bad')).toBe('文码残缺，未能展开。');
    expect(microText('btn.act')).toBe('');
  });
});

describe('纪事语义标签', () => {
  it('危险结果一律朱砂，不按类别误标', () => {
    expect(chronTag('trade', 'danger', '走货亏本')?.label).toBe('危险');
    expect(chronTag('trade', 'danger', '走货亏本')?.tone).toBe('cinnabar');
  });

  it('按类别给中性标签', () => {
    expect(chronTag('npc', '', '与旧友重逢')?.label).toBe('人事');
    expect(chronTag('story', '', '误入古洞')?.label).toBe('机缘');
    expect(chronTag('trade', 'good', '售出灵草')?.label).toBe('获得');
  });

  it('修行类只有确凿的破境/损失才上标签', () => {
    expect(chronTag('cult', 'good', '破境 · 筑基')?.label).toBe('突破');
    expect(chronTag('cult', '', '丹炉反噬，修为折损')?.label).toBe('损失');
    expect(chronTag('cult', '', '打坐一旬')).toBeNull();
  });

  it('拿不准就不给标签', () => {
    expect(chronTag('misc', '', '杂记一则')).toBeNull();
    expect(chronTag(undefined, undefined, undefined)).toBeNull();
  });
});

describe('结局正文与文案包一致', () => {
  const polished = ['sit', 'fall', 'ascend', 'modao'] as const;

  for (const id of polished) {
    it(`${id} 的四段正文与题诗来自终审通过的润色稿`, () => {
      const blocks = COPY_ENTRIES[`ending.${id}`]!.text.split('\n\n');
      const poem = blocks.at(-1)!.split('\n');
      const text = ENDING_TEXTS[id]!;
      expect(text.paragraphs).toEqual(blocks.slice(0, -1));
      expect(text.poem).toEqual(poem);
      // 终审 §4.1：正文统一用「汝」，不混用「你」。
      expect(text.paragraphs.join('')).not.toContain('你');
    });
  }
});
