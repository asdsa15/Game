<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api';
import { runtimeContent as CONTENT } from '@wendao/content';
import type { CultivateState, LogCategory } from '@wendao/core';
import { toLegacyView } from '@wendao/core';
import { endingName } from '../endings';
import CombatView from './CombatView.vue';
import GamePanels from '../components/GamePanels.vue';
import AdvancedPanels from '../components/AdvancedPanels.vue';
import BuildPanel from '../components/BuildPanel.vue';
import TimedPanel from '../components/TimedPanel.vue';
import RelationsPanel from '../components/RelationsPanel.vue';
import CompanionPanel from '../components/CompanionPanel.vue';
import RuinPanel from '../components/RuinPanel.vue';
import AuctionPanel from '../components/AuctionPanel.vue';
import FateChoicePanel from '../components/modals/FateChoicePanel.vue';
import ModalHost from '../components/modals/ModalHost.vue';
import GameMotionLayer from '../components/GameMotionLayer.vue';
import { useGameMotion } from '../useGameMotion';
import { useGame, type GameCommand } from '../stores/game';
import { useModals } from '../stores/modals';
import { useSession } from '../stores/session';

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

const game = useGame();
const modals = useModals();
const session = useSession();
const { cue: motionCue, dismiss: dismissMotion } = useGameMotion();
const router = useRouter();
const tab = ref<
  | 'actions'
  | 'craft'
  | 'build'
  | 'timed'
  | 'relations'
  | 'companions'
  | 'ruin'
  | 'auction'
  | 'advanced'
  | 'chronicle'
  | 'ledger'
  | 'foundation'
>('actions');
const logFilter = ref<LogCategory | 'all'>('all');
const years = ref(1);
const submitting = ref(false);
const submitMessage = ref('');
const submitted = ref(false);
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
const bodies = computed(() => rows<ContentRow>('BODIES'));
const gongfas = computed(() => rows<ContentRow>('GONGFA').filter((g) => g.role === 'dao'));
const realms = computed(() => rows<Realm>('XIAN_REALMS'));
const form = ref({
  name: '青玄',
  age: 16,
  cultivation: 'xian' as 'xian' | 'shen' | 'both',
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
  const max = Number(roots.value.find((r) => r.id === form.value.root)?.els ?? 5);
  const list = [...form.value.rootEls];
  const at = list.indexOf(id);
  if (at >= 0) list.splice(at, 1);
  else if (list.length < max) list.push(id);
  form.value.rootEls = list;
}
function promptPayload(promptId: string): Record<string, unknown> {
  return record(game.prompt?.promptId === promptId ? game.prompt.payload : null);
}
function answer(choice: 'admit' | 'fight' | 'borrow'): void {
  game.answerHeartDemon(choice);
}
function restart(): void {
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
  if (!session.user || !game.state || submitting.value || submitted.value) return;
  submitting.value = true;
  submitMessage.value = '';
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
    submitted.value = true;
    submitMessage.value = `结局已上报：${endingName(result.ending)} · 得分 ${result.score}`;
  } catch (e) {
    submitMessage.value = e instanceof Error ? e.message : '上报失败，本地结局仍已保留';
  } finally {
    submitting.value = false;
  }
}
watch(
  () => [game.phase, session.user],
  () => {
    void submitEnding();
  },
  { immediate: true },
);
onMounted(() => {
  if (!game.hasGame) game.loadLocal();
});
</script>

