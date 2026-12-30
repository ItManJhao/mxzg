"""从生效策划表导出浮空岛双端规则，校验首领成长、技能动作树和单服结算分档。"""

import argparse
import json
import uuid

from export_gameconfig import DEFAULT_SRC, ROOT, read_book


GAMEPLAY = ROOT / "backend/src/main/resources/gameplay"
SERVER = GAMEPLAY / "floating-islands-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/FloatingIslandsRules.generated.ts"
META = CLIENT.with_suffix(".ts.meta")



def require(valid, reason):
    if not valid:
        raise ValueError(f"浮空岛配置异常：{reason}")


def unique(pairs):
    data = dict(pairs)
    require(len(data) == len(pairs), f"JSON 重复字段 {pairs}")
    return data


def parse(text):
    return json.loads(text, object_pairs_hook=unique)


def rows(src, name, sheet=None):
    [book] = [table for table in read_book(src / f"{name}.xlsx") if table["sheet"] == (sheet or name)]
    return book["rows"]


def index(records, key):
    result = {r[key]: r for r in records}
    require(len(result) == len(records), f"重复主键 {key}")
    return result


def ordered(src, name, sheet, size):
    result = sorted(rows(src, name, sheet), key=lambda row: row["idx"])
    require([r["idx"] for r in result] == list(range(1, size + 1)), f"{name} 序号")
    return result


def exact(actual, expected, reason):
    """按 JSON 数值类型比较，避免布尔值或浮点值被误认成整数。"""
    require(json.dumps(actual, sort_keys=True) == json.dumps(expected, sort_keys=True), reason)


def rewards(text, expected, items):
    data = parse(text)
    exact(data, [{"item_type": item, "item_num": count} for item, count in expected], text)
    require(all(item["item_type"] in items for item in data), f"缺失道具 {text}")
    return [{"itemId": item["item_type"], "quantity": item["item_num"]} for item in data]


def skill_tree(src, template):
    """按三档技能逐个核对目标选择器、动作顺序、概率、持续回合和四参数。"""
    boss = index(rows(src, "herotype"), "type")[template]
    exact([boss["kind"], boss["star"]], [2, 5], "首领模板")
    skills = rows(src, "heroskill")
    arts = index(rows(src, "buffart"), "idx")
    buffs = index(rows(src, "buff"), "idx")
    # 根动作、技能类型、起手回合、冷却、选择器、数量、各效果（类型、时长、概率、值、效果、冲突组）
    plans = [
        (7010100, 2, 0, 0, [3, 4, 10], 1, [(2, 0, 10000, "0|0", 0, 0),
                                            (100, 0, 10000, "10000|0", 0, 0)]),
        (7011101, 1, 1, 3, [3, 4, 8], 3, [(3, 0, 10000, "0|0", 0, 0),
                                           (100, 0, 10000, "11000|0", 0, 0),
                                           (1201, 3, 10000, "3000|0", 2, 7011)]),
        (7012101, 0, 0, 0, [1], 0, [(160, 999, 10000, "201|1000", 0, 0),
                                    (160, 999, 10000, "207|500", 0, 0),
                                    (160, 999, 10000, "222|3000", 0, 0),
                                    (160, 999, 10000, "227|500", 0, 0)]),
        (7013101, 1, 2, 3, [3, 4], 6, [(3, 0, 10000, "0|0", 0, 0),
                                        (100, 0, 10000, "5100|0", 0, 0),
                                        (1005, 2, 2000, "0|0", 3, 5)]),
        (7014101, 0, 0, 0, [1], 0, [(160, 999, 10000, "212|99999", 0, 0)]),
    ]
    result = []
    for slot, (root, active, start, cool, target, count, effects) in enumerate(plans):
        key = boss[f"skill_{slot or 5}"]
        exact(key, template * 10 + slot, "技能编号")
        levels = index([r for r in skills if r["type"] == key], "level")
        exact(sorted(levels), [1, 2, 3] if slot else [0], f"技能等级 {key}")
        for skill in levels.values():
            exact([skill["active_type"], skill["count_stats"], skill["initial_round"], skill["cool_round"],
                   parse(skill["art_list"])], [active, 0, start, cool, [root]], f"技能 {key}")
        art = arts[root]
        children = [root + 100 * i for i in range(len(effects))]
        exact([parse(art["target"]), parse(art["target_value"]), art["target_num"], art["source_type"],
               parse(art["buff_list"])], [target, [], count, 0, children], f"动作 {root}")
        for idx, (kind, duration, chance, pair, effect, conflict) in zip(children, effects):
            buf = buffs[idx]
            exact([buf["type"], buf["round"], buf["attach_percent"], buf["value"], buf["effecttype"],
                   buf["conflict_type"], buf["stacking_max"], buf["life"], parse(buf["art_list"])],
                  [kind, duration, chance, pair + "|0|0", effect, conflict, 10, 300 if kind in (2, 3) else 0, []],
                  f"效果 {idx}")
        result.append(key)
    return result


