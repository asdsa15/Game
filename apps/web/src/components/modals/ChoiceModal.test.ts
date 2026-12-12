import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import ChoiceModal, { type ChoiceOption } from './ChoiceModal.vue';

describe('ChoiceModal', () => {
  const options: ChoiceOption[] = [
    { id: 'opt_a', name: '青云道果', badge: '上品', cost: '100 灵石', desc: '稳固根基' },
    {
      id: 'opt_b',
      name: '残缺道果',
      disabled: true,
      disabledReason: '修为不足',
    },
    { id: 'opt_c', name: '玄冥道果', badge: '奇遇', desc: '剑走偏锋' },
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

  it('renders open dialog with options and circular confirm button', async () => {
    const app = createSSRApp({
      render: () =>
        h(ChoiceModal, {
          open: true,
          title: '择一道果',
          subtitle: '三选其一',
          options,
          confirmLabel: '定境',
        }),
    });
    const ctx: { teleports?: Record<string, string> } = {};
    await renderToString(app, ctx);
    const html = ctx.teleports?.body ?? '';
    expect(html).toContain('择一道果');
    expect(html).toContain('青云道果');
    expect(html).toContain('修为不足');
    expect(html).toContain('data-testid="choice-option-opt_a"');
    expect(html).toContain('data-testid="choice-modal-confirm"');
    expect(html).toContain('定境');
  });
});
