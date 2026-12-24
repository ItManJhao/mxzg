"""诸神遗迹源表与双端产物专项。反例只在内存改写，避免改动生效工作簿。"""

import copy
import json
import unittest
from unittest.mock import patch

import export_god_relic_rules as relic


class GodRelicRuleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = relic.project()

    def test_outputs(self):
        self.assertEqual(relic.OUTPUT.read_bytes(), relic.CLIENT.read_bytes())
        self.assertEqual(json.loads(relic.OUTPUT.read_text("utf-8")), self.data)
        self.assertEqual(relic.ROSTER.read_text("utf-8"), relic.roster(self.data))

    def test_all_guards_and_chests(self):
        rows = self.data["missions"]
        self.assertEqual(len(rows), 360)
        self.assertEqual(sum(len(row["guards"]) == 6 for row in rows), 324)
        self.assertEqual(sum(len(row["guards"]) == 12 for row in rows), 36)
        self.assertEqual({g["idx"] for m in rows for g in m["guards"]}, set(range(1, 2377)))
        self.assertEqual({t for m in rows for t in m["targets"]}, {*range(1, 14), *range(28, 34)})
        self.assertEqual(len(self.data["targets"]), 34)
        self.assertEqual(len(self.data["chests"]), 108)
        self.assertEqual(self.data["unlockStars"], [0, 0, 0, *range(60, 701, 20)])
        for row in rows:
            for key in ("firstReward", "reward"):
                coins = [item["quantity"] for item in row[key] if item["itemId"] == 901812]
                self.assertEqual(len(coins), 1)
                self.assertGreater(coins[0], 0)

    def test_guard_duplicates_and_missing_rows(self):
        guards = relic.rows(relic.DEFAULT_SRC, "godreliclevel")
        for mutation in ({"pos": guards[1]["pos"]}, {"hero_type": 999}, {"team": 2}, {"attr": "[]"}):
            invalid = [{**guards[0], **mutation}, *guards[1:]]
            with self.subTest(mutation=mutation), patch.object(relic, "rows", return_value=invalid):
                with self.assertRaises(ValueError):
                    relic.guards(relic.DEFAULT_SRC)
        with patch.object(relic, "rows", return_value=guards[:-1]), self.assertRaises(ValueError):
            relic.guards(relic.DEFAULT_SRC)

    def test_bad_target_or_reward(self):
        rules = copy.deepcopy(relic.rows(relic.DEFAULT_SRC, "godrelictarget"))
        rules[1]["target"] = '{"type":"HP_RATE_MORE","condition1":4900}'
        with patch.object(relic, "rows", return_value=rules), self.assertRaises(ValueError):
            relic.targets(relic.DEFAULT_SRC)
        for invalid in ('[]', '[{"item_type":901812,"item_num":0}]', '[{"item_type":901814,"item_num":1}]',
                        '[{"item_type":901812,"item_num":1,"item_num":2}]'):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                relic.rewards(invalid, {901812})


if __name__ == "__main__":
    unittest.main()
