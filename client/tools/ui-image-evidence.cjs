/** 历史 UI 清单仍以原地址签收。仅给离线核验查找原件，不给运行期或当前资源查询增加旧地址别名。 */
const assert = require('node:assert/strict');
const { resolveAssetPath, resolveBundleFile } = require('../../tools/bundle-paths.cjs');

// 只登记受 UI 迁移和像素修复历史清单约束的图片，原图和 meta 必须一起搬迁。
const relocated = new Map([
    ['hero/ui/hero-icon_spr-bg-1.png', 'icons/hero/hero-icon_spr-bg-1.png'],
    ['hero/ui/hero-icon_spr-bg-2.png', 'icons/hero/hero-icon_spr-bg-2.png'],
    ['bag/background/map-bg-backpack-1.jpg', 'bag/bg/map-bg-backpack-1.jpg'],
    ['hero/background/hero-info_spr-hero-image-3.png', 'common/bg/hero-info_spr-hero-image-3.png'],
]);
for (const image of [
    'bag/atlas/backpack-info_spr-line.png', 'hero/atlas/hero-info_spr-name-bg-1.png',
    'common/item-atlas/backpack_spr-select.png', 'common/atlas/backpack_item-frame-1.png',
    'common/atlas/button_btn-green-big-1.png', 'common/atlas/button_btn-old-1.png',
    'common/atlas/button_btn-src.png', 'common/ui/button_btn-close-1.png',
    'bag/ui/backpack-info_spr-attr-220.png', 'bag/ui/backpack-info_spr-attr-223.png',
    'bag/ui/backpack-info_spr-attr-224.png', 'bag/ui/backpack_spr-frame.png', 'bag/ui/backpack_shop-sp.png',
]) {
    relocated.set(image, 'common/ui/shared-controls/' + image.split('/').pop());
}

relocated.set('common/atlas/button_btn-orange-big-1.png', 'common/ui/bootstrap-chrome/button_btn-orange-big-1.png');
for (const image of [
    'common/atlas/other_kuang.png', 'common/atlas/win-bg_block-bg-24.png',
    ...Array.from({ length: 6 }, (_, index) => 'common/ui/other_rare-' + (index + 1) + '.png'),
    'common/ui/other_star-0.png', 'common/ui/other_star-1.png',
]) {
    relocated.set(image, 'common/ui/chrome/' + image.split('/').pop());
}

/** 兼容两代物理目录记录，发现旧址副本时直接失败，实际文件内容和 UUID 仍由调用方逐条核对。 */
function resolveUiImage(recorded) {
    const relative = recorded.replace(/^client\/assets\/bundles\/(?:module\/)?/, '');
    const image = relative.replace(/\.meta$/, '');
    // 英雄名条已在上次迁入 shared-controls，优先采用逐图记录。
    const target = relocated.get(image) || (/^(?:battle|hero)\/atlas\/[^/]+\.png$/.test(image)
        ? image.replace('/atlas/', '/ui/') : null);
    if (!target) {
        return resolveAssetPath(recorded);
    }
    for (const suffix of ['', '.meta']) {
        assert.equal(resolveBundleFile(image + suffix, { optional: true }), null, '迁前图片或 meta 残留：' + image + suffix);
    }
    return resolveBundleFile(target + (relative.endsWith('.meta') ? '.meta' : ''));
}

module.exports = { resolveUiImage };
