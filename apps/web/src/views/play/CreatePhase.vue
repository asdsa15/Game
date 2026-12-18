<script setup lang="ts">
/**
 * 创角段（从 PlayView.vue 拆出，架构优化方案 方向七）。
 *
 * 拆出的判据是"生命周期边界"：创角只在 `!game.hasGame` 时存在，进入主循环后
 * 这段 DOM 与它的表单状态（form/roots/bodies/gongfas/elementCards）完全不再需要。
 * 留在 PlayView 里既占首屏 bundle，也让 2820 行的主文件无法分段 review。
 *
 * 状态由 store 持有；本组件只负责表单交互与提交，不复制任何规则。
 */
import { computed, onMounted, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { bodySpecById, rootComboSpecOf } from '@wendao/core';
import { api, ApiError } from '../../api';
import SceneImage from '../../components/SceneImage.vue';
import { sceneKey, wuxingSceneKey, type SceneAssetKey } from '../../scene-assets';
import { useGame } from '../../stores/game';
import { useSession } from '../../stores/session';
import { clearInheritanceMark, loadInheritanceMark, type InheritanceMark } from '../../inheritance';

const game = useGame();
const session = useSession();
const inheritance = ref<InheritanceMark | null>(null);
const inheritChecked = ref(true);

interface ContentRow {
  id: string;
  name?: unknown;
  [key: string]: unknown;
}

const rowsFor = <T,>(key: string): T[] =>
  Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : [];
const record = <T = Record<string, unknown>,>(value: unknown): Record<string, T> =>
  value && typeof value === 'object' ? (value as Record<string, T>) : {};

const roots = computed(() => record<ContentRow>(CONTENT.ROOTS));
const bodies = computed(() => [
  ...rowsFor<ContentRow>('BODIES'),
  ...rowsFor<ContentRow>('CREATION_EXTRA').filter((row) => row.kind === 'body'),
]);
const gongfas = computed(() => [
  ...rowsFor<ContentRow>('GONGFA'),
  ...rowsFor<ContentRow>('CREATION_EXTRA').filter((row) => row.kind === 'gongfa'),
]);
const origins = computed(() => rowsFor<ContentRow>('ORIGINS'));
const faxiangs = computed(() => rowsFor<ContentRow>('FAXIANG'));
const elements = computed(() => record<ContentRow>(CONTENT.ELEMENTS));

const pool = computed(() => game.creationDraft);
const selected = ref(0);
const selectedCandidate = computed(() => pool.value?.candidates[selected.value] ?? null);

/* P0 批次一：投胎帖卡背（三张）与逆命符。字面量数组供 check-art-wiring 识别接线；
   键缺失回 null，SceneImage 不渲染。 */
const CREATE_CARD_ART = [
  'front_create_card_1',
  'front_create_card_2',
  'front_create_card_3',
] as const;
const cardArtKey = (index: number): SceneAssetKey | null => sceneKey(CREATE_CARD_ART[index] ?? '');
/* 五行图腾：候选命格的第一个本命元素决定卡角小图（metal/wood/water/fire/earth → front_wuxing_*）。 */
const elementArtKey = (ids: unknown): SceneAssetKey | null =>
  wuxingSceneKey(Array.isArray(ids) ? ids[0] : null);
const rerollArtKey = sceneKey('front_create_reroll');
const rerollsUsed = computed(() =>
  Number((game.state?.domains.meta as Record<string, unknown> | undefined)?.createRerolls ?? 0),
);
const freeRerollsLeft = computed(() => Math.max(0, 3 - rerollsUsed.value));
const nimingBonus = computed(() => {
  const life = record(game.state?.domains.life);
  const mem = record(life.legacyMemory);
  const carry = Math.max(0, Math.trunc(Number(mem.nimingCharms ?? 0)));
  const econ = record(game.state?.domains.economy);
  const bagMat = record(econ.bagMat);
  const bag = Math.max(0, Math.trunc(Number(bagMat.nimingFu ?? 0)));
  return Math.min(2, carry + bag);
});
const rerollsLeft = computed(() => freeRerollsLeft.value + nimingBonus.value);
const rerollButtonLabel = computed(() => {
  if (freeRerollsLeft.value <= 0 && nimingBonus.value > 0) {
    return `焚逆命符重掷（余 ${nimingBonus.value}）`;
  }
  if (nimingBonus.value > 0) {
    return `重掷（余 ${freeRerollsLeft.value} + ${nimingBonus.value} 逆命）`;
  }
  return `重掷（余 ${rerollsLeft.value}）`;
});

const showRedeem = ref(false);
const redeemCode = ref('');
const redeemBusy = ref(false);
const redeemErr = ref('');
const redeemNote = ref('');

const activeGrant = computed(() => {
  const raw = (game.state?.domains.meta as Record<string, unknown> | undefined)?.grants;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const g = raw as Record<string, unknown>;
  return typeof g.nonce === 'string' && g.grants && typeof g.grants === 'object' ? g : null;
});
const activeGrantSpec = computed(() =>
  activeGrant.value ? (activeGrant.value.grants as Record<string, unknown>) : {},
);

function nameIn(list: ContentRow[], id: string): string {
  const row = list.find((item) => item.id === id);
  return String(row?.name ?? id);
}
function rootName(id: string): string {
  return String(roots.value[id]?.name ?? id);
}
function elementNames(ids: string[]): string {
  return ids.map((id) => String(elements.value[id]?.name ?? id)).join('·');
}
function bodyName(id: string): string {
  return nameIn(bodies.value, id);
}
function gongfaName(id: string): string {
  return nameIn(gongfas.value, id);
}
/* R1 品级色标：品阶名与颜色只做展示，数值仍由内容表决定。 */
const GONGFA_TIER_LABEL: Record<string, string> = {
  huang: '黄阶',
  xuan: '玄阶',
  di: '地阶',
  tian: '天阶',
  xian: '仙阶',
};
function gongfaTier(id: string): string {
  const row = gongfas.value.find((item) => item.id === id);
  const tier = String(row?.tier ?? 'huang');
  return Object.hasOwn(GONGFA_TIER_LABEL, tier) ? tier : 'huang';
}
function gongfaTierLabel(id: string): string {
  return GONGFA_TIER_LABEL[gongfaTier(id)] ?? '黄阶';
}
function originName(id: string): string {
  return nameIn(origins.value, id);
}
function faxiangName(id: string | null): string {
  return id ? nameIn(faxiangs.value, id) : '无法相';
}
function bodySummary(bodyId: string, rootId: string): string {
  const b = bodySpecById(bodyId);
  const r = rootComboSpecOf(rootId);
  return [b?.natalSkillName, r?.name, b?.acquiredHint].filter(Boolean).join(' · ');
}

const form = ref({
  name: '',
  age: 16,
  cultivation: 'xian' as 'xian' | 'shen' | 'both',
  gender: '男' as '男' | '女',
});

const emit = defineEmits<{ submitted: [] }>();

onMounted(() => {
  game.previewCreation();
  inheritance.value = loadInheritanceMark();
});

function reroll(): void {
  if (rerollsLeft.value <= 0) return;
  selected.value = 0;
  game.previewCreation(true);
}

function decodeOfflineToken(raw: string): {
  nonce: string;
  origin: 'codec' | 'admin';
  grants: { root?: string | null; body?: string | null; gongfa?: string | null };
  exp: number;
} | null {
  const parts = raw.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'WDRC1' || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(b64)) as Record<string, unknown>;
    if (
      json.v === 1 &&
      typeof json.nonce === 'string' &&
      json.grants &&
      typeof json.grants === 'object'
    ) {
      return {
        nonce: json.nonce,
        origin: json.origin === 'admin' ? 'admin' : 'codec',
        grants: json.grants as {
          root?: string | null;
          body?: string | null;
          gongfa?: string | null;
        },
        exp: Number(json.exp ?? 0),
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function submitRedeem(): Promise<void> {
  const code = redeemCode.value.trim();
  if (!code || redeemBusy.value) return;
  redeemErr.value = '';
  redeemNote.value = '';
  redeemBusy.value = true;
  try {
    const verified = await api.redeemVerify(code);
    const ok = game.dispatch('redeem-grant', verified);
    if (!ok) {
      redeemErr.value = game.error || '授权核销失败';
      return;
    }
    redeemNote.value = '已通过云端验签，创角时将按授权指定落盘。';
    redeemCode.value = '';
  } catch (e) {
    if (e instanceof ApiError && e.code === 'OFFLINE') {
      const offline = decodeOfflineToken(code);
      if (offline) {
        const ok = game.dispatch('redeem-grant', { ...offline, verified: false });
        if (ok) {
          redeemNote.value = '当前离线，已按未验签凭证登记（不可入榜）。';
          redeemCode.value = '';
        } else {
          redeemErr.value = game.error || '离线凭证登记失败';
        }
        return;
      }
    }
    if (e instanceof ApiError && e.status === 401) {
      redeemErr.value = '请先登录后再核销授权码';
      return;
    }
    redeemErr.value = e instanceof Error ? e.message : '授权码核销失败';
  } finally {
    redeemBusy.value = false;
  }
}

function submitCreate(): void {
  if (!pool.value) return;
  const ok = game.create({
    name: form.value.name || '无名',
    age: Number(form.value.age) || 16,
    cultivation: form.value.cultivation,
    gender: form.value.gender,
    mode: 'random',
    choiceIndex: selected.value,
  });
  if (!ok) return;
  if (inheritance.value && inheritChecked.value) {
    const claimed = game.dispatch('world-action', {
      name: 'do_inherit',
      args: ['claim', inheritance.value.ending, inheritance.value.name],
    });
    if (claimed) {
      clearInheritanceMark();
      inheritance.value = null;
    }
  }
  // `game.create()` 内部已经 dispatch('start')（见 stores/game.ts），这里再发一次会撞
  // cmdStart 的阶段校验，把「cmdStart 只能在 create 阶段调用」顶成红条。
  emit('submitted');
}
</script>

<template>
  <form class="create-shell" @submit.prevent="submitCreate">
    <div class="create-aside">
      <section class="create-intro">
        <div class="create-scene" aria-hidden="true">
          <SceneImage asset-key="front_moment_create" alt="问法残碑" eager />
        </div>
        <div class="create-intro-copy">
          <span class="eyebrow">离线可玩 · 自动存档</span>
          <h1>一世修真</h1>
          <p>道号初定，灵根已生。此界不问你姓名，只问你能走多远。</p>
          <div class="row create-links">
            <button type="button" class="btn ghost sm" @click="game.loadLocal">读取本地进度</button>
            <button
              v-if="session.user"
              type="button"
              class="btn ghost sm"
              @click="$router.push('/home')"
            >
              返回云存档
            </button>
            <RouterLink v-else class="btn ghost sm" to="/login">登录 / 立册</RouterLink>
          </div>
          <p class="note">进度保存在当前浏览器；登录后可上报结局，未登录也能完整游玩。</p>
        </div>
      </section>

      <section class="panel create-identity" aria-label="道籍">
        <div class="panel-head">
          <h2>立道籍</h2>
          <span class="hint">一世一行，道籍立而仙途启。</span>
        </div>
        <div class="panel-body create-fields">
          <div class="field">
            <label for="dao">道号</label
            ><input
              id="dao"
              v-model.trim="form.name"
              maxlength="20"
              placeholder="青玄"
              data-testid="create-name"
            />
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
            ><select id="gender" v-model="form.gender" data-testid="create-gender">
              <option value="男">男</option>
              <option value="女">女</option>
            </select>
          </div>

          <div v-if="inheritance" class="inherit-card" data-testid="inherit-card">
            <label class="inherit-toggle">
              <input v-model="inheritChecked" type="checkbox" data-testid="inherit-accept" />
              <b>承此道痕</b><span>悟性 +10 · 声望 +5</span>
            </label>
            <p class="note">前世：{{ inheritance.name }} · {{ inheritance.ending }}</p>
          </div>

          <div class="fate-head">
            <p class="fate-note">投胎帖 · 天定其命，你只选走哪一条。</p>
            <button
              type="button"
              class="link-btn"
              data-testid="create-redeem-toggle"
              @click="showRedeem = !showRedeem"
            >
              {{ showRedeem ? '收起授权码' : '我有授权码' }}
            </button>
          </div>
          <div v-if="showRedeem" class="redeem-box">
            <div class="redeem-row">
              <input
                v-model.trim="redeemCode"
                data-testid="create-redeem-input"
                placeholder="输入 WDRC1... 授权码"
              />
              <button
                type="button"
                class="btn ghost sm"
                data-testid="create-redeem-submit"
                :disabled="redeemBusy || !redeemCode"
                @click="submitRedeem"
              >
                {{ redeemBusy ? '核销中…' : '核销' }}
              </button>
            </div>
            <p v-if="redeemErr" class="err" data-testid="create-redeem-err">{{ redeemErr }}</p>
            <p v-else-if="redeemNote" class="note" data-testid="create-redeem-ok">
              {{ redeemNote }}
            </p>
          </div>
          <div v-if="activeGrant" class="grant-preview" data-testid="create-grant-preview">
            <span class="grant-tag">
              {{ activeGrant.origin === 'admin' ? '天官赐福' : '授权指定' }}
              {{ activeGrant.verified ? '（已验签）' : '（未验签）' }}
            </span>
            <span v-if="activeGrantSpec.root">
              灵根：{{ rootName(String(activeGrantSpec.root)) }}
            </span>
            <span v-if="activeGrantSpec.body">
              体质：{{ bodyName(String(activeGrantSpec.body)) }}
            </span>
            <span v-if="activeGrantSpec.gongfa">
              功法：《{{ gongfaName(String(activeGrantSpec.gongfa)) }}》
            </span>
          </div>
        </div>
      </section>
    </div>

    <div class="create-main">
      <section class="panel create-panel" aria-label="投胎帖">
        <div class="panel-head">
          <h2>投胎帖（三选一）</h2>
          <span class="hint">先选一帖，再看命格详情</span>
        </div>
        <div class="panel-body create-fate-body">
          <div class="fate-grid">
            <button
              v-for="(candidate, index) in pool?.candidates ?? []"
              :key="index"
              type="button"
              class="fate-card"
              :class="{ on: selected === index }"
              :aria-pressed="selected === index"
              :data-testid="`create-pool-${index}`"
              @click="selected = index"
            >
              <SceneImage
                v-if="cardArtKey(index)"
                :asset-key="cardArtKey(index)!"
                alt=""
                class="fate-card-art"
              />
              <SceneImage
                v-if="elementArtKey(candidate.rootEls)"
                :asset-key="elementArtKey(candidate.rootEls)!"
                :alt="`本命${elementNames([String((candidate.rootEls ?? [])[0] ?? '')])}图腾`"
                class="fate-card-element"
              />
              <span class="fate-root">
                {{ rootName(candidate.root) }} · {{ elementNames(candidate.rootEls) }}
              </span>
              <span class="fate-line">{{ bodyName(candidate.body) }}</span>
              <span
                class="fate-line fate-gongfa"
                :class="`tier-${gongfaTier(candidate.gongfa)}`"
                :title="gongfaTierLabel(candidate.gongfa)"
                >《{{ gongfaName(candidate.gongfa) }}》</span
              >
              <span class="fate-line">
                {{ originName(candidate.origin) }} · {{ faxiangName(candidate.faxiang) }}
              </span>
              <span
                v-if="bodySummary(candidate.body, candidate.root)"
                class="fate-line fate-micro"
                :title="bodySummary(candidate.body, candidate.root)"
              >
                {{ bodySummary(candidate.body, candidate.root) }}
              </span>
            </button>
          </div>
          <p v-if="!pool" class="note">正在推演命数…</p>
          <div
            v-if="selectedCandidate"
            class="fate-detail"
            data-testid="create-detail"
            aria-live="polite"
          >
            <h3>
              当前命格 · {{ rootName(selectedCandidate.root) }} ·
              {{ elementNames(selectedCandidate.rootEls) }}
            </h3>
            <dl>
              <div>
                <dt>灵根</dt>
                <dd>
                  {{ rootName(selectedCandidate.root) }} ·
                  {{ elementNames(selectedCandidate.rootEls) }}
                </dd>
              </div>
              <div>
                <dt>体质</dt>
                <dd>
                  {{ bodyName(selectedCandidate.body) }}
                  <span v-if="bodySummary(selectedCandidate.body, selectedCandidate.root)">
                    · {{ bodySummary(selectedCandidate.body, selectedCandidate.root) }}
                  </span>
                </dd>
              </div>
              <div>
                <dt>本命功法</dt>
                <dd>
                  《{{ gongfaName(selectedCandidate.gongfa) }}》 ·
                  {{ gongfaTierLabel(selectedCandidate.gongfa) }}
                </dd>
              </div>
              <div>
                <dt>出身</dt>
                <dd>{{ originName(selectedCandidate.origin) }}</dd>
              </div>
              <div>
                <dt>法相</dt>
                <dd>{{ faxiangName(selectedCandidate.faxiang) }}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <div class="create-footer">
        <p v-if="game.error" class="err">{{ game.error }}</p>
        <button
          class="btn ghost reroll-btn"
          type="button"
          data-testid="create-reroll"
          :disabled="rerollsLeft <= 0"
          @click="reroll"
        >
          <SceneImage v-if="rerollArtKey" :asset-key="rerollArtKey" alt="" class="reroll-mark" />
          {{ rerollButtonLabel }}
        </button>
        <button class="btn" type="submit" data-testid="create-submit" :disabled="!pool">
          踏入仙途
        </button>
      </div>
    </div>
  </form>
</template>

<style scoped>
.create-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  align-items: start;
}
.create-aside,
.create-main {
  display: grid;
  gap: 12px;
  min-width: 0;
}
@media (min-width: 920px) {
  .create-shell {
    grid-template-columns: minmax(300px, 340px) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
}

/* 窄屏：先看候选帖，再展开命格详情，最后才是道籍字段与提交，提交不压住末项。 */
@media (max-width: 919px) {
  .create-aside,
  .create-main {
    display: contents;
  }
  .create-intro {
    order: 1;
  }
  .create-panel {
    order: 2;
  }
  .create-identity {
    order: 3;
  }
  .create-footer {
    order: 4;
  }
}

.inherit-card {
  grid-column: 1 / -1;
  display: grid;
  gap: 4px;
  margin-bottom: 0;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 35%, var(--edge-faint));
  border-radius: 6px;
  background: color-mix(in srgb, var(--gold) 6%, transparent);
}
.inherit-toggle {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--strong);
  font-size: 13px;
  cursor: pointer;
}
.inherit-toggle input {
  accent-color: var(--gold);
}
.inherit-toggle b {
  font-family: var(--font-title);
  font-weight: 500;
  letter-spacing: 1px;
}
.inherit-toggle span {
  color: var(--muted);
  font-size: 12px;
}

/* 左侧页头：碑影只占一小段，不再撑满整列。 */
.create-intro {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: 170px;
  padding: 20px 16px 16px;
  border: 1px solid var(--edge-faint);
  border-radius: 8px;
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}
@media (min-width: 920px) {
  .create-intro {
    min-height: 190px;
  }
}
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
      rgba(13, 18, 14, 0.62) 46%,
      rgba(10, 14, 11, 0.82) 100%
    ),
    radial-gradient(92% 120% at 50% 0%, transparent 18%, rgba(0, 0, 0, 0.34) 100%);
}
.create-intro > :not(.create-scene) {
  position: relative;
  z-index: 2;
}
.create-intro-copy {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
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
.create-intro .eyebrow {
  color: #e2c386;
  font-size: 12px;
  letter-spacing: 4px;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.5);
}
.create-intro h1 {
  margin: 6px 0 4px;
  color: #fff3d6;
  font-family: var(--font-title);
  font-size: 30px;
  font-weight: 400;
  line-height: 1.15;
  letter-spacing: 8px;
  text-indent: 8px;
  text-shadow: 0 4px 22px rgba(0, 0, 0, 0.55);
}
.create-intro > .create-intro-copy > p:not(.note) {
  max-width: 720px;
  margin: 0 auto;
  color: #f6ecd2;
  font-size: 13px;
  line-height: 1.6;
  letter-spacing: 0.6px;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.62);
}
.create-links {
  justify-content: center;
  margin: 12px 0 8px;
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
  font-size: 12px;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.5);
}

