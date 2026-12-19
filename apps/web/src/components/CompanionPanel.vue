<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { daoScarView, natalDomainView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { natalSceneKey } from '../scene-assets';
import { NATAL_TIER_LABELS } from '../motion-model';
import { useGame } from '../stores/game';
import { usePlayNav } from '../play-nav';
import LightMotion from './LightMotion.vue';
import SceneImage from './SceneImage.vue';
import NatalArtifactCard from './companion/NatalArtifactCard.vue';
import NatalDomainCard from './companion/NatalDomainCard.vue';
import NatalForgeCard from './companion/NatalForgeCard.vue';
import './companion/companion-panel.css';

const game = useGame();
const playNav = usePlayNav();
const previewForm = ref('sword');
const tierMotions = ['natal-tier-1', 'natal-tier-2', 'natal-tier-3', 'natal-tier-4'] as const;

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
const stageFormId = computed(() =>
  String(benming.value.form || previewForm.value || forms.value[0]?.id || 'sword'),
);
const stageForm = computed(
  () => forms.value.find((item) => item.id === stageFormId.value) ?? activeForm.value,
);
const stageScene = computed(() => natalSceneKey(stageFormId.value));
const forged = computed(() => Boolean(benming.value.form));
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
    <div class="play-split cp-split">
      <aside class="play-split-stage cp-stage" aria-label="本命法宝意象">
        <SceneImage :asset-key="stageScene" eager class="play-stage-bg cp-stage-art" />
        <div class="play-stage-scrim cp-stage-scrim" aria-hidden="true" />
        <div class="play-stage-top cp-stage-top">
          <span class="play-frosted cp-stage-badge">
            {{
              forged
                ? `本命 · ${NATAL_TIER_LABELS[currentTier - 1] ?? `${currentTier}阶`}`
                : '本命未铸'
            }}
          </span>
          <span v-if="forged && elementName" class="play-frosted cp-stage-badge">
            {{ elementName }}
          </span>
          <span v-else-if="stageForm?.skill" class="play-frosted cp-stage-badge">
            法技 · {{ stageForm.skill }}
          </span>
        </div>
        <div class="play-stage-bottom cp-stage-foot">
          <strong class="cp-stage-title">
            {{ forged ? (benming.name ?? activeForm?.name) : (stageForm?.name ?? '本命法宝') }}
          </strong>
          <p class="cp-stage-sub">
            {{
              forged
                ? (activeForm?.passive ?? '器形相随，终生祭炼。')
                : (stageForm?.passive ?? '首次仙道筑基成功后可择形铸就。')
            }}
          </p>
          <ol class="stepper cp-stage-stepper" aria-label="本命四阶">
            <li
              v-for="(tier, index) in NATAL_TIER_LABELS"
              :key="tier"
              :class="{
                on: forged && currentTier === index + 1,
                done: forged && currentTier > index + 1,
              }"
            >
              <span class="stepper-dot">
                <LightMotion
                  v-if="forged && currentTier === index + 1"
                  :key="currentTier"
                  :variant="tierMotions[index]"
                  class="cp-tier-motion"
                />
                <span v-else>{{ forged && currentTier > index + 1 ? '✓' : index + 1 }}</span>
              </span>
              <span class="stepper-label">{{ tier }}</span>
            </li>
          </ol>
        </div>
      </aside>

      <div class="play-split-pane cp-pane">
        <header class="play-card cp-head">
          <div class="play-kicker">
            <h2>伴生 · 本命法宝</h2>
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

        <template v-if="forged">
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
          @preview="(id) => (previewForm = id)"
          @forge="(form, element, name) => run('do_bmforge', [form, element, name])"
        />
      </div>
    </div>
  </section>
</template>