<template>
  <div class="play">
    <template v-if="!game.hasGame">
      <section class="create-intro">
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
          <div class="field">
            <label for="path">道途</label
            ><select id="path" v-model="form.cultivation">
              <option value="xian">仙道</option>
              <option value="shen">神道</option>
              <option value="both">仙神双修</option>
            </select>
          </div>
          <div class="field">
            <label for="root">灵根</label
            ><select id="root" v-model="form.root">
              <option v-for="r in roots" :key="r.id" :value="r.id">
                {{ r.name }} · {{ r.desc }}
              </option>
            </select>
          </div>
          <div class="field">
            <label for="body">体质</label
            ><select id="body" v-model="form.body">
              <option v-for="b in bodies" :key="b.id" :value="b.id">
                {{ b.name }} · {{ b.eff }}
              </option>
            </select>
          </div>
          <div class="field">
            <label for="gongfa">初始功法</label
            ><select id="gongfa" v-model="form.gongfa">
              <option v-for="g in gongfas" :key="g.id" :value="g.id">
                《{{ g.name }}》 · {{ g.eff }}
              </option>
            </select>
          </div>
          <fieldset class="elements">
            <legend>五行灵根（按灵根上限选择）</legend>
            <label v-for="el in elements" :key="el.id" class="check"
              ><input
                type="checkbox"
                :checked="form.rootEls.includes(el.id)"
                @change="toggleElement(el.id)"
              />
              {{ el.name }}</label
            >
          </fieldset>
        </div>
        <div class="create-footer">
          <p v-if="game.error || submitMessage" class="err">{{ game.error || submitMessage }}</p>
          <button class="btn" type="submit">踏入仙途</button>
        </div>
      </form>
    </template>

    <template v-else>
      <CombatView v-if="game.phase === 'combat'" />
      <section v-else-if="game.phase === 'dying'" class="panel dying-card">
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
      </section>
      <div v-else class="game-grid">
        <aside class="left-col">
          <section class="identity">
            <span class="eyebrow">道籍</span>
            <h1>{{ legacy.name || '无名' }}</h1>
            <p>{{ realmName }}</p>
            <p class="note">{{ calendar }}</p>
            <span class="seed">种 {{ game.state?.meta.seed.slice(0, 8) }}</span>
          </section>
          <nav class="game-nav" aria-label="游戏页面">
            <button
              v-for="item in [
                ['actions', '行事'],
                ['craft', '百工'],
                ['build', '构筑'],
                ['timed', '时限'],
                ['relations', '人事'],
                ['companions', '伴生'],
                ['ruin', '遗迹'],
                ['auction', '拍卖'],
                ['advanced', '仙途'],
                ['chronicle', '纪事'],
                ['ledger', '账目'],
                ['foundation', '道基'],
              ] as const"
              :key="item[0]"
              :class="{ on: tab === item[0] }"
              @click="tab = item[0]"
            >
              {{ item[1] }}
            </button>
          </nav>
          <div class="local-tools">
            <button class="btn ghost sm" @click="game.saveLocal">存档</button
            ><button class="btn danger sm" @click="restart">重开</button>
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
          <p class="note save-state">{{ game.saving ? '已自动保存到本机' : '本机存储不可用' }}</p>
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
            <span class="eyebrow">此世落幕</span>
            <h2>{{ ending }}</h2>
            <p>{{ legacy.deathReason || '一生修行，至此落笔。' }}</p>
            <p>
              寿元 {{ cultivate?.age }} · {{ realmName }} · 共 {{ game.commands.length }} 道命令
            </p>
            <p v-if="submitMessage" class="ok">{{ submitMessage }}</p>
            <p v-else-if="session.user" class="note">正在上报结局…</p>
            <p v-else class="note">登录后可把这一世写入结局榜。</p>
            <button class="btn" @click="restart">再入轮回</button>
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
              <GamePanels />
            </section>

            <section v-else-if="tab === 'build'" class="tab-page">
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

            <section v-else-if="tab === 'auction'" class="tab-page">
              <AuctionPanel />
            </section>

            <section v-else-if="tab === 'advanced'" class="tab-page">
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
                <span class="hint">{{ cultivate?.cultivation === 'shen' ? '神道' : '仙道' }}</span>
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
              </dl>
            </section>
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
              <p v-if="!cultivate?.trib && !cultivate?.prep" class="note">气机平稳，无异状。</p>
            </div>
          </section>
        </aside>
      </div>

      <div
        v-if="game.prompt"
        class="modal-backdrop"
        role="dialog"
        aria-modal="true"
        :aria-label="game.prompt.title"
      >
        <section class="panel prompt-card">
          <div class="panel-head">
            <h2>{{ game.prompt.title }}</h2>
            <span class="hint">{{ game.prompt.promptId }}</span>
          </div>
          <div class="panel-body">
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
                game.prompt.promptId === 'fate-choice' ||
                game.prompt.promptId === 'after-break:fate'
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
              <button class="btn" @click="game.dispatch('continue-after-break')">
                继续
              </button></template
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
          </div>
        </section>
      </div>
    </template>
    <ModalHost />
    <GameMotionLayer :cue="motionCue" @finished="dismissMotion" />
  </div>