.create-identity .panel-head,
.create-panel .panel-head {
  padding: 12px 16px 10px;
}
.create-identity .panel-body {
  padding: 12px 16px 16px;
}
.create-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}
.create-fields .inherit-card,
.create-fields .fate-head,
.create-fields .redeem-box,
.create-fields .grant-preview {
  grid-column: 1 / -1;
}
.create-panel {
  flex: none;
  width: 100%;
  max-width: none;
  margin: 0;
}
.create-fate-body {
  padding: 12px 16px 16px;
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
  font-size: 12px;
  line-height: 1.15;
  letter-spacing: 0;
  text-align: center;
}
.choice-field select {
  width: 100%;
  min-height: 38px;
}
.fate-micro {
  font-size: 11px;
  color: var(--jade-deep);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.create-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  flex-wrap: wrap;
  padding: 0 2px 4px;
  gap: 12px;
}
.create-footer .err {
  flex: 1 1 100%;
  margin: 0;
}
.create-footer .reroll-btn {
  margin-right: auto;
}

/* ===== 投胎帖三选一（卡背图铺满、中部压字、选中态翡翠描边）。 ===== */
.fate-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 2px 0 10px;
}
.fate-note {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.fate-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.fate-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  align-content: end;
  justify-items: start;
  gap: 4px;
  min-height: 176px;
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  background: var(--panel-surface);
  cursor: pointer;
  text-align: left;
  transition:
    border-color 160ms ease,
    box-shadow 160ms ease,
    transform 120ms ease;
}
.fate-card:hover {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.fate-card.on {
  border-color: var(--jade);
  box-shadow:
    inset 0 -2px 0 var(--jade),
    0 0 0 1px var(--jade);
}
.fate-card:focus-visible {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.fate-card-art {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}
.fate-card-art :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.fate-card-art :deep(img) {
  object-position: center 32%;
}
.fate-card-element {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  width: 46px;
  height: 46px;
  pointer-events: none;
  opacity: 0.92;
  filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.45));
}
.fate-card-element :deep(.scene-image) {
  border: 0;
  border-radius: 0;
  background: transparent;
}
.fate-card::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(12, 16, 13, 0.18) 0%,
    rgba(12, 16, 13, 0.34) 55%,
    rgba(10, 14, 11, 0.72) 100%
  );
}
.fate-card > span {
  position: relative;
  z-index: 2;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
}
/* R1 品级色标：五阶五色，与 ELEMENTS 的取色同一套低饱和调。 */
.fate-gongfa.tier-huang {
  color: #d9c9a3;
}
.fate-gongfa.tier-xuan {
  color: #8fb7a6;
}
.fate-gongfa.tier-di {
  color: #8aa9c9;
}
.fate-gongfa.tier-tian {
  color: #c9a45c;
}
.fate-gongfa.tier-xian {
  color: #b58fc9;
}
.fate-root {
  color: #fff3d6;
  font-family: var(--font-title);
  font-size: 15px;
  line-height: 1.2;
}
.fate-line {
  color: rgba(246, 236, 210, 0.86);
  font-size: 12px;
}
.fate-card.on .fate-root {
  color: #ffe9b0;
}

