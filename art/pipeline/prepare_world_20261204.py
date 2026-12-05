# -*- coding: utf-8 -*-
"""批次 world_20261204 衍生管线（生图需求总表 P0：世界地图 + 战斗）

源图：art/generated/world_20261204/*.png（商汤生图线，1:1 或横幅，可能带平台导出条）
产物：art/scenes/<key>.webp（运行时正式资产，入库）

行为（对齐 art/pipeline/prepare_ui_art.py 的既有约定）：
1. 检测并裁掉平台导出条：底部若存在高一致性纯色带（行内灰度标准差 < 6 且与上侧相差明显），整条裁掉；
2. 按目标比例合成：源图比例宽于目标 → 居中贴到背景色画布（扩图，不切主体）；
   源图比例窄于目标 → 居中裁切（封面式）；
3. 精确缩放到目标像素，输出 WebP q82；
4. 写 art/generated/world_20261204/manifest.json（逐项 sha256/尺寸/体积）。

用法：
  node scripts/py.mjs art/pipeline/prepare_world_20261204.py          # 衍生
  node scripts/py.mjs art/pipeline/prepare_world_20261204.py --check # 只校验产物与清单
"""

import hashlib
import io
import json
import os
import sys
from collections import Counter

from PIL import Image
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC_DIR = os.path.join(ROOT, 'art', 'generated', 'world_20261204')
OUT_DIR = os.path.join(ROOT, 'art', 'scenes')
MANIFEST = os.path.join(SRC_DIR, 'manifest.json')

WEBP_QUALITY = 82

# key -> (目标宽, 目标高, 注册表 shape)
SPECS = {
    'front_world_map': (1600, 900, 'banner'),
    'front_kind_sect': (1320, 570, 'banner'),
    'front_kind_market': (1320, 570, 'banner'),
    'front_kind_village': (1320, 570, 'banner'),
    'front_kind_cave': (1320, 570, 'banner'),
    'front_kind_dungeon_gate': (1320, 570, 'banner'),
    'front_kind_ruin': (1320, 570, 'banner'),
    'front_kind_danger': (1320, 570, 'banner'),
    'front_combat_cave': (1600, 960, 'banner'),
    'front_combat_ruin': (1600, 960, 'banner'),
    'front_combat_snow': (1600, 960, 'banner'),
    'front_combat_volcano': (1600, 960, 'banner'),
    'front_foe_sword_low': (512, 768, 'portrait'),
    'front_foe_spell_mid': (512, 768, 'portrait'),
    'front_foe_beast_low': (512, 768, 'portrait'),
    'front_foe_ghost_mid': (512, 768, 'portrait'),
    'front_boss_secret': (512, 768, 'portrait'),
}


def _strip_export_bar(img):
    """裁掉底部平台导出条（若有）。返回 (新图, 裁掉的像素数)。"""
    arr = np.asarray(img.convert('L'), dtype=np.float32)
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
    patches = [img.crop((0, 0, s, s)), img.crop((w - s, 0, w, s)),
               img.crop((0, h - s, s, h)), img.crop((w - s, h - s, w, h))]
    px = Counter()
    for p in patches:
        for r, g, b in p.convert('RGB').resize((4, 4)).getdata():
            px[(r, g, b)] += 1
    return px.most_common(1)[0][0]


def _compose(img, tw, th):
    """按目标比例合成：源图更宽则扩图，更窄则居中裁切。"""
    src_ratio = img.width / img.height
    tgt_ratio = tw / th
    if src_ratio > tgt_ratio * 1.002:
        canvas = Image.new('RGB', (img.width, int(round(img.width / tgt_ratio))), _paper_color(img))
        canvas.paste(img, (0, (canvas.height - img.height) // 2))
        return canvas, 'pad'
    need_h = int(round(img.width / tgt_ratio))
    if need_h <= img.height:
        top = max(0, (img.height - need_h) // 2)
        return img.crop((0, top, img.width, top + need_h)), 'crop'
    canvas = Image.new('RGB', (tw * 2, int(round(tw * 2 / tgt_ratio))), _paper_color(img))
    canvas.paste(img, (0, 0))
    return canvas, 'pad'


def _sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def derive():
    os.makedirs(OUT_DIR, exist_ok=True)
    entries = {}
    for key, (tw, th, shape) in SPECS.items():
        src = os.path.join(SRC_DIR, key + '.png')
        if not os.path.exists(src):
            print('  缺源图：%s' % key)
            continue
        img = Image.open(src)
        img, bar = _strip_export_bar(img)
        comp, mode = _compose(img, tw, th)
        comp = comp.convert('RGB').resize((tw, th), Image.LANCZOS)
        out = os.path.join(OUT_DIR, key + '.webp')
        buf = io.BytesIO()
        comp.save(buf, 'WEBP', quality=WEBP_QUALITY, method=6)
        with open(out, 'wb') as fh:
            fh.write(buf.getvalue())
        entries[key] = {
            'sourceSha256': _sha256(src),
            'outputSha256': _sha256(out),
            'width': tw,
            'height': th,
            'shape': shape,
            'bytes': os.path.getsize(out),
            'barCropped': bar,
            'compose': mode,
        }
        print('  %-26s %dx%d  裁条%-3d %s  %d KB'
              % (key, tw, th, bar, mode, os.path.getsize(out) // 1024))
    with open(MANIFEST, 'w', encoding='utf-8') as fh:
        json.dump({'batch': 'world_20261204', 'webpQuality': WEBP_QUALITY, 'items': entries},
                  fh, ensure_ascii=False, indent=2)
    print('产出 %d 项 → %s' % (len(entries), os.path.relpath(OUT_DIR, ROOT)))
    return len(entries)


def check():
    if not os.path.exists(MANIFEST):
        print('  缺 manifest：%s' % MANIFEST)
        return 1
    data = json.load(open(MANIFEST, encoding='utf-8'))
    bad = 0
    for key, meta in data['items'].items():
        out = os.path.join(OUT_DIR, key + '.webp')
        if not os.path.exists(out):
            print('  缺产物：%s' % key)
            bad += 1
            continue
        if _sha256(out) != meta['outputSha256']:
            print('  hash 不一致：%s' % key)
            bad += 1
        else:
            print('  ok %-24s %s' % (key, meta['outputSha256'][:12]))
    print('对账%s（%d 项）' % ('通过' if not bad else '失败', len(data['items'])))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(0 if derive() else 1) if '--check' not in sys.argv else sys.exit(check())
