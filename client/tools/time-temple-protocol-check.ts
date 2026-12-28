/** 校对时光神殿 4 对信封的字段、版本和角色归属。指定样本目录后对照独立生成的 Java 帧。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_TIME_TEMPLE_FRAMES;
const output = process.env.MXZG_TIME_TEMPLE_TS_FRAMES;

/** 每次检查都独立编码、解码，禁止字节漂移和超限。 */
function checkFrame(frame: GameFrame): GameFrame {
    const bytes = Buffer.from(GameProtocolCodecUtils.encodeGameFrame(frame));
    assert(bytes.length <= GAME_FRAME_LIMIT);
    const file = frame.name + "-" + frame.kind + ".pb";
    const original = source ? readFileSync(join(source, file)) : bytes;
    const decoded = GameProtocolCodecUtils.decodeGameFrame(original);
    assert.deepEqual(decoded, frame, file);
    assert.deepEqual(original, bytes, file);
    assert.deepEqual(Buffer.from(GameProtocolCodecUtils.encodeGameFrame(decoded)), bytes, file);
    if (output) {
        writeFileSync(join(output, file), bytes);
    }
    return decoded;
}

/** 读写均绑定当前角色及资产版本，实例 ID 不转换为数字。 */
export function checkTimeTempleWire(): void {
    if (output) {
        assert(!source || resolve(output) !== resolve(source));
        mkdirSync(output, { recursive: true });
    }
    const roleId = "role";
    const requestId = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    const assetRevision = 4_294_967_299;
    const heroId = "9007199254740993";
    const materialIds = ["a", "b", "c", "d", "e"];
    const rewards = [{ itemId: 901809, quantity: 1 }, { itemId: 900001, quantity: 50219556 }];
    const command = { requestId, heroId, expectedTemplateId: 10105007, expectedStar: 10,
        expectedEvolutionLevel: 0, expectedLevel: 250, expectedWatchCost: 10 };
    const result = { roleId, assetRevision, heroId, level: 200, watchCost: 10, rewards };
    const samples = [
        [Protocol.TIME_TEMPLE_OVERVIEW, {}, { roleId, assetRevision,
            sources: [{ heroId, switchBlock: "", rollbackBlock: "" }], materialIds }],
        [Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW, { heroId }, result],
        [Protocol.TIME_TEMPLE_ROLLBACK, { ...command, targetTemplateId: 0, materialIds: [] },
            { ...result, requestId, operation: Protocol.TIME_TEMPLE_ROLLBACK, templateId: 10105007, star: 9 }],
        [Protocol.TIME_TEMPLE_SWITCH, { ...command, targetTemplateId: 10105008, materialIds },
            { ...result, requestId, operation: Protocol.TIME_TEMPLE_SWITCH, templateId: 10105008, star: 10, level: 250, rewards: [] }],
    ] as const;
    for (const [name, payload, body] of samples) {
        const frame = { version: 1, name, kind: "request", id: requestId, connectionId: "a", body: payload } as GameFrame;
        checkFrame(frame);
        const response = checkFrame({ ...frame, kind: "response", ok: true, body });
        MainSocketOptionsUtils.validateResponse(response, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
        for (const version of [undefined, -1]) {
            const invalid = { ...response, body: { ...body, assetRevision: version } };
            assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
        }
    }
    console.log("PASS time temple protocol", samples.length * 2, "frames", source ? "with Java bytes" : "local");
}

checkTimeTempleWire();
