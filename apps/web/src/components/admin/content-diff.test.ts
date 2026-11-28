import { describe, expect, it } from 'vitest';
import { diffContent } from './content-diff';

describe('内容字段级 diff', () => {
  it('识别新增、删除与修改，不受对象键顺序影响', () => {
    expect(diffContent({ a: 1, b: 2 }, { b: 2, a: 3, c: 4 })).toEqual([
      { path: 'a', before: 1, after: 3 },
      { path: 'c', before: undefined, after: 4 },
    ]);
    expect(diffContent({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual([]);
  });

  it('数组按索引比较并支持变更上限', () => {
    expect(diffContent(['a', 'b'], ['a', 'c'])).toEqual([{ path: '1', before: 'b', after: 'c' }]);
    expect(diffContent({ a: 1, b: 2 }, { a: 3, b: 4 }, 1)).toHaveLength(1);
  });
});
