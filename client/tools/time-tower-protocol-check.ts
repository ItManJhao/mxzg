/** 时空魔塔独立构造六帧，校验本人归属、64 位战力、跳关明细及 Java 真实战报。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { TIME_TOWER_RULES, timeTowerGuards } from "../assets/scripts/game/config/TimeTowerRules.generated";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol, type ReadProtocol, type RoleOperationProtocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_TIME_TOWER_FRAMES;
const output = process.env.MXZG_TIME_TOWER_TS_FRAMES;
const requestId = "e6f7ac3d-9df6-4eee-8717-93b0e0ffdf47";
const roleId = "role";

const seasonWeek = "2026-12-28";
const entry = { rank: 1, roleId: "other", name: "塔主", level: 150, headId: 10, borderId: 11,
    currentLayer: 1000, power: 50_000_000_000, reachedAt: 1_798_516_800 };
const own = { rank: 51, roleId, name: "本人", level: 95, headId: 1, borderId: 0,
    currentLayer: 6, power: 10_000_000_000, reachedAt: 1_798_516_810 };
const state = {
    roleId, seasonWeek, stage: 2, stageEndAtSeconds: 1_799_003_400, nextStartAtSeconds: 1_799_005_200,
    currentLayer: 6, maxLayer: 6, remainingHearts: 0, maxHearts: 3, weekPass: 6, marks: [5, 1],
    requiredRoleLevel: 95, requiredWorldLevel: 1, teamJewelStars: 25, nextRequiredJewelStars: 0,
    assetRevision: 4_294_967_299,
};
const challenge = {
    requestId, seasonWeek, mission: 2, won: true, mark: 1, jumpedToMission: 6, jumpedCount: 4, state,
    rewards: [{ itemId: 902035, quantity: 50 }], jumpRewards: [{ itemId: 902035, quantity: 200 }],
    battleReport: { schemaVersion: 1, scenario: "timetower:2", rounds: 3, outcome: "ATTACKER_WIN",
        units: [], phases: [], goddesses: [], dragons: [] },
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
    if (name === Protocol.TIME_TOWER_RANK) {
        reject({ own: { ...own, roleId: "other" } });
        reject({ own: undefined });
        reject({ roleId: "other" });
    } else if (name === Protocol.TIME_TOWER_INFO) {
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

/** 所有关卡都造一份守军首击终结的最小战报，逐层篡改位置、模板、等级、星数、人数和残血。 */
function checkAllRosters(): void {
    assert.equal(TIME_TOWER_RULES.limit, 1000);
    assert.equal(TIME_TOWER_RULES.roundLimit, 15);
    for (let mission = 1; mission <= TIME_TOWER_RULES.limit; mission++) {
        const guards = timeTowerGuards(mission).map(([position, templateId, level, star]) => ({
            unitId: 8 + position, position, templateId, level, star, faction: 2, initialHp: 100, maxHp: 100, finalHp: 100,
        }));
        const positions = new Set(guards.map(guard => guard.position));
        assert.equal(guards.length, 6);
        assert.equal(positions.size, 6);
        const hero = { unitId: 1, position: 1, templateId: 10101001, level: 1, star: 1, faction: 1,
            initialHp: 100, maxHp: 100, finalHp: 0 };
        const sourceId = guards[0].unitId;
        const cast = { sourceId, targetId: 1, configId: guards[0].templateId * 10, skillLevel: 0, skillType: 2 };
        const replay = {
            schemaVersion: 1, scenario: "timetower:" + mission, outcome: "DEFENDER_WIN", rounds: 1, units: [hero, ...guards],
            phases: [{ round: 1, sourceId: 0, events: [] }, { round: 1, sourceId, events: [
                { ...cast, kind: "skill.begin" },
                { kind: "damage", sourceId, targetId: 1, configId: 1080200, actualHpChange: -100, reportedHpChange: -100, dead: true },
                { ...cast, kind: "skill.end" },
            ] }],
        };
        BattleReplayUtils.encodeVerified(replay);
        const guard = guards[mission % guards.length];
        const free = [1, 2, 3, 4, 5, 6, 7, 8].find(pos => !positions.has(pos))!;
        const mutate = (fields: object) => BattleReplayUtils.encodeVerified({ ...replay,
            units: replay.units.map(unit => unit === guard ? { ...unit, ...fields } : unit) });
        for (const mutation of [{ level: guard.level + 1 }, { templateId: guard.templateId + 1 },
            { star: guard.star % 14 + 1 }, { position: free, unitId: 8 + free }]) {
            assert.throws(() => mutate(mutation), /战报守军与原配置不符/);
        }
        assert.throws(() => mutate({ initialHp: 99 }), /初始生命未满/);
        assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay, units: replay.units.slice(0, -1) }), /守军/);
        if (mission === 1000) {
            for (const scenario of ["timetower:0", "timetower:01", "timetower:1001", "timetower:1000:1"]) {
                assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay, scenario }), /场景不支持/);
            }
            assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay, rounds: 16 }), /场景不支持/);
        }
    }
    console.log("PASS timeTower 1000 rosters, 6000 mutations, 4 invalid scenarios and 16 rounds rejected");
}

