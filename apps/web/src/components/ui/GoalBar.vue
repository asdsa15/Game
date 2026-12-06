<script setup lang="ts">
/**
 * 目标条（L2）：全局唯一的目标主展示位。
 *
 * 只消费 core `deriveGoal()` 已算好的结果（文案 / CTA 文案 / 提示），不在这里推导规则、
 * 不读 store、不判断该做什么——目标优先级只有一个真源（`packages/core/src/rules/goal.ts`）。
 *
 * 保留 `.wd-goal` 类名：它此前是顶栏目标段的样式钩子，e2e 与 play-view.css 都按它定位。
 */
withDefaults(
  defineProps<{
    text: string;
    cta: string;
    hint?: string;
    canFollow?: boolean;
    /** 可领取的委托数（F19）；0 时不渲染 chip。 */
    claimable?: number;
  }>(),
  { hint: '', canFollow: false, claimable: 0 },
);

defineEmits<{ follow: [] }>();
</script>

<template>
  <div class="wd-goal wd-goalbar" data-testid="goal-bar">
    <span class="wd-goal-eyebrow wd-goalbar-eyebrow">当前目标</span>
    <strong class="wd-goal-text wd-goalbar-text" data-testid="goal-bar-text">{{ text }}</strong>
    <span v-if="hint" class="wd-goalbar-hint" data-testid="goal-bar-hint">{{ hint }}</span>
    <!-- F19：可领委托数并进同一条，不再另造第二条常驻栏。 -->
    <span v-if="claimable > 0" class="wd-goalbar-chip" data-testid="goal-bar-claimable"
      >可领 {{ claimable }}</span
    >
    <button
      v-if="canFollow"
      class="btn ghost sm goal-cta"
      type="button"
      data-testid="goal-bar-cta"
      @click="$emit('follow')"
    >
      {{ cta }}<i aria-hidden="true">→</i>
    </button>
  </div>
</template>

<style scoped>
/* 单行优先：文案截断、提示可让位，任何断点都不许换行把顶栏撑高。 */
.wd-goalbar {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  padding: 3px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper2) 72%, transparent);
}
.wd-goalbar-eyebrow {
  flex: none;
  font-size: 11px;
  letter-spacing: 1px;
}
.wd-goalbar-text {
  flex: 0 1 auto;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 600;
}
.wd-goalbar-hint {
  flex: none;
  max-width: 40%;
  overflow: hidden;
  color: var(--muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 窄屏先牺牲提示与 chip，保目标文案与 CTA。 */
.wd-goalbar-chip {
  flex: none;
  padding: 1px 7px;
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--cinnabar);
  border: 1px solid color-mix(in srgb, var(--cinnabar) 45%, transparent);
  border-radius: 999px;
}
.wd-goalbar :deep(.goal-cta),
.wd-goalbar .goal-cta {
  flex: none;
}
@media (max-width: 720px) {
  .wd-goalbar-hint,
  .wd-goalbar-chip {
    display: none;
  }
}
</style>
