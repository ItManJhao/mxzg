"""从原版策划表导出神装实例、升星、套装、词条、探宝和 910200 随机兑换规则。"""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "config/gameconfig"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/god-equipment-rules.json"


def rows(name, source=SOURCE):
    """从指定策划目录的首张工作表读取有效行，缺表时向导出调用方报告实际路径。"""
    book = load_workbook(source / (name + ".xlsx"), read_only=True, data_only=True)
    try:
        content = list(book.worksheets[0].values)
        return [dict(zip(content[2], row)) for row in content[3:] if type(row[0]) is int]
    finally:
        book.close()


def attributes(text):
    """把原属性 JSON 表投影成有类型和值的属性行，保留历史顺序。"""
    raw = json.loads(text)
    return [{"type": int(key), "value": value} for entry in raw for key, value in entry.items()]


def item_quantity(raw):
    """探宝奖池和付费规则每行都是一个正数量的物品。"""
    [item] = json.loads(raw)
    if type(item["item_type"]) is not int or item["item_type"] <= 0:
        raise ValueError("神装探宝物品编号无效")
    if type(item["item_num"]) is not int or item["item_num"] <= 0:
        raise ValueError("神装探宝物品数量无效")
    return item["item_type"], item["item_num"]


def upgrade_cost(raw, template_id):
    """按源表顺序保留逐项消耗，拒绝非法道具、数量或重复条目。"""
    entries = [] if raw is None else json.loads(raw)
    result = []
    seen = set()
    for entry in entries:
        item_id, quantity = entry["item_type"], entry["item_num"]
        if (type(item_id) is not int or item_id not in (901813, 901816) or item_id in seen
                or type(quantity) is not int or quantity <= 0):
            raise ValueError(f"神装升星消耗配置无效：{template_id}")
        seen.add(item_id)
        result.append({"itemId": item_id, "quantity": quantity})
    return result


def validate_upgrades(definitions, modifiers):
    """核对升星链与新星级完整继承词条的查表键。"""
    by_template = {row["templateId"]: row for row in definitions}
    modifiers_by_grade = {}
    for row in modifiers:
        key = row["slot"], row["star"]
        modifiers_by_grade.setdefault(key, set()).add((row["type"], row["level"]))
    for row in definitions:
        template_id, star, slot = row["templateId"], row["star"], row["slot"]
        target_id = row["combineTarget"]
        if not 1 <= star <= 5 or type(target_id) is not int:
            raise ValueError(f"神装星级或升星目标无效：{template_id}")
        if star == 5:
            if target_id != 0:
                raise ValueError(f"五星神装仍有升星目标：{template_id}")
            continue
        target = by_template.get(target_id)
        if (target is None or target_id <= 0 or not row["upStarCost"] or target["star"] != star + 1
                or any(target[key] != row[key] for key in ("slot", "quality", "setType"))):
            raise ValueError(f"神装升星目标或消耗无效：{template_id}")
        source_modifiers = modifiers_by_grade.get((slot, star))
        target_modifiers = modifiers_by_grade.get((slot, star + 1))
        if not source_modifiers or not target_modifiers or not source_modifiers <= target_modifiers:
            raise ValueError(f"神装升星目标词条不完整：{template_id} -> {target_id}")


def upgrade_projection(templates, source=SOURCE):
    """生成结算和只读预览共用的模板、品质以及词条数值。"""
    definitions = [{
        "templateId": row["equipment_type"], "slot": row["place"], "star": row["star"],
        "quality": row["rare"], "setType": row["settype"], "attributes": attributes(row["ability"]),
        "combineTarget": row["combine_target"],
        "upStarCost": upgrade_cost(row["up_star_cost"], row["equipment_type"]),
    } for row in templates]
    modifiers = [{
        "slot": row["place"], "star": row["star"], "type": row["ability_type"],
        "level": row["level"], "attributes": attributes(row["ability"]),
    } for row in rows("godequipmentrandomability", source)]
    validate_upgrades(definitions, modifiers)
    qualities = [{
        "quality": row["equipment_rare"], "count": row["random_ability_num"], "startLevel": row["random_ability_start_level"],
    } for row in rows("godequipmentrare", source)]
    return {"definitions": definitions, "modifiers": modifiers, "qualities": qualities}


def project():
    """选取实际实现所用的配置并验证同源关联，避免生成无规则的资产。"""
    system = {row["key"]: row["value"] for row in rows("system")}
    upgrade = upgrade_projection(rows("godequipment"))
    sets = [{
        "setType": row["settype"], "star": row["star"], "count": row["num"],
        "attributes": attributes(row["ability"]), "skillId": row["skill"],
    } for row in rows("godequipmentsettype")]
    modifier_types = [{
        "slot": row["place"], "type": row["ability_type"], "weight": row["weight"],
    } for row in rows("godequipmentrandomabilitytype")]
    draw_types = [{"type": row["type"], "weight": row["weight"]} for row in rows("godequipmentlotterytype")]
    draw_rewards = []
    for row in rows("godequipmentlottery"):
        # 原表当前无特殊可见周期。若策划新增，生成时要求实现对应计数，再同步投影。
        if row["show_min"] != 0 or row["show_max"] != 0:
            raise ValueError(f"神装探宝出现需支持特殊周期的配置：{row['idx']}")
        item_id, count = item_quantity(row["reward"])
        draw_rewards.append({
            "type": row["reward_type"], "templateId": item_id, "quantity": count,
            "weight": row["weight"], "guarantee": row["guarantee"] == 1,
        })
    ticket, tickets_one = item_quantity(system["god_equipment_lottery_one_item"])
    ticket_ten, tickets_ten = item_quantity(system["god_equipment_lottery_ten_item"])
    gem, diamonds_one = item_quantity(system["god_equipment_lottery_one_gem"])
    gem_ten, diamonds_ten = item_quantity(system["god_equipment_lottery_ten_gem"])
    if ticket != ticket_ten or gem != gem_ten or gem != 900002:
        raise ValueError("神装单次和十次探宝的付费物品类型不一致")
    drops = []
    for row in rows("itemexchange"):
        if row["item_type"] == 910200:
            template, count = item_quantity(row["reward"])
            if count != 1 or row["weight"] <= 0:
                raise ValueError(f"910200 神装兑换数量或权重无效：{row['idx']}")
            drops.append({"templateId": template, "weight": row["weight"]})
    return {
        "requiredRoleLevel": system["god_equipment_main_level"],
        # 用户按日服客户端的实装门槛确认世界等级 1，原策划表的通用值为 65。
        "requiredWorldLevel": 1,
        "requiredHeroStar": system["god_equipment_hero_star"],
        "definitions": upgrade["definitions"], "sets": sets, "modifiers": upgrade["modifiers"],
        "modifierTypes": modifier_types, "qualities": upgrade["qualities"], "drawTypes": draw_types,
        "drawRewards": draw_rewards, "drawCost": {
            "ticket": ticket, "ticketsOne": tickets_one, "ticketsTen": tickets_ten,
            "diamondsOne": diamonds_one, "diamondsTen": diamonds_ten,
            "guarantee": system["god_equipment_lottery_guarantee"],
        },
        "randomEquipmentDrops": drops,
    }


def main():
    """默认比较版本漂移，指定 --write 明确重新生成。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    options = parser.parse_args()
    expected = json.dumps(project(), ensure_ascii=False, separators=(",", ":")) + "\n"
    if options.write:
        OUTPUT.write_text(expected, encoding="utf-8")
    elif OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("神装配置投影过期，请核对源表后使用 --write")
    print("神装配置投影一致")


if __name__ == "__main__":
    main()
