"""从六张原始工作簿生成 018 权威规则。默认检查漂移，--write 只更新后端规则文件。"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from export_gameconfig import loose_rows, open_book, parse_sheet


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/commerce-seven-day-target-rules.json"
TASK = "promotion7daytarget"
BOX = "promotion7daytargetpoint"
ICON = "promotion7daytargeticon"
ROUNDS = 8
DAYS = 7
TABS = (1,) * 2 + (2,) * 6 + (3,) * 6 + (4,) * 3
SCORES = (20, 50, 70, 100)
# 每日第一签第二项及第四签第二项，单位均为原始 CNY 分。
CNY_TARGETS = ((1500, 99), (3000, 499), (7800, 1500), (15000, 3000),
               (30000, 3000), (45000, 7800), (78000, 15000))
CONDITIONS = {
    "SUMMON": (1, 3), "COMBINE_HERO": (5, 6), "ACCEPT_TAVERN_TASK_STAR_HIGH": (4,),
    "HAD_HIGH_LEVEL_HERO": (30, 100, 120), "HAD_HIGH_STAR_HERO": (5, 6),
}
METRICS = {
    "LOGIN", "TOTAL_RECHARGE", "PASS_MAIN_LEVEL", "CLAN_DONATE", "CHALLENGE_CLAN_DUNGEON",
    "TOWER_LEVEL", "ARENA_CHALLENGE", "ACCEPT_TAVERN_TASK", "REFRESH_TAVERN_TASK",
    "UNLOCK_GODDESS", "GODDESS_LEVEL", "ADVENTURE_LEVEL", "INFINITE_LEVEL", "WISH",
    "ADVEN_LEVEL", "QUICK_BATTLE", "TOWER_CHALLENGE", "GODDESS_LEVEL_UP", "COMBINE_RUNE",
    "DAILY_DUNGEON_CHALLENGE", "PROPHECY", "INFINITE_CHALLENGE", *CONDITIONS,
}


def require(valid: bool, message: str) -> None:
    if not valid:
        raise ValueError(message)


def load_sources() -> dict[str, list[dict]]:
    """在通用解析器跳过空行之前核验特殊奖的物理行号，防止修正落到另一行。"""
    book = open_book(SOURCE / f"{TASK}.xlsx")
    try:
        sheet = book[TASK]
        require(sheet["A3"].value == "idx" and sheet["A87"].value == 84 and sheet["A954"].value == 951,
                f"{TASK}.xlsx 物理行变化，须复核 R87 idx84 与 R954 idx951")
        rows = parse_sheet(list(sheet.values), flagged_only=False)
    finally:
        book.close()
    sources = {name: loose_rows(SOURCE / f"{name}.xlsx", name)
               for name in (BOX, ICON, "promotioncontrol", "opencondition", "item")}
    sources[TASK] = rows or []
    return sources


def parse(raw: str, cell: str):
    try:
        return json.loads(raw)
    except (TypeError, ValueError) as error:
        raise ValueError(f"{cell} 格式无效") from error


def rewards(row: dict, table: str, items: dict[int, dict]) -> list[dict]:
    """仅对指定巨惠的原始整卡做批准的碎片修正，其他任务与宝箱一律拒绝批量整卡。"""
    idx = row["idx"]
    cell = f"{table}.xlsx R{idx + 3} idx{idx}"
    plan = parse(row["reward"], cell)
    if table == TASK and idx == 951:
        require((row["turns"], row["day"], row["tag"], row["kind"]) == (8, 7, 4, 2)
                and plan == [{"item_type": 10505009, "item_num": 50}]
                and all(type(value) is int for value in plan[0].values())
                and items[10505009]["type"] == 7 and items[20505009]["type"] == 6
                and items[20505009]["use_type"] == 4 and items[20505009]["use_value"] == 50,
                f"{cell} 原始整卡或碎片配置变化，须复核修正")
        plan = [{"item_type": 20505009, "item_num": 50}]
    if table == TASK and idx == 84:
        require(plan == [{"item_type": 2000004, "item_num": 1}] and items[2000004]["type"] == 8,
                f"{cell} 四阶精灵奖励变化")
    require(isinstance(plan, list) and plan, f"{cell} 奖励为空")
    result = []
    seen = set()
    for entry in plan:
        require(isinstance(entry, dict) and set(entry) == {"item_type", "item_num"}, f"{cell} 奖励结构无效")
        item_id, quantity = entry["item_type"], entry["item_num"]
        require(type(item_id) is int and item_id in items and item_id not in seen
                and type(quantity) is int and 0 < quantity < 2**63, f"{cell} 物品或数量无效")
        require(items[item_id]["type"] not in (7, 9) or quantity == 1, f"{cell} 禁止批量整卡 {item_id}×{quantity}")
        seen.add(item_id)
        result.append({"itemId": item_id, "quantity": quantity})
    return result


def task_rule(row: dict, items: dict[int, dict]) -> dict:
    """按全局编号定位每日四签，保留原价、条件、语言键和跳转参数。"""
    idx = row["idx"]
    cell = f"{TASK}.xlsx R{idx + 3} idx{idx}"
    day_index, slot = divmod((idx - 1) % (DAYS * len(TABS)), len(TABS))
    tab = TABS[slot]
    kind = 2 if tab == 4 else 1
    require((row["day"], row["tag"], row["kind"]) == (day_index + 1, tab, kind), f"{cell} 任务位置或分类无效")
    # 旧工作簿将指标写成无引号的枚举名，仅还原该字段。
    task = parse(re.sub(r'("type":\s*)([A-Z_]+)', r'\1"\2"', row["task"]), cell)
    metric, condition, target = task["type"], task.get("condition", 0), task["target"]
    require(set(task) <= {"type", "condition", "target"} and metric in METRICS
            and type(condition) is int and condition in CONDITIONS.get(metric, (0,))
            and type(target) is int and 0 < target < 2**63, f"{cell} 任务条件无效")
    if slot in (1, 15) or metric == "TOTAL_RECHARGE":
        require(slot in (1, 15) and metric == "TOTAL_RECHARGE" and target == CNY_TARGETS[day_index][int(slot == 15)],
                f"{cell} 累充必须使用原始 CNY 分门槛")
    if slot in (0, 14, 16) or metric == "LOGIN":
        require(slot in (0, 14, 16) and metric == "LOGIN" and target == 1, f"{cell} 登录目标无效")
    if idx == 93:
        require((metric, target) == ("INFINITE_LEVEL", 1), f"{cell} 梦境原目标变化")
    cost = parse(row["cost"], cell)
    diamond_cost = 0
    if kind == 1:
        require(cost == [], f"{cell} 普通任务不得扣钻")
    else:
        require(isinstance(cost, list) and len(cost) == 1 and isinstance(cost[0], dict)
                and set(cost[0]) == {"item_type", "item_num"} and cost[0]["item_type"] == 900002,
                f"{cell} 巨惠只接受钻石")
        diamond_cost = cost[0]["item_num"]
        require(type(diamond_cost) is int and 0 <= diamond_cost < 2**31
                and (diamond_cost == 0) == (slot == 14), f"{cell} 巨惠钻石价格无效")
    jump = parse(row["jump_info"], cell)
    require(jump["event_type"] in (0, 1) and isinstance(jump["event_arg"], str) and jump["event_arg"]
            and row["tag_lan"] > 0 and row["lang"] > 0, f"{cell} 展示或跳转配置无效")
    return {"id": idx, "day": row["day"], "tab": tab, "tabTitleKey": row["tag_lan"], "kind": kind,
            "metric": metric, "condition": condition, "target": target, "descKey": row["lang"],
            "diamondCost": diamond_cost, "rewards": rewards(row, TASK, items),
            "jumpType": jump["event_type"], "jumpArg": jump["event_arg"]}


def build_rules(sources: dict[str, list[dict]]) -> dict:
    """核对六张表并按轮导出，版本覆盖所有生效数值和展示字段。"""
    activity, = [r for r in sources["promotioncontrol"] if r["id"] == 18]
    gate, = [r for r in sources["opencondition"] if r.get("atom") == "act_sevent_day_target"]
    require((activity["open_level"], activity["open_server_day"], activity["time"], activity["clean_time"],
             activity["interval_time"], activity["cycle_type"], activity["open_time_limit"]) == (1, 1, DAYS, 0, 14, 0, 0),
            "promotioncontrol.xlsx 七日目标排期变化")
    require((gate["open"], gate["condition_type"], gate["condition_value"], gate["world_level"]) == (5, 1, 13, 1),
            "opencondition.xlsx 七日目标开放条件变化")
    items = {row["idx"]: row for row in sources["item"]}
    require(len(items) == len(sources["item"]) and items[900002]["type"] == 2, "item.xlsx 主键重复或钻石类型错误")
    per_round = {TASK: DAYS * len(TABS), BOX: len(SCORES), ICON: DAYS}
    for name, count in per_round.items():
        require(len(sources[name]) == ROUNDS * count, f"{name}.xlsx 行数错误")
        for idx, row in enumerate(sources[name], 1):
            require((row["idx"], row["turns"]) == (idx, (idx - 1) // count + 1),
                    f"{name}.xlsx R{idx + 3} 编号或轮次错误")
    rounds = []
    for index in range(ROUNDS):
        rows = {table: sources[table][index * count:(index + 1) * count] for table, count in per_round.items()}
        tasks = [task_rule(row, items) for row in rows[TASK]]
        boxes = []
        for row, score in zip(rows[BOX], SCORES, strict=True):
            require(row["task_num"] == score, f"{BOX}.xlsx idx{row['idx']} 积分门槛错误")
            boxes.append({"id": row["idx"], "requiredScore": score, "rewards": rewards(row, BOX, items)})
        icons = []
        for day, row in enumerate(rows[ICON], 1):
            require(row["day"] == day and row["icon"] in items, f"{ICON}.xlsx idx{row['idx']} 展示物品错误")
            icons.append(row["icon"])
        rounds.append({"roundId": index + 1, "icons": icons, "tasks": tasks, "boxes": boxes})
    require({task["metric"] for group in rounds for task in group["tasks"]} == METRICS, "七日目标缺少任务类型")
    config = {"unlockLevel": gate["condition_value"], "opensOnServerDay": activity["open_server_day"],
              "activeDays": activity["time"], "restDays": activity["interval_time"], "currency": "CNY", "rounds": rounds}
    version = "v115-" + hashlib.sha256(compact(config).encode("utf-8")).hexdigest()[:16]
    return {"version": version, **config}


def compact(value) -> str:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def render(config: dict) -> str:
    """每项任务及宝箱各占一行，便于复核导出差异。"""
    lines = ["{"]
    lines.extend(f"  {compact(k)}: {compact(v)}," for k, v in config.items() if k != "rounds")
    lines.append('  "rounds": [')
    for group in config["rounds"]:
        lines.extend(["    {", f'      "roundId": {group["roundId"]},', f'      "icons": {compact(group["icons"])},'])
        for key in ("tasks", "boxes"):
            lines.append(f'      "{key}": [')
            lines.append(",\n".join("        " + compact(row) for row in group[key]))
            lines.append("      ]" + ("," if key == "tasks" else ""))
        lines.append("    }" + ("," if group["roundId"] < ROUNDS else ""))
    return "\n".join([*lines, "  ]", "}", ""])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="核对产物，默认模式")
    modes.add_argument("--write", action="store_true", help="重新生成后端规则")
    args = parser.parse_args()
    config = build_rules(load_sources())
    expected = render(config)
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("七日目标规则产物已过期，请运行 tools/export_seven_day_target_rules.py --write")
    print(f"已核对 {config['version']}，8 轮 952 项任务、32 箱、56 个展示物品、27 类指标，累充单位为 CNY 分")
    print("promotion7daytarget.xlsx R87 idx84 保留 2000004×1，R954 idx951 将 10505009×50 修正为 20505009×50")


if __name__ == "__main__":
    main()
