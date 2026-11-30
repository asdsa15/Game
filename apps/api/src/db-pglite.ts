import { readFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { makeDb, type Connectable, type Db } from './db.ts';
import { serviceUnavailable } from './lib/errors.ts';

const SCHEMA = readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8');

/**
 * PGlite = 真正的 PostgreSQL 编译成 WASM，跑在进程内，数据落本地目录。
 * 选它而不是 SQLite：SQL 是同一套（jsonb / 表达式索引 / for update / interval 全都真支持），
 * 将来要换真 Postgres，代码一行不用改——这才叫"本地开发、随时可搬家"。
 * 选它而不是 Docker + Postgres：本机没装 Docker，一条 npm run dev 就能跑起来比什么都重要。
 */
export interface PGliteQueueOptions {
  /** 等待中的操作数上限；正在执行的一笔不计入。 */
  maxQueue?: number;
  /** 单笔操作最长等待时间，超时后从队列移除。 */
  queueTimeoutMs?: number;
}

const DEFAULT_MAX_QUEUE = 100;
const DEFAULT_QUEUE_TIMEOUT_MS = 5000;

interface QueueWaiter<T> {
  task: () => Promise<T> | T;
  hold: boolean;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
  release: () => void;
  timer?: ReturnType<typeof setTimeout>;
  abortListener?: () => void;
  signal?: AbortSignal;
}

export function pgliteAdapter(pg: PGlite, options: PGliteQueueOptions = {}): Connectable {
  const maxQueue = options.maxQueue ?? DEFAULT_MAX_QUEUE;
  const queueTimeoutMs = options.queueTimeoutMs ?? DEFAULT_QUEUE_TIMEOUT_MS;
  if (!Number.isInteger(maxQueue) || maxQueue < 1 || maxQueue > 1000) {
    throw new RangeError('PGlite maxQueue 必须是 1~1000 的整数');
  }
  if (!Number.isInteger(queueTimeoutMs) || queueTimeoutMs < 1) {
    throw new RangeError('PGlite queueTimeoutMs 必须是正整数');
  }

  const query = async (sql: string, params: unknown[] = []) => {
    const r = await pg.query(sql, params);
    return { rows: r.rows as unknown[], rowCount: r.affectedRows ?? r.rows.length };
  };

  // PGlite 只有一条物理连接。事务取得连接后持续占用队列槽，release 前不启动下一笔；
  // 等待队列有界，超时/AbortSignal 会摘除等待项，避免请求把内存或连接无限排队。
  const waiting: QueueWaiter<unknown>[] = [];
  let active: QueueWaiter<unknown> | null = null;

  const pump = (): void => {
    if (active || waiting.length === 0) return;
    const waiter = waiting.shift()!;
    active = waiter;
    if (waiter.timer) clearTimeout(waiter.timer);
    if (waiter.signal && waiter.abortListener) {
      waiter.signal.removeEventListener('abort', waiter.abortListener);
    }

    let result: Promise<unknown> | unknown;
    try {
      result = waiter.task();
    } catch (error) {
      waiter.release();
      waiter.reject(error);
      pump();
      return;
    }
    Promise.resolve(result).then(
      (value) => {
        if (!waiter.hold) waiter.release();
        waiter.resolve(value);
        pump();
      },
      (error) => {
        waiter.release();
        waiter.reject(error);
        pump();
      },
    );
  };

  const schedule = <T>(
    task: () => Promise<T> | T,
    signal?: AbortSignal,
    hold = false,
  ): { promise: Promise<T>; release: () => void } => {
    let release = (): void => undefined;
    const promise = new Promise<T>((resolve, reject) => {
      if (signal?.aborted) {
        reject(serviceUnavailable('DB_QUEUE_CANCELLED', '数据库队列等待已取消'));
        return;
      }
      if (waiting.length >= maxQueue) {
        reject(serviceUnavailable('DB_QUEUE_FULL', '数据库等待队列已满，请稍后重试'));
        return;
      }

      const waiter: QueueWaiter<unknown> = {
        task,
        hold,
        resolve: (value) => resolve(value as T),
        reject,
        release: () => release(),
      };
      release = () => {
        if (active !== waiter) return;
        active = null;
        pump();
      };
      waiting.push(waiter);

      waiter.timer = setTimeout(() => {
        const index = waiting.indexOf(waiter);
        if (index < 0) return;
        waiting.splice(index, 1);
        if (waiter.signal && waiter.abortListener) {
          waiter.signal.removeEventListener('abort', waiter.abortListener);
        }
        reject(serviceUnavailable('DB_QUEUE_TIMEOUT', '数据库等待超时，请稍后重试'));
        pump();
      }, queueTimeoutMs);
      if (signal) {
        waiter.abortListener = () => {
          const index = waiting.indexOf(waiter);
          if (index < 0) return;
          waiting.splice(index, 1);
          if (waiter.timer) clearTimeout(waiter.timer);
          reject(serviceUnavailable('DB_QUEUE_CANCELLED', '数据库队列等待已取消'));
          pump();
        };
        signal.addEventListener('abort', waiter.abortListener, { once: true });
      }
      pump();
    });
    return { promise, release };
  };

  return {
    query: (sql, params, signal) => schedule(() => query(sql, params), signal).promise,
    connect: (signal) => {
      const lease = schedule(async () => ({ query, release: () => undefined }), signal, true);
      return lease.promise.then((client) => ({
        query: client.query,
        release: lease.release,
      }));
    },
  };
}

export interface OpenedDb {
  db: Db;
  driver: 'pglite' | 'postgres';
  location: string;
  close: () => Promise<void>;
  backup?: () => Promise<Uint8Array>;
}

/** 建表放在启动里：本地项目，不该让用户先跑一条 db:init 才能用 */
async function ensureSchema(pg: PGlite): Promise<void> {
  await pg.exec(SCHEMA);
}

export async function openPglite(dir: string, options: PGliteQueueOptions = {}): Promise<OpenedDb> {
  const memory = dir === 'memory' || dir === ':memory:';
  if (!memory) mkdirSync(dir, { recursive: true });
  const pg = memory ? new PGlite() : await PGlite.create(dir);
  await ensureSchema(pg);
  return {
    db: makeDb(pgliteAdapter(pg, options)),
    driver: 'pglite',
    location: memory ? ':memory:' : dir,
    close: async () => {
      await pg.close();
    },
    backup: async () => {
      const blob = await pg.dumpDataDir('gzip');
      return new Uint8Array(await blob.arrayBuffer());
    },
  };
}
