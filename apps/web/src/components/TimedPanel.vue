<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { timedEventInfo, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import SceneImage from './SceneImage.vue';

const eventCues = ['故人生辰', '宗门大比', '遗迹开启', '旧仇约期', '疫病济世'] as const;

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
  <section class="timed-panel play-split" aria-label="时限事件面板">
    <aside class="play-split-stage tm-stage">
      <SceneImage
        asset-key="front_ui_timed"
        alt="时限事件"
        class="play-stage-bg tm-stage-bg"
        eager
      />
      <div class="play-stage-scrim tm-stage-scrim" aria-hidden="true"></div>
      <div class="play-stage-top">
        <span class="play-frosted tm-stage-pill">
          {{ event ? '本月有约' : '暂无急事' }}
        </span>
      </div>
      <div class="play-stage-bottom tm-stage-foot">
        <h2>时限 · 有约在即</h2>
        <p>故人生辰、宗门大比、遗迹开启、旧仇约期与疫病济世，各有月份与条件。</p>
      </div>
    </aside>

    <div class="play-split-pane">
      <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

      <section v-if="event" class="play-card tm-card">
        <div class="play-kicker">
          <h3>{{ event.name }}</h3>
          <span class="wd-badge gold">本月之内</span>
        </div>
        <p class="tm-desc">{{ event.description }}</p>
        <p v-if="Number(stats.sense ?? 0) >= 13 && event.secret" class="tm-secret note">
          {{ event.secret }}
        </p>
        <p v-if="Number(stats.insight ?? 0) >= 13 && event.insightHint" class="tm-warning err">
          {{ event.insightHint }}
        </p>
        <div class="tm-actions">
          <button
            type="button"
            class="btn tm-btn"
            :disabled="game.phase !== 'play' || stones < event.cost"
            @click="run('do_tmgo')"
          >
            赴约 · {{ event.cost ? `${event.cost} 石 · ` : '' }}占一旬
          </button>
          <button
            v-if="event.canRush"
            type="button"
            class="btn ghost tm-btn"
            :disabled="game.phase !== 'play' || stones < event.cost"
            @click="run('do_tmrush')"
          >
            连夜赶路 · 不占旬 · 气血 −8
          </button>
          <button
            v-if="event.canFate"
            type="button"
            class="btn ghost tm-btn"
            :disabled="game.phase !== 'play' || stones < (event.fateCost ?? 0)"
            @click="run('do_tmfate')"
          >
            {{ event.fateLabel }} · {{ event.fateCost ?? 0 }} 石 · 占一旬
          </button>
          <button
            type="button"
            class="btn danger tm-btn"
            :disabled="game.phase !== 'play'"
            @click="run('do_tmskip')"
          >
            不去
          </button>
        </div>
        <small class="note">{{ event.missNote }}</small>
      </section>

      <section v-else class="play-card tm-calm">
        <div class="play-kicker">
          <h3>当月无约</h3>
          <span class="wd-badge ink">时序平稳</span>
        </div>
        <div class="tm-empty-copy">
          <b>眼下无事催逼</b>
          <p>且按自己的步调修行。</p>
        </div>
        <div class="tm-cue-block">
          <span class="tm-cue-label">月令约期</span>
          <ul class="tm-cue-grid">
            <li v-for="cue in eventCues" :key="cue" class="tm-cue-pill">{{ cue }}</li>
          </ul>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.timed-panel {
  min-width: 0;
}
.tm-stage {
  min-height: 220px;
}
.tm-stage-bg {
  border: 0;
  border-radius: 0;
}
.tm-stage-scrim {
  background: linear-gradient(
    180deg,
    rgba(16, 20, 18, 0.42) 0%,
    rgba(16, 20, 18, 0.08) 38%,
    rgba(16, 20, 18, 0.24) 58%,
    rgba(16, 20, 18, 0.84) 100%
  );
}
.tm-stage-pill {
  padding: 3px 10px;
  font-weight: 500;
}
.tm-stage-foot {
  display: grid;
  gap: 6px;
  padding: 14px;
  color: #fff6e6;
}
.tm-stage-foot h2 {
  margin: 0;
  color: #fff6e6;
  font-family: var(--font-title);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: 3px;
}
.tm-stage-foot p {
  margin: 0;
  color: rgba(255, 246, 230, 0.84);
  font-size: 12px;
  line-height: 1.55;
}
.tm-card,
.tm-calm {
  display: grid;
  gap: 10px;
}
.tm-desc {
  margin: 0;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.75;
}
.tm-secret,
.tm-warning {
  margin: 0;
  font-size: 12.5px;
}
.tm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.tm-btn {
  border-radius: 999px;
}
.tm-empty-copy {
  padding: 12px 14px;
  border: 1px dashed var(--edge);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.tm-empty-copy b {
  display: block;
  color: var(--strong);
  font-size: 14px;
  letter-spacing: 1px;
}
.tm-empty-copy p {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.tm-cue-block {
  display: grid;
  gap: 6px;
}
.tm-cue-label {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 1px;
}
.tm-cue-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tm-cue-pill {
  padding: 6px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--ink);
  font-size: 12px;
  text-align: center;
}
@media (pointer: coarse) {
  .tm-actions button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .timed-panel,
  .timed-panel .btn {
    animation: none;
    transition: none;
  }
}
</style>
