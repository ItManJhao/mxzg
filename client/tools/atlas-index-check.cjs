/** 针对 Creator 3.8.8 图集查询：同序、边界、原生退让、缓存生命周期。 */
const assert = require('node:assert/strict');
const { installAtlasIndex, start, finish } = require('../extensions/mxzg-bag-build/atlas-index.cjs');

/** 首批挂起时饱和队列，验证叶子请求按序补槽，其他 IPC 必须同步直通。 */
async function checkInfoThrottle(library) {
    const ids = Array.from({ length: 100 }, (_, id) => id);
    const started = [];
    const direct = {};
    let active = 0;
    let peak = 0;
    function request(target, method, id, extra) {
        assert.equal(this, message);
        if (target !== 'asset-db' || method !== 'query-asset-info') return direct;
        assert.equal(extra, 'tail');
        started.push(id);
        if (id === 35) throw new Error('sync');
        peak = Math.max(peak, ++active);
        return new Promise((resolve, reject) => setImmediate(() => {
            active--;
            if (id === 48) reject(new Error('async'));
            else resolve('asset-' + id);
        }));
    }
    const message = Object.defineProperty({}, 'request', { value: request, configurable: true });
    const before = Object.getOwnPropertyDescriptor(message, 'request');
    const stop = installAtlasIndex(library, message);
    try {
        const results = Promise.allSettled(ids.map(id => message.request('asset-db', 'query-asset-info', id, 'tail')));
        assert.equal(active, 32);
        assert.equal(message.request('asset-db', 'query-assets'), direct);
        assert.equal(message.request('builder', 'query-asset-info'), direct);
        const settled = await results;
        assert.deepEqual(started, ids);
        assert.equal(peak, 32);
        assert.equal(active, 0);
        for (const id of ids) {
            if (id === 35 || id === 48) {
                assert.equal(settled[id].status, 'rejected');
                assert.equal(settled[id].reason.message, id === 35 ? 'sync' : 'async');
            } else {
                assert.deepEqual(settled[id], { status: 'fulfilled', value: 'asset-' + id });
            }
        }
        // 两条失败都必须归还槽位，下轮应能立即开满。
        const next = ids.slice(0, 32).map(id => message.request('asset-db', 'query-asset-info', id, 'tail'));
        assert.equal(active, 32);
        await Promise.all(next);
    } finally {
        stop();
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(message, 'request'), before);

    const inherited = Object.create({ request });
    assert.equal(globalThis.Editor, undefined);
    globalThis.Editor = { Message: inherited };
    try {
        start(library);
        assert.notEqual(inherited.request, request);
    } finally {
        finish();
        delete globalThis.Editor;
    }
    assert.equal(Object.hasOwn(inherited, 'request'), false);
    assert.equal(inherited.request, request);
    for (const missing of [undefined, {}, Object.freeze({ request })]) {
        const original = library.queryAssetsByOptions;
        const restore = installAtlasIndex(library, missing);
        assert.notEqual(library.queryAssetsByOptions, original);
        restore();
        assert.equal(library.queryAssetsByOptions, original);
    }
}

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
    await checkInfoThrottle(library);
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
    console.log('PASS H5 scoped atlas index and IPC FIFO (100 requests, peak 32, error recovery, bypass and release)');
}
// 若队列漏唤醒，单独悬挂的 Promise 不能让 Node 以成功状态退出。
process.exitCode = 1;
check().then(() => { process.exitCode = 0; }, error => console.error(error));
