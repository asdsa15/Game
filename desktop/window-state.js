'use strict';

// 纯函数：不依赖 Electron，便于对多显示器、越界和损坏状态做回归测试。
const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 860;
const MIN_WIDTH = 900;
const MIN_HEIGHT = 600;

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function dimension(value, fallback, minimum) {
  return finite(value) && value > 0 ? Math.max(minimum, Math.floor(value)) : fallback;
}

function usableDisplay(display) {
  const area = display && display.workArea;
  return area && finite(area.x) && finite(area.y) && finite(area.width) && finite(area.height) &&
    area.width > 0 && area.height > 0 ? display : null;
}

function nearestDisplay(x, y, width, height, displays, primary) {
  // 先看保存的左上角是否仍位于某个工作区，避免窗口大部分跨屏时被错误搬动。
  const anchored = displays.find((display) => {
    const area = display.workArea;
    return x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height;
  });
  if (anchored) return anchored;

  let best = null;
  let largestArea = 0;
  for (const display of displays) {
    const area = display.workArea;
    const overlapWidth = Math.max(0, Math.min(x + width, area.x + area.width) - Math.max(x, area.x));
    const overlapHeight = Math.max(0, Math.min(y + height, area.y + area.height) - Math.max(y, area.y));
    const overlap = overlapWidth * overlapHeight;
    if (overlap > largestArea) {
      largestArea = overlap;
      best = display;
    }
  }
  return best || usableDisplay(primary) || displays[0] || null;
}

function restoreWindowBounds(state, displays, primaryDisplay) {
  const saved = state && typeof state === 'object' ? state : {};
  const displaysInUse = (Array.isArray(displays) ? displays : []).map(usableDisplay).filter(Boolean);
  let width = dimension(saved.width, DEFAULT_WIDTH, MIN_WIDTH);
  let height = dimension(saved.height, DEFAULT_HEIGHT, MIN_HEIGHT);
  const hasPosition = finite(saved.x) && finite(saved.y);
  const display = hasPosition
    ? nearestDisplay(saved.x, saved.y, width, height, displaysInUse, primaryDisplay)
    : usableDisplay(primaryDisplay) || displaysInUse[0] || null;

  // 没保存坐标时交给 Electron 居中，但尺寸仍不能超过目标工作区。
  if (display) {
    const area = display.workArea;
    width = Math.max(1, Math.min(width, Math.floor(area.width)));
    height = Math.max(1, Math.min(height, Math.floor(area.height)));
  }
  if (!hasPosition || !display) return { width, height, x: undefined, y: undefined };

  const area = display.workArea;
  const maxX = area.x + area.width - width;
  const maxY = area.y + area.height - height;
  return {
    width,
    height,
    x: Math.round(Math.max(area.x, Math.min(saved.x, maxX))),
    y: Math.round(Math.max(area.y, Math.min(saved.y, maxY))),
  };
}

module.exports = {
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  MIN_HEIGHT,
  MIN_WIDTH,
  restoreWindowBounds,
};
