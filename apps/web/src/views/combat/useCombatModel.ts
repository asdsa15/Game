/**
 * 斗法界面的状态与动作（Arch-1 · A3-1：从 CombatView.vue 抽出的模型层）。
 *
 * 只做「读内核状态 → 派生视图数据 → 发命令」，不含任何 DOM 与样式假设：
 * 视图被拆成 CombatStage / CombatStatusPanel / CombatLogDrawer / CombatCommandRail 四块，
 * 它们通过 `provide/inject` 共享**同一份**模型（见 combat-context.ts），
 * 因此动画 watcher、键盘监听、vital cue 计时器都只注册一次，不会因子组件各建一份而重复触发。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  DEFAULT_COMBAT_POLICY,
  decideCombatStep,
  toLegacyView,
  warBeast,
  type CombatPolicyDecision,
  type CombatPolicyMode,
  type CombatPolicyPreset,
  type CombatState,
  type FoeState,
  type GameEvent,
} from '@wendao/core';
import { useGame } from '../../stores/game';
import type { InkIconName } from '../../components/InkIcon.vue';
import { battleArtKey, combatIntentVisual, foePortraitKey } from '../../combat-art';
import { shentongArtKey, skillArtKey, spiritArtKey } from '../../plan-b-art';
import { beastEvolSceneKey, beastSceneKey } from '../../scene-assets';
import type { UiFxEvent } from '../../ui-art';
import { combatClockView } from './clock-view';

export interface ContentRow {
  id: string;
  name?: unknown;
  type?: unknown;
  cost?: unknown;
  desc?: unknown;
  eff?: unknown;
  use?: unknown;
  [key: string]: unknown;
}

export interface CombatActionInstance {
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

export interface IntentBeat {
  id: string;
  srcId: string;
  at: number;
  type: string;
  name: string;
  tell: string;
  icon: InkIconName;
  interruptible: boolean;
}

export interface CombatEffect {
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

export interface VitalCue {
  id: number;
  side: 'me' | 'foe';
  resource: 'hp' | 'mp';
  delta: number;
}

export type ActionGroupId = 'attack' | 'arts' | 'guard' | 'item' | 'utility';

export interface StatusChip {
  id: string;
  label: string;
  tone: string;
  debug?: string;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const round = (value: unknown): string => Math.round(num(value)).toLocaleString('zh-CN');
const rows = <T>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);

export function useCombatModel() {
  const game = useGame();

  const combat = computed<CombatState | null>(() => {
    const domain = game.state?.domains.combat;
    if (!domain || typeof domain !== 'object' || Array.isArray(domain)) return null;
    const value = record(domain).combat;
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as CombatState)
      : null;
  });
  const isPractice = computed(() => record(combat.value?.origin).kind === 'practice');
  const bossPhase2 = computed(() => combat.value?.bossPhase2 === true);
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
  const clockBar = computed(() =>
    combatClockView({
      clock: clock.value,
      playerNextAt: num(combat.value?.playerNextAt),
      foeNextAt: typeof combat.value?.foeNextAt === 'number' ? combat.value.foeNextAt : null,
      intentAt: intentQueue.value[0]?.at ?? null,
    }),
  );
  /** 秘境战斗时保留极简房间进度（房间 n/总数），不让场景跳变切断探索感。 */
  const dungeonProgress = computed(() => {
    const origin = record(combat.value?.origin);
    if (origin.kind !== 'dungeon') return null;
    const run = record(record(game.state?.domains.encounter).dungeon);
    const id = String(run.id ?? '');
    if (!id) return null;
    const dungeons = rows<ContentRow>('DUNGEONS');
    const rooms = Array.isArray(CONTENT.DUNGEON_ROOMS)
      ? (CONTENT.DUNGEON_ROOMS as Record<string, unknown>[])
      : [];
    const total = rooms.filter((room) => String(room.dungeonId ?? '') === id).length;
    const current = Math.min(total, Math.max(0, num(run.room)) + 1);
    const name = String(dungeons.find((row) => row.id === id)?.name ?? '秘境');
    return { id, name, current, total, pct: total > 0 ? (current / total) * 100 : 0 };
  });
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
  const actionStateText = computed(() => (canAct.value ? '此刻可用' : actionStateLabel.value));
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
  const battleArt = computed(() => battleArtKey(foe.value, combat.value));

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
  const rootChain = computed(() => {
    const raw = record(combat.value?.rootChain);
    const step = num(raw.step);
    const label = String(raw.label ?? '');
    return step > 0 && label ? { label, step } : null;
  });
  const combatBeast = computed(() => {
    const raw = record(combat.value?.beast);
    const hpMax = num(raw.hpMax);
    const name = String(raw.name ?? '');
    return hpMax > 0 && name ? { name, hp: num(raw.hp), hpMax } : null;
  });
  const combatLoadout = computed(() => {
    const beast = warBeast(legacy.value);
    const evol = Number(beast?.evol ?? 1);
    const beastScene = beast
      ? ((evol >= 2 ? beastEvolSceneKey(beast.id, evol) : null) ?? beastSceneKey(beast.id))
      : null;
    const benming = record(legacy.value.benming);
    const benmingName = typeof benming.name === 'string' && benming.name ? benming.name : '';
    const talCount = Object.values(record(legacy.value.talismans)).reduce<number>(
      (sum, val) => sum + Math.max(0, Math.trunc(num(val))),
      0,
    );
    const pillCount = Object.values(record(legacy.value.bag)).reduce<number>(
      (sum, val) => sum + Math.max(0, Math.trunc(num(val))),
      0,
    );
    return {
      beast: beast
        ? {
            name: String(beast.name ?? '灵兽'),
            evol,
            scene: beastScene,
            artKey: spiritArtKey(String(beast.id ?? '')),
          }
        : null,
      benmingName,
      talCount,
      pillCount,
    };
  });
  const buildTactic = computed<{ label: string; tip: string } | null>(() => {
    const cult = record(game.state?.domains.cultivate);
    const daogong = String(cult.daogong ?? '');
    const body = String(cult.body ?? '');
    const isShenPath = cult.cultivation !== 'xian';
    if (['jinguang', 'jujing', 'jindian', 'minghua', 'baishou'].includes(daogong)) {
      return { label: '流派 · 护体蓄势', tip: '防御开启守势时额外蓄势（势 +1），衔接满势反打' };
    }
    if (['changchun', 'xumai', 'yueHu'].includes(daogong)) {
      return { label: '流派 · 生生回春', tip: '术法或神通命中后回复 4% 最大气血（冷却 12 拍）' };
    }
    if (daogong === 'tunhai') {
      return { label: '流派 · 吞海连招', tip: '触发术法连招时返还 12% 最大灵力' };
    }
    if (daogong === 'xianghuo' || isShenPath) {
      return { label: '流派 · 香火神威', tip: '权柄或神通命中标记/破甲目标时追加 15% 伤害并压制' };
    }
    if (body === 'sword') {
      return { label: '流派 · 剑心破甲', tip: '普攻或术法命中破甲目标时额外造成 12% 贯甲伤害' };
    }
    return null;
  });
  const actionKeys: Record<string, string> = {
    '1': 'attack',
    '2': 'defend',
    '3': 'rest',
    '4': 'observe',
    '5': 'talk',
    '6': 'flee',
    f: 'body_natal',
    c: 'beast_order',
    v: 'beast_combo',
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
          (source === 'dao' ? skillArtKey('zhiquan') : null) ??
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

  function effectItems(side: 'me' | 'foe'): StatusChip[] {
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
    const status: StatusChip[] = [];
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
  const meEffectTypes = computed(() => {
    const list = record(combat.value?.effects).me;
    const out = new Set<string>();
    if (Array.isArray(list)) {
      for (const item of list) {
        const t = String(record(item).type ?? '');
        if (t) out.add(t);
      }
    }
    if (combat.value?.defending) out.add('defending');
    return out;
  });
  const foeEffectTypes = computed(() => {
    const list = record(combat.value?.effects).foe;
    const out = new Set<string>();
    if (Array.isArray(list)) {
      for (const item of list) {
        const t = String(record(item).type ?? '');
        if (t) out.add(t);
      }
    }
    if (num(combat.value?.foeGuard) > 0) out.add('guard');
    if (num(combat.value?.foeBurn) > 0) out.add('burn');
    if (num(combat.value?.foeWeaken) > 0) out.add('weaken');
    if (num(combat.value?.foeShred) > 0) out.add('shred');
    if (num(combat.value?.foeCalm) > 0) out.add('calm');
    return out;
  });
  const rawNextIntent = computed(() => {
    const q = combat.value?.intentQueue;
    if (!Array.isArray(q) || !q.length) return null;
    return record([...q].sort((a, b) => num(record(a).at) - num(record(b).at))[0]);
  });
  const tacticalCounter = computed<{ label: string; tone: 'gold' | 'jade' | 'cinnabar' } | null>(
    () => {
      const next = rawNextIntent.value;
      const nextType = String(next?.type ?? '');
      const isHeavy = nextType === 'burst' || num(next?.mul) >= 1.2 || num(next?.hits) >= 2;
      if (nextType === 'charge') {
        return {
          label: '敌正蓄力 · 可打断 / 拉远避锋 / 防御卸力',
          tone: 'cinnabar',
        };
      }
      if (nextType === 'burst') {
        return {
          label: '重击将至 · 防御可卸力回灵，拉远可避锋减伤',
          tone: 'cinnabar',
        };
      }
      if (foeEffectTypes.value.has('counter') || nextType === 'counter') {
        return {
          label: '敌摆反击架势 · 慎用普攻，改用术法或观察',
          tone: 'gold',
        };
      }
      if (foeEffectTypes.value.has('guard')) {
        return {
          label: '敌有护体 · 用术法或神通击破可触发破甲',
          tone: 'jade',
        };
      }
      if (isHeavy) {
        return {
          label: '敌将猛攻 · 防御可触发卸力回灵并看破破绽',
          tone: 'gold',
        };
      }
      return null;
    },
  );
  const comboMatchMap = computed(() => {
    const c = combat.value;
    const map = new Map<string, string>();
    const prevName = typeof c?.prevSkillName === 'string' ? c.prevSkillName : '';
    const prevAt = typeof c?.prevSkillAt === 'number' ? c.prevSkillAt : Number.NaN;
    if (!Number.isFinite(prevAt) || clock.value - prevAt > 10 || clock.value < prevAt) return map;
    const lastGuardAt = typeof c?.lastGuardAt === 'number' ? c.lastGuardAt : Number.NaN;
    const hpRatioVal = meHpPercent.value / 100;
    const combos = rows<ContentRow>('COMBOS');
    for (const action of dynamicActions.value) {
      if (action.source !== 'skill') continue;
      const name = String(action.arg ?? action.label);
      const kind = action.tags?.[0] ?? '';
      const hit = combos.find((row) => {
        const prevOk = row.prev ? row.prev === prevName : row.prevKind === kind;
        const curOk = row.cur ? row.cur === name : row.curKind === kind;
        if (!prevOk || !curOk) return false;
        const cond = row.cond;
        return cond === 'foeBurn'
          ? foeEffectTypes.value.has('burn')
          : cond === 'foeWeaken'
            ? foeEffectTypes.value.has('weaken')
            : cond === 'foeShred'
              ? foeEffectTypes.value.has('shred')
              : cond === 'foeCalm'
                ? foeEffectTypes.value.has('calm')
                : cond === 'hpHigh'
                  ? hpRatioVal > 0.7
                  : cond === 'hpLow'
                    ? hpRatioVal < 0.5
                    : cond === 'wasGuard'
                      ? Number.isFinite(lastGuardAt) &&
                        clock.value >= lastGuardAt &&
                        clock.value - lastGuardAt <= 10 &&
                        meEffectTypes.value.has('defending')
                      : cond === 'seq';
      });
      if (hit?.name) map.set(action.id, String(hit.name));
    }
    return map;
  });
  function actionTag(
    action: CombatActionInstance,
  ): { text: string; tone: 'combo' | 'counter' } | null {
    if (!action.ready) return null;
    const comboName = comboMatchMap.value.get(action.id);
    if (comboName) return { text: `连招·${comboName}`, tone: 'combo' };
    const next = rawNextIntent.value;
    const nextType = String(next?.type ?? '');
    const isHeavy = nextType === 'burst' || num(next?.mul) >= 1.2 || num(next?.hits) >= 2;
    if (action.sub === 'defend' && isHeavy) return { text: '卸力', tone: 'counter' };
    if (
      action.sub === 'move' &&
      action.arg === 'far' &&
      (nextType === 'charge' || nextType === 'burst') &&
      next?.targetPosition === 'near'
    ) {
      return { text: '避锋', tone: 'counter' };
    }
    if (
      foeEffectTypes.value.has('guard') &&
      (action.source === 'skill' || action.source === 'shentong')
    ) {
      return { text: '破防', tone: 'counter' };
    }
    if (action.source === 'shi' && shiLayers.value >= 4) return { text: '满势', tone: 'counter' };
    return null;
  }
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
  // ── 自动斗法调度器（B3–B5：每场战斗唯一实例，只派现有 combat-action / combat-wait）──
  const autoMode = ref<CombatPolicyMode>('manual');
  const autoPreset = ref<CombatPolicyPreset>('steady');
  const autoSpeed = ref<1 | 2 | 4>(1);
  const autoRunning = ref(false);
  const autoSkipForcedWait = ref(false);
  const autoStepsTaken = ref(0);
  const autoLastReason = ref('');
  const autoPauseInfo = ref<CombatPolicyDecision | null>(null);
  const acknowledgedThreats = ref<string[]>([]);
  let autoTimer: ReturnType<typeof setTimeout> | null = null;

  function clearAutoTimer(): void {
    if (autoTimer !== null) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function stopAuto(reason = ''): void {
    autoRunning.value = false;
    clearAutoTimer();
    if (reason) autoLastReason.value = reason;
  }

  function currentPolicyDecision(modeOverride?: CombatPolicyMode): CombatPolicyDecision {
    return decideCombatStep(
      combat.value,
      {
        hp: num(legacy.value.hp),
        hpMax: Math.max(1, num(legacy.value.hpMax) || 1),
        mp: num(legacy.value.mp),
        mpMax: Math.max(1, num(legacy.value.mpMax) || 1),
      },
      {
        ...DEFAULT_COMBAT_POLICY,
        mode: modeOverride ?? autoMode.value,
        preset: autoPreset.value,
        autoSkipForcedWait: autoSkipForcedWait.value || autoRunning.value,
      },
      acknowledgedThreats.value,
      autoStepsTaken.value,
    );
  }

  function stateSignature(): string {
    const c = combat.value;
    if (!c) return 'none';
    const qLen = Array.isArray(c.intentQueue) ? c.intentQueue.length : 0;
    return [
      game.phase,
      c.phase,
      num(c.clock),
      num(c.playerNextAt),
      qLen,
      num(legacy.value.hp),
      num(legacy.value.mp),
      num(foe.value?.hp),
    ].join('|');
  }

  function scheduleNextAutoTick(): void {
    clearAutoTimer();
    if (!autoRunning.value || game.phase !== 'combat') return;
    const delay = autoSpeed.value === 4 ? 60 : autoSpeed.value === 2 ? 210 : 420;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      runAutoStep(true);
    }, delay);
  }

  function runAutoStep(continueLoop: boolean): boolean {
    if (game.phase !== 'combat' || !combat.value) {
      stopAuto('战斗已结束');
      return false;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      stopAuto('页面切至后台，已暂停托管');
      return false;
    }
    const decision = currentPolicyDecision();
    if (decision.kind === 'pause') {
      autoPauseInfo.value = decision;
      if (continueLoop) stopAuto(decision.reason);
      else autoLastReason.value = decision.reason;
      return false;
    }
    autoPauseInfo.value = null;
    autoLastReason.value = decision.reason;
    const beforeSig = stateSignature();
    if (decision.kind === 'wait') {
      game.dispatch('combat-wait');
    } else if (decision.kind === 'action' && decision.action) {
      if (decision.action.sub === 'defend') triggerFx('me', 'fx_guard');
      game.dispatch(
        'combat-action',
        decision.action.arg === null
          ? { sub: decision.action.sub }
          : { sub: decision.action.sub, arg: decision.action.arg },
      );
    }
    autoStepsTaken.value += 1;
    const afterSig = stateSignature();
    if (game.phase !== 'combat') {
      stopAuto('战斗已结束');
      return false;
    }
    if (afterSig === beforeSig) {
      stopAuto('指令未推进战局，已暂停托管');
      return false;
    }
    if (continueLoop && autoRunning.value) scheduleNextAutoTick();
    return true;
  }

  function startAuto(mode?: CombatPolicyMode): void {
    if (game.phase !== 'combat') return;
    if (mode) autoMode.value = mode;
    if (autoMode.value === 'manual') autoMode.value = 'semi';
    autoPauseInfo.value = null;
    autoRunning.value = true;
    runAutoStep(true);
  }

  function pauseAuto(): void {
    stopAuto('已暂停托管，可随时接管');
  }

  function stepAutoOnce(): void {
    if (game.phase !== 'combat') return;
    if (autoMode.value === 'manual') autoMode.value = 'semi';
    stopAuto();
    runAutoStep(false);
  }

  function setAutoMode(mode: CombatPolicyMode): void {
    autoMode.value = mode;
    autoPauseInfo.value = null;
    if (mode === 'manual') stopAuto('已切回手动');
  }

  function setAutoPreset(preset: CombatPolicyPreset): void {
    autoPreset.value = preset;
  }

  function setAutoSpeed(speed: 1 | 2 | 4): void {
    autoSpeed.value = speed;
  }

  function resumeFromPause(): void {
    const key = autoPauseInfo.value?.threatKey;
    if (key && !acknowledgedThreats.value.includes(key)) {
      acknowledgedThreats.value = [...acknowledgedThreats.value, key];
    }
    autoPauseInfo.value = null;
    if (autoMode.value === 'manual') autoMode.value = 'semi';
    autoRunning.value = true;
    runAutoStep(true);
  }

  function onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && autoRunning.value) {
      stopAuto('页面切至后台，已暂停托管');
    }
  }

  // 战斗结束时重置授权与计数，绝不将本场授权带入下一场。
  watch(
    () => game.phase,
    (current) => {
      if (current !== 'combat') {
        stopAuto();
        autoStepsTaken.value = 0;
        autoPauseInfo.value = null;
        acknowledgedThreats.value = [];
        autoLastReason.value = '';
      }
    },
  );

  // 可选：手动模式下若开启「跳过恢复等待」，则在非玩家阶段自动推进一步。
  watch(
    () => [autoSkipForcedWait.value, autoRunning.value, phase.value, clock.value, game.phase] as const,
    ([skip, running, curPhase]) => {
      if (running || !skip || game.phase !== 'combat') return;
      if (curPhase === 'cast' || curPhase === 'enemy') {
        clearAutoTimer();
        autoTimer = setTimeout(() => {
          autoTimer = null;
          if (!autoRunning.value && autoSkipForcedWait.value && game.phase === 'combat') {
            if (phase.value === 'cast' || phase.value === 'enemy') {
              game.dispatch('combat-wait');
            }
          }
        }, 180);
      }
    },
  );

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
    if (autoRunning.value) stopAuto('已由你接管出招');
    autoPauseInfo.value = null;
    if (action.sub === 'defend') triggerFx('me', 'fx_guard');
    game.dispatch(
      'combat-action',
      action.arg === undefined ? { sub: action.sub } : { sub: action.sub, arg: action.arg },
    );
  }
  function actByRef(sub: string, arg: string | null): void {
    if (game.phase !== 'combat' || !canAct.value) return;
    if (autoRunning.value) stopAuto('已由你接管出招');
    autoPauseInfo.value = null;
    if (sub === 'defend') triggerFx('me', 'fx_guard');
    game.dispatch('combat-action', arg === null ? { sub } : { sub, arg });
  }
  function wait(): void {
    if (game.phase !== 'combat') return;
    if (autoRunning.value) {
      pauseAuto();
      return;
    }
    game.dispatch('combat-wait');
  }
  function exitPractice(): void {
    if (game.phase !== 'combat' || !isPractice.value) return;
    stopAuto();
    game.dispatch('combat-action', { sub: 'exit-practice' });
  }
  function onKeydown(event: KeyboardEvent): void {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, select, textarea, [role="dialog"]')) return;
    if (event.key === 'Escape' && isPractice.value) {
      event.preventDefault();
      exitPractice();
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      // 自动中按空格只暂停，绝不同时发等待（§5.1）。
      if (autoRunning.value) {
        pauseAuto();
        return;
      }
      wait();
      return;
    }
    const sub = actionKeys[event.key];
    const action = dynamicActions.value.find((item) => item.sub === sub);
    if (!action) return;
    event.preventDefault();
    act(action);
  }
  onMounted(() => {
    window.addEventListener('keydown', onKeydown);
    document.addEventListener('visibilitychange', onVisibilityChange);
  });
  onUnmounted(() => {
    stopAuto();
    window.removeEventListener('keydown', onKeydown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    for (const timer of cueTimers.values()) clearTimeout(timer);
    cueTimers.clear();
    vitalCues.value = [];
  });

  return {
    game,
    combat,
    isPractice,
    bossPhase2,
    buildTactic,
    combatLoadout,
    foe,
    intentQueue,
    clock,
    clockBar,
    dungeonProgress,
    phase,
    phaseLabel,
    position,
    distanceSteps,
    distanceNames,
    canAct,
    actionStateText,
    legacy,
    playerName,
    playerRankLabel,
    meHpPercent,
    meMpPercent,
    foeHpPercent,
    barValue,
    combatLogs,
    foeArt,
    battleArt,
    combatFx,
    hitCue,
    latestVitalCue,
    deltaText,
    styleName,
    elementName,
    traitNames,
    shiLayers,
    rootChain,
    combatBeast,
    dynamicActions,
    actionGroups,
    meStatus,
    foeStatus,
    tacticalCounter,
    actionTag,
    interruptNotice,
    keyLogTones,
    actionKey,
    actionHint,
    act,
    actByRef,
    wait,
    exitPractice,
    autoMode,
    autoPreset,
    autoSpeed,
    autoRunning,
    autoSkipForcedWait,
    autoStepsTaken,
    autoLastReason,
    autoPauseInfo,
    startAuto,
    pauseAuto,
    stepAutoOnce,
    setAutoMode,
    setAutoPreset,
    setAutoSpeed,
    resumeFromPause,
    round,
    num,
  };
}

export type CombatModel = ReturnType<typeof useCombatModel>;
