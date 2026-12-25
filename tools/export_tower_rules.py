"""从旧策划表提取幻境之塔开放楼层、精力、扫荡和里程碑，默认核对产物。"""

import argparse
import json
from pathlib import Path

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows


FLOOR_LIMIT = 1300
MILESTONE_COUNT = 118
RULES_OUTPUT = ROOT / "backend/src/main/resources/gameplay/tower-rules.json"
REPLAY_OUTPUT = ROOT / "client/assets/scripts/game/config/TowerReplayRoster.generated.ts"


def project(source):
    """提取原守军、奖励、领奖公告标记及旧战斗入口，规则变化时要求复核。"""

    def rows(file, sheet=None):
        """读取旧服实际使用的列，包括源表中的未标记字段。"""
        return loose_rows(source / f"{file}.xlsx", sheet or file)

    def rewards(raw):
        """把旧奖励协议字段转换为通用奖励服务的配置物品和数量。"""
        items = [{"itemId": item["item_type"], "quantity": item["item_num"]} for item in json.loads(raw)]
        if not items or any(item["quantity"] <= 0 for item in items):
            raise ValueError(f"幻境之塔奖励缺失或数量无效：{raw}")
        return items

    [gate] = [row for row in rows("opencondition") if row["atom"] == "main_fantasy_tower"]
    if (gate["condition_type"], gate["world_level"]) != (1, 1):
        raise ValueError("幻境之塔的等级或世界等级门槛已变化")
    [battle] = [row for row in rows("battletype", "Sheet1") if row["type"] == 3]
    if (battle["round_max"], battle["line_up_type"], battle["default_line_up_type"],
        battle["save_line_up_type"], json.loads(battle["filter_list"])) != (15, 1, 0, 1, []):
        raise ValueError("幻境之塔战斗回合或出阵规则已变化")
    if any(row["battleType"] == 3 for row in rows("battleroundaddition", "battleRoundAddition")):
        raise ValueError("幻境之塔配置了尚未接入的回合属性")
    [opponent_name] = [row["value"] for row in rows("language") if str(row["key"]) == "991000001"]

    enemies = {floor: [] for floor in range(1, FLOOR_LIMIT + 1)}
    config_ids = set()
    for row in rows("tower"):
        if row["mission_id"] not in enemies or row["idx"] in config_ids:
            raise ValueError(f"幻境之塔楼层越界或守军编号重复：{row['idx']}")
        config_ids.add(row["idx"])
        if not 1 <= row["hero_star"] <= 11 or json.loads(row["equipment"]) or json.loads(row["runes"]):
            raise ValueError(f"幻境之塔守军星级、装备或符文超出支持范围：{row['idx']}")
        enemies[row["mission_id"]].append({
            "configId": row["idx"], "position": row["pos"], "template": row["hero_type"],
            "level": row["hero_level"], "star": row["hero_star"], "modifiers": row["attr"],
            "equipment": row["equipment"], "runes": row["runes"],
        })
    for floor, roster in enemies.items():
        positions = {row["position"] for row in roster}
        if len(roster) != 6 or len(positions) != 6 or not positions.issubset(range(1, 9)):
            raise ValueError(f"幻境之塔第 {floor} 层守军数量或站位错误")
    if len({unit["template"] for roster in enemies.values() for unit in roster}) != 60:
        raise ValueError("幻境之塔守军模板范围已变更，请复核技能和动作覆盖")
    floors = [{"floor": row["mission_id"], "recommendedPower": row["battle_advice"],
               "firstRewards": rewards(row["first_reward_tower"]), "sweepRewards": rewards(row["reward"]),
               "enemies": enemies[row["mission_id"]]}
              for row in rows("towerreward")]
    if [row["floor"] for row in floors] != list(enemies):
        raise ValueError("开放楼层必须连续且拥有独立初次通关及扫荡奖励")

    sweeps = sorted(rows("towersweep"), key=lambda row: row["times"])
    if [row["times"] for row in sweeps] != list(range(1, len(sweeps) + 1)):
        raise ValueError("幻境之塔缺少某次扫荡价格")
    # 保留原表顺序，300、330 等楼层没有里程碑，不按等差数列补档。
    milestones = [{"id": row["idx"], "floor": row["chapter"], "rewards": rewards(row["reward"]),
                   "announce": row["is_notice"] == 1} for row in rows("firstrewardtower")]
    levels = [item["floor"] for item in milestones]
    if (len(milestones) != MILESTONE_COUNT or len({item["id"] for item in milestones}) != len(milestones)
            or (milestones[0]["id"], levels[0]) != (1, 10) or levels[-1] != FLOOR_LIMIT
            or any(left >= right for left, right in zip(levels, levels[1:]))):
        raise ValueError("幻境之塔里程碑数量、编号、首末层或递增顺序错误")
    system = {row["key"]: row["value"] for row in rows("system")}
    return {"minimumLevel": gate["condition_value"], "maxEnergy": system["tower_tickets_limit"],
            "rechargeSeconds": system["tower_tickets_regenerate_time"], "opponentName": opponent_name,
            "sweepCosts": [row["cost_gem"] for row in sweeps], "floors": floors,
            "milestones": milestones}


