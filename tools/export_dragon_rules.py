"""从有效工作表导出圣龙养成、鉴定、圣物与隐藏日商规则。默认只校验，--write 同步两端。"""

import argparse
import json
from collections import Counter
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "backend/src/main/resources/gameplay/dragon-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/DragonRules.generated.ts"
# 累充跟随当前发行区，以 game_role.total_recharge 的同币种最小单位比较。
RECHARGE_UNIT = "CNY_MINOR"
RECHARGE = (0, 499, 3000, 15000, 30000, 0)
TRANSITIONS = {10: 10, 31: 20, 62: 40, 93: 60, 124: 80, 155: 100, 186: 120}
SELL = ((70, 150, 300, 580, 1080), (25, 55, 125, 260, 640), (15, 30, 72, 156, 300))


def check(condition, message):
    if not condition:
        raise ValueError(message)


def rows(name, fields, sheet=None):
    """按原表第三行的字段名校验，避免列位变更后错读价格。"""
    book = load_workbook(ROOT / f"config/gameconfig/{name}.xlsx", read_only=True, data_only=True)
    try:
        columns = tuple(fields.split())
        source = book[sheet or name].iter_rows(min_row=3, max_col=len(columns), values_only=True)
        check(next(source) == columns, f"{name} 字段变化")
        data = [row for row in source if any(value is not None for value in row)]
        check(len({row[0] for row in data}) == len(data), f"{name} 存在重复行号")
        return data
    finally:
        book.close()


def items(raw):
    """费用和单件奖励使用相同配置形态，不接受重复 ID 或非正数量。"""
    values = json.loads(raw)
    pairs = {v["item_type"]: v["item_num"] for v in values}
    check(len(pairs) == len(values) and all(type(k) is int and type(n) is int and n > 0
                                           for k, n in pairs.items()), f"道具配置无效 {raw}")
    return pairs


def ability(raw):
    data = json.loads(raw)
    values = {int(k): v for row in data for k, v in row.items()}
    check(len(data) == 4 and all(len(row) == 1 for row in data) and set(values) == {220, 224, 223, 101}
          and all(type(n) is int and 0 <= n <= 2_147_483_647 for n in values.values()), f"圣龙属性异常 {raw}")
    return values


def levels():
    """升级费用取当前索引，跨阶段时只升阶、不增加显示等级。"""
    result = {}
    total = Counter()
    data = rows("dragonlevel", "idx level grade item_require ability relic_unlock name")
    check(len(data) == 217, "圣龙成长表长度变化")
    for position, (idx, level, stage, raw, attrs, slots, name) in enumerate(data, 1):
        check(idx == position and stage == sum(idx > k for k in TRANSITIONS) and level == idx - stage
              and slots == min(4, stage + 1) and name == 74569 + slots, f"龙等级或槽位异常 {idx}")
        costs = items(raw)
        if idx in TRANSITIONS:
            hearts = TRANSITIONS[idx]
            expected = {902002: hearts, 902001: 3 * hearts}
        elif idx == 217:
            expected = {}
        else:
            scales = costs[902001]
            expected = {900001: scales * 20000, 902001: scales}
        check(costs == expected, f"龙等级费用发生变化 {idx}: {costs}")
        total.update(costs)
        result[idx] = dict(index=idx, level=level, stage=stage, relicUnlock=slots, nameKey=name,
                           ability=ability(attrs), costs=costs)
    check(total == {900001: 236100000, 902001: 13095, 902002: 430}, f"圣龙总消耗变化 {total}")
    return result


