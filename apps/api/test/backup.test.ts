import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { auth, makeTestCtx, registerUser } from './helpers.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

describe('PGlite 备份恢复演练', () => {
  it('在线导出 gzip 快照并恢复到新目录', async () => {
    const ctx = await makeTestCtx();
    const temp = mkdtempSync(join(tmpdir(), 'wendao-backup-'));
    try {
      const admin = await registerUser(ctx, 'backup-admin@example.com', '备份管理员');
      await ctx.db.query("update users set role = 'admin' where id = $1", [admin.userId]);
      const response = await ctx.app.inject({
        method: 'GET',
        url: '/admin/backup',
        headers: auth(admin.access),
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('application/gzip');
      const backup = join(temp, 'wendao.tar.gz');
      writeFileSync(backup, response.rawPayload);
      const restored = join(temp, 'restored');
      const output = execFileSync(
        process.execPath,
        [join(ROOT, 'apps/api/scripts/restore-pglite.ts'), backup, restored],
        { cwd: ROOT, encoding: 'utf8' },
      );
      expect(output).toContain('users=1');
    } finally {
      await ctx.close();
      rmSync(temp, { recursive: true, force: true });
    }
  }, 20_000);
});
