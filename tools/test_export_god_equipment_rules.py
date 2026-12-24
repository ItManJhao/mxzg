"""核验神装升星、洗炼与回收投影的源表消耗、封顶和目标词条，入口为 unittest。"""

import unittest
from copy import deepcopy

from export_god_equipment_rules import rows, upgrade_projection, validate_upgrades
from export_god_equipment_shop import project as shop_projection


class GodEquipmentExportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.upgrade = upgrade_projection(rows("godequipment"))
        cls.definitions = {row["templateId"]: row for row in cls.upgrade["definitions"]}

    def test_source_costs_and_terminal_templates(self):
        self.assertEqual(720, len(self.definitions))
        self.assertEqual(576, sum(row["combineTarget"] != 0 for row in self.definitions.values()))
        self.assertEqual(1052110, self.definitions[1042110]["combineTarget"])
        self.assertEqual(
            [{"itemId": 901813, "quantity": 12}, {"itemId": 901816, "quantity": 80}],
            self.definitions[1042110]["upStarCost"],
        )
        self.assertTrue(all(row["combineTarget"] == 0 for row in self.definitions.values() if row["star"] == 5))

    def test_rejects_missing_target_mismatched_quality_and_uncovered_affix(self):
        modifiers = self.upgrade["modifiers"]
        for invalid_target in (9999999, 1051101):
            with self.subTest(target=invalid_target):
                invalid = deepcopy(self.definitions)
                invalid[1040101]["combineTarget"] = invalid_target
                with self.assertRaisesRegex(ValueError, "1040101"):
                    validate_upgrades(invalid.values(), modifiers)

        without_target_affix = [row for row in modifiers
                                if (row["slot"], row["star"], row["type"], row["level"]) != (1, 2, 220, 1)]
        with self.assertRaisesRegex(ValueError, "1040101 -> 1050101"):
            validate_upgrades(self.definitions.values(), without_target_affix)

    def test_wash_and_recycle_projection(self):
        fees = self.upgrade["washLockCosts"]
        self.assertEqual([[], [50], [200]], [[line["quantity"] for line in cost] for cost in fees])
        self.assertEqual([[1, 25000], [2, 50000], [4, 100000]],
                         [[item["quantity"] for item in row["washCost"]] for row in self.upgrade["qualities"]])
        groups = set()
        for row in self.definitions.values():
            self.assertTrue(row["recoverReward"])
            self.assertFalse(any(item["itemId"] == 901812 for item in row["recoverReward"]))
            groups.add((row["quality"], row["star"], tuple(
                (item["itemId"], item["quantity"]) for item in row["recoverReward"])))
        self.assertEqual(45, len(groups))

    def test_rejects_unknown_refund_and_missing_or_duplicate_level(self):
        from export_god_equipment_rules import validate_wash, item_amounts
        with self.assertRaises(ValueError):
            item_amounts('[{"item_type":901812,"item_num":1}]', {901813, 901814, 901816}, "回收")
        for replacement in [[], [self.upgrade["modifiers"][0]]]:
            invalid = dict(self.upgrade, modifiers=self.upgrade["modifiers"][:-1] + replacement)
            with self.assertRaises(ValueError):
                validate_wash(invalid, rows("godequipmentrandomabilitytype"))

    def test_client_preview_uses_same_rules_and_catalog_only_displays_rare_equipment(self):
        _, client = shop_projection()
        self.assertEqual(self.upgrade, client["upgrade"])
        self.assertEqual(240, len(client["equipment"]))
        self.assertTrue(all(self.definitions[row["templateId"]]["quality"] == 4 for row in client["equipment"]))


if __name__ == "__main__":
    unittest.main()
