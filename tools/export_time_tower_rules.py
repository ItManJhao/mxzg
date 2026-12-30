"""导出时空魔塔战斗、进度、奖励与展示规则。默认逐字节校验，--write 仅刷新生成物。"""

import argparse
import json
import uuid

from export_gameconfig import DEFAULT_SRC, ROOT, read_book


GAMEPLAY = ROOT / "backend/src/main/resources/gameplay"
SERVER = GAMEPLAY / "time-tower-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/TimeTowerRules.generated.ts"
META = CLIENT.with_suffix(".ts.meta")
LIMIT = 1000
COIN = 902035


def require(condition, error):
    if not condition:
        raise ValueError(f"时空魔塔配置异常：{error}")


def unique(items):
    result = dict(items)
    require(len(result) == len(items), f"重复字段 {items}")
    return result


def parse(text):
    return json.loads(text, object_pairs_hook=unique)


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def rows(name, sheet=None):
    """只取有效页签，尤其不能混入 timetowermoster 第二张策划演算表。"""
    [table] = [table for table in read_book(DEFAULT_SRC / f"{name}.xlsx") if table["sheet"] == (sheet or name)]
    return table["rows"]


def ordered(name, field, count):
    records = sorted(rows(name), key=lambda r: r[field])
    require([r[field] for r in records] == list(range(1, count + 1)), f"{name} {field} 必须连续 1..{count}")
    return records


def rewards(raw, items):
    entries = parse(raw)
    result = {}
    require(isinstance(entries, list) and entries, f"空奖励 {raw}")
    for entry in entries:
        require(set(entry) == {"item_type", "item_num"}, f"奖励字段 {entry}")
        item, quantity = entry["item_type"], entry["item_num"]
        require(type(item) is int and item in items and item not in result, f"错误或重复道具 {item}")
        require(type(quantity) is int and quantity > 0, f"奖励数量 {entry}")
        result[item] = quantity
    return [{"itemId": item, "quantity": value} for item, value in result.items()]


def market(items, level):
    """使用黑市导出的日服生效商品，不从旧 Lua 追加 8..14。"""
    tabs = parse((GAMEPLAY / "black-market-rules.json").read_text("utf-8"))["tabs"]
    [shop] = [tab for tab in tabs if tab["shopType"] == 102300]
    require((shop["minimumLevel"], shop["refreshMode"], shop["currencyItemId"], shop["showRefreshTime"])
            == (level, 2, COIN, True) and COIN in items, "102300 门槛、刷新或通货")
    goods = [1001009, 1002009, 1003009, 1004009, 20105021, 20205014, 20305023]
    require(len(shop["products"]) == len(goods), "102300 商品数")
    for idx, (product, item) in enumerate(zip(shop["products"], goods), 1):
        require(item in items and product == {
            "id": idx, "minimumLevel": 1, "requiredClergy": 0, "itemId": item, "quantity": 1 if idx <= 4 else 50,
            "costItemId": COIN, "costQuantity": 3000 if idx <= 4 else 8000, "purchaseLimit": 0, "discount": 100,
        }, f"102300 商品 {idx}")


def guards(templates):
    """逐人保留站位、星级和万分比，不能从展示模板或第一名守军推算。"""
    groups = [[] for _ in range(LIMIT)]
    for row in ordered("timetowermoster", "idx", LIMIT * 6):
        mission, pos = row["mission"], row["pos"]
        require(1 <= mission <= LIMIT and 1 <= pos <= 8, f"关号或站位 {row}")
        group = groups[mission - 1]
        require(all(unit["position"] != pos for unit in group), f"{mission} 站位重复 {pos}")
        template, level, star = row["hero_type"], row["hero_level"], row["hero_star"]
        require(template in templates and level > 0 and 1 <= star <= 14, f"守军属性 {row}")
        require(parse(row["equipment"]) == parse(row["runes"]) == [], f"未识别的装备或精灵 {row}")
        stats = parse(row["attr"])
        require([attr["type"] for attr in stats] == [223, 220]
                and all(attr == {"type": attr["type"], "value": attr["value"], "kind": 2}
                        and type(attr["value"]) is int and attr["value"] > 0 for attr in stats), f"属性修正 {row}")
        group.append({"id": row["idx"], "position": pos, "templateId": template, "level": level, "star": star,
                      "hpRate": stats[0]["value"], "attackRate": stats[1]["value"]})
    require(all(len(group) == 6 for group in groups), "每关必须恰有六名守军")
    return groups


