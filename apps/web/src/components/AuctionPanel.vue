<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { auctionInfoView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const info = computed(() => auctionInfoView(legacy.value, game.state?.meta.year ?? 387, CONTENT));
const floorKey = computed(() => legacy.value.aucFloor ?? 'mid');
function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}
onMounted(() => {
  if (info.value.open && !info.value.used) run('do_aucopen');
});
</script>

<template>
  <section class="auction-panel" aria-label="拍卖会面板">
    <header>
      <h2>拍卖会</h2>
      <p>三年一场，一人一场。寄售最多三件，成交抽一成；客籍拍品密封竞价。</p>
    </header>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <template v-if="!info.open"
      ><p class="empty">下一场在 {{ info.nextYear }} 年仲夏。</p></template
    >
    <template v-else-if="info.used"
      ><p class="empty">
        本场已散场。<span v-if="info.won">你携「{{ info.won }}」而去。</span>
      </p></template
    >
    <template v-else>
      <section class="au-card">
        <h3>底价档</h3>
        <div class="au-actions">
          <button
            v-for="(floor, key) in { low: '保守', mid: '常价', high: '高价' }"
            :key="key"
            type="button"
            :disabled="!can('do_aucfloor')"
            :aria-pressed="floorKey === key"
            @click="run('do_aucfloor', [key])"
          >
            {{ floor }} ×{{ key === 'low' ? '0.9' : key === 'high' ? '1.6' : '1.2' }}
          </button>
        </div>
      </section>
      <section class="au-card">
        <h3>已寄存 {{ info.consigned.length }}/3</h3>
        <ul>
          <li v-for="(item, index) in info.consigned" :key="index">
            <b>{{ item.name }}</b><span
              >底价 {{ Math.round(Number(item.base) * Number(item.qMul) * info.floor.mul) }}</span
            ><button type="button" :disabled="!can('do_aucdel')" @click="run('do_aucdel', [index])">
              撤下
            </button>
          </li>
        </ul>
      </section>
      <section v-if="info.consigned.length < 3" class="au-card">
        <h3>可寄存</h3>
        <ul>
          <li v-for="item in info.candidates" :key="`${item.kind}:${item.id}:${item.q}`">
            <b>{{ item.name }}</b><span>{{ item.q }} ×{{ item.n }}</span
            ><button
              type="button"
              :disabled="!can('do_aucadd')"
              @click="run('do_aucadd', [item.kind, item.id, item.q])"
            >
              寄存
            </button>
          </li>
        </ul>
        <p v-if="!info.candidates.length" class="note">暂无单价 100 石以上的可拍物品。</p>
      </section>
      <section class="au-card">
        <h3>客籍拍品 · {{ info.lot.name }}</h3>
        <p>{{ info.lot.desc }}</p>
        <p class="good">起拍 {{ info.lot.base }} 石 · {{ info.lot.eff }}</p>
        <div class="au-actions">
          <button
            v-for="mul in [1, 1.25, 1.55]"
            :key="mul"
            type="button"
            :disabled="!can('do_aucbid')"
            @click="run('do_aucbid', [Math.round(info.lot.base * mul)])"
          >
            出价 {{ Math.round(info.lot.base * mul) }}
          </button>
        </div>
      </section>
      <button type="button" class="au-start" :disabled="!can('do_aucgo')" @click="run('do_aucgo')">
        开拍并散场
      </button>
    </template>
  </section>
</template>
<style scoped>
.auction-panel {
  min-width: 0;
  color: var(--ink);
}
.auction-panel h2,
.auction-panel h3 {
  margin: 0;
  color: var(--jade-deep);
}
.auction-panel header p,
.note {
  color: var(--muted);
  line-height: 1.7;
}
.au-card {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.au-card ul {
  list-style: none;
  padding: 0;
}
.au-card li {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 6px 0;
}
.au-card li span {
  flex: 1;
  color: var(--muted);
}
.au-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
button,
.au-start {
  font: inherit;
  padding: 7px 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fffdf8;
  color: var(--ink);
  cursor: pointer;
}
button[aria-pressed='true'] {
  background: var(--jade-deep);
  color: #fff;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.au-start {
  margin-top: 12px;
  background: var(--jade-deep);
  color: #fff;
}
.good {
  color: var(--jade-deep);
}
.err,
.empty {
  color: var(--muted);
}
.err {
  color: var(--cinnabar);
}
</style>
