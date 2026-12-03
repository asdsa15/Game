#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""批 10 品牌资源接入：生成 Logo、壳图标与墨晕三帧，并记录源/产物哈希。

原图只读；正式资源写入 art/brand、apps/web/public/icons、mobile/icons 和 desktop/assets。
重复执行幂等，--check 不写文件。
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

from source_art import logical_source, relative_source, resolve_source, sources_available

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "art" / "brand"
MANIFEST = BRAND / "manifest.json"
LOGO_SOURCE = "logo_dao_enso_v2.png"
SHELL_ICONS = {
    "icon-192.png": (192, 192),
    "icon-512.png": (512, 512),
    "icon-maskable-512.png": (512, 512),
    "apple-touch-icon.png": (180, 180),
}
INK_FRAMES = ("ink_bloom_30.svg", "ink_bloom_60.svg", "ink_bloom_90.svg")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def png_bytes(source: Path, size: tuple[int, int]) -> bytes:
    with Image.open(source) as opened:
        image = opened.convert("RGBA")
        if image.size != size:
            raise ValueError(f"壳图标尺寸不符：{source} 应为 {size}，实际 {image.size}")
        buffer = io.BytesIO()
        image.save(buffer, "PNG", optimize=True, compress_level=9)
        return buffer.getvalue()


def logo_bytes(source: Path) -> bytes:
    with Image.open(source) as opened:
        image = opened.convert("RGB")
        if image.width != image.height:
            raise ValueError(f"品牌 Logo 必须为正方形：{source}")
        image = image.resize((512, 512), Image.Resampling.LANCZOS)
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", quality=90, method=6)
        return buffer.getvalue()


def ico_bytes(source: Path) -> bytes:
    with Image.open(source) as opened:
        image = opened.convert("RGBA")
        if image.size != (256, 256):
            raise ValueError(f"桌面图标源尺寸不符：{source}")
        buffer = io.BytesIO()
        image.save(
            buffer,
            "ICO",
            sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
        )
        return buffer.getvalue()


def svg_bytes(source: Path) -> bytes:
    data = source.read_bytes()
    root = ET.fromstring(data)
    if root.tag.split("}")[-1] != "svg":
        raise ValueError(f"墨晕文件不是 SVG：{source}")
    return data


def outputs() -> list[dict]:
    rows: list[dict] = []

    def add(key: str, source: Path, target: Path, data: bytes, fmt: str, size: tuple[int, int]) -> None:
        rows.append(
            {
                "key": key,
                "source": logical_source(relative_source(source)),
                "sourceSha256": sha256(source),
                "file": target.relative_to(ROOT).as_posix(),
                "format": fmt,
                "width": size[0],
                "height": size[1],
                "outputSha256": hashlib.sha256(data).hexdigest(),
            }
        )

    source = resolve_source(f"batch10_brand/{LOGO_SOURCE}")
    add("brand_logo", source, BRAND / "logo.webp", logo_bytes(source), "WEBP", (512, 512)
    )

    for name, size in SHELL_ICONS.items():
        source = resolve_source(f"batch10_brand/{name}")
        data = png_bytes(source, size)
        for directory in (ROOT / "apps" / "web" / "public" / "icons", ROOT / "mobile" / "icons"):
            add(f"shell_{directory.parts[-2]}_{name}", source, directory / name, data, "PNG", size)

    source = resolve_source("batch10_brand/favicon-32.png")
    add(
        "shell_web_favicon-32.png",
        source,
        ROOT / "apps" / "web" / "public" / "icons" / "favicon-32.png",
        png_bytes(source, (32, 32)),
        "PNG",
        (32, 32),
    )

    source = resolve_source("batch10_brand/desktop-256.png")
    add(
        "shell_desktop_icon.ico",
        source,
        ROOT / "desktop" / "assets" / "icon.ico",
        ico_bytes(source),
        "ICO",
        (256, 256),
    )

    for name in INK_FRAMES:
        source = resolve_source(f"batch10_brand/{name}")
        add(f"brand_{name.removesuffix('.svg')}", source, BRAND / name, svg_bytes(source), "SVG", (256, 256))

    return rows


def build_manifest() -> dict:
    rows = outputs()
    return {
        "format": "wendao-brand-art",
        "version": 1,
        "pipelineVersion": 1,
        "count": len(rows),
        "assets": rows,
    }


def validate_outputs(manifest: dict) -> None:
    for row in manifest["assets"]:
        target = ROOT / row["file"]
        if not target.is_file():
            raise SystemExit(f"缺少品牌资源产物：{target}")
        if sha256(target) != row["outputSha256"]:
            raise SystemExit(f"品牌资源产物哈希不符：{target}")
        if row["format"] == "SVG":
            root = ET.parse(target).getroot()
            if root.tag.split("}")[-1] != "svg":
                raise SystemExit(f"品牌资源格式不符：{target}")
            continue
        with Image.open(target) as image:
            if image.format != row["format"] or image.size != (row["width"], row["height"]):
                raise SystemExit(f"品牌资源规格不符：{target}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只校验新鲜度，不写文件")
    args = parser.parse_args()
    if args.check:
        if not MANIFEST.is_file():
            raise SystemExit("缺少品牌资源清单，请先运行 prepare_brand_art.py")
        committed = json.loads(MANIFEST.read_text(encoding="utf-8"))
        # 原图仓只在开发机存在；CI / 干净克隆降级为对账已提交产物。
        if sources_available():
            if committed != build_manifest():
                raise SystemExit("品牌资源源或产物已变化，请重新生成")
        else:
            print("原图仓不可用（CI/干净克隆）：跳过源重建比对，仅对账已提交产物")
        validate_outputs(committed)
        print(f"品牌资源新鲜度通过：{committed['count']} 项")
        return

    manifest = build_manifest()
    for row in outputs():
        target = ROOT / row["file"]
        if row["key"] == "brand_logo":
            data = logo_bytes(resolve_source(row["source"].removeprefix("art/generated/")))
        elif row["key"] == "shell_desktop_icon.ico":
            data = ico_bytes(resolve_source(row["source"].removeprefix("art/generated/")))
        elif row["key"].startswith("shell_"):
            data = png_bytes(resolve_source(row["source"].removeprefix("art/generated/")), (row["width"], row["height"]))
        else:
            data = svg_bytes(resolve_source(row["source"].removeprefix("art/generated/")))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    validate_outputs(manifest)
    total = sum((ROOT / row["file"]).stat().st_size for row in manifest["assets"])
    print(f"已生成 {manifest['count']} 项品牌资源，合计 {total / 1024 / 1024:.2f} MiB")


if __name__ == "__main__":
    main()
