/**
 * V124 Java 竞技场 49×3 级与流血致死 2×3 级原包。check-project 的 talent-replay 专项
 * 从首帧重新解码每个变异用例，校验器和表现预检均使用客户端正式入口。
 */
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { SkillAuditUtils } from "../assets/scripts/features/battle/utils/SkillAuditUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";

// CombatProbe.java、TalentDot.java 两组输出各按文件名升序排列，每帧前为 4 字节小端长度。
const data = gunzipSync(readFileSync("client/tools/fixtures/talent-replays.pb.gz"));
assert.equal(createHash("sha256").update(data).digest("hex"), "476b4cb6c50633341b2c34005620525d68ea8ebc59d5d928538fe839dff7c7c6");
const frames = new Map<string, Buffer>();
const config = JSON.parse(readFileSync("client/assets/bundles/resources/config/buff.json", "utf8"));
const buffs = { getFileByPath: () => config } as Parameters<typeof SkillAuditUtils.inspectReplay>[2];

/** 遍历原始响应，不重写 Frame、技能、生命或结算。失败时列出所有受影响的族与等级。 */
function checkRawFrames(): void {
    const failures: string[] = [];
    let offset = 0;
    for (let i = 0; i < 153; i++) {
        const key = (i < 147 ? "arena-" + (1 + Math.floor(i / 3)) : i < 150 ? "dot-13" : "dot-18") + "-" + (i % 3 + 1);
        const size = data.readUInt32LE(offset);
        offset += 4;
        const bytes = data.subarray(offset, offset + size);
        offset += size;
        frames.set(key, bytes);
        const frame = mxzg.game.Frame.decode(bytes);
        assert(frame.ok && frame.kind === "response" && frame.name === "arena.replay", key);
        try {
            const report = BattleReplayUtils.encodeVerified(frame.arenaReplay);
            SkillAuditUtils.inspectReplay(key + ".pb", report, buffs);
        } catch (error) {
            failures.push(key + " " + error.message);
        }
    }
    assert.equal(offset, data.length);
    console.log(`Java frames accepted ${frames.size - failures.length}/153`);
    assert.deepEqual(failures, []);
}

/** 从同一份原包还原独立对象，避免前一项变异影响下一项。 */
function sample(key: string) {
    const replay = mxzg.game.Frame.decode(frames.get(key)!).arenaReplay;
    const opening = replay.phases[0].events;
    const death = replay.phases.find(p => p.events.some(e => e.dead));
    const phase = replay.phases.find(p => p.events.some(e => e.kind === "revival"));
    const revival = phase.events.find(e => e.kind === "revival");
    return { replay, opening, death, phase, revival };
}

let rejected = 0;

/** 必须在复活链路拒绝，不允许靠后续结算血量不一致兜底。 */
function reject(key: string, reason: string, change: (input: ReturnType<typeof sample>) => void): void {
    const input = sample(key);
    change(input);
    assert.throws(() => BattleReplayUtils.encodeVerified(input.replay), /复活|重生/, key + " " + reason);
    rejected++;
}

/** 仅死者本人可用同等级有效监听，封魂在尸体上保留。 */
function checkOwnership(): void {
    for (const key of ["arena-20-1", "dot-13-1", "dot-18-1"]) {
        reject(key, "伪造同阵营来源", ({ revival }) => { revival.sourceId = 5; });
        reject(key, "伪造被动来源", ({ opening }) => { opening[0].sourceId = 5; });
        reject(key, "未安装", ({ opening }) => { opening.length = 0; });
        reject(key, "重复安装同一被动", ({ opening }) => {
            opening.push({ ...opening[0], buffInstanceId: 88 });
        });
        reject(key, "借用队友被动", ({ opening }) => { opening[0].sourceId = opening[0].targetId = 5; });
        reject(key, "不匹配的效果等级", ({ revival }) => { revival.configId++; });
        reject(key, "把未开放的四级伪装为被动", ({ opening, revival }) => {
            opening[0].configId += 3;
            revival.configId += 3;
        });
        reject(key, "尚未死亡", ({ death }) => {
            const hit = death.events.find(e => e.dead);
            hit.dead = false;
            hit.actualHpChange = -1;
        });
        reject(key, "重复重生", ({ phase, revival }) => {
            phase.events.splice(phase.events.indexOf(revival) + 1, 0, revival);
        });
        reject(key, "封魂仍在", ({ death, opening }) => {
            death.events.unshift({ ...opening[0], sourceId: 10, configId: 8371201, buffInstanceId: 88,
                expiresAtRound: death.round + 4 });
        });
    }
}

