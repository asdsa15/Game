<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView, type CombatState, type FoeState, type GameEvent } from '@wendao/core';
import { useGame } from '../stores/game';
import SceneImage from '../components/SceneImage.vue';
import PlanBArt from '../components/PlanBArt.vue';
import InkIcon, { type InkIconName } from '../components/InkIcon.vue';
import FxSprite from '../components/FxSprite.vue';
import type { UiFxEvent } from '../ui-art';
import { battleArtKey, combatIntentVisual, foePortraitKey } from '../combat-art';
import { shentongArtKey, skillArtKey } from '../plan-b-art';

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
  artKey?: string | null;
}

interface IntentBeat {
  id: string;
  srcId: string;
  at: number;
  type: string;
  name: string;
  tell: string;
  icon: InkIconName;
  interruptible: boolean;
}

interface CombatEffect {
  id: string;
  type: string;
  label?: string;
  startAt?: number;
  tickAt?: number;
  endAt?: number;
  ticksLeft?: number;
  turns?: number;
  stacks?: number;
  permanent?: boolean;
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

type ActionGroupId = 'attack' | 'arts' | 'guard' | 'item' | 'utility';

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
        const visual = combatIntentVisual(row);
        return {
          id: String(row.id ?? ''),
          srcId: String(row.srcId ?? ''),
          at: num(row.at),
          type: String(row.type ?? 'attack'),
          name: visual.name,
          tell: visual.gloss,
          icon: visual.icon,
          interruptible: row.interruptible === true,
        };
      })
      .sort((a, b) => a.at - b.at);
  }
  const legacyIntent = combat.value?.foeIntent;
  if (!legacyIntent || typeof legacyIntent !== 'object' || Array.isArray(legacyIntent)) return [];
  const row = record(legacyIntent);
  const visual = combatIntentVisual(row);
  return [
    {
      id: String(row.id ?? ''),
      srcId: String(row.srcId ?? ''),
      at: num(combat.value?.foeNextAt),
      type: String(row.type ?? 'attack'),
      name: visual.name,
      tell: visual.gloss,
      icon: visual.icon,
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
const actionStateLabels: Record<string, string> = {
  player: '此刻可用',
  cast: '调息恢复',
  enemy: '敌将出手',
  settle: '结算中',
};
const actionStateLabel = computed(() => actionStateLabels[phase.value] ?? '此刻可用');
const actionStateText = computed(() => (canAct.value ? '此刻可用' : actionStateLabel.value));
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
function barValue(percent: number): string {
  return (Math.min(100, Math.max(0, percent)) / 100).toFixed(3);
}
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
const foeArt = computed(() => foePortraitKey(foe.value));

/* ui-art 战斗 FX（契约 §3.4）：气血/灵力变化与关键行动映射到八事件帧序列；
   连携后的下一次敌方掉血按暴击播；组件按 key 重放、播完自熄，缺帧不渲染。 */
interface CombatFx {
  key: number;
  event: UiFxEvent;
}
const combatFx = ref<{ me: CombatFx | null; foe: CombatFx | null }>({ me: null, foe: null });
let fxSequence = 0;
let pendingCrit = false;
/** 与 useGameMotion 同款批量扫描基线：同 tick 多事件不漏检中间 combo。 */
let seenEvent: GameEvent | null = game.events[0] ?? null;

function triggerFx(side: 'me' | 'foe', event: UiFxEvent): void {
  combatFx.value = { ...combatFx.value, [side]: { key: ++fxSequence, event } };
}

watch(
  () => game.events[0] ?? null,
  (latest) => {
    if (!latest) {
      seenEvent = null;
      return;
    }
    if (latest === seenEvent) return;
    const batch: GameEvent[] = [];
    for (const event of game.events) {
      if (event === seenEvent) break;
      batch.push(event);
    }
    seenEvent = latest;
    for (const event of batch) {
      if (event.type === 'log' && event.cat === 'combat' && event.cls === 'combo') {
        pendingCrit = true;
      }
    }
  },
);

// 收束复位：战斗结束（phase 离开 combat）后挂起的暴击标记不得带入下一战。
watch(
  () => game.phase,
  (current) => {
    if (current !== 'combat') pendingCrit = false;
  },
);
const hitCue = computed(() => {
  for (let index = vitalCues.value.length - 1; index >= 0; index -= 1) {
    const cue = vitalCues.value[index];
    if (cue?.resource === 'hp' && cue.delta < 0) return cue;
  }
  return undefined;
});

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
      if (change.resource === 'hp') {
        if (change.delta < 0) {
          if (change.side === 'me') triggerFx('me', 'fx_hit');
          else {
            triggerFx('foe', pendingCrit ? 'fx_crit' : 'fx_hit');
            pendingCrit = false;
          }
        } else if (change.side === 'me') {
          triggerFx('me', 'fx_heal');
        }
      } else if (change.side === 'me' && change.delta < 0) {
        triggerFx('me', 'fx_spirit_activate');
      }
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
    const source = String(row.source ?? row.sub ?? '');
    const skillName = String(row.arg ?? row.label ?? row.name ?? '');
    const skill =
      source === 'skill'
        ? rows<ContentRow>('SKILLS').find((item) => item.name === skillName)
        : null;
    return {
      id: String(row.id ?? row.sub ?? ''),
      source,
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
      artKey:
        (source === 'skill' && skill?.id ? skillArtKey(String(skill.id)) : null) ??
        (source === 'shentong' ? shentongArtKey(skillName) : null),
    };
  });
});

