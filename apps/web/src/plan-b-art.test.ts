import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  PLAN_B_ART_CELESTIAL_COUNT,
  PLAN_B_TOTEMS,
  achievementArtKey,
  caveGradeArtKey,
  caveFoundationArtKey,
  caveFacilityArtKey,
  caveMapArtKey,
  cavePlantArtKey,
  caveVortexArtKey,
  celestialArtKey,
  comboArtKey,
  hasPlanBArt,
  npcArtKey,
  realmArtKey,
  resolvePlanBArt,
  shentongArtKey,
  skillArtKey,
  spiritArtKey,
  spiritComboArtKey,
  titleArtKey,
  totemArtKey,
} from './plan-b-art';

describe('方案 B 图片注册表', () => {
  it('66 只灵兽的内容 art 键全部可解析，交付图完整', async () => {
    const spirits = CONTENT.SPIRITS as Array<{ id: string; art: string }>;
    // W6-2 灵虫并入灵兽：60 旧种 + 6 新种（图已由 P0 批次三落 plan-b，多源管线）。
    expect(spirits).toHaveLength(66);
    for (const spirit of spirits) expect(spiritArtKey(spirit.id)).toBe(spirit.art);
    expect(spirits.every((spirit) => hasPlanBArt(spirit.art))).toBe(true);
    await expect(resolvePlanBArt(spirits[0]!.art)).resolves.toBeTypeOf('string');
  });

  it('19 个 NPC 的图像键与内容 ID 全部对应（D3 起 6 位升级为 scenes 注册键）', async () => {
    const npcs = CONTENT.NPC_POOL as Array<{ id: string; art: string }>;
    expect(npcs).toHaveLength(19);
    const upgraded: string[] = [];
    for (const npc of npcs) {
      const key = npcArtKey(npc.id);
      expect(key).toBe(npc.art);
      if (npc.art.startsWith('front_npc_')) {
        upgraded.push(npc.id);
        // 升级键走 scenes 注册表高清图，plan-b 同名旧 jpg 保留为回退。
        expect(hasPlanBArt(`npc_${npc.id}`)).toBe(true);
      } else {
        expect(hasPlanBArt(key!)).toBe(true);
      }
      await expect(resolvePlanBArt(npc.art)).resolves.toBeTypeOf('string');
    }
    // 升级名单固定，防漂移：d3-ondemand 批同名接管的 6 位。
    expect(upgraded).toEqual([
      'guqingxuan',
      'yunqi',
      'xiewujiu',
      'bainingshuang',
      'shenqingheng',
      'peizhao',
    ]);
  });

  it('14 个战斗神通与 SKILL_ALLOWLIST 的 art 键全部对应', () => {
    const skills = CONTENT.SKILLS as Array<{ id: string }>;
    const allowed = CONTENT.SKILL_ALLOWLIST as Array<{ skill: string; art: string }>;
    expect(skills).toHaveLength(14);
    for (const skill of skills) {
      const key = skillArtKey(skill.id);
      expect(key).toBeTypeOf('string');
      expect(hasPlanBArt(key!)).toBe(true);
      expect(allowed.filter((row) => row.skill === skill.id).every((row) => row.art === key)).toBe(
        true,
      );
      expect(allowed.some((row) => row.skill === skill.id)).toBe(true);
    }
  });

  it('16 个称号徽章与内容 ID 全部对应', () => {
    const titles = CONTENT.TITLES as Array<{ id: string }>;
    expect(titles).toHaveLength(16);
    for (const title of titles) {
      const key = titleArtKey(title.id);
      expect(key).toBe(`bdg_${title.id}`);
      expect(hasPlanBArt(key!)).toBe(true);
    }
  });

  it('福地四品场景按 grade 0~3 映射', () => {
    expect([0, 1, 2, 3].map(caveGradeArtKey)).toEqual([
      'cave_grade_lower',
      'cave_grade_upper',
      'cave_grade_exalted',
      'cave_grade_special',
    ]);
    for (const grade of [0, 1, 2, 3]) expect(hasPlanBArt(caveGradeArtKey(grade)!)).toBe(true);
    expect(caveGradeArtKey(-1)).toBeNull();
    expect(caveGradeArtKey(4)).toBeNull();
    expect(caveGradeArtKey(1.5)).toBeNull();
  });

  it('福地地图与底蕴漩涡图片已注册', async () => {
    expect(caveMapArtKey()).toBe('cave_map_base');
    expect(caveVortexArtKey()).toBe('cave_foundation_vortex');
    expect(hasPlanBArt(caveMapArtKey())).toBe(true);
    expect(hasPlanBArt(caveVortexArtKey())).toBe(true);
    await expect(resolvePlanBArt(caveMapArtKey())).resolves.toBeTypeOf('string');
    await expect(resolvePlanBArt(caveVortexArtKey())).resolves.toBeTypeOf('string');
  });

  it('12 张境界立绘按性别与六个仙道境界解析', () => {
    const realms = ['taixi', 'lianqi', 'zhuji', 'zifu', 'jindan', 'daotai'];
    for (const [index, realm] of realms.entries()) {
      expect(realmArtKey('男', index)).toBe(`ava_nan_${realm}`);
      expect(realmArtKey('女', index)).toBe(`ava_nv_${realm}`);
      expect(hasPlanBArt(realmArtKey('男', index)!)).toBe(true);
      expect(hasPlanBArt(realmArtKey('女', index)!)).toBe(true);
    }
    expect(realmArtKey('未知', 0)).toBeNull();
    expect(realmArtKey('男', 6)).toBeNull();
    expect(realmArtKey('女', 1.5)).toBeNull();
  });

  it('11 张道脉图腾构成独立图鉴且键名完整', () => {
    expect(PLAN_B_TOTEMS).toHaveLength(11);
    for (const totem of PLAN_B_TOTEMS) {
      expect(totemArtKey(totem.id)).toBe(`tot_${totem.id}`);
      expect(hasPlanBArt(totemArtKey(totem.id)!)).toBe(true);
    }
    expect(totemArtKey('../secret')).toBeNull();
  });

  it('24 张成就类图标覆盖全部 108 条成就', () => {
    const achievements = CONTENT.ACHIEVEMENTS as Array<{ id: string }>;
    expect(achievements).toHaveLength(108);
    const keys = new Set<string>();
    for (const achievement of achievements) {
      const key = achievementArtKey(achievement.id);
      expect(key).toBeTypeOf('string');
      expect(hasPlanBArt(key!)).toBe(true);
      keys.add(key!);
    }
    expect(keys.size).toBe(24);
    expect(achievementArtKey('not_real')).toBeNull();
  });

  it('18 张神通图标覆盖 SHENTONG 的全部道脉名称', () => {
    const groups = CONTENT.SHENTONG as Record<string, string[]>;
    const keys = new Set<string>();
    for (const names of Object.values(groups)) {
      for (const name of names) {
        const key = shentongArtKey(name);
        expect(key).toBeTypeOf('string');
        expect(hasPlanBArt(key!)).toBe(true);
        keys.add(key!);
      }
    }
    expect(keys.size).toBe(18);
    expect(shentongArtKey('不存在的神通')).toBeNull();
  });

  it('8 张战斗连招图标与 COMBOS ID 全部对应', () => {
    const combos = CONTENT.COMBOS as Array<{ id: string }>;
    expect(combos).toHaveLength(8);
    for (const combo of combos) {
      expect(comboArtKey(combo.id)).toBe(`combo_${combo.id}`);
      expect(hasPlanBArt(comboArtKey(combo.id)!)).toBe(true);
    }
    expect(comboArtKey('../secret')).toBeNull();
  });

  it('24 组灵虫连招与内容 art 键全部对应', () => {
    const combos = CONTENT.SPIRIT_COMBOS as Array<{ id: string; art: string }>;
    expect(combos).toHaveLength(24);
    for (const combo of combos) {
      const key = spiritComboArtKey(combo.id);
      expect(key).toBe(combo.art);
      expect(hasPlanBArt(key!)).toBe(true);
    }
    expect(spiritComboArtKey('../secret')).toBeNull();
  });

  it('福地 8 底蕴设施、5 功能设施与 4 灵植图片全部注册', () => {
    const cave = CONTENT.CAVE as {
      FOUNDATION_OUT: Array<{ id: string; art: string }>;
      FACILITIES: Array<{ id: string; art: string }>;
      PLANTS: Array<{ id: string; art: string }>;
    };
    expect(cave.FOUNDATION_OUT).toHaveLength(8);
    expect(cave.FACILITIES).toHaveLength(5);
    expect(cave.PLANTS).toHaveLength(4);
    for (const row of cave.FOUNDATION_OUT) {
      expect(caveFoundationArtKey(row.id)).toBe(row.art);
      expect(hasPlanBArt(row.art)).toBe(true);
    }
    for (const row of cave.FACILITIES) {
      expect(caveFacilityArtKey(row.id)).toBe(row.art);
      expect(hasPlanBArt(row.art)).toBe(true);
    }
    for (const row of cave.PLANTS) {
      expect(cavePlantArtKey(row.id)).toBe(row.art);
      expect(hasPlanBArt(row.art)).toBe(true);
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
    expect(skillArtKey('liuJian')).toBe('skill_liu_jian');
    expect(skillArtKey('xuanZhu')).toBe('skill_xuan_zhu');
    expect(skillArtKey('xueLian')).toBe('skill_xue_lian');
    expect(skillArtKey('../secret')).toBeNull();
    expect(titleArtKey('a/b')).toBeNull();
    await expect(resolvePlanBArt('../../secret')).resolves.toBeNull();
    await expect(resolvePlanBArt('not_a_real_key')).resolves.toBeNull();
  });
});
