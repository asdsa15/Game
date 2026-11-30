<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView, warBeast, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import { natalSceneKey } from '../scene-assets';
import { NATAL_TIER_LABELS } from '../motion-model';
import LightMotion from './LightMotion.vue';
import SceneImage from './SceneImage.vue';

const game = useGame();
const tierMotions = ['natal-tier-1', 'natal-tier-2', 'natal-tier-3', 'natal-tier-4'] as const;
const tab = ref<'benming' | 'beast'>('benming');
const form = ref('sword');
const element = ref('metal');
const name = ref('');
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
</script>

<template>
  <section class="companion-panel" aria-label="本命与灵兽面板">
    <header>
      <h2>伴生 · 本命与灵兽</h2>
      <p>本命终身一件；灵兽以亲密与妖力两轴养成。器损、饥饿与月账都会留下后果。</p>
    </header>
    <nav class="cp-tabs" aria-label="伴生分类">
      <button type="button" :aria-pressed="tab === 'benming'" @click="tab = 'benming'">本命</button>
      <button type="button" :aria-pressed="tab === 'beast'" @click="tab = 'beast'">灵兽</button>
    </nav>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="tab === 'benming'">
      <template v-if="benming.form">
        <section class="cp-card cp-natal-card">
          <SceneImage :asset-key="currentNatalScene" eager class="cp-natal-art" />
          <div class="cp-natal-copy">
            <div class="cp-head">
              <h3>{{ benming.name ?? activeForm?.name }}</h3>
              <span>{{ NATAL_TIER_LABELS[currentTier - 1] }}</span>
            </div>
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
              <button type="button" :disabled="!can('do_bmrefine')" @click="run('do_bmrefine')">
                祭炼 · 15 石 · 一旬
              </button>
              <button
                type="button"
                :disabled="
                  !can('do_bmadv') || Number(benming.xp ?? 0) < 100 || Number(benming.tier) >= 4
                "
                @click="run('do_bmadv')"
              >
                进阶
              </button>
              <button
                type="button"
                :disabled="!can('do_bmrepair') || Number(benming.dmg ?? 0) <= 0"
                @click="run('do_bmrepair')"
              >
                修器 · 30 石 · 一旬
              </button>
            </div>
            <label
              >正名
              <input
                :value="benming.name"
                maxlength="12"
                @keydown.enter="run('do_bmname', [($event.target as HTMLInputElement).value])"
            /></label>
            <div class="cp-tier-path" aria-label="本命四阶">
              <div
                v-for="(tier, index) in NATAL_TIER_LABELS"
                :key="tier"
                class="cp-tier-step"
                :class="{
                  'is-current': currentTier === index + 1,
                  'is-passed': currentTier > index + 1,
                }"
              >
                <LightMotion
                  v-if="currentTier === index + 1"
                  :key="currentTier"
                  :variant="tierMotions[index]"
                  class="cp-tier-motion"
                />
                <span v-else class="cp-tier-dot" />
                <span>{{ tier }}</span>
              </div>
            </div>
          </div>
        </section>
      </template>
      <section v-else class="cp-card cp-forge-card">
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
      <article v-for="(beast, index) in beasts" :key="index" class="cp-card">
        <div class="cp-head">
          <h3>{{ beast.name }}</h3>
          <span>{{ war?.name === beast.name ? '主战' : '兽栏' }}</span>
        </div>
        <dl class="cp-facts">
          <dt>亲密</dt>
          <dd>{{ beast.bond }}</dd>
          <dt>五行</dt>
          <dd>{{ elements.find((item) => item.id === beast.el)?.name ?? beast.el }}</dd>
        </dl>
        <button
          v-if="war?.name !== beast.name"
          type="button"
          :disabled="!can('do_beastwar')"
          @click="run('do_beastwar', [index])"
        >
          设为主战
        </button>
      </article>
      <p v-if="!beasts.length" class="cp-empty">兽栏空着。救下受伤妖物后可建立契约。</p>
      <section class="cp-card">
        <h3>温养</h3>
        <p>
          主战：{{ war?.name ?? '无' }} · 妖力 ×{{ legacy.beastPower ?? 1 }} · 饱腹记账
          {{ legacy.beastFedMonth ?? 0 }}
        </p>
        <div class="cp-actions">
          <button
            type="button"
            :disabled="!can('do_beastfeed') || !beasts.length"
            @click="run('do_beastfeed')"
          >
            喂养 · 120 石 · 亲密 +6
          </button>
          <button
            type="button"
            :disabled="!can('do_beasttrain') || !beasts.length"
            @click="run('do_beasttrain')"
          >
            调教 · 一旬 · 妖力 +6%
          </button>
          <button
            v-if="legacy.cultivation === 'shen'"
            type="button"
            :disabled="!can('do_beastofficer') || !beasts.length"
            @click="run('do_beastofficer')"
          >
            封兽官 · 香火 30
          </button>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.companion-panel {
  min-width: 0;
  color: var(--ink);
}
.companion-panel h2,
.companion-panel h3 {
  margin: 0;
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.companion-panel header p {
  color: var(--muted);
  line-height: 1.7;
}
.cp-tabs,
.cp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}
.cp-tabs button,
.cp-actions button,
.cp-card > button {
  font: inherit;
  padding: 7px 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fffdf8;
  color: var(--ink);
  cursor: pointer;
}
.cp-tabs button[aria-pressed='true'] {
  background: var(--jade-deep);
  color: #fff;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.cp-card {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.cp-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.cp-head span,
.cp-empty {
  color: var(--muted);
}
.cp-facts {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 6px 12px;
}
.cp-facts dt {
  color: var(--muted);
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
  font: inherit;
  padding: 6px 8px;
  border: 1px solid var(--edge);
  border-radius: 4px;
  min-width: 0;
  max-width: 100%;
}
.cp-natal-card,
.cp-forge-layout {
  display: grid;
  grid-template-columns: minmax(130px, 180px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.cp-natal-copy,
.cp-forge-copy {
  min-width: 0;
}
.cp-natal-art,
.cp-forge-art {
  width: 100%;
}
.cp-natal-copy label,
.cp-forge-copy label {
  flex-wrap: wrap;
}
.cp-natal-copy input,
.cp-forge-copy input {
  flex: 1 1 120px;
}
.cp-forge-copy select {
  width: 100%;
}
.cp-tier-path {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px dotted var(--edge);
}
.cp-tier-step {
  display: grid;
  justify-items: center;
  gap: 2px;
  min-width: 0;
  color: var(--muted);
  font-size: 11px;
  text-align: center;
}
.cp-tier-step.is-current {
  color: var(--jade-deep);
}
.cp-tier-step.is-passed {
  color: var(--gold);
}
.cp-tier-motion {
  --motion-size: 38px;
}
.cp-tier-dot {
  width: 10px;
  height: 10px;
  margin: 14px 0;
  border: 1px solid currentColor;
  border-radius: 50%;
  opacity: 0.55;
}
.cp-tier-step.is-passed .cp-tier-dot {
  background: currentColor;
}
@media (max-width: 560px) {
  .cp-natal-card,
  .cp-forge-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .cp-natal-art,
  .cp-forge-art {
    max-width: 230px;
    margin-inline: auto;
  }
}
</style>
