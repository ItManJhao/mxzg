"""从策划表生成酒馆普通派遣的任务、星级概率、刷新价格与开放条件。"""

import argparse
import json
from pathlib import Path
from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows


OUTPUT = ROOT / "backend/src/main/resources/gameplay/tavern-dispatch-rules.json"
# 旧表紫色和金色精灵需独立出实例，现有发放服务只支持蓝色精灵。
DEFERRED_SPIRIT_REWARDS = {2000003, 2000004}


def read_items(raw):
    """把策划物品列表投影为发奖服务使用的字段。"""
    return [
        {"itemId": item["item_type"], "quantity": item["item_num"]}
        for item in json.loads(raw)
    ]


def project(source):
    """校验基础门槛，保留任务必出、每天限刷和各星级权重。"""
    def rows(name):
        return loose_rows(source / f"{name}.xlsx", name)

    [gate] = [row for row in rows("opencondition") if row["atom"] == "main_pub_task"]
    if (gate["open"], gate["condition_type"], gate["world_level"]) != (1, 1, 1):
        raise ValueError("酒馆已出现尚未接入的开放条件")
    constants = {row["key"]: row["value"] for row in rows("system")}
    [ticket] = read_items(constants["tavern_refresh_item"])
    if ticket["quantity"] != 1:
        raise ValueError("酒馆刷新券数量不再是每次一张")
    tasks = []
    deferred_tasks = []
    for row in rows("tavern"):
        rewards = read_items(row["item"])
        if any(reward["itemId"] in DEFERRED_SPIRIT_REWARDS for reward in rewards):
            deferred_tasks.append(row["idx"])
            continue
        [point] = read_items(row["need_points"])
        if point["itemId"] != 900401 or point["quantity"] <= 0:
            raise ValueError(f"酒馆任务 {row['idx']} 的点数消耗配置无效")
        requirements = []
        for condition in json.loads(row["hero_condition"]):
            if len(condition) != 1 or not set(condition) <= {"star", "element", "occupation"}:
                raise ValueError(f"酒馆任务 {row['idx']} 有未识别的英雄条件")
            requirements.append({
                "minStar": condition.get("star", 0),
                "element": condition.get("element", 0),
                "profession": condition.get("occupation", 0),
            })
        tasks.append({
            "id": row["idx"], "stars": row["star"], "durationSeconds": row["time"],
            "pointCost": point["quantity"], "heroLimit": row["hero_num"],
            "requirements": requirements, "rewards": rewards,
            "weight": row["chance"], "minRefresh": row["show_min"],
            "maxRefresh": row["show_max"], "maxDaily": row["max_day"],
        })
    return {
        "minimumLevel": gate["condition_value"], "taskCount": constants["tavern_num"],
        "freeRefreshes": constants["tavern_freshen_times"], "refreshItemId": ticket["itemId"],
        "refreshGemCost": constants["tavern_refresh_gem"],
        "initialTasks": json.loads(constants["first_tavern_task"]),
        "chances": [{"stars": row["star"], "weight": row["chance"],
                     "perRefreshLimit": row["flash_max"], "every": row["flash_show"]}
                    for row in rows("tavernchance")],
        "tasks": tasks, "deferredTaskIds": deferred_tasks,
    }


def main():
    """维护者显式写入产物，日常检查重新计算并比较全文。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--src", type=Path, default=DEFAULT_SRC)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    contents = json.dumps(project(args.src), ensure_ascii=False, separators=(",", ":")) + "\n"
    if args.write:
        OUTPUT.write_text(contents, encoding="utf-8", newline="\n")
    elif not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != contents:
        raise SystemExit("酒馆规则产物过期，请执行 tools/export_tavern_rules.py --write")


if __name__ == "__main__":
    main()
