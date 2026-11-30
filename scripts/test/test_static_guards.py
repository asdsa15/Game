from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('check_time', ROOT / 'tools' / 'check_time.py')
assert SPEC and SPEC.loader
check_time = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(check_time)


class ActionBudgetGuardTests(unittest.TestCase):
    def test_collects_existing_assignment_styles_and_resolves_aliases(self) -> None:
        source = '''
function helper() { advanceXun(1); }
ACT.alias = helper;
ACT.legacy = function () { advanceMonth(); };
ACT.expression = () => advanceXun(1);
EXT_ACT['bracket'] = () => { render(); };
'''
        actions = check_time.collect_actions(source)
        self.assertEqual(len(actions), 4)
        self.assertEqual({action['name'] for action in actions}, {'alias', 'legacy', 'expression', 'bracket'})
        paid, free, unknown, unresolved = check_time.classify(actions, {'bracket'})
        self.assertEqual({action['name'] for action in paid}, {'alias', 'legacy', 'expression'})
        self.assertEqual([action['name'] for action in free], ['bracket'])
        self.assertEqual(unknown, [])
        self.assertEqual(unresolved, [])

    def test_comments_do_not_count_as_time_advance(self) -> None:
        source = 'ACT.free = () => { /* advanceXun(1); */ render(); };'
        action = check_time.collect_actions(check_time.strip_comments(source))[0]
        self.assertFalse(check_time.ADVANCE.search(action['body']))

    def test_unclassified_action_is_reported(self) -> None:
        action = check_time.collect_actions('ACT.unclassified = () => { mutate(); };')[0]
        paid, free, unknown, unresolved = check_time.classify([action], set())
        self.assertEqual(paid, [])
        self.assertEqual(free, [])
        self.assertEqual([item['name'] for item in unknown], ['unclassified'])
        self.assertEqual(unresolved, [])

    def test_wildcard_exemption_is_rejected(self) -> None:
        with self.assertRaisesRegex(ValueError, '不允许通配动作名'):
            check_time.doc_names('| 面板 | `open*` |')

    def test_comment_stripping_preserves_source_lines(self) -> None:
        source = '/* first\n second\n */\nACT.action = () => {};'
        action = check_time.collect_actions(check_time.strip_comments(source))[0]
        self.assertEqual(action['line'], 4)


if __name__ == '__main__':
    unittest.main()
