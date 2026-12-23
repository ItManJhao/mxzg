"""检查战斗图集恢复：Y偏移、半像素、RGBA透明度及已接入战斗实际帧与旧sourceColorRect一致。"""
import argparse
import importlib.util
import json
from hashlib import sha256
import plistlib
import re
import tempfile
from pathlib import Path
from PIL import Image
from bundle_paths import bundle_asset_path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('atlas', ROOT / 'client/tools/extract_pvr_atlas.py')
atlas = importlib.util.module_from_spec(spec)
spec.loader.exec_module(atlas)

def check_ui_atlas():
    """核对并轨后的 27 张战斗 UI 原件、整套 meta 和战斗统计胜利标签的两处动态模板。"""
    history = ROOT / 'docs/validation/battle-static-migration-20261111.json'
    names = {row['name'] for row in json.loads(history.read_bytes())['rows'] if '/atlas/' in row['path']}
    # 初次战斗迁移后又补入五张里程碑卡图片。
    names.update(['chapter-reward_spr-bg-1.png', 'chapter-reward_spr-item-bg-1.png'])
    names.update(f'chapter-reward_spr-prog-{index}.png' for index in range(1, 4))
    assert len(names) == 27
    records = []
    for name in sorted(names):
        image = bundle_asset_path('battle', 'ui/' + name)
        meta = image.with_suffix('.png.meta').read_bytes()
        # Git 各平台检出可统一换行，混排及其他字节变更均不允许。
        lf = meta.replace(b'\r\n', b'\n')
        assert meta in (lf, lf.replace(b'\n', b'\r\n')), name
        records.append([name, sha256(image.read_bytes()).hexdigest(), sha256(lf).hexdigest()])
    snapshot = json.dumps(records, separators=(',', ':')).encode()
    assert sha256(snapshot).hexdigest() == '4d284549735b71b3803b060dd2fd50f723015d95bb3d5f960ba8ee0ee4671c16'
    assert not (image.parent.parent / 'atlas').exists()
    pack = json.loads(bundle_asset_path('battle', 'ui/BattleUiAtlas.pac.meta').read_bytes())
    assert pack['importer'] == 'auto-atlas' and pack['userData']['filterUnused'] is False
    detail = json.loads(bundle_asset_path('battle', 'prefabs/BattleDetailLayer.prefab').read_bytes())
    base = 'battle/ui/battle-detail-lang_spr-result-win'
    labels = [row for row in detail if row.get('fallbackPath') == base]
    assert len(labels) == 2 and all(row['pathTemplate'] == base + '-{locale}' for row in labels)
    print('PASS 战斗 UI 图集 27 份原图与 meta、战斗统计两组本地化模板及回退路径')


def main():
    """先用独立像素例验证转换边界，再逐帧比对旧图集的真实裁切矩形。"""
    parser = argparse.ArgumentParser()
    parser.add_argument('--legacy', type=Path, required=True)
    args = parser.parse_args()
    check_ui_atlas()
    with tempfile.TemporaryDirectory() as temp:
        tile = Image.new('RGBA', (1, 1), (100, 150, 200, 128))
        atlas.slice_frames(tile, {'one.png': {'frame': '{{0,0},{1,1}}',
            'offset': '{0.5,0.5}', 'sourceSize': '{4,4}'}}, Path(temp), '', True)
        image = Image.open(Path(temp) / 'one.png')
        assert image.getpixel((2, 1)) == (100, 150, 200, 128), '偏移方向或透明度错误'
        assert image.getpixel((2, 2)) == (0, 0, 0, 0)
    total = 0
    for name in ['skill-102030031', 'skill-103010011', 'skill-102040040', 'skill-102010011', 'skill-102050230', 'skill-102050231', 'skill-102050233', 'skill-102050233_1',
                 'skill-101040050', 'skill-101020021', 'hero-skill', 'skill-101010011', 'skill-105050051', 'skill-105050051-1', 'skill-101050110', 'skill-101050111']:
        source = atlas.load_ccz_pvr(args.legacy / (name + '.pvr.ccz'))
        data = plistlib.loads((args.legacy / (name + '.plist')).read_bytes())
        folder = 'battle/status/dizzy' if name == 'hero-skill' else 'battle/skill/' + name
        for key, frame in data['frames'].items():
            x, y, w, h = map(int, re.findall(r'-?\d+', frame['frame']))
            assert not frame['rotated'], '本批旧图集应无旋转帧；遇到新格式需扩展独立验证'
            px, py, pw, ph = map(int, re.findall(r'-?\d+', frame['sourceColorRect']))
            sw, sh = map(int, re.findall(r'\d+', frame['sourceSize']))
            assert (w, h) == (pw, ph)
            expected = Image.new('RGBA', (sw, sh))
            expected.paste(source.crop((x, y, x + w, y + h)), (px, py))
            actual = Image.open(bundle_asset_path('effects', folder + '/' + key.replace('/', '_'))).convert('RGBA')
            assert actual.size == expected.size and actual.tobytes() == expected.tobytes(), key
            total += 1
    print(f'PASS {total}帧与旧图集sourceColorRect逐像素一致；Y偏移、半像素及alpha不重复叠加')

if __name__ == '__main__':
    main()
