import { CONTENT_DIGEST, CONTENT_TABLE_NAMES, CONTENT_VERSION } from '@wendao/content';
import { ContentVersionResponseSchema } from '../../../../packages/contracts/src/content.ts';
import { type Register } from './_shared.ts';

export const registerContentRoutes: Register = (app) => {
  app.get('/content/version', async () => {
    // 启动时解析一次内容包元数据，避免把不符合共享契约的数据发给前端。
    const version = ContentVersionResponseSchema.parse({
      version: CONTENT_VERSION,
      tables: CONTENT_TABLE_NAMES.length,
      digest: CONTENT_DIGEST,
    });
    return version;
  });
};
