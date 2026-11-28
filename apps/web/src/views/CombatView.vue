<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView, type CombatState, type FoeState } from '@wendao/core';
import { useGame } from '../stores/game';
import SceneImage from '../components/SceneImage.vue';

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

interface CombatActionInstance {
  id: string;
  source: string;
  label: string;
  sub: string;
  arg?: unknown;
  ready: boolean;
  reason?: string | null;
  hint?: string;
  cost?: { ticks?: number; mp?: number } | null;
  recovery?: number;
  cooldown?: number;
  range?: string;
  requiredRange?: string;
  rangeOk?: boolean;
  currentRange?: string;
  targetPosition?: string;
  tags?: string[];
}

interface IntentBeat {
  at: number;
  type: string;
  name: string;
  tell: string;
  interruptible: boolean;
}

interface CombatEffect {
  id: string;
  type: string;
  label?: string;
  startAt?: number;
  tickAt?: number;
  endAt?: number;
  value?: number;
  pct?: number;
  mul?: number;
  dispel?: boolean;
  interrupt?: boolean;
}

interface VitalCue {
  id: number;
  side: 'me' | 'foe';
  resource: 'hp' | 'mp';
  delta: number;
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
const intentQueue = computed<IntentBeat[]>(() => {
  const value = combat.value?.intentQueue;
  if (Array.isArray(value) && value.length > 0) {
    return value
      .map((item) => {
        const row = record(item);
        return {
          at: num(row.at),
          type: String(row.type ?? 'attack'),
          name: String(row.name ?? '攻击'),
          tell: String(row.tell ?? row.intent ?? '意图将至'),
          interruptible: row.interruptible === true,
        };
      })
      .sort((a, b) => a.at - b.at);
  }
  const legacyIntent = combat.value?.foeIntent;
  if (!legacyIntent || typeof legacyIntent !== 'object' || Array.isArray(legacyIntent)) return [];
  const row = record(legacyIntent);
  return [
    {
      at: num(combat.value?.foeNextAt),
      type: String(row.type ?? 'attack'),
      name: String(row.name ?? '攻击'),
      tell: String(row.intent ?? row.tell ?? '意图将至'),
      interruptible: row.interruptible === true || row.type === 'charge',
    },
  ];
});
const clock = computed(() => num(combat.value?.clock));
const phase = computed(() => String(combat.value?.phase ?? 'player'));
const phaseLabels: Record<string, string> = {
  player: '玩家可行动',
  cast: '调息恢复',
  enemy: '敌方意图将至',
  settle: '战斗结算',
};
const phaseLabel = computed(() => phaseLabels[phase.value] ?? '玩家可行动');
const foeNextAt = computed(() => num(combat.value?.foeNextAt));
const foeIn = computed(() => Math.max(0, foeNextAt.value - clock.value));
const position = computed(() => {
  const value = record(combat.value?.position);
  return {
    me: String(value.me ?? 'mid'),
    foe: String(value.foe ?? 'mid'),
  };
});
const distanceSteps = ['near', 'mid', 'far'] as const;
const distanceNames: Record<string, string> = { near: '近', mid: '中', far: '远' };
const canAct = computed(
  () => phase.value === 'player' && clock.value >= num(combat.value?.playerNextAt),
);
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const playerName = computed(() => String(legacy.value.name || '无名散修'));
const playerRankLabel = computed(() => {
  const cultivation = record(game.state?.domains.cultivate);
  if (cultivation.cultivation !== 'xian') {
    const pillar = rows<ContentRow>('PILLARS')[num(cultivation.pillar)];
    return String(pillar?.name ?? '魔道修士');
  }
  const realm = rows<ContentRow>('XIAN_REALMS')[num(cultivation.xRealm)];
  const stages = Array.isArray(realm?.stages) ? realm.stages.map(String) : [];
  return [String(realm?.name ?? '凡人'), stages[num(cultivation.xStage)]]
    .filter(Boolean)
    .join(' · ');
});
const meHpPercent = computed(() =>
  Math.min(100, Math.max(0, (num(legacy.value.hp) / Math.max(1, num(legacy.value.hpMax))) * 100)),
);
const meMpPercent = computed(() =>
  Math.min(100, Math.max(0, (num(legacy.value.mp) / Math.max(1, num(legacy.value.mpMax))) * 100)),
);
const foeHpPercent = computed(() =>
  Math.min(100, Math.max(0, (num(foe.value?.hp) / Math.max(1, num(foe.value?.hpMax))) * 100)),
);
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
const vitalCues = ref<VitalCue[]>([]);
const cueTimers = new Map<number, ReturnType<typeof setTimeout>>();
let cueSequence = 0;

function latestVitalCue(
  side: VitalCue['side'],
  resource: VitalCue['resource'],
): VitalCue | undefined {
  for (let index = vitalCues.value.length - 1; index >= 0; index -= 1) {
    const cue = vitalCues.value[index];
    if (cue?.side === side && cue.resource === resource) return cue;
  }
  return undefined;
}

function deltaText(cue: VitalCue | undefined): string {
  if (!cue) return '';
  return `${cue.delta > 0 ? '+' : ''}${Math.round(cue.delta).toLocaleString('zh-CN')}`;
}

watch(
  () => [num(legacy.value.hp), num(legacy.value.mp), num(foe.value?.hp)] as const,
  (current, previous) => {
    if (!previous || !combat.value) return;
    const changes = [
      { side: 'me', resource: 'hp', delta: current[0] - previous[0] },
      { side: 'me', resource: 'mp', delta: current[1] - previous[1] },
      { side: 'foe', resource: 'hp', delta: current[2] - previous[2] },
    ] as const;
    for (const change of changes) {
      if (!Number.isFinite(change.delta) || change.delta === 0) continue;
      const cue: VitalCue = { id: ++cueSequence, ...change };
      vitalCues.value = [...vitalCues.value, cue].slice(-8);
      const timer = setTimeout(() => {
        vitalCues.value = vitalCues.value.filter((item) => item.id !== cue.id);
        cueTimers.delete(cue.id);
      }, 1050);
      cueTimers.set(cue.id, timer);
    }
  },
);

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
const shiLayers = computed(() => num(combat.value?.shiLayers));
const actionKeys: Record<string, string> = {
  '1': 'attack',
  '2': 'defend',
  '3': 'rest',
  '4': 'observe',
  '5': 'talk',
  '6': 'flee',
};
const dynamicActions = computed<CombatActionInstance[]>(() => {
  const value = combat.value?.actions;
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const row = record(item);
    const cost = record(row.cost);
    return {
      id: String(row.id ?? row.sub ?? ''),
      source: String(row.source ?? row.sub ?? ''),
      label: String(row.label ?? row.name ?? row.sub ?? '行动'),
      sub: String(row.sub ?? ''),
      arg: row.arg ?? undefined,
      ready: row.ready !== false,
      reason: typeof row.reason === 'string' ? row.reason : null,
      hint: typeof row.hint === 'string' ? row.hint : undefined,
      cost: {
        ticks: num(cost.ticks),
        mp: num(cost.mp),
      },
      recovery: num(row.recovery),
      cooldown: num(row.cooldown),
      range: typeof row.range === 'string' ? row.range : undefined,
      requiredRange:
        typeof row.requiredRange === 'string'
          ? row.requiredRange
          : typeof row.required === 'string'
            ? row.required
            : undefined,
      rangeOk: typeof row.rangeOk === 'boolean' ? row.rangeOk : undefined,
      currentRange:
        typeof row.currentRange === 'string'
          ? row.currentRange
          : typeof row.position === 'string'
            ? row.position
            : undefined,
      targetPosition: typeof row.targetPosition === 'string' ? row.targetPosition : undefined,
      tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    };
  });
});
const readyActions = computed(() => dynamicActions.value.filter((action) => action.ready));
const blockedActions = computed(() => dynamicActions.value.filter((action) => !action.ready));

