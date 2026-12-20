import { describe, expect, it } from 'vitest';
import {
  beastEvolSceneKey,
  beastFormationSceneKey,
  CORE_ARTIFACT_IDS,
  SCENE_ASSETS,
  artifactSceneKey,
  breakSceneKey,
  dungeonBossSceneKey,
  dungeonSceneKey,
  endingSceneKey,
  hasSceneSource,
  mapCanvasSceneKey,
  natalSceneKey,
  npcExtSceneKey,
  pillarSceneKey,
  regionSceneKey,
  resolveSceneAsset,
  shenOfficeSceneKey,
  shenTribSceneKey,
  tianjiangSceneKey,
  transmissionSceneKey,
  tribSceneKey,
  wuxingSceneKey,
  workbenchSceneKey,
  xiesiActArtKey,
  type SceneAssetKey,
} from './scene-assets';

describe('scene asset registry', () => {
  it('exposes stable legacy and frontend keys with layout dimensions', () => {
    expect(Object.keys(SCENE_ASSETS).slice(0, 13)).toEqual([
      'natal_sword',
      'natal_seal',
      'natal_mirror',
      'natal_bell',
      'natal_banner',
      'tx_di',
      'tx_di2',
      'tx_tian',
      'tx_tian2',
      'tx_xian',
      'artifact_jiuzhuan',
      'artifact_taiyin',
      'artifact_wanling',
    ]);
    // 2026-12-06 P2：删掉重复的 front_foe_ghost_mid（与 front_foe_gui_mid 同一张「中阶诡修」，
    // 且无任何代码或内容表引用），注册总数 277 → 276。
    // 2026-12-07 P0 批次一：三方案新增美术 46 键（灵兽六类/家族项目/三关/道果/投胎帖/神祠/神域/显圣），276 → 322。
    // 2026-12-09 P0 批次二：三方案新增美术 20 键（兽劫/器劫/器域/宗门建筑/小比/家族设施），322 → 342。
    // 2026-12-10 P0 批次三：灵兽进化 12 + 天将 6 + 结局横幅 3，342 → 363。
    // 2026-12-10 P0 批次四：神廷二十二员僚属立绘，363 → 385。
    // 2026-12-10 P0 批次五/六：真君临世 + 神格飞升结局横幅，385 → 387。
    // 2026-12-12 P0 批次七：五州舆图画布 5 + 四艺工作台 4 + 灵窍意象 1，387 → 397。
    // 2026-12-12 P0 批次八：信仰天劫 3 + 邪祀三幕 3 + 四司司徽 4 + 兽阵阵纹 3，397 → 410。
    // 2026-12-17 P0 批次九：洞府罗盘 1 + 神道香火/神域 2，410 → 413。
    // 2026-12-18 B2 叙事镜头八张：遗迹五镜 + 生辰三镜（story 1600×900），413 → 421。
    // 2026-12-18 D3 按需补图三十张：地方生活六 + 供药大比与关系灵兽十二 + 人物肖像十二（含 v3/npc-ext 挪键八张同名替换），421 → 443。
    // 2026-12-19 洞府行事舞台横竖原画两张：横版 story 1600×900 + 竖版 portrait_scene 900×1200，443 → 445。
    expect(Object.keys(SCENE_ASSETS)).toHaveLength(445);
    for (const key of Object.keys(SCENE_ASSETS) as SceneAssetKey[]) {
      const asset = SCENE_ASSETS[key];
      expect(asset.width).toBeGreaterThan(0);
      expect(asset.height).toBeGreaterThan(0);
    }
    expect(SCENE_ASSETS.tx_di).toMatchObject({ width: 1320, height: 570, shape: 'banner' });
    expect(SCENE_ASSETS.front_scene_dongfu_stage).toMatchObject({
      width: 1600,
      height: 900,
      shape: 'banner',
    });
    expect(SCENE_ASSETS.front_scene_dongfu_stage_vert).toMatchObject({
      width: 900,
      height: 1200,
      shape: 'portrait',
    });
    expect(SCENE_ASSETS.natal_sword).toMatchObject({ width: 768, height: 768, shape: 'square' });
    expect(SCENE_ASSETS.artifact_wanling).toMatchObject({
      width: 640,
      height: 640,
      shape: 'square',
    });
    expect(SCENE_ASSETS.front_character_protagonist).toMatchObject({
      width: 512,
      height: 768,
      shape: 'portrait',
    });
    expect(SCENE_ASSETS.front_moment_combat).toMatchObject({
      width: 1600,
      height: 960,
      shape: 'banner',
    });
    // 2026-12-18 B2 叙事镜头：story shape 映射 banner，画面区 16:9 与 StoryCard 宽幅画框一致。
    expect(SCENE_ASSETS.front_story_ruin_r01).toMatchObject({
      width: 1600,
      height: 900,
      shape: 'banner',
    });
    expect(hasSceneSource('front_story_birthday_b01')).toBe(true);
    // D3 三十张新键 shape 断言：place banner 1320×570 / 事件 story 1600×900 / 肖像 square 512×512。
    expect(SCENE_ASSETS.front_place_yaowang_gate).toMatchObject({
      width: 1320,
      height: 570,
      shape: 'banner',
    });
    expect(SCENE_ASSETS.front_event_sect_meet_duel).toMatchObject({
      width: 1600,
      height: 900,
      shape: 'banner',
    });
    expect(SCENE_ASSETS.front_npc_guqingxuan).toMatchObject({
      width: 512,
      height: 512,
      shape: 'square',
    });
    expect(hasSceneSource('front_event_rel_yaochenzi')).toBe(true);
    expect(hasSceneSource('front_npc_bainingshuang')).toBe(true);
  });

  it('resolves every generated frontend asset and maps five elements', async () => {
    for (const key of Object.keys(SCENE_ASSETS) as SceneAssetKey[]) {
      if (!key.startsWith('front_')) continue;
      expect(hasSceneSource(key), key).toBe(true);
      const asset = await resolveSceneAsset(key);
      expect(asset.src, key).toEqual(expect.any(String));
    }
    expect(wuxingSceneKey('metal')).toBe('front_wuxing_jin');
    expect(wuxingSceneKey('water')).toBe('front_wuxing_shui');
    expect(wuxingSceneKey('wood')).toBe('front_wuxing_mu');
    expect(wuxingSceneKey('fire')).toBe('front_wuxing_huo');
    expect(wuxingSceneKey('earth')).toBe('front_wuxing_tu');
    expect(wuxingSceneKey('unknown')).toBeNull();
    expect(dungeonSceneKey('yaowang_gu')).toBe('front_dungeon_yaowang');
    expect(dungeonSceneKey('jianzhong')).toBe('front_dungeon_jianzhong');
    expect(dungeonSceneKey('guixu')).toBe('front_dungeon_guixu');
    expect(dungeonBossSceneKey('guixu')).toBe('front_dungeon_guixu_boss');
    expect(dungeonSceneKey('unknown')).toBeNull();
    expect(mapCanvasSceneKey('qingyue')).toBe('front_map_canvas_qingyue');
    expect(mapCanvasSceneKey('zhongzhou')).toBe('front_map_canvas_zhongzhou');
    expect(mapCanvasSceneKey('nowhere')).toBeNull();
    expect(workbenchSceneKey('dan')).toBe('front_workbench_dan');
    expect(workbenchSceneKey('zhen')).toBe('front_workbench_zhen');
    expect(workbenchSceneKey('herb')).toBeNull();
    // P0 批次八：天劫 kind 映射 / 邪祀幕次 / 四司中文名 / 兽阵族分组。
    expect(shenTribSceneKey('resentment')).toBe('front_event_shentrib_resent');
    expect(shenTribSceneKey('heart')).toBe('front_event_shentrib_cut');
    expect(shenTribSceneKey('ascend')).toBe('front_event_shentrib_ascend');
    expect(shenTribSceneKey('drought')).toBeNull();
    expect(xiesiActArtKey(1)).toBe('front_event_xiesi_1');
    expect(xiesiActArtKey(2)).toBe('front_event_xiesi_2');
    // 幕三图已入库，解析器放开到 3；XIESI_ACTS 表行待文案接入批。
    expect(xiesiActArtKey(3)).toBe('front_event_xiesi_3');
    expect(xiesiActArtKey(4)).toBeNull();
    expect(xiesiActArtKey(null)).toBeNull();
    expect(shenOfficeSceneKey('巡天司')).toBe('front_shen_office_xuntian');
    expect(shenOfficeSceneKey('纠察司')).toBe('front_shen_office_jiucha');
    expect(shenOfficeSceneKey('斗部')).toBeNull();
    expect(beastFormationSceneKey('formation_dou_1')).toBe('front_beast_formation_1');
    expect(beastFormationSceneKey('formation_cang_4')).toBe('front_beast_formation_2');
    expect(beastFormationSceneKey('formation_hun_2')).toBe('front_beast_formation_3');
    expect(beastFormationSceneKey('formation_unknown_1')).toBeNull();
    expect(beastFormationSceneKey('natal_sword')).toBeNull();
  }, 20_000);

  it('resolves a scene independently without requiring every image to exist', async () => {
    const asset = await resolveSceneAsset('natal_sword');
    expect(asset).toMatchObject({ key: 'natal_sword', width: 768, height: 768 });
    expect(asset.src === null || typeof asset.src === 'string').toBe(true);
  });

  it('maps content ids without depending on image availability', () => {
    expect(natalSceneKey('bell')).toBe('natal_bell');
    expect(natalSceneKey('unknown')).toBe('natal_sword');
    expect(transmissionSceneKey('tx_tian2')).toBe('tx_tian2');
    expect(transmissionSceneKey({ id: 'tx_xian' })).toBe('tx_xian');
    expect(transmissionSceneKey('not-a-transmission')).toBeNull();
    expect(transmissionSceneKey('constructor')).toBeNull();
    expect(CORE_ARTIFACT_IDS).toEqual(['jiuzhuan', 'taiyinBao', 'wanlingfan']);
    expect(artifactSceneKey('jiuzhuan')).toBe('artifact_jiuzhuan');
    expect(artifactSceneKey('taiyinBao')).toBe('artifact_taiyin');
    expect(artifactSceneKey('wanlingfan')).toBe('artifact_wanling');
    expect(artifactSceneKey('pillHp')).toBeNull();
    expect(artifactSceneKey('toString')).toBeNull();
  });

  it('maps P3 ritual, ending and region scenes (§4.1)', () => {
    expect(breakSceneKey(0)).toBe('break_0');
    expect(breakSceneKey(4)).toBe('break_4');
    expect(breakSceneKey(9)).toBe('break_5'); // 越界取最高阶
    expect(breakSceneKey(-1)).toBeNull();
    expect(tribSceneKey('lei')).toBe('trib_lei');
    expect(tribSceneKey('gu')).toBe('trib_gu');
    expect(tribSceneKey('yan')).toBeNull();
    expect(endingSceneKey('ascend')).toBe('end_ascend');
    // P0 批次三：正觉/魔决专图上线；邪祀图已备但 W7 结局登记前不会从结局流取到。
    expect(endingSceneKey('zhengjue')).toBe('front_ending_zhengjue');
    expect(endingSceneKey('mojue')).toBe('front_ending_mojue');
    expect(endingSceneKey('xieju')).toBe('front_ending_xieju');
    expect(endingSceneKey('yinsi')).toBe('front_ending_xieju');
    expect(endingSceneKey('shenjun')).toBe('front_ending_shenjun');
    expect(endingSceneKey('shenge')).toBe('front_ending_shenge');
    // P0 批次三：灵兽进化（id+阶段）与天将（司职短名）语义化取图；非法 id/阶段回 null。
    expect(beastEvolSceneKey('huyao', 2)).toBe('front_beast_evol_huyao_2');
    expect(beastEvolSceneKey('leiying', 3)).toBe('front_beast_evol_leiying_3');
    expect(beastEvolSceneKey('huyao', 1)).toBeNull();
    expect(beastEvolSceneKey('nope', 2)).toBeNull();
    expect(tianjiangSceneKey('lei')).toBe('front_tianjiang_lei');
    expect(tianjiangSceneKey('cai')).toBe('front_tianjiang_cai');
    // P0 批次四：二十二员僚属同走 front_tianjiang_ 前缀，CelestialGallery 同函数取图。
    expect(tianjiangSceneKey('officer_xuan_tan')).toBe('front_tianjiang_officer_xuan_tan');
    expect(tianjiangSceneKey('officer_bai_ze')).toBe('front_tianjiang_officer_bai_ze');
    expect(tianjiangSceneKey('nope')).toBeNull();
    expect(pillarSceneKey(3)).toBe('pillar_3');
    expect(pillarSceneKey(12)).toBe('pillar_7');
    expect(pillarSceneKey(-2)).toBeNull();
    expect(regionSceneKey('zhongzhou')).toBe('zhou_zhongzhou');
    expect(regionSceneKey('nowhere')).toBeNull();
    expect(SCENE_ASSETS.trib_gu).toMatchObject({ width: 1320, height: 570, shape: 'banner' });
    expect(SCENE_ASSETS.end_fall).toMatchObject({ width: 1600, height: 900, shape: 'banner' });
    expect(hasSceneSource('break_0')).toBe(true);
    expect(hasSceneSource('trib_gu')).toBe(true);
    expect(hasSceneSource('pillar_7')).toBe(true);
    expect(hasSceneSource('wild')).toBe(true);
  });

  it('maps the 26 npc portraits（14 ext + 12 d3，含 plan-b 同名升级）', () => {
    expect(npcExtSceneKey('luzhiwei')).toBe('front_npc_luzhiwei');
    expect(npcExtSceneKey('taixuzi')).toBe('front_npc_taixuzi');
    // D3 起 guqingxuan 等旧人立绘经 d3-ondemand 批注册进注册表，前缀回退可命中。
    expect(npcExtSceneKey('guqingxuan')).toBe('front_npc_guqingxuan');
    expect(npcExtSceneKey('constructor')).toBeNull();
    expect(npcExtSceneKey('../etc')).toBeNull();
    expect(npcExtSceneKey(undefined)).toBeNull();
    const npcKeys = Object.keys(SCENE_ASSETS).filter((key) => key.startsWith('front_npc_'));
    // D3 挪键后构成：npc-ext 余 20 + d3-ondemand 12（其中 6 键自本表挪入、6 键接管 plan-b 旧 19 位同名高清替换）。
    expect(npcKeys).toHaveLength(32);
    for (const key of npcKeys as SceneAssetKey[]) {
      expect(SCENE_ASSETS[key]).toMatchObject({ width: 512, height: 512, shape: 'square' });
      expect(hasSceneSource(key), key).toBe(true);
    }
  });
});
