"""只读资源盘点。--check 独立检查身份、静态依赖、分包和图集，不能据此判定资源可删。"""
import argparse
import base64
import hashlib
import json
import os
import posixpath
import re
import uuid
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UUID = re.compile(r"^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:@[\w-]+)?$", re.I)
JSON_TYPES = {".json", ".prefab", ".scene", ".mtl", ".spriteatlas"}

def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values(): yield from strings(item)
    elif isinstance(value, list):
        for item in value: yield from strings(item)

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def audit(assets, duplicates=False):
    """旧盘点接口保留原始口径和输出字段，硬门禁由 check 独立执行。"""
    assets = Path(assets)
    files = sorted(p for p in assets.rglob("*") if p.is_file() and p.suffix != ".meta")
    sizes = {p.relative_to(assets).as_posix(): p.stat().st_size for p in files}
    uuids, metadata, bundles, errors = {}, {}, {}, []
    for path in sorted(assets.rglob("*.meta")):
        try:
            data = read_json(path)
            name = path.relative_to(assets).as_posix()[:-5]
            metadata[name] = data
            for token in strings(data):
                if UUID.fullmatch(token) and token == data.get("uuid"):
                    uuids[token.split("@")[0]] = name
            if data.get("userData", {}).get("isBundle"):
                bundles[name] = data["userData"].get("bundleName", Path(name).name)
        except (ValueError, OSError) as error:
            errors.append({"file": str(path.relative_to(assets)), "error": str(error)})
    graph = {name: set() for name in sizes}
    unresolved = defaultdict(set)
    for name in sizes:
        path = assets / name
        payloads = [metadata.get(name, {})]
        if path.suffix in JSON_TYPES:
            try: payloads.append(read_json(path))
            except (ValueError, OSError) as error:
                errors.append({"file": name, "error": str(error)})
        for payload in payloads:
            for token in strings(payload):
                if not UUID.fullmatch(token): continue
                target = uuids.get(token.split("@")[0])
                if target in sizes and target != name: graph[name].add(target)
                elif target is None: unresolved[token].add(name)
        if path.suffix == ".atlas":
            for line in path.read_text(encoding="utf-8-sig").splitlines():
                if line and not line[0].isspace() and line.lower().endswith((".png", ".jpg", ".webp")):
                    target = (path.parent / line).relative_to(assets).as_posix()
                    if target in sizes: graph[name].add(target)
                    else: errors.append({"file": name, "error": "missing atlas page " + line})

    def owner(name):
        matches = [folder for folder in bundles if name.startswith(folder + "/")]
        return bundles[max(matches, key=len)] if matches else "main-or-unassigned"

    def closure(entry):
        seen, pending = set(), [entry]
        while pending:
            item = pending.pop()
            if item in seen or item not in graph: continue
            seen.add(item); pending.extend(graph[item] - seen)
        return {"entry": entry, "files": len(seen), "source_bytes": sum(sizes[n] for n in seen),
                "assets": sorted(seen)}

    totals = defaultdict(lambda: {"files": 0, "source_bytes": 0})
    for name, count in sizes.items():
        row = totals[owner(name)]; row["files"] += 1; row["source_bytes"] += count
    dynamic = []
    for path in sorted((assets / "scripts").rglob("*.ts")):
        for number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
            if re.search(r"\b(?:resources\.(?:load|preload)|loadPrefab|loadBundle)\s*(?:<[^>]+>)?\s*\(", line):
                dynamic.append({"file": path.relative_to(assets).as_posix(), "line": number, "source": line.strip()[:200]})
    duplicate_groups = []
    if duplicates:
        same_size = defaultdict(list)
        for name, count in sizes.items(): same_size[count].append(name)
        hashes = defaultdict(list)
        for group in same_size.values():
            if len(group) < 2: continue
            for name in group:
                hashes[hashlib.sha256((assets / name).read_bytes()).hexdigest()].append(name)
        for group in hashes.values():
            if len(group) > 1:
                duplicate_groups.append({"assets": group, "bytes_each": sizes[group[0]],
                                         "extra_source_bytes": sizes[group[0]] * (len(group)-1)})
        duplicate_groups.sort(key=lambda row: -row["extra_source_bytes"])
    scenes = [closure(name) for name in sizes if name.endswith(".scene")]
    return {
        "scope": "Source files excluding .meta; UUID metadata/serialized references and atlas pages. Not build/network/GPU size.",
        "limitations": ["Dynamic paths and script import dependencies are not included in closures.",
                       "Unresolved UUIDs may belong to engine built-ins. No automatic deletion decisions.",
                       "Bundles listed are authoring ownership, not final build dependency placement."],
        "files": len(sizes), "source_bytes": sum(sizes.values()), "bundles": dict(totals),
        "scenes": scenes, "references": {name: sorted(edges) for name, edges in graph.items() if edges},
        "largest": [{"asset": name, "bytes": count} for name, count in sorted(sizes.items(), key=lambda row: -row[1])[:20]],
        "unresolved_uuids": [{"uuid": key, "referenced_by": sorted(value)} for key, value in sorted(unresolved.items())],
        "dynamic_load_sites": dynamic, "duplicate_scan": duplicates, "duplicates": duplicate_groups, "errors": errors,
    }


