"""召唤祈愿同源导出。服务端保留奖组原始顺序，客户端按碎片合并概率分子。"""

import argparse
import json

from export_gameconfig import DEFAULT_OUT, DEFAULT_SRC, ROOT, json_content, pick_primary, read_book, write_json, write_table


TABLE = "heroprayer"
NOTE = "exported from config/gameconfig/system.xlsx and rewardgroup.xlsx; merged weights by fragment."
SERVER = ROOT / "backend/src/main/resources/gameplay/hero-prayer-rules.json"


def rows(src, table):
    return pick_primary(table, read_book(src / (table + ".xlsx")))["rows"]


def project(src=DEFAULT_SRC):
    """仅处理火、水、木三个祈愿奖组。保留零权重条目，不能把同一物品的第二行覆盖掉。"""
    system = {row["key"]: row["value"] for row in rows(src, "system")}
    cost = system["adv_summon_wish_time"]
    days = system["hero_prayer_duration"]
    if (cost, days) != (30, 30):
        raise ValueError("祈愿规则应为 30 点、30 天")
    groups = rows(src, "rewardgroup")
    pools, previews = [], []
    for element, name in enumerate(("fire", "water", "wood"), 1):
        group = system[f"adv_wish_{name}_reward_type"]
        entries, weights = [], {}
        for row in groups:
            if row["group_id"] != group:
                continue
            [reward] = json.loads(row["item"])
            item, weight = reward["item_type"], row["weight"]
            if (type(item) is not int or item <= 0 or reward["item_num"] != 50
                    or type(weight) is not int or weight < 0):
                raise ValueError(f"祈愿碎片数量或权重无效：{row['idx']}")
            entries.append({"itemId": item, "quantity": 50, "weight": weight})
            weights[item] = weights.get(item, 0) + weight
        total = sum(weights.values())
        if group != 1050 + element or total != (355, 321, 375)[element - 1]:
            raise ValueError(f"祈愿奖组或分母错误：{group}/{total}")
        pool = {"element": element, "groupId": group, "totalWeight": total}
        pools.append({**pool, "entries": entries})
        previews.append({**pool, "entries": [
            {"itemId": item, "quantity": 50, "weight": weight} for item, weight in weights.items()
        ]})
    return {"cost": cost, "durationDays": days, "pools": pools}, previews


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules, previews = project()
    if args.write:
        write_json(SERVER, rules, indent=2)
        write_table(DEFAULT_OUT, TABLE, NOTE, previews)
    else:
        client = json_content({"table": TABLE, "note": NOTE, "rows": previews})
        for path, expected in ((SERVER, json_content(rules, indent=2)), (DEFAULT_OUT / (TABLE + ".json"), client)):
            if not path.is_file() or path.read_text(encoding="utf-8") != expected:
                raise SystemExit(f"{path} 已过期，请运行 tools/export_hero_prayer_rules.py --write")
    print("召唤祈愿火、水、木三池分母：", [pool["totalWeight"] for pool in previews])


if __name__ == "__main__":
    main()
