# -*- coding: utf-8 -*-
"""ui-art 正式管线（契约 §3.4）：D 原图 → E 清洗衍生 → art/ui 正式目录。

四组产物：
- banner：横幅 7 键（蛊巢用 guchao_v2 文件，旧源不注册）。裁导出条（动态检测，校验 =688）
  → 1320×570 无拉伸衍生 → WebP。
- empty：空态 6 键。裁导出条 → 自适应抠图（连通背景 + 去白边污染）→ 纸面方形小插画 512。
- fx：战斗事件 8 组 × 9 帧。裁导出条 → 白底抠除 → 九帧联合取方框（防抖）→ 256×256 WebP 帧。
- icon：S56 语义图标 4 枚 + 风格样张 2 张（批次 v3_batchS56_icons_20261207，规格书 §三 B3）。
  裁导出条（校验 =1024）→ 1024×1024 画面 → 768×768 单品图鉴档 → WebP。

原图目录只读；产物写 art/ui/，清单 art/ui/manifest.json。
用法：python art/pipeline/prepare_ui_art.py [--check]
"""
from __future__ import annotations

import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "art", "generated", "ui_20261201")
ICON_SRC = os.path.join(ROOT, "art", "generated", "v3_batchS56_icons_20261207")
OUT = os.path.join(ROOT, "art", "ui")
MANIFEST = os.path.join(OUT, "manifest.json")
PAPER_TILE = os.path.join(ROOT, "art", "batch9", "paper", "pat_paper_raw.webp")

PIPELINE_VERSION = 1
BANNER_SIZE = (1320, 570)
EMPTY_SIZE = 512
FX_SIZE = 256
FX_FRAMES = 9
ICON_SIZE = 768

BANNER_KEYS = {
    # 注册键 → 原图目录（_v2 是文件版本，不新增 art 键）
    "ui_banner_xingshi": "ui_banner_xingshi",
    "ui_banner_renwu": "ui_banner_renwu",
    "ui_banner_guchao": "ui_banner_guchao_v2",
    "ui_banner_fangshi": "ui_banner_fangshi",
    "ui_banner_xingnang": "ui_banner_xingnang",
    "ui_banner_daozang": "ui_banner_daozang",
    "ui_banner_renshi": "ui_banner_renshi",
    # P0 批次二新增：源不在 ui_20261201、尺寸/裁切线与旧源不同，用 dict 条目声明。
    # 可选 cropTop：正数下移裁窗（多保留下部），负数上移；先跑居中目检后再定。
    "ui_banner_shen": {
        "source": "art/generated/p0_batch2_20261208/ui_banner_shen.png",
        "expectedCut": 784,
    },
}
EMPTY_KEYS = [
    "ui_empty_bag",
    "ui_empty_chronicle",
    "ui_empty_fortune",
    "ui_empty_gu",
    "ui_empty_relation",
    "ui_empty_ruin",
]

# P0 批次八（2026-12-12）：宗门/神道空态 2 键。源为场景式整幅画（非白底孤立主体），
# 不能走 cutout 抠图，改走「裁导出条 → cover 512」场景式衍生；源图与批次七同目录。
SCENE_EMPTY_KEYS = {
    "ui_empty_sect": {
        "source": "art/generated/p0_batch7_20261210/ui_empty_sect.png",
        "expectedCut": 1024,
    },
    "ui_empty_shinto": {
        "source": "art/generated/p0_batch7_20261210/ui_empty_shinto.png",
        "expectedCut": 1024,
    },
}
FX_EVENTS = [
    "fx_hit",
    "fx_crit",
    "fx_heal",
    "fx_guard",
    "fx_breakthrough",
    "fx_tribulation",
    "fx_spirit_activate",
    "fx_ascend",
]

# S56（20261207）：语义图标替换借位表（方案 §三）+ C8 环心样张候选。
# 语义 4 枚：寿元/灵气/声望/灵石；样张 2 张：修为/境界环心美术候选。
ICON_KEYS = [
    "icon_life",
    "icon_lingqi",
    "icon_fame",
    "icon_stone",
    "sample_xiuwei",
    "sample_jingjie",
]

