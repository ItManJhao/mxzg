/** 羁绊幻化 V136 双向帧，核对角色和资产版本、真实任务奖与女神新旧外观。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_GODDESS_FASHION_FRAMES;
const output = process.env.MXZG_GODDESS_FASHION_TS_FRAMES;
const requestId = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
const roleId = "role";
const assetRevision = 4_294_967_299;

const state = {
    roleId, assetRevision, activeTypes: [2, 3], equippedType: 2,
    tasks: [
        { taskId: 100100, progress: 70, target: 70, claimed: true },
        { taskId: 100200, progress: 99, target: 100, claimed: false },
        { taskId: 100300, progress: 0, target: 2, claimed: false },
        { taskId: 100400, progress: 20, target: 20, claimed: false },
    ],
    allGoddessesUnlocked: true,
};
const actual = {
    roleId, items: [{ itemId: 900002, requested: 50, credited: 50, ignored: 0, reason: "NONE" }],
    wallet: { goldBefore: 0, diamondsBefore: 100, goldAfter: 0, diamondsAfter: 150 },
    stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] },
    heroes: [],
};

/** 浏览器和服务端须独立生成相同字节，导出源和读取源不可重叠。 */
function check(frame: GameFrame, suffix = ""): GameFrame {
    const file = frame.name + "-" + frame.kind + suffix + ".pb";
    const bytes = Buffer.from(GameProtocolCodecUtils.encodeGameFrame(frame));
    assert(bytes.length <= GAME_FRAME_LIMIT);
    const wire = source ? readFileSync(join(source, file)) : bytes;
    const decoded = GameProtocolCodecUtils.decodeGameFrame(wire);
    assert.deepEqual(decoded, frame, file);
    assert.deepEqual(wire, bytes, file);
    assert.deepEqual(Buffer.from(GameProtocolCodecUtils.encodeGameFrame(decoded)), bytes, file);
    if (output) {
        writeFileSync(join(output, file), bytes);
    }
    return decoded;
}

/** 回执与其冻结状态必须归属同一角色和资产版本。 */
function pair(name: string, body: object): void {
    const frame: GameFrame = { version: 1, kind: "request", name, id: requestId, connectionId: "a", body };
    check(frame);
    const read = name === Protocol.GODDESS_FASHION_STATE;
    const claim = name === Protocol.GODDESS_FASHION_CLAIM_TASK;
    const result = read ? state : { roleId, assetRevision, requestId, operation: name, state, ...(claim ? { actual } : {}) };
    const response = check({ ...frame, kind: "response", ok: true, body: result });
    MainSocketOptionsUtils.validateResponse(response, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
    for (const version of [undefined, -1]) {
        const invalid = { ...response, body: { ...result, assetRevision: version } };
        assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
    }
    if (claim) {
        const mismatch = { ...response, body: { ...result, actual: { ...actual, roleId: "other" } } };
        assert.throws(() => MainSocketOptionsUtils.validateResponse(mismatch, roleId));
    }
    if (!read) {
        for (const nested of [undefined, { ...state, roleId: "other" }, { ...state, assetRevision: assetRevision - 1 }]) {
            const invalid = { ...response, body: { ...result, state: nested } };
            assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
        }
    }
}

/** 旧培养状态及 schema 1 战报允许没有幻化。新外观不覆盖原培养皮肤。 */
function appearances(): void {
    const response = { version: 1, kind: "response", id: requestId, connectionId: "a", ok: true } as const;
    for (const equipped of [false, true]) {
        const suffix = equipped ? "-fashion" : "-legacy";
        check({ ...response, name: Protocol.GODDESS_INFO, body: {
            version: 0, vipLevel: 13, requiredTrainingVip: 13, level: 1, experience: 0, skillLevel: 1,
            breakLevel: 0, refineLevel: 0, goddesses: [], training: [], maxHp: 1800, attack: 200,
            soulCount: 3, soulLimit: 30, soulHpPerPoint: 500, soulAttackPerPoint: 50,
            washLevel: 1, washMaxLevel: 200, resetCount: 0, washAttributes: [], nextWashAddAttributes: [],
            ...(equipped ? { equippedFashionId: 10701 } : {}),
        } }, suffix);
        const goddess = { type: 10101, level: 1, skillId: 200010001, skillLevel: 1, breakLevel: 0, skin: 1,
            ...(equipped ? { fashionId: 10701 } : {}) };
        const replay = { schemaVersion: 1, scenario: "guild-war:" + requestId, outcome: "ATTACKER_WIN", rounds: 1,
            units: [], phases: [], dragons: [], goddesses: [{ unitId: 19, faction: 1, goddess, initialEnergy: 0, finalEnergy: 1 }] };
        check({ ...response, name: Protocol.GUILD_WAR_REPLAY, body: { battleId: requestId, replay } }, suffix);
    }
}

/** 对照隔离库导出的真实战报。走正式解码和播放校验，分别核对攻守阵营的冻结外观。 */
function battleSamples(folder: string): void {
    const expected: Record<string, number[]> = {
        main: [10601], "guild-boss": [10601], "world-boss": [10601], tower: [10601],
        daily: [10601], rainbow: [10601], "ruins-1": [10601], "ruins-10-1": [10601],
        "ruins-10-2": [10601], trial: [10601], dreamland: [10601], arena: [10601, 10801],
        plunder: [10801, 10601], "trial-pvp": [10801, 10601], "guild-war": [10701],
    };
    const files = readdirSync(folder).filter(file => file.endsWith(".pb")).sort();
    assert.deepEqual(files, Object.keys(expected).map(name => name + ".pb").sort());
    const { BattleReplay } = mxzg.game;
    for (const file of files) {
        const name = file.slice(0, -3);
        const bytes = readFileSync(join(folder, file));
        const wire = BattleReplay.toObject(BattleReplay.decode(bytes), { longs: Number, arrays: true });
        const encoded = BattleReplayUtils.encodeVerified(wire);
        assert.deepEqual(Buffer.from(encoded), bytes, file);
        const parsed = BattleReplayUtils.parse(encoded);
        const ids = parsed.goddesses.map(unit => unit.goddess.fashionId);
        assert.deepEqual(ids, expected[name], file);
        parsed.goddesses.forEach((unit, index) => {
            assert.equal(unit.faction, index + 1, file);
            assert.equal(unit.goddess.type, name === "guild-war" ? 10201 : 10101, file);
        });
        console.log("PASS", file, parsed.scenario, parsed.outcome, "bytes", bytes.length,
            "steps", parsed.steps.length, "fashion", ids.join("/"));
    }
}

if (output) {
    assert(!source || resolve(output) !== resolve(source));
    mkdirSync(output, { recursive: true });
}
pair(Protocol.GODDESS_FASHION_STATE, {});
pair(Protocol.GODDESS_FASHION_SMELT, { requestId, recipeId: 1, quantity: 60 });
pair(Protocol.GODDESS_FASHION_ACTIVATE, { requestId, type: 3 });
pair(Protocol.GODDESS_FASHION_CLAIM_TASK, { requestId, taskId: 100100 });
pair(Protocol.GODDESS_FASHION_EQUIP, { requestId, type: 2 });
appearances();
if (process.env.MXZG_GODDESS_FASHION_BATTLES) {
    battleSamples(process.env.MXZG_GODDESS_FASHION_BATTLES);
}
console.log("PASS goddess fashion protocol 10 frames + 4 legacy/fashion responses", source ? "with Java bytes" : "local");
