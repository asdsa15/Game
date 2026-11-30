<script setup lang="ts">
import { computed, defineAsyncComponent, h, onMounted, ref, watch, type Component } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../api';
import { runtimeContent as CONTENT } from '@wendao/content';
import type { CultivateState, LogCategory } from '@wendao/core';
import { deriveGoal, seasonOf, toLegacyView } from '@wendao/core';
import { endingName } from '../endings';
import SaveCodePanel from '../components/SaveCodePanel.vue';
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
import { realmArtKey } from '../plan-b-art';
import { wuxingSceneKey } from '../scene-assets';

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
  | 'advanced'
  | 'chronicle'
  | 'ledger'
  | 'foundation';
const tab = ref<PlayTab>('actions');
const navGroups: { name: string; items: { id: PlayTab; label: string }[] }[] = [
  {
    name: '修行',
    items: [
      { id: 'actions', label: '行事' },
      { id: 'foundation', label: '道基' },
      { id: 'advanced', label: '仙途' },
      { id: 'expansion', label: '道藏' },
    ],
  },
  {
    name: '百艺',
    items: [
      { id: 'craft', label: '百工' },
      { id: 'build', label: '构筑' },
      { id: 'timed', label: '时限' },
    ],
  },
  {
    name: '红尘',
    items: [
      { id: 'relations', label: '人事' },
      { id: 'companions', label: '伴生' },
      { id: 'ruin', label: '遗迹' },
      { id: 'dungeon', label: '秘境' },
      { id: 'auction', label: '拍卖' },
    ],
  },
  {
    name: '录册',
    items: [
      { id: 'chronicle', label: '纪事' },
      { id: 'ledger', label: '账目' },
    ],
  },
];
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
const saveLabel = computed(() => {
  if (game.saving === 'saved') return '已自动保存到本机';
  if (game.saving === 'error') return '本机存档失败';
  return '尚未保存到本机';
});
const cloudLabel = computed(() => {
  if (game.cloudStatus === 'syncing') return '同步中';
  if (game.cloudStatus === 'success') return '已同步';
  if (game.cloudStatus === 'conflict') return '云端冲突';
  if (game.cloudStatus === 'error') return '同步失败';
  return '云同步';
});
const cloudTime = computed(() =>
  game.lastSyncedAt
    ? new Date(game.lastSyncedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '',
);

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
const currentSeason = computed(() => (game.state ? seasonOf(game.state.meta) : ''));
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
  return logFilter.value === 'all' ? all : all.filter((item) => item.cat === logFilter.value);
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
  return `天玄历 ${m.year} 年 · ${months[m.month - 1] ?? m.month} ${['上旬', '中旬', '下旬'][m.xun] ?? ''}`;
});
function followGoal(): void {
  if (!game.state) return;
  const { kind, ref } = currentGoal.value.cta;
  if (kind === 'modal' && ref === 'break') modals.open('break');
  else if (kind === 'tab' && ref.startsWith('trial·')) {
    const target = ref.slice('trial·'.length);
    if (['actions', 'timed', 'dungeon'].includes(target)) tab.value = target as PlayTab;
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
const hp = computed(() => [round(legacy.value.hp), round(legacy.value.hpMax)]);
const mp = computed(() => [round(legacy.value.mp), round(legacy.value.mpMax)]);
const life = computed(() => [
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
const categories: { id: LogCategory | 'all'; name: string }[] = [
  { id: 'all', name: '全部' },
  { id: 'cult', name: '修炼' },
  { id: 'story', name: '奇遇' },
  { id: 'combat', name: '斗法' },
  { id: 'trade', name: '财货' },
  { id: 'npc', name: '人情' },
  { id: 'craft', name: '技艺' },
  { id: 'enc', name: '见闻' },
  { id: 'misc', name: '杂记' },
];
const actions = [
  { label: '打坐', hint: '坐完本月余旬', command: 'cultivate', args: undefined, disabled: false },
  {
    label: '坐到此境满',
    hint: '连续修炼，遇事即止',
    command: 'cultivate-to',
    args: undefined,
    disabled: false,
  },
  {
    label: '过一旬',
    hint: '静候时节流转',
    command: 'advance-xun',
    args: { n: 1 },
    disabled: false,
  },
  {
    label: '破境',
    hint: '修为已满时尝试',
    command: 'break-xian',
    args: undefined,
    disabled: false,
  },
] as const;

function submitCreate(): void {
  submitMessage.value = '';
  const ok = game.create({
    ...form.value,
    age: Number(form.value.age),
    rootEls: [...form.value.rootEls],
  });
  if (!ok) submitMessage.value = game.error;
}
function act(
  command: 'cultivate' | 'cultivate-to' | 'advance-xun' | 'break-xian',
  args?: unknown,
): void {
  game.dispatch(command, args);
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
  if (!window.confirm('重开将删除当前本地存档，此操作无法撤销。是否继续？')) return;
  game.reset();
}
async function syncCloud(): Promise<void> {
  if (game.cloudStatus === 'conflict') {
    if (window.confirm('用当前本地进度覆盖云端槽 0？')) await game.overwriteCloud();
    return;
  }
  await game.syncNow();
}
async function continueCloud(): Promise<void> {
  if (window.confirm('读取云端槽 0 会替换当前本地进度，是否继续？')) await game.loadCloud();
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
  <div class="play" :class="{ 'is-create': !game.hasGame }">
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
          <span class="hint">创角后依次执行 create → start</span>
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
            <label for="root">灵根</label>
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
          <SceneImage asset-key="front_scene_huanxin_jing" alt="幻心境" eager />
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
      <div v-else class="game-grid">
        <aside class="left-col">
          <section class="identity">
            <div class="identity-top">
              <div class="identity-portrait" aria-hidden="true">
                <PlanBArt
                  v-if="portraitArtKey"
                  :art-key="portraitArtKey"
                  :label="`${legacy.name || '无名'} · ${realmName}`"
                  shape="portrait"
                  eager
                />
                <SceneImage v-else asset-key="front_character_protagonist" alt="坚韧散修" eager />
              </div>
              <div class="identity-copy">
                <span class="eyebrow">道籍</span>
                <h1>{{ legacy.name || '无名' }}</h1>
                <p>{{ realmName }}</p>
              </div>
            </div>
            <dl class="identity-vitals">
              <div>
                <dt>寿元</dt>
                <dd>{{ life[0] }} / {{ life[1] }}</dd>
              </div>
              <div>
                <dt>灵力</dt>
                <dd>{{ mp[0] }} / {{ mp[1] }}</dd>
              </div>
            </dl>
            <p class="note">{{ calendar }} · <SeasonWeather :season="currentSeason" /></p>
            <span class="seed">种 {{ game.state?.meta.seed.slice(0, 8) }}</span>
          </section>
          <nav class="game-nav" aria-label="游戏页面">
            <details v-for="group in navGroups" :key="group.name" class="nav-group" open>
              <summary>
                <span>{{ group.name }}</span>
                <i class="nav-group-toggle" aria-hidden="true"></i>
              </summary>
              <div class="nav-group-items">
                <button
                  v-for="item in group.items"
                  :key="item.id"
                  :class="{ on: tab === item.id }"
                  @click="tab = item.id"
                >
                  {{ item.label }}
                </button>
              </div>
            </details>
          </nav>
          <div class="local-tools">
            <button
              class="btn ghost sm"
              :class="{ danger: game.saving === 'error' }"
              @click="game.saveLocal"
            >
              {{ game.saving === 'error' ? '重试存档' : '存档' }}
            </button>
            <button class="btn danger sm" @click="restart">重开</button>
            <template v-if="session.user">
              <button
                class="btn ghost sm"
                :disabled="game.cloudStatus === 'syncing'"
                @click="syncCloud"
              >
                {{ cloudLabel }}
              </button>
              <button
                v-if="game.cloudStatus === 'conflict'"
                class="btn ghost sm"
                @click="continueCloud"
              >
                读取云端
              </button>
              <RouterLink class="btn ghost sm" to="/home">云存档</RouterLink>
            </template>
            <RouterLink v-else class="btn ghost sm" to="/login">登录</RouterLink>
          </div>
          <SaveCodePanel />
          <p class="note save-state" :class="{ err: game.saving === 'error' }">{{ saveLabel }}</p>
          <p
            v-if="session.user"
            class="note save-state"
            :class="{ err: game.cloudStatus === 'error' || game.cloudStatus === 'conflict' }"
          >
            {{ game.cloudError || (cloudTime ? `云端槽 0 · ${cloudTime}` : '云端槽 0 待同步') }}
          </p>
        </aside>

        <main class="center-col panel">
          <div v-if="game.phase === 'over'" class="ending-card">
            <div class="scene-backdrop" aria-hidden="true">
              <SceneImage asset-key="front_moment_ascend" alt="天门飞升" eager />
            </div>
            <div class="scene-content">
              <span class="eyebrow">此世落幕</span>
              <h2>{{ ending }}</h2>
              <p>{{ legacy.deathReason || '一生修行，至此落笔。' }}</p>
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
            <button v-if="game.phase === 'play'" class="goal-bar" type="button" @click="followGoal">
              <BrushStroke tone="jade" class="goal-brush" />
              <span class="eyebrow">当前目标</span>
              <b>{{ currentGoal.text }}</b>
              <span class="goal-cta">前往 <i aria-hidden="true">→</i></span>
            </button>
            <div v-if="game.phase === 'combat'" class="combat-embed">
              <CombatView />
            </div>
            <template v-else>
              <section v-if="tab === 'actions'" class="tab-page">
                <div class="section-title">
                  <h2>行事</h2>
                  <span class="hint">每一举动皆入命轨</span>
                </div>
                <p v-if="game.error" class="err">{{ game.error }}</p>
                <p v-else-if="game.notice" class="ok">{{ game.notice }}</p>
                <div class="action-grid">
                  <button
                    v-for="a in actions"
                    :key="a.label"
                    class="action-card"
                    @click="act(a.command, a.args)"
                  >
                    <b>{{ a.label }}</b><span>{{ a.hint }}</span>
                  </button>
                </div>
                <div class="seal-action">
                  <div>
                    <b>闭关修炼</b>
                    <p class="note">以年为单位，境满或寿元将尽时自动出关。</p>
                  </div>
                  <label>年 <input v-model.number="years" type="number" min="1" max="100" /></label
                  ><button
                    class="btn ghost"
                    @click="game.dispatch('meditate', { years: Number(years) })"
                  >
                    闭关
                  </button>
                </div>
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
                  <span class="hint">world-action</span>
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
                <div class="section-title world-title">
                  <h2>详览</h2>
                  <span class="hint">弹窗与快捷操作</span>
                </div>
                <div class="action-grid">
                  <button class="action-card" @click="modals.open('bag')">
                    <b>行囊装备</b><span>清点物品 · 装卸术法神通</span>
                  </button>
                  <button class="action-card" @click="modals.open('arts')">
                    <b>术法神通</b><span>查看所学与装配</span>
                  </button>
                  <button class="action-card" @click="modals.open('break')">
                    <b>破境准备</b><span>择地 · 备丹 · 护法 · 淬体</span>
                  </button>
                  <button class="action-card" @click="modals.open('social')">
                    <b>人情关系</b><span>故人 · 牵绊 · 未了之事</span>
                  </button>
                  <button class="action-card" @click="modals.open('encounter')">
                    <b>奇遇事件</b><span>眼前机缘 · 旧日因果</span>
                  </button>
                </div>
              </section>

              <section v-else-if="tab === 'craft'" class="tab-page">
                <div class="tab-scene" aria-hidden="true">
                  <SceneImage asset-key="front_scene_fangshi" alt="修真坊市" />
                  <span>坊市</span>
                </div>
                <GamePanels />
              </section>

              <section v-else-if="tab === 'build'" class="tab-page">
                <div class="tab-scene" aria-hidden="true">
                  <SceneImage asset-key="front_scene_dongfu" alt="灵机洞府" />
                  <span>洞府</span>
                </div>
                <BuildPanel />
              </section>

              <section v-else-if="tab === 'timed'" class="tab-page">
                <TimedPanel />
              </section>

              <section v-else-if="tab === 'relations'" class="tab-page">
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
                <PlanBPanel />
              </section>

              <section v-else-if="tab === 'advanced'" class="tab-page">
                <div class="tab-scene" aria-hidden="true">
                  <SceneImage asset-key="front_scene_leijie_jing" alt="雷劫境" />
                  <span>雷劫</span>
                </div>
                <AdvancedPanels />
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
                    @click="logFilter = c.id"
                  >
                    {{ c.name }}
                  </button>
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
                <p v-else class="empty">此页尚无纪事。去打坐，或去尘世走一遭。</p>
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
                        ...expense.map((r) => ({ ...r, kind: '支出' }) as Record<string, unknown>),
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
                  尚无收支。囊中初始灵石 {{ round(legacy.stones) }}。
                </p>
                <div class="section-title world-title"><h2>行囊</h2></div>
                <div class="bag">
                  <span v-for="(count, id) in record(legacy.bag)" :key="id"
                    >{{ id }} ×{{ count }}</span
                  >
                </div>
              </section>

              <section v-else class="tab-page">
                <div class="section-title">
                  <h2>道基</h2>
                  <span class="hint">{{
                    cultivate?.cultivation === 'shen' ? '神道' : '仙道'
                  }}</span>
                </div>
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
              </section>
            </template>
          </template>
        </main>

        <aside class="right-col">
          <section class="panel status-panel">
            <div class="panel-head"><h2>状态</h2></div>
            <div class="panel-body">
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
          </section>
          <section class="panel status-panel">
            <div class="panel-head"><h2>关系</h2></div>
            <div class="panel-body">
              <p v-if="!npcs.length" class="note">尚无相识之人。</p>
              <p v-for="n in npcs" :key="n.id" class="relation">
                {{ n.name || n.id }} <span>好感 {{ round(n.fav) }}</span>
              </p>
            </div>
          </section>
          <section class="panel status-panel">
            <div class="panel-head"><h2>异常</h2></div>
            <div class="panel-body">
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
                @click="tab = 'expansion'"
              >
                查看福地
              </button>
              <p v-if="!cultivate?.trib && !cultivate?.prep && !caveAlert" class="note">
                气机平稳，无异状。
              </p>
            </div>
          </section>
        </aside>
      </div>

      <GameModal
        v-if="game.prompt"
        :open="true"
        :title="game.prompt.title"
        size="small"
        :closable="game.prompt.promptId !== 'break-result'"
        @close="game.closePrompt"
      >
        <p class="note">{{ game.prompt.promptId }}</p>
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
.goal-bar {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid var(--gold-dim);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.goal-bar b {
  font-family: var(--font-title);
  font-size: 16px;
}
.goal-brush {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 150px;
  opacity: 0.18;
}
.alert-brush {
  width: 120px;
  margin-bottom: 2px;
  opacity: 0.55;
}
.identity :deep(.season-weather__weather) {
  display: none;
}
.goal-cta {
  margin-left: auto;
  color: var(--gold-dim);
  font-size: 12px;
}
.play {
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
  padding: 30px 18px 26px;
  margin-bottom: 18px;
  border: 1px solid var(--edge-faint);
  border-radius: 8px;
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}
.create-intro::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    100deg,
    color-mix(in srgb, var(--panel-surface) 90%, transparent),
    color-mix(in srgb, var(--panel-surface) 58%, transparent)
  );
}
.create-intro > :not(.create-scene) {
  position: relative;
  z-index: 2;
}
.create-scene {
  position: absolute;
  inset: 0;
  opacity: 0.68;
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
.create-intro h1 {
  margin: 8px 0;
  font-size: 34px;
  letter-spacing: 10px;
}
.create-intro p {
  max-width: 860px;
  margin: 6px auto;
}
.create-links {
  justify-content: center;
  margin: 16px 0;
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
.game-grid {
  display: grid;
  grid-template-columns: 190px minmax(380px, 1fr) 240px;
  gap: 16px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.left-col,
.right-col {
  min-width: 0;
}
.identity {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--edge);
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--jade) 8%, var(--paper2)),
    var(--paper2)
  );
  border-radius: 8px;
}
.identity-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.identity-portrait {
  flex: 0 0 68px;
  width: 68px;
  min-width: 0;
  aspect-ratio: 2 / 3;
}
.identity-portrait :deep(.plan-b-art),
.identity-portrait :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border-color: var(--gold-dim);
  border-radius: 6px;
  box-shadow: var(--shadow);
}
.identity-portrait :deep(img) {
  object-position: center 28%;
}
.identity-copy {
  min-width: 0;
}
.identity h1 {
  margin: 5px 0 0;
  font-size: 22px;
  line-height: 1.25;
  letter-spacing: 3px;
  overflow-wrap: anywhere;
}
.identity p {
  margin: 3px 0 0;
  line-height: 1.5;
}
.identity-copy p {
  color: var(--jade-deep);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.identity-vitals {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 11px 0 0;
  padding-top: 9px;
  border-top: 1px solid var(--edge);
}
.identity-vitals > div {
  min-width: 0;
}
.identity-vitals dt {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 2px;
}
.identity-vitals dd {
  margin: 3px 0 0;
  color: var(--strong);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.seed {
  display: block;
  margin-top: 9px;
  font-size: 11px;
  color: var(--muted);
}
.game-nav {
  display: grid;
  gap: 7px;
  margin-top: 14px;
}
.nav-group {
  min-width: 0;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
}
.nav-group summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 36px;
  padding: 7px 10px;
  color: var(--jade-deep);
  font-family: var(--font-title);
  font-size: 13px;
  letter-spacing: 3px;
  list-style: none;
  cursor: pointer;
}
.nav-group summary::-webkit-details-marker {
  display: none;
}
.nav-group-toggle {
  width: 6px;
  height: 6px;
  margin-right: 2px;
  border-right: 1px solid currentColor;
  border-bottom: 1px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 160ms ease;
}
.nav-group[open] .nav-group-toggle {
  transform: rotate(45deg);
}
.nav-group-items {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  padding: 0 6px 7px;
}
.game-nav button {
  min-width: 0;
  text-align: center;
  font: inherit;
  font-size: 13px;
  letter-spacing: 1px;
  padding: 8px 2px;
  border: 1px solid var(--edge);
  background: var(--panel-surface);
  color: var(--muted);
  border-radius: 5px;
  cursor: pointer;
  transition:
    color 160ms ease,
    border-color 160ms ease,
    background-color 160ms ease;
}
.game-nav button:hover {
  color: var(--strong);
  border-color: var(--gold);
}
.game-nav button.on {
  color: var(--button-ink);
  background: var(--gold-bright);
  border-color: var(--gold);
  box-shadow: inset 0 -2px 0 var(--gold);
}
.local-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}
.save-state {
  font-size: 11px;
}
.center-col {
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
  gap: 10px;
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
  background: #fffdf8;
  cursor: pointer;
}
.action-card:hover {
  border-color: var(--jade);
  background: #f7fbf8;
}
.action-card b {
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.action-card span {
  color: var(--muted);
  font-size: 12px;
}
.seal-action {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 12px;
  background: var(--paper2);
  border-radius: 7px;
}
.seal-action p {
  margin: 0;
}
.seal-action label {
  margin-left: auto;
}
.seal-action input {
  width: 64px;
  margin-left: 4px;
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
.chronicle {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 520px;
  overflow: auto;
}
.chronicle li {
  border-bottom: 1px dotted var(--edge);
  padding: 8px 0;
}
.chronicle p {
  margin: 2px 0;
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
.bag {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.bag span {
  padding: 3px 8px;
  background: var(--paper2);
  border-radius: 4px;
  font-size: 12px;
}
.status-panel + .status-panel {
  margin-top: 12px;
}
.status-panel .panel-body {
  padding: 12px;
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
  margin: 4px 0;
  font-size: 13px;
}
.relation span {
  float: right;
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
/* 桌面端：三列撑满视口，左右侧列各自内部滚动（body 不滚动） */
@media (min-width: 1081px) {
  .left-col,
  .right-col {
    align-self: stretch;
    overflow-y: auto;
    min-height: 0;
    max-height: 100%;
  }
}

@media (max-width: 1080px) {
  .play {
    height: auto;
    min-height: 100%;
  }
  .game-grid {
    flex: none;
    grid-template-columns: 160px minmax(0, 1fr);
  }
  .identity {
    padding: 10px;
  }
  .identity-portrait {
    flex-basis: 58px;
    width: 58px;
  }
  .identity h1 {
    font-size: 20px;
    letter-spacing: 2px;
  }
  .nav-group summary {
    padding-inline: 8px;
    letter-spacing: 2px;
  }
  .nav-group-items {
    gap: 4px;
    padding-inline: 5px;
  }
  .game-nav button {
    font-size: 12px;
  }
  .right-col {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: 1.4fr 1fr 1fr;
    gap: 12px;
  }
  .status-panel + .status-panel {
    margin-top: 0;
  }
}
@media (max-width: 720px) {
  .game-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .identity {
    padding: 12px;
  }
  .identity-portrait {
    flex-basis: 72px;
    width: 72px;
  }
  .identity h1 {
    font-size: 24px;
    letter-spacing: 3px;
  }
  .identity-copy p {
    font-size: 13px;
  }
  .identity-vitals dd {
    font-size: 12px;
  }
  .nav-group summary,
  .game-nav button {
    min-height: 44px;
  }
  .nav-group-items {
    gap: 6px;
    padding-inline: 7px;
  }
  .game-nav button {
    font-size: 13px;
  }
  .right-col {
    grid-template-columns: minmax(0, 1fr);
  }
  .create-intro {
    padding: 26px 14px 22px;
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
  .nav-group-toggle,
  .element-card,
  .game-nav button {
    transition: none;
  }
  .element-card:hover:not(.is-limit) {
    transform: none;
  }
}
</style>
