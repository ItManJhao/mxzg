/**
 * Creator 本机只读战报资源宿主：在版本化技能快照上叠加后端测试产生的真实战报。
 * 编辑器扩展拥有启动/关闭生命周期；直接运行本文件仍可独立使用。不连接游戏数据库，不生成战报或修改资产。
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

/** 目录和单文件的传输上限，播放预检另按客户端约束检查原始战报。 */
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ENTRIES = 2048;
/** 仅接收目标目录中的简单小写文件名；路径、查询串和转义字符均不能选择磁盘文件。 */
const REPLAY_NAME = /^[a-z0-9][a-z0-9-]*\.pb$/;
/** Creator本机预览的两个明确来源；其他网页不能读取开发资源。 */
const ALLOWED_ORIGINS = new Set(["http://localhost:7456", "http://127.0.0.1:7456"]);

/** 测试可能正在清理或重建 target，目录不存在时只使用版本化快照。 */
function replayNames(directory) {
    try {
        return fs.readdirSync(directory).filter(name => REPLAY_NAME.test(name)).sort();
    } catch (error) {
        if (error.code === "ENOENT") {
            return [];
        }
        throw error;
    }
}

/** 同名战报可能被覆盖或原子替换，按文件身份、大小和纳秒时间判断目录证据能否复用。 */
function fileVersion(stat) {
    return [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

/**
 * 同一宿主只编译一次客户端战报预检。竞技场 20 回合及其他玩法的各自上限由 BattleReplayUtils.parse 决定，
 * 目录和下载均使用发布工具的 inspectReplay 与动作预检，绝不发布仅能解码的文件。
 */
function createReplaySource(directory, snapshot) {
    const { replayInspector, catalogEntry, catalogBytes, readSnapshot } = require("./package_skill_replays.cjs");
    const inspect = replayInspector();
    const cache = new Map();
    let base;
    let version;
    let scanning;

    /** 重打快照后下次请求自动复检；目录与字节来自同一次完整校验。 */
    function snapshotData() {
        const stat = fs.lstatSync(snapshot, { bigint: true });
        if (!stat.isFile()) {
            throw new Error("技能演示快照必须为普通文件");
        }
        const current = fileVersion(stat);
        if (current !== version) {
            base = readSnapshot(snapshot, inspect);
            version = current;
        }
        return base;
    }

    /** 目录只缓存预检结果，下载时重新校验当前单个文件，避免发布迟到或半写入的字节。 */
    function localReplay(fixture, download = false) {
        const file = path.join(directory, fixture);
        try {
            const stat = fs.lstatSync(file, { bigint: true });
            if (!stat.isFile() || stat.size < 1 || stat.size > MAX_BYTES) {
                return null;
            }
            // Windows 文件名大小写不敏感，直接点播也要遵循目录的小写命名规则。
            if (download && path.basename(fs.realpathSync.native(file)) !== fixture) {
                return null;
            }
            const current = fileVersion(stat);
            const cached = cache.get(fixture);
            if (!download && cached?.version === current) {
                return cached;
            }
            const bytes = fs.readFileSync(file);
            let entry = null;
            try {
                entry = catalogEntry(inspect, fixture, bytes);
            } catch {
                // target 也包含信封、旧夹具和测试中的坏包。负结果随文件变化失效。
            }
            cache.set(fixture, { version: current, entry });
            return entry ? { entry, bytes } : null;
        } catch {
            // 文件刚被清理或正在覆盖，不让本次失败遮挡可用的版本化样本。
            return null;
        }
    }

    /** 分批预检新增或改变的本机战报，为编辑器主线程让出响应时间。 */
    async function scan() {
        const { replays } = snapshotData();
        const entries = new Map(replays.map(entry => [entry.fixture, entry]));
        const names = new Set(replayNames(directory));
        for (const name of cache.keys()) {
            if (!names.has(name)) {
                cache.delete(name);
            }
        }
        let deadline = Date.now() + 12;
        for (const name of names) {
            const entry = localReplay(name)?.entry;
            if (entry) {
                entries.set(name, entry);
            }
            if (Date.now() >= deadline) {
                await new Promise(resolve => setImmediate(resolve));
                deadline = Date.now() + 12;
            }
        }
        // Map 同名覆盖不改变快照顺序。额外测试产物只占用剩余空间，不挤掉正式演示。
        const merged = [...entries.values()];
        const rows = merged.slice(0, replays.length);
        const manifest = catalogBytes(rows);
        if (merged.length === rows.length) {
            return manifest;
        }
        let remaining = MAX_BYTES - manifest.length;
        for (let i = rows.length; i < merged.length && rows.length < MAX_ENTRIES; i++) {
            const size = Buffer.byteLength(JSON.stringify(merged[i])) + 1;
            if (size <= remaining) {
                rows.push(merged[i]);
                remaining -= size;
            }
        }
        return catalogBytes(rows);
    }

    return {
        /** 并发目录请求共享当次扫描，后续请求仍能发现新增、修改和删除。 */
        catalog() {
            if (!scanning) {
                scanning = scan().finally(() => { scanning = null; });
            }
            return scanning;
        },

        /** 单文件请求不扫描目录，优先交付经过复检的本机同名战报。 */
        replay(fixture) {
            return localReplay(fixture, true)?.bytes || snapshotData().files[fixture];
        },
    };
}

/**
 * 仅在127.0.0.1启动只读宿主；端口占用时拒绝并保留原宿主，不探测或终止其他进程。
 * options.port可用0让专项分配独立端口；close只关闭此调用创建的server，可重复调用。
 */
async function startReplayResourceServer(options = {}) {
    const projectRoot = path.resolve(options.projectRoot || path.join(__dirname, ".."));
    const directory = path.resolve(options.directory || path.join(projectRoot, "backend/target"));
    const snapshot = path.join(projectRoot, "tools/skill-audit-replays.zip");
    const port = options.port === undefined ? 19091 : options.port;
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("只读资源端口无效");
    }
    const source = createReplaySource(directory, snapshot);
    const server = http.createServer(async (request, response) => {
        const origin = request.headers.origin;
        if (request.method !== "GET") {
            response.writeHead(405, { Allow: "GET" });
            response.end();
            return;
        }
        if (origin && !ALLOWED_ORIGINS.has(origin)) {
            response.writeHead(403);
            response.end();
            return;
        }
        const headers = {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
        };
        try {
            const url = request.url || "";
            if (url !== "/skill-audit.json" && (!url.startsWith("/") || !REPLAY_NAME.test(url.slice(1)))) {
                response.writeHead(404, headers);
                response.end();
                return;
            }
            if (url === "/skill-audit.json") {
                const manifest = await source.catalog();
                response.writeHead(200, { ...headers, "Content-Type": "application/json; charset=utf-8" });
                response.end(manifest);
                return;
            }
            // 单份PB校验只依赖该文件，避免浏览器下载每份战报时重新扫描整目录。
            const resource = source.replay(url.slice(1));
            if (!resource) {
                response.writeHead(404, headers);
                response.end();
                return;
            }
            response.writeHead(200, { ...headers, "Content-Type": "application/octet-stream" });
            response.end(resource);
        } catch {
            response.writeHead(503, headers);
            response.end();
        }
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => {
            server.removeListener("error", reject);
            resolve();
        });
    });
    // 端口绑定成功后分批预热。即使本地文件暂时不可读，后续请求仍可重试。
    void source.catalog().catch(error => console.warn("[技能演示资源] 目录预热失败：", error.message));
    /** 同一拥有者重复卸载共用关闭Promise，不关闭同端口上的后继宿主。 */
    let closing = null;
    return {
        address: server.address(),
        /** 只释放此句柄拥有的监听；重复调用复用同一关闭结果。 */
        close() {
            if (!closing) {
                closing = new Promise((resolve, reject) => {
                    server.close(error => error ? reject(error) : resolve());
                    server.closeIdleConnections?.();
                });
            }
            return closing;
        },
    };
}

module.exports = { startReplayResourceServer };

if (require.main === module) {
    startReplayResourceServer().then(host => {
        console.log("本机只读战报资源已启动：http://127.0.0.1:" + host.address.port + "/skill-audit.json");
        /** 独立命令退出时只释放自己创建的监听，不清理其他进程或后端文件。 */
        const stop = () => { void host.close(); };
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
    }).catch(error => {
        console.error("本机只读战报资源启动失败：", error);
        process.exitCode = 1;
    });
}
