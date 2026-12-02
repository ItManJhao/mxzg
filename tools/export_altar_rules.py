"""从策划工作簿导出祭坛服务端规则和前端确认预览所需的投影。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows


SERVER_OUTPUT = ROOT / "backend/src/main/resources/gameplay/altar-rules.json"
CLIENT_OUTPUT = ROOT / "client/assets/scripts/game/config/AltarRules.generated.ts"
CURRENCY = 900801
LEAVES = 901804
SHOP_TYPE = 100400


def items(value):
    """把策划表中的物品列表投影为跨端统一的 ID、数量。"""
    result = [{"itemId": row["item_type"], "quantity": row["item_num"]} for row in json.loads(value)]
    if any(type(value) is not int or value <= 0 for row in result for value in row.values()):
        raise ValueError("祭坛配置含无效物品或数量")
    return result


def project(source):
    """常驻货架全量上架，重生只导出已批准开放的七、八星行。"""
    [control] = [row for row in loose_rows(source / "shopcontrol.xlsx", "shopcontrol") if row["idx"] == SHOP_TYPE]
    flags = ("goods_limit", "auto_refresh_mode", "show_time", "daily_free_refresh", "manual_refresh_mode",
             "manual_limit_refresh")
    [refresh] = items(control["charge_item_cost"])
    if tuple(control[key] for key in flags) != (0, 0, 0, 0, 1, 1) or refresh != {
        "itemId": CURRENCY, "quantity": 4500,
    }:
        raise ValueError("祭坛固定货架或手动补货口径已变化")

    products = []
    for row in loose_rows(source / "shopsacrifice.xlsx", "shopsacrifice"):
        [reward] = items(row["item_type"])
        [cost] = items(row["need_item"])
        if cost["itemId"] != CURRENCY or reward["quantity"] != 50 or row["buy_limit"] != 1:
            raise ValueError(f"无效的祭坛商品：{row['idx']}")
        products.append({"productId": row["idx"], **reward, "price": cost["quantity"], "limit": row["buy_limit"]})
    products.sort(key=lambda row: row["productId"])
    if ([row["productId"] for row in products] != list(range(1, 12))
            or [row["price"] for row in products] != [9000] * 2 + [7200] * 6 + [4500] * 3):
        raise ValueError("祭坛固定货架的档位或价格已变化")

    reborn = []
    for row in loose_rows(source / "heroreborn.xlsx", "heroreborn"):
        if row["star"] not in (7, 8):
            continue
        cost = items(row["cost"])
        own = items(row["reback_hero_chip"])
        random = items(row["reback_elem_chip"])
        if len(cost) != 1 or cost[0]["itemId"] != LEAVES or len(own) != 1 or len(random) != 2:
            raise ValueError(f"无效的英雄重生行：{row['idx']}")
        reborn.append({"templateId": row["hero"], "star": row["star"], "cost": cost, "rewards": own + random})
    keys = {(row["templateId"], row["star"]) for row in reborn}
    if not keys or len(keys) != len(reborn):
        raise ValueError("缺少英雄重生配置或模板和星级重复")

    stars = [{"star": row["star"], "sacrificeItemRefund": items(row["sacrifice_item_refund"]),
              "upstarCost": items(row["upstar_cost"]), "needItem": items(row["need_item"])}
             for row in loose_rows(source / "herostar.xlsx", "herostar")]
    vip = {row["vip_level"]: row["sacrifice_bonus"] for row in loose_rows(source / "goddessvip.xlsx", "goddessvip")}
    if [row["star"] for row in stars] != list(range(1, 15)) or vip != {**dict.fromkeys(range(12), 0), 12: 10, 13: 20}:
        raise ValueError("祭坛星级或契约 VIP 加成表已变化")
    return {"shop": {"shopType": SHOP_TYPE, "currencyItemId": CURRENCY, "refreshCost": refresh["quantity"],
                     "maxRefreshCount": control["daily_charge_refresh"], "products": products},
            "reborn": reborn, "stars": stars, "vipBonuses": vip}


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def client_projection(rules):
    """前端预览和星级筛选复用同批生成数据，货架来自服务端回包。"""
    return (
        "// 由 tools/export_altar_rules.py 生成，修改策划源表后重新导出。\n"
        "type AltarItem = Readonly<{ itemId: number; quantity: number }>;\n"
        "type RebornRule = Readonly<{ templateId: number; star: number; cost: readonly AltarItem[];"
        " rewards: readonly AltarItem[] }>;\n"
        "type StarRule = Readonly<{ star: number; sacrificeItemRefund: readonly AltarItem[];"
        " upstarCost: readonly AltarItem[]; needItem: readonly AltarItem[] }>;\n"
        "export const ALTAR_REBORN_RULES: readonly RebornRule[] = " + compact(rules["reborn"]) + ";\n"
        "export const ALTAR_STAR_RULES: readonly StarRule[] = " + compact(rules["stars"]) + ";\n"
        "export const ALTAR_VIP_BONUSES: Readonly<Record<number, number>> = " + compact(rules["vipBonuses"]) + ";\n"
    )


def main():
    """生成两端规则产物，默认核对已有文件。"""
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules = project(DEFAULT_SRC)
    for path, expected in ((SERVER_OUTPUT, compact(rules) + "\n"), (CLIENT_OUTPUT, client_projection(rules))):
        if args.write:
            path.write_text(expected, encoding="utf-8", newline="\n")
        elif path.read_text(encoding="utf-8") != expected:
            raise SystemExit(f"祭坛规则产物已过期：{path}。请运行 tools/export_altar_rules.py --write")
    print(f"祭坛规则一致：{len(rules['shop']['products'])} 档商品、{len(rules['reborn'])} 条重生规则")


if __name__ == "__main__":
    main()
