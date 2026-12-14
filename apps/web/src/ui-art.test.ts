import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  UI_BANNER_KEYS,
  UI_EMPTY_KEYS,
  UI_FX_EVENTS,
  UI_FX_SHEETS,
  UI_ICON_KEYS,
  UI_SAMPLE_KEYS,
  type UiFxEvent,
} from './ui-art';

/**
 * 美术键 ↔ 产物对账：`art/ui/manifest.json` 是管线产物清单，`ui-art.ts` 是前端消费声明。
 * 两边不一致的表现是"上线后缺图静默回退"，这里把它提前到单测。
 * manifest 缺失（例如只装了 web 包的场景）时跳过，不制造假红。
 */
const MANIFEST_URL = new URL('../../../art/ui/manifest.json', import.meta.url);
const hasManifest = existsSync(MANIFEST_URL);

interface ManifestAsset {
  key: string;
  file: string;
  width: number;
  height: number;
}
interface Manifest {
  version: number;
  count: number;
  assets: ManifestAsset[];
}

const manifest: Manifest | null = hasManifest
  ? (JSON.parse(readFileSync(MANIFEST_URL, 'utf8')) as Manifest)
  : null;

describe.skipIf(!hasManifest)('art/ui 产物与前端注册表', () => {
  it('清单自洽：count 与 assets 数量一致', () => {
    expect(manifest!.assets).toHaveLength(manifest!.count);
  });

  it('横幅 8 键：前端声明与产物一一对应', () => {
    const files = manifest!.assets.filter((asset) => asset.file.startsWith('banner/'));
    expect(files.map((asset) => asset.key).sort()).toEqual([...UI_BANNER_KEYS].sort());
    for (const asset of files) {
      expect(asset.width, asset.key).toBe(1320);
      expect(asset.height, asset.key).toBe(570);
    }
  });

  it('空态 8 键：前端声明与产物一一对应（P0 批次八 +2 场景式）', () => {
    const files = manifest!.assets.filter((asset) => asset.file.startsWith('empty/'));
    expect(files.map((asset) => asset.key).sort()).toEqual([...UI_EMPTY_KEYS].sort());
    for (const asset of files) {
      expect(asset.width, asset.key).toBe(512);
      expect(asset.height, asset.key).toBe(512);
    }
  });

  it('FX 8 套 × frameCount 帧：帧号连续且与 frameCount 一致', () => {
    const fx = manifest!.assets.filter((asset) => asset.file.startsWith('fx/'));
    expect(new Set(fx.map((asset) => asset.file.split('/')[1]))).toEqual(new Set(UI_FX_EVENTS));
    for (const event of UI_FX_EVENTS) {
      const sheet = UI_FX_SHEETS[event as UiFxEvent];
      const frames = fx
        .filter((asset) => asset.file.startsWith(`fx/${event}/`))
        .map((asset) => asset.key)
        .sort();
      const expected = Array.from(
        { length: sheet.frameCount },
        (_, index) => `${event}_${String(index + 1).padStart(2, '0')}`,
      );
      expect(frames, event).toEqual(expected);
      expect(sheet.peakFrame, event).toBeGreaterThanOrEqual(1);
      expect(sheet.peakFrame, event).toBeLessThanOrEqual(sheet.frameCount);
    }
  });

  it('帧尺寸统一 256×256', () => {
    for (const asset of manifest!.assets.filter((item) => item.file.startsWith('fx/'))) {
      expect(asset.width, asset.key).toBe(256);
      expect(asset.height, asset.key).toBe(256);
    }
  });

  it('S56 图标 4 键 + 样张 2 键：前端声明与产物一一对应，尺寸 768×768', () => {
    const files = manifest!.assets.filter((asset) => asset.file.startsWith('icon/'));
    expect(files.map((asset) => asset.key).sort()).toEqual(
      [...UI_ICON_KEYS, ...UI_SAMPLE_KEYS].sort(),
    );
    for (const asset of files) {
      expect(asset.width, asset.key).toBe(768);
      expect(asset.height, asset.key).toBe(768);
    }
  });
});
