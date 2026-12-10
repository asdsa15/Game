import {
  SCENE_ASSET_DEFINITIONS,
  type SceneAssetKey,
  type SceneDefinition,
} from './scene-assets.generated';

export interface SceneAsset extends SceneDefinition {
  key: SceneAssetKey;
}

export interface ResolvedSceneAsset extends SceneAsset {
  src: string | null;
}

const extensions = ['avif', 'webp', 'png', 'jpeg', 'jpg'] as const;
const sceneModules = import.meta.glob<string>(
  '../../../art/scenes/{natal_*,tx_*,artifact_*,front_*,break_*,pillar_*,trib_*,end_*,zhou_*,cave,sect,market,temple,dongtian,dying,over,wild}.{avif,webp,png,jpeg,jpg}',
  { query: '?url', import: 'default', eager: true },
);

function findSceneSource(filename: string): string | null {
  const entries = Object.entries(sceneModules);
  for (const ext of extensions) {
    const hit = entries.find(([path]) => path.endsWith(`/${filename}.${ext}`));
    if (hit) return hit[1];
  }
  return null;
}

export const SCENE_ASSETS = Object.fromEntries(
  (Object.keys(SCENE_ASSET_DEFINITIONS) as SceneAssetKey[]).map((key) => [
    key,
    { key, ...SCENE_ASSET_DEFINITIONS[key] },
  ]),
) as Record<SceneAssetKey, SceneAsset>;

const sceneLoaders = Object.fromEntries(
  (Object.keys(SCENE_ASSET_DEFINITIONS) as SceneAssetKey[]).map((key) => [
    key,
    findSceneSource(SCENE_ASSET_DEFINITIONS[key].filename),
  ]),
) as Record<SceneAssetKey, string | null>;

export function hasSceneSource(key: SceneAssetKey): boolean {
  return sceneLoaders[key] !== null;
}

/** 单图缺失或网络失败只回退该图，不阻断游戏模块加载。 */
export async function resolveSceneAsset(key: SceneAssetKey): Promise<ResolvedSceneAsset> {
  return { ...SCENE_ASSETS[key], src: sceneLoaders[key] };
}