</template>

<style scoped>
.play {
  max-width: 1480px;
  margin: 0 auto;
}
.create-intro {
  text-align: center;
  padding: 18px 0 22px;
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
  margin: 6px 0;
}
.create-links {
  justify-content: center;
  margin: 16px 0;
}
.create-panel {
  max-width: 860px;
  margin: 0 auto;
}
.create-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 18px;
}
.elements {
  grid-column: 1 / -1;
  border: 1px solid var(--edge);
  border-radius: 6px;
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  padding: 10px 14px;
}
.elements legend {
  color: var(--muted);
  font-size: 12px;
  padding: 0 6px;
}
.check {
  font-size: 14px;
}
.check input {
  margin-right: 4px;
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
  align-items: start;
}
.left-col,
.right-col {
  min-width: 0;
}
.identity {
  padding: 14px;
  border: 1px solid var(--edge);
  background: var(--paper2);
  border-radius: 8px;
}
.identity h1 {
  margin: 6px 0 0;
  font-size: 25px;
  letter-spacing: 4px;
}
.identity p {
  margin: 2px 0;
}
.seed {
  display: block;
  margin-top: 10px;
  font-size: 11px;
  color: var(--muted);
}
.game-nav {
  display: grid;
  gap: 6px;
  margin-top: 14px;
}
.game-nav button {
  text-align: left;
  font: inherit;
  letter-spacing: 3px;
  padding: 9px 14px;
  border: 1px solid var(--edge);
  background: #fffdf8;
  color: var(--muted);
  border-radius: 6px;
  cursor: pointer;
}
.game-nav button.on {
  color: #fff;
  background: var(--jade-deep);
  border-color: var(--jade-deep);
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
  min-height: 580px;
}
.tab-page {
  padding: 16px;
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
.ending-card {
  padding: 70px 30px;
  text-align: center;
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
  padding: 42px 30px;
  text-align: center;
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
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(36, 31, 24, 0.45);
  backdrop-filter: blur(2px);
}
.prompt-card {
  width: min(480px, 100%);
  box-shadow: 0 16px 60px rgba(0, 0, 0, 0.2);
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
@media (max-width: 1080px) {
  .game-grid {
    grid-template-columns: 160px minmax(0, 1fr);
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
    grid-template-columns: 1fr;
  }
  .identity {
    display: grid;
    grid-template-columns: 1fr auto;
  }
  .identity h1 {
    grid-row: 1 / 3;
  }
  .game-nav {
    grid-template-columns: repeat(3, 1fr);
  }
  .game-nav button {
    text-align: center;
    letter-spacing: 1px;
    padding: 8px 4px;
  }
  .right-col {
    grid-template-columns: 1fr;
  }
  .create-grid {
    grid-template-columns: 1fr;
  }
  .elements {
    grid-column: auto;
  }
  .create-footer {
    align-items: stretch;
    flex-direction: column;
  }
  .create-intro h1 {
    font-size: 28px;
  }
  .action-grid {
    grid-template-columns: 1fr;
  }
  .center-col {
    min-height: 420px;
  }
}
</style>
