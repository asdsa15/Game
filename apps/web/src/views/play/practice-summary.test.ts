import { describe, expect, it } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import PracticeSummaryBody from './PracticeSummaryBody.vue';
import { readPracticeSummary } from './practice-summary';

// 与 core `finishPracticeCombat` 的 prompt payload 同形。
const base = {
  foeName: '演武木人',
  outcome: 'lose' as const,
  beats: 18,
  rounds: 4,
  facts: ['收手时气血 0/100 · 灵力 42/80', '首次资源不足：灵力不足，无法施展「流云剑」'],
  sameFoeHint: '演武不发收益、不计过关，实战仍按当前关卡真实敌人与随机序列结算。',
};

describe('演武复盘读取模型：只翻译 payload 已有事实', () => {
  it('胜 / 止步 / 退出三种结局各自有明确说法，且都不当作真实战败统计', () => {
    const win = readPracticeSummary({ ...base, outcome: 'win' });
    expect(win.outcome).toBe('win');
    expect(win.outcomeText).toContain('胜');
    expect(win.outcomeText).not.toContain('战败');

    const lose = readPracticeSummary(base);
    expect(lose.outcomeText).toContain('止步');
    expect(lose.outcomeText).toContain('不算真实战败');

    const exit = readPracticeSummary({ ...base, outcome: 'exit' });
    expect(exit.outcomeText).toContain('退出');
    expect(exit.outcomeText).toContain('不是战败');
  });

  it('对手、拍数、回合、facts、去向都原样来自 payload；缺失字段不编造', () => {
    const m = readPracticeSummary(base);
    expect(m.foeName).toBe('演武木人');
    expect(m.beats).toBe(18);
    expect(m.rounds).toBe(4);
    expect(m.facts).toEqual(base.facts);
    expect(m.next).toBe(base.sameFoeHint);

    const empty = readPracticeSummary({});
    expect(empty.outcome).toBe('unknown');
    expect(empty.outcomeText).toBe('演武已结束。');
    expect(empty.beats).toBe(0);
    expect(empty.rounds).toBe(0);
    expect(empty.facts).toEqual([]);
    expect(empty.next).toBe('');
  });
});

describe('PracticeSummaryBody 渲染（SSR）', () => {
  const htmlOf = async (payload: unknown) =>
    renderToString(createSSRApp({ render: () => h(PracticeSummaryBody, { payload }) }));

  it('渲染结局、对手/拍/回合、收手状态与去向，确认按钮沿用 prompt-ack', async () => {
    const html = await htmlOf(base);
    expect(html).toContain('data-testid="practice-summary"');
    expect(html).toContain('data-outcome="lose"');
    expect(html).toContain('data-testid="practice-summary-outcome"');
    expect(html).toContain('不算真实战败');
    expect(html).toContain('data-testid="practice-summary-tally"');
    expect(html).toContain('与演武木人演练 18 拍 · 4 回合');
    expect(html).toContain('data-testid="practice-summary-facts"');
    expect(html).toContain('收手时气血 0/100 · 灵力 42/80');
    expect(html).toContain('首次资源不足');
    expect(html).toContain('data-testid="practice-summary-next"');
    expect(html).toContain('演武不发收益、不计过关');
    expect(html).toContain('data-testid="prompt-ack"');
    expect(html).toContain('知道了');
  });

  it('没有事实/去向时不渲染空列表与空提示', async () => {
    const html = await htmlOf({ outcome: 'win', foeName: '木人', beats: 3, rounds: 1, facts: [] });
    expect(html).toContain('data-outcome="win"');
    expect(html).not.toContain('data-testid="practice-summary-facts"');
    expect(html).not.toContain('data-testid="practice-summary-next"');
    expect(html).toContain('data-testid="prompt-ack"');
  });
});
