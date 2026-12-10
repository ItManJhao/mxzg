"""审查所有保留 Prefab（包含 Bundle）的结构与绑定，合并文件指纹对应的人工视觉证据。只读源资源，不代签 Inspector。"""
import hashlib
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'client/tools'))
from check_citychrome_shell_id import class_id


# Creator 3.8.8 的 UI 渲染类及引擎注册的旧 ID。富文本虽以子 Label 渲染，
# 项目也要求单独节点，避免依赖混挂时的绘制与布局顺序。
LEGACY_BACK_UUID = "627c36cc-c74d-4119-ae02-3071a3fc92b0"


UI_RENDERER_TYPES = frozenset({
    'cc.UIRenderer', 'cc.RenderComponent', 'cc.Renderable2D',
    'cc.Sprite', 'cc.SpriteComponent', 'cc.Label', 'cc.LabelComponent',
    'cc.RichText', 'cc.RichTextComponent', 'cc.Graphics', 'cc.GraphicsComponent',
    'cc.UIStaticBatch', 'cc.UIStaticBatchComponent', 'cc.MotionStreak',
    'cc.ParticleSystem2D', 'cc.TiledLayer', 'sp.Skeleton', 'dragonBones.ArmatureDisplay',
})


# Creator 3.8.8 用公有字段序列化滚动参数，内容与滚动条仍使用带下划线的字段。
SCROLL_VIEW_LEGACY_FIELDS = frozenset({
    '_horizontal', '_vertical', '_elastic', '_inertia', '_brake', '_bounceDuration', '_cancelInnerEvents',
})


def read(path):
    """读取 Creator JSON，兼容编辑器写出的 UTF-8 BOM。"""
    return json.loads(path.read_text(encoding='utf-8-sig'))


def restore_prefab_names(source, resource, previous_name):
    """仅恢复资源和根节点名称的序列化字节，且拒绝同名的其他字段或节点。"""
    name = Path(resource).stem
    current = json.dumps(name, ensure_ascii=False).encode('utf-8')
    previous = json.dumps(previous_name, ensure_ascii=False).encode('utf-8')
    field = b'\n    "_name": '
    restored = source.replace(field + current + b',', field + previous + b',')
    data = json.loads(source)
    asset = data[0]
    root = data[asset['data']['__id__']]
    assert asset['_name'] == root['_name'] == name, (resource, '资源或根节点名称变化，须重新核对')
    asset['_name'] = root['_name'] = previous_name
    assert json.loads(restored) == data, (resource, '包含资源和根节点以外的名称变化，须重新核对')
    return restored


def matches_fingerprint(source, recorded_sha256):
    """原始字节或纯CRLF/LF转换可命中人工签收；孤立CR须与原签收逐字节一致。"""
    if hashlib.sha256(source).hexdigest() == recorded_sha256:
        return True
    normalized = source.replace(b'\r\n', b'\n')
    return b'\r' not in normalized and recorded_sha256 in (
        hashlib.sha256(normalized).hexdigest(),
        hashlib.sha256(normalized.replace(b'\n', b'\r\n')).hexdigest(),
    )


def report_fingerprints(source, recorded_sha256, resource, previous_name=None):
    """报告按 Git 的 LF 文本记录指纹，另行核对并原样保留人工签收的 SHA。

    未签收的资源只生成来源指纹。已签收字节可经 CRLF/LF 等价校验。
    若有明确迁移记录，可还原资源和根节点名称核对旧签收。其他内容仍须匹配。
    """
    normalized = source.replace(b'\r\n', b'\n')
    normalized_sha256 = hashlib.sha256(normalized).hexdigest()
    fields = {'sha256': normalized_sha256}
    if recorded_sha256 is None:
        return fields
    if not matches_fingerprint(source, recorded_sha256):
        assert previous_name and matches_fingerprint(restore_prefab_names(source, resource, previous_name), recorded_sha256), (
            resource, '人工验收记录对应旧 Prefab，须重新核对')
        fields['acceptanceFingerprintDifference'] = {
            'difference': '仅资源和根节点改名，允许CRLF/LF差异',
            'recordedPrefabName': previous_name,
            'recordedSha256': recorded_sha256,
            'normalizedLfSha256': normalized_sha256,
        }
        return fields
    if recorded_sha256 != normalized_sha256:
        fields['acceptanceFingerprintDifference'] = {
            'difference': '仅CRLF/LF差异',
            'recordedSha256': recorded_sha256,
            'normalizedLfSha256': normalized_sha256,
        }
    return fields


