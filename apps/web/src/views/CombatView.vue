<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  toLegacyView,
  type CombatState,
  type CultivateState,
  type FoeState,
  type IntentState,
} from '@wendao/core';
import { useGame } from '../stores/game';

interface ContentRow {
  id: string;
  name?: unknown;
  type?: unknown;
  cost?: unknown;
  desc?: unknown;
  eff?: unknown;
  use?: unknown;
  [key: string]: unknown;
}

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const round = (value: unknown): string => Math.round(num(value)).toLocaleString('zh-CN');
const rows = <T,>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);

const combat = computed<CombatState | null>(() => {
  const domain = game.state?.domains.combat;
  if (!domain || typeof domain !== 'object' || Array.isArray(domain)) return null;
  const value = record(domain).combat;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as CombatState)
    : null;
});
const foe = computed<FoeState | null>(() => {
  const value = combat.value?.foe;
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as FoeState) : null;
});
const intent = computed<IntentState | null>(() => {
  const value = combat.value?.foeIntent;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as IntentState)
    : null;
});
const cultivate = computed<CultivateState | null>(() => {
  const value = game.state?.domains.cultivate;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as CultivateState)
    : null;
});
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const allLogs = computed(() => {
  const log = record(game.state?.domains.meta).log;
  return Array.isArray(log) ? (log as Record<string, unknown>[]) : [];
});
const combatLogs = computed(() => {
  const from = num(combat.value?.logFrom);
  return allLogs.value
    .filter((item) => {
      const seq = Number(item.seq);
      return !Number.isFinite(seq) || seq >= from;
    })
    .slice(-60)
    .reverse();
});

const styleName = computed(() => {
  const id = String(foe.value?.style ?? '');
  return rows<ContentRow>('FOE_STYLES').find((row) => row.id === id)?.name ?? '无名散修';
});
const elementName = computed(() => {
  const id = String(foe.value?.el ?? '');
  if (!id) return '无属性';
  const elements = { ...record(CONTENT.ELEMENTS), ...record(CONTENT.MUT_ELEMENTS) };
  return String(record(elements[id]).name ?? id);
});
const traitNames: Record<string, string> = {
  brute: '凶悍',
  veteran: '老辣',
  slippery: '滑溜',
  normal: '寻常',
};
const intentTypes: Record<string, string> = {
  attack: '攻势',
  charge: '蓄力',
  burst: '杀招',
  guard: '守势',
  counter: '反击',
  gather: '聚气',
  flee: '欲遁',
  debuff: '异术',
};

const skillRows = computed(() => rows<ContentRow>('SKILLS'));
const skills = computed(() => {
  const equipped = Array.isArray(legacy.value.skillsEquip)
    ? legacy.value.skillsEquip.map(String)
    : [];
  const known = Array.isArray(legacy.value.skillsKnown) ? legacy.value.skillsKnown.map(String) : [];
  return [...new Set([...equipped, ...known])]
    .map((id) => skillRows.value.find((row) => row.id === id))
    .filter((row): row is ContentRow => !!row);
});
const shentongs = computed(() =>
  Array.isArray(cultivate.value?.shenTong) ? cultivate.value.shenTong.map(String) : [],
);

const combatPillTypes = new Set([
  'hp',
  'hpPct',
  'hpFull',
  'cure',
  'mp',
  'mpPct',
  'mpFull',
  'guard',
  'cleanseCtl',
  'antidote',
  'burst',
  'regen',
  'mix',
]);
const bag = computed(() => record(legacy.value.bag));
const pills = computed(() =>
  rows<ContentRow>('PILL_EXT').filter(
    (row) => num(bag.value[row.id]) > 0 && combatPillTypes.has(String(row.type)),
  ),
);
const talismanBag = computed(() => record(legacy.value.talismans));
const talismans = computed(() =>
  rows<ContentRow>('TALISMANS').filter(
    (row) => row.use === 'combat' && num(talismanBag.value[row.id]) > 0,
  ),
);
const talCd = computed(() => record(combat.value?.talCd));
const pillCount = computed(() => num(combat.value?.pillCount));
const shiLayers = computed(() => num(combat.value?.shiLayers));
const isShen = computed(() => cultivate.value?.cultivation !== 'xian');
const xianghuo = computed(() => num(legacy.value.xianghuo));
const benming = computed(() => record(legacy.value.benming));
const natalForm = computed(() =>
  rows<ContentRow>('NATAL_FORMS').find((row) => row.id === benming.value.form),
);
const deployedBeast = computed(() => record(combat.value?.beast));

