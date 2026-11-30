'use strict';

const fs = require('node:fs/promises');

const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

async function readTextFileLimited(file, maxBytes = MAX_IMPORT_BYTES) {
  if (!Number.isInteger(maxBytes) || maxBytes < 0) {
    throw new Error('导入大小上限无效');
  }
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('导入路径不是普通文件');
    if (stat.size > maxBytes) throw new Error(`导入文件不能超过 ${maxBytes} 字节`);

    // 只读取上限 + 1 字节，文件在 stat 后增长也不会导致无界分配。
    const buffer = Buffer.allocUnsafe(maxBytes + 1);
    let bytesRead = 0;
    while (bytesRead < buffer.length) {
      const result = await handle.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead);
      if (result.bytesRead === 0) break;
      bytesRead += result.bytesRead;
    }
    if (bytesRead > maxBytes) throw new Error(`导入文件不能超过 ${maxBytes} 字节`);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close();
  }
}

module.exports = { MAX_IMPORT_BYTES, readTextFileLimited };