def replay_catalog(config):
    """同层守军共用等级，重复出场的守军与奖励组仅写一次。楼层号等于行下标加一。"""
    guards, grants, rows = {}, {}, []

    def grant_index(items):
        key = tuple((item["itemId"], item["quantity"]) for item in items)
        return grants.setdefault(key, len(grants))

    for stage in config["floors"]:
        [level] = {unit["level"] for unit in stage["enemies"]}
        row = [stage["recommendedPower"], grant_index(stage["firstRewards"]),
               grant_index(stage["sweepRewards"]), level]
        for unit in stage["enemies"]:
            key = (unit["position"], unit["template"], unit["star"])
            row.append(guards.setdefault(key, len(guards)))
        rows.append(row)

    def table(name, kind, data):
        entries = [json.dumps(entry, separators=(",", ":")) for entry in data]
        return [f"const {name}: readonly {kind}[] = [", *(f"    {entry}," for entry in entries), "];", ""]

    return "\n".join([
        "/** 自动生成：tools/export_tower_rules.py。幻境之塔守军校验与楼层预览共用原表行序。 */",
        "type Guard = readonly [number, number, number, number];",
        "type Rewards = readonly (readonly [number, number])[];",
        "",
        *table("guards", "(readonly [number, number, number])", guards),
        *table("grants", "Rewards", grants),
        *table("floors", "(readonly number[])", rows),
        "const rosters: Record<number, readonly Guard[]> = {};",
        "export const TOWER_FLOOR_PREVIEWS: readonly (readonly [number, Rewards, Rewards])[] =",
        "    floors.map(([power, first, sweep, level, ...slots], index) => {",
        "        rosters[index + 1] = slots.map((slot): Guard => {",
        "            const [position, template, star] = guards[slot];",
        "            return [position, template, level, star];",
        "        });",
        "        return [power, grants[first], grants[sweep]] as const;",
        "    });",
        "export const TOWER_REPLAY_ROSTERS: Readonly<typeof rosters> = rosters;",
        "",
    ])


def main():
    """显式写入两端产物，通常只检查其内容是否与策划投影一致。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--src", type=Path, default=DEFAULT_SRC)
    args = parser.parse_args()
    config = project(args.src)
    outputs = [(RULES_OUTPUT, json.dumps(config, ensure_ascii=False, indent=2) + "\n"),
               (REPLAY_OUTPUT, replay_catalog(config))]
    for path, contents in outputs:
        if args.write:
            path.write_text(contents, encoding="utf-8", newline="\n")
        elif not path.exists() or path.read_text(encoding="utf-8") != contents:
            raise SystemExit(f"幻境之塔投影已过期：{path.name}，请运行 tools/export_tower_rules.py --write")


if __name__ == "__main__":
    main()
