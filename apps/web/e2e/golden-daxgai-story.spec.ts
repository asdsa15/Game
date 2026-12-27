import { expect, test, type Page } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';
import { readSave, waitSave, xunOf, type SaveCommand } from './daxgai-qa';

/**
 * 大改版首卷（B1/B2/B7/B8）真实浏览器验收。
 *
 * 约定：
 * - 交互一律 `data-testid`；可读文案断言只出现在标题带 `@copy` 的用例里。
 * - 「只发一条命令 / 只扣一次 / 同旬 / 两选择真实改数」通过只读解析本地存档核对，
 *   不依赖界面把每个数字都展示出来（记账事实在 `envelope.commands` 与域数据里）。
 * - 不写死数值回归用的文案；剧情里的真实数字（灵石 -20 / 功德 +10 / 灵石 +120 / 业力 +8）
 *   来自主树方案稿 §2.3 与内容表，是验收判据本身。
 */

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

/** 存档里的命令序列化文本（命令可能包在 `world-action` 之类外层里，按整体匹配更稳）。 */
function cmdText(cmds: SaveCommand[]): string {
  return JSON.stringify(cmds);
}

/** 折叠条/回响条恢复成完整故事卡（收起是纯客户端状态，不写存档）。 */
async function expandStory(page: Page): Promise<void> {
  const unfold = page.getByTestId('journey-unfold').first();
  if ((await unfold.count()) > 0 && (await unfold.isVisible().catch(() => false))) {
    await unfold.click();
    return;
  }
  const echo = page.getByTestId('journey-echo').first();
  if ((await echo.count()) > 0 && (await echo.isVisible().catch(() => false))) {
    await echo.click();
  }
}

/** 进入行事并保证故事卡处于展开态。 */
async function gotoActions(page: Page): Promise<void> {
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await gameNav(page, 'actions');
  await expect(page.getByTestId('nav-sub')).toBeVisible();
  await expandStory(page);
}

/** 用 DOM 原生双击连续触发两次 click（模拟手快连点；Playwright dblclick 会在重渲染时失稳）。 */
async function doubleTap(page: Page, testId: string): Promise<void> {
  await page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
    if (!el) throw new Error(`${id} not found`);
    el.click();
    el.click();
  }, testId);
}

/**
 * 手动打赢一场普通斗法：能普攻就普攻，不能就等下一拍（与既有 golden-combat 的黄金路径一致）。
 * 不用自动控制，避免「故事结局」用例被自动策略的停手/接管逻辑耦合。
 */
export async function winCombat(page: Page): Promise<void> {
  const shell = page.locator('.combat-shell');
  await expect(shell.first()).toBeVisible();
  const attack = page.locator(
    '[data-testid="action-base:attack"], [data-test="action-base:attack"]',
  );
  const wait = page.getByTestId('combat-wait');
  for (let i = 0; i < 100; i += 1) {
    if ((await shell.count()) === 0) break;
    if ((await attack.count()) > 0 && (await attack.isVisible().catch(() => false))) {
      if (await attack.isEnabled().catch(() => false)) {
        await attack.click().catch(() => {});
      }
    }
    if ((await shell.count()) === 0) break;
    if ((await wait.count()) > 0 && (await wait.isVisible().catch(() => false))) {
      if (await wait.isEnabled().catch(() => false)) {
        await wait.click().catch(() => {});
      }
    }
    await page.waitForTimeout(100);
  }
  // 战斗壳退出（胜利结算后回 play；失败/濒死也可能是别的界面，由调用方断言）。
  await expect(shell).toHaveCount(0, { timeout: 30_000 });
}

