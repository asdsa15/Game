export type SceneShape = 'square' | 'banner';

interface SceneDefinition {
  filename: string;
  alt: string;
  mark: string;
  width: number;
  height: number;
  shape: SceneShape;
}

/** 稳定 key 与文件名分离：素材后补、扩展名变化或暂时缺图都不影响调用方。 */
const definitions = {
  natal_sword: {
    filename: 'natal_sword',
    alt: '本命飞剑',
    mark: '剑',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_seal: {
    filename: 'natal_seal',
    alt: '本命法印',
    mark: '印',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_mirror: {
    filename: 'natal_mirror',
    alt: '本命宝镜',
    mark: '镜',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_bell: {
    filename: 'natal_bell',
    alt: '本命神钟',
    mark: '钟',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_banner: {
    filename: 'natal_banner',
    alt: '本命魂幡',
    mark: '幡',
    width: 768,
    height: 768,
    shape: 'square',
  },
  tx_di: {
    filename: 'tx_di',
    alt: '残碑问法',
    mark: '碑',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_di2: {
    filename: 'tx_di2',
    alt: '雨中送伞人',
    mark: '伞',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_tian: {
    filename: 'tx_tian',
    alt: '洞天传音',
    mark: '音',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_tian2: {
    filename: 'tx_tian2',
    alt: '雪中授剑',
    mark: '雪',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_xian: {
    filename: 'tx_xian',
    alt: '太阴垂照',
    mark: '月',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  artifact_jiuzhuan: {
    filename: 'artifact_jiuzhuan',
    alt: '九转飞剑',
    mark: '九',
    width: 640,
    height: 640,
    shape: 'square',
  },
  artifact_taiyin: {
    filename: 'artifact_taiyin',
    alt: '太阴宝鉴',
    mark: '阴',
    width: 640,
    height: 640,
    shape: 'square',
  },
  artifact_wanling: {
    filename: 'artifact_wanling',
    alt: '万灵幡',
    mark: '灵',
    width: 640,
    height: 640,
    shape: 'square',
  },
} as const satisfies Record<string, SceneDefinition>;

export type SceneAssetKey = keyof typeof definitions;

export interface SceneAsset extends SceneDefinition {
  key: SceneAssetKey;
}

export interface ResolvedSceneAsset extends SceneAsset {
  src: string | null;
}

const extensions = ['avif', 'webp', 'png', 'jpeg', 'jpg'] as const;
const sceneModules = import.meta.glob<string>(
  '../../../art/scenes/{natal_*,tx_*,artifact_*}.{avif,webp,png,jpeg,jpg}',
  { query: '?url', import: 'default' },
);

function findSceneLoader(filename: string): (() => Promise<string>) | null {
  const entries = Object.entries(sceneModules);
  for (const extension of extensions) {
    const suffix = `/${filename}.${extension}`;
    const match = entries.find(([path]) => path.endsWith(suffix));
    if (match) return match[1];
  }
  return null;
}

export const SCENE_ASSETS = Object.fromEntries(
  (Object.keys(definitions) as SceneAssetKey[]).map((key) => [
    key,
    { key, ...definitions[key] },
  ]),
) as Record<SceneAssetKey, SceneAsset>;

const sceneLoaders = Object.fromEntries(
  (Object.keys(definitions) as SceneAssetKey[]).map((key) => [
    key,
    findSceneLoader(definitions[key].filename),
  ]),
) as Record<SceneAssetKey, (() => Promise<string>) | null>;

export function hasSceneSource(key: SceneAssetKey): boolean {
  return sceneLoaders[key] !== null;
}

/** 单图缺失或网络失败只回退该图，不阻断游戏模块加载。 */
export async function resolveSceneAsset(key: SceneAssetKey): Promise<ResolvedSceneAsset> {
  const loader = sceneLoaders[key];
  if (!loader) return { ...SCENE_ASSETS[key], src: null };
  try {
    return { ...SCENE_ASSETS[key], src: await loader() };
  } catch {
    return { ...SCENE_ASSETS[key], src: null };
  }
}

export const CORE_ARTIFACT_SCENES = {
  jiuzhuan: 'artifact_jiuzhuan',
  taiyinBao: 'artifact_taiyin',
  wanlingfan: 'artifact_wanling',
} as const satisfies Record<string, SceneAssetKey>;

export const CORE_ARTIFACT_IDS = Object.keys(CORE_ARTIFACT_SCENES) as Array<
  keyof typeof CORE_ARTIFACT_SCENES
>;

const natalScenes: Record<string, SceneAssetKey> = {
  sword: 'natal_sword',
  seal: 'natal_seal',
  mirror: 'natal_mirror',
  bell: 'natal_bell',
  banner: 'natal_banner',
};

const transmissionScenes: Record<string, SceneAssetKey> = {
  tx_di: 'tx_di',
  tx_di2: 'tx_di2',
  tx_tian: 'tx_tian',
  tx_tian2: 'tx_tian2',
  tx_xian: 'tx_xian',
};

function pendingId(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' ? row.id : '';
}

export function natalSceneKey(form: unknown): SceneAssetKey {
  const value = String(form ?? '');
  return Object.hasOwn(natalScenes, value) ? natalScenes[value]! : 'natal_sword';
}

export function transmissionSceneKey(value: unknown): SceneAssetKey | null {
  const id = pendingId(value);
  return Object.hasOwn(transmissionScenes, id) ? transmissionScenes[id]! : null;
}

export function artifactSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(CORE_ARTIFACT_SCENES, value)
    ? CORE_ARTIFACT_SCENES[value as keyof typeof CORE_ARTIFACT_SCENES]
    : null;
}
