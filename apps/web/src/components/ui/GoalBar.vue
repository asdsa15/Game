<script setup lang="ts">
/**
 * 目标条（UI-1 吸底可折叠条）：全局唯一的目标主展示位。
 *
 * 只消费 core `deriveGoal()` 已算好的结果（文案 / CTA 文案 / 提示），不在这里推导规则、
 * 不读 store、不判断该做什么——目标优先级只有一个真源（`packages/core/src/rules/goal.ts`）。
 *
 * 保留 `.wd-goal` 类名与全部 `goal-bar*` testid。
 */
import { ref } from 'vue';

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

const emit = defineEmits<{ follow: [] }>();
const expanded = ref(false);
</script>

<template>
  <div class="wd-goal wd-goalbar" :class="{ 'is-expanded': expanded }" data-testid="goal-bar">
    <div v-if="expanded" class="wd-goalbar-drawer" role="region" aria-label="目标详情">
      <div class="wd-goalbar-drawer-head">
        <span class="wd-goal-eyebrow">当前目标</span>
        <span v-if="hint" class="wd-goalbar-drawer-hint">落点：{{ hint }}</span>
      </div>
      <p class="wd-goalbar-drawer-text">{{ text }}</p>
      <div class="wd-goalbar-drawer-foot">
        <span v-if="claimable > 0" class="wd-goalbar-chip">可领委托 {{ claimable }} 项</span>
        <span v-else class="wd-goalbar-drawer-note">点击前往直达对应页签</span>
        <button
          v-if="canFollow"
          class="btn ghost sm goal-cta"
          type="button"
          @click="emit('follow')"
        >
          {{ cta }}<i aria-hidden="true">→</i>
        </button>
      </div>
    </div>

    <span class="wd-goal-eyebrow wd-goalbar-eyebrow" aria-hidden="true">⚑ 目标</span>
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
      @click="emit('follow')"
    >
      {{ cta }}<i aria-hidden="true">→</i>
    </button>
    <button
      class="wd-goalbar-toggle"
      type="button"
      data-testid="goal-bar-toggle"
      :aria-expanded="expanded"
      :aria-label="expanded ? '收起目标详情' : '展开目标详情'"
      @click="expanded = !expanded"
    >
      {{ expanded ? '∧' : '∨' }}
    </button>
  </div>
</template>

<style scoped>
/* 吸底暖宣黄单行条：文案单行截断，点击右侧 ∨ 向上展开详情抽屉。 */
.wd-goal.wd-goalbar {
  position: relative;
  display: flex;
  flex: none;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  width: 100%;
  max-width: none;
  min-height: 44px;
  padding: 4px 12px;
  border: 1px solid var(--gold-dim);
  border-radius: 10px;
  background: color-mix(in srgb, var(--gold) 15%, var(--paper));
  box-shadow: 0 -2px 10px color-mix(in srgb, var(--ink) 5%, transparent);
}

.wd-goalbar-eyebrow {
  flex: none;
  color: var(--jade-deep);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 1px;
}

.wd-goalbar-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--strong);
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wd-goalbar-hint {
  flex: none;
  max-width: 28%;
  overflow: hidden;
  color: var(--muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 窄屏先牺牲提示，保目标文案、可领与 CTA。 */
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
  min-height: 26px;
  padding: 2px 10px;
}

.wd-goalbar-toggle {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper) 80%, transparent);
  color: var(--muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.wd-goalbar-toggle:hover {
  color: var(--strong);
  border-color: var(--gold-dim);
}

.wd-goalbar-drawer {
  position: absolute;
  right: 0;
  bottom: 100%;
  left: 0;
  z-index: 30;
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-top: 1px solid var(--gold-dim);
  border-bottom: 1px solid var(--edge-faint);
  background: color-mix(in srgb, var(--paper) 96%, var(--gold) 4%);
  box-shadow: 0 -8px 24px color-mix(in srgb, var(--ink) 12%, transparent);
}

.wd-goalbar-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.wd-goalbar-drawer-hint,
.wd-goalbar-drawer-note {
  color: var(--muted);
  font-size: 12px;
}

.wd-goalbar-drawer-text {
  margin: 0;
  color: var(--strong);
  font-size: 13.5px;
  line-height: 1.5;
}

.wd-goalbar-drawer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

@media (max-width: 720px) {
  .wd-goalbar {
    gap: 6px;
    padding: 4px 10px;
  }

  .wd-goalbar-hint,
  .wd-goalbar-chip {
    display: none;
  }
}
</style>
