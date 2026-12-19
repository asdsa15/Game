<script setup lang="ts">
/** 垂死卡（原 PlayView 内联）：最后一次选择，命令仍走 core。 */
import { computed } from 'vue';
import SceneImage from '../../components/SceneImage.vue';
import { useGame } from '../../stores/game';

const props = defineProps<{ deathReason: string }>();

const game = useGame();

/** 死因优先取已落盘的 deathReason，其次取进入濒死时的提示标题。 */
const reason = computed(() => {
  if (props.deathReason) return props.deathReason;
  const prompt = game.prompt;
  if (prompt && prompt.promptId === 'dying' && prompt.title) return prompt.title;
  return '道消身殒，此生已至尽头。';
});

function choose(choice: 'stand' | 'close'): void {
  const ok = game.dispatch('world-action', { name: 'do_die', args: [choice] });
  // 濒死提示由本卡承接，选择后收起，避免残留在结局页之上。
  if (ok) game.closePrompt();
}
</script>

<template>
  <section
    class="dying-card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="dying-title"
    data-testid="dying-card"
  >
    <div class="scene-backdrop" aria-hidden="true">
      <SceneImage asset-key="dying" alt="油尽灯枯" eager />
    </div>
    <div class="dying-inner">
      <span class="eyebrow">油尽灯枯</span>
      <h2 id="dying-title">最后一息</h2>
      <p class="dying-reason">{{ reason }}</p>
      <p class="note">你还有一次选择：强撑得返，或就此闭目。</p>
      <div class="dying-choices">
        <button
          class="dying-choice"
          type="button"
          data-testid="dying-stand"
          @click="choose('stand')"
        >
          <b>最后一搏</b>
          <span>搏一线生机：或强撑得返（气血仅余 1），或道消身殒。</span>
        </button>
        <button
          class="dying-choice ghost"
          type="button"
          data-testid="dying-close"
          @click="choose('close')"
        >
          <b>闭目</b>
          <span>就此落幕：此生终结，进入结局，可刻下道痕留给下一世。</span>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dying-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  flex: 1;
  display: grid;
  place-items: center;
  width: 100%;
  min-height: calc(100dvh - 24px);
  margin: 0;
  padding: 48px 24px;
  text-align: center;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card, 10px);
  background: var(--paper);
}
.dying-inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(680px, 100%);
  min-width: 0;
}
.dying-card h2 {
  margin: 8px 0 14px;
  color: var(--strong);
  font-size: 32px;
  letter-spacing: 8px;
}
.dying-reason {
  width: 100%;
  max-height: 28vh;
  overflow-y: auto;
  margin: 0 0 8px;
  color: var(--ink);
  font-size: 16px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
.dying-card .note {
  margin: 0 0 18px;
  color: var(--muted);
  font-size: 13px;
}
.scene-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.5;
  pointer-events: none;
}
.scene-backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--paper) 62%, transparent),
    color-mix(in srgb, var(--paper) 86%, transparent)
  );
}
.scene-backdrop :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.scene-backdrop :deep(img) {
  object-position: center;
}
.dying-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  width: 100%;
  justify-content: center;
}
.dying-choice {
  flex: 1 1 240px;
  display: grid;
  gap: 6px;
  min-height: 76px;
  padding: 14px 16px;
  text-align: left;
  border: 1px solid var(--gold);
  border-radius: 8px;
  background: var(--panel-surface);
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 160ms ease,
    transform 120ms ease;
}
.dying-choice:hover {
  border-color: var(--gold-bright);
  transform: translateY(-1px);
}
.dying-choice:focus-visible {
  outline: 2px solid var(--gold-bright);
  outline-offset: 2px;
}
.dying-choice.ghost {
  border-color: var(--edge);
  background: color-mix(in srgb, var(--panel-surface) 88%, transparent);
}
.dying-choice b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 18px;
  font-weight: 500;
  letter-spacing: 2px;
}
.dying-choice span {
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.6;
}
@media (max-width: 720px) {
  .dying-card {
    min-height: calc(100dvh - 12px);
    padding: 32px 16px;
  }
  .dying-card h2 {
    font-size: 27px;
    letter-spacing: 5px;
  }
  .dying-choice {
    flex: 1 1 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dying-choice {
    transition: none;
  }
}
</style>
