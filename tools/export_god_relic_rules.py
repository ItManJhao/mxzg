"""诸神遗迹规则导出。只读取生效工作表，双端使用同一份规则与战报守军索引。"""

import argparse
import json
from pathlib import Path

from export_gameconfig import DEFAULT_SRC, DEFAULT_OUT, ROOT, ensure_meta, json_content, read_book, write_json

GAMEPLAY = ROOT / "backend/src/main/resources/gameplay"
OUTPUT = GAMEPLAY / "god-relic-rules.json"
CLIENT = DEFAULT_OUT / OUTPUT.name
ROSTER = ROOT / "client/assets/scripts/features/battle/data/RuinsReplayRoster.generated.ts"
ACTIVE = {*range(1, 14), *range(28, 34)}


def rows(src, name, sheet=None):
    """只接受指定工作表，避免误读工作簿内的样例或备份。"""
    [table] = [book for book in read_book(src / f"{name}.xlsx") if book["sheet"] == (sheet or name)]
    return table["rows"]


def require(valid, reason):
    if not valid:
        raise ValueError("诸神遗迹配置非法：" + reason)


def positive(number):
    require(type(number) is int and number > 0, f"正整数 {number!r}")
    return number


def unique(pairs):
    data = dict(pairs)
    require(len(data) == len(pairs), f"JSON 重复字段 {pairs}")
    return data


def load(value):
    return json.loads(value, object_pairs_hook=unique)


def indexed(data, size, first=1, step=1):
    result = sorted(data, key=lambda row: positive(row["idx"]))
    require([r["idx"] for r in result] == list(range(first, first + size * step, step)), f"主键 {first}/{size}/{step}")
    return result


def rewards(text, currencies=None):
    """保留奖励顺序和数量，拒绝同一物品重复或缺失遗迹币。"""
    result = []
    for item in load(text):
        require(set(item) == {"item_type", "item_num"}, f"奖励字段 {item}")
        result.append({"itemId": positive(item["item_type"]), "quantity": positive(item["item_num"])})
    ids = {item["itemId"] for item in result}
    require(len(result) == len(ids) > 0 and (currencies is None or ids == currencies), f"奖励 {text}")
    return result


def targets(src):
    """形如 ELEMENT_NUM_LESS 的条件仍由原表驱动，校验上下限方向及元素、职业编号。"""
    result = []
    fixed = [("PASS", 1), ("HP_RATE_MORE", 5000), ("ROUND_LESS", 8), ("HERO_ALIVE_MORE", 0)]
    for row in indexed(rows(src, "godrelictarget"), 34):
        idx = row["idx"]
        if idx <= 4:
            kind, value = fixed[idx - 1]
            expected = {"type": kind, "condition1": value}
        else:
            kind = "ELEMENT" if (idx - 5) % 10 < 5 else "JOB"
            comparison = "MORE" if idx < 15 else "LESS"
            expected = {"type": f"{kind}_NUM_{comparison}", "condition1": (idx - 5) % 5 + 1,
                        "condition2": 1 if idx < 15 else 0 if idx < 25 else 3}
        rule = load(row["target"])
        require(json.dumps(rule, sort_keys=True) == json.dumps(expected, sort_keys=True)
                and row["language"] == 54800 + idx, f"星目标 {idx}")
        result.append({"targetId": idx, "condition2": 0, **rule, "language": row["language"]})
    return result


def guards(src):
    """逐守军核对英雄基础行、NPC 等阶成长、倍率与波次，拒绝尚未支持的装备和符文。"""
    growth = json.loads((GAMEPLAY / "hero-growth.json").read_text("utf-8"))
    bases = {(r["type"], r["star"]) for r in growth["herobase"]}
    rates = {(r["hero_id"], r["grade"]) for r in growth["heroupgraderate"]}
    stages = [(r["begin_level"], r["grade"]) for r in growth["heroupgrade"]]
    grouped = {}
    for row in indexed(rows(src, "godreliclevel"), 2376):
        idx = row["idx"]
        mission, team, pos = [positive(row[key]) for key in ("mission_id", "team", "pos")]
        require(mission <= 360 and row["chapter_id"] == (mission - 1) // 10 + 1 and pos <= 8
                and (team == 1 or team == 2 and mission % 10 == 0), f"守军位置 {idx}")
        require(load(row["equipment"]) == load(row["runes"]) == [], f"守军装备或符文 {idx}")
        template, level, star = [positive(row[key]) for key in ("hero_type", "hero_level", "hero_star")]
        _, stage = max(entry for entry in stages if entry[0] <= level)
        require((template, star) in bases and (template, stage) in rates, f"守军模板或成长 {idx}")
        attrs = load(row["attr"])
        require(len(attrs) == 2 and [attr["type"] for attr in attrs] == [223, 220]
                and all(set(attr) == {"kind", "type", "value"} and attr["kind"] == 2 for attr in attrs),
                f"守军属性 {idx}")
        hp, attack = [positive(attr["value"]) for attr in attrs]
        require((hp, attack) in {(10000, 10000), (10000, 20000), (15000, 20000), (15000, 30000),
                                 (15000, 40000)}, f"守军倍率 {idx}")
        group = grouped.setdefault((mission, team), [])
        require(all(guard["position"] != pos for guard in group), f"守军重位 {idx}")
        group.append({"idx": idx, "team": team, "position": pos, "templateId": template,
                      "level": level, "star": star, "hpRate": hp, "attackRate": attack})
    require(len(grouped) == 396 and all(len(group) == 6 for group in grouped.values()), "每波六名守军")
    return grouped


