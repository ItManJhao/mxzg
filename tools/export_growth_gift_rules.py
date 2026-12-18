"""按 43A 从同源成长礼包表导出 CNY 分门槛、钻购礼包和至尊月卡额外日奖。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, read_book, write_json

OUTPUT = ROOT / "backend/src/main/resources/gameplay/growth-gift-rules.json"
NEED = (0, 99, 499, 1500, 3000, 5000, 7800, 11000, 15000, 25000,
        30000, 45000, 78000, 110000, 150000, 250000, 500000, 780000, 1150000, 1500000)
SHOW = (0,) * 15 + (150000,) * 2 + (500000,) * 3
COST = (0, 238, 588, 888, 1588, 2088, 2288, 3188, 3888, 4188,
        4688, 5388, 6888, 8888, 12880, 15880, 18880, 20880, 22880, 23880)


def items(raw):
    """同物品可分多行展示，由发奖服务统一合并数量。"""
    entries = json.loads(raw)
    if not isinstance(entries, list):
        raise ValueError(f"成长礼包物品列必须是数组 {raw}")
    result = []
    for entry in entries:
        item, count = entry["item_type"], entry["item_num"]
        if type(item) is not int or item <= 0 or type(count) is not int or count <= 0:
            raise ValueError(f"成长礼包物品编号与数量必须为正整数 {entry}")
        result.append({"itemId": item, "quantity": count})
    return result


def project(source=DEFAULT_SRC):
    """当前表的价格和两套奖励与日服逐项相同，充值与可见门槛沿用旧表分值。"""
    [sheet] = [book for book in read_book(source / "growthgift.xlsx") if book["sheet"] == "clandonate"]
    rows = sheet["rows"]
    if len(rows) != len(NEED):
        raise ValueError("成长礼包应有 0–19 共 20 档")
    tiers = []
    for tier, row in enumerate(rows):
        actual = row["idx"], row["need_recharge"], row["show_need_recharge"]
        if any(type(v) is not int for v in actual) or actual != (tier, NEED[tier], SHOW[tier]):
            raise ValueError(f"成长礼包 {tier} 档编号或分门槛与 43A 不符")
        cost = items(row["pack_cost"])
        pack = items(row["gem_pack"])
        daily = items(row["gift_every_day"])
        if tier == 0:
            if cost or pack or daily != [{"itemId": 900002, "quantity": 20}, {"itemId": 900701, "quantity": 1}]:
                raise ValueError("成长礼包 0 档仅发放指定日奖")
        elif cost != [{"itemId": 900002, "quantity": COST[tier]}] or not pack or not daily:
            raise ValueError(f"成长礼包 {tier} 档价格或奖励无效")
        tiers.append({
            "tierId": tier,
            "needRecharge": row["need_recharge"],
            "showNeedRecharge": row["show_need_recharge"],
            "packCost": cost[0]["quantity"] if cost else 0,
            "gemPack": pack,
            "dailyRewards": daily,
        })
    return {"tiers": tiers}


def main():
    """默认只读核对版本库产物，只有显式 --write 更新服务端配置。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    payload = project()
    if args.write:
        write_json(OUTPUT, payload, indent=2)
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != json_content(payload, indent=2):
        raise SystemExit("成长礼包规则存在漂移，请运行 tools/export_growth_gift_rules.py --write")
    print("成长礼包 101 规则一致，19 档钻购礼包、20 档每日额外奖")


if __name__ == "__main__":
    main()