const effectNames: Record<string, string> = {
  burn: '灼烧',
  poison: '中毒',
  weaken: '压制',
  shred: '破甲',
  slow: '迟滞',
  lock: '锁灵',
  guard: '守势',
  defending: '守势',
  moveUsed: '已移动',
  talBuff: '符增',
  observed: '破绽',
  shield: '符盾',
  dodge: '神行',
  mpSave: '聚灵',
  burst: '搏命',
  meGuard: '护脉',
  regen: '生息',
  frail: '破绽',
  stun: '镇压',
  calm: '定神',
  counter: '反击',
  mark: '标记',
};

function effectItems(side: 'me' | 'foe') {
  const value = record(combat.value?.effects)[side];
  if (Array.isArray(value) && value.length > 0) {
    return value.map((item, index) => {
      const effect = record(item) as unknown as CombatEffect;
      const label = effect.label || effectNames[effect.type] || effect.type;
      const tickIn = num(effect.tickAt) > clock.value ? num(effect.tickAt) - clock.value : 0;
      const endIn = num(effect.endAt) > clock.value ? num(effect.endAt) - clock.value : 0;
      const suffix = tickIn > 0 ? ` · ${tickIn}拍后跳伤` : endIn > 0 ? ` · 余${endIn}拍` : '';
      const tone = ['burn', 'poison', 'frail', 'stun'].includes(effect.type)
        ? 'danger'
        : ['guard', 'shield', 'dodge', 'meGuard', 'regen', 'mpSave'].includes(effect.type)
          ? 'good'
          : 'neutral';
      return { id: effect.id || `${effect.type}-${index}`, label: `${label}${suffix}`, tone };
    });
  }
  const c = combat.value;
  if (!c) return [];
  const status: { id: string; label: string; tone: string }[] = [];
  const add = (id: string, label: string, tone = 'neutral') => status.push({ id, label, tone });
  if (side === 'me') {
    if (num(c.mePoison) > 0) add('mePoison', `中毒 ${num(c.mePoison)}`, 'danger');
    if (num(c.meBurn) > 0) add('meBurn', `灼烧 ${num(c.meBurn)}`, 'danger');
    if (num(c.meSlow) > 0) add('meSlow', `迟滞 ${num(c.meSlow)}`);
    if (num(c.meLock) > 0) add('meLock', `锁灵 ${num(c.meLock)}`);
    if (num(c.meGuard) > 0) add('meGuard', '护脉', 'good');
    if (num(c.talShield) > 0) add('talShield', '符盾', 'good');
    if (c.meDodge) add('meDodge', '神行', 'good');
    if (c.meBurst) add('meBurst', '搏命');
    if (num(c.meRegen) > 0) add('meRegen', `生息 ${num(c.meRegen)}`, 'good');
    if (c.defending) add('defending', '守势', 'good');
  } else {
    if (num(c.foePoison) > 0) add('foePoison', `中毒 ${num(c.foePoison)}`, 'danger');
    if (num(c.foeBurn) > 0) add('foeBurn', `灼烧 ${num(c.foeBurn)}`, 'danger');
    if (num(c.foeWeaken) > 0) add('foeWeaken', `压制 ${num(c.foeWeaken)}`);
    if (num(c.foeShred) > 0) add('foeShred', `破甲 ${num(c.foeShred)}`);
    if (num(c.foeSlow) > 0) add('foeSlow', `迟滞 ${num(c.foeSlow)}`);
    if (num(c.foeGuard) > 0) add('foeGuard', '守势', 'good');
    if (num(c.foeStun) > 0) add('foeStun', '镇压', 'danger');
    if (num(c.foeCalm) > 0) add('foeCalm', `定神 ${num(c.foeCalm)}`);
  }
  return status;
}
const meStatus = computed(() => effectItems('me'));
const foeStatus = computed(() => effectItems('foe'));
const interruptNotice = computed(() => {
  const item = combatLogs.value.find((entry) => String(entry.txt ?? '').includes('打断'));
  if (!item) return null;
  const text = String(item.txt ?? '');
  return { text, key: `${Number(item.seq ?? 0)}:${text}` };
});
const keyLogTones = new Set(['good', 'danger', 'combo']);

