"""将公会副本首领目录、排行奖和次数购买表投影给服务端。

前端战报名册只包含完成验证的挑战区间，首领列表继续读取完整目录。
"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, loose_rows


TARGET = ROOT / "backend/src/main/resources/gameplay/guild-dungeon-rules.json"
CLIENT_ROSTERS = ROOT / "client/assets/scripts/game/config/GuildDungeonReplayRoster.generated.ts"
LAST_CHALLENGE = 220


def rows(table):
    """读取项目版本库中同名的策划工作表。"""
    return loose_rows(DEFAULT_SRC / f"{table}.xlsx", table)


def rewards(raw):
    """将正整数且不重复的奖励投影为共享发奖使用的格式。"""
    original = json.loads(raw)
    projected = [{"itemId": value["item_type"], "quantity": value["item_num"]} for value in original]
    if not projected or any(type(val) is not int or val < 1 for row in projected for val in row.values()):
        raise ValueError("公会副本奖励缺少有效配置")
    if len({row["itemId"] for row in projected}) != len(projected):
        raise ValueError("公会副本奖励物品编号重复")
    return projected


def experience(raw):
    """公会经验只投影到账面经验，交给公会等级事务，避免写成普通背包物品。"""
    reward = rewards(raw)
    if len(reward) != 1 or reward[0]["itemId"] != 900004:
        raise ValueError("公会副本经验物品已变化")
    return reward[0]["quantity"]


def project():
    """保留完整首领目录和每关排名区间，费用按下一次购买序号排列。"""
    settings = {row["key"]: row["value"] for row in rows("system") if "value" in row}
    configured_bosses = sorted(rows("clanboss"), key=lambda row: row["boss"])
    if [row["boss"] for row in configured_bosses] != list(range(1, len(configured_bosses) + 1)):
        raise ValueError("公会副本首领编号不连续")
    if not 0 < LAST_CHALLENGE <= len(configured_bosses):
        raise ValueError("公会副本挑战上限超出首领目录")
    rank_by_boss = {}
    for prize in sorted(rows("clanbossrankreward"), key=lambda item: (item["boss_id"], item["rank_low"])):
        tier = {"first": prize["rank_low"], "last": prize["rank_up"], "rewards": rewards(prize["rank_reward"])}
        rank_by_boss.setdefault(prize["boss_id"], []).append(tier)
    bosses = []
    for row in configured_bosses:
        if json.loads(row["equipment"]) or json.loads(row["runes"]):
            raise ValueError(f"首领 {row['boss']} 的装备或符文需要接入")
        bosses.append({
            "id": row["boss"],
            "position": row["pos"],
            "templateId": row["hero_type"],
            "level": row["hero_level"],
            "star": row["hero_star"],
            "modifiers": row["attr"],
            "participation": rewards(row["play_reward"]),
            "killer": rewards(row["killer_reward"]),
            "killExperience": experience(row["killer_exp"]),
            "rank": rank_by_boss[row["boss"]],
        })
    return {
        "dailyAttempts": settings["clan_boss_free_times"],
        "participationExperience": experience(settings["clan_boss_play_exp"]),
        "lastChallenge": LAST_CHALLENGE,
        "purchaseDiamonds": purchase_prices(settings["clan_boss_times_buy_limit"]),
        "bosses": bosses,
    }


def purchase_prices(daily_limit):
    """校验原购买配置与系统上限一致，每次购买只扣一项钻石。"""
    schedule = sorted(rows("clanbossbuy"), key=lambda row: row["times"])
    if [row["times"] for row in schedule] != list(range(1, daily_limit + 1)):
        raise ValueError("公会副本次数购买表与每日上限不一致")
    prices = []
    for row in schedule:
        cost = rewards(row["cost"])
        if len(cost) != 1 or cost[0]["itemId"] != 900002:
            raise ValueError(f"公会副本第 {row['times']} 次购买消耗不是单一钻石")
        prices.append(cost[0]["quantity"])
    return prices


def replay_rosters(config):
    """投影已开放首领的原阵位、模板、等级与星级，验证客户端冻结战报。"""
    lines = [
        "/** 由 tools/export_guild_dungeon_rules.py 生成，仅校验已开放首领战报。 */",
        "export const GUILD_DUNGEON_REPLAY_ROSTERS: Readonly<Record<number,",
        "    readonly (readonly [number, number, number, number])[]>> = {",
    ]
    for boss in config["bosses"][:config["lastChallenge"]]:
        lineup = [[boss["position"], boss["templateId"], boss["level"], boss["star"]]]
        lines.append(f'    {boss["id"]}: {json.dumps(lineup)},')
    return "\n".join([*lines, "};", ""])


def main():
    """默认检查服务端规则与客户端战报名册，显式 --write 更新发行文件。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    write = parser.parse_args().write
    config = project()
    for path, expected in [(TARGET, json_content(config)), (CLIENT_ROSTERS, replay_rosters(config))]:
        if write and (not path.exists() or path.read_text(encoding="utf-8") != expected):
            path.write_text(expected, encoding="utf-8", newline="\n")
        if not write and (not path.exists() or path.read_text(encoding="utf-8") != expected):
            raise SystemExit(f"公会副本配置与策划源不同：{path.name}，请检查后使用 --write")
    print("公会副本规则及客户端首领名册符合发行投影")


if __name__ == "__main__":
    main()
