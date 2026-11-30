export class PayloadValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PayloadValidationError';
  }
}

/** 发布载荷必须是 JSON 对象；数组和 null 均不属于可发布的内容包。 */
export function parsePayloadObject(source: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (e) {
    const reason = e instanceof Error ? e.message : '未知解析错误';
    throw new PayloadValidationError(`payload 不是合法 JSON：${reason}`);
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new PayloadValidationError('payload 必须是 JSON 对象，不能是数组、null 或其他标量');
  }
  return value as Record<string, unknown>;
}

/** 编辑区尚未应用到草稿；非法 JSON 也必须阻止发布。 */
export function hasUnappliedJson(source: string, applied: unknown): boolean {
  try {
    return JSON.stringify(JSON.parse(source)) !== JSON.stringify(applied);
  } catch {
    return true;
  }
}

export function formatAuditDetail(detail: unknown): string {
  if (detail === null || detail === undefined || detail === '') return '—';
  if (typeof detail === 'string') return detail;
  try {
    return JSON.stringify(detail, null, 2) ?? String(detail);
  } catch {
    return String(detail);
  }
}
