<script setup lang="ts">
import { computed, ref } from 'vue';
import { natalSceneKey } from '../../scene-assets';
import { NATAL_TIER_LABELS } from '../../motion-model';
import LightMotion from '../LightMotion.vue';
import SceneImage from '../SceneImage.vue';

const props = defineProps<{
  benming: Record<string, unknown>;
  activeForm: Record<string, unknown> | undefined;
  elementName: string;
  activePath: Record<string, unknown> | null;
  pathOptions: Record<string, unknown>[];
  temperRow: Record<string, unknown> | undefined;
  temper: number;
  currentTier: number;
  can: (action: string) => boolean;
}>();

const emit = defineEmits<{
  run: [action: string, args?: unknown[]];
}>();

const tierMotions = ['natal-tier-1', 'natal-tier-2', 'natal-tier-3', 'natal-tier-4'] as const;
const refineOpen = ref(false);
const refineChoice = ref('');
const currentNatalScene = computed(() => natalSceneKey(props.benming.form));

const refineSteps = computed(() => {
  const xp = Number(props.benming.xp ?? 0);
  const dmg = Number(props.benming.dmg ?? 0);
  const tier = Number(props.benming.tier ?? 1);
  return [
    {
      id: 'refine',
      label: '祭炼 · 15 石 · 一旬',
      action: 'do_bmrefine',
      disabledReason: props.can('do_bmrefine') ? '' : '当前不可祭炼',
    },
    {
      id: 'advance',
      label: '进阶',
      action: 'do_bmadv',
      disabledReason: !props.can('do_bmadv')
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
      disabledReason: !props.can('do_bmrepair') ? '当前不可修器' : dmg <= 0 ? '器身无损' : '',
    },
  ];
});

const refineStep = computed(
  () => refineSteps.value.find((step) => step.id === refineChoice.value) ?? null,
);

function confirmRefine(): void {
  if (refineStep.value && !refineStep.value.disabledReason) {
    emit('run', refineStep.value.action);
    refineOpen.value = false;
    refineChoice.value = '';
  }
}
</script>

<template>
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
          <dd>{{ elementName }}</dd>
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
          @click="emit('run', 'do_bmpath', [row.path])"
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
          @click="emit('run', 'do_bmtemper')"
        >
          淬炼器质
        </button>
        <span class="inline-field">
          <input
            :value="benming.name"
            maxlength="12"
            aria-label="正名"
            @keydown.enter="emit('run', 'do_bmname', [($event.target as HTMLInputElement).value])"
          />
          <button
            type="button"
            class="btn ghost xs"
            @click="emit('run', 'do_bmname', [($event.target as HTMLInputElement).value])"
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
</template>
