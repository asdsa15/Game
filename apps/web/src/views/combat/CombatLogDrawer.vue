<script setup lang="ts">
/**
 * 斗法战报（UI-4）：顶部 3 行半透明战报条 + 可展开的完整日志抽屉。
 * 打断提示与错误/提示行始终留在条内；完整日志按需展开，不再常驻占高。
 */
import { computed, ref } from 'vue';
import { useCombatContext } from './combat-context';

const { combatLogs, interruptNotice, keyLogTones, game } = useCombatContext();

const STRIP_SIZE = 2;
const open = ref(false);
const stripLogs = computed(() => combatLogs.value.slice(0, STRIP_SIZE));
const hasMore = computed(() => combatLogs.value.length > STRIP_SIZE);
</script>

<template>
  <section class="combat-log-strip" aria-label="战斗日志" data-testid="combat-log-strip">
    <div class="combat-log-strip__head">
      <span class="combat-log-strip__title">战况</span>
      <span class="hint">最近 {{ combatLogs.length }} 条</span>
      <button
        v-if="hasMore"
        type="button"
        class="btn ghost sm combat-log-strip__toggle"
        data-testid="combat-log-toggle"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ open ? '收起日志' : '完整日志' }}
      </button>
    </div>
    <p v-if="game.error" class="err">{{ game.error }}</p>
    <p v-else-if="game.notice" class="ok">{{ game.notice }}</p>
    <p v-if="interruptNotice" :key="interruptNotice.key" class="interrupt-banner" role="status">
      {{ interruptNotice.text }}
    </p>
    <ol class="combat-log combat-log--strip">
      <li
        v-for="(log, index) in stripLogs"
        :key="Number(log.seq ?? index)"
        data-testid="combat-log-strip-entry"
        :data-seq="log.seq ?? ''"
        :data-cls="String(log.cls ?? '')"
        :class="[
          String(log.cls ?? ''),
          { 'is-latest-key': index === 0 && keyLogTones.has(String(log.cls ?? '')) },
        ]"
      >
        <p>{{ log.txt }}</p>
      </li>
    </ol>
    <p v-if="!combatLogs.length" class="empty">兵刃未动。先看敌人意图，再定进退。</p>
    <ol v-if="open" class="combat-log combat-log--full" data-testid="combat-log-full">
      <li
        v-for="(log, index) in combatLogs"
        :key="`full-${Number(log.seq ?? index)}`"
        data-testid="combat-log-entry"
        :data-seq="log.seq ?? ''"
        :data-cls="String(log.cls ?? '')"
        :class="String(log.cls ?? '')"
      >
        <p>{{ log.txt }}</p>
      </li>
    </ol>
    <p v-if="open" class="combat-log-full__hint">
      按拍复盘：每条战报保留原始先后顺序——第几拍、谁出手/等待、用了什么、结果如何。只读整理，不改动战报事件。
    </p>
  </section>
</template>
