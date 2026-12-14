"""从策划工作簿导出先知之树规则。ProphetRules 用同一组有序权重结算和预览，不保存角色状态。"""

import argparse
import json
from collections import defaultdict

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows


OUTPUT = ROOT / "backend/src/main/resources/gameplay/prophet-rules.json"
PREVIEW = ROOT / "client/assets/scripts/features/prophet/data/ProphetPreviewData.ts"
ORB = 900601  # 原服 ItemType 的先知之球，system 仅配置每抽数量。


def indexed(rows, field):
    """主键重复时拒绝整表，避免字典覆盖配置。"""
    result = {row[field]: row for row in rows}
    if len(result) != len(rows):
        raise ValueError(f"先知配置存在重复主键：{field}")
    return result


def reward(row):
    """将原服道具结构转换成后端统一的发放或扣费单位。"""
    if type(row["item_num"]) is not int or row["item_num"] <= 0:
        raise ValueError(f"先知道具数量非法：{row}")
    return {"itemId": row["item_type"], "quantity": row["item_num"]}


def fragment(item, links, heroes):
    """以碎片合成表关联英雄，核对物品星级和每个真实候选的原生阵营、星级。"""
    star = item["star"]
    if (item["type"], item["use_type"], item["use_value"]) != (6, 4, {4: 30, 5: 50}.get(star)):
        raise ValueError(f"先知产出不是有效英雄碎片：{item['idx']}")
    candidates = {link["hero_id"] for link in links}
    elements = {link["element"] for link in links}
    if len(elements) != 1 or any(heroes[hero]["elem"] not in elements or heroes[hero]["star"] != star
                                 for hero in candidates):
        raise ValueError(f"先知碎片合成目标缺失或阵营、星级冲突：{item['idx']}")
    [element] = elements
    template = next(iter(candidates)) if len(candidates) == 1 else 0
    if template and heroes[template]["item_id"] != item["idx"]:
        raise ValueError(f"先知指定碎片与英雄模板不匹配：{item['idx']}")
    return {"element": element, "star": star, "templateId": template}


def draw_pools(source, items, heroes):
    """每个池按普通、保底、首抽各自归一。保留零权重行，预览以权重分子和总和作为精确分母。"""
    guarantees = indexed(loose_rows(source / "prophecyguarantee.xlsx", "prophecyguarantee"), "type")
    if set(guarantees) != {1, 2, 3, 4}:
        raise ValueError("先知保底配置须覆盖四个召唤池")
    links = defaultdict(list)
    for row in loose_rows(source / "elitepieces.xlsx", "Sheet1"):
        if row["weight"] > 0:
            links[row["item_type"]].append(row)
    entries = defaultdict(list)
    draws = indexed(loose_rows(source / "prophecytype.xlsx", "prophecytype"), "idx")
    for idx, row in sorted(draws.items()):
        pool, stage = row["prophecy_type"], row["type"]
        [item] = json.loads(row["item"])
        item_id = item["item_type"]
        info = fragment(items[item_id], links[item_id], heroes)
        if (stage not in (1, 2, 3) or pool not in guarantees or info["element"] not in (1, 2, 3, 4, 5)
                or pool != min(info["element"], 4) or row["chance"] < 0 or row["kind"] < 0):
            raise ValueError(f"先知召唤池、权重或清零标志非法：{idx}")
        entries[pool, stage].append({"id": idx, "reward": reward(item), "weight": row["chance"],
                                     "kind": row["kind"], **info})
    pools = []
    for pool, guarantee in sorted(guarantees.items()):
        stages = []
        for stage in (1, 2, 3):
            rows = entries[pool, stage]
            total = sum(row["weight"] for row in rows)
            if total <= 0 or guarantee["guarantee_times"] <= 0:
                raise ValueError(f"先知召唤权重或保底次数非法：{pool}/{stage}")
            stages.append({"type": stage, "totalWeight": total, "entries": rows})
        pools.append({"pool": pool, "guarantee": guarantee["guarantee_times"], "stages": stages})
    return pools


def swap_pools(source, heroes):
    """按源模板的原生阵营和初星选组，再使用组内目标权重。可置换的源不一定是目标。"""
    groups = indexed(loose_rows(source / "prophecyexchange.xlsx", "prophecyexchange"), "group_id")
    targets = defaultdict(list)
    for row in loose_rows(source / "rewardgroup.xlsx", "rewardgroup"):
        group_id = row["group_id"]
        if group_id not in groups:
            continue
        group = groups[group_id]
        [item] = json.loads(row["item"])
        template = item["item_type"]
        hero = heroes[template]
        if (item["item_num"] != 1 or row["weight"] < 0
                or (hero["elem"], hero["star"]) != (group["element"], group["star"])):
            raise ValueError(f"先知置换目标与组不符：{group_id}/{template}")
        targets[group_id].append({"templateId": template, "weight": row["weight"]})
    by_origin = defaultdict(list)
    for group_id, group in sorted(groups.items()):
        choices = targets[group_id]
        if group["weight"] <= 0 or len({row["templateId"] for row in choices if row["weight"] > 0}) < 2:
            raise ValueError(f"先知置换组权重非法或排除自身后无候选：{group_id}")
        by_origin[group["element"], group["star"]].append({
            "id": group_id, "weight": group["weight"], "targets": choices,
        })
    if set(by_origin) != {(element, star) for element in (1, 2, 3) for star in (4, 5)}:
        raise ValueError("先知置换组须覆盖火水木三系原生四星、五星")
    pools = []
    for (element, star), groups in sorted(by_origin.items()):
        sources = sorted(key for key, hero in heroes.items() if (hero["elem"], hero["star"]) == (element, star))
        pools.append({"element": element, "initialStar": star, "sources": sources, "groups": groups})
    return pools


