<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Component,
} from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../api';
import { runtimeContent as CONTENT } from '@wendao/content';
import type { CultivateState, LogCategory } from '@wendao/core';
import {
  alignmentEndingId,
  alignmentLabel,
  claimableQuests,
  deriveGoal,
  seasonOf,
  toLegacyView,
} from '@wendao/core';
import { endingName } from '../endings';
import { npcDisplayName } from '../content-name';
import BagPanel from '../components/modals/BagPanel.vue';
import EndingCard from './play/EndingCard.vue';
import ChronicleTab from './play/ChronicleTab.vue';
import SideRail from './play/SideRail.vue';
import CultivateCard from './play/CultivateCard.vue';
import ActionsTab from './play/ActionsTab.vue';
import CraftTab from './play/CraftTab.vue';
import BuildTab from './play/BuildTab.vue';
import RelationsTab from './play/RelationsTab.vue';
import BagTab from './play/BagTab.vue';
import LedgerTab from './play/LedgerTab.vue';
import PromptBody from './play/PromptBody.vue';
import DyingCard from './play/DyingCard.vue';
import PersonTab from './play/PersonTab.vue';
import PanelPages from './play/PanelPages.vue';
import GameTopBar from './play/GameTopBar.vue';
import { isPanelTab } from './play/panel-pages';
import GameModal from '../components/modals/GameModal.vue';
import ModalHost from '../components/modals/ModalHost.vue';
import GameMotionLayer from '../components/GameMotionLayer.vue';
import { useGameMotion } from '../useGameMotion';
import { useGame, type GameCommand } from '../stores/game';
import { useModals } from '../stores/modals';
import { useSession } from '../stores/session';
import MainNav from '../components/ui/MainNav.vue';
import GoalBar from '../components/ui/GoalBar.vue';
import CreatePhase from './play/CreatePhase.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import { btnLabel, chronTag, microNotice, parseTarget } from '../copy';
import { providePlayNav } from '../play-nav';
import {
  PLAY_TABS as mainTabItems,
  isMainTab,
  mainTabOf,
  subNavTestId,
  type MainTab,
  type PlayTab,
} from '../play-tabs';
import { npcArtKey, realmArtKey } from '../plan-b-art';
import { usePromptVisual } from '../prompt-visual';
import { endingSceneKey, wuxingSceneKey, type SceneAssetKey } from '../scene-assets';
import { resolveUiBanner } from '../ui-art';
import { endingText as endingTextOf } from '../ending-texts';

const AsyncPanelLoading = {
  render: () => h('div', { class: 'async-panel-state', role: 'status' }, '卷宗展开中…'),
};
const AsyncPanelError = {
  setup: () => () =>
    h('div', { class: 'async-panel-state is-error', role: 'alert' }, [
      h('p', '此处卷宗未能展开，可能是页面资源加载失败。'),
      h(
        'button',
        {
          class: 'btn ghost sm',
          type: 'button',
          onClick: () => window.location.reload(),
        },
        '重新加载',
      ),
    ]),
};
const asyncPanel = <T extends Component>(loader: () => Promise<T>) =>
  defineAsyncComponent({
    loader,
    loadingComponent: AsyncPanelLoading,
    errorComponent: AsyncPanelError,
    delay: 150,
    timeout: 15_000,
  });

const CombatView = asyncPanel(() => import('./CombatView.vue'));
const GamePanels = asyncPanel(() => import('../components/GamePanels.vue'));
const BuildPanel = asyncPanel(() => import('../components/BuildPanel.vue'));
const RelationsPanel = asyncPanel(() => import('../components/RelationsPanel.vue'));

interface Row {
  id: string;
  name: string;
  [key: string]: unknown;
}
interface Realm {
  name: string;
  stages: string[];
  need: number;
  stageLabel: string;
}
const rows = <T,>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const round = (value: unknown): string => Math.round(num(value)).toLocaleString('zh-CN');

const SUBMITTED_RUNS_KEY = 'wendao.submitted-runs.v1';
function readSubmittedRuns(): Record<string, boolean> {
  try {
    const raw = globalThis.localStorage?.getItem(SUBMITTED_RUNS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, boolean] => entry[1] === true),
    );
  } catch {
    return {};
  }
}

