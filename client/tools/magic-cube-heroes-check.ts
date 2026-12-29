/** 共鸣跨模块回归。用真实名册快照、配置和报价器验证槽员展示、试炼真级及占用边界。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Color, Label } from "cc";
import { AltarPreviewUtils } from "../assets/scripts/features/altar/utils/AltarPreviewUtils";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { HeroArtifactUtils } from "../assets/scripts/features/hero/utils/HeroArtifactUtils";
import { HeroCreationUtils } from "../assets/scripts/features/hero/utils/HeroCreationUtils";
import { HeroLevelQuoteUtils } from "../assets/scripts/features/hero/utils/HeroLevelQuoteUtils";
import { HeroPortraitDisplayUtils } from "../assets/scripts/features/hero/utils/HeroPortraitDisplayUtils";
import { HeroRosterUtils } from "../assets/scripts/features/hero/utils/HeroRosterUtils";
import { HeroSnapshotUtils } from "../assets/scripts/features/hero/utils/HeroSnapshotUtils";
import { HeroStarUtils } from "../assets/scripts/features/hero/utils/HeroStarUtils";
import { TimeTempleUtils } from "../assets/scripts/features/timetemple/utils/TimeTempleUtils";
import { TrialViewUtils } from "../assets/scripts/features/trial/utils/TrialViewUtils";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

/** 用游戏实际加载的两份语言包核对参数次序，避免把花括号占位符直接画在窗口上。 */
async function checkLocalizedValues(): Promise<void> {
    for (const locale of ["ja", "zh-Hans"]) {
        await installUiLocale(locale);
        const i18n = GlobalI18n.instance;
        assert.equal(i18n.locale, locale);
        const values = (key: string, ...args: number[]) => {
            const text = i18n.t(key, ...args);
            assert.doesNotMatch(text, /\{\d+\}|\[\d+\]/, key);
            assert.deepEqual(text.match(/\d+/g), args.map(String), `${locale} ${key} ${text}`);
            return text;
        };
        assert.match(values("magicCube.anchor", 250), /Lv\.250/);
        assert.equal(values("magicCube.count", 2, 30), "2 / 30");
        values("magicCube.unlockBody", 50, 2, 101);
        values("magicCube.clearBody", 100);
        values("magicCube.lack", 150, 51);
        assert.equal(values("magicCube.level", 250), locale === "ja" ? "共鳴 Lv.250" : "共鸣 Lv.250");
        assert.equal(values("magicCube.rawLevel", 39), locale === "ja" ? "本来のLv.39" : "真实 Lv.39");
        assert.match(i18n.t("magicCube.training"), locale === "ja" ? /キューブ/ : /魔方/);
    }
}

/** 试炼只借用出阵格的名称和锁。约束真实显示宽度，左上锁不能侵入右上等级区。 */
function checkTrialOverlay(): void {
    const cells = JSON.parse(readFileSync("client/assets/bundles/module/hero/prefabs/FormationHeroCellView.prefab", "utf8"));
    const binding = cells.find(row => row.nameLabel && row.levelLabel && row.lock);
    const box = node => {
        const size = cells[node._components[0].__id__]._contentSize;
        return { x: node._lpos.x, width: size.width * node._lscale.x };
    };
    const caption = cells[binding.nameLabel.__id__];
    const status = box(cells[caption.node.__id__]);
    const lock = box(cells[binding.lock.__id__]);
    const level = box(cells[cells[binding.levelLabel.__id__].node.__id__]);
    assert(lock.x + lock.width / 2 < level.x - level.width);
    assert(caption._enableOutline && caption._outlineWidth >= 2);
    assert(status.width <= 90 && !caption._enableWrapText && caption._overflow === 2);
}