const meStatus = computed(() => {
  const c = combat.value;
  if (!c) return [];
  const status: string[] = [];
  if (num(c.mePoison) > 0) status.push(`中毒 ${num(c.mePoison)}`);
  if (num(c.meBurn) > 0) status.push(`灼烧 ${num(c.meBurn)}`);
  if (num(c.meSlow) > 0) status.push(`迟滞 ${num(c.meSlow)}`);
  if (num(c.meLock) > 0) status.push(`锁灵 ${num(c.meLock)}`);
  if (num(c.meGuard) > 0) status.push('护脉');
  if (num(c.talShield) > 0) status.push('符盾');
  if (c.meDodge) status.push('神行');
  if (c.meBurst) status.push('搏命');
  if (num(c.meRegen) > 0) status.push(`生息 ${num(c.meRegen)}`);
  if (c.defending) status.push('守势');
  return status;
});
const foeStatus = computed(() => {
  const c = combat.value;
  if (!c) return [];
  const status: string[] = [];
  if (num(c.foePoison) > 0) status.push(`中毒 ${num(c.foePoison)}`);
  if (num(c.foeBurn) > 0) status.push(`灼烧 ${num(c.foeBurn)}`);
  if (num(c.foeWeaken) > 0) status.push(`压制 ${num(c.foeWeaken)}`);
  if (num(c.foeShred) > 0) status.push(`破甲 ${num(c.foeShred)}`);
  if (num(c.foeSlow) > 0) status.push(`迟滞 ${num(c.foeSlow)}`);
  if (num(c.foeGuard) > 0) status.push('守势');
  if (num(c.foeStun) > 0) status.push('镇压');
  if (num(c.foeCalm) > 0) status.push(`定神 ${num(c.foeCalm)}`);
  return status;
});

const actions = [
  { key: '1', sub: 'attack', label: '普攻', hint: '不耗灵力，稳妥一击' },
  { key: '2', sub: 'defend', label: '防御', hint: '本回合受到伤害减半' },
  { key: '3', sub: 'rest', label: '调息', hint: '恢复灵力，敌方仍行动' },
  { key: '4', sub: 'observe', label: '观察', hint: '看破破绽，下次普攻获益' },
  { key: '5', sub: 'talk', label: '交涉', hint: '以言周旋，尝试止战' },
  { key: '6', sub: 'flee', label: '遁走', hint: '倚身法脱身，失败仍会受击' },
] as const;

