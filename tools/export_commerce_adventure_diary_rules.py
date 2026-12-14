"""从版本化工作簿导出 029 冒险日记规则，核对替换任务和两组奖励。"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from export_gameconfig import loose_rows


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/commerce-adventure-diary-rules.json"
TASK_TABLE = "promotionadventurenotes"
LEVEL_TABLE = "promotionadventurenoteslevelreward"
RECHARGE_TABLE = "promotionadventurenotesrechargereward"
SOURCE_SHEET = "promotionprophecytimes"
ROUNDS = 8
DAYS = 7
SLOTS = 7
LEVEL_XP = (30, 80, 140, 205, 275, 350, 430, 515)
RECHARGE_MINOR = (1500, 3000, 7800, 15000, 30000, 45000, 100000)
JP_RECHARGE_POINTS = (2500, 4800, 12000, 25000, 52000, 82000, 130000)
JP_MINOR_PER_POINT = 100
LUA_ROW = re.compile(r"^\t\t\[(\d+)] = \{\n(.*?)^\t\t},", re.MULTILINE | re.DOTALL)

# 每轮相同的两处替换。保留旧行的 ID、轮次、日、位置和 XP，任务类型、条件及文案使用可达目标。
TASK_SUBSTITUTIONS = {
    (2, 6): ("COMBINE_RUNE", 10, 53238, "COMBINE_EQUIP", 0, 53227),
    (5, 6): ("COMBINE_RUNE", 10, 53238, "COMBINE_EQUIP", 0, 53227),
}
# 每一种原任务条件须能由现仓可信计数表达。零表示该类型无条件限制。
TASK_CONDITIONS = {
    "ACCEPT_TAVERN_TASK_STAR_HIGH": 4,
    "ARENA_CHALLENGE": 0,
    "CHALLENGE_CLAN_DUNGEON": 0,
    "CLAN_DONATE": 0,
    "COMBINE_EQUIP": 0,
    "DAILY_DUNGEON_CHALLENGE": 0,
    "FRIEND_GIFT": 0,
    "GET_HERO": 5,
    "GODDESS_LEVEL_UP": 0,
    "LOGIN": 0,
    "PASS_ADVEN": 0,
    "PROPHECY": 0,
    "QUICK_BATTLE": 0,
    "SUMMON": 3,
    "TOWER_CHALLENGE": 0,
    "WISH": 1,
}


def require(valid: bool, description: str) -> None:
    if not valid:
        raise ValueError(description)


def compact(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def rewards(raw: str) -> list[dict]:
    """保留源表附件及其顺序，拒绝重复物品和非正数。"""
    rows = json.loads(raw)
    require(bool(rows) and all(set(row) == {"item_type", "item_num"}
                               and type(row["item_type"]) is int and row["item_type"] > 0
                               and type(row["item_num"]) is int and row["item_num"] > 0 for row in rows),
            "冒险日记奖励格式无效")
    require(len({row["item_type"] for row in rows}) == len(rows), "冒险日记奖励包含重复物品")
    return [{"itemId": row["item_type"], "quantity": row["item_num"]} for row in rows]


def daily_tasks(rows: list[dict], round_id: int) -> list[list[dict]]:
    """依旧表主键定位槽位，检查 4A 替换前的条件、XP 和文案。"""
    groups = [[] for _ in range(DAYS)]
    for row in rows:
        row_id = row["idx"]
        day, slot = divmod(row_id - (round_id - 1) * DAYS * SLOTS - 1, SLOTS)
        require((row["turns"], row["day"]) == (round_id, day + 1), f"任务轮次或日期无效：{row_id}")
        mission = json.loads(row["mission"])
        kind, target, goal = mission["type"], mission.get("condition", 0), mission["target"]
        amount, title_key = row["exp"], row["lang"]
        if (day, slot) == (0, 6) or kind == "PROPHECY":
            require((day + 1, slot + 1, kind, target, goal, amount, title_key)
                    == (1, 7, "PROPHECY", 0, 1, 15, 53241), f"先知召唤任务变化：{row_id}")
        replacement = TASK_SUBSTITUTIONS.get((day + 1, slot + 1))
        if replacement is not None:
            original_kind, original_xp, original_title, new_kind, new_target, new_title = replacement
            require((kind, target, goal, amount, title_key) == (original_kind, 0, 1, original_xp, original_title),
                    f"待替换任务源行发生变化：{row_id}")
            kind, target, title_key = new_kind, new_target, new_title
        require(set(mission) in ({"type", "target"}, {"type", "target", "condition"}), f"任务字段无效：{row_id}")
        require(kind in TASK_CONDITIONS and type(target) is int and target == TASK_CONDITIONS[kind]
                and type(goal) is int and goal > 0 and amount in (10, 15)
                and type(title_key) is int and title_key > 0, f"任务条件、经验或文案无效：{row_id}")
        groups[day].append({"id": row_id, "kind": kind, "target": target, "goal": goal,
                            "xp": amount, "titleKey": title_key})
    require(all(len(group) == SLOTS and len({task["kind"] for task in group}) == SLOTS for group in groups),
            f"第 {round_id} 轮任务组缺失或重复")
    return groups


def reward_tiers(rows: list[dict], round_id: int, thresholds: tuple[int, ...], *, level: bool) -> list[dict]:
    """保留源表档位与奖励，使用已批准的等级经验或 CNY 分门槛。"""
    key = "level" if level else "idx"
    threshold_key = "exp_need" if level else "recharge_need"
    tiers = []
    for tier_id, (row, threshold) in enumerate(zip(rows, thresholds, strict=True), start=1):
        require((row[key], row["turns"], row[threshold_key])
                == ((round_id - 1) * len(thresholds) + tier_id, round_id, threshold)
                and (not level or row["level_up"] == tier_id), f"奖轨主键或门槛无效：{key}/{row[key]}")
        tiers.append({"id": tier_id, "threshold": threshold, "rewards": rewards(row["reward"])})
    return tiers


def build_rules(sources: dict[str, list[dict]]) -> dict:
    """按服务端开放口径汇总工作簿，逐轮核对任务和各档奖励。"""
    task_rows, level_rows, recharge_rows = (sources[name] for name in (TASK_TABLE, LEVEL_TABLE, RECHARGE_TABLE))
    for rows, key, round_size in ((task_rows, "idx", DAYS * SLOTS), (level_rows, "level", len(LEVEL_XP)),
                                  (recharge_rows, "idx", len(RECHARGE_MINOR))):
        require([row[key] for row in rows] == list(range(1, ROUNDS * round_size + 1)),
                f"配置主键、行数或排序变化：{key}/{round_size}")
    activity, = [row for row in loose_rows(SOURCE / "promotioncontrol.xlsx", "promotioncontrol") if row["id"] == 29]
    gate, = [row for row in loose_rows(SOURCE / "opencondition.xlsx", "opencondition")
             if row.get("atom") == "act_adven_note"]
    require((activity["open_level"], activity["open_server_day"], activity["time"], activity["interval_time"],
             activity["clean_time"], activity["cycle_type"], gate["condition_type"], gate["condition_value"])
            == (1, 8, DAYS, 14, 0, 0, 1, 13), "冒险日记排期或开放等级变化")
    rounds = []
    for round_id in range(1, ROUNDS + 1):
        rounds.append({
            "roundId": round_id,
            "days": daily_tasks(round_slice(task_rows, round_id, DAYS * SLOTS), round_id),
            "levelTiers": reward_tiers(round_slice(level_rows, round_id, len(LEVEL_XP)), round_id, LEVEL_XP, level=True),
            "rechargeTiers": reward_tiers(round_slice(recharge_rows, round_id, len(RECHARGE_MINOR)), round_id,
                                         RECHARGE_MINOR, level=False),
        })
    config = {"unlockLevel": gate["condition_value"], "opensOnServerDay": activity["open_server_day"],
              "activeDays": activity["time"], "restDays": activity["interval_time"], "currency": "CNY", "rounds": rounds}
    version = "v108-" + hashlib.sha256(compact(config).encode("utf-8")).hexdigest()[:16]
    return {"version": version, **config}


def round_slice(rows: list[dict], round_id: int, size: int) -> list[dict]:
    return rows[(round_id - 1) * size:round_id * size]


def lua_object(raw: str) -> dict:
    return json.loads(re.sub(r"(\w+)=", r'"\1":', raw))


def verify_reference(directory: Path, sources: dict[str, list[dict]], *, jp_overlay: bool = False) -> None:
    """核对旧版/日服基础 Lua；日服覆盖层仅允许充值门槛按当地计价变化。"""
    tables = (RECHARGE_TABLE,) if jp_overlay else (TASK_TABLE, LEVEL_TABLE, RECHARGE_TABLE)
    for table in tables:
        path = directory / f"{table}.lua"
        source_rows = sources[table]
        lua_rows = list(LUA_ROW.finditer(path.read_text(encoding="utf-8-sig")))
        require(len(source_rows) == len(lua_rows), f"参考表行数变化：{path}")
        for row, lua in zip(source_rows, lua_rows, strict=True):
            key = row["level" if table == LEVEL_TABLE else "idx"]
            require(key == int(lua[1]), f"参考表主键无效：{table}/{key}")
            fields = dict(re.findall(r"^\t\t\t(\w+) = (.*),$", lua[2], re.MULTILINE))
            for column, value in row.items():
                raw = fields[column]
                if column == "reward":
                    observed = [lua_object(part) for part in re.findall(r"\{[^{}]+}", raw)]
                elif column in {"mission", "jump_info"}:
                    observed = lua_object(raw)
                else:
                    observed = int(raw)
                expected = json.loads(value) if isinstance(value, str) else value
                if jp_overlay and column == "recharge_need":
                    expected = JP_RECHARGE_POINTS[(key - 1) % len(JP_RECHARGE_POINTS)] * JP_MINOR_PER_POINT
                require(observed == expected, f"参考表差异：{table}/{key}/{column}（{observed} 与 {expected}）")


def print_xp_proof(config: dict) -> None:
    """验证每轮原经验分布和最后一级的可领经验容量。"""
    for round_data in config["rounds"]:
        amounts = [sum(task["xp"] for task in group) for group in round_data["days"]]
        total = sum(amounts)
        remaining = total - LEVEL_XP[-1]
        require(remaining > 0, f"第 {round_data['roundId']} 轮没有满级经验余量")
        print(f"第 {round_data['roundId']} 轮：每日 XP {amounts}，总计 {total}，满级余量 {remaining}")


def render(config: dict) -> str:
    """每组任务和每档奖励独占一行，便于复核生成差异。"""
    lines = ["{"]
    lines.extend(f"  {compact(key)}: {compact(value)}," for key, value in config.items() if key != "rounds")
    lines.append('  "rounds": [')
    for index, round_data in enumerate(config["rounds"]):
        lines.extend(["    {", f'      "roundId": {round_data["roundId"]},'])
        for key in ("days", "levelTiers", "rechargeTiers"):
            lines.append(f"      {compact(key)}: [")
            lines.append(",\n".join("        " + compact(row) for row in round_data[key]))
            lines.append("      ]" + ("," if key != "rechargeTiers" else ""))
        lines.append("    }" + ("," if index + 1 < len(config["rounds"]) else ""))
    return "\n".join([*lines, "  ]", "}", ""])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="只核对产物，默认模式")
    modes.add_argument("--write", action="store_true", help="重新生成服务端规则")
    parser.add_argument("--verify-reference", type=Path, action="append", default=[], metavar="CONFIG_DIR",
                        help="读旧版或日服基础 Lua 配置目录逐项核对")
    parser.add_argument("--verify-jp-overlay", type=Path, metavar="CONFIG_DIR", help="核对日服充值实际覆盖层")
    args = parser.parse_args()
    sources = {name: loose_rows(SOURCE / f"{name}.xlsx", SOURCE_SHEET)
               for name in (TASK_TABLE, LEVEL_TABLE, RECHARGE_TABLE)}
    for directory in args.verify_reference:
        verify_reference(directory, sources)
        print(f"参考配置通过 {directory}")
    if args.verify_jp_overlay:
        verify_reference(args.verify_jp_overlay, sources, jp_overlay=True)
        print(f"日服覆盖配置通过 {args.verify_jp_overlay}")
    config = build_rules(sources)
    print_xp_proof(config)
    expected = render(config)
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("冒险日记规则产物已过期，请运行 tools/export_commerce_adventure_diary_rules.py --write")
    print(f"已核对 {config['version']}：8 轮、392 条任务、64 条等级奖、56 条累充奖、16 条 4A 替换")


if __name__ == "__main__":
    main()
