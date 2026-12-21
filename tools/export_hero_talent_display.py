"""从天赋计费表与同源技能文本键生成客户端三档展示数据。"""
import argparse
import json

from export_hero_talent_rules import ROOT, indexed, talent


OUT = ROOT / "client/assets/scripts/features/hero/data/HeroTalentTable.ts"


def render():
    """以天赋有效档为唯一范围，技能表的额外等级不形成可升级档。"""
    entries = [talent(row) for row in indexed("talent", 147)]
    valid = {(row["skillType"], row["level"]) for row in entries}
    config = ROOT / "client/assets/bundles/resources/config/heroskill.json"
    keys = {}
    for row in json.loads(config.read_text("utf-8"))["rows"]:
        key = (row["type"], row["level"])
        if key in valid:
            if key in keys:
                raise ValueError(f"天赋技能重复 {key}")
            keys[key] = dict(nameKey=row["lan_name"], descriptionKey=row["lan_describe"])
    lines = [
        "/** 由 tools/export_hero_talent_display.py 生成，按天赋 idx 排列。 */",
        'import type { HeroTalentData } from "./HeroTalentData";',
        "",
        "export const HeroTalentTable: readonly HeroTalentData[] = [",
    ]
    for row in entries:
        row.update(keys[row["skillType"], row["level"]])
        lines.append("    { " + ", ".join(f"{k}: {v}" for k, v in row.items()) + " },")
    return "\n".join(lines + ["];", ""])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    expected = render()
    if args.write:
        OUT.write_bytes(expected.encode())
    elif OUT.read_text("utf-8") != expected:
        raise SystemExit("天赋展示表已过期，请执行 tools/export_hero_talent_display.py --write")
    print("天赋展示配置检查通过 49 × 3 = 147")
