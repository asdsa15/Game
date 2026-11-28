export interface ContentDiff {
  path: string;
  before: unknown;
  after: unknown;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function diffContent(before: unknown, after: unknown, limit = 5000): ContentDiff[] {
  const out: ContentDiff[] = [];
  const visit = (a: unknown, b: unknown, path: string): void => {
    if (out.length >= limit || stable(a) === stable(b)) return;
    if (
      a &&
      b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      Array.isArray(a) === Array.isArray(b)
    ) {
      const left = a as Record<string, unknown>;
      const right = b as Record<string, unknown>;
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        visit(left[key], right[key], path ? `${path}.${key}` : key);
        if (out.length >= limit) return;
      }
      return;
    }
    out.push({ path: path || '$', before: a, after: b });
  };
  visit(before, after, '');
  return out;
}
