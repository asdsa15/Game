/**
 * 据点页节点图模型（L3，纯函数、无 Vue 依赖、无规则）。
 *
 * 职责边界（写进方案的拍板结论）：
 * - `WorldMapPanel.vue`（弹层）仍是**移动与全州浏览的唯一入口**：选州、迁州、看全图连线；
 * - 本模块只回答"我此刻所在的州里有哪些地点、这里能做什么"，不提供迁州、不重画全图；
 * - 地点动作原样来自内容表 `LOCATIONS.actions`，这里只做去重与排序，不新增动作、不改规则。
 *
 * 因此"你在此处"只能落在**州**这一层：core 的 `state.place` 存的就是 REGIONS.id，
 * 没有地点粒度的当前位置，不能凭空标某个地点"你在此处"。
 */

export interface LocationAction {
  id: string;
  label: string;
  kind: string;
}

export interface LocationRow {
  id: string;
  name: string;
  kind: string;
  region: string;
  desc: string;
  art: string;
  actions: LocationAction[];
}

export interface RouteRow {
  id: string;
  from: string;
  to: string;
  days: number;
  needRealm: number;
  desc: string;
}

export interface MapNode {
  id: string;
  name: string;
  kind: string;
  art: string;
  desc: string;
  actions: LocationAction[];
  /** 由本州路线推出的邻接地点 id（无路线则为空数组）。 */
  next: string[];
}

export interface ActionChip {
  /** 同一 kind 只留一枚 chip，id 取首次出现的动作 id。 */
  id: string;
  label: string;
  kind: string;
  /** 提供该动作的前几处地点名，用于 chip 的 title。 */
  places: string[];
}

const ORDER = [
  'sect',
  'market',
  'village',
  'cave',
  'spirit_land',
  'ruin',
  'dungeon_gate',
  'danger',
];

function rank(kind: string): number {
  const index = ORDER.indexOf(kind);
  return index < 0 ? ORDER.length : index;
}

/** 本州地点，按"有人气 → 危险"的固定顺序排，保证同一存档每次打开顺序一致。 */
export function placesOfRegion(locations: readonly LocationRow[], region: string): LocationRow[] {
  return locations
    .filter((row) => row.region === region)
    .sort((a, b) => rank(a.kind) - rank(b.kind) || a.id.localeCompare(b.id));
}

/** 只保留两端都在本州的地点路线，用于节点连线。 */
export function routesWithin(routes: readonly RouteRow[], placeIds: readonly string[]): RouteRow[] {
  const inside = new Set(placeIds);
  return routes.filter((row) => inside.has(row.from) && inside.has(row.to));
}

/** 节点图：地点 + 各自在本州内的后继节点（无后继即链尾）。 */
export function buildNodes(places: readonly LocationRow[], routes: readonly RouteRow[]): MapNode[] {
  const ids = places.map((row) => row.id);
  const inside = routesWithin(routes, ids);
  return places.map((place) => ({
    id: place.id,
    name: place.name,
    kind: place.kind,
    art: place.art,
    desc: place.desc,
    actions: place.actions,
    next: inside.filter((route) => route.from === place.id).map((route) => route.to),
  }));
}

/**
 * 「此处可做」列表：把本州所有地点的动作去重合并。
 *
 * 去重键是动作的 `kind`（不是 id）：同一"入市打探"在多个坊市里 id 相同、
 * 但"入原历练 / 循径而行"这类 id 不同而行为相同的动作，合并后玩家看到的是
 * "能做什么"而不是"在哪能做"。首个地点的文案优先。
 */
export function actionChips(places: readonly LocationRow[]): ActionChip[] {
  const byKind = new Map<string, ActionChip>();
  for (const place of places) {
    for (const action of place.actions) {
      const existing = byKind.get(action.kind);
      if (existing) {
        if (!existing.places.includes(place.name)) existing.places.push(place.name);
        continue;
      }
      byKind.set(action.kind, {
        id: action.id,
        label: action.label,
        kind: action.kind,
        places: [place.name],
      });
    }
  }
  return [...byKind.values()];
}

/** 动作 kind → core 命令（与 WorldMapPanel 同一张表，保持两处不漂移）。 */
export function commandOf(kind: string): { name: string; args: unknown[] } | null {
  if (kind === 'explore') return { name: 'do_xing', args: ['wild'] };
  if (kind === 'market') return { name: 'do_xing', args: ['market'] };
  if (kind === 'rest') return { name: 'do_rest', args: [1] };
  if (kind === 'meet') return { name: 'do_meetnp', args: [] };
  if (kind === 'ruinsearch') return { name: 'do_ruinsearch', args: [] };
  if (kind === 'combat') return { name: 'start-combat', args: [] };
  return null;
}
