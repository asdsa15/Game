<script setup lang="ts">
/**
 * 演武复盘正文：渲染 core `practice-summary` prompt 里已有的事实（对手 / 拍数·回合 / 结局 / 收手状态 / 去向）。
 * 只读 props，不直连 store；确认按钮沿用 `prompt-ack` testid。无 payload 事实不编造。
 */
import { computed } from 'vue';
import { readPracticeSummary } from './practice-summary';

const props = defineProps<{ payload: unknown }>();
defineEmits<{ (e: 'ack'): void }>();

const model = computed(() => readPracticeSummary(props.payload));
const tally = computed(
  () => `与${model.value.foeName}演练 ${model.value.beats} 拍 · ${model.value.rounds} 回合`,
);
</script>

<template>
  <div class="practice-summary" data-testid="practice-summary" :data-outcome="model.outcome">
    <p class="practice-summary__outcome" data-testid="practice-summary-outcome">
      {{ model.outcomeText }}
    </p>
    <p class="practice-summary__tally" data-testid="practice-summary-tally">{{ tally }}</p>
    <ul
      v-if="model.facts.length"
      class="practice-summary__facts"
      data-testid="practice-summary-facts"
    >
      <li v-for="line in model.facts" :key="line">{{ line }}</li>
    </ul>
    <p v-if="model.next" class="practice-summary__next" data-testid="practice-summary-next">
      之后：{{ model.next }}
    </p>
    <button class="btn" data-testid="prompt-ack" type="button" @click="$emit('ack')">知道了</button>
  </div>
</template>

<style scoped>
.practice-summary__outcome {
  font-weight: 700;
  margin-bottom: 8px;
}
.practice-summary__tally,
.practice-summary__next {
  color: var(--muted);
  line-height: 1.8;
}
.practice-summary__facts {
  margin: 8px 0;
  padding-left: 20px;
  line-height: 1.8;
}
</style>
