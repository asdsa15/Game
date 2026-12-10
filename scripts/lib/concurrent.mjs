/**
 * 极简并发池（Arch-1 验证回路提速）。
 *
 * 为什么不用 p-limit / 第三方包：这里只需要「按上限并发跑一批子进程 + 收集输出」，
 * 十几行就够；引入依赖会让 `npm ci` 与锁文件多一层不必要的变动面。
 *
 * 输出策略：**先缓冲再整段打印**。并发子进程直接继承 stdio 会让 tsc 的报错与另一个包的
 * 进度行交错，反而更难读；缓冲后每个任务一段，末尾再给汇总。
 */
import { spawn } from 'node:child_process';

/**
 * 跑一个子进程并把 stdout/stderr 收进内存。
 * @param {string} command
 * @param {string[]} args
 * @param {{cwd?: string, env?: NodeJS.ProcessEnv}} [options]
 * @returns {Promise<{ok: boolean, code: number | null, output: string, ms: number}>}
 */
export function runCaptured(command, args, options = {}) {
  return new Promise((resolvePromise) => {
    const started = Date.now();
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout?.on('data', (chunk) => (output += chunk));
    child.stderr?.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => {
      resolvePromise({
        ok: false,
        code: null,
        output: `${output}${error.message}\n`,
        ms: Date.now() - started,
      });
    });
    child.on('close', (code) => {
      resolvePromise({ ok: code === 0, code, output, ms: Date.now() - started });
    });
  });
}

/**
 * 按并发上限跑一批任务，返回与输入同序的结果。
 *
 * @template T
 * @param {Array<() => Promise<T>>} tasks
 * @param {{limit?: number}} [options]
 * @returns {Promise<T[]>}
 */
export async function runPool(tasks, options = {}) {
  const limit = Math.max(1, Math.min(options.limit ?? tasks.length, tasks.length));
  const results = new Array(tasks.length);
  let cursor = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const index = cursor++;
      results[index] = await tasks[index]();
    }
  }

  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}
