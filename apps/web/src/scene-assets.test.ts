import { describe, expect, it } from 'vitest';
import {
  CORE_ARTIFACT_IDS,
  SCENE_ASSETS,
  artifactSceneKey,
  dungeonBossSceneKey,
  dungeonSceneKey,
  hasSceneSource,
  natalSceneKey,
  resolveSceneAsset,
  transmissionSceneKey,
  wuxingSceneKey,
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
    expect(Object.keys(SCENE_ASSETS)).toHaveLength(52);
    for (const key of Object.keys(SCENE_ASSETS) as SceneAssetKey[]) {
      const asset = SCENE_ASSETS[key];
      expect(asset.width).toBeGreaterThan(0);
      expect(asset.height).toBeGreaterThan(0);
    }
    expect(SCENE_ASSETS.tx_di).toMatchObject({ width: 1320, height: 570, shape: 'banner' });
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
});
