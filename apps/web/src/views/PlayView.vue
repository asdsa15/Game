<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  h,
  nextTick,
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
import GameModal from '../components/modals/GameModal.vue';
import ModalHost from '../components/modals/ModalHost.vue';
import GameMotionLayer from '../components/GameMotionLayer.vue';
import { useGameMotion } from '../useGameMotion';
import { useGame, type GameCommand } from '../stores/game';
import { useModals } from '../stores/modals';
import { useSession } from '../stores/session';
import SceneImage from '../components/SceneImage.vue';
import MainNav from '../components/ui/MainNav.vue';
import TopStatusBar from '../components/ui/TopStatusBar.vue';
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
import {
  breakSceneKey,
  endingSceneKey,
  tribSceneKey,
  wuxingSceneKey,
  type SceneAssetKey,
} from '../scene-assets';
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
const AdvancedPanels = asyncPanel(() => import('../components/AdvancedPanels.vue'));
const BuildPanel = asyncPanel(() => import('../components/BuildPanel.vue'));
const TimedPanel = asyncPanel(() => import('../components/TimedPanel.vue'));
const RelationsPanel = asyncPanel(() => import('../components/RelationsPanel.vue'));
const CompanionPanel = asyncPanel(() => import('../components/CompanionPanel.vue'));
const RuinPanel = asyncPanel(() => import('../components/RuinPanel.vue'));
const DungeonPanel = asyncPanel(() => import('../components/DungeonPanel.vue'));
const AuctionPanel = asyncPanel(() => import('../components/AuctionPanel.vue'));
const PlanBPanel = asyncPanel(() => import('../components/PlanBPanel.vue'));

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
const APERTURE_PAGES = ['daotrace', 'totems', 'codex'] as const;
const NEST_PAGES = ['spirits', 'spiritCombos'] as const;
const CAVE_PAGES = ['cave'] as const;
const TITLE_PAGES = ['titles'] as const;
const FAMILY_PAGES = ['family'] as const;
const SHINTO_PAGES = ['shinto'] as const;
const LIFE_PAGES = ['life'] as const;
const META_PAGES = ['meta'] as const;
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
/* 变更请求_B §4：仪式型 prompt 弹窗接线（tribulation / break-result / fate-choice 等），
   插画经注册表取键，缺键由 GameModal 落纸面印记。 */
const RITUAL_PROMPT_IDS = [
  'tribulation',
  'break-result',
  'fate-choice',
  'after-break:fate',
  'after-break:forge',
  'after-break:xianji',
  'heart-demon',
  'debt-call',
];
const promptVariant = computed<'tool' | 'ritual'>(() =>
  game.prompt && RITUAL_PROMPT_IDS.includes(game.prompt.promptId) ? 'ritual' : 'tool',
);
const promptArtKey = computed<SceneAssetKey | undefined>(() => {
  const prompt = game.prompt;
  if (!prompt) return undefined;
  if (prompt.promptId === 'tribulation') {
    return (
      tribSceneKey(record(promptPayload('tribulation').tribulation).id) ??
      breakSceneKey(cultivate.value?.xRealm ?? 0) ??
      undefined
    );
  }
  if (prompt.promptId === 'break-result' || prompt.promptId.startsWith('after-break:')) {
    return breakSceneKey(cultivate.value?.xRealm ?? 0) ?? undefined;
  }
  return undefined;
});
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
</script>

