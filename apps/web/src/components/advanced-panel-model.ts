import { runtimeContent as CONTENT } from '@wendao/content';
import {
  WORLD_ACTIONS,
  clanMonthlyPreview,
  daoScarView,
  orthodoxyView,
  shenxingMortalOf,
  shenxingPointsOf,
  shintoVowPreview,
  tianjiangDutyPerksFromView,
} from '@wendao/core';
import { achievementArtKey } from '../plan-b-art';
import { pillarSceneKey, type SceneAssetKey as AdvancedSceneKey } from '../scene-assets';

export type ContentSource = Readonly<Record<string, unknown>>;
export type LegacyView = Record<string, unknown>;
export type AdvancedTabId = 'family' | 'shinto' | 'life' | 'meta';

export interface AdvancedAction {
  name: string;
  args: unknown[];
  label: string;
  hint: string;
  disabledReason?: string;
}

export interface AdvancedFact {
  label: string;
  value: string;
}

export interface AdvancedCard {
  id: string;
  title: string;
  description?: string;
  facts?: AdvancedFact[];
  tags?: string[];
  artKey?: string;
  action?: AdvancedAction | null;
  actions?: AdvancedAction[];
  unavailableReason?: string;
}

export interface AdvancedSection {
  id: string;
  title: string;
  note?: string;
  cards: AdvancedCard[];
}

export interface AdvancedPageModel {
  id: AdvancedTabId;
  title: string;
  note: string;
  facts: AdvancedFact[];
  actions: AdvancedAction[];
  sections: AdvancedSection[];
  empty?: { title: string; text: string };
  footerNote?: string;
  /** B10：族运分配二选一分段（家族页专用，键即 do_clanluck 的 mode）。 */
  luckActions?: Record<'xiuwei' | 'shen', AdvancedAction | null>;
  /** P3：页头横幅（家族=家祠、神道=按柱位选香火柱图），缺省不渲染。 */
  sceneKey?: AdvancedSceneKey | null;
}

export interface AdvancedPanelsModel {
  family: AdvancedPageModel;
  shinto: AdvancedPageModel;
  life: AdvancedPageModel;
  meta: AdvancedPageModel;
}

const PHASE_NAMES: Record<string, string> = {
  create: '未入世',
  play: '行走世间',
  combat: '交战中',
  dying: '临终',
  over: '此世已终',
};

const LEGACY_NAMES: Record<string, string> = {
  treasure: '宝物传承',
  xiuwei: '修为传承',
  life: '寿元传承',
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function integer(value: unknown, fallback = 0): number {
  return Math.trunc(num(value, fallback));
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

function objectRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record).filter((row) => Object.keys(row).length > 0) : [];
}

function format(value: number): string {
  return Math.round(value).toLocaleString('zh-CN');
}

function fact(label: string, value: unknown): AdvancedFact {
  return { label, value: String(value ?? '—') };
}

/** 只生成 core 已登记的动作；未知动作在面板层降级为不可用。 */
export function makeAdvancedWorldAction(
  name: string,
  args: unknown[],
  label: string,
  hint: string,
  disabledReason?: string,
): AdvancedAction | null {
  if (!(WORLD_ACTIONS as readonly string[]).includes(name)) return null;
  return {
    name,
    args: [...args],
    label,
    hint,
    ...(disabledReason ? { disabledReason } : {}),
  };
}

function playAction(
  phase: unknown,
  name: string,
  args: unknown[],
  label: string,
  hint: string,
  disabledReason?: string,
): AdvancedAction | null {
  const phaseReason = phase !== 'play' ? '当前阶段不可执行世界动作' : undefined;
  return makeAdvancedWorldAction(name, args, label, hint, disabledReason ?? phaseReason);
}

function itemName(content: ContentSource, id: string): string {
  for (const key of ['PILL_EXT', 'SHOP', 'MATERIAL_EXT', 'TALISMANS']) {
    const found = rows(content, key).find((row) => row.id === id);
    if (found) return text(found.name, id);
  }
  return id;
}

function rewardText(content: ContentSource, value: unknown): string {
  const reward = record(value);
  const parts: string[] = [];
  if (num(reward.stones)) parts.push(`灵石 ${format(num(reward.stones))}`);
  if (num(reward.xianghuo)) parts.push(`香火 ${format(num(reward.xianghuo))}`);
  if (text(reward.pill)) parts.push(`${itemName(content, text(reward.pill))} ×1`);
  return parts.join('、') || '无';
}

