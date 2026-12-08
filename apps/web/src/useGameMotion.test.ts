import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick, ref } from 'vue';
import { useGame } from './stores/game';
import { useNumRoll, useGameMotion } from './useGameMotion';

type Frame = (now: number) => void;

let frames: Frame[] = [];
let reduced = false;
const mediaListeners: Array<(event: { matches: boolean }) => void> = [];

beforeEach(() => {
  frames = [];
  reduced = false;
  mediaListeners.length = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: Frame) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => {
    const index = handle - 1;
    if (index >= 0 && index < frames.length) frames.splice(index, 1);
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener: (_type: 'change', listener: (event: { matches: boolean }) => void) => {
      mediaListeners.push(listener);
    },
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function pump(now: number): void {
  const pending = frames.splice(0);
  for (const callback of pending) callback(now);
}

describe('useNumRoll（契约 §3.2）', () => {
  it('reduced-motion 直接透传终值，不排任何动画帧', async () => {
    reduced = true;
    const target = ref(5);
    const rolled = useNumRoll(target);
    expect(rolled.value).toBe(5);
    target.value = 9;
    await nextTick();
    expect(rolled.value).toBe(9);
    expect(frames.length).toBe(0);
  });

  it('默认 260ms ease-out 滚动并停在精确终值', async () => {
    const target = ref(0);
    const rolled = useNumRoll(target);
    target.value = 100;
    await nextTick();

    pump(0);
    expect(rolled.value).toBe(0);
    pump(130);
    const half = rolled.value;
    expect(half).toBeGreaterThan(50);
    expect(half).toBeLessThan(100);
    pump(260);
    expect(rolled.value).toBe(100);
    expect(frames.length).toBe(0);
  });

  it('precision 按小数位取整，默认 0 位', async () => {
    const target = ref(0);
    const rolled = useNumRoll(target, { precision: 2 });
    target.value = 10.555;
    await nextTick();
    pump(0);
    pump(260);
    expect(rolled.value).toBe(10.56);
  });

  it('动画中途改目标，从当前显示值续接而不是跳变', async () => {
    const target = ref(0);
    const rolled = useNumRoll(target);
    target.value = 100;
    await nextTick();
    pump(0);
    pump(130);
    const midway = rolled.value;
    expect(midway).toBeGreaterThan(0);

    target.value = 200;
    await nextTick();
    pump(390);
    expect(rolled.value).toBe(midway);
    pump(650);
    expect(rolled.value).toBe(200);
  });

  it('duration 为 0 时直接透传', async () => {
    const target = ref(3);
    const rolled = useNumRoll(target, { duration: 0 });
    target.value = 8;
    await nextTick();
    expect(rolled.value).toBe(8);
    expect(frames.length).toBe(0);
  });

  it('运行中开启 reduced-motion 立即停在终值', async () => {
    const target = ref(0);
    const rolled = useNumRoll(target);
    target.value = 70;
    await nextTick();
    pump(0);
    pump(60);
    expect(rolled.value).toBeGreaterThan(0);

    reduced = true;
    for (const listener of mediaListeners) listener({ matches: true });
    pump(80);
    expect(rolled.value).toBe(70);
    expect(frames.length).toBe(0);
  });

  it('非数值目标原样透传，不产生动画', async () => {
    const target = ref(Number.NaN);
    const rolled = useNumRoll(target);
    expect(Number.isNaN(rolled.value)).toBe(true);
    target.value = 42;
    await nextTick();
    pump(0);
    pump(260);
    expect(rolled.value).toBe(42);
  });
});

describe('本命动效与读档基线（C-5）', () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => storage.clear(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function forgeBenming(
    game: ReturnType<typeof useGame>,
    benming: { form: string; tier: number },
  ): void {
    const current = game.state;
    if (!current) throw new Error('先创角');
    const meta = (current.domains.meta ?? {}) as Record<string, unknown>;
    game.state = {
      ...current,
      domains: { ...current.domains, meta: { ...meta, benming } },
    };
  }

  it('对局内锻造（快照从无到有）播本命动效', async () => {
    const game = useGame();
    game.create({ name: '锻造', mode: 'legacy', rootEls: ['wood'], body: 'plain', gongfa: 'juqi' });
    const motion = useGameMotion();
    forgeBenming(game, { form: 'jue', tier: 1 });
    await nextTick();
    expect(motion.cue.value?.variant).toBe('natal-tier-1');
  });

  it('读档装载含本命的旧档不播动效（装载帧抑制）', async () => {
    const writer = useGame();
    writer.create({
      name: '旧档',
      mode: 'legacy',
      rootEls: ['wood'],
      body: 'plain',
      gongfa: 'juqi',
    });
    forgeBenming(writer, { form: 'jue', tier: 1 });
    writer.saveLocal();

    setActivePinia(createPinia());
    const reader = useGame();
    const motion = useGameMotion();
    expect(reader.loadLocal()).toBe(true);
    await nextTick();
    expect(motion.cue.value).toBeNull();
  });

  it('读档后的真实锻造仍会播动效（抑制只覆盖装载帧）', async () => {
    const writer = useGame();
    writer.create({
      name: '二段',
      mode: 'legacy',
      rootEls: ['wood'],
      body: 'plain',
      gongfa: 'juqi',
    });
    forgeBenming(writer, { form: 'jue', tier: 1 });
    writer.saveLocal();

    setActivePinia(createPinia());
    const reader = useGame();
    const motion = useGameMotion();
    expect(reader.loadLocal()).toBe(true);
    await nextTick();
    expect(motion.cue.value).toBeNull();

    forgeBenming(reader, { form: 'jue', tier: 2 });
    await nextTick();
    expect(motion.cue.value?.variant).toBe('natal-tier-2');
  });
});
