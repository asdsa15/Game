#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把同一份 standalone/PWA dist 完整同步到 HBuilderX 源码目录。

先运行 `npm run build` 与 `python mobile/build.py`，再运行：
    python mobile/sync_apk.py

默认只更新项目内 mobile/apk/wendao/。要写入 D:/wendao-apk，必须显式指定：
    python mobile/sync_apk.py --publish-dir D:/wendao-apk \\
      --expect-app-id appid=__UNI__WENDAO \\
      --expect-package-name com.wendao.changsheng

输出：
  mobile/apk/wendao/                 项目内 HBuilderX 源码副本
  D:/wendao-apk/                    仅在上方身份与路径均显式确认后写入
  mobile/release/问道长生-Android源码-<version>.zip

默认按完整内容 SHA-256（忽略 build-info.builtAt）决定 versionCode：
两处任一内容变化时取两处较大 versionCode + 1，内容不变时不递增。
本脚本只准备源码，不编译 APK。
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import re
import shutil
import sys
from pathlib import Path

from build import (
    APP_VERSION,
    DIST,
    ROOT,
    WEB_DIST,
    PackagingError,
    content_fingerprint,
    make_zip,
    payload_files,
    read_json,
    replace_tree,
    stage_tree,
    validate_dist,
)

APK_DIR = ROOT / 'apk' / 'wendao'
PUBLISH_DIR = Path('D:/wendao-apk')
RELEASE_DIR = ROOT / 'release'
EXPECTED_APP_ID = 'appid=__UNI__WENDAO'
EXPECTED_PACKAGE_NAME = 'com.wendao.changsheng'
EXPECTED_APP_NAME = '问道长生'
PACKAGE_NAME = re.compile(r'[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+')


def _version_code(manifest: dict, label: Path) -> int:
    try:
        raw = manifest['plus']['distribute']['google']['versionCode']
    except (KeyError, TypeError) as exc:
        raise PackagingError(f'{label}/manifest.json 缺少有效 versionCode') from exc
    if isinstance(raw, bool) or not isinstance(raw, (int, str)) or not re.fullmatch(r'[1-9][0-9]*', str(raw)):
        raise PackagingError(f'{label}/manifest.json 的 versionCode 必须为正整数')
    return int(raw)


def _validate_target_path(target: Path) -> None:
    if not target.is_absolute():
        raise PackagingError(f'目标目录必须使用绝对路径：{target}')
    if target.is_symlink():
        raise PackagingError(f'目标目录不允许符号链接或 junction：{target}')
    resolved = target.resolve()
    absolute = target.absolute()
    if os.path.normcase(str(resolved)) != os.path.normcase(str(absolute)):
        raise PackagingError(f'目标目录路径解析不一致，拒绝写入：{target}')
    if target.exists() and not target.is_dir():
        raise PackagingError(f'目标路径不是目录：{target}')


def _validate_publish_dir(raw: Path | None) -> Path | None:
    if raw is None:
        return None
    target = Path(raw)
    if not target.is_absolute():
        raise PackagingError('--publish-dir 必须使用绝对路径')
    expected = PUBLISH_DIR.absolute()
    if os.path.normcase(str(target.absolute())) != os.path.normcase(str(expected)):
        raise PackagingError(f'外部发布目录仅允许 {PUBLISH_DIR}，拒绝其他路径：{target}')
    if os.path.normcase(str(target.absolute())) in {
        os.path.normcase(str(APK_DIR.absolute())),
        os.path.normcase(str(ROOT.absolute())),
        os.path.normcase(str(DIST.absolute())),
        os.path.normcase(str(WEB_DIST.absolute())),
    }:
        raise PackagingError(f'外部发布目录与受保护目录重合：{target}')
    _validate_target_path(target)
    return target