export function buildFamilyModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): AdvancedPageModel {
  const phase = legacy.phase;
  const clanValue = legacy.clan;
  const clan = record(clanValue);
  const hasClan = !!clanValue && typeof clanValue === 'object' && !Array.isArray(clanValue);
  const clanData = record(content.CLAN);
  const sectValue = legacy.sect;
  const sect = record(sectValue);
  const hasSect = !!sectValue && typeof sectValue === 'object' && !Array.isArray(sectValue);
  const sectData = record(content.SECT);
  const sectRanks = rows(sectData, 'ranks');
  const sectRank = sectRanks[Math.max(0, integer(sect.rank))] ?? {};
  const facts: AdvancedFact[] = [
    fact('功德', format(num(legacy.merit))),
    fact('当前阶段', PHASE_NAMES[text(phase)] ?? text(phase, '未知')),
  ];

  if (hasSect) {
    facts.unshift(
      fact('宗门', text(sectData.name, '已加入宗门')),
      fact('职位', text(sectRank.name, '宗门弟子')),
      fact('宗门贡献', format(num(sect.contrib))),
    );
  }

  if (!hasClan) {
    const hasXian = text(legacy.cultivation, 'xian') !== 'shen';
    const foundCost = Math.max(0, num(clanData.foundCost));
    const foundRealm = Math.max(0, num(clanData.foundRealm));
    const realm = Math.max(0, integer(legacy.xRealm));
    const stones = Math.max(0, num(legacy.stones));
    const reason = !hasXian
      ? '仅仙道可立族'
      : realm < foundRealm
        ? `需仙道境界 ${foundRealm}`
        : stones < foundCost
          ? `尚缺 ${format(foundCost - stones)} 灵石`
          : undefined;
    return {
      id: 'family',
      title: '家族',
      note: '开祠堂、养族人、积族运；宗门贡献与家族传承分别记录。',
      facts,
      actions: [
        playAction(
          phase,
          'do_clanfound',
          [],
          '创立家族',
          `需 ${format(foundCost)} 灵石、仙道境界 ${foundRealm}`,
          reason,
        ),
      ].filter((action): action is AdvancedAction => !!action),
      sections: [],
      empty: {
        title: '尚未创立家族',
        text: hasXian
          ? '攒足灵石与境界后，可立家祠、定族规，开启家族产业。'
          : '神道之身暂不能立族，但仍可查看宗门与功德记录。',
      },
    };
  }

  const hallRanks = rows(clanData, 'hallRanks').sort((a, b) => num(a.lv) - num(b.lv));
  const clanLevel = Math.max(0, integer(clan.lv));
  const hall = hallRanks.find((row) => integer(row.lv) === clanLevel) ?? hallRanks[clanLevel] ?? {};
  const nextHall = hallRanks.find((row) => integer(row.lv) === clanLevel + 1);
  const idents = rows(clanData, 'idents');
  const elders = rows(clanData, 'elders');
  const ident = idents.find((row) => row.id === clan.ident);
  const elder = elders.find((row) => row.id === clan.elder);
  const population = Math.max(0, integer(clan.pop));
  const luck = Math.max(0, num(clan.luck));
  const stones = Math.max(0, num(legacy.stones));
  const industries = record(clan.ind);
  const rules = stringList(clan.rules)
    .map((id) => rows(clanData, 'rules').find((row) => row.id === id))
    .filter((row): row is Record<string, unknown> => !!row);
  const disciples = objectRows(legacy.disciples);
  const assigned = Object.values(industries).reduce<number>(
    (sum, value) => sum + Math.max(0, integer(value)),
    0,
  );

  const mortal = shenxingMortalOf(legacy, content);
  const duty = tianjiangDutyPerksFromView(legacy, content);
  const preview = clanMonthlyPreview(legacy, content, {
    stonePct: mortal.clan - 1 + duty.clanStonePct,
    luck: duty.clanLuck,
  });
  const previewParts: string[] = [];
  if (preview) {
    if (preview.totalStones) previewParts.push(`灵石 +${format(preview.totalStones)}`);
    if (preview.netLuck)
      previewParts.push(
        `族运 ${preview.netLuck > 0 ? `+${format(preview.netLuck)}` : format(preview.netLuck)}`,
      );
    if (preview.totalInsightXp) previewParts.push(`悟道 +${format(preview.totalInsightXp)}`);
    for (const mat of preview.materials) {
      previewParts.push(`${itemName(content, mat.id)} +${format(mat.count)}`);
    }
  }

  facts.push(
    fact('家族', text(clan.name, '无名家族')),
    fact('族阶', text(hall.name, `${clanLevel} 级`)),
    fact('族人', format(population)),
    fact('族运', format(luck)),
    fact('族老', text(elder?.name, '未定')),
    fact('族老增益', preview?.elderEffect.summary ?? '—'),
    fact('预计月产', previewParts.join(' · ') || '暂无产出'),
    fact('神性修正', mortal.mul < 0.999 ? `人间经营 ${Math.round(mortal.mul * 100)}%` : '神性未显'),
    fact(
      '五年族议',
      preview?.councilPending ? '待裁决' : `余 ${preview?.nextCouncilMonths ?? 60} 月`,
    ),
    fact('身份', text(ident?.name, text(clan.ident, '未定'))),
    fact('立族纪', format(num(clan.founded))),
    fact('已分配族人', format(assigned)),
  );

  const upgradeReason = !nextHall
    ? '已达最高族阶'
    : stones < num(nextHall.cost)
      ? `尚缺 ${format(num(nextHall.cost) - stones)} 灵石`
      : undefined;

  const scarClan = daoScarView(legacy, content).paths.find((item) => item.id === 'clan');
  const actions = [
    playAction(
      phase,
      'do_clanup',
      [],
      '扩建祠堂',
      nextHall ? `下一族阶：${text(nextHall.name, '未知')}` : '已达最高族阶',
      upgradeReason,
    ),
    playAction(phase, 'do_clanabsorb', [], '招收族人', '以族运换取更多族人'),
    ...(daoScarView(legacy, content).count > 0 && scarClan
      ? [
          playAction(
            phase,
            'do_clearscar',
            ['clan'],
            '宗祠温养道伤',
            scarClan.costText,
            scarClan.disabledReason,
          ),
        ]
      : []),
  ].filter((action): action is AdvancedAction => !!action);

  // B10：族运助修/泽信不再各占一键，改由族运分配分段（面板侧二选一）。
  const luckActions = {
    xiuwei: playAction(phase, 'do_clanluck', ['xiuwei'], '族运助修', '将族运化作修为助力'),
    shen: playAction(phase, 'do_clanluck', ['shen'], '族运泽信', '将族运化作信众助力'),
  };

  const industryCards = rows(content, 'CLAN_INDUSTRIES').map((industry) => {
    const id = text(industry.id);
    const count = Math.max(0, integer(industries[id]));
    const indPreview = preview?.industries[id];
    return {
      id,
      title: text(industry.name, id),
      description: text(industry.eff),
      tags: [`已分配 ${format(count)} 人`],
      facts: [
        fact('预计月产', indPreview?.summary ?? '—'),
        fact('未分配', format(Math.max(0, population - assigned))),
      ],
      actions: [
        playAction(
          phase,
          'do_ind',
          [id, 'plus'],
          '增派一成',
          `每步 ${Math.max(1, Math.round(population * 0.1))} 人`,
        ),
        playAction(
          phase,
          'do_ind',
          [id, 'minus'],
          '减派一成',
          '族人返回未分配',
          count <= 0 ? '尚未分配族人' : undefined,
        ),
      ].filter((action): action is AdvancedAction => !!action),
    } satisfies AdvancedCard;
  });

  const projectState = record(clan.projects);
  const clanGrowthRows = rows(content, 'CLAN_GROWTH');
  const buildClanCard = (project: Record<string, unknown>): AdvancedCard => {
    const id = text(project.id);
    const state = record(projectState[id]);
    const done = !!state.done;
    const inProgress = state.left !== undefined && !done;
    const left = Math.max(0, integer(state.left));
    const cost = Math.max(0, num(project.cost));
    const months = Math.max(0, integer(project.months));
    const reason = done
      ? '已建成'
      : inProgress
        ? `在建中（余 ${format(left)} 月）`
        : stones < cost
          ? `尚缺 ${format(cost - stones)} 灵石`
          : undefined;
    return {
      id,
      title: text(project.name, id),
      description: text(project.desc),
      artKey: text(project.art),
      tags: [done ? '已建成' : inProgress ? `在建 · 余 ${format(left)} 月` : '可动工'],
      facts: [
        fact('花费', format(cost)),
        fact('工期', `${format(months)} 月`),
        fact('落成', text(project.effect, '—')),
      ],
      actions: done
        ? []
        : [
            playAction(
              phase,
              'do_clanproject',
              [id],
              inProgress ? '在建中' : '动工',
              inProgress ? '月结自动推进' : `需 ${format(cost)} 灵石`,
              reason,
            ),
          ].filter((action): action is AdvancedAction => !!action),
    } satisfies AdvancedCard;
  };
  // 项目与设施共用一张表与一套动工流程，按 kind 分栏：project 落成一次结算，facility 落成后按月产出。
  const projectCards = clanGrowthRows
    .filter((row) => text(row.kind) !== 'facility')
    .map(buildClanCard);
  const facilityCards = clanGrowthRows
    .filter((row) => text(row.kind) === 'facility')
    .map(buildClanCard);

  const memberCards = disciples.length
    ? disciples.map((disciple, index) => ({
        id: text(disciple.id, `disciple-${index}`),
        title: text(disciple.id, `弟子 ${index + 1}`),
        description: '亲传弟子',
        facts: [
          fact('修行日数', format(num(disciple.days))),
          fact('阶段', format(num(disciple.stage))),
        ],
      }))
    : [
        {
          id: 'no-disciples',
          title: '暂无亲传弟子',
          description: '家族族人由族产与族老共同维系。',
        } satisfies AdvancedCard,
      ];

  const ruleEffects = new Map((preview?.ruleEffects ?? []).map((item) => [item.id, item]));
  const councilSection: AdvancedSection[] = preview?.councilPending
    ? [
        {
          id: 'council',
          title: '五年族议 · 待裁决',
          note: '祠堂五年一次议事：选定主持族老并施行当前方略。',
          cards: [
            {
              id: 'council-shou',
              title: '守旧稳脉（守旧族老）',
              description: '立族规时偏重不惹事，药圃增产 +20%，破规族运惩罚减半。',
              tags: ['稳健'],
              facts: [fact('即刻收益', '族运 +60 · 蓝幽草 ×2')],
              action: playAction(
                phase,
                'do_clancouncil',
                ['shou'],
                '定策 · 守旧稳脉',
                '切换为守旧族老',
              ),
            },
            {
              id: 'council-jin',
              title: '进取拓族（进取族老）',
              description: '主张收旁姓、抢灵脉，每月自然吸纳族人并涨族望。',
              tags: ['扩张'],
              facts: [fact('即刻收益', '族人 +30（不超上限）· 声望 +6')],
              action: playAction(
                phase,
                'do_clancouncil',
                ['jin'],
                '定策 · 进取拓族',
                '切换为进取族老',
              ),
            },
            {
              id: 'council-li',
              title: '兴商聚财（贪利族老）',
              description: '凡有利可图皆插一手，跑商灵石 +50%，但会额外耗损族运。',
              tags: ['求财'],
              facts: [fact('即刻收益', '灵石 +300 · 族运 −20')],
              action: playAction(
                phase,
                'do_clancouncil',
                ['li'],
                '定策 · 兴商聚财',
                '切换为贪利族老',
              ),
            },
          ],
        },
      ]
    : [];

  // C2：首行先读族运、预计月产与五年族议（待裁决置顶）。
  const FAMILY_FACT_ORDER = ['家族', '族阶', '族运', '预计月产', '五年族议'];
  facts.sort((a, b) => {
    const rank = (label: string) => {
      const index = FAMILY_FACT_ORDER.indexOf(label);
      return index < 0 ? FAMILY_FACT_ORDER.length : index;
    };
    return rank(a.label) - rank(b.label);
  });

  return {
    id: 'family',
    title: '家族',
    note: '开祠堂、养族人、积族运；宗门贡献与家族传承分别记录。',
    facts,
    actions,
    luckActions,
    // P3：家祠香火衬底。
    sceneKey: 'temple',
    sections: [
      ...councilSection,
      {
        id: 'rules',
        title: '族规',
        note: rules.length ? '开族时确立的祖训，每月按守规/破规实时奖惩族运。' : '尚无族规记录。',
        cards: rules.map((rule) => {
          const ruleId = text(rule.id);
          const effect = ruleEffects.get(ruleId);
          return {
            id: ruleId,
            title: text(rule.name, ruleId),
            description: text(rule.eff),
            ...(effect ? { tags: [effect.compliant ? '守规生效' : '破规受罚'] } : {}),
            ...(effect ? { facts: [fact('月度结算', effect.summary)] } : {}),
          };
        }),
      },
      {
        id: 'industries',
        title: '家族产业',
        note: '增减族人即时刷新预计月产，月末自动入账。',
        cards: industryCards,
      },
      {
        id: 'projects',
        title: '族中项目',
        note: '动工后按月推进；落成时结算一次家族收益。',
        cards: projectCards,
      },
      {
        id: 'facilities',
        title: '家族设施',
        note: '设施与项目同走动工流程；落成后每月持续产出，不占族人。',
        cards: facilityCards,
      },
      {
        id: 'members',
        title: '成员',
        note: `共 ${format(population)} 名族人，其中亲传弟子 ${format(disciples.length)} 名。`,
        cards: memberCards,
      },
    ],
    footerNote: '族运助修与族运泽信共用同一份族运，请按当前修行方向选择。',
  };
}

