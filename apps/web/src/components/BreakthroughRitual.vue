<script setup lang="ts">
/**
 * 破境 / 飞升仪式正文（布局方案 L11 + 审美方案 S23 深底仪式页）。
 *
 * 嵌在 GameModal 的 ritual 变体内（S23：弹窗已是固定深色组），这里只出大字结果 + 诗句 + 主按钮。
 * 颜色一律用 --ritual-* 固定深色组令牌，不引用随主题翻转的 --ink/--jade-deep/--strong。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import SceneImage from './SceneImage.vue';
import { useGame } from '../stores/game';
import type { SceneAssetKey } from '../scene-assets';

const game = useGame();

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const payload = computed(() =>
  record(game.prompt?.promptId === 'break-result' ? game.prompt.payload : null),
);
const mode = computed(() => String(payload.value.mode ?? 'xian'));
const settlePath = ref<'xian' | 'shen'>(payload.value.mode === 'shen' ? 'shen' : 'xian');
const isShenSettle = computed(() => mode.value === 'shen' || settlePath.value === 'shen');
const isAscend = computed(() => String(payload.value.title ?? '').includes('道胎'));
const BREAK_SCENES = {
  foundation: 'front_moment_break_foundation',
  trib: 'front_moment_break_trib',
  settle: 'front_moment_break_settle',
} as const;
const breakPhase = computed<keyof typeof BREAK_SCENES>(() => {
  const raw = String(payload.value.phase ?? '');
  if (raw === 'foundation' || raw === 'trib' || raw === 'settle') return raw;
  return payload.value.fail ? 'trib' : 'settle';
});
const breakScene = computed(() => BREAK_SCENES[breakPhase.value]);
const destinies = Array.isArray(CONTENT.BREAK_DESTINY)
  ? (CONTENT.BREAK_DESTINY as Record<string, unknown>[])
  : [];
/** 本大境已定的道果（内核按大境记录，前端只读出来置灰）。 */
const picked = computed(() => {
  const cultivate = record(game.state?.domains.cultivate);
  const ritual = record(cultivate.breakRitual);
  const realm = num(mode.value === 'shen' ? cultivate.pillar : cultivate.xRealm);
  const picks = Array.isArray(ritual.destinies) ? ritual.destinies : [];
  const hit = picks.find(
    (item) =>
      item && typeof item === 'object' && num((item as Record<string, unknown>).realm) === realm,
  );
  return hit ? String((hit as Record<string, unknown>).id ?? '') : '';
});
const chosen = ref('');
const destinyArt = (row: Record<string, unknown>): SceneAssetKey =>
  String(row.art) as SceneAssetKey;
function chooseDestiny(id: string): void {
  if (chosen.value || picked.value) return;
  chosen.value = id;
  game.dispatch('world-action', {
    name: 'do_breakdestiny',
    args: isShenSettle.value ? [id, 'shen'] : [id],
  });
}
const subtitle = computed(() => String(payload.value.sub ?? ''));
const poem = computed(() => String(payload.value.poem ?? ''));
const lifeGain = computed(() => num(payload.value.life));
const stepLabels = computed(() =>
  isShenSettle.value ? ['立愿', '显圣', '受敕'] : ['立基', '渡劫', '定境'],
);
const stepIndex = computed(() =>
  breakPhase.value === 'foundation' ? 0 : breakPhase.value === 'trib' ? 1 : 2,
);
const phaseLabel = computed(() => stepLabels.value[stepIndex.value] ?? '定境');
const pathLabel = computed(() =>
  isAscend.value ? '飞升' : isShenSettle.value ? '神道受敕' : '仙道破境',
);
</script>