def _load_apk_manifest(target: Path, expected_identity: dict | None = None) -> dict:
    """校验 HBuilderX 工程身份；仅 id 非空绝不足以允许整目录替换。"""
    _validate_target_path(target)
    path = target / 'manifest.json'
    if path.is_symlink() or not path.is_file():
        raise PackagingError(f'{path} 必须是普通 manifest.json 文件')
    manifest = read_json(path)
    if manifest.get('launch_path') != 'index.html':
        raise PackagingError(f'{path} 必须配置 launch_path=index.html')
    version = manifest.get('version')
    if not isinstance(version, dict) or version.get('name') != APP_VERSION:
        raise PackagingError(f'{path} 的 version.name 必须为 {APP_VERSION}')
    if not isinstance(version.get('code'), str) or not re.fullmatch(r'[1-9][0-9]*', version['code']):
        raise PackagingError(f'{path} 缺少有效 version.code')
    code = _version_code(manifest, target)
    if int(version['code']) != code:
        raise PackagingError(f'{path} 的 version.code 与 Android versionCode 不一致')

    identity = {
        'appId': manifest.get('id'),
        'packageName': manifest.get('plus', {}).get('distribute', {}).get('google', {}).get('packagename'),
        'name': manifest.get('name'),
    }
    if identity['appId'] != EXPECTED_APP_ID:
        raise PackagingError(f'{path} AppID 必须为 {EXPECTED_APP_ID}，实际为 {identity["appId"]!r}')
    package_name = identity['packageName']
    if not isinstance(package_name, str) or not PACKAGE_NAME.fullmatch(package_name):
        raise PackagingError(f'{path} 包名格式无效：{package_name!r}')
    if package_name != EXPECTED_PACKAGE_NAME:
        raise PackagingError(f'{path} 包名必须为 {EXPECTED_PACKAGE_NAME}，实际为 {package_name!r}')
    if identity['name'] != EXPECTED_APP_NAME:
        raise PackagingError(f'{path} 应用名必须为 {EXPECTED_APP_NAME}')
    if expected_identity is not None and identity != expected_identity:
        raise PackagingError(f'{path} 应用身份与显式预期不一致：{identity!r} != {expected_identity!r}')
    return manifest


def _identity(manifest: dict) -> dict:
    return {
        'appId': manifest['id'],
        'packageName': manifest['plus']['distribute']['google']['packagename'],
        'name': manifest['name'],
    }


def _prepare_manifest(template: dict, code: int) -> dict:
    manifest = copy.deepcopy(template)
    manifest['version']['name'] = APP_VERSION
    manifest['version']['code'] = str(code)
    manifest['plus']['distribute']['google']['versionCode'] = code
    return manifest


def _write_manifest(staging: Path, manifest: dict) -> None:
    (staging / 'manifest.json').write_text(
        json.dumps(manifest, ensure_ascii=False, indent=4) + '\n',
        encoding='utf-8',
        newline='\n',
    )


def _assert_synced(
    source: Path,
    target: Path,
    expected_hash: str,
    code: int,
    expected_identity: dict,
) -> None:
    validate_dist(target)
    _load_apk_manifest(target, expected_identity)
    source_files = {path.relative_to(source).as_posix() for path in payload_files(source)}
    target_files = {path.relative_to(target).as_posix() for path in payload_files(target)}
    if source_files != target_files:
        raise PackagingError(f'{target} 与 dist 文件集合不一致')
    if content_fingerprint(target) != expected_hash:
        raise PackagingError(f'{target} 与 dist 内容哈希不一致')
    manifest = read_json(target / 'manifest.json')
    if manifest['version'] != {'name': APP_VERSION, 'code': str(code)}:
        raise PackagingError(f'{target} 版本配置未同步')
    if manifest['plus']['distribute']['google']['versionCode'] != code:
        raise PackagingError(f'{target} Android versionCode 未同步')


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='同步问道长生 HBuilderX 源码')
    parser.add_argument('--publish-dir', type=Path, help='外部源码目录；仅允许 D:/wendao-apk')
    parser.add_argument('--expect-app-id', help='写入外部目录前显式确认的 AppID')
    parser.add_argument('--expect-package-name', help='写入外部目录前显式确认的 Android 包名')
    args = parser.parse_args(argv)
    if args.publish_dir is not None and (not args.expect_app_id or not args.expect_package_name):
        parser.error('写入外部发布目录必须同时提供 --expect-app-id 与 --expect-package-name')
    return args