function act(sub: string, arg?: unknown): void {
  if (game.phase !== 'combat') return;
  game.dispatch('combat-action', arg === undefined ? { sub } : { sub, arg });
}
function useSkill(name: string): void {
  act('skill', name);
}
function useShentong(name: string): void {
  act('shentong', name);
}
function usePill(id: string): void {
  act('pill', id);
}
function useTalisman(id: string): void {
  act('tal', id);
}
function useCompanion(action: string): void {
  act('ext', action);
}
function useBenmingPre(): void {
  game.dispatch('world-action', { name: 'do_bmpre', args: [] });
}
function warBeastForCombat(view: Record<string, unknown>): Record<string, unknown> {
  const list = Array.isArray(view.barn) ? view.barn : [];
  const index = Math.max(0, Math.min(list.length - 1, Math.trunc(num(view.warBeast))));
  return record(list[index]);
}
function onKeydown(event: KeyboardEvent): void {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, select, textarea')) return;
  const action = actions.find((item) => item.key === event.key);
  if (!action) return;
  event.preventDefault();
  act(action.sub);
}
onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="combat-shell">
    <header class="panel combat-header">
      <div>
        <span class="eyebrow">斗法 · 第 {{ round(combat?.round) }} 回合</span>
        <h1>{{ foe?.name || '无名敌手' }}</h1>
        <p class="note">
          {{ styleName }} · {{ elementName }} · {{ traitNames[String(foe?.trait)] || '寻常' }}
        </p>
      </div>
      <div class="intent-card">
        <span class="note">下回合意图</span>
        <b>{{ intent?.name || '未定' }}</b>
        <p>{{ intent?.intent || `${intentTypes[String(intent?.type)] || '行动'}将至` }}</p>
      </div>
    </header>

    <div class="combat-grid">
      <aside class="panel combat-side foe-card">
        <div class="panel-head">
          <h2>敌方</h2>
          <span class="hint">位阶 {{ foe?.rank ?? 0 }}</span>
        </div>
        <div class="panel-body">
          <div class="meter">
            <span>气血</span><b>{{ round(foe?.hp) }} / {{ round(foe?.hpMax) }}</b
            ><i
              ><em
                :style="{
                  width: `${Math.min(100, (num(foe?.hp) / Math.max(1, num(foe?.hpMax))) * 100)}%`,
                }"
            /></i>
          </div>
          <dl class="status-list">
            <dt>战力</dt>
            <dd>{{ round(foe?.power) }}</dd>
            <dt>流派</dt>
            <dd>{{ styleName }}</dd>
            <dt>属性</dt>
            <dd>{{ elementName }}</dd>
          </dl>
          <div class="chips">
            <span v-for="item in foeStatus" :key="item">{{ item }}</span>
          </div>
        </div>
      </aside>

      <main class="panel combat-main">
        <div class="panel-head">
          <h2>战况</h2>
          <span class="hint">最近 {{ combatLogs.length }} 条</span>
        </div>
        <div class="panel-body">
          <div class="me-vitals">
            <div class="meter">
              <span>我方气血</span><b>{{ round(legacy.hp) }} / {{ round(legacy.hpMax) }}</b
              ><i
                ><em
                  :style="{
                    width: `${Math.min(100, (num(legacy.hp) / Math.max(1, num(legacy.hpMax))) * 100)}%`,
                  }"
              /></i>
            </div>
            <div class="meter">
              <span>灵力</span><b>{{ round(legacy.mp) }} / {{ round(legacy.mpMax) }}</b
              ><i
                ><em
                  class="mana"
                  :style="{
                    width: `${Math.min(100, (num(legacy.mp) / Math.max(1, num(legacy.mpMax))) * 100)}%`,
                  }"
              /></i>
            </div>
          </div>
          <div class="chips me-chips">
            <span v-if="shiLayers">势 {{ shiLayers }} 层</span
            ><span v-for="item in meStatus" :key="item">{{ item }}</span>
          </div>
          <p v-if="game.error" class="err">{{ game.error }}</p>
          <p v-else-if="game.notice" class="ok">{{ game.notice }}</p>
          <ol class="combat-log">
            <li
              v-for="(log, index) in combatLogs"
              :key="Number(log.seq ?? index)"
              :class="String(log.cls ?? '')"
            >
              <p>{{ log.txt }}</p>
            </li>
          </ol>
          <p v-if="!combatLogs.length" class="empty">兵刃未动。先看敌人意图，再定进退。</p>
        </div>
      </main>

      <aside class="panel combat-side action-card">
        <div class="panel-head">
          <h2>行动</h2>
          <span class="hint">数字键 1–6</span>
        </div>
        <div class="panel-body">
          <div class="action-list">
            <button
              v-for="action in actions"
              :key="action.sub"
              class="combat-action"
              @click="act(action.sub)"
            >
              <span class="key">{{ action.key }}</span><b>{{ action.label }}</b
              ><small>{{ action.hint }}</small>
            </button>
          </div>

          <section v-if="deployedBeast.hp" class="combat-gear">
            <h3>
              灵兽 · {{ deployedBeast.name }} {{ round(deployedBeast.hp) }}/{{
                round(deployedBeast.hpMax)
              }}
            </h3>
            <button class="gear-row" @click="useCompanion('beast_atk')">
              <b>令兽攻</b><span>听令取决于亲密</span>
            </button>
            <button class="gear-row" @click="useCompanion('beast_guard')">
              <b>令兽护</b><span>下一击由灵兽承受一半</span>
            </button>
            <button
              v-if="
                Number(legacy.beastPower ?? 1) >= 1.5 &&
                Number(warBeastForCombat(legacy).bond ?? 0) >= 60
              "
              class="gear-row"
              @click="useCompanion('beast_skill')"
            >
              <b>令兽显化</b><span>兽血 −10% · 伤害 ×1.5</span>
            </button>
          </section>

          <section v-if="benming.form && Number(benming.tier) >= 2" class="combat-gear">
            <h3>本命 · {{ benming.name }}</h3>
            <button
              class="gear-row"
              :disabled="num(legacy.mp) < num(natalForm?.skillCost) || Number(benming.dmg) >= 80"
              @click="useCompanion('bm_skill')"
            >
              <b>{{ natalForm?.skill ?? '本命法技' }}</b><span
                >耗灵 {{ num(natalForm?.skillCost) }} · 器损 +6</span
              >
            </button>
            <button
              v-if="Number(benming.tier) >= 3 && !combat?.bmPreUsed"
              class="gear-row"
              @click="useBenmingPre"
            >
              <b>本命出鞘</b><span>本场一次 · 挡下一击</span>
            </button>
          </section>

          <section v-if="shiLayers" class="combat-gear">
            <h3>势</h3>
            <button class="gear-row" @click="act('shi')">
              <b>借势反震</b><span>{{ shiLayers }} 层 · 守势</span>
            </button>
          </section>

          <section v-if="skills.length" class="combat-gear">
            <h3>术法</h3>
            <button
              v-for="skill in skills"
              :key="skill.id"
              class="gear-row"
              :disabled="num(legacy.mp) < num(skill.cost)"
              @click="useSkill(String(skill.name))"
            >
              <b>{{ skill.name }}</b><span
                >耗灵 {{ num(skill.cost) }} · {{ skill.desc || skill.eff || '术法' }}</span
              >
            </button>
          </section>

          <section v-if="shentongs.length" class="combat-gear">
            <h3>神通</h3>
            <button
              v-for="name in shentongs"
              :key="name"
              class="gear-row"
              @click="useShentong(name)"
            >
              <b>{{ name }}</b><span>本场一次</span>
            </button>
          </section>

          <section v-if="isShen && xianghuo >= 50" class="combat-gear">
            <h3>权柄</h3>
            <button class="gear-row" @click="act('quanbing')">
              <b>动用权柄</b><span>耗香火 50</span>
            </button>
          </section>

          <section v-if="pills.length" class="combat-gear">
            <h3>
              丹药 <span class="note">本场余 {{ Math.max(0, 2 - pillCount) }} 次</span>
            </h3>
            <button
              v-for="pill in pills"
              :key="pill.id"
              class="gear-row"
              :disabled="pillCount >= 2"
              @click="usePill(pill.id)"
            >
              <b>{{ pill.name }} ×{{ num(bag[pill.id]) }}</b
              ><span>{{ pill.desc || pill.eff || '丹药' }}</span>
            </button>
          </section>

          <section v-if="talismans.length" class="combat-gear">
            <h3>符箓</h3>
            <button
              v-for="talisman in talismans"
              :key="talisman.id"
              class="gear-row"
              :disabled="num(talCd[talisman.id]) > 0"
              @click="useTalisman(talisman.id)"
            >
              <b>{{ talisman.name }} ×{{ num(talismanBag[talisman.id]) }}</b
              ><span>{{
                num(talCd[talisman.id]) > 0
                  ? `冷却 ${num(talCd[talisman.id])} 回合`
                  : talisman.eff || '符箓'
              }}</span>
            </button>
          </section>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.combat-shell {
  display: grid;
  gap: 14px;
}
.combat-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  padding: 16px 18px;
}
.combat-header h1 {
  margin: 4px 0 0;
  font-size: 28px;
  letter-spacing: 5px;
}
.combat-header p {
  margin: 2px 0;
}
.intent-card {
  min-width: 260px;
  max-width: 420px;
  padding: 10px 14px;
  border-left: 3px solid var(--cinnabar);
  background: var(--paper2);
  border-radius: 0 6px 6px 0;
}
.intent-card b {
  display: block;
  color: var(--cinnabar);
  letter-spacing: 2px;
}
.intent-card p {
  font-size: 13px;
}
.combat-grid {
  display: grid;
  grid-template-columns: 220px minmax(320px, 1fr) 300px;
  gap: 14px;
  align-items: start;
}
.combat-side,
.combat-main {
  min-width: 0;
}
.combat-main .panel-body {
  padding: 12px 14px;
}
.me-vitals {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.meter {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 12px;
}
.meter i {
  grid-column: 1 / -1;
  height: 6px;
  background: var(--paper2);
  border-radius: 4px;
  overflow: hidden;
}
.meter em {
  display: block;
  height: 100%;
  background: var(--cinnabar);
}
.meter em.mana {
  background: var(--jade);
}
.status-list {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
  margin: 0;
  font-size: 13px;
}
.status-list dt {
  color: var(--muted);
}
.status-list dd {
  margin: 0;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 12px;
}
.chips span {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--paper2);
  color: var(--muted);
  font-size: 11px;
}
.me-chips {
  margin: 2px 0 10px;
}
.combat-log {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  max-height: 430px;
  overflow: auto;
}
.combat-log li {
  border-bottom: 1px dotted var(--edge);
  padding: 6px 0;
  font-size: 13px;
}
.combat-log p {
  margin: 0;
}
.combat-log .good p {
  color: var(--jade-deep);
}
.combat-log .danger p {
  color: var(--cinnabar);
}
.combat-log .combo p {
  color: var(--gold);
  font-weight: 700;
}
.action-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.combat-action {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 66px;
  padding: 8px 8px 8px 30px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
  cursor: pointer;
}
.combat-action:hover {
  border-color: var(--jade);
  background: #f7fbf8;
}
.combat-action b {
  color: var(--jade-deep);
  letter-spacing: 1px;
}
.combat-action small {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
}
.key {
  position: absolute;
  left: 7px;
  top: 8px;
  width: 17px;
  height: 17px;
  display: grid;
  place-items: center;
  border-radius: 3px;
  background: var(--paper2);
  color: var(--muted);
  font:
    11px ui-monospace,
    monospace;
}
.combat-gear {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--edge);
}
.combat-gear h3 {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--muted);
  letter-spacing: 2px;
  font-weight: 400;
}
.gear-row {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 7px 8px;
  margin-top: 5px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: #fff;
  cursor: pointer;
}
.gear-row:hover:not(:disabled) {
  border-color: var(--jade);
}
.gear-row:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.gear-row b {
  color: var(--jade-deep);
  font-size: 13px;
}
.gear-row span {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.45;
}
@media (max-width: 1080px) {
  .combat-grid {
    grid-template-columns: 190px minmax(0, 1fr);
  }
  .action-card {
    grid-column: 1 / -1;
  }
  .action-list {
    grid-template-columns: repeat(3, 1fr);
  }
}
@media (max-width: 720px) {
  .combat-header {
    align-items: flex-start;
    flex-direction: column;
  }
  .intent-card {
    min-width: 0;
    width: 100%;
    max-width: none;
  }
  .combat-grid {
    grid-template-columns: 1fr;
  }
  .action-card {
    grid-column: auto;
  }
  .action-list {
    grid-template-columns: 1fr 1fr;
  }
  .me-vitals {
    grid-template-columns: 1fr;
    gap: 0;
  }
  .combat-log {
    max-height: 300px;
  }
}
</style>
