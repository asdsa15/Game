<script setup lang="ts">
/**
 * 弹窗正文（从 PlayView 拆出）：天劫 / 命途 / 炼本命 / 心魔 / 债务 / 演武复盘 / 破境结果 / 后续结缘 / 兜底。
 *
 * 直接读 game store 的 prompt 与派发命令；文案仍来自 prompt payload，不新造叙事。
 */
import { computed } from 'vue';
import CompanionPanel from '../../components/CompanionPanel.vue';
import DebtCallPanel from '../../components/modals/DebtCallPanel.vue';
import FateChoicePanel from '../../components/modals/FateChoicePanel.vue';
import VowChoicePanel from '../../components/modals/VowChoicePanel.vue';
import BreakPhasePanel from '../../components/modals/BreakPhasePanel.vue';
import BreakthroughRitual from '../../components/BreakthroughRitual.vue';
import XiesiActPanel from '../../components/modals/XiesiActPanel.vue';
import YinsiArrestPanel from '../../components/modals/YinsiArrestPanel.vue';
import PracticeSummaryBody from './PracticeSummaryBody.vue';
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

/** S24 英雄数字：渡劫成功率（0–100 整数），clamped 防脏数据。 */
const tribRate = computed(() =>
  Math.max(0, Math.min(100, Math.round(num(promptPayload('tribulation').rate) * 100))),
);

function answer(choice: 'admit' | 'fight' | 'borrow'): void {
  const previousPrompt = game.prompt;
  if (!game.dispatch('answer-heart-demon', { choice })) return;
  if (game.prompt === previousPrompt) game.closePrompt();
}

function confirmTribulation(path: 'xian' | 'shen' = 'xian'): void {
  const payload = promptPayload('tribulation');
  if (payload.mode === 'shen' || path === 'shen') {
    game.dispatch('world-action', { name: 'do_breakphase', args: ['confirm', path] });
    return;
  }
  game.dispatch('confirm-tribulation');
}
</script>

<template>
  <template v-if="game.prompt?.promptId === 'tribulation'"
    ><p>雷云压境，此去生死难料。</p>
    <!-- S24 英雄数字：渡劫成功率是全屏唯一焦点，--fs-hero + 图形隐喻（成功率液面条）。 -->
    <div class="hero-stat" role="img" :aria-label="`渡劫成功率 ${tribRate}%`">
      <span class="hero-stat__num" :class="{ low: tribRate < 50 }"
        >{{ tribRate }}<small>%</small></span
      >
      <span class="hero-stat__label">渡劫成功率</span>
      <i class="hero-stat__gauge" aria-hidden="true">
        <i
          class="hero-stat__gauge-fill"
          :class="{ low: tribRate < 50 }"
          :style="{ '--gauge': tribRate / 100 }"
        ></i>
      </i>
    </div>
    <p class="note">{{ record(promptPayload('tribulation').tribulation).desc }}</p>
    <p class="note">克法：{{ record(promptPayload('tribulation').counter).text }}</p>
    <p v-if="record(promptPayload('tribulation').counter).gap" class="note">
      缺口：{{ record(promptPayload('tribulation').counter).gap }}
    </p>
    <div v-if="promptPayload('tribulation').mode === 'both'" class="prompt-actions">
      <button class="btn" data-testid="trib-confirm-xian" @click="confirmTribulation('xian')">
        仙道渡劫
      </button>
      <button class="btn jade" data-testid="trib-confirm-shen" @click="confirmTribulation('shen')">
        神道显圣（神性 +5）
      </button>
    </div>
    <button
      v-else
      class="btn"
      data-testid="trib-confirm"
      @click="confirmTribulation(promptPayload('tribulation').mode === 'shen' ? 'shen' : 'xian')"
    >
      {{ promptPayload('tribulation').mode === 'shen' ? '直面显圣之劫' : '直面天劫' }}
    </button></template
  >
  <template v-else-if="game.prompt?.promptId === 'break-phase:foundation'">
    <BreakPhasePanel />
  </template>
  <template v-else-if="game.prompt?.promptId === 'xiesi-act'">
    <XiesiActPanel />
  </template>
  <template v-else-if="game.prompt?.promptId === 'yinsi-arrest'">
    <YinsiArrestPanel />
  </template>
  <template v-else-if="game.prompt?.promptId === 'vow-choice'">
    <VowChoicePanel />
  </template>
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
      <button class="btn ghost" data-testid="heart-admit" @click="answer('admit')">坦白</button
      ><button class="btn" data-testid="heart-fight" @click="answer('fight')">斩心魔</button
      ><button class="btn danger" data-testid="heart-borrow" @click="answer('borrow')">
        借其力
      </button>
    </div></template
  >
  <template v-else-if="game.prompt?.promptId === 'debt-call'"><DebtCallPanel /></template>
  <template v-else-if="game.prompt?.promptId === 'practice-summary'">
    <PracticeSummaryBody :payload="game.prompt.payload" @ack="game.closePrompt" />
  </template>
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
      data-testid="after-break-complete"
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
/* S24 英雄数字：天劫渡劫成功率（天劫弹窗保持纸底，用 accent 翡翠 + 金渐变条）。
   大数字 + 标签 + 液面式占比条，全屏唯一焦点。 */
.hero-stat {
  display: grid;
  justify-items: center;
  gap: 6px;
  margin: 10px 0 14px;
}
.hero-stat__num {
  color: var(--accent);
  font-family: var(--font-title);
  font-size: var(--fs-hero);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.hero-stat__num small {
  font-size: 18px;
  margin-left: 2px;
}
.hero-stat__label {
  color: var(--muted);
  font-size: 13px;
  letter-spacing: 2px;
}
.hero-stat__gauge {
  display: block;
  width: min(240px, 78%);
  height: 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink) 9%, var(--paper2));
  overflow: hidden;
}
.hero-stat__gauge-fill {
  display: block;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, var(--jade), var(--jade-deep));
  transform: scaleX(var(--gauge, 0));
  transform-origin: left center;
}
.hero-stat__num.low {
  color: var(--cinnabar);
}
.hero-stat__gauge-fill.low {
  background: linear-gradient(
    90deg,
    var(--cinnabar),
    color-mix(in srgb, var(--cinnabar) 70%, var(--gold))
  );
}
</style>
