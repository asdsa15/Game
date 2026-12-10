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

from source_art import (
    iter_source_files,
    logical_source,
    relative_source,
    resolve_source,
    sources_available,
)

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "art" / "plan-b"
MANIFEST = OUTPUT / "manifest.json"
BATCHES = {
    "spirits": (
        # P0 批次三起多源：旧 60 种在 batch4_spirits，W6-2 新 6 种在 p0_batch3_20261209。
        ("batch4_spirits", "p0_batch3_20261209"),
        re.compile(r"^spirit_sp_[a-z0-9_]+$"),
        (256, 256),
        84,
    ),
    "npcs": ("batch2_npc", re.compile(r"^npc_[a-z0-9_]+$"), (256, 256), 84),
    "celestial": (
        "batch7_celestial",
        re.compile(r"^(tian|di)_[a-z]+$"),
        (512, 768),
        82,
    ),
    "skills": ("batch5_gongfa", re.compile(r"^skill_[a-zA-Z0-9_]+$"), (160, 160), 84),
    "badges": (
        "batch8_achievements",
        re.compile(r"^bdg_title_[a-z0-9_]+$"),
        (160, 160),
        84,
    ),
    "cave": (
        "batch6_cave",
        re.compile(r"^cave_grade_(lower|upper|special|exalted)$"),
        (800, 450),
        84,
    ),
    "cave_map": ("batch6_cave", re.compile(r"^cave_map_base$"), (800, 450), 84),
    "cave_vortex": ("batch6_cave", re.compile(r"^cave_foundation_vortex$"), (256, 256), 84),
    "realms": ("batch1_realms", re.compile(r"^ava_(nan|nv)_[a-z]+$"), (320, 480), 84),
    "totems": ("batch3_totem", re.compile(r"^tot_[a-z]+$"), (256, 256), 84),
    "achievements": (
        "batch8_achievements",
        re.compile(r"^ach_[a-z0-9_]+$"),
        (160, 160),
        84,
    ),
    "shentong": ("batch5_gongfa", re.compile(r"^st_[a-z0-9_]+$"), (160, 160), 84),
    "combos": ("batch5_gongfa", re.compile(r"^combo_[a-z0-9_]+$"), (160, 160), 84),
    "spirit_combos": (
        "batch12_spirit_combos",
        re.compile(r"^spirit_combo_[a-z0-9_]+$"),
        (160, 160),
        84,
    ),
    "cave_foundations": (
        "batch13_cave_facilities",
        re.compile(r"^foundation_foundation_[a-z0-9_]+$"),
        (160, 160),
        84,
    ),
    "cave_facilities": (
        "batch13_cave_facilities",
        re.compile(r"^cave_(lingquan|julingtian|danyao|zhenfa|xingxiang)$"),
        (160, 160),
        84,
    ),
    "cave_plants": (
        "batch13_cave_facilities",
        re.compile(r"^plant_plant_[a-z0-9_]+$"),
        (160, 160),
        84,
    ),
}
VERSION = re.compile(r"^(.*)_v(\d+)$")
ART_KEY_ALIASES = {
    "skill_liuJian": "skill_liu_jian",
    "skill_xuanZhu": "skill_xuan_zhu",
    "skill_xueLian": "skill_xue_lian",
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def batch_directories(directory) -> tuple:
    """BATCHES 源目录兼容单目录（str）与多目录（tuple）：同一类别的源可分散在多个批次仓。"""
    return directory if isinstance(directory, tuple) else (directory,)


def select_sources() -> dict[str, dict[str, Path]]:
    """同一键存在多版时取最大版本号；样张与 QA 拼图永不进入交付。"""
    selected: dict[str, dict[str, Path]] = {}
    for category, (directory, pattern, _size, _quality) in BATCHES.items():
        rows: dict[str, tuple[int, Path]] = {}
        files: dict[str, Path] = {}
        for single in batch_directories(directory):
            files.update(iter_source_files(single))
        for relative, path in sorted(files.items()):
            stem = Path(relative).stem
            if stem.startswith("qa_") or stem.endswith("_sample"):
                continue
            if not pattern.fullmatch(stem):
                continue
            match = VERSION.fullmatch(stem)
            key, version = (match.group(1), int(match.group(2))) if match else (stem, 1)
            key = ART_KEY_ALIASES.get(key, key)
            current = rows.get(key)
            if current is None or version > current[0]:
                rows[key] = (version, path)
        selected[category] = {key: value[1] for key, value in sorted(rows.items())}
    return selected


def expected_counts() -> dict[str, int]:
    return {
        "spirits": 66,
        "npcs": 19,
        "celestial": 22,
        "skills": 14,
        "badges": 16,
        "cave": 4,
        "cave_map": 1,
        "cave_vortex": 1,
        "realms": 12,
        "totems": 11,
        "achievements": 24,
        "shentong": 18,
        "combos": 8,
        "spirit_combos": 24,
        "cave_foundations": 8,
        "cave_facilities": 5,
        "cave_plants": 4,
    }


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
                    "source": logical_source(relative_source(source)),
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
        "pipelineVersion": 5,
        "count": len(rows),
        "assets": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只校验新鲜度，不写文件")
    args = parser.parse_args()
    if args.check:
        if not MANIFEST.is_file():
            raise SystemExit("缺少方案 B 图片清单，请先运行 prepare_plan_b_art.py")
        committed = json.loads(MANIFEST.read_text(encoding="utf-8"))
        # 原图仓只在开发机存在；CI / 干净克隆降级为对账已提交产物。
        if sources_available():
            selected = select_sources()
            validate_selection(selected)
            if committed != build_manifest(selected):
                raise SystemExit("方案 B 图片源或修订版已变化，请重新生成")
        else:
            print("原图仓不可用（CI/干净克隆）：跳过源重建比对，仅对账已提交产物")
        for row in committed["assets"]:
            target = OUTPUT / row["file"]
            if not target.is_file():
                raise SystemExit(f"缺少图片产物：{target}")
            with Image.open(target) as image:
                if image.size != (row["width"], row["height"]) or image.format != "JPEG":
                    raise SystemExit(f"图片规格不符：{target}")
        expected_files = {row["file"] for row in committed["assets"]}
        actual_files = {
            path.relative_to(OUTPUT).as_posix()
            for category in BATCHES
            for path in (OUTPUT / category).glob("*.jpg")
        }
        if actual_files != expected_files:
            stale = sorted(actual_files - expected_files)
            raise SystemExit(f"存在多余或过期的图片产物：{stale}")
        print(f"方案 B 图片新鲜度通过：{committed['count']} 张")
        return

    selected = select_sources()
    validate_selection(selected)
    manifest = build_manifest(selected)
    for row in manifest["assets"]:
        target = OUTPUT / row["file"]
        prepare_image(resolve_source(row["source"].removeprefix("art/generated/")), target, (row["width"], row["height"]), row["quality"])
    manifest = build_manifest(selected)
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = sum((OUTPUT / row["file"]).stat().st_size for row in manifest["assets"])
    print(f"已生成 {manifest['count']} 张方案 B 图片，合计 {total / 1024 / 1024:.2f} MiB")
    for category in BATCHES:
        print(f"  {category}: {len(selected[category])}")


if __name__ == "__main__":
    main()
