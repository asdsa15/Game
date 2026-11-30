import { describe, expect, it } from 'vitest';
import { hasUnappliedJson } from './admin-model';

describe('content editor dirty state', () => {
  it('仅格式变化不视为未应用编辑', () => {
    expect(hasUnappliedJson('{\n  "items": [1, 2]\n}', { items: [1, 2] })).toBe(false);
  });

  it('编辑区与已应用草稿不同时保持 dirty', () => {
    const applied = { items: [1, 2] };
    const source = JSON.stringify({ items: [1, 3] });
    expect(hasUnappliedJson(source, applied)).toBe(true);
    expect(hasUnappliedJson(source, JSON.parse(source))).toBe(false);
  });

  it('非法 JSON 保持 dirty 并阻止直接发布', () => {
    expect(hasUnappliedJson('{"items":', { items: [1, 2] })).toBe(true);
  });
});