export function buildShintoModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): AdvancedPageModel {
  const phase = legacy.phase;
  const cultivation = text(legacy.cultivation, 'xian');
  const hasShen = cultivation === 'shen' || cultivation === 'both';
  const pillars = rows(content, 'PILLARS').sort((a, b) => num(a.idx) - num(b.idx));
  const positions = stringList(content.POSITIONS);
  const pillarIndex = pillars.length
    ? Math.min(pillars.length - 1, Math.max(0, integer(legacy.pillar)))
    : 0;
  const positionIndex = positions.length
    ? Math.min(positions.length - 1, Math.max(0, integer(legacy.pos)))
    : 0;
  const pillar = pillars[pillarIndex] ?? {};
  const nextPillar = pillars[pillarIndex + 1];
  const xianghuo = Math.max(0, num(legacy.xianghuo));
  const followers = Math.max(0, integer(legacy.followers));
  const stones = Math.max(0, num(legacy.stones));
  const miaoUp = record(legacy.miaoUp);
  const guowei = record(legacy.guowei);
  const exchange = record(content.EXCHANGE);
  const perStone = Math.max(1, num(exchange.outPerStone, 1));
  const exchangeCap =
    num(exchange.outCapBase) +
    Math.floor(followers / Math.max(1, num(exchange.outCapPer, 1))) +
    num(exchange.outCapBox) * num(miaoUp.box);
  const exchangeLeft = Math.max(0, exchangeCap - num(legacy.xiangExchangeMonth));
  const canExchange = Math.floor(xianghuo / perStone) > 0 && exchangeLeft > 0;
  const exchangeReason = !hasShen
    ? '需神道之身'
    : !canExchange
      ? exchangeLeft < 1
        ? '本月香火钱已达上限'
        : '香火不足'
      : undefined;

  const shenxingList = rows(content, 'SHENXING_TIERS');
  const shenxingIndex = Math.max(0, Math.min(shenxingList.length - 1, integer(legacy.shenxing)));
  const shenxingRow = shenxingList[shenxingIndex] ?? {};
  const shenxingPoints = shenxingPointsOf(legacy);
  const ortho = orthodoxyView(legacy);
  const vowPreview = shintoVowPreview(legacy, num(legacy.turn, 1), content);
  const facts: AdvancedFact[] = [
    fact('香火', format(xianghuo)),
    fact('信徒', format(followers)),
    fact(
      '柱位',
      `${text(pillar.name, `${pillarIndex + 1} 柱`)} · ${positions[positionIndex] ?? '初位'}`,
    ),
    fact('本柱所需', format(num(pillar.need))),
    fact('功德', format(num(legacy.merit))),
    fact('业障', format(num(legacy.karma))),
    fact('庙号', text(legacy.miaoHao, '未受封')),
    fact('神职', text(legacy.shenwei, '未授职')),
    fact('果位', text(guowei.rank, '无')),
    fact('神性', text(shenxingRow.name, '无名野祀')),
    fact('神性点数', `${format(shenxingPoints)} / 100`),
    fact('祀脉判定', ortho.statusLabel),
    ...(vowPreview.vowDebt > 0 ? [fact('愿债月结', vowPreview.nextSettlementText)] : []),
    ...(vowPreview.personalVowConflict ? [fact('履愿提醒', vowPreview.personalVowConflict)] : []),
    fact('当前阶段', PHASE_NAMES[text(phase)] ?? text(phase, '未知')),
  ];

  const promotionReason = !hasShen
    ? '需神道之身'
    : positionIndex < positions.length - 1
      ? '升位需在主界面修炼操作中完成'
      : nextPillar
        ? '破柱需在主界面修炼操作中完成'
        : '已至八柱正位';

  const incenseCards = rows(content, 'XIANG_GONG').map((item) => {
    const id = text(item.id);
    const price = Math.max(0, num(item.price));
    const reason = !hasShen ? '需神道之身' : stones < price ? '灵石不足' : undefined;
    return {
      id,
      title: text(item.name, id),
      description: text(item.desc),
      tags: [`香火 +${format(num(item.xiang))}`],
      facts: [fact('售价', `${format(price)} 灵石`)],
      action: playAction(
        phase,
        'do_buyxiang',
        [id],
        `购买${text(item.name, id)}`,
        '买香增香火',
        reason,
      ),
    } satisfies AdvancedCard;
  });

  const templeCards = rows(content, 'MIAO_UP').map((item) => {
    const id = text(item.id);
    const owned = Math.max(0, integer(miaoUp[id]));
    const max = Math.max(0, integer(item.max));
    const price = Math.max(0, num(item.price));
    const reason = !hasShen
      ? '需神道之身'
      : owned >= max
        ? '已至满级'
        : stones < price
          ? '灵石不足'
          : undefined;
    return {
      id,
      title: text(item.name, id),
      description: text(item.desc),
      tags: [`${owned} / ${max}`],
      facts: [fact('效用', text(item.eff)), fact('价格', `${format(price)} 灵石`)],
      action: playAction(
        phase,
        'do_miaochan',
        [id],
        `置办${text(item.name, id)}`,
        '扩建庙产',
        reason,
      ),
    } satisfies AdvancedCard;
  });

  // W5-4 神廷位阶：位阶/司职存 miaoUp.order（core 侧 shenOrderOf），此处只按存档渲染。
  const orderState = record(record(legacy.miaoUp).order);
  const orderRank = Math.max(0, integer(orderState.rank));
  const orderOffice = text(orderState.office);
  const orderRows = rows(content, 'SHEN_ORDER');
  const orderRanks = orderRows.filter((row) => text(row.kind) === 'rank');
  const nextRank = orderRanks.find((row) => integer(row.rank) === orderRank + 1);
  const orderCards: AdvancedCard[] = [];
  if (orderRank === 0) {
    orderCards.push({
      id: 'shenorder-join',
      title: '神廷录名',
      description: '入祠祝之位，此后月领香火、按阶升迁。',
      facts: [fact('起阶', text(orderRanks[0]?.name, '祠祝'))],
      action: playAction(
        phase,
        'do_shenord',
        ['join'],
        '入廷',
        '需神道之身 · 功德 50 · 香火 200',
        hasShen ? undefined : '需神道之身',
      ),
    } satisfies AdvancedCard);
  }
  if (orderRank > 0 && nextRank) {
    orderCards.push({
      id: 'shenorder-up',
      title: `升迁 · ${text(nextRank.name, '下一阶')}`,
      description: '功德与香火俱足可晋一阶，缺项会逐条报出。',
      facts: [
        fact('当前位阶', `${format(orderRank)} 阶`),
        fact('门槛功德', format(num(nextRank.merit))),
        fact('门槛香火', format(num(nextRank.incense))),
      ],
      action: playAction(phase, 'do_shenord', ['up'], '晋升', '晋一阶后月俸随之而涨'),
    } satisfies AdvancedCard);
  }
  if (orderRank > 0) {
    orderCards.push({
      id: 'shenorder-duty',
      title: '月领职守',
      description: '每月赴廷一次，得功德 8 与香火 40；漏领记欠。',
      facts: [fact('位阶', `${format(orderRank)} 阶`)],
      action: playAction(phase, 'do_shenord', ['duty'], '赴廷', '每月一次'),
    } satisfies AdvancedCard);
  }
  if (orderRank >= 2 && !orderOffice) {
    for (const row of orderRows.filter((item) => text(item.kind) === 'office')) {
      const id = text(row.id);
      orderCards.push({
        id: `shenorder-office-${id}`,
        title: `择司 · ${text(row.name, id)}`,
        description: text(row.desc, text(row.name, id)),
        tags: ['四司 · 择定不改'],
        action: playAction(phase, 'do_shenord', ['office', id], '受职', '择定后终身不改'),
      } satisfies AdvancedCard);
    }
  }
  if (orderRank > 0) {
    for (const row of orderRows.filter((item) => text(item.kind) === 'task')) {
      const id = text(row.id);
      orderCards.push({
        id: `shenorder-task-${id}`,
        title: `差事 · ${text(row.name, id)}`,
        description: text(row.desc, text(row.name, id)),
        facts: [fact('贡献', format(num(row.contrib))), fact('香火', format(num(row.contrib) * 2))],
        action: playAction(phase, 'do_shenord', ['task', id], '领差', '有风险，可能伤及自身'),
      } satisfies AdvancedCard);
    }
  }

  const orthodoxyCards: AdvancedCard[] = [
    {
      id: 'xiesi-act1',
      title: '邪祀第一幕 · 血香初燃',
      description: '立无字碑、焚血香，以人心贪嗔立庙。显圣时选「以愿制愿」亦可触发。',
      tags: [ortho.actStage >= 1 ? '已入第一幕' : '未立'],
      facts: [
        fact('当前祀脉', ortho.statusLabel),
        fact('以愿制愿', `${format(ortho.redirectCount)} 次`),
      ],
      action:
        ortho.actStage >= 1
          ? null
          : playAction(
              phase,
              'do_xiesi',
              ['open'],
              '燃起血香',
              '需神道之身且业力 ≥ 30 或怀愿债 / 邪相',
              ortho.canOpenAct1 ? undefined : '需业力 ≥ 30、愿债 ≥ 1 或邪相开局',
            ),
    },
    {
      id: 'xiesi-act2',
      title: '邪祀第二幕 · 以业代劫',
      description: '以满殿业火硬抗祀部雷劫，神火暴涨而道心已蚀，唯进无退。',
      tags: [ortho.actStage >= 2 ? '已过第二幕' : '未至'],
      facts: [fact('触发门槛', '第一幕已启 · 业力 ≥ 120 或怨念 ≥ 6')],
      action:
        ortho.actStage >= 2
          ? null
          : playAction(
              phase,
              'do_xiesi',
              ['act2'],
              '以业抗劫',
              '触发第二幕《以业代劫》',
              ortho.canTriggerAct2 ? undefined : '需先启第一幕且业力 ≥ 120 或怨念 ≥ 6',
            ),
    },
    {
      id: 'xiesi-crown',
      title: '邪祀终局 · 邪敕自封',
      description: '邪祀坐实、业力 ≥ 500 且香火 ≥ 2000 时，强聚百里香火自封神格。',
      tags: [ortho.xiejuReady ? '可自封' : '未足'],
      action: playAction(
        phase,
        'do_xiesi',
        ['crown'],
        '邪敕自封',
        '达成「邪祀」结局',
        ortho.canCrownXieju ? undefined : '需已过二幕、业力 ≥ 500 且香火 ≥ 2000',
      ),
    },
    ...(ortho.canRepent
      ? [
          {
            id: 'yinsi-repent',
            title: '清庙转正',
            description: '清出庙中邪物、散半数香火以消业障，重归正祀。',
            tags: [ortho.arrestPending ? '缉拿在门' : `淫祀 ${ortho.yinsiStage} 阶`],
            action: playAction(phase, 'do_yinsi', ['repent'], '清庙转正', '散半数香火 · 业力 −120'),
          } satisfies AdvancedCard,
        ]
      : []),
    ...(ortho.arrestPending
      ? [
          {
            id: 'yinsi-surrender',
            title: '祀部缉拿 · 伏法受审',
            description: '司刑真官已在门前，若无力打点或抗法，将定罪为「淫祀之殇」。',
            tags: ['缉拿在即'],
            actions: [
              playAction(
                phase,
                'do_yinsi',
                ['bribe'],
                '散香打点',
                '300 香火 · 400 灵石',
                xianghuo < 300 || stones < 400 ? '香火或灵石不足' : undefined,
              ),
              playAction(phase, 'do_yinsi', ['surrender'], '伏法受审', '触发「淫祀之殇」结局'),
            ].filter((action): action is AdvancedAction => !!action),
          } satisfies AdvancedCard,
        ]
      : []),
  ];

  const shenLocationCards = rows(content, 'SHEN_LOCATIONS').map((location) => ({
    id: text(location.id),
    title: text(location.name, text(location.id)),
    description: text(location.desc),
    artKey: text(location.art),
    tags: [text(location.kind, '神域')],
  }));

  const votive = record(legacy.votive);
  const votiveCards = rows(content, 'VOTIVE_ITEMS').flatMap((item): AdvancedCard[] => {
    const id = text(item.id);
    const stock = record(votive);
    const mats = record(item.mats);
    const missing = Object.entries(mats)
      .map(([materialId, need]) => ({
        id: materialId,
        name: itemName(content, materialId),
        need: Math.max(0, integer(need)),
        owned: Math.max(0, integer(stock[materialId])),
      }))
      .filter((material) => material.owned < material.need);
    const craftReason = !hasShen
      ? '需神道之身'
      : xianghuo < num(item.xianghuo) || stones < num(item.stones)
        ? '香火或灵石不足'
        : missing.length
          ? `缺少${missing.map((material) => `${material.name}×${material.need - material.owned}`).join('、')}`
          : undefined;
    const owned = Math.max(0, integer(votive[id]));
    return [
      {
        id: `craft-${id}`,
        title: `供奉 · ${text(item.name, id)}`,
        description: text(item.desc),
        tags: [`库存 ${format(owned)}`],
        facts: [
          fact('香火', format(num(item.xianghuo))),
          fact('灵石', format(num(item.stones))),
          fact('产出', format(num(item.out, 1))),
        ],
        action: playAction(
          phase,
          'do_votc',
          [id],
          `制作${text(item.name, id)}`,
          '以香火与材料制作供奉法物',
          craftReason,
        ),
      },
      {
        id: `sell-${id}`,
        title: `香客请走 · ${text(item.name, id)}`,
        description: text(item.eff),
        tags: [`库存 ${format(owned)}`],
        facts: [fact('售价', `${format(num(item.price))} 灵石`)],
        action: playAction(
          phase,
          'do_vots',
          [id],
          `售出${text(item.name, id)}`,
          '将供奉法物售给香客',
          owned < 1 ? '库存不足' : undefined,
        ),
      },
    ];
  });

  return {
    id: 'shinto',
    title: '神道',
    note: '香火养神位，信众承庙祀；晋阶操作仍由主界面修炼流程负责。',
    facts,
    // P3：香火柱衬底按当前柱位选图。
    sceneKey: pillarSceneKey(pillarIndex),
    actions: [
      playAction(
        phase,
        'do_preach',
        [],
        '宣道',
        '宣讲常法，增长信徒与声望',
        hasShen ? undefined : '需神道之身',
      ),
      playAction(phase, 'do_exch', ['max'], '化香火钱', '按本月上限将香火兑为灵石', exchangeReason),
      playAction(
        phase,
        'do_vow',
        [],
        '显圣应愿',
        '抽一桩香客祈愿，三选一应下/不应/以愿制愿',
        !hasShen ? '需神道之身' : undefined,
      ),
      playAction(
        phase,
        'do_vowpay',
        [],
        '还愿',
        '以 20 香火抵一桩愿债，压低怨念',
        !hasShen ? '需神道之身' : num(legacy.vowDebt) <= 0 ? '没有未还的愿' : undefined,
      ),
    ].filter((action): action is AdvancedAction => !!action),
    sections: [
      {
        id: 'promotion',
        title: '神位晋阶',
        note: 'core 未把升位/破柱登记为世界动作，此处只展示状态与正确入口。',
        cards: [
          {
            id: 'pillar-upgrade',
            title: nextPillar ? `下一柱 · ${text(nextPillar.name, '未知')}` : '八柱正位',
            description: text(nextPillar?.title, '已至神道终点'),
            facts: [
              fact('当前柱位', text(pillar.name, `${pillarIndex + 1} 柱`)),
              fact('当前位阶', positions[positionIndex] ?? '初位'),
            ],
            unavailableReason: promotionReason,
          },
        ],
      },
      {
        id: 'shenorder',
        title: '神廷位阶',
        note: 'core 已登记 do_shenord：入廷、升迁、择司、职守与差事。',
        cards: orderCards,
      },
      {
        id: 'incense',
        title: '买香',
        note: '香烛价格与增益均来自内容表。',
        cards: incenseCards,
      },
      {
        id: 'temple',
        title: '庙产',
        note: '置办庙产会消耗灵石，满级后不可继续。',
        cards: templeCards,
      },
      {
        id: 'votive',
        title: '供奉法物',
        note: '制作供奉可积累法物，再售予香客换取灵石。',
        cards: votiveCards,
      },
      {
        id: 'shenlocations',
        title: '神域',
        note: '天阙、星君、酆都、雷部与神域门；进出规则待 W7 接入。',
        cards: shenLocationCards,
      },
      {
        id: 'orthodoxy',
        title: '正祀与邪祀',
        note: '以愿制愿将引动邪祀三幕与祀部缉拿；亦可清庙转正或邪敕自封。',
        cards: orthodoxyCards,
      },
    ],
  };
}

