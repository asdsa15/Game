<script setup lang="ts">
/**
 * 修炼主卡（从 PlayView.vue 拆出）。
 *
 * 分段选时长 + 行功 + 破境 + 闭关。时长段与闭关年数属本卡局部状态；
 * 行功/闭关直接走 core 命令，破境只发意图（弹窗由父层编排）。
 */
import { computed, ref } from 'vue';
import { btnLabel } from '../../copy';
import { useGame } from '../../stores/game';

type CultivateSpanId = 'xun' | 'month' | 'full';

const props = defineProps<{
  realmName: string;
  xiuwei: readonly (string | number)[];
  cultivatePrep: boolean;
  breakReady: boolean;
  breakNeed: number;
  breakGap: string | number;
  xiuweiNow: number;
  xiuweiRatio: string | number;
  highlight: boolean;
}>();

defineEmits<{ 'open-break': [] }>();

const game = useGame();
const spans: { id: CultivateSpanId; label: string; hint: string }[] = [
  { id: 'xun', label: '一旬', hint: '静候时节流转' },
  { id: 'month', label: '一月', hint: '坐完本月余旬' },
  { id: 'full', label: '至此境满', hint: '连续修行，遇事即止' },
];
const span = ref<CultivateSpanId>('month');
const years = ref(1);
const spanLabel = computed(() => spans.find((item) => item.id === span.value)?.label ?? '一月');

function runCultivate(): void {
  if (span.value === 'xun') game.dispatch('advance-xun', { n: 1 });
  else if (span.value === 'full') game.dispatch('cultivate-to');
  else game.dispatch('cultivate');
}
</script>

<template>
  <section
    class="cultivate-card"
    :class="{ 'is-goal': props.highlight }"
    data-testid="cultivate-card"
  >
    <header class="cultivate-head">
      <div class="cultivate-copy">
        <h2>修炼</h2>
        <p class="note">
          {{ props.realmName }} · 修为 {{ props.xiuwei[0] }} / {{ props.xiuwei[1] }}
          <template v-if="props.cultivatePrep"> · 破境准备已备</template>
        </p>
      </div>
      <span class="cultivate-realm" :class="{ ready: props.breakReady }">
        {{
          props.breakReady
            ? '破境可就'
            : props.breakNeed > 0
              ? `距破境 ${props.breakGap}`
              : '已至此境之巅'
        }}
      </span>
    </header>
    <div
      class="wd-bar gold cultivate-bar"
      role="progressbar"
      aria-label="修为进度"
      aria-valuemin="0"
      :aria-valuemax="props.breakNeed || 1"
      :aria-valuenow="Math.round(props.xiuweiNow)"
    >
      <i class="wd-bar-fill" :style="{ '--bar-value': props.xiuweiRatio }"></i>
    </div>
    <div class="cultivate-seg" role="radiogroup" aria-label="修炼时长">
      <button
        v-for="s in spans"
        :key="s.id"
        class="cultivate-seg-item"
        :class="{ on: span === s.id }"
        role="radio"
        :aria-checked="span === s.id"
        :data-testid="`cultivate-span-${s.id}`"
        type="button"
        @click="span = s.id"
      >
        <b>{{ s.label }}</b><span>{{ s.hint }}</span>
      </button>
    </div>
    <div class="cultivate-run">
      <button
        class="btn jade cultivate-go wd-press"
        type="button"
        data-testid="cultivate-go"
        @click="runCultivate"
      >
        {{ btnLabel('btn.act', '行功') }} · {{ spanLabel }}
      </button>
      <button
        class="btn cultivate-break wd-press"
        :class="props.breakReady ? '' : 'ghost sm'"
        type="button"
        data-testid="open-break"
        :title="props.breakReady ? '择地备丹，冲击下一境' : `修为未满，尚差 ${props.breakGap}`"
        @click="$emit('open-break')"
      >
        {{ btnLabel('btn.breakthrough', '破境')
        }}{{ props.cultivatePrep ? ' · 已备' : props.breakReady ? '' : ` · 差 ${props.breakGap}` }}
      </button>
    </div>
    <div class="cultivate-sub">
      <span class="cultivate-years">
        <span class="cultivate-years-label">闭关</span>
        <input
          id="seal-years"
          v-model.number="years"
          type="number"
          min="1"
          max="100"
          aria-label="年"
        />
        <span>年</span>
        <button
          class="btn ghost sm"
          type="button"
          data-testid="cultivate-meditate"
          @click="game.dispatch('meditate', { years: Number(years) })"
        >
          {{ btnLabel('btn.seclude', '闭关') }}
        </button>
      </span>
      <p class="note cultivate-tip">闭关以年为单位，境满或寿元将尽时自动出关。</p>
    </div>
  </section>
