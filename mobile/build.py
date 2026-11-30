#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验 Vue standalone 产物，复制为 PWA 并生成发布 ZIP。

本脚本不执行前端构建。先运行根目录 `npm run build`，再运行：
    python mobile/build.py

输入：apps/web/dist（Vue 生成的 standalone index.html、build-info.json、PWA 文件）
输出：mobile/dist 与 mobile/release/问道长生-PWA-0.2.0.zip
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = ROOT.parent
WEB_DIST = PROJECT_ROOT / 'apps' / 'web' / 'dist'
DIST = ROOT / 'dist'
RELEASE_DIR = ROOT / 'release'

REQUIRED_FILES = (
    'index.html',
    'build-info.json',
    'manifest.webmanifest',
    'sw.js',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png',
    'icons/apple-touch-icon.png',
)
TEXT_SUFFIXES = {'.html', '.json', '.js', '.css', '.webmanifest', '.svg', '.txt'}
PACKAGING_FILES = {'manifest.json', 'splash.png'}


class PackagingError(RuntimeError):
    """发布输入或目标不符合约定。"""


def read_json(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding='utf-8-sig'))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise PackagingError(f'无法读取 JSON {path}：{exc}') from exc
    if not isinstance(data, dict):
        raise PackagingError(f'JSON 顶层必须是对象：{path}')
    return data


APP_VERSION = str(read_json(PROJECT_ROOT / 'package.json')['version'])
for _package in ('apps/web/package.json', 'apps/api/package.json', 'desktop/package.json'):
    if str(read_json(PROJECT_ROOT / _package)['version']) != APP_VERSION:
        raise PackagingError(f'{_package} 与根 package.json 的应用版本不一致')


def _validate_build_info(path: Path) -> dict:
    info = read_json(path)
    expected = {
        'format': 'wendao-build',
        'appVersion': APP_VERSION,
    }
    for key, value in expected.items():
        if info.get(key) != value:
            raise PackagingError(
                f'{path.name} 的 {key} 应为 {value!r}，实际为 {info.get(key)!r}；'
                '请先重新执行 npm run build'
            )
    mode = info.get('mode')
    if mode not in ('directory', 'portable'):
        raise PackagingError(f'{path.name} 的 mode 应为 directory/portable，实际为 {mode!r}')
    if info.get('standalone') is not (mode == 'portable'):
        raise PackagingError(f'{path.name} 的 standalone 与 mode={mode} 不一致')
    for key in ('contentVersion', 'buildId', 'builtAt'):
        if not isinstance(info.get(key), str) or not info[key].strip():
            raise PackagingError(f'{path.name} 缺少有效字段：{key}')
    if not re.fullmatch(r'[0-9a-f]{12}', info['buildId']):
        raise PackagingError(f'{path.name} 的 buildId 应为 12 位小写十六进制')
    try:
        built_at = datetime.fromisoformat(info['builtAt'].replace('Z', '+00:00'))
    except ValueError as exc:
        raise PackagingError(f'{path.name} 的 builtAt 不是有效 ISO 时间') from exc
    if built_at.tzinfo is None:
        raise PackagingError(f'{path.name} 的 builtAt 必须包含时区')
    return info


