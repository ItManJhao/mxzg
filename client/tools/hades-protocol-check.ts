/** 冥域魔都协议验收。TS 与 Java 分别编码四组请求和响应，检查本人排行和回执内角色归属。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol, type ReadProtocol, type RoleOperationProtocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_HADES_FRAMES;
const output = process.env.MXZG_HADES_TS_FRAMES;
const requestId = "e6f7ac3d-9df6-4eee-8717-93b0e0ffdf47";
const roleId = "role";
const state = {
    roleId, domain1Floor: 1, domain1ReachedAt: 1_812_345_678, domain1Power: 5_000_000_000,
    domain2Floor: 0, domain2ReachedAt: 0, domain2Power: 0, sweepCount: 0, maxSweepCount: 6,
    resetAtSeconds: 1_812_384_000, requiredRoleLevel: 140, requiredWorldLevel: 1, assetRevision: 4_294_967_299,
};
const entry = { rank: 1, roleId: "other", name: "魔都", level: 150, headId: 10, borderId: 11,
    floor: 12, power: 6_000_000_000, reachedAt: 1_812_345_000 };
const own = { rank: 0, roleId, name: "本人", level: 140, headId: 1, borderId: 0, floor: 0, power: 0, reachedAt: 0 };
const challenge = {
    requestId, domain: 1, floor: 1, won: true, firstClear: true, state,
    rewards: [{ itemId: 901904, quantity: 1 }, { itemId: 906201, quantity: 10 }, { itemId: 1031001, quantity: 1 }],
    battleReport: { schemaVersion: 1, scenario: "hades:1:1", rounds: 30, outcome: "ATTACKER_WIN",
        units: [], phases: [], goddesses: [], dragons: [] },
};
const sweep = {
    requestId, domain: 1, sweptFloor: 1, sweepCount: 1, state: { ...state, sweepCount: 1 },
    rewards: [{ itemId: 1031001, quantity: 1 }, { itemId: 904001, quantity: 1 }, { itemId: 904201, quantity: 1 }],
};

/** 校验 oneof 方向、逐字节往返及帧上限。启用外部帧时与 Java 独立编码结果对比。 */
function check(frame: GameFrame): GameFrame {
    const name = frame.name + "-" + frame.kind + ".pb";
    const bytes = Buffer.from(GameProtocolCodecUtils.encodeGameFrame(frame));
    const actual = source ? readFileSync(join(source, name)) : bytes;
    const decoded = GameProtocolCodecUtils.decodeGameFrame(actual);
    assert(bytes.length <= GAME_FRAME_LIMIT);
    assert.deepEqual(actual, bytes, name);
    assert.deepEqual(decoded, frame, name);
    assert.deepEqual(Buffer.from(GameProtocolCodecUtils.encodeGameFrame(decoded)), bytes, name);
    if (output) {
        writeFileSync(join(output, name), bytes);
    }
    return decoded;
}

/** 当前连接角色匹配时才可交付。榜单他人条目允许使用不同角色，own 仅限本人。 */
function pair(name: ReadProtocol | RoleOperationProtocol, body: object, result: object): GameFrame {
    const frame: GameFrame = { version: 1, kind: "request", name, id: requestId, connectionId: "a", body };
    check(frame);
    const response = check({ ...frame, kind: "response", ok: true, body: result });
    MainSocketOptionsUtils.validateResponse(response, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
    const reject = (overrides: object) => assert.throws(() =>
        MainSocketOptionsUtils.validateResponse({ ...response, body: { ...result, ...overrides } }, roleId));
    if (name === Protocol.HADES_RANK) {
        reject({ own: { ...own, roleId: "other" } });
        reject({ own: undefined });
        reject({ roleId: "other" });
    } else if (name === Protocol.HADES_INFO) {
        reject({ roleId: undefined });
        reject({ assetRevision: -1 });
    } else {
        reject({ state: undefined });
        reject({ state: { ...state, roleId: "other" } });
        reject({ state: { ...state, assetRevision: -1 } });
    }
    return response;
}

/** 按独立战报原始字节核对实际单波战报通过挑战回执编解码后没有字段丢失。 */
function battleSamples(folder: string, response: GameFrame): void {
    const { BattleReplay } = mxzg.game;
    for (const domain of [1, 2]) {
        for (const floor of [1, 6, 7, 12]) {
            const raw = readFileSync(join(folder, domain + "-" + floor + ".pb"));
            const battleReport = BattleReplay.toObject(BattleReplay.decode(raw), { longs: Number, arrays: true });
            assert.equal(battleReport.scenario, "hades:" + domain + ":" + floor);
            assert(battleReport.units.length >= 2 && battleReport.phases.length > 0);
            const body = { ...challenge, domain, floor, battleReport };
            const bytes = GameProtocolCodecUtils.encodeGameFrame({ ...response, body });
            const decoded = GameProtocolCodecUtils.decodeGameFrame(bytes).body as typeof body;
            assert.deepEqual(Buffer.from(BattleReplay.encode(decoded.battleReport).finish()), raw);
            assert(bytes.byteLength <= GAME_FRAME_LIMIT);
            console.log("PASS", battleReport.scenario, "report", raw.length, "frame", bytes.byteLength);
        }
    }
}

if (output) {
    assert(!source || resolve(output) !== resolve(source));
    mkdirSync(output, { recursive: true });
}
pair(Protocol.HADES_INFO, {}, state);
const response = pair(Protocol.HADES_CHALLENGE, { requestId, domain: 1, expectedFloor: 1 }, challenge);
pair(Protocol.HADES_SWEEP, { requestId, domain: 1, expectedSweepCount: 0 }, sweep);
pair(Protocol.HADES_RANK, { domain: 2 }, { roleId, domain: 2, entries: [entry], own });
const wrong = mxzg.game.Frame.encode({ version: 1, kind: "request", id: requestId,
    name: Protocol.HADES_SWEEP, hadesRankRequest: { domain: 2 } }).finish();
assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(wrong), /载荷/);
if (process.env.MXZG_HADES_BATTLE_FRAMES) {
    battleSamples(process.env.MXZG_HADES_BATTLE_FRAMES, response);
}
console.log("PASS hades protocol 8 frames and ownership", source ? "with Java bytes" : "local");