def guard(src):
    """NPC 成长与 HeroGrowthRules.stats 同顺序，先按等阶取整，再按 kind=2 乘算。"""
    records = ordered(src, "floatingislandshero", "promotionpve.csv", 6)
    [row] = [r for r in records if r["hero_type"] > 0]
    template, level, star = row["hero_type"], row["hero_level"], row["hero_star"]
    exact([row["pos"], template, level, star, parse(row["equipment"]), parse(row["runes"])],
          [6, 10701001, 250, 12, [], []], "守军")
    attrs = parse(row["attr"])
    exact(attrs, [{"type": 220, "value": 12000, "kind": 2}, {"type": 223, "value": 990000000000, "kind": 2}],
          "守军倍率")
    grade = max((r for r in rows(src, "heroupgrade") if r["begin_level"] <= level), key=lambda r: r["begin_level"])
    [base] = [r for r in rows(src, "herobase") if r["type"] == template and r["star"] == star]
    [growth] = [r for r in rows(src, "heroupgraderate", "Sheet1")
                if r["hero_id"] == template and r["grade"] == grade["grade"]]
    hp = int(base["hp"] * (growth["hp_rate"] / 10000)
             + base["hp"] * (level - grade["begin_level"]) * (growth["hp_grow"] / 10000))
    rate = attrs[1]["value"]
    maximum = int(hp * (rate / 10000))
    require(0 < hp * rate <= 2**63 - 1 and maximum <= 2**53 - 1 and maximum == hp * rate // 10000,
            "首领生命超出无损表示范围")
    exact([grade["grade"], hp, maximum], [6, 441601, 43718499000000], "首领初始成长")
    display = {r["key"]: r["value"] for r in ordered(src, "floatingislandsheroshow", "promotionpve.csv", 2)}
    exact(display, {"boss_show": template, "name": 75407}, "首领展示")
    lore = ordered(src, "floatingislandsanecdotes", "herotalk", 6)
    exact([[r["section"], r["section_type"], r["lang"]] for r in lore],
          [[1, 1, display["name"]]] + [[1, 2, key] for key in range(930050034, 930050039)], "逸闻")
    return {"position": row["pos"], "templateId": template, "level": level, "star": star,
            "hpRate": rate, "attackRate": attrs[0]["value"], "maxHp": maximum,
            "skillIds": skill_tree(src, template), "anecdotes": [r["lang"] for r in lore]}


