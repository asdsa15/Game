/**
 * 结局计分：**服务端算，客户端说了不算**。
 * P4b 起，POST /runs 必须先用 seed + commands 重放，再取重放摘要计分；
 * 这里的公式只负责把已验证的结局摘要换算成分数。
 *
 * 结局 id 与 data.js 的 ENDINGS 保持一致，新增结局必须在这里登记档次，
 * 否则会落到 0 分（有测试盯着这件事）。
 */
export const ENDING_BONUS: Record<string, number> = {
  ascend: 2000, // 登仙
  daotai: 1800, // 道胎
  guowei: 1500, // 证得果位
  zhenjun: 1500, // 法相归位
  shizun: 1200, // 世尊
  xianzun: 1000, // 一代仙尊
  modao: 800, // 魔道至尊
  zhengjue: 1200, // 正道誓
  mojue: 800, // 魔道决
  xieju: 900, // 邪祀（W7 新增，位于正道誓与魔道决之间）
  yinsi: 300, // 淫祀之殇（Feat-2 祀部缉拿定罪）
  shenjun: 1600, // 真君临世（W7-1 争位三试+守位十年，高于法相归位）
  shenge: 1900, // 神格飞升（W7-2 神性满档，仅次登仙）
  xiaoyao: 600, // 逍遥
  reinc: 200, // 百世书
  sit: 100, // 坐化
  daohua: 50, // 道化
  fall: 0, // 陨落
};

export interface RunInput {
  realm: number;
  age: number;
  ending: string;
}

export function computeScore(input: RunInput): number {
  const realm = Math.max(0, Math.trunc(input.realm));
  const age = Math.max(0, Math.trunc(input.age));
  const bonus = ENDING_BONUS[input.ending] ?? 0;
  return realm * 1000 + age * 10 + bonus;
}

export const KNOWN_ENDINGS = Object.keys(ENDING_BONUS);