BASELINE = ROOT / "tools/resource-governance-baseline.json"
SERIALIZED = JSON_TYPES | {".anim", ".pac", ".labelatlas", ".meta"}
IMAGES = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tif", ".tiff", ".tga",
          ".psd", ".svg", ".avif", ".ktx", ".pvr")
UV_GIFTS = {
    "321fbcb1-aa55-485b-9130-c85b23017855", "e4df7cdf-3318-415f-939d-466453b0ed38",
    "e77d27b8-867d-4689-9114-a9ecf3c352a9", "a30e1a2d-c0c3-489a-b23d-b2541dae6609",
}
# Creator 3.8.8 engine/editor/assets 内置 UI、材质、特效、字体、默认粒子、视频及天空盒。
# 只接受 .meta 实际声明的主、子 UUID，不对同前缀的任意子项放行。
BUILTIN_ASSETS = {
    "b5b27ab1-e740-4398-b407-848fc2b2c897": ("", "@6c48a",),  # Default-Particle.png
    "2be36297-9abb-4fee-8049-9ed5e271da8a": ("",),  # default-video.mp4
    "03721795-84b1-4dcd-8eb3-c8e6b88ee535": ("", "@6c48a",),  # back.jpg
    "e049bea9-db6b-463b-8502-61bf426357a1": ("", "@6c48a",),  # bottom.jpg
    "86eb75aa-3b2f-4c7b-b59e-bdc2e3984665": ("", "@6c48a",),  # front.jpg
    "61ac0181-00bd-4c17-97f0-5fc7f4bafb3d": ("", "@6c48a",),  # left.jpg
    "80aabd92-9942-4765-b685-8577a1c88b4e": ("", "@6c48a",),  # right.jpg
    "6c895e98-967e-4a6d-8c08-bf6b035fa2c1": ("", "@6c48a",),  # top.jpg
    "87c7bea4-faed-46d2-b01d-8d3f4dfb4666": ("",),  # OpenSans-Bold.fnt
    "0e4dafe1-3c4f-4c6c-a771-ee17c40bba6f": ("",),  # OpenSans-BoldItalic.fnt
    "35ac62e8-0b7a-4367-970d-dfdfbdd023c6": ("", "@6c48a", "@f9941",),  # OpenSans-BoldItalic_0.png
    "c903a495-69a9-4bb1-8266-c5d8a692ee6f": ("", "@6c48a", "@f9941",),  # OpenSans-Bold_0.png
    "92c25386-f55c-4016-b204-6ef59b156340": ("",),  # OpenSans-Italic.fnt
    "1a8fc1a3-80e2-4d20-9087-426d2162ba44": ("", "@6c48a", "@f9941",),  # OpenSans-Italic_0.png
    "5716f722-8eba-466c-980d-652f561353d8": ("",),  # OpenSans-Regular.fnt
    "744d520a-8483-4fbc-a47b-ab57d28d6203": ("", "@6c48a", "@f9941",),  # OpenSans-Regular_0.png
    "b5475517-23b9-4873-bc1a-968d96616081": ("",),  # OpenSans-Bold.ttf
    "b23391b6-52eb-46a6-8da1-6244d9d315fb": ("",),  # OpenSans-BoldItalic.ttf
    "0ed97c56-390e-4dd1-96b7-e7f2d93a98ed": ("",),  # OpenSans-Italic.ttf
    "0835f102-5471-47a3-9a76-01c07ac9cdb2": ("",),  # OpenSans-Regular.ttf
    "78e0584a-4343-4727-8f37-e14e65c2a2db": ("",),  # default-billboard-material.mtl
    "8bbdbcdd-5cd4-4100-b6d5-b7c9625b6107": ("",),  # default-clear-stencil.mtl
    "c31a901b-671b-4c3d-9246-f9a6e5f14b90": ("",),  # default-material-transparent.mtl
    "d3c7820c-2a98-4429-8bc7-b8453bc9ac41": ("",),  # default-material.mtl
    "14da1725-c4c2-42b4-ab08-ee0aeb6898b3": ("",),  # default-particle-gpu-material.mtl
    "c0143906-9aed-447e-9436-2ae8512d1b6e": ("",),  # default-particle-material.mtl
    "b5d6115f-0370-4d7c-aad3-c194cc71cf98": ("",),  # default-spine-material.mtl
    "ade8a15a-dcca-4b3c-84c6-f6476ac875bb": ("",),  # default-sprite-renderer-material.mtl
    "081cab31-dccd-428e-8652-f2404cc81c47": ("",),  # default-trail-material.mtl
    "bcd64cc6-2dd9-43f6-abbe-66318d332032": ("",),  # missing-effect-material.mtl
    "d930590d-bb92-4cc8-8bd1-23cd027f9edf": ("",),  # missing-material.mtl
    "ea7478b0-408d-4052-b703-f0d2355e095f": ("",),  # particle-add.mtl
    "620b6bf3-0369-4560-837f-2a2c00b73c26": ("",),  # standard-material.mtl
    "50f4348b-c883-4e2f-8f11-ce233b859fa1": ("",),  # ui-alpha-test-material.mtl
    "e9aa9a3e-5b2b-4ac7-a2c7-073de2b2b24f": ("",),  # ui-base-material.mtl
    "f0416e68-0200-4b77-a926-4f9d16e494da": ("",),  # ui-graphics-material.mtl
    "f92806d7-1768-443f-afe8-12bcde84d0f0": ("",),  # ui-sprite-alpha-sep-material.mtl
    "dd3a144d-ab7f-41f0-82b8-2e43a090d496": ("",),  # ui-sprite-gray-alpha-sep-material.mtl
    "efe8e2a3-eace-427b-b4f1-cb8a937ec77d": ("",),  # ui-sprite-gray-material.mtl
    "fda095cb-831d-4601-ad94-846013963de8": ("",),  # ui-sprite-material.mtl
    "d032ac98-05e1-4090-88bb-eb640dcb5fc1": ("", "@b47c0",),  # default_skybox.hdr
    "6f01cf7f-81bf-4a7e-bd5d-0afc19696480": ("", "@b47c0",),  # default_skybox.png
    "86f25d5c-9de5-454f-a5f9-ee16603e6701": ("",),  # atom.plist
    "24c419ea-63a8-4ea1-a9d0-7fc469489bbc": ("", "@6c48a", "@f9941",),  # atom.png
    "e17b4526-57a2-48d3-acc9-cf09f30aa138": ("",),  # atom_new.plist
    "951249e0-9f16-456d-8b85-a6ca954da16b": ("", "@6c48a", "@f9941",),  # default_btn_disabled.png
    "20835ba4-6145-4fbc-a58a-051ce700aa3e": ("", "@6c48a", "@f9941",),  # default_btn_normal.png
    "544e49d6-3f05-4fa8-9a9e-091f98fc2ce8": ("", "@6c48a", "@f9941",),  # default_btn_pressed.png
    "bd1bcaba-bd7d-4a71-b143-997c882383e4": ("", "@6c48a", "@f9941",),  # default_editbox_bg.png
    "b730527c-3233-41c2-aaf7-7cdab58f9749": ("", "@6c48a", "@f9941",),  # default_panel.png
    "24a704da-2867-446d-8d1a-5e920c75e09d": ("", "@6c48a", "@f9941",),  # default_progressbar.png
    "9fd900dd-221b-4f89-8f2c-fba34243c835": ("", "@6c48a", "@f9941",),  # default_progressbar_bg.png
    "f12a23c4-b924-4322-a260-3d982428f1e8": ("", "@6c48a", "@f9941",),  # default_radio_button_off.png
    "45828f25-b50d-4c52-a591-e19491a62b8c": ("", "@6c48a", "@f9941",),  # default_radio_button_on.png
    "0da256a2-21f6-481b-90b6-d3643a09179b": ("", "@6c48a", "@f9941",),  # default_scrollbar.png
    "28765e2f-040a-4c65-8e8c-f9d0bb79d863": ("", "@6c48a", "@f9941",),  # default_scrollbar_bg.png
    "afc47931-f066-46b0-90be-9fe61f213428": ("", "@6c48a", "@f9941",),  # default_scrollbar_vertical.png
    "ffb88a8f-af62-48f4-8f1d-3cb606443a43": ("", "@6c48a", "@f9941",),  # default_scrollbar_vertical_bg.png
    "57520716-48c8-4a19-8acf-41c9f8777fb0": ("", "@6c48a", "@f9941",),  # default_sprite.png
    "7d8f9b89-4fd1-4c9f-a3ab-38ec7cded7ca": ("", "@6c48a", "@f9941",),  # default_sprite_splash.png
    "158e7e52-3220-4cd7-9694-713e0e6e8278": ("", "@6c48a", "@f9941",),  # default_toggle_checkmark.png
    "ca7e121b-293c-4763-829a-b7a5fa81f0d2": ("", "@6c48a",),  # default_toggle_disabled.png
    "11bdc4b0-64a8-4eb7-a2a7-9fb9e233e977": ("", "@6c48a", "@f9941",),  # default_toggle_normal.png
    "a04e994f-ee49-47b6-9d08-2f59e3773fcc": ("", "@6c48a", "@f9941",),  # default_toggle_pressed.png
    "fe0128c2-5496-4330-880a-cfee413aabf2": ("",),  # builtin-reflection-probe-preview.effect
    "c8f66d17-351a-48da-a12c-0212d28575c4": ("",),  # builtin-standard.effect
    "a0fd9f76-74fe-423c-92d9-298906c189ba": ("",),  # builtin-terrain.effect
    "9b20a514-6cc3-49de-b216-b6b863046249": ("",),  # builtin-toon.effect
    "a3cd009f-0ab0-420d-9278-b9fdab939bbc": ("",),  # builtin-unlit.effect
    "c27215d8-6835-4b68-bfbb-bdeac6100c04": ("",),  # builtin-spine.effect
    "6ef1defe-7997-477a-9b35-c18859ff8066": ("",),  # builtin-sprite-renderer.effect
    "60f7195c-ec2a-45eb-ba94-8955f60e81d0": ("",),  # builtin-sprite.effect
    "bf4078d6-d2d7-4073-83bb-cd6f1802e880": ("",),  # builtin-camera-texture.effect
    "810e96e4-e456-4468-9b59-f4e8f39732c0": ("",),  # builtin-clear-stencil.effect
    "ff9be190-20a4-4e48-b68c-76e3c7cff085": ("",),  # builtin-debug-renderer.effect
    "4bb480dd-8384-4bc9-987f-de67cc53052a": ("",),  # builtin-geometry-renderer.effect
    "1c02ae6f-4492-4915-b8f8-7492a3b1e4cd": ("",),  # builtin-graphics.effect
    "d9937e59-61fe-4ec6-92ab-7ac5a19c89b0": ("",),  # builtin-occlusion-query.effect
    "81127eb0-7556-453c-b147-670782dd5e53": ("",),  # builtin-wireframe.effect
    "711ebe11-f673-4cd9-9a83-63c60ba54c5b": ("",),  # builtin-billboard.effect
    "971bdb23-3ff6-43eb-b422-1c30165a3663": ("",),  # builtin-particle-gpu.effect
    "17debcc3-0a6b-4b8a-b00b-dc58b885581e": ("",),  # builtin-particle-trail.effect
    "e38f81af-70ec-4f7a-b377-767b0ec76377": ("",),  # builtin-particle-xr-trail.effect
    "d1346436-ac96-4271-b863-1f4fdead95b0": ("",),  # builtin-particle.effect
}
BUILTINS = {uid + sub for uid, children in BUILTIN_ASSETS.items() for sub in children}


