<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { runtimeContent } from '@wendao/content';
import { deriveGoal, getDaotraceOverview } from '@wendao/core';
import { useGame } from '../stores/game';
import { storyUi } from '../stores/story';
import { microNotice } from '../copy';
import EmptyState from './ui/EmptyState.vue';
import PlanBArt from './PlanBArt.vue';
import BrushStroke from './BrushStroke.vue';
import DaotraceRing from './DaotraceRing.vue';
import SeasonWeather from './SeasonWeather.vue';
import SvgOrnament from './SvgOrnament.vue';
import WarBeastPanel from './WarBeastPanel.vue';
import { resolveUiBanner, type UiBannerKey, type UiEmptyKey } from '../ui-art';
import SceneImage from './SceneImage.vue';
import { caveDisasterSceneKey, type SceneAssetKey } from '../scene-assets';
import {
  buildPlanBPages,
  planBStatus,
  type PlanBAction,
  type PlanBPage,
  type PlanBPages,
} from './plan-b-panel-model';
import './plan-b.css';

type PanelTab = keyof PlanBPages | 'warBeasts';
type BadgeTone = 'jade' | 'gold' | 'cinnabar' | 'ink';

interface BadgeView {
  label: string;
  tone: BadgeTone;
  hint?: string;
}

interface AnchorView {
  artKey: string;
  title: string;
  note: string;
  shape: 'banner' | 'square';
  eyebrow: string;
}

const props = withDefaults(
  defineProps<{
    /** 只渲染这几页（按主导航归位的两层面板：道藏 3 页、兽苑 2 页、福地 1 页、人物页头 1 页）。 */
    only?: readonly string[];
    /** 面板标题，缺省「仙途」。 */
    title?: string;
    /** 页头内嵌用：不渲染标题与页签，只出正文。 */
    compact?: boolean;
    /** 是否渲染右侧「仙途摘要」，同一处只留一份。 */
    summary?: boolean;
    /** ui-art 页头横幅（契约 §3.4）；缺图自动隐去。 */
    banner?: UiBannerKey | '';
  }>(),
  { only: undefined, title: '', compact: false, summary: true, banner: '' },
);

const tabs: Array<{ id: PanelTab; label: string }> = [
  { id: 'titles', label: '道号' },
  { id: 'daotrace', label: '道痕' },
  { id: 'totems', label: '图腾' },
  { id: 'codex', label: '共鸣' },
  { id: 'spirits', label: '灵虫' },
  { id: 'spiritCombos', label: '合击' },
  { id: 'warBeasts', label: '主战灵兽' },
  { id: 'cave', label: '福地' },
];

const allowedTabs = computed(() =>
  props.only
    ? tabs.filter((item) => props.only?.includes(item.id))
    : tabs.filter((item) => item.id !== 'warBeasts'),
);

const BADGE_HINTS: Record<string, string> = {
  已佩戴: '此道号正在生效。',
  已获得: '此道号已入籍。',
  未获得: '条件尚未达成。',
  已共鸣: '同组收录已齐，增益生效。',
  饥饿: '战力降低，请及时喂养。',
  缺粮: '食粮不足，无法喂养。',
  本命: '与修士性命相连，不可轻弃。',
  温养中: '资历增长中，品质尚未提升。',
  未解锁: '条件尚未满足。',
  已炼化: '已炼为资历，状态不可逆。',
  出战: '正在出战。',
  休养: '留在仙窍休养。',
  窗口开: '现在可以进入。',
  冷却中: '冷却未过，暂且候之。',
};

const BADGE_TONES: Record<string, BadgeTone> = {
  已佩戴: 'gold',
  已获得: 'jade',
  未获得: 'ink',
  已共鸣: 'jade',
  饥饿: 'cinnabar',
  缺粮: 'cinnabar',
  本命: 'gold',
  温养中: 'jade',
  未解锁: 'ink',
  已炼化: 'ink',
  出战: 'jade',
  休养: 'ink',
  窗口开: 'jade',
  冷却中: 'cinnabar',
  主修: 'gold',
  副修: 'jade',
  未选: 'ink',
  已激活: 'jade',
  未激活: 'ink',
  // P3：灵虫品阶徽标色。
  凡品: 'ink',
  灵品: 'jade',
  珍品: 'gold',
  仙品: 'cinnabar',
};

/** P3：品阶框色 class（灵虫卡）。 */
const TIER_CLASSES: Record<string, string> = {
  凡品: 'pb-card--tier-common',
  灵品: 'pb-card--tier-rare',
  珍品: 'pb-card--tier-epic',
  仙品: 'pb-card--tier-legendary',
};

function tierClass(card: PlanBPage['cards'][number]): string | null {
  for (const tag of card.tags) {
    const cls = TIER_CLASSES[tag];
    if (cls) return cls;
  }
  return null;
}

const TITLE_CONDITION_LABELS: Record<string, string> = {
  achieve: '成就',
  fate: '命格',
  ending: '结局',
  realm: '境界',
  craft: '百艺',
  fame: '声望',
  kill: '击杀',
  age: '年龄',
};