<template>
  <div class="ritual-body">
    <!-- 灵窍大圆叠印于暗调破境景图之上，避免圆框与横图纵向堆叠。 -->
    <div class="ritual-hero">
      <SceneImage :asset-key="breakScene" alt="" class="ritual-body__art" />
      <div class="ritual-hero__veil" aria-hidden="true" />
      <div class="ritual-body__dantian" aria-hidden="true">
        <SceneImage asset-key="front_ritual_dantian" alt="" eager />
      </div>
      <span class="ritual-body__eyebrow">
        {{ isAscend ? '飞升' : isShenSettle ? '受敕' : '破境' }}
      </span>
    </div>

    <p v-if="subtitle" class="ritual-body__subtitle">{{ subtitle }}</p>
    <p v-if="poem" class="ritual-body__poem">{{ poem }}</p>

    <ol class="ritual-steps" aria-label="破境阶段">
      <li
        v-for="(label, idx) in stepLabels"
        :key="label"
        class="ritual-step"
        :class="{ done: idx < stepIndex, current: idx === stepIndex }"
      >
        <span class="ritual-step-dot">{{ idx < stepIndex ? '✓' : idx + 1 }}</span>
        <span class="ritual-step-label">{{ label }}</span>
      </li>
    </ol>

    <dl class="ritual-metrics">
      <div>
        <dt>道途</dt>
        <dd>{{ pathLabel }}</dd>
      </div>
      <div>
        <dt>寿元上限</dt>
        <dd class="ritual-metric-hero">
          {{ lifeGain > 0 ? `+${Math.round(lifeGain)}` : '已稳固' }}
        </dd>
      </div>
      <div>
        <dt>当前阶段</dt>
        <dd>{{ phaseLabel }}</dd>
      </div>
    </dl>

    <div v-if="breakPhase === 'settle' && destinies.length" class="ritual-body__destiny">
      <div v-if="mode === 'both' && !picked && !chosen" class="ritual-body__path-switch">
        <button
          type="button"
          class="wd-chip"
          :class="{ on: settlePath === 'xian' }"
          data-testid="settle-path-xian"
          @click="settlePath = 'xian'"
        >
          仙道定境
        </button>
        <button
          type="button"
          class="wd-chip"
          :class="{ on: settlePath === 'shen' }"
          data-testid="settle-path-shen"
          @click="settlePath = 'shen'"
        >
          神道受敕（神性 +5）
        </button>
      </div>
      <p class="ritual-body__destiny-title">
        {{ picked ? '道果已定' : isShenSettle ? '受敕择果' : '择一道果' }}
      </p>
      <div class="ritual-body__destiny-grid">
        <button
          v-for="row in destinies"
          :key="String(row.id)"
          type="button"
          class="ritual-body__destiny-card"
          :class="{ on: (chosen || picked) === String(row.id) }"
          :disabled="!!chosen || !!picked"
          :data-testid="`destiny-${String(row.id)}`"
          @click="chooseDestiny(String(row.id))"
        >
          <SceneImage :asset-key="destinyArt(row)" alt="" />
          <b>{{ isShenSettle ? (row.shenName ?? row.name) : row.name }}</b>
          <small>{{ isShenSettle ? (row.shenDesc ?? row.effect) : row.effect }}</small>
        </button>
      </div>
    </div>

    <button
      class="btn ritual-body__action"
      data-testid="ritual-continue"
      @click="game.dispatch('continue-after-break')"
    >
      {{ isAscend ? '踏入新境' : '继续修行' }}
    </button>
  </div>
</template>

