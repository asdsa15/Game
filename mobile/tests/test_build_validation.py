from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

MOBILE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOBILE))

import build  # noqa: E402


class BuildValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self) -> None:
        self.temp.cleanup()

    def info(self, mode: str, standalone: bool) -> dict:
        return {
            'format': 'wendao-build',
            'appVersion': build.APP_VERSION,
            'contentVersion': '0.3.0',
            'buildId': '123456789abc',
            'builtAt': '2026-11-30T00:00:00.000Z',
            'mode': mode,
            'standalone': standalone,
        }

    def test_directory_mode_accepts_external_module_and_styles(self) -> None:
        assets = self.root / 'assets'
        assets.mkdir()
        (assets / 'app.js').write_text('console.log(1)', encoding='utf-8')
        (assets / 'app.css').write_text('body{}', encoding='utf-8')
        html = self.root / 'index.html'
        html.write_text(
            '<!doctype html><html><head><link rel="stylesheet" href="./assets/app.css"></head>'
            '<body><div id="app"></div><script type="module" src="./assets/app.js"></script></body></html>',
            encoding='utf-8',
        )
        build._validate_standalone_html(html, 'directory')

    def test_mode_and_standalone_mismatch_is_rejected(self) -> None:
        path = self.root / 'build-info.json'
        path.write_text(json.dumps(self.info('directory', True)), encoding='utf-8')
        with self.assertRaisesRegex(build.PackagingError, 'standalone'):
            build._validate_build_info(path)

    def test_portable_mode_rejects_external_script(self) -> None:
        html = self.root / 'index.html'
        html.write_text(
            '<!doctype html><html><head></head><body><div id="app"></div>'
            '<script type="module" src="./assets/app.js"></script></body></html>',
            encoding='utf-8',
        )
        with self.assertRaisesRegex(build.PackagingError, '外部脚本'):
            build._validate_standalone_html(html, 'portable')


if __name__ == '__main__':
    unittest.main()
