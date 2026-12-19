import {
  CAVE_GRADE_NAMES,
  CAVE_PROMOTE_FOUNDATION,
  WORLD_ACTIONS,
  activeSpiritCombos,
  alignmentAxis,
  alignmentLabel,
  caveFacilityDefinitions,
  caveOf,
  cavePlantDefinitions,
  caveWarning,
  codexGroupViews,
  currentXun,
  daotraceCap,
  daotraceMultiplier,
  effectiveDaotrace,
  makeRng,
  seasonFactors,
  seasonOf,
  spiritCombatModifiers,
  spiritComboDefinitions,
  spiritDefinition,
  spiritDefinitions,
  spiritEquipLimitFor,
  spiritHungerLimit,
  spiritName,
  spiritQuality,
  spiritStateView,
  titlesOf,
  titleDefinitions,
  toLegacyView,
  type CmdCtx,
  type GameState,
} from '@wendao/core';
import {
  caveGradeArtKey,
  caveMapArtKey,
  caveVortexArtKey,
  PLAN_B_TOTEMS,
  spiritComboArtKey,
  titleArtKey,
  totemArtKey,
} from '../plan-b-art';
import { daotongSceneKey, fixedSceneKey } from '../scene-assets';

export interface PlanBAction {
  name: (typeof WORLD_ACTIONS)[number];
  args: (string | number | Record<string, number>)[];
  label: string;
  disabledReason?: string;
}

export interface PlanBPage {
  id: string;
  title: string;
  note: string;
  artKey?: string;
  artItems?: Array<{ artKey: string; label: string; shape: 'banner' | 'square' }>;
  facts: Array<{ label: string; value: string }>;
  actions: PlanBAction[];
  /** variant 透传给 EmptyState，对应文案包里的拆分态键（如福地 unlocked_empty）。 */
  empty?: { title: string; text: string; variant?: string };
  cards: Array<{
    id: string;
    title: string;
    tags: string[];
    artKey?: string;
    description?: string;
    facts: Array<{ label: string; value: string }>;
    actions: PlanBAction[];
  }>;
}

export type PlanBPages = Record<
  'titles' | 'daotrace' | 'totems' | 'codex' | 'spirits' | 'spiritCombos' | 'cave',
  PlanBPage
>;

type Content = Readonly<Record<string, unknown>>;
type Row = Record<string, unknown>;