<template>
  <div
    class="play"
    :data-phase="game.phase"
    :class="[
      { 'is-create': !game.hasGame },
      /* P4（方案 A §4.3）：karma 强调色偏移——魔道暗朱、正道偏青。 */
      alignmentAxisValue <= -100
        ? 'alignment-mo'
        : alignmentAxisValue >= 100
          ? 'alignment-zheng'
          : '',
    ]"
  >
    <!-- 创角段已拆为独立组件（方向七）：只在 !hasGame 时存在，进主循环后不再占 bundle。 -->
    <CreatePhase v-if="!game.hasGame" @submitted="onCreated" />

    <template v-else>
      <DyingCard v-if="game.phase === 'dying'" :death-reason="String(legacy.deathReason ?? '')" />
      <div v-else class="game-shell">
        <TopStatusBar
          class="play-statusbar"
          :name="String(legacy.name || '无名')"
          :realm="realmName"
          :hp="hp"
          :mp="mp"
          :life="life"
          :calendar="statusCalendar"
          :stones="round(legacy.stones)"
          :fame="round(legacy.fame)"
          :goal="game.phase === 'play' ? currentGoal.text : ''"
        >
          <template #cta>
            <button
              v-if="game.phase === 'play'"
              class="btn ghost sm goal-cta"
              type="button"
              @click="followGoal"
            >
              {{ goalCta }}<i aria-hidden="true">→</i>
            </button>
          </template>
          <!-- 唯一回主页入口：游客也要能回到云存档/榜单页，不能只留登录。 -->
          <RouterLink class="btn ghost sm" to="/home">主页</RouterLink>
          <template #account>
            <RouterLink v-if="session.user" class="btn ghost sm" to="/home">
              {{ session.user.nickname || '道籍' }}
            </RouterLink>
            <RouterLink v-else class="btn ghost sm" to="/login">登录</RouterLink>
          </template>
          <button
            class="btn ghost sm"
            :class="{ danger: game.saving === 'error' }"
            type="button"
            data-testid="open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </TopStatusBar>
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

                <section v-else-if="tab === 'timed'" class="tab-page">
                  <TimedPanel />
                </section>

                <RelationsTab
                  v-else-if="tab === 'relations'"
                  :banner="bannerRenshi"
                  @open-social="modals.open('social')"
                />

                <section v-else-if="tab === 'companions'" class="tab-page">
                  <CompanionPanel />
                </section>

                <section v-else-if="tab === 'ruin'" class="tab-page">
                  <RuinPanel />
                </section>

                <section v-else-if="tab === 'dungeon'" class="tab-page">
                  <DungeonPanel />
                </section>

                <section v-else-if="tab === 'auction'" class="tab-page">
                  <AuctionPanel />
                </section>

                <section v-else-if="tab === 'expansion'" class="tab-page">
                  <PlanBPanel :only="APERTURE_PAGES" banner="ui_banner_daozang" />
                </section>

                <section v-else-if="tab === 'spirits'" class="tab-page">
                  <PlanBPanel
                    :only="NEST_PAGES"
                    title="蛊巢"
                    :summary="false"
                    banner="ui_banner_guchao"
                  />
                </section>

                <section v-else-if="tab === 'cave'" class="tab-page">
                  <div class="tab-scene" aria-hidden="true">
                    <SceneImage asset-key="cave" alt="福地洞天" />
                    <span>福地</span>
                  </div>
                  <PlanBPanel :only="CAVE_PAGES" title="福地" :summary="false" />
                </section>

                <section v-else-if="tab === 'shinto'" class="tab-page">
                  <AdvancedPanels :only="SHINTO_PAGES" />
                </section>

                <section v-else-if="tab === 'family'" class="tab-page">
                  <AdvancedPanels :only="FAMILY_PAGES" />
                </section>

                <section v-else-if="tab === 'titles'" class="tab-page">
                  <PlanBPanel :only="TITLE_PAGES" title="道号" :summary="false" />
                </section>

                <section v-else-if="tab === 'life'" class="tab-page">
                  <AdvancedPanels :only="LIFE_PAGES" />
                </section>

                <section v-else-if="tab === 'meta'" class="tab-page">
                  <AdvancedPanels :only="META_PAGES" />
                </section>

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
            :goal-text="currentGoal.text"
            :goal-cta="goalCta"
            :can-follow="game.phase === 'play'"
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
            @follow="followGoal"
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