def relics():
    """升星费用不含本体，背包与已穿戴两条路径分别处理本体。"""
    result = {}
    fields = "relic_type kind star rare icon up_star_type up_star_require ability skill sell features"
    for rid, kind, star, rare, icon, target, raw, attrs, skill, sell, feature in rows("dragonrelic", fields):
        check(1 <= kind <= 15 and 1 <= star <= 5 and rid == 2010000 + 1000 * star + kind
              and rare == 1 + (kind > 6) + (kind > 10) and icon == 2011000 + kind
              and skill == 400000001 + 10000 * kind and target == (rid + 1000 if star < 5 else 0)
              and feature == 74576 + kind, f"圣物映射变化 {rid}")
        costs = items(raw)
        refund = items(sell)
        expected = {icon: star, 902001: (10, 38, 115, 355)[star - 1]} if star < 5 else {}
        check(costs == expected and refund == {902001: SELL[rare - 1][star - 1]}, f"圣物费用或分解变化 {rid}")
        result[rid] = dict(id=rid, kind=kind, star=star, rare=rare, next=target, skill=skill,
                           iconId=icon, featureKey=feature, ability=ability(attrs), costs=costs, sell=refund[902001])
    check(len(result) == 75, "圣物种类或星级不完整")
    return result


def rooms():
    result = {}
    data = rows("dragonidentify", "idx speed upgrade_require need_recharge")
    check(len(data) == 6, "鉴定室档数变化")
    for i, (level, speed, raw, recharge) in enumerate(data, 1):
        heroes = json.loads(raw)
        expected = [{"type": 0, "elem": 0, "star": 5, "num": i}] if i < 6 else []
        check(level == i and speed == 8 + 2 * i and recharge == RECHARGE[i - 1]
              and heroes == expected, f"鉴定室费用或币种异常 {level}")
        result[level] = dict(level=level, speed=speed, heroes=heroes[0]["num"] if heroes else 0, recharge=recharge)
    return result


def remains():
    result = {}
    data = rows("dragonremains", "idx type level cost buy point")
    check(len(data) == 6, "遗物或加速包数量变化")
    for i, (idx, kind, tier, cost, buy, points) in enumerate(data, 1):
        item = (902020 if kind == 1 else 902010) + tier
        price = items(buy)
        check(idx == i and kind == 1 + (i > 3) and tier == (i - 1) % 3 + 1
              and items(cost) == {item: 1} and price == ({} if i <= 3 else {900002: (20, 100, 200)[i - 4]})
              and points == (160, 200, 240, 24, 120, 240)[i - 1] * 10000, f"遗物配置变化 {idx}")
        result[item] = dict(itemId=item, type=kind, tier=tier, points=points, price=price.get(900002, 0))
    return result


def chances():
    """先按档次和保底过滤奖励组，再在命中组内抽一件圣物。"""
    result = {}
    expected = [(1, 1101, 100, 50, 130), (1, 1102, 900, 0, 0), (1, 1103, 9000, 0, 0),
                (2, 1101, 300, 17, 40), (2, 1102, 3000, 0, 0), (2, 1103, 6700, 0, 0),
                (3, 1101, 800, 3, 10), (3, 1102, 9200, 0, 0)]
    data = rows("dragonremainschance", "idx level reward_group chance min_num max_num")
    check(data == [(i, *row) for i, row in enumerate(expected, 1)], "鉴定权重或保底变化")
    for _, tier, group, weight, low, high in data:
        result.setdefault(tier, []).append(dict(group=group, weight=weight, min=low, max=high))
    return result


def rewards(all_relics):
    result = {}
    seen = set()
    for idx, group, raw, weight in rows("rewardgroup", "idx group_id item weight"):
        if group not in (1101, 1102, 1103):
            continue
        [(item, count)] = items(raw).items()
        relic = all_relics[item]
        check(relic["rare"] == group - 1100 and relic["star"] == 1 and count == 1 and weight == 1000
              and item not in seen, f"鉴定奖励组异常 {idx}")
        seen.add(item)
        result.setdefault(group, []).append(dict(itemId=item, weight=weight))
    check(len(seen) == 15, "鉴定奖励组未覆盖全部一星圣物")
    return result


