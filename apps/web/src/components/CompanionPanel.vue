<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView, warBeast, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import { beastSceneKey, natalSceneKey, type SceneAssetKey } from '../scene-assets';
import { NATAL_TIER_LABELS } from '../motion-model';
import { spiritArtKey } from '../plan-b-art';
import LightMotion from './LightMotion.vue';
import PlanBArt from './PlanBArt.vue';
import SceneImage from './SceneImage.vue';

const game = useGame();
const tierMotions = ['natal-tier-1', 'natal-tier-2', 'natal-tier-3', 'natal-tier-4'] as const;
const tab = ref<'benming' | 'beast'>('benming');
const form = ref('sword');
const element = ref('metal');
const name = ref('');
/** B7：祭炼/进阶/修器收进一个流程弹层，弹层内分步选动作再确认。 */
const refineOpen = ref(false);
/** B7：喂养/调教合为「照料」分段；shen 道另有封兽官，保持独立键。 */
const careAction = ref<'feed' | 'train'>('feed');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(record) : [];
const benming = computed(() => record(legacy.value.benming));
const beasts = computed(() => list(legacy.value.barn));
const war = computed(() => warBeast(legacy.value));
const forms = computed<Record<string, unknown>[]>(
  () =>
    (Array.isArray(CONTENT.NATAL_FORMS) ? CONTENT.NATAL_FORMS : []) as Record<string, unknown>[],
);
const elements = computed<({ id: string } & Record<string, unknown>)[]>(() =>
  Object.entries({ ...record(CONTENT.ELEMENTS), ...record(CONTENT.MUT_ELEMENTS) }).map(
    ([id, value]) => ({ id, ...record(value) }),
  ),
);
const activeForm = computed(
  () =>
    forms.value.find((item) => item.id === benming.value.form) ??
    forms.value.find((item) => item.id === form.value),
);
const currentNatalScene = computed(() => natalSceneKey(benming.value.form));
const previewNatalScene = computed(() => natalSceneKey(form.value));
/** 战兽立绘走 art/scenes 的 front_beast_*（BEAST_STOCK.id）；缺图回退灵虫图。 */
const beastArtKey = (beast: Record<string, unknown>): string | null =>
  spiritArtKey(String(beast.id ?? ''));
const beastScene = (beast: Record<string, unknown>): SceneAssetKey | null =>
  beastSceneKey(beast.id);
const hungryMonths = computed(() =>
  Math.max(0, (game.state?.meta.turn ?? 0) - Number(legacy.value.beastFedMonth ?? 0) - 1),
);
const beastHungry = (beast: Record<string, unknown>): boolean =>
  war.value?.name === beast.name && hungryMonths.value >= 1;
const currentTier = computed(() =>
  Math.min(4, Math.max(1, Math.trunc(Number(benming.value.tier ?? 1)))),
);
const canForge = computed(
  () =>
    game.phase === 'play' &&
    Number(legacy.value.xRealm ?? 0) >= 2 &&
    legacy.value.cultivation !== 'shen' &&
    !benming.value.form,
);

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}

/** 祭炼流程里三步各自的可执行态；disabledReason 直接做键上说明。 */
const refineSteps = computed(() => {
  const xp = Number(benming.value.xp ?? 0);
  const dmg = Number(benming.value.dmg ?? 0);
  const tier = Number(benming.value.tier ?? 1);
  return [
    {
      id: 'refine',
      label: '祭炼 · 15 石 · 一旬',
      action: 'do_bmrefine',
      disabledReason: can('do_bmrefine') ? '' : '当前不可祭炼',
    },
    {
      id: 'advance',
      label: '进阶',
      action: 'do_bmadv',
      disabledReason: !can('do_bmadv')
        ? '当前不可进阶'
        : xp < 100
          ? '祭炼未满 100'
          : tier >= 4
            ? '已至四阶圆满'
            : '',
    },
    {
      id: 'repair',
      label: '修器 · 30 石 · 一旬',
      action: 'do_bmrepair',
      disabledReason: !can('do_bmrepair') ? '当前不可修器' : dmg <= 0 ? '器身无损' : '',
    },
  ];
});
const refineChoice = ref('');
const refineStep = computed(
  () => refineSteps.value.find((step) => step.id === refineChoice.value) ?? null,
);
function confirmRefine(): void {
  if (refineStep.value && !refineStep.value.disabledReason) {
    run(refineStep.value.action);
    refineOpen.value = false;
    refineChoice.value = '';
  }
}
</script>

