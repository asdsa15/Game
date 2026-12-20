#!/usr/bin/env node
/**
 * 停服后设置账号角色（PGlite 单写，必须先 systemctl stop wendao）。
 * 用法：cd /srv/wendao && sudo -u wendao node deploy/set-role.mjs you@example.com admin
 */
import { PGlite } from '@electric-sql/pglite';

const [email, role = 'admin'] = process.argv.slice(2);
const allowed = new Set(['player', 'editor', 'admin']);
if (!email || !allowed.has(role)) {
  console.error('用法：node deploy/set-role.mjs <email> <player|editor|admin>');
  process.exit(1);
}
const dir = process.env.PGLITE_DIR ?? '/srv/wendao/data/pg';
const db = await PGlite.create(dir);
try {
  const res = await db.query('update users set role = $1 where lower(email) = lower($2)', [
    role,
    email,
  ]);
  if (!res.affectedRows) {
    console.error(`没有找到账号：${email}`);
    process.exitCode = 1;
  } else {
    console.log(`已把 ${email} 设为 ${role}`);
  }
} finally {
  await db.close();
}
