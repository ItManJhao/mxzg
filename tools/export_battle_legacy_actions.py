"""从双仓同源的动作快照和现行配置导出战斗表现。只解析常量，不运行 Lua，不改资源。"""

import argparse
import gzip
import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "client/assets/bundles/resources"
SKILL_FRAMES = "effects/battle/skill"
# 旧客户端 idle/src/battle 与日服 lua-src/battle 的 actions.lua 字节一致，快照 gzip 采用 mtime=0。
LUA = ROOT / "config/legacy-client/actions.lua.gz"
LUA_SHA = "644e2429db1ab41d0d501dc81f2b45c4424fad426561ba5a1f97554c9b8e9be0"
OUTPUT = ROOT / "client/assets/scripts/game/config/BattleLegacyActions.generated.ts"

BASE_KEYS = set("action action_time anchor_x anchor_y attack_delay attack_time delay_time duration "
                "flipped format move_back move_time offset_x offset_y scale_x scale_y".split())
FIELDS = {"type", "delay", "dimly", "shake", "buff_icon", "ani_base", "file", "sound"}
KEEP_ID = {2010100, 2020100, 2030100, 2040100}
COLLISIONS = {1086101, 1086102, 1086103, 5105101, 5152301, 5152302, 5152303}
TAILS = {"skill-102050081/%d.png": [19], "skill-105050091-2/%d.png": list(range(4, 15))}

# 4A 只允许忽略下列缺件。双仓同名实物补齐后需显式更新清单。
NO_FRAMES = "skill-105050170/%d.png"
MISSING_LAYER = 51701001
NO_SOUND = {f"skill-{stem}" for stem in (
    "101050201-2", "102050073", "102050201-2", "103040120", "103040121", "103050191-2",
    "103050200-2", "103050210-2", "103050230", "103050231-3", "104050150-1", "104050151-1",
    "104050151-2", "105050090-1", "105050090-2", "105050091-2", "105050101-1", "105050111-1",
    "105050113-1", "105050113-2", "105050215",
)}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def atom(raw):
    if re.fullmatch(r"""(['"])[^'"\\]*\1""", raw):
        return raw[1:-1]
    require(re.fullmatch(r"-?\d+(\.\d+)?", raw), f"非法动作常量 {raw}")
    return float(raw) if "." in raw else int(raw)


def field(name, raw):
    """动作文件只有标量、路径数组与扁平参数表。拒绝表达式和重复参数。"""
    if name not in {"file", "sound", "ani_base", "ani_ba4e"}:
        require(re.fullmatch(r"\d+", raw), f"非法动作整数 {raw}")
        return int(raw)
    require(raw.startswith("{") and raw.endswith("}"), f"非法动作表 {raw}")
    body = raw[1:-1].strip().removesuffix(",")
    parts = [part.strip() for part in body.split(",")] if body else []
    if name in {"file", "sound"}:
        values = [atom(part) for part in parts]
        require(all(isinstance(v, str) and re.fullmatch(r"[\w-]+", v) for v in values), raw)
        return values
    base = {}
    for part in parts:
        key, value = map(str.strip, part.split("="))
        require(key in BASE_KEYS and key not in base, f"未知或重复动作参数 {part}")
        base[key] = atom(value)
        require(isinstance(base[key], str) == (key in {"action", "format"}), part)
    require(base.get("action", "attack") in {"attack", "skill", "skill2", "transform"}, raw)
    return base


def parse_lua(source):
    """按声明顺序读入子动作。携带原文件行号，None 只许为空，同键必须同值。"""
    actions, positions = {}, {}
    lines = [(n, line.strip()) for n, line in enumerate(source.decode("utf8").splitlines(), 1)
             if line.strip() and not line.lstrip().startswith("--")]
    require(lines[0][1] == "G_BATTLE_ACTIONS = {" and lines[-1][1] == "}", "动作表缺少根节点")
    parts = entry = None
    count = 0
    for line, text in lines[1:-1]:
        message = f"actions.lua:{line} {text}"
        if parts is None:
            match = re.fullmatch(r"(?:\[([1-9]\d*)\]|None)\s*=\s*\{", text)
            require(match, message)
            key = int(match[1] or 0)
            positions.setdefault(key, []).append(line)
            parts = []
        elif text in {"}", "},"}:
            if entry is not None:
                # 独眼梦魇原表第 20 行拼写错误。保留音轨，不能让预载图成为可见动画。
                if key == 1010100 and len(parts) == 1:
                    entry.pop("ani_ba4e")
                    entry["ani_base"] = {}
                require(entry.keys() == FIELDS and entry["type"] in {*range(1, 12), 13}
                        and entry["dimly"] in {0, 1} and entry["shake"] == entry["buff_icon"] == 0, message)
                parts.append(entry)
                count += 1
                entry = None
            else:
                require(bool(parts) == bool(key), message)
                if key:
                    require(actions.setdefault(key, parts) == parts, f"动作 {key} 异值覆盖 {message}")
                parts = None
        elif entry is None:
            require(text == "{", message)
            entry = {}
        else:
            name, _, value = text.removesuffix(",").partition("=")
            name = name.strip()
            require(name not in entry and (name in FIELDS or (name == "ani_ba4e" and line == 20)), message)
            entry[name] = field(name, value.strip())
    require(parts is None and (len(actions), count) == (995, 2093), "动作声明数异常")
    require(positions[0] == [163] and positions[1213103] == [3656, 3680, 3704, 3728], "旧表重复声明变化")
    return actions, positions