def project(source):
    """开放条件与消耗、副产来自现行表，弃用的首抽奖组不参与投影。"""
    [gate] = [row for row in loose_rows(source / "opencondition.xlsx", "opencondition")
              if row["atom"] == "main_prophet_tree"]
    if (gate["open"], gate["condition_type"], gate["world_level"]) != (1, 1, 1):
        raise ValueError("先知之树开放条件已变化")
    system = indexed([row for row in loose_rows(source / "system.xlsx", "system")
                      if row["key"].startswith("prophecy_")], "key")
    items = indexed(loose_rows(source / "item.xlsx", "item"), "idx")
    heroes = indexed(loose_rows(source / "herotype.xlsx", "herotype"), "type")
    draw_cost = reward({"item_type": ORB, "item_num": system["prophecy_summon_cost"]["value"]})
    bonuses = [reward(item) for item in json.loads(system["prophecy_summon_gain_item_each_play"]["value"])]
    costs = {}
    for star, key in ((4, "prophecy_exchange_cost_4"), (5, "prophecy_exchange_cost")):
        [item] = json.loads(system[key]["value"])
        costs[star] = reward(item)
    for item in (draw_cost, *bonuses, *costs.values()):
        if items[item["itemId"]]["type"] != 6:
            raise ValueError(f"先知消耗或副产不是背包物品：{item}")
    return {"minimumLevel": gate["condition_value"], "drawCost": draw_cost, "bonuses": bonuses,
            "pools": draw_pools(source, items, heroes), "swapCosts": costs, "swapPools": swap_pools(source, heroes)}


def preview_data(rules):
    """保留真实分母与每条奖励的分子，整数数量不合并。省去服务端的随机分组、置换目标等字段。"""
    prices = ", ".join(f"{star}: {cost['quantity']}" for star, cost in rules["swapCosts"].items())
    lines = [
        "/** 由 tools/export_prophet_rules.py 生成。下列预览与服务端结算使用同一份权重。 */",
        "export interface ProphetPreviewEntry {",
        "    readonly itemId: number;",
        "    readonly quantity: number;",
        "    readonly weight: number;",
        "}",
        "",
        "export interface ProphetPreviewStage {",
        "    readonly totalWeight: number;",
        "    readonly entries: readonly ProphetPreviewEntry[];",
        "}",
        "",
        "interface PreviewPool {",
        "    readonly guarantee: number;",
        "    readonly ordinary: ProphetPreviewStage;",
        "    readonly guaranteed: ProphetPreviewStage;",
        "    readonly first: ProphetPreviewStage;",
        "}",
        "",
        f"export const PROPHET_DRAW_COST = {rules['drawCost']['quantity']};",
        f"export const PROPHET_SWAP_COST: Readonly<Record<number, number>> = {{ {prices} }};",
        "",
        "/** 顺序与服务端 poolMiss 一致，依次为火、水、木、光暗。 */",
        "export const PROPHET_PREVIEW: readonly PreviewPool[] = [",
    ]
    phases = {1: "ordinary", 2: "guaranteed", 3: "first"}
    for pool in rules["pools"]:
        lines.extend(["    {", f"        guarantee: {pool['guarantee']},"])
        for stage in pool["stages"]:
            lines.append(f"        {phases[stage['type']]}: {{ totalWeight: {stage['totalWeight']}, entries: [")
            for entry in stage["entries"]:
                reward = entry["reward"]
                if entry["weight"] > 0:
                    lines.append(f"            {{ itemId: {reward['itemId']}, quantity: {reward['quantity']}, "
                                 f"weight: {entry['weight']} }},")
            lines.append("        ] },")
        lines.append("    },")
    return "\n".join([*lines, "];", ""])


def main():
    """默认核对两端产物，显式 --write 只更新变化的文件。"""
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules = project(DEFAULT_SRC)
    server = json.dumps(rules, ensure_ascii=False, separators=(",", ":")) + "\n"
    for path, content in ((OUTPUT, server), (PREVIEW, preview_data(rules))):
        if path.exists() and path.read_text(encoding="utf-8") == content:
            continue
        if not args.write:
            raise SystemExit(f"{path.name} 已过期，请运行 tools/export_prophet_rules.py --write")
        path.write_text(content, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
