import { expect, test, type Locator, type Page } from '@playwright/test';
import { prepareGuest, seedGame } from './support';
import {
  foeHpFromStage,
  readCombat,
  readCombatStock,
  readSave,
  type GameSnapshot,
} from './daxgai-qa';

/**
 * 大改版首卷（B5/B6）斗法自动控制真实浏览器验收。
 *
 * 事实来源：
 * - 自动状态一律读 `combat-policy-bar` 的 `data-mode / data-policy / data-auto-state / data-armed`
 *   与 `combat-auto-steps[data-count]`、`combat-auto-reason[data-code]`（不读可读文案）；
 * - 「暂停后时钟/敌血不变」「只发一条」读本地存档：`envelope.commands.length` 与
 *   `domains.combat.combat.clock / foe.hp`（`readCombat`），避免只信界面显示；
 * - 交互只点 `data-testid`（行动栏旧契约 `data-test="action-<id>"` 与既有 golden-combat 相同）。
 *
 * 固定初始局：既有 golden-combat 用过的注入（体修·天灵根·金行），不依赖随机开局。
 */

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

function bar(page: Page): Locator {
  return page.getByTestId('combat-policy-bar');
}

function shell(page: Page): Locator {
  return page.locator('.combat-shell');
}

/** 注入一个稳定初始局并进入斗法（路径与既有 golden-combat.spec.ts 一致）。 */
async function openCombat(page: Page, startTestId = 'action-start-combat'): Promise<void> {
  await seedGame(page, { body: 'sword', root: 'heaven', rootEls: ['metal'] });
  await page.goto('/play');
  const start = page.getByTestId(startTestId);
  await expect(start).toBeVisible();
  await start.click();
  await expect(shell(page).first()).toBeVisible();
  await expect(bar(page)).toBeVisible();
}

async function autoSteps(page: Page): Promise<number> {
  const raw = await page.getByTestId('combat-auto-steps').getAttribute('data-count');
  const n = Number(raw);
  if (!Number.isFinite(n))
    throw new Error(`combat-auto-steps[data-count] 不是数字：${String(raw)}`);
  return n;
}

interface Frozen {
  steps: number;
  cmds: number;
  clock: number;
  foeHp: number;
  stones: number;
  merit: number;
  xiuwei: number;
  stageFoeHp: number | null;
}

/** 抓一帧只读事实：自动步数 + 存档命令数 + 战局时钟/敌血 + 资源 + 界面敌血条。 */
async function frame(page: Page): Promise<Frozen> {
  const steps = await autoSteps(page);
  const save: GameSnapshot | null = await readSave(page);
  const combat = await readCombat(page);
  if (!save || !combat) throw new Error('抓帧失败：本地存档或进行中的战局不存在');
  return {
    steps,
    cmds: save.commands.length,
    clock: combat.clock,
    foeHp: combat.foeHp,
    stones: save.stones,
    merit: save.merit,
    xiuwei: save.xiuwei,
    stageFoeHp: await foeHpFromStage(page),
  };
}

