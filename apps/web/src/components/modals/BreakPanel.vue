<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  breakStatusOf,
  breakTrialWorldView,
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
/** B8：破境资格取 core 同一真源；修为到顶不等于可破，准备入口仍可查看/调整。 */
const breakStatus = computed(() => (game.state ? breakStatusOf(game.state, CONTENT) : null));
const qualificationLines = computed(() => breakStatus.value?.lines ?? []);
/** 仙道入口与神道入口各有自己的真实门槛；双修时两条路分别判断、分别放行。 */
const canBreakXianNow = computed(
  () =>
    !breakStatus.value?.known ||
    qualificationLines.value.find((l) => l.line === 'xian')?.canBreak === true,
);
const canBreakShenNow = computed(
  () =>
    !breakStatus.value?.known ||
    qualificationLines.value.find((l) => l.line === 'shen')?.canBreak === true,
);
const canBreakNow = computed(() =>
  model.value.cultivation === 'shen' ? canBreakShenNow.value : canBreakXianNow.value,
);
const qualificationGates = computed(() =>
  qualificationLines.value.flatMap((line) =>
    line.gate.map((row) => ({
      ...row,
      lineLabel: line.lineLabel,
      lineId: line.line,
    })),
  ),
);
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
const actionHint = computed(() => {
  if (!canAct.value) return '当前不可破境。';
  const status = breakStatus.value;
  if (
    status?.known &&
    !canBreakXianNow.value &&
    !(model.value.cultivation === 'shen' && canBreakShenNow.value)
  ) {
    if (status.atEnd) return '已至此境之巅，没有下一境可破。';
    if (status.resourceFull)
      return `本境资格未齐：${status.missing.join('、') || '尚有未备之项'}。可先按下方来源补缺，准备项仍可调整，暂不能入关。`;
    const pending = status.lines.filter((line) => !line.thresholdMet && !line.atEnd);
    return `${pending.map((line) => `${line.lineLabel} ${line.current}/${line.need} ${line.unit}`).join('，') || '资源未满'}；先补足资源，或先查阅下方资格与退路。`;
  }
  return model.value.breakAction.hint || '准备停当后，即可尝试破境。';
});
const scarView = computed(() => daoScarView(legacy.value, CONTENT));
/** C4 真实破境试炼：风险按种子/本境/尝试固化，准备与照应先落账。 */
const trial = computed(() => breakTrialWorldView(legacy.value));
const majorXian = computed(() => {
  const realms = CONTENT.XIAN_REALMS as Array<{ stages?: string[] }> | undefined;
  const stages = realms?.[model.value.realmIndex]?.stages ?? [];
  return (
    model.value.cultivation !== 'shen' &&
    model.value.realmIndex < 4 &&
    stages.length > 0 &&
    Number(legacy.value.xStage) >= stages.length - 1
  );
});
function startTrial(): void {
  game.dispatch('start-break-trial', undefined);
}
function stepTrial(action: 'push' | 'steady' | 'retreat'): void {
  game.dispatch('step-break-trial', { action });
}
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

    <section
      v-if="breakStatus?.known"
      class="wd-section break-qualification"
      data-testid="break-qualification"
    >
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>破境资格</h2>
          <span class="wd-section-hint">修为/香火到顶只是资源门槛；资格未齐时不入关</span>
        </div>
      </header>
      <div class="wd-section-body">
        <p
          class="break-qualification-status"
          :class="{ ready: breakStatus.ready }"
          data-testid="break-qualification-status"
        >
          {{
            breakStatus.ready
              ? '资格已足，可以择地备丹入关。'
              : breakStatus.text || (breakStatus.atEnd ? '已至此境之巅。' : '本境资格尚未齐备。')
          }}
        </p>
        <ul class="break-line-list">
          <li
            v-for="line in qualificationLines"
            :key="line.line"
            :data-testid="`break-line-${line.line}`"
            :class="{ ready: line.canBreak }"
          >
            <b>{{ line.lineLabel }}</b>
            <span>{{ line.current }} / {{ line.need }} {{ line.unit }}</span>
            <em v-if="line.atEnd">已至尽头</em>
            <em v-else-if="line.canBreak">资格已足，可破</em>
            <em v-else-if="!line.thresholdMet">资源未满</em>
            <em v-else>资源已满，资格未备</em>
          </li>
        </ul>
        <ul v-if="qualificationGates.length" class="break-gate-list">
          <li
            v-for="row in qualificationGates"
            :key="`${row.lineId}:${row.id}`"
            :data-testid="`break-gate-${row.lineId}-${row.id}`"
          >
            <b>{{ row.lineLabel }} · {{ row.label }}</b>
            <span>{{ row.text }}</span>
            <small>可行来源：{{ row.hint }}</small>
          </li>
        </ul>
        <p
          v-else-if="!breakStatus.ready"
          class="modal-description"
          data-testid="break-gap-resource"
        >
          {{ actionHint }}
        </p>
        <p v-if="!breakStatus.ready" class="modal-description" data-testid="break-retreat">
          退路：可先调整准备或离开闭关；未入关不会消耗准备，原目标仍保留，可随时回来。
        </p>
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

    <section v-if="model.favors.length > 0" class="wd-section" data-testid="break-favor-panel">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>照应</h2>
          <span class="wd-section-hint">供药请托所得 · 占护法位，入关才扣除</span>
        </div>
      </header>
      <div class="wd-section-body">
        <template v-for="favor in model.favors" :key="favor.slotId">
          <p class="modal-description" :data-testid="`favor-status-${favor.slotId}`">
            <b>{{ favor.buyerName }}</b> · {{ favor.statusLabel }} · 弃酬
            {{ favor.waivedReward }} 石
          </p>
          <div class="modal-option-grid">
            <button
              type="button"
              class="modal-option"
              :class="{ on: favor.selected }"
              :data-testid="`favor-prepare-${favor.slotId}`"
              :disabled="!canAct || !favor.canPrepare"
              :title="favor.prepareReason || '入关前请其照应：破境失败时损血减半，成功也不返还'"
              @click="run(favor.prepareAction)"
            >
              <b>{{ favor.prepareLabel || `请${favor.buyerName}来照应` }}</b>
              <span>{{
                favor.selected ? '已占本次护法位' : favor.prepareReason || '破境失败时损血减半'
              }}</span>
            </button>
            <button
              v-if="favor.active"
              type="button"
              class="modal-option"
              :data-testid="`favor-rescue-${favor.slotId}`"
              :disabled="!canAct || !favor.canRescue || !favor.rescueAction"
              :title="favor.rescueReason || '花一旬兑现，只认这次破境失败'"
              @click="run(favor.rescueAction)"
            >
              <b>事后求援</b>
              <span>{{ favor.rescueReason || favor.rescueLabel || '清一道新伤或回一半损血' }}</span>
            </button>
          </div>
        </template>
      </div>
    </section>

    <section
      v-if="trial.active || (canAct && canBreakXianNow && majorXian)"
      class="wd-section"
      data-testid="break-trial-panel"
    >
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>大境试炼</h2>
          <span class="wd-section-hint">三关定成败 · 可收功，照应可挡一次失稳</span>
        </div>
      </header>
      <div class="wd-section-body">
        <template v-if="trial.active">
          <p class="modal-description" data-testid="break-trial-status">{{ trial.statusLabel }}</p>
          <p class="modal-description">{{ trial.summary }}</p>
          <div class="modal-option-grid">
            <button
              v-for="choice in trial.choices"
              :key="choice.action"
              type="button"
              class="modal-option"
              :data-testid="`break-trial-${choice.action}`"
              :disabled="!canAct || !!choice.disabledReason"
              :title="choice.disabledReason || choice.hint"
              @click="stepTrial(choice.action)"
            >
              <b>{{ choice.label }}</b>
              <span>{{ choice.disabledReason || choice.hint }}</span>
            </button>
          </div>
        </template>
        <button
          v-else
          type="button"
          class="btn sm"
          data-testid="break-trial-start"
          @click="startTrial"
        >
          开启试炼破境（亲自过关）
        </button>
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

    <section
      v-if="model.cultivation === 'shen' || (model.cultivation === 'both' && canBreakShenNow)"
      class="wd-section"
      data-testid="shen-break-mode"
    >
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
          :disabled="!canAct || !canBreakNow"
          :title="canBreakNow ? '立愿破柱' : actionHint"
          @click="startShenBreak"
        >
          立愿破柱
        </button>
        <button
          v-else
          type="button"
          class="btn"
          data-testid="break-confirm"
          :disabled="!canAct || !canBreakNow"
          :title="canBreakNow ? model.breakAction.hint : actionHint"
          @click="run(model.breakAction)"
        >
          {{ model.breakAction.label }}
        </button>
        <button
          v-if="model.cultivation === 'both' && canBreakShenNow"
          type="button"
          class="btn"
          data-testid="break-shen-confirm"
          :disabled="!canAct"
          title="双修可改以香火立愿破柱"
          @click="startShenBreak"
        >
          立愿破柱（神道）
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
.break-qualification-status {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 13px;
}
.break-qualification-status.ready {
  color: var(--jade-deep);
  font-weight: 600;
}
.break-line-list,
.break-gate-list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.break-line-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  padding: 6px 9px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  color: var(--ink);
  font-size: 13px;
}
.break-line-list li em {
  color: var(--muted);
  font-size: 12px;
  font-style: normal;
}
.break-line-list li.ready em {
  color: var(--jade-deep);
  font-weight: 600;
}
.break-gate-list {
  margin-top: 8px;
}
.break-gate-list li {
  display: grid;
  gap: 2px;
  padding: 6px 9px;
  border-left: 2px solid color-mix(in srgb, var(--gold) 65%, transparent);
  background: color-mix(in srgb, var(--gold) 5%, transparent);
  font-size: 12px;
  line-height: 1.5;
}
.break-gate-list small {
  color: var(--muted);
  font-size: 12px;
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