const game = useGame();
const modals = useModals();
const session = useSession();
const { cue: motionCue, dismiss: dismissMotion } = useGameMotion();
const router = useRouter();
const mainTab = ref<MainTab>('trial');
const tab = ref<PlayTab>('actions');
/** 面板内页签归位后的分组：一处只留一页的就不再带 chips（方案 §2.4）。 */
const currentSubTabs = computed(() => mainTabItems[mainTab.value]);

function selectMainTab(value: string): void {
  if (!isMainTab(value)) return;
  mainTab.value = value;
  tab.value = mainTabItems[value][0].id;
}

function selectTab(value: PlayTab): void {
  const group = mainTabOf(value);
  if (group) mainTab.value = group;
  tab.value = value;
}
/** 空态 CTA 只按契约 target 落到现有页签，不新增路由；解析失败则按钮不出现。 */
providePlayNav({
  go: (target) => {
    const resolved = parseTarget(target);
    if (!resolved) return false;
    selectTab(resolved.tab as PlayTab);
    return true;
  },
});
const logFilter = ref<LogCategory | 'all'>('all');
const submittedRuns = ref<Record<string, boolean>>(readSubmittedRuns());
const submitMessage = ref('');
const submitFailed = ref(false);
const submittingKey = ref('');
const runKey = computed(() => {
  const seed = game.state?.meta.seed;
  return session.user && seed ? `${session.user.id}:${seed}` : '';
});
const submitted = computed(() => !!runKey.value && submittedRuns.value[runKey.value] === true);
const submitting = computed(() => !!runKey.value && submittingKey.value === runKey.value);

interface ContentRow {
  id: string;
  name?: unknown;
  [key: string]: unknown;
}
// 创角表单已随 CreatePhase.vue 迁出（方向七）；下面几张表主界面还要用来做名称解析，
// 不是创角专用的选项列表，故留在壳里。
const roots = computed(() =>
  Object.entries(record(CONTENT.ROOTS)).map(([id, value]): ContentRow => ({
    id,
    ...record(value),
  })),
);
const bodies = computed(() => rows<ContentRow>('BODIES'));
const gongfas = computed(() => rows<ContentRow>('GONGFA').filter((g) => g.role === 'dao'));
const realms = computed(() => rows<Realm>('XIAN_REALMS'));

