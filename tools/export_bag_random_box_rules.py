"""从原版 itemboxchance.xlsx 导出服务端随机箱组，默认核验发布产物。"""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
SOURCE = "config/gameconfig/itemboxchance.xlsx"
OUTPUT = ROOT / "backend/src/main/resources/gameplay/bag-random-box-rules.json"


def positive_int(value):
    return type(value) is int and 0 < value <= 2_147_483_647


def read_groups(source):
    """校验旧策划表的模式、正数和唯一组号，保留组内策划顺序。"""
    workbook = load_workbook(source, read_only=True, data_only=True)
    try:
        rows = iter(workbook["itemboxchance"].values)
        next(rows)
        next(rows)
        if next(rows) != ("type", "kind", "item"):
            raise ValueError("随机箱策划表字段不匹配")
        groups = {}
        for group, kind, raw in rows:
            if (group, kind, raw) == (None, None, None):
                continue
            if not positive_int(group) or group in groups or not positive_int(kind) or kind > 2:
                raise ValueError(f"随机箱组号或开箱模式无效：{group}/{kind}")
            items = json.loads(raw)
            if not isinstance(items, list) or not items:
                raise ValueError(f"随机箱奖励必须是非空列表：{group}")
            rewards = []
            for item in items:
                if (not isinstance(item, dict) or set(item) != {"item_type", "item_num", "chance"}
                        or not all(positive_int(value) for value in item.values())):
                    raise ValueError(f"随机箱奖励字段或权重无效：{group}")
                rewards.append({"itemId": item["item_type"], "quantity": item["item_num"], "weight": item["chance"]})
            groups[group] = {"group": group, "kind": kind, "rewards": rewards}
        if not groups:
            raise ValueError("随机箱策划表必须至少有一个箱组")
        return [groups[group] for group in sorted(groups)]
    finally:
        workbook.close()


def main():
    """只更新服务端规则产物，客户端配置继续独立发布。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / SOURCE)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    groups = read_groups(args.source)
    rows = ",\n".join("    " + json.dumps(row, separators=(",", ":")) for row in groups)
    expected = f'{{\n  "source": "{SOURCE}",\n  "groups": [\n{rows}\n  ]\n}}\n'
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif not OUTPUT.is_file() or OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("随机箱规则产物已过期，请运行 tools/export_bag_random_box_rules.py --write")
    print(f"已核对 {len(groups)} 个原版随机箱组")


if __name__ == "__main__":
    main()
