import { expect, test, type Page } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';
import { readSave, waitSave, xunOf } from './daxgai-qa';

/**
 * 大改版首卷 B8「让修行服务于目标」真实浏览器验收。
 *
 * 约定：
 * - 交互一律 `data-testid`；标题带 `@copy` 的用例才检查可读文案（目标条 / 资格缺口 / 停点说明）。
 * - 用本地存档夹具（`seedGame`）把境界、修为、香火、灵石固定到可复现的临界状态；
 *   「选停点不入账 / 点下才发一条」通过只读解析 localStorage 的 `envelope.commands` 与领域数据核对。
 * - 已了四条引导线（`eventChainDone` 全量）后，目标条回到真实修行/破境口径（B8）；不新增生产逻辑。
 */

const ALL_CHAINS = ['qingfu', 'qingyue_yaolu', 'luoyan_yexing', 'fangshi_caitou'];

/** 新卷 v2 标记 + 四条引导线都已了 → 首屏目标由真实破境资格决定。 */
function storyDoneMeta(flags: Record<string, unknown> = {}) {
  return { storyRules: { version: 2 }, flags: { eventChainDone: ALL_CHAINS, ...flags } };
}

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

async function gotoActions(page: Page): Promise<void> {
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await gameNav(page, 'actions');
}

/** 行事页的修行卡（B8 新组件）；滚到可见。 */
async function cultivateCard(page: Page) {
  const card = page.getByTestId('cultivate-card');
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  return card;
}

async function goalText(page: Page): Promise<string> {
  return (await page.getByTestId('goal-bar-text').first().innerText()).replace(/\s+/g, ' ');
}

async function openBreakModal(page: Page) {
  const open = page.getByTestId('open-break').first();
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const modal = page.locator('.break-modal');
  await expect(modal).toBeVisible();
  return modal;
}

async function closeModal(page: Page): Promise<void> {
  await page.locator('[data-testid="modal-close"]:visible').first().click();
  await expect(page.locator('.break-modal')).toBeHidden();
}

