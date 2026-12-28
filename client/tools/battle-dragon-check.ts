/** 圣龙战报协议回归。模拟首轮击杀，保留空槽顺序，验证守方无需补一次出手。 */
import { strict as assert } from "node:assert";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";

function battle() {
    const skill = { sourceId: 21, targetId: 10, configId: 400020001, skillLevel: 5, skillType: 1 };
    const dragons = [1, 2].map(faction => ({
        faction, unitId: 20 + faction, levelIndex: 217, stage: 7, relicUnlock: 4,
        slotSkills: [skill.configId, 0, 0, 0], slotSkillLevels: [5, 0, 0, 0],
    }));
    const units = [1, 2].map(faction => ({
        faction, unitId: 2 + (faction - 1) * 8, position: 2, templateId: 10101001, level: 80,
        initialHp: 1, maxHp: 1, finalHp: faction === 1 ? 1 : 0,
    }));
    const events = [
        { ...skill, kind: "skill.begin", dragonNextRound: 4 },
        { kind: "damage", sourceId: 21, targetId: 10, configId: 11002205, actualHpChange: -1, reportedHpChange: -221127, dead: true },
        { ...skill, kind: "skill.end" },
    ];
    return {
        schemaVersion: 1, scenario: "guild-war:00000000-0000-4000-8000-000000000001",
        outcome: "ATTACKER_WIN", rounds: 1, units, dragons, phases: [{ round: 1, sourceId: 0, events }],
    };
}

const data = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(battle()));
assert.equal(data.dragons?.length, 2);
assert.equal(data.steps[0].dragonNextRound, 4);
assert.equal(data.steps.filter(step => step.kind === "skill.begin").length, 1);
const mutations: Array<(value: ReturnType<typeof battle>) => void> = [
    r => { r.dragons[0].unitId = 20; },
    r => { r.dragons[0].faction = 2; },
    r => { r.dragons.push(r.dragons[0]); },
    r => { r.dragons[0].levelIndex = 218; },
    r => { r.dragons[0].stage = 6; },
    r => { r.dragons[0].relicUnlock = 3; },
    r => { r.dragons[0].slotSkills.pop(); },
    r => { r.dragons[0].slotSkillLevels[0] = 6; },
    r => { r.dragons[0].slotSkillLevels[1] = 1; },
    r => { r.dragons[0].slotSkills.reverse(); r.dragons[0].slotSkillLevels.reverse(); },
    r => { r.dragons[1].slotSkills[2] = 400020001; r.dragons[1].slotSkillLevels[2] = 3; },
    r => { r.phases[0].events[0].dragonNextRound = 5; },
    r => { r.phases[0].events[0].targetId = 2; },
    r => { r.phases[0].events[1].targetId = 22; },
    r => { r.phases[0].events[2].sourceId = 22; },
    r => { r.dragons = []; },
];
for (const mutate of mutations) {
    const value = battle();
    mutate(value);
    assert.throws(() => BattleReplayUtils.encodeVerified(value));
}
console.log("PASS dragon first strike and", mutations.length, "invalid replays");