/* 选中命格详情：盘外实色区，字段成对排布。 */
.fate-detail {
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  background: var(--paper2);
}
.fate-detail h3 {
  margin: 0 0 8px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 1px;
}
.fate-detail dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0;
}
.fate-detail dl > div {
  min-width: 0;
}
.fate-detail dt {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.fate-detail dd {
  margin: 2px 0 0;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.reroll-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.reroll-mark {
  width: 22px;
}
.reroll-mark :deep(.scene-image) {
  border-radius: 50%;
}
.reroll-mark :deep(img) {
  border-radius: 50%;
}
.link-btn {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--jade, #73a691);
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
}
.redeem-box {
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 1px dashed var(--edge-faint);
  border-radius: 6px;
}
.redeem-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.redeem-row input {
  flex: 1 1 180px;
  min-width: 0;
}
.grant-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding: 8px 12px;
  border: 1px solid var(--gold-dim, rgba(201, 164, 92, 0.45));
  border-radius: 6px;
  background: rgba(201, 164, 92, 0.08);
  font-size: 12px;
}
.grant-tag {
  font-weight: 600;
  color: var(--gold, #c9a45c);
}

@media (max-width: 720px) {
  .create-intro {
    min-height: 140px;
    padding: 16px 14px 14px;
  }
  .create-intro h1 {
    font-size: 26px;
    letter-spacing: 6px;
  }
  .create-fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .fate-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  /* 窄屏候选帖收成紧凑行，先选后看详情。 */
  .fate-card {
    min-height: 108px;
    padding: 10px 12px;
  }
  .fate-card-element {
    width: 38px;
    height: 38px;
    top: 6px;
    right: 6px;
  }
  .fate-micro {
    display: none;
  }
  .fate-detail dl {
    grid-template-columns: minmax(0, 1fr);
  }
  .create-footer {
    flex-direction: column;
    align-items: stretch;
  }
  .create-footer .reroll-btn {
    margin-right: 0;
    justify-content: center;
  }
  .create-footer .btn {
    width: 100%;
    min-height: 44px;
  }
}
</style>
