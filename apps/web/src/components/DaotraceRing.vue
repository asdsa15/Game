<script setup lang="ts">
/**
 * 道痕环形概览（布局方案 L8，截图 5 范式）。
 *
 * CSS conic-gradient 画环，不引图表库。环 = 主修道痕 / 本境上限；
 * 中心大数字 = 主修神通乘区；下方三行统计（主修 / 副修 / 改修冷却）。
 * 纯展示：数值由父层算好传入，不读 store。
 */
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    mainName: string;
    subName: string;
    /** 主修道痕累计。 */
    mainTrace: number;
    /** 主修生效值（受上限截断）。 */
    mainEffective: number;
    /** 本境生效上限。 */
    cap: number;
    /** 主修神通乘区（如 1.3 表示 +30%）。 */
    mainMultiplier: number;
    /** 改修冷却剩余旬数，0 = 已就绪。 */
    cooldownXun: number;
  }>(),
  {
    mainName: '未定主修',
    subName: '',
    mainTrace: 0,
    mainEffective: 0,
    cap: 1000,
    mainMultiplier: 1,
    cooldownXun: 0,
  },
);

// 环形进度：主修生效值 / 上限，夹在 [0,1]。
const ratio = computed(() => {
  const cap = props.cap > 0 ? props.cap : 1;
  return Math.max(0, Math.min(1, props.mainEffective / cap));
});
// conic-gradient 起止角：从顶部顺时针。
const degrees = computed(() => Math.round(ratio.value * 360));
const ringStyle = computed(() => ({
  background: `conic-gradient(var(--gold) ${degrees.value}deg, color-mix(in srgb, var(--edge) 60%, transparent) ${degrees.value}deg)`,
}));
const pctText = computed(() => `${Math.round(ratio.value * 100)}%`);
const multiplierText = computed(() => `${props.mainMultiplier.toFixed(2)}×`);
const cooldownText = computed(() => (props.cooldownXun > 0 ? `${props.cooldownXun} 旬` : '已就绪'));
</script>

<template>
  <section class="daotrace-ring" aria-label="道痕概览">
    <div class="ring" role="img" :aria-label="`主修道痕 ${pctText}`">
      <div class="ring__fill" :style="ringStyle" aria-hidden="true"></div>
      <div class="ring__inner-ring" aria-hidden="true"></div>
      <div class="ring__inner">
        <strong class="ring__value">{{ multiplierText }}</strong>
        <span class="ring__label">神通乘区</span>
        <small class="ring__pct">{{ pctText }}</small>
      </div>
    </div>

    <dl class="ring__stats">
      <div class="ring__stat">
        <dt>主修</dt>
        <dd>
          <b>{{ mainName }}</b>
          <small>{{ mainEffective }} / {{ cap }}（累计 {{ mainTrace }}）</small>
        </dd>
      </div>
      <div class="ring__stat">
        <dt>副修</dt>
        <dd>
          <b>{{ subName || '未选' }}</b>
          <small class="ring__pill">神通乘区 0.6×</small>
        </dd>
      </div>
      <div class="ring__stat">
        <dt>改修冷却</dt>
        <dd>
          <b>{{ cooldownText }}</b>
          <small>主修需 100 道痕</small>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.daotrace-ring {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 20px;
  align-items: center;
  margin-bottom: 16px;
}
.ring {
  position: relative;
  width: 144px;
  height: 144px;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.ring__fill {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  mask: radial-gradient(circle, transparent 60%, #000 62%);
  -webkit-mask: radial-gradient(circle, transparent 60%, #000 62%);
}
.ring__inner-ring {
  position: absolute;
  inset: 14px;
  border-radius: 50%;
  border: 1px dashed color-mix(in srgb, var(--gold) 45%, transparent);
  pointer-events: none;
}
.ring__inner {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 2px;
}
.ring__value {
  color: var(--gold);
  font-family: var(--font-title);
  font-size: 36px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.ring__label {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 2px;
}
.ring__pct {
  color: var(--jade-deep);
  font-size: 11px;
  font-weight: 600;
}
.ring__pill {
  display: inline-block;
  width: fit-content;
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--jade-deep) !important;
}
.ring__stats {
  display: grid;
  gap: 10px;
  margin: 0;
}
.ring__stat {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  align-items: baseline;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px dotted var(--edge-faint);
}
.ring__stat dt {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.ring__stat dd {
  display: grid;
  gap: 2px;
  margin: 0;
}
.ring__stat b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 1px;
}
.ring__stat small {
  color: var(--muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 680px) {
  .daotrace-ring {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
  }
  .ring__stats {
    width: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ring__fill {
    transition: none;
  }
}
</style>