# 画卷·玉简单屏批（20261216）：鉴物玉盘 / 立轴画框 / 坊市顶带。
STAGE_KEYS = {
    "ui_stage_bag_tray": {
        "source": "art/generated/p0_batchS1_sample_20261216/redo5_ui_stage_bag_tray.png",
        "size": (640, 480),
    },
    "ui_stage_portrait_scroll": {
        "source": "art/generated/p0_batchS1_sample_20261216/ui_stage_portrait_scroll.png",
        "size": (640, 896),
    },
    "ui_header_market_strip": {
        "source": "art/generated/p0_batchS1_sample_20261216/ui_header_market_strip.png",
        "size": (960, 200),
    },
}


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_src(name: str) -> Image.Image:
    return Image.open(os.path.join(SRC, name, name + "_src.png"))


def gray(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGB"), dtype=np.float64).mean(axis=2)


def find_cut(g: np.ndarray) -> int:
    """导出条 = 底部白底带含灰字；以字带上方最近画面行为裁切线（E 复审同款算法）。"""
    h = g.shape[0]
    text_rows = [y for y in range(h - 80, h) if 1 <= int((g[y] < 200).sum()) <= 200]
    if not text_rows:
        return h
    y = min(text_rows) - 1
    while y > 0 and g[y].mean() >= 254.5 and g[y].std() <= 0.5:
        y -= 1
    return y + 1


def derive_banner(key: str, spec) -> dict:
    """dict 条目（自定义源/裁切线/裁窗偏移）与旧字符串条目（ui_20261201/{folder} 目录）共用衍生逻辑。"""
    if isinstance(spec, str):
        folder, expected_cut, crop_top = spec, 688, None
        source = f"art/generated/ui_20261201/{folder}/{folder}_src.png"
        im = load_src(folder)
    else:
        source = spec["source"]
        expected_cut, crop_top = spec["expectedCut"], spec.get("cropTop")
        im = Image.open(os.path.join(ROOT, source))
    g = gray(im)
    cut = find_cut(g)
    if abs(cut - expected_cut) > 4:
        raise SystemExit(f"{key}: 横幅裁切线异常 cut={cut}（预期 {expected_cut}±4），须人工复核")
    body = im.crop((0, 0, im.width, cut))
    win_h = round(body.width * BANNER_SIZE[1] / BANNER_SIZE[0])
    centered = max(0, (body.height - win_h) // 2)
    top = max(0, min(centered + crop_top, body.height - win_h)) if crop_top else centered
    der = body.crop((0, top, body.width, top + win_h)).resize(BANNER_SIZE, Image.LANCZOS)
    rel = f"banner/{key}.webp"
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    der.save(path, "WEBP", quality=82, method=6)
    return dict(key=key, source=source, file=rel,
                format="webp", width=BANNER_SIZE[0], height=BANNER_SIZE[1])


def cutout(img: Image.Image) -> Image.Image:
    """近白底抠除：边框估计背景 → 连通域只留贴边背景 → 半透明去白边污染。"""
    from scipy import ndimage  # 仅重生成时需要；--check 只读路径零依赖

    a = np.asarray(img.convert("RGB"), dtype=np.float64)
    g = a.mean(axis=2)
    h, w = g.shape
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    bg = np.median(border, axis=0)
    dist = np.linalg.norm(a - bg, axis=2)
    bg_like = (dist < 22) & (a.std(axis=2) < 12)
    lab, _ = ndimage.label(bg_like)
    edge = np.zeros((h, w), bool)
    edge[0, :] = edge[-1, :] = True
    edge[:, 0] = edge[:, -1] = True
    outside = np.isin(lab, list(set(np.unique(lab[edge])) - {0}))
    holes = bg_like & ~outside
    alpha = np.where(outside | holes, 0.0, 1.0)
    alpha = ndimage.gaussian_filter(alpha, 1.0)
    alpha = np.clip((alpha - 0.25) / 0.5, 0, 1)
    a3 = alpha[..., None]
    safe = np.clip(a3, 0.15, 1)
    fg = np.clip((a - bg[None, None, :] * (1 - safe)) / safe, 0, 255)
    rgb = np.where(a3 < 0.999, fg, a)
    rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    out = Image.fromarray(rgba, "RGBA")
    bbox = out.getbbox()
    if bbox is None or (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]) < 0.01 * w * h:
        raise SystemExit(f"抠图主体过小（bbox={bbox}），疑似背景误判，须人工复核")
    return out


def derive_empty(key: str) -> dict:
    im = load_src(key)
    cut = find_cut(gray(im))
    if abs(cut - 1024) > 4:
        raise SystemExit(f"{key}: 空态裁切线异常 cut={cut}（预期 1024±4），须人工复核")
    subject = cutout(im.crop((0, 0, im.width, cut)))
    paper = Image.open(PAPER_TILE).convert("RGB").resize((EMPTY_SIZE, EMPTY_SIZE), Image.LANCZOS)
    bb = subject.getbbox()
    sub = subject.crop(bb)
    scale = min(440 / sub.width, 440 / sub.height)
    sub = sub.resize((max(1, round(sub.width * scale)), max(1, round(sub.height * scale))), Image.LANCZOS)
    paper.paste(sub, ((EMPTY_SIZE - sub.width) // 2, (EMPTY_SIZE - sub.height) // 2), sub)
    rel = f"empty/{key}.webp"
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    paper.save(path, "WEBP", quality=80, method=6)
    return dict(key=key, source=f"art/generated/ui_20261201/{key}/{key}_src.png", file=rel,
                format="webp", width=EMPTY_SIZE, height=EMPTY_SIZE)


def derive_empty_scene(key: str, spec: dict) -> dict:
    """场景式空态（P0 批次八）：裁导出条 → 居中 cover 到 512×512 → WebP。

    与旧 empty 的「抠图贴纸面」不同：山门牌坊/神龛烛光是整幅水墨场景，
    边缘即是画面构图，不做抠图与纸面合成，裁条后等比缩放。
    """
    source = spec["source"]
    expected_cut = spec.get("expectedCut", 1024)
    im = Image.open(os.path.join(ROOT, source))
    cut = find_cut(gray(im))
    if abs(cut - expected_cut) > 4:
        raise SystemExit(f"{key}: 空态裁切线异常 cut={cut}（预期 {expected_cut}±4），须人工复核")
    body = im.crop((0, 0, im.width, cut))
    # cover：目标 1:1，源 1024×1024 时零损；非正方形源居中裁边。
    side = min(body.width, body.height)
    x0 = (body.width - side) // 2
    y0 = (body.height - side) // 2
    der = body.crop((x0, y0, x0 + side, y0 + side)).resize(
        (EMPTY_SIZE, EMPTY_SIZE), Image.LANCZOS
    )
    rel = f"empty/{key}.webp"
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    der.save(path, "WEBP", quality=80, method=6)
    return dict(key=key, source=source, file=rel, format="webp", width=EMPTY_SIZE, height=EMPTY_SIZE)


def derive_icon(key: str) -> dict:
    """S56 单品图鉴：裁导出条（校验 =1024，正文恰为 1024×1024 正方形）→ 768×768 WebP。

    深色丝绒衬布贴着白条，硬边清晰，find_cut 直接适用；不再做中心裁切，
    裁条后尺寸异常时直接报错人工复核（规格书 §三 单品图鉴 768×768 档）。
    """
    src_rel = f"art/generated/v3_batchS56_icons_20261207/{key}.png"
    im = Image.open(os.path.join(ROOT, src_rel))
    cut = find_cut(gray(im))
    if abs(cut - 1024) > 4:
        raise SystemExit(f"{key}: 图标裁切线异常 cut={cut}（预期 1024±4），须人工复核")
    body = im.crop((0, 0, im.width, cut))
    if body.width != body.height:
        raise SystemExit(f"{key}: 裁条后画面非正方形 {body.size}，须人工复核")
    der = body.resize((ICON_SIZE, ICON_SIZE), Image.LANCZOS)
    rel = f"icon/{key}.webp"
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    der.save(path, "WEBP", quality=82, method=6)
    return dict(key=key, source=src_rel, file=rel, format="webp", width=ICON_SIZE, height=ICON_SIZE)


def key_white(img: Image.Image) -> Image.Image:
    """光效底抠除（逐帧自适应）：边框估计背景色 → 距离场 alpha → 连通域清理残留底
    （含棋盘格假透明与灰底帧）→ 半透明像素按前景合成模型反解真实色。"""
    from scipy import ndimage  # 仅重生成时需要；--check 只读路径零依赖

    a = np.asarray(img.convert("RGB"), dtype=np.float64)
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    bg = np.median(border, axis=0)
    alpha = np.clip((np.abs(a - bg).max(axis=2) - 5.0) / 45.0, 0, 1)
    # 残底清理：弱 alpha 且与边框连通的区域视为背景；孤立的内部浅色保留（光晕）
    weak = alpha < 0.3
    lab, _ = ndimage.label(weak)
    edge = np.zeros(alpha.shape, bool)
    edge[0, :] = edge[-1, :] = True
    edge[:, 0] = edge[:, -1] = True
    outside = np.isin(lab, list(set(np.unique(lab[edge])) - {0}))
    alpha = np.where(outside, 0.0, alpha)
    alpha = ndimage.gaussian_filter(alpha, 0.75)
    alpha[alpha < 0.06] = 0
    a3 = alpha[..., None]
    safe = np.clip(a3, 0.15, 1)
    fg = np.clip((a - bg[None, None, :] * (1 - safe)) / safe, 0, 255)
    rgba = np.dstack([fg, alpha * 255]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def derive_fx(event: str) -> list[dict]:
    frames: list[Image.Image] = []
    cuts = []
    for n in range(1, FX_FRAMES + 1):
        name = f"{event}_{n:02d}"
        src_rel = f"art/generated/ui_20261201/{event}/{name}.png"
        im = Image.open(os.path.join(ROOT, src_rel))
        g = gray(im)
        cut = find_cut(g)
        if cut < 980:
            raise SystemExit(f"{name}: FX 裁切线异常 cut={cut}（预期 ≥980），须人工复核")
        cuts.append(cut)
        frames.append((im.crop((0, 0, im.width, cut)), src_rel))
    if len(set(cuts)) != 1 and max(cuts) - min(cuts) > 24:
        raise SystemExit(f"{event}: 帧间裁切线差过大 {cuts}，须人工复核")
    keyed = [key_white(im) for im, _ in frames]
    # 九帧联合取框：同一裁切框保证逐帧播放不抖
    hs = [np.asarray(im)[..., 3] > 25 for im in keyed]
    hmax = max(m.shape[0] for m in hs)
    boxes = [np.pad(m, ((0, hmax - m.shape[0]), (0, 0))) for m in hs]
    ys, xs = np.where(np.any(boxes, axis=0))
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
    side = max(x1 - x0, y1 - y0) + 48
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    half = side // 2
    box = (max(0, cx - half), max(0, cy - half), 0, 0)
    box = (box[0], box[1], min(frames[0][0].width, box[0] + side), min(frames[0][0].height, box[1] + side))
    out = []
    for n, (im, src_rel) in enumerate(frames, 1):
        sq = keyed[n - 1].crop(box).resize((FX_SIZE, FX_SIZE), Image.LANCZOS)
        rel = f"fx/{event}/{event}_{n:02d}.webp"
        path = os.path.join(OUT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        sq.save(path, "WEBP", quality=82, method=6, lossless=False)
        out.append(dict(key=f"{event}_{n:02d}", source=src_rel,
                        file=rel, format="webp", width=FX_SIZE, height=FX_SIZE))
    return out


def derive_stage(key: str, spec: dict) -> dict:
    """居中 cover 裁切并缩放到目标尺寸，输出 art/ui/stage/<key>.webp。"""
    source = spec["source"]
    tw, th = spec["size"]
    im = Image.open(os.path.join(ROOT, source)).convert("RGB")
    sw, sh = im.size
    target_ratio = tw / th
    src_ratio = sw / sh
    if src_ratio > target_ratio:
        crop_w = round(sh * target_ratio)
        left = max(0, (sw - crop_w) // 2)
        box = (left, 0, left + crop_w, sh)
    else:
        crop_h = round(sw / target_ratio)
        top = max(0, (sh - crop_h) // 2)
        box = (0, top, sw, top + crop_h)
    der = im.crop(box).resize((tw, th), Image.LANCZOS)
    rel = f"stage/{key}.webp"
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    der.save(path, "WEBP", quality=82, method=6)
    return dict(key=key, source=source, file=rel, format="webp", width=tw, height=th)


def build_all() -> list[dict]:
    assets: list[dict] = []
    for key, spec in BANNER_KEYS.items():
        assets.append(derive_banner(key, spec))
    for key in EMPTY_KEYS:
        assets.append(derive_empty(key))
    for key, spec in SCENE_EMPTY_KEYS.items():
        assets.append(derive_empty_scene(key, spec))
    for event in FX_EVENTS:
        assets.extend(derive_fx(event))
    for key in ICON_KEYS:
        assets.append(derive_icon(key))
    for key, spec in STAGE_KEYS.items():
        assets.append(derive_stage(key, spec))
    for asset in assets:
        path = os.path.join(OUT, asset["file"])
        asset["sourceSha256"] = sha256(os.path.join(ROOT, asset["source"]))
        asset["outputSha256"] = sha256(path)
    return assets


def validate(assets: list[dict]) -> None:
    for asset in assets:
        path = os.path.join(OUT, asset["file"])
        if not os.path.isfile(path):
            raise SystemExit(f"产物缺失：{asset['file']}")
        if sha256(path) != asset["outputSha256"]:
            raise SystemExit(f"产物哈希不符：{asset['file']}")
        with Image.open(path) as im:
            if im.size != (asset["width"], asset["height"]):
                raise SystemExit(f"产物尺寸不符：{asset['file']} {im.size}")


def validate_saved() -> None:
    """--check 纯只读对账：读 manifest → 逐条校验产物存在、尺寸、哈希；零写盘、零 scipy。"""
    if not os.path.isfile(MANIFEST):
        raise SystemExit("check:art:ui：manifest.json 缺失，先运行 art:ui 生成产物")
    with open(MANIFEST, encoding="utf-8") as f:
        saved = json.load(f)
    assets = saved.get("assets")
    if not isinstance(assets, list) or not assets:
        raise SystemExit("check:art:ui：manifest.assets 缺失或为空")
    for asset in assets:
        path = os.path.join(OUT, asset["file"])
        if not os.path.isfile(path):
            raise SystemExit(f"产物缺失：{asset['file']}")
        if sha256(path) != asset["outputSha256"]:
            raise SystemExit(f"产物哈希不符：{asset['file']}")
        with Image.open(path) as im:
            if im.size != (asset["width"], asset["height"]):
                raise SystemExit(f"产物尺寸不符：{asset['file']} {im.size}")
        src = os.path.join(ROOT, asset["source"])
        if asset.get("sourceSha256") and os.path.isfile(src):
            if sha256(src) != asset["sourceSha256"]:
                raise SystemExit(f"源图哈希不符：{asset['source']}")
    print(f"check:art:ui OK — {len(assets)} assets")


def main() -> None:
    check = "--check" in sys.argv
    if check:
        validate_saved()
        return
    assets = build_all()
    manifest = {
        "format": "wendao-ui-art",
        "version": 1,
        "pipelineVersion": PIPELINE_VERSION,
        "count": len(assets),
        "assets": assets,
    }
    os.makedirs(OUT, exist_ok=True)
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    validate(assets)
    print(f"art:ui OK — {len(assets)} assets → {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
