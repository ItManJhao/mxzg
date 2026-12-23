/** W5 自动图集检查。UI 和特效共用一套构建参数，实际页数和运行时内存由构建后验收。 */
const fs = require('node:fs');
const assert = require('node:assert/strict');

/** 要求 Creator 保留动态查找帧、禁止旋转，返回图集身份供各路径清单独立核对。 */
function assertAutoAtlas(file, expectedSize) {
    const atlas = JSON.parse(fs.readFileSync(file, 'utf8'));
    const meta = JSON.parse(fs.readFileSync(file + '.meta', 'utf8'));
    const size = meta.userData.maxWidth;
    assert.deepEqual(atlas, { __type__: 'cc.SpriteAtlas' }, file);
    assert.match(meta.uuid, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, file);
    assert([1024, 2048].includes(size), file);
    if (expectedSize) assert.equal(size, expectedSize, file);
    assert.deepEqual(meta, {
        ver: '1.0.8', importer: 'auto-atlas', imported: true, uuid: meta.uuid,
        files: ['.json'], subMetas: {},
        userData: {
            maxWidth: size, maxHeight: size, padding: 2, algorithm: 'MaxRects',
            allowRotation: false, forceSquared: false, powerOfTwo: false, filterUnused: false,
            format: 'png', quality: 80, contourBleed: true, paddingBleed: true,
            removeTextureInBundle: true, removeImageInBundle: true, removeSpriteAtlasInBundle: true,
            compressSettings: {},
            textureSetting: {
                wrapModeS: 'repeat', wrapModeT: 'repeat', minfilter: 'linear',
                magfilter: 'linear', mipfilter: 'none', anisotropy: 0,
            },
        },
    }, file);
    return { uuid: meta.uuid, size };
}

module.exports = { assertAutoAtlas };