test('@copy 自然新局：行事首屏先见《青岳药路》，目标条指药路而非闭关 0/30；查看/收起/暂不参与零扣款', async ({
  page,
}) => {
  await createCharacter(page);
  await gameNav(page, 'actions');

  const card = page.getByTestId('journey-card');
  await expect(card).toBeVisible();
  await expect(card).toBeInViewport();
  await expect(card).toHaveAttribute('data-chain-id', 'qingyue_yaolu');
  await expect(card.getByTestId('chain-story-card')).toBeVisible();
  // 首个故事卡就是药路，而不是旧默认开局链。
  const cardText = (await card.innerText()).replace(/\s+/g, ' ');
  expect(cardText).toContain('青岳药路');
  expect(cardText).not.toContain('青蚨引');

  const goalText = (await page.getByTestId('goal-bar-text').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  expect(goalText).toContain('药路');
  expect(goalText).not.toMatch(/闭关\s*0\s*\/\s*30/);
  // 未达破境条件时，目标条不应把「备劫／备破境」这类升级项提到眼前（B8）。
  expect(goalText).not.toMatch(/备劫|备破境/);
  // 真实初始状态至少目标可执行：应下药路入口可见且可用。
  await expect(page.getByTestId('journey-start')).toBeEnabled();

  const s0 = await waitSave(page, (s) => s.chain === null);
  // 自然新局由 createGame 写入新卷规则版本标记（state.domains.meta.storyRules），不靠 QA 注入。
  expect(s0.storyRules?.version).toBe(2);
  const stones0 = s0.stones;
  const cmds0 = s0.commands.length;

  // 收起：纯客户端，不发命令不动账；再展开仍回到邀请。
  await page.getByTestId('journey-fold').click();
  await expect(card).toBeHidden();
  await expect(page.getByTestId('journey-collapsed')).toBeVisible();
  const sFold = await readSave(page);
  expect(sFold!.commands.length).toBe(cmds0);
  expect(sFold!.stones).toBe(stones0);
  expect(sFold!.chain).toBeNull();
  await page.getByTestId('journey-unfold').click();
  await expect(card).toBeVisible();

  // 查看：只读查询——不发命令、不改快照、不扣款。
  const revBefore = s0.envelope.rev;
  await page.getByTestId('journey-preview').click();
  await expect(page.getByTestId('journey-start')).toBeVisible();
  const sPreview = await readSave(page);
  expect(sPreview!.commands.length).toBe(cmds0);
  expect(sPreview!.stones).toBe(stones0);
  expect(sPreview!.chain).toBeNull();
  expect(sPreview!.envelope.rev).toBe(revBefore);

  // 「查看」不落盘：重载后回到受邀态（而不是已激活或已扣款）。
  await page.reload();
  await gotoActions(page);
  await expect(card).toBeVisible();
  const sReloaded = await waitSave(page, (s) => s.chain === null);
  expect(sReloaded.commands.length).toBe(cmds0);
  expect(sReloaded.stones).toBe(stones0);

  // 暂不参与：只发一条命令，扣 0、不激活，记入已婉拒。
  await page.getByTestId('journey-decline').click();
  const sDeclined = await waitSave(page, (s) => s.commands.length > cmds0);
  expect(sDeclined.stones).toBe(stones0);
  expect(sDeclined.chain).toBeNull();
  expect(sDeclined.commands.length).toBe(cmds0 + 1);
  const declineCmd = cmdText(sDeclined.commands.slice(-1));
  expect(declineCmd).toContain('do_chain');
  expect(declineCmd).toContain('decline');
  expect(JSON.stringify(sDeclined.flags)).toContain('qingyue_yaolu');
  await expect(page.getByTestId('journey-result')).toBeVisible();

  // 婉拒同样落盘：重载后仍不激活、仍不扣款、仍记着这次婉拒；结果默认可见，不自动重开新链。
  await page.reload();
  await gotoActions(page);
  const sAfter = await waitSave(page, (s) => s.chain === null && s.stones === stones0);
  expect(sAfter.commands.length).toBe(cmds0 + 1);
  expect(JSON.stringify(sAfter.flags)).toContain('qingyue_yaolu');
  await expect(page.getByTestId('journey-result')).toBeVisible();
  expect(sAfter.chain).toBeNull();
  expect(sAfter.stones).toBe(stones0);

  // 手动继续：点「继续」后自动推荐下一条未做未拒的《青蚨引》（只展示，不自动开始）。
  await page.getByTestId('journey-continue').click();
  const nextCard = page.getByTestId('journey-card');
  await expect(nextCard).toBeVisible();
  await expect(nextCard).toHaveAttribute('data-chain-id', 'qingfu');
  const sNext = await readSave(page);
  expect(sNext!.commands.length).toBe(cmds0 + 1);
  expect(sNext!.chain).toBeNull();
  expect(sNext!.stones).toBe(stones0);

  // 手动点开始入口：只激活下一条、仍不扣款（不自动弹窗/不自动入场）。
  await page.getByTestId('journey-start').click();
  const sStarted = await waitSave(page, (s) => s.chain?.id === 'qingfu');
  expect(sStarted.chain!.step).toBe(1);
  expect(sStarted.stones).toBe(stones0);
  expect(sStarted.commands.length).toBe(cmds0 + 2);
});

test('查看并跟进只激活不扣款；幕1垫付 20 只扣一次；双击/重载不重扣；两幕推进仍同旬', async ({
  page,
}) => {
  // 新卷流程 fixture：带规则版本标记 v2（等效自然新局推进后的存档）；不在本用例里验证旧档兼容。
  await seedGame(page, { domains: { meta: { storyRules: { version: 2 } } } });
  await page.goto('/play');
  await gotoActions(page);

  const s0 = await waitSave(page, (s) => s.chain === null);
  expect(s0.storyRules?.version).toBe(2);
  const stones0 = s0.stones;
  const xun0 = xunOf(s0);
  const cmds0 = s0.commands.length;

  // 查看并跟进：do_chain start 只激活、不扣款。
  await page.getByTestId('journey-preview').click();
  await expect(page.getByTestId('journey-start')).toBeVisible();
  await page.getByTestId('journey-start').click();
  const s1 = await waitSave(page, (s) => s.chain?.id === 'qingyue_yaolu');
  expect(s1.stones).toBe(stones0);
  expect(s1.chain!.step).toBe(1);
  expect(xunOf(s1)).toEqual(xun0);
  expect(s1.commands.length).toBe(cmds0 + 1);
  expect(cmdText(s1.commands.slice(-1))).toMatch(/do_chain/);
  expect(cmdText(s1.commands.slice(-1))).toMatch(/start/);
  expect(cmdText(s1.commands.slice(-1))).toContain('qingyue_yaolu');

  // 幕1 垫付：同一拍连点两次（双击）；只应受理一条命令、只扣 20、不跳过第二幕。
  await expect(page.getByTestId('chain-advance')).toBeVisible();
  await doubleTap(page, 'chain-advance');
  const s2 = await waitSave(page, (s) => s.stones !== stones0 || s.commands.length > cmds0 + 1);
  expect(s2.stones).toBe(stones0 - 20);
  expect(s2.chain!.id).toBe('qingyue_yaolu');
  expect(s2.chain!.step).toBe(2);
  expect(xunOf(s2)).toEqual(xun0);
  expect(s2.commands.length).toBe(cmds0 + 2);
  expect(cmdText(s2.commands.slice(-1))).toMatch(/do_chain/);
  expect(cmdText(s2.commands.slice(-1))).toMatch(/advance/);

  // 重载：已付定金不重扣、不自动推进、不重新发 start。
  await page.reload();
  await gotoActions(page);
  await expect(page.getByTestId('chain-story-card')).toBeVisible();
  await expect(page.getByTestId('chain-progress')).toBeVisible();
  const s3 = await waitSave(
    page,
    (s) => s.chain?.id === 'qingyue_yaolu' && s.stones === stones0 - 20,
  );
  expect(s3.chain!.step).toBe(2);
  expect(s3.commands.length).toBe(cmds0 + 2);
  expect(xunOf(s3)).toEqual(xun0);

  // 幕2 结伴同行：不扣款、不耗旬，推进到第三幕（准备开战，但还不在战斗）。
  await page.getByTestId('chain-advance').click();
  const s4 = await waitSave(page, (s) => (s.chain?.step ?? 0) > 2);
  expect(s4.chain!.id).toBe('qingyue_yaolu');
  expect(s4.chain!.step).toBe(3);
  expect(s4.stones).toBe(stones0 - 20);
  expect(xunOf(s4)).toEqual(xun0);
  expect(s4.commands.length).toBe(cmds0 + 3);
  expect(s4.meta.phase).toBe('play');
});

test('旧档（无新卷标记）已有在途因果时仍走旧因果卡续原链，不被药路抢位', async ({ page }) => {
  await seedGame(page, { domains: { meta: { flags: { eventChain: { id: 'qingfu', step: 2 } } } } });
  await page.goto('/play');
  await gotoActions(page);

  // 旧档不进入新卷 UI：没有 journey-card / 药路邀约，只剩旧 EventChainCard 可续。
  const s0 = await waitSave(page, (s) => s.chain?.id === 'qingfu');
  expect(s0.storyRules ?? null).toBeNull();
  await expect(page.getByTestId('journey-card')).toHaveCount(0);
  await expect(page.getByTestId('journey-start')).toHaveCount(0);
  await expect(page.getByTestId('journey-preview')).toHaveCount(0);
  await expect(page.getByTestId('journey-decline')).toHaveCount(0);
  await expect(page.getByTestId('journey-result')).toHaveCount(0);
  await expect(page.getByTestId('chain-story-card')).toBeVisible();
  expect(s0.chain!.step).toBe(2);

  await expect(page.getByTestId('chain-advance')).toBeVisible();
  await page.getByTestId('chain-advance').click();
  const s1 = await waitSave(page, (s) => (s.chain?.step ?? 0) > 2);
  // 仍是原链、未换药路、原链本幕不扣灵石也不耗旬。
  expect(s1.chain!.id).toBe('qingfu');
  expect(s1.chain!.step).toBe(3);
  expect(s1.stones).toBe(s0.stones);
  expect(xunOf(s1)).toEqual(xunOf(s0));
  expect(s1.commands.length).toBe(s0.commands.length + 1);
  expect(cmdText(s1.commands.slice(-1))).not.toContain('qingyue_yaolu');
});

test('旧档仅有 eventChainDone（无新卷标记）时不冒充新卷、不重邀药路、不猜结果、不改存档', async ({
  page,
}) => {
  await seedGame(page, { domains: { meta: { flags: { eventChainDone: ['qingyue_yaolu'] } } } });
  await page.goto('/play');
  await gotoActions(page);

  // 无版本标记的旧档不走新卷：不出现故事卡/邀约/手动重开/已了结卡，也不重邀药路或伪造结果。
  for (const id of [
    'journey-card',
    'journey-start',
    'journey-preview',
    'journey-decline',
    'journey-legacy-done',
    'journey-manual',
    'journey-result',
    'journey-delta-stones',
    'journey-delta-merit',
    'journey-delta-karma',
    'journey-net-stones',
    'chain-choice-deliver',
    'chain-choice-keep',
  ]) {
    await expect(page.getByTestId(id), `旧档仅 Done 不应出现新卷元素 ${id}`).toHaveCount(0);
  }
  const s0 = await waitSave(page, (s) => s.chainDone.includes('qingyue_yaolu'));
  expect(s0.storyRules ?? null).toBeNull();
  expect(s0.chain).toBeNull();
  expect(s0.stones).toBe(10000);
  expect(s0.merit).toBe(0);
  expect(s0.karma).toBe(0);
  // 进入页面时应用自动补记的系统命令（fixture 的破境续行 `continue-after-break`）与因果无关；
  // 关键是不出现任何 do_chain / 因果命令。
  expect(s0.commands.map((c) => c.name)).not.toContain('do_chain');
  // 静置一段时间：不自动发因果命令、不自动重开、不写任何猜测出来的结果。
  await page.waitForTimeout(1200);
  const s1 = await readSave(page);
  expect(s1!.commands.length).toBe(s0.commands.length);
  expect(s1!.commands.map((c) => c.name)).not.toContain('do_chain');
  expect(s1!.chain).toBeNull();
  expect(s1!.flags.eventChainResult ?? null).toBeNull();
  expect(s1!.flags.eventChain ?? null).toBeNull();
  expect(s1!.stones).toBe(10000);
  expect(s1!.merit).toBe(0);
  expect(s1!.karma).toBe(0);
});

test('第三幕开战并胜出后回到第四幕；交付/私留真实改数且只发一次；结果重载后仍可见', async ({
  page,
}) => {
  await seedGame(page, {
    domains: {
      meta: {
        storyRules: { version: 2 },
        flags: { eventChain: { id: 'qingyue_yaolu', step: 3 } },
      },
    },
  });
  await page.goto('/play');
  await gotoActions(page);

  const s0 = await waitSave(page, (s) => s.chain?.id === 'qingyue_yaolu' && s.chain.step === 3);
  const stones0 = s0.stones;
  const merit0 = s0.merit;
  const karma0 = s0.karma;
  const xun0 = xunOf(s0);

  // 开战：do_chain fight → 进入斗法；打完回行事即第四幕（不需要再点一次推进）。
  await page.getByTestId('chain-fight').click();
  await expect(page.locator('.combat-shell')).toBeVisible();
  await winCombat(page);
  await gotoActions(page);

  const s1 = await waitSave(
    page,
    (s) => s.chain?.id === 'qingyue_yaolu' && s.chain.step === 4 && s.meta.phase === 'play',
  );
  expect(s1.chain!.step).toBe(4);
  // 胜出本身不发奖励（奖励只在第四幕选择时发一次）。
  expect(s1.stones).toBe(stones0);
  expect(s1.merit).toBe(merit0);
  expect(s1.karma).toBe(karma0);
  expect(xunOf(s1)).toEqual(xun0);

  // 第四幕两个选择都存在；先选「交付药路」。
  await expandStory(page);
  await expect(page.getByTestId('chain-choice-deliver')).toBeVisible();
  await expect(page.getByTestId('chain-choice-keep')).toBeVisible();
  const cmdsBeforeChoice = s1.commands.length;
  await doubleTap(page, 'chain-choice-deliver');

  // 选完：链清零、结果卡出现；功德 +10，灵石不再返（保持 -0 于此刻），业力不变。
  const s2 = await waitSave(page, (s) => s.chain === null && s.chainDone.includes('qingyue_yaolu'));
  expect(s2.merit).toBe(merit0 + 10);
  expect(s2.stones).toBe(stones0);
  expect(s2.karma).toBe(karma0);
  expect(s2.commands.length).toBe(cmdsBeforeChoice + 1);
  expect(cmdText(s2.commands.slice(-1))).toMatch(/do_chain/);
  expect((cmdText(s2.commands.slice(-1)).match(/deliver/g) ?? []).length).toBeGreaterThan(0);
  expect(xunOf(s2)).toEqual(xun0);

  // 结果回响：界面给出真实净变（灵石 0 / 功德 +10 / 业力 0）。
  await expect(page.getByTestId('journey-result')).toBeVisible();
  await expect(page.getByTestId('journey-delta-merit')).toHaveAttribute('data-value', '10');
  await expect(page.getByTestId('journey-delta-stones')).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('journey-delta-karma')).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('journey-deposit-note')).toBeVisible();

  // 重载后结果仍可见（按实际持久化能力：Done 记录在旧档，界面回响可重开），数值不再变、不重发。
  await page.reload();
  await gotoActions(page);
  await expandStory(page);
  await expect(page.getByTestId('journey-result')).toBeVisible();
  await expect(page.getByTestId('journey-delta-merit')).toHaveAttribute('data-value', '10');
  await expect(page.getByTestId('chain-choice-deliver')).toHaveCount(0);
  await expect(page.getByTestId('chain-choice-keep')).toHaveCount(0);
  const s3 = await readSave(page);
  expect(s3!.merit).toBe(merit0 + 10);
  expect(s3!.stones).toBe(stones0);
  expect(s3!.karma).toBe(karma0);
  expect(s3!.commands.length).toBe(s2.commands.length);
});