def main(argv: list[str] | None = None) -> None:
    staged: list[tuple[Path, Path]] = []
    try:
        args = _parse_args(argv)
        expected_identity = {
            'appId': args.expect_app_id or EXPECTED_APP_ID,
            'packageName': args.expect_package_name or EXPECTED_PACKAGE_NAME,
            'name': EXPECTED_APP_NAME,
        }
        publish_dir = _validate_publish_dir(args.publish_dir)

        info = validate_dist(WEB_DIST)
        validate_dist(DIST)
        source_hash = content_fingerprint(DIST)
        if content_fingerprint(WEB_DIST) != source_hash:
            raise PackagingError('apps/web/dist 与 mobile/dist 不一致；请重新运行 python mobile/build.py')

        # 所有输入、路径和身份校验均通过后才允许创建 staging 或外部目录。
        template = _load_apk_manifest(APK_DIR, expected_identity)
        targets = [APK_DIR]
        publish_manifest = None
        if publish_dir is not None:
            if publish_dir.exists():
                publish_manifest = _load_apk_manifest(publish_dir, expected_identity)
            targets.append(publish_dir)

        splash = APK_DIR / 'splash.png'
        if splash.is_symlink() or not splash.is_file():
            raise PackagingError(f'缺少有效启动图 {splash}')
        if publish_dir is not None and publish_dir.exists():
            publish_splash = publish_dir / 'splash.png'
            if publish_splash.is_symlink() or not publish_splash.is_file():
                raise PackagingError(f'缺少有效启动图 {publish_splash}')

        current_codes = [_version_code(template, APK_DIR)]
        previous_hashes = [content_fingerprint(APK_DIR)]
        if publish_manifest is not None:
            current_codes.append(_version_code(publish_manifest, publish_dir))
            previous_hashes.append(content_fingerprint(publish_dir))
        code = max(current_codes)
        changed = any(previous != source_hash for previous in previous_hashes)
        if changed:
            code += 1
            print(f'内容哈希变化：{source_hash[:16]}…，versionCode → {code}')
        else:
            print(f'内容哈希未变：{source_hash[:16]}…，versionCode 保持 {code}')

        manifest = _prepare_manifest(template, code)
        for target in targets:
            staging = stage_tree(DIST, target, preserve=('manifest.json', 'splash.png'))
            staged.append((staging, target))
            _write_manifest(staging, manifest)
            _assert_synced(DIST, staging, source_hash, code, expected_identity)

        # 两个目录均已完整准备并校验后再替换，尽量降低只写一半的风险。
        for staging, target in staged:
            replace_tree(staging, target)
        staged.clear()

        for target in targets:
            _assert_synced(DIST, target, source_hash, code, expected_identity)

        source_zip = RELEASE_DIR / f'问道长生-Android源码-{APP_VERSION}.zip'
        make_zip(APK_DIR, source_zip)
        print(f'已同步：{APK_DIR}')
        if publish_dir is not None:
            print(f'已同步：{publish_dir}（AppID {expected_identity["appId"]} / {expected_identity["packageName"]}）')
        print(f'应用版本 {APP_VERSION} · versionCode {code} · 内容版本 {info["contentVersion"]}')
        print(f'源码 ZIP：{source_zip}')
        print('当前环境没有本地 APK 编译器；本脚本不会生成 APK。')
    except (PackagingError, OSError) as exc:
        sys.exit(f'错误：{exc}')
    finally:
        for staging, _target in staged:
            shutil.rmtree(staging, ignore_errors=True)


if __name__ == '__main__':
    main()
