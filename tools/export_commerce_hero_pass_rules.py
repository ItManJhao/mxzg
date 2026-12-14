"""从版本化工作簿导出 053 英雄战令的服务端规则，并核对两轮全量配置及可领经验。"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from export_gameconfig import loose_rows


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/commerce-hero-pass-rules.json"
TASK_TABLE = "promotiontrafficpermit"
TIER_TABLE = "promotiontrafficpermitreward"
PREMIUM_TABLE = "promotiontrafficpermitgift"
XP_ITEM = 901806
DIAMOND = 900002
SKU = 2005
MAX_LEVEL = 40
XP_PER_LEVEL = 1000
DIAMOND_PER_LEVEL = 600
SEASON_DAYS = 30
LUA_ROW = re.compile(r"^\t\t\[(\d+)] = \{\n(.*?)^\t\t},", re.MULTILINE | re.DOTALL)

# 两轮沿用同一替换表。键为第一轮任务 ID，值为周期、组、位置、XP、原规则及替换规则。
# 规则三元组的顺序为类型、条件、目标。
TASK_SUBSTITUTIONS = {
    # 4A 每日任务，第 1 组已有装备合成，改用快速作战；SUMMON 只计高级召唤。
    4: (1, 1, 4, 200, ("COMBINE_RUNE", 0, 1), ("QUICK_BATTLE", 0, 1)),
    22: (1, 5, 2, 100, ("WASH_RUNE", 0, 1), ("QUICK_BATTLE", 0, 1)),
    44: (1, 9, 4, 200, ("COMBINE_RUNE", 0, 1), ("COMBINE_EQUIP", 0, 1)),
    # 2A 周常与赛季任务。第 1 周组也用于最后两天，塔的初始 20 点精力足够完成 15 次。
    # 副本条件 2 为经验、1 为金币；试炼按实际到达的战斗关数计进度。
    55: (2, 1, 5, 700, ("SHELTER_KILL", 0, 15), ("TOWER_CHALLENGE", 0, 15)),
    59: (2, 2, 3, 350, ("SHELTER_MEDICINE", 901602, 10), ("DUNGEON_CHALLENGE", 2, 10)),
    61: (2, 2, 5, 700, ("SHELTER_KILL", 0, 15), ("TOWER_CHALLENGE", 0, 15)),
    63: (2, 3, 1, 350, ("SHELTER_MEDICINE", 901603, 10), ("DUNGEON_CHALLENGE", 1, 10)),
    67: (2, 3, 5, 700, ("SHELTER_KILL", 0, 15), ("ADVEN_LEVEL", 0, 10)),
    73: (2, 4, 5, 700, ("SHELTER_KILL", 0, 15), ("TOWER_CHALLENGE", 0, 15)),
    78: (3, 1, 4, 2000, ("SHELTER_KILL", 0, 200), ("TOWER_CHALLENGE", 0, 200)),
}
UNSUPPORTED_TASK_KINDS = {"COMBINE_RUNE", "WASH_RUNE", "SHELTER_KILL", "SHELTER_MEDICINE"}


def require(valid: bool, description: str) -> None:
    if not valid:
        raise ValueError(description)


def compact(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def read_table(name: str, sheet: str = "Sheet1") -> list[dict]:
    return loose_rows(SOURCE / f"{name}.xlsx", sheet)


def rewards(raw: str) -> list[dict]:
    """保留源表奖励顺序与空奖轨，拒绝非正值及业务专属经验道具进入资产奖励。"""
    rows = json.loads(raw)
    require(all(type(row["item_type"]) is int and row["item_type"] > 0 and row["item_type"] != XP_ITEM
                and type(row["item_num"]) is int and row["item_num"] > 0 for row in rows), "战令奖项无效")
    require(len({row["item_type"] for row in rows}) == len(rows), "战令奖项重复")
    return [{"itemId": row["item_type"], "quantity": row["item_num"]} for row in rows]


def mission(raw: str) -> dict:
    """工作簿沿用旧版未加引号的目标类型标记，解析为受限的标准 JSON。"""
    row = json.loads(re.sub(r'("type"\s*:\s*)([A-Z_]+)(?=\s*[,}])', r'\1"\2"', raw))
    require(set(row) in ({"type", "target"}, {"type", "target", "condition"})
            and re.fullmatch(r"[A-Z_]+", row["type"]) and type(row["target"]) is int and row["target"] > 0
            and type(row.get("condition", 0)) is int and row.get("condition", 0) >= 0, "战令任务目标无效")
    return row


def task_groups(rows: list[dict], turn: int, cycle: int, count: int, size: int) -> list[list[dict]]:
    """逐组投影任务，核对每项替换的源行位置、XP 和原规则。"""
    substitutions = {old_id + (turn - 1) * 84: replacement
                     for old_id, replacement in TASK_SUBSTITUTIONS.items() if replacement[0] == cycle}
    groups = [[] for _ in range(count)]
    for row in rows:
        if (row["config_turns"], row["task_type"]) != (turn, cycle):
            continue
        group, task_id = row["turns"], row["idx"]
        require(1 <= group <= count, f"任务分组无效：{task_id}")
        rule = mission(row["mission"])
        [xp] = json.loads(row["exp"])
        require(xp["item_type"] == XP_ITEM and type(xp["item_num"]) is int and xp["item_num"] > 0,
                f"任务经验无效：{task_id}")
        kind, condition, goal = rule["type"], rule.get("condition", 0), rule["target"]
        if task_id in (32, 116) or kind == "PROPHECY":
            require((task_id, cycle, group, len(groups[group - 1]) + 1, kind, condition, goal, xp["item_num"])
                    == (32 + (turn - 1) * 84, 1, 7, 2, "PROPHECY", 0, 1, 100), f"先知召唤任务变化：{task_id}")
        if task_id in substitutions:
            expected_cycle, expected_group, slot, amount, original, replacement = substitutions.pop(task_id)
            require((cycle, group, len(groups[group - 1]) + 1, xp["item_num"], (kind, condition, goal))
                    == (expected_cycle, expected_group, slot, amount, original), f"原始任务位置或条件变化：{task_id}")
            kind, condition, goal = replacement
        require(kind not in UNSUPPORTED_TASK_KINDS, f"出现未替换的未开放任务：{task_id}")
        groups[group - 1].append({"id": task_id, "kind": kind, "target": condition, "goal": goal, "xp": xp["item_num"]})
    require(not substitutions, f"第 {turn} 轮周期 {cycle} 缺少待替换任务：{sorted(substitutions)}")
    require(all(len(group) == size for group in groups), f"第 {turn} 轮周期 {cycle} 的任务组缺失")
    return groups


def turn_tiers(rows: list[dict], turn: int) -> list[dict]:
    tiers = []
    for row in rows:
        if row["round"] != turn:
            continue
        level = len(tiers) + 1
        require((row["idx"], row["level"], row["exp"], rewards(row["level_cost"]))
                == ((turn - 1) * MAX_LEVEL + level, level, level * XP_PER_LEVEL,
                    [{"itemId": DIAMOND, "quantity": DIAMOND_PER_LEVEL}]), f"等级或买级规则无效：{turn}/{level}")
        free = rewards(row["finish_reward"])
        premium = rewards(row["privilege_reward"])
        require(bool(free) == (level <= 35) and premium, f"奖轨为空的档位发生变化：{turn}/{level}")
        tiers.append({"level": level, "freeRewards": free, "premiumRewards": premium})
    require(len(tiers) == MAX_LEVEL, f"第 {turn} 轮奖轨等级数异常")
    return tiers


def build_rules(sources: dict[str, list[dict]]) -> dict:
    """旧轮换配置和已批准的 CNY 报价合并成单一权威服务端产物。"""
    tasks, tier_rows, premium_rows = (sources[name] for name in (TASK_TABLE, TIER_TABLE, PREMIUM_TABLE))
    require([row["idx"] for row in tasks] == list(range(1, 169)), "任务 ID、行数或顺序发生变化")
    require([row["idx"] for row in tier_rows] == list(range(1, 81)), "奖轨 ID、行数或顺序发生变化")
    gate, = [row for row in read_table("opencondition", "opencondition") if row.get("atom") == "act_new_year"]
    activity, = [row for row in read_table("promotioncontrol", "promotioncontrol") if row.get("id") == 53]
    product, = [row for row in read_table("buygem", "buygem") if row.get("idx") == SKU]
    require((gate["condition_type"], gate["condition_value"], activity["open_level"], product["level"])
            == (1, 10, 10, 10), "战令开放等级发生变化")
    require((activity["open_server_day"], activity["time"], activity["clean_time"], activity["interval_time"],
             activity["cycle_type"]) == (8, SEASON_DAYS, 0, 0, 1), "战令赛季开服日或轮换发生变化")
    require((product["kind"], product["limit_type"], product["limit_times"]) == (17, 4, 1), "SKU 类型或限购发生变化")

    require([row["round"] for row in premium_rows] == [1, 2], "进阶礼包轮次发生变化")
    immediate = [{"itemId": DIAMOND, "quantity": 3960}, {"itemId": 950006, "quantity": 50}]
    for row in premium_rows:
        require((row["idx"], row["production_id"], row["point"], row["day_point"], row["limit"], rewards(row["reward"]))
                == (row["round"], SKU, 3000, 100, 1, immediate), "进阶 SKU 规格或即得奖励发生变化")
    turns = []
    for turn, premium in enumerate(premium_rows, start=1):
        turns.append({
            "turnIndex": turn,
            "premiumPreviewRewards": rewards(premium["reward_mechanism"]),
            "tiers": turn_tiers(tier_rows, turn),
            "dailyGroups": task_groups(tasks, turn, 1, 10, 5),
            "weeklyGroups": task_groups(tasks, turn, 2, 4, 6),
            "seasonTasks": task_groups(tasks, turn, 3, 1, 10)[0],
        })
    config = {
        "unlockLevel": activity["open_level"], "opensOnServerDay": activity["open_server_day"],
        "seasonDays": SEASON_DAYS, "maxLevel": MAX_LEVEL, "xpPerLevel": XP_PER_LEVEL,
        "diamondPerLevel": DIAMOND_PER_LEVEL,
        "premiumProductId": "hero_pass_premium", "premiumSkuId": SKU, "premiumPriceMinor": 19800,
        "premiumCurrency": "CNY", "premiumBonusXp": premium_rows[0]["point"],
        "dailyBonusXp": premium_rows[0]["day_point"], "premiumImmediateRewards": immediate,
        "turns": turns,
    }
    version = "v107-" + hashlib.sha256(compact(config).encode("utf-8")).hexdigest()[:16]
    return {"version": version, **config}


def verify_reference(directory: Path, sources: dict[str, list[dict]]) -> None:
    """逐字段比对旧版或日服 Lua 的生效规则；CI 只需版本化工作簿。"""
    keys = {
        TASK_TABLE: ("idx", "task_type", "turns", "mission", "exp"),
        TIER_TABLE: ("idx", "level", "round", "level_cost", "exp", "finish_reward", "privilege_reward"),
        PREMIUM_TABLE: ("idx", "production_id", "day_point", "point", "reward", "limit", "reward_mechanism"),
    }
    for name, columns in keys.items():
        text = (directory / f"{name}.lua").read_text(encoding="utf-8-sig")
        lua = []
        for row in LUA_ROW.finditer(text):
            fields = dict(re.findall(r"^\t\t\t(\w+) = (.*),$", row[2], re.MULTILINE))
            require(int(row[1]) == int(fields["idx"]), f"Lua 行 ID 无效：{name}/{row[1]}")
            lua.append(fields)
        require(len(lua) == len(sources[name]), f"参考配置行数发生变化：{name}")
        for row, legacy in zip(sources[name], lua):
            for key in columns:
                raw = legacy[key]
                if key == "mission":
                    actual, expected = lua_object(raw), mission(row[key])
                elif raw.startswith("{"):
                    actual, expected = [lua_object(part) for part in re.findall(r"\{[^{}]+}", raw)], json.loads(row[key])
                else:
                    actual, expected = int(raw), row[key]
                require(actual == expected, f"参考配置不一致：{name}/{row['idx']}/{key}")


def lua_object(raw: str) -> dict:
    return json.loads(re.sub(r"(\w+)=", r'"\1":', raw))


def reduced_plan_xp(turn: dict, days: int) -> int:
    """剔除获钻任务、短周及数个依赖高门槛的目标，核对剩余经验容量。"""
    excluded = {"GEM_GAIN"}
    daily = turn["dailyGroups"]
    weekly = turn["weeklyGroups"]
    daily_xp = sum(task["xp"] for day in range(days) for task in daily[day % len(daily)]
                   if task["kind"] not in excluded and (task["kind"], task["goal"]) != ("QUICK_BATTLE", 5))
    weekly_xp = sum(task["xp"] for week in range(days // 7) for task in weekly[week % len(weekly)]
                    if task["kind"] not in excluded)
    season_xp = sum(task["xp"] for task in turn["seasonTasks"]
                    if task["kind"] not in excluded | {"ARENA_CHALLENGE_WIN", "COMBINE_HERO"})
    return daily_xp + weekly_xp + season_xp


def print_xp_proof(config: dict) -> None:
    """按 30 天实际轮换计入第 29～30 天的短周，同时验证减少任务后的配置空间。"""
    for turn in config["turns"]:
        daily = [sum(row["xp"] for row in group) for group in turn["dailyGroups"]]
        weekly = [sum(row["xp"] for row in group) for group in turn["weeklyGroups"]]
        season = sum(row["xp"] for row in turn["seasonTasks"])
        days = config["seasonDays"]
        daily_total = sum(daily[day % len(daily)] for day in range(days))
        weekly_total = sum(weekly[week % len(weekly)] for week in range((days + 6) // 7))
        free = daily_total + weekly_total + season
        full_weeks_only = free - weekly[days // 7 % len(weekly)]
        paid = free + config["premiumBonusXp"] + config["dailyBonusXp"] * days
        reduced = reduced_plan_xp(turn, days)
        require((daily_total, weekly_total, season, full_weeks_only, free, paid, reduced)
                == (24000, 14000, 20000, 55200, 58000, 64000, 46450), "战令经验分布发生变化")
        print(f"第 {turn['turnIndex']} 轮配置经验：日 {daily_total} + 周 {weekly_total} + 季 {season} "
              f"= 免费 {free}（去掉短周 {full_weeks_only}），进阶 {paid}，减少任务后免费经验容量 {reduced}")


def render(config: dict) -> str:
    """每条奖轨及每组任务独占一行，保留配置差异可读性。"""
    lines = ["{"]
    lines.extend(f"  {compact(key)}: {compact(value)}," for key, value in config.items() if key != "turns")
    lines.append('  "turns": [')
    for index, turn in enumerate(config["turns"]):
        lines.append("    {")
        for key in ("turnIndex", "premiumPreviewRewards"):
            lines.append(f"      {compact(key)}: {compact(turn[key])},")
        for key in ("tiers", "dailyGroups", "weeklyGroups", "seasonTasks"):
            lines.append(f"      {compact(key)}: [")
            lines.append(",\n".join("        " + compact(row) for row in turn[key]))
            lines.append("      ]" + ("," if key != "seasonTasks" else ""))
        lines.append("    }" + ("," if index + 1 < len(config["turns"]) else ""))
    return "\n".join([*lines, "  ]", "}", ""])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="只核对产物，默认模式")
    modes.add_argument("--write", action="store_true", help="重新生成服务端规则")
    parser.add_argument("--verify-reference", type=Path, action="append", default=[], metavar="CONFIG_DIR",
                        help="可选，读旧版或日服 Lua 配置目录逐项核对")
    args = parser.parse_args()
    sources = {name: read_table(name) for name in (TASK_TABLE, TIER_TABLE, PREMIUM_TABLE)}
    for directory in args.verify_reference:
        verify_reference(directory, sources)
        print(f"参考配置通过 {directory}")
    config = build_rules(sources)
    print_xp_proof(config)
    expected = render(config)
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("战令规则产物已过期，请运行 tools/export_commerce_hero_pass_rules.py --write")
    print(f"已核对 {config['version']}：2 轮、160 条奖轨（10 条空轨）、168 条任务、6 条 4A 和 14 条 2A 替换")


if __name__ == "__main__":
    main()