/** 圣灵只在死者回合生效，原实例耗尽带回死亡回合，替补占位后不可复生。 */
function checkHolySpirit(): void {
    const key = "arena-20-1";
    reject(key, "同次技能内过早复活", ({ death, phase }) => {
        death.events.splice(-1, 0, ...phase.events);
        phase.events.length = 0;
    });
    reject(key, "死亡第六回合才触发", ({ replay, phase }) => {
        const index = replay.phases.indexOf(phase);
        const round = phase.round;
        for (const next of replay.phases.slice(index)) {
            next.round++;
        }
        replay.rounds++;
        replay.phases.splice(index, 0, { round, sourceId: 0, events: [] });
    });
    reject(key, "驱灵移除了原实例", ({ death, opening }) => {
        death.events.splice(-1, 0, { ...opening[0], kind: "buff.remove", removalReason: "dispel" });
    });
    reject(key, "攻击者带驱灵却漏记移除", ({ opening }) => {
        opening.push({ ...opening[0], sourceId: 13, targetId: 13, configId: 8431101, buffInstanceId: 88, expiresAtRound: 999 });
    });
    reject(key, "漏记原实例消耗", ({ phase }) => { phase.events.pop(); });
    reject(key, "对尸体伪造封魂自然到期", ({ replay, opening, death }) => {
        const seal = { ...opening[0], sourceId: 10, configId: 8371201, buffInstanceId: 88, expiresAtRound: 6 };
        death.events.unshift(seal);
        replay.phases.find(p => p.round === 6 && !p.sourceId).events.push({
            ...seal, kind: "buff.remove", removalReason: "expire",
        });
    });
    reject(key, "伪造死亡回合", ({ phase }) => { phase.events.at(-1).buffValue = 1; });
    reject(key, "用其他实例冒领消耗", ({ phase }) => { phase.events.at(-1).buffInstanceId = 88; });
    reject(key, "助阵占了原位", ({ replay, phase }) => {
        replay.scenario = "guild-war:00000000-0000-0000-0000-000000000001";
        replay.rounds = 15;
        replay.phases = replay.phases.filter(p => p.round <= 15);
        replay.units.push({ ...replay.units[0], unitId: 17, position: 9 });
        phase.events.unshift({ kind: "helper-enter", sourceId: 17, targetId: 2, configId: 13000001 });
    });
}

/** 封魂、驱灵不能套用睡眠等其他效果的移除原因，已安装的实例不能被别的配置覆盖。 */
function checkRevivalBlockers(): void {
    for (const key of ["arena-20-1", "dot-13-1", "dot-18-1"]) {
        for (const reason of ["wake", "break-ice", "detonate", "pure-heart", "counter-crit", "trigger-limit",
            "death", "dispel", "replace", "rebind"]) {
            reject(key, "伪造封魂解除 " + reason, ({ death, opening }) => {
                const seal = { ...opening[0], sourceId: 10, configId: 8371201, buffInstanceId: 88, expiresAtRound: 6 };
                const fake = reason === "rebind" ? { ...seal, configId: 5051303 }
                    : { ...seal, kind: "buff.remove", removalReason: reason };
                death.events.splice(death.events.findIndex(e => e.dead) + 1, 0, seal, fake);
            });
        }
    }
    for (const reason of ["wake", "dispel", "rebind"]) {
        reject("arena-20-1", "伪造驱灵解除 " + reason, ({ opening }) => {
            const ban = { ...opening[0], sourceId: 13, targetId: 13, configId: 8431101,
                buffInstanceId: 88, expiresAtRound: 999 };
            opening.push(ban, reason === "rebind" ? { ...ban, configId: 5051303 }
                : { ...ban, kind: "buff.remove", removalReason: reason });
        });
    }
    // 328 同组新实例替换旧实例，目标存活至第 6 回合才自然过期，不能误拒正常清理。
    const { replay, opening, death } = sample("arena-20-1");
    const seal = { ...opening[0], sourceId: 13, targetId: 5, configId: 8371201,
        buffInstanceId: 88, expiresAtRound: 6 };
    const next = { ...seal, configId: 8371202, buffInstanceId: 89 };
    death.events.splice(1, 0, seal, { ...seal, kind: "buff.remove", removalReason: "replace" }, next);
    replay.phases.find(p => p.round === 6 && !p.sourceId).events.push({
        ...next, kind: "buff.remove", removalReason: "expire",
    });
    BattleReplayUtils.encodeVerified(replay);
}

