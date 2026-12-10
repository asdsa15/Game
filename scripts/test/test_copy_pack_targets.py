# -*- coding: utf-8 -*-
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

from check_copy_pack import load_allowed_targets  # noqa: E402


class CopyPackTargetsTest(unittest.TestCase):
    def test_loads_all_22_targets_from_play_tabs(self) -> None:
        targets = load_allowed_targets()
        self.assertEqual(len(targets), 22)
        self.assertIn("play/trial/levels", targets)
        self.assertIn("play/nest/spirits", targets)
        self.assertIn("play/person/family", targets)

    def test_raises_on_missing_tab_defs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp) / "play-tabs.ts"
            bad.write_text("export const FOO = 1;\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                load_allowed_targets(bad)


if __name__ == "__main__":
    unittest.main()
