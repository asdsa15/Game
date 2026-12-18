<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  discipleSendRisk,
  discipleStage,
  reunionView,
  SCHOOL_RULES,
  schoolRuleOf,
  schoolUpkeep,
  toLegacyView,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';
import { npcDisplayName } from '../content-name';
import { sceneKey } from '../scene-assets';
import { npcArtKey } from '../plan-b-art';
import PlanBArt from './PlanBArt.vue';
import SceneImage from './SceneImage.vue';
import EmptyState from './ui/EmptyState.vue';
import SegmentedTabs, { type SegmentedTabItem } from './ui/SegmentedTabs.vue';
import LedgerGraph from './LedgerGraph.vue';

withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false });
const emit = defineEmits<{ 'open-social': [] }>();

const game = useGame();
const tab = ref<'disciples' | 'school' | 'ledger'>('disciples');
const schoolName = ref('青庐');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(record) : [];
const disciples = computed(() => list(legacy.value.disciples));
const school = computed(() => record(legacy.value.school));
const rule = computed(() => schoolRuleOf(legacy.value));
const npcs = computed<({ id: string } & Record<string, unknown>)[]>(() =>
  Object.entries(record(legacy.value.npcs)).map(([id, value]) => ({ id, ...record(value) })),
);
const admit = computed(() => rule.value?.admit ?? 20);
const candidates = computed(() =>
  npcs.value.filter(
    (npc) => npc.met && npc.alive !== false && !npc.disciple && Number(npc.fav ?? 0) >= admit.value,
  ),
);
const npcArt = computed(
  () =>
    new Map(
      (Array.isArray(CONTENT.NPC_POOL) ? CONTENT.NPC_POOL : []).map((row) => {
        const npc = record(row);
        return [String(npc.id ?? ''), typeof npc.art === 'string' ? npc.art : null];
      }),
    ),
);
const discipleArtKey = (disciple: Record<string, unknown>): string | null => {
  const id = String(disciple.npcId ?? '');
  return npcArt.value.get(id) ?? npcArtKey(id);
};
const bondPercent = (value: unknown): number => {
  const bond = Number(value ?? 0);
  return Number.isFinite(bond) ? Math.min(100, Math.max(0, bond)) : 0;
};

function can(name: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(name);
}
function run(name: string, args: unknown[] = []): void {
  if (can(name)) game.dispatch('world-action', { name, args });
}
const panelTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'disciples', label: '师徒', badge: disciples.value.length },
  { id: 'school', label: '道统', badge: rule.value ? rule.value.name : undefined },
  { id: 'ledger', label: '恩怨簿' },
]);

function stageName(value: Record<string, unknown>): string {
  const stage = discipleStage(legacy.value, value, CONTENT);
  return stage.name;
}
const reunions = computed(() => reunionView(legacy.value, CONTENT));
const REUNION_KIND_LABELS: Record<string, string> = {
  aid: '相助',
  broken: '失约',
  competition: '竞争',
  parting: '离别',
  trade: '交易',
};
</script>

