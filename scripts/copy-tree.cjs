// Node 24.x 若干补丁版本在 win32 上对「非 ASCII 源路径 + cpSync(recursive)」存在
// libuv 层崩溃（0xC0000409，无 JS 异常）与静默错拷；本仓库工作区路径含中文，
// 发布链不能赌 Node 小版本，故所有目录树复制统一走这里的手写递归实现。
'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * 语义对齐 fs.cpSync(src, dest, { recursive: true, force })：
 * 逐目录/文件递归复制；符号链接一律拒绝（产物树不应包含符号链接）。
 */
function copyTreeSync(src, dest, options = {}) {
  const force = options.force !== false;
  const stat = fs.lstatSync(src);
  if (stat.isSymbolicLink()) {
    throw new Error(`copyTreeSync 拒绝复制符号链接：${src}`);
  }
  if (stat.isFile()) {
    if (!force && fs.existsSync(dest)) return;
    fs.copyFileSync(src, dest);
    return;
  }
  if (!stat.isDirectory()) {
    throw new Error(`copyTreeSync 不支持的文件类型：${src}`);
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    copyTreeSync(path.join(src, entry.name), path.join(dest, entry.name), options);
  }
}

module.exports = { copyTreeSync };
