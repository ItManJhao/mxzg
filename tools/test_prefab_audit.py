"""校验人工 Prefab 签收的字节边界、单节点渲染器及 ScrollView 字段约定。"""
import hashlib
import json
import unittest

from audit_prefabs import ROOT, check_node_ui_renderers, check_scroll_view_fields, class_id, read, report_fingerprints


class AcceptanceFingerprintTest(unittest.TestCase):
    """保护跨平台文本检出，同时拒绝真正的Prefab文本和内容变化。"""

    def test_report_is_stable_across_checkouts_and_preserves_manual_sha(self):
        """已签与未签资源在两种检出下报告一致，人工签收的原 SHA 始终独立校验。"""
        lf = b'{\n    "opacity": 255\n}\n'
        crlf = lf.replace(b'\n', b'\r\n')
        canonical = hashlib.sha256(lf).hexdigest()
        signed_crlf = hashlib.sha256(crlf).hexdigest()
        for current in (lf, crlf):
            with self.subTest(current=current):
                for recorded in (None, canonical):
                    self.assertEqual(report_fingerprints(current, recorded, 'Fixture.prefab'), {'sha256': canonical})
                self.assertEqual(report_fingerprints(current, signed_crlf, 'Fixture.prefab'), {
                    'sha256': canonical,
                    'acceptanceFingerprintDifference': {
                        'difference': '仅CRLF/LF差异',
                        'recordedSha256': signed_crlf,
                        'normalizedLfSha256': canonical,
                    },
                })

    def test_content_format_bom_and_lone_cr_changes_are_rejected(self):
        """值、缩进、BOM、结尾空行和孤立CR不是换行制式转换，不能冒用旧签收。"""
        original = b'{\n    "opacity": 255\n}\n'
        changed = [
            original.replace(b'255', b'254'),
            original.replace(b'    ', b'  '),
            b'\xef\xbb\xbf' + original,
            original + b'\n',
            original.replace(b'\n', b'\r'),
            original.replace(b'\n', b'\r\r\n'),
        ]
        for signed in (original, original.replace(b'\n', b'\r\n')):
            recorded = hashlib.sha256(signed).hexdigest()
            for source in changed:
                with self.subTest(signed=signed, source=source), self.assertRaisesRegex(AssertionError, '须重新核对'):
                    report_fingerprints(source, recorded, 'Fixture.prefab')

    def test_registered_rename_preserves_signature_for_asset_and_root_only(self):
        """有记录的名称迁移可还原原签收，额外的节点名称或显示内容变化必须报错。"""
        records = [
            {'_name': 'OldView', 'data': {'__id__': 1}},
            {'_name': 'OldView', 'opacity': 255},
            {'_name': 'Child', 'active': True},
        ]
        original = json.dumps(records, indent=2).encode()
        recorded = hashlib.sha256(original).hexdigest()
        current = original.replace(b'OldView', b'NewView')
        fields = report_fingerprints(current.replace(b'\n', b'\r\n'), recorded, 'NewView.prefab', 'OldView')
        self.assertEqual(fields['sha256'], hashlib.sha256(current).hexdigest())
        self.assertEqual(fields['acceptanceFingerprintDifference']['recordedSha256'], recorded)
        self.assertEqual(fields['acceptanceFingerprintDifference']['recordedPrefabName'], 'OldView')
        for changed in (current.replace(b'Child', b'NewView'), current.replace(b'255', b'254')):
            with self.subTest(changed=changed), self.assertRaisesRegex(AssertionError, '须重新核对'):
                report_fingerprints(changed, recorded, 'NewView.prefab', 'OldView')


class SingleUIRendererTest(unittest.TestCase):
    """保持父子节点各自渲染，禁止同节点的新旧渲染组件混挂。"""

    def test_parent_sprite_child_label_and_auxiliary_components_pass(self):
        for node, types in (
            ('Badge', ('cc.UITransform', 'cc.Sprite', 'cc.Button')),
            ('BadgeLabel', ('cc.UITransform', 'cc.Label', 'cc.LabelOutline')),
        ):
            with self.subTest(node=node):
                components = [{'__type__': name} for name in types]
                self.assertIsNone(check_node_ui_renderers('Fixture.prefab', node, components))

    def test_multiple_renderers_fail_even_when_disabled_or_same_type(self):
        for types in (
            ('cc.Sprite', 'cc.Label'),
            ('cc.SpriteComponent', 'cc.RichTextComponent'),
            ('cc.RichText', 'cc.Graphics'),
            ('cc.GraphicsComponent', 'sp.Skeleton'),
            ('cc.ParticleSystem2D', 'dragonBones.ArmatureDisplay'),
            ('cc.Sprite', 'cc.Sprite'),
        ):
            with self.subTest(types=types):
                components = [{'__type__': name, '_enabled': False} for name in types]
                with self.assertRaises(AssertionError) as found:
                    check_node_ui_renderers('Fixture.prefab', 'Badge', components)
                self.assertIn("Fixture.prefab：节点 'Badge' 含多个 UIRenderer", str(found.exception))
                self.assertIn(', '.join(types), str(found.exception))

    def test_current_badge_rejects_reintroduced_parent_label(self):
        path = 'client/assets/bundles/module/hero/prefabs/FormationMatrixCellView.prefab'
        components = [{'__type__': 'cc.Sprite'}, {'__type__': 'cc.Label'}]
        with self.assertRaisesRegex(AssertionError, 'CurrentBadge.*多个 UIRenderer'):
            check_node_ui_renderers(path, 'CurrentBadge', components)


