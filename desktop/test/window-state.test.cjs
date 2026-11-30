'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { restoreWindowBounds } = require('../window-state.js');

const primary = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const secondary = { workArea: { x: 1920, y: -200, width: 1280, height: 800 } };

test('未保存坐标时保留 Electron 默认居中行为', () => {
  assert.deepEqual(restoreWindowBounds({}, [primary], primary), {
    width: 1280,
    height: 860,
    x: undefined,
    y: undefined,
  });
});

test('屏幕内窗口位置保持不变', () => {
  assert.deepEqual(restoreWindowBounds({ x: 120, y: 80, width: 1000, height: 700 }, [primary], primary), {
    x: 120,
    y: 80,
    width: 1000,
    height: 700,
  });
});

test('右侧越界被 clamp，窗口完整留在工作区', () => {
  const bounds = restoreWindowBounds({ x: 5000, y: -9999, width: 1280, height: 860 }, [primary], primary);
  assert.equal(bounds.x, 640);
  assert.equal(bounds.y, 0);
});

test('支持负坐标副屏，不会错误吸回主屏', () => {
  const left = { workArea: { x: -1280, y: 0, width: 1280, height: 800 } };
  assert.deepEqual(restoreWindowBounds({ x: -1200, y: 50, width: 1100, height: 700 }, [primary, left], primary), {
    x: -1200,
    y: 50,
    width: 1100,
    height: 700,
  });
});

test('保存位置完全离开所有屏幕时回到主屏工作区', () => {
  const bounds = restoreWindowBounds({ x: -9000, y: 8000 }, [primary, secondary], primary);
  assert.equal(bounds.x, 0);
  assert.equal(bounds.y, 180);
});

test('优先选择与保存窗口重叠最大的显示器', () => {
  const bounds = restoreWindowBounds(
    { x: 1500, y: -500, width: 1100, height: 700 },
    [primary, secondary],
    primary,
  );
  assert.equal(bounds.x, 1920);
  assert.equal(bounds.y, -200);
});

test('过大尺寸被限制到工作区，过小或损坏尺寸使用安全默认值', () => {
  const small = { workArea: { x: 0, y: 0, width: 800, height: 600 } };
  assert.deepEqual(restoreWindowBounds({ width: 9000, height: 9000 }, [small], small), {
    x: undefined,
    y: undefined,
    width: 800,
    height: 600,
  });
  assert.deepEqual(restoreWindowBounds({ x: 0, y: 0, width: 9000, height: 9000 }, [small], small), {
    x: 0,
    y: 0,
    width: 800,
    height: 600,
  });
  assert.deepEqual(restoreWindowBounds({ width: -1, height: 'bad', x: NaN }, [primary], primary), {
    width: 1280,
    height: 860,
    x: undefined,
    y: undefined,
  });
});

test('没有可用显示器时不信任持久化坐标', () => {
  assert.deepEqual(restoreWindowBounds({ x: 10, y: 20 }, [], null), {
    width: 1280,
    height: 860,
    x: undefined,
    y: undefined,
  });
});
