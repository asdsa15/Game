<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildArtsModel, buildBagModel, type BagItemModel } from '../modal-model';
import { runModalAction } from './useModalActions';

type BagFilter = 'all' | BagItemModel['category'];
const game = useGame();
const filter = ref<BagFilter>('all');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const bag = computed(() => buildBagModel(legacy.value));
const arts = computed(() => buildArtsModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const shownItems = computed(() =>
  filter.value === 'all'
    ? bag.value.items
    : bag.value.items.filter((item) => item.category === filter.value),
);
const filters: { id: BagFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'item', label: '丹药杂物' },
  { id: 'material', label: '药材材料' },
  { id: 'talisman', label: '符箓' },
];
const categoryNames: Record<BagItemModel['category'], string> = {
  item: '丹药杂物',
  material: '药材材料',
  talisman: '符箓',
};
const slotNames: Record<string, string> = { atk: '兵刃', body: '护身', move: '行装' };

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="bag-modal modal-panel" aria-label="行囊与装备">
    <div class="modal-status">
      <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
      <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
      <span class="modal-balance"
        >灵石 <b>{{ bag.stones.toLocaleString('zh-CN') }}</b></span
      >
    </div>

    <section class="modal-section">
      <div class="modal-section-head">
        <h3>行囊</h3>
        <div class="modal-filters" aria-label="行囊分类">
          <button
            v-for="item in filters"
            :key="item.id"
            type="button"
            :class="{ on: filter === item.id }"
            :aria-pressed="filter === item.id"
            @click="filter = item.id"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
      <div v-if="shownItems.length" class="modal-card-grid">
        <article v-for="item in shownItems" :key="`${item.category}:${item.id}`" class="modal-card">
          <div class="modal-card-title">
            <b>{{ item.name }}</b>
            <span class="modal-tag">{{ categoryNames[item.category] }} ×{{ item.count }}</span>
          </div>
          <p v-if="item.description" class="modal-description">{{ item.description }}</p>
          <p v-else class="modal-description muted">暂无说明</p>
        </article>
      </div>
      <p v-else class="modal-empty">行囊中暂无此类物品。</p>
    </section>

    <section class="modal-section">
      <h3>身外之物</h3>
      <div v-if="bag.equipped.length" class="modal-card-grid">
        <article v-for="item in bag.equipped" :key="`${item.slot}:${item.id}`" class="modal-card">
          <div class="modal-card-title">
            <b>{{ item.name }}</b>
            <span class="modal-tag">{{ slotNames[item.slot] ?? item.slotName }}</span>
          </div>
          <p v-if="item.description" class="modal-description">{{ item.description }}</p>
        </article>
      </div>
      <p v-else class="modal-empty">尚未装备身外之物。</p>
    </section>

    <section class="modal-section modal-split">
      <div>
        <h3>已装术法</h3>
        <p v-if="!bag.skillsEquip.length" class="modal-empty">尚未装配术法。</p>
        <ul v-else class="modal-chip-list">
          <li v-for="id in bag.skillsEquip" :key="id">{{ id }}</li>
        </ul>
      </div>
      <div>
        <h3>已装神通</h3>
        <p v-if="!bag.stEquip.length" class="modal-empty">尚未装配神通。</p>
        <ul v-else class="modal-chip-list">
          <li v-for="id in bag.stEquip" :key="id">{{ id }}</li>
        </ul>
      </div>
    </section>

    <section class="modal-section">
      <div class="modal-section-head">
        <h3>装卸术法</h3>
        <span class="muted">已学 {{ arts.skills.length }} 门</span>
      </div>
      <div v-if="arts.skills.length" class="modal-action-list">
        <div v-for="art in arts.skills" :key="art.id" class="modal-action-row">
          <div>
            <b>{{ art.name }}</b>
            <span v-if="art.level" class="modal-tag">{{ art.level }}</span>
            <p v-if="art.description" class="modal-description">{{ art.description }}</p>
          </div>
          <button
            type="button"
            class="modal-button"
            :disabled="!canAct || !!art.action?.disabledReason"
            :title="art.action?.disabledReason"
            @click="run(art.action)"
          >
            {{ art.action?.disabledReason ?? art.action?.label ?? '暂不可用' }}
          </button>
        </div>
      </div>
      <p v-else class="modal-empty">尚未学会可装配的术法。</p>
    </section>

    <section class="modal-section">
      <div class="modal-section-head">
        <h3>装卸神通</h3>
        <span class="muted">已领悟 {{ arts.shentong.length }} 门</span>
      </div>
      <div v-if="arts.shentong.length" class="modal-action-list">
        <div v-for="art in arts.shentong" :key="art.id" class="modal-action-row">
          <div>
            <b>{{ art.name }}</b>
            <span class="modal-tag">{{ art.equipped ? '已装' : '未装' }}</span>
          </div>
          <button
            type="button"
            class="modal-button"
            :disabled="!canAct || !!art.action?.disabledReason"
            @click="run(art.action)"
          >
            {{ art.action?.label ?? '暂不可用' }}
          </button>
        </div>
      </div>
      <p v-else class="modal-empty">尚未领悟神通。</p>
    </section>
  </section>
</template>
