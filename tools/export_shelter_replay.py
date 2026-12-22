"""复用月神庇护所生效表校验，导出客户端正式战报的同源守军索引。"""

import argparse

from export_shelter_rules import ROOT, guards


OUTPUT = ROOT / "client/assets/scripts/game/config/ShelterReplayRoster.generated.ts"


def render():
    """沿用守军 idx 升序，从 (层数 - 1) × 5 + 守军序号 - 1 直接定位。"""
    lines = [
        "/** 自动生成：tools/export_shelter_replay.py。庇护所战报守军，按 shelterlevel.idx 升序。 */",
        "export const SHELTER_REPLAY_GUARDS: readonly (readonly [",
        "    floor: number, bossIndex: number, templateId: number, level: number, star: number,",
        "])[] = [",
    ]
    for guard in guards():
        lines.append("    [{floor}, {bossIndex}, {templateId}, {level}, {star}],".format(**guard))
    return "\n".join(lines + ["];", ""])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    source = render()
    if args.write:
        OUTPUT.write_bytes(source.encode("utf-8"))
    elif not OUTPUT.exists() or OUTPUT.read_text("utf-8") != source:
        raise SystemExit("月神庇护所战报索引漂移，请运行 python tools/export_shelter_replay.py --write")
    print("月神庇护所战报守军索引 200 层 × 5 名核对通过")


if __name__ == "__main__":
    main()
