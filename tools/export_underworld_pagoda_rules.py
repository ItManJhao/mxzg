"""从生效策划表导出冥域魔都的双端规则，校验守军、首通与扫荡箱的真实开箱路由。"""

import argparse
import json
import uuid

from export_gameconfig import DEFAULT_OUT, DEFAULT_SRC, ROOT, read_book


GAMEPLAY = ROOT / "backend/src/main/resources/gameplay"
SERVER = GAMEPLAY / "hades-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/HadesRules.generated.ts"
META = CLIENT.with_suffix(".ts.meta")
BOXES = {*range(904001, 904013), *range(904101, 904113), *range(904201, 904205)}


def require(valid, reason):
    if not valid:
        raise ValueError(f"冥域魔都配置异常：{reason}")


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


def check_boxes(src, items):
    """开箱按 kind=2 逐箱独立抽取。附箱可含同一物品的不同数量，不能按 ID 提前归并。"""
    groups = index(rows(src, "itemboxchance"), "type")
    active = index(parse((GAMEPLAY / "bag-random-box-rules.json").read_text("utf-8"))["groups"], "group")
    routes = index(parse((DEFAULT_OUT / "item.json").read_text("utf-8"))["rows"], "idx")
    for item in sorted(BOXES):
        group = item - 904000 + 2300
        for catalog in (items, routes):
            row = catalog[item]
            exact([row[k] for k in ("type", "level_require", "use_type", "use_value")],
                  [6, 1, 1, group], f"箱子路由 {item}")
        source = groups[group]
        rewards = []
        for entry in parse(source["item"]):
            require(set(entry) == {"item_type", "item_num", "chance"} and entry["item_type"] in items
                    and all(type(v) is int and v > 0 for v in entry.values()), f"开奖候选 {item}")
            rewards.append({"itemId": entry["item_type"], "quantity": entry["item_num"], "weight": entry["chance"]})
        require(source["kind"] == 2 and sum(r["weight"] for r in rewards) == 1000, f"开奖权重 {item}")
        exact(active[group], {"group": group, "kind": 2, "rewards": rewards}, f"服务端开箱组 {group}")


def check_boss_skills(src):
    """核对两名 NPC 的普攻、两主动与两被动。被动按战斗效果执行，不计玩家面板。"""
    heroes = index(rows(src, "herotype"), "type")
    skills = rows(src, "heroskill")
    for template in (10701003, 10701004):
        hero = heroes[template]
        require(hero["kind"] == 2 and hero["star"] == 5, f"Boss 模板 {template}")
        for slot in range(5):
            skill = hero[f"skill_{slot or 5}"]
            require(skill == template * 10 + slot, f"Boss 技能 {template}/{slot}")
            levels = index([row for row in skills if row["type"] == skill], "level")
            require(set(levels) == ({0} if slot == 0 else {1, 2, 3}), f"技能等级 {skill}")
            for row in levels.values():
                arts = parse(row["art_list"])
                base = 7030000 if template == 10701003 else 7040000
                effect_ids = [base + slot * 1000 + (101 if slot else 100)]
                if skill == 107010033:
                    effect_ids.append(7033301)  # 仅赫卡忒的三技能有第二条效果链。
                exact([row["count_stats"], row["active_type"], arts],
                      [0, (2, 1, 0, 1, 0)[slot], effect_ids], f"技能效果 {skill}")


