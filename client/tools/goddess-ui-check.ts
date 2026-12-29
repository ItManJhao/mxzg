/** 女神培养与布阵回归。核对五签、批量命令、重置反馈和复用格的监听周期。 */
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { Button, Label, Node, Sprite } from "cc";
import type { GoddessListEntry } from "../assets/scripts/features/goddess/data/GoddessViewData";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { GoddessSoulView } from "../assets/scripts/features/goddess/ui/GoddessSoulView";
import { GoddessResetView } from "../assets/scripts/features/goddess/ui/GoddessResetView";
import { GoddessController } from "../assets/scripts/features/goddess/GoddessController";
import { GoddessEvent } from "../assets/scripts/features/goddess/utils/GoddessEvent";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { Protocol, type GoddessState } from "../assets/scripts/game/protocol/Protocol";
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
            soulCount: 0, soulLimit: 30, soulAttackPerPoint: 50, soulHpPerPoint: 500,
            washLevel: 0, washMaxLevel: 200, resetCount: 0, washAttributes: [], nextWashAddAttributes: [],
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
    checkTraining();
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
    const equippedPortrait = new Node("EquippedPortrait").addComponent(Sprite);
    const cell = Object.assign(new CellFixture(), {
        node: root, banner, equippedPortrait, level, requirement, selectLabel, skillButton, selectButton, ownership,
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

            cell.render(entry(id, true), 20, true, choose, inspect, 10601);
            assert.equal(equippedPortrait.node.active, true);
            assert.equal(level.string, levelText);
            assert.equal(selectLabel.string, deployed);
            assert.equal(requirement.node.active, false);
            selection.emit(Button.EventType.CLICK);
            assert.equal(actions.length, 0);
        }

        const last = ids[4];
        cell.render(entry(last, true), 20, false, choose, inspect, 10601);
        assert.equal(equippedPortrait.node.active, false);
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

/** 同一报价只受理一笔命令，只有铸魂携带批量数，重置仅通知确认窗退出。 */
function checkTraining(): void {
    const controller = new GoddessController();
    const model = GoddessModel.instance;
    const sent: object[] = [];
    const feedback: string[] = [];
    let resets = 0;
    const unsubscribe = GlobalEvent.instance.on(GoddessEvent.ResetCompleted, () => { resets++; });
    const toast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = text => { feedback.push(text); };
    controller.configure({
        send(_receiver: unknown, name: string, fields: object) {
            assert.equal(name, Protocol.GODDESS_TRAIN);
            sent.push(fields);
        },
    } as Parameters<GoddessController["configure"]>[0]);
    try {
        const state: GoddessState = {
            version: 1, vipLevel: 13, requiredTrainingVip: 13, level: 1, experience: 0,
            skillLevel: 1, breakLevel: 0, refineLevel: 0, maxHp: 500, attack: 80, training: [],
            soulCount: 0, soulLimit: 30, soulAttackPerPoint: 50, soulHpPerPoint: 500,
            washLevel: 0, washMaxLevel: 200, resetCount: 0, washAttributes: [], nextWashAddAttributes: [],
            goddesses: [entry(10101, true)],
        };
        checkSoulAndReset(state);
        model.update(state);
        for (const operation of ["SOUL", "WASH", "LEVEL", "RESET"] as const) {
            const expectedVersion = model.snapshot!.version;
            controller.train(10101, operation, 29);
            controller.train(10101, "SOUL");
            assert.equal(sent.length, expectedVersion);
            assert.deepEqual(sent.at(-1), {
                type: 10101, operation, expectedVersion, ...(operation === "SOUL" ? { quantity: 29 } : {}),
            });
            controller.onNotify(Protocol.GODDESS_TRAIN, { state: { ...state, version: expectedVersion + 1 } });
            assert.equal(controller.busy, false);
        }
        assert.equal(resets, 1);
        assert.equal(new Set(feedback).size, 4);
        model.update(state);
        assert.equal(model.snapshot!.version, 5);
        controller.resetSession();
        assert.equal(model.snapshot, null);
        const washHeading = new Node().addComponent(Label);
        const washEmpty = new Node().addComponent(I18nText);
        const washColumns = Array.from({ length: 2 }, () => new Node().addComponent(Label));
        const page = Object.assign(new GoddessView(), { washHeading, washEmpty, washColumns });
        const render = Reflect.get(page, "renderWash").bind(page);
        render(state);
        assert(washEmpty.node.active && washColumns.every(column => !column.node.active));
        render({ ...state, washLevel: 200 });
        assert(!washEmpty.node.active && washColumns.every(column => column.node.active));
        assert.equal(washHeading.string, GlobalI18n.instance.t("goddess.washTotal"));
    } finally {
        controller.resetSession();
        unsubscribe();
        GlobalUI.instance.toast = toast;
    }
}

/** 单实例重入只切换契约，不重复注册按钮；关窗后不能继续扣材或被迟到通知重画。 */
function checkSoulAndReset(state: GoddessState): void {
    const model = GoddessModel.instance;
    const bag = BagModel.instance;
    const original = bag.quantity;
    const baseline = GlobalEvent.instance.snapshot();
    const view = new GoddessSoulView();
    const buttons = Array.from({ length: 4 }, () => {
        const node = new Node();
        node.addComponent(Button);
        const button = node.addComponent(ButtonFixture);
        button.grayTargets = [node.addComponent(Sprite)];
        button.throttleMs = 0;
        button.mount();
        return button;
    });
    const [minusButton, plusButton, maxButton, confirmButton] = buttons;
    const quantityLabel = new Label();
    const click = (button: UIButton) => button.node.emit(Button.EventType.CLICK);
    const quote = { ...state, goddesses: [entry(10101, true), entry(10201, true)],
        training: [{ operation: "SOUL", costs: [], blocked: "", requiredLevel: 1, points: 0, targetPoints: 30 }] } as const;
    Object.assign(view, {
        closeButton: new Node().addComponent(Button), progressFill: new Sprite(), bindPanelScale() {},
        minusButton, plusButton, maxButton, confirmButton, quantityLabel, hpPerPoint: new Label(),
        attackPerPoint: new Label(), totalHp: new Label(), totalAttack: new Label(), progressLabel: new Label(),
        ownedLabel: new Label(), costLabel: new Label(), status: new Label(),
    });
    try {
        let owned = 40;
        bag.quantity = () => owned;
        model.update(quote);
        view.runOpen(10101);
        view.runOpen(10201);
        click(plusButton);
        assert.equal(quantityLabel.string, "2");
        click(maxButton);
        assert.equal(quantityLabel.string, "30");
        owned = 0;
        GlobalEvent.instance.emit(GoddessEvent.Updated, undefined);
        assert.equal(quantityLabel.string, "1");
        assert.equal(confirmButton.node.getComponent(Button)!.interactable, false);
        view.runClose();
        owned = 40;
        GlobalEvent.instance.emit(GoddessEvent.Updated, undefined);
        click(plusButton);
        assert.equal(quantityLabel.string, "1");
        assert.deepEqual(GlobalEvent.instance.snapshot(), baseline);
        const reset = new GoddessResetView();
        const close = { count: 0 };
        Object.assign(reset, { preview: { roleId: "self", version: 1 }, close: () => { close.count++; },
            args: { account: { snapshot: { role: { id: "self" } } }, type: 10101 } });
        const current = Reflect.get(reset, "currentQuote").bind(reset);
        const refunds = [{ itemId: 901811, quantity: 9 }];
        model.update({ ...quote, reset: { blocked: "", costs: [{ itemId: 900002, quantity: 200 }], refunds } });
        assert.deepEqual(current().refunds, refunds);
        model.update({ ...quote, version: 2, reset: { blocked: "INITIAL", costs: [], refunds: [] } });
        assert.equal(current(), undefined);
        assert.equal(close.count, 1);
    } finally {
        view.runDispose();
        buttons.forEach(button => button.release());
        bag.quantity = original;
        model.reset();
    }
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
