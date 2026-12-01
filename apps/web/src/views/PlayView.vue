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
import FateChoicePanel from '../components/modals/FateChoicePanel.vue';
import GameModal from '../components/modals/GameModal.vue';
import ModalHost from '../components/modals/ModalHost.vue';
import GameMotionLayer from '../components/GameMotionLayer.vue';
import { useGameMotion } from '../useGameMotion';
import { useGame, type GameCommand } from '../stores/game';
import { useModals } from '../stores/modals';
import { useSession } from '../stores/session';
import SceneImage from '../components/SceneImage.vue';
import PlanBArt from '../components/PlanBArt.vue';
import BrushStroke from '../components/BrushStroke.vue';
import SeasonWeather from '../components/SeasonWeather.vue';
import MainNav from '../components/ui/MainNav.vue';
import TopStatusBar from '../components/ui/TopStatusBar.vue';
import SectionCard from '../components/ui/SectionCard.vue';
import { npcArtKey, realmArtKey } from '../plan-b-art';
import { endingSceneKey, wuxingSceneKey, type SceneAssetKey } from '../scene-assets';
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
type MainTab = 'base' | 'trial' | 'aperture' | 'nest' | 'craft' | 'bag' | 'person';
type PlayTab =
  | 'actions'
  | 'craft'
  | 'build'
  | 'timed'
  | 'relations'
  | 'companions'
  | 'ruin'
  | 'dungeon'
  | 'auction'
  | 'expansion'
  | 'spirits'
  | 'cave'
  | 'life'
  | 'meta'
  | 'shinto'
  | 'family'
  | 'titles'
  | 'chronicle'
  | 'ledger'
  | 'foundation'
  | 'bag';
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
/** 三层 tab 压两层的落点（方案 §2.4）：主导航 + 一层子 tab 封顶，面板内页签全部归位。 */
const mainTabItems: Record<MainTab, readonly { id: PlayTab; label: string }[]> = {
  base: [
    { id: 'build', label: '构筑' },
    { id: 'relations', label: '人事' },
    { id: 'chronicle', label: '纪事' },
    { id: 'ledger', label: '账目' },
    { id: 'cave', label: '福地' },
    { id: 'life', label: '人生' },
    { id: 'meta', label: '元系统' },
  ],
  trial: [
    { id: 'actions', label: '行事' },
    { id: 'dungeon', label: '秘境' },
    { id: 'ruin', label: '遗迹' },
    { id: 'auction', label: '拍卖' },
    { id: 'timed', label: '时限' },
  ],
  aperture: [
    { id: 'companions', label: '伴生' },
    { id: 'expansion', label: '道藏' },
    { id: 'shinto', label: '神道' },
  ],
  nest: [{ id: 'spirits', label: '蛊巢' }],
  craft: [{ id: 'craft', label: '百工' }],
  bag: [{ id: 'bag', label: '行囊' }],
  person: [
    { id: 'foundation', label: '道基' },
    { id: 'titles', label: '道号' },
    { id: 'family', label: '家族' },
  ],
};
const currentSubTabs = computed(() => mainTabItems[mainTab.value]);
const isMainTab = (value: string): value is MainTab =>
  Object.prototype.hasOwnProperty.call(mainTabItems, value);

function selectMainTab(value: string): void {
  if (!isMainTab(value)) return;
  mainTab.value = value;
  tab.value = mainTabItems[value][0].id;
}

