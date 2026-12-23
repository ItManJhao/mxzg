"""共享配置范围回归：验证客户端读取闭包、Maven资源源目录与归档边界，拒绝旧构建缓存掩盖缺失输入。"""
import json
import shutil
import sys
import tempfile
import unittest
import zipfile
from bundle_paths import bundle_asset_path
from unittest.mock import patch
import xml.etree.ElementTree as ET
from pathlib import Path
import test_bundle_paths
import test_idle_activity_export
import test_spirit_export

from export_gameconfig import (
    DEFAULT_OUT, DEFAULT_SRC, ROOT, check_table_reads, current_client_tables, export_current,
    hero_config_projections, project_attrshow, refresh_config_package, require_output_mode,
    validate_current_scope,
)


class ClientConfigScopeTests(unittest.TestCase):
    """在工作区临时目录模拟缺失与错误资源，现有配置与meta保持不变。"""

    def test_current_sources(self):
        """共享配置必须覆盖客户端、后端打包、规则投影和语言依赖，不能借用旧target缓存。"""
        tables = current_client_tables()
        self.assertIn("backend/pom.xml:gameplay", tables["worldlevelgainexp"])
        self.assertIn("backend/pom.xml:gameplay", tables["clergyprivilege"])
        self.assertIn("backend/pom.xml:gameplay", tables["promotionprivilegegift"])
        self.assertIn("backend/pom.xml:gameplay", tables["inituser"])
        self.assertIn("backend/pom.xml:gameplay", tables["goddessvip"])
        self.assertIn("client/tools/battle-presentation-audit.ts", tables["buffart"])
        self.assertIn("chapterreward", tables)
        self.assertIn("heroevolvelevel", tables)
        self.assertIn("maincity/maincitypos", tables)
        self.assertIn("languagetype", tables)
        self.assertNotIn("lang-manifest", tables)
        self.assertNotIn("lang-boot-ja", tables)
        self.assertIn("spirit-display", tables)
        self.assertIn("client-schema:AttributeShow", tables["attrshow"])
        self.assertIn("client-schema:ScoreCount", tables["scorecount"])
        self.assertIn("client-schema:EquipmentSetType", tables["equipmentsettype"])
        self.assertNotIn("arena", tables)
        counts = validate_current_scope(DEFAULT_OUT)
        self.assertEqual(counts["chapterreward"], 850)
        self.assertGreater(counts["item"], 100)
        self.assertGreater(counts["language"], 1000)
        self.assertEqual(counts["spirit-display"], 6)
        spirit_display = json.loads((DEFAULT_OUT / "spirit-display.json").read_text(encoding="utf-8"))
        self.assertEqual([row["idx"] for row in spirit_display["rows"]], list(range(2000001, 2000007)))
        self.assertEqual(counts["attrshow"], 50)

    def test_hero_prayer_preview_uses_fragment_totals(self):
        """三系预览按碎片合并概率，不丢失水系同名行或零权重条目。"""
        pools = json.loads((DEFAULT_OUT / "heroprayer.json").read_text(encoding="utf-8"))["rows"]
        self.assertEqual([(pool["element"], pool["groupId"], pool["totalWeight"]) for pool in pools],
                         [(1, 1051, 355), (2, 1052, 321), (3, 1053, 375)])
        items = {entry["itemId"]: entry for pool in pools for entry in pool["entries"]}
        self.assertEqual(len(items), 25)
        self.assertEqual(sum(len(pool["entries"]) for pool in pools), 25)
        self.assertEqual(items[20205010]["weight"], 51)
        self.assertEqual(items[20205014]["weight"], 0)
        self.assertTrue(all(row["quantity"] == 50 for row in items.values()))

    def test_hero_advice_sources(self):
        """旧版强化路径和折叠资源引用真实入口，推荐与普通英雄模板权限分离。"""
        def table(name):
            return json.loads((DEFAULT_OUT / (name + ".json")).read_text(encoding="utf-8"))

        strong = table("getstrong")["rows"]
        self.assertEqual([row["jump_info"]["event_arg"] for row in strong],
                         ["main_hero"] * 4 + ["main_fetter", "main_clan", "main_hero"])
        for row in strong:
            self.assertTrue(bundle_asset_path("common", "ui/chrome/" + row["icon"] + ".png").is_file())
        resources = table("getstrongsource")
        self.assertEqual([row["item"] for row in resources["rows"]],
                         [900001, 900002, 900102, 20005000, 900101, 2000003, 901301, 901501])
        for row in resources["rows"]:
            self.assertTrue(bundle_asset_path("icons", f'item/backpack_{row["item"]}.png').is_file())
        self.assertTrue(all(row["source"] == [1, 2, 3, 4] for row in resources["rows"]))
        self.assertEqual([resources["itemsource"][str(i)]["jump_info"]["event_arg"] for i in range(1, 5)],
                         ["main_battle"] * 4)
        text_keys = {str(row[key]) for row in strong + resources["rows"] + list(resources["itemsource"].values())
                     for key in ("title_lang", "description_lang")}

        cards = table("herorecommendation")["rows"]
        self.assertEqual([row["idx"] for row in cards], list(range(1, 61)))
        self.assertTrue(all(row["star"] == 10 and row["is_precious"] in (1, 2) for row in cards))
        templates = {row["hero_type"] for row in cards}
        normal = {row["type"]: row["elem"] for row in table("herotype")["rows"]}
        preview = {row["type"]: row["elem"] for row in table("hero-illustration")["templates"]}
        self.assertEqual(len(templates & normal.keys()), 39)
        self.assertEqual(templates - normal.keys(), {10405021})
        self.assertEqual(preview[10405021], 4)
        elements = {**normal, **preview}
        for element in range(1, 6):
            levels = [row["level"] for row in cards if elements[row["hero_type"]] == element]
            self.assertEqual(levels, [0, 1, 1, 1] + [2] * (6 if element <= 3 else 11))
        text_keys.update(str(template + offset) for template in templates for offset in (0, 5000000, 7000000))
        text_keys.update(("4516", "52499", "122102", "122201", "account.decor.titleName.16"))
        for locale in ("zh-Hans", "ja"):
            with zipfile.ZipFile(DEFAULT_OUT / f"lang-{locale}.bin") as package:
                language = json.loads(package.read("messages.json"))["rows"]
            keys = {str(row["key"]) for row in language if row["value"] and row["value"] != str(row["key"])}
            self.assertEqual(text_keys - keys, set(), locale)

    def test_title_16_metadata(self):
        """第 16 枚仅补永久预览及属性来源，沿用个人空间称号图。"""
        rows = json.loads((DEFAULT_OUT / "title.json").read_text(encoding="utf-8"))["rows"]
        self.assertEqual([row["idx"] for row in rows], list(range(1, 17)))
        row = rows[-1]
        self.assertEqual((row["resources_id"], row["time"], row["remark"]), (16, 0, 4516))
        self.assertEqual(json.loads(row["ability"]), [{"102": 200}, {"201": 200}])
        self.assertEqual(json.loads(row["jump"])["event_arg"], "magic_tower_buy_king")
        self.assertTrue(bundle_asset_path("role", "ui/role-title_title16.png").is_file())

    def test_missing_and_empty_table_fail(self):
        """缺表、额外旧表、空内容及养成复合表缺少次级容器时，应指出出错的配置。"""
        temporary = ROOT / "client/temp"
        temporary.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=temporary) as directory:
            out = Path(directory)
            for name in current_client_tables():
                target = out / (name + ".json")
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(DEFAULT_OUT / (name + ".json"), target)
            for name in ("chapterreward", "buffart"):
                required = out / (name + ".json")
                required.unlink()
                with self.assertRaisesRegex(ValueError, "缺失.*" + name):
                    validate_current_scope(out)
                required.write_text('{"rows":[]}', encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "内容为空.*" + name):
                    validate_current_scope(out)
                shutil.copyfile(DEFAULT_OUT / (name + ".json"), required)
            jewels = out / "hero-jewels.json"
            payload = json.loads(jewels.read_text(encoding="utf-8"))
            del payload["sets"]
            jewels.write_text(json.dumps(payload), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "hero-jewels:sets"):
                validate_current_scope(out)
            shutil.copyfile(DEFAULT_OUT / jewels.name, jewels)
            (out / "arena.json").write_text('{"rows":[{"idx":1}]}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "多余.*arena"):
                validate_current_scope(out)

    def test_all_export_stays_outside_assets(self):
        """全量旧表只可归档到工具临时目录，不允许直接或经相对路径返回运行资源。"""
        with self.assertRaisesRegex(ValueError, "assets之外"):
            require_output_mode(DEFAULT_OUT, True)
        with self.assertRaisesRegex(ValueError, "assets之外"):
            require_output_mode(ROOT / "client/assets/bundles/resources/config/../config", True)
        require_output_mode(ROOT / "client/temp/all-config-archive", True)

    def test_indirect_rows_reader(self):
        """专项通过变量路径rows(name)读表时，闭包必须从调用处收齐表名，不能漏掉buffart。"""
        source = '''function rows(name: string): any[] {
            return JSON.parse(readFileSync(`client/assets/bundles/resources/config/${name}.json`, "utf8")).rows;
        }
        const arts = new Map(rows("buffart").map(row => [row.idx, row]));
        const buffs = rows("buff");'''
        self.assertEqual(check_table_reads(source), {"buffart", "buff"})
        self.assertEqual(check_table_reads('const rows = ["not_a_config"]; rows.map(row => row);'), set())
        helper_source = '''SOURCE = bundle_directory("config")
        def rows(name):
            return json.loads((SOURCE / (name + ".json")).read_text())["rows"]
        arts = rows("buffart")
        buffs = rows("buff")'''
        self.assertEqual(check_table_reads(helper_source), {"buffart", "buff"})
        self.assertEqual(check_table_reads('bundle_asset_path("config", "chapterreward.json")'), {"chapterreward"})

    def test_attrshow_identical_duplicate_matches_legacy_key_semantics(self):
        """旧Lua按attr键覆盖；只合并完全一致的226行，异内容重复必须拒绝，且不修改源行。"""
        rows = [{"attr": 226, "icon": 220, "description": "技能固定伤害增加"},
                {"attr": 226, "icon": 220, "description": "技能固定伤害增加"},
                {"attr": 227, "icon": 220, "description": "无视所有防御"}]
        before = json.dumps(rows, ensure_ascii=False)
        self.assertEqual(project_attrshow(rows), [rows[0], rows[2]])
        self.assertEqual(json.dumps(rows, ensure_ascii=False), before)
        with self.assertRaisesRegex(ValueError, "attrshow同属性存在不同显示配置"):
            project_attrshow([rows[0], {**rows[1], "icon": 224}])

    def test_current_export_matches_assets(self):
        """默认导出到临时目录后必须与现用共享表逐字节一致，不能改主城或裁数据行。"""
        temporary = ROOT / "client/temp"
        temporary.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=temporary) as directory:
            out = Path(directory)
            export_current(DEFAULT_SRC, out)
            for name in current_client_tables():
                self.assertEqual((out / (name + ".json")).read_bytes(),
                                 (DEFAULT_OUT / (name + ".json")).read_bytes(), name)
            self.assertFalse((out / "manifest.json").exists())

    def test_hero_projections_require_selected_source(self):
        """替换策划目录后，养成投影缺少工作簿必须报该目录，禁止悄悄读回仓库原表。"""
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory)
            for name, (_, project, _) in hero_config_projections().items():
                with self.subTest(table=name), self.assertRaises(FileNotFoundError) as missing:
                    project(source)
                self.assertEqual(Path(missing.exception.filename).parent, source)

    def test_default_export_updates_package_only_for_runtime_directory(self):
        """正常共享导出调用唯一包生成器；临时导出不改真实配置包，生成失败须传播给调用者。"""
        with patch("export_gameconfig.subprocess.run") as run:
            refresh_config_package(ROOT / "client/temp/config-export-fixture")
            run.assert_not_called()
            refresh_config_package(DEFAULT_OUT)
            run.assert_called_once()
            args, kwargs = run.call_args
            self.assertEqual(args, (["node", str(ROOT / "tools/generate_config_package.cjs"), "--write"],))
            self.assertEqual(kwargs["cwd"], ROOT)
            self.assertTrue(kwargs["check"])
            self.assertEqual(kwargs["env"].get("MXZG_PYTHON"), sys.executable)
        with patch("export_gameconfig.subprocess.run", side_effect=RuntimeError("配置包生成失败")):
            with self.assertRaisesRegex(RuntimeError, "配置包生成失败"):
                refresh_config_package(DEFAULT_OUT)