def canonical(token):
    """统一 Creator 的长短 UUID 表示，保留子资源后缀。"""
    if not isinstance(token, str):
        return ""
    if UUID.fullmatch(token):
        return token.lower()
    key, sep, sub = token.partition("@")
    if len(key) in (22, 23):
        split = 2 if len(key) == 22 else 5
        try:
            data = base64.b64decode(key[split:] + ("AA" if split == 5 else ""), validate=True)
        except ValueError:
            return ""
        key = key[:split] + data.hex()[:32-split]
    if re.fullmatch("[0-9a-fA-F]{32}", key):
        return str(uuid.UUID(key)) + sep + sub.lower()
    return ""


def case_collisions(names):
    """按大小写敏感的原始路径比对，兼顾 Windows 上大小写不匹配的 meta。"""
    seen = {}
    for name in names:
        first = seen.setdefault(name.casefold(), name)
        if first != name:
            yield first, name


def module(name):
    parts = name.split("/", 3)
    return parts[2] if parts[:2] == ["bundles", "module"] and len(parts) > 2 else ""


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def valid_pac(data, meta):
    """校验声明及关键打包开关，允许 W1 比较旋转和过滤的两种取值。"""
    settings = meta.get("userData")
    switches = ("allowRotation", "filterUnused", "removeTextureInBundle", "removeImageInBundle",
                "removeSpriteAtlasInBundle", "contourBleed", "paddingBleed")
    return (isinstance(data, dict) and data.get("__type__") == "cc.SpriteAtlas"
            and meta.get("importer") == "auto-atlas" and isinstance(settings, dict)
            and all(type(settings.get(key)) is bool for key in switches)
            and all(type(settings.get(key)) is int and 0 < settings[key] <= 2048 for key in ("maxWidth", "maxHeight"))
            and type(settings.get("padding")) is int and settings["padding"] >= 2)


