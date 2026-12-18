/**
 * 只读技能演示资源专项：用版本化战报检查快照回退、目录覆盖、完整动作预检及编辑器拥有者生命周期。
 * 只在自有临时目录和随机本机端口工作，不连接玩家数据库，不启动Creator或占用日常19091。
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const vm = require("node:vm");
const { unzipSync } = require("../client/node_modules/fflate");
const { startReplayResourceServer } = require("./serve_battle_replay.cjs");

/** 项目根目录仅用于读取战报快照、编解码器和扩展源码；临时输出限定在client/temp。 */
const root = path.resolve(__dirname, "..");
/** 本专项拥有的临时父目录，结束时验证绝对路径再删除本次唯一子目录。 */
const tempRoot = path.join(root, "client/temp");

/** 使用项目真实编解码器给快照注入单一错误，确保服务拒绝可解码但不可播放的文件。 */
function loadReplayCodec() {
    const esbuild = require("../client/node_modules/esbuild");
    const source = fs.readFileSync(path.join(root,
        "client/assets/scripts/game/protocol/GameProtocol.generated.ts"), "utf8");
    const compiled = esbuild.transformSync(source, { loader: "ts", format: "cjs" }).code;
    const loaded = { exports: {} };
    new Function("module", "exports", "require", compiled)(loaded, loaded.exports, require);
    return loaded.exports.mxzg.game.BattleReplay;
}

/** 用真实HTTP请求读取随机本机宿主，返回原响应头和字节，不自动跟随重定向。 */
async function request(port, resource, options = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({ hostname: "127.0.0.1", port, path: resource, method: options.method || "GET",
            headers: options.origin ? { Origin: options.origin } : {} }, response => {
            const chunks = [];
            response.on("data", value => chunks.push(value));
            response.on("end", () => resolve({ status: response.statusCode, headers: response.headers,
                bytes: Buffer.concat(chunks) }));
        });
        req.on("error", reject);
        req.end();
    });
}

/** 在独立VM加载扩展，注入可控启动口，避免测试编辑器生命周期时监听真实端口。 */
function extensionFixture(start) {
    const filename = path.join(root, "client/extensions/mxzg-bag-build/main.js");
    const warnings = [];
    const context = { exports: {}, __dirname: path.dirname(filename),
        require: name => name === "node:path" ? path : { startReplayResourceServer: start },
        console: { log() {}, warn(message) { warnings.push(message); } } };
    vm.runInNewContext(fs.readFileSync(filename, "utf8"), context, { filename });
    return { extension: context.exports, warnings };
}

/** 检查重复load、迟到load/unload及占用失败都只处理自己拥有的宿主。 */
async function checkExtensionOwnership() {
    let starts = 0;
    let closes = 0;
    let options;
    const first = extensionFixture(async value => {
        starts++;
        options = value;
        return { close: async () => { closes++; } };
    });
    await Promise.all([first.extension.load(), first.extension.load()]);
    await first.extension.load();
    assert.equal(starts, 1, "同次启用不能重复监听");
    assert.equal(options.projectRoot, root, "扩展路径必须指向实际仓库根");
    await first.extension.unload();
    await first.extension.unload();
    assert.equal(closes, 1, "重复卸载只关一次自有宿主");
    await first.extension.load();
    await first.extension.unload();
    assert.equal(starts, 2, "完成卸载后允许再次启用");
    assert.equal(closes, 2);

    let fulfill;
    const late = extensionFixture(() => new Promise(resolve => { fulfill = resolve; }));
    const loading = late.extension.load();
    const unloading = late.extension.unload();
    fulfill({ close: async () => { closes++; } });
    await Promise.all([loading, unloading]);
    assert.equal(closes, 3, "卸载后的迟到启动必须自行关闭");

    const failed = extensionFixture(async () => { throw Object.assign(new Error("busy"), { code: "EADDRINUSE" }); });
    await failed.extension.load();
    await failed.extension.unload();
    assert.equal(closes, 3, "占用失败不得关闭任何他人宿主");
    assert.equal(failed.warnings.length, 1);
    assert.ok(failed.warnings[0].includes("不会关闭其他进程"));
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "client/extensions/mxzg-bag-build/package.json"), "utf8"));
    assert.equal(pkg.main, "./main.js");
    const actualEntry = require(path.join(root, "client/extensions/mxzg-bag-build/main.js"));
    assert.equal(typeof actualEntry.load, "function", "实际编辑器入口能解析项目资源工具路径");
    assert.equal(typeof actualEntry.unload, "function");
    const builder = require(path.join(root, "client/extensions/mxzg-bag-build/builder.js"));
    assert.deepEqual(Object.keys(builder.configs).sort(), ["web-desktop", "web-mobile"]);
    assert.ok(!fs.readFileSync(path.join(root, "client/extensions/mxzg-bag-build/builder.js"), "utf8").includes("startReplay"),
        "构建工作进程不启动资源宿主");
}

