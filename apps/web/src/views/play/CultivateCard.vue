<script setup lang="ts">
/**
 * 修炼主卡（从 PlayView.vue 拆出）。
 *
 * 分段选时长 + 行功 + 破境 + 闭关。时长段与闭关年数属本卡局部状态；
 * 行功/闭关直接走 core 命令，破境只发意图（弹窗由父层编排）。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { cultivateProgressOf, cultivateTimingOf, toLegacyView } from '@wendao/core';
import { btnLabel } from '../../copy';
import { useGame } from '../../stores/game';

type CultivateSpanId = 'xun' | 'month' | 'full' | 'meditate';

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
const span = ref<CultivateSpanId>('month');
const years = ref(1);
const rationDeferred = ref(false);
/** B8：四类时长、到达时间、真实资格全部取 core 只读投影，视图不复制规则。 */
const progress = computed(() => (game.state ? cultivateProgressOf(game.state, CONTENT) : null));
const timing = computed(() =>
  game.state ? cultivateTimingOf(game.state, CONTENT, { years: Number(years.value) }) : null,
);
const spans = computed(() => timing.value?.options ?? []);
const selected = computed(() => spans.value.find((item) => item.id === span.value) ?? null);
const breakReady = computed(() => progress.value?.breakReady === true);
const breakBlocked = computed(() => progress.value?.breakStatus.blocked ?? []);
const hasBreakGaps = computed(
  () =>
    !breakReady.value && (breakBlocked.value.length > 0 || (progress.value?.lines.length ?? 0) > 0),
);
const spanLabel = computed(() => selected.value?.label ?? '打坐到月末');
const breakHint = computed(() => {
  const p = progress.value;
  if (!p) return '';
  if (p.statusHint) return p.statusHint;
  if (p.breakReady) return '资格已足，择地备丹，冲击下一境。';
  if (p.breakStatus.atEnd) return '已至此境之巅，没有下一境可破。';
  return p.statusHint || '本境资格尚未齐备，先补缺口或继续修行。';
});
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
  const option = selected.value;
  if (!option?.enabled) return;
  if (option.id === 'xun') game.dispatch('advance-xun', { n: 1 });
  else if (option.id === 'full') game.dispatch('cultivate-to');
  else if (option.id === 'meditate')
    game.dispatch('meditate', { years: Math.max(1, Math.min(100, Number(years.value) || 1)) });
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
          {{
            progress?.known
              ? progress.progressText
              : `${props.realmName} · 修为 ${props.xiuwei[0]} / ${props.xiuwei[1]}`
          }}
          <template v-if="props.cultivatePrep"> · 破境准备已备</template>
        </p>
      </div>
      <span
        class="cultivate-realm"
        :class="{ ready: breakReady }"
        :title="breakHint"
        data-testid="cultivate-status"
      >
        {{ progress?.statusText || '修行进度待查' }}
      </span>
    </header>
    <div
      class="wd-bar gold cultivate-bar"
      role="progressbar"
      aria-label="破境进度"
      aria-valuemin="0"
      :aria-valuemax="Math.round(progress?.breakNeed || props.breakNeed || 1)"
      :aria-valuenow="Math.round(progress?.xiuweiNow ?? props.xiuweiNow)"
    >
      <i
        class="wd-bar-fill"
        :style="{ '--bar-value': progress?.xiuweiRatio ?? props.xiuweiRatio }"
      ></i>
    </div>
    <div class="cultivate-seg cultivate-seg--four" role="radiogroup" aria-label="修行时长与方式">
      <button
        v-for="s in spans"
        :key="s.id"
        class="cultivate-seg-item"
        :class="{ on: span === s.id, off: !s.enabled }"
        role="radio"
        :aria-checked="span === s.id"
        :aria-disabled="!s.enabled"
        :title="s.enabled ? `${s.hint} ${s.arrival}` : (s.disabledReason ?? s.hint)"
        :data-testid="`cultivate-span-${s.id}`"
        type="button"
        @click="span = s.id"
      >
        <b>{{ s.label }}</b><span>{{
          s.id === 'xun'
            ? '只过时间'
            : s.id === 'month'
              ? '坐满余旬'
              : s.id === 'full'
                ? '遇事即止'
                : '按年行功'
        }}</span>
      </button>
    </div>
    <p class="cultivate-arrival" data-testid="cultivate-arrival">
      <template v-if="selected">
        {{ selected.hint }} <b>{{ selected.arrival }}</b>
      </template>
    </p>
    <p
      v-if="timing?.urgent"
      class="note cultivate-urgent"
      data-testid="cultivate-urgent"
      role="status"
    >
      {{ timing.urgent.label }}：{{ timing.urgent.hint }}
    </p>
    <p
      v-if="selected && !selected.enabled && selected.disabledReason"
      class="note cultivate-disabled-reason"
      data-testid="cultivate-disabled-reason"
    >
      {{ selected.disabledReason }}
    </p>
    <p class="note cultivate-stop-note" data-testid="cultivate-stop-note">
      {{ timing?.stopNote }}
    </p>
    <div class="cultivate-run">
      <button
        class="btn jade cultivate-go wd-press"
        type="button"
        data-testid="cultivate-go"
        :disabled="!selected?.enabled"
        :title="selected?.enabled ? selected.hint : (selected?.disabledReason ?? '当前不可行功')"
        @click="runCultivate"
      >
        {{ btnLabel('btn.act', '行功') }} · {{ spanLabel }}
      </button>
      <button
        class="btn cultivate-break wd-press"
        :class="breakReady ? '' : 'ghost sm'"
        type="button"
        data-testid="open-break"
        :title="breakHint"
        @click="$emit('open-break')"
      >
        {{ btnLabel('btn.breakthrough', '破境')
        }}{{ props.cultivatePrep ? ' · 已备' : breakReady ? '' : ' · 未就绪' }}
      </button>
    </div>
    <details
      v-if="hasBreakGaps"
      class="cultivate-gap"
      data-testid="cultivate-gap"
      :open="progress?.resourceFull && breakBlocked.length > 0 ? true : undefined"
    >
      <summary>查看破境缺口与可行来源</summary>
      <p v-if="progress?.statusHint" class="cultivate-gap-hint" data-testid="cultivate-gap-hint">
        {{ progress.statusHint }}
      </p>
      <ul v-if="breakBlocked.length" class="cultivate-gate-list">
        <li
          v-for="row in breakBlocked"
          :key="row.id"
          :data-testid="`cultivate-gate-${row.id.replace(':', '-')}`"
        >
          <b>{{ row.label }}</b>：{{ row.text }}
          <span class="cultivate-gate-source">可行来源：{{ row.hint }}</span>
        </li>
      </ul>
      <p
        v-else-if="progress && !progress.breakReady && !progress.resourceFull"
        class="cultivate-gap-hint"
        data-testid="cultivate-resource-gap"
      >
        <template v-for="line in progress.lines" :key="line.line">
          <span v-if="!line.full && !line.atEnd">
            {{ line.label }}仍差
            {{ Math.max(0, Math.ceil(line.need - line.current)).toLocaleString('zh-CN') }}；{{
              line.line === 'shen'
                ? '显圣、庙会、施香可聚香火'
                : '静候不打坐不得修为，可选「打坐到月末」或「坐至境满」'
            }}
          </span>
        </template>
      </p>
      <p class="cultivate-gap-foot">行动前先看上方到达时间与停点；先备战或补缺，再回原目标。</p>
    </details>
    <p
      v-if="timing?.urgent && span === 'meditate'"
      class="note"
      data-testid="cultivate-meditate-wait"
    >
      长闭关已暂避急事。先把「{{ timing.urgent.label }}」办完，或改选不会越过急事的短行动。
    </p>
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
          data-testid="seal-years"
        />
        <span>年</span>
        <button
          class="btn ghost sm"
          type="button"
          data-testid="cultivate-meditate"
          :disabled="!timing?.options.find((item) => item.id === 'meditate')?.enabled"
          :title="
            timing?.options.find((item) => item.id === 'meditate')?.disabledReason ??
            '以年为单位行功'
          "
          @click="game.dispatch('meditate', { years: Number(years) })"
        >
          {{ btnLabel('btn.seclude', '闭关') }}
        </button>
      </span>
      <p class="note cultivate-tip">{{ timing?.stopNote }}</p>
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
.cultivate-seg--four {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  max-width: 360px;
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
.cultivate-seg-item.off {
  cursor: not-allowed;
  opacity: 0.55;
}
.cultivate-arrival {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.cultivate-arrival b {
  color: var(--jade-deep);
  font-weight: 600;
}
.cultivate-urgent {
  margin: 0;
  padding: 5px 8px;
  border: 1px solid color-mix(in srgb, var(--gold) 45%, transparent);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 8%, transparent);
  color: var(--ink);
}
.cultivate-disabled-reason,
.cultivate-stop-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
}
.cultivate-gap {
  padding: 6px 9px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 70%, transparent);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}
.cultivate-gap summary {
  cursor: pointer;
  color: var(--jade-deep);
  font-weight: 600;
}
.cultivate-gap-hint,
.cultivate-gap-foot {
  margin: 5px 0 0;
}
.cultivate-gate-list {
  display: grid;
  gap: 4px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.cultivate-gate-list li {
  padding: 5px 7px;
  border-left: 2px solid color-mix(in srgb, var(--gold) 60%, transparent);
  background: var(--panel-surface);
  color: var(--ink);
}
.cultivate-gate-source {
  display: block;
  color: var(--muted);
}
.cultivate-go:disabled,
.cultivate-break:disabled,
.cultivate-meditate:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.cultivate-card .btn:disabled {
  transform: none;
  box-shadow: none;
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
