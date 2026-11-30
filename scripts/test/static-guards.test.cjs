'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { analyzeAchievements, collectWrittenTallyKeys } = require('../../tools/check_ach.js');

test('相等比较不再被当作 tally 写入', () => {
  const source = 'if (t.never === 0) return; if (t.also == 0) return;';
  const written = collectWrittenTallyKeys(source);
  assert.equal(written.has('never'), false);
  assert.equal(written.has('also'), false);
  const result = analyzeAchievements(
    [{ id: 'dead', name: '死条件', test: (s) => (s.tally || {}).never > 0 }],
    source,
    {},
  );
  assert.match(result.problems[0].why, /never/);
});

test('现有赋值、自增、bump 与映射写入仍被识别', () => {
  const written = collectWrittenTallyKeys(`
    t.a = 1; t.b += 1; t.c -= 1; t.d *= 2; t.e /= 2; t.f %= 2;
    t.g++; t.h--; t.i ||= 1; t.j ??= 2; tally.k = 3; tly().l = 4;
    bump('m'); bumpIn('encIds', id); markIn('places', id);
  `);
  for (const key of 'abcdefghijklm'.split('')) assert.equal(written.has(key), true, key);
  assert.equal(written.has('encIds'), true);
  assert.equal(written.has('places'), true);
});

test('显式判定从未发生的 === 0 条件仍被豁免', () => {
  const result = analyzeAchievements(
    [{ id: 'never', name: '从未发生', test: (s) => (s.tally || {}).absent === 0 }],
    '',
    {},
  );
  assert.deepEqual(result.problems, []);
});
