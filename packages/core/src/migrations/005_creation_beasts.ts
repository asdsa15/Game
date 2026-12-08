import { isDomainRecord } from '../state/domains.ts';
import type { Migration } from './index.ts';

/**
 * 005 · v4 → v5：创角来源打标 + 灵兽域拆分（M-1）。
 *
 * 两件事合并进同一条迁移（创角豁免与灵兽搬键共用一次升版，避免连续两次冲击旧档）：
 *
 * 1. **legacyCreate**：旧档在 `domains.meta` 打标（不是 strict 的 `state.meta`），
 *    旧命令链里的字面 `create` 参数只在带标的档上放行重放；
 *    新局（`createGame`）没有标，字面参数被拒绝，只能走随机投胎。
 * 2. **beasts 域**：灵兽七键（barn/warBeast/beastBond/beastFedMonth/beastOfficer/beastPower/yaoshou）
 *    从 encounter 拆出独立域。`roster`/`active` 改名与灵虫（spirits）并入随 W6-2
 *    内容合并落地——本条迁移只搬位置不改键名，读点零改动。
 *
 * 不改 `SaveEnvelopeV2Schema`，不改 `GameEvent`（硬约束四）。
 */

/** 灵兽七键及 v4 缺省值；v4 链尾可能缺任何一键（001 旧档全塞 legacy 时字段可缺）。 */
const BEAST_DEFAULTS: Record<string, unknown> = {
  barn: [],
  warBeast: 0,
  beastBond: 0,
  beastFedMonth: 0,
  beastOfficer: false,
  beastPower: 1,
  yaoshou: false,
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export const m005CreationBeasts: Migration = {
  from: 4,
  to: 5,
  name: '005_creation_beasts',
  up(input) {
    const meta = record(input.meta);
    const domains = record(input.domains);
    const nextDomains: Record<string, unknown> = { ...domains };

    // 1. 旧档打标（幂等：重复迁移同档不会翻转）。
    const domainMeta = { ...record(domains.meta), legacyCreate: true };
    nextDomains.meta = domainMeta;

    // 2. 灵兽七键 encounter → beasts。兼容两种来源：
    //    · 全链旧档：003 已按新 DOMAIN_KEYS 直接路由到 beasts；
    //    · v3/v4 固定形状：barn 等还在 encounter，这里搬过去。
    const encounter = { ...record(domains.encounter) };
    const beasts = { ...record(domains.beasts) };
    for (const key of Object.keys(BEAST_DEFAULTS)) {
      if (key in encounter) beasts[key] = encounter[key];
      if (!(key in beasts)) beasts[key] = structuredClone(BEAST_DEFAULTS[key]);
      delete encounter[key];
    }
    nextDomains.beasts = beasts;
    nextDomains.encounter = encounter;

    const next = {
      meta: { ...meta, stateVersion: 5 },
      domains: nextDomains,
    };
    return next as unknown as Record<string, unknown>;
  },
};
