<script setup lang="ts">
/**
 * 修炼主卡（从 PlayView.vue 拆出）。
 *
 * 分段选时长 + 行功 + 破境 + 闭关。时长段与闭关年数属本卡局部状态；
 * 行功/闭关直接走 core 命令，破境只发意图（弹窗由父层编排）。
 */
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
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
  secludeOpen?: boolean;
}>();

defineEmits<{ 'open-break': []; 'update:secludeOpen': [value: boolean] }>();

const game = useGame();
const spans: { id: CultivateSpanId; label: string; hint: string; cta: string }[] = [
  { id: 'xun', label: '静候一旬', hint: '不涨修为 · 推进时节', cta: '静候一旬' },
  { id: 'month', label: '打坐一月', hint: '坐完本月余旬 · 涨修为', cta: `${btnLabel('btn.act', '打坐')} · 本月余旬` },
  { id: 'full', label: '坐至境满', hint: '连续打坐，遇事即止', cta: '打坐至境满' },
];
const span = ref<CultivateSpanId>('month');
const years = ref(1);
const rationDeferred = ref(false);
const spanCta = computed(() => spans.find((item) => item.id === span.value)?.cta ?? '打坐 · 本月余旬');
const rationWarn = computed(() => {
  if (!game.state || rationDeferred.value) return null;
  const view = toLegacyView(game.state);
  const barn = Array.isArray(view.barn) ? view.barn : [];
  const spirits = Array.isArray(view.spirits) ? view.spirits : [];
  if (!barn.length && !spirits.length) return null;
  const stones = Number(view.stones ?? 0);
  const sustainedXun = Math.max(0, Math.floor(stones / 40));
  const needXun = Math.max(1, Number(years.value || 1)) * 36;
  return {
    sustainedXun,
    shortage: sustainedXun < needXun,
    hasBeast: barn.length > 0,
  };
});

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
        {{ spanCta }}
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
      <button
        type="button"
        class="btn ghost sm cultivate-seclude-toggle"
        data-testid="cultivate-seclude-toggle"
        :aria-expanded="secludeOpen === true"
        @click="$emit('update:secludeOpen', !secludeOpen)"
      >
        {{ secludeOpen ? '收起闭关' : '修行台 · 闭关' }}
      </button>
      <p
        v-if="rationWarn"
        class="note cultivate-ration-warn"
        :class="{ 'is-short': rationWarn.shortage }"
        data-testid="cultivate-ration-warn"
      >
        <span>
          灵兽/灵虫口粮可撑至第 {{ rationWarn.sustainedXun }} 旬{{
            rationWarn.shortage ? '（闭关期间恐断粮）' : ''
          }}
        </span>
        <button
          v-if="rationWarn.hasBeast"
          type="button"
          class="btn ghost xs"
          @click="game.dispatch('world-action', { name: 'do_beastfeed', args: [] })"
        >
          先喂灵兽
        </button>
        <button type="button" class="btn ghost xs" @click="rationDeferred = true">暂缓</button>
      </p>
    </div>
    <div v-if="secludeOpen" class="cultivate-seclude" data-testid="cultivate-seclude-panel">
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
      <p class="note cultivate-tip">
        长闭关按整年推进（先清零旬位再按整月结算），境满或寿元将尽时自动出关；如有在途故事或时限，请先留意。
      </p>
    </div>
  </section>
</template>

<style scoped>
/* 修炼主卡：分段选时长 + 一个执行键，破境与闭关作为同卡次级键。
   G2/C3 紧凑化：左＝头/条/分段(≤360)，右＝行功+破境竖排与闭关行内，不再通栏臃肿。 */
.cultivate-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding: 11px 13px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow);
  transition:
    border-color 200ms ease,
    box-shadow 200ms ease;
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
  gap: 4px;
  max-width: 360px;
  padding: 3px;
  border: 1px solid var(--edge-faint);
  border-radius: 10px;
  background: var(--paper2);
}
.cultivate-seg-item {
  display: grid;
  gap: 1px;
  padding: 5px 4px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    border-color 160ms ease,
    color 160ms ease;
}
.cultivate-seg-item b {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 1px;
}
.cultivate-seg-item span {
  font-size: 10.5px;
}
.cultivate-seg-item:hover {
  background: color-mix(in srgb, var(--jade) 6%, transparent);
}
.cultivate-seg-item.on {
  border-color: color-mix(in srgb, var(--jade) 48%, transparent);
  background: var(--panel-surface);
  color: var(--jade-deep);
  box-shadow: var(--shadow);
}
.cultivate-seg-item.on b {
  color: var(--jade-deep);
}
.cultivate-run {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 8px;
}
.cultivate-go {
  min-height: 36px;
  border-radius: 999px;
  font-size: 14px;
  letter-spacing: 2px;
}
.cultivate-break {
  min-height: 36px;
  border-radius: 999px;
}
.cultivate-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-top: 7px;
  border-top: 1px dashed var(--edge-faint);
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
.cultivate-seclude {
  display: grid;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 5%, var(--paper2));
}
</style>