/** 同阶段致死不可借用其他阶段，即使有普通施法上下文也不能跳过同级被动。 */
function checkImmediateRevival(): void {
    for (const key of ["dot-13-1", "dot-18-1"]) {
        reject(key, "错过死亡阶段", ({ replay, phase, revival }) => {
            phase.events.splice(phase.events.indexOf(revival), 1);
            replay.phases = replay.phases.filter(p => p.round !== 2 || !p.sourceId);
            replay.phases.find(p => p.round === 3 && !p.sourceId).events.unshift(revival);
        });
        reject(key, "伪造流血来源", ({ death }) => { death.events[0].sourceId = 5; });
        reject(key, "将流血伪装为同来源的普攻", ({ death }) => { death.events[0].configId = 5050200; });
        reject(key, "同时篡改回合伤害来源和配置", ({ death }) => {
            Object.assign(death.events[0], { sourceId: 5, configId: 5050200 });
        });
        reject(key, "死亡清理后才请求同阶段复活", ({ phase, revival }) => {
            phase.events.splice(phase.events.indexOf(revival), 1);
            phase.events.push(revival);
        });
        reject(key, "技能内冒领队友的复活", ({ replay, phase, revival }) => {
            phase.events.splice(phase.events.indexOf(revival), 1);
            replay.phases = replay.phases.filter(p => p.round !== 2 || !p.sourceId || p.sourceId === 5);
            replay.phases.find(p => p.round === 2 && p.sourceId === 5).events.splice(1, 0, revival);
        });
    }
    reject("dot-18-3", "技能内也须匹配等级", ({ replay }) => {
        const phase = replay.phases.find(p => p.round === 3 && p.sourceId === 10);
        phase.events.find(e => e.kind === "revival").configId--;
    });
    reject("dot-18-3", "技能内篡改致死伤害来源", ({ replay }) => {
        const phase = replay.phases.find(p => p.round === 3 && p.sourceId === 10);
        phase.events.find(e => e.dead).sourceId = 5;
    });
    reject("arena-20-1", "圣灵冒领伪造技能伤害", ({ death }) => {
        death.events.find(e => e.dead).sourceId = 5;
    });
}

/** 201/203 用子动作记录伤害，必须能还原到这个目标上原施加者的有效实例。 */
function checkRoundActions(): void {
    for (const [parent, child, expires] of [[1011301, 1011401, 3], [5071301, 5071401, 2]]) {
        const { replay, death } = sample("dot-13-1");
        const instance = death.events.find(e => e.kind === "buff.remove").buffInstanceId.toString();
        const statuses = replay.phases.flatMap(p => p.events).filter(e =>
            e.configId === 5051303 && e.targetId === 2 && e.buffInstanceId.toString() === instance);
        assert.equal(statuses.length, 2);
        for (const status of statuses) {
            Object.assign(status, { configId: parent, expiresAtRound: expires });
        }
        const hit = death.events[0];
        hit.configId = child;
        BattleReplayUtils.encodeVerified(replay);
        hit.configId++;
        assert.throws(() => BattleReplayUtils.encodeVerified(replay), /复活/);
        rejected++;
        if (parent === 5071301) {
            hit.configId = child;
            for (const status of statuses) {
                status.expiresAtRound++;
            }
            assert.throws(() => BattleReplayUtils.encodeVerified(replay), /复活/);
            rejected++;
        }
    }
}

/** 第一次流血和后续普通攻击共用三次触发上限。补入第三次的真实消耗，再验证第四次被拒。 */
function checkTriggerLimit(): void {
    const { replay, opening, revival } = sample("dot-18-3");
    const events = replay.phases.find(p => p.round === 4 && p.sourceId === 10).events;
    const hit = events.find(e => e.dead);
    const remove = { ...opening[0], kind: "buff.remove", removalReason: "trigger-limit", buffValue: 3 };
    events.splice(-1, 0, revival, remove, hit);
    BattleReplayUtils.encodeVerified(replay);
    events.splice(-1, 0, revival, hit);
    assert.throws(() => BattleReplayUtils.encodeVerified(replay), /复活|重生/);
    rejected++;
    events.splice(events.indexOf(remove), 1);
    assert.throws(() => BattleReplayUtils.encodeVerified(replay), /复活|重生/);
    rejected++;
}

checkRawFrames();
checkOwnership();
checkHolySpirit();
checkRevivalBlockers();
checkImmediateRevival();
checkRoundActions();
checkTriggerLimit();
console.log(`PASS arena 147/147, DOT 6/6, replay mutations rejected ${rejected}/${rejected}`);
