"""英雄殿堂服务端规则。用 --write 从仓内三张表生成，默认或 --check 只校验漂移。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, read_book, write_json


SERVER = ROOT / "backend/src/main/resources/gameplay/hero-palace-rules.json"


def rows(table, sheet_name):
    """按精确表名取数，避免错把 heropalace 工作簿中的其他页当作主表。"""
    sheets = read_book(DEFAULT_SRC / f"{table}.xlsx")
    [sheet] = [entry for entry in sheets if entry["sheet"] == sheet_name]
    return sheet["rows"]


def reward(raw, expected_id, expected_count):
    """单档只能发放一项，拒绝静默丢弃额外的道具或奖励条件。"""
    items = json.loads(raw)
    if items != [{"item_type": expected_id, "item_num": expected_count}] or any(
            type(value) is not int for value in items[0].values()):
        raise ValueError(f"英雄殿堂奖励应为 {expected_id} × {expected_count}，实际为 {raw}")
    return {"itemId": items[0]["item_type"], "quantity": items[0]["item_num"]}


def project():
    """按榜号、名次确定输出顺序，每榜三档共享同一套入榜条件和公告。"""
    [gate] = [r for r in rows("opencondition", "opencondition") if r["atom"] == "main_hero_palace"]
    [system] = [r for r in rows("system", "system") if r["key"] == "hero_palace_like_reward"]
    if (gate["condition_type"], gate["condition_value"]) != (1, 20):
        raise ValueError("英雄殿堂开放条件应为角色 20 级")
    tiers = rows("heropalace", "promotioncombine")
    if len(tiers) != 18:
        raise ValueError("英雄殿堂应有 6 榜各 3 档")
    palaces = []
    for kind in range(1, 7):
        ranks = sorted((r for r in tiers if r["type"] == kind), key=lambda r: r["rank"])
        if [r["rank"] for r in ranks] != [1, 2, 3]:
            raise ValueError(f"英雄殿堂 {kind} 榜名次缺失或重复")
        rewards = []
        for row in ranks:
            rank = row["rank"]
            expected = (kind * 10 + rank, kind if kind < 6 else 0, 10, 1 if kind < 6 else 6, 180 + kind)
            if (row["idx"], row["elem"], row["star"], row["num"], row["notice"]) != expected:
                raise ValueError(f"英雄殿堂 {kind} 榜第 {rank} 名条件或公告无效")
            item_id = 1005014 + (kind - 1) * 3 + rank - 1
            rewards.append({"rankNo": rank, **reward(row["reward"], item_id, 1)})
        first = ranks[0]
        palaces.append({
            "palaceType": first["type"], "element": first["elem"], "requiredStar": first["star"],
            "heroCount": first["num"], "noticeId": first["notice"], "rewards": rewards,
        })
    return {
        "requiredLevel": gate["condition_value"],
        "worshipReward": reward(system["value"], 900001, 30000),
        "palaces": palaces,
    }


def main():
    """仅 --write 落盘，统一检查入口只读比对。"""
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules = project()
    if args.write:
        write_json(SERVER, rules, indent=2)
    elif not SERVER.is_file() or SERVER.read_text(encoding="utf-8") != json_content(rules, indent=2):
        raise SystemExit(f"{SERVER} 已过期，请运行 tools/export_hero_palace_rules.py --write")
    print("英雄殿堂规则核对通过，20 级开放，6 榜 18 档，膜拜奖励 30,000 金币")


if __name__ == "__main__":
    main()
