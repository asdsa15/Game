<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  daoScarView,
  getTribLayerInfo,
  toLegacyView,
  tribCounterView,
  type DaoScarClearPathId,
  type TribCounter,
} from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';
import { useGame } from '../../stores/game';
import { buildBreakModel } from '../modal-model';
import SceneImage from '../SceneImage.vue';
import { breakSceneKey, tribSceneKey, type SceneAssetKey } from '../../scene-assets';
import { runModalAction } from './useModalActions';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildBreakModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
// P3：破境横幅按境界序，天劫横幅按劫种；缺图由 SceneImage 文字标记回退。
const breakKey = computed<SceneAssetKey | null>(() => breakSceneKey(model.value.realmIndex));
const trib = computed<(Record<string, unknown> & { counter: TribCounter }) | null>(() => {
  const value = legacy.value.trib;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const id = String(row.id ?? '');
  const def = (Array.isArray(CONTENT.TRIBULATION) ? CONTENT.TRIBULATION : []).find(
    (item) => (item as Record<string, unknown>).id === id,
  ) as Record<string, unknown> | undefined;
  return { ...row, ...def, counter: tribCounterView(legacy.value, id, CONTENT) };
});
const tribKey = computed<SceneAssetKey | null>(() =>
  trib.value ? tribSceneKey(trib.value.id) : null,
);
/** F20 劫层：由已完成破境次数派生，纯展示，不参与规则判定。 */
const tribLayer = computed(() =>
  game.state && trib.value
    ? getTribLayerInfo(game.state, trib.value.id, CONTENT)
    : { total: 0, current: 0, layers: [], layer: null },
);
const progress = computed(() => {
  const value = model.value;
  if (value.cultivation === 'shen') {
    return { current: value.xianghuo, need: value.pillarNeed, label: '香火' };
  }
  return { current: value.xiuwei, need: value.need, label: '修为' };
});
const progressPercent = computed(() => {
  const need = progress.value.need;
  return need && need > 0 ? Math.min(100, (progress.value.current / need) * 100) : 100;
});
const steps = computed(() => {
  const flags = [
    model.value.places.some((option) => option.selected),
    model.value.pills.some((option) => option.selected),
    model.value.guards.some((option) => option.selected),
    !model.value.quenchNext,
  ];
  const current = flags.findIndex((done) => !done);
  return ['择地', '备丹', '护法', '淬体'].map((label, index) => ({
    label,
    done: flags[index] ?? false,
    on: index === current,
  }));
});
const actionHint = computed(() =>
  canAct.value ? model.value.breakAction.hint || '准备停当后，即可尝试破境。' : '当前不可破境。',
);
const scarView = computed(() => daoScarView(legacy.value, CONTENT));
const shenMode = ref<'self' | 'borrow' | 'seize'>('self');

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
function clearScar(path: DaoScarClearPathId): void {
  if (canAct.value) game.dispatch('world-action', { name: 'do_clearscar', args: [path] });
}
function startShenBreak(): void {
  if (canAct.value) {
    game.dispatch('world-action', { name: 'do_breakphase', args: ['shen-start', shenMode.value] });
  }
}
</script>

