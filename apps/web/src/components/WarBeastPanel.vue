<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  BEAST_STAGE2_BRANCHES,
  beastOrderFor,
  beastStanceLabel,
  beastStanceOf,
  supportBeastIndexOf,
  toLegacyView,
  warBeast,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';
import {
  beastEvolSceneKey,
  beastFormationSceneKey,
  beastSceneKey,
  type SceneAssetKey,
} from '../scene-assets';
import { spiritArtKey } from '../plan-b-art';
import PlanBArt from './PlanBArt.vue';
import SceneImage from './SceneImage.vue';
import SegmentedTabs, { type SegmentedTabItem } from './ui/SegmentedTabs.vue';

type BeastTab = 'beasts' | 'formation' | 'class' | 'care';

const game = useGame();
const activeTab = ref<BeastTab>('beasts');
const careAction = ref<'feed' | 'train'>('feed');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(record) : [];

const beasts = computed(() => list(legacy.value.barn));
const war = computed(() => warBeast(legacy.value));
const supportIndex = computed(() => supportBeastIndexOf(legacy.value));
const elements = computed<({ id: string } & Record<string, unknown>)[]>(() =>
  Object.entries({ ...record(CONTENT.ELEMENTS), ...record(CONTENT.MUT_ELEMENTS) }).map(
    ([id, value]) => ({ id, ...record(value) }),
  ),
);

const beastArtKey = (beast: Record<string, unknown>): string | null =>
  spiritArtKey(String(beast.id ?? ''));
const beastScene = (beast: Record<string, unknown>): SceneAssetKey | null =>
  beastSceneKey(beast.id);

const beastGrowth = computed<Record<string, unknown>[]>(() =>
  Array.isArray(CONTENT.BEAST_GROWTH) ? (CONTENT.BEAST_GROWTH as Record<string, unknown>[]) : [],
);
const beastClasses = computed<Record<string, unknown>[]>(() =>
  beastGrowth.value.filter((row) => row.kind !== 'evol'),
);
const beastNextEvol = (beast: Record<string, unknown>): Record<string, unknown> | null => {
  const wantStage = Number(beast.evol ?? 1) + 1;
  if (wantStage > 3) return null;
  return (
    beastGrowth.value.find(
      (row) =>
        row.kind === 'evol' && row.beastId === String(beast.id) && Number(row.stage) === wantStage,
    ) ?? null
  );
};
const beastEvolScene = (beast: Record<string, unknown>): SceneAssetKey | null =>
  beastEvolSceneKey(beast.id, beastNextEvol(beast)?.stage);
/** P0 批次八接线：兽阵阵纹底图（族语义分组：斗/疾攻伐、护/藏守御、聚/混聚灵）。 */
const formationArt = (row: Record<string, unknown>): SceneAssetKey | null =>
  beastFormationSceneKey(row.id);

const formationRows = computed<Record<string, unknown>[]>(() =>
  Array.isArray(CONTENT.BEAST_FORMATION)
    ? (CONTENT.BEAST_FORMATION as Record<string, unknown>[])
    : [],
);
const currentFormation = computed(() => String(record(legacy.value.flags).beastFormation ?? ''));
const formationRowsNow = computed(() =>
  formationRows.value.filter((row) => beasts.value.length >= Number(row.slots ?? 3)),
);
const activeClass = computed(() => String(war.value?.cls ?? ''));
const classScene = (row: Record<string, unknown>): SceneAssetKey =>
  String(row.art) as SceneAssetKey;
const hungryMonths = computed(() =>
  Math.max(0, (game.state?.meta.turn ?? 0) - Number(legacy.value.beastFedMonth ?? 0) - 1),
);
const beastHungry = (beast: Record<string, unknown>): boolean =>
  war.value?.name === beast.name && hungryMonths.value >= 1;
const beastTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'beasts', label: '灵兽', badge: beasts.value.length, tone: 'jade' },
  { id: 'formation', label: '兽阵', badge: formationRowsNow.value.length },
  { id: 'class', label: '定位' },
  { id: 'care', label: '温养' },
]);

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}
</script>

