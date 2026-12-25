"""从英雄觉醒原表与已打包的英雄配置生成两端共用的升星补充配方与觉醒选项。"""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "client/assets/bundles/resources/config"
SERVER = ROOT / "backend/src/main/resources/gameplay/hero-awaken-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/HeroAwakenRules.generated.ts"

# 旧版 client/idle/src/config/herotype.lua:191–192。现仓这两列均空，仅给已核准交集补段。
SAME_SIX = {"type": -1, "elem": -1, "star": 6, "num": 1}
TO_13 = [SAME_SIX, {"type": 0, "elem": -1, "star": 9, "num": 1, "replace_item": 901809}]
TO_14 = [SAME_SIX, {"type": 0, "elem": 0, "star": 10, "num": 1}]
BASE = [(102, 1500), (201, 1500), (202, 1500), (204, 1500)]
SPECIAL = [(207, 500), (222, 500), (203, 500), (226, 1000), (219, 500),
           (205, 500), (208, 1000), (212, 500), (227, 1000), (291, 500)]


def rows(name):
    return json.loads((CONFIG / f"{name}.json").read_text(encoding="utf-8"))["rows"]


def check_star_rules():
    """按当前星级取门槛和费用，继续从两端共用的 herostar / system 运行表读取。"""
    stars = {row["star"]: row for row in rows("herostar")}
    if [stars[i]["level_limit"] for i in (12, 13, 14)] != [310, 350, 400]:
        raise ValueError("十二至十四星英雄等级上限变化")
    for star, stones, item, amount in [(12, 25000, 901903, 40), (13, 30000, 902054, 10)]:
        rank = stars[star]
        if (rank["role_level_require"] != 130 or rank["world_level_require"] != 110
                or json.loads(rank["upstar_cost"]) != [{"item_type": 900102, "item_num": stones}]
                or json.loads(rank["need_item"]) != [{"item_type": item, "item_num": amount}]):
            raise ValueError(f"{star} 星升星门槛或费用变化")
    if [json.loads(r["value"]) for r in rows("system") if r["key"] == "need_star_num"] != [[13, 3]]:
        raise ValueError("升十四星的名册条件变化")


def eligible_templates():
    """现仓正式模板须有连续配方可达十二星；原表若新增后续段，先人工核对覆盖关系。"""
    result = set()
    for row in rows("herotype"):
        template = row["type"]
        if json.loads(row["to_13_star"]) != [] or json.loads(row["to_14_star"]) != []:
            raise ValueError(f"{template} 已出现原表后续配方，需复核补充段")
        if row["kind"] == 1 and json.loads(row["to_12_star"]):
            if (template in result or template in (10405021, 10405022)
                    or not all(json.loads(row[f"to_{s}_star"]) for s in range(row["star"] + 1, 13))):
                raise ValueError(f"模板重复、未开放或配方不连续：{template}")
            result.add(template)
    return result


def attributes(raw, expected, template):
    """协议与存档记录从零开始的下标，不能重排原表选项。"""
    values = json.loads(raw)
    if values != [{"type": key, "value": value, "kind": 2} for key, value in expected]:
        raise ValueError(f"{template} 觉醒属性、万分比或次序变化")
    return [{"id": v["type"], "value": v["value"]} for v in values]


def project():
    """逐行校验同一组觉醒选项及费用，再提取一份公共配置。"""
    check_star_rules()
    eligible = eligible_templates()
    templates = set()
    workbook = load_workbook(ROOT / "config/gameconfig/heroawaken.xlsx", read_only=True, data_only=True)
    try:
        source = workbook["herostar"].iter_rows(min_row=3, max_col=7, values_only=True)
        if next(source) != ("hero_type", "need_star", "base_attr", "base_count", "special_attr", "special_count", "cost"):
            raise ValueError("英雄觉醒表字段变化")
        for template, star, base, one, special, two, raw_cost in source:
            if template not in eligible or template in templates or (star, one, two) != (14, 1, 2):
                raise ValueError(f"觉醒模板、星级或可选数错误：{template}")
            templates.add(template)
            base_options = attributes(base, BASE, template)
            special_options = attributes(special, SPECIAL, template)
            costs = json.loads(raw_cost)
            if costs != [{"item_type": 900002, "item_num": 1000}]:
                raise ValueError(f"觉醒改选价格变化：{template}")
    finally:
        workbook.close()
    if len(templates) != 58 or templates != eligible:
        raise ValueError(f"觉醒模板数 {len(templates)} 与十二星模板不一致：{templates ^ eligible}")
    return {
        "templates": sorted(templates), "to_13_star": TO_13, "to_14_star": TO_14,
        "base": base_options, "special": special_options,
        "cost": {"itemId": costs[0]["item_type"], "quantity": costs[0]["item_num"]},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = json.dumps(project(), ensure_ascii=False, indent=4)
    ts = "/** 由 tools/export_hero_awaken_rules.py 生成，选项顺序对应觉醒存档下标。 */\n"
    for path, content in ((SERVER, data + "\n"), (CLIENT, ts + "export const HeroAwakenRules = " + data + ";\n")):
        if args.write:
            path.write_text(content, encoding="utf-8", newline="\n")
        elif not path.is_file() or path.read_text(encoding="utf-8") != content:
            raise SystemExit(f"{path} 已过期，请运行 tools/export_hero_awaken_rules.py --write")
    print("英雄觉醒 58 个模板、两段升星配方与门槛、4 选 1 / 10 选 2 及改选费用核对通过")


if __name__ == "__main__":
    main()
