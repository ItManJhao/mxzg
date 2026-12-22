"""月神庇护所规则导出回归。破坏内存中的源数据，核对拒绝漂移且不覆盖现有文件。"""

from copy import deepcopy
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import export_shelter_rules as rules


class ShelterExportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tables = {name: rules.rows(name) for name in (
            "shelterlevel", "shelterevent", "sheltereventbuff", "sheltereventgold", "sheltereventstone",
            "sheltereventitem", "sheltereventfreebox", "sheltereventkeybox", "shelterkillreward",
            "sheltershopprize", "opencondition", "system")}

    def test_effective_tables_only_and_check_does_not_rewrite(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(rules, "OUTPUT", Path(folder) / "shelter.json"), \
                patch.object(rules, "rows", self.tables.__getitem__):
            with patch.object(sys, "argv", ["test", "--write"]):
                rules.main()
            with patch.object(sys, "argv", ["test", "--check"]):
                rules.main()
                rules.OUTPUT.write_bytes(b"{}")
                with self.assertRaises(SystemExit):
                    rules.main()
                self.assertEqual(b"{}", rules.OUTPUT.read_bytes())

    def test_bad_workbook_is_rejected(self):
        cases = [
            ("opencondition", "main_dungeon", {"condition_value": 49}),
            ("system", "shelter_last_day", {"value": 3}),
            ("shelterlevel", 1, {"idx": 2}),
            ("shelterlevel", 500, {"equipment": "[1]"}),
            ("shelterlevel", 501, {"attr": self.tables["shelterlevel"][499]["attr"]}),
            ("shelterlevel", 1000, {"hero_type": 99999999}),
            ("shelterlevel", 1000, {"hero_star": 12.5}),
            ("shelterlevel", 1000, {"hero_level": 0}),
            ("shelterevent", 104, {"max_each_level": 2}),
            ("shelterevent", 105, {"chance": 1}),
            ("shelterevent", 115, {"guarantee_times": 1}),
            ("sheltereventgold", 100100, {"add": '[{"item_type":900001,"item_num":500.0}]'}),
            ("sheltereventstone", 100100, {"reward": "[]"}),
            ("sheltereventitem", 100200, {"event_id": 107}),
            ("sheltereventkeybox", 100300, {"chance": 500}),
            ("sheltereventfreebox", 100100, {"chance": 10}),
            ("sheltereventbuff", 2, {"effect": '[{"attr":201,"value":51}]'}),
            ("shelterkillreward", 100500, {"win_times": 25}),
            ("sheltershopprize", 1, {"cost": '[{"item_type":900002,"item_num":-1}]'}),
            ("sheltershopprize", 2, {"item": '[{"item_type":901401,"item_num":1,"item_num":200}]'}),
            ("sheltershopprize", 22, {"discount": 101}),
        ]
        for table, key, bad in cases:
            data = dict(self.tables)
            data[table] = deepcopy(data[table])
            field = {"system": "key", "opencondition": "atom"}.get(table, "idx")
            next(row for row in data[table] if row[field] == key).update(bad)
            with self.subTest(table=table, key=key, bad=bad), patch.object(rules, "rows", data.__getitem__):
                with self.assertRaises(ValueError):
                    rules.project()


if __name__ == "__main__":
    unittest.main()
