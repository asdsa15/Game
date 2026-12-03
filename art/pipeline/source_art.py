#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""原图源解析：优先 D 盘外置仓，C 盘 art/generated 作为迁移兜底。"""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCAL_SOURCE = ROOT / "art" / "generated"
EXTERNAL_SOURCE = Path(os.environ.get("WENDAO_ART_SOURCE", r"D:\wendao-art-source\generated"))
LOGICAL_PREFIX = "art/generated"


def source_roots() -> tuple[Path, ...]:
    roots = [EXTERNAL_SOURCE]
    if LOCAL_SOURCE != EXTERNAL_SOURCE:
        roots.append(LOCAL_SOURCE)
    return tuple(roots)


def sources_available() -> bool:
    """原图仓是否存在。

    CI 与干净克隆没有 `D:\\wendao-art-source`（`art/generated` 亦不入库），
    此时 `--check` 必须降级为「对账已提交产物」，否则门禁在无人为错的机器上必红。
    """
    return any(root.is_dir() for root in source_roots())


def resolve_source(relative: str) -> Path:
    for root in source_roots():
        candidate = root / relative
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(f"原图不存在：{relative}；已检查 {source_roots()}")


def iter_source_files(directory: str, suffix: str = ".png") -> dict[str, Path]:
    """按逻辑相对路径去重；D 盘优先，C 盘只补迁移残留。"""
    found: dict[str, Path] = {}
    for root in source_roots():
        base = root / directory
        if not base.is_dir():
            continue
        for path in base.glob(f"*{suffix}"):
            relative = path.relative_to(root).as_posix()
            found.setdefault(relative, path)
    return found


def relative_source(path: Path) -> str:
    for root in source_roots():
        try:
            return path.relative_to(root).as_posix()
        except ValueError:
            continue
    raise ValueError(f"原图不在已知源目录：{path}")


def logical_source(relative: str) -> str:
    return f"{LOGICAL_PREFIX}/{relative}"
