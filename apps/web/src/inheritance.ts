/**
 * 二周目道痕的本机存储（Feat-5C · 方向七）。
 *
 * 只存结局、姓名与时间三个字段，不存旧档本身；新一世创角时读取一次，
 * 领取后立即清除，避免同一道痕被反复带入。损坏数据一律当作没有。
 */
export interface InheritanceMark {
  ending: string;
  name: string;
  at: number;
}

const KEY = 'wendao.inheritance.v1';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function loadInheritanceMark(): InheritanceMark | null {
  try {
    const raw = record(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    const ending = String(raw.ending ?? '').trim();
    if (!ending) return null;
    return {
      ending: ending.slice(0, 24),
      name:
        String(raw.name ?? '无名')
          .trim()
          .slice(0, 24) || '无名',
      at: Math.max(0, Number(raw.at ?? 0)),
    };
  } catch {
    return null;
  }
}

export function saveInheritanceMark(mark: InheritanceMark): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        ending: mark.ending.slice(0, 24),
        name: mark.name.slice(0, 24),
        at: mark.at,
      }),
    );
  } catch {
    // 本地存储不可用时静默降级：不影响本世结局展示。
  }
}

export function clearInheritanceMark(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 忽略：清理失败最多让同一道痕多留一局。
  }
}
