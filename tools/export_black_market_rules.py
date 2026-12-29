"""从原策划表导出黑市页签、货架和刷新规则，由服务端提供展示与成交依据。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows


OUTPUT = ROOT / "backend/src/main/resources/gameplay/black-market-rules.json"
STALL = 100800
ARENA = 100500
FASHION = 101500

# 单服差异：保留原 15 件商品和编号。只在每日道具摊追加，原来源 78、87、99 未开放。
SINGLE_SERVER_STALL = (
    # 编号、最低角色等级、道具、每份数量、钻价、每日份数上限
    (16, 100, 901903, 1, 200, 10),
    (17, 100, 902054, 1, 500, 5),
    (18, 32, 901807, 1, 200, 2),
    (19, 1, 906201, 1, 100, 2),
    (20, 110, 902047, 100, 100, 5),
    (21, 60, 902036, 2, 200, 5),
    # 两域分别限购，保留异界店 102500 原始目录及未开放状态。
    (22, 140, 901826, 1, 100, 6),
    (23, 140, 901827, 1, 100, 6),
)

# 有些旧工作簿沿用复制模板页名。竞技货架由现有竞技场规则提供。
CATALOGS = {
    STALL: ("shopstall", "shopstall"),
    101000: ("shophero", "shopprophecy"),
    100300: ("shopprophecy", "shopprophecy"),
    102100: ("shopsuperrank", "shopsuperhero"),
    102300: ("shoptimetower", "shopsuperhero"),
    FASHION: ("shopfashion", "shopprophecy"),
    102200: ("shopfloatingisland", "shopsuperhero"),
    102500: ("shopdifferentworld", "shopprophecy"),
    102800: ("shopcountrywar", "shopcountrywar"),
    101700: ("shopchampion", "shopchampion"),
}


def project(source):
    """保留原页签门槛和实际价格。活动未接通的页签只导出策划目录。"""
    [gate] = [row for row in loose_rows(source / "opencondition.xlsx", "opencondition")
              if row["atom"] == "main_black_market"]
    if gate["condition_type"] != 1 or gate["world_level"] != 1:
        raise ValueError("黑市开放条件已变化")

    controls = {row["idx"]: row for row in loose_rows(source / "shopcontrol.xlsx", "shopcontrol")}
    stall = controls[STALL]
    if (stall["goods_limit"], stall["auto_refresh_mode"], stall["auto_goods_refresh"],
            stall["auto_limits_refresh"], stall["cost_item"]) != (0, 1, 1, 1, 900002):
        raise ValueError("黑市道具摊位规则已变化")

    fashion = controls[FASHION]
    if (fashion["goods_limit"], fashion["auto_refresh_mode"], fashion["cost_item"],
            fashion["manual_refresh_mode"], fashion["daily_free_refresh"], fashion["zero_free_refresh"],
            fashion["show_time"]) != (0, 1, 906201, 0, 0, 0, 1):
        raise ValueError("黑市皮肤摊位规则已变化")

    pages = sorted(loose_rows(source / "blackshopconfig.xlsx", "battlehalo"), key=lambda row: row["idx"])
    if len(pages) != len(CATALOGS) + 1 or {row["tag"] for row in pages} != set(CATALOGS) | {ARENA}:
        raise ValueError("黑市实际页签归属已变化")
    language_ids = {str(row["label"]) for row in pages}
    names = {str(row["key"]): row["value"] for row in loose_rows(source / "language.xlsx", "language")
             if str(row["key"]) in language_ids}
    item_ids = {row["idx"] for row in loose_rows(source / "item.xlsx", "item")}
    tabs = []
    for row in pages:
        shop_type = row["tag"]
        control = controls[shop_type]
        if row["level"] < 1 or control["manual_refresh_mode"] != 0 or control["auto_refresh_mode"] not in (0, 1, 2, 3):
            raise ValueError(f"黑市页签刷新或等级配置已变化：{shop_type}")
        source_file = CATALOGS.get(shop_type)
        products = [] if source_file is None else project_catalog(source, source_file, item_ids, shop_type)
        if shop_type == FASHION and (row["level"] != 1 or [p["itemId"] for p in products]
                                     != [906203, 906232, 906292, 906212]):
            raise ValueError("皮肤货架门槛或体验券顺序已变化")
        tabs.append({
            "shopType": shop_type, "name": names[str(row["label"])], "minimumLevel": row["level"],
            "refreshMode": control["auto_refresh_mode"], "currencyItemId": control["cost_item"],
            "showRefreshTime": control["show_time"] == 1, "products": products,
        })
    return {"minimumLevel": gate["condition_value"], "tabs": tabs}


def project_catalog(source, source_file, item_ids, shop_type):
    """提取各摊位的一份商品和对应成交价格，拒绝丢失多项奖励或价格。"""
    basename, sheet = source_file
    products = []
    for row in loose_rows(source / f"{basename}.xlsx", sheet):
        [reward] = json.loads(row["item_type"])
        [cost] = json.loads(row["need_item"])
        product = {
            "id": row["idx"], "minimumLevel": row.get("appear_level", 1),
            "requiredClergy": row.get("clergy_require", 0), "itemId": reward["item_type"],
            "quantity": reward["item_num"], "costItemId": cost["item_type"],
            "costQuantity": cost["item_num"], "purchaseLimit": row["buy_limit"],
            "discount": row.get("discount", 100),
        }
        if (any(type(value) is not int or value < 0 for value in product.values())
                or any(product[key] == 0 for key in ("id", "minimumLevel", "quantity", "costQuantity", "discount"))
                or product["discount"] > 100 or product["itemId"] not in item_ids
                or product["costItemId"] not in item_ids or row.get("noble_require", 0) != 0
                or shop_type == STALL and (product["costItemId"] != 900002 or product["purchaseLimit"] <= 0)
                or shop_type == FASHION and (
                    product["costItemId"], product["costQuantity"], product["quantity"], product["purchaseLimit"],
                    product["minimumLevel"], product["requiredClergy"], product["discount"]
                ) != (906201, 20, 1, 1, 1, 0, 100)):
            raise ValueError(f"黑市商品配置无效：{shop_type}/{product['id']}")
        products.append(product)
    if not products or len(products) != len({product["id"] for product in products}):
        raise ValueError(f"黑市货架为空或商品编号重复：{shop_type}")
    products.sort(key=lambda product: product["id"])
    if shop_type == STALL:
        if [p["id"] for p in products] != list(range(1, 16)):
            raise ValueError("道具摊原表编号变化，请复核单服扩展")
        for index, level, item_id, quantity, price, limit in SINGLE_SERVER_STALL:
            if item_id not in item_ids or any(p["itemId"] == item_id for p in products):
                raise ValueError(f"单服材料缺失或重复：{item_id}")
            products.append({
                "id": index, "minimumLevel": level, "requiredClergy": 0, "itemId": item_id, "quantity": quantity,
                "costItemId": 900002, "costQuantity": price, "purchaseLimit": limit, "discount": 100,
            })
    return products


def main():
    """仅显式传入 --write 时更新服务端投影，默认检查策划表与产物一致。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    content = json.dumps(project(DEFAULT_SRC), ensure_ascii=False, separators=(",", ":")) + "\n"
    if args.write:
        OUTPUT.write_text(content, encoding="utf-8", newline="\n")
    elif OUTPUT.read_text(encoding="utf-8") != content:
        raise SystemExit("黑市投影已过期，请运行 tools/export_black_market_rules.py --write")


if __name__ == "__main__":
    main()