const cultivate = computed<CultivateState | null>(() => {
  const value = game.state?.domains.cultivate;
  if (!value || typeof value !== 'object') return null;
  return value as CultivateState;
});
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const portraitArtKey = computed(() =>
  game.state && cultivate.value?.cultivation !== 'shen'
    ? realmArtKey(String(legacy.value.gender ?? '男'), cultivate.value?.xRealm ?? 0)
    : null,
);
/* ui-art 页头横幅（契约 §3.4）：缺图回 null，模板回退旧场景图。 */
const bannerFangshi = computed(() => resolveUiBanner('ui_banner_fangshi'));
const bannerRenshi = computed(() => resolveUiBanner('ui_banner_renshi'));
const currentGoal = computed(() =>
  game.state
    ? deriveGoal(game.state, CONTENT)
    : { text: '踏上仙途', cta: { kind: 'dispatch', ref: '' } },
);
const goalCta = computed(() => {
  const { kind, ref } = currentGoal.value.cta;
  if (kind === 'modal' && ref === 'break') return '去修炼';
  return '前往';
});
/** L2 目标条右侧提示：只说清"目标落在哪一页"，不新增规则判断。 */
const goalHint = computed(() => {
  const { kind, ref } = currentGoal.value.cta;
  if (kind === 'modal' && ref === 'break') return '破境';
  if (kind !== 'tab') return '';
  const tabId = ref.includes('·') ? ref.slice(ref.indexOf('·') + 1) : ref;
  return currentSubTabs.value.find((item) => item.id === tabId)?.label ?? '';
});
const currentSeason = computed(() => (game.state ? seasonOf(game.state.meta) : ''));
const statusCalendar = computed(() => calendar.value);
const caveAlert = computed(() => {
  const cave = record(game.state?.domains.cave);
  const disaster = record(cave.disaster);
  const activeId = typeof disaster.activeId === 'string' ? disaster.activeId : '';
  const rows = Array.isArray(CONTENT.DISASTER)
    ? (CONTENT.DISASTER as Record<string, unknown>[])
    : [];
  const active = rows.find((row) => row.id === activeId);
  if (active)
    return `${String(active.name ?? '地灾')}已爆发：${String(active.omen ?? '请尽快应对')}`;
  if (disaster.warned === true)
    return `福地灾兆已现，约 ${Math.max(0, num(disaster.dueYear) - num(game.state?.meta.year))} 年后地灾来临。`;
  return '';
});
const logs = computed(() => {
  const all = (
    Array.isArray(record(game.state?.domains.meta).log) ? record(game.state?.domains.meta).log : []
  ) as Record<string, unknown>[];
  return logFilter.value === 'all'
    ? all
    : all.filter((item) => matchesFilter(item.cat as LogCategory));
});
/** 纪事语义标签：类别与结果都确凿才给标签，拿不准就不给（宁缺勿错标）。 */
const chronicleRows = computed(() =>
  logs.value.map((log) => ({ log, tag: chronTag(log.cat, log.cls, log.txt) })),
);
type ChronicleRowView = {
  log: Record<string, unknown>;
  tag: { tone: string; label: string } | null;
};
const chronicleView = computed<ChronicleRowView[]>(
  () => chronicleRows.value as unknown as ChronicleRowView[],
);
/** 纪事筛选：切类目同时收合「更多」菜单。 */
function selectLogFilter(id: string): void {
  logFilter.value = id as typeof logFilter.value;
  moreOpen.value = false;
}
const railNpcs = computed(() =>
  npcs.value.slice(0, railRelationLimit).map((n) => ({
    id: String(n.id),
    name: npcDisplayName(n.name),
    fav: round(n.fav),
    artKey: npcArtKey(String(n.id)),
  })),
);
const railLingqiName = computed(() => {
  const row = record(CONTENT.LINGQI)[String(legacy.value.lingqi)];
  return row ? String(record(row).name ?? legacy.value.lingqi) : String(legacy.value.lingqi);
});
const railTribName = computed(() =>
  cultivate.value?.trib ? String(record(cultivate.value.trib).name ?? '') : '',
);
const ledger = computed(() => record(legacy.value.ledger));
const income = computed(() =>
  Array.isArray(ledger.value.income) ? (ledger.value.income as Record<string, unknown>[]) : [],
);
const expense = computed(() =>
  Array.isArray(ledger.value.expense) ? (ledger.value.expense as Record<string, unknown>[]) : [],
);
const ledgerRows = computed(() => [
  ...income.value.map((r) => ({
    kind: '收入',
    label: String(r.label ?? ''),
    amount: round(r.amount),
  })),
  ...expense.value.map((r) => ({
    kind: '支出',
    label: String(r.label ?? ''),
    amount: round(r.amount),
  })),
]);
const ledgerIncomeTotal = computed(() =>
  round(income.value.reduce((s, r) => s + num(r.amount), 0)),
);
const ledgerExpenseTotal = computed(() =>
  round(expense.value.reduce((s, r) => s + num(r.amount), 0)),
);
const realm = computed(() => realms.value[cultivate.value?.xRealm ?? 0]);
const realmName = computed(() => {
  const r = realm.value;
  if (!r) return '凡人';
  const stage = r.stages[cultivate.value?.xStage ?? 0];
  return `${r.name}${stage ? ` · ${stage}` : ''}`;
});
const rootName = computed(
  () => roots.value.find((r) => r.id === cultivate.value?.root)?.name ?? '凡人',
);
const bodyName = computed(
  () =>
    bodies.value.find((b) => b.id === cultivate.value?.body)?.name ??
    cultivate.value?.body ??
    '凡体',
);
const gongfaNames = computed(() =>
  (cultivate.value?.ownedGongfa ?? []).map(
    (id) =>
      gongfas.value.find((g) => g.id === id)?.name ??
      rows<Row>('GONGFA').find((g) => g.id === id)?.name ??
      id,
  ),
);
const personElementText = computed(
  () =>
    (cultivate.value?.rootEls ?? [])
      .map(
        (id) => (record(CONTENT.ELEMENTS)[id] && record(record(CONTENT.ELEMENTS)[id]).name) || id,
      )
      .join('、') || '—',
);
const calendar = computed(() => {
  const m = game.state?.meta;
  if (!m) return '';
  const months = [
    '正月',
    '二月',
    '三月',
    '四月',
    '五月',
    '六月',
    '七月',
    '八月',
    '九月',
    '十月',
    '冬月',
    '腊月',
  ];
  return `${m.year}年 · ${months[m.month - 1] ?? m.month}${['上旬', '中旬', '下旬'][m.xun] ?? ''}`;
});
/** 目标可跟进的唯一判据：core 给的 cta 真能落到某处（dispatch 兜底不显示按钮）。 */
const canFollowGoal = computed(
  () => game.phase === 'play' && currentGoal.value.cta.kind !== 'dispatch',
);
/** 可领委托数（F19）：显示在目标条 chip 上，点开在据点页领取。 */
const claimableCount = computed(() =>
  game.state ? claimableQuests(game.state, CONTENT).length : 0,
);
function followGoal(): void {
  if (!game.state) return;
  const { kind, ref } = currentGoal.value.cta;
  if (kind === 'modal' && ref === 'break') focusCultivate();
  else if (kind === 'tab' && ref.startsWith('trial·')) {
    const target = ref.slice('trial·'.length);
    mainTab.value = 'trial';
    if (mainTabItems.trial.some((item) => item.id === target)) tab.value = target as PlayTab;
  }
}

