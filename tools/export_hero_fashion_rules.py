"""校验生效表交集，导出英雄皮肤权益、券、属性和沙盒商店。旧券与旧强化行不扩大开放范围。"""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "backend/src/main/resources/gameplay/hero-fashion-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/HeroFashionRules.generated.ts"
# 仅核验已审定的交集。价格、文案、逐档属性及券映射均从原表读取。
ACTIVE = {30101001: (10105008, 906202, 906203), 30305001: (10305007, 906211, 906212),
          30201211: (10205021, 906231, 906232), 30205221: (10205022, 906291, 906292)}
PRODUCTS = {3303: 30201211, 3308: 30305001}
FRAGMENT = 906201


def check(ok, key):
    if not ok:
        raise ValueError(f"皮肤生效表不符，请复核 {key}")


def rows(name):
    book = load_workbook(ROOT / f"config/gameconfig/{name}.xlsx", read_only=True, data_only=True)
    try:
        sheet = "Sheet1" if name in ("herofashionup", "herofashionunlock", "decompositionitem") else name
        data = book[sheet].iter_rows(min_row=3, values_only=True)
        keys = next(data)
        return [dict(zip(keys, row)) for row in data if any(row)]
    finally:
        book.close()


def unique(data, key):
    result = {row[key]: row for row in data}
    check(len(data) == len(result) and None not in result, key)
    return result


def item(item_id, amount):
    return dict(item_type=item_id, item_num=amount)


def levels(fashion, upgrades):
    """按当前等级取整行，其中满级没有下一档消耗。"""
    by_level = unique([r for r in upgrades if r["fashion_id"] == fashion], "level")
    check(sorted(by_level) == list(range(11)), fashion)
    result = []
    for level, row in sorted(by_level.items()):
        need = json.loads(row["need_item"])
        check(need == ([] if level == 10 else [item(FRAGMENT, 10 + level * 2)]), row)
        raw = json.loads(row["ability"])
        attrs = {int(k): n for pair in raw for k, n in pair.items()}
        check(len(raw) == 4 and all(len(p) == 1 for p in raw)
              and set(attrs) == {101, 102, 201, 207 if fashion == 30201211 else 208}
              and all(type(v) is int and 0 < v <= 10000 for v in attrs.values()), row)
        result.append(dict(level=level, cost=need[0]["item_num"] if need else 0, attributes=attrs))
    return result


def project():
    definitions = unique(rows("herofashion"), "fashion_id")
    unlock = unique(rows("herofashionunlock"), "item_type")
    refunds = unique(rows("decompositionitem"), "item_type")
    upgrades = rows("herofashionup")
    heads = unique(rows("headunlock"), "icon")
    items = unique(rows("item"), "idx")
    check(definitions.keys() == ACTIVE.keys() and len(unlock) == 58 and len(upgrades) == 319, "四款交集")
    check((items[FRAGMENT]["type"], items[FRAGMENT]["mode"]) == (6, 2)
          and json.loads(items[FRAGMENT]["source"])[0]["source"] == 86, FRAGMENT)
    fashions = []
    for fid, row in definitions.items():
        check(row["skill"] == row["skill_level"] == 0 and not row["fashion_path"], fid)
        task = json.loads(heads[fid]["unlock_task"])
        check(heads[fid]["unlock_type"] == 4 and task == dict(type="GET_NEW_FASHION", target=1, condition=fid), fid)
        tickets = unique([u for u in unlock.values() if u["fashion_id"] == fid], "type")
        check(set(tickets) == {0, 1} and (row["hero_type"], tickets[0]["item_type"],
                                         tickets[1]["item_type"]) == ACTIVE[fid], fid)
        vouchers = []
        for kind, ticket in sorted(tickets.items()):
            vid = ticket["item_type"]
            check(ticket["time_limit"] == kind * 604800, ticket)
            check((items[vid]["type"], items[vid]["mode"], items[vid]["decomposition"]) == (13, 13, 1), vid)
            reward = json.loads(refunds[vid]["reward"])
            check(reward == [item(FRAGMENT, 10 if kind else 48)], vid)
            vouchers.append(dict(itemId=vid, seconds=ticket["time_limit"], fragments=reward[0]["item_num"]))
        fashions.append(dict(fashionId=fid, templateId=row["hero_type"], nameKey=row["fashion_name"],
                             descriptionKey=row["fashion_desc"], skill=row["skill"], tickets=vouchers,
                             levels=levels(fid, upgrades)))

    gate, = [v for v in rows("opencondition") if v["atom"] == "hero_skin_shop"]
    day, = [v["value"] for v in rows("system") if v["key"] == "open_skin_store_days"]
    check((gate["open"], gate["condition_type"], gate["condition_value"], gate["world_level"], day)
          == (5, 1, 24, 1, 8), "永久店")
    products = unique(rows("heroskinshop"), "buy_gem_id")
    check(products.keys() == PRODUCTS.keys(), "永久店商品")
    gems = unique(rows("buygem"), "idx")
    shops = []
    for pid, row in products.items():
        fid = row["fashion_type"]
        gem = gems[pid]
        check(fid == PRODUCTS[pid] and row["buy_limit"] == 1 and row["discount"] == 100, row)
        rewards = json.loads(row["item_type"])
        check(rewards == json.loads(gem["item"]) == [item(900002, 2880), item(ACTIVE[fid][1], 1)]
              and gem["kind"] == 43 and gem["rmb"] == 4999, pid)
        shops.append(dict(fashionId=fid, productId=pid, itemId=rewards[1]["item_type"],
                          diamonds=rewards[0]["item_num"], priceCents=gem["rmb"],
                          element=row["elem"], order=row["fashion_order"]))
    return dict(minimumLevel=gate["condition_value"], minimumDay=day, fragmentId=FRAGMENT,
                fashions=fashions, shops=shops)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules = project()
    backend = json.dumps(rules, separators=(",", ":")) + "\n"
    # 客户端保留沙盒展示价，实际订单金额和资格由服务端决定。
    for fashion in rules["fashions"]:
        del fashion["skill"]
    client = ("// 英雄皮肤展示表，由 tools/export_hero_fashion_rules.py 生成。权益及商店状态以服务端为准。\n"
              "export const HERO_FASHION_RULES = " + json.dumps(rules, separators=(",", ":")) + " as const;\n")
    for path, content in [(SERVER, backend), (CLIENT, client)]:
        if args.write:
            path.write_bytes(content.encode("utf-8"))
        elif not path.is_file() or path.read_text(encoding="utf-8") != content:
            raise SystemExit(f"{path} 已漂移，请运行 {Path(__file__).name} --write")
    print("Hero fashion: 4 active, 8 tickets, 44 levels, 2 sandbox products")


if __name__ == "__main__":
    main()
