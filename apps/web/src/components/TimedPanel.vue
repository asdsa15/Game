<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { timedEventInfo, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const event = computed(() => timedEventInfo(legacy.value, CONTENT));
const stats = computed(() =>
  legacy.value.stats && typeof legacy.value.stats === 'object'
    ? (legacy.value.stats as Record<string, unknown>)
    : {},
);
const stones = computed(() => Number(legacy.value.stones ?? 0));

function run(name: 'do_tmgo' | 'do_tmrush' | 'do_tmfate' | 'do_tmskip'): void {
  if (game.phase !== 'play' || !(WORLD_ACTIONS as readonly string[]).includes(name)) return;
  game.dispatch('world-action', { name, args: [] });
}
</script>

<template>
  <section class="timed-panel" aria-label="时限事件面板">
    <header>
      <h2>时限 · 有约在即</h2>
      <p>故人生辰、宗门大比、遗迹开启、旧仇约期与疫病济世，各有月份与条件。</p>
    </header>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <template v-if="event">
      <article class="tp-card">
        <div class="tp-title">
          <h3>{{ event.name }}</h3>
          <span>本月之内</span>
        </div>
        <p>{{ event.description }}</p>
        <p v-if="Number(stats.sense ?? 0) >= 13 && event.secret" class="tp-secret">
          {{ event.secret }}
        </p>
        <p v-if="Number(stats.insight ?? 0) >= 13 && event.insightHint" class="tp-warning">
          {{ event.insightHint }}
        </p>
        <div class="tp-actions">
          <button
            type="button"
            :disabled="game.phase !== 'play' || stones < event.cost"
            @click="run('do_tmgo')"
          >
            赴约 · {{ event.cost ? `${event.cost} 石 · ` : '' }}占一旬
          </button>
          <button
            v-if="event.canRush"
            type="button"
            :disabled="game.phase !== 'play' || stones < event.cost"
            @click="run('do_tmrush')"
          >
            连夜赶路 · 不占旬 · 气血 −8
          </button>
          <button
            v-if="event.canFate"
            type="button"
            :disabled="game.phase !== 'play' || stones < (event.fateCost ?? 0)"
            @click="run('do_tmfate')"
          >
            {{ event.fateLabel }} · {{ event.fateCost ?? 0 }} 石 · 占一旬
          </button>
          <button
            type="button"
            class="danger"
            :disabled="game.phase !== 'play'"
            @click="run('do_tmskip')"
          >
            不去
          </button>
        </div>
        <small>{{ event.missNote }}</small>
      </article>
    </template>
    <div v-else class="tp-empty">
      <b>眼下没有等着的事。</b>
      <p>满足条件后，月结会挂起当月约期；错过不卡主线，但关系与资源会留下后果。</p>
    </div>
  </section>
</template>

<style scoped>
.timed-panel {
  min-width: 0;
  color: var(--ink);
}
.timed-panel h2,
.timed-panel h3 {
  margin: 0;
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.timed-panel header p,
.tp-card p,
.tp-empty p {
  line-height: 1.75;
  color: var(--muted);
}
.tp-card,
.tp-empty {
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.tp-title {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
}
.tp-title span {
  color: var(--muted);
  font-size: 12px;
}
.tp-secret {
  color: var(--jade-deep) !important;
}
.tp-warning {
  color: var(--cinnabar) !important;
}
.tp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}
.tp-actions button {
  font: inherit;
  padding: 7px 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fffdf8;
  color: var(--ink);
  cursor: pointer;
}
.tp-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.tp-actions .danger {
  color: var(--cinnabar);
}
.tp-card small {
  color: var(--muted);
}
</style>
