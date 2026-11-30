import { describe, expect, it } from 'vitest';
import {
  BATCH9_BRUSH,
  BATCH9_DIVIDER_LINE,
  BATCH9_FURNACE,
  BATCH9_PAPER,
  BATCH9_SVG,
  SEASON_ICON,
  WEATHER_ICONS,
} from './batch9-art';

describe('批 9 纸与骨资源注册表', () => {
  it('33 项正式资源全部注册', () => {
    expect(Object.keys(BATCH9_PAPER)).toHaveLength(2);
    expect(Object.keys(BATCH9_BRUSH)).toHaveLength(4);
    expect(BATCH9_DIVIDER_LINE).toBeTypeOf('string');
    expect(BATCH9_FURNACE.closed).toHaveLength(6);
    expect(BATCH9_FURNACE.open).toHaveLength(6);
    expect(Object.keys(BATCH9_SVG)).toHaveLength(14);
  });

  it('内联 SVG 保留 currentColor 且不烘焙固定金色', () => {
    for (const markup of Object.values(BATCH9_SVG)) {
      expect(markup).toContain('<svg');
      expect(markup).not.toMatch(/style="color:#[0-9a-f]{6}"/i);
    }
  });

  it('季节与天气图标覆盖八种状态', () => {
    expect(Object.keys(SEASON_ICON)).toEqual(['春', '夏', '秋', '冬']);
    expect(WEATHER_ICONS).toHaveLength(4);
    for (const name of [...Object.values(SEASON_ICON), ...WEATHER_ICONS]) {
      expect(BATCH9_SVG[name]).toContain('<svg');
    }
  });
});