def shop():
    check((102000, "day") in rows("shopcontrol", "idx shop_type"), "日商 102000 变化")
    # shopday.xlsx 的生效页原名为 shopclan。
    first = rows("shopday", "idx chance item_type need_item buy_limit", "shopclan")[0]
    idx, weight, stock, cost, limit = first
    price = items(cost)
    check((idx, weight, limit) == (1, 1000, 12) and items(stock) == {902021: 1}
          and price == {900001: 1800000}, "日商 102000 的破损遗物商品变化")
    return dict(itemId=902021, price=price[900001], limit=limit)


def check_privilege():
    """计费沿用全站商品目录，不生成第二份价表。对照 SKU 61 和 CNY 发行区核验。"""
    fields = ("idx note buy_type cost_gem production_id item bonus limit_day limit_num icon "
              "limit_language tag_language item_language show_level rank time_mode")
    [gift] = [row for row in rows("promotionprivilegegift", fields) if row[0] == 100900]
    check(gift[2:5] == (1, 0, 61) and gift[7:9] == (7, 1) and gift[13:] == (80, 2, 1),
          "100900 商品、期限或开放范围变化")
    rewards = items(gift[5])
    check(rewards == {906108: 1, 900002: 300, 902023: 2, 902013: 1}, "100900 奖励变化")
    catalog = json.loads(SERVER.with_name("commerce-catalog.json").read_text(encoding="utf-8"))
    [product] = [p for p in catalog["products"] if p.get("giftId") == gift[0]]
    check(product["productId"] == "privilege_gift_100900" and product["category"] == "PRIVILEGE_GIFT"
          and product["currency"] + "_MINOR" == RECHARGE_UNIT and product["minLevel"] == gift[13]
          and product["priceMinor"] == product["rechargeCredit"] == 3000
          and product["baseDiamonds"] == rewards[900002] and product["firstBonusDiamonds"] == 0,
          "100900 计费目录偏离当前发行区")


def project():
    """等级、圣物均按数字主键投影，两端共享同一份字段和值。"""
    check_privilege()
    all_relics = relics()
    return dict(rechargeUnit=RECHARGE_UNIT, levels=levels(), relics=all_relics, rooms=rooms(),
                remains=remains(), chances=chances(), rewards=rewards(all_relics), shop=shop())


HEADER = """/** 由 tools/export_dragon_rules.py 生成，回放和养成展示共用。 */
type DragonValues = Readonly<Record<number, number>>;
type Table<T> = Readonly<Record<number, Readonly<T>>>;

export const DRAGON_RULES: {
    readonly rechargeUnit: string;
    readonly levels: Table<{ index: number; level: number; stage: number; relicUnlock: number; nameKey: number; ability: DragonValues; costs: DragonValues }>;
    readonly relics: Table<{ id: number; kind: number; star: number; rare: number; next: number; skill: number; iconId: number; featureKey: number; ability: DragonValues; costs: DragonValues; sell: number }>;
    readonly rooms: Table<{ level: number; speed: number; heroes: number; recharge: number }>;
    readonly remains: Table<{ itemId: number; type: number; tier: number; points: number; price: number }>;
    readonly chances: Table<{ group: number; weight: number; min: number; max: number }[]>;
    readonly rewards: Table<{ itemId: number; weight: number }[]>;
    readonly shop: Readonly<{ itemId: number; price: number; limit: number }>;
} = """


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = json.dumps(project(), indent=4)
    for path, content in ((SERVER, data + "\n"), (CLIENT, HEADER + data + ";\n")):
        if args.write:
            path.write_text(content, encoding="utf-8", newline="\n")
        elif not path.is_file() or content != path.read_text(encoding="utf-8"):
            raise SystemExit(f"圣龙配置漂移 {path}，请核对后执行 --write")
    print("圣龙 217 索引、75 圣物、6 室级、6 鉴定道具、3 档权重、15 个一星奖励、日商 102000 与特权 100900 核对通过")


if __name__ == "__main__":
    main()