def _validate_standalone_html(path: Path, mode: str = 'portable') -> None:
    try:
        html = path.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeError) as exc:
        raise PackagingError(f'无法读取 {path}：{exc}') from exc
    lower = html.lower()
    if '<!doctype html' not in lower or '<div id="app"></div>' not in lower:
        raise PackagingError(f'{path} 不是 Vue 构建入口')
    if mode == 'directory':
        if not re.search(r'<script\b[^>]*\btype\s*=\s*["\']module["\'][^>]*\bsrc\s*=', html, re.IGNORECASE):
            raise PackagingError(f'{path} 缺少外部 module 入口脚本')
        for reference in re.findall(r'(?:src|href)=["\'](\./assets/[^"\']+)["\']', html):
            if not (path.parent / reference).is_file():
                raise PackagingError(f'{path} 引用了不存在的构建资源：{reference}')
        return
    if re.search(r'<script\b[^>]*\bsrc\s*=', html, re.IGNORECASE):
        raise PackagingError(f'{path} 仍引用外部脚本，不是 portable HTML')
    if re.search(r'<link\b[^>]*\brel\s*=\s*["\'][^"\']*stylesheet', html, re.IGNORECASE):
        raise PackagingError(f'{path} 仍引用外部样式，不是 portable HTML')
    if not re.search(r'<script\b[^>]*\btype\s*=\s*["\']module["\']', html, re.IGNORECASE):
        raise PackagingError(f'{path} 缺少内联 Vue 入口脚本')
    if '<style' not in lower:
        raise PackagingError(f'{path} 缺少内联样式')


def _validate_pwa_manifest(source: Path) -> None:
    path = source / 'manifest.webmanifest'
    manifest = read_json(path)
    if manifest.get('display') != 'standalone':
        raise PackagingError(f'{path.name} 必须使用 display=standalone')
    if manifest.get('start_url') != './' or manifest.get('scope') != './':
        raise PackagingError(f'{path.name} 的 start_url/scope 必须适合静态目录部署')
    icons = manifest.get('icons')
    if not isinstance(icons, list) or not icons:
        raise PackagingError(f'{path.name} 缺少图标清单')
    for icon in icons:
        src = icon.get('src') if isinstance(icon, dict) else None
        if not isinstance(src, str) or not (source / src).is_file():
            raise PackagingError(f'{path.name} 引用了不存在的图标：{src!r}')


def validate_dist(source: Path = WEB_DIST) -> dict:
    """校验完整 standalone/PWA 输入，拒绝 legacy 或半成品。"""
    source = Path(source)
    if not source.is_dir():
        raise PackagingError(f'缺少 Vue 构建目录 {source}；请先运行 npm run build')
    for name in REQUIRED_FILES:
        path = source / name
        if not path.is_file() or path.is_symlink():
            raise PackagingError(f'缺少有效构建文件：{path}')

    info = _validate_build_info(source / 'build-info.json')
    for path in source.rglob('*'):
        if path.is_symlink():
            raise PackagingError(f'构建目录不允许符号链接：{path}')
        if path.is_file():
            suffix = path.suffix.lower()
            if info['mode'] == 'portable' and (
                suffix in {'.map', '.css'} or (suffix == '.js' and path.name != 'sw.js')
            ):
                raise PackagingError(f'portable 目录包含未内联资源：{path}')
            if suffix in TEXT_SUFFIXES:
                try:
                    text = path.read_text(encoding='utf-8-sig')
                except UnicodeError as exc:
                    raise PackagingError(f'文本构建文件不是 UTF-8：{path}') from exc
                if 'WXCS3' in text or re.search(r'(?<![A-Za-z0-9_$])SAVE_VER(?![A-Za-z0-9_$])', text):
                    raise PackagingError(f'构建产物仍包含 legacy 运行时标记：{path}')

    _validate_standalone_html(source / 'index.html', info['mode'])
    _validate_pwa_manifest(source)
    try:
        sw = (source / 'sw.js').read_text(encoding='utf-8-sig')
    except (OSError, UnicodeError) as exc:
        raise PackagingError(f'无法读取 {source / "sw.js"}：{exc}') from exc
    if '__BUILD_ID__' in sw or '__PRECACHE_ASSETS__' in sw or '__RUNTIME_ASSETS__' in sw:
        raise PackagingError('sw.js 仍含未替换的构建占位符')
    if info['buildId'] not in sw:
        raise PackagingError('sw.js 缓存版本与 build-info.json 的 buildId 不一致')
    return info


