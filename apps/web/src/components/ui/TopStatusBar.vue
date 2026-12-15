<script setup lang="ts">
import { computed } from 'vue';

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
/** 寿元到顶为「仙」（非数值），此时微条满格；否则按 已历/寿元 计。 */
const lifeInfinite = computed(() => finite(props.life[1]) <= 0);
const lifeRatio = computed(() =>
  lifeInfinite.value ? 1 : Math.min(1, Math.max(0, finite(props.life[0]) / finite(props.life[1]))),
);
const lifeNow = computed(() =>
  lifeInfinite.value ? 1 : Math.min(finite(props.life[1]), Math.max(0, finite(props.life[0]))),
);
const lifeMax = computed(() => (lifeInfinite.value ? 1 : Math.max(1, finite(props.life[1]))));
const hpNow = computed(() => Math.min(finite(props.hp[1]), Math.max(0, finite(props.hp[0]))));
const mpNow = computed(() => Math.min(finite(props.mp[1]), Math.max(0, finite(props.mp[0]))));
const hpMax = computed(() => Math.max(1, finite(props.hp[1])));
const mpMax = computed(() => Math.max(1, finite(props.mp[1])));
</script>

<template>
  <header class="wd-statusbar" aria-label="修士状态">
    <div class="wd-statusbar-row wd-statusbar-row1">
      <div class="wd-statusbar-identity">
        <h2 class="wd-statusbar-name">{{ name }}</h2>
        <span class="wd-statusbar-realm">{{ realm }}</span>
      </div>
      <div class="wd-tools">
        <slot name="cta" />
        <slot />
        <slot name="account" />
      </div>
    </div>
    <div class="wd-statusbar-row wd-statusbar-row2">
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
        <!-- S39①：三条彩色微条（气血朱砂 / 灵力黛青 / 寿元鎏金）；寿元仅此一处展示。 -->
        <div class="wd-meter life">
          <span class="wd-meter-label">寿元</span>
          <i
            class="wd-bar gold"
            role="progressbar"
            aria-label="寿元"
            aria-valuemin="0"
            :aria-valuemax="lifeMax"
            :aria-valuenow="lifeNow"
          >
            <i class="wd-bar-fill" :style="{ '--bar-value': lifeRatio }"></i>
          </i>
          <b class="wd-meter-value" data-testid="status-life">{{ life[0] }} / {{ life[1] }}</b>
        </div>
      </div>
      <dl class="wd-facts">
        <div>
          <dt>历日</dt>
          <dd class="fact-date tnum">{{ calendar }}</dd>
        </div>
        <div>
          <dt>灵石</dt>
          <dd class="fact-stones tnum" data-testid="status-stones">{{ stones }}</dd>
        </div>
      </dl>
    </div>
  </header>
</template>

<style scoped>
.wd-statusbar {
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  padding: 6px 14px 7px;
  border-bottom: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge));
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--panel-surface) 96%, transparent),
    color-mix(in srgb, var(--paper2) 86%, transparent)
  );
  box-shadow: none;
}

.wd-statusbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  min-width: 0;
}

.wd-statusbar-row1 {
  justify-content: space-between;
}

.wd-statusbar-realm {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--jade) 32%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 8%, transparent);
  font-size: 11.5px;
}

.wd-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-left: auto;
}

.wd-statusbar-row2 {
  justify-content: space-between;
}

.wd-vitals {
  display: flex;
  flex: 1 1 380px;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
}

.wd-vitals :deep(.wd-meter),
.wd-meter {
  flex: 1 1 148px;
  max-width: 215px;
}

.wd-bar {
  height: 6px;
}

.wd-facts {
  flex: 0 1 auto;
  gap: 4px 12px;
  align-items: center;
}

.wd-facts > div {
  padding: 1px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-surface) 82%, transparent);
}

.wd-facts .fact-stones {
  color: var(--gold);
  font-weight: 600;
}

@media (max-width: 720px) {
  .wd-statusbar {
    gap: 3px;
    padding: 5px 10px;
  }

  .wd-statusbar-row {
    gap: 4px 8px;
  }

  .wd-vitals {
    flex-basis: 100%;
    gap: 3px 10px;
  }
}
</style>
