<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { fateChoices, fateInfo, toLegacyView, tribCounterView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';
import SvgOrnament from './SvgOrnament.vue';
import { comboArtKey } from '../plan-b-art';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const fate = computed(() => fateInfo(legacy.value));
const choices = computed(() => fateChoices(legacy.value));
const realmName = computed(() => {
  const realm = legacy.value.xRealm;
  const rows = Array.isArray(CONTENT.XIAN_REALMS) ? CONTENT.XIAN_REALMS : [];
  const row = rows[typeof realm === 'number' ? realm : 0] as Record<string, unknown> | undefined;
  return typeof row?.name === 'string' ? row.name : '未入道';
});
const tribRows = computed(
  () =>
    (Array.isArray(CONTENT.TRIBULATION) ? CONTENT.TRIBULATION : []) as Record<string, unknown>[],
);
const comboRows = computed(
  () => (Array.isArray(CONTENT.COMBOS) ? CONTENT.COMBOS : []) as Record<string, unknown>[],
);
const comboConditions: Record<string, string> = {
  foeBurn: '敌人灼烧',
  seq: '雷剑连续衔接',
  foeWeaken: '敌人受压制',
  foeShred: '敌人破甲',
  hpHigh: '我方气血充足',
  hpLow: '我方气血低落',
  wasGuard: '前招为守势',
  foeCalm: '敌人被镇压',
};
function comboCondition(value: unknown): string {
  const key = String(value ?? '');
  return comboConditions[key] ?? key;
}
const tribCounters = computed(() =>
  Object.fromEntries(
    tribRows.value.map((row) => [
      String(row.id),
      tribCounterView(legacy.value, String(row.id), CONTENT),
    ]),
  ),
);
const currentTrib = computed(() => {
  const value = legacy.value.trib;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
});
const gongfaName = computed(() => {
  const id = legacy.value.daogong;
  const rows = Array.isArray(CONTENT.GONGFA) ? CONTENT.GONGFA : [];
  const row = rows.find((item) => (item as Record<string, unknown>).id === id) as
    Record<string, unknown> | undefined;
  return typeof row?.name === 'string' ? row.name : typeof id === 'string' ? id : '未定';
});
const quench = computed(() => legacy.value.quench ?? 0);
const artsCount = computed(() => (Array.isArray(legacy.value.arts) ? legacy.value.arts.length : 0));
const sectName = computed(() => {
  const sect = legacy.value.sect;
  return sect && typeof sect === 'object' ? '已入宗门' : '散修';
});
const discipleCount = computed(() =>
  Array.isArray(legacy.value.disciples) ? legacy.value.disciples.length : 0,
);
const fixedCost = computed(() => (fate.value?.id === 'fuxin' ? 15 : 0));
const fruit = computed(() => {
  const value = legacy.value.daoFruit;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
});

function canRun(name: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(name);
}

function run(name: 'do_fateadv' | 'do_faterr'): void {
  if (!canRun(name)) return;
  game.dispatch('world-action', { name, args: [] });
}
</script>

<template>
  <section class="build-panel" aria-label="构筑面板">
    <SvgOrnament name="corner_bamboo" class="bp-corner" />
    <header class="bp-heading">
      <div>
        <h2>构筑 · {{ realmName }}</h2>
        <p>命格的代价、天劫的缺口与每月开销，共同构成这条修行路。</p>
      </div>
      <span>灵石 {{ Math.round(Number(legacy.stones ?? 0)).toLocaleString('zh-CN') }}</span>
    </header>

    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <section class="bp-section" aria-labelledby="bp-fate">
      <h3 id="bp-fate">命格</h3>
      <template v-if="fate">
        <dl class="bp-facts">
          <dt>道痕</dt>
          <dd>{{ fate.name }} · {{ fate.tier }} 阶</dd>
          <dt>收益</dt>
          <dd class="good">{{ fate.gain }}</dd>
          <dt>代价</dt>
          <dd class="danger">{{ fate.cost }}</dd>
        </dl>
        <div class="bp-actions">
          <button
            type="button"
            :disabled="!canRun('do_fateadv') || !fate.canAdvance"
            :title="
              fate.canAdvance ? fate.advanceRequirement : `进阶需：${fate.advanceRequirement}`
            "
            @click="run('do_fateadv')"
          >
            {{
              fate.canAdvance
                ? `进阶 · ${fate.advanceRequirement}`
                : `进阶需：${fate.advanceRequirement}`
            }}
          </button>
          <button
            type="button"
            :disabled="!canRun('do_faterr') || !fate.canReroll"
            @click="run('do_faterr')"
          >
            {{ fate.canReroll ? '重悟 · 一旬 · 修为散七成' : '重悟已用' }}
          </button>
        </div>
      </template>
      <template v-else>
        <p class="note">
          尚未择痕。下一次跨大境界破境后，可从以下候选中选择；重悟时候选会随本世行为重排。
        </p>
        <div class="bp-choice-grid">
          <article v-for="choice in choices" :key="choice.id">
            <b>{{ choice.name }}</b>
            <p class="good">{{ choice.gain }}</p>
            <p class="danger">{{ choice.cost }}</p>
          </article>
        </div>
      </template>
    </section>

    <section class="bp-section" aria-labelledby="bp-trib">
      <h3 id="bp-trib">天劫</h3>
      <p v-if="currentTrib" class="note">
        当前劫类：<b>{{ currentTrib.name }}</b
        >。破境准备页可查克法、缺口与成功率。
      </p>
      <p v-else class="note">跨大境时方至。劫类由境界固定池与本世行为权重共同决定。</p>
      <div class="bp-trib-grid">
        <article v-for="row in tribRows" :key="String(row.id)">
          <b>{{ row.name }}</b>
          <span>{{ row.test }}</span>
          <p>{{ row.desc }}</p>
          <small>{{ tribCounters[String(row.id)]?.text }}</small>
          <small v-if="tribCounters[String(row.id)]?.gap" class="danger">
            缺口：{{ tribCounters[String(row.id)]?.gap }}
          </small>
        </article>
      </div>
    </section>

    <section class="bp-section" aria-labelledby="bp-combos">
      <h3 id="bp-combos">连招谱</h3>
      <p class="note">前招与后招在战术时钟窗口内衔接，满足各自条件后触发。</p>
      <div class="bp-combo-grid">
        <article v-for="row in comboRows" :key="String(row.id)">
          <div class="bp-combo-title">
            <PlanBArt
              :art-key="comboArtKey(String(row.id))"
              :label="String(row.name ?? row.id)"
              size="sm"
            />
            <b>{{ row.name }}</b>
          </div>
          <span
            >{{ row.prev }} →
            {{ row.cur ?? (row.curKind === 'sword' ? '剑属术法' : row.curKind) }}</span
          >
          <p>{{ row.text }}</p>
          <small>触发：{{ comboCondition(row.cond) }}</small>
        </article>
      </div>
    </section>

    <section v-if="fruit" class="bp-section" aria-labelledby="bp-fruit">
      <h3 id="bp-fruit">百世道果</h3>
      <dl class="bp-facts">
        <dt>道果</dt>
        <dd>{{ fruit.label ?? '无名' }} · 上世分量 {{ fruit.score ?? 0 }}</dd>
        <dt>记取</dt>
        <dd>{{ fruit.note ?? '世界记得你。' }}</dd>
        <dt v-if="fruit.npcName">旧部</dt>
        <dd v-if="fruit.npcName">
          {{ fruit.npcName }}{{ fruit.schoolName ? ` · ${fruit.schoolName}` : '' }}
        </dd>
        <dt v-if="fruit.templeName">旧庙</dt>
        <dd v-if="fruit.templeName">
          {{ fruit.templeName }}{{ fruit.temple ? ' · 每月香火 −15' : '' }}
        </dd>
        <dt v-if="fruit.enemyName">旧怨</dt>
        <dd v-if="fruit.enemyName">{{ fruit.enemyName }}</dd>
      </dl>
    </section>

    <section class="bp-section" aria-labelledby="bp-loadout">
      <h3 id="bp-loadout">功法与靠山</h3>
      <dl class="bp-facts">
        <dt>道基</dt>
        <dd>{{ gongfaName }}</dd>
        <dt>淬体</dt>
        <dd>{{ quench }} 阶</dd>
        <dt>法宝</dt>
        <dd>{{ artsCount }} 件</dd>
        <dt>靠山</dt>
        <dd>{{ sectName }} · 门下 {{ discipleCount }} 人</dd>
        <dt>月账</dt>
        <dd>{{ fixedCost ? `负薪问道 ${fixedCost} 灵石` : '暂无命格固定开销' }}</dd>
      </dl>
    </section>
  </section>
</template>

<style scoped>
.build-panel {
  position: relative;
  min-width: 0;
  color: var(--ink);
}
.bp-corner {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 30px;
  height: 30px;
  color: var(--gold);
  opacity: 0.5;
  pointer-events: none;
}
.bp-heading {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}
.bp-heading h2,
.bp-section h3 {
  margin: 0;
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.bp-heading p,
.note {
  color: var(--muted);
  line-height: 1.7;
}
.bp-section {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--edge);
}
.bp-facts {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 8px 12px;
}
.bp-facts dt {
  color: var(--muted);
}
.bp-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.good {
  color: var(--jade-deep);
}
.danger {
  color: var(--cinnabar);
}
.bp-actions,
.bp-choice-grid,
.bp-trib-grid,
.bp-combo-grid {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}
.bp-choice-grid {
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
}
.bp-trib-grid {
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
}
.bp-combo-grid {
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.bp-combo-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bp-choice-grid article,
.bp-trib-grid article,
.bp-combo-grid article {
  padding: 10px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.bp-choice-grid p,
.bp-trib-grid p,
.bp-combo-grid p {
  margin: 6px 0 0;
  line-height: 1.6;
}
.bp-trib-grid span,
.bp-trib-grid small,
.bp-combo-grid span,
.bp-combo-grid small {
  display: block;
  margin-top: 4px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
button {
  font: inherit;
  padding: 7px 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fffdf8;
  color: var(--ink);
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
@media (max-width: 560px) {
  .bp-heading {
    display: block;
  }
  .bp-heading span {
    display: block;
    margin-top: 8px;
  }
}
</style>