def missions(items):
    templates = {r["type"] for r in rows("herotype")}
    groups = guards(templates)
    result = []
    for row, units in zip(ordered("timetowermisson", "mission", LIMIT), groups):
        mission, lv, kind = row["mission"], row["lv"], row["type"]
        require(parse(row["conditions"]) == [] and kind == (2 if mission % 7 == 0 else 1), f"{mission} 条件或类型")
        require(row["need_gem_lv"] == (25 if mission >= 722 else 0), f"{mission} 宝石限制")
        require(lv in (result[-1]["lv"], result[-1]["lv"] + 1) if result else lv == 1, f"{mission} 塔层组")
        # 展示模板有数值和纯数字文本两种单元格，142、195 关与实战守军独立。
        display = int(row["hero_type"])
        require(display in templates and 1 <= row["hero_star"] <= 14, f"{mission} 展示模板")
        result.append({"mission": mission, "lv": lv, "type": kind, "heroTemplateId": display,
                       "heroStar": row["hero_star"], "requiredJewelStars": row["need_gem_lv"],
                       "rewards": rewards(row["reward"], items), "guards": units})
    require(result[720]["type"] == 2, "721 必须阻断 722 的宝石门槛")
    coins = [r["quantity"] for row in result for r in row["rewards"] if r["itemId"] == COIN]
    require(coins == [50] * 898, "通天塔币通关产量")
    return result


def ranks(items):
    bands = []
    ends = [1, 2, 3, 10, 20, 50, 100, 300, 1000, 100000]
    coins = [2000, 1500, 1000, 1000, 800, 700, 600, 500, 400, 300]
    for row, end, amount in zip(ordered("timetowerreward", "idx", 10), ends, coins):
        begin = bands[-1]["last"] + 1 if bands else 1
        require((row["rank_max"], row["rank_min"]) == (begin, end), f"排名区间 {row}")
        prizes = rewards(row["reward"], items)
        tier = 3 if end <= 3 else 2
        require({r["itemId"]: r["quantity"] for r in prizes} == {COIN: amount, 1011000 + tier: 1, 1021000 + tier: 1},
                f"排名奖励 {row}")
        bands.append({"first": begin, "last": end, "rewards": prizes})
    return bands


def project():
    """锁定旧表反向命名的 round_max / round_min 与榜单上下界，结算时间由周历表提供。"""
    gates = rows("opencondition")
    [tower] = [r for r in gates if r["atom"] == "main_space_time_magic_tower"]
    [shop] = [r for r in gates if r["atom"] == "main_black_market_time_tower"]
    for gate, level in ((tower, 95), (shop, 80)):
        require((gate["open"], gate["condition_type"], gate["condition_value"], gate["world_level"])
                == (5, 1, level, 1), f"门槛 {gate}")
    [battle] = [r for r in rows("battletype", "Sheet1") if r["type"] == 24]
    require((battle["round_max"], battle["line_up_type"], battle["map"]) == (15, 24, "map41"), "战斗配置")
    base = {r["key"]: r["value"] for r in ordered("timetowerbase", "idx", 3)}
    require(base == {"opentime": "1_0_0_0", "endtime": "7_23_30_0", "heart": 3}, "周历与心数")
    marks = [{"mark": row["mark"], "first": row["round_max"], "last": row["round_min"] or battle["round_max"]}
             for row in ordered("timetowermark", "mark", 5)]
    require([(r["first"], r["last"]) for r in marks] == [(1, 3), (4, 5), (6, 7), (8, 9), (10, 15)], "评分档位")
    [mail] = [r for r in rows("mail") if r["idx"] == 62]
    require((mail["title_lang"], mail["content_lang"]) == (990000621, 990000622)
            and parse(mail["title_param"]) == parse(mail["content_param"]) == [], "邮件模板")
    items = {r["idx"] for r in rows("item")}
    market(items, shop["condition_value"])
    return {"requiredRoleLevel": tower["condition_value"], "requiredWorldLevel": tower["world_level"],
            "shopLevel": shop["condition_value"], "roundLimit": battle["round_max"], "map": battle["map"],
            "openTime": base["opentime"], "endTime": base["endtime"], "maxHearts": base["heart"],
            "limit": LIMIT, "titleLangId": mail["title_lang"], "contentLangId": mail["content_lang"],
            "marks": marks, "ranks": ranks(items), "missions": missions(items)}


