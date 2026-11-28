import { computed, shallowRef, watch } from 'vue';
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

  watch(
    () => `${natalSnapshot.value.form}\u0000${natalSnapshot.value.tier}`,
    (current, previous) => {
      if (previous === undefined) return;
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