def check_node_ui_renderers(resource, name, components):
    """同一节点只能挂接一个渲染器；装饰与文本应放在不同节点。"""
    renderers = tuple(item['__type__'] for item in components if item.get('__type__') in UI_RENDERER_TYPES)
    if len(renderers) > 1:
        raise AssertionError(f'{resource}：节点 {name!r} 含多个 UIRenderer（{", ".join(renderers)}）')


def check_scroll_view_fields(resource, name, component):
    """拒绝引擎反序列化时会忽略的滚动参数，附带 Prefab 和节点名。"""
    invalid = sorted(SCROLL_VIEW_LEGACY_FIELDS.intersection(component))
    if invalid:
        raise AssertionError(f'{resource}：节点 {name!r} 的 ScrollView 含非法序列化字段（{", ".join(invalid)}）')


def check_repaired_panels(data, name):
    """检查已修复窗口的内容包含与文字分栏，阻止父坐标错位、自动扩宽再次造成遮挡。"""
    if name not in ('BattleEditLayer', 'HeroInfoUpgradeLayer', 'UpgradeSuccessLayer',
                    'MailInfoLayer', 'ItemSelectLayer', 'FriendSearchView'):
        return
    root_id = data[0]['data']['__id__']

    def bounds(node):
        """把现有 UITransform 的矩形换算到根局部坐标，仅用于静态断言，不修改资源。"""
        ui = next(data[c['__id__']] for c in node['_components'] if data[c['__id__']]['__type__'] == 'cc.UITransform')
        size, anchor = ui['_contentSize'], ui['_anchorPoint']
        box = [-anchor['x'] * size['width'], -anchor['y'] * size['height'],
               (1 - anchor['x']) * size['width'], (1 - anchor['y']) * size['height']]
        while node is not data[root_id]:
            for i, axis in enumerate(('x', 'y', 'x', 'y')):
                box[i] = box[i] * node['_lscale'][axis] + node['_lpos'][axis]
            node = data[node['_parent']['__id__']]
        return box

    def separate(a, b):
        """判断两个正向轴对齐矩形没有互相覆盖，边缘相接允许。"""
        return a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1]

    nodes = [n for n in data if n.get('__type__') == 'cc.Node']
    if name == 'FriendSearchView':
        frame = next(n for n in nodes if n['_name'] == 'SearchField')
        editor = next(c for c in data if c.get('__type__') == 'cc.EditBox')
        left, bottom, right, top = bounds(frame)
        for label_field in ('_textLabel', '_placeholderLabel'):
            node = data[data[editor[label_field]['__id__']]['node']['__id__']]
            transform = next(data[c['__id__']] for c in node['_components']
                             if data[c['__id__']]['__type__'] == 'cc.UITransform')
            anchor = transform['_anchorPoint']
            # EditBox 按左上角重算布局，文本还需给底图左侧的放大镜留出空间。
            assert (anchor['x'], anchor['y']) == (0, 1), (name, label_field, '输入文字必须使用左上锚点')
            x1, y1, x2, y2 = bounds(node)
            assert left + 40 <= x1 and bottom <= y1 and x2 <= right and y2 <= top, (name, label_field, '输入文字超出底板')
        return
    if name == 'MailInfoLayer':
        box = bounds(next(n for n in nodes if n['_name'] == 'spr_bg'))
        root = data[root_id]
        assert (box[2] - box[0]) * root['_lscale']['x'] <= 576, (name, '底板实际宽度超出窄屏，不能只检查根尺寸')
        assert math.isclose(root['_lpos']['x'] + (box[0] + box[2]) / 2 * root['_lscale']['x'], 0), (name, '缩放后底板偏离中心')
        return
    if name == 'ItemSelectLayer':
        price = next(n for n in nodes if n['_name'] == 'node_price')
        children = [data[c['__id__']] for c in price['_children']]
        background = bounds(next(n for n in children if n['_name'] == 'CCScale9Sprite_1'))
        boxes = [bounds(next(n for n in children if n['_name'] == key)) for key in ('spr_res_need', 'lbl_res_need')]
        assert separate(*boxes), (name, '价格图标与数字重叠')
        for box in boxes:
            assert box[0] >= background[0] and box[1] >= background[1] and box[2] <= background[2] and box[3] <= background[3], (name, '价格内容越出底条')
        label_node = next(n for n in children if n['_name'] == 'lbl_res_need')
        label = next(data[c['__id__']] for c in label_node['_components'] if data[c['__id__']]['__type__'] == 'cc.Label')
        assert label['_overflow'] == 2, (name, '长价格必须限制在固定列宽')
        return
    if name == 'BattleEditLayer':
        background = bounds(next(n for n in nodes if n['_name'] == 'spr_bg'))
        parts = [bounds(next(n for n in nodes if n['_name'] == key))
                 for key in ('spr_send1', 'btn_send', 'UIMenuItemLabel_1', 'btn_close')]
        for box in parts:
            assert box[0] >= background[0] and box[1] >= background[1] and box[2] <= background[2] and box[3] <= background[3], (name, '内容或按钮越出底板')
        # 右上角关闭按钮可叠在底板装饰边缘；正文不能覆盖底部发送/清除操作区。
        assert all(separate(a, b) for i, a in enumerate(parts[:3]) for b in parts[i + 1:3]), (name, '内容和底部按钮互相覆盖')
        return
    skill = next(n for n in nodes if n['_name'] == 'skill_node')
    skill_box = bounds(data[skill['_children'][0]['__id__']])
    for row in nodes:
        children = [data[c['__id__']] for c in row['_children']]
        labels = [n for n in children if n['_name'].startswith('lbl_')]
        if not any(n['_name'].startswith('lbl_pre_') for n in labels):
            continue
        boxes = [bounds(n) for n in labels]
        assert all(separate(box, skill_box) for box in boxes), (name, '属性文字侵入技能区')
        assert all(separate(a, b) for i, a in enumerate(boxes) for b in boxes[i + 1:]), (name, '属性列互相覆盖')
        for node in labels:
            label = next(data[c['__id__']] for c in node['_components'] if data[c['__id__']]['__type__'] == 'cc.Label')
            assert label['_overflow'] == 2 and not label['_enableWrapText'], (name, '数字列必须按固定宽度缩小，不能自动扩宽')


