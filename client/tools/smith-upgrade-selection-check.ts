/** 铁匠铺双结算选料回归。读取真实策划配置检查混阶点数、模板优先级与词条来源。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SpiritDisplayRow } from "../assets/scripts/game/config/GlobalConfig";
import type { BagSpiritItem } from "../assets/scripts/features/bag/data/BagItemData";
import type { GodEquipmentItem, GodEquipmentUpgradeData } from "../assets/scripts/features/hero/data/HeroUtilityData";
import { SmithUpgradeUtils } from "../assets/scripts/features/smith/utils/SmithUpgradeUtils";

function config<T>(name: string): T {
    return JSON.parse(readFileSync("client/assets/bundles/resources/config/" + name + ".json", "utf8")) as T;
}

function spirit(instanceId: string, row: SpiritDisplayRow): BagSpiritItem {
    return { instanceId, itemId: row.idx, abilityId: 1, skills: [] };
}

const spiritConfig = config<{ rows: SpiritDisplayRow[]; refundItemId: number }>("spirit-display");
const ranks = spiritConfig.rows;
assert.equal(spiritConfig.refundItemId, 901401);
assert.equal(ranks.length, 6);
for (const [index, row] of ranks.entries()) {
    assert.equal(row.combineTarget, ranks[index + 1]?.idx ?? 0);
    assert.equal(row.combineGoldCost > 0, index < ranks.length - 1);
}
const baseId = "base";
const inventory = [
    spirit(baseId, ranks[1]), spirit("higher", ranks[2]), spirit("capped", ranks[5]),
    spirit("lower-1", ranks[0]), spirit("lower-2", ranks[0]),
    ...["same-1", "same-2", "same-3", "same-4"].map(id => spirit(id, ranks[1])),
];
const draft = SmithUpgradeUtils.spiritSelection(inventory, ranks, baseId, ["lower-1", "higher", baseId, "removed"]);
assert.equal(draft.recipe?.combineTarget, ranks[2].idx);
assert.deepEqual(draft.materials.map(item => item.instanceId), ["lower-1"]);
assert.deepEqual(draft.choices.map(item => item.instanceId), ["lower-1", "lower-2", "same-1", "same-2", "same-3", "same-4"]);
const auto = SmithUpgradeUtils.addSpiritMaterials(draft);
assert.deepEqual(auto, ["lower-1", "same-1", "same-2", "same-3", "same-4"]);
const combined = SmithUpgradeUtils.spiritSelection(inventory, ranks, baseId, auto);
assert.equal(combined.points - ranks[1].combineNeedPoints, ranks[0].materialPoints);
assert.deepEqual(SmithUpgradeUtils.spiritSelection(inventory, ranks, "capped", auto).choices, []);
assert.deepEqual(SmithUpgradeUtils.spiritSelection(inventory, ranks, "removed", auto).materials, []);

type Definition = GodEquipmentUpgradeData["definitions"][number];
const { upgrade } = config<{ upgrade: GodEquipmentUpgradeData }>("hero-god-equipment-catalog");
function equipment(instanceId: string, definition: Definition, heroId?: string): GodEquipmentItem {
    const quota = upgrade.qualities.find(row => row.quality === definition.quality)?.count ?? 0;
    const modifiers = upgrade.modifiers.filter(row => row.slot === 1 && row.star === definition.star && row.level === 2)
        .slice(0, quota);
    return { instanceId, templateId: definition.templateId, slot: 1, star: definition.star,
        quality: definition.quality, attributes: definition.attributes, modifiers, heroId };
}

const baseDefinitions = upgrade.definitions.filter(row => row.star === 1);
const [partial, complete, nextComplete] = baseDefinitions.filter(row => row.quality === 2).slice()
    .sort((left, right) => left.templateId - right.templateId);
const capped = upgrade.definitions.find(row => row.star === 5)!;
const godInventory = [
    ...["later-3", "later-2", "later-1"].map(id => equipment(id, nextComplete)),
    equipment("partial-1", partial), equipment("partial-2", partial),
    ...["full-3", "full-2", "full-1", "full-4"].map(id => equipment(id, complete)),
    equipment("worn", partial, "hero"), equipment("capped", capped),
];
const godCandidates = SmithUpgradeUtils.godCandidates(godInventory, upgrade);
assert.equal(godCandidates.length, 9);
assert.deepEqual(SmithUpgradeUtils.autoGodMaterials(godCandidates), ["full-1", "full-2", "full-3"]);
assert.deepEqual(SmithUpgradeUtils.autoGodMaterials(godCandidates.filter(item => item.instanceId.startsWith("partial"))),
    ["partial-1", "partial-2"]);

for (const quality of [2, 3, 4]) {
    const definition = baseDefinitions.find(row => row.quality === quality)!;
    const materials = ["a", "b", "c"].map(id => equipment(id, definition));
    const state = SmithUpgradeUtils.godSelection(materials, upgrade, ["b", "a", "ghost", "c"]);
    assert.equal(state.quota, quality - 2);
    assert.equal(state.next?.star, 2);
    assert.deepEqual(state.materials.map(item => item.instanceId), ["b", "a", "c"]);
    assert.deepEqual(state.recipe?.upStarCost.map(value => value.itemId), [901813, 901816]);
    assert.equal(state.affixes.length, 3 * state.quota);
    for (const [index, affix] of state.affixes.entries()) {
        assert.equal(affix.position, index % state.quota + 1);
        assert.equal(affix.sourceInstanceId, state.materials[affix.materialIndex - 1].instanceId);
        const atNextStar = upgrade.modifiers.find(row => row.slot === 1 && row.star === 2 && row.type === affix.type && row.level === 2);
        assert.deepEqual(affix.after, atNextStar?.attributes);
        assert.notDeepEqual(affix.before, affix.after);
    }
}
console.log("PASS 铁匠铺精灵 1–6 阶混选与溢出、神装完整/残组与封顶过滤、0/1/2 词条及目标星级属性");
