import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const backup = process.argv[2];
const target = process.argv[3];
if (!backup || !target) {
  console.error('用法：npm -w @wendao/api run db:restore -- <backup.tar.gz> <新数据目录>');
  process.exit(1);
}
const destination = resolve(target);
if (existsSync(destination)) {
  console.error('恢复目标必须是不存在的新目录，避免覆盖正在使用的数据。');
  process.exit(1);
}
try {
  const bytes = new Uint8Array(readFileSync(backup));
  const pg = await PGlite.create(destination, { loadDataDir: new Blob([bytes]) });
  const result = await pg.query<{ count: string }>('select count(*) as count from users');
  console.log(`恢复完成：${destination} · users=${result.rows[0]?.count ?? 0}`);
  await pg.close();
} catch (error) {
  console.error('恢复失败：', error instanceof Error ? error.message : error);
  process.exit(1);
}
