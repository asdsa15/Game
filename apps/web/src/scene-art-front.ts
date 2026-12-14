/**
 * P0 三方案（批次七/八）前端布局与玩法视觉的解析器（2026-12-12）。
 *
 * 拆出自 scene-assets.ts（file-budget 250 行上限）：这批键只服务新前端页面与
 * 神道/兽苑玩法卡，映射规则独立成文；消费方仍统一从 `../scene-assets` 取函数。
 */
import type { SceneAssetKey } from './scene-assets.generated';
import { SCENE_ASSETS } from './scene-loader';

const byKey = (k: string): SceneAssetKey | null =>
  Object.hasOwn(SCENE_ASSETS, k) ? (k as SceneAssetKey) : null;

/** 五州舆图画布（据点节点图底图，1200×900，与 REGIONS.id 同名）。 */
const MAP_CANVAS_REGIONS: readonly string[] = [
  'qingyue',
  'nanyue',
  'xisha',
  'beiyuan',
  'zhongzhou',
];
export function mapCanvasSceneKey(region: unknown): SceneAssetKey | null {
  const v = String(region ?? '');
  return MAP_CANVAS_REGIONS.includes(v) ? byKey(`front_map_canvas_${v}`) : null;
}

/** 四艺工作台主舞台（炼丹/铸器/制符/布阵，与四艺 art.id 同名）。 */
const WORKBENCH_ART_IDS: readonly string[] = ['dan', 'qi', 'fu', 'zhen'];
export function workbenchSceneKey(artId: unknown): SceneAssetKey | null {
  const v = String(artId ?? '');
  return WORKBENCH_ART_IDS.includes(v) ? byKey(`front_workbench_${v}`) : null;
}

/** 信仰天劫三型（W7-2）：core kind ascend/resentment/heart → 生图键 resent/cut/ascend。 */
const SHEN_TRIB_ART: Record<string, string> = {
  resentment: 'resent',
  heart: 'cut',
  ascend: 'ascend',
};
export function shenTribSceneKey(kind: unknown): SceneAssetKey | null {
  const v = SHEN_TRIB_ART[String(kind ?? '')];
  return v ? byKey(`front_event_shentrib_${v}`) : null;
}

/** 邪祀幕次 → 幕横幅；幕三《香火成牢》图已入库，XIESI_ACTS 表行待文案接入批补齐。 */
export function xiesiActArtKey(act: unknown): SceneAssetKey | null {
  const n = Math.trunc(Number(act ?? 0));
  return n >= 1 && n <= 3 ? byKey(`front_event_xiesi_${n}`) : null;
}

/** 神廷四司司徽：中文司名（TIANJIANG_ROSTER.office）→ 印章式司徽。 */
const SHEN_OFFICE_ART: Record<string, string> = {
  巡天司: 'xuntian',
  镇岳司: 'zhenyue',
  司命司: 'siming',
  纠察司: 'jiucha',
};
export function shenOfficeSceneKey(office: unknown): SceneAssetKey | null {
  const v = SHEN_OFFICE_ART[String(office ?? '')];
  return v ? byKey(`front_shen_office_${v}`) : null;
}

/**
 * 兽阵阵纹：24 阵（6 族×4 档）共享三张阵纹底图，按族语义分组——
 * 斗/疾（攻伐）→ 金线阵纹，护/藏（守御）→ 群兽行军，聚/混（聚灵）→ 紫黑涡流。
 */
const BEAST_FORMATION_FAM_ART: Record<string, string> = {
  dou: '1',
  ji: '1',
  hu: '2',
  cang: '2',
  ju: '3',
  hun: '3',
};
export function beastFormationSceneKey(id: unknown): SceneAssetKey | null {
  const m = /^formation_([a-z]+)_\d+$/.exec(String(id ?? ''));
  const v = m ? BEAST_FORMATION_FAM_ART[m[1]!] : null;
  return v ? byKey(`front_beast_formation_${v}`) : null;
}
