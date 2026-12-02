<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { CORE_ARTIFACT_IDS, CORE_ARTIFACT_SCENES } from '../../scene-assets';
import SceneImage from '../SceneImage.vue';
import ItemIcon from '../ItemIcon.vue';
import { buildArtsModel, buildBagModel, type BagItemModel } from '../modal-model';
import EmptyState from '../ui/EmptyState.vue';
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
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const coreArtifacts = computed(() => {
  const owned = new Set(
    Array.isArray(legacy.value.arts)
      ? legacy.value.arts.filter((id): id is string => typeof id === 'string')
      : [],
  );
  const equipped = new Set(
    Object.values(record(legacy.value.equipped)).flatMap((value) => {
      const id = typeof value === 'string' ? value : record(value).id;
      return typeof id === 'string' ? [id] : [];
    }),
  );
  const rows = Array.isArray(CONTENT.SHOP) ? CONTENT.SHOP.map(record) : [];
  return CORE_ARTIFACT_IDS.flatMap((id) => {
    if (!owned.has(id)) return [];
    const row = rows.find((item) => item.id === id) ?? {};
    const description = [row.eff, row.desc].find(
      (value): value is string => typeof value === 'string' && value.length > 0,
    );
    return [
      {
        id,
        sceneKey: CORE_ARTIFACT_SCENES[id],
        name: typeof row.name === 'string' ? row.name : id,
        description: description ?? '核心法宝',
        equipped: equipped.has(id),
      },
    ];
  });
});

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
          <div class="bag-item-head">
            <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
            <div class="modal-card-title">
              <b>{{ item.name }}</b>
              <span class="modal-tag">{{ categoryNames[item.category] }} ×{{ item.count }}</span>
            </div>
          </div>
          <p v-if="item.description" class="modal-description">{{ item.description }}</p>
          <p v-else class="modal-description muted">暂无说明</p>
          <button
            v-if="item.category === 'talisman' && ['jinchuan', 'hanhuo'].includes(item.id)"
            type="button"
            class="ap-button ghost"
            :disabled="!canAct"
            @click="game.dispatch('world-action', { name: 'do_useart', args: [item.id] })"
          >
            使用
          </button>
        </article>
      </div>
      <div v-else-if="bag.items.length" class="modal-empty">
        <b>此类暂空</b>
        <p>他物或可一用。</p>
        <button
          v-if="bag.items.length"
          type="button"
          class="modal-button ghost"
          @click="filter = 'all'"
        >
          查看全部
        </button>
      </div>
      <EmptyState v-else copy-key="empty.xingnang" art="ui_empty_bag">
        <b>行囊空空</b>
        <p>去坊市置办，或开炉炼一炉丹。</p>
      </EmptyState>
    </section>

    <section v-if="coreArtifacts.length" class="modal-section">
      <div class="modal-section-head">
        <h3>核心法宝</h3>
        <span class="muted">已得 {{ coreArtifacts.length }} / 3</span>
      </div>
      <div class="modal-card-grid">
        <article v-for="item in coreArtifacts" :key="item.id" class="modal-card artifact-card">
          <SceneImage :asset-key="item.sceneKey" class="artifact-card__image" />
          <div class="artifact-card__copy">
            <div class="modal-card-title">
              <b>{{ item.name }}</b>
              <span class="modal-tag" :class="{ 'tag-active': item.equipped }">
                {{ item.equipped ? '已装' : '藏于行囊' }}
              </span>
            </div>
            <p class="modal-description">{{ item.description }}</p>
          </div>
        </article>
      </div>
    </section>

    <section class="modal-section">
      <h3>身外之物</h3>
      <div v-if="bag.equipped.length" class="modal-card-grid">
        <article v-for="item in bag.equipped" :key="`${item.slot}:${item.id}`" class="modal-card">
          <div class="bag-item-head">
            <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
            <div class="modal-card-title">
              <b>{{ item.name }}</b>
              <span class="modal-tag">{{ slotNames[item.slot] ?? item.slotName }}</span>
            </div>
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
          <li v-for="art in bag.skillsEquip" :key="art.id" :title="`skill.id: ${art.id}`">
            {{ art.label }}
          </li>
        </ul>
      </div>
      <div>
        <h3>已装神通</h3>
        <p v-if="!bag.stEquip.length" class="modal-empty">尚未装配神通。</p>
        <ul v-else class="modal-chip-list">
          <li v-for="art in bag.stEquip" :key="art.id" :title="`shentong.id: ${art.id}`">
            {{ art.label }}
          </li>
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

<style scoped>
.bag-item-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.bag-item-head .modal-card-title {
  flex: 1;
  min-width: 0;
}
.artifact-card {
  display: grid;
  grid-template-columns: minmax(84px, 116px) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.artifact-card__image {
  width: 100%;
}
.artifact-card__copy {
  min-width: 0;
}
@media (max-width: 680px) {
  .artifact-card {
    grid-template-columns: minmax(0, 1fr);
  }
  .artifact-card__image {
    max-width: 180px;
  }
}
</style>
