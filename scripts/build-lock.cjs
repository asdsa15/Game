'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error && error.code === 'EPERM';
  }
}

function removeStaleLock(file, owner, now) {
  if (owner && Number.isInteger(owner.pid) && processAlive(owner.pid)) return false;
  // 创建锁与写 owner 之间有一个极短窗口；损坏/空锁仅在有足够 mtime 证据后回收。
  if (!owner) {
    try {
      if (now() - fs.statSync(file).mtimeMs < 30_000) return false;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }
  try {
    fs.unlinkSync(file);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function acquireBuildLock(file, options = {}) {
  const lockPath = path.resolve(file);
  const timeoutMs = options.timeoutMs ?? 120_000;
  const retryMs = options.retryMs ?? 50;
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  for (;;) {
    const candidate = { pid: process.pid, token: randomUUID(), acquiredAt: now() };
    try {
      const fd = fs.openSync(lockPath, 'wx');
      try {
        fs.writeFileSync(fd, JSON.stringify(candidate));
      } finally {
        fs.closeSync(fd);
      }
      let released = false;
      return async () => {
        if (released) return;
        released = true;
        try {
          const current = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
          if (current.token === candidate.token) fs.unlinkSync(lockPath);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }

    let owner = null;
    try {
      owner = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') owner = null;
    }
    if (removeStaleLock(lockPath, owner, now)) continue;
    if (now() >= deadline) {
      throw new Error(`等待构建锁超时：${lockPath}；已有构建可能仍在运行`);
    }
    await delay(retryMs);
  }
}

module.exports = { acquireBuildLock, processAlive };
