/**
 * 主循环界面的状态与动作（Arch-1 · A3-1：从 PlayView.vue 抽出的模型层）。
 *
 * 抽出的理由与斗法界面一致：PlayView 同时承担「读档派生 / 页签路由 / 结局上报 / 顶栏与侧栏装配」，
 * 模板里还有一条 20 多个分支的 `v-else-if` 页签链。拆成
 *   usePlayModel（本文件，纯状态与命令） → TabHost（页签路由） → PlayView（外壳装配）
 * 之后，加一个页签只改 play-tabs.ts + TabHost 一处，不再动 800 行的视图文件。
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import type { CultivateState, LogCategory } from '@wendao/core';
import {
  alignmentEndingId,
  alignmentLabel,
  claimableQuests,
  cultivateProgressOf,
  cultivateTimingOf,
  deriveGoal,
  npcLifeViewOf,
  seasonOf,
  toLegacyView,
} from '@wendao/core';
import { api, ApiError } from '../../api';
import { saveInheritanceMark } from '../../inheritance';
import { stageNextLife } from '../../life-lineage';
import { endingName } from '../../endings';
import { npcDisplayName } from '../../content-name';
import { btnLabel, chronTag, microNotice, parseTarget } from '../../copy';
import { providePlayNav } from '../../play-nav';
import {
  PLAY_TABS as mainTabItems,
  isMainTab,
  mainTabOf,
  type MainTab,
  type PlayTab,
} from '../../play-tabs';
import { npcArtKey, realmArtKey } from '../../plan-b-art';
import { usePromptVisual } from '../../prompt-visual';
import { endingSceneKey, type SceneAssetKey } from '../../scene-assets';
import { resolveUiBanner, type UiBannerKey } from '../../ui-art';
import { endingText as endingTextOf } from '../../ending-texts';
import { useGame, type GameCommand } from '../../stores/game';
import { useModals } from '../../stores/modals';
import { storyUi } from '../../stores/story';
import { useSession } from '../../stores/session';

export interface Row {
  id: string;
  name: string;
  [key: string]: unknown;
}
export interface Realm {
  name: string;
  stages: string[];
  need: number;
  stageLabel: string;
}
export interface ContentRow {
  id: string;
  name?: unknown;
  [key: string]: unknown;
}
export type ChronicleRowView = {
  log: Record<string, unknown>;
  tag: { tone: string; label: string } | null;
};

const rows = <T>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);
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

export function usePlayModel() {
  const game = useGame();
  const modals = useModals();
  const session = useSession();

  const mainTab = ref<MainTab>('trial');
  const tab = ref<PlayTab>('actions');
  const railOpen = ref(false);
  /** 道况抽屉只在 721–1360 存在：跨出断点时关闭，避免残留遮罩或展开态。 */
  const railDrawerQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 721px) and (max-width: 1360px)')
      : null;
  const closeRailOutsideDrawer = (event: MediaQueryListEvent): void => {
    if (!event.matches) railOpen.value = false;
  };
  railDrawerQuery?.addEventListener('change', closeRailOutsideDrawer);
  /** 面板内页签归位后的分组：一处只留一页的就不再带 chips（方案 §2.4）。 */
  const currentSubTabs = computed(() => mainTabItems[mainTab.value]);

  function toggleRail(): void {
    railOpen.value = !railOpen.value;
  }

  function closeRail(): void {
    railOpen.value = false;
  }

  function selectMainTab(value: string): void {
    if (!isMainTab(value)) return;
    mainTab.value = value;
    tab.value = mainTabItems[value][0].id;
    railOpen.value = false;
  }

  function selectTab(value: PlayTab): void {
    const group = mainTabOf(value);
    if (group) mainTab.value = group;
    tab.value = value;
    railOpen.value = false;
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

  // 创角表单已随 CreatePhase.vue 迁出（方向七）；下面几张表主界面还要用来做名称解析，
  // 不是创角专用的选项列表，故留在壳里。
  const roots = computed(() =>
    Object.entries(record(CONTENT.ROOTS)).map(([id, value]): ContentRow => ({
      id,
      ...record(value),
    })),
  );
  const extraRows = computed(() => rows<ContentRow>('CREATION_EXTRA'));
  const bodies = computed(() => [
    ...rows<ContentRow>('BODIES'),
    ...extraRows.value.filter((row) => row.kind === 'body'),
  ]);
  const gongfas = computed(() => [
    ...rows<ContentRow>('GONGFA').filter((g) => g.role === 'dao'),
    ...extraRows.value.filter((row) => row.kind === 'gongfa'),
  ]);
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
      ? deriveGoal(game.state, CONTENT, { resultDismissedSeq: storyUi.resultDismissedSeq.value })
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
    const [mainId, tabId] = ref.includes('·') ? ref.split('·', 2) : ['trial', ref];
    const items = isMainTab(mainId ?? '') ? mainTabItems[mainId as MainTab] : currentSubTabs.value;
    return items.find((item) => item.id === tabId)?.label ?? '';
  });
  const currentSeason = computed(() => (game.state ? seasonOf(game.state.meta) : ''));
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
      Array.isArray(record(game.state?.domains.meta).log)
        ? record(game.state?.domains.meta).log
        : []
    ) as Record<string, unknown>[];
    return logFilter.value === 'all'
      ? all
      : all.filter((item) => matchesFilter(item.cat as LogCategory));
  });
  /** 纪事语义标签：类别与结果都确凿才给标签，拿不准就不给（宁缺勿错标）。 */
  const chronicleRows = computed(() =>
    logs.value.map((log) => ({ log, tag: chronTag(log.cat, log.cls, log.txt) })),
  );
  const chronicleView = computed<ChronicleRowView[]>(
    () => chronicleRows.value as unknown as ChronicleRowView[],
  );
  /** 纪事筛选：切类目同时收合「更多」菜单。 */
  function selectLogFilter(id: string): void {
    logFilter.value = id as typeof logFilter.value;
    moreOpen.value = false;
  }
  const npcs = computed(() =>
    Object.entries(record(legacy.value.npcs))
      .filter(([, v]) => record(v).met)
      .map(([id, v]): ContentRow => ({ id, ...record(v) })),
  );
  /** 右栏关系段只留摘要，余量走「查看全部」跳人事（方案 §2.2 / B4）。 */
  const railRelationLimit = 4;
  const railNpcs = computed(() => {
    const turn = Math.max(0, Number(legacy.value.turn) || 0);
    return npcs.value.slice(0, railRelationLimit).map((n) => ({
      id: String(n.id),
      name: npcDisplayName(n.name),
      fav: round(n.fav),
      life: npcLifeViewOf(CONTENT, String(n.id), turn, n).label,
      artKey: npcArtKey(String(n.id)),
    }));
  });
  const railLingqiName = computed(() => {
    // LINGQI 是**数组**（按 lingqi 索引取值），record() 对数组会返回 {}——须按数组读。
    const list = Array.isArray(CONTENT.LINGQI) ? (CONTENT.LINGQI as Record<string, unknown>[]) : [];
    const row = list[Number(legacy.value.lingqi ?? 1)];
    return row ? String(row.name ?? legacy.value.lingqi) : String(legacy.value.lingqi ?? '');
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
  const hasLedgerEntries = computed(() => income.value.length > 0 || expense.value.length > 0);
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
  /** 目标可跟进的唯一判据：core 给的 cta 真能落到某处（dispatch 兜底不显示按钮）。 */
  const canFollowGoal = computed(
    () => game.phase === 'play' && currentGoal.value.cta.kind !== 'dispatch',
  );
  /** 可领委托数（F19）：显示在目标条 chip 上，点开在据点页领取。 */
  const claimableCount = computed(() =>
    game.state ? claimableQuests(game.state, CONTENT).length : 0,
  );
  const railAlert = computed(() =>
    Boolean(railTribName.value || caveAlert.value || claimableCount.value > 0),
  );
  const cultivationPath = computed(() => String(cultivate.value?.cultivation ?? 'xian'));
  function followGoal(): void {
    if (!game.state) return;
    const { kind, ref } = currentGoal.value.cta;
    if (kind === 'modal' && ref === 'break') focusCultivate();
    else if (kind === 'tab') {
      const [mainId, target] = ref.includes('·') ? ref.split('·', 2) : ['trial', ref];
      if (!isMainTab(mainId ?? '') || !target) return;
      const main = mainId as MainTab;
      if (!mainTabItems[main].some((item) => item.id === target)) return;
      mainTab.value = main;
      tab.value = target as PlayTab;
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
  const alignmentRatioZheng = computed(() =>
    Math.min(1, Math.max(0, num(legacy.value.merit) / 300)),
  );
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
  /** B8：破境可执行态与缺口以 core 的破境资格为准（神道/双修/道书等 gate 都算数）。 */
  const cultivationProgress = computed(() =>
    game.state ? cultivateProgressOf(game.state, CONTENT) : null,
  );
  const xiuweiNow = computed(() => num(cultivate.value?.xiuwei));
  const breakNeed = computed(() => num(realm.value?.need));
  const breakReady = computed(() => cultivationProgress.value?.breakReady === true);
  const breakGap = computed(() =>
    cultivationProgress.value?.resourceFull
      ? cultivationProgress.value.breakStatus.text || '资格未齐'
      : breakNeed.value > 0
        ? Math.max(0, Math.ceil(breakNeed.value - xiuweiNow.value)).toLocaleString('zh-CN')
        : '',
  );
  const cultivationStatus = computed(() => cultivationProgress.value?.statusText ?? '');
  const cultivationTiming = computed(() =>
    game.state ? cultivateTimingOf(game.state, CONTENT) : null,
  );
  const xiuweiRatio = computed(() =>
    breakNeed.value > 0 ? Math.min(1, Math.max(0, xiuweiNow.value / breakNeed.value)) : 1,
  );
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
  const { promptVariant, promptArtKey } = usePromptVisual(cultivate);
  /** 结局卡“刻下道痕”：只把结局、姓名与时间写入本机，不复制旧档。 */
  function markInheritance(): void {
    saveInheritanceMark({
      ending: String(ending.value ?? ''),
      name: String(legacy.value.name ?? '无名'),
      at: Date.now(),
    });
  }
  function restart(): void {
    if (!window.confirm('重开此世？\n此世修行将从头开始，前缘会留在主页。确定重开吗？')) return;
    // 结局卡「再入轮回」= 真正进入下一世：先让本机记住「上一世 +1」，重置后再交给 createGame。
    stageNextLife(game.state, 'next');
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
  const MAIN_TAB_BANNERS: Record<MainTab, UiBannerKey> = {
    base: 'ui_banner_xingshi',
    trial: 'ui_banner_xingshi',
    aperture: 'ui_banner_daozang',
    craft: 'ui_banner_fangshi',
    bag: 'ui_banner_xingnang',
    person: 'ui_banner_renwu',
  };
  watch(
    () => [game.hasGame, game.phase, mainTab.value] as const,
    ([hasGame, phase, group]) => {
      const root = document.documentElement;
      if (!hasGame || phase === 'create') {
        root.style.removeProperty('--play-bg-image');
        return;
      }
      const url = resolveUiBanner(MAIN_TAB_BANNERS[group]);
      if (url) root.style.setProperty('--play-bg-image', `url('${url}')`);
      else root.style.removeProperty('--play-bg-image');
    },
    { immediate: true },
  );
  watch(
    () => game.phase,
    (phase) => {
      if (phase === 'combat') railOpen.value = false;
    },
  );
  onBeforeUnmount(() => {
    railDrawerQuery?.removeEventListener('change', closeRailOutsideDrawer);
    window.clearTimeout(highlightTimer);
    document.documentElement.style.removeProperty('--play-bg-image');
  });

  return {
    game,
    modals,
    session,
    mainTab,
    tab,
    railOpen,
    toggleRail,
    closeRail,
    railAlert,
    cultivationPath,
    currentSubTabs,
    selectMainTab,
    selectTab,
    logFilter,
    moreOpen,
    selectLogFilter,
    categories,
    moreCategories,
    chronicleView,
    logs,
    submitted,
    submitting,
    submitMessage,
    submitFailed,
    submitEnding,
    restart,
    onCreated,
    markInheritance,
    promptVariant,
    promptArtKey,
    roots,
    bodies,
    gongfas,
    realms,
    cultivate,
    legacy,
    portraitArtKey,
    bannerFangshi,
    bannerRenshi,
    currentGoal,
    goalCta,
    goalHint,
    currentSeason,
    statusCalendar,
    caveAlert,
    railNpcs,
    railRelationLimit,
    railLingqiName,
    railTribName,
    ledgerRows,
    ledgerIncomeTotal,
    ledgerExpenseTotal,
    hasLedgerEntries,
    realmName,
    rootName,
    bodyName,
    gongfaNames,
    personElementText,
    canFollowGoal,
    claimableCount,
    followGoal,
    ending,
    endingScene,
    endingText,
    alignmentAxisValue,
    alignmentLabel,
    alignmentEndingId,
    cultivationLabel,
    alignmentRatioZheng,
    alignmentRatioMo,
    hp,
    mp,
    life,
    xiuwei,
    xiuweiNow,
    breakNeed,
    breakReady,
    breakGap,
    cultivationStatus,
    cultivationTiming,
    xiuweiRatio,
    bagCount,
    cultivateHighlight,
    openBreak,
    focusCultivate,
    btnLabel,
    microNotice,
    num,
    round,
  };
}

export type PlayModel = ReturnType<typeof usePlayModel>;
