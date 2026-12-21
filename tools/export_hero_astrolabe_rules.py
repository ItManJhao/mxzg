"""星盘服务端规则。用 --write 投影仓内三张星盘表及系统消耗、开放条件，默认或 --check 仅核对漂移。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, read_book, write_json


SERVER = ROOT / "backend/src/main/resources/gameplay/hero-astrolabe-rules.json"
STARS = (
    25, 27, 29, 31, 33, 35, 37, 39, 42, 45, 48, 51, 54, 57, 60,
    61, 62, 63, 65, 67, 70, 72, 74, 77, 79, 81, 84, 86, 88, 91,
)


def rows(table, sheet_name):
    """元素表与技能表的工作表原名均为 astrlabeskill。"""
    sheets = read_book(DEFAULT_SRC / f"{table}.xlsx")
    [sheet] = [entry for entry in sheets if entry["sheet"] == sheet_name]
    return sheet["rows"]


def indexed(table, sheet_name, count):
    """以连续原表主键排序，拒绝重复、断号、多行和字符串编号。"""
    data = rows(table, sheet_name)
    if len(data) != count or any(type(row.get("idx")) is not int for row in data):
        raise ValueError(f"{table} 应有 {count} 条整数编号记录")
    data.sort(key=lambda row: row["idx"])
    if [row["idx"] for row in data] != list(range(1, count + 1)):
        raise ValueError(f"{table} 编号应从 1 到 {count} 连续且唯一")
    return data


def unique_object(pairs):
    """配置单元格内不允许重复键，避免后一个字段覆盖前一个。"""
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError(f"星盘字段重复：{pairs}")
    return result


def checked(raw, expected, label):
    """检查整个 JSON 数组及整数类型，避免 true 或 1.0 被视为整数 1。"""
    actual = json.loads(raw, object_pairs_hook=unique_object)
    if json.dumps(actual, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise ValueError(f"星盘 {label} 应为 {expected}，实际为 {actual}")
    return actual


def cost(raw, item_id, quantity):
    """每次消耗恰好一种道具，保留当前表值供扣费和重置返还共用。"""
    [item] = checked(raw, [{"item_type": item_id, "item_num": quantity}], "消耗")
    return {"itemId": item["item_type"], "quantity": item["item_num"]}


def attributes(row, element, stats, percent=None):
    """固定值与万分比由属性编号区分；节点额外核对原表的 percent 标记。"""
    expected = [{"attr": key, "value": value, "element": element} for key, value in stats]
    if percent is not None:
        for attr in expected:
            attr["percent"] = percent
    data = checked(row["attrs"], expected, f"{row['idx']} 属性")
    return [{"element": attr["element"], "type": attr["attr"], "value": attr["value"]} for attr in data]


def node(row):
    """每页末点用星光石，其他技能点用星耀石，普通节点免费且仅提供全体属性。"""
    index = row["idx"]
    if type(row["star"]) is not int or row["star"] != STARS[index - 1]:
        raise ValueError(f"星盘 {index} 节点星级门槛错误")
    page_index = (index - 1) % 15 + 1
    if index % 3 == 0:
        first = {6: 1, 9: 6}.get(page_index, 11)
        skills = checked(row["skills"], list(range(first, first + 5)), f"{index} 技能组")
        attrs = checked(row["attrs"], [], f"{index} 技能点属性")
        payment = cost(row["cost"], 908003 if page_index == 15 else 908002, 10 if index <= 15 else 20)
    else:
        skills = checked(row["skills"], [], f"{index} 普通点技能")
        checked(row["cost"], [], f"{index} 普通点消耗")
        payment = None
        stat = {1: (220, 500), 2: (223, 10000)}.get(index, (201 if index % 3 == 1 else 102, 300))
        attrs = attributes(row, 0, [stat], 0 if index <= 2 else 1)
    return {"nodeIndex": index, "requiredStar": row["star"], "attributes": attrs, "skillIds": skills, "cost": payment}


def project():
    """只投影后端生效的属性、门槛、技能选择和消耗，不依赖图标与本地化文案。"""
    [gate] = [row for row in rows("opencondition", "opencondition") if row["atom"] == "hero_astrolabe"]
    if (type(gate["condition_type"]) is not int or type(gate["condition_value"]) is not int
            or (gate["condition_type"], gate["condition_value"]) != (1, 30)):
        raise ValueError("星盘开放条件应为角色 30 级")
    system = rows("system", "system")
    [draw] = [row for row in system if row["key"] == "astrolabe_active_elem_cost"]
    [reset] = [row for row in system if row["key"] == "astrolabe_reset"]
    elements = []
    for row in indexed("astrolabeelement", "astrlabeskill", 5):
        attrs = attributes(row, row["idx"], [(223, 10000), (220, 500), (101, 30)])
        elements.append({"element": row["idx"], "attributes": attrs})
    skills = []
    for row in indexed("astrolabeskill", "astrlabeskill", 15):
        group, offset = divmod(row["idx"] - 1, 5)
        stat = [(207, 700), (222, 1200), (120, 500)][group]
        skills.append({"skillId": row["idx"], "attributes": attributes(row, offset + 1, [stat])})
    return {
        "requiredLevel": gate["condition_value"],
        "drawCost": cost(draw["value"], 908001, 10),
        "resetCost": cost(reset["value"], 908004, 20),
        "elements": elements,
        "skills": skills,
        "nodes": [node(row) for row in indexed("astrolabe", "astrolabe", len(STARS))],
    }


def main():
    """仅显式 --write 写入服务端文件，检查模式缺产物或内容漂移时失败。"""
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules = project()
    if args.write:
        write_json(SERVER, rules, indent=2)
    elif not SERVER.is_file() or SERVER.read_text(encoding="utf-8") != json_content(rules, indent=2):
        raise SystemExit(f"{SERVER} 已过期，请运行 tools/export_hero_astrolabe_rules.py --write")
    print("星盘规则核对通过，30 级开放，5 元素、15 技能、30 节点")


if __name__ == "__main__":
    main()
