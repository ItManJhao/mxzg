/** 里程碑协议专项，用 Java 独立 H2 生成的实际回包核对二进制互通和资产归属。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { GameProtocolCodecUtils } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

const root = "backend/target/chapter-milestone-";
const fixture = JSON.parse(readFileSync(root + "review.json", "utf8"));
const frame = GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(readFileSync(root + "claimed.pb")));

for (const part of ["claimed", "status", "snapshot"]) {
    const source = part === "claimed" ? frame
        : GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(readFileSync(root + part + ".pb")));
    assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(source)), source);
}
assert.equal(frame.name, Protocol.CHAPTER_MILESTONE_CLAIM);
// Java JSON 将未挂起战斗写为 null，Protobuf 省略该可选字段。
const { pendingBattleId: _pendingBattleId, ...state } = fixture.receipt.state;
assert.deepEqual(frame.body, { ...fixture.receipt, state });
console.log("里程碑 Java 与 TypeScript 协议互通及实际回执检查通过");
