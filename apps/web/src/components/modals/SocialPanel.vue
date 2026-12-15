<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent } from '@wendao/content';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildSocialModel } from '../modal-model';
import { npcArtKey } from '../../plan-b-art';
import PlanBArt from '../PlanBArt.vue';
import SceneImage from '../SceneImage.vue';
import SegmentedTabs, { type SegmentedTabItem } from '../ui/SegmentedTabs.vue';
import InkSelect, { type InkSelectOption } from '../ui/InkSelect.vue';
import { runModalAction } from './useModalActions';

type SocialTab = 'npcs' | 'affairs' | 'world';
type WorldFilter = 'all' | 'met' | 'unmet';

const game = useGame();
const activeTab = ref<SocialTab>('npcs');
const worldFilter = ref<WorldFilter>('all');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildSocialModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const activeNpcs = computed(() => model.value.npcs.filter((npc) => npc.met && npc.alive));
// 方向四 · 已故故人：世界自己在流动，有人会老去、坐化，留一段可追忆的结局。
const passedNpcs = computed(() => model.value.npcs.filter((npc) => npc.met && !npc.alive));
const metExtCount = computed(() => model.value.npcExt.filter((person) => person.met).length);
const socialTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'npcs', label: '故人', badge: activeNpcs.value.length },
  {
    id: 'affairs',
    label: '待办与缘',
    badge: model.value.todos.length + model.value.hooks.length,
  },
  { id: 'world', label: '世人志', badge: `${metExtCount.value}/${model.value.npcExt.length}` },
]);
const worldFilterOptions = computed<InkSelectOption[]>(() => [
  { value: 'all', label: '全部世人', count: model.value.npcExt.length },
  { value: 'met', label: '已相识', count: metExtCount.value },
  { value: 'unmet', label: '未相识', count: model.value.npcExt.length - metExtCount.value },
]);
const filteredNpcExt = computed(() => {
  if (worldFilter.value === 'met') return model.value.npcExt.filter((p) => p.met);
  if (worldFilter.value === 'unmet') return model.value.npcExt.filter((p) => !p.met);
  return model.value.npcExt;
});
const npcArt = computed(
  () =>
    new Map(
      (Array.isArray(runtimeContent.NPC_POOL) ? runtimeContent.NPC_POOL : []).map((row) => {
        const npc = row as { id?: unknown; art?: unknown };
        return [String(npc.id ?? ''), typeof npc.art === 'string' ? npc.art : null];
      }),
    ),
);

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="social-modal modal-panel" aria-label="人情关系">
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">故人、牵绊与未了之事，皆从当前存档派生。</p>
      </div>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="npc-life-sync"
        :disabled="!canAct"
        @click="
          run({ kind: 'world', command: 'do_npclife', args: ['sync'], label: '探听故人近况' })
        "
      >
        探听故人近况
      </button>
      <button
        type="button"
        class="btn ghost sm"
        :disabled="!canAct || !model.meetAction"
        :title="model.meetAction?.disabledReason"
        @click="run(model.meetAction)"
      >
        {{ model.meetAction?.disabledReason ?? model.meetAction?.label ?? '暂不可用' }}
      </button>
    </div>

    <div class="social-toolbar">
      <SegmentedTabs
        :model-value="activeTab"
        :items="socialTabs"
        aria-label="故人名册分类"
        @update:model-value="(v) => (activeTab = v as SocialTab)"
      />
      <InkSelect
        v-if="activeTab === 'world'"
        :model-value="worldFilter"
        :options="worldFilterOptions"
        prefix="筛选"
        aria-label="筛选世人相识状态"
        :active-highlight="worldFilter !== 'all'"
        @update:model-value="(v) => (worldFilter = v as WorldFilter)"
      />
    </div>

    <template v-if="activeTab === 'npcs'">
      <section class="wd-section social-section">
        <header class="wd-section-head">
          <div class="wd-section-heading">
            <h2>故人</h2>
            <span class="wd-section-hint">相识 {{ activeNpcs.length }} 人</span>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ activeNpcs.length }} 人</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="activeNpcs.length" class="wd-itemgrid social-scroll">
            <article
              v-for="npc in activeNpcs"
              :key="npc.id"
              class="wd-item npc-card"
              :title="`npc.id: ${npc.id}`"
              :data-testid="`npc-${npc.id}`"
              :data-life="npc.lifeState"
              :data-life-saved="npc.lifeSaved"
            >
              <div class="wd-item-art">
                <PlanBArt
                  :art-key="npcArt.get(npc.id) ?? npcArtKey(npc.id)"
                  :label="npc.name"
                  size="sm"
                />
              </div>
              <div class="wd-item-copy">
                <div class="npc-card-title">
                  <b class="wd-item-name">{{ npc.name }}</b>
                  <span class="wd-badge" :class="npc.lifeTone">{{ npc.lifeLabel }}</span>
                  <span class="wd-badge gold">好感 {{ npc.favor }}</span>
                </div>
                <p class="wd-item-sub">
                  {{ npc.role }}<template v-if="npc.realmName"> · {{ npc.realmName }}</template>
                </p>
                <p v-if="npc.lifeState !== 'settled'" class="wd-item-sub muted">
                  {{ npc.lifeNote }}
                </p>
                <div v-if="npc.asks.length" class="npc-asks">
                  <p class="modal-eyebrow">问心</p>
                  <button
                    v-for="ask in npc.asks"
                    :key="ask.index"
                    type="button"
                    class="modal-text-button"
                    :disabled="!canAct || !!ask.action?.disabledReason"
                    :title="ask.action?.disabledReason ?? ask.reply"
                    @click="run(ask.action)"
                  >
                    {{ ask.label }} <span>好感 +{{ ask.favor }}</span>
                    <small v-if="ask.action?.disabledReason" class="wd-badge cinnabar">
                      {{ ask.action.disabledReason }}
                    </small>
                  </button>
                </div>
                <p v-else class="wd-item-sub muted">暂无可问之事。</p>
              </div>
            </article>
          </div>
          <div v-else class="empty">
            <b>故人未至</b>
            <p>多行世事，自会相识。</p>
          </div>
        </div>
      </section>

      <!-- 方向四 · 故人已逝：世界自己在流动，有人会老去、坐化。留一段可追忆的结局，让"失去"被看见。 -->
      <details v-if="passedNpcs.length" class="wd-section social-passed-disclosure">
        <summary class="wd-section-head social-disclosure-head">
          <div class="wd-section-heading">
            <h2>故人已逝</h2>
            <span class="wd-section-hint">此世再无此人</span>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ passedNpcs.length }} 人</span>
          </div>
        </summary>
        <div class="wd-section-body">
          <div class="wd-itemgrid social-scroll">
            <article
              v-for="npc in passedNpcs"
              :key="npc.id"
              class="wd-item npc-card passed"
              :title="`npc.id: ${npc.id}`"
            >
              <div class="wd-item-art" aria-hidden="true">殇</div>
              <div class="wd-item-copy">
                <div class="npc-card-title">
                  <b class="wd-item-name">{{ npc.name }}</b>
                  <span class="wd-badge ink">{{ npc.fate || '已故' }}</span>
                </div>
                <p class="wd-item-sub muted">
                  {{ npc.role }}<template v-if="npc.realmName"> · 终于{{ npc.realmName }}</template>
                </p>
              </div>
            </article>
          </div>
        </div>
      </details>
    </template>

    <template v-else-if="activeTab === 'affairs'">
      <section class="wd-section social-section">
        <header class="wd-section-head">
          <div class="wd-section-heading">
            <h2>待办</h2>
            <span class="wd-section-hint">未了之事</span>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ model.todos.length }} 件</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="model.todos.length" class="wd-itemgrid social-scroll">
            <article v-for="todo in model.todos" :key="todo.id" class="wd-item todo-card">
              <div class="wd-item-art" aria-hidden="true">事</div>
              <div class="wd-item-copy">
                <b class="wd-item-name">{{ todo.title }}</b>
                <p class="wd-item-sub">{{ todo.description }}</p>
                <div class="modal-inline-actions todo-actions">
                  <button
                    v-for="(action, index) in todo.actions"
                    :key="`${todo.id}:${index}`"
                    type="button"
                    class="btn ghost sm"
                    :disabled="!canAct || !!action.disabledReason"
                    :title="action.disabledReason"
                    @click="run(action)"
                  >
                    {{ action.disabledReason ?? action.label }}
                  </button>
                </div>
              </div>
            </article>
          </div>
          <p v-else class="empty">暂无未了之事。</p>
        </div>
      </section>

      <section class="wd-section">
        <header class="wd-section-head">
          <div class="wd-section-heading">
            <h2>钩子</h2>
            <span class="wd-section-hint">未了之缘</span>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ model.hooks.length }} 件</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="model.hooks.length" class="wd-itemgrid social-scroll">
            <article
              v-for="hook in model.hooks"
              :key="hook.id"
              class="wd-item hook-card"
              :class="{ done: hook.done }"
            >
              <div class="wd-item-art" aria-hidden="true">缘</div>
              <div class="wd-item-copy">
                <div class="npc-card-title">
                  <b class="wd-item-name">{{ hook.from }}</b>
                  <span :class="hook.done ? 'wd-badge jade' : 'wd-badge gold'">
                    {{ hook.done ? '已了' : hook.due }}
                  </span>
                </div>
                <p v-if="hook.given" class="wd-item-sub">曾赠：{{ hook.given }}</p>
                <p v-if="hook.hint" class="wd-item-sub muted">{{ hook.hint }}</p>
              </div>
            </article>
          </div>
          <p v-else class="empty">眼下没有未了的钩子。</p>
        </div>
      </section>
    </template>

    <section v-else class="wd-section social-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>世人</h2>
          <span class="wd-section-hint">
            五州人物志 · 已识 {{ metExtCount }} / {{ model.npcExt.length }}
          </span>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge ink">{{ filteredNpcExt.length }} 人</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div v-if="filteredNpcExt.length" class="wd-itemgrid social-scroll">
          <article
            v-for="person in filteredNpcExt"
            :key="person.id"
            class="wd-item npc-card npc-ext-card"
            :class="{ 'npc-ext-unmet': !person.met }"
            :title="`npc.id: ${person.id}`"
            :data-testid="`npc-ext-${person.id}`"
          >
            <div class="wd-item-art">
              <SceneImage
                v-if="person.art"
                :asset-key="person.art"
                :alt="person.name"
                class="npc-ext-portrait"
              />
              <span v-else class="npc-ext-fallback" aria-hidden="true">
                {{ person.name.slice(0, 1) }}
              </span>
            </div>
            <div class="wd-item-copy">
              <div class="npc-card-title">
                <b class="wd-item-name">{{ person.name }}</b>
                <span v-if="person.met" class="wd-badge jade">已识</span>
                <span v-if="person.met" class="wd-badge" :class="person.lifeTone">
                  {{ person.lifeLabel }}
                </span>
              </div>
              <p class="wd-item-sub">{{ person.role }}</p>
              <p v-if="person.locationName" class="wd-item-sub muted">
                {{ person.regionName }} · {{ person.locationName }}
              </p>
              <p v-if="person.look" class="npc-ext-look">{{ person.look }}</p>
            </div>
          </article>
        </div>
        <p v-else class="empty">当前筛选下暂无世人记录。</p>
      </div>
    </section>
  </section>
