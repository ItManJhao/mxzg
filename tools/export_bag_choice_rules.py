"""从旧客户端实际加载的 selfselectgift.lua 导出背包自选箱规则。"""

import argparse
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE_PATH = "client/cocos_mxzg/client/idle/src/config/selfselectgift.lua"
SOURCE = Path("G:/work/FsGame/Demo/mj/program") / SOURCE_PATH
OUTPUT = ROOT / "backend/src/main/resources/gameplay/bag-choice-rules.json"
TABLE = re.compile(r'cfg\.selfselectgift\s*=\s*\{\s*\["selfselectgift"\]\s*=\s*\{(.*)\}\s*\}', re.DOTALL)
ROW = re.compile(r'\s*\[(\d+)\]\s*=\s*\{\s*idx\s*=\s*(\d+),\s*type\s*=\s*(\d+),'
                 r'\s*reward\s*=\s*\{(.*?)\},\s*\},', re.DOTALL)
REWARD = r'\{\s*item_num\s*=\s*([1-9]\d*)\s*,\s*item_type\s*=\s*([1-9]\d*)\s*\}'


def read_options(source):
    """只解析实际运行表的整数与列表字面量，保留配置编号与奖励顺序。"""
    table = TABLE.fullmatch(source.read_text(encoding="utf-8-sig").strip())
    if table is None:
        raise ValueError("旧自选箱配置缺少完整的 selfselectgift 表")
    body = table[1].strip()
    options = {}
    while body:
        row = ROW.match(body)
        if row is None:
            raise ValueError("无法读取旧自选箱配置行：" + body[:80])
        key, idx, group = map(int, row.groups()[:3])
        raw_rewards = row[4].strip()
        if key != idx or idx < 1 or group < 1 or idx in options:
            raise ValueError(f"自选箱配置编号非法或重复：{key}/{idx}/{group}")
        if re.fullmatch(REWARD + r'(?:\s*,\s*' + REWARD + r')*', raw_rewards) is None:
            raise ValueError(f"自选箱奖励非法：{idx}")
        rewards = [{"itemId": int(item), "quantity": int(quantity)}
                   for quantity, item in re.findall(REWARD, raw_rewards)]
        options[idx] = {"optionIndex": idx, "group": group, "rewards": rewards}
        body = body[row.end():].lstrip()
    if not options:
        raise ValueError("自选箱配置不能为空")
    return [options[idx] for idx in sorted(options)]


def main():
    """仅更新或核验服务端规则产物，客户端配置及资源包不参与本次导出。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    options = read_options(args.source)
    rows = ",\n".join("    " + json.dumps(row, separators=(",", ":")) for row in options)
    expected = f'{{\n  "source": "{SOURCE_PATH}",\n  "options": [\n{rows}\n  ]\n}}\n'
    if args.write:
        OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    elif OUTPUT.read_text(encoding="utf-8") != expected:
        raise SystemExit("自选箱规则产物已过期，请运行 tools/export_bag_choice_rules.py --write")
    print(f"已核对 {len(options)} 条旧版运行时自选箱配置")


if __name__ == "__main__":
    main()
