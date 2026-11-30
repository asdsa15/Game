/** Vite 在构建/测试时注入；生产环境可通过 WENDAO_SAVE_SIGN_KEY 覆盖本地默认值。 */
declare const __WENDAO_SAVE_SIGN_KEY__: string;

export const MAX_SAVE_CODE_BYTES = 12 * 1024 * 1024;
const PREFIX = 'WDS2';
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/;

// 与 contracts 的 SaveEnvelopeV2 结构一致，保持前端独立。
export interface SaveCodeEnvelope {
  format: 'wendao-save';
  version: 2;
  contentVersion: string;
  savedAt: number;
  seed: string;
  state: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

const encoder = new TextEncoder();

function byteLength(text: string): number {
  return encoder.encode(text).byteLength;
}

function assertSize(text: string, maxBytes: number): void {
  const size = byteLength(text);
  if (size > maxBytes) {
    throw new Error(`存档码超过 ${maxBytes} 字节上限（当前 ${size} 字节）`);
  }
}

function assertLimit(maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error('存档码字节上限必须是正整数');
  }
}

function signingKey(key: string): Promise<CryptoKey> {
  if (!key) throw new Error('存档签名密钥不能为空');
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

async function sign(payload: string, key: string): Promise<string> {
  const signature = await globalThis.crypto.subtle.sign(
    'HMAC',
    await signingKey(key),
    // payload 只含 ASCII，签名明确针对 base64 段。
    encoder.encode(payload),
  );
  const bytes = new Uint8Array(signature);
  const hex = new Array<string>(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    hex[i] = bytes[i].toString(16).padStart(2, '0');
  }
  return hex.join('');
}

function equalSignature(actual: string, expected: string): boolean {
  let difference = 0;
  for (let i = 0; i < expected.length; i += 1) {
    difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  // 分块避免大输入触发参数栈溢出。
  const chunks: string[] = [];
  // 每块必须是 3 的倍数，否则块内 padding 会破坏连续 base64。
  const chunkSize = 3 * 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, bytes.length);
    const chunk = new Uint8Array(end - offset);
    chunk.set(bytes.subarray(offset, end));
    let binary = '';
    for (let i = 0; i < chunk.length; i += 1) binary += String.fromCharCode(chunk[i]);
    chunks.push(btoa(binary));
  }
  return chunks.join('');
}

function isBase64Character(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 43 ||
    code === 47
  );
}

function hasBase64Shape(payload: string): boolean {
  if (payload.length === 0 || payload.length % 4 !== 0) return false;
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  const dataLength = payload.length - padding;
  for (let i = 0; i < dataLength; i += 1) {
    if (!isBase64Character(payload.charCodeAt(i))) return false;
  }
  for (let i = dataLength; i < payload.length; i += 1) {
    if (payload.charCodeAt(i) !== 61) return false;
  }
  return true;
}

function base64ToBytes(payload: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(payload);
  } catch {
    throw new Error('存档码包含无效 base64');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  // atob 接受的部分空白与非规范尾位必须拒绝。
  if (bytesToBase64(bytes) !== payload) throw new Error('存档码包含非规范 base64');
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertEnvelope(value: unknown): asserts value is SaveCodeEnvelope {
  if (!isRecord(value)) throw new Error('存档信封必须是对象');
  if (value.format !== 'wendao-save') throw new Error('存档信封 format 无效');
  if (value.version !== 2) throw new Error('存档信封 version 必须为 2');
  if (
    typeof value.contentVersion !== 'string' ||
    value.contentVersion.length === 0 ||
    value.contentVersion.length > 64
  ) {
    throw new Error('存档信封缺少有效的 contentVersion');
  }
  if (
    typeof value.savedAt !== 'number' ||
    !Number.isSafeInteger(value.savedAt) ||
    value.savedAt < 0
  ) {
    throw new Error('存档信封缺少有效的 savedAt');
  }
  if (typeof value.seed !== 'string' || value.seed.length === 0 || value.seed.length > 128) {
    throw new Error('存档信封缺少有效的 seed');
  }
  if (!isRecord(value.state)) throw new Error('存档信封缺少有效的 state');
  if (value.meta !== undefined && !isRecord(value.meta)) {
    throw new Error('存档信封 meta 必须是对象');
  }
}

// 编码为 WDS2.<base64>.<HMAC-SHA256 hex>；客户端密钥不提供防伪造保证。
export async function encodeSaveCode(
  envelope: SaveCodeEnvelope,
  key: string = __WENDAO_SAVE_SIGN_KEY__,
  maxBytes: number = MAX_SAVE_CODE_BYTES,
): Promise<string> {
  assertLimit(maxBytes);
  assertEnvelope(envelope);
  let json: string;
  try {
    json = JSON.stringify(envelope);
  } catch {
    throw new Error('存档信封无法序列化为 JSON');
  }
  const payload = bytesToBase64(encoder.encode(json));
  if (payload.length === 0) throw new Error('存档信封无法序列化为 JSON');
  const unsignedCode = `${PREFIX}.${payload}.`;
  // 完整文本（包括前缀、点和签名占位）也纳入编码体积检查。
  assertSize(unsignedCode.padEnd(unsignedCode.length + 64, '0'), maxBytes);
  return `${unsignedCode}${await sign(payload, key)}`;
}

// 先检查完整文本字节数，再解析格式、验签并解码 JSON。
export async function decodeSaveCode(
  code: string,
  key: string = __WENDAO_SAVE_SIGN_KEY__,
  maxBytes: number = MAX_SAVE_CODE_BYTES,
): Promise<SaveCodeEnvelope> {
  assertLimit(maxBytes);
  assertSize(code, maxBytes);
  const parts = code.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX || !parts[1] || !SIGNATURE_PATTERN.test(parts[2])) {
    throw new Error('存档码格式无效');
  }
  const [, payload, signature] = parts;
  if (!hasBase64Shape(payload)) throw new Error('存档码包含无效 base64');
  if (!equalSignature(signature, await sign(payload, key)))
    throw new Error('存档码签名无效或密钥错误');

  const bytes = base64ToBytes(payload);
  let json: string;
  try {
    json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('存档码包含无效 UTF-8');
  }
  let envelope: unknown;
  try {
    envelope = JSON.parse(json);
  } catch {
    throw new Error('存档码包含无效 JSON');
  }
  assertEnvelope(envelope);
  return envelope;
}