const DISASTER_SHORT: Record<string, string> = {
  spirit_plague: '虫巢凝灰露，幼虫不食。',
  qi_leak: '灵泉连降，石缝倒吸气。',
  beast_tide: '山禽封洞，兽啼早至。',
  void_erosion: '灯火逆倾，影多一重。',
};

const game = useGame();
const tab = ref<PanelTab>((allowedTabs.value[0]?.id ?? 'titles') as PanelTab);
const selectedTitleId = ref('');
const bannerSrc = computed(() => (props.banner ? resolveUiBanner(props.banner) : null));
const expanded = ref(false);
const pages = computed(() => buildPlanBPages(game.state, runtimeContent));
const EMPTY_PLAN_B_PAGE: PlanBPage = {
  id: 'spirits',
  title: '主战灵兽',
  note: '主战灵兽、进化、兽阵与定位统一归口至此。',
  facts: [],
  actions: [],
  cards: [],
};
const active = computed<PlanBPage>(() =>
  tab.value === 'warBeasts' ? EMPTY_PLAN_B_PAGE : pages.value[tab.value],
);
const status = computed(() => (game.state ? planBStatus(game.state) : null));

/** S17 季节加成行拆成 effect-chip：把 seasonText 的增减益拆成可扫读的 ↑/↓/— 胶囊。 */
const seasonChips = computed(() => {
  const s = status.value;
  if (!s) return [];
  const text = s.seasonText ?? '';
  const chips: { tone: 'up' | 'down' | 'flat'; label: string }[] = [];
  for (const part of text.split('、')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tone =
      trimmed.startsWith('提升') || trimmed.includes('提升')
        ? 'up'
        : trimmed.includes('减少')
          ? 'down'
          : 'flat';
    chips.push({ tone, label: trimmed });
  }
  if (Number.isFinite(s.materialPrice)) {
    chips.push({
      tone: s.materialPrice <= 1 ? 'flat' : 'up',
      label: `材料价 ${Math.round(s.materialPrice * 100)}%`,
    });
  }
  return chips;
});
const tabLabel = computed(() => tabs.find((item) => item.id === tab.value)?.label ?? '仙途');
const panelTitle = computed(() => props.title || '仙途');
const visibleCards = computed(() => active.value.cards);
const titleCards = computed(() => pages.value.titles.cards);
const ownedTitleCards = computed(() =>
  titleCards.value.filter((card) => card.tags.includes('已获得')),
);
const wornTitleCard = computed(
  () => titleCards.value.find((card) => card.tags.includes('佩戴中')) ?? null,
);
const selectedTitle = computed(
  () =>
    titleCards.value.find((card) => card.id === selectedTitleId.value) ??
    wornTitleCard.value ??
    ownedTitleCards.value[0] ??
    titleCards.value[0] ??
    null,
);
/**
 * 空态文案键：只接**真实存在**的空态——兽苑无灵虫、福地未解锁。
 * 道号等模型空态没有对应文案键，继续用模型旧文案；福地「已辟但无设施」当前不可区分，按终审 §3.1 不强套。
 */
const EMPTY_COPY_KEYS: Partial<Record<PanelTab, string>> = {
  spirits: 'empty.beastyard',
  cave: 'empty.fudi',
};
/** 空态纸面小插画（ui-art 注册表）：仅接有图的键，缺图时组件自动只留文案。 */
const EMPTY_ART_KEYS: Partial<Record<PanelTab, UiEmptyKey>> = {
  spirits: 'ui_empty_gu',
};
const emptyCopyKey = computed(() => EMPTY_COPY_KEYS[tab.value] ?? '');
/** 模型给出的拆分态（如福地 unlocked_empty）；无拆分态时为空串，EmptyState 回退基础文案。 */
const emptyVariant = computed(() => active.value.empty?.variant ?? '');
const emptyArtKey = computed(() => EMPTY_ART_KEYS[tab.value] ?? '');

