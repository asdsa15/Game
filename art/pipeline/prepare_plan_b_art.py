#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""方案 B 图片接入预处理：选正式修订版、去底部水印、压缩并生成对账清单。

原图只读；产物写入 art/plan-b/。重复执行幂等，--check 不写文件。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "art" / "generated"
OUTPUT = ROOT / "art" / "plan-b"
MANIFEST = OUTPUT / "manifest.json"
BATCHES = {
    "spirits": ("batch4_spirits", re.compile(r"^spirit_sp_\d+[a-z0-9_]*$"), (256, 256), 84),
    "npcs": ("batch2_npc", re.compile(r"^npc_[a-z0-9_]+$"), (256, 256), 84),
    "celestial": (
        "batch7_celestial",
        re.compile(r"^(tian|di)_[a-z]+$"),
        (512, 768),
        82,
    ),
}
VERSION = re.compile(r"^(.*)_v(\d+)$")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def select_sources() -> dict[str, dict[str, Path]]:
    """同一键存在多版时取最大版本号；样张与 QA 拼图永不进入交付。"""
    selected: dict[str, dict[str, Path]] = {}
    for category, (directory, pattern, _size, _quality) in BATCHES.items():
        rows: dict[str, tuple[int, Path]] = {}
        for path in sorted((SOURCE / directory).glob("*.png")):
            stem = path.stem
            if stem.startswith("qa_") or stem.endswith("_sample"):
                continue
            if not pattern.fullmatch(stem):
                continue
            match = VERSION.fullmatch(stem)
            key, version = (match.group(1), int(match.group(2))) if match else (stem, 1)
            current = rows.get(key)
            if current is None or version > current[0]:
                rows[key] = (version, path)
        selected[category] = {key: value[1] for key, value in sorted(rows.items())}
    return selected


def expected_counts() -> dict[str, int]:
    return {"spirits": 60, "npcs": 19, "celestial": 22}


def validate_selection(selected: dict[str, dict[str, Path]]) -> None:
    for category, count in expected_counts().items():
        actual = len(selected.get(category, {}))
        if actual != count:
            raise ValueError(f"{category} 应有 {count} 张正式图，实际 {actual} 张")


def prepare_image(source: Path, target: Path, size: tuple[int, int], quality: int) -> None:
    with Image.open(source) as opened:
        image = opened.convert("RGB")
        width, height = image.size
        # 生成器在底部约 5% 区域写入“AI生成”；只裁衍生图，不碰原图。
        footer = max(64, round(height * 0.06))
        if footer >= height // 2:
            raise ValueError(f"图片过小，无法安全去水印：{source}")
        image = image.crop((0, 0, width, height - footer))
        target_width, target_height = size
        target_ratio = target_width / target_height
        if image.width / image.height > target_ratio:
            new_width = round(image.height * target_ratio)
            left = (image.width - new_width) // 2
            image = image.crop((left, 0, left + new_width, image.height))
        else:
            new_height = round(image.width / target_ratio)
            top = max(0, (image.height - new_height) // 3)
            image = image.crop((0, top, image.width, top + new_height))
        image = image.resize(size, Image.Resampling.LANCZOS)
        target.parent.mkdir(parents=True, exist_ok=True)
        image.save(target, "JPEG", quality=quality, optimize=True, progressive=True)


def build_manifest(selected: dict[str, dict[str, Path]]) -> dict:
    rows = []
    for category, sources in selected.items():
        _directory, _pattern, size, quality = BATCHES[category]
        for key, source in sources.items():
            rows.append(
                {
                    "key": key,
                    "category": category,
                    "source": source.relative_to(ROOT).as_posix(),
                    "sourceSha256": sha256(source),
                    "file": f"{category}/{key}.jpg",
                    "width": size[0],
                    "height": size[1],
                    "quality": quality,
                    "outputSha256": sha256(OUTPUT / f"{category}/{key}.jpg")
                    if (OUTPUT / f"{category}/{key}.jpg").is_file()
                    else None,
                }
            )
    return {
        "format": "wendao-plan-b-art",
        "version": 1,
        "pipelineVersion": 1,
        "count": len(rows),
        "assets": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只校验新鲜度，不写文件")
    args = parser.parse_args()
    selected = select_sources()
    validate_selection(selected)
    manifest = build_manifest(selected)
    if args.check:
        if not MANIFEST.is_file():
            raise SystemExit("缺少方案 B 图片清单，请先运行 prepare_plan_b_art.py")
        if json.loads(MANIFEST.read_text(encoding="utf-8")) != manifest:
            raise SystemExit("方案 B 图片源或修订版已变化，请重新生成")
        for row in manifest["assets"]:
            target = OUTPUT / row["file"]
            if not target.is_file():
                raise SystemExit(f"缺少图片产物：{target}")
            with Image.open(target) as image:
                if image.size != (row["width"], row["height"]) or image.format != "JPEG":
                    raise SystemExit(f"图片规格不符：{target}")
        print(f"方案 B 图片新鲜度通过：{manifest['count']} 张")
        return

    for row in manifest["assets"]:
        target = OUTPUT / row["file"]
        prepare_image(ROOT / row["source"], target, (row["width"], row["height"]), row["quality"])
    manifest = build_manifest(selected)
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = sum((OUTPUT / row["file"]).stat().st_size for row in manifest["assets"])
    print(f"已生成 {manifest['count']} 张方案 B 图片，合计 {total / 1024 / 1024:.2f} MiB")
    for category in BATCHES:
        print(f"  {category}: {len(selected[category])}")


if __name__ == "__main__":
    main()