def payload_files(root: Path) -> list[Path]:
    """APK 中参与内容哈希的文件；排除 HBuilderX 配置和编译输出。"""
    files = []
    for path in Path(root).rglob('*'):
        if not path.is_file():
            continue
        relative = path.relative_to(root)
        if relative.as_posix() in PACKAGING_FILES or relative.parts[0] == 'unpackage':
            continue
        files.append(path)
    return sorted(files, key=lambda path: path.relative_to(root).as_posix())


def content_fingerprint(root: Path) -> str:
    """对完整发布内容取 SHA-256；忽略每次构建都会变化的 builtAt。"""
    digest = hashlib.sha256()
    for path in payload_files(root):
        relative = path.relative_to(root).as_posix()
        data = path.read_bytes()
        if relative == 'build-info.json':
            info = read_json(path)
            info.pop('builtAt', None)
            data = json.dumps(info, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
        digest.update(relative.encode('utf-8'))
        digest.update(b'\0')
        digest.update(len(data).to_bytes(8, 'big'))
        digest.update(data)
    return digest.hexdigest()


def _temporary_path(target: Path, label: str) -> Path:
    return target.with_name(f'.{target.name}.{label}-{os.urandom(6).hex()}')


def stage_tree(source: Path, target: Path, preserve: tuple[str, ...] = ()) -> Path:
    """在目标同级准备完整目录，保留 APK 打包配置与启动图。"""
    target.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f'.{target.name}.staging-', dir=target.parent))
    try:
        shutil.copytree(source, staging, dirs_exist_ok=True)
        for name in preserve:
            old = target / name
            if old.is_file():
                shutil.copy2(old, staging / name)
            elif (staging / name).exists():
                raise PackagingError(f'目标目录缺少需保留的 APK 文件：{old}')
        return staging
    except Exception:
        shutil.rmtree(staging, ignore_errors=True)
        raise


def replace_tree(staging: Path, target: Path) -> None:
    """目录整体替换以清除 stale 文件；失败时恢复旧目录。"""
    backup = _temporary_path(target, 'backup')
    had_target = target.exists()
    if had_target:
        os.replace(target, backup)
    try:
        os.replace(staging, target)
    except Exception:
        if had_target:
            os.replace(backup, target)
        raise
    if had_target:
        shutil.rmtree(backup)


def make_zip(source: Path, destination: Path) -> None:
    """把目录内容放在 ZIP 根层，避免解压后多一层目录。"""
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f'.{destination.name}.tmp')
    try:
        with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for path in sorted(source.rglob('*'), key=lambda item: item.relative_to(source).as_posix()):
                name = path.relative_to(source).as_posix()
                archive.write(path, name + ('/' if path.is_dir() else ''))
        with zipfile.ZipFile(temporary) as archive:
            bad = archive.testzip()
            if bad is not None:
                raise PackagingError(f'ZIP 校验失败：{bad}')
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def main() -> None:
    try:
        info = validate_dist(WEB_DIST)
        staging = stage_tree(WEB_DIST, DIST)
        try:
            validate_dist(staging)
            replace_tree(staging, DIST)
        finally:
            if staging.exists():
                shutil.rmtree(staging, ignore_errors=True)

        pwa_zip = RELEASE_DIR / f'问道长生-PWA-{APP_VERSION}.zip'
        make_zip(DIST, pwa_zip)
        fingerprint = content_fingerprint(DIST)
        print(f'PWA 发布完成：{DIST}')
        print(f'  应用版本 {info["appVersion"]} · 内容版本 {info["contentVersion"]}')
        print(f'  buildId {info["buildId"]} · SHA-256 {fingerprint}')
        print(f'  ZIP {pwa_zip}')
        print('预览：python -m http.server 8000 --directory mobile/dist')
        print('单机直开：apps/web/dist-portable/index.html（file:// 便携构建）')
    except (PackagingError, OSError, zipfile.BadZipFile) as exc:
        sys.exit(f'错误：{exc}')


if __name__ == '__main__':
    main()
