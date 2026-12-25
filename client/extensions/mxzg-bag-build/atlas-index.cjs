/** 仅在隔离的 Creator 3.8.8 Web Mobile 构建期间复用资源查询。压缩设置前解除。 */
const ROOT = 'db://assets/bundles/';
const DIRECTORY = /^db:\/\/assets\/bundles\/(?:module|resources\/effects)\/(?:[\w-]+\/)+$/;
const FRAME = '@f9941';
const TEXTURE = '@6c48a';

/** 只识别 PacInfo 的两种查询。其他过滤条件和 glob 一律走原生。 */
function scope(options) {
    if (typeof options?.pattern !== 'string') return;
    const keys = Object.keys(options).length;
    const frames = keys === 2 && options.importer === 'sprite-frame';
    const suffix = frames ? '**/*' : '*/**/*.pac';
    if ((!frames && keys !== 1) || !options.pattern.endsWith(suffix)) return;
    const dir = options.pattern.slice(0, -suffix.length);
    if (DIRECTORY.test(dir)) return { dir, frames };
}

/** 每类只做一次原生扫描。保留原数组顺序和对象身份，子图集不能包含本目录。 */
function byDirectory(assets, frames) {
    if (!Array.isArray(assets)) return null;
    const groups = new Map();
    for (const asset of assets) {
        const url = asset.url;
        if (typeof url !== 'string' || !url.startsWith(ROOT)) return null;
        let end = url.lastIndexOf('/');
        if (!frames) end = url.lastIndexOf('/', end - 1);
        for (; end >= ROOT.length; end = url.lastIndexOf('/', end - 1)) {
            const folder = url.slice(0, end + 1);
            if (!groups.has(folder)) groups.set(folder, []);
            groups.get(folder).push(asset);
        }
    }
    return groups;
}

/** 仅加速无外部引用的单图。构建依赖里的纹理→原图并非资源库中的反向用户。 */
function privateUsers(depend, candidates) {
    const result = new Map();
    if (!depend || !candidates.size) return result;
    const incoming = new Map();
    for (const [owner, refs] of Object.entries(depend)) {
        if (!Array.isArray(refs)) return result;
        for (const ref of refs) incoming.set(ref, incoming.has(ref) ? null : owner);
    }
    for (const frame of candidates) {
        const image = frame.slice(0, -FRAME.length);
        const texture = image + TEXTURE;
        if (depend[image]?.length === 0 && depend[texture]?.length === 1 && depend[frame]?.length === 1
            && incoming.get(image) === texture && incoming.get(texture) === frame && !incoming.has(frame)) {
            result.set(image, []);
            result.set(texture, [frame]);
            result.set(frame, []);
        }
    }
    return result;
}

/** 限制图集加载瞬间的只读 IPC 洪峰。其余消息可能是完成当前请求所需的回调，必须直通。 */
function throttleAssetInfo(message, stats) {
    const request = message?.request;
    if (typeof request !== 'function' || !Object.isExtensible(message)) return;
    const { request: original } = Object.getOwnPropertyDescriptors(message);
    if (original && !original.configurable && !original.writable) return;
    const waiting = [];
    let active = 0;

    async function query(receiver, args) {
        stats.throttledInfo++;
        if (active === 32) {
            await new Promise(resolve => {
                waiting.push(resolve);
                stats.maxInfoQueue = Math.max(stats.maxInfoQueue, waiting.length);
            });
        } else {
            active++;
        }
        try {
            return await request.apply(receiver, args);
        } finally {
            // 槽位直接交给最早的等待者，唤醒前到达的新请求不能插队。
            if (waiting.length) waiting.shift()();
            else active--;
        }
    }

    Object.defineProperty(message, 'request', {
        configurable: original?.configurable ?? true,
        writable: true,
        value: function (target, method) {
            if (target === 'asset-db' && method === 'query-asset-info') return query(this, arguments);
            return request.apply(this, arguments);
        },
    });
    return () => {
        if (original) Object.defineProperty(message, 'request', original);
        else delete message.request;
    };
}

/** 仅在本次构建中包装图集查询和只读 IPC。未知签名、已有缓存和非单图依赖均使用 Creator 原方法。 */
function installAtlasIndex(library, message = globalThis.Editor?.Message) {
    const query = library?.queryAssetsByOptions;
    const users = library?.queryAssetUsers;
    if (typeof query !== 'function' || typeof users !== 'function' || !Object.isExtensible(library)) {
        console.warn('[H5-ATLAS] unsupported library, using native queries');
        return () => {};
    }
    const groups = new Map();
    const candidates = new Set();
    const stats = {
        scans: 0, folders: 0, frames: 0, indexedUsers: 0, nativeUsers: 0,
        throttledInfo: 0, maxInfoQueue: 0,
    };
    const restoreMessage = throttleAssetInfo(message, stats);
    let reverse;
    const original = Object.getOwnPropertyDescriptors(library);
    library.queryAssetsByOptions = function (options, ...extra) {
        const request = !extra.length && scope(options);
        if (!request) return query.apply(this, arguments);
        const { dir, frames } = request;
        if (!groups.has(frames)) {
            const filter = frames ? { pattern: ROOT + '**/*', importer: 'sprite-frame' } : { pattern: ROOT + '**/*.pac' };
            groups.set(frames, byDirectory(query.call(this, filter), frames));
            stats.scans++;
        }
        const index = groups.get(frames);
        if (!index) return query.apply(this, arguments);
        stats.folders++;
        const matches = index.get(dir) || [];
        if (frames) {
            stats.frames += matches.length;
            for (const asset of matches) {
                if (asset.uuid?.endsWith(FRAME) && /\.png@f9941$/i.test(asset.url)) candidates.add(asset.uuid);
            }
        }
        return matches.slice();
    };
    library.queryAssetUsers = function (id, ...extra) {
        if (!extra.length && candidates.size && !this.dependedMap?.[id]) {
            reverse ??= privateUsers(this.depend, candidates);
            if (reverse.has(id)) {
                stats.indexedUsers++;
                return Promise.resolve(reverse.get(id).slice());
            }
        }
        stats.nativeUsers++;
        return users.apply(this, arguments);
    };
    return () => {
        restoreMessage?.();
        for (const name of ['queryAssetsByOptions', 'queryAssetUsers']) {
            if (original[name]) Object.defineProperty(library, name, original[name]);
            else delete library[name];
        }
        console.log('[H5-ATLAS] ' + JSON.stringify(stats));
    };
}

exports.installAtlasIndex = installAtlasIndex;

/** hooks.js 会重载构建钩子，故将清理句柄留在同一辅助模块。 */
let stop;
exports.start = library => {
    stop?.();
    stop = installAtlasIndex(library);
};

exports.finish = () => {
    stop?.();
    stop = undefined;
};
