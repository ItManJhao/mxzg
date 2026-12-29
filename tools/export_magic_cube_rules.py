"""从生效表提取魔方门槛、供奉数和每个槽位的实际报价，供两端同源读取。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, loose_rows

SERVER = ROOT / "backend/src/main/resources/gameplay/magic-cube-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/MagicCubeRules.generated.ts"


def check(ok, key):
    if not ok:
        raise ValueError(f"共鸣魔方生效表不符，请复核 {key}")


def project(source):
    """核对完整槽位序列和消耗清单。第一槽无消耗，付费槽只能使用同一种晶石。"""
    gate, = [r for r in loose_rows(source / "opencondition.xlsx", "opencondition")
             if r["atom"] == "main_magic_cube"]
    check((gate["idx"], gate["open"], gate["condition_type"], gate["condition_value"], gate["world_level"])
          == (164, 5, 1, 110, 1), "main_magic_cube")
    system = loose_rows(source / "system.xlsx", "system")
    cooldown, = [r["value"] for r in system if r["key"] == "tweak_cube_trench_cd"]
    guardians, = [r["value"] for r in system if r["key"] == "tweak_cube_rank_hero_num"]
    clear, = [json.loads(r["value"]) for r in system if r["key"] == "tweak_cube_clear_cd_cost"]
    check((cooldown, guardians) == (86400, 6), "供奉人数或冷却秒数")
    check(clear == [{"item_type": 900002, "item_num": 100}], "清冷却钻价")

    items = loose_rows(source / "item.xlsx", "item")
    diamond, = [r for r in items if r["idx"] == clear[0]["item_type"]]
    crystal, = [r for r in items if r["idx"] == 902047]
    check((diamond["type"], diamond["mode"]) == (2, 5), "钻石")
    check((crystal["type"], crystal["mode"]) == (6, 2)
          and json.loads(crystal["source"]) == [{"source": 87, "is_suggest": 1}], "共鸣晶石及来源")

    rows = sorted(loose_rows(source / "tweakcubetrenchopen.xlsx", "clanbossbuy"), key=lambda r: r["idx"])
    check([r["idx"] for r in rows] == list(range(1, 31)), "槽位编号")
    costs = []
    for index, row in enumerate(rows):
        values = json.loads(row["cost"])
        expected = [] if index == 0 else [{"item_type": crystal["idx"], "item_num": 50 * index}]
        check(values == expected, f"槽位 {index + 1}")
        costs.append(values[0]["item_num"] if values else 0)
    check(sum(costs) == 21750 and costs[-1] == 1450, "扩槽总价")
    return dict(minimumLevel=gate["condition_value"], minimumWorldLevel=gate["world_level"],
                guardianCount=guardians, maxSlots=len(rows), cooldownSeconds=cooldown,
                crystalItemId=crystal["idx"], unlockCosts=costs, diamondItemId=diamond["idx"],
                clearCost=clear[0]["item_num"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = json.dumps(project(DEFAULT_SRC), separators=(",", ":"))
    client = ("// 魔方展示常量，由 tools/export_magic_cube_rules.py 生成。第 n 槽报价取 unlockCosts[n-1]。\n"
              "export const MAGIC_CUBE_RULES = " + content + " as const;\n")
    for path, result in ((SERVER, content + "\n"), (CLIENT, client)):
        if args.write:
            path.write_bytes(result.encode("utf-8"))
        elif not path.is_file() or path.read_text(encoding="utf-8") != result:
            raise SystemExit(f"{path} 已漂移，请运行 tools/export_magic_cube_rules.py --write")
    print("Magic cube: 6 guardians, 30 slots, 21,750 crystals, 86,400s, 100 diamonds")


if __name__ == "__main__":
    main()
