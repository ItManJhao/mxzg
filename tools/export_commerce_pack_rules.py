"""用仓库内活动表和已确认的 V105 发行区差异导出 021/020/024/023 服务端配置。"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from export_gameconfig import loose_rows


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/commerce-pack-rules.json"

# 负责人已确认的简中实付价（分），同时作为活动商品白名单。
PRICES = {
    "DAILY": {32: 600, 33: 1200, 34: 3000, 35: 6800},
    "WEEKLY": {201: 3000, 202: 6800, 203: 12800, 204: 32800, 207: 64800,
               208: 64800, 210: 64800, 211: 19800, 212: 3000, 213: 12800,
               214: 32800, 215: 32800},
    "MONTHLY": {401: 3000, 402: 6800, 403: 12800, 404: 32800, 406: 64800,
                407: 64800, 410: 64800},
}
PERIODS = {
    "DAILY": (20, 1, 90, "promotiondailygift"),
    "WEEKLY": (24, 7, 5, "promotionweeklygift"),
    "MONTHLY": (23, 30, 3, "promotionmonthgift"),
}
# 旧 021 的 type 顺序为中、高、低。新协议用 1/2/3 稳定表示由低到高。
DAILY_PURCHASE_TIERS = {3: (1, 600), 1: (2, 3000), 2: (3, 6800)}

# 日服 promotionweeklygift.xls(x)/.lua 的现仓缺行，顺序按日服原配置 idx。
# 日服尚有 206/209，负责人未批准上架，因此白名单不包含。
JP_WEEK_MISSING = {
    211: ((4, 5), 100, ((900002, 1980), (902040, 10), (902039, 50), (900202, 20))),
    212: ((5,), 1, ((900002, 300), (908407, 1), (901401, 220), (900202, 5))),
    213: ((5,), 1, ((900002, 1280), (908407, 4), (901401, 1100), (900202, 15))),
    214: ((5,), 1, ((900002, 3280), (905215, 5), (901401, 2200), (900202, 22))),
    215: ((5,), 1, ((900002, 3280), (908403, 30), (901401, 2200), (900202, 22))),
}
JP_WEEK_FIFTH_ORDER = (201, 212, 202, 203, 213, 204, 207, 208, 214, 215, 210, 211)


def read_table(name: str) -> list[dict]:
    """复用项目工作簿读取与字段解析规则。"""
    rows = loose_rows(SOURCE / (name + ".xlsx"), name)
    if not rows:
        raise ValueError(f"活动工作簿为空：{name}")
    return rows


def rewards(raw: str | list) -> list[dict]:
    """保留配置发放顺序，拒绝空列表、重复物品和非正整数。"""
    rows = json.loads(raw) if isinstance(raw, str) else raw
    result = [{"itemId": row["item_type"], "quantity": row["item_num"]} for row in rows]
    if not result or any(type(value) is not int or value <= 0 for row in result for value in row.values()):
        raise ValueError(f"活动奖励无效：{raw}")
    if len({row["itemId"] for row in result}) != len(result):
        raise ValueError(f"活动奖励重复：{raw}")
    return result


def add_range(ranges: list[dict], turn: int, payload: dict) -> None:
    """合并相邻且内容相同的主题，保留所有轮次差异。"""
    if ranges:
        last = ranges[-1]
        if last["throughTurn"] == turn - 1 and all(last[key] == value for key, value in payload.items()):
            last["throughTurn"] = turn
            return
    ranges.append({"fromTurn": turn, "throughTurn": turn, **payload})


def check_control(activity_id: int, days: int, controls: dict) -> None:
    """核对开服第 1 天开始，按设定天数无间隔循环。"""
    row = controls[activity_id]
    if (row["open_server_day"], row["time"], row["clean_time"], row["interval_time"],
            row["cycle_type"], row["open_time_limit"]) != (1, days, 0, 0, 1, 0):
        raise ValueError(f"原活动周期需要复核：{activity_id}")


def daily_purchase(controls: dict) -> dict:
    """保留全部 150 轮 021 奖励，并使用确认的统一 CNY 现金累计门槛。"""
    check_control(21, 1, controls)
    gate, = [row for row in read_table("opencondition") if row.get("atom") == "act_day_first_recharge"]
    if gate["condition_type"] != 1 or gate["condition_value"] != 10:
        raise ValueError("021 开放等级发生变化")
    by_turn = {}
    for row in read_table("promotiondailyfirstrecharge"):
        tier_id, threshold = DAILY_PURCHASE_TIERS[row["type"]]
        tiers = by_turn.setdefault(row["turns"], {})
        if tier_id in tiers:
            raise ValueError(f'021 轮次档位重复：{row["turns"]}/{tier_id}')
        tiers[tier_id] = {"tierId": tier_id, "requiredMinor": threshold, "rewards": rewards(row["item"])}
    if set(by_turn) != set(range(1, 151)) or any(set(tiers) != {1, 2, 3} for tiers in by_turn.values()):
        raise ValueError("021 配置轮次或档位缺失")
    ranges = []
    for turn, tiers in sorted(by_turn.items()):
        add_range(ranges, turn, {"tiers": [tiers[tier_id] for tier_id in sorted(tiers)]})
    return {"unlockLevel": gate["condition_value"], "turnCount": len(by_turn), "themes": ranges}


def pack_rows(period_type: str, table: str) -> dict:
    """按每期和 SKU 建索引，应用对应日服最小差异。"""
    by_turn = {}
    for row in sorted(read_table(table), key=lambda row: row["idx"]):
        sku = row["production_id"]
        if sku not in PRICES[period_type]:
            continue
        offers = by_turn.setdefault(row["turns"], {})
        if sku in offers:
            raise ValueError(f'{period_type} 轮次 SKU 重复：{row["turns"]}/{sku}')
        awards = rewards(row["gift_reward"])
        if period_type == "DAILY" and (row["turns"], sku) == (15, 32):
            # 日服 promotiondailygift 行 ID 57 独有的 240 钻例外。
            diamonds, = [reward for reward in awards if reward["itemId"] == 900002]
            diamonds["quantity"] = 240
        offers[sku] = (row.get("appear_level", 1), row["buy_limit"], row.get("discount", 0), awards)
    if period_type == "WEEKLY":
        for sku, (turns, level, raw_rewards) in JP_WEEK_MISSING.items():
            awards = [{"itemId": item_id, "quantity": quantity} for item_id, quantity in raw_rewards]
            for turn in turns:
                # 如果工作簿后来收录日服缺行，仅接受与本发行区配置一致的记录。
                offer = (level, 3, 0, awards)
                if by_turn[turn].setdefault(sku, offer) != offer:
                    raise ValueError(f"日服补齐行与本地行有冲突：{turn}/{sku}")
        by_turn[5] = {sku: by_turn[5][sku] for sku in JP_WEEK_FIFTH_ORDER}
    return by_turn


def pack_period(period_type: str, activity_id: int, days: int, turn_count: int,
                table: str, controls: dict) -> dict:
    """按 SKU 保存统一价格、等级门禁以及逐轮限购、折扣与实际发奖内容。"""
    check_control(activity_id, days, controls)
    by_turn = pack_rows(period_type, table)
    if set(by_turn) != set(range(1, turn_count + 1)):
        raise ValueError(f"{period_type} 轮次配置有缺口")
    offers = {}
    for turn, rows in sorted(by_turn.items()):
        for sort_order, (sku, (level, limit, discount, awards)) in enumerate(rows.items(), start=1):
            offer = offers.setdefault(sku, {
                "skuId": sku, "priceMinor": PRICES[period_type][sku], "appearLevel": level, "themes": [],
            })
            if offer["appearLevel"] != level or level < 1 or limit < 1:
                raise ValueError(f"{period_type} 商品配置无效：{sku}/{turn}")
            add_range(offer["themes"], turn, {
                "sortOrder": sort_order, "limit": limit, "discount": discount, "rewards": awards,
            })
    if set(offers) != PRICES[period_type].keys():
        raise ValueError(f"{period_type} 配置未覆盖全部白名单 SKU")
    return {"periodType": period_type, "days": days, "turnCount": turn_count,
            "offers": [offers[sku] for sku in sorted(offers)]}


def pack_config() -> dict:
    """汇总 021/020/024/023 并用内容摘要生成订单可冻结的规则版本。"""
    controls = {row["id"]: row for row in read_table("promotioncontrol")}
    free_gift, = [row for row in read_table("system") if row.get("key") == "daily_gift"]
    payload = {
        "currency": "CNY",
        "dailyPurchase": daily_purchase(controls),
        "freeGiftRewards": rewards(free_gift["value"]),
        "periods": [pack_period(kind, *definition, controls) for kind, definition in PERIODS.items()],
    }
    version = hashlib.sha256(compact(payload).encode("utf-8")).hexdigest()[:16]
    return {"version": f"v105-{version}", **payload}


def compact(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def render(config: dict) -> str:
    """一个轮次区间占一行，便于核对轮次、限购和奖励数量。"""
    lines = ["{", f'  "version": {compact(config["version"])},',
             f'  "currency": {compact(config["currency"])},', '  "dailyPurchase": {']
    daily_purchase = config["dailyPurchase"]
    lines.extend([f'    "unlockLevel": {daily_purchase["unlockLevel"]},',
                  f'    "turnCount": {daily_purchase["turnCount"]},', '    "themes": [',
                  ",\n".join("      " + compact(theme) for theme in daily_purchase["themes"]),
                  "    ]", "  },", f'  "freeGiftRewards": {compact(config["freeGiftRewards"])},',
                  '  "periods": ['])
    period_blocks = []
    for period in config["periods"]:
        offers = []
        for offer in period["offers"]:
            themes = ",\n".join("            " + compact(theme) for theme in offer["themes"])
            header = compact({key: value for key, value in offer.items() if key != "themes"})
            offers.append('        ' + header[:-1] + ', "themes": [\n' + themes + "\n        ]}")
        block = compact({key: value for key, value in period.items() if key != "offers"})
        period_blocks.append('    ' + block[:-1] + ', "offers": [\n' + ",\n".join(offers) + "\n    ]}")
    lines.extend([",\n".join(period_blocks), "  ]", "}"])
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="只核对产物，默认模式")
    modes.add_argument("--write", action="store_true", help="重新生成服务端配置")
    args = parser.parse_args()
    config = pack_config()
    expected = render(config)
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("礼包规则产物已过期，请运行 tools/export_commerce_pack_rules.py --write")
    counts = "、".join(f'{p["periodType"]} {p["turnCount"]} 轮/{len(p["offers"])} 个 SKU' for p in config["periods"])
    print(f'已核对 {config["version"]}：021 150 轮、{counts}')


if __name__ == "__main__":
    main()