<style scoped>
.play {
  animation: none;
  max-width: 1480px;
  margin: 0 auto;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 10px 0;
}
.play.is-create {
  height: auto;
  min-height: 100%;
}
.game-shell {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.play-statusbar {
  flex: none;
}
.game-grid {
  display: grid;
  /* P5 契约主框架（并行分工 §3.1）：左 76 / 中弹性 / 右 288，栏距 12；容器 1280 在 .stage。 */
  grid-template-columns:
    var(--wd-col-left, 76px) minmax(0, 1fr)
    var(--wd-col-right, 288px);
  justify-content: center;
  gap: var(--wd-col-gap, 12px);
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.left-col,
.right-col {
  min-width: 0;
}
.left-col {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
@media (min-width: 1081px) {
  .left-col :deep(.wd-mainnav) {
    position: static;
    flex: none;
    width: var(--wd-col-left, 76px);
    height: auto;
    min-height: 0;
  }
  /* P5：目标移入右栏首块，顶栏目标段只在移动端保留（同一信息单一主展示位）。 */
  .play-statusbar :deep(.wd-goal) {
    display: none;
  }
  .play-statusbar .goal-cta {
    display: none;
  }
  /* P5 战斗跨线契约（§3.3）：战斗时顶栏降权收口，主血条归战场（B 线 CombatView）。 */
  .play[data-phase='combat'] .play-statusbar {
    padding-block: 5px;
  }
  .play[data-phase='combat'] .play-statusbar :deep(.wd-facts) {
    display: none;
  }
  .play[data-phase='combat'] .play-statusbar :deep(.wd-vitals) {
    opacity: 0.55;
  }
  .play[data-phase='combat'] .play-statusbar :deep(.wd-meter) {
    min-width: 96px;
  }
}
.subtabs {
  flex: none;
  margin: 12px 16px;
}
.goal-cta {
  border-color: var(--gold-dim);
  color: var(--jade-deep);
}
.goal-cta:hover {
  border-color: var(--gold-bright);
  color: var(--strong);
}
.goal-cta i {
  margin-left: 3px;
  font-style: normal;
}
.bag-tab {
  padding: 12px;
}
.center-col {
  animation: none;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
/* 战斗嵌入主界面：铺满中央区（顶栏 + 左侧导航常驻，不再全屏来回跳） */
.combat-embed {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  overflow-y: auto;
}
.combat-embed :deep(.combat-shell) {
  width: 100%;
  min-width: 0;
}
.async-panel-state {
  min-height: 160px;
  display: grid;
  place-content: center;
  gap: 10px;
  padding: 24px;
  color: var(--muted);
  text-align: center;
}
.async-panel-state p {
  margin: 0;
}
.async-panel-state.is-error {
  color: var(--cinnabar);
}
.tab-page {
  min-width: 0;
  padding: 16px;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}
.tab-scene {
  position: relative;
  height: 82px;
  margin: -16px -16px 16px;
  overflow: hidden;
  border-bottom: 1px solid var(--edge);
  background: var(--paper2);
}
.tab-scene::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--panel-surface) 76%, transparent),
    transparent 72%
  );
}
.tab-scene :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.tab-scene :deep(.scene-image.is-loaded img) {
  opacity: 0.62;
  object-position: center 46%;
}
.tab-scene > img.tab-scene-banner {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 46%;
  opacity: 0.62;
}
.tab-scene > span {
  position: absolute;
  bottom: 10px;
  left: 16px;
  z-index: 1;
  padding: 3px 9px;
  border-left: 2px solid var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--panel-surface) 84%, transparent);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 4px;
}
.section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-bottom: 1px solid var(--edge);
  padding-bottom: 8px;
  margin-bottom: 14px;
}
.section-title h2 {
  font-size: 18px;
  letter-spacing: 4px;
  margin: 0;
}
/* 页内文字链：替代原来的弹窗入口卡，只留「去哪」不占卡位（方案 B3/B4/B6）。 */
.page-links {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin: 10px 0 2px;
}
.page-link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12.5px;
  letter-spacing: 1px;
  color: var(--jade-deep);
  cursor: pointer;
  border-bottom: 1px dotted color-mix(in srgb, var(--jade) 48%, transparent);
}
.page-link:hover {
  color: var(--strong);
  border-bottom-color: var(--gold);
}
.ending-card {
  display: grid;
  place-content: center;
  min-height: 480px;
  padding: 70px 30px;
}
.ending-card h2 {
  font-size: 32px;
  letter-spacing: 8px;
  margin: 10px 0 24px;
}
.ending-card .btn {
  margin-top: 20px;
}
/* §5：结局长文本——题诗 + 留白 + 可展开正文。 */
.ending-poem {
  display: grid;
  gap: 2px;
  max-width: 420px;
  margin: 0 auto 14px;
  color: var(--strong);
  font-size: 13px;
  line-height: 1.9;
  letter-spacing: 2px;
}
.ending-poem footer {
  margin-top: 8px;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.ending-full {
  max-width: 480px;
  margin: 0 auto;
  text-align: left;
}
.ending-full summary {
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
  text-align: center;
  letter-spacing: 1px;
}
.ending-full p {
  margin: 8px 0;
  color: var(--ink-soft);
  font-size: 13px;
  line-height: 1.9;
  text-indent: 2em;
}
/* P4（方案 A §4.3）：karma 强调色偏移。轴至 ±100 起效：魔道鎏金向暗朱、正道向青金，
   仅偏主强调 --gold，纸面与辅助色不动，避免大范围改主题。 */
.play.alignment-mo {
  --gold: #c9755a;
  --gold-bright: #e09a7d;
}
.play.alignment-zheng {
  --gold: #97a05e;
  --gold-bright: #b9c07d;
}
:global(html[data-theme='dark']) .play.alignment-mo {
  --gold: #d98d6e;
  --gold-bright: #eeb598;
}
:global(html[data-theme='dark']) .play.alignment-zheng {
  --gold: #b3bd78;
  --gold-bright: #d6dc9c;
}
/* 桌面端：三列工作台，左栏工具以浮层展开，右栏独立滚动。 */
@media (min-width: 1081px) {
  .left-col {
    align-self: stretch;
    min-height: 0;
    max-height: 100%;
    overflow: visible;
  }
  .right-col {
    align-self: stretch;
    min-height: 0;
    max-height: 100%;
    overflow-y: auto;
  }
}

@media (max-width: 1080px) {
  .play {
    height: auto;
    min-height: 100%;
    padding-bottom: calc(var(--wd-nav-height) + 24px + env(safe-area-inset-bottom));
  }
  .game-grid {
    flex: none;
    grid-template-columns: minmax(0, 1fr);
  }
  .left-col {
    display: contents;
  }
  .subtabs {
    margin-top: 12px;
  }
  .right-col {
    grid-column: auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  /* P5：≤1080 目标条留在顶栏（sticky），右栏目标块隐藏，避免双份。 */
  .rail-goal {
    display: none;
  }
}
@media (max-width: 720px) {
  .play {
    padding-bottom: calc(var(--wd-nav-height) + 20px + env(safe-area-inset-bottom));
  }
  .game-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .play-statusbar :deep(.wd-tools) {
    justify-content: flex-start;
  }
  .cultivate-go {
    flex: 1 1 100%;
    min-height: 44px;
  }
  .cultivate-break {
    flex: 1 1 auto;
    min-height: 44px;
  }
  .subtabs {
    margin-inline: 12px;
  }
  .right-col {
    grid-template-columns: minmax(0, 1fr);
  }
  .create-intro {
    padding: 28px 14px 20px;
  }
  .create-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .elements {
    grid-column: auto;
    padding: 10px;
  }
  .element-grid {
    gap: 5px;
  }
  .element-card {
    padding: 6px 3px;
  }
  .element-name {
    font-size: 16px;
  }
  .element-state {
    letter-spacing: 0;
  }
  .create-footer {
    align-items: stretch;
    flex-direction: column;
  }
  .create-intro h1 {
    font-size: 28px;
    letter-spacing: 6px;
    text-indent: 6px;
  }
  .action-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .center-col {
    min-height: 420px;
  }
  .ending-card {
    min-height: 420px;
    padding: 48px 18px;
  }
  .ending-card h2 {
    font-size: 27px;
    letter-spacing: 5px;
  }
  .dying-card {
    margin: 24px auto;
    padding: 36px 18px;
  }
  .dying-card h2 {
    font-size: 27px;
    letter-spacing: 5px;
  }
  .tab-scene {
    height: 72px;
  }
  /* 变更请求_B §3 方案一（E 集成落地）：移动端战斗时约束 embed 高度令其内滚，
     B 线贴底行动区 sticky 即刻生效；道况右栏仍在页面流里，可继续下滚读到。 */
  .combat-embed {
    flex: none;
    height: calc(100dvh - 360px);
    max-height: 62dvh;
    min-height: 300px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .element-card {
    transition: none;
  }
  .element-card:hover:not(.is-limit) {
    transform: none;
  }
}
</style>