<template>
  <section class="war-beast-panel" data-testid="war-beast-panel" aria-label="主战灵兽面板">
    <header class="wb-bar">
      <SegmentedTabs
        :model-value="activeTab"
        :items="beastTabs"
        aria-label="灵兽分栏"
        @update:model-value="(id) => (activeTab = id as BeastTab)"
      />
      <span class="note tnum wb-summary">
        随行 <b>{{ war?.name ?? '无' }}</b> · 妖力 ×{{ legacy.beastPower ?? 1 }}
        <template v-if="hungryMonths >= 1 && war?.name">
          · <b style="color: var(--cinnabar)">快饿了</b></template
        >
      </span>
    </header>
    <div v-if="beasts.length && activeTab === 'beasts'" class="cp-beast-grid wb-scroll">
      <article
        v-for="(beast, index) in beasts"
        :key="index"
        class="acard cp-beast-card"
        :class="{ on: war?.name === beast.name }"
      >
        <span class="acard-art">
          <SceneImage
            v-if="beastScene(beast)"
            class="cp-beast-art"
            :asset-key="beastScene(beast)!"
            :alt="String(beast.name ?? '灵兽')"
          />
          <PlanBArt v-else :art-key="beastArtKey(beast)" :label="String(beast.name ?? '灵兽')" />
        </span>
        <div class="acard-body">
          <header class="acard-head">
            <strong class="acard-name">{{ beast.name }}</strong>
            <span class="acard-tiers">
              <span v-if="war?.name === beast.name" class="wd-badge jade">主战</span>
              <span v-else-if="supportIndex === index" class="wd-badge gold">援兽</span>
              <span :class="beastHungry(beast) ? 'wd-badge cinnabar' : 'wd-badge jade'">
                {{ beastHungry(beast) ? '饥饿' : '温养' }}
              </span>
              <span v-if="beast.evol" class="wd-badge">第 {{ beast.evol }} 阶</span>
            </span>
          </header>
          <dl class="statgrid statgrid--4 cp-facts">
            <div class="statgrid-cell">
              <dt>亲密</dt>
              <dd>{{ beast.bond }}</dd>
            </div>
            <div class="statgrid-cell">
              <dt>主五行</dt>
              <dd>{{ elements.find((item) => item.id === beast.el)?.name ?? beast.el }}</dd>
            </div>
          </dl>
          <p v-if="beastOrderFor(beast.id)" class="note">
            兽令「{{ beastOrderFor(beast.id)?.orderName }}」：{{ beastOrderFor(beast.id)?.desc }}
          </p>
          <div v-if="war?.name === beast.name" class="acard-actions" aria-label="出战姿态">
            <button
              v-for="stance in ['assist', 'guard', 'standby'] as const"
              :key="stance"
              type="button"
              class="wd-chip"
              :class="{ on: beastStanceOf(beast) === stance }"
              :disabled="!can('do_beast_stance')"
              @click="run('do_beast_stance', [stance])"
            >
              {{ beastStanceLabel(stance) }}
            </button>
          </div>
          <div
            v-if="war?.name === beast.name && BEAST_STAGE2_BRANCHES[String(beast.id ?? '')]"
            class="acard-actions"
            aria-label="二阶进化分叉"
          >
            <button
              v-for="br in BEAST_STAGE2_BRANCHES[String(beast.id ?? '')]"
              :key="br.branchId"
              type="button"
              class="wd-chip"
              :class="{ on: beast.branch === br.branchId }"
              :disabled="!can('do_beast_branch')"
              :title="`${br.role} · ${br.orderBonus}（代价：${br.tradeoff}）`"
              @click="run('do_beast_branch', [br.branchId])"
            >
              {{ br.title }}
            </button>
          </div>
          <p v-if="beastNextEvol(beast)" class="note">
            下一形态：{{ beastNextEvol(beast)?.name }}
            <span v-if="beastNextEvol(beast)?.epithet"
              >（{{ beastNextEvol(beast)?.epithet }}）</span
            >
            · 亲密 {{ beastNextEvol(beast)?.bond }} · 灵石 {{ beastNextEvol(beast)?.stones }}
          </p>
          <SceneImage
            v-if="beastEvolScene(beast)"
            class="cp-beast-art"
            :asset-key="beastEvolScene(beast)!"
            alt=""
          />
          <div class="acard-actions">
            <button
              v-if="war?.name !== beast.name"
              type="button"
              class="btn ghost sm cp-beast-action"
              :disabled="!can('do_beastwar')"
              @click="run('do_beastwar', [index])"
            >
              设为主战
            </button>
            <button
              v-if="war?.name !== beast.name && supportIndex !== index"
              type="button"
              class="btn ghost sm cp-beast-action"
              :disabled="!can('do_beast_support')"
              @click="run('do_beast_support', [index])"
            >
              设为援兽
            </button>
            <button
              type="button"
              class="btn ghost sm cp-beast-action"
              :disabled="!can('do_beastexplore') || war?.name !== beast.name"
              title="带主战兽出山一旬，亲密 +"
              @click="run('do_beastexplore')"
            >
              带兽探索
            </button>
            <button
              type="button"
              class="btn ghost sm cp-beast-action"
              :disabled="!can('do_beastgroom') || war?.name !== beast.name"
              title="每满 100 点梳养，妖力 +2%"
              @click="run('do_beastgroom')"
            >
              梳养 · {{ beast.groomXp ?? 0 }}/100
            </button>
            <button
              type="button"
              class="btn ghost sm cp-beast-action"
              :disabled="!can('do_beastevo') || war?.name !== beast.name || !beastNextEvol(beast)"
              @click="run('do_beastevo')"
            >
              显化进化
            </button>
          </div>
        </div>
      </article>
    </div>
    <div v-if="!beasts.length && activeTab === 'beasts'" class="empty cp-empty">
      <b>尚无主战灵兽</b>
      <p>秘境、坊市与山野机缘皆可结缘。</p>
    </div>

    <section v-if="beasts.length && activeTab === 'formation'" class="panel cp-card">
      <h3>兽阵</h3>
      <p class="note">
        阵位 {{ beasts.length }} / 3 · 当前
        {{ formationRows.find((row) => row.id === currentFormation)?.name ?? '未布阵' }}
      </p>
      <div class="cp-beast-grid">
        <article
          v-for="row in formationRowsNow"
          :key="String(row.id)"
          class="acard cp-beast-card cp-formation-card"
          :class="{ on: String(row.id) === currentFormation }"
        >
          <!-- P0 批次八接线：阵纹横幅替代纯文字卡片（方案 04 §3.2 兽阵阵图底纹）。 -->
          <SceneImage
            v-if="formationArt(row)"
            :asset-key="formationArt(row)!"
            alt=""
            class="cp-formation-art"
          />
          <div class="acard-body">
            <header class="acard-head">
              <strong class="acard-name">{{ row.name }}</strong>
              <span class="acard-tiers">
                <span v-if="String(row.id) === currentFormation" class="wd-badge jade">已布</span>
                <span class="wd-badge">
                  战力 +{{ Math.round(Number(record(row.bonus).power ?? 0) * 100) }}%
                </span>
              </span>
            </header>
            <p class="note">{{ row.desc }}</p>
            <div class="acard-actions">
              <button
                type="button"
                class="btn ghost sm cp-beast-action"
                :disabled="!can('do_beastformation') || String(row.id) === currentFormation"
                @click="run('do_beastformation', [String(row.id)])"
              >
                布此阵
              </button>
            </div>
          </div>
        </article>
      </div>
      <button
        v-if="currentFormation"
        type="button"
        class="btn ghost sm cp-beast-action"
        :disabled="!can('do_beastformation')"
        @click="run('do_beastformation', [''])"
      >
        散阵
      </button>
    </section>

    <section v-if="beasts.length && activeTab === 'class'" class="panel cp-card">
      <h3>灵兽定位</h3>
      <p class="note">
        主战：{{ war?.name ?? '无' }} · 当前定位：
        {{ beastClasses.find((row) => row.id === activeClass)?.name ?? '未定' }}
      </p>
      <div class="cp-class-grid">
        <button
          v-for="row in beastClasses"
          :key="String(row.id)"
          type="button"
          class="cp-class-card"
          :class="{ on: activeClass === String(row.id) }"
          :disabled="!can('do_beastclass')"
          @click="run('do_beastclass', [String(row.id)])"
        >
          <SceneImage :asset-key="classScene(row)" alt="" />
          <b>{{ row.name }}</b>
          <small>{{ row.effect }}</small>
        </button>
      </div>
    </section>

    <section v-if="activeTab === 'care'" class="panel cp-card">
      <h3>温养</h3>
      <p>
        主战：{{ war?.name ?? '无' }} · 妖力 ×{{ legacy.beastPower ?? 1 }} · 饱腹记账
        {{ legacy.beastFedMonth ?? 0 }}
      </p>
      <div class="cp-actions">
        <button
          type="button"
          class="btn sm"
          :disabled="
            !can(careAction === 'feed' ? 'do_beastfeed' : 'do_beasttrain') || !beasts.length
          "
          @click="run(careAction === 'feed' ? 'do_beastfeed' : 'do_beasttrain')"
        >
          照料 · {{ careAction === 'feed' ? '喂养 120 石，亲密 +6' : '调教一旬，妖力 +6%' }}
        </button>
        <button
          v-if="legacy.cultivation === 'shen'"
          type="button"
          class="btn ghost sm"
          :disabled="!can('do_beastofficer') || !beasts.length"
          @click="run('do_beastofficer')"
        >
          封兽官 · 香火 30
        </button>
      </div>
      <div class="cp-care" role="radiogroup" aria-label="照料方式">
        <button
          type="button"
          class="btn ghost sm"
          :class="{ on: careAction === 'feed' }"
          role="radio"
          :aria-checked="careAction === 'feed'"
          @click="careAction = 'feed'"
        >
          喂养
        </button>
        <button
          type="button"
          class="btn ghost sm"
          :class="{ on: careAction === 'train' }"
          role="radio"
          :aria-checked="careAction === 'train'"
          @click="careAction = 'train'"
        >
          调教
        </button>
      </div>
    </section>
  </section>
