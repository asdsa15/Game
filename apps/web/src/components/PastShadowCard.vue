<script setup lang="ts">
/**
 * 前世留影（Feat-5C）：只读 `flags.pastShadow`，切磋走 do_shadow。
 * 留影来自 WDS2 存档码的摘要，不复制旧档资源；胜利只留道痕。
 */
import { computed, ref } from 'vue';
import { pastShadowOf, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const showCodex = ref(false);
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const shadow = computed(() => pastShadowOf(legacy.value));
const won = computed(() => Boolean((legacy.value.flags as Record<string, unknown>)?.shadowWon));
const canAct = computed(
  () =>
    game.phase === 'play' &&
    (WORLD_ACTIONS as readonly string[]).includes('do_shadow') &&
    !!shadow.value,
);

function spar(): void {
  if (!canAct.value) return;
  game.dispatch('world-action', { name: 'do_shadow', args: ['spar'] });
}
</script>

<template>
  <section v-if="shadow" class="past-shadow" data-testid="past-shadow" aria-label="前世留影">
    <header class="ps-head">
      <div>
        <span class="eyebrow">前世留影</span>
        <h3>{{ shadow.name }}</h3>
      </div>
      <span v-if="won" class="ps-won" data-testid="past-shadow-won">已胜</span>
    </header>
    <p class="ps-meta">{{ shadow.realmName }} · 留影战力 {{ shadow.power }}</p>
    <p class="ps-note">旧档只留下这一道影子。切磋胜出可得悟性与声望，不搬旧档资源。</p>
    <p v-if="showCodex" class="ps-codex" data-testid="past-shadow-codex">
      招谱复盘：{{ shadow.realmName }}境留影 · 战力 {{ shadow.power }} · 惯用起手「直取 / 本命护身 /
      收势反击」
    </p>
    <div class="ps-actions">
      <button
        type="button"
        class="btn sm"
        data-testid="past-shadow-spar"
        :disabled="!canAct"
        @click="spar"
      >
        与前世留影切磋
      </button>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="past-shadow-codex-toggle"
        @click="showCodex = !showCodex"
      >
        {{ showCodex ? '收起招谱' : '招谱复盘' }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.past-shadow {
  display: grid;
  gap: 5px;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--gold) 32%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 5%, var(--panel-surface));
}
.ps-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.ps-head h3 {
  margin: 2px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 17px;
  font-weight: 500;
  letter-spacing: 2px;
}
.ps-won {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, transparent);
  border-radius: 999px;
  color: var(--jade);
  font-size: 11px;
}
.ps-meta {
  margin: 0;
  color: var(--gold);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.ps-note {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
.ps-actions {
  margin-top: 4px;
}
</style>