watch(tab, () => {
  expanded.value = false;
});

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numeric(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number.parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function ratioFact(
  card: PlanBPage['cards'][number],
  label: string,
): { current: number; limit: number } {
  const value = card.facts.find((fact) => fact.label === label)?.value ?? '';
  const match = value.match(/([\d,.]+)\s*\/\s*([\d,.]+)/);
  return {
    current: numeric(match?.[1]),
    limit: numeric(match?.[2]),
  };
}

function badgeForTag(tag: string): BadgeView {
  const label = tag === '佩戴中' ? '已佩戴' : (TITLE_CONDITION_LABELS[tag] ?? tag);
  return {
    label,
    tone: BADGE_TONES[tag] ?? 'ink',
    ...(BADGE_HINTS[tag] ? { hint: BADGE_HINTS[tag] } : {}),
  };
}

function cardBadges(card: PlanBPage['cards'][number]): BadgeView[] {
  const badges = card.tags.map(badgeForTag);
  if (tab.value !== 'spirits') return badges;

  const hunger = ratioFact(card, '饥饿');
  if (hunger.limit > 0 && hunger.current / hunger.limit >= 0.6) {
    badges.push({ label: '饥饿', tone: 'cinnabar', hint: BADGE_HINTS['饥饿'] });
  }
  if (
    card.actions.some((action) => action.name === 'do_feed' && action.disabledReason === '食料不足')
  ) {
    badges.push({ label: '缺粮', tone: 'cinnabar', hint: BADGE_HINTS['缺粮'] });
  }
  if (
    card.actions.some((action) => action.name === 'do_natal_bind' && action.label === '本命已绑定')
  ) {
    badges.push({ label: '本命', tone: 'gold', hint: BADGE_HINTS['本命'] });
  }
  const nurture = ratioFact(card, '数量 / 温养');
  if (
    nurture.current > 0 &&
    card.tags.includes('凡') &&
    !badges.some((badge) => badge.label === '温养中')
  ) {
    badges.push({ label: '温养中', tone: 'jade', hint: BADGE_HINTS['温养中'] });
  }
  // P5（规格书 §6.4）：饥饿/缺粮属紧急态，排在普通分类标签之前。
  const urgent = badges.filter((badge) => badge.label === '饥饿' || badge.label === '缺粮');
  return urgent.length ? [...urgent, ...badges.filter((badge) => !urgent.includes(badge))] : badges;
}

/** P5：已佩戴/出战卡＝浅青瓷底＋角标（规格书 §6.4）。 */
const ACTIVE_TAGS = ['佩戴中', '出战'];
function isActiveCard(card: PlanBPage['cards'][number]): boolean {
  return card.tags.some((tag) => ACTIVE_TAGS.includes(tag));
}

function actionReason(reason?: string): string {
  return reason === '佩戴中' ? BADGE_HINTS['已佩戴'] : (reason ?? '');
}

function actionAria(action: PlanBAction): string {
  const reason = actionReason(action.disabledReason);
  return reason ? `${action.label}：${reason}` : action.label;
}

const anchor = computed<AnchorView | null>(() => {
  if (tab.value === 'warBeasts') return null;
  const page = active.value;
  if (page.artKey) {
    return {
      artKey: page.artKey,
      title: page.title,
      note: page.note,
      shape: 'banner',
      eyebrow: tab.value === 'cave' ? '洞府 · 福地' : '仙途',
    };
  }

  const titleCards = pages.value.titles.cards;
  const wornTitle = titleCards.find((card) => card.tags.includes('佩戴中'));
  if (tab.value === 'titles') {
    const titleCard =
      wornTitle ?? titleCards.find((card) => card.tags.includes('已获得')) ?? titleCards[0];
    if (titleCard?.artKey) {
      return {
        artKey: titleCard.artKey,
        title: titleCard.title,
        note: titleCard.description ?? page.note,
        shape: 'square',
        eyebrow: '道号 · 仙途',
      };
    }
  }

  const artCard = page.cards.find((card) => card.artKey);
  if (artCard?.artKey) {
    return {
      artKey: artCard.artKey,
      title: artCard.title,
      note: artCard.description ?? page.note,
      shape: 'square',
      eyebrow: `${tabLabel.value} · 仙途`,
    };
  }

  if (wornTitle?.artKey) {
    return {
      artKey: wornTitle.artKey,
      title: wornTitle.title,
      note: wornTitle.description ?? page.note,
      shape: 'square',
      eyebrow: '道号 · 仙途',
    };
  }
  return null;
});

const sectionBadge = computed<BadgeView>(() => {
  if (tab.value === 'titles') {
    const total = pages.value.titles.cards.length;
    const owned = pages.value.titles.cards.filter((card) => card.tags.includes('已获得')).length;
    return { label: `${owned} / ${total} 已获得`, tone: 'gold' };
  }
  if (tab.value === 'codex') {
    return {
      label: active.value.facts[0]?.value ?? `${active.value.cards.length} 组`,
      tone: 'jade',
    };
  }
  if (tab.value === 'cave' && caveOmen.value) {
    return {
      label: caveOmen.value.badge,
      tone: caveOmen.value.level === 'danger' ? 'cinnabar' : 'gold',
    };
  }
  if (tab.value === 'warBeasts') {
    return { label: '主战灵兽', tone: 'jade' };
  }
  if (tab.value === 'spirits' || tab.value === 'spiritCombos') {
    return {
      label: active.value.facts[0]?.value ?? `${active.value.cards.length} 项`,
      tone: 'ink',
    };
  }
  return { label: `${active.value.cards.length} 项`, tone: 'ink' };
});

const caveOmen = computed(() => {
  if (tab.value !== 'cave' || !game.state) return null;
  const cave = record(game.state.domains.cave);
  const disaster = record(cave.disaster);
  const rows = Array.isArray(runtimeContent.DISASTER)
    ? (runtimeContent.DISASTER as Record<string, unknown>[])
    : [];
  const activeId = typeof disaster.activeId === 'string' ? disaster.activeId : '';
  const activeDisaster = rows.find((row) => row.id === activeId);
  if (activeDisaster) {
    return {
      level: 'danger' as const,
      badge: '灾兆',
      title: `${String(activeDisaster.name ?? '地灾')}已爆发`,
      text: String(activeDisaster.omen ?? '请尽快应对。'),
      short: DISASTER_SHORT[activeId] ?? String(activeDisaster.omen ?? ''),
    };
  }
  if (disaster.warned === true) {
    const grade = Math.max(0, Math.min(3, numeric(cave.grade)));
    const eligible = rows.filter((row) => numeric(row.severity) <= grade + 1);
    const text = eligible
      .map((row) => String(row.omen ?? ''))
      .filter(Boolean)
      .join('；');
    return {
      level: 'warning' as const,
      badge: '灾兆',
      title: '地灾将至',
      text: text || '福地灾兆已现，宜早备。',
      short: '灾兆已现，宜早备。',
    };
  }
  return null;
});

/** F18 接线：福地灾变横幅，按当前/预警灾种 severity 取图。 */
const caveDisasterBanner = computed<SceneAssetKey | null>(() => {
  if (tab.value !== 'cave' || !game.state) return null;
  const cave = record(game.state.domains.cave);
  const disaster = record(cave.disaster);
  const rows = Array.isArray(runtimeContent.DISASTER)
    ? (runtimeContent.DISASTER as Record<string, unknown>[])
    : [];
  const activeId = typeof disaster.activeId === 'string' ? disaster.activeId : '';
  const activeDisaster = rows.find((row) => row.id === activeId);
  if (activeDisaster) return caveDisasterSceneKey(numeric(activeDisaster.severity));
  if (disaster.warned === true) {
    const grade = Math.max(0, Math.min(3, numeric(cave.grade)));
    const eligible = rows.filter((row) => numeric(row.severity) <= grade + 1);
    const worst = Math.max(0, ...eligible.map((row) => numeric(row.severity)));
    return caveDisasterSceneKey(worst);
  }
  return null;
});

/** 右侧「仙途摘要」的四行事实；与 summary 属性区分，避免同名遮蔽。 */
const summaryFacts = computed(() => {
  const wornTitle = pages.value.titles.cards.find((card) => card.tags.includes('佩戴中'));
  const mainTrace = pages.value.daotrace.cards.find((card) => card.tags.includes('主修'));
  const caveFact = pages.value.cave.facts.find((fact) => fact.label === '品阶 / 底蕴');
  const goal = game.state
    ? deriveGoal(game.state, runtimeContent, {
        resultDismissedSeq: storyUi.resultDismissedSeq.value,
      }).text
    : '尚未启程';
  return [
    { label: '道号', value: wornTitle?.title ?? '未佩戴' },
    {
      label: '道痕',
      value: mainTrace
        ? `${mainTrace.title}${mainTrace.facts[0] ? ` · ${mainTrace.facts[0].value}` : ''}`
        : '未定主修',
    },
    { label: '福地', value: caveFact?.value ?? '未开辟' },
    { label: '目标', value: goal },
  ];
});

function run(action: PlanBAction): void {
  if (action.disabledReason || game.phase !== 'play') return;
  game.dispatch('world-action', { name: action.name, args: [...action.args] });
}

function fmt(value: number): string {
  return Math.round(value).toLocaleString('zh-CN');
}

// L8：道痕环形概览（主修 / 副修 / 上限 / 改修冷却），纯展示。
const daotraceRing = computed(() => {
  if (tab.value !== 'daotrace' || !game.state) return null;
  const overview = getDaotraceOverview(game.state, runtimeContent);
  const daotong = record(runtimeContent.DAOTONG);
  const nameOf = (id: string | null): string => {
    if (!id) return '';
    const row = daotong[id];
    return row && typeof row === 'object'
      ? String((row as Record<string, unknown>).name ?? id)
      : id;
  };
  return {
    mainName: nameOf(overview.mainId) || '未定主修',
    subName: nameOf(overview.subId),
    mainTrace: overview.mainTrace,
    mainEffective: overview.mainEffective,
    cap: overview.cap,
    mainMultiplier: overview.mainMultiplier,
    cooldownXun: overview.cooldownXun,
  };
});
</script>

<template>
  <section class="plan-b pb-page" aria-label="仙途面板">
    <SvgOrnament name="corner_hui" class="pb-corner" />
    <div
      v-if="bannerSrc"
      class="pb-banner"
      :style="{ backgroundImage: `url('${bannerSrc}')` }"
      aria-hidden="true"
    ></div>
    <header v-if="!compact" class="pb-heading">
      <div>
        <h3>{{ panelTitle }}</h3>
        <p v-if="status" class="pb-season">
          <SeasonWeather :season="status.season" />
          <span class="pill jade pb-season-text">{{ status.seasonText }}</span>
          <span
            v-for="chip in seasonChips"
            :key="chip.label"
            class="effect-chip"
            :class="chip.tone"
            >{{ chip.label }}</span
          >
        </p>
        <p v-else class="pb-note">道号、道痕、图腾、共鸣、灵虫、合击与福地。</p>
      </div>
      <div v-if="status" class="pb-alignment">
        <span class="pill gold">{{ status.alignment }}</span>
        <span class="pill">正魔轴 {{ status.alignmentAxis }}</span>
        <span v-if="status.endingHint" class="pill cinnabar"
          >已现{{ status.endingHint }}结局之机</span
        >
      </div>
    </header>

    <nav v-if="allowedTabs.length > 1" class="pb-tabs wd-chips" aria-label="仙途分类">
      <button
        v-for="item in allowedTabs"
        :key="item.id"
        :data-testid="'panel-chip-' + item.id"
        class="wd-chip"
        type="button"
        :class="{ on: tab === item.id }"
        :aria-pressed="tab === item.id"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </nav>

    <p v-if="game.error" class="pb-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="pb-message ok" role="status">
      {{ microNotice(game.notice) }}
    </p>
    <p v-if="game.phase !== 'play'" class="pb-message note">当前阶段不可操作仙途。</p>

    <div class="pb-layout" :class="{ 'is-solo': !summary || compact }">
      <div class="pb-main">
        <section
          v-if="anchor"
          class="pb-anchor"
          :class="`pb-anchor--${anchor.shape}`"
          aria-label="仙途视觉锚"
        >
          <div class="pb-anchor__art">
            <PlanBArt :art-key="anchor.artKey" :label="anchor.title" :shape="anchor.shape" eager />
          </div>
          <div class="pb-anchor__copy">
            <span class="pb-eyebrow">{{ anchor.eyebrow }}</span>
            <h4>{{ anchor.title }}</h4>
            <p>{{ anchor.note }}</p>
          </div>
          <div v-if="active.artItems?.length" class="pb-anchor__gallery pb-art-gallery">
            <figure v-for="item in active.artItems" :key="item.artKey">
              <PlanBArt :art-key="item.artKey" :label="item.label" :shape="item.shape" eager />
              <figcaption>{{ item.label }}</figcaption>
            </figure>
          </div>
        </section>

        <section class="wd-section pb-section" aria-labelledby="pb-section-title">
          <header class="wd-section-head">
            <div class="wd-section-heading">
              <span class="pb-eyebrow">章回 · {{ tabLabel }}</span>
              <h4 id="pb-section-title">{{ active.title }}</h4>
              <p>{{ active.note }}</p>
              <BrushStroke tone="ink" class="pb-brush" />
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge" :class="sectionBadge.tone">{{ sectionBadge.label }}</span>
            </div>
          </header>

          <div class="wd-section-body">
            <!-- L8：道痕环形概览（截图 5 范式），仅道痕页且已启程时渲染。 -->
            <DaotraceRing v-if="daotraceRing" v-bind="daotraceRing" />

            <dl v-if="active.facts.length" class="pb-facts">
              <template v-for="fact in active.facts" :key="fact.label">
                <dt>{{ fact.label }}</dt>
                <dd>{{ fact.value }}</dd>
              </template>
            </dl>

            <div v-if="caveOmen" class="pb-omen" :class="`is-${caveOmen.level}`" role="status">
              <span class="wd-badge" :class="caveOmen.level === 'danger' ? 'cinnabar' : 'gold'">
                {{ caveOmen.badge }}
              </span>
              <div>
                <b>{{ caveOmen.title }}</b>
                <p>{{ caveOmen.text }}</p>
                <small>{{ caveOmen.short }}</small>
              </div>
            </div>

            <!-- F18 接线：福地灾变横幅（按灾种 severity 取图）。 -->
            <div v-if="caveDisasterBanner" class="pb-disaster-art" aria-hidden="true">
              <SceneImage :asset-key="caveDisasterBanner" alt="福地灾变" />
            </div>

            <div v-if="active.actions.length" class="pb-actions pb-actionbar" aria-label="当前操作">
              <div
                v-for="action in active.actions"
                :key="`${action.name}:${action.args.join(':')}`"
                class="pb-action-item"
              >
                <button
                  class="pb-button"
                  type="button"
                  :disabled="game.phase !== 'play' || !!action.disabledReason"
                  :title="actionReason(action.disabledReason)"
                  :aria-label="actionAria(action)"
                  @click="run(action)"
                >
                  {{ action.label }}
                </button>
                <small v-if="action.disabledReason" class="pb-action-reason">
                  {{ actionReason(action.disabledReason) }}
                </small>
              </div>
            </div>

            <WarBeastPanel v-if="tab === 'warBeasts'" />
            <section
              v-else-if="tab === 'titles'"
              class="pb-titles"
              data-testid="titles-panel"
              aria-label="道号册"
            >
              <div v-if="wornTitleCard" class="pb-title-current" data-testid="title-current">
                <div class="pb-current-main">
                  <PlanBArt
                    v-if="wornTitleCard.artKey"
                    :art-key="wornTitleCard.artKey"
                    :label="wornTitleCard.title"
                    size="sm"
                  />
                  <div>
                    <span class="pb-eyebrow">当前佩戴</span>
                    <b>{{ wornTitleCard.title }}</b>
                    <p>{{ wornTitleCard.description }}</p>
                  </div>
                </div>
                <dl class="pb-current-facts">
                  <template v-for="fact in wornTitleCard.facts" :key="fact.label">
                    <dt>{{ fact.label }}</dt>
                    <dd>{{ fact.value }}</dd>
                  </template>
                </dl>
              </div>
              <div v-else class="pb-title-current is-empty" data-testid="title-current">
                <b>当前未佩戴道号</b>
                <p v-if="ownedTitleCards.length">从已获道号中择一佩戴，加持随即生效。</p>
                <p v-else>尚无道号：达成下列条件后会自动授予，佩戴后加持生效。</p>
              </div>

              <div v-if="titleCards.length" class="pb-title-layout">
                <div class="pb-title-list" role="list" aria-label="道号列表">
                  <article
                    v-for="card in titleCards"
                    :key="card.id"
                    class="pb-card pb-title-row"
                    :class="{
                      'is-worn': card.tags.includes('佩戴中'),
                      'is-active': selectedTitle?.id === card.id,
                      'is-locked': !card.tags.includes('已获得'),
                    }"
                  >
                    <button
                      type="button"
                      class="pb-title-row-btn"
                      :data-testid="`title-row-${card.id}`"
                      :aria-pressed="selectedTitle?.id === card.id"
                      @click="selectedTitleId = card.id"
                    >
                      <PlanBArt
                        v-if="card.artKey"
                        :art-key="card.artKey"
                        :label="card.title"
                        size="sm"
                      />
                      <span class="pb-title-row-copy">
                        <b>{{ card.title }}</b>
                        <small>{{ card.facts[0]?.value ?? card.tags[0] }}</small>
                      </span>
                      <span
                        v-for="(badge, index) in cardBadges(card)"
                        :key="`${badge.label}-${index}`"
                        class="wd-badge"
                        :class="badge.tone"
                      >
                        {{ badge.label }}
                      </span>
                    </button>
                  </article>
                </div>

                <aside v-if="selectedTitle" class="pb-title-detail" data-testid="title-detail">
                  <header>
                    <span class="pb-eyebrow">道号细目</span>
                    <h5>{{ selectedTitle.title }}</h5>
                    <p v-if="selectedTitle.description">{{ selectedTitle.description }}</p>
                  </header>
                  <dl class="pb-title-facts">
                    <template v-for="fact in selectedTitle.facts" :key="fact.label">
                      <dt>{{ fact.label }}</dt>
                      <dd>{{ fact.value }}</dd>
                    </template>
                    <dt>状态</dt>
                    <dd>
                      {{
                        selectedTitle.tags.includes('佩戴中')
                          ? '佩戴中'
                          : selectedTitle.tags.includes('已获得')
                            ? '已获得'
                            : '未获得（达成来源条件后自动授予）'
                      }}
                    </dd>
                  </dl>
                  <button
                    v-if="selectedTitle.actions[0]"
                    type="button"
                    class="pb-button"
                    data-testid="title-wear"
                    :disabled="game.phase !== 'play' || !!selectedTitle.actions[0].disabledReason"
                    @click="run(selectedTitle.actions[0])"
                  >
                    {{
                      selectedTitle.tags.includes('佩戴中')
                        ? '佩戴中'
                        : `佩戴「${selectedTitle.title}」`
                    }}
                  </button>
                  <p v-else class="note pb-title-hint">尚未获得，条件达成后自动授予。</p>
                </aside>
              </div>
              <EmptyState
                v-else
                :copy-key="emptyCopyKey"
                :variant="emptyVariant"
                :art="emptyArtKey"
              >
                <b>{{ active.empty?.title ?? '尚无道号' }}</b>
                <p>{{ active.empty?.text ?? '继续修行，达成条件后会自动授予。' }}</p>
              </EmptyState>
            </section>
            <EmptyState
              v-else-if="active.empty"
              :copy-key="emptyCopyKey"
              :variant="emptyVariant"
              :art="emptyArtKey"
            >
              <b>{{ active.empty.title }}</b>
              <p>{{ active.empty.text }}</p>
            </EmptyState>

            <template v-else>
              <div
                v-if="active.cards.length"
                id="pb-card-list"
                class="pb-cards"
                :class="{ 'is-collapsed': !expanded && active.cards.length > 8 }"
              >
                <article
                  v-for="card in visibleCards"
                  :key="card.id"
                  class="pb-card"
                  :class="[tierClass(card), { 'is-worn': isActiveCard(card) }]"
                >
                  <div class="pb-card-head">
                    <div class="pb-card-title">
                      <PlanBArt v-if="card.artKey" :art-key="card.artKey" :label="card.title" />
                      <b>{{ card.title }}</b>
                    </div>
                    <div class="pb-badges">
                      <span
                        v-for="(badge, index) in cardBadges(card)"
                        :key="`${badge.label}-${index}`"
                        class="wd-badge"
                        :class="badge.tone"
                        :title="badge.hint"
                      >
                        {{ badge.label }}
                      </span>
                    </div>
                  </div>
                  <p v-if="card.description" class="pb-desc">{{ card.description }}</p>
                  <dl v-if="card.facts.length" class="pb-card-facts">
                    <template v-for="fact in card.facts" :key="fact.label">
                      <dt>{{ fact.label }}</dt>
                      <dd>{{ fact.value }}</dd>
                    </template>
                  </dl>
                  <div v-if="card.actions.length" class="pb-card-actions">
                    <button
                      v-for="action in card.actions"
                      :key="`${action.name}:${action.args.join(':')}`"
                      class="pb-button ghost"
                      type="button"
                      :disabled="game.phase !== 'play' || !!action.disabledReason"
                      :title="actionReason(action.disabledReason)"
                      :aria-label="actionAria(action)"
                      @click="run(action)"
                    >
                      {{ action.label }}
                    </button>
                  </div>
                </article>
              </div>

              <button
                v-if="active.cards.length > 8"
                class="pb-button ghost pb-toggle"
                type="button"
                :aria-expanded="expanded"
                aria-controls="pb-card-list"
                @click="expanded = !expanded"
              >
                {{ expanded ? '收起' : '展开全部' }}
              </button>
            </template>
          </div>
        </section>
      </div>

      <aside v-if="summary && !compact" class="pb-rail" aria-label="仙途摘要">
        <section class="wd-section">
          <header class="wd-section-head">
            <div class="wd-section-heading">
              <span class="pb-eyebrow">此世</span>
              <h4>仙途摘要</h4>
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge gold">道途</span>
            </div>
          </header>
          <div class="wd-section-body">
            <dl class="pb-rail-facts">
              <div v-for="item in summaryFacts" :key="item.label">
                <dt>{{ item.label }}</dt>
                <dd>{{ item.value }}</dd>
              </div>
            </dl>
          </div>
        </section>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.plan-b {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  min-width: 0;
  container-type: inline-size;
}
.pb-corner {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 30px;
  height: 30px;
  pointer-events: none;
}
.pb-heading,
.wd-section-head,
.pb-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.pb-heading {
  min-width: 0;
}
/* S17 季节加成行：chips 换行排列，与季节图标对齐。 */
.pb-season {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 4px 0 0;
}
.pb-season-text {
  font-size: var(--fs-caption);
}
.pb-alignment {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
}
.pb-tabs,
.pb-actions,
.pb-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.pb-tabs {
  min-width: 0;
  padding-bottom: 10px;
}
.pb-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 12px;
  width: 100%;
  max-width: 760px;
  margin-inline: auto;
}
.pb-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  min-width: 0;
}
.pb-anchor {
  position: relative;
  display: grid;
  min-width: 0;
  overflow: hidden;
}
.pb-anchor--banner {
  grid-template-columns: minmax(0, 1fr);
  min-height: clamp(140px, 20vh, 210px);
  isolation: isolate;
}
.pb-anchor--banner .pb-anchor__art {
  position: absolute;
  inset: 0;
}
.pb-anchor--banner .pb-anchor__copy {
  position: relative;
  z-index: 1;
  align-self: end;
  padding: 20px;
}
.pb-anchor--square {
  grid-template-columns: 112px minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  padding: 16px;
}
.pb-anchor__art {
  display: flex;
  min-width: 0;
}
.pb-anchor__art :deep(.plan-b-art) {
  width: 100%;
  height: 100%;
}
.pb-anchor--square .pb-anchor__art {
  width: 112px;
  height: 112px;
}
.pb-anchor__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.pb-anchor--square .pb-anchor__copy {
  padding: 0;
}
.pb-anchor__gallery {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(120px, 1fr);
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pb-anchor__gallery figure {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin: 0;
}
.pb-anchor__gallery :deep(.plan-b-art.is-square) {
  width: min(100%, 120px);
  height: auto;
  aspect-ratio: 1;
}
.pb-section,
.pb-rail {
  min-width: 0;
}
.wd-section-head {
  min-width: 0;
}
.wd-section-heading {
  min-width: 0;
}
.wd-section-head-right {
  flex: none;
}
.wd-section-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 12px;
}
.pb-brush {
  width: min(220px, 70%);
  margin-top: 6px;
}
.pb-facts,
.pb-card-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px 18px;
  margin: 0;
}
.pb-action-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.pb-omen {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 8px;
  min-width: 0;
}
.pb-empty {
  padding: 28px 16px;
  text-align: center;
}
.pb-cards {
  display: grid;
  /* P5（规格书 §6.4）：桌面按有效宽度 3–4 列。 */
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
  min-width: 0;
}
.pb-cards.is-collapsed {
  max-height: clamp(280px, 52vh, 460px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.pb-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  overflow: clip;
}
/* P3→P5：灵虫品阶＝完整细框（不只依赖一条左边线，规格书 §6.4）。 */
.pb-card--tier-common {
  border-color: var(--edge);
}
.pb-card--tier-rare {
  border-color: color-mix(in srgb, var(--jade, #3f7d5c) 55%, var(--edge));
}
.pb-card--tier-epic {
  border-color: color-mix(in srgb, var(--gold, #b08a4b) 62%, var(--edge));
}
.pb-card--tier-legendary {
  border-color: color-mix(in srgb, var(--cinnabar, #a13a2e) 58%, var(--edge));
}
/* P5：已佩戴/出战＝浅青瓷底＋青瓷内描边，角标由徽记承担。 */
.pb-card.is-worn {
  border-color: color-mix(in srgb, var(--jade) 52%, var(--edge));
  background: color-mix(in srgb, var(--jade) 8%, var(--panel-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--jade) 22%, transparent);
}
.pb-card-head {
  flex-wrap: wrap;
}
.pb-card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pb-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}
.pb-card-actions {
  margin-top: auto;
  padding-top: 4px;
}
.pb-toggle {
  align-self: center;
  min-height: 44px;
}
.pb-rail-facts {
  display: flex;
  flex-direction: column;
  margin: 0;
}
.pb-rail-facts > div {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 8px;
  padding: 8px 0;
}
@media (min-width: 1360px) {
  .pb-layout {
    grid-template-columns: minmax(0, 1fr) 280px;
    max-width: 1052px;
  }
  /* 兽苑 / 福地这类单体挂载没有右侧摘要：P5 放宽到 1060，让收集网格排到 3–4 列。 */
  .pb-layout.is-solo {
    grid-template-columns: minmax(0, 1fr);
    max-width: 1060px;
  }
  .pb-main {
    max-width: 760px;
  }
  .pb-layout.is-solo .pb-main {
    max-width: none;
  }
  .pb-rail {
    position: sticky;
    top: 12px;
  }
}
@media (max-width: 720px) {
  .pb-heading {
    flex-direction: column;
  }
  .pb-alignment {
    align-items: flex-start;
  }
  .pb-anchor--banner {
    min-height: 190px;
  }
  .pb-anchor--banner .pb-anchor__copy {
    padding: 14px;
  }
  .pb-anchor--square {
    grid-template-columns: 88px minmax(0, 1fr);
    gap: 12px;
    padding: 12px;
  }
  .pb-anchor--square .pb-anchor__art {
    width: 88px;
    height: 88px;
  }
  .pb-anchor__gallery {
    grid-template-columns: minmax(0, 1fr);
  }
  /* P5：手机收藏类网格两列（规格书 §6.4/§10）。 */
  .pb-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pb-cards.is-collapsed {
    max-height: 420px;
  }
  .pb-actionbar {
    position: sticky;
    bottom: calc(8px + env(safe-area-inset-bottom));
    z-index: 6;
  }
  .pb-actionbar .pb-button,
  .pb-card-actions .pb-button {
    min-height: 44px;
  }
}
/* C1：道号册 = 当前佩戴置顶 + 已获列行 + 独立佩戴详情。 */
.pb-titles {
  display: grid;
  gap: 10px;
}
.pb-title-current {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 42%, var(--edge-faint));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--gold) 6%, var(--panel-surface));
}
.pb-title-current.is-empty {
  border-style: dashed;
  background: var(--paper2);
  font-size: 12.5px;
}
.pb-title-current.is-empty b {
  color: var(--strong);
  font-size: 14px;
}
.pb-title-current.is-empty p {
  margin: 2px 0 0;
  color: var(--muted);
}
.pb-current-main {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pb-current-main b {
  display: block;
  margin-top: 2px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 1px;
}
.pb-current-main p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.pb-current-facts,
.pb-title-facts {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 3px 10px;
  margin: 0;
  font-size: 12px;
}
.pb-current-facts dt,
.pb-title-facts dt {
  color: var(--muted);
}
.pb-current-facts dd,
.pb-title-facts dd {
  margin: 0;
  color: var(--strong);
  overflow-wrap: anywhere;
}
.pb-title-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 0.78fr);
  gap: 10px;
  align-items: start;
}
.pb-title-list {
  display: grid;
  gap: 5px;
  max-height: 320px;
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.pb-title-row {
  display: block;
  padding: 0 !important;
  margin: 0 !important;
}
.pb-title-row.is-active {
  border-color: var(--jade);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--jade) 35%, transparent);
}
.pb-title-row.is-worn {
  border-color: color-mix(in srgb, var(--gold) 55%, var(--edge));
}
.pb-title-row.is-locked {
  opacity: 0.78;
}
.pb-title-row-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 9px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pb-title-row-copy {
  display: grid;
  flex: 1;
  gap: 1px;
  min-width: 0;
}
.pb-title-row-copy b {
  color: var(--strong);
  font-size: 13px;
}
.pb-title-row-copy small {
  overflow: hidden;
  color: var(--muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pb-title-detail {
  position: sticky;
  top: 0;
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow);
}
.pb-title-detail h5 {
  margin: 2px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 1px;
}
.pb-title-detail p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.pb-title-hint {
  margin: 0;
}
@media (max-width: 760px) {
  .pb-title-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .pb-title-detail {
    position: static;
  }
  .pb-title-list {
    max-height: none;
  }
}
</style>
