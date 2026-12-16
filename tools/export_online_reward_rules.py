"""在线奖励同源导出。客户端保留旧表，服务端使用逐档累加的在线秒数和单项奖励。"""

import argparse
import json

from export_gameconfig import DEFAULT_OUT, DEFAULT_SRC, PRIMARY_NOTE, ROOT, json_content, pick_primary, read_book, write_table


TABLE = "promotiononlinereward"
SOURCE = DEFAULT_SRC / (TABLE + ".xlsx")
SERVER = ROOT / "backend/src/main/resources/gameplay/online-reward-rules.json"


def build_tiers(rows: list[dict]) -> list[dict]:
    """按源表顺序累计，拒绝错序、非正增量及不能无损映射为一档一奖的数据。"""
    if [row["idx"] for row in rows] != list(range(100100, 101201, 100)):
        raise ValueError("在线奖励应为连续 12 档 100100–101200")
    tiers = []
    seconds = 0
    for row in rows:
        tier_id = row["idx"]
        rewards = json.loads(row["reward"])
        if len(rewards) != 1 or rewards[0].keys() != {"item_type", "item_num"}:
            raise ValueError(f"在线奖励 {tier_id} 必须只有一项奖励")
        item_id, count = rewards[0]["item_type"], rewards[0]["item_num"]
        if any(type(n) is not int or n <= 0 for n in (row["time"], item_id, count)) or row["once_again"] not in (0, 1):
            raise ValueError(f"在线奖励 {tier_id} 时间、奖励或二领标记无效")
        seconds += row["time"]
        tiers.append({
            "tierId": tier_id, "incrementSeconds": row["time"], "requiredSeconds": seconds,
            "rewardItemId": item_id, "rewardCount": count, "doubleEligible": row["once_again"] == 1,
        })
    return tiers


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    sheet = pick_primary(TABLE, read_book(SOURCE))
    rows = sheet["rows"]
    tiers = build_tiers(rows)
    note = PRIMARY_NOTE % (SOURCE.name, sheet["sheet"])
    server = json_content({"tiers": tiers}, indent=2)
    if args.write:
        SERVER.write_text(server, encoding="utf-8", newline="\n")
        write_table(DEFAULT_OUT, TABLE, note, rows)
    else:
        client = json_content({"table": TABLE, "note": note, "rows": rows})
        for path, content in ((SERVER, server), (DEFAULT_OUT / (TABLE + ".json"), client)):
            if not path.is_file() or path.read_text(encoding="utf-8") != content:
                raise SystemExit(f"{path} 已过期，请运行 tools/export_online_reward_rules.py --write")
    print(f"在线奖励双端规则：{len(tiers)} 档，累计阈值 {tiers[-1]['requiredSeconds']} 秒")


if __name__ == "__main__":
    main()
