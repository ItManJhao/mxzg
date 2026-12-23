/** 公共静态图迁移检查：保护图片及meta原样、原Prefab绑定和登录/动态资源边界。
 * 构建后的真实合图及跨页画面仍由独立浏览器验收，不凭配置宣称发布成功。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const { bundleRoot, resolveAssetPath, resolveBundleFile } = require('../../tools/bundle-paths.cjs');
const { resolveUiImage } = require('./ui-image-evidence.cjs');
const { assertAutoAtlas } = require('./auto-atlas.cjs');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs/validation/common-static-migration-20261110.json')));
/** 历史迁移证据中的旧页面已按当前范围退役；只允许跳过本批有明确删除记录的引用。 */
const cleanup = JSON.parse(fs.readFileSync(path.join(root, 'docs/validation/current-resource-scope-cleanup-20261111.json')));
const retiredPrefabs = new Set(cleanup.removed.prefabs.map(row => row.path));
// 精灵详情批已核实公共按钮原RGBA修正；历史迁移记录不覆盖为新哈希。
const restoredImages = JSON.parse(fs.readFileSync(path.join(root,
    'docs/validation/spirit-detail-assets-20261114.json'), 'utf8')).resources;

/** 读取文件摘要，检测迁移期间像素和九宫格等meta设置是否改变。 */
function hash(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

assert.equal(manifest.rows.length, 7);
for (const row of manifest.rows) {
    const file = resolveUiImage(row.path);
    const restored = restoredImages.find(image => image.changed && path.basename(image.path) === row.name
        && resolveUiImage(image.path) === file);
    if (restored) {
        assert.equal(restored.beforeFileSha256, row.imageSha256, '公共图像素修正必须承接原迁移基线');
        assert.equal(restored.uuid, row.uuid.split('@')[0], '公共图像素修正保持原图片UUID');
        const meta = JSON.parse(fs.readFileSync(file + '.meta', 'utf8'));
        assert.equal(meta.subMetas.f9941.uuid, row.uuid, '公共图像素修正保持原SpriteFrame UUID');
    }
    assert.equal(hash(file), restored ? restored.afterFileSha256 : row.imageSha256, row.name + ' 图片变化');
    assert.equal(hash(file + '.meta'), row.metaSha256, row.name + ' meta变化');
    assert(!fs.existsSync(path.join(root, row.oldPath)), row.name + ' 旧路径仍留副本');
    assert(!fs.existsSync(path.join(root, row.oldPath + '.meta')), row.name + ' 旧meta仍留副本');
    for (const prefab of row.references) {
        const target = resolveAssetPath(prefab, { optional: true });
        if (!target) {
            assert(retiredPrefabs.has(prefab), prefab + ' 既未保留也没有明确退役证据');
            continue;
        }
        assert(fs.readFileSync(target, 'utf8').includes(row.uuid), prefab + ' 原绑定丢失');
    }
}
for (const name of ['button_btn-close-1', 'win-bg_block-bg-5', 'backpack_spr-default', 'button_btn-tab-23', 'button_btn-tab-24', ...Array.from({ length: 7 }, (_, index) => 'other_rare-' + index)]) {
    const group = /^(?:button|backpack)_/.test(name) ? 'shared-controls' : 'chrome';
    resolveBundleFile('common/ui/' + group + '/' + name + '.png');
}
assert.equal(resolveAssetPath(manifest.atlas, { optional: true }), null);
assert.equal(resolveAssetPath(manifest.atlas + '.meta', { optional: true }), null);
const groups = {
    'bootstrap-chrome': 'BootstrapChromeAtlas', 'shared-controls': 'SharedControlsAtlas',
    chrome: 'ChromeAtlas', gear: 'GearAtlas',
};
const ui = path.join(bundleRoot('common'), 'ui');
const entries = fs.readdirSync(ui, { withFileTypes: true });
assert.deepEqual(entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort(), Object.keys(groups).sort());
assert(!entries.some(entry => entry.isFile() && /\.(?:png|webp|jpe?g|pac)$/i.test(entry.name)), 'common/ui 根目录禁止留散图和父图集');
for (const [group, atlas] of Object.entries(groups)) {
    const file = resolveBundleFile('common/ui/' + group + '/' + atlas + '.pac');
    assertAutoAtlas(file, group === 'bootstrap-chrome' ? 1024 : 2048);
}
// 先知商店复用黑市商品格。底图要留在公共图集，以免两个同优先级业务包各自复制整页。
const shopFrame = 'bcfd733f-6dae-5923-81d9-96bb7657bcce@f9941';
const shopUuid = shopFrame.split('@')[0];
const shopImage = resolveBundleFile('common/ui/shared-controls/shop_shop_5.png');
const shopMeta = JSON.parse(fs.readFileSync(shopImage + '.meta', 'utf8'));
assert.equal(hash(shopImage), '12bf531e9ccca1ec10d60daa89060509f884d8b7ea62ff4ef910f954087e61fc', '共用底图像素变化');
assert.equal(shopMeta.uuid, shopUuid);
assert.equal(shopMeta.subMetas['6c48a'].uuid, shopUuid + '@6c48a');
assert.equal(shopMeta.subMetas.f9941.uuid, shopFrame);
assert.equal(shopMeta.subMetas.f9941.userData.packable, true, '共用底图需要允许合图');
assert(!fs.existsSync(path.join(bundleRoot('blackmarket'), 'ui/shop_shop_5.png')), '黑市不保留共用底图副本');
const shopCell = resolveBundleFile('blackmarket/prefabs/BlackMarketItemCell.prefab');
const cellNodes = JSON.parse(fs.readFileSync(shopCell, 'utf8'));
assert(cellNodes.some(node => node.__type__ === 'cc.Sprite' && node._spriteFrame?.__uuid__ === shopFrame),
    '共用商品格必须引用原图帧');

const bootImages = fs.readdirSync(path.join(ui, 'bootstrap-chrome'), { recursive: true })
    .filter(file => /\.(?:png|webp|jpe?g)$/i.test(file));
assert.deepEqual(bootImages.sort(), [
    'button_btn-orange-big-1.png', 'button_btn-orange-big-2.png', 'loading_progress-bg.png',
    'loading_progress.png', 'loading_spr-bg-2.png', 'loading_spr-progress-1.png', 'loading_text-bg.png',
].sort(), '启动图集只保留已核准的七张首屏图');
console.log('common静态迁移通过：7张原图/meta、跨模块原UUID绑定、登录和动态路径保留。');

// 发布包检查复用同一引用核验；只检查，不能替代实际浏览器画面验收。
const buildArgument = process.argv.indexOf('--build-output');
if (buildArgument >= 0) {
    assert(process.argv[buildArgument + 1], '缺少构建目录');
    const { dedupeBagBuild } = require('./dedupe-bag-build.cjs');
    const report = dedupeBagBuild(process.argv[buildArgument + 1]);
    assert.equal(report.files, 0, '构建包仍有已核实的原图副本，请核对构建钩子');
    console.log('旧删除名单为空，不对可寻址的Bundle原图做删除；合图需检查实际产物。');
}
