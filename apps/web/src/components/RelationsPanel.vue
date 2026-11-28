<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  discipleSendRisk,
  discipleStage,
  SCHOOL_RULES,
  schoolRuleOf,
  schoolUpkeep,
  toLegacyView,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const tab = ref<'disciples' | 'school'>('disciples');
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

function can(name: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(name);
}
function run(name: string, args: unknown[] = []): void {
  if (can(name)) game.dispatch('world-action', { name, args });
}
function stageName(value: Record<string, unknown>): string {
  const stage = discipleStage(legacy.value, value, CONTENT);
  return stage.name;
}
</script>

<template>
  <section class="relations-panel" aria-label="师徒与道统面板">
    <header>
      <h2>人事 · 师徒与道统</h2>
      <p>授业、出师、留山与历练各有出路；道统声望只能做出来，不能买来。</p>
    </header>
    <nav class="rp-tabs" aria-label="人事分类">
      <button type="button" :aria-pressed="tab === 'disciples'" @click="tab = 'disciples'">
        师徒
      </button>
      <button type="button" :aria-pressed="tab === 'school'" @click="tab = 'school'">道统</button>
    </nav>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="tab === 'disciples'">
      <section v-for="(disciple, index) in disciples" :key="String(disciple.id)" class="rp-card">
        <div class="rp-head">
          <h3>{{ disciple.name ?? `弟子 ${index + 1}` }}</h3>
          <span>{{ stageName(disciple) }}</span>
        </div>
        <dl class="rp-facts">
          <dt>修行日数</dt>
          <dd>{{ disciple.days ?? 0 }}</dd>
          <dt>亲密</dt>
          <dd>{{ disciple.bond ?? 0 }}</dd>
          <dt>历练折损</dt>
          <dd>{{ Math.round(discipleSendRisk(legacy, disciple) * 100) }}%</dd>
          <dt>差事</dt>
          <dd>{{ disciple.stay ? '留山执事' : '不在门中任职' }}</dd>
        </dl>
        <div class="rp-actions">
          <button
            type="button"
            :disabled="!can('do_dpteach')"
            @click="run('do_dpteach', [disciple.id])"
          >
            授业一旬
          </button>
          <button
            type="button"
            :disabled="!can('do_dpgrad') || stageName(disciple) !== '出师'"
            @click="run('do_dpgrad', [disciple.id])"
          >
            出师
          </button>
          <button
            v-if="disciple.stay"
            type="button"
            :disabled="!can('do_dpunstay')"
            @click="run('do_dpunstay', [disciple.id])"
          >
            免去执事
          </button>
          <button
            v-else
            type="button"
            :disabled="!can('do_dpstay') || stageName(disciple) === '入门'"
            @click="run('do_dpstay', [disciple.id])"
          >
            留山任执事
          </button>
          <button
            type="button"
            :disabled="!can('do_dpsend') || stageName(disciple) === '入门'"
            @click="run('do_dpsend', [disciple.id])"
          >
            遣出历练
          </button>
          <button
            type="button"
            class="danger"
            :disabled="!can('do_dpbetray')"
            @click="run('do_dpbetray', [disciple.id])"
          >
            逐出门墙
          </button>
        </div>
      </section>
      <p v-if="!disciples.length" class="rp-empty">门下尚无弟子。</p>
      <section class="rp-card">
        <h3>收徒</h3>
        <p class="note">
          当前门槛：好感 {{ admit }}。弟子与 NPC 共享身份，留山、先亡与叛师会回写关系。
        </p>
        <div class="rp-actions">
          <button
            v-for="npc in candidates"
            :key="npc.id"
            type="button"
            :disabled="!can('do_dpadd')"
            @click="run('do_dpadd', [npc.id])"
          >
            收 {{ npc.name ?? npc.id }} · 好感 {{ npc.fav }}
          </button>
        </div>
        <p v-if="!candidates.length" class="note">暂无好感足够的人选。</p>
      </section>
    </template>

    <template v-else>
      <template v-if="rule">
        <section class="rp-card">
          <div class="rp-head">
            <h3>{{ school.name ?? '青庐' }}</h3>
            <span>门规「{{ rule.name }}」</span>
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
              :disabled="!can('do_schlecture') || !disciples.length"
              @click="run('do_schlecture')"
            >
              讲道一旬
            </button>
            <button
              type="button"
              :disabled="!can('do_schmove') || school.site === legacy.place"
              @click="run('do_schmove')"
            >
              迁山门至此 · 200 石
            </button>
            <button
              v-for="item in SCHOOL_RULES.filter((item) => item.id !== rule?.id)"
              :key="item.id"
              type="button"
              :disabled="!can('do_schrule')"
              @click="run('do_schrule', [item.id])"
            >
              改行「{{ item.name }}」· 50 石
            </button>
          </div>
        </section>
      </template>
      <section v-else class="rp-card">
        <h3>立道统</h3>
        <p>需 800 灵石，且门下已有人。开宗后每月收取山门维护费。</p>
        <label>道号 <input v-model="schoolName" maxlength="8" /></label>
        <div class="rp-actions">
          <button
            v-for="item in SCHOOL_RULES"
            :key="item.id"
            type="button"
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
  min-width: 0;
  color: var(--ink);
}
.relations-panel h2,
.relations-panel h3 {
  margin: 0;
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.relations-panel header p,
.note {
  color: var(--muted);
  line-height: 1.7;
}
.rp-tabs,
.rp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}
.rp-tabs button,
.rp-actions button {
  font: inherit;
  padding: 7px 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fffdf8;
  color: var(--ink);
  cursor: pointer;
}
.rp-tabs button[aria-pressed='true'] {
  background: var(--jade-deep);
  color: #fff;
}
.rp-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.rp-actions .danger {
  color: var(--cinnabar);
}
.rp-card {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.rp-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.rp-head span,
.rp-empty {
  color: var(--muted);
}
.rp-facts {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 6px 12px;
}
.rp-facts dt {
  color: var(--muted);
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
  font: inherit;
  padding: 6px 8px;
  border: 1px solid var(--edge);
  border-radius: 4px;
}
</style>