function actionKey(sub: string): string {
  return Object.entries(actionKeys).find(([, value]) => value === sub)?.[0] ?? '';
}
function actionHint(action: CombatActionInstance): string {
  if (action.reason) return action.reason;
  if (action.hint) return action.hint;
  const parts: string[] = [];
  if (num(action.cost?.ticks) > 0) parts.push(`${num(action.cost?.ticks)} 拍`);
  if (num(action.cost?.mp) > 0) parts.push(`耗灵 ${num(action.cost?.mp)}`);
  if (num(action.recovery) > 0) parts.push(`恢复 ${num(action.recovery)} 拍`);
  if (num(action.cooldown) > 0) parts.push(`冷却 ${num(action.cooldown)} 拍`);
  if (action.requiredRange && action.requiredRange !== 'any')
    parts.push(`需${distanceNames[action.requiredRange] ?? action.requiredRange}距离`);
  if (action.rangeOk === false) parts.push('距离不符');
  if (action.targetPosition)
    parts.push(`移至${distanceNames[action.targetPosition] ?? action.targetPosition}`);
  return parts.join(' · ') || '可控行动';
}
function act(action: CombatActionInstance): void {
  if (game.phase !== 'combat' || !canAct.value || !action.ready) return;
  game.dispatch(
    'combat-action',
    action.arg === undefined ? { sub: action.sub } : { sub: action.sub, arg: action.arg },
  );
}
function wait(): void {
  if (game.phase !== 'combat') return;
  game.dispatch('combat-wait');
}
function onKeydown(event: KeyboardEvent): void {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, select, textarea, [role="dialog"]')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    wait();
    return;
  }
  const sub = actionKeys[event.key];
  const action = dynamicActions.value.find((item) => item.sub === sub);
  if (!action) return;
  event.preventDefault();
  act(action);
}
onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  for (const timer of cueTimers.values()) clearTimeout(timer);
  cueTimers.clear();
  vitalCues.value = [];
});
</script>

