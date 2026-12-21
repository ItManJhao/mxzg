"""从仓内五张工作簿导出英雄天赋与技能店规则。仅 --write 写入，默认检查漂移。"""

import argparse
from collections import Counter
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, read_book, write_json


RULES = ROOT / "backend/src/main/resources/gameplay"
MANA = 901401
DIAMONDS = 900002


def rows(table):
    [sheet] = [s for s in read_book(DEFAULT_SRC / f"{table}.xlsx") if s["sheet"] == table]
    return sheet["rows"]


def indexed(table, count):
    data = rows(table)
    if len(data) != count or any(type(row.get("idx")) is not int for row in data):
        raise ValueError(f"{table} 应有 {count} 条整数编号记录")
    data.sort(key=lambda row: row["idx"])
    if [row["idx"] for row in data] != list(range(1, count + 1)):
        raise ValueError(f"{table} 编号须连续且唯一")
    return data


def check(row, **expected):
    for key, value in expected.items():
        if type(row[key]) is not type(value) or row[key] != value:
            raise ValueError(f"{row.get('idx', '')} {key} 应为 {value}，实际为 {row[key]}")


def unique_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError(f"道具字段重复：{pairs}")
    return result


def items(raw, *expected):
    """检查完整消耗或返还，拒绝浮点、额外条目和未知道具。"""
    data = json.loads(raw, object_pairs_hook=unique_object)
    wanted = [{"item_type": key, "item_num": quantity} for key, quantity in expected]
    if json.dumps(data, sort_keys=True) != json.dumps(wanted, sort_keys=True):
        raise ValueError(f"道具应为 {wanted}，实际为 {data}")
    return [{"itemId": row["item_type"], "quantity": row["item_num"]} for row in data]


def talent(row):
    """只导出学习与遗忘计费。属性 130 的 add_combat 不进入英雄属性和战斗。"""
    family, grade = divmod(row["idx"] - 1, 3)
    check(row, skill_type=150010001 + 10000 * family, level=grade + 1)
    cost = [(920001 + family, (1, 3, 5)[grade])]
    if grade:
        cost.append((MANA, 10000 * grade))
    upgrade = items(row["upgrade_need"], *cost)
    [forget] = items(row["forget_need"], (DIAMONDS, (100, 200, 500)[grade]))
    [refund] = items(row["forget_reward"], (MANA, (1375, 10500, 28500)[grade]))
    return {
        "skillType": row["skill_type"], "level": row["level"],
        "stoneItemId": upgrade[0]["itemId"], "stoneCount": upgrade[0]["quantity"],
        "manaCost": upgrade[1]["quantity"] if grade else 0,
        "diamondCost": forget["quantity"], "manaRefund": refund["quantity"],
    }


def offer(row):
    """一枚魔石对应两行独立候选，钻石折扣为展示标记，结算直接取 need_item。"""
    index = row["idx"]
    mana = index <= 40 or 81 <= index <= 89
    offset = 0 if index <= 40 else 40 if index <= 89 else 49
    check(row, buy_limit=1, discount=100 if mana else 80)
    [stone] = items(row["item_type"], (920000 + index - offset, 1))
    [price] = items(row["need_item"], (MANA, 2500) if mana else (DIAMONDS, 1600))
    if type(row["chance"]) is not int:
        raise ValueError(f"技能店 {index} 权重应为整数")
    return {
        "configId": index, **stone, "price": price, "discount": row["discount"],
        "weight": row["chance"], "buyLimit": row["buy_limit"],
    }


def project():
    [unlock] = [r for r in rows("system") if r["key"] == "talent_unlock_star"]
    check(unlock, value="1_6;2_11")
    [gate] = [r for r in rows("opencondition") if r["atom"] == "main_talent_shop"]
    check(gate, condition_type=1, condition_value=1, world_level=1)
    [shop] = [r for r in rows("shopcontrol") if r["idx"] == 101400]
    check(shop, idx=101400, shop_type="talent", goods_limit=6, auto_refresh_mode=4,
          auto_goods_refresh=0, auto_limits_refresh=0, manual_refresh_mode=1,
          manual_goods_refresh=1, manual_limit_refresh=1, zero_free_refresh=0,
          daily_free_refresh=0, max_refresh_count=3, free_refresh_time=28800,
          daily_charge_refresh=20, cost_item=MANA)
    [refresh] = items(shop["charge_item_cost"], (MANA, 200))
    offers = [offer(row) for row in indexed("shoptalent", 98)]
    if Counter(o["weight"] for o in offers) != {125: 5, 250: 20, 500: 53, 1000: 20}:
        raise ValueError("技能店权重分布错误")
    for index, item in enumerate(offers[:40]):
        if item["weight"] != 2 * offers[index + 40]["weight"]:
            raise ValueError(f"技能店 {index + 1} 双价行权重不匹配")
    if any(o["weight"] != 500 for o in offers[80:]):
        raise ValueError("技能店新增九种魔石双价权重错误")
    return {
        "hero-talent-rules.json": {
            "unlockStars": [int(pair.split("_")[1]) for pair in unlock["value"].split(";")],
            "entries": [talent(r) for r in indexed("talent", 147)],
        },
        "talent-shop-rules.json": {
            "shopType": shop["idx"], "requiredLevel": gate["condition_value"],
            "shelfSize": shop["goods_limit"], "autoRefreshMode": shop["auto_refresh_mode"],
            "freeRefreshLimit": shop["max_refresh_count"], "freeRefreshSeconds": shop["free_refresh_time"],
            "paidRefreshLimit": shop["daily_charge_refresh"], "paidRefreshCost": refresh,
            "offers": offers,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for name, data in project().items():
        path = RULES / name
        if args.write:
            write_json(path, data, indent=2)
        elif not path.is_file() or path.read_text(encoding="utf-8") != json_content(data, indent=2):
            raise SystemExit(f"{path} 已过期，请运行 tools/export_hero_talent_rules.py --write")
    print("英雄天赋 49×3、6/11 星双槽、技能店 98 行权重 52125 与六格刷新规则核对通过")


if __name__ == "__main__":
    main()
