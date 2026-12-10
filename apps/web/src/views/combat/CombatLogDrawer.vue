<script setup lang="ts">
/**
 * 斗法战报（Arch-1 · A3-1）：最近战况、打断提示与错误/提示行。
 */
import { useCombatContext } from './combat-context';

const { combatLogs, interruptNotice, keyLogTones, game } = useCombatContext();
</script>

<template>
  <section class="panel combat-main-panel rail-log" aria-label="战斗日志">
    <div class="panel-head">
      <h2>战况</h2>
      <span class="hint">最近 {{ combatLogs.length }} 条</span>
    </div>
    <div class="panel-body">
      <p v-if="game.error" class="err">{{ game.error }}</p>
      <p v-else-if="game.notice" class="ok">{{ game.notice }}</p>
      <p v-if="interruptNotice" :key="interruptNotice.key" class="interrupt-banner" role="status">
        {{ interruptNotice.text }}
      </p>
      <ol class="combat-log">
        <li
          v-for="(log, index) in combatLogs"
          :key="Number(log.seq ?? index)"
          :class="[
            String(log.cls ?? ''),
            { 'is-latest-key': index === 0 && keyLogTones.has(String(log.cls ?? '')) },
          ]"
        >
          <p>{{ log.txt }}</p>
        </li>
      </ol>
      <p v-if="!combatLogs.length" class="empty">兵刃未动。先看敌人意图，再定进退。</p>
    </div>
  </section>
</template>
