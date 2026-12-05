# -*- coding: utf-8 -*-
"""art/scenes 统一衍生管线（多批次）

规格表：art/pipeline/specs/<name>.json（入库）。新增一张图 = 改规格表 + 放源图，不改本脚本。
产物：art/scenes/<key>.webp（运行时正式资产，入库）
清单：art/scenes/manifest.<name>.json（入库）

规格表两种写法（可混用）：
1. 单批次：{"sourceDir": "world_ext_20261205", "assets": {key: {"shape": "banner"}}}
2. 多批次：{"batches": {"v3_batchA_20261204": {"assets": {...}}, ...}}
   资产可带 "sourceFile" 覆盖源文件名（例如批次内的 redo_ 重绘版）。

行为：
1. 裁掉四边的平台导出条（商汤等平台会加"AI生成"白条，或把画面 letterbox 成黑边）：
   用「行中位数 == 条带底色」判定，文字行只占少数像素不影响中位数；
   底色必须是近黑（≤40）或近白（≥215），且条带内侧要出现硬边（行中位数与底色差 ≥ 20，
   允许 1~4 行过渡），避免误裁画面里的平坦区。
   白条贴着白色画面（水墨留白）时没有硬边，自动判定会漏 → 在规格表资产里写显式
   "trim": {"top": N, "bottom": N}，此时跳过自动裁条、只按 trim 裁。
2. 按目标比例居中裁切（cover）：不补边，避免纸色/黑边露在成品里。
3. LANCZOS 精确缩放到目标像素，输出 WebP q82 method=6。
4. 写清单（sourceSha256 / outputSha256 / 尺寸 / 体积 / 裁条 / 修边 / 合成方式）。

用法：
  node scripts/py.mjs art/pipeline/prepare_scenes_art.py --spec world-ext
  node scripts/py.mjs art/pipeline/prepare_scenes_art.py --spec v3 --check
  不带 --spec 时处理 specs/ 下全部规格表。
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
from pathlib import Path

from PIL import Image
import numpy as np

from source_art import logical_source, relative_source, resolve_source, sources_available

ROOT = Path(__file__).resolve().parents[2]
SPEC_DIR = ROOT / "art" / "pipeline" / "specs"

BAR_MAX_RATIO = 0.15  # 导出条最多占该边长度的 15%
BAR_MIN_ROWS = 8  # 少于 8 行不认为是导出条
BAR_FLAT_RATIO = 0.90  # 行内至少 90% 像素贴近底色（文字只占少数）
BAR_EDGE_DELTA = 20.0  # 条带内侧必须出现硬边
BAR_EDGE_LOOKAHEAD = 4  # 硬边允许有 1~4 行过渡（否则会被过渡行挡住判定）
BAR_DARK_MAX = 40.0  # 条带底色近黑
BAR_LIGHT_MIN = 215.0  # 条带底色近白


def _spec_names() -> list[str]:
    return sorted(p.stem for p in SPEC_DIR.glob("*.json"))


def load_spec(name: str) -> dict:
    path = SPEC_DIR / f"{name}.json"
    if not path.is_file():
        raise FileNotFoundError(f"规格表不存在：{path}")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _iter_assets(spec: dict):
    """统一产出 (key, source_dir, source_file, entry)。"""
    if "batches" in spec:
        for source_dir, batch in spec["batches"].items():
            for key, entry in batch["assets"].items():
                yield key, source_dir, entry.get("sourceFile", f"{key}.png"), entry
    else:
        source_dir = spec["sourceDir"]
        for key, entry in spec["assets"].items():
            yield key, source_dir, entry.get("sourceFile", f"{key}.png"), entry


def _bar_run(lines, limit):
    """从边缘向内扫描均色条，返回可裁掉的行数（0 表示不裁）。

    lines 为按「由外向内」排列的灰度行（底边需先上下翻转）。
    判定用中位数而非标准差：导出条里的"AI生成"文字只占少数像素，
    中位数仍是条带底色；标准差会在文字行骤升，导致只裁掉条带下半截。
    """
    if len(lines) < BAR_MIN_ROWS + 2:
        return 0
    head = lines[: min(3, len(lines))]
    base = float(np.median(head))  # 取最外 3 行，避免单行压缩噪点把底色带偏
    if not (base <= BAR_DARK_MAX or base >= BAR_LIGHT_MIN):
        return 0  # 只认近黑/近白条带，避免误裁画面里的平坦亮区/暗区
    if float((np.abs(head - base) <= 12.0).mean()) < BAR_FLAT_RATIO:
        return 0
    cut = 0
    for k in range(1, min(limit, len(lines) - 1) + 1):
        row = lines[k]
        if abs(float(np.median(row)) - base) > 6.0:
            break
        if float((np.abs(row - base) <= 12.0).mean()) < BAR_FLAT_RATIO:
            break
        cut = k
    if cut + 1 < BAR_MIN_ROWS:
        return 0
    # 条带内侧必须出现硬边（允许 1~4 行过渡），否则说明这只是画面里的平坦区，不裁。
    # 白条贴着白色画面（如水墨留白）时中位数没有硬边，这类图在规格表里写显式 "trim"。
    for j in range(cut + 1, min(cut + 1 + BAR_EDGE_LOOKAHEAD, len(lines))):
        if abs(float(np.median(lines[j])) - base) >= BAR_EDGE_DELTA:
            return cut + 1
    return 0


def _strip_export_bar(img):
    """裁掉四边的平台导出条 / letterbox 黑边（若有）。返回 (新图, 裁掉的像素总数)。"""
    arr = np.asarray(img.convert("L"), dtype=np.float32)
    h, w = arr.shape
    top = _bar_run(arr, int(h * BAR_MAX_RATIO))
    bottom = _bar_run(arr[::-1], int(h * BAR_MAX_RATIO))
    left = _bar_run(arr.T, int(w * BAR_MAX_RATIO))
    right = _bar_run(arr.T[::-1], int(w * BAR_MAX_RATIO))
    if not (top or bottom or left or right):
        return img, 0
    return img.crop((left, top, w - right, h - bottom)), top + bottom + left + right


def _compose(img, tw, th):
    """按目标比例居中裁切（cover）：不补边，避免纸色/黑边露在成品里。"""
    src_ratio = img.width / img.height
    tgt_ratio = tw / th
    if abs(src_ratio - tgt_ratio) <= 0.002:
        return img, "crop"
    if src_ratio > tgt_ratio:
        need_w = int(round(img.height * tgt_ratio))
        left = max(0, (img.width - need_w) // 2)
        return img.crop((left, 0, left + need_w, img.height)), "crop"
    need_h = int(round(img.width / tgt_ratio))
    top = max(0, (img.height - need_h) // 2)
    return img.crop((0, top, img.width, top + need_h)), "crop"


def _apply_trim(img, trim):
    """按规格表里的显式 trim（像素）裁边。用于白条贴着白色画面、自动判定会漏掉的图。

    返回 (新图, 实际裁掉的像素数)。
    """
    if not trim:
        return img, 0
    top = int(trim.get("top", 0))
    bottom = int(trim.get("bottom", 0))
    left = int(trim.get("left", 0))
    right = int(trim.get("right", 0))
    w, h = img.size
    if top + bottom >= h or left + right >= w:
        raise ValueError("trim 超过图片尺寸：%s" % trim)
    if not (top or bottom or left or right):
        return img, 0
    return img.crop((left, top, w - right, h - bottom)), top + bottom + left + right


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _target(spec: dict, entry: dict) -> tuple[int, int, str]:
    shape = entry["shape"]
    size = spec["shapes"][shape]
    return int(size["width"]), int(size["height"]), shape


def _resolve(spec: dict, key: str, source_dir: str, source_file: str) -> Path:
    return resolve_source(f"{source_dir}/{source_file}")


def derive(name: str) -> int:
    spec = load_spec(name)
    out_dir = ROOT / spec["outputDir"]
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = ROOT / spec["manifest"]
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    quality = int(spec["quality"])
    image_format = str(spec["imageFormat"])
    saver = image_format.upper()

    entries: dict[str, dict] = {}
    missing: list[str] = []
    for key, source_dir, source_file, entry in _iter_assets(spec):
        try:
            src = _resolve(spec, key, source_dir, source_file)
        except FileNotFoundError:
            print("  缺源图：%s（%s/%s）" % (key, source_dir, source_file))
            missing.append(key)
            continue
        tw, th, shape = _target(spec, entry)
        trim_spec = entry.get("trim")
        if trim_spec:
            # 显式修边：白条贴着白色画面时自动判定会漏，规格表里直接写像素数
            img = Image.open(src)
            bar = 0
            img, trim = _apply_trim(img, trim_spec)
        else:
            img = Image.open(src)
            img, bar = _strip_export_bar(img)
            trim = 0
        comp, mode = _compose(img, tw, th)
        comp = comp.convert("RGB").resize((tw, th), Image.LANCZOS)
        out = out_dir / f"{key}.{image_format}"
        buf = io.BytesIO()
        comp.save(buf, saver, quality=quality, method=6)
        with open(out, "wb") as fh:
            fh.write(buf.getvalue())
        entries[key] = {
            "category": entry.get("category", ""),
            "source": logical_source(relative_source(src)),
            "sourceSha256": _sha256(src),
            "file": out.name,
            "width": tw,
            "height": th,
            "shape": shape,
            "format": image_format,
            "quality": quality,
            "outputSha256": _sha256(out),
            "bytes": out.stat().st_size,
            "barCropped": bar,
            "trim": trim,
            "compose": mode,
        }
        print(
            "  %-32s %4dx%-4d 裁条%-3d 修边%-3d %-4s %5d KB"
            % (key, tw, th, bar, trim, mode, out.stat().st_size // 1024)
        )

    manifest = {
        "format": "wendao-scenes-art",
        "version": 1,
        "pipelineVersion": 3,
        "spec": name,
        "imageFormat": image_format,
        "quality": quality,
        "count": len(entries),
        "assets": entries,
    }
    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print("[%s] 产出 %d 项 → %s；清单 → %s" % (name, len(entries), spec["outputDir"], spec["manifest"]))
    if missing:
        print("[%s] 缺源图 %d 项：%s" % (name, len(missing), ", ".join(missing)))
        return 0
    return len(entries)


def check(name: str) -> int:
    """只校验，不写盘。源图仓缺失（CI / 干净克隆）时降级为对账已提交产物。"""
    spec = load_spec(name)
    manifest_path = ROOT / spec["manifest"]
    if not manifest_path.is_file():
        print("  缺清单：%s" % spec["manifest"])
        return 1
    with open(manifest_path, encoding="utf-8") as fh:
        manifest = json.load(fh)
    out_dir = ROOT / spec["outputDir"]
    assets = manifest.get("assets", {})
    bad = 0

    expected = {key: (source_dir, source_file, entry) for key, source_dir, source_file, entry in _iter_assets(spec)}

    # 1) 规格表与清单必须一一对应
    for key in expected:
        if key not in assets:
            print("  清单缺项（规格表有、清单无）：%s" % key)
            bad += 1
    for key in assets:
        if key not in expected:
            print("  清单多余（清单有、规格表无）：%s" % key)
            bad += 1

    # 2) 产物存在 + 哈希一致 + 尺寸/格式与规格表一致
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
        if key in expected:
            tw, th, _shape = _target(spec, expected[key][2])
            if meta["width"] != tw or meta["height"] != th:
                print(
                    "  尺寸与规格表不一致：%s（清单 %dx%d / 规格 %dx%d）"
                    % (key, meta["width"], meta["height"], tw, th)
                )
                bad += 1
                continue
        if meta.get("format") != spec["imageFormat"]:
            print("  格式与规格表不一致：%s（%s）" % (key, meta.get("format")))
            bad += 1
            continue

    # 3) 源图哈希：仅在源图仓可用时比对（CI 降级）
    if sources_available():
        for key, meta in assets.items():
            if key not in expected:
                continue
            source_dir, source_file, _entry = expected[key]
            try:
                src = _resolve(spec, key, source_dir, source_file)
            except FileNotFoundError:
                print("  缺源图：%s" % key)
                bad += 1
                continue
            if _sha256(src) != meta["sourceSha256"]:
                print("  源图已变更（需重新衍生）：%s" % key)
                bad += 1
    else:
        print("  源图仓不可用 → 降级为对账已提交产物")

    print("[%s] 对账%s（%d 项）" % (name, "通过" if not bad else "失败", len(assets)))
    return 1 if bad else 0


def main(argv: list[str]) -> int:
    want_check = "--check" in argv
    name = None
    if "--spec" in argv:
        idx = argv.index("--spec")
        if idx + 1 >= len(argv):
            print("--spec 需要规格表名（可选：%s）" % ", ".join(_spec_names()))
            return 2
        name = argv[idx + 1]
    names = [name] if name else _spec_names()
    if not names:
        print("specs/ 下没有规格表")
        return 2
    failed = 0
    for n in names:
        try:
            failed += check(n) if want_check else (0 if derive(n) else 1)
        except FileNotFoundError as exc:
            print("  %s" % exc)
            failed += 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
