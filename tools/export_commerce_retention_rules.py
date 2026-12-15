"""从版本化工作簿导出留存活动奖励、开放等级和实付门槛，供后端启动加载与项目检查使用。"""

from __future__ import annotations

import argparse
import hashlib
import json
import warnings
from pathlib import Path

from export_gameconfig import loose_rows, open_book


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/commerce-retention-rules.json"
LEVELS = {
    "SEVEN_DAY_LOGIN": ("act_sevent_day_gift", 7),
    "MONTHLY_SIGN_IN": ("act_sign_in", 6),
    "RECHARGE_DAYS_LOW": ("act_recharge_day_reward", 6),
    "RECHARGE_DAYS_HIGH": ("act_recharge_accumulated_days", 13),
}
THRESHOLDS = {
    "RECHARGE_DAYS_LOW": ("recharge_days_at_least_rmb", 99),
    "RECHARGE_DAYS_HIGH": ("higher_recharge_days_at_least_rmb", 1499),
}


def require(valid: bool, description: str) -> None:
    if not valid:
        raise ValueError(description)


def lookup(rows: list[dict], field: str, value: str, table: str) -> dict:
    matches = [row for row in rows if row.get(field) == value]
    require(len(matches) == 1, f"{table}.xlsx 缺失或重复：{value}")
    return matches[0]


def unlock_levels(rows: list[dict]) -> dict[str, int]:
    """使用四个入口各自的角色等级，避免误用福利容器和内部页签的等级。"""
    levels = {}
    for kind, (atom, expected) in LEVELS.items():
        gate = lookup(rows, "atom", atom, "opencondition")
        require((gate["open"], gate["condition_type"], gate["condition_value"], gate["world_level"])
                == (5, 1, expected, 1), f"opencondition.xlsx {atom} 开放条件变化")
        levels[kind] = gate["condition_value"]
    return levels


def thresholds(rows: list[dict]) -> dict[str, int]:
    """核对旧表金额与单位，不使用页签名、SKU 或其他地区的点数换算。"""
    amounts = {}
    for kind, (key, expected) in THRESHOLDS.items():
        row = lookup(rows, "key", key, "system")
        require(row.get("value") == expected and "单位：分" in row.get("remark", ""),
                f"system.xlsx {key} 应为 CNY {expected} 分，请核对 D、E 列")
        amounts[kind] = row["value"]
    return amounts


def rewards(raw: str, cell: str, item_types: dict[int, int]) -> list[dict]:
    """按物理单元格校验奖励，保留原顺序并区分整卡与同图的碎片。"""
    try:
        entries = json.loads(raw)
    except (TypeError, ValueError) as error:
        raise ValueError(f"{cell} 奖励 JSON 无效") from error
    require(isinstance(entries, list) and entries, f"{cell} 奖励必须是非空数组")
    plan = []
    seen = set()
    for entry in entries:
        require(isinstance(entry, dict) and set(entry) == {"item_type", "item_num"},
                f"{cell} 奖励字段无效：{entry}")
        item, quantity = entry["item_type"], entry["item_num"]
        require(type(item) is int and 0 < item <= 2**31 - 1 and item in item_types,
                f"{cell} 物品 ID 无效或未收录：{item}")
        require(type(quantity) is int and 0 < quantity <= 2**63 - 1, f"{cell} 数量无效：{quantity}")
        require(item not in seen, f"{cell} 同一奖励重复配置物品 {item}")
        seen.add(item)
        if item_types[item] in (7, 9) and quantity > 1:
            warnings.warn(f"{cell} 同 ID 整卡批量发放 {item}×{quantity}，请核对是否误配碎片", stacklevel=2)
        plan.append({"itemId": item, "quantity": quantity})
    return plan