def presentation_ids(heroes, skills, arts, buffs):
    """遍历含替换、变身在内的所有英雄等级。221 的两个参数分支也是动作入口。"""
    owners = {row["type"] for row in heroes.values() if row["kind"] == 1}
    selected, visited, missing = set(), set(), set()
    todo = [key for skill in skills.values() if skill["type"] // 10 in owners
            for key in json.loads(skill["art_list"])]
    while todo:
        key = todo.pop()
        if key in visited:
            continue
        visited.add(key)
        if key not in arts:
            missing.add(key)
            continue
        for buff_id in json.loads(arts[key]["buff_list"]):
            buff = buffs[buff_id]
            if 0 < buff["type"] < 100:
                selected.add(buff_id)
            if buff["type"] == 221:
                todo.extend(map(int, buff["value"].split("|")[1:3]))
            todo.extend(json.loads(buff["art_list"]))
    require(missing == {4151701, 4151702, 4151703}, f"创世历史空引用以外的变更 {missing}")
    require((len(owners), len(selected)) == (109, 787) and selected.isdisjoint(COLLISIONS), "英雄或表现动作范围漂移")
    return sorted(selected)


def buff_action(row):
    return {k: json.loads(row[k]) if k in {"ani_base", "file", "sound"} else row[k] for k in FIELDS}


def project(key, index, part):
    """file 仅供旧版预载。实际贴图由 format 决定，箭头使用已加载图集。"""
    base = part["ani_base"]
    fmt = base.get("format", "")
    files = [fmt.split("/")[0]] if fmt.endswith("/%d.png") and part["type"] not in (2, 4, 8, 11, 13) else []
    return dict(idx=key if key in KEEP_ID else key * 10 + index, type=part["type"],
                delay=part["delay"], dimly=part["dimly"], shake=part["shake"],
                ani_base=compact(base), file=compact(files),
                sound=compact([stem for stem in part["sound"] if stem not in NO_SOUND]))


def digest_asset(path):
    """核对 Creator 可加载的真实资源，并对相对路径和内容做有序摘要。"""
    importer = "image" if path.suffix == ".png" else "audio-clip"
    raw = path.read_bytes()
    meta = json.loads(Path(str(path) + ".meta").read_bytes())
    require(raw and meta["importer"] == importer, f"资源或导入类型异常 {path}")
    if importer == "image":
        require(any(v["importer"] == "sprite-frame" for v in meta["subMetas"].values()),
                f"缺少 SpriteFrame {path}")
    return path.relative_to(RES).as_posix().encode("utf8") + b"\0" + hashlib.sha256(raw).digest()


def digest_group(paths):
    """按输入顺序归并哈希，并发只加快文件读取，不影响结果。"""
    digest = hashlib.sha256()
    with ThreadPoolExecutor(max_workers=8) as workers:
        for item in workers.map(digest_asset, paths):
            digest.update(item)
    return digest.hexdigest()


def frame_count(fmt, images):
    """从 0 到首个缺号，主序列和箭头独立计帧。两组旧尾帧不参与播放。"""
    match = re.fullmatch(r"(skill-[\d_-]+)/(arrow-)?%d\.png", fmt)
    require(match, f"未知帧格式 {fmt}")
    folder = RES / SKILL_FRAMES / match[1]
    if fmt == NO_FRAMES:
        require(not folder.exists(), f"请复核已批准缺图 {fmt}")
        return 0
    prefix = match[1] + "_" + (match[2] or "")
    files = {}
    for path in folder.iterdir():
        if path.name.startswith(prefix) and path.suffix == ".png":
            number = path.stem[len(prefix):]
            if number.isdecimal():
                require(str(int(number)) == number, f"非标准帧名 {path}")
                files[int(number)] = path
    count = 0
    while count in files:
        images.append(files[count])
        count += 1
    tail = sorted(i for i in files if i > count)
    require(count > 0 and tail == TAILS.get(fmt, []), f"意外断帧 {fmt} 首缺={count} 尾帧={tail}")
    return count


