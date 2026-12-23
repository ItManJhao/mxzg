"""资源盘点与硬门禁的回归测试，临时工程全程隔离。"""
import subprocess
import sys
import uuid
import json
import tempfile
import unittest
from pathlib import Path
if __package__:
    from . import resource_audit
else:
    import resource_audit

audit = resource_audit.audit

class ResourceAuditTest(unittest.TestCase):
    def test_serialized_closure_atlas_bundle_and_duplicates(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            ids = [f"00000000-0000-0000-0000-{i:012d}" for i in range(1, 6)]
            def put(name, data, uid):
                p = root/name; p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(data, encoding="utf-8")
                Path(str(p)+'.meta').write_text(json.dumps({'uuid':uid}), encoding='utf-8')
            put('scenes/MainScene.scene', json.dumps({'home':{'__uuid__':ids[1]}}), ids[0])
            put('feature/Home.prefab', json.dumps({'source':{'__uuid__':ids[2]}}), ids[1])
            put('resources/cast.json', '{}', ids[2])
            Path(str(root/'resources/cast.json')+'.meta').write_text(json.dumps({'uuid':ids[2], 'userData':{'atlasUuid':ids[3]}}),encoding='utf-8')
            put('resources/cast.atlas', 'cast.png\nsize: 1,1\n', ids[3])
            put('resources/cast.png', 'same-pixels', ids[4])
            (root/'duplicate.png').write_text('same-pixels',encoding='utf-8')
            (root/'feature.meta').write_text(json.dumps({'uuid':'folder', 'userData':{'isBundle':True,'bundleName':'feature'}}),encoding='utf-8')
            report = audit(root, True)
            self.assertEqual(report['errors'], [])
            self.assertEqual(report['scenes'][0]['files'],5)
            self.assertEqual(report['bundles']['feature']['files'],1)
            self.assertEqual(report['duplicates'][0]['extra_source_bytes'],len('same-pixels'))
            (root/'scenes/MainScene.scene').write_text('{}',encoding='utf-8')
            after = audit(root)
            self.assertEqual(after['scenes'][0]['files'],1)
            self.assertFalse(after['duplicate_scan'])

    def test_unknown_uuid_and_broken_atlas_are_not_unused_asset_proof(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            (root/'entry.scene').write_text(json.dumps({'__uuid__':'11111111-1111-1111-1111-111111111111'}),encoding='utf-8')
            (root/'bad.atlas').write_text('missing.png\nsize: 1,1\n',encoding='utf-8')
            report=audit(root)
            self.assertEqual(len(report['unresolved_uuids']),1)
            self.assertIn('missing atlas page',report['errors'][0]['error'])


class GovernanceTest(unittest.TestCase):
    """构造最小 Creator 工程，测试身份、静态依赖、包边界和授权粒度。"""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name) / "assets"
        self.root.mkdir()
        self.baseline = self.root.parent / "baseline.json"
        self.freeze([])
        self.ui = "bundles/module/store/ui"
        self.boot = "bundles/module/bootstrap/start.prefab"
        self.atlas = "bundles/module/common/ui/start"

    def put(self, name, data="", uid=None, **meta):
        path = self.root / name
        if not path.parent.exists():
            self.put(path.parent.relative_to(self.root).as_posix(), None)
        if data is None:
            path.mkdir()
        else:
            value = data if isinstance(data, str) else json.dumps(data)
            path.write_text(value, encoding="utf-8")
        if data == "" and name.lower().endswith(".png"):
            meta.setdefault("userData", {"rawWidth": 1, "rawHeight": 1})
        uid = uid or str(uuid.uuid4())
        Path(str(path) + ".meta").write_text(json.dumps({"uuid": uid, **meta}), encoding="utf-8")
        return uid

    def pac(self, folder, **changes):
        options = dict(maxWidth=1024, maxHeight=1024, padding=2, filterUnused=False,
                       allowRotation=False, contourBleed=True, paddingBleed=True,
                       removeTextureInBundle=True, removeImageInBundle=True, removeSpriteAtlasInBundle=True)
        return self.put(folder + "/Pack.pac", {"__type__": "cc.SpriteAtlas"},
                        importer="auto-atlas", userData={**options, **changes})

    def freeze(self, rows):
        entries = [dict(entry, wave="W4", reason="测试既有引用") for entry in rows]
        for entry in entries:
            entry.pop("baseline", None)
        self.baseline.write_text(json.dumps({"version": 1, "entries": entries}), encoding="utf-8")
        return entries

    def report(self):
        return resource_audit.check(self.root, self.baseline)

    def kinds(self, rule):
        return [row["kind"] for row in self.report()["findings"] if row["rule"] == rule and not row["baseline"]]

    def test_duplicate_main_and_child_are_distinct_from_a_valid_pair(self):
        uid = str(uuid.uuid4())
        subs = {"frame": {"uuid": uid + "@f9941"}}
        self.put("x.png", uid=uid, subMetas=subs)
        self.assertEqual([], self.report()["findings"])
        self.put("y.png", uid=uid.upper(), subMetas=subs)
        self.assertEqual(2, self.kinds("R01").count("duplicate-uuid"))
        self.put("z.png", subMetas={"frame": {}})
        self.assertIn("invalid-uuid", self.kinds("R01"))

    def test_meta_pairs_include_directories_and_case(self):
        (self.root / "icons").mkdir()
        (self.root / "lost.png").touch()
        (self.root / "gone.png.meta").write_text("{}")
        self.put("case.png")
        (self.root / "case.png.meta").rename(self.root / "CASE.png.meta")
        kinds = self.kinds("R01")
        self.assertIn("orphan-meta", kinds)
        self.assertGreaterEqual(kinds.count("missing-meta"), 2)
        self.assertIn("case-collision", kinds)
        # Windows 无法在同一目录实建仅大小写不同的两张图。
        self.assertEqual([("Aa.png", "aa.PNG")], list(resource_audit.case_collisions(["Aa.png", "aa.PNG"])))

    def test_pac_requires_cocos_declaration_and_packing_options(self):
        self.pac(self.ui)
        self.assertEqual([], self.report()["findings"])
        self.pac(self.ui, filterUnused=0)
        self.put("Broken.pac", {})
        self.assertEqual(2, self.kinds("R01").count("invalid-pac"))

    def test_animation_checks_exact_child_and_compressed_ids_only_for_real_assets(self):
        self.put("frame.png", uid="00000000-0000-0000-0000-000000000000",
                 subMetas={"frame": {"uuid": "00000000-0000-0000-0000-000000000000@f9941"}})
        local = str(uuid.uuid4())
        self.put("move.anim", [{"__uuid__": "00" + "A" * 20 + "@f9941"},
                               {"__uuid__": "57520716-48c8-4a19-8acf-41c9f8777fb0@f9941"},
                               {"localID": [local], "fileId": local, "_id": local, "__type__": local}])
        self.assertEqual([], self.report()["findings"])
        self.put("bad.anim", [{"__uuid__": "00" + "A" * 20 + "@absent"},
                              {"__uuid__": "57520716-48c8-4a19-8acf-41c9f8777fb0@fake"}])
        self.assertEqual(["dangling", "dangling"], self.kinds("R02"))

    def test_all_serialized_formats_and_meta_references(self):
        gone = str(uuid.uuid4())
        for ext in ["scene", "prefab", "mtl", "spriteatlas", "labelatlas", "json", "pac"]:
            self.put("bad." + ext, {"ref": {"__uuid__": gone}})
        self.put("icon.png", userData={"atlasUuid": gone})
        self.put("bad.anim", "{")
        self.assertEqual(8, self.kinds("R02").count("dangling"))
        self.assertIn("parse", self.kinds("R02"))

    def test_multi_page_dependencies_and_case_sensitive_page_names(self):
        self.put("hero.atlas", "hero.png\nsize: 1,1\nhead\n  xy: 0,1\n\nHero2.PNG\nsize: 1,1\n")
        self.put("font.fnt", 'common pages=2\npage id=0 file="A 0.png"\npage id=1 file="B.png"\n')
        self.put("hero.png")
        self.put("A 0.png")
        self.put("hero2.png")
        self.assertEqual(["missing-page", "missing-page"], self.kinds("R02"))
        self.put("hero.atlas", "hero.png\nsize: 1,1\n\nhero2.png\nsize: 1,1\n")
        self.put("B.png")
        self.assertEqual([], self.report()["findings"])

    def test_private_image_edge_is_frozen_by_slot_and_uuid(self):
        image = self.put(self.ui + "/coin.png")
        shared = self.put(self.atlas + "/shared.png")
        source = "bundles/module/bag/view.prefab"
        ref = {"__uuid__": image}
        uid = self.put(source, [ref, {"__uuid__": shared}])
        rows = self.report()["findings"]
        self.assertEqual(["private-image"], [row["kind"] for row in rows])
        self.assertEqual(self.ui + "/coin.png", rows[0]["target"])
        self.freeze(rows)
        self.assertEqual(1, self.report()["summary"]["baseline"])
        self.put(source, [ref, ref], uid)
        report = self.report()
        self.assertEqual(1, report["summary"]["new"])
        self.assertEqual(1, report["summary"]["baseline"])
        self.put(source, [ref])
        self.assertEqual(1, self.report()["summary"]["new"])
        self.put(source, [])
        self.assertEqual([], self.report()["findings"])
        self.assertEqual(1, len(self.report()["stale"]))

    def test_module_fx_and_icons_even_below_nested_folders(self):
        self.put(self.ui + "/fx", None)
        for key in ("hero", "skill", "head"):
            self.put(f"{self.ui}/new/{key}-icon_1.PNG")
        self.put("bundles/resources/icons/hero/hero-icon_1.png")
        self.assertCountEqual(["module-fx"] + ["ui-icon"] * 3, self.kinds("R04"))

    def test_shared_page_is_safe_when_every_member_is_reachable(self):
        self.pac(self.atlas)
        first = self.put(self.atlas + "/first.png")
        second = self.put(self.atlas + "/second.png")
        nested = self.put("nested.prefab", [{"__uuid__": second}])
        self.put(self.boot, [{"__uuid__": first}])
        self.put("scenes/MainScene.scene", [{"__uuid__": nested}])
        report = self.report()
        self.assertEqual([], report["findings"])
        self.assertEqual(1, len(report["startupPages"]))

    def test_one_unreachable_frame_blocks_an_otherwise_pure_page(self):
        self.pac(self.atlas)
        refs = [{"__uuid__": self.put(f"{self.atlas}/boot-{index}.png")} for index in range(7)]
        self.put(self.boot, refs)
        self.assertEqual([], self.kinds("R04"))
        self.put(self.atlas + "/business.png")
        self.assertEqual(["startup-page"], self.kinds("R04"))

    def test_direct_atlas_reference_does_not_imply_member_usage(self):
        pack = self.pac(self.atlas)
        self.put(self.atlas + "/business.png")
        self.put(self.boot, [{"__uuid__": pack}])
        self.assertEqual(["startup-page"], self.kinds("R04"))

    def test_page_debt_is_bound_to_transitive_source_and_every_member(self):
        self.pac(self.atlas)
        image = self.put(self.atlas + "/shared.png")
        self.put(self.atlas + "/unused.png")
        ref = {"__uuid__": image}
        nested = self.put("nested.prefab", [ref])
        self.put(self.boot, [{"__uuid__": nested}])
        self.assertEqual(["startup-page"], self.kinds("R04"))
        self.freeze(self.report()["findings"])
        self.assertEqual([], self.kinds("R04"))
        self.put("scenes/MainScene.scene", [{"__uuid__": nested}])
        self.assertIn("startup-page", self.kinds("R04"))
        self.freeze(self.report()["findings"])
        self.put(self.atlas + "/business.png")
        self.assertIn("startup-page", self.kinds("R04"))
        self.freeze(self.report()["findings"])
        self.put("nested.prefab", [ref, ref], nested)
        self.assertIn("startup-page", self.kinds("R04"))

    def test_no_overlapping_atlases_or_effect_parent_packs(self):
        effects = "bundles/resources/effects"
        self.pac(effects + "/battle/skill/fire")
        self.assertEqual([], self.report()["findings"])
        for suffix in ("", "/battle", "/battle/skill", "/ui", "/common", "/shader"):
            self.pac(effects + suffix)
        self.pac(effects + "/ui/shop")
        self.put(effects + "/ui/shop/popup/a.png")
        kinds = self.kinds("R05")
        self.assertEqual(7, kinds.count("effects-parent"))
        self.assertIn("overlap", kinds)

    def test_tiled_and_material_only_for_atlas_frames(self):
        self.pac(self.ui)
        ref = {"__uuid__": self.put(self.ui + "/button.png")}
        material = {"__uuid__": self.put("shader.mtl", {})}
        loose = {"__uuid__": self.put("loose.png")}
        self.put("view.prefab", [{"__type__": "cc.Sprite", "_spriteFrame": ref, "_type": 1},
                                 {"__type__": "cc.Sprite", "_spriteFrame": loose, "_type": 2}])
        self.assertEqual([], self.report()["findings"])
        self.put("view.prefab", [{"__type__": "cc.Sprite", "_spriteFrame": ref, "_type": 2},
                                 {"__type__": "cc.Sprite", "_spriteFrame": ref, "_customMaterial": material}])
        self.assertCountEqual(["tiled", "custom-material"], self.kinds("R05"))

    def test_uv_identified_by_path_and_moved_uuid(self):
        self.pac("bundles/module/commerce/ui")
        for key in (200, 201, 203, 204):
            self.put(f"bundles/module/commerce/ui/trigger-gift/back-{key}.png")
        self.pac(self.ui)
        self.put(self.ui + "/renamed.png", uid="321fbcb1-aa55-485b-9130-c85b23017855")
        self.assertEqual(5, self.kinds("R05").count("uv"))

    def test_spine_and_font_pages_and_oversized_images_are_excluded(self):
        self.pac(self.ui)
        self.put("pages.atlas", self.ui + "/animation.png\nsize: 1,1\n")
        self.put("font.fnt", f'page id=0 file="{self.ui}/font.png"')
        for name in ("animation", "font"):
            self.put(f"{self.ui}/{name}.png")
        for width, height in [(640, 960), (2049, 1)]:
            self.put(f"{self.ui}/image{width}.png", subMetas={"frame": {
                "uuid": str(uuid.uuid4()), "userData": {"rawWidth": width, "rawHeight": height}}})
        self.assertCountEqual(["spine-page", "font-page", "oversize", "oversize"], self.kinds("R05"))

    def test_cannot_freeze_wildcards_whole_directories_or_unrelated_rules(self):
        self.put(self.ui + "/hero-icon_4.png")
        row, = self.report()["findings"]
        for changes in [{"source": self.ui + "/*"}, {"source": self.ui}, {"source": "../image.png"},
                        {"target": "**"}, {"rule": "R01"}, {"kind": "fake"}, {"fingerprint": "any"}]:
            with self.subTest(changes):
                self.freeze([{**row, **changes}])
                self.assertIn("invalid-baseline", self.kinds("R06"))
                self.assertIn("ui-icon", self.kinds("R04"))
        self.freeze([row, row])
        self.assertIn("invalid-baseline", self.kinds("R06"))
        self.baseline.write_text("null")
        self.assertIn("invalid-baseline", self.kinds("R06"))

    def test_single_line_xml_json_and_text_font_pages(self):
        self.put("a.png")
        self.put("a.fnt", '<font><common pages="1"/><pages><page id="0" file="a.png"/></pages></font>')
        self.put("b.fnt", {"pages": ["a.png"]})
        self.put("c.fnt", 'page id=0 file="a.png"')
        self.assertEqual([], self.report()["findings"])
        self.put("a.fnt", '<font><pages><page id="0" file="a.png"/><page id="1" file="gone.png"/></pages></font>')
        self.put("b.fnt", {"pages": ["gone2.png"]})
        self.assertCountEqual(["gone.png", "gone2.png"], [item["target"] for item in self.report()["findings"]])

    def test_image_with_no_import_or_readable_size_fails_closed(self):
        self.pac(self.ui)
        self.put(self.ui + "/bad.png", "broken")
        self.assertEqual(["unknown-size"], self.kinds("R05"))

    def test_serialized_meta_asset_list_and_db_uri_are_closed(self):
        self.put("a.png", userData={"bundleFilterConfig": [{"assets": [str(uuid.uuid4())]}]})
        self.put("ref.png", userData={"imageUuidOrDatabaseUri": "db://assets/a.png"})
        self.assertEqual(["dangling"], self.kinds("R02"))
        self.put("ref.png", userData={"imageUuidOrDatabaseUri": "db://assets/missing.png"})
        self.assertEqual(["dangling", "dangling"], self.kinds("R02"))

    def test_tiled_frame_in_nested_prefab_overrides(self):
        self.pac(self.ui)
        ref = {"__uuid__": self.put(self.ui + "/button.png")}
        def override(field, value, target):
            return {"__type__": "CCPropertyOverrideInfo", "targetInfo": {"__id__": target},
                    "propertyPath": [field], "value": value}
        self.put("view.prefab", [{"localID": ["item", "image"]}, {"localID": ["item", "image"]},
                                 override("_spriteFrame", ref, 0), override("_type", 2, 1)])
        self.assertEqual(["tiled"], self.kinds("R05"))

    def test_orphan_meta_cannot_satisfy_a_reference(self):
        uid = self.put("lost.png")
        (self.root / "lost.png").unlink()
        self.put("animated.anim", {"__uuid__": uid})
        self.assertEqual(["orphan-meta"], self.kinds("R01"))
        self.assertEqual(["dangling"], self.kinds("R02"))

    def test_bootstrap_bundle_meta_reaches_atlas_member(self):
        self.pac(self.atlas)
        image = self.put(self.atlas + "/shared.png")
        self.put(self.atlas + "/unused.png")
        self.put("bundles/module/bootstrap", None, userData={"bundleFilterConfig": [{"assets": [image]}]})
        self.assertEqual(["startup-page"], self.kinds("R04"))

    def test_builtin_unlit_effect_is_not_a_dangling_asset(self):
        self.put("text.mtl", {"_effectAsset": {"__uuid__": "a3cd009f-0ab0-420d-9278-b9fdab939bbc"}})
        self.assertEqual([], self.report()["findings"])

    def test_invalid_baseline_version_cannot_impersonate_a_revision(self):
        self.baseline.write_text('{"version": true, "entries": []}')
        self.assertEqual(["invalid-baseline"], self.kinds("R06"))

    def test_2048_skill_sequence_is_not_a_background_but_other_images_still_are(self):
        folder = "bundles/resources/effects/battle/skill/skill-104050203"
        self.pac(folder, maxWidth=2048, maxHeight=2048)
        size = {"rawWidth": 750, "rawHeight": 700}
        first = self.put(folder + "/skill-104050203_0.png", userData=size)
        self.assertEqual(["oversize"], self.kinds("R05"))
        self.put(folder + "/skill-104050203_1.png", userData=size)
        self.assertEqual([], self.report()["findings"])
        other = ["bg.png", "skill-77_2.png", "skill-104050203_2.jpg", "skill-104050203_title.png"]
        for name in other:
            self.put(folder + "/" + name, userData=size)
        self.assertCountEqual([folder + "/" + name for name in other],
                              [row["source"] for row in self.report()["findings"] if row["kind"] == "oversize"])
        self.put("view.prefab", [{"__type__": "cc.Sprite", "_type": 2, "_spriteFrame": {"__uuid__": first}}])
        self.assertIn("tiled", self.kinds("R05"))
        self.pac(folder)
        self.assertEqual(6, self.kinds("R05").count("oversize"))

    def test_skill_area_rule_requires_exact_leaf_and_keeps_long_edge_and_fit_limits(self):
        for path in ("battle/skill/skill-77", "ui/skill-77", "battle/skill/status/skill-77"):
            folder = "bundles/resources/effects/" + path
            self.pac(folder, maxWidth=2048, maxHeight=2048)
            for i, width in enumerate((750, 750, 1024, 2049)):
                self.put(f"{folder}/skill-77_{i}.png", userData={"rawWidth": width, "rawHeight": 700})
        self.assertEqual(10, self.kinds("R05").count("oversize"))
        self.put("bundles/resources/effects/battle/skill/skill-77/nonleaf", None)
        errors = self.kinds("R05")
        self.assertIn("effects-parent", errors)
        self.assertEqual(12, errors.count("oversize"))

    def test_check_cli_json_and_exit_codes(self):
        report = self.root.parent / "report.json"
        command = [sys.executable, "-B", resource_audit.__file__, "--check", "--assets", str(self.root),
                   "--baseline", str(self.baseline), "--json", str(report)]
        self.put("ok.json", {})
        self.assertEqual(0, subprocess.run(command, capture_output=True).returncode)
        self.put("bad.json", {"__uuid__": str(uuid.uuid4())})
        self.assertEqual(1, subprocess.run(command, capture_output=True).returncode)
        self.assertEqual("R02", json.loads(report.read_text(encoding="utf-8"))["findings"][0]["rule"])


if __name__ == '__main__': unittest.main()
