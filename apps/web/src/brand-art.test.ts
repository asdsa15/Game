import { describe, expect, it } from 'vitest';
import { BRAND_LOGO_URL, INK_BLOOM_URLS } from './brand-art';

describe('品牌资源注册表', () => {
  it('主页 Logo 与三帧墨晕均解析为可加载 URL', () => {
    expect(BRAND_LOGO_URL).toMatch(/logo\.webp/);
    expect(INK_BLOOM_URLS).toHaveLength(3);
    expect(new Set(INK_BLOOM_URLS).size).toBe(3);
    expect(
      INK_BLOOM_URLS.every(
        (url) => url.startsWith('data:image/svg+xml') || /ink_bloom_(30|60|90)\.svg/.test(url),
      ),
    ).toBe(true);
  });
});