const ending = computed(() => {
  if (game.phase !== 'over') return '';
  const id = legacy.value.endingId;
  return typeof id === 'string' && id
    ? endingName(id)
    : typeof legacy.value.deathReason === 'string'
      ? legacy.value.deathReason
      : '身死道消，此世终了';
});
/** P3：结局卡横幅按结局 id 选 end_*；无专图（正道誓/魔道决等）回殒落衬底。 */
const endingScene = computed<SceneAssetKey>(() => {
  const id = game.phase === 'over' ? legacy.value.endingId : '';
  return endingSceneKey(id) ?? 'over';
});
/** §5：当前结局长文本（题诗 + 留白 + 正文四段）。 */
const endingText = computed(() =>
  game.phase === 'over' ? endingTextOf(legacy.value.endingId) : null,
);
/** §5 / 方案 A §4.3：正魔轴（merit−karma，±999 封顶）。 */
const alignmentAxisValue = computed(() =>
  Math.max(-999, Math.min(999, num(legacy.value.merit) - num(legacy.value.karma))),
);
/** P5 人物名片：道途胶囊文案。 */
const cultivationLabel = computed(() =>
  cultivate.value?.cultivation === 'shen'
    ? '神道'
    : cultivate.value?.cultivation === 'both'
      ? '仙神双修'
      : '仙道',
);
const alignmentRatioZheng = computed(() => Math.min(1, Math.max(0, num(legacy.value.merit) / 300)));
const alignmentRatioMo = computed(() => Math.min(1, Math.max(0, num(legacy.value.karma) / 300)));
const hp = computed<[string, string]>(() => [round(legacy.value.hp), round(legacy.value.hpMax)]);
const mp = computed<[string, string]>(() => [round(legacy.value.mp), round(legacy.value.mpMax)]);
const life = computed<[number | string, number | string]>(() => [
  cultivate.value?.age ?? 0,
  cultivate.value?.lifeStop ? '仙' : (cultivate.value?.lifeMax ?? '—'),
]);
const xiuwei = computed(() => [
  round(cultivate.value?.xiuwei),
  realm.value?.need ? round(realm.value.need) : '—',
]);
/** P5 行事页：破境可执行态与修为进度（规格书 §6.3）。 */
const xiuweiNow = computed(() => num(cultivate.value?.xiuwei));
const breakNeed = computed(() => num(realm.value?.need));
const breakReady = computed(() => breakNeed.value > 0 && xiuweiNow.value >= breakNeed.value);
const breakGap = computed(() =>
  breakNeed.value > 0
    ? Math.max(0, Math.ceil(breakNeed.value - xiuweiNow.value)).toLocaleString('zh-CN')
    : '',
);
const xiuweiRatio = computed(() =>
  breakNeed.value > 0 ? Math.min(1, Math.max(0, xiuweiNow.value / breakNeed.value)) : 1,
);
const npcs = computed(() =>
  Object.entries(record(legacy.value.npcs))
    .filter(([, v]) => record(v).met)
    .map(([id, v]): ContentRow => ({ id, ...record(v) })),
);
/** 右栏关系段只留摘要，余量走「查看全部」跳人事（方案 §2.2 / B4）。 */
const railRelationLimit = 4;
/** 账目段不再内嵌行囊清单，只留一行入口（方案 B3）。 */
const bagCount = computed(() => Object.keys(record(legacy.value.bag)).length);
/** §2.5：9 枚筛选收敛为 4 主 + 更多下拉；映射把次要类目归并进主类目。 */
const categories: { id: LogCategory | 'all'; name: string }[] = [
  { id: 'all', name: '全部' },
  { id: 'cult', name: '修行' },
  { id: 'npc', name: '红尘' },
  { id: 'enc', name: '异变' },
];
const moreCategories: { id: LogCategory; name: string }[] = [
  { id: 'story', name: '奇遇' },
  { id: 'combat', name: '斗法' },
  { id: 'trade', name: '财货' },
  { id: 'craft', name: '技艺' },
  { id: 'misc', name: '杂记' },
];
const moreOpen = ref(false);
/** 「修行/红尘/异变」是归并视图：cult 之外还要把 combat/story 等并入。 */
const categoryAlias: Record<LogCategory, LogCategory> = {
  cult: 'cult',
  story: 'enc',
  combat: 'cult',
  trade: 'npc',
  npc: 'npc',
  craft: 'cult',
  enc: 'enc',
  misc: 'npc',
};
function matchesFilter(cat: LogCategory): boolean {
  if (logFilter.value === 'all') return true;
  return categoryAlias[cat] === logFilter.value;
}
/** 目标指到破境时跳行事页并闪一下修炼卡，替代原来重复的按钮。 */
const cultivateHighlight = ref(false);
let highlightTimer = 0;

