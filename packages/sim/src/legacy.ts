import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

interface LegacyManifestItem {
  file: string;
  role?: string;
}
interface LegacyManifest {
  core: LegacyManifestItem[];
  extensions: LegacyManifestItem[];
  profiles: Record<string, string[]>;
  profileExclusions?: Record<string, string[]>;
}
const legacyManifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'tools', 'legacy-manifest.json'), 'utf8'),
) as LegacyManifest;
const engineFile = legacyManifest.core.find((item) => item.role === 'engine')!.file;

function manifestFiles(profile: string): string[] {
  const tokens = legacyManifest.profiles[profile];
  if (!tokens) throw new Error(`未知旧脚本加载 profile：${profile}`);
  const roles = Object.fromEntries(legacyManifest.core.map((item) => [item.role, item.file]));
  const files: string[] = [];
  for (const token of tokens) {
    if (token === 'core') files.push(...legacyManifest.core.map((item) => item.file));
    else if (token === 'extensions')
      files.push(...legacyManifest.extensions.map((item) => item.file));
    else files.push(roles[token] || token);
  }
  const excluded = legacyManifest.profileExclusions?.[profile] || [];
  return files.filter((file) => !excluded.includes(file));
}

export interface LegacyCommand {
  cmd: string;
  args?: unknown[];
}

export interface LegacyRepeat {
  repeat: number;
  command: LegacyScriptStep;
}

export type LegacyScriptStep = LegacyCommand | LegacyRepeat;

export interface LegacyFixture {
  seed: number;
  state: Record<string, unknown>;
  commands: LegacyScriptStep[];
  /** P2c 世界域样本关闭 P2a 的隔离桩，加载全部扩展。 */
  isolateWorld?: boolean;
}

export interface LegacyFrame {
  step: number;
  cmd: string;
  args: unknown[];
  state: Record<string, unknown>;
  rngState: number;
  logTail: string[];
}

export interface LegacyRunResult {
  frames: LegacyFrame[];
  finalState: Record<string, unknown>;
}

interface LegacyGame {
  S: Record<string, unknown>;
  ACT: Record<string, (...args: unknown[]) => void>;
  setSeed: (seed: number) => void;
  getSeed: () => number;
}

interface LegacyWindow {
  WXCS3: LegacyGame;
  WXCS3_DATA: Record<string, unknown>;
  WXCS3_EXT?: Record<string, unknown>;
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

interface LegacyElement {
  id: string;
  innerHTML: string;
  textContent: string;
  value: string;
  className: string;
  checked: boolean;
  scrollTop: number;
  style: Record<string, unknown>;
  dataset: Record<string, unknown>;
  children: LegacyElement[];
  parentNode: LegacyElement | null;
  classList: { add(): void; remove(): void; toggle(): void; contains(): boolean };
  addEventListener(): void;
  removeEventListener(): void;
  appendChild(child: LegacyElement): void;
  removeChild(child: LegacyElement): void;
  setAttribute(): void;
  getAttribute(): null;
  querySelector(): LegacyElement;
  querySelectorAll(): LegacyElement[];
  closest(): null;
  contains(): boolean;
  focus(): void;
  click(): void;
  insertAdjacentHTML(): void;
  scrollIntoView(): void;
}

function makeElement(id: string): LegacyElement {
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    className: '',
    checked: false,
    scrollTop: 0,
    style: {},
    dataset: {},
    children: [],
    parentNode: null,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
    },
    removeChild(child) {
      this.children = this.children.filter((item) => item !== child);
      child.parentNode = null;
    },
    setAttribute() {},
    getAttribute: () => null,
    querySelector: () => makeElement('query'),
    querySelectorAll: () => [],
    closest: () => null,
    contains: () => false,
    focus() {},
    click() {},
    insertAdjacentHTML() {},
    scrollIntoView() {},
  };
}

function createDocument() {
  const elements = new Map<string, LegacyElement>();
  const body = makeElement('body');
  const document = {
    readyState: 'complete',
    visibilityState: 'visible',
    body,
    documentElement: makeElement('html'),
    activeElement: null,
    getElementById(id: string) {
      // render() 的规则前缀仍会执行（死亡兜底、目标结算），但不进入绘制，
      // 因而不会消费场景插画与文案的随机数。P2a 对照的是规则，不是 UI。
      if (id === 'stage' || id === 'clock') return null;
      let element = elements.get(id);
      if (!element) {
        element = makeElement(id);
        elements.set(id, element);
      }
      return element;
    },
    querySelector: () => makeElement('query'),
    querySelectorAll: () => [],
    createElement: (id: string) => makeElement(id),
    addEventListener() {},
    removeEventListener() {},
  };
  return { document, elements };
}

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, String(value));
    },
    removeItem(key: string) {
      values.delete(key);
    },
    clear() {
      values.clear();
    },
  };
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * 旧引擎适配层。
 *
 * 这里只存在于 sim/test 链路，不进入 core 产物。它加载当前工作树的旧源码，
 * 让 P2 的每一条新命令都能和真实旧 ACT 做差分，而不是和文档里的公式对照。
 */
