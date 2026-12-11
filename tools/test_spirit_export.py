"""精灵全阶规则导出回归，覆盖真实策划值、异常输入和两份生成产物。"""

import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import openpyxl
import export_spirit_rules as spirit


class SpiritExportTest(unittest.TestCase):
    """复用一次实际工作簿解析，坏配置测试只替换当次的输入行。"""

    @classmethod
    def setUpClass(cls):
        cls.tables = {name: spirit.source_rows(spirit.DEFAULT_SRC, name) for name in (
            "language", "runesability", "item", "runestype", "runescombine", "system", "heroskill", "runeskilltype")}

    def project(self, **overrides):
        with patch.object(spirit, "source_rows", side_effect=lambda _, name: overrides.get(name, self.tables[name])):
            return spirit.build_projection()

    def test_actual_projection_and_both_generated_outputs(self):
        """核对全阶配方，以及既有蓝紫精灵的随机区间和展示覆盖。"""
        projection = self.project()
        items = projection["items"]
        self.assertEqual([row["itemId"] for row in items], list(range(2000001, 2000007)))
        self.assertEqual([row["rare"] for row in items], list(range(1, 7)))
        self.assertEqual([row["skillMaximum"] for row in items], [0, 1, 1, 2, 2, 2])
        self.assertEqual([row["materialPoints"] for row in items], [6, 30, 150, 750, 3750, 18750])
        self.assertEqual([row["combineTarget"] for row in items], list(range(2000002, 2000007)) + [0])
        self.assertEqual([row["combineNeedPoints"] for row in items], [24, 120, 600, 3000, 15000, 0])
        self.assertEqual([row["combineGoldCost"] for row in items], [16000, 80000, 400000, 2000000, 10000000, 0])
        self.assertEqual(projection["refundItemId"], 901401)
        zero, blue, purple, fourth, fifth, sixth = items
        self.assertEqual(zero["skillCounts"], [dict(count=0, weight=10000)])
        self.assertEqual(zero["skillSlots"], [])
        self.assertEqual(blue["skillCounts"], [dict(count=1, weight=10000)])
        self.assertEqual(purple["skillCounts"], blue["skillCounts"])
        self.assertEqual(blue["skillSlots"], [[dict(level=1, weight=8000), dict(level=2, weight=2000)]])
        self.assertEqual(purple["skillSlots"], [[dict(level=1, weight=2000), dict(level=2, weight=8000)]])
        self.assertEqual(fourth["skillCounts"], [dict(count=1, weight=5000), dict(count=2, weight=5000)])
        self.assertEqual(fifth["skillSlots"][1], [dict(level=2, weight=9800), dict(level=3, weight=200)])
        self.assertEqual(sixth["skillSlots"][0], [dict(level=3, weight=10000)])
        self.assertEqual([sum(row["weight"] for row in projection["skills"] if row["level"] == level)
                          for level in (1, 2, 3)], [141, 233, 463])
        self.assertEqual([blue["abilities"][0]["description"], purple["abilities"][0]["description"]],
                         ["生命+1476", "生命+2952"])
        self.assertEqual(len({row["icon"] for row in projection["skills"]}), 147)
        display = spirit.build_display(projection)
        self.assertEqual([len(row["skills"]) for row in display["rows"]], [0, 98, 98, 147, 98, 98])
        self.assertNotIn("weight", display["rows"][1]["skills"][0])
        self.assertNotIn("skillCounts", display["rows"][1])
        self.assertEqual(json.loads(spirit.OUTPUT.read_text(encoding="utf-8")), projection)
        self.assertEqual(spirit.DISPLAY_OUTPUT.read_text(encoding="utf-8"), spirit.encode(display))

    def test_unmarked_weight_remains_available(self):
        """导出仍读取工作簿未标为客户端导出的权重列。"""
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory)
            book = openpyxl.Workbook()
            sheet = book.active
            sheet.title = "runeskilltype"
            fields = ["idx", "skill_id", "level", "chance"]
            sheet.append(fields)
            sheet.append([3, 3, 3, None])
            sheet.append(fields)
            sheet.append([100100, 150010001, 1, 17])
            book.save(source / "runeskilltype.xlsx")
            book.close()
            self.assertEqual(spirit.source_rows(source, "runeskilltype")[0]["chance"], 17)

    def test_skill_index_controls_order_and_bad_pools_fail(self):
        source = self.tables["runeskilltype"]
        actual = self.project(runeskilltype=list(reversed(source)))
        self.assertEqual([row["index"] for row in actual["skills"]], sorted(row["idx"] for row in source))
        with self.assertRaisesRegex(ValueError, "chance"):
            self.project(runeskilltype=[{**source[0], "chance": None}, *source[1:]])
        with self.assertRaisesRegex(ValueError, "重复"):
            self.project(runeskilltype=[*source, {**source[0], "idx": 1}])
        with self.assertRaisesRegex(ValueError, "总权重非法"):
            self.project(runeskilltype=[{**source[0], "chance": 100}, *source[1:]])
        with self.assertRaisesRegex(ValueError, "等级缺行"):
            self.project(runeskilltype=[row for row in source if row["level"] != 3])

    def test_missing_display_and_invalid_recipe_fail(self):
        hero_skill = next(row for row in self.tables["heroskill"] if row["type"] == 150010001 and row["level"] == 1)
        with self.assertRaisesRegex(ValueError, "显示语言缺失"):
            self.project(language=[row for row in self.tables["language"]
                                   if str(row["key"]) != str(hero_skill["lan_describe"])])
        source = self.tables["runescombine"]
        with self.assertRaisesRegex(ValueError, "目标未升一阶"):
            self.project(runescombine=[{**source[0], "combine_target": 2000003}, *source[1:]])
        with self.assertRaisesRegex(ValueError, "配方数量或覆盖范围"):
            self.project(runescombine=[*source, {**source[-1], "type": 2000006}])


if __name__ == "__main__":
    unittest.main()
