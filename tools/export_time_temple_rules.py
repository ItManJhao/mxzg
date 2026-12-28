"""从时光神殿与英雄原表导出双端规则，校验回退档位、材料及正式模板交集。"""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "backend/src/main/resources/gameplay/time-temple-rules.json"
CLIENT = ROOT / "client/assets/scripts/game/config/TimeTempleRules.generated.ts"


def rows(name):
    """只取生效工作表。字段名在第三行，避免受列排序或说明页影响。"""
    book = load_workbook(ROOT / f"config/gameconfig/{name}.xlsx", read_only=True, data_only=True)
    try:
        data = book[name].iter_rows(min_row=3, values_only=True)
        keys = next(data)
        return [dict(zip(keys, row)) for row in data if any(row)]
    finally:
        book.close()


def check(ok, key):
    if not ok:
        raise ValueError(f"时光神殿原表不符，请复核 {key}")


def single_cost(raw, item):
    costs = json.loads(raw)
    check(len(costs) == 1 and costs[0]["item_type"] == item, raw)
    return costs[0]["item_num"]


def project():
    gates = [(r["atom"], r["open"], r["condition_type"], r["condition_value"], r["world_level"])
             for r in rows("opencondition") if r["atom"] in ("main_hero_pernute", "main_hero_rollback")]
    check(gates == [("main_hero_pernute", 1, 1, 32, 1), ("main_hero_rollback", 5, 1, 32, 1)], gates)
    templates = []
    for row in rows("herotype"):
        if row["kind"] == 1 and json.loads(row["to_12_star"]):
            check(row["star"] == 5 and all(json.loads(row[f"to_{s}_star"]) for s in range(6, 13))
                  and row["elem"] in range(1, 6) and row["item_id"] == row["type"] + 10000000, row["type"])
            templates.append(dict(templateId=row["type"], element=row["elem"], fragmentId=row["item_id"]))
    awaken = json.loads(SERVER.with_name("hero-awaken-rules.json").read_text(encoding="utf-8"))
    check(len(templates) == 58 and sorted(t["templateId"] for t in templates) == awaken["templates"]
          and awaken["to_13_star"], "V131 正式模板")

    switches = []
    for row in rows("heroswitch"):
        e, s = row["elem"], row["star"]
        targets = json.loads(row["elem_target"])
        cost = single_cost(row["cost"], 901807)
        check(targets == ([1, 2, 3] if e <= 3 else [4, 5]) and cost == (s - 9) * 10
              and row["need_hero"] == 5 + 2 * (s - 10), row)
        switches.append(dict(element=e, star=s, watchCost=cost, count=row["need_hero"], targets=targets))
    check(sorted((x["element"], x["star"]) for x in switches)
          == [(e, s) for e in range(1, 6) for s in range(10, 14)], "置换 20 档")

    rollbacks = []
    for row in rows("heroback"):
        e, s, d = row["elem"], row["star"], row["evolve_level"]
        cost = single_cost(row["cost"], 901807)
        fragments = row["reback_hero_chip_num"]
        items = [(v["item_type"], v["item_num"]) for v in json.loads(row["reback_item"])]
        expected = [(901809, 2 ** (s - 10)), (20005000 + 100000 * e, {10: 300, 11: 400, 12: 1000}[s])]
        if s == 12:
            expected.append((901902, 20))
        if d:
            expected.extend([(901904, 10 * d), (901904 + e, 40 * d)])
        check(cost == (s - 9) * 10 and fragments == 100 * (s - 9) + 50 * d
              and sorted(items) == sorted(expected), row)
        rollbacks.append(dict(element=e, star=s, evolutionLevel=d, watchCost=cost, fragments=fragments,
                              rewards=[dict(itemId=k, quantity=v) for k, v in items]))
    check(sorted((x["element"], x["star"], x["evolutionLevel"]) for x in rollbacks)
          == [(e, s, d) for e in range(1, 6) for s in range(10, 13) for d in range(4)], "回退 60 档")

    # 只退 upstar_cost。十一升十二的额外道具已计入 heroback，不能再合并 need_item。
    stars = [(r["star"], r["level_limit"], single_cost(r["upstar_cost"], 900102))
             for r in rows("herostar") if 9 <= r["star"] <= 11]
    check(stars == [(9, 200, 10000), (10, 250, 15000), (11, 280, 20000)], stars)
    return dict(minimumLevel=gates[0][3], worldLevel=gates[0][4], templates=templates, switches=switches,
                rollbacks=rollbacks, starCosts=[dict(star=s, stones=n) for s, _, n in stars])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rules = project()
    backend = json.dumps(rules, ensure_ascii=False, separators=(",", ":")) + "\n"
    rules.pop("starCosts")
    client = ("// 时光神殿展示规则，由 tools/export_time_temple_rules.py 生成，退料以服务端预览为准。\n"
              "export const TIME_TEMPLE_RULES = " + json.dumps(rules, separators=(",", ":")) + " as const;\n")
    for path, content in [(SERVER, backend), (CLIENT, client)]:
        if args.write:
            path.write_bytes(content.encode("utf-8"))
        elif not path.is_file() or path.read_text(encoding="utf-8") != content:
            raise SystemExit(f"{path} 已漂移，请运行 {Path(__file__).name} --write")
    print("Time Temple: 58 templates, 20 switches, 60 rollbacks, 3 star refunds")


if __name__ == "__main__":
    main()
