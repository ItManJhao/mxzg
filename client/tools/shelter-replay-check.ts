/** 庇护所战报专项。V125 Java 实战原包按首战、双残、续战、天赋复活和 100/101/200 层排列。 */
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { SkillAuditUtils } from "../assets/scripts/features/battle/utils/SkillAuditUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";

// 每帧为 4 字节小端长度和原始 BattleReplay，校验解压后的原始归档。
const data = gunzipSync(readFileSync("client/tools/fixtures/shelter-replays.pb.gz"));
assert.equal(createHash("sha256").update(data).digest("hex"), "44e1b9962770b14a4ff3165d24f5b41a5538e427247385e137b19f008a17016e");
const config = JSON.parse(readFileSync("client/assets/bundles/resources/config/buff.json", "utf8"));
const buffs = { getFileByPath: () => config } as Parameters<typeof SkillAuditUtils.inspectReplay>[2];
const samples: Buffer[] = [];
for (let i = 0; i < data.length;) {
    const size = data.readUInt32LE(i);
    i += 4;
    assert(size && i + size <= data.length);
    samples.push(data.subarray(i, i + size));
    i += size;
}
assert.equal(samples.length, 7);

/** 每个反例从同一原包重新解码，要求在对应约束被拒，避免靠后续事件不一致兜底。 */
function reject(bytes: Buffer, reason: RegExp, change: (value: ReturnType<typeof mxzg.game.BattleReplay.decode>) => void): void {
    const report = mxzg.game.BattleReplay.decode(bytes);
    change(report);
    assert.throws(() => BattleReplayUtils.encodeVerified(report), reason);
}

const errors: string[] = [];
for (const bytes of samples) {
    const input = mxzg.game.BattleReplay.decode(bytes);
    try {
        const encoded = BattleReplayUtils.encodeVerified(input);
        const parsed = BattleReplayUtils.parse(encoded);
        assert.equal(parsed.maxRounds, 15);
        assert.deepEqual(parsed.units.map(u => u.unitId), [1, 14]);
        assert.deepEqual(parsed.goddesses, []);
        SkillAuditUtils.inspectReplay("shelter-guard.pb", encoded, buffs);
        console.log(parsed.scenario, input.rounds, parsed.outcome, parsed.units.map(u => [u.initialHp, u.finalHp, u.maxHp]));
    } catch (error) {
        errors.push(input.scenario + " " + error.message);
    }
}
assert.deepEqual(errors, []);
let rejected = 0;
for (const bytes of samples) {
    reject(bytes, /版本或场景/, r => { r.scenario = "shelter:201:1"; });
    reject(bytes, /版本或场景/, r => { r.scenario = "shelter:1:6"; });
    reject(bytes, /庇护所/, r => { r.units[0].position = r.units[0].unitId = 2; });
    reject(bytes, /守军/, r => { r.units[1].templateId++; });
    reject(bytes, /生命范围/, r => { r.units[1].initialHp = 0; });
    reject(bytes, /版本或场景/, r => { r.rounds = 16; });
    rejected += 6;
}

// 锚定双方跨场绝对余血与复活来源，不能用百分比入场或丢弃复活事件。
const first = BattleReplayUtils.parse(samples[1]);
const rematch = BattleReplayUtils.parse(samples[2]);
assert.deepEqual(first.units.map(u => u.finalHp), [1230, 9710]);
assert.deepEqual(rematch.units.map(u => u.initialHp), [1230, 9710]);
assert.equal(BattleReplayUtils.parse(samples[3]).steps.filter(step => step.kind === "revival").length, 1);
reject(samples[3], /复活|重生/, r => {
    const phase = r.phases.find(p => p.events.some(e => e.kind === "revival"));
    phase.events.find(e => e.kind === "revival").sourceId = 14;
});
for (const scenario of ["01:1", "1:01", "0:1", "1:0", "1:1:2", "1:1 "]) {
    reject(samples[0], /版本或场景/, r => { r.scenario = "shelter:" + scenario; });
}
reject(samples[0], /庇护所/, r => { r.units.push({ ...r.units[0], unitId: 2, position: 2 }); });
reject(samples[0], /阵容战报身份/, r => { r.units[1].unitId = 13; });
reject(samples[0], /守军/, r => { r.units[1].level++; });
reject(samples[0], /守军/, r => { r.units[1].star++; });
reject(samples[0], /生命范围/, r => { r.units[0].initialHp = 0; });
reject(samples[0], /生命范围/, r => { r.units[0].initialHp = Number(r.units[0].maxHp) + 1; });
console.log("shelter accepted 7/7, rejected " + rejected + "/42, additional boundaries passed");
