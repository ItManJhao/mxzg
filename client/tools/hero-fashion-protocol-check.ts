/** 英雄皮肤协议与旧英雄/战报兼容校验。可独立导出 TS 帧或核对同目录名的 Java 样本。 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { HeroSnapshotUtils } from "../assets/scripts/features/hero/utils/HeroSnapshotUtils";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

const source = process.env.MXZG_HERO_FASHION_FRAMES;
const output = process.env.MXZG_HERO_FASHION_TS_FRAMES;
const heroId = "49747d5f-799f-471a-a10d-059f5367393f";
const requestId = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
const roleId = "role";
const assetRevision = 4_294_967_299;
const fashionId = 30101001;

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

/** 状态和所有写回执均受会话归属、资产版本校验。 */
function pair(name: string, body: object, result: object): void {
    const frame: GameFrame = { version: 1, kind: "request", name, id: requestId, connectionId: "a", body };
    check(frame);
    const response = check({ ...frame, kind: "response", ok: true, body: { roleId, assetRevision, ...result } });
    MainSocketOptionsUtils.validateResponse(response, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
    for (const version of [undefined, -1]) {
        const invalid = { ...response, body: { ...result, roleId, assetRevision: version } };
        assert.throws(() => MainSocketOptionsUtils.validateResponse(invalid, roleId));
    }
}

/** 保持旧快照和战报版本；携带皮肤时仅使用各自快照里的外观。 */
function optionalFields(): void {
    const { Hero, BattleReplayUnit } = mxzg.game;
    const hero = { id: heroId, templateId: 10105008, level: 100, star: 5 };
    const unit = { templateId: hero.templateId, level: 100, position: 1, initialHp: 100, maxHp: 100, finalHp: 90 };
    for (const skin of [{}, { fashionId, portraitIconId: fashionId }]) {
        const owned = Hero.decode(Hero.encode({ ...hero, fashionId: skin.fashionId }).finish());
        assert.equal(HeroSnapshotUtils.readOwnedHero(Hero.toObject(owned)).fashionId, skin.fashionId);
        const attacker = BattleReplayUnit.decode(BattleReplayUnit.encode({ ...unit, ...skin, unitId: 1, faction: 1 }).finish());
        const [parsed] = BattleReplayUtils.validateUnits([attacker, { ...unit, unitId: 2, faction: 2 }]);
        assert.equal(parsed.fashionId, skin.fashionId);
        assert.equal(parsed.portraitIconId, skin.portraitIconId ?? null);
    }
}

if (output) {
    assert(!source || resolve(output) !== resolve(source));
    mkdirSync(output, { recursive: true });
}
pair(Protocol.HERO_FASHION_STATE, {}, {
    fashions: [{ fashionId, templateId: 10105008, level: 0, endTimeSeconds: 4_294_967_301 }],
    shop: { open: true, reason: "", blockedFashionIds: [30201211, 30305001], sandboxEnabled: true,
        serverDay: 8, minimumLevel: 24, minimumDay: 8 },
});
const base = { requestId, fashionId, level: 0, endTimeSeconds: 0, fragments: 0 };
pair(Protocol.HERO_FASHION_ACTIVATE, { requestId, itemId: 906202 }, { ...base, operation: Protocol.HERO_FASHION_ACTIVATE });
pair(Protocol.HERO_FASHION_EQUIP, { requestId, heroId, fashionId: 0 },
    { ...base, operation: Protocol.HERO_FASHION_EQUIP, fashionId: 0 });
pair(Protocol.HERO_FASHION_UPGRADE, { requestId, fashionId, expectedLevel: 0 },
    { ...base, operation: Protocol.HERO_FASHION_UPGRADE, level: 1, fragments: 10 });
pair(Protocol.HERO_FASHION_DECOMPOSE, { requestId, itemId: 906203, quantity: 2 },
    { ...base, operation: Protocol.HERO_FASHION_DECOMPOSE, fragments: 20 });
optionalFields();
console.log("PASS hero fashion protocol 10 frames", source ? "with Java bytes" : "local");