/** 通过 HTTP 检查空目录回退、同名优先级和目录变化，不依赖开发机上残留的测试输出。 */
async function checkReplaySources(port, directory) {
    const files = unzipSync(fs.readFileSync(path.join(__dirname, "skill-audit-replays.zip")));
    const expected = JSON.parse(Buffer.from(files["skill-audit.json"]));
    const catalog = await request(port, "/skill-audit.json", { origin: "http://localhost:7456" });
    assert.equal(catalog.status, 200);
    assert.equal(catalog.headers["access-control-allow-origin"], "http://localhost:7456");
    assert.equal(catalog.headers["access-control-allow-credentials"], undefined);
    assert.equal(catalog.headers["cache-control"], "no-store");
    const parsed = JSON.parse(catalog.bytes);
    assert.equal(parsed.service, "mxzg-skill-replay");
    assert.equal(parsed.version, 1);
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.replays.length, expected.replays.length, "mvn clean 后仍有完整演示快照");
    assert.deepEqual(parsed.replays, expected.replays);
    const first = expected.replays.find(entry => entry.fixture === "chapter-1-1-1-replay.pb");
    assert.deepEqual(first.skills, [
        { heroId: 10101001, skillId: 101010010, level: 0 },
        { heroId: 10101001, skillId: 101010011, level: 1 },
    ], "精确按出手者模板和等级索引，去重出手且不猜被动");
    const bytes = Buffer.from(files[first.fixture]);
    const original = await request(port, "/" + first.fixture, { origin: "http://127.0.0.1:7456" });
    assert.deepEqual(original.bytes, bytes, "可从版本快照直接读取原始 PB");

    fs.mkdirSync(directory);
    const readIndex = async () => JSON.parse((await request(port, "/skill-audit.json")).bytes).replays;
    assert.deepEqual(await readIndex(), expected.replays, "空目录同样回退快照");
    const codec = loadReplayCodec();
    const arena = expected.replays.find(entry => entry.fixture === "audit-20-limit.pb");
    assert.ok(arena, "版本快照保留真实 20 回合竞技场边界战报");
    const twenty = Buffer.from(files[arena.fixture]);
    const arenaReplay = codec.decode(twenty);
    assert.equal(arenaReplay.rounds, 20);
    assert.deepEqual((await request(port, "/" + arena.fixture)).bytes, twenty);
    fs.writeFileSync(path.join(directory, "twenty-rounds.pb"), twenty);
    fs.writeFileSync(path.join(directory, "too-many-rounds.pb"), codec.encode({ ...arenaReplay, rounds: 21 }).finish());
    const withArena = await readIndex();
    assert.equal(withArena.length, expected.replays.length + 1);
    assert.deepEqual(withArena.find(entry => entry.fixture === "twenty-rounds.pb"), { ...arena, fixture: "twenty-rounds.pb" });
    assert.deepEqual((await request(port, "/twenty-rounds.pb")).bytes, twenty, "合法 20 回合本机战报可下载");
    assert.equal((await request(port, "/too-many-rounds.pb")).status, 404);
    fs.unlinkSync(path.join(directory, "twenty-rounds.pb"));

    const replay = codec.decode(bytes);
    fs.writeFileSync(path.join(directory, "wrong-version.pb"), codec.encode({ ...replay, schemaVersion: 2 }).finish());
    const action = replay.phases.flatMap(phase => phase.events).find(event => event.kind === "presentation");
    action.configId = 2147483647;
    const badAction = codec.encode(replay).finish();
    fs.writeFileSync(path.join(directory, "missing-action.pb"), badAction);
    fs.writeFileSync(path.join(directory, "invalid.pb"), Buffer.from([255, 255]));
    fs.writeFileSync(path.join(directory, "oversized.pb"), Buffer.alloc(2 * 1024 * 1024 + 1));
    fs.writeFileSync(path.join(directory, "UPPER.pb"), bytes);
    fs.mkdirSync(path.join(directory, "directory.pb"));
    assert.deepEqual(await readIndex(), expected.replays, "不可播放、超限或非法文件不能污染目录");
    const alternate = expected.replays.find(entry => entry.sha256 !== first.sha256);
    const replacement = Buffer.from(files[alternate.fixture]);
    assert.equal((await request(port, "/upper.pb")).status, 404, "Windows 下也禁止借用大写文件名");
    const shadow = path.join(directory, first.fixture.toUpperCase());
    fs.writeFileSync(shadow, replacement);
    assert.deepEqual((await request(port, "/" + first.fixture)).bytes, bytes, "目录未收录的大小写别名不能覆盖快照");
    fs.unlinkSync(shadow);
    const override = path.join(directory, first.fixture);
    fs.writeFileSync(override, replacement);
    fs.writeFileSync(path.join(directory, "new-test-replay.pb"), bytes);
    const refreshed = await readIndex();
    assert.equal(refreshed.length, expected.replays.length + 1, "同名合并，新增文件无需白名单");
    assert.deepEqual(refreshed.find(entry => entry.fixture === first.fixture), { ...alternate, fixture: first.fixture });
    assert.deepEqual(refreshed.find(entry => entry.fixture === "new-test-replay.pb"), { ...first, fixture: "new-test-replay.pb" });
    assert.deepEqual((await request(port, "/" + first.fixture)).bytes, replacement, "目录和下载使用同一优先级");
    fs.writeFileSync(override, badAction);
    assert.deepEqual((await request(port, "/" + first.fixture)).bytes, bytes, "同名坏包不能覆盖已验证快照");
    assert.deepEqual((await readIndex()).find(entry => entry.fixture === first.fixture), first);
    fs.unlinkSync(override);
    fs.unlinkSync(path.join(directory, "new-test-replay.pb"));
    assert.deepEqual(await readIndex(), expected.replays, "本机战报删除后恢复完整快照");
    assert.equal((await request(port, "/new-test-replay.pb")).status, 404, "删除后的字节不再缓存");
}