def check_assets(entries, hashes):
    frames, sounds = set(), set()
    for key, parts in entries.items():
        for index, part in enumerate(parts):
            base = part["ani_base"]
            require(set(base) <= BASE_KEYS, f"未知动作参数 {key}")
            if fmt := base.get("format"):
                require(fmt != NO_FRAMES or (key * 10 + index, part["type"], part["delay"]) == (MISSING_LAYER, 7, 30),
                        f"错误引用已批准缺图 {key}")
                frames.add(fmt)
            sounds.update(part["sound"])
    images = []
    counts = {fmt: frame_count(fmt, images) for fmt in sorted(frames)}
    require(counts.pop(NO_FRAMES) == 0 and len(counts) == 285 and sum(counts.values()) == 4765,
            "动作格式或连续帧数异常")
    # 旧图集另有同名大写扩展帧，保留原名，但不纳入小写连续帧的计数和摘要。
    folder = RES / SKILL_FRAMES
    uppercase = {path.relative_to(folder).as_posix() for path in folder.rglob("*") if path.suffix == ".PNG"}
    require(uppercase == {f"skill-103050210-2/skill-103050210-2_{i}.PNG" for i in range(5, 22)},
            "大写扩展帧变化")
    hashes[SKILL_FRAMES] = digest_group(images)
    audio = []
    missing = set()
    for sound in sorted(sounds):
        path = RES / "audio" / (sound + ".mp3")
        if not path.exists():
            missing.add(sound)
        else:
            audio.append(path)
    require(missing == NO_SOUND and len(sounds - missing) == 199, f"缺音清单漂移 {missing ^ NO_SOUND}")
    hashes["audio"] = digest_group(audio)
    return counts


def replay_settings(buffs, arts, skills) -> str:
    """提取反击、变身、回合伤害和死亡监听的原始关联，供原包顺序校验。"""
    levels = {(row["type"], row["level"]): row for row in skills.values()}

    def children(row):
        for art_id in json.loads(row["art_list"]):
            for key in json.loads(arts[art_id]["buff_list"]):
                yield buffs[key]

    links = {}
    for key, listener in sorted(buffs.items()):
        kind = listener["type"]
        if kind not in (171, 177):
            continue
        for effect in children(listener):
            if effect["type"] != (1303 if kind == 171 else 1451):
                continue
            skill, level, unused, reserved = map(int, effect["value"].split("|"))
            target = levels[(skill, level)]
            if key in links or unused or reserved or target["active_type"] != (2 if kind == 171 else 1):
                raise ValueError(f"受击动作引用异常 {key}")
            if kind == 177:
                require(listener["value"] == "5000|1|0|0" and listener["round"] == 999
                        and effect["round"] == 4, f"变身血线、限次或期限变化 {key}")
            form = effect["idx"] if kind == 177 else 0
            links[key] = [skill, level, form]
    counters = sorted(k for k, row in buffs.items() if row["type"] == 175
                      and any(effect["type"] == 1301 for effect in children(row)))
    revival = sorted(k for k, row in buffs.items() if row["type"] == 154)
    betrayal = sorted(k for k, row in buffs.items() if row["type"] == 1013)
    periodic = sorted(k for k, row in buffs.items() if row["type"] in (1201, 1203, 1205, 1206, 1207))
    # 回合动作的战报写子伤害编号；201 每回合执行，203 只在到期时执行。
    round_hits = {}
    for key, row in sorted(buffs.items()):
        if row["type"] in (201, 203):
            for effect in children(row):
                if effect["type"] in (100, 102):
                    require(key not in round_hits, f"回合伤害不再是单条子动作 {key}")
                    round_hits[key] = [effect["idx"], row["type"]]
    # 契约、驱灵、反伤、封魂、感电。天赋段只取现行 1–3 级，普通英雄保留全档。
    death_status = {k: row["type"] for k, row in sorted(buffs.items())
                    if row["type"] in (199, 308, 312, 328, 1204)
                    and (not 8000000 <= k < 9000000 or 1 <= k % 100 <= 3)}
    reflection = {k: row["type"] for k, row in sorted(buffs.items()) if row["type"] in (232, 236)}
    ordinary = sorted({row["type"] for row in skills.values() if row["active_type"] == 2 and row["level"] == 0})
    return ("\n/** 键为监听 Buff，值为指定技能、等级与变身实例配置。第三项为零代表反击。 */\n"
            "export const REPLAY_LINKS: Readonly<Record<number, readonly [number, number, number]>> = {\n"
            + "".join(f"    {key}: {values},\n" for key, values in links.items())
            + "};\n\n"
            + f"export const REPLAY_BETRAYAL: readonly number[] = {betrayal};\n"
            + f"export const REPLAY_COUNTERS: readonly number[] = {counters};\n"
            + f"export const REPLAY_REVIVAL: readonly number[] = {revival};\n"
            + f"export const REPLAY_PERIODIC: readonly number[] = {periodic};\n"
            + f"export const REPLAY_ROUND_HITS: Readonly<Record<number, readonly [number, number]>> = {round_hits};\n"
            + f"export const REPLAY_DEATH_STATUS: Readonly<Record<number, number>> = {death_status};\n"
            + f"export const REPLAY_REFLECTION: Readonly<Record<number, number>> = {reflection};\n"
            + f"export const REPLAY_NORMAL_ATTACKS: readonly number[] = {ordinary};\n")