<template>
  <section class="companion-panel" aria-label="本命与灵兽面板">
    <header>
      <h2>伴生 · 本命与灵兽</h2>
      <p>本命终身一件；灵兽以亲密与妖力两轴养成。器损、饥饿与月账都会留下后果。</p>
    </header>
    <nav class="wd-chips cp-tabs" aria-label="伴生分类">
      <button
        type="button"
        class="wd-chip"
        :class="{ on: tab === 'benming' }"
        :aria-pressed="tab === 'benming'"
        @click="tab = 'benming'"
      >
        本命
      </button>
      <button
        type="button"
        class="wd-chip"
        :class="{ on: tab === 'beast' }"
        :aria-pressed="tab === 'beast'"
        @click="tab = 'beast'"
      >
        灵兽
      </button>
    </nav>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="tab === 'benming'">
      <template v-if="benming.form">
        <section class="panel cp-card cp-natal-card">
          <div class="wd-collect cp-natal-summary">
            <span class="wd-collect-art">
              <SceneImage :asset-key="currentNatalScene" eager />
            </span>
            <span class="wd-collect-copy">
              <strong class="wd-collect-name">{{ benming.name ?? activeForm?.name }}</strong>
              <span class="wd-collect-sub">
                {{ NATAL_TIER_LABELS[currentTier - 1] }} · {{ activeForm?.name ?? benming.form }}
              </span>
            </span>
            <span class="wd-collect-badges">
              <span class="wd-badge gold">本命</span>
              <span v-if="Number(benming.tier) >= 2" class="wd-badge jade">温养</span>
            </span>
          </div>
          <div class="cp-natal-copy">
            <dl class="cp-facts">
              <dt>器形</dt>
              <dd>{{ activeForm?.name ?? benming.form }}</dd>
              <dt>主五行</dt>
              <dd>{{ elements.find((item) => item.id === benming.el)?.name ?? benming.el }}</dd>
              <dt>祭炼</dt>
              <dd>{{ benming.xp ?? 0 }} / 100</dd>
              <dt>器损</dt>
              <dd>{{ benming.dmg ?? 0 }} / 80</dd>
            </dl>
            <p>认主被动：{{ activeForm?.passive ?? '器形相随' }}</p>
            <p v-if="Number(benming.tier) >= 2">
              法技：{{ activeForm?.skill }} · 灵力 {{ activeForm?.skillCost }} · 器损 +6
            </p>
            <div class="cp-actions">
              <button type="button" class="btn sm" @click="refineOpen = true">祭炼</button>
            </div>
            <div v-if="refineOpen" class="cp-refine" role="group" aria-label="祭炼流程">
              <div class="cp-refine-steps">
                <button
                  v-for="step in refineSteps"
                  :key="step.id"
                  type="button"
                  class="btn ghost sm"
                  :class="{ on: refineChoice === step.id }"
                  :disabled="!!step.disabledReason"
                  :title="step.disabledReason || undefined"
                  :aria-pressed="refineChoice === step.id"
                  @click="refineChoice = step.id"
                >
                  {{ step.label }}
                </button>
              </div>
              <p v-if="refineStep" class="note">
                {{ refineStep.disabledReason || '确认后即执行，占一旬。' }}
              </p>
              <div class="cp-refine-run">
                <button
                  type="button"
                  class="btn sm"
                  :disabled="!refineStep?.id || !!refineStep?.disabledReason"
                  @click="confirmRefine"
                >
                  确认{{ refineStep ? ` · ${refineStep.label.split(' · ')[0]}` : '' }}
                </button>
                <button
                  type="button"
                  class="btn ghost sm"
                  @click="
                    refineOpen = false;
                    refineChoice = '';
                  "
                >
                  收起
                </button>
              </div>
            </div>
            <label
              >正名
              <input
                :value="benming.name"
                maxlength="12"
                @keydown.enter="run('do_bmname', [($event.target as HTMLInputElement).value])"
            /></label>
            <ol class="wd-steps cp-tier-path" aria-label="本命四阶">
              <li
                v-for="(tier, index) in NATAL_TIER_LABELS"
                :key="tier"
                class="wd-step"
                :class="{
                  on: currentTier === index + 1,
                  done: currentTier > index + 1,
                }"
              >
                <span class="wd-step-dot">
                  <LightMotion
                    v-if="currentTier === index + 1"
                    :key="currentTier"
                    :variant="tierMotions[index]"
                    class="cp-tier-motion"
                  />
                  <span v-else>{{ currentTier > index + 1 ? '✓' : index + 1 }}</span>
                </span>
                <span class="wd-step-label">{{ tier }}</span>
              </li>
            </ol>
          </div>
        </section>
      </template>
      <section v-else class="panel cp-card cp-forge-card">
        <div class="cp-forge-layout">
          <SceneImage :asset-key="previewNatalScene" eager class="cp-forge-art" />
          <div class="cp-forge-copy">
            <h3>{{ canForge ? '补铸本命' : '本命未铸' }}</h3>
            <p v-if="!canForge">首次仙道筑基成功后可铸；神道不铸仙道本命。</p>
            <template v-else>
              <label
                >器形
                <select v-model="form">
                  <option v-for="item in forms" :key="String(item.id)" :value="String(item.id)">
                    {{ item.name }} · {{ item.skill }}
                  </option>
                </select></label
              >
              <label
                >主五行
                <select v-model="element">
                  <option v-for="item in elements" :key="item.id" :value="item.id">
                    {{ item.name }}
                  </option>
                </select></label
              >
              <label
                >器名 <input v-model="name" maxlength="12" placeholder="留空则按器形与五行命名"
              /></label>
              <p>{{ forms.find((item) => item.id === form)?.passive }}</p>
              <button
                type="button"
                class="btn"
                data-testid="benming-confirm"
                :disabled="!can('do_bmforge')"
                @click="run('do_bmforge', [form, element, name])"
              >
                就此铸成
              </button>
            </template>
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <div v-if="beasts.length" class="wd-collect-grid cp-beast-grid">
        <article
          v-for="(beast, index) in beasts"
          :key="index"
          class="wd-collect cp-beast-card"
          :class="{ on: war?.name === beast.name }"
        >
          <span class="wd-collect-art">
            <SceneImage
              v-if="beastScene(beast)"
              class="cp-beast-art"
              :asset-key="beastScene(beast)!"
              :alt="String(beast.name ?? '灵兽')"
            />
            <PlanBArt v-else :art-key="beastArtKey(beast)" :label="String(beast.name ?? '灵兽')" />
          </span>
          <span class="wd-collect-copy">
            <strong class="wd-collect-name">{{ beast.name }}</strong>
            <span class="wd-collect-sub">
              亲密 {{ beast.bond }} ·
              {{ elements.find((item) => item.id === beast.el)?.name ?? beast.el }}
            </span>
          </span>
          <span class="wd-collect-badges">
            <span v-if="war?.name === beast.name" class="wd-badge jade">主战</span>
            <span :class="beastHungry(beast) ? 'wd-badge cinnabar' : 'wd-badge jade'">
              {{ beastHungry(beast) ? '饥饿' : '温养' }}
            </span>
          </span>
          <button
            v-if="war?.name !== beast.name"
            type="button"
            class="btn ghost sm cp-beast-action"
            :disabled="!can('do_beastwar')"
            @click="run('do_beastwar', [index])"
          >
            设为主战
          </button>
        </article>
      </div>
      <div v-if="!beasts.length" class="empty cp-empty">
        <b>尚无伴生</b>
        <p>秘境、坊市与炉中皆可结缘。</p>
      </div>
      <section class="panel cp-card">
        <h3>温养</h3>
        <p>
          主战：{{ war?.name ?? '无' }} · 妖力 ×{{ legacy.beastPower ?? 1 }} · 饱腹记账
          {{ legacy.beastFedMonth ?? 0 }}
        </p>
        <div class="cp-actions">
          <button
            type="button"
            class="btn sm"
            :disabled="
              !can(careAction === 'feed' ? 'do_beastfeed' : 'do_beasttrain') || !beasts.length
            "
            @click="run(careAction === 'feed' ? 'do_beastfeed' : 'do_beasttrain')"
          >
            照料 · {{ careAction === 'feed' ? '喂养 120 石，亲密 +6' : '调教一旬，妖力 +6%' }}
          </button>
          <button
            v-if="legacy.cultivation === 'shen'"
            type="button"
            class="btn ghost sm"
            :disabled="!can('do_beastofficer') || !beasts.length"
            @click="run('do_beastofficer')"
          >
            封兽官 · 香火 30
          </button>
        </div>
        <div class="cp-care" role="radiogroup" aria-label="照料方式">
          <button
            type="button"
            class="btn ghost sm"
            :class="{ on: careAction === 'feed' }"
            role="radio"
            :aria-checked="careAction === 'feed'"
            @click="careAction = 'feed'"
          >
            喂养
          </button>
          <button
            type="button"
            class="btn ghost sm"
            :class="{ on: careAction === 'train' }"
            role="radio"
            :aria-checked="careAction === 'train'"
            @click="careAction = 'train'"
          >
            调教
          </button>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.companion-panel {
  min-width: 0;
}
.companion-panel h2,
.companion-panel h3 {
  margin: 0;
}
.cp-tabs,
.cp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}
.cp-card {
  margin-top: 12px;
  padding: 12px;
  /* C3：单卡不拉成通栏strip，纸底上居左密卡。 */
  max-width: 860px;
}
.cp-natal-summary {
  /* C3：本命卡＝美术左置 132px 列 + 信息密排右列，整卡 ≤180px 高。 */
  margin-bottom: 0;
}
.cp-natal-card {
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.cp-natal-summary {
  grid-column: 1;
  display: grid;
  justify-items: center;
  gap: 6px;
}
.cp-natal-summary .wd-collect-art {
  width: 96px;
  height: 96px;
}
.cp-natal-summary :deep(.scene-image) {
  width: 100%;
  height: 100%;
}
.cp-natal-copy {
  grid-column: 2;
}
.cp-facts {
  display: grid;
  /* G3：label:value 两对一行（2×2），不再四行通栏。 */
  grid-template-columns: repeat(2, auto minmax(0, 1fr));
  gap: 4px 14px;
}
.cp-facts dd {
  margin: 0;
}
label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}
select,
input {
  min-width: 0;
  max-width: 100%;
}
.cp-forge-layout {
  display: grid;
  /* C3：美术 96px 左置，其余信息密排右侧，整卡不再 1355×206 白盒。 */
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.cp-natal-copy,
.cp-forge-copy {
  min-width: 0;
  /* C3：信息密排——表单字段两列成对，被动/步进跨满行，右侧不留空。 */
  display: grid;
  gap: 8px;
  align-content: start;
}
.cp-forge-copy {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.cp-natal-copy label,
.cp-forge-copy label {
  margin: 0;
}
.cp-natal-copy > p,
.cp-natal-copy .cp-actions,
.cp-natal-copy .cp-refine,
.cp-natal-copy .cp-tier-path,
.cp-forge-copy .cp-actions {
  grid-column: 1 / -1;
}
.cp-forge-art {
  width: 100%;
}
.cp-natal-copy label,
.cp-forge-copy label {
  flex-wrap: wrap;
}
.cp-natal-copy input,
.cp-forge-copy input {
  /* G4：行内输入 ≤200px，不再通栏输入条。 */
  flex: 0 1 160px;
  max-width: 200px;
}
.cp-forge-copy select {
  width: auto;
  max-width: 200px;
}
.cp-tier-path {
  margin-top: 0;
  padding-top: 0;
  /* C4：四阶步进收为 ≤420px 左对齐，不再全宽散点。 */
  max-width: 420px;
  justify-content: flex-start;
  gap: 18px;
}
.cp-tier-motion {
  --motion-size: 18px;
}
.cp-beast-grid {
  margin-top: 12px;
}
.cp-beast-art {
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-soft);
}
.cp-beast-art :deep(.scene-image__fallback) {
  display: none;
}
.cp-beast-action {
  width: 100%;
  margin-top: auto;
}
.cp-empty {
  margin-top: 12px;
}
/* B7：祭炼流程与照料分段的内嵌样式。 */
.cp-refine {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.cp-refine-steps,
.cp-refine-run,
.cp-care {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.cp-refine-run {
  margin-top: 8px;
}
.cp-refine .note {
  margin: 6px 0 0;
}
.cp-refine-steps .btn.on,
.cp-care .btn.on {
  border-color: var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--gold) 10%, var(--panel-surface));
}
@media (max-width: 560px) {
  .cp-forge-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .cp-forge-art {
    max-width: 230px;
    margin-inline: auto;
  }
}
</style>