function openBreak(): void {
  modals.open('break');
}
function focusCultivate(): void {
  mainTab.value = 'trial';
  tab.value = 'actions';
  cultivateHighlight.value = true;
  window.clearTimeout(highlightTimer);
  highlightTimer = window.setTimeout(() => (cultivateHighlight.value = false), 1800);
}
/** 创角页换成正卷后文档骤高，旧滚动位会把卷首顶到顶栏底下，两帧后回到卷首。 */
function resetScroll(): void {
  const restore = (): void => {
    window.scrollTo(0, 0);
    document.querySelector('.stage')?.scrollTo({ top: 0 });
  };
  restore();
  requestAnimationFrame(restore);
}

/** 创角组件提交成功后的收尾：清提示并回到顶部（分段的滚动复位留在这里，避免组件碰 DOM）。 */
function onCreated(): void {
  submitMessage.value = '';
  void nextTick(() => resetScroll());
}
function promptPayload(promptId: string): Record<string, unknown> {
  return record(game.prompt?.promptId === promptId ? game.prompt.payload : null);
}
const { promptVariant, promptArtKey } = usePromptVisual(cultivate);
function restart(): void {
  if (!window.confirm('重开此世？\n此世修行将从头开始，前缘会留在主页。确定重开吗？')) return;
  game.reset();
}
async function submitEnding(): Promise<void> {
  const key = runKey.value;
  if (!session.user || !game.state || game.phase !== 'over' || !key) return;
  if (submittingKey.value === key || submitted.value) return;
  submittingKey.value = key;
  submitMessage.value = '';
  submitFailed.value = false;
  try {
    const payload = {
      seed: game.state.meta.seed,
      ending: typeof legacy.value.endingId === 'string' ? legacy.value.endingId : 'fall',
      realm: cultivate.value?.xRealm ?? 0,
      age: cultivate.value?.age ?? 0,
      commands: game.commands as GameCommand[],
      contentVersion: game.state.meta.contentVersion,
    };
    const result = await api.submitRun(payload);
    submittedRuns.value = { ...submittedRuns.value, [key]: true };
    try {
      globalThis.localStorage?.setItem(SUBMITTED_RUNS_KEY, JSON.stringify(submittedRuns.value));
    } catch {
      // 存储不可用时仍保留本次会话的去重状态，不妨碍结局上报。
    }
    if (key === runKey.value) {
      submitMessage.value = `结局已上报：${endingName(result.ending)} · 得分 ${result.score}`;
    }
  } catch (e) {
    if (key === runKey.value) {
      submitFailed.value = true;
      submitMessage.value =
        e instanceof ApiError && e.status === 429
          ? '结局推演中，请稍后点击“重试上报”。'
          : e instanceof Error
            ? e.message
            : '上报失败，本地结局仍已保留';
    }
  } finally {
    if (submittingKey.value === key) submittingKey.value = '';
  }
}
watch(
  () => [game.phase, session.user?.id, runKey.value],
  () => {
    submitFailed.value = false;
    if (!submitted.value) submitMessage.value = '';
    else submitMessage.value = '此世结局已上报';
    void submitEnding();
  },
  { immediate: true },
);
onMounted(() => {
  if (!game.hasGame) game.loadLocal();
});
onBeforeUnmount(() => window.clearTimeout(highlightTimer));
</script>