function selectTab(value: PlayTab): void {
  const group = (Object.keys(mainTabItems) as MainTab[]).find((id) =>
    mainTabItems[id].some((item) => item.id === value),
  );
  if (group) mainTab.value = group;
  tab.value = value;
}
const logFilter = ref<LogCategory | 'all'>('all');
const years = ref(1);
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
const roots = computed(() =>
  Object.entries(record(CONTENT.ROOTS)).map(([id, value]): ContentRow => ({
    id,
    ...record(value),
  })),
);
const elements = computed(() =>
  Object.entries(record(CONTENT.ELEMENTS)).map(([id, value]): ContentRow => ({
    id,
    ...record(value),
  })),
);
const elementCards = computed(() =>
  elements.value.flatMap((element) => {
    const sceneKey = wuxingSceneKey(element.id);
    return sceneKey ? [{ ...element, sceneKey }] : [];
  }),
);
const rootLimit = computed(() =>
  Number(roots.value.find((root) => root.id === form.value.root)?.els ?? 5),
);
const bodies = computed(() => rows<ContentRow>('BODIES'));
const gongfas = computed(() => rows<ContentRow>('GONGFA').filter((g) => g.role === 'dao'));
const realms = computed(() => rows<Realm>('XIAN_REALMS'));
const form = ref({
  name: '青玄',
  age: 16,
  cultivation: 'xian' as 'xian' | 'shen' | 'both',
  gender: '男' as '男' | '女',
  root: 'true_',
  rootEls: ['metal', 'wood', 'water'] as string[],
  body: 'plain',
  gongfa: 'juqi',
});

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
const ledger = computed(() => record(legacy.value.ledger));
const income = computed(() =>
  Array.isArray(ledger.value.income) ? (ledger.value.income as Record<string, unknown>[]) : [],
);
const expense = computed(() =>
  Array.isArray(ledger.value.expense) ? (ledger.value.expense as Record<string, unknown>[]) : [],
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
type CultivateSpanId = 'xun' | 'month' | 'full';
const cultivateSpans: { id: CultivateSpanId; label: string; hint: string }[] = [
  { id: 'xun', label: '一旬', hint: '静候时节流转' },
  { id: 'month', label: '一月', hint: '坐完本月余旬' },
  { id: 'full', label: '至此境满', hint: '连续修行，遇事即止' },
];
const cultivateSpan = ref<CultivateSpanId>('month');
const spanLabel = computed(
  () => cultivateSpans.find((item) => item.id === cultivateSpan.value)?.label ?? '一月',
);
/** 目标指到破境时跳行事页并闪一下修炼卡，替代原来重复的按钮。 */
const cultivateHighlight = ref(false);
let highlightTimer = 0;

function runCultivate(): void {
  if (cultivateSpan.value === 'xun') game.dispatch('advance-xun', { n: 1 });
  else if (cultivateSpan.value === 'full') game.dispatch('cultivate-to');
  else game.dispatch('cultivate');
}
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

function submitCreate(): void {
  submitMessage.value = '';
  const ok = game.create({
    ...form.value,
    age: Number(form.value.age),
    rootEls: [...form.value.rootEls],
  });
  if (!ok) submitMessage.value = game.error;
  else void nextTick(() => resetScroll());
}
function toggleElement(id: string): void {
  const list = [...form.value.rootEls];
  const at = list.indexOf(id);
  if (at >= 0) list.splice(at, 1);
  else if (list.length < rootLimit.value) list.push(id);
  form.value.rootEls = list;
}
function promptPayload(promptId: string): Record<string, unknown> {
  return record(game.prompt?.promptId === promptId ? game.prompt.payload : null);
}
function answer(choice: 'admit' | 'fight' | 'borrow'): void {
  game.answerHeartDemon(choice);
}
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
    <template v-if="!game.hasGame">
      <section class="create-intro">
        <div class="create-scene" aria-hidden="true">
          <SceneImage asset-key="front_moment_create" alt="问法残碑" eager />
        </div>
        <span class="eyebrow">离线可玩 · 自动存档</span>
        <h1>一世修真</h1>
        <p>道号初定，灵根已生。此界不问你姓名，只问你能走多远。</p>
        <div class="row create-links">
          <button class="btn ghost" @click="game.loadLocal">读取本地进度</button>
          <button v-if="session.user" class="btn ghost" @click="router.push('/home')">
            返回云存档
          </button>
          <RouterLink v-else class="btn ghost" to="/login">登录 / 立册</RouterLink>
        </div>
        <p class="note">进度保存在当前浏览器；登录后可上报结局，未登录也能完整游玩。</p>
      </section>

      <form class="panel create-panel" @submit.prevent="submitCreate">
        <div class="panel-head">
          <h2>立道籍</h2>
          <span class="hint">一世一行，道籍立而仙途启。</span>
        </div>
        <div class="panel-body create-grid">
          <div class="field">
            <label for="dao">道号</label
            ><input id="dao" v-model.trim="form.name" maxlength="20" placeholder="青玄" />
          </div>
          <div class="field">
            <label for="age">开局年龄</label
            ><input id="age" v-model.number="form.age" type="number" min="16" max="60" />
          </div>
          <div class="field choice-field">
            <label for="path">道途</label
            ><select id="path" v-model="form.cultivation">
              <option value="xian">仙道</option>
              <option value="shen">神道</option>
              <option value="both">仙神双修</option>
            </select>
          </div>
          <div class="field choice-field">
            <label for="gender">性别</label
            ><select id="gender" v-model="form.gender">
              <option value="男">男</option>
              <option value="女">女</option>
            </select>
          </div>
          <div class="field choice-field">
            <label for="root">灵根</label
            ><select id="root" v-model="form.root">
              <option v-for="r in roots" :key="r.id" :value="r.id">
                {{ r.name }} · {{ r.desc }}
              </option>
            </select>
          </div>
          <div class="field choice-field">
            <label for="body">体质</label
            ><select id="body" v-model="form.body">
              <option v-for="b in bodies" :key="b.id" :value="b.id">
                {{ b.name }} · {{ b.eff }}
              </option>
            </select>
          </div>
          <div class="field choice-field">
            <label for="gongfa">初始功法</label
            ><select id="gongfa" v-model="form.gongfa">
              <option v-for="g in gongfas" :key="g.id" :value="g.id">
                《{{ g.name }}》 · {{ g.eff }}
              </option>
            </select>
          </div>
          <fieldset class="elements">
            <legend>五行灵根（按灵根上限选择）</legend>
            <p class="element-limit">已纳 {{ form.rootEls.length }} / {{ rootLimit }} 系</p>
            <div class="element-grid">
              <label
                v-for="el in elementCards"
                :key="el.id"
                class="element-card"
                :class="{
                  on: form.rootEls.includes(el.id),
                  'is-limit': form.rootEls.length >= rootLimit && !form.rootEls.includes(el.id),
                }"
              >
                <input
                  class="element-check"
                  type="checkbox"
                  :checked="form.rootEls.includes(el.id)"
                  :disabled="form.rootEls.length >= rootLimit && !form.rootEls.includes(el.id)"
                  @change="toggleElement(el.id)"
                />
                <span class="element-art" aria-hidden="true">
                  <SceneImage :asset-key="el.sceneKey" :alt="`${el.name}灵根图腾`" />
                </span>
                <span class="element-name">{{ el.name }}</span>
                <span class="element-state">{{
                  form.rootEls.includes(el.id)
                    ? '已纳'
                    : form.rootEls.length >= rootLimit
                      ? '已满'
                      : '未选'
                }}</span>
              </label>
            </div>
          </fieldset>
        </div>
        <div class="create-footer">
          <p v-if="game.error || submitMessage" class="err">{{ game.error || submitMessage }}</p>
          <button class="btn" type="submit">踏入仙途</button>
        </div>
      </form>
    </template>

    <template v-else>
      <section v-if="game.phase === 'dying'" class="panel dying-card">
        <div class="scene-backdrop" aria-hidden="true">
          <SceneImage asset-key="dying" alt="油尽灯枯" eager />
        </div>
        <div class="scene-content">
          <span class="eyebrow">油尽灯枯</span>
          <h2>最后一息</h2>
          <p>{{ legacy.deathReason || '道消身殒，此生已至尽头。' }}</p>
          <p class="note">你还有一次选择：强撑得返，或就此闭目。</p>
          <div class="prompt-actions">
            <button
              class="btn"
              @click="game.dispatch('world-action', { name: 'do_die', args: ['stand'] })"
            >
              最后一搏
            </button>
            <button
              class="btn ghost"
              @click="game.dispatch('world-action', { name: 'do_die', args: ['close'] })"
            >
              闭目
            </button>
          </div>
        </div>
      </section>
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
            @click="modals.open('save')"
          >
            存档
          </button>
          <button class="btn danger sm" type="button" @click="restart">重开</button>
        </TopStatusBar>
        <div class="game-grid">
          <aside class="left-col">
            <MainNav :model-value="mainTab" @update:model-value="selectMainTab" />
          </aside>

          <main class="center-col panel">
            <div v-if="game.phase === 'over'" class="ending-card">
              <div class="scene-backdrop" aria-hidden="true">
                <SceneImage :asset-key="endingScene" alt="此世落幕" eager />
              </div>
              <div class="scene-content">
                <span class="eyebrow">此世落幕</span>
                <h2>{{ ending }}</h2>
                <p>{{ legacy.deathReason || '一生修行，至此落笔。' }}</p>
                <!-- §5：结局长文本，图上文下；默认只显题诗与留白，正文可展开。 -->
                <template v-if="endingText">
                  <blockquote class="ending-poem">
                    <span v-for="line in endingText.poem" :key="line">{{ line }}</span>
                    <footer>{{ endingText.epigraph }}</footer>
                  </blockquote>
                  <details class="ending-full">
                    <summary>展开此世长文</summary>
                    <p v-for="(para, index) in endingText.paragraphs" :key="index">{{ para }}</p>
                  </details>
                </template>
                <p>
                  寿元 {{ cultivate?.age }} · {{ realmName }} · 共 {{ game.commands.length }} 道命令
                </p>
                <p v-if="submitMessage" :class="submitFailed ? 'err' : 'ok'">{{ submitMessage }}</p>
                <p v-else-if="session.user && submitting" class="note">正在推演并上报结局…</p>
                <p v-else-if="session.user && submitted" class="note">此世结局已上报</p>
                <p v-else-if="session.user" class="note">结局尚未上报。</p>
                <p v-else class="note">登录后可把这一世写入结局榜。</p>
                <button
                  v-if="session.user && submitFailed && !submitting"
                  class="btn"
                  @click="submitEnding"
                >
                  重试上报
                </button>
                <button class="btn" @click="restart">再入轮回</button>
              </div>
            </div>
            <template v-else>
              <nav v-if="currentSubTabs.length > 1" class="wd-chips subtabs" aria-label="当前分类">
                <button
                  v-for="item in currentSubTabs"
                  :key="item.id"
                  class="wd-chip"
                  :class="{ on: tab === item.id }"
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
                <section v-if="tab === 'actions'" class="tab-page">
                  <div class="tab-scene" aria-hidden="true">
                    <SceneImage asset-key="wild" alt="山野历练" />
                    <span>行事</span>
                  </div>
                  <div class="section-title">
                    <h2>行事</h2>
                    <span class="hint">尘世诸事，各占一旬。</span>
                  </div>
                  <p v-if="game.error" class="err">{{ game.error }}</p>
                  <p v-else-if="game.notice" class="ok">{{ game.notice }}</p>
                  <div class="page-links">
                    <button class="page-link" type="button" @click="modals.open('encounter')">
                      奇遇事件 · 眼前机缘 →
                    </button>
                  </div>
                  <section class="cultivate-card" :class="{ 'is-goal': cultivateHighlight }">
                    <header class="cultivate-head">
                      <div class="cultivate-copy">
                        <h2>修炼</h2>
                        <p class="note">
                          修为 {{ xiuwei[0] }} / {{ xiuwei[1] }}
                          <template v-if="cultivate?.prep"> · 破境准备已备</template>
                        </p>
                      </div>
                      <span class="cultivate-realm">{{ realmName }}</span>
                    </header>
                    <div class="cultivate-seg" role="radiogroup" aria-label="修炼时长">
                      <button
                        v-for="s in cultivateSpans"
                        :key="s.id"
                        class="cultivate-seg-item"
                        :class="{ on: cultivateSpan === s.id }"
                        role="radio"
                        :aria-checked="cultivateSpan === s.id"
                        type="button"
                        @click="cultivateSpan = s.id"
                      >
                        <b>{{ s.label }}</b><span>{{ s.hint }}</span>
                      </button>
                    </div>
                    <div class="cultivate-run">
                      <button class="btn" type="button" @click="runCultivate">
                        行功 · {{ spanLabel }}
                      </button>
                      <button class="btn ghost sm" type="button" @click="openBreak">
                        破境{{ cultivate?.prep ? ' · 已备' : '' }}
                      </button>
                      <span class="cultivate-years">
                        <span class="cultivate-years-label">闭关</span>
                        <input
                          id="seal-years"
                          v-model.number="years"
                          type="number"
                          min="1"
                          max="100"
                          aria-label="年"
                        />
                        <span>年</span>
                        <button
                          class="btn ghost sm"
                          type="button"
                          @click="game.dispatch('meditate', { years: Number(years) })"
                        >
                          闭关
                        </button>
                      </span>
                    </div>
                    <p class="note cultivate-tip">
                      破境须修为已满，弹窗内择地备丹后确认；闭关以年为单位，境满或寿元将尽时自动出关。
                    </p>
                  </section>
                  <div class="section-title world-title">
                    <h2>试炼</h2>
                    <span class="hint">与同阶敌手斗法</span>
                  </div>
                  <div class="action-grid">
                    <button class="action-card" @click="game.dispatch('start-combat')">
                      <b>主动斗法</b><span>查看敌方意图，以术法、符箓或身法取胜</span>
                    </button>
                  </div>
                  <div class="section-title world-title">
                    <h2>外出</h2>
                    <span class="hint">山野历练与坊市打探</span>
                  </div>
                  <div class="action-grid">
                    <button
                      class="action-card"
                      @click="game.dispatch('world-action', { name: 'do_xing', args: ['wild'] })"
                    >
                      <b>山野历练</b><span>占一旬 · 可能遇敌</span>
                    </button>
                    <button
                      class="action-card"
                      @click="game.dispatch('world-action', { name: 'do_xing', args: ['market'] })"
                    >
                      <b>坊市打探</b><span>占一旬 · 听闻世情</span>
                    </button>
                  </div>
                  <div class="section-title world-title">
                    <h2>尘世</h2>
                    <span class="hint">尘世诸事，各占一旬。</span>
                  </div>
                  <div class="action-grid">
                    <button
                      class="action-card"
                      @click="game.dispatch('world-action', { name: 'do_rest', args: [1] })"
                    >
                      <b>静养一月</b><span>调养气血 · 世界行动</span></button
                    ><button
                      class="action-card"
                      @click="game.dispatch('world-action', { name: 'do_meetnp' })"
                    >
                      <b>外出访友</b><span>结识有缘之人</span>
                    </button>
                    <button
                      v-if="legacy.cultivation !== 'xian'"
                      class="action-card"
                      @click="game.dispatch('world-action', { name: 'do_trustee', args: [] })"
                    >
                      <b>请故人守庙</b><span>好感 ≥40 · 稳固人锚</span>
                    </button>
                  </div>
                </section>

                <section v-else-if="tab === 'craft'" class="tab-page">
                  <div class="tab-scene" aria-hidden="true">
                    <SceneImage asset-key="market" alt="修真坊市" />
                    <span>坊市</span>
                  </div>
                  <div class="page-links">
                    <button class="page-link" type="button" @click="modals.open('arts')">
                      术法神通 · 查看所学与装配 →
                    </button>
                  </div>
                  <GamePanels />
                </section>

                <section v-else-if="tab === 'build'" class="tab-page">
                  <div class="tab-scene" aria-hidden="true">
                    <SceneImage asset-key="dongtian" alt="洞天福地" />
                    <span>洞府</span>
                  </div>
                  <BuildPanel />
                </section>

                <section v-else-if="tab === 'timed'" class="tab-page">
                  <TimedPanel />
                </section>

                <section v-else-if="tab === 'relations'" class="tab-page">
                  <div class="tab-scene" aria-hidden="true">
                    <SceneImage asset-key="sect" alt="宗门大殿" />
                    <span>人事</span>
                  </div>
                  <div class="page-links">
                    <button class="page-link" type="button" @click="modals.open('social')">
                      故人名册 · 牵绊与旧约 →
                    </button>
                  </div>
                  <RelationsPanel />
                </section>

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
                  <PlanBPanel :only="APERTURE_PAGES" />
                </section>

                <section v-else-if="tab === 'spirits'" class="tab-page">
                  <PlanBPanel :only="NEST_PAGES" title="蛊巢" :summary="false" />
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
                  <div class="section-title">
                    <h2>纪事</h2>
                    <span class="hint">最近 {{ logs.length }} 条</span>
                  </div>
                  <div class="log-filter">
                    <button
                      v-for="c in categories"
                      :key="c.id"
                      :class="{ on: logFilter === c.id }"
                      @click="
                        logFilter = c.id;
                        moreOpen = false;
                      "
                    >
                      {{ c.name }}
                    </button>
                    <!-- §2.5：更多下拉收纳 5 个次要类目。 -->
                    <span
                      class="log-more"
                      :class="{
                        open: moreOpen,
                        on: moreCategories.some((c) => c.id === logFilter),
                      }"
                      @click.stop="moreOpen = !moreOpen"
                    >
                      <button type="button">更多 ▾</button>
                      <span v-if="moreOpen" class="log-more-menu">
                        <button
                          v-for="c in moreCategories"
                          :key="c.id"
                          :class="{ on: logFilter === c.id }"
                          @click.stop="
                            logFilter = c.id;
                            moreOpen = false;
                          "
                        >
                          {{ c.name }}
                        </button>
                      </span>
                    </span>
                  </div>
                  <ol v-if="logs.length" class="chronicle">
                    <li
                      v-for="(log, i) in logs"
                      :key="Number(log.seq ?? i)"
                      :class="String(log.cls ?? '')"
                    >
                      <span class="note">{{ log.t }}</span>
                      <p>{{ log.txt }}</p>
                    </li>
                  </ol>
                  <p v-else class="empty"><b>此世尚未落笔</b><br />行过一事，便记一笔。</p>
                </section>

                <section v-else-if="tab === 'ledger'" class="tab-page">
                  <div class="section-title">
                    <h2>账目</h2>
                    <span class="hint">随身灵石 {{ round(legacy.stones) }}</span>
                  </div>
                  <div class="stat-pair">
                    <span
                      >收入 <b>{{ round(income.reduce((s, r) => s + num(r.amount), 0)) }}</b></span
                    ><span
                      >支出 <b>{{ round(expense.reduce((s, r) => s + num(r.amount), 0)) }}</b></span
                    >
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>方向</th>
                        <th>名目</th>
                        <th>灵石</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="(r, i) in [
                          ...income.map((r) => ({ ...r, kind: '收入' }) as Record<string, unknown>),
                          ...expense.map(
                            (r) => ({ ...r, kind: '支出' }) as Record<string, unknown>,
                          ),
                        ]"
                        :key="i"
                      >
                        <td>{{ r.kind }}</td>
                        <td>{{ r.label }}</td>
                        <td class="num">{{ round(r.amount) }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p v-if="!income.length && !expense.length" class="empty">
                    <b>账上清白</b><br />尚无往来。
                  </p>
                  <div class="page-links">
                    <button class="page-link" type="button" @click="selectTab('bag')">
                      查看行囊 {{ bagCount }} 项 →
                    </button>
                  </div>
                </section>

                <section v-else-if="tab === 'bag'" class="tab-page bag-tab">
                  <BagPanel />
                </section>

                <section v-else-if="tab === 'foundation'" class="tab-page person-page">
                  <div
                    class="wd-medallion person-medallion"
                    role="img"
                    :aria-label="`${legacy.name || '无名'} · ${realmName}`"
                  >
                    <div class="wd-medallion-inner">
                      <PlanBArt
                        v-if="portraitArtKey"
                        :art-key="portraitArtKey"
                        :label="`${legacy.name || '无名'} · ${realmName}`"
                        shape="portrait"
                        eager
                      />
                      <SceneImage
                        v-else
                        asset-key="front_character_protagonist"
                        alt="坚韧散修"
                        eager
                      />
                    </div>
                    <span class="wd-medallion-title">{{ legacy.name || '无名' }}</span>
                  </div>
                  <SectionCard
                    title="道基"
                    :hint="cultivate?.cultivation === 'shen' ? '神道' : '仙道'"
                  >
                    <dl class="facts-grid">
                      <dt>境界</dt>
                      <dd>{{ realmName }}</dd>
                      <dt>修为 / 上限</dt>
                      <dd>{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
                      <dt>主修功法</dt>
                      <dd>{{ gongfaNames.join('、') || '—' }}</dd>
                      <dt>已得功法</dt>
                      <dd>{{ gongfaNames.join('、') || '—' }}</dd>
                      <dt>灵根</dt>
                      <dd>{{ rootName }}</dd>
                      <dt>五行</dt>
                      <dd>
                        {{
                          (cultivate?.rootEls ?? [])
                            .map(
                              (id) =>
                                (record(CONTENT.ELEMENTS)[id] &&
                                  record(record(CONTENT.ELEMENTS)[id]).name) ||
                                id,
                            )
                            .join('、') || '—'
                        }}
                      </dd>
                      <dt>体质</dt>
                      <dd>{{ bodyName }}</dd>
                      <dt>功德 / 业障</dt>
                      <dd>{{ round(legacy.merit) }} / {{ round(legacy.karma) }}</dd>
                      <dt>正魔倾向</dt>
                      <dd>
                        {{ Math.max(-999, Math.min(999, num(legacy.merit) - num(legacy.karma))) }}
                      </dd>
                    </dl>
                  </SectionCard>
                  <!-- §5 / 方案 A §4.3：正魔轴双进度（±100 入道，±300 且功德/业障满 300 触发誓·决结局）。 -->
                  <SectionCard title="正魔轴" :hint="alignmentLabel(alignmentAxisValue)">
                    <div class="alignment-track" aria-label="正魔轴双进度">
                      <div class="alignment-row">
                        <span class="alignment-side is-zheng">正道 {{ round(legacy.merit) }}</span>
                        <i class="alignment-bar">
                          <em
                            class="is-zheng"
                            :style="{ width: `${Math.min(100, (num(legacy.merit) / 300) * 100)}%` }"
                          ></em>
                        </i>
                      </div>
                      <div class="alignment-row">
                        <span class="alignment-side is-mo">魔道 {{ round(legacy.karma) }}</span>
                        <i class="alignment-bar">
                          <em
                            class="is-mo"
                            :style="{ width: `${Math.min(100, (num(legacy.karma) / 300) * 100)}%` }"
                          ></em>
                        </i>
                      </div>
                      <p class="note alignment-note">
                        {{
                          alignmentEndingId(
                            alignmentAxisValue,
                            num(legacy.merit),
                            num(legacy.karma),
                          )
                            ? '誓·决之门已开：此世结局将由轴向裁定。'
                            : '轴至 ±100 入道；至 ±300 且功德或业障满 300，可得正道誓或魔道决。'
                        }}
                      </p>
                    </div>
                  </SectionCard>
                </section>
              </template>
            </template>
          </main>

          <aside class="right-col">
            <!-- 三卡合一（方案 §2.2）：状态 / 关系 / 异常 收进一张卡，靠分隔线分段，省两套 head 与 padding。 -->
            <section class="panel status-panel">
              <div class="panel-head status-head">
                <!-- P3：当前境界小徽记（32px，境界立绘裁圆）。 -->
                <PlanBArt
                  v-if="portraitArtKey"
                  :art-key="portraitArtKey"
                  :label="realmName"
                  size="sm"
                  class="realm-mark"
                />
                <h2>道况</h2>
                <SeasonWeather :season="currentSeason" />
              </div>
              <div class="panel-body rail-body">
                <div class="rail-block">
                  <div class="meter">
                    <span>气血</span><b>{{ hp[0] }} / {{ hp[1] }}</b
                    ><i
                      ><em
                        :style="{
                          width: `${Math.min(100, (num(legacy.hp) / Math.max(1, num(legacy.hpMax))) * 100)}%`,
                        }"
                    /></i>
                  </div>
                  <div class="meter">
                    <span>法力</span><b>{{ mp[0] }} / {{ mp[1] }}</b
                    ><i
                      ><em
                        class="mana"
                        :style="{
                          width: `${Math.min(100, (num(legacy.mp) / Math.max(1, num(legacy.mpMax))) * 100)}%`,
                        }"
                    /></i>
                  </div>
                  <dl class="status-list">
                    <dt>寿元</dt>
                    <dd>{{ life[0] }} / {{ life[1] }}</dd>
                    <dt>修为</dt>
                    <dd>{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
                    <dt>灵石</dt>
                    <dd>{{ round(legacy.stones) }}</dd>
                    <dt>声望</dt>
                    <dd>{{ round(legacy.fame) }}</dd>
                    <dt>灵气</dt>
                    <dd>
                      {{
                        record(CONTENT.LINGQI)[String(legacy.lingqi)]
                          ? record(record(CONTENT.LINGQI)[String(legacy.lingqi)]).name
                          : legacy.lingqi
                      }}
                    </dd>
                  </dl>
                </div>
                <div class="rail-block">
                  <div class="rail-block-head">
                    <h3>关系</h3>
                    <button
                      v-if="npcs.length > railRelationLimit"
                      class="rail-link"
                      type="button"
                      @click="selectTab('relations')"
                    >
                      查看全部 {{ npcs.length }} 人
                    </button>
                    <button
                      v-else-if="npcs.length"
                      class="rail-link"
                      type="button"
                      @click="selectTab('relations')"
                    >
                      入人事
                    </button>
                  </div>
                  <p v-if="!npcs.length" class="note"><b>故人未至</b><br />多行世事，自会相识。</p>
                  <p
                    v-for="n in npcs.slice(0, railRelationLimit)"
                    :key="n.id"
                    class="relation"
                    :title="`npc.id: ${n.id}`"
                  >
                    <!-- P3：NPC 头像小圆（plan-b npcs 19 张）。 -->
                    <PlanBArt
                      :art-key="npcArtKey(String(n.id))"
                      :label="npcDisplayName(n.name)"
                      size="sm"
                      class="relation-avatar"
                    />
                    {{ npcDisplayName(n.name) }} <span>好感 {{ round(n.fav) }}</span>
                  </p>
                </div>
                <div class="rail-block">
                  <div class="rail-block-head"><h3>异常</h3></div>
                  <p v-if="cultivate?.trib" class="danger">
                    天劫临身：{{ record(cultivate.trib).name }}
                  </p>
                  <p v-if="cultivate?.prep" class="note">破境准备已备</p>
                  <p v-if="caveAlert" class="danger">
                    <BrushStroke tone="cinnabar" class="alert-brush" />
                    {{ caveAlert }}
                  </p>
                  <button
                    v-if="caveAlert"
                    class="btn ghost sm"
                    type="button"
                    @click="selectTab('expansion')"
                  >
                    查看福地
                  </button>
                  <p v-if="!cultivate?.trib && !cultivate?.prep && !caveAlert" class="note">
                    气机平稳，无异状。
                  </p>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>

      <GameModal
        v-if="game.prompt"
        :open="true"
        :title="game.prompt.title"
        size="small"
        :closable="game.prompt.promptId !== 'break-result'"
        @close="game.closePrompt"
      >
        <template v-if="game.prompt.promptId === 'tribulation'"
          ><p>
            雷云压境，此去生死难料。渡劫成功率
            <b>{{ Math.round(num(promptPayload('tribulation').rate) * 100) }}%</b>。
          </p>
          <p class="note">{{ record(promptPayload('tribulation').tribulation).desc }}</p>
          <p class="note">克法：{{ record(promptPayload('tribulation').counter).text }}</p>
          <p v-if="record(promptPayload('tribulation').counter).gap" class="note">
            缺口：{{ record(promptPayload('tribulation').counter).gap }}
          </p>
          <button class="btn" @click="game.dispatch('confirm-tribulation')">
            直面天劫
          </button></template
        >
        <template
          v-else-if="
            game.prompt.promptId === 'fate-choice' || game.prompt.promptId === 'after-break:fate'
          "
        >
          <FateChoicePanel />
        </template>
        <template v-else-if="game.prompt.promptId === 'after-break:forge'">
          <CompanionPanel />
        </template>
        <template v-else-if="game.prompt.promptId === 'heart-demon'"
          ><p>心魔问：这一路，你可曾无悔？</p>
          <div class="prompt-actions">
            <button class="btn ghost" @click="answer('admit')">坦白</button
            ><button class="btn" @click="answer('fight')">斩心魔</button
            ><button class="btn danger" @click="answer('borrow')">借其力</button>
          </div></template
        >
        <template v-else-if="game.prompt.promptId === 'break-result'"
          ><p>{{ game.prompt.title }}</p>
          <p v-if="promptPayload('break-result').poem" class="verse-small">
            {{ promptPayload('break-result').poem }}
          </p>
          <p v-if="promptPayload('break-result').fail" class="err">
            破境未成，气血 −{{ round(promptPayload('break-result').damage) }}
          </p>
          <button class="btn" @click="game.dispatch('continue-after-break')">继续</button></template
        >
        <template v-else-if="game.prompt.promptId.startsWith('after-break:')"
          ><p>{{ game.prompt.title }}</p>
          <p v-if="promptPayload(game.prompt.promptId).daotong" class="note">
            道统：{{ promptPayload(game.prompt.promptId).daotong }}
          </p>
          <button
            class="btn"
            @click="
              game.dispatch('complete-after-break', {
                step: promptPayload(game.prompt.promptId).step,
              })
            "
          >
            了结此事
          </button></template
        >
        <template v-else
          ><p v-if="promptPayload(game.prompt.promptId).reason">
            {{ promptPayload(game.prompt.promptId).reason }}
          </p>
          <p v-if="promptPayload(game.prompt.promptId).unit">
            {{ promptPayload(game.prompt.promptId).unit }}：{{
              round(promptPayload(game.prompt.promptId).current)
            }}
            / {{ round(promptPayload(game.prompt.promptId).target) }}
          </p>
          <p v-if="promptPayload(game.prompt.promptId).stopped" class="note">
            {{ promptPayload(game.prompt.promptId).stopped }}
          </p>
          <button class="btn" @click="game.closePrompt">知道了</button></template
        >
      </GameModal>
    </template>
    <ModalHost />
    <GameMotionLayer :cue="motionCue" @finished="dismissMotion" />
  </div>
</template>

<style scoped>
.alert-brush {
  width: 120px;
  margin-bottom: 2px;
  opacity: 0.55;
}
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
.create-intro {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  text-align: center;
  padding: 34px 18px 22px;
  margin-bottom: 18px;
  border: 1px solid var(--edge-faint);
  border-radius: 8px;
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}
/* 上墨下纸：标题落墨区用纸白，按钮与注脚落纸区用墨色，首屏不再一半灰。 */
.create-intro::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(
      180deg,
      rgba(15, 20, 16, 0.5) 0%,
      rgba(13, 18, 14, 0.6) 46%,
      rgba(10, 14, 11, 0.8) 100%
    ),
    radial-gradient(92% 120% at 50% 0%, transparent 18%, rgba(0, 0, 0, 0.34) 100%);
}
.create-intro > :not(.create-scene) {
  position: relative;
  z-index: 2;
}
.create-scene {
  position: absolute;
  inset: 0;
  opacity: 0.86;
  pointer-events: none;
}
.create-scene :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.create-scene :deep(img) {
  object-position: center 44%;
}
.eyebrow {
  color: var(--jade-deep);
  font-size: 12px;
  letter-spacing: 3px;
}
.create-intro .eyebrow {
  color: #e2c386;
  font-size: 11px;
  letter-spacing: 4px;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.5);
}
.create-intro h1 {
  margin: 10px 0 8px;
  color: #fff3d6;
  font-family: var(--font-title);
  font-size: 40px;
  font-weight: 400;
  line-height: 1.15;
  letter-spacing: 12px;
  text-indent: 12px;
  text-shadow: 0 4px 22px rgba(0, 0, 0, 0.55);
}
.create-intro > p:not(.note) {
  max-width: 720px;
  margin: 0 auto;
  color: #f6ecd2;
  font-size: 14.5px;
  letter-spacing: 1px;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.62);
}
.create-links {
  justify-content: center;
  margin: 22px 0 14px;
}
.create-links .btn.ghost {
  border-color: rgba(246, 236, 210, 0.42);
  background: rgba(17, 22, 18, 0.42);
  color: #f6ecd2;
  box-shadow: none;
}
.create-links .btn.ghost:hover {
  border-color: var(--gold-bright);
  background: rgba(17, 22, 18, 0.66);
  color: #fff3d6;
}
.create-intro .note {
  color: rgba(246, 236, 210, 0.68);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.5);
}
.create-panel {
  flex: none;
  max-width: 860px;
  margin: 0 auto;
}
.create-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 18px;
}
.choice-field {
  position: relative;
  min-width: 0;
  padding-left: 38px;
}
.choice-field > label {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  place-content: center;
  width: 30px;
  min-height: 34px;
  padding: 2px;
  border: 1px solid var(--gold-dim);
  border-radius: var(--radius-soft);
  color: var(--jade-deep);
  background: var(--paper2);
  font-family: var(--font-title);
  font-size: 11px;
  line-height: 1.15;
  letter-spacing: 0;
  text-align: center;
}
.choice-field select {
  width: 100%;
  min-height: 44px;
}
.elements {
  grid-column: 1 / -1;
  min-width: 0;
  margin: 0;
  border: 1px solid var(--edge);
  border-radius: 6px;
  padding: 12px;
}
.elements legend {
  color: var(--muted);
  font-size: 12px;
  padding: 0 6px;
}
.element-limit {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: right;
}
.element-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.element-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 7px 5px;
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: var(--panel-surface);
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    transform 120ms ease;
}
.element-card:hover:not(.is-limit) {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.element-card.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 12%, var(--panel-surface));
  box-shadow: inset 0 -2px 0 var(--jade);
}
.element-card.is-limit {
  opacity: 0.52;
  cursor: not-allowed;
}
.element-check {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.element-card:has(.element-check:focus-visible) {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.element-art {
  display: block;
  width: 100%;
}
.element-art :deep(.scene-image) {
  border-radius: 5px;
}
.element-name {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 17px;
  line-height: 1.1;
}
.element-state {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 1px;
}
.element-card.on .element-state {
  color: var(--jade-deep);
}
.create-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 16px 16px;
  gap: 16px;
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
  /* 中栏改弹性：固定 720px → minmax(600px, 1fr)，右栏 320 → 300（方案 §2.1）。 */
  grid-template-columns: 72px minmax(600px, 1fr) 300px;
  justify-content: center;
  gap: 14px;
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
    width: 72px;
    height: auto;
    min-height: 0;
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
.status-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
/* P3：境界徽记（32px 圆形，取当前境界立绘）。 */
.realm-mark.plan-b-art,
.realm-mark :deep(.plan-b-art) {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px solid var(--edge);
}
.status-head h2 {
  margin-right: auto;
}
.bag-tab {
  padding: 12px;
}
.person-medallion :deep(.plan-b-art),
.person-medallion :deep(.scene-image) {
  width: 100%;
  height: 100%;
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
.action-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
/* 宽屏多放卡，不放宽卡：≥1280px 一排放得下 3 张；卡片不足 3 张时自动撑满，不留空槽（方案 §2.1）。 */
@media (min-width: 1280px) {
  .action-grid {
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  }
}
.action-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  padding: 14px;
  font: inherit;
  color: var(--ink);
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: var(--panel-surface);
  cursor: pointer;
}
.action-card:hover {
  border-color: var(--jade);
  background: var(--row-hover);
}
.action-card b {
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.action-card span {
  color: var(--muted);
  font-size: 12px;
}
/* 修炼主卡：分段选时长 + 一个执行键，破境与闭关作为同卡次级键。 */
.cultivate-card {
  display: grid;
  gap: 10px;
  padding: 12px 14px 11px;
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: linear-gradient(180deg, var(--panel-surface), var(--paper2));
  transition:
    border-color 200ms ease,
    box-shadow 200ms ease;
}
.cultivate-card.is-goal {
  border-color: var(--gold-bright);
  box-shadow: 0 0 0 2px var(--focus-ring);
}
.cultivate-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.cultivate-copy h2 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 17px;
  letter-spacing: 4px;
}
.cultivate-copy p {
  margin: 2px 0 0;
  font-size: 12px;
}
.cultivate-realm {
  color: var(--jade-deep);
  font-size: 12px;
  white-space: nowrap;
}
.cultivate-seg {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.cultivate-seg-item {
  display: grid;
  gap: 1px;
  padding: 6px 4px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--muted);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    color 160ms ease;
}
.cultivate-seg-item b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 1px;
}
.cultivate-seg-item span {
  font-size: 11px;
}
.cultivate-seg-item:hover {
  border-color: var(--gold-dim);
}
.cultivate-seg-item.on {
  border-color: var(--gold);
  background: color-mix(in srgb, var(--gold) 10%, var(--panel-surface));
  color: var(--jade-deep);
}
.cultivate-seg-item.on b {
  color: var(--strong);
}
.cultivate-run {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.cultivate-run > .btn:first-child {
  min-width: 132px;
}
.cultivate-years {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
}
.cultivate-years input {
  width: 58px;
  min-height: 30px;
  padding: 2px 6px;
}
.cultivate-tip {
  margin: 0;
  font-size: 11.5px;
}
.world-title {
  margin-top: 24px;
}
.log-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 12px;
}
.log-filter button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  padding: 2px 7px;
  cursor: pointer;
  border-radius: 4px;
}
.log-filter button.on {
  color: var(--jade-deep);
  background: var(--paper2);
}
/* §2.5：更多下拉。 */
.log-more {
  position: relative;
  display: inline-flex;
}
.log-more > button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  padding: 2px 7px;
  cursor: pointer;
  border-radius: 4px;
}
.log-more.open > button,
.log-more.on > button {
  color: var(--jade-deep);
  background: var(--paper2);
}
.log-more-menu {
  position: absolute;
  z-index: 6;
  top: calc(100% + 4px);
  right: 0;
  display: grid;
  min-width: 72px;
  padding: 4px;
  gap: 2px;
  background: var(--paper);
  border: 1px solid var(--edge);
  border-radius: 6px;
  box-shadow: 0 4px 14px rgb(0 0 0 / 18%);
}
.log-more-menu button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  padding: 4px 8px;
  text-align: left;
  cursor: pointer;
  border-radius: 4px;
}
.log-more-menu button.on,
.log-more-menu button:hover {
  color: var(--jade-deep);
  background: var(--paper2);
}
.chronicle {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 520px;
  overflow: auto;
}
.chronicle li {
  border-bottom: 1px dotted var(--edge);
  padding: 6px 0;
}
.chronicle p {
  margin: 2px 0;
  /* 日志密度：行高 1.75 → 1.55、字号 15 → 14，同屏多 3-4 条（方案 §6）。 */
  font-size: 14px;
  line-height: 1.55;
}
.chronicle .good p {
  color: var(--jade-deep);
}
.chronicle .danger p {
  color: var(--cinnabar);
}
.stat-pair {
  display: flex;
  gap: 24px;
  margin-bottom: 12px;
}
.facts-grid {
  display: grid;
  grid-template-columns: 100px 1fr;
  gap: 10px;
  margin: 0;
}
.facts-grid dt {
  color: var(--muted);
}
.facts-grid dd {
  margin: 0;
}
.status-panel .panel-body {
  padding: 12px;
}
/* 三卡合一后的段：段间用细线分隔，不再各自起一张卡。 */
.rail-body {
  display: grid;
  gap: 10px;
  padding: 10px 12px 12px;
}
.rail-block {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.rail-block + .rail-block {
  padding-top: 9px;
  border-top: 1px solid var(--edge-faint);
}
.rail-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.rail-block-head h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--muted);
}
.rail-link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 11.5px;
  letter-spacing: 1px;
  color: var(--jade-deep);
  cursor: pointer;
}
.rail-link:hover {
  color: var(--strong);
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
.rail-block .meter:last-of-type,
.rail-block .status-list {
  margin-bottom: 0;
}
.rail-block .meter {
  margin-bottom: 8px;
}
.meter {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 12px;
}
.meter i {
  grid-column: 1 / -1;
  height: 5px;
  background: var(--paper2);
  border-radius: 4px;
  overflow: hidden;
}
.meter em {
  display: block;
  height: 100%;
  background: var(--cinnabar);
}
.meter em.mana {
  background: var(--jade);
}
.status-list {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
  margin: 0;
  font-size: 13px;
}
.status-list dt {
  color: var(--muted);
}
.status-list dd {
  margin: 0;
}
.relation {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0;
  font-size: 13px;
}
/* P3：NPC 头像小圆（24px，缺图回退首字）。 */
.relation-avatar {
  flex: none;
}
.relation-avatar :deep(.plan-b-art),
.relation-avatar.plan-b-art {
  width: 24px;
  height: 24px;
}
.relation span {
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
}
.ending-card,
.dying-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  text-align: center;
}
.scene-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.44;
  pointer-events: none;
}
.scene-backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--panel-surface) 58%, transparent),
    color-mix(in srgb, var(--panel-surface) 84%, transparent)
  );
}
.scene-backdrop :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.scene-backdrop :deep(img) {
  object-position: center;
}
.scene-content {
  position: relative;
  z-index: 2;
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
/* §5：正魔轴双进度。 */
.alignment-track {
  display: grid;
  gap: 8px;
}
.alignment-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
.alignment-side {
  font-size: 12px;
  letter-spacing: 1px;
}
.alignment-side.is-zheng {
  color: var(--jade, #3f7d5c);
}
.alignment-side.is-mo {
  color: var(--cinnabar);
}
.alignment-bar {
  position: relative;
  display: block;
  height: 8px;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: 4px;
  background: var(--paper2);
}
.alignment-bar em {
  position: absolute;
  inset: 0 auto 0 0;
  display: block;
  transition: width 400ms ease;
}
.alignment-bar em.is-zheng {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--jade, #3f7d5c) 55%, transparent),
    var(--jade, #3f7d5c)
  );
}
.alignment-bar em.is-mo {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--cinnabar) 55%, transparent),
    var(--cinnabar)
  );
}
.alignment-note {
  margin: 2px 0 0;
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
.dying-card {
  max-width: 620px;
  margin: 60px auto;
  padding: 48px 30px;
}
.dying-card h2 {
  font-size: 30px;
  letter-spacing: 8px;
  margin: 8px 0 18px;
}
.dying-card .prompt-actions {
  justify-content: center;
  margin-top: 22px;
}
.prompt-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 18px;
}
.verse-small {
  color: var(--jade-deep);
  line-height: 2;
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
  .cultivate-run > .btn:first-child {
    flex: 1 1 100%;
  }
  .cultivate-years {
    margin-left: 0;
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
