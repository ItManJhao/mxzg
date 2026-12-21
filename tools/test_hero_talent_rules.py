"""英雄天赋与技能店导出回归：在内存中破坏源数据，在临时目录检查漂移。"""

from copy import deepcopy
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import export_hero_talent_rules as rules


class TalentExportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        names = ("talent", "shoptalent", "shopcontrol", "system", "opencondition")
        cls.tables = {name: rules.rows(name) for name in names}

    def test_bad_source_is_rejected_before_generation(self):
        cases = [
            ("system", "key", "talent_unlock_star", {"value": "1_6;2_10"}),
            ("opencondition", "atom", "main_talent_shop", {"condition_value": 6}),
            ("talent", "idx", 1, {"idx": 2}),
            ("talent", "idx", 147, {"level": 4}),
            ("talent", "idx", 1, {"upgrade_need": '[{"item_type":920001,"item_num":1.0}]'}),
            ("talent", "idx", 2, {"forget_reward": '[{"item_type":920001,"item_num":1}]'}),
            ("talent", "idx", 3, {"forget_need": '[{"item_type":902063,"item_num":500}]'}),
            ("shoptalent", "idx", 81, {"chance": 250}),
            ("shoptalent", "idx", 91, {"buy_limit": 2}),
            ("shoptalent", "idx", 41, {"need_item": '[{"item_type":900002,"item_num":1280}]'}),
            ("shopcontrol", "idx", 101400, {"auto_refresh_mode": 1}),
            ("shopcontrol", "idx", 101400, {"daily_charge_refresh": 21}),
        ]
        for table, key, value, bad in cases:
            data = deepcopy(self.tables)
            next(row for row in data[table] if row[key] == value).update(bad)
            with self.subTest(table=table, bad=bad), patch.object(rules, "rows", data.__getitem__):
                with self.assertRaises(ValueError):
                    rules.project()

    def test_check_rejects_each_drift_without_writing(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(rules, "RULES", Path(directory)), \
                patch.object(rules, "rows", self.tables.__getitem__):
            with patch.object(sys, "argv", ["test", "--write"]):
                rules.main()
            with patch.object(sys, "argv", ["test", "--check"]):
                rules.main()
                for name in rules.project():
                    path = Path(directory) / name
                    original = path.read_bytes()
                    path.write_bytes(b"{}")
                    with self.assertRaises(SystemExit):
                        rules.main()
                    self.assertEqual(path.read_bytes(), b"{}")
                    path.write_bytes(original)


if __name__ == "__main__":
    unittest.main()