export function buildLifeModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): AdvancedPageModel {
  const phase = text(legacy.phase, 'create');
  const age = Math.max(0, integer(legacy.age));
  const lifeMax = Math.max(0, num(legacy.lifeMax));
  const lifeStop = legacy.lifeStop === true;
  const remaining = lifeStop || lifeMax <= 0 ? null : Math.max(0, lifeMax - age);
  const pages = Math.max(0, integer(legacy.pages));
  const dying = record(legacy.dying);
  const legacyValue = record(legacy.legacy);
  const legacyKind = text(legacyValue.kind);
  const facts: AdvancedFact[] = [
    fact('年龄', `${format(age)} 岁`),
    fact('寿元', lifeStop || lifeMax <= 0 ? '无上限' : format(lifeMax)),
    fact('余寿', remaining === null ? '无上限' : `${format(remaining)} 年`),
    fact(
      '临终状态',
      phase === 'dying' ? text(dying.reason, '尚有一线生机') : (PHASE_NAMES[phase] ?? phase),
    ),
    fact('死亡原因', text(legacy.deathReason, '尚无')),
    fact('百世书', `${format(pages)} 页`),
    fact('传承', LEGACY_NAMES[legacyKind] ?? (legacyKind || '尚无')),
    fact('血债', `${format(num(legacy.bloodDebt) * 100)}%`),
    fact('轮回已启', legacy.reincShown === true ? '是' : '否'),
  ];

  const actions: AdvancedAction[] = [];
  const burn = makeAdvancedWorldAction(
    'do_burn',
    [],
    '烧一页',
    '开启百世书传承选择',
    pages < 1 ? '没有页可烧' : phase === 'create' ? '尚未开始此生' : undefined,
  );
  if (burn) actions.push(burn);
  const rebor = makeAdvancedWorldAction(
    'do_rebor',
    [],
    '空手转世',
    '烧尽百世书后重新投生',
    pages > 0 ? `尚有 ${format(pages)} 页可烧` : phase === 'create' ? '尚未开始此生' : undefined,
  );
  if (rebor) actions.push(rebor);

  const legacyCards: AdvancedCard[] = (['treasure', 'xiuwei', 'life'] as const).map((kind) => ({
    id: kind,
    title: LEGACY_NAMES[kind],
    description:
      kind === 'treasure'
        ? '代价：百世书 −1 页 · 血债 +10%；来世启程灵石 +400。'
        : kind === 'xiuwei'
          ? '代价：百世书 −1 页 · 血债 +10%；为来世保留修行根基。'
          : '代价：百世书 −1 页 · 血债 +10%；为来世留下更多寿元。',
    facts: [
      fact('代价', pages > 0 ? '焚去 1 页 · 血债 +10%' : '需要至少 1 页'),
      fact(
        '所得',
        kind === 'treasure' ? '来世灵石 400' : kind === 'xiuwei' ? '来世修行根基' : '来世寿元加成',
      ),
    ],
    action: makeAdvancedWorldAction(
      'do_legacy',
      [kind],
      `选择${LEGACY_NAMES[kind]}`,
      '焚去一页百世书，带走一项传承',
      pages < 1 ? '没有页可烧' : undefined,
    ),
  }));

  const dyingCards: AdvancedCard[] =
    phase === 'dying'
      ? [
          {
            id: 'die-close',
            title: '闭眼',
            description: '接受此世终结，保留当前传承选择。',
            action: makeAdvancedWorldAction('do_die', ['close'], '就此闭眼', '结束此生'),
          },
          {
            id: 'die-stand',
            title: '最后一搏',
            description: '强撑返生，但会付出道心代价。',
            action: makeAdvancedWorldAction('do_die', ['stand'], '强撑得返', '尝试在临终前站起'),
          },
        ]
      : [];

  return {
    id: 'life',
    title: '人生',
    note: '寿元、死因与百世书传承独立记录；未知动作不会发往核心。',
    facts,
    actions,
    sections: [
      ...(dyingCards.length
        ? [
            {
              id: 'dying',
              title: '临终一择',
              note: '每世只有一次临终选择机会。',
              cards: dyingCards,
            },
          ]
        : []),
      {
        id: 'legacy',
        title: '传承',
        note: '烧页后三选一；当前核心只接受宝物、修为、寿元三类传承。',
        cards: legacyCards,
      },
    ],
    footerNote: content.TRANSMISSIONS
      ? '传承之外，亦可留意尚未了结的传功事件。'
      : '百世书页数用尽后，可选择空手转世。',
  };
}