def prizes(src, items):
    """保留原表后两档展示，结算只覆盖 1–500 名；总伤按门槛由低到高输出。"""
    ranks = []
    first = 1
    rank_rows = ordered(src, "floatingislandsrankreward", "promotionpve.csv", 12)
    for row, last, tokens, diamonds in zip(rank_rows, [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 999999],
            [3600, 2400, 1800, 1440, 1080, 840, 600, 480, 360, 240, 180, 120],
            [300, 240, 180, 150, 120, 90, 60, 42, 30, 24, 18, 12]):
        exact([row["rank_up"], row["rank_down"]], [first, last], "排名区间")
        ranks.append({"first": first, "last": last, "payable": last <= 500,
                      "rewards": rewards(row["reward"], [(902034, tokens), (900002, diamonds)], items)})
        first = last + 1
    damage = []
    damage_rows = ordered(src, "floatingislandsdmgreward", "floatingislandsdmgreward", 12)
    for i, row in enumerate(reversed(damage_rows)):
        threshold = (i + 1 if i < 11 else 14) * 5_000_000_000
        gold = [250000, 300000, 350000, 400000, 450000, 500000, 550000, 600000, 650000, 700000, 800000, 1000000][i]
        exact(row["dmg_value"], threshold, "总伤档位")
        damage.append({"minimum": row["dmg_value"],
                       "rewards": rewards(row["reward"], [(902034, 200 + i * 300), (900001, gold)], items)})
    return ranks, damage


def project(src=DEFAULT_SRC):
    """本地时间表仅周二，按已批准的日服口径使用二、四、六；买次按消费明细十档。"""
    gates = {}
    for row in rows(src, "opencondition"):
        if row["atom"] in ("main_floating_islands", "main_black_market_floating_islands"):
            require(row["atom"] not in gates, "重复入口")
            gates[row["atom"]] = [row["condition_type"], row["condition_value"], row["world_level"]]
    exact(gates, {"main_floating_islands": [1, 85, 1], "main_black_market_floating_islands": [1, 80, 1]}, "入口")
    [battle] = [r for r in rows(src, "battletype", "Sheet1") if r["type"] == 23]
    exact([battle["round_max"], battle["line_up_type"], battle["map"]], [15, 23, "map55"], "战斗")
    items = index(rows(src, "item"), "idx")
    exact(parse(items[902034]["source"]), [{"source": 76, "is_suggest": 1}], "战令来源")
    system = index([r for r in rows(src, "system") if r["key"].startswith("floating_islands_")], "key")
    free = system["floating_islands_init_challenge_count"]["value"]
    exact(free, 3, "免费次数")
    challenge = rewards(system["floating_islands_challenge_reward"]["value"], [(902034, 500)], items)
    prices = []
    for row in ordered(src, "floatingislandsbuyconsume", "stage", 10):
        [cost] = rewards(row["consume"], [(900002, 100 if row["idx"] <= 5 else 200)], items)
        prices.append(cost["quantity"])
    ranks, damage = prizes(src, items)
    return {"requiredRoleLevel": gates["main_floating_islands"][1], "requiredWorldLevel": gates["main_floating_islands"][2],
            "shopLevel": gates["main_black_market_floating_islands"][1], "roundLimit": battle["round_max"],
            "map": battle["map"], "eventDays": [2, 4, 6], "startHour": 10, "endHour": 22, "boss": guard(src),
            "freeAttempts": free, "buyPrices": prices, "challengeRewards": challenge,
            "rankPrizes": ranks, "damagePrizes": damage}


def main():
    """只在 --write 落盘，已存在的 Creator 脚本 UUID 始终保留。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = json.dumps(project(), ensure_ascii=False, separators=(",", ":"))
    client = ("// 浮空岛展示与回放规则，由 tools/export_floating_islands_rules.py 生成。\n"
              f"export const FLOATING_ISLANDS_RULES = {data} as const;\n")
    for path, content in ((SERVER, data + "\n"), (CLIENT, client)):
        if args.write:
            path.write_text(content, encoding="utf-8", newline="\n")
        elif not path.is_file() or path.read_text(encoding="utf-8") != content:
            raise SystemExit(f"{path} 已漂移，请运行 tools/export_floating_islands_rules.py --write")
    if args.write and not META.exists():
        meta = {"ver": "4.0.24", "importer": "typescript", "imported": True, "uuid": str(uuid.uuid4()),
                "files": [], "subMetas": {}, "userData": {}}
        META.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8", newline="\n")
    require(META.is_file() and parse(META.read_text("utf-8"))["importer"] == "typescript", "脚本 meta")
    print("FloatingIslands: boss=10701001 skills=5 buffs=13 attempts=3+10 damage=12 ranks=10+2")


if __name__ == "__main__":
    main()