test('第四幕选「私留」真实改数且只发一次：灵石 +120、业力 +8、功德不变', async ({ page }) => {
  await seedGame(page, {
    domains: {
      meta: {
        storyRules: { version: 2 },
        flags: { eventChain: { id: 'qingyue_yaolu', step: 4 } },
      },
    },
  });
  await page.goto('/play');
  await gotoActions(page);

  const s0 = await waitSave(page, (s) => s.chain?.id === 'qingyue_yaolu' && s.chain.step === 4);
  const stones0 = s0.stones;
  const merit0 = s0.merit;
  const karma0 = s0.karma;
  const cmds0 = s0.commands.length;
  expect(s0.chainDone).not.toContain('qingyue_yaolu');

  await expect(page.getByTestId('chain-choice-keep')).toBeVisible();
  await doubleTap(page, 'chain-choice-keep');
  const s1 = await waitSave(page, (s) => s.chain === null && s.chainDone.includes('qingyue_yaolu'));
  expect(s1.stones).toBe(stones0 + 120);
  expect(s1.karma).toBe(karma0 + 8);
  expect(s1.merit).toBe(merit0);
  expect(s1.commands.length).toBe(cmds0 + 1);
  const last = cmdText(s1.commands.slice(-1));
  expect(last).toMatch(/do_chain/);
  expect(last).toContain('keep');

  // 重载后不重发、不重扣、结果回响仍是私留（业力 +8 / 灵石 +120）。
  await page.reload();
  await gotoActions(page);
  await expandStory(page);
  await expect(page.getByTestId('journey-result')).toBeVisible();
  await expect(page.getByTestId('journey-delta-karma')).toHaveAttribute('data-value', '8');
  await expect(page.getByTestId('journey-delta-stones')).toHaveAttribute('data-value', '120');
  await expect(page.getByTestId('journey-delta-merit')).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('journey-deposit-note')).toBeVisible();
  await expect(page.getByTestId('chain-choice-keep')).toHaveCount(0);
  await expect(page.getByTestId('chain-choice-deliver')).toHaveCount(0);
  const s2 = await readSave(page);
  expect(s2!.stones).toBe(stones0 + 120);
  expect(s2!.karma).toBe(karma0 + 8);
  expect(s2!.commands.length).toBe(cmds0 + 1);
});
