/** 时空魔塔展示回归。读取实表和打包语言，验证预览、战果、来源及上限含义。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { HeroCatalog } from "../assets/scripts/features/hero/utils/HeroCatalog";
import { TimeTowerView } from "../assets/scripts/features/timetower/ui/TimeTowerView";
import { TimeTowerEvent } from "../assets/scripts/features/timetower/utils/TimeTowerEvent";
import { TimeTowerPresentationUtils as Display } from "../assets/scripts/features/timetower/utils/TimeTowerPresentationUtils";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { TIME_TOWER_RULES, timeTowerFloor, timeTowerGuards } from "../assets/scripts/game/config/TimeTowerRules.generated";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

/** 来源按原表 77 解析。先关道具详情，再交应用判断等级。 */
function source(): void {
    const row = ProjectConfigStore.instance.requireConfig(GlobalConfig.Item, 902035);
    assert(ItemDetailUtils.hasSource(row.source, 77));
    assert(!ItemDetailUtils.hasSource(row.source, 76));
    const actions: string[] = [];
    const stop = GlobalEvent.instance.on(TimeTowerEvent.Open, () => actions.push("open"));
    try {
        const view = new BagInfoView() as any;
        view.detail = ItemDetailUtils.read(row, { inventory: true });
        assert.equal(view.detail.bottomAction, "source");
        assert.equal(view.detail.detailLabel, GlobalI18n.instance.t("timetower.title"));
        view.closeAction = () => actions.push("close");
        view.showSourceNotice();
        assert.deepEqual(actions, ["close", "open"]);
    } finally {
        stop();
    }
}

/** 检查 1,000 关图标和奖励格容量。展示模板与真实守军不能互相推导。 */
function guards(): void {
    const prefab = JSON.parse(readFileSync("client/assets/bundles/module/timetower/prefabs/TimeTowerResultView.prefab", "utf8"));
    const result = prefab.find((component: any) => component.extraItems);
    const templates = new Set<number>();
    for (let mission = 1; mission <= TIME_TOWER_RULES.limit; mission++) {
        const floor = timeTowerFloor(mission)!;
        const lineup = timeTowerGuards(mission);
        assert.equal(lineup.length, 6);
        assert.equal(new Set(lineup.map(unit => unit[0])).size, 6);
        templates.add(floor.heroTemplateId);
        lineup.forEach(unit => templates.add(unit[1]));
        assert(floor.rewards.length <= result.baseItems.length);
        const extras = new Set<number>();
        for (let next = mission + 1; floor.type === 1 && timeTowerFloor(next)?.type === 1; next++) {
            timeTowerFloor(next)!.rewards.forEach(item => extras.add(item.itemId));
        }
        assert(extras.size <= result.extraItems.length);
    }
    for (const id of templates) {
        assert(HeroCatalog.find(id)?.icon, String(id));
    }
    for (const mission of [19, 56]) {
        assert(new Set(timeTowerGuards(mission).map(unit => unit[3])).size > 1);
    }
    for (const mission of [142, 195]) {
        assert(!timeTowerGuards(mission).some(unit => unit[1] === timeTowerFloor(mission)!.heroTemplateId));
    }
}

/** 即使个人最高与当前同为 0 或 6，也要正常预览下一关。 */
function progress(layer: number): void {
    const view = new TimeTowerView() as any;
    const fields = ["current", "week", "remaining", "tokens", "mission", "marks", "full", "jewels", "caption"];
    for (const field of fields) {
        view[field] = { node: {}, setKey(key: string, ...args: unknown[]) { view[field].text = [key, ...args]; } };
    }
    view.controller = { state: { currentLayer: layer, maxLayer: layer, stage: 2, remainingHearts: 3, marks: [] } };
    view.tick = () => {};
    view.preview = {};
    view.rank = {};
    view.showFloor = (row: { mission: number }) => assert.equal(row.mission, Math.min(layer + 1, 1000));
    view.paint();
    assert.deepEqual(view.current.text, ["timetower.progress", layer, 1000]);
    assert.equal(view.preview.active, layer < 1000);
    assert.equal(view.full.node.active, layer === 1000);
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    guards();
    [0, 6, 721, 999, 1000].forEach(progress);
    assert.deepEqual(Display.result({ won: true, mark: 1, jumpedCount: 5 }), { title: "timetower.win", grade: "SSS", jump: true });
    assert.deepEqual(Display.result({ won: true, mark: 0, jumpedCount: 0 }), { title: "timetower.win", grade: "", jump: false });
    assert.deepEqual(Display.result({ won: false, mark: 0, jumpedCount: 0 }), { title: "timetower.loss", grade: "", jump: false });
    assert.equal(Display.marks([1, 2, 3, 4, 5]), "SSS · SS · S · A · B");
    for (const locale of ["zh-Hans", "ja"]) {
        await installUiLocale(locale);
        source();
        assert(GlobalI18n.instance.t("timetower.rankHelp").includes("23:30"));
        assert(GlobalI18n.instance.t("timetower.jump", 5, 6).includes("6"));
        assert(GlobalI18n.instance.t("timetower.missing", 24, 25).includes("25"));
    }
    console.log("PASS timeTower: 6000 guards, 1000 floor previews, record vs limit, result, source 77 and both locales");
}

void main();