<template>
  <section class="break-modal modal-panel" aria-label="破境准备">
    <!-- P3：破境横幅，按当前境界选图。 -->
    <div v-if="breakKey" class="break-scene" aria-hidden="true">
      <SceneImage :asset-key="breakKey" :alt="`破境横幅`" eager />
    </div>
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">准备项只调整状态；成功率、天劫与后果均由 core 判定。</p>
      </div>
    </div>

    <ol class="wd-steps break-steps" aria-label="破境准备步骤">
      <li
        v-for="(step, index) in steps"
        :key="step.label"
        class="wd-step"
        :class="{ done: step.done, on: step.on }"
      >
        <span class="wd-step-dot" aria-hidden="true">{{ step.done ? '✓' : index + 1 }}</span>
        <span class="wd-step-label">{{ step.label }}</span>
      </li>
    </ol>

    <section class="wd-section break-summary-section">
      <div class="wd-section-body break-summary-body">
        <div>
          <span class="modal-eyebrow">当前境界</span>
          <h3>
            {{ model.realmName }}<small v-if="model.stageName"> · {{ model.stageName }}</small>
          </h3>
        </div>
        <div class="wd-progress break-progress">
          <div class="wd-progress-head">
            <span class="wd-progress-label">{{ progress.label }}</span>
            <strong class="wd-progress-value">
              {{ progress.current.toLocaleString('zh-CN') }} /
              {{ progress.need?.toLocaleString('zh-CN') ?? '圆满' }}
            </strong>
          </div>
          <!-- P5 收尾：填充迁契约 .wd-bar > .wd-bar-fill（scaleX），不再写 width 过渡。 -->
          <div
            class="wd-bar"
            role="progressbar"
            aria-label="破境进度"
            :aria-valuenow="Math.round(progressPercent)"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <i class="wd-bar-fill" :style="{ '--bar-value': progressPercent / 100 }"></i>
          </div>
        </div>
      </div>
    </section>

    <section v-if="trib" class="wd-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>天劫 · {{ trib.name }}</h2>
          <span class="wd-section-hint">验{{ trib.test }}</span>
        </div>
      </header>
      <!-- P3：天劫横幅，按劫种选图（蛊劫是蛊道门面）。 -->
      <div v-if="tribKey" class="break-scene break-scene--trib" aria-hidden="true">
        <SceneImage :asset-key="tribKey" :alt="`${trib.name}横幅`" />
      </div>
      <div class="wd-section-body">
        <p>{{ trib.line }}</p>
        <p>
          克法：{{ trib.counter.text
          }}<b v-if="trib.counter.bonus"> +{{ Math.round(trib.counter.bonus * 100) }}%</b>
        </p>
        <p v-if="trib.counter.gap" class="modal-description">缺口：{{ trib.counter.gap }}</p>
        <!-- F20 劫层：同一次天劫的第几层，只加码与补偿，不替代上面这套判定。 -->
        <p v-if="tribLayer.layer" class="trib-layer" data-testid="trib-layer">
          第 {{ tribLayer.current }} / {{ tribLayer.total }} 层 · {{ tribLayer.layer.name }}：{{
            tribLayer.layer.text
          }}
        </p>
        <p class="modal-description">
          若败：气血落一成、修为跌三成、锁三旬；{{ trib.counter.failCost }}
        </p>
      </div>
    </section>

    <section class="wd-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>地利</h2>
          <span class="wd-section-hint">择一处破境之地</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div class="modal-option-grid">
          <button
            v-for="option in model.places"
            :key="option.value"
            type="button"
            class="modal-option"
            :class="{ on: option.selected }"
            :disabled="!canAct || !!option.action?.disabledReason"
            :title="option.action?.disabledReason"
            @click="run(option.action)"
          >
            <b>{{ option.label }}</b>
            <span>{{ option.selected ? '已选择' : '点击准备' }}</span>
          </button>
        </div>
      </div>
    </section>

    <section class="wd-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>备丹</h2>
          <span class="wd-section-hint">丹药只作准备，不替代劫数</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div class="modal-option-grid">
          <button
            v-for="option in model.pills"
            :key="option.value"
            type="button"
            class="modal-option"
            :class="{ on: option.selected }"
            :disabled="!canAct || !!option.disabledReason"
            :title="option.disabledReason"
            @click="run(option.action)"
          >
            <b>{{ option.label }}</b>
            <span>{{
              option.disabledReason ??
              (option.selected ? '已选择' : option.description || '点击准备')
            }}</span>
          </button>
        </div>
      </div>
    </section>

    <section class="wd-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>护法</h2>
          <span class="wd-section-hint">留一分照应</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div class="modal-option-grid">
          <button
            v-for="option in model.guards"
            :key="option.value"
            type="button"
            class="modal-option"
            :class="{ on: option.selected }"
            :disabled="!canAct || !!option.action?.disabledReason"
            :title="option.action?.disabledReason"
            @click="run(option.action)"
          >
            <b>{{ option.label }}</b>
            <span>{{
              option.action?.disabledReason ??
              (option.selected ? '已选择' : option.description || '点击准备')
            }}</span>
          </button>
        </div>
      </div>
    </section>

    <section class="wd-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>淬体</h2>
          <span class="wd-section-hint">当前 {{ model.quenchLevel }} 阶</span>
        </div>
      </header>
      <div class="wd-section-body break-quench">
        <div>
          <h3>{{ model.quenchNext ? `下一阶 · ${model.quenchNext.name}` : '已至不漏' }}</h3>
          <p v-if="model.quenchNext" class="modal-description">
            灵石 {{ model.quenchNext.stones.toLocaleString('zh-CN') }} ·
            {{ model.quenchNext.herbName }} {{ model.quenchNext.herbOwned }} /
            {{ model.quenchNext.herbNeed }}
          </p>
          <p v-else class="modal-description">当前体魄已淬至尽头。</p>
        </div>
      </div>
    </section>

    <section v-if="scarView.count > 0" class="wd-section" data-testid="break-scar-panel">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>道伤温养</h2>
          <span class="wd-section-hint"
            >当前 {{ scarView.count }} / {{ scarView.cap }} 道 · 破境成算 −{{
              scarView.penaltyPct
            }}%</span
          >
        </div>
      </header>
      <div class="wd-section-body">
        <div class="modal-option-grid">
          <button
            v-for="path in scarView.paths"
            :key="path.id"
            type="button"
            class="modal-option"
            :data-testid="`clear-scar-${path.id}`"
            :disabled="!canAct || !path.available"
            :title="path.disabledReason ?? path.desc"
            @click="clearScar(path.id)"
          >
            <b>{{ path.label }}</b>
            <span>{{ path.disabledReason ?? path.costText }}</span>
          </button>
        </div>
      </div>
    </section>

    <section v-if="model.cultivation === 'shen'" class="wd-section" data-testid="shen-break-mode">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>立愿破柱</h2>
          <span class="wd-section-hint">择香火证道之法，过立愿 / 显圣 / 受敕三关</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div class="modal-option-grid">
          <button
            v-for="item in [
              { id: 'self', label: '自证正祀', note: '成算最稳，不结怨仇' },
              { id: 'borrow', label: '借香合祭', note: '成算次之，稳妥折中' },
              { id: 'seize', label: '夺庙强破', note: '立结死仇，业力大增' },
            ] as const"
            :key="item.id"
            type="button"
            class="modal-option"
            :class="{ on: shenMode === item.id }"
            :data-testid="`shen-mode-${item.id}`"
            @click="shenMode = item.id"
          >
            <b>{{ item.label }}</b>
            <span>{{ item.note }}</span>
          </button>
        </div>
      </div>
    </section>

    <div class="wd-actionbar break-actionbar">
      <p class="wd-actionbar-hint">{{ actionHint }}</p>
      <div class="wd-actionbar-actions">
        <button
          type="button"
          class="btn ghost"
          :disabled="!canAct || !!model.quenchAction.disabledReason"
          :title="model.quenchAction.disabledReason"
          @click="run(model.quenchAction)"
        >
          {{ model.quenchAction.disabledReason ?? model.quenchAction.label }}
        </button>
        <button
          v-if="model.cultivation === 'shen'"
          type="button"
          class="btn"
          data-testid="break-confirm"
          :disabled="!canAct"
          @click="startShenBreak"
        >
          立愿破柱
        </button>
        <button
          v-else
          type="button"
          class="btn"
          data-testid="break-confirm"
          :disabled="!canAct"
          @click="run(model.breakAction)"
        >
          {{ model.breakAction.label }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.break-steps {
  margin-bottom: 12px;
}
.break-summary-section {
  margin-top: 0;
}
.break-summary-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(220px, 320px);
  gap: 16px;
  align-items: center;
}
.break-progress {
  min-width: 0;
}
.break-quench {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.break-actionbar {
  margin-top: 12px;
}
/* P3：破境 / 天劫横幅。 */
.break-scene {
  margin-bottom: 12px;
}
.break-scene :deep(.scene-image) {
  height: clamp(96px, 16vw, 150px);
}
.break-scene--trib {
  margin-bottom: 10px;
}
@media (max-width: 680px) {
  .break-summary-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .break-quench {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