function goalCurrent(legacy: LegacyView, kind: string): number {
  if (kind === 'realm') return Math.max(0, integer(legacy.xRealm));
  if (kind === 'pillar') return Math.max(0, integer(legacy.pillar));
  if (kind === 'followers') return Math.max(0, integer(legacy.followers));
  return 0;
}

export function buildMetaModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): AdvancedPageModel {
  const phase = text(legacy.phase, 'create');
  const achievements = rows(content, 'ACHIEVEMENTS');
  const tiers = rows(content, 'ACH_TIERS');
  const ach = record(legacy.ach);
  const unlockedAchievements = achievements.filter((row) => !!ach[text(row.id)]);
  const completedGoals = new Set(stringList(legacy.goals));
  const chronicle = objectRows(legacy.chronicle);
  const tutorial = rows(content, 'TUTORIAL_STEPS');
  const tutorialStep = Math.min(tutorial.length, Math.max(0, integer(legacy.tutStep)));
  const hooksGiven = objectRows(legacy.hooksGiven)
    .map((hook, index) => ({ hook, index }))
    .filter(({ hook }) => hook.done !== true);

  const achievementCards: AdvancedCard[] = achievements.map((achievement) => {
    const id = text(achievement.id);
    const unlocked = !!ach[id];
    const hidden = achievement.hidden === true && !unlocked;
    const tier = tiers.find((row) => row.id === achievement.tier);
    const entry = record(ach[id]);
    return {
      id,
      title: hidden ? '隐藏成就' : text(achievement.name, id),
      artKey: hidden ? undefined : (achievementArtKey(id) ?? undefined),
      description: hidden ? '尚未揭开。' : text(achievement.txt) || text(achievement.cond),
      tags: [
        text(tier?.name, text(achievement.tier)),
        text(achievement.cat),
        unlocked ? '已达成' : '未达成',
      ],
      facts: unlocked
        ? [
            fact('达成年龄', `${format(num(entry.age))} 岁`),
            fact('达成境界', text(entry.realm, '未知')),
          ]
        : [fact('条件', hidden ? '？？？' : text(achievement.cond, '未知'))],
    };
  });

  const goalsData = record(content.GOALS);
  const goalLine = text(legacy.cultivation, 'xian') === 'shen' ? 'shen' : 'xian';
  const goals = rows(goalsData, goalLine);
  const currentGoal = goals.find((goal) => !completedGoals.has(text(goal.id)));
  const goalCards: AdvancedCard[] = goals.map((goal) => {
    const id = text(goal.id);
    const done = completedGoals.has(id);
    const current = currentGoal?.id === id;
    const progress = goalCurrent(legacy, text(goal.kind));
    const need = Math.max(0, num(goal.n));
    return {
      id,
      title: text(goal.name, id),
      description: text(goal.hint),
      tags: [done ? '已了' : current ? '当前目标' : '未至'],
      facts: [
        fact('进度', `${format(progress)} / ${format(need)}`),
        fact('奖励', rewardText(content, goal.reward)),
      ],
    };
  });

  const tutorialCards: AdvancedCard[] = tutorial.map((step, index) => {
    const done = index < tutorialStep;
    const current = index === tutorialStep;
    return {
      id: text(step.id, `tutorial-${index}`),
      title: text(step.name, `指引 ${index + 1}`),
      description: text(step.text),
      tags: [done ? '已读' : current ? '当前指引' : '未至'],
      action: current
        ? makeAdvancedWorldAction(
            'do_tut',
            ['next'],
            '记下指引',
            '推进教程步骤',
            phase === 'create' ? '尚未开始此生' : undefined,
          )
        : null,
    };
  });

  const chronicleCards: AdvancedCard[] = chronicle
    .slice(-12)
    .reverse()
    .map((entry, index) => ({
      id: `${integer(entry.turn)}-${index}`,
      title: text(entry.txt, '无名纪事'),
      description: text(entry.realm),
      tags: [text(entry.cls) || '纪事'],
      facts: [
        fact('时间', `第 ${format(num(entry.year))} 年 ${format(num(entry.month))} 月`),
        fact('年龄', `${format(num(entry.age))} 岁`),
      ],
    }));

  const rewardCards: AdvancedCard[] = hooksGiven.map(({ hook, index }, visibleIndex) => ({
    id: `hook-${index}`,
    title: `向 ${text(hook.to, '故人')} 讨还人情`,
    description: text(hook.what, '一段未了的人情'),
    tags: [`情分 ${format(num(hook.weight))}`],
    action: makeAdvancedWorldAction(
      'do_claim',
      [visibleIndex],
      '尝试讨还',
      '对方可能还债，也可能推说改日',
      phase === 'create' ? '尚未开始此生' : undefined,
    ),
  }));

  return {
    id: 'meta',
    title: '元系统',
    note: '功过格、道途、年谱与教程只记录此生；人情奖励需主动讨还。',
    facts: [
      fact('成就', `${format(unlockedAchievements.length)} / ${format(achievements.length)}`),
      fact('目标', `${format(completedGoals.size)} / ${format(goals.length)}`),
      fact('纪事', format(chronicle.length)),
      fact(
        '教程',
        `${format(Math.min(tutorialStep, tutorial.length))} / ${format(tutorial.length)}`,
      ),
      fact('未还人情', format(rewardCards.length)),
    ],
    actions: [],
    sections: [
      {
        id: 'goals',
        title: '道途目标',
        note: '目标奖励随核心结算自动入账，无需重复领取。',
        cards: goalCards,
      },
      {
        id: 'tutorial',
        title: '教程',
        note: '按当前存档中的教程步骤展示。',
        cards: tutorialCards,
      },
      {
        id: 'rewards',
        title: '人情与奖励',
        note: '仅列出尚未了结的人情；讨还结果由核心判定。',
        cards: rewardCards,
      },
      {
        id: 'chronicle',
        title: '纪事',
        note: '最近十二条文记录倒序展示。',
        cards: chronicleCards,
      },
      {
        id: 'achievements',
        title: '功过格',
        note: '隐藏成就未达成时保持遮蔽。',
        cards: achievementCards,
      },
    ],
  };
}

export function buildAdvancedPanelsModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): AdvancedPanelsModel {
  return {
    family: buildFamilyModel(legacy, content),
    shinto: buildShintoModel(legacy, content),
    life: buildLifeModel(legacy, content),
    meta: buildMetaModel(legacy, content),
  };
}
