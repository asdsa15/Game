<script setup lang="ts">
/**
 * 弹窗正文（从 PlayView 拆出）：天劫 / 命途 / 炼本命 / 心魔 / 债务 / 破境结果 / 后续结缘 / 兜底。
 *
 * 直接读 game store 的 prompt 与派发命令；文案仍来自 prompt payload，不新造叙事。
 */
import { computed } from 'vue';
import CompanionPanel from '../../components/CompanionPanel.vue';
import DebtCallPanel from '../../components/modals/DebtCallPanel.vue';
import FateChoicePanel from '../../components/modals/FateChoicePanel.vue';
import BreakthroughRitual from '../../components/BreakthroughRitual.vue';
import { useGame } from '../../stores/game';

const game = useGame();

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round = (value: unknown): string => Math.round(num(value)).toLocaleString('zh-CN');

/** 当前 prompt 的 payload；id 不匹配时回空，避免串档。 */
function promptPayload(promptId: string): Record<string, unknown> {
  return record(game.prompt?.promptId === promptId ? game.prompt.payload : null);
}

// 心魔问真人：问题来自本局真实年谱；无事迹时回退通用一问。
const heartDemonQ = computed<string>(() => {
  const q = record(promptPayload('heart-demon').question).q;
  return typeof q === 'string' && q ? q : '心魔问：这一路，你可曾无悔？';
});

function answer(choice: 'admit' | 'fight' | 'borrow'): void {
  game.dispatch('answer-heart-demon', { choice });
}
</script>

<template>
  <template v-if="game.prompt?.promptId === 'tribulation'"
    ><p>
      雷云压境，此去生死难料。渡劫成功率
      <b>{{ Math.round(num(promptPayload('tribulation').rate) * 100) }}%</b>。
    </p>
    <p class="note">{{ record(promptPayload('tribulation').tribulation).desc }}</p>
    <p class="note">克法：{{ record(promptPayload('tribulation').counter).text }}</p>
    <p v-if="record(promptPayload('tribulation').counter).gap" class="note">
      缺口：{{ record(promptPayload('tribulation').counter).gap }}
    </p>
    <button class="btn" @click="game.dispatch('confirm-tribulation')">直面天劫</button></template
  >
  <template
    v-else-if="
      game.prompt?.promptId === 'fate-choice' || game.prompt?.promptId === 'after-break:fate'
    "
  >
    <FateChoicePanel />
  </template>
  <template v-else-if="game.prompt?.promptId === 'after-break:forge'">
    <CompanionPanel />
  </template>
  <template v-else-if="game.prompt?.promptId === 'heart-demon'"
    ><p>{{ heartDemonQ }}</p>
    <div class="prompt-actions">
      <button class="btn ghost" @click="answer('admit')">坦白</button
      ><button class="btn" @click="answer('fight')">斩心魔</button
      ><button class="btn danger" @click="answer('borrow')">借其力</button>
    </div></template
  >
  <template v-else-if="game.prompt?.promptId === 'debt-call'"><DebtCallPanel /></template>
  <template v-else-if="game.prompt?.promptId === 'break-result'">
    <!-- L11：成功破境 / 飞升走全屏仪式页；失败保持原文本（不必仪式）。 -->
    <BreakthroughRitual v-if="!promptPayload('break-result').fail" />
    <template v-else>
      <p>{{ game.prompt.title }}</p>
      <p v-if="promptPayload('break-result').poem" class="verse-small">
        {{ promptPayload('break-result').poem }}
      </p>
      <p class="err">破境未成，气血 −{{ round(promptPayload('break-result').damage) }}</p>
      <button
        class="btn"
        data-testid="prompt-continue"
        @click="game.dispatch('continue-after-break')"
      >
        继续
      </button>
    </template></template
  >
  <template v-else-if="game.prompt?.promptId.startsWith('after-break:')"
    ><p>{{ game.prompt.title }}</p>
    <p v-if="promptPayload(game.prompt.promptId).daotong" class="note">
      道统：{{ promptPayload(game.prompt.promptId).daotong }}
    </p>
    <button
      class="btn"
      @click="
        game.dispatch('complete-after-break', {
          step: promptPayload(game.prompt.promptId).step,
        })
      "
    >
      了结此事
    </button></template
  >
  <template v-else
    ><p v-if="promptPayload(game.prompt?.promptId ?? '').reason">
      {{ promptPayload(game.prompt?.promptId ?? '').reason }}
    </p>
    <p v-if="promptPayload(game.prompt?.promptId ?? '').unit">
      {{ promptPayload(game.prompt?.promptId ?? '').unit }}：{{
        round(promptPayload(game.prompt?.promptId ?? '').current)
      }}
      / {{ round(promptPayload(game.prompt?.promptId ?? '').target) }}
    </p>
    <p v-if="promptPayload(game.prompt?.promptId ?? '').stopped" class="note">
      {{ promptPayload(game.prompt?.promptId ?? '').stopped }}
    </p>
    <button class="btn" data-testid="prompt-ack" @click="game.closePrompt">知道了</button></template
  >
</template>

<style scoped>
.prompt-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 18px;
}
.verse-small {
  color: var(--jade-deep);
  line-height: 2;
}
</style>
