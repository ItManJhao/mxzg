"""留存规则导出器单元测试，核对错误定位、整卡告警与人民币分门槛。"""

import unittest
import warnings

from export_commerce_retention_rules import rewards, thresholds, unlock_levels


class RetentionExportTest(unittest.TestCase):
    def test_invalid_rewards_identify_source_cell(self):
        for raw in (None, "not json", "[]", "{}", "[1]", '[{"item_type":1}]',
                    '[{"item_type":true,"item_num":1}]', '[{"item_type":2,"item_num":1}]',
                    '[{"item_type":1,"item_num":false}]', '[{"item_type":1,"item_num":0}]',
                    '[{"item_type":1,"item_num":1.5}]', '[{"item_type":1,"item_num":9223372036854775808}]',
                    '[{"item_type":1,"item_num":1},{"item_type":1,"item_num":2}]'):
            with self.subTest(raw=raw), self.assertRaisesRegex(ValueError, "sign.xlsx!E375"):
                rewards(raw, "sign.xlsx!E375", {1: 6})

    def test_warns_for_bulk_heroes_without_replacing_items_or_flagging_fragments(self):
        raw = '[{"item_type":10505009,"item_num":50},{"item_type":20505009,"item_num":50}]'
        with warnings.catch_warnings(record=True) as found:
            warnings.simplefilter("always")
            plan = rewards(raw, "sign.xlsx!E4", {10505009: 7, 20505009: 6})
        self.assertEqual(1, len(found))
        self.assertIn("sign.xlsx!E4", str(found[0].message))
        self.assertIn("10505009×50", str(found[0].message))
        self.assertEqual([{"itemId": 10505009, "quantity": 50}, {"itemId": 20505009, "quantity": 50}], plan)

    def test_rejects_wrong_amount_or_unit_and_duplicate_key(self):
        low = {"key": "recharge_days_at_least_rmb", "value": 99, "remark": "单位：分"}
        high = {"key": "higher_recharge_days_at_least_rmb", "value": 1499, "remark": "单位：分"}
        self.assertEqual({"RECHARGE_DAYS_LOW": 99, "RECHARGE_DAYS_HIGH": 1499}, thresholds([low, high]))
        for rows in ([low, dict(high, value=184000)], [dict(low, remark="单位：元"), high],
                     [low, high, high], [low]):
            with self.subTest(rows=rows), self.assertRaisesRegex(ValueError, "system.xlsx"):
                thresholds(rows)

    def test_rejects_reuse_of_low_track_gate_for_high_track(self):
        gates = [{"atom": atom, "open": 5, "condition_type": 1, "condition_value": level, "world_level": 1}
                 for atom, level in (("act_sevent_day_gift", 7), ("act_sign_in", 6),
                                     ("act_recharge_day_reward", 6), ("act_recharge_day_reward", 13))]
        with self.assertRaisesRegex(ValueError, "act_recharge_day_reward"):
            unlock_levels(gates)


if __name__ == "__main__":
    unittest.main()
