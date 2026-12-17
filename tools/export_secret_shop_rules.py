"""按日服 41A 从仓库同源表导出秘境商城报价。默认只读校验，--write 才更新服务端资源。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, read_book, write_json

OUTPUT = ROOT / "backend/src/main/resources/gameplay/secret-shop-rules.json"


def item_amount(raw):
    """商品和价格都只允许一个物品，保留真实配置 ID 和每份数量。"""
    [item] = json.loads(raw)
    item_id, quantity = item["item_type"], item["item_num"]
    if type(item_id) is not int or item_id <= 0 or type(quantity) is not int or quantity <= 0:
        raise ValueError(f"秘境商城物品或数量无效 {raw}")
    return item_id, quantity


def project(source=DEFAULT_SRC):
    """只接受永久固定货架，按日服 idx 排序，拒绝带入旧客户端 35 项目录。"""
    controls = read_book(source / "shopcontrol.xlsx")[0]["rows"]
    [control] = [row for row in controls if row["idx"] == 101900]
    if (control["shop_type"] != "superhero" or control["cost_item"] != 901817
            or control["goods_limit"] != 0 or control["auto_refresh_mode"] != 0
            or control["manual_refresh_mode"] != 0):
        raise ValueError("秘境商城 101900 的货币或刷新配置不符")

    rows = read_book(source / "shopsuperhero.xlsx")[0]["rows"]
    if len(rows) != 30:
        raise ValueError(f"秘境商城应有 30 件商品，实际 {len(rows)} 件")
    offers = []
    items = set()
    for product_id, row in enumerate(sorted(rows, key=lambda row: row["idx"]), 1):
        item, quantity = item_amount(row["item_type"])
        currency, cost = item_amount(row["need_item"])
        if (type(row["idx"]) is not int or row["idx"] != product_id or item in items
                or quantity != 50 or currency != control["cost_item"] or cost != (35 if product_id <= 14 else 70)
                or type(row["buy_limit"]) is not int or row["buy_limit"] != 0):
            raise ValueError(f"秘境商城商品 {row['idx']} 的货号、碎片、价格或限购不符")
        items.add(item)
        offers.append({
            "productId": row["idx"],
            "itemId": item,
            "quantity": quantity,
            "costItemId": currency,
            "costQuantity": cost,
            "buyLimit": row["buy_limit"],
        })
    return {"offers": offers}


def main():
    """复用仓库统一的 JSON 序列化格式，投影漂移时返回非零退出码。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    payload = project()
    if args.write:
        write_json(OUTPUT, payload, indent=2)
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != json_content(payload, indent=2):
        raise SystemExit("秘境商城规则存在漂移，请运行 tools/export_secret_shop_rules.py --write")
    print("秘境商城 101900 规则一致，30 件商品，三系 14 件、光暗 16 件")


if __name__ == "__main__":
    main()