</template>

<style scoped>
.social-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.social-section {
  margin-top: 0;
}
.social-scroll {
  max-height: var(--wd-pane-scroll-md, clamp(250px, 48vh, 430px));
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.social-disclosure-head {
  cursor: pointer;
  list-style: none;
}
.social-disclosure-head::-webkit-details-marker {
  display: none;
}
.npc-card.passed {
  opacity: 0.72;
  filter: grayscale(0.4);
}
.npc-card.passed .wd-item-art {
  color: var(--muted, #746b5e);
}
.npc-card-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.npc-asks {
  display: grid;
  gap: 5px;
  margin-top: 10px;
}
.npc-asks .modal-text-button {
  display: grid;
  gap: 4px;
  width: 100%;
}
.npc-asks .modal-text-button span {
  float: none;
}
.todo-actions {
  margin-top: 8px;
}
/* F8 · 人物志：26 张 NPC 立绘（512×512），未识者压暗但仍在册 */
.npc-ext-card .wd-item-art {
  width: 56px;
}
.npc-ext-portrait {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-soft);
}
.npc-ext-fallback {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  color: var(--gold-dim);
  font-family: var(--font-title);
  font-size: 22px;
}
.npc-ext-unmet {
  opacity: 0.66;
}
.npc-ext-look {
  margin: 4px 0 0;
  color: var(--muted, #746b5e);
  font-size: 12px;
  line-height: 1.5;
}
</style>
