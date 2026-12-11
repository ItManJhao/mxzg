/** 女神布阵本地化回归，检验复用横幅、四语面板状态和选择回调的生命周期。 */
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { Button, Label, Node } from "cc";
import type { GoddessListEntry } from "../assets/scripts/features/goddess/data/GoddessViewData";
import { GoddessModel } from "../assets/scripts/features/goddess/GoddessModel";
import { GoddessView } from "../assets/scripts/features/goddess/ui/GoddessView";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { GoddessSelectCell } from "../assets/scripts/features/goddess/ui/GoddessSelectCell";
import { GoddessPresentationUtils } from "../assets/scripts/features/goddess/utils/GoddessPresentationUtils";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { I18nSprite } from "../assets/scripts/kernel/framework/ui/I18nSprite";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { installUiLocale } from "./LocalizedUiFixture";

class BannerFixture extends I18nSprite {
    public mount(): void { super.onEnable(); }
    public unmount(): void { super.onDestroy(); }
}

class ButtonFixture extends UIButton {
    public mount(): void { super.onLoad(); super.onEnable(); }
    public release(): void { super.onDestroy(); }
}

class CellFixture extends GoddessSelectCell {
    public mount(): void { super.onLoad(); }
    public discard(): void { super.onDisable(); }
    public release(): void { super.onDestroy(); }
}

function entry(type: number, unlocked: boolean): GoddessListEntry {
    return { type, unlocked, requiredVip: 3, skillId: 200010001, skin: 1 };
}

/** VIP0 看见全目录和各门槛，培养视图保持隐藏。 */
async function checkVipZeroOverview(): Promise<void> {
    const prefab = JSON.parse(readFileSync("client/assets/bundles/module/goddess/prefabs/GoddessView.prefab", "utf8"));
    const view = prefab.find(node => node.overview && node.detail);
    const detailLayer = prefab[view.detail.__id__];
    const oldBackdrop = prefab.find(node => node._name === "GoddessHallMask");
    assert.equal(prefab[oldBackdrop._parent.__id__], detailLayer, "培养背景与详情一同隐藏，避免盖住 VIP0 总览");
    const previousMount = BattleSpineService.instance.mountNamedSpine;
    const mounted: string[] = [];
    BattleSpineService.instance.mountNamedSpine = (_host, id) => { mounted.push(id); };
    const captions: I18nText[] = [];
    const mountCaption = () => {
        const node = new Node();
        node.addComponent(Label);
        const text = node.addComponent(I18nText);
        Reflect.get(text, "onLoad").call(text);
        Reflect.get(text, "onEnable").call(text);
        captions.push(text);
        return text;
    };
    const pageTitle = mountCaption();
    const overviewNames = Array.from({ length: 5 }, mountCaption);
    const overviewRequirements = Array.from({ length: 5 }, mountCaption);
    const detail = new Node();
    const overview = new Node();
    const page = Object.assign(new GoddessView(), {
        pageTitle, overviewNames, overviewRequirements, detail, overview, opened: true,
        previewSlots: Array.from({ length: 5 }, () => new Node()),
    });
    const levels = [1, 6, 8, 10, 13];
    try {
        await installUiLocale("ja");
        GoddessModel.instance.update({
            version: 1, vipLevel: 0, requiredTrainingVip: 13, level: 0, experience: 0,
            skillLevel: 0, breakLevel: 0, refineLevel: 0, maxHp: 0, attack: 0, training: [],
            goddesses: levels.map((requiredVip, index) => ({ ...entry(10101 + 100 * index, false), requiredVip })),
        });
        Reflect.get(page, "render").call(page);
        assert.equal(detail.active, false);
        assert.equal(overview.active, true);
        assert.equal(pageTitle.node.getComponent(Label)!.string, "絆");
        assert.deepEqual(overviewRequirements.map(text => text.node.getComponent(Label)!.string),
            levels.map(level => `女神VIP ${level}で解放`));
        assert.equal(overviewNames[0].node.getComponent(Label)!.string, "メカ紀元・ニケ");
        assert.deepEqual(mounted, ["10101", "10201", "10301", "10401", "10501"]);
        await installUiLocale("zh-Hans");
        Reflect.get(page, "render").call(page);
        assert.equal(overviewNames[4].node.getComponent(Label)!.string, "核爆瓦力·尤米");
        assert.equal(mounted.length, 5);
    } finally {
        GoddessModel.instance.reset();
        BattleSpineService.instance.mountNamedSpine = previousMount;
        captions.forEach(text => Reflect.get(text, "onDestroy").call(text));
    }
}

