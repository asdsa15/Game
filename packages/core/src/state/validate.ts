import { z } from 'zod';
import { CoreError } from '../errors.ts';
import type { GameState } from './types.ts';
import { isDomainRecord } from './domains.ts';
import { CultivateStateSchema } from './cultivate.ts';
import { CaveStateSchema } from './cave.ts';
import { DaotraceStateSchema } from './daotrace.ts';
import { CodexStateSchema } from './codex.ts';
import { SpiritsStateSchema } from './spirits.ts';
import { TitlesStateSchema } from './titles.ts';
import { CombatStateSchema } from './combat.ts';
import { dungeonOf } from './dungeon.ts';
import { STORY_LEDGER_VERSION, StoryLedgerSchema, StoryRulesMarkerSchema } from './story-ledger.ts';

/**
 * 域级结构校验。
 *
 * `GameStateSchema` 只负责外壳（meta + domains 是对象），这样旧档还能被
 * `migrateState` 识别并迁移；真正“能不能安全跑规则”的判断放在这里。
 * `parseGameState()` 调用本模块，`isLoadableState()` 也复用它。
 *
 * 只校验已有 schema 的域；economy / npc / sect 等领域尚未定 schema，
 * 仍保持 `record` 边界，避免为了“全绿”发明一套与玩法脱节的严格结构。
 */

type DomainSchema = z.ZodTypeAny;

const DIRECT_DOMAIN_SCHEMAS: Readonly<Record<string, DomainSchema>> = {
  cultivate: CultivateStateSchema,
  cave: CaveStateSchema,
  daotrace: DaotraceStateSchema,
  codex: CodexStateSchema,
  spirits: SpiritsStateSchema,
};

function issueOf(schema: DomainSchema, value: unknown): string | null {
  const parsed = schema.safeParse(value);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  if (!issue) return '结构不合法';
  const path = issue.path.length ? issue.path.join('.') : '(root)';
  return `${path}: ${issue.message}`;
}

/** 返回第一条域级问题；null 表示可通过加载/运行。 */
export function domainIssue(state: GameState): string | null {
  for (const [name, value] of Object.entries(state.domains)) {
    if (!isDomainRecord(value)) return `domains.${name} 必须是对象`;
  }

  for (const [name, schema] of Object.entries(DIRECT_DOMAIN_SCHEMAS)) {
    if (!(name in state.domains)) continue;
    const issue = issueOf(schema, state.domains[name]);
    if (issue) return `domains.${name} 不合法（${issue}）`;
  }

  // 战斗域是容器：真正的战斗快照在 domains.combat.combat，空局为 null。
  const combatDomain = state.domains.combat;
  if (isDomainRecord(combatDomain) && combatDomain.combat != null) {
    const issue = issueOf(CombatStateSchema, combatDomain.combat);
    if (issue) return `domains.combat.combat 不合法（${issue}）`;
  }

  // 秘境字段寄居在 domains.encounter；`dungeonOf` 会补齐缺省并校验已有字段。
  if (isDomainRecord(state.domains.encounter)) {
    try {
      dungeonOf(state);
    } catch (error) {
      return `domains.encounter 的秘境字段不合法（${
        error instanceof Error ? error.message : '结构不合法'
      }）`;
    }
  }

  // 称号寄居在 domains.meta.titles；null 按“未初始化”处理，与 titlesOf 一致。
  const meta = state.domains.meta;
  if (isDomainRecord(meta) && meta.titles != null) {
    const issue = issueOf(TitlesStateSchema, meta.titles);
    if (issue) return `domains.meta.titles 不合法（${issue}）`;
  }

  // C1：规则版本标记必须存在且版本为正整数（缺省 = legacy 旧档，合法）。
  if (isDomainRecord(meta) && meta.storyRules !== undefined) {
    const issue = issueOf(StoryRulesMarkerSchema, meta.storyRules);
    if (issue) return `domains.meta.storyRules 不合法（${issue}）`;
  }
  // C1：选择账本。本内核认识的版本做完整校验；更高版本只验版本号（不当作 v2 解读）。
  if (isDomainRecord(meta) && meta.storyLedger !== undefined) {
    const raw = meta.storyLedger;
    const ledgerVersion = isDomainRecord(raw) ? raw.version : undefined;
    if (ledgerVersion === STORY_LEDGER_VERSION) {
      const issue = issueOf(StoryLedgerSchema, raw);
      if (issue) return `domains.meta.storyLedger 不合法（${issue}）`;
    } else if (!(
      typeof ledgerVersion === 'number' &&
      Number.isInteger(ledgerVersion) &&
      ledgerVersion > STORY_LEDGER_VERSION
    )) {
      return 'domains.meta.storyLedger 不合法（version 必须是正整数）';
    }
  }

  return null;
}

/** 加载/运行边界：域结构不合法时显式失败，不做静默兜底。 */
export function assertGameDomains(state: GameState): void {
  const issue = domainIssue(state);
  if (issue) throw new CoreError('SAVE_STATE_INVALID', issue);
}