class MavenResourceInputTests(unittest.TestCase):
    """检查Maven声明的真实资源输入；不读取target产物，不另维护服务端配置表清单。"""

    @staticmethod
    def validate_resource_inputs(pom):
        """返回各资源源目录的实际文件；目录或include没有有效输入时失败，不能借用旧target缓存。"""
        namespace = {"m": "http://maven.apache.org/POM/4.0.0"}
        project = ET.parse(pom).getroot()
        resources = project.findall("m:build/m:resources/m:resource", namespace)
        if not resources:
            raise ValueError("Maven未声明资源输入")
        inputs = {}
        for resource in resources:
            source = resource.findtext("m:directory", default="", namespaces=namespace).strip()
            source = source.replace("${project.basedir}", str(pom.parent))
            if not source or "${" in source:
                raise ValueError(f"Maven资源目录无法静态解析：{source}")
            directory = (pom.parent / source).resolve()
            if not directory.is_dir():
                raise ValueError(f"Maven资源源目录不存在：{source}")
            excluded = set()
            for exclude in resource.findall("m:excludes/m:exclude", namespace):
                pattern = (exclude.text or "").strip()
                if not pattern:
                    raise ValueError("Maven资源exclude不能为空")
                excluded.update(path for path in directory.glob(pattern) if path.is_file())
            selected = set()
            includes = resource.findall("m:includes/m:include", namespace)
            for include in includes:
                pattern = (include.text or "").strip()
                if not pattern:
                    raise ValueError("Maven资源include不能为空")
                matches = {path for path in directory.glob(pattern) if path.is_file()} - excluded
                if not matches:
                    raise ValueError(f"Maven资源include无匹配文件：{source}/{pattern}")
                selected.update(matches)
            if not includes:
                selected.update(path for path in directory.rglob("*") if path.is_file() and path not in excluded)
            if not selected:
                raise ValueError(f"Maven资源源目录无有效文件：{source}")
            inputs[directory] = selected
        return inputs

    def setUp(self):
        """创建独立Maven资源样板和旧target缓存，反例不改项目配置或实际构建产物。"""
        temporary = ROOT / "client/temp"
        temporary.mkdir(parents=True, exist_ok=True)
        # 本用例独享的临时目录，在清理阶段移除，不修改项目源资源。
        self.temporary = tempfile.TemporaryDirectory(dir=temporary)
        self.addCleanup(self.temporary.cleanup)
        # 样板项目根路径，用于解析其相对资源目录。
        self.fixture = Path(self.temporary.name)
        # 本次用例写入并解析的Maven构建定义。
        self.pom = self.fixture / "pom.xml"
        # 样板中唯一可信的资源源目录，与旧target缓存分开。
        self.source = self.fixture / "source"
        self.source.mkdir()
        (self.source / "table.json").write_text('{"rows":[1]}', encoding="utf-8")
        cached = self.fixture / "target/classes/gameplay/table.json"
        cached.parent.mkdir(parents=True)
        cached.write_text('{"rows":["stale"]}', encoding="utf-8")

    def write_fixture_pom(self, directory="source", include="table.json", exclude=None):
        """只改临时POM的资源输入，用于验证源目录、通配符和排除项。"""
        exclusion = f"<excludes><exclude>{exclude}</exclude></excludes>" if exclude else ""
        self.pom.write_text(
            '<project xmlns="http://maven.apache.org/POM/4.0.0"><build><resources>'
            f'<resource><directory>{directory}</directory><includes><include>{include}</include></includes>'
            f'{exclusion}</resource></resources></build></project>', encoding="utf-8")

    def test_current_backend_resources(self):
        """服务端全部资源目录和include必须有真实源文件，共享配置必须来自当前Bundle目录。"""
        inputs = self.validate_resource_inputs(ROOT / "backend/pom.xml")
        self.assertIn(DEFAULT_OUT.resolve(), inputs)
        self.assertTrue(all(path.suffix == ".json" for path in inputs[DEFAULT_OUT.resolve()]))

    def test_missing_source_fails_with_stale_target(self):
        """即使target缓存存在，旧资源源目录已移走也必须失败。"""
        self.write_fixture_pom(directory="old-source")
        with self.assertRaisesRegex(ValueError, "源目录不存在.*old-source"):
            self.validate_resource_inputs(self.pom)

    def test_missing_include_fails_with_stale_target(self):
        """目录存在但include错误或被全部排除时必须失败，不能得到零文件成功结果。"""
        self.write_fixture_pom(include="missing.json")
        with self.assertRaisesRegex(ValueError, "include无匹配文件.*missing.json"):
            self.validate_resource_inputs(self.pom)
        self.write_fixture_pom(exclude="table.json")
        with self.assertRaisesRegex(ValueError, "include无匹配文件.*table.json"):
            self.validate_resource_inputs(self.pom)

    def test_wildcard_and_basedir_resolve_to_source(self):
        """项目基目录及Maven常见递归include可找到当前源文件，并忽略旧target。"""
        self.write_fixture_pom(directory="${project.basedir}/source", include="**/*.json")
        inputs = self.validate_resource_inputs(self.pom)
        self.assertEqual(inputs, {self.source.resolve(): {(self.source / "table.json").resolve()}})


def load_tests(loader, tests, pattern):
    """统一配置专项覆盖Bundle、挂机活动和精灵定向导出，不另增一套人工检查入口。"""
    tests.addTests(loader.loadTestsFromModule(test_bundle_paths))
    tests.addTests(loader.loadTestsFromModule(test_idle_activity_export))
    tests.addTests(loader.loadTestsFromModule(test_spirit_export))
    return tests


if __name__ == "__main__":
    unittest.main()
