/** 遗迹战报契约。固定双波来自隔离 Java 预检，指定样本目录时同步核验整表 396 波。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import type { RuinsChallengeReceipt } from "../assets/scripts/features/ruins/data/RuinsData";

const decode = (path: string) => mxzg.game.BattleReplay.decode(readFileSync(path));
const archive = process.env.MXZG_RUINS_REPLAYS;
if (archive) {
    const errors: string[] = [];
    let count = 0;
    for (let id = 1; id <= 360; id++) {
        for (let wave = 1; wave <= (id % 10 === 0 ? 2 : 1); wave++) {
            const raw = decode(join(archive, `ruins-${id}-${wave}.bin`));
            try {
                const parsed = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(raw));
                assert.equal(parsed.scenario, `ruins:${id}:${wave}`);
                assert.equal(parsed.maxRounds, 15);
                count++;
            } catch (error) {
                errors.push(raw.scenario + " " + String(error));
            }
        }
    }
    assert.deepEqual(errors, []);
    assert.equal(count, 396);
    console.log("PASS 396 Java ruins reports");
}

const sample = (wave: number) => decode(`client/tools/fixtures/ruins-10-${wave}.pb`);
const receipt = { missionId: 10, battleReports: [sample(1), sample(2)] } as unknown as RuinsChallengeReceipt;
for (const scenario of ["ruins:10:3", "ruins:9:2", "ruins:010:1", "ruins:361:1"]) {
    const invalid = sample(1);
    invalid.scenario = scenario;
    assert.throws(() => BattleReplayUtils.encodeVerified(invalid));
}
for (const side of [1, 2]) {
    const report = sample(1);
    const unit = report.units.find(row => row.faction === side)!;
    unit.initialHp = 1;
    assert.throws(() => BattleReplayUtils.encodeVerified(report), /初始生命/);
}
const badGuard = sample(2);
badGuard.units.find(unit => unit.faction === 2)!.templateId++;
assert.throws(() => BattleReplayUtils.encodeVerified(badGuard), /守军/);

let now = 1;
const manager = new BattleSessionManager(() => now);
const active = manager.startRuins(receipt, String);
manager.attach(active, () => {});
manager.setSpeed(active, 2);
manager.finish(active);
assert.equal(active.title, "2");
assert.equal(active.report.scenario, "ruins:10:2");
assert.equal(active.finished, false);
manager.finish(active, true);
manager.detach(active);
assert.equal(manager.get("ruins")?.payload, receipt);
assert.equal(manager.hasTimer, false);
manager.clear(active);
const hidden = manager.startRuins(receipt, String);
manager.setSpeed(hidden, 2);
now += hidden.timeline.duration / 2 + 5;
assert.equal(manager.get("ruins")?.title, "2");
assert.equal(hidden.logicalMs, 10);
now += hidden.timeline.duration;
assert.equal(manager.get("ruins")?.finished, true);
assert.equal(manager.hasTimer, false);
manager.clear(hidden);
const skipped = manager.startRuins(receipt, String);
manager.finish(skipped, true);
assert.equal(manager.snapshot().length, 0);
assert.equal(manager.get("ruins")?.finished, true);
manager.resetSession();
assert.equal(manager.get("ruins"), undefined);
assert.equal(manager.hasTimer, false);
console.log("PASS ruins sequential/background/skip/reset");
