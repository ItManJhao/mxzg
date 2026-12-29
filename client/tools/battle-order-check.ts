/** 独立构造服务端同型战报，验证变身、叛变反击必须来源可追溯且仅消费一次。 */
import { strict as assert } from "node:assert";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";

type Event = { kind: string; sourceId: number; targetId: number; configId: number; [name: string]: string | number | boolean };
const arena = "arena:pvp:00000000-0000-0000-0000-000000000001";
function unit(unitId: number, templateId: number, finalHp: number) {
    return { unitId, templateId, level: 100, position: unitId > 8 ? unitId - 8 : unitId,
        faction: unitId > 8 ? 2 : 1, initialHp: 100, maxHp: 100, finalHp };
}

function phase(sourceId: number, events: Event[], round = 1) {
    return { round, sourceId, events };
}

function cast(sourceId: number, targetId: number, configId: number, skillLevel: number, skillType: number,
    events: Event[] = []): Event[] {
    const fields = { sourceId, targetId, configId, skillLevel, skillType };
    return [{ kind: "skill.begin", ...fields }, ...events, { kind: "skill.end", ...fields }];
}

function hit(sourceId: number, targetId: number, damage: number, dead = false): Event {
    return { kind: "damage", sourceId, targetId, configId: 1080200, actualHpChange: -damage,
        reportedHpChange: -damage, dead };
}

function buff(sourceId: number, targetId: number, configId: number, buffInstanceId: number): Event {
    return { kind: "buff.upsert", sourceId, targetId, configId, buffInstanceId, expiresAtRound: 5, buffValue: 0 };
}

function reject(report: object, reason = /技能开始顺序|变身|受击|队列/): void {
    assert.throws(() => BattleReplayUtils.encodeVerified(report), reason);
}

/** 血线触发顺序为受击、挂 1451、移除 177、原攻击结束、排队的变身技能。 */
function form(panda = true, goddess = false) {
    const listener = buff(2, 2, panda ? 5214101 : 4183101, 1);
    const actor = goddess ? 20 : 10;
    const events = [
        ...cast(actor, 2, goddess ? 200010001 : 101050080, goddess ? 1 : 0, goddess ? 1 : 2, [
            hit(actor, 2, 60), buff(2, 2, panda ? 5214201 : 4183201, 2),
            { ...listener, kind: "buff.remove", removalReason: "trigger-limit" },
        ]),
        ...cast(2, 2, panda ? 105050215 : 104050186, 1, 1),
    ];
    const root = phase(0, [listener]);
    const phases = [root];
    if (goddess) {
        root.events.push({ kind: "goddess-energy", sourceId: 20, targetId: 20, configId: 200010001, goddessEnergy: 0 },
            ...events);
    } else {
        phases.push(phase(10, events));
    }
    phases.push(phase(2, cast(2, 10, 101010010, 0, 2, [hit(2, 10, 100, true)])));
    return { schemaVersion: 1, scenario: goddess ? arena.replace("arena:pvp:", "guild-war:") : arena,
        rounds: 1, outcome: "ATTACKER_WIN", phases,
        units: [unit(2, panda ? 10505021 : 10405018, 40), unit(10, 10105008, 0)],
        goddesses: goddess ? [{ unitId: 20, faction: 2, initialEnergy: 2, finalEnergy: 0,
            goddess: { type: 10101, level: 10, skillId: 200010001, skillLevel: 1, breakLevel: 0, skin: 1 } }] : [] };
}

/** 非公会战的幻化仅展示，不能凭快照向回放注入额外女神技能。 */
function checkGoddessFashion(): void {
    const guild = form(false, true);
    const legacy = guild.goddesses[0];
    const snapshot = (fashionId: number) => ({ ...legacy, initialEnergy: 0, finalEnergy: 0,
        goddess: { ...legacy.goddess, fashionId } });
    const original = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(form()));
    for (const fashionId of [10601, 10701, 10801]) {
        const defender = snapshot(fashionId);
        const attacker = { ...defender, faction: 1, unitId: 19 };
        const battle = { ...form(), goddesses: [attacker, defender] };
        const parsed = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(battle));
        assert.deepEqual(parsed.steps, original.steps);
        assert.deepEqual(parsed.goddesses.map(unit => unit.goddess.fashionId), [fashionId, fashionId]);
        const frozen = { ...guild, goddesses: [{ ...legacy, goddess: defender.goddess }] };
        assert.deepEqual(BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(frozen)).goddesses[0].goddess,
            defender.goddess);
    }
    const actor = snapshot(10701);
    for (const invalid of [
        { ...actor, goddess: legacy.goddess }, snapshot(0), snapshot(10501), snapshot(10901),
        { ...actor, unitId: 19 }, { ...actor, initialEnergy: 1, finalEnergy: 1 },
        { ...actor, goddess: { ...actor.goddess, type: 10201, skillId: 200020001 } },
    ]) {
        reject({ ...form(), goddesses: [invalid] }, /女神/);
    }
    reject({ ...form(), goddesses: [actor, actor] }, /女神/);
    reject({ ...form(), scenario: "chapter:lineup:1", goddesses: [actor] }, /女神/);
    reject({ ...form(), scenario: "shelter:1:1", goddesses: [{ ...actor, faction: 1, unitId: 19 }] }, /女神/);
    reject({ ...guild, goddesses: [{ ...legacy, goddess: snapshot(99999).goddess }] }, /女神/);
    const forged = { ...form(), goddesses: [actor] };
    forged.phases[0].events.push({ kind: "goddess-energy", sourceId: 20, targetId: 20,
        configId: actor.goddess.skillId, goddessEnergy: 1 });
    reject(forged, /事件单位/);
}

