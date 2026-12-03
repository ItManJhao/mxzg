"""校验人工 Prefab 签收的字节边界及单节点渲染器约定。"""
import hashlib
import json
import unittest
from unittest.mock import patch

import audit_prefabs
from audit_prefabs import check_node_ui_renderers, report_fingerprints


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
                self.assertIsNone(check_node_ui_renderers('Fixture.prefab', b'fixture', node, components))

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
                    check_node_ui_renderers('Fixture.prefab', b'fixture', 'Badge', components)
                self.assertIn("Fixture.prefab：节点 'Badge' 含多个 UIRenderer", str(found.exception))
                self.assertIn(', '.join(types), str(found.exception))

    def test_historical_warning_requires_same_path_node_and_normalized_bytes(self):
        source = b'first\nsecond\n'
        fingerprint = hashlib.sha256(source).hexdigest()
        path = audit_prefabs.LEGACY_UI_RENDERER_PATH
        components = [{'__type__': 'cc.Sprite'}, {'__type__': 'cc.Label'}]
        with patch.object(audit_prefabs, 'LEGACY_UI_RENDERER_SHA256', fingerprint):
            for current in (source, source.replace(b'\n', b'\r\n')):
                warning = check_node_ui_renderers(path, current, 'CurrentBadge', components)
                self.assertIn('历史残留', warning)
            for other_path, other_source, other_name, other_components in (
                ('NewView.prefab', source, 'CurrentBadge', components),
                (path, source + b'extra\n', 'CurrentBadge', components),
                (path, source, 'NewBadge', components),
                (path, source, 'CurrentBadge', [*components, {'__type__': 'cc.Sprite'}]),
            ):
                with self.subTest(path=other_path, source=other_source, node=other_name), self.assertRaises(AssertionError):
                    check_node_ui_renderers(other_path, other_source, other_name, other_components)


if __name__ == '__main__':
    unittest.main()