def pages(text, font):
    """Spine 每个空行后开始新页，字体读取 page 记录，不能把区域名当作页名。"""
    if not font:
        for block in re.split(r"\n[ \t\r]*\n", text.strip()):
            if block.strip():
                yield block.strip().splitlines()[0].strip()
        return
    if text.lstrip().startswith("<"):
        for page in ET.fromstring(text).iter("page"):
            yield page.get("file", "")
        return
    if text.lstrip().startswith("{"):
        data = json.loads(text)
        names = data.get("pages") if isinstance(data, dict) else None
        if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
            raise ValueError("位图字体 pages 格式错误")
        yield from names
        return
    for match in re.finditer(r"""(?im)^\s*<?page\s+.*?\bfile\s*=\s*("[^"]+"|'[^']+'|[^\s>]+)""", text):
        yield match[1].strip("\"'")


class Governance:
    """一次遍历收集静态边和导入身份，再按真实文件名闭合依赖。"""

    def __init__(self, assets):
        self.assets = Path(assets)
        self.files, self.folders = set(), set()
        self.owners, self.ids, self.packs = {}, {}, {}
        self.dimensions = defaultdict(list)
        self.refs, self.findings = [], []
        self.graph = defaultdict(list)
        self.exclusions = defaultdict(list)
        self.counts = Counter()
        self.startup = []

    def issue(self, rule, kind, source, target="", slot="", **detail):
        row = dict(rule=rule, kind=kind, source=source, target=target, slot=slot, **detail)
        if rule == "R04":
            row["fingerprint"] = digest(row)
        self.findings.append(row)

    def index(self):
        """R01 检测文件和目录配对，拒绝缺失的根目录或不可读子树。"""
        def unreadable(error):
            self.issue("R01", "unreadable", error.filename, str(error))

        for folder, directories, files in os.walk(self.assets, onerror=unreadable):
            base = os.path.relpath(folder, self.assets).replace("\\", "/")
            prefix = "" if base == "." else base + "/"
            self.folders.update(prefix + name for name in directories)
            self.files.update(prefix + name for name in files if name != ".gitkeep")
        metas = {name for name in self.files if name.endswith(".meta")}
        self.files -= metas
        names = self.folders | self.files
        for first, second in case_collisions(sorted(names | metas | {m[:-5] for m in metas})):
            self.issue("R01", "case-collision", first, second)
        for name in sorted(names):
            if name + ".meta" not in metas:
                self.issue("R01", "missing-meta", name)
            if name in self.folders and module(name) and name.lower().endswith("/fx") and name.count("/") >= 3:
                self.issue("R04", "module-fx", name)
        for source in sorted(metas):
            name = source[:-5]
            if name not in names:
                self.issue("R01", "orphan-meta", source)
                continue
            data = self.read(source)
            self.identity(source, data)
            if isinstance(data, dict):
                self.references(source, data)
                if name.lower().endswith(".pac"):
                    self.packs[name] = data
                elif data.get("importer") == "auto-atlas":
                    self.issue("R01", "invalid-pac", source, "缺少 .pac 声明")

    def read(self, source):
        self.counts[posixpath.splitext(source)[1].lower()] += 1
        try:
            return read_json(self.assets / source)
        except (ValueError, OSError) as error:
            self.issue("R01" if source.endswith(".meta") else "R02", "parse", source, str(error))

    def identity(self, source, meta, slot=""):
        """递归登记每个主、子资源，禁止用主 UUID 替代未声明的子 UUID。"""
        name = source[:-5]
        if not isinstance(meta, dict) or not isinstance(meta.get("subMetas", {}), dict):
            self.issue("R01", "invalid-meta", source, slot=slot)
            return
        uid = canonical(meta.get("uuid"))
        if not uid or (not slot and "@" in uid):
            self.issue("R01", "invalid-uuid", source, slot=slot)
        elif uid in self.owners or uid in BUILTINS:
            self.issue("R01", "duplicate-uuid", source, self.owners.get(uid, "Creator"), slot, uuid=uid)
        else:
            self.owners[uid] = name
            if not slot:
                self.ids[name] = uid
        data = meta.get("userData", {})
        if isinstance(data, dict):
            w, h = data.get("rawWidth", data.get("width")), data.get("rawHeight", data.get("height"))
            if isinstance(w, int) and isinstance(h, int):
                self.dimensions[name].append((w, h))
        for key, sub in meta.get("subMetas", {}).items():
            self.identity(source, sub, slot + "/subMetas/" + key)

    def references(self, source, data, slot="", explicit=False):
        """记录精确序列化槽位。普通 UUID 仅在有真实目标时连边，显式资源字段必须闭合。"""
        if isinstance(data, list):
            for i, child in enumerate(data):
                if type(child) in (list, dict) or isinstance(child, str) and (explicit or len(child) >= 22):
                    self.references(source, child, f"{slot}/{i}", explicit)
        elif isinstance(data, dict):
            if data.get("__type__") == "cc.Sprite":
                self.sprite(source, data, slot)
            for key, child in data.items():
                if key in ("localID", "fileId", "_id", "__type__", "__expectedType__"):
                    continue
                if key == "uuid" and source.endswith(".meta") and "/userData" not in slot:
                    continue
                if len(key) >= 22 and canonical(key):
                    self.refs.append((source, slot + "/$key/" + key, canonical(key), False))
                if key != "__uuid__" and (type(child) not in (dict, list, str)
                                          or type(child) is str and len(child) < 22 and not child.startswith("db://")):
                    continue
                is_ref = (key == "__uuid__" or key.lower().endswith(("uuid", "uuids", "uuidordatabaseuri"))
                          or key == "assets" and "/bundleFilterConfig/" in slot)
                if key == "__uuid__" and not isinstance(child, str):
                    self.issue("R02", "dangling", source, str(child), slot + "/" + key)
                self.references(source, child, slot + "/" + key, is_ref)
        elif isinstance(data, str) and (explicit or 22 <= len(data) <= 80):
            uid = canonical(data)
            if uid:
                self.refs.append((source, slot, uid, explicit))
            elif explicit and data.startswith("db://assets/"):
                path = data.removeprefix("db://assets/")
                if path in self.files:
                    self.edge(source, path, slot, self.ids.get(path, ""))
                else:
                    self.issue("R02", "dangling", source, data, slot)
            elif slot.endswith("/__uuid__"):
                self.issue("R02", "dangling", source, data, slot)

    def sprite(self, source, data, slot):
        """登记对 UV 有要求的序列化 Sprite，由图集检查统一闭合到图片路径。"""
        ref = data.get("_spriteFrame") or data.get("spriteFrame")
        if isinstance(ref, dict):
            uid = canonical(ref.get("__uuid__"))
            if data.get("_type") == 2:
                self.exclusions[uid].append(("tiled", source, slot))
            if data.get("_customMaterial") or data.get("customMaterial"):
                self.exclusions[uid].append(("custom-material", source, slot))

    def sprite_overrides(self, source, data):
        """同一个嵌套组件可由多个 cc.TargetInfo 指向，按局部 ID 合并覆盖值。"""
        sprites = {}
        for i, item in enumerate(data):
            if not isinstance(item, dict) or item.get("__type__") != "CCPropertyOverrideInfo":
                continue
            target = item.get("targetInfo")
            index = target.get("__id__") if isinstance(target, dict) else None
            if type(index) is int and 0 <= index < len(data):
                target = data[index]
            local = target.get("localID") if isinstance(target, dict) else None
            path = item.get("propertyPath")
            if not local or path not in (["_type"], ["_spriteFrame"], ["_customMaterial"]):
                continue
            sprite, _ = sprites.setdefault(str(local), ({}, f"/{i}"))
            sprite[path[0]] = item.get("value")
        for sprite, slot in sprites.values():
            self.sprite(source, sprite, slot)

    def serialized(self):
        """R02 收集复合资源的页图及序列化依赖，缺页、缺子资源分别报告。"""
        for name in sorted(self.files):
            ext = posixpath.splitext(name)[1].lower()
            if ext in SERIALIZED:
                data = self.read(name)
                self.references(name, data)
                if ext in (".prefab", ".scene") and isinstance(data, list):
                    self.sprite_overrides(name, data)
                if ext == ".pac" and not valid_pac(data, self.packs.setdefault(name, {})):
                    self.issue("R01", "invalid-pac", name, "cc.SpriteAtlas / auto-atlas / userData")
            elif ext in (".atlas", ".fnt"):
                self.counts[ext] += 1
                try:
                    text = (self.assets / name).read_text(encoding="utf-8-sig")
                except (ValueError, OSError) as error:
                    self.issue("R02", "parse", name, str(error))
                    continue
                font = ext == ".fnt"
                try:
                    files = list(pages(text, font))
                except (ET.ParseError, ValueError) as error:
                    self.issue("R02", "parse", name, str(error))
                    continue
                declared = re.search(r"\bpages\s*=\s*[\"']?(\d+)", text) if font else None
                if not files or declared and int(declared[1]) != len(files):
                    self.issue("R02", "missing-page", name, "页数不符")
                for i, page in enumerate(files):
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(name), page.replace("\\", "/")))
                    if target not in self.files or not target.lower().endswith(IMAGES):
                        self.issue("R02", "missing-page", name, target, f"/page/{i}")
                        continue
                    kind = "font-page" if font else "spine-page"
                    self.counts[kind] += 1
                    self.edge(name, target, f"/page/{i}", self.ids.get(target, ""))
                    self.exclusions[target].append((kind, name, f"/page/{i}"))
        for source, slot, uid, required in self.refs:
            if uid in self.owners:
                self.edge(source, self.owners[uid], slot, uid)
            elif required and uid not in BUILTINS:
                self.issue("R02", "dangling", source, uid, slot)

    def edge(self, source, target, slot, uid):
        """R04 只豁免目标为公共目录的边，公共组件反向引用私图同样检查。"""
        name = source.removesuffix(".meta")
        if name == target:
            return
        self.graph[name].append((target, source, slot, uid))
        if (target.lower().endswith(IMAGES) and module(name)
                and module(target) not in ("", "common", module(name))):
            self.issue("R04", "private-image", source, target, slot, uuid=uid, origin=self.ids.get(name, ""))

    def atlases(self):
        """R05 以目录递归覆盖预检，不将 filterUnused 当作豁免。"""
        effects = "bundles/resources/effects"
        roots = {effects + tail for tail in ("", "/battle", "/battle/skill", "/ui", "/common")}
        dirs = defaultdict(list)
        for name in sorted(self.packs):
            folder = posixpath.dirname(name)
            dirs[folder].append(name)
            if (folder.lower() in roots or folder.lower().startswith(effects + "/") and (
                    folder.lower().split("/")[3] == "shader"
                    or any(posixpath.dirname(d) == folder for d in self.folders))):
                self.issue("R05", "effects-parent", name, folder)
        for folder, packs in dirs.items():
            for pack in packs:
                for other in dirs[folder]:
                    if other < pack:
                        self.issue("R05", "overlap", pack, other)
                for ancestor in ancestors(folder):
                    for parent in dirs.get(ancestor, []):
                        self.issue("R05", "overlap", pack, parent)

        for key, rows in list(self.exclusions.items()):
            if key in self.owners:
                self.exclusions[self.owners[key]].extend(rows)
        members = defaultdict(list)
        for name in sorted(self.files):
            if not name.lower().endswith(IMAGES):
                continue
            uid = self.ids.get(name, "")
            if re.fullmatch(r"bundles/module/[^/]+/ui/(?:.*/)?(?:hero|head|skill)-icon_[^/]*", name, re.I):
                self.issue("R04", "ui-icon", name, uuid=uid)
            for folder in ancestors(name):
                for pack in dirs.get(folder, []):
                    members[pack].append(name)
        for pack, images in members.items():
            frames = self.skill_frames(posixpath.dirname(pack), images)
            for name in images:
                self.validate_image(name, self.ids.get(name, ""), pack, name in frames)
        self.startup_pages(members)

    def skill_frames(self, folder, images):
        """只识别规范末级技能目录中同名、不同帧号的 PNG，不放行同目录其他大图。"""
        match = re.fullmatch(r"bundles/resources/effects/battle/skill/(skill-[0-9]+)", folder)
        if not match or any(posixpath.dirname(d) == folder for d in self.folders):
            return set()
        pattern = re.compile(re.escape(folder + "/" + match[1]) + r"_([0-9]+)\.png")
        frames = {}
        for name in images:
            frame = pattern.fullmatch(name)
            if frame:
                frames[name] = frame[1].lstrip("0") or "0"
        if len(set(frames.values())) < 2:
            return set()
        return set(frames)

    def validate_image(self, name, uid, pack, skill_frame=False):
        """按路径及原 UUID 双重识别礼包底图；实图与导入尺寸任一超限均拦截。"""
        if uid in UV_GIFTS or re.fullmatch(
                r"bundles/module/commerce/(ui|bg)/trigger-gift/back-(200|201|203|204)\.png", name, re.I):
            self.issue("R05", "uv", name, pack)
        for kind, source, slot in self.exclusions.get(name, []):
            self.issue("R05", kind, source, name, slot, atlas=pack)
        if "bg" in name.lower().split("/")[:-1]:
            self.issue("R05", "background", name, pack)
        options = self.packs[pack].get("userData")
        if not isinstance(options, dict):
            return
        w, h, pad = (options.get(k) for k in ("maxWidth", "maxHeight", "padding"))
        if not all(type(x) is int for x in (w, h, pad)):
            return
        dimensions = list(self.dimensions[name])
        try:
            from PIL import Image
            with Image.open(self.assets / name) as image:
                dimensions.append(image.size)
        except (ImportError, OSError, ValueError):
            # 某些 Creator 格式无 Pillow 解码器，降级时至少要有有效导入尺寸。
            if not any(x > 0 and y > 0 for x, y in dimensions):
                self.issue("R05", "unknown-size", name, pack)
        # W1 的 750×700 序列帧在 2048 图集中按技能处理，仍须检查长边和可容纳尺寸。
        check_area = not (skill_frame and w == h == 2048)
        for width, height in dimensions:
            if (width + pad > w or height + pad > h or max(width, height) >= 1024
                    or (check_area and width * height >= 393216)):
                self.issue("R05", "oversize", name, pack, size=f"{width}x{height}")
                break

    def startup_pages(self, members):
        """反向追溯首包实际触达的所有边，冻结整页成员和传递路径，避免同页加图漏报。"""
        roots = {n for n in self.files | self.folders
                 if module(n) == "bootstrap" or posixpath.basename(n) == "MainScene.scene"}
        reverse = defaultdict(list)
        pending = list(roots)
        reachable = set()
        while pending:
            name = pending.pop()
            if name in reachable:
                continue
            reachable.add(name)
            for target, source, slot, uid in self.graph[name]:
                reverse[target].append((name, source, slot, target, uid))
                pending.append(target)
        for pack, images in members.items():
            if module(pack) == "bootstrap":
                continue
            pending = list(reachable.intersection([pack, *images]))
            if not pending:
                continue
            sources, edges = set(), []
            while pending:
                name = pending.pop()
                if name in sources:
                    continue
                sources.add(name)
                for origin, source, slot, target, uid in reverse[name]:
                    edges.append((source, slot, target, uid, self.ids.get(origin)))
                    pending.append(origin)
            details = dict(pack=pack, uuid=self.ids.get(pack), roots=sorted(roots & sources),
                           members=[(file, self.ids.get(file)) for file in images], edges=sorted(edges))
            self.startup.append(details)
            # 首包使用整组成员时没有夹带。仅引用图集本身不能证明图中的帧都用到了。
            if reachable.issuperset(images):
                continue
            first = details["roots"][0]
            source = first + ".meta" if first in self.folders else first
            self.issue("R04", "startup-page", source, pack, page=digest(details))

    def report(self, baseline):
        """仅匹配完整指纹，陈旧条目只提示，工具不自动扩充基线。"""
        try:
            allowed = read_baseline(Path(baseline))
        except (OSError, ValueError) as error:
            self.issue("R06", "invalid-baseline", str(baseline), str(error))
            allowed = {}
        hits = 0
        for row in self.findings:
            row["baseline"] = allowed.pop(row.get("fingerprint"), None) is not None
            hits += int(row["baseline"])
        return {"summary": {"new": len(self.findings) - hits, "baseline": hits, "stale": len(allowed),
                            "assets": len(self.files), "uuids": len(self.owners), "scanned": dict(self.counts)},
                "findings": self.findings, "stale": list(allowed.values()), "startupPages": self.startup}