function checkForms(): void {
    for (const report of [form(), form(false), form(false, true)]) {
        BattleReplayUtils.encodeVerified(report);
    }
    for (const mutate of [
        (events: Event[]) => events.splice(4, 0, ...events.splice(5)),
        (events: Event[]) => events[5].sourceId = 10,
        (events: Event[]) => events[5].skillLevel = 2,
        (events: Event[]) => events[5].configId = 104050186,
        (events: Event[]) => events[5].targetId = 10,
        (events: Event[]) => events.splice(2, 1),
        (events: Event[]) => events.splice(3, 1),
        (events: Event[]) => events.push(...events.slice(5)),
        (events: Event[]) => events.splice(1, 1),
        (events: Event[]) => events.splice(5, 2),
        (events: Event[]) => events[3].removalReason = "dispel",
        (events: Event[]) => events[1].sourceId = 2,
        (events: Event[]) => events[3].sourceId = 10,
        (events: Event[]) => events.splice(3, 0, ...events.splice(4, 1)),
        (events: Event[]) => events[1].reportedHpChange = -1,
        (events: Event[]) => { events.splice(4, 1); events.shift(); },
        (events: Event[]) => events.splice(2, 0, buff(2, 2, 5214101, 3)),
        (events: Event[]) => {
            events.splice(4, 0, buff(2, 2, 5214101, 3), buff(2, 2, 5214201, 4), { ...events[3], buffInstanceId: 3 });
            events.push(...events.slice(-2));
        },
    ]) {
        const report = form();
        mutate(report.phases[1].events);
        reject(report);
    }
    const missing = form(false);
    missing.phases[0].events.length = 0;
    reject(missing);
    const borrowed = form();
    borrowed.phases[2].events.unshift(...borrowed.phases[1].events.splice(5));
    reject(borrowed);
}

/** 回合准备的持续伤害须能回查上一回合的施加来源、目标和仍有效的效果。 */
function checkPeriodic(): void {
    const report = form();
    const events = report.phases[1].events;
    report.rounds = 2;
    events[1].configId = 1043201;
    events[2].expiresAtRound = 6;
    report.phases[0].events.push(buff(10, 2, 1043201, 3));
    report.phases[1] = phase(0, events.slice(1, 4), 2);
    report.phases[2].round = 2;
    report.phases[2].events.unshift(...events.slice(5));
    BattleReplayUtils.encodeVerified(report);
    report.phases[0].events[1].expiresAtRound = 1;
    reject(report);
    report.phases[0].events[1].expiresAtRound = 5;
    report.phases[0].events[1].sourceId = 2;
    reject(report);
    report.phases[0].events.pop();
    reject(report);
}

/** 反击和护盾反弹均可能让本阶段行动者入队变身，不能以本人为阶段来源直接放行。 */
function checkReturnHits(): void {
    for (const reflection of [0, 4151401, 3203201]) {
        const report = form();
        report.units[1].templateId = reflection ? 10405015 : 10405009;
        const events = report.phases[1].events;
        const strikes = events.slice(1, 4);
        const opening = cast(2, 10, 105050210, 0, 2, [hit(2, 10, 5)]);
        report.phases[0].events.push(buff(10, 10, reflection || 4094104, 3));
        if (reflection) {
            if (reflection === 4151401) strikes[0].configId = reflection;
            opening.splice(1, 0, ...strikes);
        } else {
            opening.push(...cast(10, 2, 104050095, 4, 2, strikes));
        }
        report.phases[1] = phase(2, [...opening, ...events.slice(5)]);
        report.phases[2] = phase(10, cast(10, 2, 101050080, 0, 2, [hit(2, 10, 95, true)]));
        BattleReplayUtils.encodeVerified(report);
        report.phases[0].events.pop();
        reject(report);
    }
}