/** 让浏览器觉得页面被切到后台（不真的切窗口/丢焦点，避免影响同机其他任务）。 */
async function fakeHidden(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

/** 行动栏里第一个可见且可用的真实按钮（攻击/防御优先，等待兜底），返回其标识。 */
async function clickManualAction(page: Page, timeout = 8_000): Promise<string> {
  const candidates: Array<[string, () => Locator]> = [
    ['action-base:attack', () => page.getByTestId('action-base:attack')],
    ['data-test=action-base:attack', () => page.locator('[data-test="action-base:attack"]')],
    ['action-base:defend', () => page.getByTestId('action-base:defend')],
    ['data-test=action-base:defend', () => page.locator('[data-test="action-base:defend"]')],
    ['combat-wait', () => page.getByTestId('combat-wait')],
  ];
  const deadline = Date.now() + timeout;
  for (;;) {
    for (const [name, make] of candidates) {
      const loc = make().first();
      if ((await loc.count()) === 0) continue;
      if (!(await loc.isVisible().catch(() => false))) continue;
      if (!(await loc.isEnabled().catch(() => false))) continue;
      await loc.scrollIntoViewIfNeeded();
      await loc.click();
      return name;
    }
    if (Date.now() > deadline) throw new Error('行动栏超时：没有可见且可用的手动行动按钮');
    await page.waitForTimeout(120);
  }
}

/**
 * 手机档（390×844）真实用户的滚动：战斗主列 `.combat-main` 是内层滚动容器（战斗嵌在
 * `.combat-embed` 里），顶部是吸顶状态栏。本函数先把外层舞台滚回顶部，再拨内层滚动条，直到
 * 目标控件中心点 elementFromPoint 命中它自己（真的露在视口里），然后才点击——不绕过遮挡去强制点击。
 */
async function tapMobileControl(page: Page, testId: string): Promise<void> {
  const loc = page.getByTestId(testId).first();
  await expect(loc).toBeAttached();
  let ok = false;
  for (let i = 0; i < 40 && !ok; i += 1) {
    ok = await page.evaluate((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
      const embed = document.querySelector('.combat-embed') as HTMLElement | null;
      const stage = document.querySelector('main.stage') as HTMLElement | null;
      if (!el || !embed) return false;
      if (stage) stage.scrollTop = 0;
      const r = el.getBoundingClientRect();
      const cx = Math.round(r.left + r.width / 2);
      const cy = Math.round(r.top + r.height / 2);
      const hit =
        cy >= 0 && cy <= window.innerHeight && cx >= 0 && cx <= window.innerWidth
          ? document.elementFromPoint(cx, cy)
          : null;
      const uncovered = !!hit && (hit === el || el.contains(hit));
      const inBand = r.top >= 170 && r.bottom <= 330;
      if (uncovered && inBand) return true;
      // 目标是 sticky 行动栏里的按钮时中心点本就无遮挡；露出来即可。
      if (uncovered && r.top >= 0 && r.bottom <= window.innerHeight) return true;
      // 手机档 ≤720px 起由 .combat-main 承担内滚（.combat-embed 的 scrollTop 恒为 0）；桌面档退回 embed。
      const scroller = (el.closest('.combat-main') as HTMLElement | null) ?? embed;
      const before = scroller.scrollTop;
      scroller.scrollTop += Math.round(r.top - 240);
      if (scroller.scrollTop === before) return false;
      return false;
    }, testId);
    if (!ok) await page.waitForTimeout(60);
  }
  if (!ok) throw new Error(`手机档无法把 ${testId} 滚到无遮挡的位置`);
  await loc.click();
}

test('稳守全自动：自动推进；暂停冻结时钟/敌血；单步只发一条且仍暂停；接管即停、不耗丹符', async ({
  page,
}) => {
  await openCombat(page);
  const stock0 = await readCombatStock(page);
  const save0 = await readSave(page);
  expect(save0).not.toBeNull();
  const cmds0 = save0!.commands.length;

  // 选策略本身不启动；策略卡可见（说明停手/未启动时玩家能看到「准备按什么打」）。
  await page.getByTestId('combat-policy-steady').click();
  await expect(bar(page)).toHaveAttribute('data-policy', 'steady');
  await expect(bar(page)).toHaveAttribute('data-armed', 'false');
  await expect(page.getByTestId('combat-policy-card-steady')).toBeVisible();

  // 点全自动才进入已授权态。
  await page.getByTestId('combat-mode-full').click();
  await expect(bar(page)).toHaveAttribute('data-mode', 'full');
  await expect(bar(page)).toHaveAttribute('data-armed', 'true');

  // 自动推进：步数增长。
  await expect.poll(() => autoSteps(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  // 立即暂停：未提交的下一步取消。
  await page.getByTestId('combat-auto-pause').click();
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');
  await expect(page.getByTestId('combat-auto-reason')).toHaveAttribute('data-code', 'user');
  await page.waitForTimeout(150); // 等暂停前最后一条命令的本地落墨稳定
  const paused = await frame(page);
  // 每条自动步骤恰对应存档里一条命令（步骤 +1 = 命令 +1，不多发空等/重复命令）。
  expect(paused.cmds).toBe(cmds0 + paused.steps);
  expect(paused.stones).toBe(save0!.stones);
  expect(paused.merit).toBe(save0!.merit);
  expect(paused.xiuwei).toBe(save0!.xiuwei);
  if (paused.stageFoeHp !== null) expect(paused.stageFoeHp).toBe(paused.foeHp);

  // 暂停冻结 1.3s：时钟、敌血、命令数、界面敌血条全部不变。
  await page.waitForTimeout(1_300);
  expect(await frame(page)).toEqual(paused);
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');

  // 单步：只再发一条命令，发完仍暂停，不自动续跑。
  await expect(page.getByTestId('combat-auto-step')).toBeEnabled();
  await page.getByTestId('combat-auto-step').click();
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');
  await expect.poll(() => autoSteps(page), { timeout: 8_000 }).toBe(paused.steps + 1);
  await expect
    .poll(async () => (await readSave(page))?.commands.length ?? -1, { timeout: 8_000 })
    .toBe(paused.cmds + 1);
  await page.waitForTimeout(150);
  const afterStep = await frame(page);
  expect(afterStep.steps).toBe(paused.steps + 1);
  expect(afterStep.cmds).toBe(paused.cmds + 1);
  await page.waitForTimeout(900);
  expect(await frame(page)).toEqual(afterStep);
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');

  // 继续：恢复自动推进到下一步。
  await page.getByTestId('combat-auto-pause').click();
  await expect(bar(page)).toHaveAttribute('data-armed', 'true');
  await expect.poll(() => autoSteps(page), { timeout: 15_000 }).toBeGreaterThan(afterStep.steps);

  // 接管：马上停手、回到手动；停后 1s 不再有自动命令、时钟/敌血不再自动走。
  await page.getByTestId('combat-auto-takeover').click();
  await expect(bar(page)).toHaveAttribute('data-mode', 'manual');
  await expect(bar(page)).toHaveAttribute('data-armed', 'false');
  await expect(page.getByTestId('combat-auto-reason')).toHaveAttribute('data-code', 'takeover');
  await page.waitForTimeout(150);
  const stopped = await frame(page);
  expect(stopped.cmds).toBe(cmds0 + stopped.steps);
  await page.waitForTimeout(1_000);
  expect(await frame(page)).toEqual(stopped);

  // 无丹符消耗：自动只发招式/等待，不替玩家吃药、用符、耗药材。
  expect(await readCombatStock(page)).toEqual(stock0);
});

test('抢攻半自动：4 倍速自动推进到交还或自然收尾；停后都不再补发命令', async ({ page }) => {
  // 默认木桩没有重击/蓄势读条，抢攻又只选零灵力招式，半自动的关键拍永远不会触发；
  // 改用演武预设「炎傀」这类有招式的假想敌，才有机会观察到交还。
  await openCombat(page, 'practice-preset-fire');
  const save0 = await readSave(page);
  expect(save0).not.toBeNull();
  const cmds0 = save0!.commands.length;

  // 4 倍速只缩播放等待，不改命令语义；抢攻 + 半自动启动。
  await page.getByTestId('combat-speed-4').click();
  await page.getByTestId('combat-policy-rush').click();
  await expect(bar(page)).toHaveAttribute('data-policy', 'rush');
  await page.getByTestId('combat-mode-semi').click();
  await expect(bar(page)).toHaveAttribute('data-mode', 'semi');
  await expect(bar(page)).toHaveAttribute('data-armed', 'true');

  // 半自动在有限时间内二选一：① 交还（条仍在、armed=false、状态 stopped、原因 handover:*）；
  // ② 整场打完自然收尾（斗法壳卸载、回到行事页并弹复盘）。
  await expect
    .poll(
      async () => {
        if ((await shell(page).count()) === 0) return 'ended';
        if ((await bar(page).count()) === 0) return 'no-bar';
        const armed = await bar(page).getAttribute('data-armed');
        const state = await bar(page).getAttribute('data-auto-state');
        return armed === 'false' && !['running', 'waiting', 'armed'].includes(state ?? '')
          ? `stopped:${state}`
          : 'running';
      },
      { timeout: 30_000 },
    )
    .not.toBe('running');

  const inCombat = (await shell(page).count()) > 0;
  if (inCombat) {
    // 交还：停在关键抉择上，不代替玩家做决定，也不再自动出招。
    const handoverSteps = await autoSteps(page);
    const stateAtStop = await bar(page).getAttribute('data-auto-state');
    const codeAtStop = await page.getByTestId('combat-auto-reason').getAttribute('data-code');
    test.info().annotations.push({
      type: 'semi-handover',
      description: `state=${stateAtStop} code=${codeAtStop} steps=${handoverSteps}`,
    });
    expect(stateAtStop).toBe('stopped');
    expect(codeAtStop ?? '').toMatch(/^handover:/);
    await expect(bar(page)).toHaveAttribute('data-mode', 'manual');
    await expect
      .poll(async () => (await readSave(page))?.commands.length ?? -1, { timeout: 8_000 })
      .toBe(cmds0 + handoverSteps);
    const saveAtStop = await readSave(page);
    expect(saveAtStop!.commands.length).toBe(cmds0 + handoverSteps);
    await page.waitForTimeout(900);
    expect(await autoSteps(page)).toBe(handoverSteps);
    expect((await readSave(page))!.commands.length).toBe(cmds0 + handoverSteps);
  } else {
    // 自然收尾：本场没有触发关键拍，半自动一路打到复盘弹窗；至少证明它真的发出了命令。
    test.info().annotations.push({
      type: 'semi-handover',
      description: '战局在交还前自然结束（本场无关键拍）',
    });
    await expect
      .poll(async () => (await readSave(page))?.commands.length ?? -1, { timeout: 8_000 })
      .toBeGreaterThan(cmds0);
    expect((await readSave(page))!.meta.phase).not.toBe('combat');
    await expect(page.getByTestId('prompt-ack')).toBeVisible();
    await page.getByTestId('prompt-ack').click();
    await expect(page.getByTestId('prompt-ack')).toHaveCount(0);
  }

  // 若还在战斗：同一场改用全自动（抢攻·4 倍速）跑到自然结束（胜/负/停），结束后命令数不再增长。
  if (
    (await bar(page).count()) > 0 &&
    (await bar(page)
      .isVisible()
      .catch(() => false))
  ) {
    const modeNow = await bar(page).getAttribute('data-mode');
    if (modeNow !== 'full') await page.getByTestId('combat-mode-full').click();
    await expect
      .poll(
        async () =>
          (await bar(page).count()) === 0 ||
          (await bar(page).getAttribute('data-armed')) === 'false',
        {
          timeout: 30_000,
        },
      )
      .toBe(true);
  }
  const endCommands = ((await readSave(page))?.commands ?? []).length;
  const endShell = await shell(page).count();
  await page.waitForTimeout(900);
  expect(((await readSave(page))?.commands ?? []).length).toBe(endCommands);
  expect(await shell(page).count()).toBe(endShell);
  expect(endCommands).toBeGreaterThan(cmds0);
});

test('390×844 手机：滚到可见带后自动控制可点；后台暂停冻结；重载不自动续跑；手动行动可点', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCombat(page);

  // 自动控制条在窄屏内可见、可点（经真实滚动把控件露在吸顶状态栏与吸底行动栏之间）。
  await bar(page).scrollIntoViewIfNeeded();
  await expect(bar(page)).toBeInViewport();
  await tapMobileControl(page, 'combat-policy-steady');
  await expect(bar(page)).toHaveAttribute('data-policy', 'steady');
  await tapMobileControl(page, 'combat-mode-full');
  await expect(bar(page)).toHaveAttribute('data-mode', 'full');
  await expect(bar(page)).toHaveAttribute('data-armed', 'true');
  await expect.poll(() => autoSteps(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  // 切到后台：自动暂停、时钟/敌血/步数冻结（不继续在后台偷跑）。
  await fakeHidden(page);
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');
  await expect(page.getByTestId('combat-auto-reason')).toHaveAttribute('data-code', 'hidden');
  await page.waitForTimeout(150);
  const hiddenFrame = await frame(page);
  await page.waitForTimeout(1_300);
  expect(await frame(page)).toEqual(hiddenFrame);
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');

  // 重载：存档回到这一拍；自动默认手动、未授权、步数归零；不自动续跑、不补发命令。
  await page.reload();
  await expect(shell(page).first()).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toHaveAttribute('data-mode', 'manual');
  await expect(bar(page)).toHaveAttribute('data-policy', '');
  await expect(bar(page)).toHaveAttribute('data-armed', 'false');
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'idle');
  expect(await autoSteps(page)).toBe(0);
  await expect
    .poll(async () => {
      const save = await readSave(page);
      return save?.meta.phase ?? '';
    })
    .toBe('combat');
  await page.waitForTimeout(150);
  const reloaded = await frame(page);
  await page.waitForTimeout(1_200);
  expect(await frame(page)).toEqual(reloaded);
  await expect(bar(page)).toHaveAttribute('data-mode', 'manual');

  // 手机行动栏：真实点一次手动出招/等待，命令 +1（不被底栏/浮层遮挡）。
  const clicked = await clickManualAction(page);
  test.info().annotations.push({ type: 'mobile-manual-action', description: clicked });
  await expect
    .poll(async () => (await readSave(page))?.commands.length ?? -1, { timeout: 8_000 })
    .toBe(reloaded.cmds + 1);
  expect(await autoSteps(page)).toBe(0);

  // 重载后仍可在手机屏上再次启动/暂停/接管自动（按钮命中不被遮挡）。
  await tapMobileControl(page, 'combat-policy-steady');
  await tapMobileControl(page, 'combat-mode-full');
  await expect(bar(page)).toHaveAttribute('data-armed', 'true');
  await expect.poll(() => autoSteps(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await tapMobileControl(page, 'combat-auto-pause');
  await expect(bar(page)).toHaveAttribute('data-auto-state', 'paused');
  await tapMobileControl(page, 'combat-auto-takeover');
  await expect(bar(page)).toHaveAttribute('data-mode', 'manual');
  await expect(bar(page)).toHaveAttribute('data-armed', 'false');
});

test('390×844 手机：刚进战斗时自动策略条不被吸底行动栏遮挡，稳守可直接点中', async ({ page }) => {
  // 2026-12-27 回归：修复前（combat 2df1394 / 集成 c29fbd5）进战斗后策略条整个压在 sticky 行动栏
  // 之下，稳守中心点 elementFromPoint 命中的是 rail 的 <small>，本用例 3s 内稳定失败；
  // combat 7ea8ec9（≤720px 行动栏改静态底栏 + .combat-main 内滚）后此路径应直接可点。
  await page.setViewportSize({ width: 390, height: 844 });
  await openCombat(page);

  // 用户打开斗法后会做的事：把自动策略条滚进视口（playwright 的最小滚动 = 外层舞台回顶、内层不动）。
  await bar(page).scrollIntoViewIfNeeded();
  await expect(bar(page)).toBeInViewport();
  const steady = page.getByTestId('combat-policy-steady');
  await expect(steady).toBeVisible();
  await steady.click({ timeout: 3_000 });
  await expect(bar(page)).toHaveAttribute('data-policy', 'steady');
});