/** 执行目录/HTTP完整边界，最终释放自有宿主和临时文件。 */
async function main() {
    fs.mkdirSync(tempRoot, { recursive: true });
    const work = fs.mkdtempSync(path.join(tempRoot, "skill-replay-server-check-"));
    const directory = path.join(work, "target");
    let host = null;
    try {
        host = await startReplayResourceServer({ projectRoot: root, directory, port: 0 });
        const port = host.address.port;
        assert.equal(host.address.address, "127.0.0.1");
        await checkReplaySources(port, directory);
        for (const resource of ["/../game.proto", "/%2e%2e/game.proto", "/chapter-1-1-1-replay.pb?x=1",
            "/UPPER.pb", "/invalid.pb", "/directory.pb", "/missing-action.pb", "/wrong-version.pb"]) {
            assert.equal((await request(port, resource)).status, 404, resource);
        }
        assert.equal((await request(port, "/skill-audit.json", { origin: "https://example.com" })).status, 403);
        assert.equal((await request(port, "/skill-audit.json", { origin: "null" })).status, 403);
        assert.equal((await request(port, "/skill-audit.json")).status, 200, "无Origin的本机程序仍可读取只读资源");
        assert.equal((await request(port, "/oversized.pb")).status, 404, "超过客户端2MiB上限的PB不发布");
        assert.equal((await request(port, "/skill-audit.json", { method: "POST" })).status, 405);
        await assert.rejects(startReplayResourceServer({ projectRoot: root, directory, port }),
            error => error.code === "EADDRINUSE");
        assert.equal((await request(port, "/skill-audit.json")).status, 200, "占用失败不影响原宿主");
        const closing = host.close();
        assert.equal(host.close(), closing);
        await closing;
        host = null;
        await checkExtensionOwnership();
        console.log("PASS 技能演示资源：快照回退、同名覆盖、20回合、完整预检、原PB读取、路径/CORS、占用保护及扩展生命周期");
    } finally {
        await host?.close();
        assert.ok(path.resolve(work).startsWith(path.resolve(tempRoot) + path.sep + "skill-replay-server-check-"));
        fs.rmSync(work, { recursive: true, force: true });
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
