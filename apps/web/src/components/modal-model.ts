import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, npcLifeViewOf, readReserveSkills, supplyFavorCards } from '@wendao/core';
import {
  equippedShentongLabel,
  equippedSkillLabel,
  itemDisplayName,
  npcDisplayName,
  shentongDisplayName,
  skillDisplayName,
} from '../content-name';
import { shentongArtKey, skillArtKey } from '../plan-b-art';
import { eventArtKey, npcExtSceneKey, type SceneAssetKey } from '../scene-assets';
import { withEventTheme } from '../event-theme';

export type ContentSource = Readonly<Record<string, unknown>>;
export type LegacyView = Record<string, unknown>;

export interface ModalAction {
  kind: 'world' | 'core';
  command: string;
  args: unknown[];
  label: string;
  hint?: string;
  disabledReason?: string;
}

export interface BagItemModel {
  id: string;
  name: string;
  description: string;
  count: number;
  category: 'item' | 'material' | 'talisman';
}

export interface EquippedItemModel {
  slot: string;
  slotName: string;
  id: string;
  name: string;
  description: string;
}

export interface EquippedArtModel {
  id: string;
  name: string;
  kind: '术法' | '神通' | '杀招';
  label: string;
}

export interface BagModel {
  stones: number;
  items: BagItemModel[];
  equipped: EquippedItemModel[];
  skillsEquip: EquippedArtModel[];
  stEquip: EquippedArtModel[];
}

export interface ArtModel {
  id: string;
  name: string;
  description: string;
  level: string;
  learned: boolean;
  equipped: boolean;
  reserved?: boolean;
  action: ModalAction | null;
  reserveAction?: ModalAction | null;
  artKey?: string;
}

export interface ArtsModel {
  skills: ArtModel[];
  shentong: ArtModel[];
  skillSlots: { used: number; limit: number; nextHint: string };
}

export interface BreakOption {
  value: string;
  label: string;
  description?: string;
  selected: boolean;
  disabledReason?: string;
  action: ModalAction | null;
}

export interface QuenchNeedModel {
  level: number;
  name: string;
  stones: number;
  herbId: string;
  herbName: string;
  herbNeed: number;
  herbOwned: number;
  disabledReason?: string;
}

export interface BreakFavorModel {
  slotId: string;
  buyerName: string;
  waivedReward: number;
  statusLabel: string;
  active: boolean;
  selected: boolean;
  canPrepare: boolean;
  prepareLabel: string;
  prepareReason: string;
  prepareAction: ModalAction;
  canRescue: boolean;
  rescueLabel: string;
  rescueReason: string;
  rescueKind: 'scar' | 'hp' | '';
  rescueAction: ModalAction | null;
}

export interface BreakModel {
  cultivation: string;
  realmName: string;
  stageName: string;
  /** P3：破境横幅按境界序选图（break_0~5）。 */
  realmIndex: number;
  xiuwei: number;
  need: number | null;
  xianghuo: number;
  pillarNeed: number | null;
  quenchLevel: number;
  prep: { place: string; pill: string | null; guard: string | null; favor: string | null };
  places: BreakOption[];
  pills: BreakOption[];
  guards: BreakOption[];
  favors: BreakFavorModel[];
  quenchNext: QuenchNeedModel | null;
  breakAction: ModalAction;
  quenchAction: ModalAction;
}

export interface NpcAskModel {
  index: number;
  label: string;
  reply: string;
  favor: number;
  action: ModalAction | null;
}

export interface NpcModel {
  id: string;
  name: string;
  role: string;
  favor: number;
  met: boolean;
  alive: boolean;
  /** 当前境界名（NPC 自主生命线，随月推进自行破境） */
  realmName: string;
  /** 自主生命线：闭关 / 远游 / 坐镇 / 坐化（Feat-5 · 方向四） */
  lifeState: string;
  lifeSaved: string;
  lifeLabel: string;
  lifeTone: string;
  lifeNote: string;
  /** 结局标记（寿终等），存续中为空 */
  fate: string;
  asks: NpcAskModel[];
}

/**
 * F8 的 26 条新 NPC（`NPC_EXT`）。与 `NpcModel` 分开是因为语义不同：
 * 那 19 条是**存档里已相识的人**（`legacy.npcs` 才有条目），这 26 条是
 * **世界现有的世人**——未见也可见，属于人物志，不该由存档状态决定是否展示。
 */
