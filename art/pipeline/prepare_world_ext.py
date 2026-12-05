# -*- coding: utf-8 -*-
"""批次 world_ext_20261205 衍生管线（遗迹场景 / 遗迹守卫 / 战兽 / 事件插画）

源图：world_ext_20261205/<key>.png（经 source_art 解析：D 盘外置仓优先，art/generated 兜底）
产物：art/scenes/<key>.webp（运行时正式资产，入库）
清单：art/scenes/manifest.world-ext.json（**入库**，与 world_20261204 批次不同）

规格表：art/pipeline/specs/world-ext.json（入库）。新增一张图 = 改规格表 + 放源图，不改本脚本。

行为（对齐 prepare_world_20261204.py / prepare_plan_b_art.py 的既有约定）：
1. 检测并裁掉底部平台导出条（行内灰度标准差 < 6 且与上侧相差明显）；
2. 按目标比例合成：源图更宽 → 扩图（四角中位色画布），更窄 → 居中裁切；
3. LANCZOS 精确缩放到目标像素，输出 WebP q82 method=6；
4. 写清单（逐项 sourceSha256 / outputSha256 / 尺寸 / 体积 / 裁条 / 合成方式）。

用法：
  node scripts/py.mjs art/pipeline/prepare_world_ext.py          # 衍生
  node scripts/py.mjs art/pipeline/prepare_world_ext.py --check  # 只校验，不写盘
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
from collections import Counter
from pathlib import Path

from PIL import Image
import numpy as np

from source_art import logical_source, relative_source, resolve_source, sources_available

ROOT = Path(__file__).resolve().parents[2]
SPEC_PATH = ROOT / "art" / "pipeline" / "specs" / "world-ext.json"


def load_spec() -> dict:
    with open(SPEC_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def _strip_export_bar(img):
    """裁掉底部平台导出条（若有）。返回 (新图, 裁掉的像素数)。"""
    arr = np.asarray(img.convert("L"), dtype=np.float32)
    h = arr.shape[0]
    cut = 0
    for k in range(1, min(h // 4, 120) + 1):
        band = arr[h - k:h - k + 1]
        above = arr[h - k - 1:h - k]
        if band.std() < 6.0 and abs(float(band.mean()) - float(above.mean())) < 12.0:
            cut = k
        else:
            break
    if cut and cut < h * 0.12:
        return img.crop((0, 0, img.width, img.height - cut)), cut
    return img, 0


def _paper_color(img):
    """取四角中位色作为扩图画布背景，避免硬白边。"""
    s = 16
    w, h = img.size
    patches = [
        img.crop((0, 0, s, s)),
        img.crop((w - s, 0, w, s)),
        img.crop((0, h - s, s, h)),
        img.crop((w - s, h - s, w, h)),
    ]
    px = Counter()
    for patch in patches:
        for rgb in patch.convert("RGB").resize((4, 4)).getdata():
            px[rgb] += 1
    return px.most_common(1)[0][0]


def _compose(img, tw, th):
    """按目标比例合成：源图更宽则扩图，更窄则居中裁切。"""
    src_ratio = img.width / img.height
    tgt_ratio = tw / th
    if src_ratio > tgt_ratio * 1.002:
        canvas = Image.new("RGB", (img.width, int(round(img.width / tgt_ratio))), _paper_color(img))
        canvas.paste(img, (0, (canvas.height - img.height) // 2))
        return canvas, "pad"
    need_h = int(round(img.width / tgt_ratio))
    if need_h <= img.height:
        top = max(0, (img.height - need_h) // 2)
        return img.crop((0, top, img.width, top + need_h)), "crop"
    canvas = Image.new("RGB", (tw * 2, int(round(tw * 2 / tgt_ratio))), _paper_color(img))
    canvas.paste(img, (0, 0))
    return canvas, "pad"


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _target(spec: dict, key: str) -> tuple[int, int, str, str]:
    entry = spec["assets"][key]
    shape = entry["shape"]
    size = spec["shapes"][shape]
    return int(size["width"]), int(size["height"]), shape, entry.get("category", "")


def _source_path(spec: dict, key: str) -> Path:
    return resolve_source(f"{spec['sourceDir']}/{key}.png")


def derive() -> int:
    spec = load_spec()
    out_dir = ROOT / spec["outputDir"]
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = ROOT / spec["manifest"]
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    quality = int(spec["quality"])
    image_format = str(spec["imageFormat"]).upper()

    entries: dict[str, dict] = {}
    missing: list[str] = []
    for key in spec["assets"]:
        try:
            src = _source_path(spec, key)
        except FileNotFoundError:
            print("  缺源图：%s" % key)
            missing.append(key)
            continue
        tw, th, shape, category = _target(spec, key)
        img = Image.open(src)
        img, bar = _strip_export_bar(img)
        comp, mode = _compose(img, tw, th)
        comp = comp.convert("RGB").resize((tw, th), Image.LANCZOS)
        out = out_dir / f"{key}.{spec['imageFormat']}"
        buf = io.BytesIO()
        comp.save(buf, image_format, quality=quality, method=6)
        with open(out, "wb") as fh:
            fh.write(buf.getvalue())
        entries[key] = {
            "category": category,
            "source": logical_source(relative_source(src)),
            "sourceSha256": _sha256(src),
            "file": out.name,
            "width": tw,
            "height": th,
            "shape": shape,
            "format": str(spec["imageFormat"]),
            "quality": quality,
            "outputSha256": _sha256(out),
            "bytes": out.stat().st_size,
            "barCropped": bar,
            "compose": mode,
        }
        print(
            "  %-30s %4dx%-4d 裁条%-3d %-4s %5d KB"
            % (key, tw, th, bar, mode, out.stat().st_size // 1024)
        )

    manifest = {
        "format": "wendao-world-ext-art",
        "version": 1,
        "pipelineVersion": 1,
        "batch": spec["batch"],
        "imageFormat": spec["imageFormat"],
        "quality": quality,
        "count": len(entries),
        "assets": entries,
    }
    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print("产出 %d 项 → %s" % (len(entries), spec["outputDir"]))
    print("清单 → %s" % spec["manifest"])
    if missing:
        print("缺源图 %d 项：%s" % (len(missing), ", ".join(missing)))
        return 0
    return len(entries)


def check() -> int:
    """只校验，不写盘。源图仓缺失（CI / 干净克隆）时降级为对账已提交产物。"""
    spec = load_spec()
    manifest_path = ROOT / spec["manifest"]
    if not manifest_path.is_file():
        print("  缺清单：%s" % spec["manifest"])
        return 1
    with open(manifest_path, encoding="utf-8") as fh:
        manifest = json.load(fh)
    out_dir = ROOT / spec["outputDir"]
    assets = manifest.get("assets", {})
    bad = 0

    # 1) 规格表与清单必须一一对应：漏衍生 / 多余产物都要红
    for key in spec["assets"]:
        if key not in assets:
            print("  清单缺项（规格表有、清单无）：%s" % key)
            bad += 1
    for key in assets:
        if key not in spec["assets"]:
            print("  清单多余（清单有、规格表无）：%s" % key)
            bad += 1

    # 2) 产物存在 + 哈希一致 + 尺寸与规格表一致
    for key, meta in assets.items():
        out = out_dir / meta["file"]
        if not out.is_file():
            print("  缺产物：%s" % key)
            bad += 1
            continue
        if _sha256(out) != meta["outputSha256"]:
            print("  hash 不一致：%s" % key)
            bad += 1
            continue
        if key in spec["assets"]:
            tw, th, _shape, _category = _target(spec, key)
            if meta["width"] != tw or meta["height"] != th:
                print("  尺寸与规格表不一致：%s（清单 %dx%d / 规格 %dx%d）" % (key, meta["width"], meta["height"], tw, th))
                bad += 1
                continue
        if meta.get("format") != spec["imageFormat"]:
            print("  格式与规格表不一致：%s（%s）" % (key, meta.get("format")))
            bad += 1
            continue
        print("  ok %-30s %s" % (key, meta["outputSha256"][:12]))

    # 3) 源图哈希：仅在源图仓可用时比对（CI 降级）
    if sources_available():
        for key, meta in assets.items():
            try:
                src = _source_path(spec, key)
            except FileNotFoundError:
                print("  缺源图：%s" % key)
                bad += 1
                continue
            if _sha256(src) != meta["sourceSha256"]:
                print("  源图已变更（需重新衍生）：%s" % key)
                bad += 1
    else:
        print("  源图仓不可用 → 降级为对账已提交产物")

    print("对账%s（%d 项）" % ("通过" if not bad else "失败", len(assets)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(check() if "--check" in sys.argv else (0 if derive() else 1))