</template>

<style scoped>
.war-beast-panel {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.wb-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}
.wb-summary {
  font-size: 12px;
}
.wb-summary b {
  color: var(--strong);
}
.wb-scroll {
  max-height: clamp(260px, 50vh, 430px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.war-beast-panel h3 {
  margin: 0;
}
.cp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}
.cp-card {
  margin-top: 12px;
  padding: 12px;
  max-width: 860px;
}
.acard-art {
  display: block;
  width: 96px;
  height: 96px;
  border-radius: var(--radius-soft);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 32%, var(--edge));
}
.acard-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
}
.acard-body {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.acard-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.acard-name {
  font-family: var(--font-title);
  font-size: 17px;
  color: var(--strong);
}
.acard-tiers {
  display: inline-flex;
  gap: 4px;
}
.statgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.statgrid--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.statgrid-cell {
  display: grid;
  gap: 2px;
  padding: 6px 9px;
  border: 1px solid color-mix(in srgb, var(--jade) 26%, var(--edge-faint));
  border-radius: 6px;
  background: color-mix(in srgb, var(--jade) 7%, var(--panel-surface));
}
.statgrid-cell dt {
  color: var(--muted);
  font-size: 12px;
}
.statgrid-cell dd {
  margin: 0;
  color: var(--jade-deep);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.acard-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.cp-beast-grid {
  margin-top: 12px;
}
/* P0 批次八：布阵卡顶部阵纹横幅（替代纯文字卡，方案 205404 阵纹风格）。 */
.cp-formation-card {
  overflow: hidden;
}
.cp-formation-art {
  width: 100%;
  border: 0;
  border-radius: 0;
}
.cp-formation-art :deep(img) {
  object-position: center;
}
.cp-class-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.cp-class-card {
  display: grid;
  gap: 4px;
  padding: 6px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--strong);
  text-align: left;
  cursor: pointer;
}
.cp-class-card.on {
  border-color: var(--jade);
  box-shadow: inset 0 -2px 0 var(--jade);
}
.cp-class-card:disabled {
  opacity: 0.55;
  cursor: default;
}
.cp-class-card :deep(img) {
  border-radius: 4px;
}
.cp-class-card b {
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 1px;
}
.cp-class-card small {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
}
.cp-beast-art {
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-soft);
}
.cp-beast-art :deep(.scene-image__fallback) {
  display: none;
}
.cp-beast-action {
  width: 100%;
  margin-top: auto;
}
.cp-empty {
  margin-top: 12px;
}
.cp-care {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.cp-care .btn.on {
  border-color: var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--gold) 10%, var(--panel-surface));
}
</style>
