import { z } from 'zod';

/** 创角来源真源：用于榜单分轨、重放审计与双端展示。 */
export const CreationOriginSchema = z.enum([
  'random',
  'codec',
  'admin',
  'legacy',
  'codec-unverified',
]);
export type CreationOrigin = z.infer<typeof CreationOriginSchema>;

export const GrantSpecSchema = z.object({
  root: z.string().min(1).max(32).nullable().optional(),
  body: z.string().min(1).max(32).nullable().optional(),
  gongfa: z.string().min(1).max(32).nullable().optional(),
});
export type GrantSpec = z.infer<typeof GrantSpecSchema>;

export const GrantPayloadSchema = z.object({
  v: z.literal(1),
  nonce: z.string().min(4).max(64),
  origin: z.enum(['codec', 'admin']).default('codec'),
  grants: GrantSpecSchema,
  exp: z.number().int().nonnegative(),
});
export type GrantPayload = z.infer<typeof GrantPayloadSchema>;

export const RedeemVerifyBodySchema = z.object({
  code: z.string().min(4).max(1024),
});
export type RedeemVerifyBody = z.infer<typeof RedeemVerifyBodySchema>;

export const RedeemVerifyResponseSchema = z.object({
  nonce: z.string(),
  origin: z.enum(['codec', 'admin']),
  grants: GrantSpecSchema,
  exp: z.number().int().nonnegative(),
  tokenHash: z.string(),
  grantToken: z.string(),
  verified: z.literal(true),
});
export type RedeemVerifyResponse = z.infer<typeof RedeemVerifyResponseSchema>;

export const IssueGrantBodySchema = z.object({
  root: z.string().min(1).max(32).nullable().optional(),
  body: z.string().min(1).max(32).nullable().optional(),
  gongfa: z.string().min(1).max(32).nullable().optional(),
  origin: z.enum(['codec', 'admin']).default('codec'),
  ttlHours: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .default(72),
});
export type IssueGrantBody = z.infer<typeof IssueGrantBodySchema>;
