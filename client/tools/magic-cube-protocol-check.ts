/** 共鸣魔方 V135 五组双向帧，校验角色、嵌套状态版本和新旧名册的可选字段。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { HeroSnapshotUtils } from "../assets/scripts/features/hero/utils/HeroSnapshotUtils";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_MAGIC_CUBE_FRAMES;
const output = process.env.MXZG_MAGIC_CUBE_TS_FRAMES;
const heroId = "49747d5f-799f-471a-a10d-059f5367393f";
const requestId = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
const roleId = "role";
const assetRevision = 4_294_967_299;

const state = {
    roleId, assetRevision, openSlots: 2, anchorLevel: 350, anchorStage: 10,
    guardians: ["a", "b", "c", "d", "e", "f"],
    slots: [
        { slotIndex: 1, heroId, cooldownUntilSeconds: 0 },
        { slotIndex: 2, cooldownUntilSeconds: 4_294_967_301 },
    ],
};

/** 浏览器和服务端须独立生成相同字节，导出源和读取源不可重叠。 */
function check(frame: GameFrame): GameFrame {
    const file = frame.name + "-" + frame.kind + ".pb";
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
    const read = name === Protocol.MAGIC_CUBE_STATE;
    const result = read ? state : { roleId, assetRevision, requestId, operation: name, state };
    const response = check({ ...frame, kind: "response", ok: true, body: result });
    MainSocketOptionsUtils.validateResponse(response, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
    for (const version of [undefined, -1]) {
        const invalid = { ...response, body: { ...result, assetRevision: version } };
        assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
    }
    if (!read) {
        for (const nested of [undefined, { ...state, roleId: "other" }, { ...state, assetRevision: assetRevision - 1 }]) {
            const invalid = { ...response, body: { ...result, state: nested } };
            assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
        }
    }
}

/** 保持旧英雄无共鸣字段，低星共鸣时不覆盖原始阶段零值。 */
function heroFields(): void {
    const { Hero } = mxzg.game;
    for (const resonance of [undefined, { rawLevel: 1, rawStage: 0 }]) {
        const hero = { id: heroId, templateId: 10105008, level: resonance ? 350 : 1,
            stage: resonance ? 5 : 0, star: 5, resonance };
        const owned = HeroSnapshotUtils.readOwnedHero(Hero.toObject(Hero.decode(Hero.encode(hero).finish())));
        assert.deepEqual(owned.resonance, resonance);
        assert.equal(owned.level, hero.level);
        assert.equal(owned.stage, hero.stage);
        assert.equal(owned.star, 5);
    }
}

if (output) {
    assert(!source || resolve(output) !== resolve(source));
    mkdirSync(output, { recursive: true });
}
pair(Protocol.MAGIC_CUBE_STATE, {});
pair(Protocol.MAGIC_CUBE_PLACE, { requestId, slotIndex: 1, heroId });
pair(Protocol.MAGIC_CUBE_REMOVE, { requestId, slotIndex: 1 });
pair(Protocol.MAGIC_CUBE_UNLOCK, { requestId, expectedOpenCount: 1 });
pair(Protocol.MAGIC_CUBE_CLEAR_COOLDOWN, { requestId, slotIndex: 2 });
heroFields();
console.log("PASS magic cube protocol 10 frames + optional resonance", source ? "with Java bytes" : "local");
