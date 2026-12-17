"""从仓库同源表导出女神持有、共享养成报价、重置成本和全英雄属性。

直接使用服务端能读取的 Excel 档位，默认检查导出漂移，--write 更新后端 JSON。
"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, loose_rows


TARGET = ROOT / "backend/src/main/resources/gameplay/goddess-rules.json"


def rows(table, sheet=None):
    """铸魂、洗炼和重置表沿用旧工作表名，其余默认和文件名一致。"""
    return list(loose_rows(DEFAULT_SRC / f"{table}.xlsx", sheet or table))


def index(records, key):
    """以原表业务键建索引，防止重复配置被覆盖。"""
    indexed = {key(row): row for row in records}
    if len(indexed) != len(records):
        raise ValueError("女神配置重复：" + str(next(iter(indexed))))
    return indexed


def costs(row, field="cost_res"):
    """使用原件数和编号投影扣费列表，空表行表示最高等级。"""
    costs = [
        {"itemId": entry["item_type"], "quantity": entry["item_num"]}
        for entry in json.loads(row[field])
    ]
    if any(type(value) is not int or value <= 0 for entry in costs for value in entry.values()):
        raise ValueError("女神成本条目必须为正整数")
    index(costs, lambda entry: entry["itemId"])
    return costs


def ability(row, field="ability"):
    """将原配置中的属性编号和数值转成可检验的整数索引。"""
    values = [
        (int(code), value) for group in json.loads(row[field]) for code, value in group.items()
    ]
    result = dict(values)
    if len(result) != len(values) or any(code <= 0 or type(value) is not int for code, value in values):
        raise ValueError("女神属性配置无效")
    return result


def ordered_levels(records, field, start):
    """核对每一张消耗表有连续档位且只在末行停止收费。"""
    output = sorted(records, key=lambda row: row[field])
    if ([row[field] for row in output] != list(range(start, start + len(output)))
            or not output or any(not costs(row) for row in output[:-1]) or costs(output[-1])):
        raise ValueError("女神养成表的档位或末行无效：" + field)
    return output


def goddess_levels():
    """保留旧版基础生命、攻击、每十点成长及本次培养报价。"""
    levels = ordered_levels(rows("goddesslevel"), "lv", 1)
    if len(levels) != 50 or any(row["point_add"] <= 0 or row["need_point"] <= 0
                                or row["need_point"] % row["point_add"] for row in levels):
        raise ValueError("女神基础等级须齐全且每级经验可整除返还")
    return [
        {"level": row["lv"], "hpBase": row["hp_base"], "attackBase": row["atk_base"],
         "hpProgress": row["hp_progress"], "attackProgress": row["atk_progress"],
         "points": row["point_add"], "targetPoints": row["need_point"], "costs": costs(row)}
        for row in levels
    ]


def goddess_souls():
    """各等级的每魂消耗和属性必须相同，重置才能按当前等级准确返还。"""
    records = sorted(rows("goddessmakesoul", "goddesslevel"), key=lambda row: row["lv"])
    if len(records) != 50:
        raise ValueError("女神铸魂表应覆盖 1 至 50 级")
    output = []
    for level, row in enumerate(records, 1):
        price = costs(row, "cost_item")
        attrs = ability(row)
        if (row["lv"] != level or row["limit"] != 30 + 100 * (level - 1)
                or price != [{"itemId": 901811, "quantity": 1}] or attrs != {223: 500, 220: 50}):
            raise ValueError(f"女神铸魂档位无效：{level}")
        output.append({"level": level, "limit": row["limit"], "costs": price, "attributes": attrs})
    return output


def goddess_washes():
    """直接取原表累计值，逐档核对本次到达该级的增量，不把增量重复计入。"""
    records = ordered_levels(rows("goddesswashattr", "goddessskillrefine"), "wash_level", 0)
    if len(records) != 201:
        raise ValueError("女神洗炼表应覆盖 0 至 200 级")
    maximum = {201: 2000, 102: 2000, 219: 2000, 212: 2000, 207: 2000,
               208: 2000, 226: 2000, 227: 2000, 222: 4000, 101: 160}
    previous = dict.fromkeys(maximum, 0)
    output = []
    for level, row in enumerate(records):
        attrs = ability(row)
        added = ability(row, "add_ability")
        expected = {key: value - previous[key] for key, value in attrs.items()
                    if key in previous and value != previous[key]}
        if (attrs.keys() != maximum.keys() or added != expected or any(value <= 0 for value in added.values())
                or bool(added) != (level > 0) or (level < 200 and not 1 <= row["level"] <= 50)
                or (level == 0 and row["level"] != 2) or (level == 200 and attrs != maximum)):
            raise ValueError(f"女神洗炼档位或累计属性无效：{level}")
        output.append({"washLevel": level, "requiredLevel": row["level"], "costs": costs(row),
                       "addAttributes": added, "attributes": attrs})
        previous = attrs
    return output


def goddess_resets():
    """保留原表七段区间，并核对每个区间没有跨越价格分界或留下空档。"""
    next_low = 1
    output = []
    for row in sorted(rows("goddessreset", "goddesslevel"), key=lambda row: row["times_low"]):
        low, up = row["times_low"], row["times_up"]
        end, amount = (5, 100) if low <= 5 else (10, 200) if low <= 10 else (99999, 500)
        price = costs(row, "need")
        if low != next_low or not low <= up <= end or price != [{"itemId": 900002, "quantity": amount}]:
            raise ValueError(f"女神重置区间或费用无效：{low} 至 {up}")
        output.append({"timesLow": low, "timesUp": up, "costs": price})
        next_low = up + 1
    if next_low != 100000:
        raise ValueError("女神重置区间未覆盖至 99999 次")
    return output


def goddess_breaks():
    """突破万分比只用于计算女神自身的生命、攻击贡献，保留原出场皮肤档。"""
    output = []
    for row in ordered_levels(rows("goddessbreak"), "lv", 0):
        attrs = ability(row)
        if attrs.keys() - {102, 201}:
            raise ValueError("女神突破配置含未知属性")
        output.append({"level": row["lv"], "skin": row["skin"], "hpRate": attrs.get(102, 0),
                       "attackRate": attrs.get(201, 0), "costs": costs(row)})
    return output


def project():
    """关联五位女神、旧服务端可升级的技能档、独立精炼档和解锁 VIP。"""
    vip_rows = index(rows("goddessvip"), lambda row: row["vip_level"])
    unlock = index(rows("goddessunlock"), lambda row: row["type"])
    skills = index(rows("goddessskill"), lambda row: row["idx"])
    active = index(rows("goddessskilllevel"), lambda row: (row["type"], row["level"]))
    passive = index(rows("goddesspassive"), lambda row: (row["type"], row["skill_level"]))
    refined = index(rows("goddessskillrefinelevel"), lambda row: (row["type"], row["level"]))
    skill_costs = ordered_levels(rows("goddessskillcost"), "level", 1)
    refine_costs = ordered_levels(rows("goddessskillrefine"), "level", 0)
    goddesses = []
    for type_id, row in sorted(unlock.items()):
        vip = row["vip_level"]
        flag = f"unlock_goddess_{type_id}"
        if (row["skill"] != skills[type_id]["skill"]
                or any(entry[flag] != int(level >= vip) for level, entry in vip_rows.items())):
            raise ValueError("女神解锁表与 VIP 档位不一致：" + str(type_id))
        active_levels = []
        for step in skill_costs:
            level = step["level"]
            active_levels.append({"level": level, "attack": active[type_id, level]["skill_atk"],
                                  "passives": ability(passive[type_id, level])})
        refine_attacks = []
        for step in refine_costs:
            level = step["level"]
            # 两份原表均缺 10501 零级。没有进行精炼时无精炼攻击增量。
            attack = 0 if (type_id, level) == (10501, 0) else refined[type_id, level]["skill_atk"]
            refine_attacks.append({"level": level, "attack": attack})
        goddesses.append({"type": type_id, "requiredVip": vip, "skillId": row["skill"],
                         "activeLevels": active_levels, "refineAttacks": refine_attacks})
    return {"requiredTrainingVip": max(vip_rows), "goddesses": goddesses, "levels": goddess_levels(),
            "skills": [{"level": row["level"], "requiredLevel": row["need_base_level"], "costs": costs(row)}
                       for row in skill_costs],
            "breaks": goddess_breaks(),
            "refines": [{"level": row["level"], "costs": costs(row)} for row in refine_costs],
            "souls": goddess_souls(), "washes": goddess_washes(), "resets": goddess_resets()}


def main():
    """检查或重生成后端规则，数量及消耗仍以原表为准。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    options = parser.parse_args()
    expected = json_content(project())
    if options.write:
        TARGET.write_text(expected, encoding="utf-8")
    elif TARGET.read_text(encoding="utf-8") != expected:
        raise SystemExit("女神养成规则与原表不一致，请重新导出")
    print("女神解锁、培养与战斗属性规则与原表一致")


if __name__ == "__main__":
    main()