/** 1013 要在命中时作用于攻击者，反击技能由受击者已安装的 171 精确指定。 */
function counter(sameSide: boolean) {
    const listener = buff(10, 10, sameSide ? 2094104 : 4094104, 1);
    const attacker = sameSide ? 13 : 2;
    const events = [
        ...cast(attacker, 2, 101050080, 0, 2, [hit(attacker, 10, 20)]),
        ...cast(10, attacker, sameSide ? 102050095 : 104050095, 4, 2),
    ];
    return { schemaVersion: 1, scenario: arena, rounds: 1, outcome: "ATTACKER_WIN",
        units: [unit(2, 10105008, 100), unit(10, sameSide ? 10205009 : 10405009, 0), unit(13, 10105008, 0)],
        phases: [phase(0, sameSide ? [listener, buff(2, 13, 1221704, 2)] : [listener]), phase(attacker, events),
            phase(10, cast(10, 2, 101010010, 0, 2, [hit(10, 10, 80, true), hit(10, 13, 100, true)]))] };
}

function checkCounters(): void {
    for (const sameSide of [true, false]) {
        BattleReplayUtils.encodeVerified(counter(sameSide));
        for (const patch of [{ sourceId: 13 }, { configId: 101010010 }, { skillLevel: 5 }, { targetId: 10 }]) {
            const report = counter(sameSide);
            Object.assign(report.phases[1].events[3], patch);
            reject(report);
        }
        const duplicate = counter(sameSide);
        const events = duplicate.phases[1].events;
        events.push(...events.slice(3));
        reject(duplicate);
        const unarmed = counter(sameSide);
        unarmed.phases[0].events.shift();
        reject(unarmed);
    }
    for (const patch of [{ configId: 999999999, skillLevel: 777 }, { configId: 104050090, skillLevel: 0 }, { configId: 101050090, skillLevel: 0 }]) {
        const unknown = counter(false);
        unknown.phases[0].events.length = 0;
        for (const event of unknown.phases[1].events.slice(3)) Object.assign(event, patch);
        reject(unknown);
    }
    const expired = counter(true);
    expired.rounds = 6;
    expired.phases[0].events[0].expiresAtRound = 999;
    expired.phases[1].round = expired.phases[2].round = 6;
    expired.phases.splice(1, 0, ...[2, 3, 4, 5, 6].map(round => phase(0, [], round)));
    reject(expired);
    const noBetrayal = counter(true);
    noBetrayal.phases[0].events.pop();
    reject(noBetrayal);
}

/** 只允许有效的到期事件给本人下一次行动登记恢复，不能跨阶段借用或重放。 */
function checkRestore(): void {
    const early = form();
    const expire = { ...buff(2, 2, 5214201, 2), kind: "buff.remove", removalReason: "expire" };
    early.phases[2].events.unshift(expire, ...cast(2, 2, 105050215, 1, 1));
    reject(early);
    const report = form();
    report.phases.pop();
    report.rounds = 5;
    report.phases.push(phase(0, [], 2), phase(0, [], 3), phase(0, [], 4),
        phase(0, [{ ...buff(2, 2, 5214201, 2), kind: "buff.remove", removalReason: "expire" }], 5),
        phase(2, cast(2, 2, 105050215, 1, 1), 5), phase(10, cast(10, 2, 101050080, 0, 2, [hit(2, 10, 100, true)]), 5));
    BattleReplayUtils.encodeVerified(report);
    const restore = report.phases[report.phases.length - 2].events;
    const prep = report.phases[report.phases.length - 3].events;
    prep.pop();
    restore.unshift(expire);
    reject(report);
    restore.shift();
    prep.push(expire);
    restore.push(...restore);
    reject(report);
    restore.length = 2;
    report.phases[report.phases.length - 3].events.length = 0;
    reject(report);
}

/** 同回合阵亡又复活的原候选可继续行动，下一回合才复活的原阵亡者不能插队。 */
function checkRevivalTurn(): void {
    const revive = { kind: "revival", sourceId: 2, targetId: 3, configId: 1103201,
        actualHpChange: 100, reportedHpChange: 100, dead: false };
    const report = {
        schemaVersion: 1, scenario: arena, rounds: 1, outcome: "ATTACKER_WIN",
        units: [unit(2, 10105010, 100), unit(3, 10101001, 100), unit(10, 10105008, 0)],
        phases: [phase(0, []), phase(10, cast(10, 3, 101050080, 0, 2, [hit(10, 3, 100, true)])),
            phase(2, cast(2, 3, 101050103, 1, 1, [revive])),
            phase(3, cast(3, 10, 101010010, 0, 2, [hit(3, 10, 100, true)]))],
    };
    BattleReplayUtils.encodeVerified(report);
    report.rounds = 2;
    report.phases[2].round = report.phases[3].round = 2;
    report.phases.splice(2, 0, phase(0, [], 2));
    reject(report, /出手阶段/);
}

checkRestore();
checkPeriodic();
checkRevivalTurn();
checkForms();
checkGoddessFashion();
checkReturnHits();
checkCounters();
console.log("PASS battle-order: configured transformations, goddess queue, betrayal and ordinary counters");
