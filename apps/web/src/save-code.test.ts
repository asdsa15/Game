import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decodeSaveCode,
  encodeSaveCode,
  MAX_SAVE_CODE_BYTES,
  type SaveCodeEnvelope,
} from './save-code';

const KEY = 'test-save-signing-key';
const envelope: SaveCodeEnvelope = {
  format: 'wendao-save',
  version: 2,
  contentVersion: '6.2.0',
  savedAt: 1_761_000_000_000,
  seed: 'seed-问道-001',
  state: { dao: '青云子', age: 18, inventory: ['灵石', '丹炉'] },
  meta: { dao: '青云子', realm: 3 },
};

function signedRaw(json: string, key = KEY): string {
  const payload = Buffer.from(json, 'utf8').toString('base64');
  const signature = createHmac('sha256', key).update(payload, 'ascii').digest('hex');
  return `WDS2.${payload}.${signature}`;
}

describe('save code', () => {
  it('默认上限为 12 MiB，自定义密钥可完整往返', async () => {
    expect(MAX_SAVE_CODE_BYTES).toBe(12 * 1024 * 1024);
    const code = await encodeSaveCode(envelope, KEY);
    expect(code).toMatch(/^WDS2\.[A-Za-z0-9+/]+={0,2}\.[0-9a-f]{64}$/);
    await expect(decodeSaveCode(code, KEY)).resolves.toEqual(envelope);
    await expect(encodeSaveCode(envelope, KEY)).resolves.toBe(code);
  });

  it('旧 v2 无 meta 信封可往返且不补字段', async () => {
    const { meta: _meta, ...legacyV2 } = envelope;
    const code = await encodeSaveCode(legacyV2, KEY);
    const decoded = await decodeSaveCode(code, KEY);
    expect(decoded).toEqual(legacyV2);
    expect(decoded).not.toHaveProperty('meta');
  });

  it('中文、emoji 与组合字符按 UTF-8 完整往返', async () => {
    const unicode: SaveCodeEnvelope = {
      ...envelope,
      state: { text: '问道长生🧘✨e\u0301', nested: { quote: '"\\\n', emoji: '👨‍👩‍👧‍👦' } },
    };
    await expect(decodeSaveCode(await encodeSaveCode(unicode, KEY), KEY)).resolves.toEqual(unicode);
  });

  it('大输入使用分块 base64，不展开巨大参数数组', async () => {
    const large = { ...envelope, state: { text: 'x'.repeat(512 * 1024) } };
    await expect(decodeSaveCode(await encodeSaveCode(large, KEY), KEY)).resolves.toEqual(large);
  });

  it('拒绝 payload 或签名被篡改的存档码', async () => {
    const code = await encodeSaveCode(envelope, KEY);
    const payloadIndex = 5;
    const changedPayload = `${code.slice(0, payloadIndex)}${code[payloadIndex] === 'A' ? 'B' : 'A'}${code.slice(payloadIndex + 1)}`;
    const changedSignature = `${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`;
    await expect(decodeSaveCode(changedPayload, KEY)).rejects.toThrow('签名无效');
    await expect(decodeSaveCode(changedSignature, KEY)).rejects.toThrow('签名无效');
  });

  it('拒绝错误密钥', async () => {
    const code = await encodeSaveCode(envelope, KEY);
    await expect(decodeSaveCode(code, 'wrong-key')).rejects.toThrow('签名无效或密钥错误');
  });

  it.each([
    ['错误前缀', (code: string) => `WDS1${code.slice(4)}`],
    ['缺少分段', () => 'WDS2.payload'],
    ['多余分段', (code: string) => `${code}.extra`],
    ['空 payload', (code: string) => code.replace(/^WDS2\.[^.]+/, 'WDS2.')],
    ['无效 base64', (code: string) => code.replace(/^WDS2\.[^.]+/, 'WDS2.@@@')],
    ['非规范 base64', (code: string) => code.replace(/^WDS2\.[^.]+/, 'WDS2.Zg')],
    ['签名长度错误', (code: string) => `${code.slice(0, code.lastIndexOf('.') + 1)}abc`],
    ['签名非十六进制', (code: string) => `${code.slice(0, -1)}g`],
  ])('拒绝%s', async (_name, mutate) => {
    const code = await encodeSaveCode(envelope, KEY);
    await expect(decodeSaveCode(mutate(code), KEY)).rejects.toThrow();
  });

  it('拒绝 version 不是 2 的信封', async () => {
    const code = signedRaw(JSON.stringify({ ...envelope, version: 1 }));
    await expect(decodeSaveCode(code, KEY)).rejects.toThrow('version 必须为 2');
  });

  it.each(['format', 'contentVersion', 'savedAt', 'seed', 'state'])(
    '拒绝缺少 %s 的信封',
    async (field) => {
      const value = { ...envelope } as Record<string, unknown>;
      delete value[field];
      await expect(decodeSaveCode(signedRaw(JSON.stringify(value)), KEY)).rejects.toThrow();
    },
  );

  it('拒绝错误 format 与无效 meta', async () => {
    const wrongFormat = signedRaw(JSON.stringify({ ...envelope, format: 'wxcs3-save' }));
    const wrongMeta = signedRaw(JSON.stringify({ ...envelope, meta: [] }));
    await expect(decodeSaveCode(wrongFormat, KEY)).rejects.toThrow('format 无效');
    await expect(decodeSaveCode(wrongMeta, KEY)).rejects.toThrow('meta 必须是对象');
  });

  it('拒绝签名有效但 JSON 或 UTF-8 损坏的内容', async () => {
    await expect(decodeSaveCode(signedRaw('{not json'), KEY)).rejects.toThrow('无效 JSON');
    const payload = Buffer.from([0xff, 0xfe]).toString('base64');
    const signature = createHmac('sha256', KEY).update(payload, 'ascii').digest('hex');
    await expect(decodeSaveCode(`WDS2.${payload}.${signature}`, KEY)).rejects.toThrow('无效 UTF-8');
  });

  it('在解析格式前按 TextEncoder 字节数检查完整文本', async () => {
    await expect(decodeSaveCode('🚀', KEY, 3)).rejects.toThrow('字节上限');
    await expect(decodeSaveCode('abc', KEY, 3)).rejects.toThrow('格式无效');
  });

  it('可注入上限精确覆盖完整存档码的 12 MiB 边界语义', async () => {
    const code = await encodeSaveCode(envelope, KEY);
    const size = new TextEncoder().encode(code).byteLength;
    await expect(encodeSaveCode(envelope, KEY, size)).resolves.toBe(code);
    await expect(decodeSaveCode(code, KEY, size)).resolves.toEqual(envelope);
    await expect(encodeSaveCode(envelope, KEY, size - 1)).rejects.toThrow('字节上限');
    await expect(decodeSaveCode(code, KEY, size - 1)).rejects.toThrow('字节上限');
  });

  it('编码也拒绝超过注入上限的完整文本', async () => {
    await expect(encodeSaveCode(envelope, KEY, 32)).rejects.toThrow('字节上限');
  });
});
