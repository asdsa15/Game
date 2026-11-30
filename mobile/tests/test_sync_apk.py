from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

MOBILE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOBILE))

import sync_apk as apk  # noqa: E402


def manifest() -> dict:
    return {
        'id': apk.EXPECTED_APP_ID,
        'name': apk.EXPECTED_APP_NAME,
        'version': {'name': '0.2.0', 'code': '654'},
        'launch_path': 'index.html',
        'plus': {'distribute': {'google': {
            'packagename': apk.EXPECTED_PACKAGE_NAME,
            'versionCode': 654,
        }}},
    }


class ManifestSafetyTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.target = Path(self.temp.name) / 'wendao-apk'
        self.target.mkdir()
        self.write_manifest(manifest())

    def tearDown(self) -> None:
        self.temp.cleanup()

    def write_manifest(self, value: dict) -> None:
        (self.target / 'manifest.json').write_text(json.dumps(value), encoding='utf-8')

    def test_valid_identity_is_accepted(self) -> None:
        loaded = apk._load_apk_manifest(self.target)
        self.assertEqual(apk._identity(loaded), {
            'appId': apk.EXPECTED_APP_ID,
            'packageName': apk.EXPECTED_PACKAGE_NAME,
            'name': apk.EXPECTED_APP_NAME,
        })

    def test_foreign_app_id_is_rejected(self) -> None:
        value = manifest()
        value['id'] = 'appid=__UNI__OTHER'
        self.write_manifest(value)
        with self.assertRaisesRegex(apk.PackagingError, 'AppID'):
            apk._load_apk_manifest(self.target)

    def test_foreign_package_name_is_rejected(self) -> None:
        value = manifest()
        value['plus']['distribute']['google']['packagename'] = 'com.other.app'
        self.write_manifest(value)
        with self.assertRaisesRegex(apk.PackagingError, '包名'):
            apk._load_apk_manifest(self.target)

    def test_unsafe_launch_path_is_rejected(self) -> None:
        value = manifest()
        value['launch_path'] = '../index.html'
        self.write_manifest(value)
        with self.assertRaisesRegex(apk.PackagingError, 'launch_path'):
            apk._load_apk_manifest(self.target)

    def test_mismatched_version_codes_are_rejected(self) -> None:
        value = manifest()
        value['plus']['distribute']['google']['versionCode'] = 655
        self.write_manifest(value)
        with self.assertRaisesRegex(apk.PackagingError, 'version.code'):
            apk._load_apk_manifest(self.target)

    def test_explicit_identity_must_match(self) -> None:
        expected = apk._identity(manifest())
        expected['appId'] = 'appid=__UNI__OTHER'
        with self.assertRaisesRegex(apk.PackagingError, '显式预期'):
            apk._load_apk_manifest(self.target, expected)

    def test_manifest_symlink_is_rejected(self) -> None:
        source = self.target / 'real.json'
        (self.target / 'manifest.json').rename(source)
        try:
            (self.target / 'manifest.json').symlink_to(source)
        except OSError:
            self.skipTest('当前环境不允许创建符号链接')
        with self.assertRaisesRegex(apk.PackagingError, '普通 manifest'):
            apk._load_apk_manifest(self.target)

    def test_invalid_version_code_types_are_rejected(self) -> None:
        for invalid in (True, 0, -1, 1.5, '1.5', ''):
            value = manifest()
            value['plus']['distribute']['google']['versionCode'] = invalid
            value['version']['code'] = '1'
            with self.subTest(invalid=invalid), self.assertRaisesRegex(apk.PackagingError, 'versionCode'):
                apk._version_code(value, self.target)


