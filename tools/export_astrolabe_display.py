"""从星盘权威三表生成客户端展示数据，核对两处静态技能图标绑定。"""
import argparse
import json

from export_hero_astrolabe_rules import ROOT, SERVER, indexed, project

ASSETS = ROOT / "client/assets"
TARGET = ASSETS / "scripts/features/astrolabe/data/HeroAstrolabeTable.ts"
MODULE = ASSETS / "bundles/module"


def display_table():
    rules = project()
    if rules != json.loads(SERVER.read_text(encoding="utf8")):
        raise ValueError("星盘服务端规则已过期")
    for skill, row in zip(rules["skills"], indexed("astrolabeskill", "astrlabeskill", 15)):
        skill["icon"] = row["skill_type"]
    return rules


def render(table):
    lines = ["/** 星盘展示投影。由 tools/export_astrolabe_display.py --write 生成。 */",
             "export const ASTROLABE = {"]
    for name, data in table.items():
        if isinstance(data, list):
            lines.append(f"    {name}: [")
            lines.extend(f"        {json.dumps(row)}," for row in data)
            lines.append("    ],")
        else:
            lines.append(f"    {name}: {json.dumps(data)},")
    return "\n".join([*lines, "};", ""])


def check_icons(skills):
    expected = []
    for skill in skills:
        meta = ASSETS / f"bundles/resources/icons/skill/skill-icon_{skill['icon']}.png.meta"
        expected.append(json.loads(meta.read_text(encoding="utf8"))["subMetas"]["f9941"]["uuid"])
    for view in ("HeroAstrolabeView", "HeroAstrolabeSkillView"):
        path = MODULE / f"astrolabe/prefabs/{view}.prefab"
        components = json.loads(path.read_text(encoding="utf8"))
        [icons] = [c["skillIcons"] for c in components if "skillIcons" in c]
        if [icon["__uuid__"] for icon in icons] != expected:
            raise ValueError(f"{view} 技能图标顺序与 astrolabeskill 不符")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    table = display_table()
    content = render(table)
    if parser.parse_args().write:
        TARGET.write_bytes(content.encode())
    else:
        if TARGET.read_text(encoding="utf8") != content:
            raise SystemExit("星盘展示已过期，请运行 tools/export_astrolabe_display.py --write")
        check_icons(table["skills"])
    print("星盘展示核对通过，5 元素、15 技能、30 节点")


if __name__ == "__main__":
    main()
