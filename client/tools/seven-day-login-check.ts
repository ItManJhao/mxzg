/** 七日登录在真实页签及按钮上验证逐日预览、七日补领、服务端显隐与关窗退订。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite } from "cc";
import { RetentionController } from "../assets/scripts/features/commerce/RetentionController";
import { RetentionModel } from "../assets/scripts/features/commerce/RetentionModel";
import type { RetentionModuleState } from "../assets/scripts/features/commerce/data/RetentionData";
import { SevenDayLoginView } from "../assets/scripts/features/commerce/ui/SevenDayLoginView";
import { RetentionEvent } from "../assets/scripts/features/commerce/utils/RetentionEvent";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UITabGroup } from "../assets/scripts/kernel/framework/ui/UITabGroup";
import { installUiLocale } from "./LocalizedUiFixture";

type Item = { itemId: number; quantity: number };

/** 读取真实日卡顺序与四格遮罩宽度，防止预览日和实际领取档错位。 */
function makeDays(): UITabGroup {
    const prefab = JSON.parse(readFileSync("client/assets/bundles/module/commerce/prefabs/SevenDayLoginView.prefab", "utf8"));
    const binding = prefab.find(row => row.dayLabels);
    const tabs = prefab[binding.days.__id__].tabs;
    const keys: string[] = tabs.map(tab => tab.key);
    assert.deepEqual(keys, ["1", "2", "3", "4", "5", "6", "7"]);
    assert.equal(binding.dayLabels.length, keys.length);
    assert.equal(binding.dayIcons.length, keys.length);
    const scroll = prefab[prefab[binding.rewards.__id__].scroll.__id__];
    const content = prefab[scroll._content.__id__];
    const mask = prefab[content._parent.__id__];
    const layout = prefab[content._components[1].__id__];
    assert.equal(prefab[mask._components[0].__id__]._contentSize.width, 4 * layout._cellSize.width + 3 * layout.spacingX);
    const days = new UITabGroup();
    days.tabs = keys.map(key => ({ key, button: new Node().addComponent(Button), redDotAnchor: new Node() }));
    return days;
}

function action(): UIButton {
    const node = new Node();
    node.addComponent(Button);
    const button = node.addComponent(UIButton);
    button.throttleMs = 0;
    button.playSound = false;
    button.grayTargets = [node.addComponent(Sprite)];
    button["onEnable"]();
    return button;
}

let revision = 0;
function sync(progress: number, claimed: number[]): void {
    const login: RetentionModuleState = {
        requiredLevel: 7, periodKey: "003", progress, visible: claimed.length < 7,
        redDot: progress > claimed.length, completed: claimed.length === 7,
        tiers: Array.from({ length: 7 }, (_, i) => ({
            tierIndex: i + 1,
            state: claimed.includes(i + 1) ? "CLAIMED" : i < progress ? "CLAIMABLE" : "LOCKED",
            rewards: Array.from({ length: 4 }, (_, j) => ({ itemId: 900000 + j, quantity: i + 1 })),
        })),
    };
    RetentionModel.instance.replace({
        roleId: "login", revision: ++revision, serverDate: "2026-12-15", nextResetAtSeconds: 0, paidMinor: 0,
        sevenDayLogin: login, monthlySignIn: login, rechargeDaysLow: login, rechargeDaysHigh: login,
    });
    GlobalEvent.instance.emit(RetentionEvent.Changed, undefined);
}

async function run(): Promise<void> {
    await installUiLocale("ja");
    const days = makeDays();
    const view = new SevenDayLoginView();
    const claimButton = action();
    const closeButton = action();
    const claimLabel = new I18nText();
    const dayIcons = days.tabs.map(() => new Sprite());
    const selected = new Node();
    const label = selected.addComponent(Label);
    const selectedDay = selected.addComponent(I18nText);
    selectedDay["onLoad"]();
    const details: Item[] = [];
    const claims: [string, number][] = [];
    const controller = RetentionController.instance;
    const original = controller.claim;
    let renders = 0;
    let closes = 0;
    let inspect: () => void;
    Object.assign(view, {
        days, dayIcons, selectedDay, dayLabels: days.tabs.map(() => new I18nText()),
        claimButton, claimLabel, closeButton, bindPanelScale() {},
        rewards: { configure(items: readonly Item[], select: (item: Item) => void) {
            renders++;
            assert.equal(items.length, 4);
            inspect = () => select(items[3]);
        } },
        close() { closes++; view.runClose(); },
    });
    const open = () => view.runOpen({ openItemInfo(owner, itemId, quantity) {
        assert.equal(owner, view);
        details.push({ itemId, quantity });
    } });
    const click = () => claimButton.node.emit(Button.EventType.CLICK);
    controller.claim = (kind, tier) => { claims.push([kind, tier]); return true; };
    try {
        sync(2, [1]);
        open();
        assert.equal(days.selectedKey, "2");
        assert.equal(label.string, "2日目");
        assert.equal(dayIcons[0].grayscale, true);
        assert.equal(days.tabs[1].redDotAnchor!.active, true);
        days.select("7");
        assert.equal(label.string, "7日目");
        assert.equal(claimLabel.langKey, "commerce.retention.login.locked");
        inspect!();
        assert.deepEqual(details, [{ itemId: 900003, quantity: 7 }]);
        click();
        days.select("1");
        assert.equal(claimLabel.langKey, "commerce.retention.claimed");
        click();
        assert.deepEqual(claims, []);
        sync(2, [1, 2]);
        assert.equal(days.selectedKey, "1", "状态更新不打断当前预览");
        closeButton.node.emit(Button.EventType.CLICK);
        const before = renders;
        days.select("3");
        sync(7, [1, 2, 3, 4, 5, 6]);
        assert.equal(renders, before, "关窗后不再响应切签或更新");
        open();
        assert.equal(days.selectedKey, "7");
        assert.equal(claimLabel.langKey, "commerce.retention.claim");
        assert.equal(closes, 1, "七日已满但仍可补领");
        click();
        assert.deepEqual(claims, [["SEVEN_DAY_LOGIN", 7]], "重开后只提交一次");
        sync(7, [1, 2, 3, 4, 5, 6, 7]);
        assert.equal(closes, 2, "七档全领后随服务端隐藏");
        assert.equal(renders, before + 1);
    } finally {
        view.runDispose();
        controller.claim = original;
        RetentionModel.instance.reset();
    }
    console.log("Seven-day login UI checks passed.");
}

run().catch(error => { console.error(error); process.exitCode = 1; });