<style scoped>
.ritual-body {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 6px 4px 2px;
  text-align: center;
}
.ritual-hero {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 12px;
  width: 100%;
  padding: 22px 12px 14px;
  overflow: hidden;
  border: 1px solid var(--ritual-edge);
  border-radius: 10px;
  background: var(--ritual-surface);
}
.ritual-hero__veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 50% 44%,
    color-mix(in srgb, var(--ritual-bg) 28%, transparent),
    color-mix(in srgb, var(--ritual-bg) 88%, transparent) 82%
  );
}
.ritual-body__dantian {
  position: relative;
  z-index: 1;
  width: clamp(148px, 34vw, 184px);
  aspect-ratio: 1;
  border-radius: 50%;
  overflow: hidden;
  border: 1.5px solid color-mix(in srgb, var(--ritual-num) 72%, transparent);
  box-shadow:
    0 0 0 6px color-mix(in srgb, var(--ritual-num) 15%, transparent),
    0 0 36px color-mix(in srgb, var(--ritual-num) 22%, transparent);
}
.ritual-body__dantian::before {
  content: '';
  position: absolute;
  inset: 5px;
  z-index: 2;
  border: 1px solid color-mix(in srgb, var(--ritual-num) 38%, transparent);
  border-radius: 50%;
  pointer-events: none;
}
.ritual-body__dantian :deep(.scene-image) {
  height: 100%;
  border: 0;
  background: var(--ritual-bg);
}
.ritual-body__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  opacity: 0.28;
  pointer-events: none;
}
.ritual-body__art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 42%;
}
.ritual-body__eyebrow {
  position: relative;
  z-index: 1;
  padding: 3px 14px;
  border: 1px solid var(--ritual-edge);
  border-radius: 999px;
  background: color-mix(in srgb, var(--ritual-bg) 76%, transparent);
  color: var(--ritual-num);
  font-size: 11px;
  letter-spacing: 4px;
}
.ritual-body__subtitle {
  margin: 2px 0 0;
  color: var(--ritual-num);
  font-family: var(--font-title);
  font-size: clamp(22px, 6vw, 30px);
  font-weight: 400;
  letter-spacing: 6px;
  line-height: 1.2;
}
.ritual-body__poem {
  margin: 4px 0 0;
  color: color-mix(in srgb, var(--ritual-num) 72%, transparent);
  font-size: 14px;
  line-height: 2;
  white-space: pre-line;
}
.ritual-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
  max-width: 380px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}
.ritual-step {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 4px;
  color: color-mix(in srgb, var(--ritual-num) 52%, transparent);
  font-size: 11.5px;
}
.ritual-step:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 12px;
  left: calc(50% + 14px);
  right: calc(-50% + 14px);
  border-top: 1px dashed color-mix(in srgb, var(--ritual-num) 35%, transparent);
}
.ritual-step-dot {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid color-mix(in srgb, var(--ritual-num) 40%, transparent);
  border-radius: 50%;
  background: var(--ritual-bg);
  font-size: 11px;
}
.ritual-step.done,
.ritual-step.current {
  color: var(--ritual-num);
}
.ritual-step.current .ritual-step-dot {
  border-color: var(--ritual-num);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ritual-num) 18%, transparent);
}
.ritual-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
  max-width: 420px;
  margin: 2px 0 0;
}
.ritual-metrics > div {
  padding: 8px 6px;
  border: 1px solid var(--ritual-edge);
  border-radius: 6px;
  background: color-mix(in srgb, var(--ritual-num) 5%, transparent);
}
.ritual-metrics dt {
  color: color-mix(in srgb, var(--ritual-num) 65%, transparent);
  font-size: 11px;
}
.ritual-metrics dd {
  margin: 3px 0 0;
  color: var(--ritual-num);
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 1px;
}
.ritual-metric-hero {
  font-size: 18px !important;
  font-weight: 700;
}
.ritual-body__destiny {
  width: 100%;
  margin-top: 4px;
}
.ritual-body__destiny-title {
  margin: 0 0 8px;
  color: color-mix(in srgb, var(--ritual-num) 70%, transparent);
  font-size: 12px;
  letter-spacing: 3px;
}
.ritual-body__path-switch {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.ritual-body__destiny-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.ritual-body__destiny-card {
  display: grid;
  gap: 4px;
  padding: 6px;
  border: 1px solid var(--ritual-edge);
  border-radius: 6px;
  background: transparent;
  color: color-mix(in srgb, var(--ritual-num) 82%, transparent);
  cursor: pointer;
}
.ritual-body__destiny-card.on {
  border-color: var(--ritual-num);
}
.ritual-body__destiny-card:disabled {
  opacity: 0.55;
  cursor: default;
}
.ritual-body__destiny-card :deep(img) {
  border-radius: 4px;
}
.ritual-body__destiny-card b {
  color: var(--ritual-num);
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 2px;
}
.ritual-body__destiny-card small {
  font-size: 11px;
  line-height: 1.5;
}
.ritual-body__action {
  margin-top: 8px;
  width: 100%;
  max-width: 360px;
  min-height: 48px;
  border: 1px solid color-mix(in srgb, var(--ritual-num) 60%, transparent);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 4px;
}
@media (prefers-reduced-motion: reduce) {
  .ritual-body__action {
    transition: none;
  }
}
</style>
