"""核验神装升星投影的源表消耗、封顶和目标词条，入口为 unittest。"""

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

    def test_client_preview_uses_same_rules_and_catalog_only_displays_rare_equipment(self):
        _, client = shop_projection()
        self.assertEqual(self.upgrade, client["upgrade"])
        self.assertEqual(240, len(client["equipment"]))
        self.assertTrue(all(self.definitions[row["templateId"]]["quality"] == 4 for row in client["equipment"]))


if __name__ == "__main__":
    unittest.main()