/** 还原高等级共鸣与未入槽的同模板实例，确保真实 0 阶和资格分界没有被展示值覆盖。 */
async function check(): Promise<void> {
    await checkLocalizedValues();
    checkTrialOverlay();
    await ConfigFixtureUtils.installReal();
    const owned = { id: "11111111-1111-4111-a111-111111111111", templateId: 10105010, star: 5,
        level: 39, stage: 0, locked: false, deployed: false };
    const active = HeroSnapshotUtils.readOwnedHero({ ...owned, level: 250, stage: 5,
        resonance: { rawLevel: 39, rawStage: 0 } });
    const copy = { ...owned, id: "22222222-2222-4222-b222-222222222222" };
    const roster = [active, copy];
    const list = HeroRosterUtils.present({ status: "ready", heroes: roster, error: "" }, 0);
    const first = list.cells[0];
    assert.deepEqual(first.resonance, { rawLevel: 39, rawStage: 0 });
    assert.equal(first.level, 250);
    assert.equal(list.cells[1].resonance, undefined);
    const label = { node: {} } as Label;
    HeroPortraitDisplayUtils.paintLevel(label, first.level, first.resonance !== undefined);
    assert.equal(label.string, "250");
    assert.notDeepEqual(label.color, Color.WHITE);
    HeroPortraitDisplayUtils.paintLevel(label, 39);
    assert.deepEqual(label.color, Color.WHITE);
    HeroPortraitDisplayUtils.paintLevel(label, null);
    assert.equal(label.node.active, false);
    // 助战候选继承实时名册的共鸣色，复用给无该字段的冻结助战行时不得沿用。
    const paints = [];
    const portrait = { getComponent: () => ({ show: row => paints.push(row.resonance), button: {} }) } as any;
    TrialViewUtils.hero(portrait, { ...active, resonance: { rawLevel: 40, rawStage: 0 } });
    TrialViewUtils.hero(portrait, { templateId: active.templateId, level: 250, star: 5 });
    assert.deepEqual(paints, [{ rawLevel: 40, rawStage: 0 }, undefined]);
    assert.equal(TrialViewUtils.qualified(active), false);
    assert.equal(TrialViewUtils.qualified({ ...active, resonance: { rawLevel: 40, rawStage: 0 } }), true);
    assert.equal(TrialViewUtils.qualified({ ...copy, level: 40 }), true);
    assert.equal(TrialViewUtils.qualified(copy), false);

    // 同级同阶的共鸣槽员仍不能培养或作为材料。主体选择和普通同模材料应保留。
    const equal = { ...active, level: 39, stage: 0 };
    for (const hero of [active, equal]) {
        assert.equal(HeroLevelQuoteUtils.describe(hero, 1e8, 1e8).status, "resonating");
        assert.equal(HeroLevelQuoteUtils.describeStage(hero, 1e8, 1e8).status, "resonating");
    }
    const row = { templateId: 0, element: 0, star: 5, row: 0, count: 1, label: "", replacementItemId: null };
    assert.deepEqual(HeroCreationUtils.bases(owned.templateId, 5, roster, []), roster);
    assert.deepEqual(HeroStarUtils.candidates(active, row, roster, []), [copy]);
    assert.deepEqual(HeroStarUtils.candidates(copy, row, roster, []), []);
    assert.deepEqual(HeroArtifactUtils.candidates(copy, { ...row, replacementItemId: 0 }, roster), []);
    const candidates = AltarPreviewUtils.candidates(roster, [], 0);
    assert(candidates.find(value => value.hero.id === active.id)?.blocked);
    assert.deepEqual(AltarPreviewUtils.autoSelect(candidates, 2), [copy.id]);
    assert.deepEqual(AltarPreviewUtils.sacrifice([active], 0), AltarPreviewUtils.sacrifice([owned], 0));
    const overview = { roleId: "role", assetRevision: 1, sources: [{ heroId: active.id, switchBlock: "", rollbackBlock: "" }], materialIds: [] };
    for (const tab of ["switch", "rollback"] as const) {
        const sources = TimeTempleUtils.sources(overview, [{ ...active, star: 10 }], tab);
        assert.equal(sources[0].blocked, "MAGIC_CUBE_IN_SLOT");
    }

    const items = JSON.parse(readFileSync("client/assets/bundles/resources/config/item.json", "utf8")).rows;
    const crystal = items.find(item => item.idx === 902047);
    assert(ItemDetailUtils.fromItemStall(crystal));
    assert(!ItemDetailUtils.fromItemStall({ ...crystal, source: '[{"source":86}]' }));
    assert(!ItemDetailUtils.fromItemStall({ ...crystal, idx: 902048 }));
}

check().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