export interface NpcExtModel {
  id: string;
  name: string;
  role: string;
  regionName: string;
  locationName: string;
  look: string;
  /** 512×512 方图；缺图时为 null，由组件回落到姓氏占位。 */
  art: SceneAssetKey | null;
  met: boolean;
  alive: boolean;
  lifeLabel: string;
  lifeTone: string;
}

export interface SocialTodoModel {
  id: string;
  title: string;
  description: string;
  actions: ModalAction[];
}

export interface SocialHookModel {
  id: string;
  from: string;
  given: string;
  hint: string;
  due: string;
  done: boolean;
}

export interface SocialModel {
  stones: number;
  npcs: NpcModel[];
  /** NPC_EXT 的 26 条世人（人物志；未见也可浏览）。 */
  npcExt: NpcExtModel[];
  todos: SocialTodoModel[];
  hooks: SocialHookModel[];
  meetAction: ModalAction | null;
}

export interface EncounterOptionModel {
  id: string;
  label: string;
  effect: string;
  action: ModalAction | null;
}

export interface EncounterModel {
  pending: boolean;
  title: string;
  description: string;
  poem: string;
  options: EncounterOptionModel[];
  /** 奇遇插画（展示侧解析，缺图回 null）。 */
  encounterArt: SceneAssetKey | null;
  vengeance: boolean;
  vengeanceSource: string;
  /** 旧怨插画（展示侧解析，缺图回 null）。 */
  vengeanceArt: SceneAssetKey | null;
  vengeanceActions: ModalAction[];
  eventTitle: string;
  eventDescription: string;
  /** 事件插画（展示侧解析，缺图回 null）。 */
  eventArt: SceneAssetKey | null;
  eventAction: ModalAction | null;
  unknownAction: string | null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function rows(content: ContentSource, key: string): Record<string, unknown>[] {
  const value = content[key];
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          !!row && typeof row === 'object' && !Array.isArray(row),
      )
    : [];
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function description(row: Record<string, unknown>): string {
  return text(row.desc) || text(row.eff) || text(row.note) || text(row.text);
}

/** 未登记的世界动作一律降级为 null，绝不把未知命令送进 core。 */
export function makeModalWorldAction(
  name: string,
  args: unknown[],
  label: string,
  hint = '',
  disabledReason?: string,
): ModalAction | null {
  if (!(WORLD_ACTIONS as readonly string[]).includes(name)) return null;
  return {
    kind: 'world',
    command: name,
    args: [...args],
    label,
    ...(hint ? { hint } : {}),
    ...(disabledReason ? { disabledReason } : {}),
  };
}

function coreAction(
  command: string,
  args: unknown[],
  label: string,
  hint = '',
  disabledReason?: string,
): ModalAction {
  return {
    kind: 'core',
    command,
    args: [...args],
    label,
    ...(hint ? { hint } : {}),
    ...(disabledReason ? { disabledReason } : {}),
  };
}

function contentIndex(content: ContentSource): Map<string, Record<string, unknown>> {
  const index = new Map<string, Record<string, unknown>>();
  for (const key of ['PILL_EXT', 'TALISMANS', 'MATERIAL_EXT', 'SHOP', 'ARTIFACT_EXT']) {
    for (const row of rows(content, key)) {
      const id = text(row.id);
      if (id && !index.has(id)) index.set(id, row);
    }
  }
  return index;
}

export function buildBagModel(legacy: LegacyView, content: ContentSource = CONTENT): BagModel {
  const index = contentIndex(content);
  const items: BagItemModel[] = [];
  const seen = new Set<string>();
  const pushItems = (value: unknown, category: BagItemModel['category']): void => {
    for (const [id, rawCount] of Object.entries(record(value))) {
      const count = Math.max(0, Math.trunc(num(rawCount)));
      if (!id || count < 1 || seen.has(id)) continue;
      seen.add(id);
      const row = index.get(id) ?? {};
      items.push({
        id,
        name: itemDisplayName(id, content).name,
        description: description(row),
        count,
        category,
      });
    }
  };
  pushItems(legacy.bag, 'item');
  pushItems(legacy.bagMat, 'material');
  pushItems(legacy.talismans, 'talisman');

  const slotNames: Record<string, string> = { atk: '兵刃', body: '护身', move: '行装' };
  const equipped = Object.entries(record(legacy.equipped)).flatMap(([slot, value]) => {
    const id = typeof value === 'string' ? value : text(record(value).id);
    if (!id) return [];
    const row = index.get(id) ?? {};
    return [
      {
        slot,
        slotName: slotNames[slot] ?? slot,
        id,
        name: itemDisplayName(id, content).name,
        description: description(row),
      },
    ];
  });

  return {
    stones: Math.max(0, num(legacy.stones)),
    items,
    equipped,
    skillsEquip: stringList(legacy.skillsEquip).map((id) => ({
      id,
      name: skillDisplayName(id, content),
      kind: '术法' as const,
      label: equippedSkillLabel(id, content),
    })),
    stEquip: stringList(legacy.stEquip).map((id) => {
      const shentong = shentongDisplayName(id, content);
      return {
        id,
        name: shentong.name,
        kind: shentong.kind,
        label: equippedShentongLabel(id, content),
      };
    }),
  };
}

const SKILL_LEVEL_NAMES: Record<string, string> = { wai: '外门', nei: '内门', zhen: '真传' };

function displayArtLevel(row: Record<string, unknown>, content: ContentSource): string {
  const level = text(row.lvl);
  if (SKILL_LEVEL_NAMES[level]) return SKILL_LEVEL_NAMES[level];
  const tier = text(row.tier);
  const tiers = record(content.GONGFA_TIERS);
  return text(record(tiers[tier]).name) || tier;
}

export function buildArtsModel(legacy: LegacyView, content: ContentSource = CONTENT): ArtsModel {
  const learned = new Set([
    ...stringList(legacy.skillsKnown),
    ...stringList(legacy.skills),
    ...stringList(legacy.skillsEquip),
  ]);
  const skillRows = rows(content, 'SKILLS');
  const skillMap = new Map(skillRows.map((row) => [text(row.id), row]));
  for (const id of learned) {
    if (!skillMap.has(id)) {
      skillMap.set(id, { id, name: id.startsWith('fa:') ? id.slice(3) : id });
    }
  }
  const equippedSkills = new Set(stringList(legacy.skillsEquip));
  const reservedSkills = new Set(readReserveSkills(legacy));
  const skills: ArtModel[] = [];
  for (const [id, row] of skillMap) {
    if (!learned.has(id)) continue;
    const equipped = equippedSkills.has(id);
    const reserved = !equipped && reservedSkills.has(id);
    const disabledReason = undefined;
    skills.push({
      id,
      name: skillDisplayName(id, content),
      description: description(row),
      level: displayArtLevel(row, content),
      learned: true,
      equipped,
      reserved,
      action: coreAction(
        'equip-skill',
        [id],
        equipped ? '卸下' : '装配',
        '装配数量受境界、秘境首通与宗门职位解锁（4→5→6 格）',
        disabledReason,
      ),
      reserveAction:
        !equipped && id !== 'zhiquan'
          ? {
              kind: 'world',
              command: 'do_reserve_skill',
              args: [id],
              label: reserved ? '移出备用' : '设为备用',
              hint: '战前可备 2 招，战中可耗 2 拍临阵换用 1 次',
            }
          : null,
      artKey: id.startsWith('fa:') ? undefined : (skillArtKey(id) ?? undefined),
    });
  }

  const shentongNames = Array.from(
    new Set([...stringList(legacy.shenTong), ...stringList(legacy.stEquip)]),
  );
  const equippedShentong = new Set(stringList(legacy.stEquip));
  const shentong = shentongNames.map((id): ArtModel => {
    const equipped = equippedShentong.has(id);
    const display = shentongDisplayName(id, content);
    return {
      id,
      name: display.name,
      description: '已领悟的神通',
      level: display.kind,
      learned: true,
      equipped,
      action: coreAction('equip-shentong', [id], equipped ? '卸下' : '装配'),
      artKey: shentongArtKey(id) ?? undefined,
    };
  });
  const xRealm = num(legacy.xRealm);
  const quench = num(legacy.quench);
  const sectRank = num(record(legacy.sect).rank);
  const cleared = Object.values(record(legacy.dungeonCleared)).some(
    (r) => num(record(r).count) > 0,
  );
  const limit =
    xRealm >= 1 || quench >= 1 || (!!legacy.sect && sectRank >= 1) ? 6 : cleared ? 5 : 4;
  const used = [...equippedSkills].filter((id) => id !== 'zhiquan').length;
  const nextHint =
    limit >= 6 ? '已开满 6 格' : limit === 5 ? '洗髓/入外门/常境开第 6 格' : '首通秘境开第 5 格';

  return {
    skills,
    shentong,
    skillSlots: { used, limit, nextHint },
  };
}

export function buildBreakModel(legacy: LegacyView, content: ContentSource = CONTENT): BreakModel {
  const cultivation = text(legacy.cultivation, 'xian');
  const realms = rows(content, 'XIAN_REALMS');
  const realmIndex = Math.max(0, Math.trunc(num(legacy.xRealm)));
  const realm = realms[realmIndex] ?? {};
  const stages = stringList(realm.stages);
  const stageIndex = Math.max(0, Math.trunc(num(legacy.xStage)));
  const realmName = text(realm.name, cultivation === 'shen' ? '神道' : '仙道');
  const stageName =
    cultivation === 'shen'
      ? text(rows(content, 'POSITIONS')[Math.max(0, Math.trunc(num(legacy.pos)))], '')
      : (stages[stageIndex] ?? '');
  const pillars = rows(content, 'PILLARS');
  const pillar = pillars[Math.max(0, Math.trunc(num(legacy.pillar)))] ?? {};
  const prepValue = record(legacy.prep);
  const prep = {
    place: text(prepValue.place, 'wild'),
    pill: typeof prepValue.pill === 'string' ? prepValue.pill : null,
    guard: typeof prepValue.guard === 'string' ? prepValue.guard : null,
    favor: typeof prepValue.favor === 'string' ? prepValue.favor : null,
  };
  const favorStatusLabels: Record<string, string> = {
    pending: '待缺口凑齐',
    active: '可用',
    used: '已用',
    refunded: '已补结',
    expired: '已过期',
  };
  const favors: BreakFavorModel[] = supplyFavorCards(legacy, content).map((card) => {
    const selected = prep.favor === card.slotId;
    const prepareLabel = selected ? `已请${card.buyerName}照应（点击取消）` : card.prepareLabel;
    return {
      slotId: card.slotId,
      buyerName: card.buyerName,
      waivedReward: card.waivedReward,
      statusLabel: favorStatusLabels[card.status] ?? card.status,
      active: card.active,
      selected,
      canPrepare: card.canPrepare || selected,
      prepareLabel,
      prepareReason: card.prepareReason,
      prepareAction: coreAction(
        'prepare-break',
        [{ kind: 'favor', value: selected ? 'none' : card.slotId }],
        prepareLabel,
        '入关前请其照应：破境失败时损血减半，成功也不返还',
        card.canPrepare ? undefined : card.prepareReason,
      ),
      canRescue: card.canRescue,
      rescueLabel: card.rescueLabel,
      rescueReason: card.rescueReason,
      rescueKind: card.rescueKind,
      rescueAction: makeModalWorldAction(
        'do_supply_favor_rescue',
        [card.slotId],
        card.rescueLabel || '请其照应',
        '花一旬兑现，只认这次破境失败',
        card.canRescue ? undefined : card.rescueReason,
      ),
    };
  });
  const placeLabels: Record<string, string> = { wild: '荒野', cave: '洞府', sect: '宗门' };
  const places: BreakOption[] = ['wild', 'cave', 'sect'].map((value) => ({
    value,
    label: placeLabels[value] ?? value,
    selected: prep.place === value,
    action: coreAction('prepare-break', [{ kind: 'place', value }], `在${placeLabels[value]}准备`),
  }));
  const bag = record(legacy.bag);
  const pills: BreakOption[] = [
    {
      value: 'none',
      label: '不服丹药',
      selected: prep.pill === null,
      action: coreAction('prepare-break', [{ kind: 'pill', value: 'none' }], '取消丹药准备'),
    },
    ...rows(content, 'PILL_EXT')
      .filter((row) => row.type === 'break')
      .map((row): BreakOption => {
        const id = text(row.id);
        const owned = Math.max(0, num(bag[id]));
        return {
          value: id,
          label: text(row.name, id),
          description: description(row),
          selected: prep.pill === id,
          disabledReason: owned < 1 ? '行囊中暂无此丹' : undefined,
          action: coreAction(
            'prepare-break',
            [{ kind: 'pill', value: id }],
            `准备${text(row.name, id)}`,
            '',
            owned < 1 ? '行囊中暂无此丹' : undefined,
          ),
        };
      }),
  ];
  const guards: BreakOption[] = [
    {
      value: 'none',
      label: '无人护法',
      selected: prep.guard === null,
      action: coreAction('prepare-break', [{ kind: 'guard', value: 'none' }], '取消护法'),
    },
    {
      value: 'guard',
      label: '请人护法',
      description: '破境时多一分把握',
      selected: prep.guard !== null,
      action: coreAction('prepare-break', [{ kind: 'guard', value: 'guard' }], '准备护法'),
    },
  ];

  const quenchLevel = Math.max(0, Math.trunc(num(legacy.quench)));
  const quenchRows = rows(content, 'QUENCH');
  const quench = quenchRows[quenchLevel];
  const body = rows(content, 'BODIES').find((row) => row.id === legacy.body) ?? {};
  const quenchMul = num(body.quenchMul, 1);
  const bagMat = record(legacy.bagMat);
  let quenchNext: QuenchNeedModel | null = null;
  if (quench) {
    const herb = record(quench.herb);
    const herbId = text(herb.id);
    const herbNeed = Math.max(0, Math.round(num(herb.n) * quenchMul));
    const herbOwned = Math.max(0, num(bagMat[herbId]));
    const stones = Math.max(0, Math.round(num(quench.stones) * quenchMul));
    const materialName = text(
      rows(content, 'MATERIAL_EXT').find((row) => row.id === herbId)?.name,
      herbId,
    );
    const disabledReason =
      num(legacy.stones) < stones
        ? '灵石不足'
        : herbOwned < herbNeed
          ? `${materialName}不足`
          : undefined;
    quenchNext = {
      level: quenchLevel + 1,
      name: text(quench.name, '淬体'),
      stones,
      herbId,
      herbName: materialName,
      herbNeed,
      herbOwned,
      ...(disabledReason ? { disabledReason } : {}),
    };
  }

  return {
    cultivation,
    realmName,
    stageName,
    realmIndex,
    xiuwei: Math.max(0, num(legacy.xiuwei)),
    need: realm.need === undefined ? null : Math.max(0, num(realm.need)),
    xianghuo: Math.max(0, num(legacy.xianghuo)),
    pillarNeed: pillar.need === undefined ? null : Math.max(0, num(pillar.need)),
    quenchLevel,
    prep,
    places,
    pills,
    guards,
    favors,
    quenchNext,
    breakAction: coreAction('break-xian', [], '尝试破境', '最终判定与劫数由 core 执行'),
    quenchAction: coreAction(
      'quench',
      [],
      '淬体',
      '消耗灵石与药材，推进一月',
      quenchNext?.disabledReason ?? (quenchNext ? undefined : '淬体已至不漏'),
    ),
  };
}

function npcName(_id: string, npcRows: Map<string, Record<string, unknown>>): string {
  return npcDisplayName(npcRows.get(_id)?.name);
}

/**
 * NPC 当前境界名（方向四 · 自主生命线）。
 * 优先取 NPC 身上演进的 realm，缺省回退内容表的初始 realm。
 */
function npcRealmName(
  content: ContentSource,
  npc: Record<string, unknown>,
  row: Record<string, unknown>,
): string {
  const realms = rows(content, 'XIAN_REALMS');
  const idx = Math.max(0, num(npc.realm, num(row.realm)));
  return text((realms[idx] ?? {}).name);
}

export function buildSocialModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): SocialModel {
  const npcRows = new Map(rows(content, 'NPC_POOL').map((row) => [text(row.id), row]));
  const turn = Math.max(0, num(legacy.turn));
  const npcs: NpcModel[] = Object.entries(record(legacy.npcs)).map(([id, value]) => {
    const npc = record(value);
    const row = npcRows.get(id) ?? {};
    const ask = record(row.ask);
    const life = npcLifeViewOf(content, id, turn, npc);
    const asks = rows({ opts: ask.opts }, 'opts').map((option, index): NpcAskModel => ({
      index,
      label: text(option.t, `回应 ${index + 1}`),
      reply: text(option.reply),
      favor: Math.max(0, num(option.fav, 3)),
      action: makeModalWorldAction('do_ia', [id, index], text(option.t, '回应'), '作答会推进一月'),
    }));
    return {
      id,
      name: npcDisplayName(text(npc.name) || npcName(id, npcRows)),
      role: text(row.role) || text(npc.role, '故人'),
      favor: Math.max(0, num(npc.fav)),
      met: npc.met !== false,
      alive: npc.alive !== false && life.alive,
      realmName: npcRealmName(content, npc, row),
      lifeState: life.state,
      lifeSaved: String(record(npc.life).state ?? ''),
      lifeLabel: life.label,
      lifeTone: life.tone,
      lifeNote: life.note,
      fate: text(npc.fate),
      asks,
    };
  });

  const todos: SocialTodoModel[] = [];
  const favor = record(legacy.favorPending);
  if (favor.to) {
    const id = String(favor.to);
    todos.push({
      id: 'favor',
      title: `偿还${npcName(id, npcRows)}的人情`,
      description: '受人之恩，当面言谢。',
      actions: [makeModalWorldAction('do_favor', [], '偿还人情', '好感 +4')].filter(
        (action): action is ModalAction => action !== null,
      ),
    });
  }
  const hook = record(legacy.hookPending);
  if (hook.from) {
    todos.push({
      id: 'hookpay',
      title: `了断来自${text(hook.from, '故人')}的牵绊`,
      description: '这段因果已到期。兑现它，或担下拒付的业力。',
      actions: [
        makeModalWorldAction('do_hook', ['accept'], '兑现因果', '了结这段牵绊，代价随之而来'),
        makeModalWorldAction('do_hook', ['refuse'], '拒付', '拒付会招来业力与因果缠身'),
        makeModalWorldAction('do_hookpay', [], '以灵石偿还', '消耗一成灵石了断'),
      ].filter((action): action is ModalAction => action !== null),
    });
  }
  const call = record(legacy.npcCall);
  if (call.id) {
    const id = String(call.id);
    const hurt = call.kind === 'hurt';
    const actions = [
      makeModalWorldAction(
        'do_npc',
        [id, hurt ? 'heal' : 'guard'],
        hurt ? '为他疗伤' : '出手相助',
        '了结故人的请托',
      ),
      makeModalWorldAction('do_npc', [id, hurt ? 'leave' : 'ignore'], '婉拒', '好感下降'),
    ].filter((action): action is ModalAction => action !== null);
    todos.push({
      id: 'npc-call',
      title: `${npcName(id, npcRows)}的请托`,
      description: hurt ? '故人受伤，等你一句话。' : '故人遇事，盼你相助。',
      actions,
    });
  }
  const txValue = legacy.pendingTx;
  const txId = typeof txValue === 'string' ? txValue : text(record(txValue).id);
  if (txId) {
    todos.push({
      id: 'transmission',
      title: '碑前传道',
      description: '一段机缘正在等你回应。',
      actions: [
        makeModalWorldAction('do_tx', [txId, 'take'], '拓下碑文', '悟性 +1'),
        makeModalWorldAction('do_tx', [txId, 'sit'], '静坐参悟', '推进一月，或有所得'),
        makeModalWorldAction('do_tx', [txId, 'refuse'], '婉拒', '功德 +20'),
      ].filter((action): action is ModalAction => action !== null),
    });
  }

  const hooks: SocialHookModel[] = (Array.isArray(legacy.hooks) ? legacy.hooks : [])
    .map(record)
    .filter((item) => text(item.id))
    .map((item): SocialHookModel => {
      const row = rows(content, 'HOOKS').find((candidate) => candidate.id === item.id) ?? {};
      const due = record(item.due ?? row.due);
      const dueText =
        due.kind === 'realm'
          ? `至 ${text(due.at, '?')} 境`
          : due.kind === 'kill'
            ? `斩杀 ${text(due.at, '?')} 人`
            : text(due.kind, '时机未至');
      return {
        id: text(item.id),
        from: text(item.from) || text(row.from, '无名之人'),
        given: text(item.given) || text(row.given),
        hint: text(item.hint) || text(row.hint),
        due: dueText,
        done: item.done === true,
      };
    });

  // F8：NPC_EXT 的 26 条世人。`met`/`alive` 从存档里同名条目回填（存档里还没有就是未识）。
  const npcExtRows = rows(content, 'NPC_EXT');
  const regionNames = new Map(
    rows(content, 'REGIONS').map((row) => [text(row.id), text(row.name)]),
  );
  const locationNames = new Map(
    rows(content, 'LOCATIONS').map((row) => [text(row.id), text(row.name)]),
  );
  const npcExt: NpcExtModel[] = npcExtRows.map((row) => {
    const id = text(row.id);
    const saved = record(record(legacy.npcs)[id]);
    const life = npcLifeViewOf(content, id, turn, saved);
    return {
      id,
      name: npcDisplayName(text(row.name) || id),
      role: text(row.role, '世人'),
      regionName: regionNames.get(text(row.region)) ?? '',
      locationName: locationNames.get(text(row.location)) ?? '',
      look: text(row.look),
      art: npcExtSceneKey(id),
      met: saved.met === true,
      alive: saved.alive !== false && life.alive,
      lifeLabel: life.label,
      lifeTone: life.tone,
    };
  });

  return {
    stones: Math.max(0, num(legacy.stones)),
    npcs,
    npcExt,
    todos,
    hooks,
    meetAction: makeModalWorldAction('do_meetnp', [], '外出结识', '遇见一位尚未相识之人'),
  };
}

