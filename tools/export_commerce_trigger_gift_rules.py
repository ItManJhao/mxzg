"""导出 13060 首批触发礼包。共用仓库工作簿的触发和限购数据，奖励读取日服 H5 生效行的版本化摘录。"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from export_gameconfig import loose_rows


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
JP_EXTRACT = SOURCE / "commerce-trigger-gift-jp.json"
JP_LUA = "客户端/web-jpn/jp-overlay/src/config/buygem.lua"
JP_REVISION = "11f119e8cfce2bfa3b47ef07cbb6e9ebd94119e6"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/commerce-trigger-gift-rules.json"

# 拆单 1 确认的 SKU 和实付分。710 与 901～918 留待后续立项。
PRICES = {
    101: 3000, 102: 3000, 103: 6800, 104: 6800, 105: 12800,
    106: 32800, 107: 32800, 108: 32800, 109: 32800, 110: 32800, 111: 32800,
    701: 6800, 702: 12800, 703: 12800, 704: 32800, 705: 32800,
    706: 3000, 707: 3000, 708: 6800, 709: 3000, 711: 19800,
    801: 3000, 802: 6800, 803: 12800, 804: 32800, 805: 32800,
    806: 32800, 807: 32800, 808: 32800, 809: 32800, 810: 32800,
}
# 日服生效表的 709 与 708 同为 28，客户端稳定排序仍可按 SKU 区分。
JP_SORT_OVERRIDES = {709: (29, 28)}
TRIGGERS = (
    (4, "promotionlimitedset", "star"),
    (12, "promotionlimitedsetlevel", "level"),
    (13, "promotionlimitedsetchapter", "chapter"),
)
ROW = re.compile(r"^\t\t\[(\d+)] = \{\n(.*?)^\t\t},", re.MULTILINE | re.DOTALL)
ITEM = re.compile(r"\{item_num=(\d+),item_type=(\d+)}")


def require(valid: bool, description: str) -> None:
    if not valid:
        raise ValueError(description)


def compact(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def read_table(name: str, sheet: str | None = None) -> list[dict]:
    return loose_rows(SOURCE / (name + ".xlsx"), sheet or name)


def source_lines(path: Path) -> dict:
    """从已确认的日服 H5 覆盖文件保留首批 SKU 的生效发奖顺序和定位信息。"""
    lua = path.read_text(encoding="utf-8-sig")
    products = []
    for row in ROW.finditer(lua):
        sku = int(row[1])
        if sku not in PRICES:
            continue
        fields = dict(re.findall(r"^\t\t\t(\w+) = (.*),$", row[2], re.MULTILINE))
        require(int(fields["idx"]) == sku and fields["item"].startswith("{")
                and fields["item"].endswith("}"), f"日服商品字段无效：{sku}")
        raw_rewards = fields["item"][1:-1]
        entries = list(ITEM.finditer(raw_rewards))
        require(",".join(entry[0] for entry in entries) == raw_rewards, f"日服奖励字段无效：{sku}")
        products.append({
            "skuId": sku,
            "line": lua.count("\n", 0, row.start()) + 1,
            "kind": int(fields["kind"]),
            "sortOrder": int(fields["sort"]),
            "icon": int(fields["icon"]),
            "rewards": [[int(entry[2]), int(entry[1])] for entry in entries],
        })
    require([row["skuId"] for row in products] == sorted(PRICES), "日服生效行与开放白名单不一致")
    return {
        "repository": "mxzg-h5-jp",
        "revision": JP_REVISION,
        "path": JP_LUA,
        "normalizedTextSha256": digest(lua),
        "products": products,
    }


def render_rows(metadata: dict, key: str, rows: list[dict]) -> str:
    """每档商品占一行，保留来源和生成配置的可审阅差异。"""
    lines = ["{"]
    lines.extend(f"  {compact(name)}: {compact(value)}," for name, value in metadata.items())
    lines.append(f"  {compact(key)}: [")
    lines.append(",\n".join("    " + compact(row) for row in rows))
    lines.extend(["  ]", "}"])
    return "\n".join(lines) + "\n"


def open_day_limits(sku: int, rows: list[dict]) -> tuple[list[int], list[int]]:
    """解析 D1～D3 以及 D4 起复用的限额，确保开服日区间连续完整。"""
    if sku >= 700:
        return [1] * 4, [1] * 4
    limits = sorted((row for row in rows if row["type"] == sku), key=lambda row: row["start_day"])
    start_day = 1
    for row in limits:
        require(row["start_day"] == start_day and row["end_day"] >= start_day
                and 1 <= row["buy_max_num"] <= 99 and 1 <= row["show_max_num"] <= 99,
                f"开服日限区间异常：{sku}/{start_day}")
        start_day = row["end_day"] + 1
    require(start_day == 1_000_000 and limits[-1]["start_day"] <= 4,
            f"开服日限需要重新确认 D4 起的区间：{sku}")
    days = [next(row for row in limits if row["start_day"] <= day <= row["end_day"]) for day in range(1, 5)]
    return [row["buy_max_num"] for row in days], [row["show_max_num"] for row in days]


def checked_rewards(sku: int, jp: list, old_json: str) -> list[dict]:
    """校验日服生效奖励完整性，防止未经审批引入不同物品或延后范围的奖励。"""
    old = json.loads(old_json)
    require(jp and all(len(pair) == 2 and all(type(value) is int and value > 0 for value in pair) for pair in jp),
            f"日服生效奖励无效：{sku}")
    jp_ids = {item_id for item_id, _ in jp}
    require(len(jp_ids) == len(jp) and jp_ids == {row["item_type"] for row in old} and 905216 not in jp_ids,
            f"日服奖励 ID 与已确认的旧版范围不一致：{sku}")
    return [{"itemId": item_id, "quantity": quantity} for item_id, quantity in jp]


def build_rules(snapshot: dict) -> tuple[dict, list[dict], list[int]]:
    """按工作簿触发阈值和已确认价格投影游戏运行配置，运行环境只读取产物。"""
    gate, = [row for row in read_table("opencondition") if row.get("atom") == "act_limit_gift"]
    require((gate["condition_type"], gate["condition_value"]) == (1, 5), "触发礼包开放等级发生变化")
    require((snapshot["repository"], snapshot["revision"], snapshot["path"]) == ("mxzg-h5-jp", JP_REVISION, JP_LUA)
            and re.fullmatch(r"[0-9a-f]{64}", snapshot["normalizedTextSha256"]), "日服配置来源异常")
    require([row["skuId"] for row in snapshot["products"]] == sorted(PRICES), "日服生效行与开放白名单不一致")
    jp = {row["skuId"]: row for row in snapshot["products"]}
    old = {row["idx"]: row for row in read_table("buygem")}
    day_rows = read_table("promotionlimitedsetday", "promotionlimitedset")
    rules = []
    changed_skus = []
    for kind, table, threshold_key in TRIGGERS:
        for row in read_table(table):
            sku = row["idx"]
            if sku not in PRICES:
                continue
            once = kind != 4
            old_sort = old[sku]["sort"]
            jp_sort = jp[sku]["sortOrder"]
            require(jp[sku]["kind"] == old[sku]["kind"] == kind
                    and (old_sort, jp_sort) == JP_SORT_OVERRIDES.get(sku, (old_sort, old_sort))
                    and jp[sku]["icon"] == old[sku]["icon"]
                    and (old[sku]["limit_type"], old[sku]["limit_times"]) == ((4, 1) if once else (0, 0)),
                    f"触发礼包商品类型、排序或限购规则发生变化：{sku}")
            buy, show = open_day_limits(sku, day_rows)
            rewards = checked_rewards(sku, jp[sku]["rewards"], old[sku]["item"])
            if {item_id: quantity for item_id, quantity in jp[sku]["rewards"]} != {
                    item["item_type"]: item["item_num"] for item in json.loads(old[sku]["item"])}:
                changed_skus.append(sku)
            # 旧版页签与详情面板都使用 buygem.icon 路由，三系和光暗箱保留各自路由。
            rules.append({
                "skuId": sku, "kind": kind, "tabGroup": jp[sku]["icon"], "sortOrder": jp_sort,
                "threshold": row[threshold_key], "durationMs": row["last_time"] * 1000,
                "priceMinor": PRICES[sku], "once": once, "buyMaxByDay": buy, "showMaxByDay": show,
                "rewards": rewards,
            })
    rules.sort(key=lambda rule: rule["skuId"])
    require([rule["skuId"] for rule in rules] == sorted(PRICES), "触发条件与开放白名单不一致")
    metadata = {"currency": "CNY", "unlockLevel": gate["condition_value"]}
    version = "v106-" + digest(compact({**metadata, "rules": rules}))[:16]
    return {"version": version, **metadata}, rules, sorted(changed_skus)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="只核对产物，默认模式")
    modes.add_argument("--write", action="store_true", help="重新生成服务端配置")
    parser.add_argument("--verify-jp-source", type=Path, metavar="BUYGEM_LUA", help="可选，复核日服源码摘录")
    args = parser.parse_args()

    snapshot = json.loads(JP_EXTRACT.read_text(encoding="utf-8"))
    if args.verify_jp_source is not None:
        require(snapshot == source_lines(args.verify_jp_source), "日服 H5 生效配置与仓库摘录不一致")
    metadata, rules, changed = build_rules(snapshot)
    expected = render_rows(metadata, "rules", rules)
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("触发礼包规则产物已过期，请运行 tools/export_commerce_trigger_gift_rules.py --write")
    print(f"已核对 {metadata['version']}：{len(rules)} 档，日服奖励数量变化 {len(changed)} 档 {changed}")


if __name__ == "__main__":
    main()
