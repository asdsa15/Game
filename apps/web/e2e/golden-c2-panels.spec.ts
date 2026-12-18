import { expect, test, type Page } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

async function lastCommand(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const parsed = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
    const commands = parsed.commands ?? [];
    return commands[commands.length - 1];
  });
}

test('宗门主景只占页头，值守/大比/晋升在摘要旁，三组事务可达', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seedGame(page, {
    sect: {
      rank: 1,
      contrib: 1000,
      hall: 0,
      peak: null,
      joinedTurn: 1,
      sworn: true,
      prestige: 0,
      buildings: {},
      tournaments: [],
      tasksDone: 0,
      dutyDone: 0,
    },
  });
  await page.goto('/play');
  await gameNav(page, 'sect');
  const panel = page.getByRole('region', { name: '玩法面板', exact: true });
  await expect(page.getByRole('heading', { name: '宗门', exact: true })).toBeVisible();
  await expect(panel.getByTestId('sect-summary-actions')).toBeVisible();
  await expect(page.getByTestId('sect-duty')).toBeVisible();
  await expect(page.getByTestId('sect-tournament')).toBeVisible();
  await expect(page.getByTestId('sect-promotion')).toBeVisible();
  const hero = await panel.locator('.sp-hero').boundingBox();
  expect(hero).not.toBeNull();
  expect(hero!.height).toBeLessThanOrEqual(170);

  await page.getByTestId('sect-duty').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_sectduty', args: [] } });

  await panel.getByRole('tab', { name: /宗门差事/ }).click();
  await expect(panel.locator('#gp-sect-build-title')).toBeHidden();
  await expect(panel.locator('#gp-tasks-title')).toBeVisible();
  await panel.getByRole('tab', { name: /贡献换术法/ }).click();
  await expect(panel.locator('#gp-skills-title')).toBeVisible();
});

test('家族首行显示族运/月产/族议，助修泽信先选后分配，产业多动作并存', async ({ page }) => {
  await seedGame(page, {
    stones: 5000,
    clan: {
      name: '李',
      lv: 1,
      pop: 120,
      luck: 100,
      ident: 'di',
      rules: ['noKill'],
      founded: 1,
      ind: { farm: 40, work: 20, trade: 0, study: 20 },
      elder: 'shou',
      projects: {},
    },
  });
  await page.goto('/play');
  await gameNav(page, 'family');
  const panel = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.ap-facts dt').first()).toHaveText('家族');
  const labels = await panel.locator('.ap-facts dt').allTextContents();
  expect(labels.slice(0, 5)).toEqual(['家族', '族阶', '族运', '预计月产', '五年族议']);
  await expect(panel).toContainText('灵石 +');

  await panel.getByRole('radio', { name: /族运泽信/ }).click();
  await panel.getByRole('button', { name: '分配族运' }).click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_clanluck', args: ['shen'] } });

  const industry = panel
    .locator('.ap-section')
    .filter({ hasText: '家族产业' })
    .locator('.ap-card')
    .first();
  await expect(industry.getByRole('button', { name: '增派一成' })).toBeVisible();
  await expect(industry.getByRole('button', { name: '减派一成' })).toBeVisible();
});

test('人事左侧恩怨图节点与连线可选，无弟子时可发现收徒与道统条件', async ({ page }) => {
  await seedGame(page, {
    npcs: {
      guqingxuan: { met: true, alive: true, fav: 30, name: '顾清玄' },
      luzhiwei: { met: true, alive: true, fav: 25, name: '陆知微' },
    },
    domains: {
      event: {
        worldLedger: {
          version: 1,
          summaries: {},
          detail: [
            {
              id: 'ledger:test:1',
              year: 388,
              month: 3,
              turn: 5,
              kind: 'trade',
              summary: '顾清玄与陆知微在坊市易物。',
              actorIds: ['guqingxuan', 'luzhiwei'],
            },
          ],
        },
      },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'relations');
  const graph = page.getByTestId('ledger-graph');
  await expect(graph).toBeVisible();
  await page.getByTestId('ledger-node-guqingxuan').click();
  await expect(graph.locator('.lg-detail')).toContainText('顾清玄');
  const edge = page.getByTestId('ledger-edge-guqingxuan__luzhiwei__meet');
  const edgeBox = await edge.boundingBox();
  expect(edgeBox).not.toBeNull();
  await edge.click({ position: { x: edgeBox!.width * 0.25, y: edgeBox!.height * 0.75 } });
  await expect(graph.locator('.lg-detail')).toContainText('顾清玄与陆知微在坊市易物');

  const right = page.getByRole('region', { name: '师徒与道统面板', exact: true });
  await expect(right).toContainText('门下尚无弟子');
  await expect(right).toContainText('好感 ≥ 20');
  await expect(right.getByRole('button', { name: /收.*顾清玄/ })).toBeVisible();
  await right.getByRole('tab', { name: /^道统/ }).click();
  await expect(right.getByRole('heading', { name: '立道统', exact: true })).toBeVisible();
});

test('纪事三项目录局部切换且保留筛选，来信有待复信提示', async ({ page }) => {
  await seedGame(page, {
    domains: {
      event: {
        letters: {
          version: 1,
          letters: [
            {
              id: 'letter:test',
              from: 'guqingxuan',
              fromName: '顾清玄',
              kind: 'thanks',
              text: '药已入炉，特此道谢。',
              sentTurn: 1,
              arriveTurn: 1,
              status: 'unread',
            },
          ],
        },
      },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'chronicle');
  await expect(page.getByTestId('chronicle-log-panel')).toBeVisible();
  await expect(page.getByTestId('chronicle-world-panel')).toBeHidden();
  await expect(page.getByTestId('chronicle-letter-pending')).toContainText('1');

  await page.getByLabel('筛选纪事关键词').fill('修行');
  await page.getByTestId('chronicle-tab-world').click();
  await expect(page.getByTestId('chronicle-world-panel')).toBeVisible();
  await expect(page.getByTestId('chronicle-log-panel')).toBeHidden();
  await page.getByTestId('chronicle-tab-log').click();
  await expect(page.getByLabel('筛选纪事关键词')).toHaveValue('修行');

  await page.getByTestId('chronicle-tab-letters').click();
  await expect(page.getByTestId('chronicle-letters-panel')).toBeVisible();
  await expect(page.getByTestId('letter-panel')).toContainText('药已入炉');
});

test('福地四方与中枢合一、收起重复横幅，首屏可读品阶与灾兆', async ({ page }) => {
  await seedGame(page, {
    domains: {
      cave: { grade: 2, disaster: { warned: true, dueYear: 390, activeId: '' } },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'cave');
  const dir = page.locator('.cave-directions');
  await expect(dir).toBeVisible();
  await expect(dir.locator('.cave-directions__cell')).toHaveCount(5);
  await expect(dir).toContainText('中枢');
  await expect(page.locator('.tab-scene')).toHaveCount(0);
  await expect(page.locator('#pb-section-title')).toHaveText('仙窍福地');
  await expect(page.locator('.pb-facts')).toContainText('品阶 / 底蕴');
  await expect(page.locator('.pb-facts')).toContainText('升档');
  await expect(page.locator('.pb-omen')).toContainText('地灾将至');
});