def audit():
    """逐项审查并输出稳定报告；不把序列化检查等同于画面验收。"""
    assets = ROOT / 'client/assets'
    acceptance = read(ROOT / 'config/prefab-acceptance.json')['entries']
    accepted_paths = set()
    known_uuids = set()

    def collect_uuids(value):
        """收集主资源和子资源 UUID，精确检查 Prefab 序列化资源引用。"""
        if isinstance(value, dict):
            if isinstance(value.get('uuid'), str):
                known_uuids.add(value['uuid'])
            for item in value.values():
                collect_uuids(item)
        elif isinstance(value, list):
            for item in value:
                collect_uuids(item)
    for meta in assets.rglob('*.meta'):
        collect_uuids(read(meta))
    scripts = {}
    for meta in assets.rglob('*.ts.meta'):
        source = meta.with_suffix('').read_text(encoding='utf-8-sig')
        match = re.search(r'@ccclass\(["\']([^"\']+)', source)
        if match:
            scripts[class_id(read(meta)['uuid'])] = match[1]
    changes = {row['path']: row for row in read(ROOT / 'config/prefab-layout-changes.json')}
    renames = {row['to']: row for row in read(ROOT / 'config/prefab-renames.json')}
    report = []
    for file in sorted(assets.rglob('*.prefab'), key=lambda path: path.relative_to(assets).as_posix()):
        source = file.read_bytes()
        data = json.loads(source.decode('utf-8-sig'))
        check_repaired_panels(data, file.stem)
        root_id = data[0]['data']['__id__']
        root = data[root_id]
        rel = file.relative_to(ROOT).as_posix()
        rename = renames.get(rel, {})
        assert root['_name'] == file.stem, (rel, '根节点名与资源名不同')
        uuid = read(Path(str(file) + '.meta'))['uuid']
        assert uuid, rel
        if rename:
            assert uuid == rename['uuid'], (rel, '重命名 UUID 变化')
        counts = {key: 0 for key in ['Widget', 'Layout', 'Mask', 'ScrollView', 'Animation', 'PrefabInstance']}
        anchors, roots, scrolls, warnings = [], [], [], []

        def refs(value):
            """检查所有局部引用索引，包含嵌套 Prefab 与动画组件引用。"""
            if isinstance(value, dict):
                if '__uuid__' in value:
                    assert value['__uuid__'].split('@', 1)[0] != LEGACY_BACK_UUID, (rel, '返回按钮必须使用无字蓝底与语种标签')
                    assert value['__uuid__'] in known_uuids, (rel, '资源 UUID 不存在', value['__uuid__'])
                if '__id__' in value:
                    assert isinstance(value['__id__'], int) and 0 <= value['__id__'] < len(data), (rel, value)
                for item in value.values():
                    refs(item)
            elif isinstance(value, list):
                for item in value:
                    refs(item)
        refs(data)
        for index, item in enumerate(data):
            kind = item.get('__type__', '')
            short = kind.replace('cc.', '') if isinstance(kind, str) else ''
            if short in counts:
                counts[short] += 1
            if kind == 'cc.Node':
                for field in ['_lpos', '_lscale', '_lrot']:
                    for key, value in item.get(field, {}).items():
                        if key != '__type__':
                            assert isinstance(value, (int, float)) and math.isfinite(value), (rel, index, field)
                mounted = [data[comp['__id__']] for comp in item.get('_components', [])]
                for comp in mounted:
                    assert comp.get('node', {}).get('__id__') == index, (rel, index, '组件归属错误')
                check_node_ui_renderers(rel, item.get('_name', ''), mounted)
            if kind == 'cc.UITransform':
                size, anchor = item['_contentSize'], item['_anchorPoint']
                assert size['width'] >= 0 and size['height'] >= 0, (rel, index, '负尺寸')
                node = data[item['node']['__id__']]
                if anchor['x'] != 0.5 or anchor['y'] != 0.5:
                    anchors.append({'node': node['_name'], 'anchor': [anchor['x'], anchor['y']]})
            if kind == 'cc.ScrollView' or scripts.get(kind) == 'SuperScroll':
                check_scroll_view_fields(rel, data[item['node']['__id__']]['_name'], item)
            if kind == 'cc.ScrollView':
                content = item.get('_content') or item.get('content')
                scrolls.append({'node': data[item['node']['__id__']]['_name'], 'content': content})
                if content:
                    assert data[content['__id__']]['__type__'] == 'cc.Node', (rel, 'ScrollView content 非节点')
                else:
                    warnings.append('组合资源 ScrollView 未绑定 content；开放业务前须绑定并实际滚动验收')
        components = [data[c['__id__']] for c in root.get('_components', [])]
        classes = [scripts[c['__type__']] for c in components if c['__type__'] in scripts]
        views = [name for name in classes if name.endswith('View')]
        serialized_class = rename.get('serializedClass')
        if views or serialized_class:
            # 进化目录仅缩放头像格，复用名册格的交互及星级绑定。
            expected_view = ('HeroIconCellView' if file.stem == 'HeroEvolutionCatalogCell'
                             else serialized_class or file.stem)
            assert expected_view in views, (rel, classes, '界面资源与实际类不一致')
        ui = next((c for c in components if c['__type__'] == 'cc.UITransform'), None)
        assert ui is not None, (rel, '根缺少 UITransform')
        if file.stem in ('ChapterRewardLayer', 'ChapterPreviewLayer',
                         'HeroSuggestLayer', 'MailLayer', 'SettingLayer', 'QuickBattleLayer'):
            # 360×800 在当前固定高度策略下可见宽度为 576；静态缩放必须连同根原点一起校验。
            size, scale, anchor = ui['_contentSize'], root['_lscale'], ui['_anchorPoint']
            assert size['width'] * scale['x'] <= 576, (rel, '窄屏宽度裁切')
            for axis, dimension in [('x', 'width'), ('y', 'height')]:
                expected = (anchor[axis] - 0.5) * size[dimension] * scale[axis]
                assert math.isclose(root['_lpos'][axis], expected), (rel, '缩放后根位置未居中')
        if file.stem == 'BattleDetailLayer':
            # 统计页根负责全屏遮罩，旧600×750主体独立适配；不能再按旧根整体缩放断言。
            view = next(c for c in components if 'attackerList' in c and 'defenderList' in c)
            panel = data[view['panel']['__id__']]
            assert panel['_name'] == 'StatisticsPanel'
            assert math.isclose(panel['_lpos']['x'], -300 * panel['_lscale']['x'])
            assert math.isclose(panel['_lpos']['y'], -375 * panel['_lscale']['y'])
            assert 600 * panel['_lscale']['x'] <= 552
            for field in ('attackerList', 'defenderList'):
                scroll = data[view[field]['__id__']]
                assert scripts.get(scroll['__type__']) == 'SuperScroll', (rel, field)
                content = data[scroll['_content']['__id__']]
                port = data[content['_parent']['__id__']]
                assert port['_parent'] == scroll['node'], (rel, '统计列表层级错误')
                assert any(data[c['__id__']]['__type__'] == 'cc.Mask' for c in port['_components'])
                assert any(scripts.get(data[c['__id__']]['__type__']) == 'SuperContent' for c in content['_components'])
        if file.stem == 'ServerPickerView':
            # 选服已迁为两个SuperScroll；检查实际绑定，不能继续读取旧scrollHost字段。
            view = next(c for c in components if 'serverScroll' in c and 'regionScroll' in c)
            assert view['serverScroll'] != view['regionScroll'], (rel, '两列滚动不能复用同一组件')
            for field in ('serverScroll', 'regionScroll'):
                scroll = data[view[field]['__id__']]
                assert scripts.get(scroll['__type__']) == 'SuperScroll', (rel, field, '必须绑定SuperScroll')
                host = data[scroll['node']['__id__']]
                content = data[scroll['_content']['__id__']]
                port = data[content['_parent']['__id__']]
                assert port['_parent'] == scroll['node'], (rel, field, '需要Scroll/view/content层级')
                assert not any(data[c['__id__']]['__type__'] == 'cc.Mask' for c in host['_components'])
                assert any(data[c['__id__']]['__type__'] == 'cc.Mask' for c in port['_components'])
                assert any(scripts.get(data[c['__id__']]['__type__']) == 'SuperContent'
                           for c in content['_components']), (rel, field, '内容必须使用SuperContent')
        if file.stem == 'HeroListBoardView':
            view = next(c for c in components if 'heroScroll' in c)
            host, port, content = [data[view[key]['__id__']] for key in ['heroScroll', 'heroPort', 'heroContent']]
            assert content['_parent'] == view['heroPort'], (rel, '内容必须静态挂在视口下')
            assert not any(data[c['__id__']]['__type__'] == 'cc.Mask' for c in host['_components'])
            assert any(data[c['__id__']]['__type__'] == 'cc.Mask' for c in port['_components'])
        evidence = acceptance.get(rel)
        previous_name = rename['oldName'] if rename.get('resolveEvidence') is True else None
        fingerprints = report_fingerprints(source, evidence['sha256'] if evidence else None, rel, previous_name)
        report.append({'path': rel, 'classes': classes, 'root': {'position': root['_lpos'], 'scale': root['_lscale'], 'size': ui['_contentSize'], 'anchor': ui['_anchorPoint']},
                       'components': counts, 'specialAnchors': anchors, 'scrolls': scrolls, 'warnings': warnings,
                       'decision': '已按 Bag 挂载约定修正根位置或静态遮罩；子节点锚点保留' if rel in changes else '保留：组件/组合局部坐标与布局关系不机械转换',
                       'reviewStatus': '依赖所属页面检查的组合资源' if re.search(r'(?:Cell(?:View)?|ItemView|TabView|BoardView|SlotView|Shell|Chip(?:View)?)$', file.stem) else '结构检查通过但视觉待验收',
                       'visual': '未完成三尺寸全项视觉验收；局部实测与修复复验范围见 prefab-layout.md', **fingerprints})
        if evidence:
            accepted_paths.add(rel)
            assert evidence['status'] in ('实际预览通过', '结构检查通过但视觉待验收',
                                          '发现问题待修复', '依赖所属页面检查的组合资源'), rel
            report[-1]['reviewStatus'] = evidence['status']
            report[-1]['visual'] = evidence['scope']
            report[-1]['acceptance'] = evidence
    assert accepted_paths == set(acceptance), '人工验收记录含已移除资源'
    target = ROOT / 'docs/prefab-review.json'
    text = json.dumps(report, ensure_ascii=False, indent=2) + '\n'
    if '--check' in sys.argv:
        assert target.read_text(encoding='utf-8') == text, 'Prefab 审查报告已过期'
    else:
        target.write_bytes(text.encode('utf-8'))
    print(f'旧中文返回图检查：{len(report)} 份 Prefab，引用 0')
    print(f'单节点渲染器检查：{len(report)} 份 Prefab，错误 0，历史告警 0')
    print(f'ScrollView 序列化字段检查：{len(report)} 份 Prefab，错误 0')
    print(f'Prefab 结构审查通过：{len(report)} 份；不据结构结果签署完整视觉验收')


if __name__ == '__main__':
    audit()
