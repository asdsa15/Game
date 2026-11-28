import { describe, expect, it } from 'vitest';
import { formatAuditDetail, parsePayloadObject, PayloadValidationError } from './admin-model';

describe('admin content release model', () => {
  it('接受嵌套 JSON 对象并保留载荷', () => {
    expect(parsePayloadObject('{"tables":{"items":[{"id":"pill"}]},"note":"内容包"}')).toEqual({
      tables: { items: [{ id: 'pill' }] },
      note: '内容包',
    });
  });

  it('接受空对象', () => {
    expect(parsePayloadObject('{}')).toEqual({});
  });

  it.each(['', '{', '{"tables":}'])('拒绝非法 JSON：%s', (source) => {
    expect(() => parsePayloadObject(source)).toThrow(PayloadValidationError);
    expect(() => parsePayloadObject(source)).toThrow('payload 不是合法 JSON');
  });

  it.each(['[]', 'null', '"text"', '1', 'true'])('拒绝非对象 JSON：%s', (source) => {
    expect(() => parsePayloadObject(source)).toThrow('payload 必须是 JSON 对象');
  });

  it('审计详情可读且能安全包裹长内容', () => {
    expect(formatAuditDetail({ version: '1.0.0' })).toBe('{\n  "version": "1.0.0"\n}');
    expect(formatAuditDetail('发布成功')).toBe('发布成功');
    expect(formatAuditDetail(null)).toBe('—');
    expect(formatAuditDetail(1n)).toBe('1');
  });
});
