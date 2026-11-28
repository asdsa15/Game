#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""问道长生 · 单一回归入口

一次跑完「tools/test_*.js 全部测试 + 静态检查」，任一非 0 即退出非 0。
审查报告 R4：此前 README 用 40 余条命令手工串联，跑没跑全凭人记。

用法：
    python tools/run_all.py            # 全量
    python tools/run_all.py --tests    # 只跑测试
    python tools/run_all.py --checks   # 只跑静态检查
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / 'tools'
CHILD_ENV = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONUTF8='1')

CHECKS = [
    ('动作前缀', [sys.executable, str(TOOLS / 'check_actions.py')]),
    ('行动预算', [sys.executable, str(TOOLS / 'check_time.py')]),
    ('成就可达', ['node', str(TOOLS / 'check_ach.js')]),
    ('内容校验', ['node', str(TOOLS / 'check_content.js')]),
    ('旧脚本清单', ['node', str(TOOLS / 'check_legacy_manifest.js')]),
    ('经济冒烟', ['node', str(TOOLS / 'smoke_econ.js')]),
    ('图标映射', ['node', str(ROOT / 'art' / 'pipeline' / 'check_icons.js')]),
]


def run(cmd, label):
    p = subprocess.run(cmd, cwd=str(ROOT), env=CHILD_ENV, capture_output=True, text=True, encoding='utf-8', errors='replace')
    ok = p.returncode == 0
    tail = (p.stdout or p.stderr or '').strip().splitlines()
    last = tail[-1].strip() if tail else ''
    print(('  OK ' if ok else '  FAIL ') + label + (f'  {last}' if last and len(last) < 90 else ''))
    if not ok:
        print((p.stdout or '')[-800:])
        print((p.stderr or '')[-800:])
    return ok


def main():
    # 汇总输出也可能包含中文检查结果，不能依赖终端的默认 GBK。
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    only = sys.argv[1] if len(sys.argv) > 1 else ''
    tests = sorted(TOOLS.glob('test_*.js'))
    failed = []

    if only != '--checks':
        print(f'== 测试 {len(tests)} 个 ==')
        for t in tests:
            if not run(['node', str(t)], t.name):
                failed.append(t.name)

    if only != '--tests':
        print(f'== 静态检查 {len(CHECKS)} 项 ==')
        for label, cmd in CHECKS:
            if not run(cmd, label):
                failed.append(label)

    print()
    if failed:
        print(f'FAILED {len(failed)}: ' + ', '.join(failed))
        sys.exit(1)
    print(f'ALL GREEN: {len(tests)} tests + {len(CHECKS)} checks, exit 0')


if __name__ == '__main__':
    main()
