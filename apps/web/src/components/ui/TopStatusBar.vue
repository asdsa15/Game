<script setup lang="ts">
import { computed } from 'vue';
import GoalBar from './GoalBar.vue';

defineEmits<{ follow: [] }>();

export type StatusValue = number | string;
export type StatusPair = readonly [StatusValue, StatusValue];

const props = defineProps<{
  name: string;
  realm: string;
  hp: StatusPair;
  mp: StatusPair;
  life: StatusPair;
  calendar: string;
  stones: StatusValue;
  fame: StatusValue;
  goal?: string;
  goalHint?: string;
  goalCta?: string;
  canFollow?: boolean;
}>();

function finite(value: StatusValue): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function percent(pair: StatusPair): number {
  const max = finite(pair[1]);
  if (max <= 0) return 0;
  return Math.min(100, Math.max(0, (finite(pair[0]) / max) * 100));
}

const hpPercent = computed(() => percent(props.hp));
const mpPercent = computed(() => percent(props.mp));
const hpRatio = computed(() => hpPercent.value / 100);
const mpRatio = computed(() => mpPercent.value / 100);
const hpNow = computed(() => Math.min(finite(props.hp[1]), Math.max(0, finite(props.hp[0]))));
const mpNow = computed(() => Math.min(finite(props.mp[1]), Math.max(0, finite(props.mp[0]))));
const hpMax = computed(() => Math.max(1, finite(props.hp[1])));
const mpMax = computed(() => Math.max(1, finite(props.mp[1])));
</script>

<template>
  <header class="wd-statusbar" aria-label="修士状态">
    <div class="wd-statusbar-identity">
      <h2 class="wd-statusbar-name">{{ name }}</h2>
      <span class="wd-statusbar-realm">{{ realm }}</span>
    </div>
    <div class="wd-vitals">
      <div class="wd-meter">
        <span class="wd-meter-label">气血</span>
        <i
          class="wd-bar hp"
          role="progressbar"
          aria-label="气血"
          aria-valuemin="0"
          :aria-valuemax="hpMax"
          :aria-valuenow="hpNow"
        >
          <i class="wd-bar-fill" :style="{ '--bar-value': hpRatio }"></i>
        </i>
        <b class="wd-meter-value">{{ hp[0] }} / {{ hp[1] }}</b>
      </div>
      <div class="wd-meter mana">
        <span class="wd-meter-label">灵力</span>
        <i
          class="wd-bar mana"
          role="progressbar"
          aria-label="灵力"
          aria-valuemin="0"
          :aria-valuemax="mpMax"
          :aria-valuenow="mpNow"
        >
          <i class="wd-bar-fill" :style="{ '--bar-value': mpRatio }"></i>
        </i>
        <b class="wd-meter-value">{{ mp[0] }} / {{ mp[1] }}</b>
      </div>
    </div>
    <dl class="wd-facts">
      <div>
        <dt>寿元</dt>
        <dd class="fact-life tnum">{{ life[0] }} / {{ life[1] }}</dd>
      </div>
      <div>
        <dt>历日</dt>
        <dd class="fact-date tnum">{{ calendar }}</dd>
      </div>
    </dl>
    <!-- L2：目标条成为唯一主展示位（右栏不再重复目标）。 -->
    <GoalBar
      v-if="goal"
      :text="goal"
      :cta="goalCta ?? '前往'"
      :hint="goalHint ?? ''"
      :can-follow="canFollow === true"
      @follow="$emit('follow')"
    />
    <div class="wd-tools">
      <slot name="cta" />
      <slot />
      <slot name="account" />
    </div>
  </header>
</template>
