import { computed, getCurrentScope, onScopeDispose, shallowRef, watch, type Ref } from 'vue';
import { toLegacyView, type GameEvent } from '@wendao/core';
import {
  NATAL_TIER_LABELS,
  combatCueResult,
  natalTierVariant,
  type MotionCue,
  type MotionVariant,
} from './motion-model';
import { useGame } from './stores/game';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

interface MotionEnv {
  matchMedia?: (query: string) => {
    matches: boolean;
    addEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
    removeEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
  };
  requestAnimationFrame?: (callback: (now: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
}

/** 浏览器与测试环境共用的惰性取全局动效设施；node 下缺省即降级直出。 */
function motionEnv(): MotionEnv {
  const scope = globalThis as Record<string, unknown>;
  const env: MotionEnv = {};
  if (typeof scope.matchMedia === 'function') {
    env.matchMedia = scope.matchMedia as NonNullable<MotionEnv['matchMedia']>;
  }
  if (typeof scope.requestAnimationFrame === 'function') {
    env.requestAnimationFrame = scope.requestAnimationFrame as NonNullable<
      MotionEnv['requestAnimationFrame']
    >;
  }
  if (typeof scope.cancelAnimationFrame === 'function') {
    env.cancelAnimationFrame = scope.cancelAnimationFrame as NonNullable<
      MotionEnv['cancelAnimationFrame']
    >;
  }
  return env;
}

const EASE_OUT_CUBIC = (progress: number): number => 1 - (1 - progress) ** 3;

/**
 * 数值滚动（契约 §3.2）：默认 260ms、precision 0，只返回数值 ref；
 * 业务格式化由消费方完成。reduced-motion 或无 rAF 环境直接透传终值。
 */
export function useNumRoll(
  target: Readonly<Ref<number>>,
  options?: { duration?: number; precision?: number },
): Readonly<Ref<number>> {
  const duration = Math.max(0, options?.duration ?? 260);
  const factor = 10 ** Math.max(0, Math.trunc(options?.precision ?? 0));
  const env = motionEnv();
  const media = env.matchMedia?.('(prefers-reduced-motion: reduce)');

  const snap = (value: number): number =>
    Number.isFinite(value) ? Math.round(value * factor) / factor : value;

  if (duration === 0 || !env.requestAnimationFrame || media?.matches) {
    return computed(() => target.value);
  }

  const rolled = shallowRef(snap(target.value));
  let handle: number | undefined;
  let fromValue = rolled.value;
  let toValue = target.value;
  let startedAt = -1;

  function stop(): void {
    if (handle !== undefined) env.cancelAnimationFrame?.(handle);
    handle = undefined;
  }

  function frame(now: number): void {
    handle = undefined;
    if (startedAt === -1) startedAt = now;
    const progress = Math.min(1, (now - startedAt) / duration);
    rolled.value = snap(fromValue + (toValue - fromValue) * EASE_OUT_CUBIC(progress));
    if (progress >= 1 || media?.matches) {
      rolled.value = snap(toValue);
      return;
    }
    handle = env.requestAnimationFrame!(frame);
  }

  function retarget(next: number): void {
    if (media?.matches || !Number.isFinite(next) || rolled.value === next) {
      stop();
      rolled.value = snap(next);
      return;
    }
    stop();
    fromValue = rolled.value;
    toValue = next;
    startedAt = -1;
    handle = env.requestAnimationFrame!(frame);
  }

  watch(target, retarget);

  function onMotionPreference(event: { matches: boolean }): void {
    if (event.matches) {
      stop();
      rolled.value = snap(target.value);
    }
  }
  media?.addEventListener?.('change', onMotionPreference);

  if (getCurrentScope()) {
    onScopeDispose(() => {
      stop();
      media?.removeEventListener?.('change', onMotionPreference);
    });
  }

  return rolled;
}

const priority: Record<MotionVariant, number> = {
  'natal-tier-1': 2,
  'natal-tier-2': 2,
  'natal-tier-3': 2,
  'natal-tier-4': 2,
  'break-success': 3,
  'break-fail': 3,
  combo: 1,
  victory: 4,
  defeat: 4,
};

/** 把 core 事件与阶段切换翻译成非阻塞展示 cue；游戏命令本身完全不等待动画。 */
export function useGameMotion() {
  const game = useGame();
  const cue = shallowRef<MotionCue | null>(null);
  let sequence = 0;
  let seenEvent: GameEvent | null = game.events[0] ?? null;
  /** 装载帧抑制：applyLoaded/reset 后置位，本命基线随之重置，避免读档突变被当成锻造误播。 */
  let natalRebaseline = false;

  const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
  const combatSnapshot = computed(() => ({
    phase: game.phase,
    hp: num(legacy.value.hp),
    warWins: num(record(legacy.value.tally).warWin),
  }));
  const natalSnapshot = computed(() => {
    const natal = record(legacy.value.benming);
    return {
      form: typeof natal.form === 'string' ? natal.form : '',
      tier: Math.trunc(num(natal.tier)),
    };
  });

  function publish(next: Omit<MotionCue, 'id'>): void {
    const current = cue.value;
    if (current && priority[current.variant] > priority[next.variant]) return;
    cue.value = { ...next, id: ++sequence };
  }

  function dismiss(id: number): void {
    if (cue.value?.id === id) cue.value = null;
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
      for (const event of batch.reverse()) {
        if (event.type === 'log' && event.cat === 'combat' && event.cls === 'combo') {
          publish({ variant: 'combo', label: '连携', detail: '术法相续，杀机自成' });
        }
        if (event.type === 'prompt' && event.promptId === 'break-result') {
          const payload = record(event.payload);
          const failed = payload.fail === true;
          publish({
            variant: failed ? 'break-fail' : 'break-success',
            label: failed ? '破境未成' : '破境成功',
            detail: typeof payload.sub === 'string' ? payload.sub : undefined,
          });
        }
      }
    },
  );

  watch(combatSnapshot, (current, previous) => {
    if (!previous) return;
    const result = combatCueResult(previous, current);
    if (result === 'victory') {
      publish({ variant: 'victory', label: '此战获胜', detail: '兵刃既歇，余势犹存' });
    } else if (result === 'defeat') {
      publish({ variant: 'defeat', label: '此战失利', detail: '留得性命，再问前路' });
    }
  });

  // 装载帧 watcher 必须先于本命 watcher 建立：Vue 按创建顺序 flush，
  // 先置抑制位，本命 watcher 随后看到即跳过发布，仅同步基线。
  watch(
    () => game.motionEpoch,
    () => {
      // 只有装载后确实带本命时才需要抑制首次发布：读入带本命的旧档，突变不算“锻造”；
      // 读入无本命的存档后首次铸器是真实动作，必须出动画（否则 e2e 与玩家都看不到反馈）。
      natalRebaseline = Boolean(natalSnapshot.value.form);
    },
  );

  watch(
    () => `${natalSnapshot.value.form}\u0000${natalSnapshot.value.tier}`,
    (current, previous) => {
      if (previous === undefined) return;
      if (natalRebaseline) {
        natalRebaseline = false;
        return;
      }
      const natal = natalSnapshot.value;
      if (!natal.form) return;
      const [oldForm, oldTierText] = previous.split('\u0000');
      const oldTier = Number(oldTierText);
      if (oldForm === natal.form && oldTier === natal.tier) return;
      const tier = Math.min(4, Math.max(1, natal.tier || 1));
      publish({
        variant: natalTierVariant(tier),
        label: `本命 · ${NATAL_TIER_LABELS[tier - 1]}`,
        detail: oldForm ? '器形进阶，灵机愈盛' : '器形既成，四阶之途始于此',
      });
    },
  );

  return { cue, dismiss };
}
