#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""存量 JPEG 美术资产瘦身：将 art/scenes/*.jpg 与 art/icons/*.jpg 批量转为 WebP。

仅当 WebP 体积严格小于原 JPEG 时才替换并清理旧 .jpg；支持 --dry-run 预估收益。
用法：
  node scripts/py.mjs art/pipeline/slim_art_webp.py --dry-run
  node scripts/py.mjs art/pipeline/slim_art_webp.py
  node scripts/py.mjs art/pipeline/slim_art_webp.py --target scenes --quality 80
"""
from __future__ import annotations

import argparse
import io
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
TARGETS = {
    "scenes": ROOT / "art" / "scenes",
    "icons": ROOT / "art" / "icons",
}


def convert_dir(directory: Path, quality: int, dry_run: bool) -> tuple[int, int, int, int]:
    if not directory.is_dir():
        return (0, 0, 0, 0)
    jpgs = sorted(directory.glob("*.jpg"))
    converted = 0
    kept = 0
    before_total = 0
    after_total = 0
    for src in jpgs:
        src_size = src.stat().st_size
        before_total += src_size
        dst = src.with_suffix(".webp")
        with Image.open(src) as opened:
            rgb = opened.convert("RGB")
            buf = io.BytesIO()
            rgb.save(buf, "WEBP", quality=quality, method=6)
            data = buf.getvalue()
        if len(data) < src_size:
            after_total += len(data)
            converted += 1
            if not dry_run:
                dst.write_bytes(data)
                src.unlink()
        else:
            after_total += src_size
            kept += 1
    return (converted, kept, before_total, after_total)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--target",
        choices=("all", "scenes", "icons"),
        default="all",
        help="处理目标目录（默认 all）",
    )
    parser.add_argument("--quality", type=int, default=80, help="WebP 质量（默认 80）")
    parser.add_argument("--dry-run", action="store_true", help="仅统计预估体积，不写盘不删原图")
    args = parser.parse_args()

    selected = list(TARGETS.keys()) if args.target == "all" else [args.target]
    grand_before = 0
    grand_after = 0
    grand_converted = 0
    grand_kept = 0

    mode = "预演（dry-run）" if args.dry_run else "执行"
    print(f"存量 JPEG → WebP 瘦身 [{mode}] · quality={args.quality} method=6")
    for name in selected:
        directory = TARGETS[name]
        converted, kept, before, after = convert_dir(directory, args.quality, args.dry_run)
        grand_before += before
        grand_after += after
        grand_converted += converted
        grand_kept += kept
        saved = before - after
        pct = (saved / before * 100.0) if before else 0.0
        print(
            f"  {name:<7} 转换 {converted:>3} 张，保留 {kept:>2} 张 ｜ "
            f"{before / 1024 / 1024:6.2f} MiB → {after / 1024 / 1024:6.2f} MiB "
            f"（省 {saved / 1024 / 1024:.2f} MiB / {pct:.1f}%）"
        )

    saved_all = grand_before - grand_after
    pct_all = (saved_all / grand_before * 100.0) if grand_before else 0.0
    print(
        f"合计    转换 {grand_converted} 张，保留 {grand_kept} 张 ｜ "
        f"{grand_before / 1024 / 1024:.2f} MiB → {grand_after / 1024 / 1024:.2f} MiB "
        f"（省 {saved_all / 1024 / 1024:.2f} MiB / {pct_all:.1f}%）"
    )


if __name__ == "__main__":
    main()
