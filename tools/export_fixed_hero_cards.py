"""导出旧版 itemhero 固定星级表，并核对运行时 type 9 道具的 use_value。"""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
SOURCE = "config/gameconfig/itemhero.xlsx"
ITEMS = ROOT / "client/assets/bundles/resources/config/item.json"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/fixed-hero-cards.json"


def positive_int(value):
    return type(value) is int and 0 < value <= 2_147_483_647


def read_cards(source):
    """读取旧 HeroStarProcessor 以道具 use_value 索引的策划字段。"""
    book = load_workbook(source, read_only=True, data_only=True)
    try:
        rows = iter(book["itemtype"].values)
        next(rows)
        next(rows)
        if next(rows) != ("type", "hero_type", "star"):
            raise ValueError("固定星级英雄卡字段不匹配")
        cards = {}
        for key, template, star in rows:
            if (key, template, star) == (None, None, None):
                continue
            if not all(map(positive_int, (key, template, star))) or key in cards:
                raise ValueError(f"固定星级英雄卡数据无效或索引重复：{key}/{template}/{star}")
            cards[key] = {"key": key, "templateId": template, "star": star}
        return cards
    finally:
        book.close()


def main():
    """生成或核验服务端发布表，运行时共享道具表继续由原配置生成器维护。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / SOURCE)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--write", action="store_true")
    action.add_argument("--check", action="store_true")
    args = parser.parse_args()
    cards = read_cards(args.source)
    items = json.loads(ITEMS.read_text(encoding="utf-8"))["rows"]
    used_keys = {row["use_value"] for row in items if row["type"] == 9}
    if not cards or used_keys != set(cards):
        raise ValueError(f"type 9 道具与固定星级表索引不一致：{sorted(used_keys ^ set(cards))}")
    rows = ",\n".join("    " + json.dumps(cards[key], separators=(",", ":")) for key in sorted(cards))
    expected = f'{{\n  "source": "{SOURCE}",\n  "cards": [\n{rows}\n  ]\n}}\n'
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("固定星级英雄卡产物已过期，请运行 tools/export_fixed_hero_cards.py --write")
    print(f"已核对 {len(cards)} 个固定星级英雄卡配置")


if __name__ == "__main__":
    main()