/** 可选读取真实 Java 引擎样本，逐字节复核同源守军和完整事件链。 */
function checkEngineSamples(folder: string): void {
    for (const mission of [1, 7, 721, 722, 999, 1000]) {
        const bytes = readFileSync(join(folder, mission + ".pb"));
        const replay = mxzg.game.BattleReplay.decode(bytes);
        assert.equal(replay.scenario, "timetower:" + mission);
        assert.deepEqual(Buffer.from(BattleReplayUtils.encodeVerified(replay)), bytes);
        assert(bytes.length <= GAME_FRAME_LIMIT);
        console.log("PASS timeTower engine", replay.scenario, replay.rounds, "rounds", replay.outcome, bytes.length, "bytes");
    }
}

/** 对实际处理器响应逐字节回读，确保冻结战报和本人排行可以完整交付。 */
function checkLiveSamples(folder: string): void {
    const info = GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(folder, Protocol.TIME_TOWER_INFO + ".pb")));
    const owner = (info.body as typeof state).roleId;
    assert(owner);
    for (const name of [Protocol.TIME_TOWER_INFO, Protocol.TIME_TOWER_CHALLENGE, Protocol.TIME_TOWER_RANK]) {
        const raw = readFileSync(join(folder, name + ".pb"));
        const frame = GameProtocolCodecUtils.decodeGameFrame(raw);
        assert.equal(frame.name, name);
        MainSocketOptionsUtils.validateResponse(frame, owner);
        assert(raw.length <= GAME_FRAME_LIMIT);
        assert.deepEqual(Buffer.from(GameProtocolCodecUtils.encodeGameFrame(frame)), raw, name);
        if (name === Protocol.TIME_TOWER_CHALLENGE) {
            const body = frame.body as typeof challenge;
            assert.equal(body.battleReport.scenario, "timetower:1");
            assert(body.battleReport.phases.length > 0);
            assert.equal(body.state.remainingHearts, 2);
            assert.deepEqual(BattleReplayUtils.encodeVerified(body.battleReport),
                mxzg.game.BattleReplay.encode(body.battleReport).finish());
        }
        console.log("PASS timeTower handler", name, raw.length, "bytes");
    }
}

if (output) {
    assert(!source || resolve(output) !== resolve(source));
    mkdirSync(output, { recursive: true });
}
const request = { requestId, expectedSeasonWeek: seasonWeek, expectedMission: 2 };
pair(Protocol.TIME_TOWER_INFO, {}, state);
pair(Protocol.TIME_TOWER_CHALLENGE, request, challenge);
pair(Protocol.TIME_TOWER_RANK, { seasonWeek }, { roleId, seasonWeek, entries: [entry], own });

const wrong = mxzg.game.Frame.encode({ version: 1, kind: "request", id: requestId,
    name: Protocol.TIME_TOWER_CHALLENGE, timeTowerRankRequest: { seasonWeek } }).finish();
assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(wrong), /载荷/);
assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ version: 1, kind: "request", id: requestId,
    name: Protocol.TIME_TOWER_CHALLENGE, body: { requestId, expectedSeasonWeek: seasonWeek },
}));
checkAllRosters();
if (process.env.MXZG_TIME_TOWER_REPLAYS) {
    checkEngineSamples(process.env.MXZG_TIME_TOWER_REPLAYS);
}
if (process.env.MXZG_TIME_TOWER_SAMPLE_FRAMES) {
    checkLiveSamples(process.env.MXZG_TIME_TOWER_SAMPLE_FRAMES);
}
console.log("PASS timeTower protocol 6 frames, jump rewards, 64-bit totals and ownership",
    source ? "with Java bytes" : "local");
