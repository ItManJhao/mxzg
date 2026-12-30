/** 浮空岛七种载荷与空状态请求的双端契约，覆盖跨场防错、本人归属和 64 位伤害。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol, type ReadProtocol, type RoleOperationProtocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_FLOATING_FRAMES;
const output = process.env.MXZG_FLOATING_TS_FRAMES;
const requestId = "e6f7ac3d-9df6-4eee-8717-93b0e0ffdf47";
const roleId = "role";

const sessionDay = "2026-12-29";
const entry = { rank: 1, roleId: "other", name: "浮空", level: 150, headId: 10, borderId: 11,
    totalDamage: 55_000_000_000, bestDamage: 50_000_000_000, lastDamageAt: 1_798_516_800 };
const own = { rank: 2, roleId, name: "本人", level: 85, headId: 1, borderId: 0,
    totalDamage: 15_000_000_000, bestDamage: 10_000_000_000, lastDamageAt: 1_798_516_810 };
const serverTotalDamage = entry.totalDamage + own.totalDamage;
const state = {
    roleId, sessionDay, stage: 2, stageEndAtSeconds: 1_798_552_800, serverTotalDamage,
    ownTotalDamage: own.totalDamage, ownBestDamage: own.bestDamage, remainingAttempts: 1, boughtCount: 0,
    maxBuyCount: 10, nextBuyPrice: 100, topThree: [entry, own], requiredRoleLevel: 85, requiredWorldLevel: 1,
    assetRevision: 4_294_967_299,
};
const challenge = {
    requestId, sessionDay, damage: 5_000_000_000, bestDamage: own.bestDamage, state,
    rewards: [{ itemId: 902034, quantity: 500 }],
    battleReport: { schemaVersion: 1, scenario: "floating:" + sessionDay, rounds: 15, outcome: "DEFENDER_WIN",
        units: [], phases: [], goddesses: [], dragons: [] },
};
const purchase = {
    requestId, sessionDay, boughtCount: 1, paidDiamonds: 100,
    state: { ...state, boughtCount: 1, remainingAttempts: 2, assetRevision: state.assetRevision + 1 },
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
    if (name === Protocol.FLOATING_RANK) {
        reject({ own: { ...own, roleId: "other" } });
        reject({ own: undefined });
        reject({ roleId: "other" });
    } else if (name === Protocol.FLOATING_INFO) {
        reject({ roleId: undefined });
        reject({ assetRevision: -1 });
        reject({ assetRevision: undefined });
    } else {
        reject({ state: undefined });
        reject({ state: { ...state, assetRevision: undefined } });
        reject({ state: { ...state, roleId: "other" } });
        reject({ state: { ...state, assetRevision: -1 } });
    }
    return response;
}

/** 对实际处理器返回的四帧逐字节回读，确保标准战报和本人排行可以完整交付。 */
function checkLiveSamples(folder: string): void {
    const info = GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(folder, Protocol.FLOATING_INFO + ".pb")));
    const owner = (info.body as typeof state).roleId;
    assert(owner);
    for (const name of [Protocol.FLOATING_INFO, Protocol.FLOATING_CHALLENGE, Protocol.FLOATING_BUY_COUNT, Protocol.FLOATING_RANK]) {
        const raw = readFileSync(join(folder, name + ".pb"));
        const frame = GameProtocolCodecUtils.decodeGameFrame(raw);
        assert.equal(frame.name, name);
        MainSocketOptionsUtils.validateResponse(frame, owner);
        assert(raw.length <= GAME_FRAME_LIMIT);
        assert.deepEqual(Buffer.from(GameProtocolCodecUtils.encodeGameFrame(frame)), raw, name);
        if (name === Protocol.FLOATING_CHALLENGE) {
            const body = frame.body as typeof challenge;
            assert.equal(body.battleReport.scenario, "floating:" + sessionDay);
            assert(body.battleReport.phases.length > 0);
            assert.deepEqual(body.rewards, challenge.rewards);
            const replay = body.battleReport;
            const verified = BattleReplayUtils.encodeVerified(replay);
            assert.deepEqual(verified, mxzg.game.BattleReplay.encode(replay).finish());
            assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay, scenario: "floating:2026-02-29" }));
            assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay, rounds: 16 }));
            const units = replay.units as { faction: number; position: number; initialHp: number }[];
            assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay,
                units: units.map(unit => unit.faction === 2 ? { ...unit, position: 5 } : unit) }));
            assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay,
                units: units.map(unit => unit.faction === 1 ? { ...unit, initialHp: unit.initialHp - 1 } : unit) }));
        }
        console.log("PASS floating handler", name, raw.length, "bytes");
    }
}

if (output) {
    assert(!source || resolve(output) !== resolve(source));
    mkdirSync(output, { recursive: true });
}
const request = { requestId, expectedSessionDay: sessionDay };
pair(Protocol.FLOATING_INFO, {}, state);
pair(Protocol.FLOATING_CHALLENGE, request, challenge);
pair(Protocol.FLOATING_BUY_COUNT, { ...request, expectedBoughtCount: 0, expectedPrice: 100 }, purchase);
pair(Protocol.FLOATING_RANK, { sessionDay }, { roleId, sessionDay, serverTotalDamage, entries: [entry, own], own });

const latest: GameFrame = { version: 1, kind: "request", id: requestId, name: Protocol.FLOATING_RANK, body: {} };
assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(latest)), latest);
const wrong = mxzg.game.Frame.encode({ version: 1, kind: "request", id: requestId,
    name: Protocol.FLOATING_BUY_COUNT, floatingIslandsRankRequest: { sessionDay } }).finish();
assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(wrong), /载荷/);
assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({
    ...latest, name: Protocol.FLOATING_BUY_COUNT, body: { ...request, expectedPrice: 100 },
}));
if (process.env.MXZG_FLOATING_SAMPLE_FRAMES) {
    checkLiveSamples(process.env.MXZG_FLOATING_SAMPLE_FRAMES);
}
console.log("PASS floating protocol 8 frames, optional rank date, 64-bit totals and ownership",
    source ? "with Java bytes" : "local");