function encounterId(value: unknown): string {
  if (typeof value === 'string') return value;
  const row = record(value);
  return text(row.id) || text(row.encId) || text(row.encounterId);
}

export function buildEncounterModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): EncounterModel {
  const id = encounterId(legacy.pendingEnc);
  const encounter = rows(content, 'ENCOUNTERS').find((row) => row.id === id) ?? {};
  const rawOptions = [
    ...rows({ opts: encounter.opts }, 'opts'),
    ...(encounter.bookOpt ? [record(encounter.bookOpt)] : []),
  ];
  const options: EncounterOptionModel[] = rawOptions.map((option, index) => {
    const act = text(option.act);
    const opt = act.split(':')[2] || String(index);
    return {
      id: `${id}:${opt}`,
      label: text(option.t, `抉择 ${index + 1}`),
      effect: text(option.eff),
      action: makeModalWorldAction('do_enc', [id, opt], text(option.t, '回应'), '此抉择会推进一月'),
    };
  });

  const eventValue = legacy.event;
  const eventRow =
    typeof eventValue === 'string'
      ? (rows(content, 'EVENTS').find((row) => row.id === eventValue) ?? {})
      : record(eventValue);
  const eventId = text(eventRow.id) || (typeof eventValue === 'string' ? eventValue : '');
  const eventContent = rows(content, 'EVENTS').find((row) => row.id === eventId) ?? {};
  const rawAction = text(eventRow.action) || text(eventRow.act) || text(eventContent.action);
  const eventArgs = Array.isArray(eventRow.args) ? eventRow.args : [];
  const eventAction = rawAction
    ? makeModalWorldAction(rawAction, eventArgs, text(eventRow.label, '处理此事'))
    : null;
  const vengeance = legacy.pendingVengeance === true || typeof legacy.pendingVengeance === 'string';
  // 旧怨插画：按仇家名走 danger 主题图（寻仇=险情），无命中回 null 由 SceneImage 出文字标记。
  const vengeanceArt = vengeance
    ? eventArtKey({
        id: `vengeance:${text(legacy.vengeanceSrc, '旧怨')}`,
        name: '旧怨寻仇',
        text: '仇 杀 战 怨 险',
      })
    : null;

  return {
    pending: !!id,
    title: text(encounter.name, id || '眼前无事'),
    description: text(encounter.text, id ? '一段奇遇正在等待你的回应。' : '此刻没有待处理的奇遇。'),
    poem: text(encounter.poem),
    options,
    // F14：主题表优先（内容层显式登记），查不到仍回退关键词判定。
    encounterArt: id ? eventArtKey(withEventTheme('ENCOUNTERS', encounter)) : null,
    vengeance,
    vengeanceSource: text(legacy.vengeanceSrc, '旧怨'),
    vengeanceArt,
    vengeanceActions: vengeance
      ? [
          makeModalWorldAction('do_veng', ['fight'], '拔剑了断', '与仇家一战'),
          makeModalWorldAction('do_veng', ['pay'], '以灵石平息', '消耗三成灵石，推进一月'),
        ].filter((action): action is ModalAction => action !== null)
      : [],
    eventTitle: text(eventContent.name) || text(eventRow.name) || text(eventRow.title) || eventId,
    eventDescription: text(eventContent.text) || text(eventRow.text) || text(eventRow.desc),
    eventArt: eventId
      ? eventArtKey(
          withEventTheme(
            'EVENTS',
            (eventContent.id ? eventContent : eventRow) as Record<string, unknown>,
          ),
        )
      : null,
    eventAction,
    unknownAction: rawAction && !eventAction ? rawAction : null,
  };
}
