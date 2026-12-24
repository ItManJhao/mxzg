/** 针对 Creator 3.8.8 图集查询：同序、边界、原生退让、缓存生命周期。 */
const assert = require('node:assert/strict');
const { installAtlasIndex } = require('../extensions/mxzg-bag-build/atlas-index.cjs');

async function check() {
    const root = 'db://assets/bundles/';
    const a = root + 'module/hero/ui/';
    const b = root + 'resources/effects/battle/skill/skill-12/';
    const groups = [a, b, b.replace('12/', '123/')];
    const pacs = groups.map(url => ({url: url + 'Atlas.pac'}));
    const frames = [b, a, a + 'comic/', groups[2], b, b, a, b].map((url, i) =>
        ({url: url + i + '.png@f9941', uuid: 'img' + i + '@f9941'}));
    const depend = {};
    const expected = {};
    for (const {uuid} of frames) {
        const image = uuid.split('@')[0];
        const texture = image + '@6c48a';
        depend[image] = [];
        depend[texture] = [image];
        depend[uuid] = [texture];
        expected[image] = [];
        expected[texture] = [uuid];
        expected[uuid] = [];
    }
    depend.scene = ['img0@f9941', 'img1', 'img2@6c48a'];
    for (const id of depend.scene) expected[id].push('scene');
    const nested = {url: a + 'nested/Child.pac'};
    pacs.push(nested);
    let broad = 0;
    const users = [];
    const library = {
        depend, dependedMap: {},
        queryAssetsByOptions(options) {
            const {pattern, importer} = options;
            if (Object.keys(options).length > (importer ? 2 : 1)) return ['extra'];
            if (pattern === root + '**/*.pac') { broad++; return pacs; }
            if (pattern === root + '**/*' && importer === 'sprite-frame') { broad++; return frames; }
            return ['original'];
        },
        async queryAssetUsers(id) {
            users.push(id);
            return expected[id] || ['original'];
        },
    };
    const {queryAssetsByOptions, queryAssetUsers} = library;
    const stop = installAtlasIndex(library);
    const match = (dir, extra) => library.queryAssetsByOptions({pattern: dir + '**/*', importer: 'sprite-frame', ...extra});
    for (const dir of groups) {
        const result = match(dir);
        assert.deepEqual(result, frames.filter(x => x.url.startsWith(dir)));
        assert.equal(result[0], frames.find(x => x.url.startsWith(dir)));
        result.pop();
        assert.equal(match(dir).length, result.length + 1);
        assert.deepEqual(library.queryAssetsByOptions({pattern: dir + '*/**/*.pac'}), dir === a ? [nested] : []);
    }
    assert.equal(broad, 2);
    // 没有导入依赖的图片不能仅凭目录推断私有。已有缓存也应由原生查询返回。
    delete depend.img4;
    library.dependedMap['img5@6c48a'] = ['existing'];
    expected['img5@6c48a'] = ['existing'];
    assert.deepEqual(match(a, {name: 'filter'}), ['extra']);
    assert.deepEqual(match(a + '*/'), ['original']);
    assert.deepEqual(match('db://internal/'), ['original']);
    for (const id of Object.keys(expected)) assert.deepEqual(await library.queryAssetUsers(id), expected[id]);
    assert.deepEqual(await library.queryAssetUsers('unrelated'), ['original']);
    for (const id of depend.scene) assert(users.includes(id), id);
    assert(users.includes('img4') && users.includes('img4@f9941'));
    assert(users.includes('img5@6c48a'));
    assert(users.length < Object.keys(expected).length);
    stop();
    assert.equal(library.queryAssetsByOptions, queryAssetsByOptions);
    assert.equal(library.queryAssetUsers, queryAssetUsers);
    assert.deepEqual(match(a), ['original']);
    const inherited = Object.create(library);
    installAtlasIndex(inherited)();
    assert.equal(Object.hasOwn(inherited, 'queryAssetsByOptions'), false);
    assert.equal(Object.hasOwn(inherited, 'queryAssetUsers'), false);
    const unknown = { queryAssetsByOptions };
    installAtlasIndex(unknown)();
    assert.equal(unknown.queryAssetsByOptions, queryAssetsByOptions);
    console.log('PASS H5 scoped atlas index, order, nested frames, shared users, fallback and release');
}
check().catch(error => { console.error(error); process.exitCode = 1; });