/* §6.7 行动分组：普攻 / 术法 / 防御 / 道具，周旋承载移距、观察、交涉、遁走与求助。 */
function actionGroupOf(action: CombatActionInstance): ActionGroupId {
  if (action.source === 'talisman' || action.source === 'pill') return 'item';
  if (
    action.source === 'skill' ||
    action.source === 'shentong' ||
    action.source === 'dao' ||
    action.source === 'authority'
  ) {
    return 'arts';
  }
  if (action.sub === 'defend' || action.source === 'shi') return 'guard';
  if (action.source === 'natal') return action.arg === 'bm_pre' ? 'guard' : 'arts';
  if (action.source === 'beast') {
    if (action.arg === 'beast_guard') return 'guard';
    if (action.arg === 'beast_atk') return 'attack';
    return 'arts';
  }
  if (action.sub === 'attack') return 'attack';
  return 'utility';
}
const ACTION_GROUPS: { id: ActionGroupId; label: string }[] = [
  { id: 'attack', label: '普攻' },
  { id: 'arts', label: '术法' },
  { id: 'guard', label: '防御' },
  { id: 'item', label: '道具' },
  { id: 'utility', label: '周旋' },
];
const actionGroups = computed(() =>
  ACTION_GROUPS.map((meta) => ({
    ...meta,
    items: dynamicActions.value
      .filter((action) => actionGroupOf(action) === meta.id)
      .sort((a, b) => Number(b.ready) - Number(a.ready)),
  })).filter((group) => group.items.length > 0),
);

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
const eventEffects = new Set(['defending', 'stun', 'moveUsed']);

function effectCopy(effect: CombatEffect): { label: string; debug?: string } {
  const name = effectNames[effect.type];
  if (!name) return { label: '异状', debug: effect.type };
  const stacks = num(effect.stacks ?? (effect.type === 'mark' ? effect.value : 0));
  const ticksLeft = num(effect.ticksLeft);
  const endTurns =
    num(effect.endAt) > clock.value ? Math.ceil((num(effect.endAt) - clock.value) / 10) : 0;
  const turns = ticksLeft > 0 ? ticksLeft : endTurns > 0 ? endTurns : num(effect.turns);
  let suffix = '';
  if (stacks > 0) suffix = ` · ${Math.round(stacks)} 层`;
  else if (effect.permanent === true) suffix = ' · 持续';
  else if (turns > 0 && !eventEffects.has(effect.type))
    suffix = ` · ${Math.max(1, Math.round(turns))} 回合`;
  return { label: `${name}${suffix}` };
}

