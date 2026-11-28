#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
问道长生 · 移动端构建脚本

作用：把「HTML + 清单中的旧脚本」打成单文件，并自动完成移动端所需的全部注入：
  1. 按 tools/legacy-manifest.json 的顺序内联核心脚本与功能扩展
  2. 注入 mobile.css（触控、安全区、dvh、单列顺序、对战双栏压缩）
  3. viewport 加 viewport-fit=cover（刘海屏）
  4. 加 PWA meta、manifest、apple-touch-icon
  5. 加 Service Worker 注册（仅 https/localhost 生效）

用法：
    python build.py            # 构建到 dist/
之后：
    本地测试   python -m http.server 8000 --directory dist
    部署      把 dist/ 整个目录上传到任意静态托管
"""
import shutil
import sys
import hashlib
import base64
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT.parent
DIST = ROOT / 'dist'

MANIFEST_SRC = SRC / 'tools' / 'legacy-manifest.json'
CSS_SRC = ROOT / 'mobile.css'


def read(p: Path) -> str:
    if not p.exists():
        sys.exit(f'缺少文件：{p}')
    return p.read_text(encoding='utf-8')


def read_manifest():
    data = json.loads(read(MANIFEST_SRC))
    roles = {item['role']: item['file'] for item in data['core']}
    if list(roles) != ['data', 'art', 'icons', 'rules', 'engine']:
        sys.exit('legacy-manifest.json 的 core 角色顺序不正确')
    return data, roles


def art_data_script(art_tag: str) -> str:
    """art/scenes/*.jpg → base64 → window.ART_DATA（dist 单文件用）。
    art/icons/*.jpg  → base64 → window.ART_ICONS（图标层，独立通道）。
    目录为空或缺图不报错：wxcs3-art.js 兜底独立文件路径，渲染层再兜底纯文字。"""
    data = {}
    for sub, var in (('scenes', 'ART_DATA'), ('icons', 'ART_ICONS')):
        art_dir = SRC / 'art' / sub
        part = {}
        if art_dir.is_dir():
            for jpg in sorted(art_dir.glob('*.jpg')):
                b64 = base64.b64encode(jpg.read_bytes()).decode('ascii')
                part[jpg.stem] = 'data:image/jpeg;base64,' + b64
        data[var] = part
    return ('<script>window.ART_DATA=' +
            json.dumps(data['ART_DATA'], separators=(',', ':'), ensure_ascii=False) +
            ';window.ART_ICONS=' +
            json.dumps(data['ART_ICONS'], separators=(',', ':'), ensure_ascii=False) +
            '</script>\n' + art_tag)


def main() -> None:
    css = read(CSS_SRC)
    legacy_manifest, core = read_manifest()
    html_path = SRC / legacy_manifest['html']
    html_dir = html_path.parent
    html = read(html_path)

    def tag(file):
        return '<script src="' + Path(os.path.relpath(SRC / file, html_dir)).as_posix() + '"></script>'

    art_tag = tag(core['art'])
    icons_tag = tag(core['icons'])

    # ---- 0. 插画 base64 注入（在 ART_TAG 还未被内联替换之前插入） ----
    art_inline = read(SRC / core['art'])
    if art_tag not in html:
        sys.exit(f'找不到脚本标签：{art_tag}（HTML 结构变了？）')
    html = html.replace(art_tag, art_data_script(art_tag), 1)

    # ---- 0.2 图标映射表：由 manifest 登记，生成文件勿手改 ----
    icons_inline = read(SRC / core['icons'])
    if icons_tag not in html:
        sys.exit(f'找不到脚本标签：{icons_tag}（HTML 结构变了？）')

    # 核心脚本严格按 manifest 顺序内联；art/icons 使用上面的已处理内容。
    scripts = []
    for item in legacy_manifest['core']:
        role = item['role']
        code = art_inline if role == 'art' else icons_inline if role == 'icons' else read(SRC / item['file'])
        scripts.append((tag(item['file']), code))

    # ---- 0.5 功能扩展：只认 manifest，禁止 glob 把 demo 模板带进生产包 ----
    ext_scripts = [(item['file'], read(SRC / item['file'])) for item in legacy_manifest['extensions']]
    ext_skipped = [item['file'] for item in legacy_manifest['excluded'] if (SRC / item['file']).exists()]
    actual_ext = sorted(p.relative_to(SRC).as_posix() for p in (SRC / Path(legacy_manifest['extensions'][0]['file']).parent).glob('wxcs3-ext-*.js'))
    expected_ext = sorted([item['file'] for item in legacy_manifest['extensions']] +
                          [item['file'] for item in legacy_manifest['excluded']])
    if actual_ext != expected_ext:
        sys.exit('wxcs3-ext-* 文件与 legacy-manifest.json 不一致：' + ','.join(actual_ext))
    for name, code in ext_scripts:
        if '</script' in code.lower():
            sys.exit(f'{name} 里含 </script 字样，无法安全内联')
    for item in legacy_manifest['extensions']:
        html = re.sub(re.escape(tag(item['file'])) + r'\s*', '', html, count=1)

    # ---- 1. 内联脚本 ----
    for name, code in scripts:
        if name not in html:
            sys.exit(f'找不到脚本标签：{name}（HTML 结构变了？）')
        if '</script' in code.lower():
            sys.exit(f'{name} 里含 </script 字样，无法安全内联')
        html = html.replace(name, '<script>\n' + code + '\n</script>', 1)

    # 扩展紧跟 game.js 之后一次性插入
    if ext_scripts:
        block = '\n'.join('<script>\n' + code + '\n</script>' for _n, code in ext_scripts)
        anchor = '<script>\n' + read(SRC / core['engine']) + '\n</script>'
        if anchor not in html:
            # 兜底：game.js 内容被其他步骤改过时，退到「最后一个内联 script 之后」
            idx = html.rfind('</script>')
            if idx < 0:
                sys.exit('无法定位 game.js 注入点')
            html = html[:idx + len('</script>')] + '\n' + block + html[idx + len('</script>'):]
        else:
            html = html.replace(anchor, anchor + '\n' + block, 1)

    # ---- 2. 注入移动端补丁 ----
    if '</style' in css.lower():
        sys.exit('mobile.css 里出现了 style 结束标签，会提前闭合样式块；请改写该注释')
    if '</style>' not in html:
        sys.exit('找不到 </style>')
    html = html.replace('</style>', css + '\n</style>', 1)

    # ---- 3. viewport ----
    old_vp = '<meta name="viewport" content="width=device-width, initial-scale=1">'
    new_vp = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
    if old_vp in html:
        html = html.replace(old_vp, new_vp, 1)
    elif 'viewport-fit=cover' not in html:
        html = html.replace('<meta charset="utf-8">',
                            '<meta charset="utf-8">\n' + new_vp, 1)

    # ---- 4. PWA 头（清单只在 http(s) 下挂：file:// 直开会让 Chromium 以 ERR_FAILED 拉清单） ----
    pwa_head = (
        '<meta name="theme-color" content="#5E9689">\n'
        '<meta name="apple-mobile-web-app-capable" content="yes">\n'
        '<meta name="apple-mobile-web-app-title" content="问道长生">\n'
        '<meta name="format-detection" content="telephone=no">\n'
        '<link rel="icon" href="./icons/icon-192.png">\n'
        '<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">\n'
        '<script>(function(){if(!/^https?:$/.test(location.protocol))return;var l=document.createElement("link");l.rel="manifest";l.href="./manifest.webmanifest";document.head.appendChild(l);})();</script>\n'
    )
    html = html.replace('</head>', pwa_head + '</head>', 1)

    # ---- 5. Service Worker 注册 ----
    sw_block = """<script>
(function () {
  if (!('serviceWorker' in navigator)) return;
  var ok = location.protocol === 'https:' ||
           location.hostname === 'localhost' ||
           location.hostname === '127.0.0.1';
  if (!ok) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  });
})();
</script>
</body>"""
    html = html.replace('</body>', sw_block, 1)

    # ---- 6. 落盘 ----
    DIST.mkdir(exist_ok=True)
    (DIST / 'index.html').write_text(html, encoding='utf-8', newline='\n')
    (DIST / '问道长生.html').write_text(html, encoding='utf-8', newline='\n')

    shutil.copy2(ROOT / 'manifest.webmanifest', DIST / 'manifest.webmanifest')
    # SW 缓存名带本次 index.html 指纹：内容一变，旧缓存自动失效。
    # 之前写死 'wdcs-v6.2.1' 且页面走缓存优先，PWA 装过一次就永远停在旧版。
    build_id = hashlib.md5(html.encode('utf-8')).hexdigest()[:8]
    sw = (ROOT / 'sw.js').read_text(encoding='utf-8').replace('__BUILD__', build_id)
    (DIST / 'sw.js').write_text(sw, encoding='utf-8')

    icons_dst = DIST / 'icons'
    if icons_dst.exists():
        shutil.rmtree(icons_dst)
    shutil.copytree(ROOT / 'icons', icons_dst)

    size = len(html.encode('utf-8')) / 1024
    save_ver = re.search(r"SAVE_VER\s*=\s*'([^']+)'", read(SRC / core['rules']))
    print(f'构建完成：dist/')
    print(f'  index.html        {size:7.1f} KB   （单文件，双击即玩）')
    print(f'  manifest.webmanifest')
    print(f'  sw.js')
    print(f'  icons/            4 个尺寸')
    print(f'  扩展模块          {len(ext_scripts)} 个已内联'
          + (f'；模板 {", ".join(ext_skipped)} 已排除' if ext_skipped else ''))
    print(f'  存档版本          SAVE_VER={save_ver.group(1) if save_ver else "?"}')
    print()
    print('本地预览： python -m http.server 8000 --directory dist')
    print('手机访问： 与电脑同 Wi-Fi，打开 http://<电脑局域网IP>:8000')


if __name__ == '__main__':
    main()
