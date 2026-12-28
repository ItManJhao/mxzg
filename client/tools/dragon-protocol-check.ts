/** 校对圣龙 11 对信封的字段、版本和角色归属。指定样本目录后对照独立生成的 Java 帧。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_DRAGON_FRAMES;
const output = process.env.MXZG_DRAGON_TS_FRAMES;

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

/** 显式免费报价、空圣物槽、已过期且正在鉴定的第二槽、超过 32 位的版本和累充均应保留。 */
export function checkDragonWire(): void {
    if (output) {
        assert(!source || resolve(output) !== resolve(source));
        mkdirSync(output, { recursive: true });
    }
    const roleId = "dragon-role";
    const requestId = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    const assetRevision = 4_294_967_299;
    const state = {
        roleId, assetRevision, open: true, serverTimeSeconds: 1_800_000_000, levelIndex: 65, relicUnlock: 4,
        roomLevel: 3, roomSpeed: 14, relicIds: [2011001, 0, 2013011, 0],
        slots: [{ slot: 2, remainsId: 902023, startedAtSeconds: 1_799_999_900, speedPoints: 0, targetPoints: 2_400_000 }],
        pity: [1, 0, 9], collection: [2011001, 2013011], secondSlotActive: false, privilegeEndsAtSeconds: 1_800_000_000,
        shopPurchased: 12, shopLimit: 12, shopPrice: 1_800_000, shopResetAtSeconds: 1_800_028_800,
        totalRecharge: 4_294_967_297, power: 123456,
    };
    const samples = [
        [Protocol.DRAGON_STATUS, {}],
        [Protocol.DRAGON_SHOP_BUY, { requestId, count: 12 }],
        [Protocol.DRAGON_LEVEL_UP, { requestId, expectedLevelIndex: 64 }],
        [Protocol.DRAGON_ROOM_UPGRADE, { requestId, expectedRoomLevel: 2, heroIds: ["6916586c-03d7-4d5e-abb8-9dbdb6a8dfff", "cd405098-7cd3-440e-9623-dde361bf3002"] }],
        [Protocol.DRAGON_IDENTIFY_START, { requestId, slot: 2, remainsId: 902023 }],
        [Protocol.DRAGON_IDENTIFY_SPEED, { requestId, slot: 2, itemId: 902011, count: 3, autoBuy: false, expectedCostDiamonds: 0 }],
        [Protocol.DRAGON_IDENTIFY_FINISH, { requestId }],
        [Protocol.DRAGON_RELIC_EQUIP, { requestId, slot: 1, relicId: 0 }],
        [Protocol.DRAGON_RELIC_SWAP, { requestId, relicIds: [2011001, 0, 2013011, 0] }],
        [Protocol.DRAGON_RELIC_UPGRADE, { requestId, slot: 0, relicId: 2011003 }],
        [Protocol.DRAGON_RELIC_DISMANTLE, { requestId, relicId: 2011004, count: 3 }],
    ] as const;
    for (const [name, payload] of samples) {
        const frame = { version: 1, name, kind: "request", id: requestId, connectionId: "a", body: payload } as GameFrame;
        checkFrame(frame);
        const receipt = { roleId, requestId, operation: name, receiptId: "receipt", assetRevision, state,
            costDiamonds: 0, rewards: [{ itemId: 902001, quantity: 45 }] };
        const body = name === Protocol.DRAGON_STATUS ? state : receipt;
        const response = checkFrame({ ...frame, kind: "response", ok: true, body });
        MainSocketOptionsUtils.validateResponse(response, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
        assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...response, body: {} }, roleId));
        if (name !== Protocol.DRAGON_STATUS) {
            for (const snapshot of [undefined, { ...state, roleId: "other" }, { ...state, assetRevision: 1 }]) {
                const invalid = { ...response, body: { ...receipt, state: snapshot } };
                assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
            }
        }
    }
    console.log("PASS dragon protocol", samples.length * 2, "frames", source ? "with Java bytes" : "local");
}

checkDragonWire();
