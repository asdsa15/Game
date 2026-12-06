#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""批 9 纸与骨接入：压缩纸纹/笔触，保留炼炉 alpha 帧，整理内联 SVG。

原图只读；产物写入 art/batch9/。重复执行幂等，--check 不写文件。
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

from source_art import logical_source, relative_source, resolve_source, sources_available

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "art" / "batch9"
MANIFEST = OUTPUT / "manifest.json"
PAPER = {
    "pat_paper_raw_512.png": "paper/pat_paper_raw.webp",
    "pat_paper_ink_512.png": "paper/pat_paper_ink.webp",
}
BRUSHES = {
    "brush_ink_alpha.png": "brush/ink.webp",
    "brush_gold_alpha.png": "brush/gold.webp",
    "brush_cinnabar_alpha.png": "brush/cinnabar.webp",
    "brush_jade_alpha.png": "brush/jade.webp",
}
LINE = {"pat_divider_line_256.png": "line/divider.webp"}
FURNACE = {
    **{f"furn_closed_{index}.webp": f"furnace/furn_closed_{index}.webp" for index in range(6)},
    **{f"furn_open_{index}.webp": f"furnace/furn_open_{index}.webp" for index in range(6)},
}
SVG_NAMES = (
    "corner_bamboo.svg",
    "corner_cloud.svg",
    "corner_hui.svg",
    "corner_water.svg",
    "divider_cloud.svg",
    "divider_dots.svg",
    "season_autumn.svg",
    "season_spring.svg",
    "season_summer.svg",
    "season_winter.svg",
    "weather_rain.svg",
    "weather_snow.svg",
    "weather_sun.svg",
    "weather_wind.svg",
)
COLOR_STYLE = re.compile(rb"\sstyle=\"color:#[0-9a-fA-F]{6}\"")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def webp_bytes(source: Path, size: tuple[int, int], quality: int, alpha: bool) -> bytes:
    with Image.open(source) as opened:
        image = opened.convert("RGBA" if alpha else "RGB")
        if image.size != size:
            raise ValueError(f"批 9 图片尺寸不符：{source} 应为 {size}，实际 {image.size}")
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", quality=quality, method=6)
        return buffer.getvalue()


def svg_bytes(source: Path) -> bytes:
    data = COLOR_STYLE.sub(b"", source.read_bytes())
    root = ET.fromstring(data)
    if root.tag.split("}")[-1] != "svg":
        raise ValueError(f"批 9 文件不是 SVG：{source}")
    return data


def render(source_name: str, relative: str) -> bytes:
    source = resolve_source(f"batch9_textures/{source_name}")
    if relative.startswith("paper/"):
        return webp_bytes(source, (512, 512), 85, False)
    if relative.startswith("brush/"):
        return webp_bytes(source, (512, 96), 90, True)
    if relative.startswith("line/"):
        return webp_bytes(source, (256, 24), 90, True)
    if relative.startswith("furnace/"):
        return source.read_bytes()
    return svg_bytes(source)


def image_size(relative: str) -> tuple[int, int]:
    if relative.startswith("paper/"):
        return (512, 512)
    if relative.startswith("brush/"):
        return (512, 96)
    if relative.startswith("line/"):
        return (256, 24)
    if relative.startswith("furnace/"):
        return (256, 256)
    return (24, 24)


def svg_size(source: Path) -> tuple[int, int]:
    root = ET.fromstring(source.read_bytes())
    view_box = [float(value) for value in root.attrib["viewBox"].split()]
    return (round(view_box[2]), round(view_box[3]))


def build_manifest() -> dict:
    rows: list[dict] = []
    groups = (PAPER, BRUSHES, LINE, FURNACE, {name: f"svg/{name}" for name in SVG_NAMES})
    for group in groups:
        for source_name, relative in group.items():
            source = resolve_source(f"batch9_textures/{source_name}")
            data = render(source_name, relative)
            width, height = svg_size(source) if relative.endswith(".svg") else image_size(relative)
            rows.append(
                {
                    "key": source_name.rsplit(".", 1)[0],
                    "source": logical_source(relative_source(source)),
                    "sourceSha256": sha256(source),
                    "file": f"art/batch9/{relative}",
                    "format": "SVG" if relative.endswith(".svg") else "WEBP",
                    "width": width,
                    "height": height,
                    "outputSha256": hashlib.sha256(data).hexdigest(),
                }
            )
    return {
        "format": "wendao-batch9-art",
        "version": 1,
        "pipelineVersion": 1,
        "count": len(rows),
        "assets": rows,
    }


def validate_outputs(manifest: dict) -> None:
    for row in manifest["assets"]:
        target = ROOT / row["file"]
        if not target.is_file():
            raise SystemExit(f"缺少批 9 产物：{target}")
        if sha256(target) != row["outputSha256"]:
            raise SystemExit(f"批 9 产物哈希不符：{target}")
        if row["format"] == "SVG":
            root = ET.parse(target).getroot()
            if root.tag.split("}")[-1] != "svg":
                raise SystemExit(f"批 9 SVG 格式不符：{target}")
            continue
        with Image.open(target) as image:
            if image.format != "WEBP" or image.size != (row["width"], row["height"]):
                raise SystemExit(f"批 9 图片规格不符：{target}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只校验新鲜度，不写文件")
    args = parser.parse_args()
    if args.check:
        if not MANIFEST.is_file():
            raise SystemExit("缺少批 9 清单，请先运行 prepare_batch9_art.py")
        committed = json.loads(MANIFEST.read_text(encoding="utf-8"))
        # 原图仓只在开发机存在；CI / 干净克隆降级为对账已提交产物。
        if sources_available():
            if committed != build_manifest():
                raise SystemExit("批 9 源或产物已变化，请重新生成")
        else:
            print("原图仓不可用（CI/干净克隆）：跳过源重建比对，仅对账已提交产物")
        validate_outputs(committed)
        print(f"批 9 资源新鲜度通过：{committed['count']} 项")
        return

    manifest = build_manifest()
    for row in manifest["assets"]:
        target = ROOT / row["file"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(render(Path(row["source"]).name, row["file"].removeprefix("art/batch9/")))
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    validate_outputs(manifest)
    total = sum((ROOT / row["file"]).stat().st_size for row in manifest["assets"])
    print(f"已生成 {manifest['count']} 项批 9 资源，合计 {total / 1024:.1f} KiB")


if __name__ == "__main__":
    main()