/** 切换语言并复用同一格子，旧女神、选择回调和语图请求随之撤回。 */
async function main(): Promise<void> {
    await checkVipZeroOverview();
    const ids = [10101, 10201, 10301, 10401, 10501];
    for (const id of ids) {
        for (const path of [GoddessPresentationUtils.banner(id), GoddessPresentationUtils.nameplate(id)]) {
            assert.equal(existsSync("client/assets/bundles/module/" + path + ".png"), true);
        }
    }

    const banner = new Node("Banner").addComponent(BannerFixture);
    Object.assign(banner, { enabledInHierarchy: true });
    const level = new Node("Level").addComponent(Label);
    const requirement = new Node("Requirement").addComponent(Label);
    const selectLabel = new Node("SelectCaption").addComponent(Label);
    const skill = new Node("Skill");
    const selection = new Node("Selection");
    const skillButton = skill.addComponent(Button);
    const selectButton = selection.addComponent(Button);
    const buttons = [skill, selection].map(node => node.addComponent(ButtonFixture));
    buttons.forEach(button => { button.throttleMs = 0; button.mount(); });
    const root = new Node("GoddessSelectCell");
    const ownership = root.addComponent(UIStateSwitch);
    ownership.configure([
        { state: "locked", nodes: [requirement.node] },
        { state: "unlocked", nodes: [level.node, selection] },
    ]);
    const cell = Object.assign(new CellFixture(), {
        node: root, banner, level, requirement, selectLabel, skillButton, selectButton, ownership,
    });

    const originalSprite = GlobalRes.setSprite;
    const bannerRequests: unknown[] = [];
    GlobalRes.setSprite = (node, sources) => {
        if (node === banner.node) {
            bannerRequests.push(sources);
        }
    };
    const actions: string[] = [];
    const choose = () => { actions.push("choose"); };
    const inspect = () => { actions.push("inspect"); };
    banner.mount();
    cell.mount();
    try {
        for (const [index, [locale, lockText, levelText, deployed]] of [
            ["zh-Hans", "女神 VIP 3 解锁", "等级 20", "已出阵"],
            ["zh-Hant", "女神 VIP 3 解鎖", "等級 20", "已出陣"],
            ["en", "Unlocks at Goddess VIP 3", "Level 20", "Deployed"],
            ["ja", "女神VIP 3で解放", "レベル 20", "出陣中"],
        ].entries()) {
            await installUiLocale(locale);
            const id = ids[index];
            const path = GoddessPresentationUtils.banner(id);
            cell.render(entry(id, false), 20, false, choose, inspect);
            assert.equal(requirement.string, lockText);
            assert.equal(requirement.node.active, true);
            assert.equal(selection.active, false);
            const candidates = bannerRequests.at(-1) as string[];
            assert.equal(candidates[0], path + "-" + locale);
            assert.equal(candidates.at(-1), path);
            assert(candidates.every(candidate => candidate.startsWith(path)));

            cell.render(entry(id, true), 20, true, choose, inspect);
            assert.equal(level.string, levelText);
            assert.equal(selectLabel.string, deployed);
            assert.equal(requirement.node.active, false);
            selection.emit(Button.EventType.CLICK);
            assert.equal(actions.length, 0);
        }

        const last = ids[4];
        cell.render(entry(last, true), 20, false, choose, inspect);
        assert.equal((bannerRequests.at(-1) as string[]).at(-1), GoddessPresentationUtils.banner(last));
        selection.emit(Button.EventType.CLICK);
        skill.emit(Button.EventType.CLICK);
        assert.deepEqual(actions, ["choose", "inspect"]);
        cell.discard();
        selection.emit(Button.EventType.CLICK);
        skill.emit(Button.EventType.CLICK);
        assert.deepEqual(actions, ["choose", "inspect"]);
        assert.equal(GlobalI18n.instance.t("goddess.attributes", 20, 42, 300), "Lv. 20　攻撃 42　HP 300");
    } finally {
        cell.release();
        banner.unmount();
        buttons.forEach(button => button.release());
        GlobalRes.setSprite = originalSprite;
    }
    console.log("女神四语回归通过：五组共享名牌和横幅、复用格锁定与出阵、技能与选择各触发一次、回收后撤销动作。");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
