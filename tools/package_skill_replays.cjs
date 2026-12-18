/**
 * H5 技能演示快照：从后端测试真实输出提取可播放战报，Creator 构建时复检并发布同源静态文件。
 * 使用客户端的战报与动作预检规则，不连接游戏服务器或读取玩家数据。
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { zipSync, unzipSync } = require("../client/node_modules/fflate");
const esbuild = require("../client/node_modules/esbuild");

const ROOT = path.resolve(__dirname, "..");
const SNAPSHOT = path.join(__dirname, "skill-audit-replays.zip");
const CATALOG = "skill-audit.json";
const REPLAY_NAME = /^[a-z0-9][a-z0-9-]*\.pb$/;
const MAX_BYTES = 2 * 1024 * 1024;

/** 复用客户端完整战报预检，只注入构建所用的同份 Buff 源表。 */
function replayInspector() {
    const compiled = esbuild.buildSync({
        stdin: { resolveDir: ROOT, contents:
            'export { SkillAuditUtils } from "./client/assets/scripts/features/battle/utils/SkillAuditUtils";' },
        bundle: true, platform: "node", format: "cjs", write: false,
    }).outputFiles[0].text;
    const loaded = { exports: {} };
    new Function("module", "exports", "require", compiled)(loaded, loaded.exports, require);
    const buffs = JSON.parse(fs.readFileSync(path.join(ROOT,
        "client/assets/bundles/resources/config/buff.json"), "utf8"));
    return (fixture, bytes) => loaded.exports.SkillAuditUtils.inspectReplay(fixture, bytes,
        { getFileByPath: () => buffs }).map(({ heroId, skillId, level }) => ({ heroId, skillId, level }));
}

/** 记录文件摘要和实际出手。播放端直接读取证据，只有点选演示时才请求对应 PB。 */
function catalogEntry(inspect, fixture, bytes) {
    assert(bytes.length > 0 && bytes.length <= MAX_BYTES, `技能战报大小无效：${fixture}`);
    const skills = inspect(fixture, bytes).sort((left, right) =>
        left.heroId - right.heroId || left.skillId - right.skillId || left.level - right.level);
    assert(skills.length > 0, `技能战报没有真实出手：${fixture}`);
    return { fixture, sha256: createHash("sha256").update(bytes).digest("hex"), skills };
}

/** 保证有效开场样本和完整目录处于浏览器可读取的大小边界。 */
function catalogBytes(replays) {
    assert(replays.some(({ fixture }) => fixture === "chapter-1-1-1-replay.pb"),
        "技能演示快照缺少主线开场真实战报，请先运行技能快照生成测试");
    assert(replays.length <= 2048, "技能演示战报数量超过 2048");
    const bytes = Buffer.from(JSON.stringify({ service: "mxzg-skill-replay", version: 1, schemaVersion: 1, replays }) + "\n");
    assert(bytes.length <= MAX_BYTES, "技能演示目录超过 2MB");
    return bytes;
}

/** 从干净测试输出生成稳定快照；信封、规则夹具或当前动作不支持的样本不会进入快照。 */
function snapshotReplays(source, snapshot = SNAPSHOT) {
    const inspect = replayInspector();
    const replays = [];
    const files = {};
    const rejected = [];
    const names = fs.readdirSync(source, { withFileTypes: true })
        .filter(file => file.isFile() && REPLAY_NAME.test(file.name)).map(file => file.name).sort();
    for (const fixture of names) {
        const bytes = fs.readFileSync(path.join(source, fixture));
        try {
            replays.push(catalogEntry(inspect, fixture, bytes));
            files[fixture] = bytes;
        } catch (error) {
            rejected.push(`${fixture}：${error.message}`);
        }
    }
    files[CATALOG] = catalogBytes(replays);
    fs.writeFileSync(snapshot, zipSync(files, { level: 9, mtime: new Date(1980, 0, 1) }));
    return { replays: replays.length, rejected };
}

/** 发布与本机宿主共用同一套快照校验，目录必须与每份真实出手逐字相符。 */
function readSnapshot(snapshot = SNAPSHOT, inspect = replayInspector()) {
    const files = unzipSync(fs.readFileSync(snapshot));
    const fixtures = Object.keys(files).filter(name => name !== CATALOG).sort();
    assert(fixtures.every(name => REPLAY_NAME.test(name)), "技能演示快照含非法文件名");
    const replays = fixtures.map(fixture => catalogEntry(inspect, fixture, files[fixture]));
    const manifest = catalogBytes(replays);
    assert(files[CATALOG] && manifest.equals(Buffer.from(files[CATALOG])), "技能演示快照与战报不符，请重新生成");
    return { files, replays, manifest };
}

/** 仅在整个快照校验通过后替换构建目录中的演示文件。 */
function publishSkillReplays(build, snapshot = SNAPSHOT) {
    const { files, replays, manifest } = readSnapshot(snapshot);
    const output = path.join(fs.realpathSync(build), "skill-audit");
    fs.mkdirSync(output, { recursive: true });
    assert.equal(fs.realpathSync(output), output, "技能演示目录不能链接到构建目录之外");
    for (const file of fs.readdirSync(output, { withFileTypes: true })) {
        assert(file.isFile() && (file.name === CATALOG || REPLAY_NAME.test(file.name)),
            `技能演示构建目录含意外文件：${file.name}`);
        if (!Object.hasOwn(files, file.name)) {
            fs.unlinkSync(path.join(output, file.name));
        }
    }
    for (const { fixture } of replays) {
        fs.writeFileSync(path.join(output, fixture), files[fixture]);
    }
    fs.writeFileSync(path.join(output, CATALOG), manifest);
    return { replays: replays.length, catalogSha256: createHash("sha256").update(manifest).digest("hex") };
}

module.exports = { replayInspector, catalogEntry, catalogBytes, readSnapshot };

if (require.main === module) {
    const [, , command, directory, snapshot] = process.argv;
    assert(directory && ["snapshot", "publish"].includes(command),
        "用法：node tools/package_skill_replays.cjs snapshot <独立后端测试输出> [快照]，或 publish <H5 构建目录>");
    const result = command === "snapshot" ? snapshotReplays(directory, snapshot) : publishSkillReplays(directory, snapshot);
    console.log(JSON.stringify(result));
}