class PublishPathTests(unittest.TestCase):
    def test_external_directory_is_opt_in(self) -> None:
        self.assertIsNone(apk._validate_publish_dir(None))

    @unittest.skipUnless(os.name == 'nt', 'Windows 外部盘符路径仅在 Windows 校验')
    def test_only_the_declared_external_directory_is_allowed(self) -> None:
        with patch.object(apk, '_validate_target_path'):
            self.assertEqual(apk._validate_publish_dir(Path('D:/wendao-apk')), Path('D:/wendao-apk'))
        with self.assertRaisesRegex(apk.PackagingError, '仅允许'):
            apk._validate_publish_dir(Path('D:/wendao-apk-other'))
        with self.assertRaisesRegex(apk.PackagingError, '绝对路径'):
            apk._validate_publish_dir(Path('wendao-apk'))

    def test_external_write_requires_both_identity_flags_before_validation(self) -> None:
        with patch.object(apk, '_validate_publish_dir') as validate, patch('sys.stderr', new=io.StringIO()):
            with self.assertRaises(SystemExit) as error:
                apk.main(['--publish-dir', 'D:/wendao-apk', '--expect-app-id', apk.EXPECTED_APP_ID])
            self.assertEqual(error.exception.code, 2)
            validate.assert_not_called()


class SyncSafetyTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.apk_dir = self.root / 'mobile/apk/wendao'
        self.dist = self.root / 'mobile/dist'
        self.web_dist = self.root / 'apps/web/dist'
        self.external = self.root / 'external/wendao-apk'
        self.release = self.root / 'mobile/release'
        for directory in (self.apk_dir, self.dist, self.web_dist):
            directory.mkdir(parents=True)
            (directory / 'index.html').write_text('<html>same payload</html>', encoding='utf-8')
            (directory / 'build-info.json').write_text(json.dumps({
                'format': 'wendao-build', 'standalone': True, 'appVersion': '0.2.0',
                'contentVersion': '0.2.0', 'buildId': 'e3ee1c4b1e44',
                'builtAt': '2026-11-29T04:32:15.131Z',
            }), encoding='utf-8')
        (self.apk_dir / 'manifest.json').write_text(json.dumps(manifest()), encoding='utf-8')
        (self.apk_dir / 'splash.png').write_bytes(b'splash')
        self.patches = [
            patch.object(apk, 'ROOT', self.root / 'mobile'),
            patch.object(apk, 'APK_DIR', self.apk_dir),
            patch.object(apk, 'DIST', self.dist),
            patch.object(apk, 'WEB_DIST', self.web_dist),
            patch.object(apk, 'RELEASE_DIR', self.release),
            patch.object(apk, 'validate_dist', return_value={'contentVersion': '0.2.0'}),
            patch.object(apk, 'make_zip'),
        ]
        for item in self.patches:
            item.start()

    def tearDown(self) -> None:
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def external_args(self) -> list[str]:
        return [
            '--publish-dir', 'D:/wendao-apk',
            '--expect-app-id', apk.EXPECTED_APP_ID,
            '--expect-package-name', apk.EXPECTED_PACKAGE_NAME,
        ]

    def test_default_run_does_not_touch_external_directory(self) -> None:
        with patch.object(apk, '_validate_publish_dir', side_effect=lambda raw: self.external if raw else None) as validate:
            apk.main([])
            validate.assert_called_once_with(None)
        self.assertFalse(self.external.exists())

    def test_explicit_identity_allows_new_external_directory(self) -> None:
        (self.apk_dir / 'index.html').write_text('<html>stale payload</html>', encoding='utf-8')
        with patch.object(apk, '_validate_publish_dir', return_value=self.external):
            apk.main(self.external_args())
        self.assertTrue((self.external / 'index.html').is_file())
        loaded = apk._load_apk_manifest(self.external)
        self.assertEqual(loaded['plus']['distribute']['google']['versionCode'], 655)

    def test_mock_external_identity_is_rejected_before_any_replacement(self) -> None:
        self.external.mkdir(parents=True)
        foreign = manifest()
        foreign['id'] = 'appid=__UNI__MOCK'
        (self.external / 'manifest.json').write_text(json.dumps(foreign), encoding='utf-8')
        (self.external / 'splash.png').write_bytes(b'splash')
        (self.external / 'index.html').write_text('do not replace', encoding='utf-8')
        original_project = (self.apk_dir / 'index.html').read_bytes()
        with patch.object(apk, '_validate_publish_dir', return_value=self.external):
            with self.assertRaisesRegex(SystemExit, 'AppID'):
                apk.main(self.external_args())
        self.assertEqual((self.external / 'index.html').read_text(), 'do not replace')
        self.assertEqual((self.apk_dir / 'index.html').read_bytes(), original_project)
        self.assertFalse(self.release.exists())


if __name__ == '__main__':
    unittest.main()