<template>
  <section class="relations-panel" aria-label="师徒与道统面板">
    <header v-if="!embedded" class="rp-intro">
      <h2>人事 · 师徒与道统</h2>
      <p>授业、出师、留山与历练各有出路；道统声望只能做出来，不能买来。</p>
    </header>
    <SegmentedTabs
      :model-value="tab"
      :items="panelTabs"
      aria-label="人事分类"
      @update:model-value="(v) => (tab = v as 'disciples' | 'school' | 'ledger')"
    />
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="tab === 'disciples'">
      <div v-if="disciples.length" class="rp-list">
        <section
          v-for="(disciple, index) in disciples"
          :key="String(disciple.id)"
          class="panel rp-card"
        >
          <div class="rp-head">
            <span class="wd-collect-art rp-avatar">
              <PlanBArt
                :art-key="discipleArtKey(disciple)"
                :label="String(disciple.name ?? `弟子 ${index + 1}`)"
              />
            </span>
            <div class="rp-title">
              <h3>{{ disciple.name ?? `弟子 ${index + 1}` }}</h3>
              <span class="wd-badge gold">{{ stageName(disciple) }}</span>
            </div>
          </div>
          <div class="wd-progress rp-bond">
            <div class="wd-progress-head">
              <span class="wd-progress-label">好感</span>
              <strong class="wd-progress-value">{{ disciple.bond ?? 0 }} / 100</strong>
            </div>
            <div
              class="wd-bar"
              role="progressbar"
              aria-label="好感"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="Math.round(bondPercent(disciple.bond))"
              :aria-valuetext="`${disciple.bond ?? 0} / 100`"
            >
              <i
                class="wd-bar-fill"
                :style="{ '--bar-value': bondPercent(disciple.bond) / 100 }"
              ></i>
            </div>
          </div>
          <dl class="rp-facts">
            <dt>修行日数</dt>
            <dd>{{ disciple.days ?? 0 }}</dd>
            <dt>历练折损</dt>
            <dd>{{ Math.round(discipleSendRisk(legacy, disciple) * 100) }}%</dd>
            <dt>差事</dt>
            <dd>{{ disciple.stay ? '留山执事' : '不在门中任职' }}</dd>
          </dl>
          <div class="rp-actions">
            <button
              type="button"
              class="btn sm"
              :disabled="!can('do_dpteach')"
              @click="run('do_dpteach', [disciple.id])"
            >
              授业一旬
            </button>
            <button
              type="button"
              class="btn ghost sm"
              :disabled="!can('do_dpgrad') || stageName(disciple) !== '出师'"
              @click="run('do_dpgrad', [disciple.id])"
            >
              出师
            </button>
            <button
              v-if="disciple.stay"
              type="button"
              class="btn ghost sm"
              :disabled="!can('do_dpunstay')"
              @click="run('do_dpunstay', [disciple.id])"
            >
              免去执事
            </button>
            <button
              v-else
              type="button"
              class="btn ghost sm"
              :disabled="!can('do_dpstay') || stageName(disciple) === '入门'"
              @click="run('do_dpstay', [disciple.id])"
            >
              留山任执事
            </button>
            <button
              type="button"
              class="btn ghost sm"
              :disabled="!can('do_dpsend') || stageName(disciple) === '入门'"
              @click="run('do_dpsend', [disciple.id])"
            >
              遣出历练
            </button>
            <button
              type="button"
              class="btn danger sm"
              :disabled="!can('do_dpbetray')"
              @click="run('do_dpbetray', [disciple.id])"
            >
              逐出门墙
            </button>
          </div>
        </section>
      </div>
      <EmptyState v-else copy-key="empty.renshi" title="门下尚无弟子" art="ui_empty_relation">
        <p>门下尚无弟子。</p>
      </EmptyState>
      <details
        class="play-card rp-card rp-recruit"
        :open="!disciples.length || candidates.length > 0"
      >
        <summary class="rp-recruit-head">
          <span class="rp-recruit-title">收徒</span>
          <span class="wd-badge ink">好感 ≥ {{ admit }} · 可收 {{ candidates.length }}</span>
        </summary>
        <p class="note">
          当前门槛：好感 {{ admit }}。弟子与 NPC 共享身份，留山、先亡与叛师会回写关系。
        </p>
        <div v-if="candidates.length" class="rp-actions">
          <button
            v-for="npc in candidates"
            :key="npc.id"
            type="button"
            class="btn ghost sm"
            :disabled="!can('do_dpadd')"
            :title="`npc.id: ${npc.id}`"
            @click="run('do_dpadd', [npc.id])"
          >
            收 {{ npcDisplayName(npc.name) }} · 好感 {{ npc.fav }}
          </button>
        </div>
        <p v-else class="note">暂无好感足够的人选。</p>
      </details>
    </template>

    <template v-else-if="tab === 'ledger'">
      <LedgerGraph @open-social="emit('open-social')" />
      <section v-if="reunions.length" class="rp-reunions" data-testid="reunion-list">
        <h3>故人再遇</h3>
        <p class="rp-reunion-note">只写真实发生过的前情；没有交情，就没有这些重逢。</p>
        <ul class="rp-reunion-rows">
          <li
            v-for="item in reunions"
            :key="item.id"
            class="rp-reunion"
            :data-testid="`reunion-${item.id}`"
          >
            <span class="wd-badge ink">{{ REUNION_KIND_LABELS[item.kind] ?? item.kind }}</span>
            <b>{{ item.npcName }}</b>
            <p>{{ item.text }}</p>
            <SceneImage
              v-if="item.art && sceneKey(item.art)"
              :asset-key="sceneKey(item.art)!"
              :alt="`${item.npcName}重逢`"
              class="rp-reunion-art"
            />
          </li>
        </ul>
      </section>
    </template>

    <template v-else>
      <template v-if="rule">
        <section class="panel rp-card">
          <div class="rp-head">
            <h3>{{ school.name ?? '青庐' }}</h3>
            <span class="wd-badge gold">门规「{{ rule.name }}」</span>
          </div>
          <dl class="rp-facts">
            <dt>声望</dt>
            <dd>{{ school.rep ?? 0 }}</dd>
            <dt>月支</dt>
            <dd>山门维护 {{ schoolUpkeep(legacy) }} 石</dd>
            <dt>收徒门槛</dt>
            <dd>好感 {{ rule.admit }}</dd>
            <dt>供奉倍率</dt>
            <dd>×{{ rule.stipendMul.toFixed(1) }}</dd>
            <dt>叛徒率</dt>
            <dd>×{{ rule.betrayMul.toFixed(1) }}</dd>
          </dl>
          <p>{{ rule.note }}</p>
          <div class="rp-actions">
            <button
              type="button"
              class="btn sm"
              :disabled="!can('do_schlecture') || !disciples.length"
              @click="run('do_schlecture')"
            >
              讲道一旬
            </button>
            <button
              type="button"
              class="btn ghost sm"
              :disabled="!can('do_schmove') || school.site === legacy.place"
              @click="run('do_schmove')"
            >
              迁山门至此 · 200 石
            </button>
            <button
              v-for="item in SCHOOL_RULES.filter((item) => item.id !== rule?.id)"
              :key="item.id"
              type="button"
              class="btn ghost sm"
              :disabled="!can('do_schrule')"
              @click="run('do_schrule', [item.id])"
            >
              改行「{{ item.name }}」· 50 石
            </button>
          </div>
        </section>
      </template>
      <section v-else class="play-card rp-card">
        <div class="play-kicker">
          <h3>立道统</h3>
          <span class="wd-badge gold">需 800 石</span>
        </div>
        <p>需 800 灵石，且门下已有人。开宗后每月收取山门维护费。</p>
        <label>道号 <input v-model="schoolName" maxlength="8" /></label>
        <div class="rp-actions">
          <button
            v-for="item in SCHOOL_RULES"
            :key="item.id"
            type="button"
            class="btn ghost sm"
            :disabled="!can('do_schfound') || !disciples.length"
            @click="run('do_schfound', [item.id, schoolName])"
          >
            门规「{{ item.name }}」 · 收徒 {{ item.admit }} · 月支 {{ item.upkeep }} 石
          </button>
        </div>
        <p v-if="!disciples.length" class="note">先收一个弟子，再谈门户。</p>
      </section>
    </template>
  </section>
