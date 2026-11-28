import { z } from 'zod';

/**
 * 内容版本。P1a 的内容包与后端 `/content/version` 共用这一组类型。
 *
 * 语义：`contentVersion` 是**内容**的版本（117 张表 + 文案），
 * 与存档信封里的 `contentVersion` 同义——存档记下"它是在哪一版内容下打出来的"，
 * 日后做灰度或回放时靠它对上号。
 */
export const ContentVersionSchema = z.object({
  version: z.string().min(1).max(64),
  tables: z.number().int().positive(),
  /** 内容指纹：稳定序列化后取前 16 位，用来判断"两份内容是不是同一份" */
  digest: z.string().length(16),
  builtAt: z.number().int().nonnegative().optional(),
});
export type ContentVersion = z.infer<typeof ContentVersionSchema>;

/** 公开版本接口只返回内容包元数据，不包含可选的构建时间。 */
export const ContentVersionResponseSchema = ContentVersionSchema.pick({
  version: true,
  tables: true,
  digest: true,
});
export type ContentVersionResponse = z.infer<typeof ContentVersionResponseSchema>;

export const ContentReleaseCreateBodySchema = z.object({
  version: z.string().min(1).max(64),
  note: z.string().max(500).optional(),
  /** 内容快照必须是 JSON 对象；数组、null 与标量不能作为发布包。 */
  payload: z.record(z.string(), z.unknown()),
  /** 0 只保存快照；1~99 灰度；100 全量。 */
  rolloutPercent: z.number().int().min(0).max(100).default(0),
});
export type ContentReleaseCreateBody = z.infer<typeof ContentReleaseCreateBodySchema>;

export const ContentReleaseSummarySchema = z.object({
  id: z.string().uuid(),
  version: z.string().min(1).max(64),
  note: z.string().max(500).nullable(),
  publishedAt: z.string().datetime(),
  authorId: z.string().uuid(),
  authorNickname: z.string(),
  rolloutPercent: z.number().int().min(0).max(100),
  digest: z.string().length(16),
});
export type ContentReleaseSummary = z.infer<typeof ContentReleaseSummarySchema>;

export const ContentReleaseDetailSchema = ContentReleaseSummarySchema.extend({
  payload: z.record(z.string(), z.unknown()),
});
export type ContentReleaseDetail = z.infer<typeof ContentReleaseDetailSchema>;

export const ContentSnapshotSchema = z.object({
  version: z.string().min(1).max(64),
  digest: z.string().length(16),
  tables: z.record(z.string(), z.unknown()),
});
export type ContentSnapshot = z.infer<typeof ContentSnapshotSchema>;

export const ContentRolloutBodySchema = z.object({
  rolloutPercent: z.number().int().min(0).max(100),
});
export type ContentRolloutBody = z.infer<typeof ContentRolloutBodySchema>;

export const AdminAuditRowSchema = z.object({
  id: z.string().uuid(),
  action: z.string().min(1),
  target: z.string().min(1),
  detail: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
  actorId: z.string().uuid(),
  actorNickname: z.string(),
});
export type AdminAuditRow = z.infer<typeof AdminAuditRowSchema>;

export const ContentTableParamsSchema = z.object({
  table: z.string().min(2).max(64),
});
export type ContentTableParams = z.infer<typeof ContentTableParamsSchema>;
