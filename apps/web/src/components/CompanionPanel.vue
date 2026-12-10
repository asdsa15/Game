<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { natalDomainView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import { usePlayNav } from '../play-nav';
import { natalSceneKey, sceneKey } from '../scene-assets';
import { NATAL_TIER_LABELS } from '../motion-model';
import LightMotion from './LightMotion.vue';
import SceneImage from './SceneImage.vue';

const game = useGame();
const playNav = usePlayNav();
const tierMotions = ['natal-tier-1', 'natal-tier-2', 'natal-tier-3', 'natal-tier-4'] as const;
const form = ref('sword');
const element = ref('metal');
const name = ref('');
/** B7：祭炼/进阶/修器收进一个流程弹层，弹层内分步选动作再确认。 */
const refineOpen = ref(false);
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const benming = computed(() => record(legacy.value.benming));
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
const natalGrowth = computed<Record<string, unknown>[]>(() =>
  Array.isArray(CONTENT.NATAL_GROWTH) ? (CONTENT.NATAL_GROWTH as Record<string, unknown>[]) : [],
);
const pathOptions = computed(() =>
  natalGrowth.value.filter((row) => row.kind === 'path' && row.form === benming.value.form),
);
const activePath = computed(
  () => pathOptions.value.find((row) => row.path === benming.value.path) ?? null,
);
const temperRow = computed(() =>
  natalGrowth.value.find((row) => row.kind === 'temper' && row.form === benming.value.form),
);
const temper = computed(() => Number(benming.value.temper ?? 0));
const domainView = computed(() => natalDomainView(legacy.value, CONTENT));

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}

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
    <header class="cp-head">
      <div>
        <h2>伴生 · 本命法宝</h2>
        <p>本命终身一件；淬炼器质、择定器路，合道后更可开三层器域、渡器劫。</p>
      </div>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="jump-beastyard"
        @click="playNav.go('play/nest/spirits')"
      >
        前往兽苑（灵兽/灵虫）→
      </button>
    </header>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="benming.form">
      <section class="panel cp-card cp-natal-card">
        <span class="acard-art">
          <SceneImage :asset-key="currentNatalScene" eager />
        </span>
        <div class="acard-body">
          <header class="acard-head">
            <strong class="acard-name">{{ benming.name ?? activeForm?.name }}</strong>
            <span class="acard-tiers">
              <span class="wd-badge gold">本命</span>
              <span v-if="Number(benming.tier) >= 2" class="wd-badge jade">温养</span>
            </span>
          </header>
          <dl class="statgrid statgrid--4 cp-facts">
            <div class="statgrid-cell">
              <dt>器形</dt>
              <dd>{{ activeForm?.name ?? benming.form }}</dd>
            </div>
            <div class="statgrid-cell">
              <dt>主五行</dt>
              <dd>{{ elements.find((item) => item.id === benming.el)?.name ?? benming.el }}</dd>
            </div>
            <div class="statgrid-cell">
              <dt>祭炼</dt>
              <dd>{{ benming.xp ?? 0 }} / 100</dd>
            </div>
            <div class="statgrid-cell">
              <dt>器损</dt>
              <dd>{{ benming.dmg ?? 0 }} / 80</dd>
            </div>
            <div class="statgrid-cell">
              <dt>器质</dt>
              <dd>{{ temper }} / 100</dd>
            </div>
            <div class="statgrid-cell">
              <dt>器路</dt>
              <dd>{{ activePath?.name ?? '未择路' }}</dd>
            </div>
          </dl>
          <p class="acard-passive">
            认主被动：{{ activeForm?.passive ?? '器形相随' }}
            <span v-if="Number(benming.tier) >= 2" class="acard-skill">
              · 法技 {{ activeForm?.skill }}（灵力 {{ activeForm?.skillCost }} · 器损 +6）
            </span>
          </p>
          <p v-if="activePath" class="acard-passive">
            器路 · {{ activePath.name }}：{{ activePath.passive }}（法技 {{ activePath.skill }}）
          </p>
          <div
            v-else-if="Number(benming.tier) >= 2 && pathOptions.length"
            class="cp-path"
            role="group"
            aria-label="择器路"
          >
            <p class="note">通灵择路，终身不改：</p>
            <button
              v-for="row in pathOptions"
              :key="String(row.id)"
              type="button"
              class="btn ghost sm"
              :data-testid="`benming-path-${String(row.path)}`"
              :title="String(row.passive)"
              :disabled="!can('do_bmpath')"
              @click="run('do_bmpath', [row.path])"
            >
              {{ row.name }} · {{ row.skill }}
            </button>
          </div>
          <div class="acard-actions">
            <button type="button" class="btn sm" @click="refineOpen = true">祭炼</button>
            <button
              type="button"
              class="btn ghost sm"
              data-testid="benming-temper"
              :disabled="!can('do_bmtemper') || temper >= 100"
              :title="
                temper >= 100
                  ? '器质已满'
                  : temperRow
                    ? `需 ${String(temperRow.itemId)} × ${String(temperRow.count)}`
                    : '此器形暂无淬炼法'
              "
              @click="run('do_bmtemper')"
            >
              淬炼器质
            </button>
            <span class="inline-field">
              <input
                :value="benming.name"
                maxlength="12"
                aria-label="正名"
                @keydown.enter="run('do_bmname', [($event.target as HTMLInputElement).value])"
              />
              <button
                type="button"
                class="btn ghost xs"
                @click="run('do_bmname', [($event.target as HTMLInputElement).value])"
              >
                改
              </button>
            </span>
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
        </div>
      </section>

      <ol class="stepper" aria-label="本命四阶">
        <li
          v-for="(tier, index) in NATAL_TIER_LABELS"
          :key="tier"
          :class="{
            on: currentTier === index + 1,
            done: currentTier > index + 1,
          }"
        >
          <span class="stepper-dot">
            <LightMotion
              v-if="currentTier === index + 1"
              :key="currentTier"
              :variant="tierMotions[index]"
              class="cp-tier-motion"
            />
            <span v-else>{{ currentTier > index + 1 ? '✓' : index + 1 }}</span>
          </span>
          <span class="stepper-label">{{ tier }}</span>
        </li>
      </ol>

      <section class="panel cp-card cp-domain-card" data-testid="benming-domain-card">
        <header class="acard-head">
          <h3>器域与器劫</h3>
          <span class="acard-tiers">
            <span class="wd-badge" :class="domainView.domain >= 3 ? 'gold' : 'jade'">
              器域 {{ domainView.domain }} / 3
            </span>
            <span
              v-if="domainView.unlocked"
              class="wd-badge"
              :class="domainView.scar > 0 ? 'cinnabar' : 'ink'"
            >
              裂纹 {{ domainView.scar }} / 3
            </span>
          </span>
        </header>

        <p v-if="!domainView.unlocked" class="note">
          本命进阶至「合道」（四阶）后开启三层器域与器劫试炼，祭炼可积蓄器域感悟。
        </p>

        <template v-else>
          <div class="cp-domain-meter">
            <div class="cp-domain-meter-head">
              <span>器域感悟</span>
              <b>{{ Math.round(domainView.domainXp) }} / 100</b>
            </div>
            <div
              class="cp-domain-bar"
              role="progressbar"
              :aria-valuenow="domainView.domainXp"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <span
                class="cp-domain-fill"
                :style="{ width: `${Math.min(100, domainView.domainXp)}%` }"
              ></span>
            </div>
          </div>

          <div v-if="domainView.nextLayer" class="cp-domain-next">
            <SceneImage
              v-if="domainView.nextTrial && sceneKey(domainView.nextTrial.art)"
              class="cp-domain-trial-art"
              :asset-key="sceneKey(domainView.nextTrial.art)!"
              :alt="domainView.nextTrial.name"
            />
            <div class="cp-domain-next-copy">
              <strong>
                下一重：{{ domainView.nextLayer.name }}
                <span class="wd-badge gold"
                  >预估成算 {{ Math.round(domainView.nextLayer.rate * 100) }}%</span
                >
              </strong>
              <p class="note">
                {{ domainView.nextLayer.passive }}（法技 {{ domainView.nextLayer.skill }}）
              </p>
              <p
                class="note"
                :class="{ err: domainView.nextLayer.owned < domainView.nextLayer.count }"
              >
                渡劫需材：{{ domainView.nextLayer.itemName }} {{ domainView.nextLayer.owned }} /
                {{ domainView.nextLayer.count }}
              </p>
              <p v-if="domainView.nextTrial?.warn" class="note">{{ domainView.nextTrial.warn }}</p>
            </div>
          </div>

          <div class="acard-actions">
            <button
              type="button"
              class="btn ghost sm"
              data-testid="benming-trial"
              :disabled="!can('do_bmtrial')"
              @click="run('do_bmtrial')"
            >
              器劫预兆
            </button>
            <button
              type="button"
              class="btn sm"
              data-testid="benming-domain"
              :disabled="!can('do_bmdomain') || !domainView.canBreakthrough"
              :title="domainView.blockReason || '感悟满 100 且材料齐备即可渡劫开层'"
              @click="run('do_bmdomain')"
            >
              {{ domainView.blockReason ? `渡劫 · ${domainView.blockReason}` : '渡器劫 · 开器域' }}
            </button>
          </div>
        </template>

        <div class="cp-domain-layers">
          <article
            v-for="layer in domainView.layers"
            :key="layer.level"
            class="cp-domain-layer"
            :class="{ reached: layer.reached, next: layer.isNext }"
          >
            <SceneImage
              v-if="sceneKey(layer.art)"
              class="cp-domain-layer-art"
              :asset-key="sceneKey(layer.art)!"
              :alt="layer.name"
            />
            <div class="cp-domain-layer-body">
              <div class="acard-head">
                <b>{{ layer.name }}</b>
                <span
                  class="wd-badge"
                  :class="layer.reached ? 'jade' : layer.isNext ? 'gold' : 'ink'"
                >
                  {{ layer.reached ? '已开' : layer.isNext ? '待渡' : '未开' }}
                </span>
              </div>
              <small>{{ layer.passive }}</small>
              <small class="note">所需：{{ layer.itemName }} × {{ layer.count }}</small>
            </div>
          </article>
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
.cp-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.cp-card {
  margin-top: 12px;
  padding: 12px;
  max-width: 860px;
}
.cp-natal-card {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.acard-art {
  display: block;
  width: 96px;
  height: 96px;
  border-radius: var(--radius-soft);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 32%, var(--edge));
}
.acard-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
}
.acard-body {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.acard-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.acard-name {
  font-family: var(--font-title);
  font-size: 17px;
  color: var(--strong);
}
.acard-tiers {
  display: inline-flex;
  gap: 4px;
}
.statgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.statgrid--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.statgrid-cell {
  display: grid;
  gap: 2px;
  padding: 6px 9px;
  border: 1px solid color-mix(in srgb, var(--jade) 26%, var(--edge-faint));
  border-radius: 6px;
  background: color-mix(in srgb, var(--jade) 7%, var(--panel-surface));
}
.statgrid-cell dt {
  color: var(--muted);
  font-size: 12px;
}
.statgrid-cell dd {
  margin: 0;
  color: var(--jade-deep);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.acard-passive,
.acard-skill {
  margin: 0;
  color: var(--ink);
  font-size: 13px;
}
.acard-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.inline-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 320px;
}
.inline-field input {
  width: 160px;
  min-height: 30px;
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
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.cp-forge-copy {
  min-width: 0;
  display: grid;
  gap: 8px;
  align-content: start;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.cp-forge-copy label {
  margin: 0;
  flex-wrap: wrap;
}
.cp-forge-art {
  width: 100%;
}
.cp-forge-copy input {
  flex: 0 1 160px;
  max-width: 200px;
}
.cp-forge-copy select {
  width: auto;
  max-width: 200px;
}
.stepper {
  display: inline-grid;
  grid-auto-flow: column;
  gap: 0;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--edge);
  border-radius: 999px;
  overflow: hidden;
  max-width: 420px;
}
.stepper li {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 14px;
  font-size: 12px;
  color: var(--muted);
  border-left: 1px solid var(--edge);
}
.stepper li:first-child {
  border-left: 0;
}
.stepper li.done {
  background: var(--jade);
  color: var(--paper);
}
.stepper li.on {
  color: var(--strong);
  box-shadow: inset 0 0 0 1px var(--gold);
}
.stepper-dot {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
}
.stepper-label {
  white-space: nowrap;
}
.cp-tier-motion {
  --motion-size: 16px;
}
.cp-domain-card {
  display: grid;
  gap: 10px;
}
.cp-domain-meter {
  display: grid;
  gap: 4px;
}
.cp-domain-meter-head {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}
.cp-domain-bar {
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--edge) 45%, transparent);
}
.cp-domain-fill {
  display: block;
  height: 100%;
  background: var(--jade);
}
.cp-domain-next {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--gold) 32%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 6%, var(--panel-surface));
}
.cp-domain-trial-art {
  width: 84px;
  height: 84px;
  border-radius: 6px;
}
.cp-domain-next-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.cp-domain-layers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.cp-domain-layer {
  display: grid;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.cp-domain-layer.reached {
  border-color: var(--jade);
}
.cp-domain-layer.next {
  border-color: var(--gold);
}
.cp-domain-layer-art {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 4px;
}
.cp-domain-layer-body {
  display: grid;
  gap: 4px;
}
.cp-refine {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.cp-refine-steps,
.cp-refine-run {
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
.cp-refine-steps .btn.on {
  border-color: var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--gold) 10%, var(--panel-surface));
}
@media (max-width: 560px) {
  .cp-forge-layout,
  .cp-domain-next,
  .cp-domain-layers {
    grid-template-columns: minmax(0, 1fr);
  }
  .cp-forge-art {
    max-width: 230px;
    margin-inline: auto;
  }
}
</style>
