/** 核对单屏主城保留图及现行配置映射，拦截退役横拖素材和目录 meta 回流。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bundles = path.resolve(__dirname, '../assets/bundles');
const resources = path.join(bundles, 'resources');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const mapRoot = path.join(resources, 'maps/ui');
const cityRoot = path.join(resources, 'effects/ui/city');
const plates = { Sky: 'map-bg-city-4-1-1.jpg', Skyline: 'map-bg-city-3-1-1.png', TownSquare: 'map-bg-city-2-1-1.png' };
const home = read(path.join(bundles, 'module/home/prefabs/HomeView.prefab'));
for (const [name, image] of Object.entries(plates)) {
    const node = home.find(row => row._name === name);
    const sprite = node._components.map(ref => home[ref.__id__]).find(row => row.__type__ === 'cc.Sprite');
    const frame = read(path.join(mapRoot, image + '.meta')).subMetas.f9941.uuid;
    assert.equal(sprite._spriteFrame.__uuid__, frame, name + ' 必须保留原图');
}
assert.deepEqual(fs.readdirSync(mapRoot).filter(name => /^map-bg-city-/i.test(name)).sort(),
    Object.values(plates).flatMap(name => [name, name + '.meta']).sort());
const spine = fs.readdirSync(path.join(resources, 'spine'));
assert.deepEqual(spine.filter(name => /^(?:hudie|penquan|tiejiangguang|liushui|windmill)\./i.test(name)), []);
const effects = read(path.join(resources, 'config/effect2.json')).rows.filter(row => row.format?.startsWith('main-city-effect/'));
const layout = read(path.join(resources, 'config/maincity/maincityeffect.json')).maincityeffect;
const groups = [];
for (const effect of effects) {
    const id = effect.format.match(/^main-city-effect\/(\w+)-%d\.png$/)[1];
    const group = id === '6' ? 'legacy-6' : id;
    groups.push(group);
    const expected = Array.from({ length: 10 }, (_, i) => effect.format.replace('/', '_').replace('%d', String(i)));
    if (id !== '6') {
        expected.push('FxAtlas.pac');
    }
    assert.deepEqual(fs.readdirSync(path.join(cityRoot, group)).sort(), expected.flatMap(name => [name, name + '.meta']).sort());
}
assert.deepEqual(groups.sort(), ['crack', 'legacy-6', 'photosphere', 'portrait', 'rivers1', 'rivers2', 'summon']);
assert.deepEqual(fs.readdirSync(cityRoot).sort(), groups.flatMap(name => [name, name + '.meta']).sort());
for (const entry of layout.filter(row => row.type === 'anim')) {
    assert(effects.some(row => row.name === entry.para), entry.para);
}
const keepSpines = layout.filter(row => row.type === 'spine').map(row => row.para);
assert.deepEqual(keepSpines.sort(), ['chuanghu', 'dx']);
for (const name of [...keepSpines, 'yanwu', 'chaihong', 'heidong']) {
    for (const ext of ['json', 'atlas', 'png']) {
        assert(spine.includes(name + '.' + ext) && spine.includes(name + '.' + ext + '.meta'), name);
    }
}
console.log('主城退役清理通过，保留 3 块背景、7 组配置帧、6 份图集及 5 套配置或战斗骨骼。');