</template>

<style scoped>
.relations-panel {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.relations-panel h2,
.relations-panel h3 {
  margin: 0;
}
.rp-intro p {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 12.5px;
}
.rp-list {
  display: grid;
  gap: 8px;
  max-height: var(--wd-pane-scroll-md, clamp(250px, 48vh, 430px));
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.rp-recruit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  list-style: none;
}
.rp-recruit-head::-webkit-details-marker {
  display: none;
}
.rp-recruit-title {
  padding-left: 8px;
  border-left: 3px solid var(--jade-deep);
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: 1.5px;
}
.rp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 6px 0 0;
}
.rp-card {
  display: grid;
  gap: 6px;
  margin-top: 0;
  padding: 10px 12px;
}
.rp-card p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
}
.rp-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.rp-avatar {
  flex: none;
}
.rp-title {
  display: grid;
  justify-items: start;
  gap: 5px;
  min-width: 0;
}
.rp-bond {
  margin: 6px 0;
}
.rp-facts {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  gap: 4px 10px;
  margin: 0;
}
.rp-facts dd {
  margin: 0;
}
label {
  display: flex;
  align-items: center;
  gap: 8px;
}
input {
  min-width: 0;
}
.rp-empty {
  margin-top: 12px;
}
.rp-reunions {
  display: grid;
  gap: 6px;
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
}
.rp-reunions h3 {
  margin: 0;
  font-size: 13px;
}
.rp-reunion-note {
  margin: 0;
  color: var(--muted);
  font-size: 11.5px;
}
.rp-reunion-rows {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rp-reunion {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  align-items: baseline;
  gap: 6px 8px;
}
.rp-reunion :deep(.rp-reunion-art) {
  grid-column: 1 / -1;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--radius-soft);
  overflow: hidden;
}
.rp-reunion p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
}
@media (max-width: 560px) {
  .rp-head {
    align-items: flex-start;
  }
}
</style>