def reward_rows(table: str, sheet: str, fields: tuple[str, ...], count: int) -> list[tuple]:
    """按原行号读取奖励列，禁止跳过空行或在列顺序变化后继续导出。"""
    book = open_book(SOURCE / f"{table}.xlsx")
    try:
        data = list(book[sheet].iter_rows(values_only=True))
    finally:
        book.close()
    require(len(data) == count + 3 and data[2][:len(fields)] == fields,
            f"{table}.xlsx!{sheet} 表头或档位数变化")
    return data[3:]


def tiers(table: str, count: int, item_types: dict[int, int]) -> list[dict]:
    """七登及两个积天档按各自工作簿的第 1 至 N 天导出。"""
    rows = reward_rows(table, table, ("day", "item"), count)
    result = []
    for day, row in enumerate(rows, 1):
        require(row[0] == day, f"{table}.xlsx!A{day + 3} 档位应为 {day}")
        result.append({"day": day, "rewards": rewards(row[1], f"{table}.xlsx!B{day + 3}", item_types)})
    return result


def sign_months(item_types: dict[int, int]) -> list[dict]:
    """完整导出每个自然月的 D、E 列。短月仍保留 31 个配置格，实际次数由区服日历决定。"""
    rows = reward_rows("sign", "promotion30daylogin", ("idx", "month", "day", "reward", "new_server_reward"),
                       12 * 31)
    months = [{"month": month, "days": []} for month in range(1, 13)]
    for index, row in enumerate(rows):
        month, day = divmod(index, 31)
        line = index + 4
        require(row[:3] == (index + 1, month + 1, day + 1), f"sign.xlsx!A{line}:C{line} 编号、月份或档位不符")
        months[month]["days"].append({
            "day": day + 1,
            "regular": rewards(row[3], f"sign.xlsx!D{line}", item_types),
            "opening": rewards(row[4], f"sign.xlsx!E{line}", item_types),
        })
    return months


def compact(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def build_rules() -> dict:
    """只读仓内配置，按导出的实际内容生成稳定版本。"""
    item_types = {row["idx"]: row["type"] for row in loose_rows(SOURCE / "item.xlsx", "item")}
    config = {
        "currency": "CNY",
        "unlockLevels": unlock_levels(loose_rows(SOURCE / "opencondition.xlsx", "opencondition")),
        "thresholdMinor": thresholds(loose_rows(SOURCE / "system.xlsx", "system")),
        "sevenDayLogin": tiers("promotionnew7daylogin", 7, item_types),
        "rechargeDaysLow": tiers("promotionrechargedays", 15, item_types),
        "rechargeDaysHigh": tiers("promotionrechargedays98", 15, item_types),
        "monthlySignIn": sign_months(item_types),
    }
    version = "v114-" + hashlib.sha256(compact(config).encode("utf-8")).hexdigest()[:16]
    return {"version": version, **config}


def render(config: dict) -> str:
    """每档一行，便于同时复核签到的常规月与开服月奖励。"""
    lines = ["{"]
    for key in ("version", "currency", "unlockLevels", "thresholdMinor"):
        lines.append(f"  {compact(key)}: {compact(config[key])},")
    for key in ("sevenDayLogin", "rechargeDaysLow", "rechargeDaysHigh"):
        lines.append(f"  {compact(key)}: [")
        lines.append(",\n".join("    " + compact(row) for row in config[key]))
        lines.append("  ],")
    lines.append('  "monthlySignIn": [')
    for month in config["monthlySignIn"]:
        lines.append(f'    {{"month":{month["month"]},"days":[')
        lines.append(",\n".join("      " + compact(day) for day in month["days"]))
        lines.append("    ]}" + ("," if month["month"] < 12 else ""))
    return "\n".join([*lines, "  ]", "}", ""])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="核对现有服务端规则，默认模式")
    modes.add_argument("--write", action="store_true", help="重新生成服务端规则")
    args = parser.parse_args()
    config = build_rules()
    expected = render(config)
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("留存活动规则已过期，请运行 tools/export_commerce_retention_rules.py --write")
    print(f"已核对 {config['version']}：七登 7 档、签到 12×31×2 格、积天双轨各 15 档，CNY 99/1499 分")


if __name__ == "__main__":
    main()