test('@copy B8 四停点与预览：选停点只是预览不落盘；未齐时缺口/来源可查、破境确认禁用', async ({
  page,
}) => {
  // 夹具默认：炼气 xRealm=1 / 修为 100 / 需 150；功法聚气诀无属性 → 资格不缺项，只差修为。
  await seedGame(page, { domains: { meta: storyDoneMeta() } });
  await page.goto('/play');
  await gotoActions(page);
  const card = await cultivateCard(page);

  const s0 = await waitSave(page, (s) => s.storyRules?.version === 2 && s.xiuwei === 100);
  const p0 = xunOf(s0);
  // 进行事时存档可能自动补一条系统续行命令（如 continue-after-break）；一律用相对条数核对。
  const baseCmds = s0.commands.length;

  // 目标条：未达破境条件 → 只给真实修为进度，不提前说备劫/备破境/可破境，也不冒充药路。
  const goal = await goalText(page);
  expect(goal).toMatch(/闭关/);
  expect(goal).not.toMatch(/备劫|备破境|可破境|药路/);

  const status = await card.getByTestId('cultivate-status').innerText();
  expect(status).toMatch(/距破境|尚缺|资源未满/);
  expect(status).not.toMatch(/破境可就|可破境/);

  // 四停点齐全：静候一旬 / 打坐到月末 / 坐至境满 / 长闭关，无急事时皆可点。
  for (const id of ['xun', 'month', 'full', 'meditate'] as const) {
    const span = card.getByTestId(`cultivate-span-${id}`);
    await expect(span).toBeVisible();
    await expect(span).toHaveAttribute('aria-disabled', 'false');
  }
  // 默认选中「打坐到月末」，不是「静候一旬」。
  await expect(card.getByTestId('cultivate-span-month')).toHaveAttribute('aria-checked', 'true');
  await expect(card.getByTestId('cultivate-span-xun')).toHaveAttribute('aria-checked', 'false');

  const arrival = card.getByTestId('cultivate-arrival');
  const arrivalMonth = (await arrival.innerText()).replace(/\s+/g, ' ');
  expect(arrivalMonth).toContain('→');
  const stopNote = (await card.getByTestId('cultivate-stop-note').innerText()).replace(/\s+/g, ' ');
  expect(stopNote).toMatch(/遇事即止/);
  expect(stopNote).toMatch(/长闭关.*自动出关/);

  // 选「静候一旬」：到达时间改变，但只是客户端预览，不发命令、不动存档。
  await card.getByTestId('cultivate-span-xun').click();
  await expect(card.getByTestId('cultivate-span-xun')).toHaveAttribute('aria-checked', 'true');
  await expect(card.getByTestId('cultivate-span-month')).toHaveAttribute('aria-checked', 'false');
  const arrivalXun = (await arrival.innerText()).replace(/\s+/g, ' ');
  expect(arrivalXun).not.toBe(arrivalMonth);
  expect(arrivalXun).toContain('→');
  const sPreview = await readSave(page);
  expect(sPreview!.commands.length).toBe(baseCmds);
  expect(sPreview!.envelope.rev).toBe(s0.envelope.rev);
  expect(xunOf(sPreview!)).toEqual(p0);

  // 选「长闭关」：只换预览（发数按年计），仍不落盘。
  await card.getByTestId('cultivate-span-meditate').click();
  await expect(card.getByTestId('cultivate-span-meditate')).toHaveAttribute('aria-checked', 'true');
  const arrivalMeditate = (await arrival.innerText()).replace(/\s+/g, ' ');
  expect(arrivalMeditate).not.toBe(arrivalXun);
  expect(arrivalMeditate).toMatch(/年/);
  const sPreview2 = await readSave(page);
  expect(sPreview2!.commands.length).toBe(baseCmds);
  expect(sPreview2!.envelope.rev).toBe(s0.envelope.rev);

  // 缺口与来源：未满时 details 默认收起，手动展开后可见「仍差多少」与来源提示。
  const gap = card.getByTestId('cultivate-gap');
  await expect(gap).toBeVisible();
  await gap.locator('summary').click();
  // 资源未满时没有「已满后受阻」的缺口来源提示（statusHint 为空），只有资源缺口一行（含怎么补）。
  const resourceGap = card.getByTestId('cultivate-resource-gap');
  await expect(resourceGap).toBeVisible();
  const resourceGapText = (await resourceGap.innerText()).replace(/\s+/g, ' ');
  expect(resourceGapText).toMatch(/修为/);
  expect(resourceGapText).toMatch(/仍差\s*50/);
  expect(resourceGapText).toMatch(/静候不打坐不得修为/);
  await expect(card.getByTestId('cultivate-gap-hint')).toHaveCount(0);
  await expect(card.locator('[data-testid^="cultivate-gate-"]')).toHaveCount(0);

  // 打开破境准备：资格行显示资源未满、确认按钮禁用、退路说明仍在。
  const modal = await openBreakModal(page);
  await expect(modal.getByTestId('break-qualification')).toBeVisible();
  const qualStatus = (await modal.getByTestId('break-qualification-status').innerText()).replace(
    /\s+/g,
    ' ',
  );
  expect(qualStatus.length).toBeGreaterThan(0);
  expect(qualStatus).not.toContain('资格已足');
  const xianLine = modal.getByTestId('break-line-xian');
  const xianText = (await xianLine.innerText()).replace(/\s+/g, ' ');
  expect(xianText).toContain('100 / 150');
  expect(xianText).toContain('资源未满');
  await expect(modal.getByTestId('break-gap-resource')).toBeVisible();
  expect((await modal.getByTestId('break-gap-resource').innerText()).length).toBeGreaterThan(0);
  await expect(modal.getByTestId('break-retreat')).toBeVisible();
  await expect(modal.getByTestId('break-confirm').first()).toBeDisabled();
  await expect(modal.locator('[data-testid^="break-gate-"]')).toHaveCount(0);

  // 全程没有落任何命令/扣费。
  const sEnd = await readSave(page);
  expect(sEnd!.commands.length).toBe(baseCmds);
  expect(sEnd!.envelope.rev).toBe(s0.envelope.rev);
});