def config(name, hashes, key="idx"):
    path = RES / "config" / (name + ".json")
    data = path.read_bytes().replace(b"\r\n", b"\n")
    hashes[path.name] = hashlib.sha256(data).hexdigest()
    rows = json.loads(data)["rows"]
    result = {row[key]: row for row in rows}
    require(len(result) == len(rows), f"{name} 重复主键")
    return result


def generate():
    """先核对已冻结的源和真实资源，所有校验通过后才返回完整 TS。"""
    source = gzip.decompress(LUA.read_bytes())
    actions, lines = parse_lua(source)
    hashes = {"actions.lua": hashlib.sha256(source).hexdigest()}
    require(hashes["actions.lua"] == LUA_SHA, "旧版与日服动作快照未经确认")
    heroes = config("herotype", hashes, "type")
    skills = config("heroskill", hashes)
    arts = config("buffart", hashes)
    buffs = config("buff", hashes)
    ids = presentation_ids(heroes, skills, arts, buffs)
    fallback = sorted(set(ids) - actions.keys())
    entries = {i: actions[i] if i in actions else [buff_action(buffs[i])] for i in ids}
    require(len(fallback) == 29 and sum(map(len, entries.values())) == 1720, "英雄动作分段数变化")
    require(not any(set(entries[k][0]["sound"]) & NO_SOUND for k in fallback), "Buff 回退动作存在缺音")
    counts = check_assets(entries, hashes)
    out = [
        "/** 由 tools/export_battle_legacy_actions.py 生成。旧版与日服 battle/actions.lua 同源，行号见各键。",
        *(f" * {name} SHA-256 {sha}" for name, sha in hashes.items()),
        " */",
        "export interface BattleLegacyAction {",
        "    readonly idx: number;",
        "    readonly type: number;",
        "    readonly delay: number;",
        "    readonly dimly: number;",
        "    readonly shake: number;",
        "    readonly ani_base: string;",
        "    readonly file: string;",
        "    readonly sound: string;",
        "}",
        "",
        f"export const BATTLE_BUFF_ACTION_IDS: readonly number[] = {compact(fallback)};",
        f"export const BATTLE_MISSING_LAYER = {MISSING_LAYER};",
        f"export const BATTLE_MISSING_FORMAT = {compact(NO_FRAMES)};",
        f"export const BATTLE_MISSING_SOUNDS: readonly string[] = {compact(sorted(NO_SOUND))};",
        "export const BATTLE_SKILL_FRAMES: Readonly<Record<string, number>> = {",
        *(f'    "{name}": {size},' for name, size in counts.items()),
        "};",
        "",
        "export const BATTLE_LEGACY_ACTIONS: Readonly<Record<number, readonly BattleLegacyAction[]>> = {",
    ]
    for key in ids:
        if key not in actions:
            continue
        out.append(f"    {key}: [ // actions.lua:{','.join(map(str, lines[key]))}")
        for index, part in enumerate(entries[key]):
            out.append(f"        {compact(project(key, index, part))},")
        out.append("    ],")
    out.extend(["};", replay_settings(buffs, arts, skills)])
    return "\n".join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只读核对动作、帧与资源 SHA-256")
    args = parser.parse_args()
    content = generate()
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_text("utf8") != content:
            raise SystemExit("战斗动作表漂移，请执行 python tools/export_battle_legacy_actions.py")
    else:
        with OUTPUT.open("w", encoding="utf8", newline="\n") as stream:
            stream.write(content)
    print("英雄动作 109 人、787 个动作（758 Lua + 29 Buff）、1720 段，"
          "285/286 格式、4765 张连续帧、199/220 原声，4A 缺图 1、缺音 21")


if __name__ == "__main__":
    main()
