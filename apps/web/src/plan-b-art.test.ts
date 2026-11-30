import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  PLAN_B_ART_CELESTIAL_COUNT,
  celestialArtKey,
  hasPlanBArt,
  npcArtKey,
  resolvePlanBArt,
  spiritArtKey,
} from './plan-b-art';

describe('方案 B 图片注册表', () => {
  it('60 只灵虫的内容 art 键全部可解析，交付图完整', async () => {
    const spirits = CONTENT.SPIRITS as Array<{ id: string; art: string }>;
    expect(spirits).toHaveLength(60);
    for (const spirit of spirits) expect(spiritArtKey(spirit.id)).toBe(spirit.art);
    expect(spirits.every((spirit) => hasPlanBArt(spirit.art))).toBe(true);
    await expect(resolvePlanBArt(spirits[0]!.art)).resolves.toBeTypeOf('string');
  });

  it('19 个 NPC 的图像键与内容 ID 全部对应', () => {
    const npcs = CONTENT.NPC_POOL as Array<{ id: string; art: string }>;
    expect(npcs).toHaveLength(19);
    for (const npc of npcs) {
      const key = npcArtKey(npc.id);
      expect(key).toBe(`npc_${npc.id}`);
      expect(npc.art).toBe(key);
      expect(hasPlanBArt(key!)).toBe(true);
    }
  });

  it('天将按内容顺序、地煞按寅开始映射，22 张齐全', () => {
    expect(PLAN_B_ART_CELESTIAL_COUNT).toBe(22);
    expect(celestialArtKey('tian', 0)).toBe('tian_a');
    expect(celestialArtKey('tian', 9)).toBe('tian_yi');
    expect(celestialArtKey('di', 0)).toBe('di_yin');
    expect(celestialArtKey('di', 10)).toBe('di_zi');
    expect(celestialArtKey('di', 11)).toBe('di_chou');
    for (const kind of ['tian', 'di'] as const) {
      for (let index = 0; index < (kind === 'tian' ? 10 : 12); index += 1) {
        expect(hasPlanBArt(celestialArtKey(kind, index)!)).toBe(true);
      }
    }
  });

  it('拒绝越界下标与路径注入，未知图片安全回退', async () => {
    expect(celestialArtKey('tian', 10)).toBeNull();
    expect(celestialArtKey('di', 12)).toBeNull();
    expect(celestialArtKey('di', 0.5)).toBeNull();
    expect(spiritArtKey('../secret')).toBeNull();
    expect(npcArtKey('a/b')).toBeNull();
    await expect(resolvePlanBArt('../../secret')).resolves.toBeNull();
    await expect(resolvePlanBArt('not_a_real_key')).resolves.toBeNull();
  });
});