class ScrollViewFieldsTest(unittest.TestCase):
    """Creator 序列化使用公有参数字段，内容和滚动条仍保留原字段。"""

    def test_accepts_creator_scroll_view_fields(self):
        component = dict(horizontal=True, vertical=False, elastic=False, inertia=True, brake=0.75,
                         bounceDuration=0.23, cancelInnerEvents=True, _content={'__id__': 2},
                         _horizontalScrollBar=None, _verticalScrollBar=None)
        self.assertIsNone(check_scroll_view_fields('Fixture.prefab', 'TabsScroll', component))

    def test_rejects_each_legacy_field_even_when_standard_field_exists(self):
        for field in ('_horizontal', '_vertical', '_elastic', '_inertia', '_brake',
                      '_bounceDuration', '_cancelInnerEvents'):
            with self.subTest(field=field):
                component = {field: False, field[1:]: False}
                with self.assertRaisesRegex(AssertionError, rf"Fixture\.prefab.*TabsScroll.*{field}"):
                    check_scroll_view_fields('Fixture.prefab', 'TabsScroll', component)


class ProgressButtonLayoutTest(unittest.TestCase):
    """从真实 Prefab 比较返回按钮资源、标签和文字安全区。"""

    @staticmethod
    def prefab(module, name):
        return read(ROOT / 'client/assets/bundles/module' / module / 'prefabs' / (name + '.prefab'))

    @staticmethod
    def node(rows, name):
        return next(row for row in rows if row['__type__'] == 'cc.Node' and row['_name'] == name)

    @staticmethod
    def component(rows, node, name):
        return next(rows[ref['__id__']] for ref in node['_components'] if rows[ref['__id__']]['__type__'] == name)

    def check_caption(self, rows, host, caption):
        width = self.component(rows, host, 'cc.UITransform')['_contentSize']['width']
        cap_size = self.component(rows, caption, 'cc.UITransform')['_contentSize']
        self.assertTrue(caption['_active'])
        self.assertGreater(cap_size['width'], 0)
        self.assertGreater(cap_size['height'], 0)
        self.assertGreaterEqual((width - cap_size['width']) / 2 - abs(caption['_lpos']['x']), 14)
        label = self.component(rows, caption, 'cc.Label')
        self.assertEqual(label['_overflow'], 2)
        uuid = read(ROOT / 'client/assets/scripts/kernel/framework/ui/I18nText.ts.meta')['uuid']
        i18n = self.component(rows, caption, class_id(uuid))
        self.assertTrue(i18n['shrink'])
        return label, i18n

    def test_progress_back_buttons_use_smith_blue_background_and_outline(self):
        smith = self.prefab('smith', 'SmithView')
        expected = self.component(smith, self.node(smith, 'BackButton'), 'cc.Sprite')['_spriteFrame']
        for module, name in (('tower', 'TowerView'), ('dreamland', 'DreamlandView'), ('rainbow', 'RainbowView')):
            with self.subTest(name=name):
                rows = self.prefab(module, name)
                host = self.node(rows, 'BackButton')
                self.assertEqual(self.component(rows, host, 'cc.Sprite')['_spriteFrame'], expected)
                caption = self.node(rows, 'BackCaption')
                self.assertIs(rows[caption['_parent']['__id__']], host)
                self.assertTrue(self.component(rows, host, 'cc.Button')['_interactable'])
                label, i18n = self.check_caption(rows, host, caption)
                self.assertTrue(label['_enableOutline'])
                self.assertEqual(tuple(label['_color'][channel] for channel in 'rgb'), (255, 255, 255))
                self.assertEqual(i18n['langKey'], 'shop.back')

    def test_dreamland_primary_captions_clear_button_frames(self):
        rows = self.prefab('dreamland', 'DreamlandView')
        for name in ('FriendSupportButton', 'ChallengeButton'):
            with self.subTest(name=name):
                host = self.node(rows, name)
                caption = next(rows[ref['__id__']] for ref in host['_children'] if rows[ref['__id__']]['_name'] == 'Text')
                self.check_caption(rows, host, caption)


if __name__ == '__main__':
    unittest.main()