<template>
  <div class="combat-shell">
    <section class="battlefield" aria-label="仙侠战场">
      <div class="battlefield__backdrop" aria-hidden="true">
        <SceneImage asset-key="front_moment_combat" eager class="battlefield__art" />
      </div>
      <header class="panel combat-header">
        <div>
          <span class="eyebrow">斗法 · 战术时钟 {{ clock }} · {{ phaseLabel }}</span>
          <h1>{{ foe?.name || '无名敌手' }}</h1>
          <p class="note">
            {{ styleName }} · {{ elementName }} · {{ traitNames[String(foe?.trait)] || '寻常' }}
          </p>
        </div>
        <div class="intent-card">
          <span class="note">敌方意图时间轴 · 下一拍 {{ foeIn }} 拍后</span>
          <ol class="intent-timeline">
            <li
              v-for="(beat, index) in intentQueue"
              :key="`${beat.at}-${beat.type}-${index}`"
              :class="{
                current: index === 0,
                charge: beat.type === 'charge',
                interruptible: beat.interruptible,
              }"
            >
              <span class="intent-at">{{ Math.max(0, beat.at - clock) }} 拍</span>
              <div>
                <b>{{ beat.name }}</b>
                <small>{{ beat.tell }}</small>
              </div>
              <em v-if="beat.interruptible">可打断</em>
            </li>
          </ol>
          <p v-if="!intentQueue.length" class="note">敌方意图未定</p>
        </div>
      </header>

      <section class="combatant-stage" aria-label="敌我立牌对峙">
        <article
          class="combatant combatant--me"
          :class="{
            'is-hit': (latestVitalCue('me', 'hp')?.delta ?? 0) < 0,
            'is-heal': (latestVitalCue('me', 'hp')?.delta ?? 0) > 0,
          }"
        >
          <SceneImage
            asset-key="front_hero_sword"
            eager
            :alt="`${playerName}御剑立绘`"
            class="combatant__art"
          />
          <div class="combatant__shade" aria-hidden="true"></div>
          <span class="combatant__banner">我方</span>
          <div class="combatant__veil">
            <div class="combatant__identity">
              <b>{{ playerName }}</b>
              <small>{{ playerRankLabel }}</small>
            </div>
            <div class="meter meter--portrait">
              <span>气血</span><b>{{ round(legacy.hp) }} / {{ round(legacy.hpMax) }}</b>
              <i
                role="progressbar"
                aria-label="我方气血"
                aria-valuemin="0"
                :aria-valuemax="Math.max(1, Math.round(num(legacy.hpMax)))"
                :aria-valuenow="Math.round(num(legacy.hp))"
              >
                <em :style="{ width: `${meHpPercent}%` }"></em>
                <span
                  v-if="latestVitalCue('me', 'hp')"
                  :key="latestVitalCue('me', 'hp')?.id"
                  class="meter-pulse"
                  :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                ></span>
              </i>
            </div>
            <div class="chips combatant__status">
              <span v-if="shiLayers">势 {{ shiLayers }} 层</span>
              <span v-for="item in meStatus" :key="item.id" :class="item.tone">{{
                item.label
              }}</span>
            </div>
          </div>
          <span
            v-if="latestVitalCue('me', 'hp')"
            :key="latestVitalCue('me', 'hp')?.id"
            class="vital-float"
            :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
            aria-hidden="true"
            >{{ deltaText(latestVitalCue('me', 'hp')) }}</span
          >
        </article>

        <div class="standoff-seal" aria-hidden="true"><span>对</span><i></i><small>峙</small></div>

        <article
          class="combatant combatant--foe"
          :class="{
            'is-hit': (latestVitalCue('foe', 'hp')?.delta ?? 0) < 0,
            'is-heal': (latestVitalCue('foe', 'hp')?.delta ?? 0) > 0,
          }"
        >
          <SceneImage
            asset-key="front_foe_demon"
            eager
            :alt="`${foe?.name || '无名敌手'}立绘`"
            class="combatant__art"
          />
          <div class="combatant__shade" aria-hidden="true"></div>
          <span class="combatant__banner">敌方</span>
          <div class="combatant__veil">
            <div class="combatant__identity">
              <b>{{ foe?.name || '无名敌手' }}</b>
              <small>位阶 {{ foe?.rank ?? 0 }} · {{ styleName }}</small>
            </div>
            <div class="meter meter--portrait">
              <span>气血</span><b>{{ round(foe?.hp) }} / {{ round(foe?.hpMax) }}</b>
              <i
                role="progressbar"
                aria-label="敌方气血"
                aria-valuemin="0"
                :aria-valuemax="Math.max(1, Math.round(num(foe?.hpMax)))"
                :aria-valuenow="Math.round(num(foe?.hp))"
              >
                <em :style="{ width: `${foeHpPercent}%` }"></em>
                <span
                  v-if="latestVitalCue('foe', 'hp')"
                  :key="latestVitalCue('foe', 'hp')?.id"
                  class="meter-pulse"
                  :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                ></span>
              </i>
            </div>
            <div class="chips combatant__status">
              <span v-for="item in foeStatus" :key="item.id" :class="item.tone">{{
                item.label
              }}</span>
            </div>
          </div>
          <span
            v-if="latestVitalCue('foe', 'hp')"
            :key="latestVitalCue('foe', 'hp')?.id"
            class="vital-float"
            :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
            aria-hidden="true"
            >{{ deltaText(latestVitalCue('foe', 'hp')) }}</span
          >
        </article>
      </section>
    </section>

    <div class="combat-grid">
      <aside class="panel combat-side foe-card">
        <div class="panel-head">
          <h2>敌方</h2>
          <span class="hint">位阶 {{ foe?.rank ?? 0 }}</span>
        </div>
        <div class="panel-body">
          <div class="meter">
            <span>气血</span><b>{{ round(foe?.hp) }} / {{ round(foe?.hpMax) }}</b>
            <span
              v-if="latestVitalCue('foe', 'hp')"
              :key="latestVitalCue('foe', 'hp')?.id"
              class="vital-float vital-float--inline"
              :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
              aria-hidden="true"
              >{{ deltaText(latestVitalCue('foe', 'hp')) }}</span
            >
            <i
              role="progressbar"
              aria-label="敌方气血"
              aria-valuemin="0"
              :aria-valuemax="Math.max(1, Math.round(num(foe?.hpMax)))"
              :aria-valuenow="Math.round(num(foe?.hp))"
            >
              <em :style="{ width: `${foeHpPercent}%` }"></em>
              <span
                v-if="latestVitalCue('foe', 'hp')"
                :key="latestVitalCue('foe', 'hp')?.id"
                class="meter-pulse"
                :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
              ></span>
            </i>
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
            <span v-for="item in foeStatus" :key="item.id" :class="item.tone">{{
              item.label
            }}</span>
          </div>
        </div>
      </aside>

      <main class="panel combat-main">
        <div class="panel-head">
          <h2>战况</h2>
          <span class="hint">最近 {{ combatLogs.length }} 条</span>
        </div>
        <div class="panel-body">
          <div class="distance-strip" aria-label="敌我距离">
            <span>距离</span>
            <div class="distance-track">
              <i
                v-for="step in distanceSteps"
                :key="step"
                :class="{ active: position.me === step, foe: position.foe === step }"
              >
                <b>{{ distanceNames[step] }}</b><small>我</small><em>敌</em>
              </i>
            </div>
            <small
              >我方{{ distanceNames[position.me] }} · 敌方{{ distanceNames[position.foe] }}</small
            >
          </div>
          <div class="me-vitals">
            <div class="meter">
              <span>我方气血</span><b>{{ round(legacy.hp) }} / {{ round(legacy.hpMax) }}</b>
              <span
                v-if="latestVitalCue('me', 'hp')"
                :key="latestVitalCue('me', 'hp')?.id"
                class="vital-float vital-float--inline"
                :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                aria-hidden="true"
                >{{ deltaText(latestVitalCue('me', 'hp')) }}</span
              >
              <i
                role="progressbar"
                aria-label="我方气血"
                aria-valuemin="0"
                :aria-valuemax="Math.max(1, Math.round(num(legacy.hpMax)))"
                :aria-valuenow="Math.round(num(legacy.hp))"
              >
                <em :style="{ width: `${meHpPercent}%` }"></em>
                <span
                  v-if="latestVitalCue('me', 'hp')"
                  :key="latestVitalCue('me', 'hp')?.id"
                  class="meter-pulse"
                  :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                ></span>
              </i>
            </div>
            <div class="meter">
              <span>灵力</span><b>{{ round(legacy.mp) }} / {{ round(legacy.mpMax) }}</b>
              <span
                v-if="latestVitalCue('me', 'mp')"
                :key="latestVitalCue('me', 'mp')?.id"
                class="vital-float vital-float--inline"
                :class="(latestVitalCue('me', 'mp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                aria-hidden="true"
                >{{ deltaText(latestVitalCue('me', 'mp')) }}</span
              >
              <i
                role="progressbar"
                aria-label="灵力"
                aria-valuemin="0"
                :aria-valuemax="Math.max(1, Math.round(num(legacy.mpMax)))"
                :aria-valuenow="Math.round(num(legacy.mp))"
              >
                <em class="mana" :style="{ width: `${meMpPercent}%` }"></em>
                <span
                  v-if="latestVitalCue('me', 'mp')"
                  :key="latestVitalCue('me', 'mp')?.id"
                  class="meter-pulse"
                  :class="(latestVitalCue('me', 'mp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                ></span>
              </i>
            </div>
          </div>
          <div class="chips me-chips">
            <span v-if="shiLayers">势 {{ shiLayers }} 层</span
            ><span v-for="item in meStatus" :key="item.id" :class="item.tone">{{
              item.label
            }}</span>
          </div>
          <p v-if="game.error" class="err">{{ game.error }}</p>
          <p v-else-if="game.notice" class="ok">{{ game.notice }}</p>
          <p
            v-if="interruptNotice"
            :key="interruptNotice.key"
            class="interrupt-banner"
            role="status"
          >
            {{ interruptNotice.text }}
          </p>
          <ol class="combat-log">
            <li
              v-for="(log, index) in combatLogs"
              :key="Number(log.seq ?? index)"
              :class="[
                String(log.cls ?? ''),
                { 'is-latest-key': index === 0 && keyLogTones.has(String(log.cls ?? '')) },
              ]"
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
          <button class="wait-action" :disabled="phase === 'settle'" @click="wait">
            <b>等待至下一事件</b><small>Space · 敌方行动或恢复完成</small>
          </button>
          <section v-if="readyActions.length" class="combat-gear action-group">
            <h3>此刻可用</h3>
            <div class="action-list dynamic-action-list">
              <button
                v-for="action in readyActions"
                :key="action.id"
                class="combat-action"
                :data-test="`action-${action.id}`"
                :disabled="!canAct"
                @click="act(action)"
              >
                <span v-if="actionKey(action.sub)" class="key">{{ actionKey(action.sub) }}</span>
                <b>{{ action.label }}</b><small>{{ actionHint(action) }}</small>
              </button>
            </div>
          </section>

          <section v-if="blockedActions.length" class="combat-gear action-group">
            <h3>暂不可用</h3>
            <div class="action-list dynamic-action-list">
              <button
                v-for="action in blockedActions"
                :key="action.id"
                class="combat-action is-blocked"
                :data-test="`action-${action.id}`"
                disabled
              >
                <span v-if="actionKey(action.sub)" class="key">{{ actionKey(action.sub) }}</span>
                <b>{{ action.label }}</b><small>{{ actionHint(action) }}</small>
              </button>
            </div>
          </section>
          <p v-if="!dynamicActions.length" class="empty">正在推演本局可用行动……</p>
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
.battlefield {
  position: relative;
  isolation: isolate;
  display: grid;
  gap: 14px;
  min-width: 0;
  padding: 14px;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: 8px;
  background: var(--paper2);
  box-shadow: var(--shadow-ink);
}
.battlefield::before,
.battlefield::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.battlefield::before {
  background:
    radial-gradient(
      ellipse at 50% 42%,
      transparent 18%,
      rgba(24, 23, 18, 0.12) 62%,
      rgba(24, 23, 18, 0.4) 100%
    ),
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--paper) 26%, transparent),
      transparent 28%,
      transparent 72%,
      color-mix(in srgb, var(--paper) 72%, transparent)
    );
}
.battlefield::after {
  background: linear-gradient(
    90deg,
    var(--paper) 0%,
    color-mix(in srgb, var(--paper) 58%, transparent) 13%,
    transparent 34%,
    transparent 66%,
    color-mix(in srgb, var(--paper) 58%, transparent) 87%,
    var(--paper) 100%
  );
  opacity: 0.82;
}
.battlefield__backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}
.battlefield .battlefield__art {
  width: 100%;
  height: 100%;
  aspect-ratio: auto !important;
  border: 0;
  border-radius: 0;
  opacity: 0.34;
  filter: grayscale(0.72) contrast(0.92);
}
.battlefield__art :deep(img) {
  object-fit: cover;
  object-position: center;
}
.battlefield .battlefield__art::after {
  border: 0;
}
.combat-header {
  position: relative;
  z-index: 2;
  background: color-mix(in srgb, var(--panel-surface) 90%, transparent);
  backdrop-filter: blur(5px);
}
.combatant-stage {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 48px minmax(0, 1fr);
  align-items: center;
  gap: 14px;
  width: min(100%, 880px);
  min-width: 0;
  margin: 0 auto;
}
.combatant {
  position: relative;
  min-width: 0;
  height: clamp(280px, 30vw, 350px);
  overflow: hidden;
  border: 1px solid var(--gold-dim);
  border-radius: 8px;
  background: var(--paper2);
  box-shadow: 0 12px 28px rgba(24, 23, 18, 0.18);
  isolation: isolate;
  transition:
    border-color 180ms ease,
    box-shadow 180ms ease;
}
.combatant.is-hit {
  border-color: var(--cinnabar);
  box-shadow: 0 0 24px color-mix(in srgb, var(--cinnabar) 24%, transparent);
}
.combatant.is-heal {
  border-color: var(--jade);
  box-shadow: 0 0 24px color-mix(in srgb, var(--jade) 22%, transparent);
}
.combatant .combatant__art {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  aspect-ratio: auto !important;
  border: 0;
  border-radius: 0;
}
.combatant__art :deep(img) {
  object-fit: cover;
  object-position: center top;
  filter: saturate(0.88) contrast(1.03);
}
.combatant--foe .combatant__art :deep(img) {
  transform: scaleX(-1);
}
.combatant .combatant__art::after {
  border: 0;
}
.combatant__shade {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    radial-gradient(circle at 50% 28%, transparent 12%, rgba(24, 23, 18, 0.12) 68%),
    linear-gradient(
      180deg,
      rgba(24, 23, 18, 0.08),
      transparent 28%,
      rgba(24, 23, 18, 0.28) 48%,
      rgba(24, 23, 18, 0.94) 100%
    );
}
.combatant__banner {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 2;
  padding: 1px 9px;
  border: 1px solid var(--gold-dim);
  border-radius: 3px;
  background: color-mix(in srgb, var(--panel-surface) 84%, transparent);
  color: var(--jade-deep);
  font-size: 11px;
  letter-spacing: 3px;
}
.combatant--foe .combatant__banner {
  right: 12px;
  left: auto;
  color: var(--cinnabar);
}
.combatant__veil {
  position: absolute;
  inset: auto 0 0;
  z-index: 2;
  min-width: 0;
  padding: 18px 16px 14px;
  color: var(--strong);
}
.combatant__identity {
  min-width: 0;
  text-shadow: 0 2px 10px rgba(24, 23, 18, 0.72);
}
.combatant__identity b {
  display: block;
  overflow: hidden;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: clamp(21px, 2.4vw, 30px);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 3px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.combatant__identity small {
  display: -webkit-box;
  min-width: 0;
  margin-top: 2px;
  overflow: hidden;
  color: var(--gold-bright);
  font-size: 11px;
  line-height: 1.45;
  letter-spacing: 1px;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.meter--portrait {
  grid-template-columns: minmax(0, 1fr) auto;
  margin: 10px 0 0;
  color: var(--paper);
  font-size: 11px;
}
.meter--portrait > span {
  color: var(--paper);
}
.meter--portrait b {
  color: var(--strong);
  font-variant-numeric: tabular-nums;
}
.meter--portrait i {
  height: 5px;
  background: rgba(250, 246, 238, 0.2);
}
.combatant__status {
  max-height: 44px;
  margin-top: 8px;
  overflow: auto;
}
.combatant__status span {
  max-width: 100%;
  border: 1px solid var(--edge-faint);
  background: color-mix(in srgb, var(--panel-surface) 88%, transparent);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.combatant__status span.good {
  color: var(--jade-deep);
}
.combatant__status span.danger {
  color: var(--cinnabar);
}
.standoff-seal {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  color: var(--gold);
  text-shadow: 0 1px 10px var(--paper);
}
.standoff-seal span {
  display: grid;
  place-items: center;
  width: 42px;
  aspect-ratio: 1;
  border: 1px solid var(--gold);
  outline: 1px solid var(--gold-dim);
  outline-offset: 3px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--panel-surface) 82%, transparent);
  font-family: var(--font-title);
  font-size: 23px;
  line-height: 1;
}
.standoff-seal i {
  width: 1px;
  height: 38px;
  background: linear-gradient(var(--gold), transparent);
}
.standoff-seal small {
  font-family: var(--font-title);
  font-size: 13px;
  letter-spacing: 5px;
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
.intent-timeline {
  list-style: none;
  display: flex;
  gap: 8px;
  margin: 8px 0 0;
  padding: 0 0 4px;
  overflow-x: auto;
}
.intent-timeline li {
  position: relative;
  isolation: isolate;
  flex: 0 0 150px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 2px 8px;
  min-width: 0;
  padding: 8px;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
}
.intent-timeline li > * {
  position: relative;
  z-index: 1;
}
.intent-timeline li::before {
  content: '';
  position: absolute;
  inset: -35%;
  z-index: 0;
  background: radial-gradient(circle, var(--gold-dim), transparent 62%);
  pointer-events: none;
  animation: intent-condense 480ms ease-out both;
}
.intent-timeline li.current {
  border-color: var(--cinnabar);
  box-shadow: inset 0 -2px 0 var(--cinnabar);
}
.intent-timeline li.current::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  border: 1px solid var(--cinnabar);
  border-radius: 5px;
  pointer-events: none;
  animation: intent-pulse 2.6s ease-in-out infinite;
}
.intent-timeline li.charge {
  border-color: var(--gold);
  background: color-mix(in srgb, var(--gold) 13%, var(--panel-surface));
}
.intent-timeline li.charge::before {
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--gold) 48%, transparent),
    transparent 66%
  );
}
.intent-timeline li.charge .intent-at,
.intent-timeline li.charge b,
.intent-timeline li.charge em {
  color: var(--gold-bright);
}
.intent-timeline li.current.charge::after {
  border-color: var(--gold);
}
.intent-timeline li.interruptible {
  border-color: var(--gold);
}
@keyframes intent-condense {
  from {
    opacity: 0.9;
    transform: scale(0.45);
    filter: blur(5px);
  }
  to {
    opacity: 0.42;
    transform: scale(1);
    filter: blur(0);
  }
}
@keyframes intent-pulse {
  0%,
  100% {
    opacity: 0.28;
    box-shadow: inset 0 0 0 0 color-mix(in srgb, var(--cinnabar) 18%, transparent);
  }
  50% {
    opacity: 0.9;
    box-shadow: inset 0 0 16px 0 color-mix(in srgb, var(--cinnabar) 20%, transparent);
  }
}
.intent-at {
  color: var(--gold);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.intent-timeline b {
  display: block;
  color: var(--strong);
  font-size: 13px;
}
.intent-timeline small {
  display: block;
  grid-column: 1 / -1;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.45;
}
.intent-timeline em {
  grid-column: 1 / -1;
  color: var(--gold);
  font-size: 11px;
  font-style: normal;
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
.distance-strip {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  color: var(--muted);
  font-size: 11px;
}
.distance-track {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.distance-track i {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 34px;
  border: 1px solid var(--edge);
  border-radius: 5px;
  background: var(--paper2);
  font-style: normal;
}
.distance-track i.active {
  border-color: var(--jade);
  box-shadow: inset 0 -2px 0 var(--jade);
}
.distance-track i.foe {
  border-color: var(--cinnabar);
  box-shadow: inset 0 -2px 0 var(--cinnabar);
}
.distance-track b {
  color: var(--strong);
}
.distance-track small,
.distance-track em {
  position: absolute;
  top: 2px;
  font-size: 9px;
  font-style: normal;
}
.distance-track small {
  left: 4px;
  color: var(--jade);
}
.distance-track em {
  right: 4px;
  color: var(--cinnabar);
}
.me-vitals {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.meter {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin-bottom: 12px;
  font-size: 12px;
}
.meter > span:first-child,
.meter > b {
  min-width: 0;
}
.meter > b {
  font-variant-numeric: tabular-nums;
}
.meter i {
  position: relative;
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
  transition: width 360ms cubic-bezier(0.22, 0.75, 0.24, 1);
}
.meter em.mana {
  background: var(--jade);
}
.meter-pulse {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.meter-pulse.is-damage {
  background: color-mix(in srgb, var(--cinnabar) 72%, transparent);
  animation: meter-damage 620ms ease-out both;
}
.meter-pulse.is-heal {
  background: color-mix(in srgb, var(--jade) 68%, transparent);
  animation: meter-heal 720ms ease-out both;
}
.vital-float {
  pointer-events: none;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 8px var(--paper);
  animation: vital-rise 1s ease-out both;
}
.vital-float--inline {
  min-width: 34px;
  text-align: right;
  font-size: 11px;
}
.combatant > .vital-float {
  position: absolute;
  top: 37%;
  right: 12px;
  z-index: 4;
  font-size: 16px;
  letter-spacing: 1px;
}
.vital-float.is-damage {
  color: var(--cinnabar);
}
.vital-float.is-heal {
  color: var(--jade-deep);
}
.combatant > .vital-float.is-heal {
  color: var(--jade);
}
@keyframes meter-damage {
  0% {
    opacity: 0.92;
  }
  100% {
    opacity: 0;
  }
}
@keyframes meter-heal {
  0% {
    opacity: 0.86;
  }
  100% {
    opacity: 0;
  }
}
@keyframes vital-rise {
  0% {
    opacity: 0;
    transform: translateY(8px) scale(0.92);
  }
  18% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateY(-22px) scale(1.04);
  }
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
.chips span.good {
  color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 12%, var(--paper2));
}
.chips span.danger {
  color: var(--cinnabar);
  background: color-mix(in srgb, var(--cinnabar) 10%, var(--paper2));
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
  position: relative;
  border-bottom: 1px dotted var(--edge);
  border-left: 2px solid transparent;
  padding: 6px 8px 6px 10px;
  font-size: 13px;
}
.combat-log li.good {
  border-left-color: color-mix(in srgb, var(--jade) 58%, transparent);
  background: color-mix(in srgb, var(--jade) 5%, transparent);
}
.combat-log li.danger {
  border-left-color: color-mix(in srgb, var(--cinnabar) 62%, transparent);
  background: color-mix(in srgb, var(--cinnabar) 5%, transparent);
}
.combat-log li.combo {
  border-left-color: var(--gold);
  background: color-mix(in srgb, var(--gold) 8%, transparent);
}
.combat-log li.is-latest-key {
  animation: key-log-arrive 460ms ease-out both;
}
.combat-log p {
  margin: 0;
  overflow-wrap: anywhere;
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
  letter-spacing: 1px;
}
@keyframes key-log-arrive {
  from {
    opacity: 0.3;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.interrupt-banner {
  margin: 8px 0;
  padding: 8px 10px;
  border: 1px solid var(--gold);
  border-radius: 6px;
  background: color-mix(in srgb, var(--gold) 12%, var(--panel-surface));
  color: var(--gold-bright);
  font-weight: 700;
  letter-spacing: 1px;
  animation: interrupt-flash 520ms ease-out;
}
@keyframes interrupt-flash {
  0% {
    opacity: 0;
    transform: scale(0.96);
  }
  45% {
    opacity: 1;
    transform: scale(1.02);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}
.wait-action {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 8px;
  padding: 8px 10px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  border: 1px solid var(--gold);
  border-radius: 6px;
  background: var(--paper2);
  cursor: pointer;
}
.wait-action b {
  color: var(--gold);
  letter-spacing: 1px;
}
.wait-action small {
  color: var(--muted);
  font-size: 11px;
}
.wait-action:disabled,
.combat-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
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
  background: var(--panel-surface);
  cursor: pointer;
}
.combat-action:hover:not(:disabled) {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 8%, var(--panel-surface));
}
.combat-action.is-blocked {
  background: var(--paper2);
}
.dynamic-action-list {
  max-height: 520px;
  overflow: auto;
  padding-right: 2px;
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
  background: var(--field-surface);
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
  .battlefield {
    gap: 10px;
    padding: 10px;
  }
  .combat-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
  }
  .combat-header h1 {
    font-size: 24px;
    letter-spacing: 3px;
  }
  .intent-card {
    min-width: 0;
    width: 100%;
    max-width: none;
    padding: 10px;
  }
  .combatant-stage {
    grid-template-columns: minmax(0, 1fr) 30px minmax(0, 1fr);
    gap: 6px;
  }
  .combatant {
    height: 250px;
    border-radius: 6px;
  }
  .combatant__banner {
    top: 8px;
    left: 8px;
    padding: 1px 6px;
    font-size: 10px;
    letter-spacing: 2px;
  }
  .combatant--foe .combatant__banner {
    right: 8px;
  }
  .combatant__veil {
    padding: 10px;
  }
  .combatant__identity b {
    font-size: 17px;
    letter-spacing: 1px;
  }
  .combatant__identity small {
    font-size: 10px;
    letter-spacing: 0;
  }
  .meter--portrait {
    gap: 3px;
    margin-top: 8px;
    font-size: 10px;
  }
  .combatant__status {
    max-height: 38px;
    gap: 3px;
    margin-top: 6px;
  }
  .combatant__status span {
    padding: 1px 5px;
    font-size: 9px;
  }
  .combatant > .vital-float {
    right: 8px;
    font-size: 12px;
  }
  .standoff-seal {
    gap: 5px;
  }
  .standoff-seal span {
    width: 28px;
    font-size: 17px;
  }
  .standoff-seal i {
    height: 28px;
  }
  .standoff-seal small {
    font-size: 10px;
    letter-spacing: 2px;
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
  .distance-strip {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 420px) {
  .battlefield {
    gap: 8px;
    padding: 8px;
    border-radius: 6px;
  }
  .combat-header {
    padding: 12px;
  }
  .combat-header h1 {
    font-size: 22px;
  }
  .combatant-stage {
    grid-template-columns: minmax(0, 1fr) 26px minmax(0, 1fr);
    gap: 4px;
  }
  .combatant {
    height: 236px;
  }
  .combatant__veil {
    padding: 8px;
  }
  .combatant__identity b {
    font-size: 16px;
  }
  .combatant__identity small {
    -webkit-line-clamp: 1;
  }
  .meter--portrait {
    font-size: 9px;
  }
  .combatant__status {
    max-height: 34px;
  }
  .standoff-seal span {
    width: 25px;
    font-size: 16px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .combatant,
  .meter em {
    transition: none;
  }
  .intent-timeline li::before,
  .intent-timeline li.current::after,
  .combat-log li.is-latest-key,
  .interrupt-banner,
  .vital-float {
    animation: none;
  }
  .intent-timeline li::before {
    opacity: 0.24;
  }
  .intent-timeline li.current::after {
    opacity: 0.5;
  }
  .meter-pulse {
    display: none;
  }
}
</style>