def client_source(data):
    """模板编号、奖励包分别去重，属性倍率只在后端保留。"""
    templates = sorted({g["templateId"] for m in data["missions"] for g in m["guards"]})
    rewards_pool = []
    floors, roster = [], []
    for floor in data["missions"]:
        if floor["rewards"] not in rewards_pool:
            rewards_pool.append(floor["rewards"])
        floors.append([floor["lv"], floor["type"], floor["heroTemplateId"], floor["heroStar"],
                       floor["requiredJewelStars"], rewards_pool.index(floor["rewards"])])
        roster.append([[g["position"], templates.index(g["templateId"]), g["level"], g["star"]]
                       for g in floor["guards"]])
    base = {k: v for k, v in data.items() if k != "missions"}
    return f"""// 时空魔塔展示与回放校验，由 tools/export_time_tower_rules.py 生成。关数从 1 开始。
export const TIME_TOWER_RULES = {compact(base)} as const;

const rewards = {compact(rewards_pool)} as const;
const templates: readonly number[] = {compact(templates)};
const floors: readonly number[][] = {compact(floors)};
type TimeTowerGuard = readonly [position: number, templateId: number, level: number, star: number];
const roster: readonly [number, number, number, number][][] = {compact(roster)};

/** 按关读取展示属性与本关奖励。 */
export function timeTowerFloor(mission: number) {{
    const row = floors[mission - 1];
    if (!row) {{
        return undefined;
    }}
    const [lv, type, heroTemplateId, heroStar, requiredJewelStars, prize] = row;
    return {{mission, lv, type, heroTemplateId, heroStar, requiredJewelStars, rewards: rewards[prize]}};
}}

/** 校验使用战斗表六个独立站位，展示模板不替代守军。 */
export function timeTowerGuards(mission: number): readonly TimeTowerGuard[] {{
    return (roster[mission - 1] ?? []).map(([pos, id, level, star]): TimeTowerGuard => [pos, templates[id], level, star]);
}}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = project()
    client = client_source(data)
    require(len(client.encode()) < 150_000, "客户端投影超出紧凑预算")
    for path, content in ((SERVER, compact(data) + "\n"), (CLIENT, client)):
        if args.write:
            path.write_text(content, encoding="utf-8", newline="\n")
        elif not path.is_file() or path.read_text("utf-8") != content:
            raise SystemExit(f"{path} 已漂移，请运行 tools/export_time_tower_rules.py --write")
    if args.write and not META.exists():
        meta = {"ver": "4.0.24", "importer": "typescript", "imported": True, "uuid": str(uuid.uuid4()),
                "files": [], "subMetas": {}, "userData": {}}
        META.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8", newline="\n")
    require(META.is_file() and parse(META.read_text("utf-8"))["importer"] == "typescript", "脚本 meta")
    print(f"TimeTower: missions=1000 guards=6000 marks=5 rankBands=10 coins=44900 shop=7 tsBytes={len(client.encode())}")


if __name__ == "__main__":
    main()