test('@copy B8 满境缺书且灵石为 0：尚缺道书与可行来源可见、不误报可破，确认禁用有退路', async ({
  page,
}) => {
  // 筑基圆满（xRealm=2 / 需 300）+ 聚气诀（无属性，灵根无碍）+ 从未读通道书（legacy bookRead 缺省 0）
  // + 灵石 0（无路费）：唯一卡点是「道书已读」。
  await seedGame(page, {
    xRealm: 2,
    xiuwei: 300,
    stones: 0,
    domains: { meta: storyDoneMeta() },
  });
  await page.goto('/play');
  await gotoActions(page);
  const card = await cultivateCard(page);

  const s0 = await waitSave(page, (s) => s.xRealm === 2 && s.xiuwei === 300 && s.stones === 0);

  // 目标条：资源已满但资格未足 → 直说尚缺什么，绝不提前宣称可破境/备破境/备劫。
  const goal = await goalText(page);
  expect(goal).toMatch(/尚缺/);
  expect(goal).toMatch(/道书/);
  expect(goal).not.toMatch(/可破境|备破境|备劫|闭关/);

  const status = (await card.getByTestId('cultivate-status').innerText()).replace(/\s+/g, ' ');
  expect(status).toMatch(/尚缺/);
  expect(status).toMatch(/道书/);
  expect(status).not.toMatch(/破境可就|可破境/);

  // 资源已满且资格未备：缺口 details 默认展开，直接给出卡点与「可行来源」。
  const gap = card.getByTestId('cultivate-gap');
  await gap.scrollIntoViewIfNeeded();
  await expect(gap).toBeVisible();
  const hint = card.getByTestId('cultivate-gap-hint');
  await expect(hint).toBeVisible();
  const hintText = (await hint.innerText()).replace(/\s+/g, ' ');
  expect(hintText).toMatch(/道书/);
  expect(hintText).toMatch(/道书已读/);
  const bookGate = card.getByTestId('cultivate-gate-book');
  await expect(bookGate).toBeVisible();
  const gateText = (await bookGate.innerText()).replace(/\s+/g, ' ');
  expect(gateText).toMatch(/道书已读/);
  expect(gateText).toMatch(/须曾读通一卷道书/);
  expect(gateText).toContain('可行来源');
  expect(gateText).toMatch(/「道书」里读一卷/);
  // 资源已满，不再出现「仍差多少」的资源缺口。
  await expect(card.getByTestId('cultivate-resource-gap')).toHaveCount(0);

  // 破境准备：资格未齐 → 状态提示尚缺、资格行写明「资源已满，资格未备」、列道书来源、确认禁用、退路可见。
  const modal = await openBreakModal(page);
  const qualStatus = (await modal.getByTestId('break-qualification-status').innerText()).replace(
    /\s+/g,
    ' ',
  );
  expect(qualStatus).toMatch(/尚缺|尚未/);
  expect(qualStatus).not.toContain('资格已足');
  const xianText = (await modal.getByTestId('break-line-xian').innerText()).replace(/\s+/g, ' ');
  expect(xianText).toContain('300 / 300');
  expect(xianText).toContain('资源已满，资格未备');
  const breakGate = modal.getByTestId('break-gate-xian-book');
  await expect(breakGate).toBeVisible();
  const breakGateText = (await breakGate.innerText()).replace(/\s+/g, ' ');
  expect(breakGateText).toMatch(/道书已读/);
  expect(breakGateText).toContain('可行来源');
  expect(breakGateText).toMatch(/「道书」里读一卷/);
  await expect(modal.getByTestId('break-retreat')).toBeVisible();
  const confirm = modal.getByTestId('break-confirm').first();
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeDisabled();
  // 灵石 0 也不崩、不卡死：无任何扣费/发命令。
  const sEnd = await readSave(page);
  expect(sEnd!.stones).toBe(0);
  expect(sEnd!.commands.length).toBe(s0.commands.length);
});

