<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  RELICS,
  ruinChoices,
  ruinInfo,
  ruinNodeText,
  toLegacyView,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const info = computed(() => ruinInfo(legacy.value));
const current = computed(() => info.value.current);
const nodeType = computed(() => current.value?.seq[current.value.index] ?? '');
const choices = computed(() =>
  current.value?.site ? ruinChoices(legacy.value, current.value.site, nodeType.value) : [],
);
const regions = computed(() => {
  const value = CONTENT.REGIONS;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
});
const contentRow = (key: string, id: string): Record<string, unknown> => {
  const value = CONTENT[key];
  return Array.isArray(value)
    ? ((value.find(
        (row) => row && typeof row === 'object' && (row as Record<string, unknown>).id === id,
      ) as Record<string, unknown> | undefined) ?? {})
    : {};
};
function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}
</script>

<template>
  <section class="ruin-panel" aria-label="上古遗迹面板">
    <header>
      <h2>上古遗迹</h2>
      <p>每处五至七个节点，每步占一旬。入口可退，深入后退出也要算上回头路。</p>
    </header>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <template v-if="current?.site">
      <section class="ru-card">
        <div class="ru-head">
          <h3>{{ current.site.name }}</h3>
          <span>第 {{ current.index + 1 }} / {{ current.seq.length }} 节点</span>
        </div>
        <p class="ru-region">
          {{
            regions.find((row) => row.id === current?.site?.region)?.name ?? current?.site?.region
          }}
          · 气血 {{ Math.round(Number(legacy.hp ?? 0)) }}/{{
            Math.round(Number(legacy.hpMax ?? 0))
          }}
        </p>
        <p class="ru-text">{{ ruinNodeText(current.site, nodeType) }}</p>
        <div v-if="nodeType === 'relic'" class="ru-actions">
          <button
            type="button"
            :disabled="!can('do_ruintake')"
            @click="run('do_ruintake', ['relic'])"
          >
            取遗物 · {{ RELICS.find((item) => item.id === current?.site?.relic)?.name }}
          </button>
          <button
            type="button"
            :disabled="!can('do_ruintake')"
            @click="run('do_ruintake', ['gongfa'])"
          >
            取功法 ·
            {{ contentRow('GONGFA', String(current.site.gongfa)).name ?? current.site.gongfa }}
          </button>
          <button
            type="button"
            :disabled="!can('do_ruintake')"
            @click="run('do_ruintake', ['clue'])"
          >
            取道书或线索 ·
            {{ contentRow('DAOSHU', String(current.site.book)).name ?? current.site.book }}
          </button>
        </div>
        <div v-else class="ru-actions">
          <button
            v-for="choice in choices"
            :key="choice.key"
            type="button"
            :disabled="
              !can(choice.key === 'step' ? 'do_ruinstep' : 'do_ruinopt') || !!choice.disabled
            "
            @click="
              choice.key === 'step' ? run('do_ruinstep') : run('do_ruinopt', [nodeType, choice.key])
            "
          >
            {{ choice.label }}<small>{{ choice.disabled ?? choice.note }}</small>
          </button>
        </div>
        <button
          type="button"
          class="danger"
          :disabled="!can('do_ruinleave')"
          @click="run('do_ruinleave')"
        >
          {{ current.index === 0 ? '入口退出 · 不耗时' : '退出遗迹 · 再耗一旬' }}
        </button>
      </section>
    </template>
    <template v-else>
      <div class="ru-actions">
        <button type="button" :disabled="!can('do_ruinsearch')" @click="run('do_ruinsearch')">
          循残图访古 · 一旬
        </button>
      </div>
      <article
        v-for="site in info.sites.filter((item) => item.known)"
        :key="site.id"
        class="ru-card"
      >
        <div class="ru-head">
          <h3>{{ site.name }}</h3>
          <span>{{ site.cleared ? '已探尽' : '在册' }}</span>
        </div>
        <p>
          {{ regions.find((row) => row.id === site.region)?.name ?? site.region }} · 境界
          {{ site.minRealm }}
        </p>
        <button
          type="button"
          :disabled="
            !can('do_ruingo') ||
            site.cleared ||
            legacy.place !== site.region ||
            Number(legacy.xRealm ?? 0) < site.minRealm
          "
          @click="run('do_ruingo', [site.id])"
        >
          进入遗址
        </button>
      </article>
      <p v-if="!info.sites.some((item) => item.known)" class="ru-empty">
        尚无完整方位。读书、问人、拍残图或循旧图试探，都可能留下线索。
      </p>
    </template>
    <section class="ru-card">
      <h3>遗物 {{ info.relics.filter((item) => item.owned).length }} / {{ info.relics.length }}</h3>
      <p v-for="item in info.relics" :key="item.id">
        {{ item.name }} · {{ item.eff }}{{ item.owned ? ' · 已得' : '' }}
      </p>
    </section>
  </section>
</template>

<style scoped>
.ruin-panel {
  min-width: 0;
  color: var(--ink);
}
.ruin-panel h2,
.ruin-panel h3 {
  margin: 0;
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.ruin-panel header p,
.ru-card p {
  line-height: 1.75;
  color: var(--muted);
}
.ru-card {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.ru-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.ru-head span,
.ru-region,
.ru-empty {
  color: var(--muted);
  font-size: 12px;
}
.ru-text {
  color: var(--ink) !important;
}
.ru-actions {
  display: grid;
  gap: 8px;
  margin: 12px 0;
}
.ru-actions button,
.ru-card > button {
  font: inherit;
  padding: 8px 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fffdf8;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.ru-actions small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.danger {
  color: var(--cinnabar);
}
</style>
