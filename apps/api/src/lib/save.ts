import { z } from 'zod';
import { CONTENT_VERSION } from '@wendao/content';
import {
  LegacySaveEnvelopeSchema,
  SAVE_COMMANDS_MAX,
  SAVE_FORMAT_V2,
  SAVE_META_MAX_BYTES,
  SAVE_VERSION_V2,
  SaveEnvelopeV2Schema,
  SaveMetaSchema,
  jsonBytes,
  pickSaveMeta,
  type SaveMeta,
} from '@wendao/contracts';
import {
  STATE_VERSION,
  migrateState,
  parseGameState,
  toLegacyView,
  type GameState,
} from '@wendao/core';
import { badRequest, tooLarge } from './errors.ts';

/**
 * 存档信封。
 *
 * 设计要点：**常规 PUT 不随玩法字段增加校验耦合**。
 * PUT 只校验信封与安全边界；/import（包括 v2 信封）交给 core 迁移并完整校验 GameState。
 * 服务端不逐字段重复实现 core 规则，接口仍保持 format/version/seed/savedAt/体积上限契约。
 */
export const SAVE_V2 = SAVE_FORMAT_V2;
export { SAVE_COMMANDS_MAX, SAVE_META_MAX_BYTES, jsonBytes, SaveMetaSchema };
export type { SaveMeta };

/** 契约信封 + 服务端严格摘要；信封本身不因 meta 严格化而改变。 */
export const SaveV2Schema = SaveEnvelopeV2Schema.extend({
  meta: SaveMetaSchema.optional(),
});

export type SaveV2 = z.infer<typeof SaveV2Schema>;

/** 列表/读取边界再次清洗，防止历史脏 meta 或无 repo 调用方绕过写入校验。 */
export function sanitizeMeta(raw: unknown): SaveMeta {
  const parsed = SaveMetaSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

export function assertSaveSize(save: Pick<SaveV2, 'state' | 'meta'>, maxBytes: number): number {
  const bytes = jsonBytes({ state: save.state, meta: save.meta ?? {} });
  if (bytes > maxBytes) {
    throw tooLarge('SAVE_TOO_LARGE', `存档过大：${bytes} 字节，上限 ${maxBytes}`);
  }
  return bytes;
}

interface MigrateResult {
  save: SaveV2;
  /** 记录来源，写进日志便于排查"某个老档为什么异常" */
  from: string;
}

/** 兼容旧调用名；摘要逻辑唯一真源在 contracts。 */
export const pickMeta = pickSaveMeta;

function migrateValidatedState(
  state: unknown,
  input: { from: string; savedAt: number; seed: string; contentVersion: string },
): GameState {
  try {
    const migrated = parseGameState(
      migrateState(state, {
        contentVersion: input.contentVersion,
        savedAt: input.savedAt,
        from: input.from,
        seed: input.seed,
      }),
    );
    if (migrated.meta.stateVersion !== STATE_VERSION) {
      throw new Error('迁移后的状态版本不是当前版本');
    }
    return migrated;
  } catch {
    throw badRequest('SAVE_STATE_INVALID', '存档状态不合法，无法完成迁移');
  }
}

function migrateLegacySave(
  state: Record<string, unknown>,
  input: { from: string; savedAt: number; seed: string },
): SaveV2 {
  const migrated = migrateValidatedState(state, {
    from: input.from,
    savedAt: input.savedAt,
    seed: input.seed,
    contentVersion: CONTENT_VERSION,
  });
  return {
    format: SAVE_FORMAT_V2,
    version: SAVE_VERSION_V2,
    contentVersion: CONTENT_VERSION,
    savedAt: input.savedAt,
    seed: migrated.meta.seed,
    state: migrated as unknown as Record<string, unknown>,
    meta: pickMeta(toLegacyView(migrated)),
  };
}

/**
 * 把任何历史形态的存档规整成 SaveV2。支持三种输入：
 *   1) 已是 SaveV2
 *   2) 旧版 wxcs3-save 信封（version 为 '10.2' 这类字符串）
 *   3) 裸 state（早期手工导出过这种）
 * 不做静默兜底：认不出来就 400，并说明缺什么。旧版靠"字段已兜底"吞掉未知版本，
 * 结果是玩家以为存上了，其实读不回来。
 */
export function normalizeSave(raw: unknown): MigrateResult {
  const asV2 = SaveV2Schema.safeParse(raw);
  if (asV2.success) {
    const envelope = asV2.data;
    const state = migrateValidatedState(envelope.state, {
      from: 'v2',
      savedAt: envelope.savedAt,
      seed: envelope.seed,
      contentVersion: envelope.contentVersion,
    });
    if (
      state.meta.seed !== envelope.seed ||
      state.meta.contentVersion !== envelope.contentVersion
    ) {
      throw badRequest('SAVE_ENVELOPE_MISMATCH', '存档信封的种子或内容版本与状态不一致');
    }
    return {
      save: {
        ...envelope,
        state: state as unknown as Record<string, unknown>,
        meta: envelope.meta ?? pickSaveMeta(toLegacyView(state)),
      },
      from: 'v2',
    };
  }

  const asLegacy = LegacySaveEnvelopeSchema.safeParse(raw);
  if (asLegacy.success) {
    const l = asLegacy.data;
    const ver = String(l.version);
    const seedRaw = l.state.seed;
    const seed =
      typeof seedRaw === 'number' || typeof seedRaw === 'string'
        ? String(seedRaw)
        : `legacy:${ver}`; // 极老存档不存种子，用版本号派生，保证可读档但不承诺可复现
    const savedAt = l.savedAt ?? Date.now();
    return {
      save: migrateLegacySave(l.state, { from: `legacy/${ver}`, savedAt, seed }),
      from: `legacy/${ver}`,
    };
  }

  // 裸 state：必须至少像一局游戏（有 seed 或 xRealm），否则拒绝
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('seed' in obj || 'xRealm' in obj || 'pillar' in obj || 'started' in obj) {
      const savedAt = Date.now();
      return {
        save: migrateLegacySave(obj, {
          from: 'legacy/bare',
          savedAt,
          seed: String(obj.seed ?? 'legacy:bare'),
        }),
        from: 'legacy/bare',
      };
    }
  }

  throw badRequest(
    'SAVE_UNRECOGNIZED',
    '存档格式无法识别：需要 wendao-save v2 或旧版 wxcs3-save 信封',
  );
}

export function isMissingSeed(save: SaveV2): boolean {
  return save.seed.startsWith('legacy:');
}