function rec(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function fmt(value: unknown): string {
  return Math.round(num(value)).toLocaleString('zh-CN');
}

function rows(value: unknown): Row[] {
  return Array.isArray(value)
    ? value.map(rec)
    : Object.entries(rec(value)).map(([id, row]) => ({ id, ...rec(row) }));
}

function nameOf(content: Content, id: string): string {
  const pool = [...rows(content.MATERIAL), ...rows(content.MATERIAL_EXT), ...rows(content.ITEMS)];
  return String(pool.find((row) => row.id === id)?.name ?? id);
}

function daotongName(content: Content, id: string): string {
  return String(rec(rec(content.ELEMENTS)[id]).name ?? id);
}

function playAction(
  name: (typeof WORLD_ACTIONS)[number],
  args: PlanBAction['args'],
  label: string,
  disabledReason?: string,
): PlanBAction {
  return { name, args, label, ...(disabledReason ? { disabledReason } : {}) };
}

function readCtx(state: GameState, content: Content): CmdCtx {
  return {
    s: structuredClone(state),
    c: content,
    rng: makeRng(state.meta.rngState),
    emit: () => undefined,
    now: () => 0,
    isolateWorld: true,
  };
}

function page(id: PlanBPage['id'], title: string, note: string): PlanBPage {
  return { id, title, note, facts: [], actions: [], cards: [] };
}

function titleArt(id: string): string | null {
  return titleArtKey(id);
}

function caveArt(grade: number): string | null {
  return caveGradeArtKey(grade);
}

const TITLE_COND_LABELS: Record<string, string> = {
  achieve: '成就',
  fate: '命格',
  ending: '结局',
  realm: '境界',
  craft: '技艺',
  fame: '声望',
  kill: '击杀',
  age: '年龄',
};
const TITLE_BONUS_LABELS: Record<string, string> = {
  life_max: '寿元上限',
  power: '战力',
  craft_speed: '炼艺速度',
  tianyi: '天意',
};
function titleConditionText(cond: { type: string; ref?: string; n?: number }): string {
  const label = TITLE_COND_LABELS[cond.type] ?? cond.type;
  const ref = cond.ref ? ` ${cond.ref}` : '';
  const n =
    cond.type === 'ending'
      ? ''
      : typeof cond.n === 'number'
        ? cond.type === 'realm'
          ? ` 第 ${cond.n} 境`
          : cond.type === 'age'
            ? ` ${cond.n} 岁`
            : ` ×${cond.n}`
        : '';
  return `${label}${ref}${n}`;
}
function titleBonusText(bonus: { kind: string; pct?: number; flat?: number } | undefined): string {
  if (!bonus) return '无';
  const label = TITLE_BONUS_LABELS[bonus.kind] ?? bonus.kind;
  const parts: string[] = [];
  if (bonus.flat) parts.push(`${bonus.flat >= 0 ? '+' : ''}${fmt(bonus.flat)}`);
  if (bonus.pct) parts.push(`${bonus.pct >= 0 ? '+' : ''}${Math.round(bonus.pct * 100)}%`);
  return parts.length ? `${label} ${parts.join(' / ')}` : label;
}

function buildTitles(ctx: CmdCtx): PlanBPage {
  const model = page('titles', '道号', '达成条件后自动授予；同时只能佩戴一道号。');
  const state = titlesOf(ctx.s);
  model.cards = titleDefinitions(ctx).map((title) => {
    const owned = state.owned.includes(title.id);
    return {
      id: title.id,
      title: title.name,
      tags: [owned ? '已获得' : '未获得', state.worn === title.id ? '佩戴中' : title.cond.type],
      artKey: titleArt(title.id) ?? undefined,
      description: title.desc,
      facts: [
        { label: '来源', value: titleConditionText(title.cond) },
        { label: '加持', value: titleBonusText(title.bonus) },
      ],
      actions: owned
        ? [
            playAction(
              'do_title_wear',
              [title.id],
              state.worn === title.id ? '佩戴中' : '佩戴',
              state.worn === title.id ? '佩戴中' : undefined,
            ),
          ]
        : [],
    };
  });
  if (!model.cards.length)
    model.empty = { title: '尚无道号', text: '继续修行，达成条件后会自动授予。' };
  return model;
}

function buildDaotrace(ctx: CmdCtx, content: Content): PlanBPage {
  const model = page('daotrace', '道痕', '道痕积累越深，主副修神通与相关炼制加成越高。');
  const state = ctx.s.domains.daotrace as {
    traces: Record<string, number>;
    main: string | null;
    sub: string | null;
    mainReadyTurn: number;
    subReadyTurn: number;
  };
  const ids = [...new Set([...Object.keys(rec(content.DAOTONG)), ...Object.keys(state.traces)])];
  if (state.main) ids.unshift(state.main);
  if (state.sub) ids.unshift(state.sub);
  const cap = daotraceCap(ctx);
  const cooldown = Math.max(0, state.mainReadyTurn - currentXun(ctx));
  model.facts = [
    { label: '本境生效上限', value: fmt(cap) },
    { label: '改修冷却', value: cooldown ? `${Math.ceil(cooldown / 3)} 旬` : '已就绪' },
  ];
  model.cards = [...new Set(ids)].map((id) => {
    const trace = num(state.traces[id]);
    const role = state.main === id ? '主修' : state.sub === id ? '副修' : '未选';
    return {
      id,
      title: daotongName(content, id),
      tags: [role],
      facts: [
        { label: '累计 / 生效', value: `${fmt(trace)} / ${fmt(effectiveDaotrace(ctx, id))}` },
        { label: '神通乘区', value: `${daotraceMultiplier(ctx, id).toFixed(2)}×` },
      ],
      actions: [
        playAction(
          'do_daotrace_main',
          [id],
          '设为主修',
          cooldown ? `还需 ${cooldown} 旬` : trace < 100 ? '需 100 道痕' : undefined,
        ),
        playAction(
          'do_daotrace_sub',
          [id],
          '设为副修',
          cooldown ? `还需 ${cooldown} 旬` : undefined,
        ),
      ],
    };
  });
  return model;
}

function buildTotems(): PlanBPage {
  const model = page('totems', '道脉图腾', '古道脉意象图鉴；当前规则仍以 DAOTONG 内容表为准。');
  model.cards = PLAN_B_TOTEMS.map((totem) => ({
    id: totem.id,
    title: totem.name,
    tags: ['道脉意象'],
    artKey: totemArtKey(totem.id) ?? undefined,
    facts: [],
    actions: [],
  }));
  return model;
}

function buildCodex(ctx: CmdCtx): PlanBPage {
  const model = page(
    'codex',
    '共鸣图鉴',
    '收集记录不会因消耗而消失；成套共鸣提供战斗、百工或寿元加成。',
  );
  const groups = codexGroupViews(ctx);
  const complete = groups.filter((group) => group.complete).length;
  model.facts = [{ label: '已共鸣', value: `${complete} / ${groups.length} 组` }];
  // P2：道脉套系按稳定序取道童横幅，共鸣图鉴不再只有文字。
  model.cards = groups.map((group, index) => ({
    id: group.groupId,
    title: group.name,
    artKey: daotongSceneKey(index % 3),
    tags: [group.complete ? '已共鸣' : `${group.seen}/${group.total}`],
    description: `${group.kind === 'turn' ? '转数' : '道脉'}成套 · 每成员 ${group.pointPer} 点`,
    facts: [{ label: '共鸣', value: `${fmt((group.bonus.pct ?? 0) * 100)}% ${group.bonus.kind}` }],
    actions: [],
  }));
  return model;
}

function buildSpirits(ctx: CmdCtx, content: Content): PlanBPage {
  const model = page('spirits', '灵虫灵兽', '每旬饥饿增长；饥饿会削弱战力，达到上限将死亡。');
  /** P3：品阶中文名（框色与徽标共用）。 */
  const RARITY_NAMES: Record<string, string> = {
    common: '凡品',
    rare: '灵品',
    epic: '珍品',
    legendary: '仙品',
  };
  const state = spiritStateView(ctx);
  const equipped = Object.values(state.owned).filter((entry) => entry.equipped).length;
  const modifiers = spiritCombatModifiers(ctx);
  const legacy = toLegacyView(ctx.s);
  const bag = rec(legacy.bagMat);
  const hungry = spiritDefinitions(ctx)
    .filter((definition) => num(state.owned[definition.id]?.hunger) > 0)
    .map((definition) => definition.id);
  model.actions = hungry.length ? [playAction('do_feed_batch', hungry, '喂养全部饥饿灵虫')] : [];
  model.facts = [
    { label: '出战', value: `${equipped} / ${spiritEquipLimitFor(ctx)}` },
    {
      label: '本命',
      value: state.natalOwned
        ? (spiritDefinition(ctx, state.natalOwned)?.name ?? state.natalOwned)
        : '未绑定',
    },
    {
      label: '战力 / 连招',
      value: `+${fmt(modifiers.powerBonus)} / ${modifiers.activeCombos.length}`,
    },
  ];
  model.cards = spiritDefinitions(ctx)
    .filter((definition) => num(state.owned[definition.id]?.count) > 0)
    .map((definition) => {
      const entry = state.owned[definition.id]!;
      const limit = spiritHungerLimit(ctx, definition.id);
      const food = num(bag[definition.feed.food]);
      const need = Math.max(1, Math.ceil((limit - entry.hunger) / definition.feed.per));
      return {
        id: definition.id,
        title: definition.name,
        tags: [
          RARITY_NAMES[definition.rarity] ?? definition.rarity,
          spiritQuality(entry.xp),
          entry.equipped ? '出战' : '休养',
          entry.refined ? '已炼化' : '未炼化',
        ],
        artKey: definition.art,
        description: definition.desc,
        facts: [
          { label: '数量 / 温养', value: `${entry.count} / ${fmt(entry.xp)}` },
          { label: '饥饿', value: `${fmt(entry.hunger)} / ${limit}` },
          {
            label: '食料',
            value: `${nameOf(content, definition.feed.food)} ${food}（需 ${need}）`,
          },
        ],
        actions: [
          playAction('do_feed', [definition.id], '喂养', food < need ? '食料不足' : undefined),
          playAction(
            'do_equip_spirit',
            [definition.id],
            entry.equipped ? '卸下' : '出战',
            entry.equipped || equipped >= spiritEquipLimitFor(ctx) ? '出战位已满' : undefined,
          ),
          playAction(
            'do_refine_spirit',
            [definition.id],
            '炼化',
            entry.refined ? '已经炼化' : definition.recipe ? undefined : '无炼化配方',
          ),
          playAction(
            'do_natal_bind',
            [definition.id],
            state.natalOwned === definition.id ? '本命已绑定' : '绑定本命',
            !definition.natal || state.natalOwned ? '仅可绑定一只本命' : undefined,
          ),
        ],
      };
    });
  if (!model.cards.length)
    // T10：空态口径对齐方案 C 文案包。
    model.empty = { title: '尚无伴生', text: '秘境、坊市与炉中皆可结缘。' };
  return model;
}

function buildSpiritCombos(ctx: CmdCtx): PlanBPage {
  const model = page(
    'spiritCombos',
    '灵虫连招',
    '成套出战时激活；仍需保留指定灵虫，连招加成可叠加。',
  );
  const active = new Set(activeSpiritCombos(ctx).map((combo) => combo.id));
  const combos = spiritComboDefinitions(ctx);
  model.facts = [{ label: '已激活', value: `${active.size} / ${combos.length} 组` }];
  model.cards = combos.map((combo) => ({
    id: combo.id,
    title: combo.name,
    tags: [`${combo.turn}转`, active.has(combo.id) ? '已激活' : '未激活'],
    artKey: spiritComboArtKey(combo.id) ?? undefined,
    description: `成员：${combo.members.map((id) => spiritName(ctx, id)).join('、')}`,
    facts: [
      { label: '道脉', value: fmt(combo.dao) },
      { label: '战力', value: `+${fmt(combo.bonus.powerMultiplier * 100)}%` },
      { label: '回复 / 护佑', value: `+${combo.bonus.healBonus} / +${combo.bonus.wardBonus}` },
    ],
    actions: [],
  }));
  return model;
}

function buildCave(ctx: CmdCtx, content: Content): PlanBPage {
  const model = page('cave', '仙窍福地', '设施与灵植按年产出底蕴；地灾来临前会出现灾兆。');
  const cave = caveOf(ctx.s);
  const realm = num(rec(ctx.s.domains.cultivate).xRealm);
  const warning = caveWarning(ctx);
  const legacy = toLegacyView(ctx.s);
  const bag = rec(legacy.bagMat);
  const grade = Math.max(0, Math.min(3, cave.grade));
  model.artKey = caveArt(grade) ?? undefined;
  // P2：灾劫横幅已在页头按 severity 出图，这里补灵植园与丹房两类固定场景。
  const plantArt = fixedSceneKey('lingyao');
  const alchemyArt = fixedSceneKey('liandan');
  model.artItems = [
    { artKey: caveMapArtKey(), label: '福地全景', shape: 'banner' as const },
    { artKey: caveVortexArtKey(), label: '底蕴漩涡', shape: 'square' as const },
    ...(plantArt ? [{ artKey: plantArt, label: '灵药园', shape: 'square' as const }] : []),
    ...(alchemyArt ? [{ artKey: alchemyArt, label: '炼丹房', shape: 'square' as const }] : []),
  ];
  const required = CAVE_PROMOTE_FOUNDATION[grade];
  model.facts = [
    { label: '品阶 / 底蕴', value: `${CAVE_GRADE_NAMES[grade]}品 · ${fmt(cave.foundation)}` },
    {
      label: '升档',
      value:
        required === undefined
          ? '已圆满'
          : `需 ${fmt(required)} · 渡灾 ${cave.disastersSurvived} 次`,
    },
  ];
  model.actions = [
    playAction(
      'do_harvest',
      [],
      '收获灵植',
      Object.values(cave.plants).some((count) => count > 0) ? undefined : '没有可收获灵植',
    ),
    playAction(
      'do_cave_promote',
      [],
      '提升品阶',
      cave.foundation < num(required, Infinity)
        ? '底蕴不足'
        : cave.disastersSurvived < 1
          ? '需渡过地灾'
          : realm < grade + 1
            ? '境界不足'
            : undefined,
    ),
  ];
  if (warning)
    model.actions.push(playAction('do_cave_disaster', [], '应对地灾', '渡灾结果取决于当前战力'));
  model.cards = [
    ...caveFacilityDefinitions(ctx).map((definition) => {
      const current = rec(cave.facilities[String(definition.id)]);
      const level = num(current.level ?? current.lv);
      const max = num(definition.max_lv, 5);
      return {
        id: String(definition.id),
        title: String(definition.name ?? definition.id),
        tags: [String(definition.kind ?? '设施'), `${level}/${max} 级`],
        artKey: typeof definition.art === 'string' ? definition.art : undefined,
        description: String(definition.desc ?? ''),
        facts: [
          { label: '年产出', value: `${fmt(definition.per_year)} / 级` },
          { label: '升级消耗', value: `${fmt(rec(definition.need).stones)} 灵石` },
        ],
        actions: [
          playAction(
            'do_cave_upgrade',
            [String(definition.id)],
            '升级',
            level >= max
              ? '已满级'
              : num(legacy.stones) < num(rec(definition.need).stones)
                ? '灵石不足'
                : undefined,
          ),
        ],
      };
    }),
    ...cavePlantDefinitions(ctx).map((definition) => {
      const seedId = String(definition.seedId ?? rec(definition.seed).id ?? definition.id);
      return {
        id: String(definition.id),
        title: String(definition.name ?? definition.id),
        tags: [`已种 ${fmt(cave.plants[String(definition.id)])}`],
        artKey: typeof definition.art === 'string' ? definition.art : undefined,
        facts: [{ label: '种源', value: `${nameOf(content, seedId)} ${fmt(bag[seedId])}` }],
        actions: [
          playAction(
            'do_plant',
            [String(definition.id), 1],
            '种植',
            num(bag[seedId]) < 1 ? '种源不足' : undefined,
          ),
        ],
      };
    }),
  ];
  if (!model.cards.length) {
    // 「已辟但无设施」与「境界未至」是两种玩家状态：前者品阶已升或已有设施/灵植。
    // 拆分态交给文案包 empty.fudi 的 unlocked_empty，避免已解锁玩家读到「境界未至」。
    const hasFacility = Object.keys(cave.facilities ?? {}).length > 0;
    const hasPlant = Object.values(cave.plants ?? {}).some((count) => num(count) > 0);
    const unlocked = grade > 0 || hasFacility || hasPlant;
    model.empty = {
      title: '福地待开辟',
      text: '继续积累底蕴与境界，解锁更多设施。',
      ...(unlocked ? { variant: 'unlocked_empty' } : {}),
    };
  }
  return model;
}

/** UI 只读模型：所有展示与禁用原因均从当前快照和内容表派生。 */
export function buildPlanBPages(state: GameState | null, content: Content): PlanBPages {
  const ctx = state ? readCtx(state, content) : null;
  if (!ctx) {
    return {
      titles: page('titles', '道号', '开始游戏后查看道号。'),
      daotrace: page('daotrace', '道痕', '开始游戏后查看道痕。'),
      totems: buildTotems(),
      codex: page('codex', '共鸣图鉴', '开始游戏后查看共鸣。'),
      spirits: page('spirits', '灵虫灵兽', '开始游戏后查看灵虫。'),
      spiritCombos: page('spiritCombos', '灵虫连招', '开始游戏后查看连招。'),
      cave: page('cave', '仙窍福地', '开始游戏后经营福地。'),
    };
  }
  return {
    titles: buildTitles(ctx),
    daotrace: buildDaotrace(ctx, content),
    totems: buildTotems(),
    codex: buildCodex(ctx),
    spirits: buildSpirits(ctx, content),
    spiritCombos: buildSpiritCombos(ctx),
    cave: buildCave(ctx, content),
  };
}

export function planBStatus(state: GameState) {
  const season = seasonOf(state.meta);
  const factors = seasonFactors(state.meta);
  const view = toLegacyView(state);
  const axis = alignmentAxis(num(view.merit), num(view.karma));
  return {
    season,
    seasonText: {
      春: '灵草采集与材料价优惠',
      夏: '气血恢复提升',
      秋: '历练遇敌与掉落提升',
      冬: '闭关修为提升、外出遇敌减少',
    }[season],
    materialPrice: factors.materialPrice,
    alignment: alignmentLabel(axis),
    alignmentAxis: axis,
    endingHint:
      axis >= 300 && num(view.merit) >= 300
        ? '正道结局'
        : axis <= -300 && num(view.karma) >= 300
          ? '魔道结局'
          : '',
  };
}
