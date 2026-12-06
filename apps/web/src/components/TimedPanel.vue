<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { timedEventInfo, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import InkIcon from './InkIcon.vue';
import SceneImage from './SceneImage.vue';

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
    <header class="tp-anchor panel">
      <span class="tp-anchor-mark" aria-hidden="true">
        <InkIcon name="season" :size="26" />
      </span>
      <div>
        <h2>时限 · 有约在即</h2>
        <p class="note">故人生辰、宗门大比、遗迹开启、旧仇约期与疫病济世，各有月份与条件。</p>
      </div>
    </header>
    <SceneImage asset-key="front_ui_timed" alt="时限事件" class="tp-banner" eager />
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <template v-if="event">
      <section class="tp-card wd-section">
        <header class="tp-title wd-section-head">
          <div class="wd-section-heading">
            <h3>{{ event.name }}</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge gold">本月之内</span>
          </div>
        </header>
        <div class="wd-section-body">
          <p>{{ event.description }}</p>
          <p v-if="Number(stats.sense ?? 0) >= 13 && event.secret" class="tp-secret note">
            {{ event.secret }}
          </p>
          <p v-if="Number(stats.insight ?? 0) >= 13 && event.insightHint" class="tp-warning err">
            {{ event.insightHint }}
          </p>
          <div class="tp-actions wd-actionbar-actions">
            <button
              type="button"
              class="btn"
              :disabled="game.phase !== 'play' || stones < event.cost"
              @click="run('do_tmgo')"
            >
              赴约 · {{ event.cost ? `${event.cost} 石 · ` : '' }}占一旬
            </button>
            <button
              v-if="event.canRush"
              type="button"
              class="btn ghost"
              :disabled="game.phase !== 'play' || stones < event.cost"
              @click="run('do_tmrush')"
            >
              连夜赶路 · 不占旬 · 气血 −8
            </button>
            <button
              v-if="event.canFate"
              type="button"
              class="btn ghost"
              :disabled="game.phase !== 'play' || stones < (event.fateCost ?? 0)"
              @click="run('do_tmfate')"
            >
              {{ event.fateLabel }} · {{ event.fateCost ?? 0 }} 石 · 占一旬
            </button>
            <button
              type="button"
              class="btn danger"
              :disabled="game.phase !== 'play'"
              @click="run('do_tmskip')"
            >
              不去
            </button>
          </div>
          <small class="note">{{ event.missNote }}</small>
        </div>
      </section>
    </template>
    <div v-else class="tp-empty empty">
      <b>眼下无事催逼</b>
      <p>且按自己的步调修行。</p>
    </div>
  </section>
</template>

<style scoped>
.timed-panel {
  min-width: 0;
}
.tp-banner {
  margin-top: 12px;
}
.tp-anchor {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}
.tp-anchor-mark {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
}
.tp-anchor h2,
.tp-card h3 {
  margin: 0;
}
.tp-anchor p,
.tp-card p,
.tp-empty p {
  margin: 4px 0 0;
}
.tp-card {
  margin-top: 16px;
}
.wd-section-head {
  align-items: center;
  flex-wrap: wrap;
}
.wd-section-heading {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.wd-section-head-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.wd-section-body {
  padding: 14px 16px 16px;
}
.tp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}
.tp-empty {
  margin-top: 16px;
}
.tp-empty p {
  margin-bottom: 0;
}
@media (max-width: 560px) {
  .tp-anchor {
    align-items: flex-start;
    padding: 12px;
  }
  .wd-section-body {
    padding: 12px;
  }
}
@media (pointer: coarse) {
  .tp-actions button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .timed-panel,
  .timed-panel .panel,
  .timed-panel .btn {
    animation: none;
    transition: none;
  }
}
</style>
