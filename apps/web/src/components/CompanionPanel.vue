<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { daoScarView, natalDomainView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import { usePlayNav } from '../play-nav';
import NatalArtifactCard from './companion/NatalArtifactCard.vue';
import NatalDomainCard from './companion/NatalDomainCard.vue';
import NatalForgeCard from './companion/NatalForgeCard.vue';
import './companion/companion-panel.css';

const game = useGame();
const playNav = usePlayNav();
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
const activeForm = computed(() => forms.value.find((item) => item.id === benming.value.form));
const elementName = computed(() =>
  String(
    elements.value.find((item) => item.id === benming.value.el)?.name ?? benming.value.el ?? '',
  ),
);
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
const scarView = computed(() => daoScarView(legacy.value, CONTENT));

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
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
        @click="playNav.go('play/aperture/spirits')"
      >
        前往兽苑（灵兽/灵虫）→
      </button>
    </header>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="benming.form">
      <NatalArtifactCard
        :benming="benming"
        :active-form="activeForm"
        :element-name="elementName"
        :active-path="activePath"
        :path-options="pathOptions"
        :temper-row="temperRow"
        :temper="temper"
        :current-tier="currentTier"
        :can="can"
        @run="run"
      />
      <NatalDomainCard :domain-view="domainView" :scar-view="scarView" :can="can" @run="run" />
    </template>

    <NatalForgeCard
      v-else
      :can-forge="canForge"
      :forms="forms"
      :elements="elements"
      :can="can"
      @forge="(form, element, name) => run('do_bmforge', [form, element, name])"
    />
  </section>
</template>
