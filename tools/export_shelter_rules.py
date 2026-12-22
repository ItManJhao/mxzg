"""从十张生效庇护所工作簿及系统、开放条件导出服务端规则。样例表不参与抽取。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, read_book, write_json


GAMEPLAY = ROOT / "backend/src/main/resources/gameplay"
OUTPUT = GAMEPLAY / "shelter-rules.json"
CLIENT = ROOT / "client/assets/bundles/resources/config"
EVENTS = (
    (2300, 4, 6), (1900, 5, 5), (1000, 10, 3), (500, 20, 2),
    (250, 40, 1), (0, 0, 1), (1000, 10, 2), (550, 18, 2),
    (700, 14, 2), (250, 40, 1), (250, 40, 1), (450, 22, 2),
    (250, 40, 1), (225, 44, 1), (250, 40, 1), (125, 80, 2),
)


def rows(name):
    [sheet] = [s for s in read_book(DEFAULT_SRC / f"{name}.xlsx") if s["sheet"] == name]
    return sheet["rows"]


def check(row, **expected):
    for field, value in expected.items():
        if type(row.get(field)) is not type(value) or row[field] != value:
            raise ValueError(f"{row.get('idx', '')} {field} 应为 {value}，实际为 {row.get(field)}")


def indexed(name, count, first=100100, step=100):
    data = sorted(rows(name), key=lambda r: r["idx"])
    if len(data) != count:
        raise ValueError(f"{name} 应有 {count} 行")
    for n, row in enumerate(data):
        check(row, idx=first + n * step)
    return data


def unique(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError(f"配置字段重复 {pairs}")
    return data


def positive(value):
    if type(value) is not int or value <= 0:
        raise ValueError(f"配置要求正整数，实际为 {value}")
    return value


def item(raw):
    if set(raw) != {"item_type", "item_num"}:
        raise ValueError(f"奖励格式错误 {raw}")
    return {"itemId": positive(raw["item_type"]), "quantity": positive(raw["item_num"])}


def rewards(raw, *expected):
    entries = json.loads(raw, object_pairs_hook=unique)
    result = [item(entry) for entry in entries]
    if expected and result != [{"itemId": k, "quantity": v} for k, v in expected]:
        raise ValueError(f"奖励应为 {expected}，实际为 {raw}")
    return result


def guards():
    """守军可超过玩家升级上限，按 NPC 等阶检查模板、星级和成长行。"""
    templates = {r["type"] for r in json.loads((CLIENT / "herotype.json").read_text("utf-8"))["rows"]}
    growth = json.loads((GAMEPLAY / "hero-growth.json").read_text("utf-8"))
    bases = {(r["type"], r["star"]) for r in growth["herobase"]}
    rates = {(r["hero_id"], r["grade"]) for r in growth["heroupgraderate"]}
    stages = [(r["begin_level"], r["grade"]) for r in growth["heroupgrade"]]
    result = []
    for row in indexed("shelterlevel", 1000, 1, 1):
        idx = row["idx"]
        floor, offset = divmod(idx - 1, 5)
        floor += 1
        check(row, shelter_stage=floor, icon_level=offset + 1, pos=6, combat_effectiveness=30000 + 500 * (idx - 1),
              equipment="[]", runes="[]")
        scale = 15000 + 1000 * max(0, floor - 100)
        attrs = json.loads(row["attr"], object_pairs_hook=unique)
        expected = [{"type": key, "value": scale, "kind": 2} for key in (220, 223)]
        if json.dumps(attrs, sort_keys=True) != json.dumps(expected, sort_keys=True):
            raise ValueError(f"守军 {idx} 攻击、生命倍率错误")
        template = positive(row["hero_type"])
        level, star = positive(row["hero_level"]), positive(row["hero_star"])
        _, stage = max(entry for entry in stages if entry[0] <= level)
        if template not in templates or (template, star) not in bases or (template, stage) not in rates:
            raise ValueError(f"守军 {idx} 模板、星级或成长缺失")
        result.append({"idx": idx, "floor": floor, "bossIndex": offset + 1, "templateId": template,
                       "level": level, "star": star, "power": row["combat_effectiveness"], "multiplier": scale})
    return result


def events():
    result = []
    for row, (weight, misses, limit) in zip(indexed("shelterevent", 16, 100, 1), EVENTS, strict=True):
        check(row, chance=weight, guarantee_times=misses, max_each_level=limit)
        result.append({"eventId": row["idx"], "weight": weight, "guarantee": misses, "limit": limit})
    return result


def drops():
    """按事件分池，钥匙箱从其独立工作簿取值，不能进入普通事件权重池。"""
    result = []
    for row in indexed("sheltereventfreebox", 25):
        n = row["idx"] // 100 - 1001
        if n < 5:
            event = 103
            key, quantity, weight = 901401, (50, 80, 100, 120, 150)[n], (1500, 2000, 3000, 2000, 1500)[n]
        else:
            group, offset = divmod(n - 5, 4)
            event = 110 + group
            key, quantity, weight = ((900701, 1, 5000), (900701, 2, 2500),
                                     (900001, 88888, 1500), (900001, 100000, 1000))[offset]
        check(row, event_id=event, chance=weight)
        [reward] = rewards(row["reward"], (key, quantity))
        result.append({"eventId": event, "reward": reward, "weight": weight})
    for n, row in enumerate(indexed("sheltereventkeybox", 4)):
        check(row, chance=1000)
        [reward] = rewards(row["reward"], (20005000 + n * 100000, 2))
        result.append({"eventId": 105, "reward": reward, "weight": row["chance"]})
    for n, row in enumerate(indexed("sheltereventitem", 2)):
        check(row, event_id=(107, 115)[n], chance=1000)
        [reward] = rewards(row["reward"], (901602 + n, 1))
        result.append({"eventId": row["event_id"], "reward": reward, "weight": row["chance"]})
    return result


def buffs():
    result = []
    for row, attr in zip(indexed("sheltereventbuff", 6, 1, 1), (102, 201, 207, 270, 291, 202), strict=True):
        check(row, chance=1000)
        [effect] = json.loads(row["effect"], object_pairs_hook=unique)
        check(effect, attr=attr, value=50)
        result.append({"attr": attr, "value": effect["value"], "weight": row["chance"]})
    return result


def kill_rewards():
    result = []
    for n, row in enumerate(indexed("shelterkillreward", 5)):
        check(row, win_times=(5, 10, 15, 20, 30)[n])
        items = rewards(row["reward"], (901501, (n + 1) * 10), (900001, (5, 8, 12, 16, 20)[n] * 10000))
        result.append({"idx": row["idx"], "winTimes": row["win_times"], "rewards": items})
    return result


def offers():
    result = []
    for row in indexed("sheltershopprize", 22, 1, 1):
        [reward] = rewards(row["item"])
        [price] = rewards(row["cost"])
        if price["itemId"] != 900002 or positive(row["discount"]) > 100:
            raise ValueError(f"商人商品 {row['idx']} 的货币或折扣错误")
        result.append({"configId": row["idx"], "reward": reward, "cost": price["quantity"],
                       "weight": positive(row["chance"]), "discount": row["discount"]})
    if sum(row["weight"] for row in result) != 834:
        raise ValueError("商人商品总权重错误")
    return result


def project():
    [gate] = [r for r in rows("opencondition") if r["atom"] == "main_dungeon"]
    check(gate, open=1, condition_type=1, condition_value=50, world_level=1)
    system = rows("system")
    settings = {}
    for field, key, value in (("roundDays", "last_day", 2), ("resetFloors", "level_reset_num", 5),
                              ("medicineLimit", "item_use_limit", 5), ("healing", "healing", 5000)):
        [row] = [r for r in system if r["key"] == "shelter_" + key]
        check(row, value=value)
        settings[field] = row["value"]
    [gold] = indexed("sheltereventgold", 1)
    [base] = rewards(gold["base"], (900001, 30000))
    [step] = rewards(gold["add"], (900001, 500))
    [stone] = indexed("sheltereventstone", 1)
    [stone_reward] = rewards(stone["reward"], (901501, 2))
    return {"requiredLevel": gate["condition_value"], **settings, "goldBase": base["quantity"],
            "goldStep": step["quantity"], "stone": stone_reward, "guards": guards(), "events": events(),
            "drops": drops(), "buffs": buffs(), "killRewards": kill_rewards(), "offers": offers()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--write", action="store_true")
    modes.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = project()
    if args.write:
        write_json(OUTPUT, data, indent=2)
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != json_content(data, indent=2):
        raise SystemExit(f"{OUTPUT} 已过期，请运行 tools/export_shelter_rules.py --write")
    print("庇护所 200 层 1000 守军、16 事件、31 掉落、6 增益、5 档击杀奖、22 件商品核对通过")


if __name__ == "__main__":
    main()
