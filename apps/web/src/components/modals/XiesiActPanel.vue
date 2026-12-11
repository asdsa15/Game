<script setup lang="ts">
import { computed } from 'vue';
import { useGame } from '../../stores/game';

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const payload = computed(() =>
  record(game.prompt?.promptId === 'xiesi-act' ? game.prompt.payload : null),
);
const paragraphs = computed(() =>
  Array.isArray(payload.value.paragraphs) ? payload.value.paragraphs.map(String) : [],
);
const poem = computed(() =>
  Array.isArray(payload.value.poem) ? payload.value.poem.map(String) : [],
);
</script>

<template>
  <div class="xiesi-act" data-testid="xiesi-act-panel">
    <p v-if="payload.subtitle" class="xiesi-act__sub">{{ payload.subtitle }}</p>
    <div class="xiesi-act__body">
      <p v-for="(para, index) in paragraphs" :key="index">{{ para }}</p>
    </div>
    <blockquote v-if="poem.length" class="xiesi-act__poem">
      <span v-for="(line, index) in poem" :key="index">{{ line }}</span>
    </blockquote>
    <p v-if="payload.epigraph" class="xiesi-act__epigraph">「{{ payload.epigraph }}」</p>
    <button type="button" class="btn" data-testid="xiesi-act-ack" @click="game.closePrompt()">
      收入卷宗
    </button>
  </div>
</template>

<style scoped>
.xiesi-act {
  display: grid;
  gap: 10px;
}
.xiesi-act__sub {
  margin: 0;
  color: var(--ritual-num);
  font-size: 13px;
  letter-spacing: 2px;
}
.xiesi-act__body {
  display: grid;
  gap: 8px;
  font-size: 13px;
  line-height: 1.8;
}
.xiesi-act__body p {
  margin: 0;
}
.xiesi-act__poem {
  display: grid;
  gap: 2px;
  margin: 4px 0 0;
  padding: 8px 12px;
  border-left: 2px solid var(--ritual-edge);
  color: var(--ritual-num);
  font-size: 13px;
}
.xiesi-act__epigraph {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
</style>
