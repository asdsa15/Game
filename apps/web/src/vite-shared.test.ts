import { describe, expect, it } from 'vitest';
import { ART_CHUNK_NAMES, manualChunks } from '../vite.shared.ts';

/**
 * 分包规则只在真实 build 时才被调用，写错了的表现是**静默不分包**：构建照样成功，
 * 只是 chunk 名回不到预期。本仓有多条并行构建链路（scripts/build-lock.cjs），
 * 跑 build 验证代价高且会互相阻塞，所以把规则本身钉在单测里。
 */
describe('构建分包规则（vite.shared.ts / manualChunks）', () => {
  it('按 art 域分包', () => {
    expect(manualChunks('/repo/art/ui/banner/ui_banner_xingshi.webp?url')).toBe('art-ui-banner');
    expect(manualChunks('/repo/art/ui/empty/ui_empty_bag.webp?url')).toBe('art-ui-empty');
    expect(manualChunks('/repo/art/ui/fx/fx_hit/fx_hit_01.webp?url')).toBe('art-ui-fx');
    expect(manualChunks('/repo/art/plan-b/spirits/spirit_foo.jpg?url')).toBe('art-plan-b');
    expect(manualChunks('/repo/art/scenes/front_cover_main.webp?url')).toBe('art-scenes');
    expect(manualChunks('/repo/art/icons/amb_ev_good.jpg?url')).toBe('art-icons');
    expect(manualChunks('/repo/art/brand/logo.webp?url')).toBe('art-brand');
    expect(manualChunks('/repo/art/batch9/furnace/furn_closed_1.webp?url')).toBe('art-batch9');
    expect(ART_CHUNK_NAMES).toEqual([
      'art-ui-banner',
      'art-ui-empty',
      'art-ui-fx',
      'art-plan-b',
      'art-scenes',
      'art-icons',
      'art-brand',
      'art-batch9',
    ]);
  });

  it('Windows 反斜杠路径同样命中', () => {
    expect(manualChunks('C:\\repo\\art\\scenes\\cave.jpg?url')).toBe('art-scenes');
    expect(manualChunks('C:\\repo\\art\\plan-b\\badges\\bdg_a.jpg')).toBe('art-plan-b');
  });

  it('查询串与 hash 不参与匹配', () => {
    expect(manualChunks('/repo/art/scenes/cave.jpg?url#x')).toBe('art-scenes');
    expect(manualChunks('/repo/art/scenes/cave.jpg?v=2')).toBe('art-scenes');
  });

  it('vendor 优先级最高，且只认 node_modules 里的框架包', () => {
    expect(manualChunks('/repo/node_modules/vue/dist/vue.runtime.esm-bundler.js')).toBe('vendor');
    expect(manualChunks('/repo/node_modules/pinia/dist/pinia.mjs')).toBe('vendor');
    expect(manualChunks('/repo/node_modules/@vue/runtime-core/dist/runtime-core.esm.js')).toBe(
      'vendor',
    );
    // 非框架依赖交给默认分包，避免把整棵依赖树塞进一个 vendor。
    expect(manualChunks('/repo/node_modules/vite/dist/client/env.mjs')).toBeUndefined();
    // 源码路径里出现 "vue/" 不能被误判成 vendor。
    expect(manualChunks('/repo/apps/web/src/art/scenes/vue/x.ts')).toBe('art-scenes');
    expect(manualChunks('/repo/apps/web/src/views/PlayView.vue')).toBeUndefined();
  });

  it('未知域与空输入回退到默认分包', () => {
    expect(manualChunks('/repo/apps/web/src/ui-art.ts')).toBeUndefined();
    expect(manualChunks('/repo/apps/web/src/scene-assets.ts')).toBeUndefined();
    expect(manualChunks('/repo/art/unknown/x.webp')).toBeUndefined();
    expect(manualChunks('')).toBeUndefined();
    expect(manualChunks('virtual:module')).toBeUndefined();
  });
});
