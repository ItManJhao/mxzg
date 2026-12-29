"""从生效表导出羁绊幻化的双端规则，单服仅替换未开放的至尊段位目标。"""

import argparse
import json
import re

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows

SERVER = ROOT / "backend/src/main/resources/gameplay/goddess-fashion-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/GoddessFashionRules.generated.ts"


def check(ok, key):
    if not ok:
        raise ValueError(f"羁绊幻化生效表不符，请复核 {key}")


def fashions(source):
    """外观只带激活消耗与常驻属性，主动技能仍由出战女神的培养档位决定。"""
    rows = loose_rows(source / "goddessfashiontype.xlsx", "goddessunlock")
    result = []
    expected = [(1, 10601, 1, 0, 100), (2, 10701, 2, 6000, 300), (3, 10801, 2, 10000, 500)]
    for row, spec in zip(sorted(rows, key=lambda r: r["type"]), expected, strict=True):
        kind, fashion_id, unlock, price, rate = spec
        check((row["type"], row["goddess_type"], row["unlock_type"]) == (kind, fashion_id, unlock),
              f"外观 {kind}")
        costs = json.loads(row["need_item"])
        check(costs == ([{"item_type": 902037, "item_num": price}] if price else []), f"激活消耗 {kind}")
        attributes = json.loads(row["attr"])
        check(attributes == [{"201": rate}, {"102": rate}], f"常驻属性 {kind}")
        result.append(dict(type=row["type"], fashionId=row["goddess_type"], unlockType=row["unlock_type"],
                           costItemId=costs[0]["item_type"] if costs else 0,
                           costQuantity=costs[0]["item_num"] if costs else 0,
                           attributes={**attributes[0], **attributes[1]}))
    return result


def tasks(source):
    """先校验原始任务含义，100200 在单服使用幻境之塔最高通关层数。"""
    rows = loose_rows(source / "goddessfashionmission.xlsx", "goddessmission")
    expected = {
        100100: dict(type="ADVENTURE_LEVEL", target=70),
        100200: dict(type="STAGE_MATCH_LAST", target=1, condition=10),
        100300: dict(type="GET_HERO", target=2, condition=10),
        100400: dict(type="PROPHECY", target=20),
    }
    check(sorted(row["idx"] for row in rows) == sorted(expected), "任务编号")
    result = []
    for row in sorted(rows, key=lambda r: r["idx"]):
        task_id = row["idx"]
        criterion = json.loads(re.sub(r'("type":\s*)([A-Z_]+)', r'\1"\2"', row["task"]))
        check(row["fashion_type"] == 1 and criterion == expected[task_id], f"任务条件 {task_id}")
        rewards = json.loads(row["reward"])
        check(rewards == [{"item_type": 900002, "item_num": 50}], f"任务奖励 {task_id}")
        result.append(dict(taskId=task_id, target=100 if task_id == 100200 else criterion["target"],
                           rewardItemId=rewards[0]["item_type"], rewardQuantity=rewards[0]["item_num"]))
    return result


def project(source):
    """核对角色门槛、五位女神各自的解锁档位、物品类别及唯一熔炼配方。"""
    gate, = [r for r in loose_rows(source / "opencondition.xlsx", "opencondition")
             if r["atom"] == "main_fetter_Illusion"]
    check((gate["idx"], gate["open"], gate["condition_type"], gate["condition_value"], gate["world_level"])
          == (150, 5, 1, 60, 1), "main_fetter_Illusion")
    goddesses = loose_rows(source / "goddessunlock.xlsx", "goddessunlock")
    check(sorted((r["type"], r["vip_level"]) for r in goddesses)
          == [(10101, 1), (10201, 6), (10301, 8), (10401, 10), (10501, 13)], "五女神解锁档位")
    items = loose_rows(source / "item.xlsx", "item")
    check(sorted((r["idx"], r["type"], r["mode"]) for r in items if r["idx"] in (900002, 902036, 902037))
          == [(900002, 2, 5), (902036, 6, 2), (902037, 6, 2)], "钻石、羁绊之心和羁绊灵力")
    row, = loose_rows(source / "goddessfashionsmelt.xlsx", "goddessunlock")
    cost, = json.loads(row["origin_item"])
    reward, = json.loads(row["target_item"])
    check(row["idx"] == 1 and cost == {"item_type": 902036, "item_num": 1}
          and reward == {"item_type": 902037, "item_num": 100}, "熔炼配方")
    recipe = dict(recipeId=row["idx"], costItemId=cost["item_type"], costQuantity=cost["item_num"],
                  rewardItemId=reward["item_type"], rewardQuantity=reward["item_num"])
    return dict(minimumLevel=gate["condition_value"], minimumWorldLevel=gate["world_level"],
                requiredAllGoddessVip=max(r["vip_level"] for r in goddesses),
                fashions=fashions(source), recipe=recipe, tasks=tasks(source))


def main():
    """默认只检查漂移，显式 --write 才同步改写两端产物。"""
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = json.dumps(project(DEFAULT_SRC), separators=(",", ":"))
    client = ("// 羁绊幻化展示常量，由 tools/export_goddess_fashion_rules.py 生成。任务 100200 为幻境之塔。\n"
              "export const GODDESS_FASHION_RULES = " + content + " as const;\n")
    for path, result in ((SERVER, content + "\n"), (CLIENT, client)):
        if args.write:
            path.write_bytes(result.encode("utf-8"))
        elif not path.is_file() or path.read_text(encoding="utf-8") != result:
            raise SystemExit(f"{path} 已漂移，请运行 tools/export_goddess_fashion_rules.py --write")
    print("Goddess fashion: level 60, VIP 13, 3 fashions, 4 missions, 1 recipe")


if __name__ == "__main__":
    main()
