import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import RuleCodexModal, { type CodexTab } from './RuleCodexModal.vue';

describe('RuleCodexModal', () => {
  const tabs: CodexTab[] = [
    {
      id: 'merit',
      label: '功过格',
      items: [
        { id: 'm1', name: '济世行善', badge: '正道', desc: '积功德百点', unlocked: true },
        { id: 'm2', name: '逆天改命', badge: '未启', desc: '待达成条件', unlocked: false },
      ],
    },
    {
      id: 'karma',
      label: '天意因果',
      items: [{ id: 'k1', name: '劫数未消', badge: '因果', desc: '需渡劫化解' }],
    },
    {
      id: 'shen',
      label: '神性档位',
      items: [{ id: 's1', name: '立愿初成', badge: '一阶', desc: '初入神道' }],
    },
  ];

  beforeEach(() => {
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('document', {
      activeElement: null,
      body: { style: { overflow: '', paddingRight: '' } },
      documentElement: { clientWidth: 1280 },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('window', {
      innerWidth: 1280,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders tabs, codex items, and 3-column summary', async () => {
    const app = createSSRApp({
      render: () =>
        h(RuleCodexModal, {
          open: true,
          title: '问道图鉴',
          subtitle: '规则总览',
          tabs,
          summary: [
            { label: '已收录', value: '1 / 2' },
            { label: '当前功德', value: 120 },
            { label: '道途评定', value: '清修' },
          ],
        }),
    });
    const ctx: { teleports?: Record<string, string> } = {};
    await renderToString(app, ctx);
    const html = ctx.teleports?.body ?? '';
    expect(html).toContain('问道图鉴');
    expect(html).toContain('data-testid="codex-tab-merit"');
    expect(html).toContain('data-testid="codex-item-m1"');
    expect(html).toContain('济世行善');
    expect(html).toContain('已收录');
    expect(html).toContain('清修');
  });
});
