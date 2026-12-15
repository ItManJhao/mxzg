"""七日目标导出回归。用真实六张表逐项验算，通过内存副本验证异常配置，绝不回写工作簿。"""

import json
import unittest

from export_seven_day_target_rules import BOX, ICON, TASK, build_rules, load_sources, render


class SevenDayTargetExportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sources = load_sources()
        cls.config = build_rules(cls.sources)

    def with_change(self, table, index, **values):
        """只替换被测行，所有测试共享的原表始终保留原值。"""
        rows = self.sources[table].copy()
        rows[index] = dict(rows[index], **values)
        return build_rules({**self.sources, table: rows})

    def test_all_rounds_keep_source_prices_rewards_and_presentation(self):
        self.assertEqual(self.config, json.loads(render(self.config)))
        self.assertEqual("CNY", self.config["currency"])
        self.assertEqual(8, len(self.config["rounds"]))
        metrics = set()
        for group in self.config["rounds"]:
            tasks = group["tasks"]
            metrics.update(task["metric"] for task in tasks)
            self.assertEqual(119, len(tasks))
            self.assertEqual(105, sum(task["metric"] != "TOTAL_RECHARGE" for task in tasks))
            self.assertEqual(98, sum(task["kind"] == 1 for task in tasks))
            self.assertEqual(7, sum(task["kind"] == 2 and not task["diamondCost"] for task in tasks))
            self.assertEqual([20, 50, 70, 100], [box["requiredScore"] for box in group["boxes"]])
            self.assertEqual([row["icon"] for row in self.sources[ICON] if row["turns"] == group["roundId"]],
                             group["icons"])
            for task in tasks:
                row = self.sources[TASK][task["id"] - 1]
                cost = json.loads(row["cost"])
                self.assertEqual(cost[0]["item_num"] if cost else 0, task["diamondCost"])
                self.assertEqual(row["tag_lan"], task["tabTitleKey"])
                self.assertEqual(row["lang"], task["descKey"])
                self.assertEqual(json.loads(row["jump_info"])["event_arg"], task["jumpArg"])
            for table, rules in ((TASK, tasks), (BOX, group["boxes"])):
                for rule in rules:
                    row = self.sources[table][rule["id"] - 1]
                    plan = [{"itemId": item["item_type"], "quantity": item["item_num"]}
                            for item in json.loads(row["reward"])]
                    if rule["id"] == 951:
                        self.assertEqual([{"itemId": 10505009, "quantity": 50}], plan)
                        plan = [{"itemId": 20505009, "quantity": 50}]
                    self.assertEqual(plan, rule["rewards"])
        self.assertEqual(27, len(metrics))
        self.assertEqual([{"itemId": 2000004, "quantity": 1}], self.config["rounds"][0]["tasks"][83]["rewards"])
        self.assertEqual(1, self.config["rounds"][0]["tasks"][92]["target"])

    def test_correction_requires_exact_index_and_original_reward(self):
        with self.assertRaisesRegex(ValueError, "R954"):
            self.with_change(TASK, 950, idx=950)
        for item_id, quantity in ((10505009, 1), (20505009, 50), (10505009, 51)):
            with self.subTest(item_id=item_id, quantity=quantity), self.assertRaisesRegex(ValueError, "R954 idx951"):
                self.with_change(TASK, 950, reward=json.dumps([{"item_type": item_id, "item_num": quantity}]))
        with self.assertRaisesRegex(ValueError, "R87 idx84"):
            self.with_change(TASK, 83, reward='[{"item_type":2000003,"item_num":1}]')

    def test_rejects_whole_card_batches_everywhere_else(self):
        for table, index in ((TASK, 0), (TASK, 951), (BOX, 31)):
            for item in (10505009, 30404012):
                with self.subTest(table=table, index=index, item=item), self.assertRaisesRegex(ValueError, "批量整卡"):
                    self.with_change(table, index, reward=json.dumps([{"item_type": item, "item_num": 2}]))

    def test_invalid_rewards_and_prices_are_rejected(self):
        for raw in ("{}", "[]", '[{"item_type":900002,"item_num":false}]', '[{"item_type":900002,"item_num":0}]',
                    '[{"item_type":900002,"item_num":1},{"item_type":900002,"item_num":2}]'):
            with self.subTest(raw=raw), self.assertRaisesRegex(ValueError, "R4 idx1"):
                self.with_change(TASK, 0, reward=raw)
        for index, item, cost in ((0, 900002, 1), (14, 900002, 1), (15, 900002, 0), (16, 900001, 150)):
            with self.subTest(index=index), self.assertRaisesRegex(ValueError, "钻"):
                self.with_change(TASK, index, cost=json.dumps([{"item_type": item, "item_num": cost}]))

    def test_blocks_jpy_overlay_invalid_metrics_and_schedule_drift(self):
        for table, index, change, error in (
            (TASK, 83, {"task": '{"type":TOTAL_RECHARGE,"target":400000}'}, "CNY"),
            (TASK, 92, {"task": '{"type":INFINITE_LEVEL,"target":60}'}, "梦境"),
            (TASK, 3, {"task": '{"type":SUMMON,"condition":2,"target":10}'}, "条件"),
            (BOX, 31, {"task_num": 101}, "积分"),
            (ICON, 55, {"day": 6}, "展示"),
            ("promotioncontrol", 3, {"clean_time": 1}, "排期"),
            ("opencondition", 31, {"condition_value": 1}, "开放条件"),
        ):
            with self.subTest(table=table, index=index), self.assertRaisesRegex(ValueError, error):
                self.with_change(table, index, **change)

    def test_changed_effective_price_changes_version(self):
        config = self.with_change(TASK, 15, cost='[{"item_type":900002,"item_num":151}]')
        self.assertNotEqual(self.config["version"], config["version"])
        self.assertEqual(151, config["rounds"][0]["tasks"][15]["diamondCost"])


if __name__ == "__main__":
    unittest.main()