def floor_rule(row, boss, items):
    """按全局 idx 配对关卡与守军，保留域内真实层、难度页显示层和 kind=2 的万分比原值。"""
    idx = row["idx"]
    domain = 1 + (idx - 1) // 12
    floor = 1 + (idx - 1) % 12
    difficulty = 1 if floor <= 6 else 2
    display = 1 + (floor - 1) % 6
    exact([row[k] for k in ("type", "floor", "difficulty_lv", "show_floor", "battle_name")],
          [domain, floor, difficulty, display, 6200 + difficulty * 10 + display], f"层序 {idx}")
    exact([boss[k] for k in ("floor_idx", "pos", "hero_type", "hero_level", "hero_star")],
          [idx, 2, 10701003 if domain == 1 else 10701004, 260 if difficulty == 1 else 350,
           11 if difficulty == 1 else 13], f"守军 {idx}")
    require(parse(boss["equipment"]) == parse(boss["runes"]) == [], f"守军装备或符文 {idx}")
    attrs = parse(boss["boss_attr"])
    exact(attrs, [{"type": 223, "value": 500000 + 400000 * (floor - 1), "kind": 2},
                  {"type": 220, "value": 10000 + 8000 * (floor - 1), "kind": 2}], f"守军倍率 {idx}")
    ticket = 901826 if domain == 1 else 901827
    [cost] = rewards(row["cost"], [(ticket, difficulty)], items)
    gem = 1031005 if floor == 12 else 1031001 + (floor - 1) // 3
    first = rewards(row["pass_reward"], [(901904, 1), (gem, 1), (906201, 10)], items)
    chest = (904000 if domain == 1 else 904100) + floor
    extra = 904200 + domain + 2 * (difficulty - 1)
    sweep = rewards(row["sweep_reward"], [(1031001, 1), (chest, 1), (extra, 1)], items)
    return {"domain": row["type"], "floor": row["floor"], "position": boss["pos"],
            "templateId": boss["hero_type"], "level": boss["hero_level"], "star": boss["hero_star"],
            "hpRate": attrs[0]["value"], "attackRate": attrs[1]["value"], "cost": cost,
            "firstReward": first, "sweepReward": sweep, "difficulty": row["difficulty_lv"],
            "showFloor": row["show_floor"], "battleName": row["battle_name"]}


def project(src=DEFAULT_SRC):
    """单服两域共用总入口门槛，忽略 system.xlsx 的 9999 关闭占位，不限制开服第 60 天。"""
    [gate] = [r for r in rows(src, "opencondition") if r["atom"] == "main_underworld_pagoda"]
    exact([gate["condition_type"], gate["condition_value"], gate["world_level"]], [1, 140, 1], "入口")
    [battle] = [r for r in rows(src, "battletype", "Sheet1") if r["type"] == 36]
    exact([battle["round_max"], battle["line_up_type"], battle["map"]], [30, 36, "map54"], "战斗")
    [formation] = [r for r in rows(src, "battleformation", "Sheet1") if r["idx"] == 36]
    exact([formation["hero_need_level"], formation["lock_hero"], formation["del_hero"]], [1, 0, 0], "布阵")
    check_boss_skills(src)
    items = index(rows(src, "item"), "idx")
    check_boxes(src, items)
    levels = ordered(src, "hadesfloor", "hades_level", 24)
    bosses = ordered(src, "hadesmonster", "hades_monster", 24)
    floors = [floor_rule(row, boss, items) for row, boss in zip(levels, bosses)]
    costs = []
    for row in ordered(src, "hadesbuycount", "hades_buy_count", 6):
        expected = [(901826, 1), (901827, 1)]
        if row["idx"] >= 4:
            expected.append((900002, 500))
        costs.append(rewards(row["cost"], expected, items))
    return {"requiredRoleLevel": gate["condition_value"], "requiredWorldLevel": gate["world_level"],
            "roundLimit": battle["round_max"], "map": battle["map"], "floors": floors, "sweepCosts": costs}


def main():
    """只在 --write 落盘，已存在的 Creator 脚本 UUID 始终保留。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = json.dumps(project(), ensure_ascii=False, separators=(",", ":"))
    client = ("// 冥域魔都展示与回放规则，由 tools/export_underworld_pagoda_rules.py 生成。\n"
              f"export const HADES_RULES = {data} as const;\n")
    for path, content in ((SERVER, data + "\n"), (CLIENT, client)):
        if args.write:
            path.write_text(content, encoding="utf-8", newline="\n")
        elif not path.is_file() or path.read_text(encoding="utf-8") != content:
            raise SystemExit(f"{path} 已漂移，请运行 tools/export_underworld_pagoda_rules.py --write")
    if args.write and not META.exists():
        meta = {"ver": "4.0.24", "importer": "typescript", "imported": True, "uuid": str(uuid.uuid4()),
                "files": [], "subMetas": {}, "userData": {}}
        META.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8", newline="\n")
    require(META.is_file() and parse(META.read_text("utf-8"))["importer"] == "typescript", "脚本 meta")
    print("Hades: domains=2 floors=24 bosses=24 skills=10 boxes=28 sweeps=6")


if __name__ == "__main__":
    main()