export function createLegacySession(
  overrides: Record<string, unknown> = {},
  options: { isolateWorld?: boolean } = {},
) {
  const { document, elements } = createDocument();
  const localStorage = createStorage();
  const window = {
    document,
    localStorage,
    addEventListener() {},
    removeEventListener() {},
    setTimeout() {
      return 0;
    },
    clearTimeout() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({}),
    URL: { createObjectURL: () => 'blob:legacy', revokeObjectURL() {} },
    navigator: { userAgent: 'node' },
    location: { href: 'http://localhost/' },
    alert() {},
    confirm: () => true,
    prompt: () => '',
  };
  const sandbox: Record<string, unknown> = {
    window,
    document,
    localStorage,
    console,
    Math,
    Object,
    Array,
    JSON,
    String,
    Number,
    Boolean,
    Date,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    URL: window.URL,
    Blob: function Blob() {},
    FileReader: function FileReader() {},
    requestAnimationFrame: () => 0,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const files = manifestFiles(options.isolateWorld === false ? 'world' : 'sim');
  let rngState = 0;
  for (const file of files) {
    if (file === engineFile) {
      const rules = (sandbox.window as unknown as { WXCS3_RULES: Record<string, unknown> })
        .WXCS3_RULES;
      const original = rules.mulberry32 as (seed: number) => () => number;
      rules.mulberry32 = (seed: number) => {
        let state = seed >>> 0;
        rngState = state;
        const next = original(seed);
        return () => {
          state = (state + 0x6d2b79f5) >>> 0;
          rngState = state;
          return next();
        };
      };
    }
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, {
      filename: file,
      timeout: 30_000,
    });
  }

  const legacyWindow = sandbox.window as unknown as LegacyWindow;
  const game = legacyWindow.WXCS3;
  if (!game || !game.ACT || !game.S) throw new Error('旧引擎没有导出 WXCS3/ACT/S');

  const data = legacyWindow.WXCS3_DATA;
  const state = game.S;
  const goals = isObject(data.GOALS) ? data.GOALS : {};
  const achievements = asArray(data.ACHIEVEMENTS);

  // P2a 世界隔离：关闭目标/成就/外部事件，避免尚未迁移的域污染修炼差分。
  // 该策略只作用于旧引擎夹具；新内核本来就尚未实现这些域。
  const isolated: Record<string, unknown> = {
    holdEvent: true,
    pendingVengeance: false,
    pendingEnc: null,
    pendingTx: null,
    hookPending: null,
    enemy: false,
    enemySect: false,
    npcs: {},
    hooks: [],
    hooksGiven: [],
    clan: null,
    sect: null,
    collapse: 0,
    goals: Object.values(goals).flatMap((group) =>
      asArray(group)
        .map((goal) => (isObject(goal) ? goal.id : undefined))
        .filter(Boolean),
    ),
    ach: Object.fromEntries(
      achievements.map((achievement) => {
        const id = isObject(achievement) ? achievement.id : undefined;
        return [String(id), { past: true }];
      }),
    ),
  };
  // 目标/成就是独立元系统；黄金样本预置完成态，避免每次动作后弹奖励干扰域差分。
  if (options.isolateWorld === false)
    Object.assign(state, { goals: isolated.goals, ach: isolated.ach }, cloneJson(overrides));
  else Object.assign(state, isolated, cloneJson(overrides));

  return {
    game,
    data,
    state,
    elements,
    snapshot(): Record<string, unknown> {
      return cloneJson(state);
    },
    run(command: LegacyCommand): LegacyFrame {
      const action = game.ACT[command.cmd];
      if (typeof action !== 'function') throw new Error(`旧 ACT 不存在：${command.cmd}`);
      const args = command.args ?? [];
      Reflect.apply(action, game.ACT, args);
      const log = asArray(state.log);
      return {
        step: 0,
        cmd: command.cmd,
        args: cloneJson(args),
        state: cloneJson(state),
        rngState,
        logTail: log
          .map((entry) => (isObject(entry) && typeof entry.txt === 'string' ? entry.txt : ''))
          .filter(Boolean)
          .slice(0, 8),
      };
    },
  };
}

export function expandLegacyScript(steps: LegacyScriptStep[]): LegacyCommand[] {
  const commands: LegacyCommand[] = [];
  const visit = (step: LegacyScriptStep): void => {
    if ('repeat' in step) {
      if (!Number.isInteger(step.repeat) || step.repeat < 1 || step.repeat > 10_000) {
        throw new Error(`repeat 必须是非零整数：${step.repeat}`);
      }
      for (let i = 0; i < step.repeat; i++) visit(step.command);
    } else {
      commands.push(cloneJson(step));
    }
  };
  for (const step of steps) visit(step);
  if (commands.length > 10_000) throw new Error('黄金脚本展开后超过 10000 帧');
  return commands;
}

export function runLegacyFixture(fixture: LegacyFixture): LegacyRunResult {
  const session = createLegacySession(fixture.state, { isolateWorld: fixture.isolateWorld });
  session.game.setSeed(fixture.seed);
  session.state.seed = fixture.seed;
  const commands = expandLegacyScript(fixture.commands);
  const frames = commands.map((command, index) => ({
    ...session.run(command),
    step: index + 1,
  }));
  return { frames, finalState: session.snapshot() };
}