</template>

<style scoped>
/* 修炼主卡：分段选时长 + 一个执行键，破境与闭关作为同卡次级键。
   G2/C3 紧凑化：左＝头/条/分段(≤360)，右＝行功+破境竖排与闭关行内，不再通栏臃肿。 */
.cultivate-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    'head run'
    'bar run'
    'seg sub';
  gap: 8px 14px;
  padding: 12px 14px 11px;
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: linear-gradient(180deg, var(--panel-surface), var(--paper2));
  transition:
    border-color 200ms ease,
    box-shadow 200ms ease;
}
.cultivate-head {
  grid-area: head;
}
.cultivate-bar {
  grid-area: bar;
}
.cultivate-seg {
  grid-area: seg;
  max-width: 360px;
}
.cultivate-run {
  grid-area: run;
  display: grid;
  gap: 6px;
  align-content: start;
  justify-items: stretch;
}
.cultivate-sub {
  grid-area: sub;
  display: grid;
  gap: 4px;
  justify-items: end;
  align-content: start;
}
@media (max-width: 720px) {
  .cultivate-card {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'head'
      'bar'
      'seg'
      'run'
      'sub';
  }
  .cultivate-seg {
    max-width: none;
  }
  .cultivate-sub {
    justify-items: start;
  }
}
.cultivate-card.is-goal {
  border-color: var(--gold-bright);
  box-shadow: 0 0 0 2px var(--focus-ring);
}
.cultivate-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.cultivate-copy h2 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 17px;
  letter-spacing: 4px;
}
.cultivate-copy p {
  margin: 2px 0 0;
  font-size: 12px;
}
.cultivate-realm {
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.cultivate-realm.ready {
  color: var(--gold);
  font-weight: 600;
}
.cultivate-bar {
  height: 8px;
}
/* P5：一旬/一月/至此境满 = 真分段控件（连体、青瓷选中），不是三张近似按钮卡。 */
.cultivate-seg {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  max-width: 360px;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: var(--r-ctrl, 5px);
  background: var(--paper2);
}
.cultivate-seg-item {
  display: grid;
  gap: 1px;
  padding: 6px 4px;
  border: 0;
  border-right: 1px solid var(--edge-faint);
  background: transparent;
  color: var(--muted);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}
.cultivate-seg-item:last-child {
  border-right: 0;
}
.cultivate-seg-item b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 1px;
}
.cultivate-seg-item span {
  font-size: 12px;
}
.cultivate-seg-item:hover {
  background: color-mix(in srgb, var(--jade) 6%, transparent);
}
.cultivate-seg-item.on {
  background: color-mix(in srgb, var(--jade) 14%, var(--panel-surface));
  box-shadow: inset 0 -2px 0 var(--jade);
  color: var(--jade-deep);
}
.cultivate-seg-item.on b {
  color: var(--jade-deep);
}
.cultivate-run {
  display: grid;
  gap: 6px;
  align-content: start;
}
/* S59：行功＝青瓷主键，hug 内容 160–240px；余宽留给 tip 文案，不再通栏。 */
.cultivate-go {
  flex: none;
  min-width: 160px;
  max-width: 240px;
  min-height: 40px;
  font-size: 15px;
  letter-spacing: 2px;
}
.cultivate-break {
  flex: none;
}
.cultivate-sub {
  display: grid;
  gap: 4px;
  justify-items: end;
  align-content: start;
}
.cultivate-years {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
}
.cultivate-years input {
  width: 58px;
  min-height: 30px;
  padding: 2px 6px;
}
.cultivate-tip {
  margin: 0;
  font-size: 12px;
}
</style>