function effectItems(side: 'me' | 'foe') {
  const value = record(combat.value?.effects)[side];
  if (Array.isArray(value) && value.length > 0) {
    return value.map((item, index) => {
      const effect = record(item) as unknown as CombatEffect;
      const copy = effectCopy(effect);
      const tone = ['burn', 'poison', 'frail', 'stun'].includes(effect.type)
        ? 'danger'
        : ['guard', 'shield', 'dodge', 'meGuard', 'regen', 'mpSave'].includes(effect.type)
          ? 'good'
          : 'neutral';
      return {
        id: effect.id || `${effect.type}-${index}`,
        label: copy.label,
        debug: copy.debug,
        tone,
      };
    });
  }
  const c = combat.value;
  if (!c) return [];
  const status: { id: string; label: string; tone: string; debug?: string }[] = [];
  const add = (id: string, label: string, tone = 'neutral') => status.push({ id, label, tone });
  if (side === 'me') {
    if (num(c.mePoison) > 0) add('mePoison', `中毒 · ${num(c.mePoison)} 回合`, 'danger');
    if (num(c.meBurn) > 0) add('meBurn', `灼烧 · ${num(c.meBurn)} 回合`, 'danger');
    if (num(c.meSlow) > 0) add('meSlow', `迟滞 · ${num(c.meSlow)} 回合`);
    if (num(c.meLock) > 0) add('meLock', `锁灵 · ${num(c.meLock)} 回合`);
    if (num(c.meGuard) > 0) add('meGuard', '护脉', 'good');
    if (num(c.talShield) > 0) add('talShield', '符盾', 'good');
    if (c.meDodge) add('meDodge', '神行', 'good');
    if (c.meBurst) add('meBurst', '搏命');
    if (num(c.meRegen) > 0) add('meRegen', `生息 · ${num(c.meRegen)} 回合`, 'good');
    if (c.defending) add('defending', '守势', 'good');
  } else {
    if (num(c.foePoison) > 0) add('foePoison', `中毒 · ${num(c.foePoison)} 回合`, 'danger');
    if (num(c.foeBurn) > 0) add('foeBurn', `灼烧 · ${num(c.foeBurn)} 回合`, 'danger');
    if (num(c.foeWeaken) > 0) add('foeWeaken', `压制 · ${num(c.foeWeaken)} 回合`);
    if (num(c.foeShred) > 0) add('foeShred', `破甲 · ${num(c.foeShred)} 回合`);
    if (num(c.foeSlow) > 0) add('foeSlow', `迟滞 · ${num(c.foeSlow)} 回合`);
    if (num(c.foeGuard) > 0) add('foeGuard', '守势', 'good');
    if (num(c.foeStun) > 0) add('foeStun', `镇压`, 'danger');
    if (num(c.foeCalm) > 0) add('foeCalm', `定神 · ${num(c.foeCalm)} 回合`);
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
  if (action.reason) return action.reason.replaceAll('拍', '回合');
  if (action.hint) return action.hint.replaceAll('拍', '回合');
  const parts: string[] = [];
  if (num(action.cost?.ticks) > 0) parts.push(`${num(action.cost?.ticks)} 回合`);
  if (num(action.cost?.mp) > 0) parts.push(`耗灵 ${num(action.cost?.mp)}`);
  if (num(action.recovery) > 0) parts.push(`恢复 ${num(action.recovery)} 回合`);
  if (num(action.cooldown) > 0) parts.push(`冷却 ${num(action.cooldown)} 回合`);
  if (action.requiredRange && action.requiredRange !== 'any')
    parts.push(`需${distanceNames[action.requiredRange] ?? action.requiredRange}距离`);
  if (action.rangeOk === false) parts.push('距离不符');
  if (action.targetPosition)
    parts.push(`移至${distanceNames[action.targetPosition] ?? action.targetPosition}`);
  return parts.join(' · ') || '可控行动';
}
function act(action: CombatActionInstance): void {
  if (game.phase !== 'combat' || !canAct.value || !action.ready) return;
  if (action.sub === 'defend') triggerFx('me', 'fx_guard');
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
    <!-- 战况（1fr）：立牌、意图、距离、异状与战报 -->
    <div class="combat-main">
      <section class="battlefield" aria-label="仙侠战场">
        <div class="battlefield__backdrop" aria-hidden="true">
          <SceneImage :asset-key="battleArtKey(foe, combat)" eager class="battlefield__art" />
        </div>
        <div v-if="hitCue" :key="`hit-${hitCue.id}`" class="wd-vignette" aria-hidden="true"></div>
        <div
          class="wd-cutscene"
          data-cutscene-slot="breakthrough-settlement"
          aria-hidden="true"
        ></div>
        <header class="panel combat-header">
          <div>
            <span class="eyebrow">斗法 · {{ phaseLabel }}</span>
            <h1>{{ foe?.name || '无名敌手' }}</h1>
            <p class="note">
              {{ styleName }} · {{ elementName }} · {{ traitNames[String(foe?.trait)] || '寻常' }}
            </p>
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
            <FxSprite
              v-if="combatFx.me"
              :key="combatFx.me.key"
              :event="combatFx.me.event"
              class="combatant-fx"
            />
            <div class="combatant__shade" aria-hidden="true"></div>
            <span class="combatant__banner">我方</span>
            <div class="combatant__veil">
              <div class="combatant__identity">
                <b>{{ playerName }}</b>
                <small>{{ playerRankLabel }}</small>
              </div>
              <div class="wd-meter meter--portrait">
                <span>气血</span><b>{{ round(legacy.hp) }} / {{ round(legacy.hpMax) }}</b>
                <i
                  class="wd-bar hp"
                  role="progressbar"
                  aria-label="我方气血"
                  aria-valuemin="0"
                  :aria-valuemax="Math.max(1, Math.round(num(legacy.hpMax)))"
                  :aria-valuenow="Math.round(num(legacy.hp))"
                >
                  <em class="wd-bar-fill" :style="{ '--bar-value': barValue(meHpPercent) }"></em>
                  <span
                    v-if="latestVitalCue('me', 'hp')"
                    :key="latestVitalCue('me', 'hp')?.id"
                    class="meter-pulse"
                    :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                  ></span>
                </i>
              </div>
              <div class="wd-meter meter--mp">
                <span>灵力</span><b>{{ round(legacy.mp) }} / {{ round(legacy.mpMax) }}</b>
                <i
                  class="wd-bar mana"
                  role="progressbar"
                  aria-label="我方灵力"
                  aria-valuemin="0"
                  :aria-valuemax="Math.max(1, Math.round(num(legacy.mpMax)))"
                  :aria-valuenow="Math.round(num(legacy.mp))"
                >
                  <em class="wd-bar-fill" :style="{ '--bar-value': barValue(meMpPercent) }"></em>
                </i>
              </div>
            </div>
            <span
              v-if="latestVitalCue('me', 'hp')"
              :key="latestVitalCue('me', 'hp')?.id"
              class="vital-float wd-float"
              :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
              aria-hidden="true"
              >{{ deltaText(latestVitalCue('me', 'hp')) }}</span
            >
          </article>

          <div class="standoff-seal" aria-hidden="true">
            <span>对</span><i></i><small>峙</small>
          </div>

          <article
            class="combatant combatant--foe"
            :class="{
              'is-hit': (latestVitalCue('foe', 'hp')?.delta ?? 0) < 0,
              'is-heal': (latestVitalCue('foe', 'hp')?.delta ?? 0) > 0,
            }"
          >
            <SceneImage
              :asset-key="foeArt"
              eager
              :alt="`${foe?.name || '无名敌手'}立绘`"
              class="combatant__art"
            />
            <FxSprite
              v-if="combatFx.foe"
              :key="combatFx.foe.key"
              :event="combatFx.foe.event"
              class="combatant-fx"
            />
            <div class="combatant__shade" aria-hidden="true"></div>
            <span class="combatant__banner">敌方</span>
            <div class="combatant__veil">
              <div class="combatant__identity">
                <b>{{ foe?.name || '无名敌手' }}</b>
                <small>位阶 {{ foe?.rank ?? 0 }} · {{ styleName }} · {{ elementName }}</small>
                <small class="combatant__power">战力 {{ round(foe?.power) }}</small>
              </div>
              <div class="wd-meter meter--portrait">
                <span>气血</span><b>{{ round(foe?.hp) }} / {{ round(foe?.hpMax) }}</b>
                <i
                  class="wd-bar hp"
                  role="progressbar"
                  aria-label="敌方气血"
                  aria-valuemin="0"
                  :aria-valuemax="Math.max(1, Math.round(num(foe?.hpMax)))"
                  :aria-valuenow="Math.round(num(foe?.hp))"
                >
                  <em class="wd-bar-fill" :style="{ '--bar-value': barValue(foeHpPercent) }"></em>
                  <span
                    v-if="latestVitalCue('foe', 'hp')"
                    :key="latestVitalCue('foe', 'hp')?.id"
                    class="meter-pulse"
                    :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
                  ></span>
                </i>
              </div>
            </div>
            <span
              v-if="latestVitalCue('foe', 'hp')"
              :key="latestVitalCue('foe', 'hp')?.id"
              class="vital-float wd-float"
              :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
              aria-hidden="true"
              >{{ deltaText(latestVitalCue('foe', 'hp')) }}</span
            >
          </article>
        </section>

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

        <section class="intent-card intent-card--stage" aria-label="敌方意图横滑时间轴">
          <div class="intent-card__head">
            <span class="note">敌方意图</span>
            <span class="hint">下一拍最要紧 · 横滑看后续</span>
          </div>
          <ol class="intent-timeline">
            <li
              v-for="(beat, index) in intentQueue"
              :key="`${beat.at}-${beat.type}-${index}`"
              :class="{
                current: index === 0,
                charge: beat.type === 'charge' || beat.type === 'burst',
                interruptible: beat.interruptible,
              }"
            >
              <span class="intent-icon"><InkIcon :name="beat.icon" :size="18" /></span>
              <div class="intent-chip__body">
                <span class="intent-chip__top">
                  <b>{{ beat.name }}</b>
                  <small>{{ index === 0 ? '下一拍' : '随后' }}</small>
                </span>
                <p>{{ beat.tell }}</p>
              </div>
              <em v-if="beat.interruptible" class="intent-break">可打断</em>
            </li>
          </ol>
          <p v-if="!intentQueue.length" class="note">敌方意图未定</p>
        </section>
      </section>

      <section class="panel rail-status" aria-label="战斗状态">
        <div class="panel-head">
          <h2>状态</h2>
          <span class="hint">敌我异状</span>
        </div>
        <div class="panel-body status-grid">
          <div class="status-group">
            <h3>我方</h3>
            <div class="chips">
              <span v-if="shiLayers">势 · {{ shiLayers }} 层</span>
              <span
                v-for="item in meStatus"
                :key="item.id"
                :class="item.tone"
                :title="item.debug ? `effect.type: ${item.debug}` : undefined"
                >{{ item.label }}</span
              >
              <span v-if="!shiLayers && !meStatus.length" class="is-empty">无异状</span>
            </div>
          </div>
          <div class="status-group">
            <h3>敌方</h3>
            <div class="chips">
              <span
                v-for="item in foeStatus"
                :key="item.id"
                :class="item.tone"
                :title="item.debug ? `effect.type: ${item.debug}` : undefined"
                >{{ item.label }}</span
              >
              <span v-if="!foeStatus.length" class="is-empty">无异状</span>
            </div>
          </div>
        </div>
      </section>

      <section class="panel combat-main-panel rail-log" aria-label="战斗日志">
        <div class="panel-head">
          <h2>战况</h2>
          <span class="hint">最近 {{ combatLogs.length }} 条</span>
        </div>
        <div class="panel-body">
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
      </section>
    </div>

    <!-- 行动（300px）：桌面吸顶、移动端贴底常驻 -->
    <aside class="combat-command-rail" aria-label="战斗指挥">
      <section class="panel combat-side action-card rail-actions" aria-label="战斗行动">
        <div class="panel-head">
          <h2>行动</h2>
          <span class="action-state" :class="{ 'is-ready': canAct }">{{ actionStateText }}</span>
        </div>
        <div class="panel-body">
          <p class="key-hint">数字键 1–6 直达 · Space 等待</p>
          <button
            class="wait-action"
            :disabled="phase === 'settle'"
            data-testid="combat-wait"
            @click="wait"
          >
            <b>等待至下一事件</b><small>敌方行动或恢复完成</small>
          </button>
          <section v-for="group in actionGroups" :key="group.id" class="combat-gear action-group">
            <h3>{{ group.label }}</h3>
            <div class="action-list dynamic-action-list">
              <button
                v-for="action in group.items"
                :key="action.id"
                class="combat-action"
                :class="{ 'has-key': !!actionKey(action.sub), 'has-art': !!action.artKey }"
                :data-test="`action-${action.id}`"
                :disabled="!canAct || !action.ready"
                @click="act(action)"
              >
                <span v-if="actionKey(action.sub)" class="key">{{ actionKey(action.sub) }}</span>
                <PlanBArt
                  v-if="action.artKey"
                  :art-key="action.artKey"
                  :label="action.label"
                  size="sm"
                />
                <b>{{ action.label }}</b><small>{{ actionHint(action) }}</small>
              </button>
            </div>
          </section>
          <p v-if="!dynamicActions.length" class="empty">正在推演本局可用行动……</p>
        </div>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.combat-shell {
  display: grid;
  gap: 14px;
}
.combat-main {
  display: grid;
  gap: 14px;
  min-width: 0;
  align-content: start;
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
.wd-vignette,
.wd-cutscene {
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
}
.wd-vignette {
  background: radial-gradient(
    ellipse at center,
    transparent 38%,
    color-mix(in srgb, var(--cinnabar) 46%, transparent) 100%
  );
  animation: wd-hit-vignette var(--dur-2, 200ms) ease-out both;
}
.wd-cutscene {
  z-index: 7;
}
/* 空槽位不吃全局过场底色：未注入突破结算内容前保持透明，战场立绘可见。 */
.wd-cutscene[data-cutscene-slot]:empty {
  visibility: hidden;
}
@keyframes wd-hit-vignette {
  from {
    opacity: 0.92;
  }
  to {
    opacity: 0;
  }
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
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  padding: 16px 18px;
  background: color-mix(in srgb, var(--panel-surface) 90%, transparent);
  backdrop-filter: blur(5px);
}
.combat-header h1 {
  margin: 4px 0 0;
  font-size: 28px;
  letter-spacing: 5px;
}
.combat-header p {
  margin: 2px 0;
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
  /* §6.7：立绘 280–340px，避免把行动区挤出首屏 */
  height: clamp(280px, 40vh, 340px);
  overflow: hidden;
  border: 1px solid var(--gold-dim);
  border-radius: 8px;
  background: var(--paper2);
  box-shadow: 0 12px 28px rgba(24, 23, 18, 0.18);
  isolation: isolate;
  transition:
    border-color var(--dur-2, 200ms) ease,
    box-shadow var(--dur-2, 200ms) ease;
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
.combatant-fx {
  z-index: 2;
  --fx-width: 92%;
  --fx-height: 92%;
}

@media (prefers-reduced-motion: reduce) {
  .combatant-fx {
    --fx-width: 64%;
    --fx-height: 64%;
  }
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
  text-shadow:
    0 2px 12px rgba(24, 23, 18, 0.92),
    0 1px 3px rgba(24, 23, 18, 0.9);
}
.combatant__identity b {
  display: block;
  overflow: hidden;
  color: var(--paper);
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
  font-size: 12px;
  line-height: 1.45;
  letter-spacing: 1px;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.wd-meter {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin: 10px 0 0;
  font-size: 12px;
}
.wd-meter > b {
  min-width: 0;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 4px rgba(24, 23, 18, 0.8);
}
.meter--portrait .wd-bar {
  grid-column: 1 / -1;
  height: 7px;
  margin-top: 3px;
  /* 立牌暗底上的轨道压暗；配色与 scaleX 基线归 A 线 styles.css，过渡归 motion.css */
  background: rgba(24, 23, 18, 0.5);
  box-shadow: inset 0 0 0 1px rgba(250, 246, 238, 0.16);
}
.meter--mp .wd-bar {
  grid-column: 1 / -1;
  height: 4px;
  margin-top: 3px;
  background: rgba(24, 23, 18, 0.42);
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
  position: absolute;
  top: 37%;
  right: 12px;
  z-index: 4;
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 1px;
  text-shadow: 0 1px 8px var(--paper);
}
.vital-float.is-damage {
  color: var(--cinnabar);
}
.vital-float.is-heal {
  color: var(--jade);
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
.intent-card--stage {
  min-width: 0;
  width: 100%;
  max-width: none;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: 6px;
  background: color-mix(in srgb, var(--panel-surface) 88%, transparent);
}
.intent-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.intent-card__head .hint {
  color: var(--muted);
  font-size: 12px;
}
.intent-card b {
  display: block;
  color: var(--cinnabar);
  letter-spacing: 1px;
}
.intent-card p {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
}
.intent-timeline {
  list-style: none;
  display: flex;
  gap: 8px;
  margin: 8px 0 0;
  padding: 0 0 4px;
  overflow-x: auto;
  scroll-snap-type: x proximity;
}
.intent-timeline li {
  position: relative;
  isolation: isolate;
  flex: 0 0 232px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 2px 8px;
  min-width: 0;
  padding: 9px;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
  scroll-snap-align: start;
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
  animation: intent-condense var(--dur-4, 400ms) ease-out both;
}
.intent-icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--cinnabar);
}
.intent-chip__body {
  min-width: 0;
}
.intent-chip__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.intent-chip__top small {
  flex: none;
  color: var(--gold);
  font-size: 12px;
}
.intent-chip__body p {
  display: -webkit-box;
  margin-top: 3px;
  overflow: hidden;
  color: var(--muted);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}
.intent-timeline li.current {
  /* 下一拍最醒目：更宽的卡身 + 朱砂描边 + 微光 */
  flex-basis: 268px;
  border-color: var(--cinnabar);
  box-shadow:
    inset 0 -2px 0 var(--cinnabar),
    0 0 0 1px color-mix(in srgb, var(--cinnabar) 34%, transparent);
}
.intent-timeline li.current .intent-chip__top b {
  font-size: 15px;
  letter-spacing: 2px;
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
.intent-timeline li.charge .intent-icon,
.intent-timeline li.charge b {
  color: var(--gold-bright);
}
.intent-timeline li.current.charge::after {
  border-color: var(--gold);
}
/* 可打断朱砂标记：与行动键徽标同语言的小徽章 */
.intent-break {
  grid-column: 1 / -1;
  justify-self: end;
  display: inline-grid;
  place-items: center;
  min-width: 44px;
  padding: 1px 8px;
  border: 1px solid var(--cinnabar);
  border-radius: 4px;
  background: color-mix(in srgb, var(--cinnabar) 8%, var(--panel-surface));
  color: var(--cinnabar);
  font-size: 11px;
  font-style: normal;
  letter-spacing: 2px;
}
.intent-timeline li.charge .intent-break {
  border-color: var(--cinnabar);
  color: var(--cinnabar);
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
.intent-timeline b {
  display: block;
  color: var(--strong);
  font-size: 13px;
}
.intent-timeline small {
  display: block;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.45;
}
.combat-command-rail {
  display: grid;
  gap: 14px;
  min-width: 0;
  align-content: start;
}
.combat-side {
  min-width: 0;
}
.action-state {
  flex: none;
  padding: 1px 9px;
  border: 1px solid var(--edge);
  border-radius: 4px;
  background: var(--paper2);
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 2px;
}
.action-state.is-ready {
  border-color: color-mix(in srgb, var(--jade) 55%, transparent);
  background: color-mix(in srgb, var(--jade) 10%, var(--paper2));
  color: var(--jade-deep);
}
.key-hint {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.status-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
}
.status-group {
  min-width: 0;
}
.status-group h3 {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 2px;
}
.status-grid .chips {
  margin-top: 6px;
}
.status-grid .chips span.is-empty {
  color: var(--muted);
  background: transparent;
}
.distance-strip {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  color: var(--muted);
  font-size: 12px;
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
  font-size: 10px;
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
  font-size: 12px;
}
.chips span.good {
  color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 12%, var(--paper2));
}
.chips span.danger {
  color: var(--cinnabar);
  background: color-mix(in srgb, var(--cinnabar) 10%, var(--paper2));
}
.combat-main-panel .panel-body {
  padding: 12px 14px;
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
  animation: key-log-arrive var(--dur-4, 400ms) ease-out both;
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
  font-size: 12px;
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
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  align-content: center;
  gap: 2px 8px;
  min-height: 66px;
  padding: 8px;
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
.combat-action:not(.has-art) {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.combat-action.has-key {
  padding-left: 30px;
}
.combat-action > .plan-b-art {
  grid-row: 1 / span 2;
}
.combat-action b {
  color: var(--jade-deep);
  letter-spacing: 1px;
}
.combat-action small {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
}
/* 数字键提示：辅助级，不与行动名称和消耗竞争 */
.key {
  position: absolute;
  left: 7px;
  top: 8px;
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
  border-radius: 3px;
  background: transparent;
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
@media (min-width: 1081px) {
  .combat-shell {
    grid-template-columns: minmax(0, 1fr) 300px;
    align-items: start;
  }
  .battlefield {
    display: flex;
    flex-direction: column;
  }
  .combatant-stage {
    flex: 1;
    width: 100%;
  }
  .combat-command-rail {
    position: sticky;
    top: 14px;
    max-height: calc(100vh - 28px);
    overflow: auto;
    padding-right: 2px;
  }
  .rail-actions {
    order: 0;
  }
  .status-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .dynamic-action-list {
    max-height: none;
    overflow: visible;
  }
  .rail-log .combat-log {
    max-height: 260px;
  }
}
@media (max-width: 1080px) {
  /* 真实滚动容器是外层 .stage；单列网格里行动区的网格行=自身高，sticky 无行程。
     改纵向 flex 后包含块=整个 shell，行动区才能全程贴底。 */
  .combat-shell {
    display: flex;
    flex-direction: column;
  }
  .combat-command-rail {
    /* §6.7：移动端主行动区贴底常驻，内部滚动，避免反复纵向滚动 */
    position: sticky;
    bottom: 0;
    z-index: 6;
    max-height: min(56vh, 480px);
    overflow: auto;
    padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
    border-top: 1px solid var(--edge);
    background: color-mix(in srgb, var(--panel-surface) 96%, transparent);
    box-shadow: 0 -8px 24px color-mix(in srgb, var(--ink) 14%, transparent);
  }
  .action-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
  .intent-card--stage {
    padding: 8px;
  }
  .intent-timeline li {
    flex-basis: 210px;
  }
  .intent-timeline li.current {
    flex-basis: 240px;
  }
  .combatant-stage {
    grid-template-columns: minmax(0, 1fr) 30px minmax(0, 1fr);
    gap: 6px;
  }
  .combatant {
    height: 280px;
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
    font-size: 11px;
    letter-spacing: 0;
  }
  .meter--portrait .wd-bar,
  .meter--mp .wd-bar {
    height: 6px;
    margin-top: 2px;
  }
  .meter--mp .wd-bar {
    height: 4px;
  }
  .wd-meter {
    font-size: 11px;
    gap: 3px;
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
  .action-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
    height: 264px;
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
  .combat-command-rail {
    max-height: 48vh;
  }
  .standoff-seal span {
    width: 25px;
    font-size: 16px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .combatant {
    transition: none;
  }
  .wd-vignette {
    display: none;
  }
  .intent-timeline li::before,
  .intent-timeline li.current::after,
  .combat-log li.is-latest-key,
  .interrupt-banner {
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
