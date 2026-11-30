import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (
  pw: string | Buffer,
  salt: Buffer,
  keylen: number,
  opts: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/**
 * 口令散列用标准库 scrypt，不引 argon2。
 * 理由：argon2 要原生编译，Windows/CI 上装不上就是整条链路卡死；
 * scrypt 是 RFC 7914，Node 内置，参数可调，够用且零依赖风险。
 * 存储格式带参数，日后换算法可以渐进升级（verify 时读到旧参数即知）。
 */
const N = 16384; // 2^14，约 16MB 内存
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024;
const MAX_N = 1 << 15;
const MAX_R = 16;
const MAX_P = 4;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

// 模块加载时即开始计算，账号不存在时也执行一次真实 scrypt，抹平可枚举的时间差。
const DUMMY_PASSWORD_HASH = hashPassword('wendao-dummy-password-not-a-user-account');

export async function verifyDummyPassword(pw: string): Promise<boolean> {
  return verifyPassword(pw, await DUMMY_PASSWORD_HASH);
}

const inRange = (v: number, lo: number, hi: number): boolean =>
  Number.isInteger(v) && v >= lo && v <= hi;

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  /* 参数必须先验范围再交给 scrypt。只接受当前已知安全范围，并显式限制最大内存；
     被改坏的库记录不能把 N/r/p 放大到拖垮登录进程。 */
  if (!inRange(n, 1024, MAX_N) || (n & (n - 1)) !== 0) return false;
  if (!inRange(r, 1, MAX_R) || !inRange(p, 1, MAX_P)) return false;
  if (128 * n * r > MAXMEM) return false;
  const salt = Buffer.from(parts[4] ?? '', 'base64');
  const expected = Buffer.from(parts[5] ?? '', 'base64');
  if (salt.length < 8 || !inRange(expected.length, 16, 128)) return false;
  try {
    const got = await scryptAsync(pw, salt, expected.length, { N: n, r, p, maxmem: MAXMEM });
    return got.length === expected.length && timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}