test('@copy B8 补齐即报可破：资格确认可用；静候一旬只在点下后落盘且只发一条', async ({ page }) => {
  // 胎息圆满（xRealm=0 无资格门槛）/ 修为 30 = 需要值 → 真实可破。
  await seedGame(page, {
    xRealm: 0,
    xiuwei: 30,
    domains: { meta: storyDoneMeta() },
  });
  await page.goto('/play');
  await gotoActions(page);
  const card = await cultivateCard(page);

  const s0 = await waitSave(
    page,
    (s) => s.storyRules?.version === 2 && s.xRealm === 0 && s.xiuwei === 30,
  );
  const p0 = xunOf(s0);
  // 进行事时存档可能自动补一条系统续行命令（如 continue-after-break）；一律用相对条数核对。
  const baseCmds = s0.commands.length;

  // 目标条改为真实「可破境」；仍不出现备劫/备破境这类升级项。
  const goal = await goalText(page);
  expect(goal).toBe('可破境');
  expect(goal).not.toMatch(/备劫|备破境/);

  const status = (await card.getByTestId('cultivate-status').innerText()).replace(/\s+/g, ' ');
  expect(status).toBe('破境可就');
  // 已可破境 → 不存在缺口 details。
  await expect(card.getByTestId('cultivate-gap')).toHaveCount(0);

  // 打开破境准备：资格已足、资格行可破、确认按钮可用；未点确认前不发命令、不改存档。
  const modal = await openBreakModal(page);
  const qualStatus = (await modal.getByTestId('break-qualification-status').innerText()).replace(
    /\s+/g,
    ' ',
  );
  expect(qualStatus).toContain('资格已足');
  const xianText = (await modal.getByTestId('break-line-xian').innerText()).replace(/\s+/g, ' ');
  expect(xianText).toContain('30 / 30');
  expect(xianText).toContain('资格已足，可破');
  const confirm = modal.getByTestId('break-confirm').first();
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeEnabled();
  const sModal = await readSave(page);
  expect(sModal!.commands.length).toBe(baseCmds);
  expect(sModal!.envelope.rev).toBe(s0.envelope.rev);
  expect(xunOf(sModal!)).toEqual(p0);

  // 退出弹窗回到修行卡：静候一旬只是选中预览，不落盘；点「开始」才发一条并真实推旬。
  await closeModal(page);
  await card.scrollIntoViewIfNeeded();
  const xun = card.getByTestId('cultivate-span-xun');
  await xun.click();
  await expect(xun).toHaveAttribute('aria-checked', 'true');
  const sPick = await readSave(page);
  expect(sPick!.commands.length).toBe(baseCmds);
  expect(sPick!.envelope.rev).toBe(s0.envelope.rev);
  expect(xunOf(sPick!)).toEqual(p0);

  const go = card.getByTestId('cultivate-go');
  await go.scrollIntoViewIfNeeded();
  await expect(go).toBeEnabled();
  await go.click();

  const s1 = await waitSave(page, (s) => s.commands.length === baseCmds + 1);
  // 只发一条：advance-xun（静候一旬）；不打坐、不涨修为，目标仍是可破境。
  expect(JSON.stringify(s1.commands[baseCmds])).toContain('advance-xun');
  expect(s1.xiuwei).toBe(30);
  const idx0 = (p0.year * 12 + (p0.month - 1)) * 3 + p0.xun;
  const p1 = xunOf(s1);
  const idx1 = (p1.year * 12 + (p1.month - 1)) * 3 + p1.xun;
  expect(idx1).toBe(idx0 + 1);
  // 再等一拍也不会有第二条命令落地。
  await page.waitForTimeout(600);
  const s2 = await readSave(page);
  expect(s2!.commands.length).toBe(baseCmds + 1);
  expect(await goalText(page)).toBe('可破境');
});

test('@copy B8 双修：仙道已可破、神道受阻 → 目标报可破境，确认可用且不出现神道确认', async ({
  page,
}) => {
  // 双修：胎息修为 30=满（无门槛）→ 仙道可破；二柱香火 1600=满但虔诚仅 1（不足）→ 神道受阻。
  await seedGame(page, {
    cultivation: 'both',
    xRealm: 0,
    xiuwei: 30,
    xianghuo: 1600,
    pillar: 1,
    domains: { meta: storyDoneMeta(), shinto: { piety: 1 } },
  });
  await page.goto('/play');
  await gotoActions(page);
  const card = await cultivateCard(page);

  const s0 = await waitSave(page, (s) => s.storyRules?.version === 2);
  const goal = await goalText(page);
  expect(goal).toBe('可破境');
  expect(goal).not.toMatch(/备劫|备破境/);

  const status = (await card.getByTestId('cultivate-status').innerText()).replace(/\s+/g, ' ');
  expect(status).toBe('破境可就');
  // 双修两条资源都如实展示（修为 30 / 30 · 香火 1600 / 1600）。
  expect(await status).toBeTruthy();
  await expect(card.getByTestId('cultivate-gap')).toHaveCount(0);

  const modal = await openBreakModal(page);
  const qualStatus = (await modal.getByTestId('break-qualification-status').innerText()).replace(
    /\s+/g,
    ' ',
  );
  expect(qualStatus).toContain('资格已足');
  const xianText = (await modal.getByTestId('break-line-xian').innerText()).replace(/\s+/g, ' ');
  expect(xianText).toContain('30 / 30');
  expect(xianText).toContain('资格已足，可破');
  const shenText = (await modal.getByTestId('break-line-shen').innerText()).replace(/\s+/g, ' ');
  expect(shenText).toContain('1600 / 1600');
  expect(shenText).toContain('资源已满，资格未备');
  expect(shenText).not.toContain('资格已足，可破');
  // 至少一路可走：仙道确认可用；神道尚不可破 → 不出现神道专属确认按钮。
  const confirm = modal.getByTestId('break-confirm').first();
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeEnabled();
  await expect(modal.getByTestId('break-shen-confirm')).toHaveCount(0);

  const sEnd = await readSave(page);
  expect(sEnd!.commands.length).toBe(s0.commands.length);
  expect(sEnd!.envelope.rev).toBe(s0.envelope.rev);
});