def ancestors(name):
    while name:
        name = posixpath.dirname(name)
        yield name


def read_baseline(path):
    """R06 仅接受既有三类 R04 明细，禁止目录、通配、模糊槽位、重复或损坏的条目。"""
    data = read_json(path)
    if (not isinstance(data, dict) or set(data) != {"version", "entries"} or type(data["version"]) is not int
            or data["version"] != 1 or not isinstance(data["entries"], list)):
        raise ValueError("需要 version=1 与 entries 数组")
    allowed = {}
    fields = {"ui-icon": {"uuid"}, "private-image": {"uuid", "origin"}, "startup-page": {"page"}}
    common = {"rule", "kind", "source", "target", "slot", "fingerprint", "wave", "reason"}
    for i, entry in enumerate(data["entries"]):
        if (not isinstance(entry, dict) or not all(isinstance(value, str) for value in entry.values())
                or entry.get("kind") not in fields or set(entry) != common | fields[entry["kind"]]):
            raise ValueError(f"entries[{i}] 规则或字段错误")
        kind, source, target = entry["kind"], entry["source"], entry["target"]
        key = entry["fingerprint"]
        values = {k: v for k, v in entry.items() if k not in ("fingerprint", "reason", "wave")}
        if (entry["rule"] != "R04" or not re.fullmatch("W[2-6]", entry["wave"]) or not entry["reason"].strip()
                or key != digest(values) or key in allowed
                or any(re.search(r"[*?\[\]{}\\]", v) for v in values.values())
                or any(not posixpath.splitext(p)[1] or p.startswith("/") or ".." in p.split("/")
                       or posixpath.normpath(p) != p for p in (source, target) if p)
                or not source
                or kind == "ui-icon" and (target or not source.lower().endswith(IMAGES))
                or kind == "private-image" and (not entry["slot"].startswith("/") or not target.lower().endswith(IMAGES))
                or kind == "startup-page" and (not target.lower().endswith(".pac")
                                               or not re.fullmatch("[0-9a-f]{64}", entry["page"]))):
            raise ValueError(f"entries[{i}] 非精确授权、指纹不匹配或重复")
        allowed[key] = entry
    return allowed