def project(src=DEFAULT_SRC):
    """生成 V128 双端规则。免费次数与购次取 system 生效行 239–241。"""
    free, limit, cost = rows(src, "system")[238:241]
    require((free["key"], free["value"], limit["key"], limit["value"], cost["key"]) ==
            ("relic_daily_free_times", 2, "relic_daily_buy_times", 2, "relic_daily_buy_need"), "日次")
    [price] = rewards(cost["value"], {900002})
    require(price["quantity"] == 100, "购次钻费")
    [battle] = [x for x in rows(src, "battletype", "Sheet1") if x["type"] == 19]
    require(battle["round_max"] == 15 and battle["map"] == "map70"
            and not any(x["battleType"] == 19 for x in rows(src, "battleroundaddition", "battleRoundAddition")), "战斗类型")
    unlock = [r["unlock_need_star"] for r in indexed(rows(src, "godrelicunlock"), 36)]
    require(unlock == [0, 0, 0, *range(60, 701, 20)], "章节解锁星数")
    waves = guards(src)
    missions = []
    for row in indexed(rows(src, "godrelic"), 360):
        idx = row["idx"]
        chapter, level = divmod(idx - 1, 10)
        require((row["chapter"], row["level"]) == (chapter + 1, level + 1), f"章节关卡 {idx}")
        rule_ids = load(row["target"])
        require(len(rule_ids) == len(set(rule_ids)) == 3 and rule_ids[0] == 1
                and all(positive(i) in ACTIVE for i in rule_ids), f"关卡星目标 {idx}")
        missions.append({"missionId": idx, "chapter": chapter + 1, "level": level + 1, "targets": rule_ids,
                         "firstReward": rewards(row["first_reward"], {901812, 901814, 900002}),
                         "reward": rewards(row["reward"], {901812, 901814}),
                         "requireFighting": positive(row["require_fighting"]),
                         "guards": waves[idx, 1] + waves.get((idx, 2), [])})
    require({i for m in missions for i in m["targets"]} == ACTIVE, "19 项有效目标")
    chests = []
    for i, row in enumerate(indexed(rows(src, "godrelicstarreward", "godrelicreward"), 108, 100100, 100)):
        chapter, offset = divmod(i, 3)
        require((row["chapter"], row["star"]) == (chapter + 1, 10 * (offset + 1)), f"星箱 {row['idx']}")
        items = rewards(row["reward"])
        require((901812 in {x["itemId"] for x in items}) == (offset == 0), f"星箱遗迹币 {row['idx']}")
        chests.append({"rewardId": row["idx"], "chapter": chapter + 1, "needStar": row["star"], "rewards": items})
    return {"freeCount": free["value"], "buyLimit": limit["value"], "buyPrice": price["quantity"],
            "unlockStars": unlock, "missions": missions, "chests": chests, "targets": targets(src)}


def roster(data):
    """回放可在业务配置加载前校验，索引只写守军身份字段。"""
    lines = [
        "/** 自动生成：tools/export_god_relic_rules.py。诸神遗迹正式战报守军，按关卡、波次和源序排列。 */",
        "export const RUINS_REPLAY_GUARDS: readonly (readonly [",
        "    missionId: number, team: number, position: number, templateId: number, level: number, star: number,",
        "])[] = [",
    ]
    for mission in data["missions"]:
        for row in mission["guards"]:
            lines.append("    [{}, {team}, {position}, {templateId}, {level}, {star}],".format(mission["missionId"], **row))
    return "\n".join(lines + ["];", ""])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = project()
    for path, content in ((OUTPUT, json_content(data)), (CLIENT, json_content(data)), (ROSTER, roster(data))):
        if args.write:
            if path == ROSTER:
                path.write_bytes(content.encode("utf-8"))
            else:
                write_json(path, data)
            if path == CLIENT:
                ensure_meta(Path(str(CLIENT) + ".meta"))
        if not path.is_file() or path.read_text("utf-8") != content:
            raise SystemExit(f"{path} 漂移，请运行 python tools/export_god_relic_rules.py --write")
    print("诸神遗迹规则核对通过：360 关，396 波，2376 守军，108 星箱，19/34 目标")


if __name__ == "__main__":
    main()
