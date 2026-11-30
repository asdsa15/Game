/** 方案 B 图片键注册表：组件只消费稳定键，不猜测生成目录或修订版本。 */
const modules = import.meta.glob<string>('../../../art/plan-b/{spirits,npcs,celestial}/*.jpg', {
  query: '?url',
  import: 'default',
});

const loaders = new Map<string, () => Promise<string>>();
for (const [path, load] of Object.entries(modules)) {
  const match = path.match(/\/plan-b\/(?:spirits|npcs|celestial)\/([^/]+)\.jpg$/);
  if (match) loaders.set(match[1]!, load);
}

const SAFE_KEY = /^[a-z][a-z0-9_]*$/;

/** 图片缺失时返回 null，由调用方显示文字回退，不阻塞游戏。 */
export async function resolvePlanBArt(key: string): Promise<string | null> {
  if (!SAFE_KEY.test(key)) return null;
  const load = loaders.get(key);
  if (!load) return null;
  try {
    return await load();
  } catch {
    return null;
  }
}

export function hasPlanBArt(key: string): boolean {
  return SAFE_KEY.test(key) && loaders.has(key);
}

export function spiritArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `spirit_${id}` : null;
}

export function npcArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `npc_${id}` : null;
}

// TIANJIANG 内容顺序：甲、乙、丙、丁、戊、己、庚、辛、壬、癸。
const TIAN_GAN_KEYS = [
  'tian_a',
  'tian_bing',
  'tian_ding',
  'tian_wu',
  'tian_ji',
  'tian_geng',
  'tian_xin',
  'tian_ren',
  'tian_gui',
  'tian_yi',
] as const;

// DIZHA 内容顺序从寅开始；文件名按子丑寅卯常规顺序，不能直接按数组下标对应。
const DI_ZHI_KEYS = [
  'di_yin',
  'di_mao',
  'di_chen',
  'di_si',
  'di_wu',
  'di_wei',
  'di_shen',
  'di_you',
  'di_xu',
  'di_hai',
  'di_zi',
  'di_chou',
] as const;

export function celestialArtKey(kind: 'tian' | 'di', index: number): string | null {
  if (!Number.isInteger(index)) return null;
  const keys = kind === 'tian' ? TIAN_GAN_KEYS : DI_ZHI_KEYS;
  return keys[index] ?? null;
}

export const PLAN_B_ART_CELESTIAL_COUNT = TIAN_GAN_KEYS.length + DI_ZHI_KEYS.length;