def check(assets, baseline=BASELINE):
    """运行资源硬门禁，结果不落盘；命令行 --json 可单独保存详情。"""
    scan = Governance(assets)
    scan.index()
    scan.serialized()
    scan.atlases()
    return scan.report(baseline)


def run_check(args):
    """输出新增违规、首包风险及可收紧的旧项，完整槽位明细可选落盘。"""
    report = check(args.assets, args.baseline)
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for row in report["findings"]:
        if not row["baseline"] or row["kind"] == "startup-page":
            print(row["rule"], row["kind"], row["source"], row["slot"], "->", row["target"],
                  "baseline=" + str(row["baseline"]))
    for row in report["stale"]:
        print("stale", row["kind"], row["source"], row["slot"], row["target"])
    print("Resource governance: {new} new, {baseline} baseline, {stale} stale".format(**report["summary"]))
    return int(report["summary"]["new"] != 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, default=ROOT / "client/assets")
    parser.add_argument("--output", type=Path, default=ROOT / "client/temp/resource-audit/report.json")
    parser.add_argument("--duplicates", action="store_true")
    parser.add_argument("--check", action="store_true", help="运行硬门禁，默认不写报告")
    parser.add_argument("--baseline", type=Path, default=BASELINE)
    parser.add_argument("--json", type=Path, help="保存门禁明细")
    args = parser.parse_args()
    if args.check:
        return run_check(args)
    report = audit(args.assets, args.duplicates)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(f"Source inventory: {report['files']} files, {report['source_bytes']/1024/1024:.2f} MiB")
    for scene in report["scenes"]:
        print(f"{scene['entry']}: serialized closure {scene['files']} files, {scene['source_bytes']/1024/1024:.2f} source MiB")
    print(f"Dynamic load sites: {len(report['dynamic_load_sites'])}; parse/missing-atlas errors: {len(report['errors'])}")
    print(f"Report: {args.output}")
    return 1 if report["errors"] else 0

if __name__ == "__main__": raise SystemExit(main())