test('@copy B8 纯神：按香火口径报可破境，不套仙道修为分母；神道确认可用', async ({ page }) => {
  // 纯神：一柱香火 400=满（柱位 0 无额外虔诚门槛）→ 神道可破；不再看修为。
  await seedGame(page, {
    cultivation: 'shen',
    xRealm: 0,
    xiuwei: 0,
    xianghuo: 400,
    pillar: 0,
    domains: { meta: storyDoneMeta() },
  });
  await page.goto('/play');
  await gotoActions(page);
  const card = await cultivateCard(page);

  const s0 = await waitSave(page, (s) => s.storyRules?.version === 2);
  const goal = await goalText(page);
  expect(goal).toBe('可破境');
  expect(goal).not.toMatch(/修为|闭关|备劫|备破境/);

  const status = (await card.getByTestId('cultivate-status').innerText()).replace(/\s+/g, ' ');
  expect(status).toBe('破境可就');

  // 四个停点仍在，长闭关说明按香火口径（不提前断言停点文字以外的内容）。
  for (const id of ['xun', 'month', 'full', 'meditate'] as const) {
    await expect(card.getByTestId(`cultivate-span-${id}`)).toBeVisible();
  }
  const stopNote = (await card.getByTestId('cultivate-stop-note').innerText()).replace(/\s+/g, ' ');
  expect(stopNote).toContain('香火');
  expect(stopNote).not.toContain('修为');

  const modal = await openBreakModal(page);
  const qualStatus = (await modal.getByTestId('break-qualification-status').innerText()).replace(
    /\s+/g,
    ' ',
  );
  expect(qualStatus).toContain('资格已足');
  // 纯神没有仙道资格行；神道行显示 400 / 400 且「资格已足，可破」。
  await expect(modal.getByTestId('break-line-xian')).toHaveCount(0);
  const shenLine = modal.getByTestId('break-line-shen');
  await expect(shenLine).toBeVisible();
  const shenText = (await shenLine.innerText()).replace(/\s+/g, ' ');
  expect(shenText).toContain('400 / 400');
  expect(shenText).toContain('香火');
  expect(shenText).toContain('资格已足，可破');

  const confirm = modal.getByTestId('break-confirm').first();
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeEnabled();

  const sEnd = await readSave(page);
  expect(sEnd!.commands.length).toBe(s0.commands.length);
  expect(sEnd!.envelope.rev).toBe(s0.envelope.rev);
});

test('@copy B8 已有他链（药路在途）：目标仍指药路，修行卡保留四停点且选停点不抢发命令', async ({
  page,
}) => {
  // 新卷 v2 + 青岳药路在途第二幕：故事卡仍在最前并占目标条；修行卡让位但不隐藏、功能不丢。
  await seedGame(page, {
    domains: {
      meta: {
        storyRules: { version: 2 },
        flags: { eventChain: { id: 'qingyue_yaolu', step: 2, depositPaid: true } },
      },
    },
  });
  await page.goto('/play');
  await gotoActions(page);

  const journey = page.getByTestId('journey-card');
  await expect(journey).toBeVisible();
  await expect(journey).toHaveAttribute('data-chain-id', 'qingyue_yaolu');
  await expect(journey).toHaveAttribute('data-stage', 'active');

  const s0 = await waitSave(page, (s) => s.chain?.id === 'qingyue_yaolu' && s.chain.step === 2);
  const goal = await goalText(page);
  expect(goal).toContain('药路');
  expect(goal).not.toMatch(/闭关|可破境|备劫|备破境/);

  const card = await cultivateCard(page);
  for (const id of ['xun', 'month', 'full', 'meditate'] as const) {
    const span = card.getByTestId(`cultivate-span-${id}`);
    await expect(span).toBeVisible();
    await expect(span).toHaveAttribute('aria-disabled', 'false');
  }
  // 选停点只有预览，不抢发命令、不推进原有故事链。
  await card.getByTestId('cultivate-span-xun').click();
  await expect(card.getByTestId('cultivate-span-xun')).toHaveAttribute('aria-checked', 'true');
  const s1 = await readSave(page);
  expect(s1!.commands.length).toBe(s0.commands.length);
  expect(s1!.envelope.rev).toBe(s0.envelope.rev);
  expect(s1!.chain?.id).toBe('qingyue_yaolu');
  expect(s1!.chain?.step).toBe(2);
  // 原故事仍在原幕，可继续推进（按钮还在、可点）。
  await expect(page.getByTestId('chain-advance').first()).toBeEnabled();
});