<template>
  <div
    class="play"
    :data-phase="game.phase"
    :class="[
      /* R2：previewCreation 会先建 state（phase=create 未 started）算候选池，
         此时 hasGame 已翻真但创角未完成——创建段显示条件用 phase 而不是 hasGame。 */
      { 'is-create': !game.hasGame || game.phase === 'create' },
      /* P4（方案 A §4.3）：karma 强调色偏移——魔道暗朱、正道偏青。 */
      alignmentAxisValue <= -100
        ? 'alignment-mo'
        : alignmentAxisValue >= 100
          ? 'alignment-zheng'
          : '',
    ]"
  >
    <!-- 创角段已拆为独立组件（方向七）：只在创角未完成时存在，进主循环后不再占 bundle。 -->
    <CreatePhase v-if="!game.hasGame || game.phase === 'create'" @submitted="onCreated" />

    <template v-else>
      <DyingCard v-if="game.phase === 'dying'" :death-reason="String(legacy.deathReason ?? '')" />
      <div v-else class="game-shell">
        <GameTopBar
          :name="String(legacy.name || '无名')"
          :realm="realmName"
          :hp="hp"
          :mp="mp"
          :life="life"
          :calendar="statusCalendar"
          :stones="round(legacy.stones)"
          :fame="round(legacy.fame)"
          :goal="game.phase === 'play' ? currentGoal.text : ''"
          :goal-hint="goalHint"
          :goal-cta="goalCta"
          :can-follow="game.phase === 'play'"
          :user-name="session.user ? String(session.user.nickname || '道籍') : null"
          :saving-error="game.saving === 'error'"
          :local-only="session.localOnly"
          @follow="followGoal"
          @save="modals.open('save')"
        />
        <div class="game-grid">
          <aside class="left-col">
            <MainNav :model-value="mainTab" @update:model-value="selectMainTab" />
          </aside>

          <main class="center-col panel">
            <EndingCard
              v-if="game.phase === 'over'"
              :scene="endingScene"
              :ending="ending"
              :death-reason="String(legacy.deathReason ?? '')"
              :poem="endingText"
              :age="cultivate?.age"
              :realm-name="realmName"
              :command-count="game.commands.length"
              :submit-message="submitMessage"
              :submit-failed="submitFailed"
              :submitting="submitting"
              :submitted="submitted"
              :logged-in="Boolean(session.user)"
              @submit="submitEnding"
              @restart="restart"
              @chronicle="modals.open('chronicle')"
            />
            <template v-else>
              <!-- S49：目标条与子页签同一行——左目标、右页签，消灭独立目标条整行留白。 -->
              <div class="play-topline">
                <!-- L2：目标条固定在内容区顶，桌面与 390px 都单行；顶栏同段在小屏仍可见。 -->
                <GoalBar
                  v-if="game.phase === 'play'"
                  class="play-goalbar"
                  :text="currentGoal.text"
                  :cta="goalCta"
                  :hint="goalHint"
                  :can-follow="canFollowGoal"
                  :claimable="claimableCount"
                  @follow="followGoal"
                />
                <nav
                  v-if="currentSubTabs.length > 1"
                  class="wd-chips subtabs"
                  aria-label="当前分类"
                  data-testid="nav-sub"
                >
                  <button
                    v-for="item in currentSubTabs"
                    :key="item.id"
                    class="wd-chip"
                    :class="{ on: tab === item.id }"
                    :data-testid="subNavTestId(item.id)"
                    :aria-pressed="tab === item.id"
                    type="button"
                    @click="tab = item.id"
                  >
                    {{ item.label }}
                  </button>
                </nav>
              </div>
              <div v-if="game.phase === 'combat'" class="combat-embed">
                <CombatView />
              </div>
              <template v-else>
                <ActionsTab
                  v-if="tab === 'actions'"
                  :realm-name="realmName"
                  :xiuwei="xiuwei"
                  :cultivate-prep="Boolean(cultivate?.prep)"
                  :break-ready="breakReady"
                  :break-need="breakNeed"
                  :break-gap="breakGap"
                  :xiuwei-now="xiuweiNow"
                  :xiuwei-ratio="xiuweiRatio"
                  :highlight="cultivateHighlight"
                  :error="game.error"
                  :notice="game.notice"
                  :cultivation="String(legacy.cultivation ?? '')"
                  @open-break="openBreak"
                  @open-encounter="modals.open('encounter')"
                />

                <CraftTab
                  v-else-if="tab === 'craft'"
                  :banner="bannerFangshi"
                  @open-arts="modals.open('arts')"
                />

                <BuildTab v-else-if="tab === 'build'" />
                <RelationsTab
                  v-else-if="tab === 'relations'"
                  :banner="bannerRenshi"
                  @open-social="modals.open('social')"
                />
                <PanelPages v-else-if="isPanelTab(tab)" :tab="tab" />

                <section v-else-if="tab === 'chronicle'" class="tab-page">
                  <ChronicleTab
                    :categories="categories"
                    :more-categories="moreCategories"
                    :filter="logFilter"
                    :more-open="moreOpen"
                    :count="logs.length"
                    :rows="chronicleView"
                    @select="selectLogFilter"
                    @update:more-open="moreOpen = $event"
                    @chronicle="modals.open('chronicle')"
                  />
                </section>

                <LedgerTab
                  v-else-if="tab === 'ledger'"
                  :stones="round(legacy.stones)"
                  :income-total="ledgerIncomeTotal"
                  :expense-total="ledgerExpenseTotal"
                  :rows="ledgerRows"
                  :bag-count="bagCount"
                  :has-entries="Boolean(income.length || expense.length)"
                  @open-bag="selectTab('bag')"
                />

                <BagTab v-else-if="tab === 'bag'" />

                <PersonTab
                  v-else-if="tab === 'foundation'"
                  :name="String(legacy.name || '无名')"
                  :realm-name="realmName"
                  :cultivation-label="cultivationLabel"
                  :alignment-text="alignmentLabel(alignmentAxisValue)"
                  :alignment-tone="
                    alignmentAxisValue >= 100
                      ? 'jade'
                      : alignmentAxisValue <= -100
                        ? 'cinnabar'
                        : 'ink'
                  "
                  :root-name="String(rootName)"
                  :body-name="String(bodyName)"
                  :xiuwei="xiuwei"
                  :life="life"
                  :lingqi-name="railLingqiName"
                  :stones="round(legacy.stones)"
                  :fame="round(legacy.fame)"
                  :merit="num(legacy.merit)"
                  :karma="num(legacy.karma)"
                  :gongfa-text="gongfaNames.join('、') || '—'"
                  :element-text="personElementText"
                  :path-hint="cultivate?.cultivation === 'shen' ? '神道' : '仙道'"
                  :portrait-art-key="portraitArtKey"
                  :ratio-zheng="alignmentRatioZheng"
                  :ratio-mo="alignmentRatioMo"
                  :hp-max="num(legacy.hpMax)"
                  :mp-max="num(legacy.mpMax)"
                  :quench="num(legacy.quench)"
                  :ending-gate="
                    Boolean(
                      alignmentEndingId(alignmentAxisValue, num(legacy.merit), num(legacy.karma)),
                    )
                  "
                />
              </template>
            </template>
          </main>

          <SideRail
            :portrait-art-key="portraitArtKey"
            :realm-name="realmName"
            :season="currentSeason"
            :xiuwei="xiuwei"
            :lingqi-name="railLingqiName"
            :fame="round(legacy.fame)"
            :life="life"
            :stones="round(legacy.stones)"
            :npcs="railNpcs"
            :relation-limit="railRelationLimit"
            :trib-name="railTribName"
            :has-prep="Boolean(cultivate?.prep)"
            :cave-alert="caveAlert"
            @relations="selectTab('relations')"
            @expansion="selectTab('expansion')"
          />
        </div>
      </div>

      <GameModal
        v-if="game.prompt"
        :open="true"
        :title="game.prompt.title"
        test-id="game-prompt"
        size="small"
        :variant="promptVariant"
        :art-key="promptArtKey"
        :closable="game.prompt.promptId !== 'break-result'"
        @close="game.closePrompt"
      >
        <PromptBody />
      </GameModal>
    </template>
    <ModalHost />
    <GameMotionLayer :cue="motionCue" @finished="dismissMotion" />
  </div>
</template>

<style scoped src="./play/play-view.css"></style>
