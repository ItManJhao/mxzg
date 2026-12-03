"""从策划工作簿导出祈福盘面、幸运档和四叶草商店规则。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows


OUTPUT = ROOT / "backend/src/main/resources/gameplay/blessing-pool-rules.json"
SHOP_TYPE = 100200
CLOVER = 900703


def items(value):
    """检查所有道具与数量后，保留配置顺序和可选的行内权重。"""
    result = []
    for row in json.loads(value):
        item = {"itemId": row["item_type"], "quantity": row["item_num"]}
        if "chance" in row:
            item["weight"] = row["chance"]
        if any(type(number) is not int or number <= 0 for number in item.values()):
            raise ValueError("祈福配置含无效的物品、数量或权重")
        result.append(item)
    if not result:
        raise ValueError("祈福配置存在空物品列表")
    return result


def project_boards(source):
    """将包含八个位置的原始等级闭区间合为一盘规则。"""
    boards = {}
    for row in loose_rows(source / "wishpoolreward.xlsx", "wishpoolreward"):
        key = (row["wishpool_type"], row["min_lv"], row["max_lv"])
        slot = row["place"]
        candidates = items(row["reward"])
        if (row["place_chance"] <= 0 or row["gain_limit"] != slot % 2
                or row["rare_broadcast"] != int(slot == 1) or any("weight" not in item for item in candidates)):
            raise ValueError(f"祈福池格位配置无效：{row['idx']}")
        boards.setdefault(key, []).append({
            "slotIndex": slot, "rowIdx": row["idx"], "weight": row["place_chance"],
            "gainLimit": row["gain_limit"], "rare": bool(row["rare_broadcast"]), "rewards": candidates,
        })
    if sorted(boards) != [(1, 1, 29), (1, 30, 49), (1, 50, 999), (2, 1, 49), (2, 50, 999)]:
        raise ValueError("祈福盘面等级范围有变")
    if sorted(slot["rowIdx"] for slots in boards.values() for slot in slots) != list(range(1, 41)):
        raise ValueError("祈福盘面应有 40 条原始格位")
    result = []
    for (pool, minimum, maximum), slots in sorted(boards.items()):
        slots.sort(key=lambda slot: slot["slotIndex"])
        if [slot["slotIndex"] for slot in slots] != list(range(1, 9)):
            raise ValueError(f"祈福盘面缺少位置或位置重复：{pool}/{minimum}")
        result.append({"poolType": pool, "minLevel": minimum, "maxLevel": maximum, "slots": slots})
    return result


def project_pools(source):
    """导出每池的主动刷新、抽价、固定产出与幸运值门槛。"""
    system = {row["key"]: row["value"] for row in loose_rows(source / "system.xlsx", "system") if "key" in row}
    draw_rows = list(loose_rows(source / "wishpoolneed.xlsx", "wishpoolneed"))
    # 幸运表沿用 wishpoolneed 页签名。
    lucky_rows = list(loose_rows(source / "wishpoolluckyreward.xlsx", "wishpoolneed"))
    cooldown = system["wishpool_free_refresh_cd"]
    if type(cooldown) is not int or cooldown <= 0 or len(draw_rows) != 4 or len(lucky_rows) != 10:
        raise ValueError("祈福冷却、抽价或幸运值表配置无效")
    pools = []
    for pool, name in ((1, "normal"), (2, "advance")):
        refresh_cost = system[f"wishpool_{name}_refresh_cost_gem"]
        [fixed_reward] = items(system[f"wishpool_{name}_gain_item_each_play"])
        if (type(refresh_cost) is not int or refresh_cost <= 0 or fixed_reward["itemId"] != CLOVER
                or system[f"blessing_pool_{name}_daily_free_times"] != 1):
            raise ValueError(f"祈福池刷新或固定产出无效：{pool}")
        draws = []
        for row in sorted(draw_rows, key=lambda row: row["play_time"]):
            if row["wishpool_type"] != pool:
                continue
            [cost] = items(row["need_item"])
            if cost["itemId"] != 900700 + pool or row["add_lucky_value"] <= 0:
                raise ValueError(f"祈福费用或幸运值无效：{row['idx']}")
            draws.append({"count": row["play_time"], "cost": cost, "luckyValue": row["add_lucky_value"]})
        lucky = [{"rewardId": row["idx"], "threshold": row["lucky_value_need"], "items": items(row["reward"])}
                 for row in sorted(lucky_rows, key=lambda row: row["idx"]) if row["type"] == pool]
        if ([row["count"] for row in draws] != [1, 10]
                or [row["rewardId"] for row in lucky] != list(range(1 + (pool - 1) * 5, 1 + pool * 5))
                or [row["threshold"] for row in lucky] != [100, 300, 500, 700, 1000]):
            raise ValueError(f"祈福抽数或幸运档有变：{pool}")
        pools.append({"poolType": pool, "refreshCost": refresh_cost, "fixedReward": fixed_reward,
                      "draws": draws, "luckyRewards": lucky})
    return cooldown, pools


def project_shop(source):
    """独立货架从 100200 配置产生，价格和手动刷新均使用四叶草。"""
    [control] = [row for row in loose_rows(source / "shopcontrol.xlsx", "shopcontrol") if row["idx"] == SHOP_TYPE]
    flags = ("auto_goods_refresh", "auto_limits_refresh", "manual_goods_refresh", "manual_limit_refresh",
             "zero_free_refresh", "daily_free_refresh")
    [refresh] = items(control["charge_item_cost"])
    if (control["goods_limit"] != 8 or control["auto_refresh_mode"] != 1 or control["manual_refresh_mode"] != 1
            or tuple(control[key] for key in flags) != (1, 1, 1, 1, 0, 0)
            or refresh["itemId"] != CLOVER or control["cost_item"] != CLOVER):
        raise ValueError("四叶草商店的换架、限购或币种配置有变")
    products = []
    for row in loose_rows(source / "shopwishpool.xlsx", "shopwishpool"):
        [reward] = items(row["item_type"])
        [cost] = items(row["need_item"])
        if cost["itemId"] != CLOVER or row["buy_limit"] != 1 or row["chance"] <= 0:
            raise ValueError(f"四叶草商店商品配置无效：{row['idx']}")
        products.append({"productId": row["idx"], **reward, "price": cost["quantity"],
                         "limit": row["buy_limit"], "weight": row["chance"]})
    products.sort(key=lambda row: row["productId"])
    if [row["productId"] for row in products] != list(range(1, 24)):
        raise ValueError("四叶草商店应有 23 档商品")
    return {"shopType": SHOP_TYPE, "size": control["goods_limit"], "currencyItemId": CLOVER,
            "refreshCost": refresh["quantity"], "products": products}


def main():
    """生成或核对确定性的服务端规则产物。"""
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    cooldown, pools = project_pools(DEFAULT_SRC)
    boards = project_boards(DEFAULT_SRC)
    shop = project_shop(DEFAULT_SRC)
    value = {"freeCooldownSeconds": cooldown, "pools": pools, "boards": boards, "shop": shop}
    expected = json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n"
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("祈福规则产物已过期，请执行 tools/export_blessing_pool_rules.py --write")
    print(f"祈福规则一致：{sum(len(row['slots']) for row in boards)} 格、"
          f"{sum(len(pool['luckyRewards']) for pool in pools)} 档幸运奖励、{len(shop['products'])} 档商品")


if __name__ == "__main__":
    main()
