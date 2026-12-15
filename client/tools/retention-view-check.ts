/** 用真实福利页、列表格、按钮与双语包验证同日二签、双轨共用和关壳清理。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite, SpriteFrame } from "cc";
import { RetentionController } from "../assets/scripts/features/commerce/RetentionController";
import { RetentionModel } from "../assets/scripts/features/commerce/RetentionModel";
import type { RetentionModuleState, RetentionPageArgs, RetentionTierData } from "../assets/scripts/features/commerce/data/RetentionData";
import { RetentionRechargeCell } from "../assets/scripts/features/commerce/ui/RetentionRechargeCell";
import { RetentionRechargeView } from "../assets/scripts/features/commerce/ui/RetentionRechargeView";
import { RetentionSignInCell } from "../assets/scripts/features/commerce/ui/RetentionSignInCell";
import { RetentionSignInView } from "../assets/scripts/features/commerce/ui/RetentionSignInView";
import { RetentionEvent } from "../assets/scripts/features/commerce/utils/RetentionEvent";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { installUiLocale } from "./LocalizedUiFixture";

type Reward = RetentionTierData["rewards"][number];
type Life = { onEnable(): void; onDisable(): void; onDestroy(): void };

function caption() {
    const node = new Node();
    const label = node.addComponent(Label);
    return { text: node.addComponent(I18nText), value: () => label.string };
}

function button() {
    const node = new Node();
    const native = node.addComponent(Button);
    const ui = node.addComponent(UIButton);
    ui.throttleMs = 0;
    ui.grayTargets = [node.addComponent(Sprite)];
    (ui as unknown as Life).onEnable();
    return { native, ui, click: () => node.emit(Button.EventType.CLICK) };
}

/** 仅替代容器与图片加载；列表换绑通知、点击处理与 Model 更新走生产代码。 */
function list() {
    const node = new Node();
    let rows: readonly RetentionTierData[] = [];
    let click: () => void;
    return {
        scroll: { list: { node, setData: (data: readonly RetentionTierData[]) => { rows = data; } }, toStart() {} },
        rewards: { configure: (items: readonly Reward[], select: (reward: Reward) => void) => {
            click = () => select(items[0]);
        } },
        render: (cell: Node, index: number) => node.emit(SuperContent.RENDER_ITEM, cell, rows[index], index),
        inspect: () => click(),
        count: () => rows.length,
    };
}

const model = RetentionModel.instance;
const controller = RetentionController.instance;
const rules = JSON.parse(readFileSync("backend/src/main/resources/gameplay/commerce-retention-rules.json", "utf8"));
const moduleState: RetentionModuleState = {
    requiredLevel: 6, periodKey: "R1", progress: 0, visible: true, redDot: false, completed: false, tiers: [],
};

function publish(signedToday: number, paidMinor = 0): void {
    const paid = paidMinor > 0;
    const sign: RetentionTierData[] = rules.monthlySignIn[0].days.map(({ day, opening }) => ({
        tierIndex: day, rewards: opening, state: day > 1 ? "LOCKED" : signedToday ? "CLAIMED" : "CLAIMABLE",
        bonusState: day === 1 && signedToday === 2 ? "CLAIMED"
            : day === 1 && signedToday === 1 && paid ? "CLAIMABLE" : "LOCKED",
    }));
    const track = (tiers: { day: number; rewards: readonly Reward[] }[], thresholdMinor: number): RetentionModuleState => ({
        ...moduleState, thresholdMinor, progress: paid ? 3 : 0,
        tiers: tiers.map(({ day, rewards }) => ({
            tierIndex: day, rewards, state: !paid ? "LOCKED" : day === 1 ? "MAILED"
                : day === 2 ? "CLAIMED" : day === 3 ? "CLAIMABLE" : "LOCKED",
        })),
    });
    model.replace({
        roleId: "retention-ui", revision: (model.state?.revision ?? 0) + 1, serverDate: "2026-01-01", nextResetAtSeconds: 0,
        paidMinor, sevenDayLogin: moduleState,
        monthlySignIn: { ...moduleState, tiers: sign, signedToday, progress: signedToday ? 1 : 0 },
        rechargeDaysLow: track(rules.rechargeDaysLow, rules.thresholdMinor.RECHARGE_DAYS_LOW),
        rechargeDaysHigh: track(rules.rechargeDaysHigh, rules.thresholdMinor.RECHARGE_DAYS_HIGH),
    });
    GlobalEvent.instance.emit(RetentionEvent.Changed, undefined);
}

async function verify(locale: string): Promise<void> {
    await installUiLocale(locale);
    const ja = locale === "ja";
    const calls: unknown[] = [];
    const original = controller.claim;
    controller.claim = (kind, tier, slot = "PRIMARY") => { calls.push([kind, tier, slot]); return true; };
    const args: RetentionPageArgs = {
        openItemInfo: (_owner, id, count) => calls.push([id, count]),
        openRechargeShop: () => calls.push("shop"),
    };
    const sign = new Node().addComponent(RetentionSignInView);
    const calendar = list();
    const progress = caption(), status = caption(), recharge = button();
    Object.assign(sign, { scroll: calendar.scroll, progress: progress.text, status: status.text, recharge: recharge.ui.node });
    const day = new Node().addComponent(RetentionSignInCell);
    const highlight = new Node(), bonus = new Node(), claimed = new Node();
    Object.assign(day, { rewards: calendar.rewards, highlight, bonus, claimed });
    const page = new Node().addComponent(RetentionRechargeView);
    const track = list();
    const banner = new Node().addComponent(Sprite), lowBanner = new SpriteFrame(), highBanner = new SpriteFrame();
    const title = caption(), threshold = caption(), label = caption(), days = caption(), paid = caption();
    Object.assign(page, { scroll: track.scroll, banner, lowBanner, highBanner, title: title.text, threshold: threshold.text });
    const tier = new Node().addComponent(RetentionRechargeCell);
    const action = button(), dot = new Node();
    Object.assign(tier, { rewards: track.rewards, days: days.text, paid: paid.text, label: label.text, button: action.ui, dot });
    const lifecycle = tier as unknown as Life;
    lifecycle.onEnable();
    try {
        publish(0);
        sign.runOpen(args);
        assert.equal(calendar.count(), 31);
        calendar.render(day.node, 0);
        assert.deepEqual([highlight.active, bonus.active, claimed.active], [true, false, false]);
        calendar.inspect();
        assert.deepEqual(calls.pop(), ["MONTHLY_SIGN_IN", 1, "PRIMARY"]);
        publish(1);
        calendar.render(day.node, 0);
        assert.equal(claimed.active, true);
        assert.match(status.value(), ja ? /チャージ/ : /充值/);
        const first = progress.value();
        assert.match(first, /1/);
        recharge.click();
        assert.equal(calls.pop(), "shop");
        page.runOpen(args);
        page.selectKind("RECHARGE_DAYS_LOW");
        assert.equal(track.count(), 15);
        assert.equal(banner.spriteFrame, lowBanner);
        assert.match(threshold.value(), /0\.99/);
        track.render(tier.node, 0);
        assert.equal(label.value(), ja ? "チャージへ" : "前往充值");
        action.click();
        assert.equal(calls.pop(), "shop");
        publish(1, 3000);
        calendar.render(day.node, 0);
        assert.deepEqual([highlight.active, bonus.active, claimed.active], [true, true, false]);
        calendar.inspect();
        assert.deepEqual(calls.pop(), ["MONTHLY_SIGN_IN", 1, "BONUS"]);
        publish(2, 3000);
        assert.equal(progress.value(), first);
        assert.match(status.value(), ja ? /完了/ : /已完成/);
        calendar.render(day.node, 0);
        assert.deepEqual([highlight.active, bonus.active, claimed.active], [false, false, true]);
        calendar.inspect();
        assert.deepEqual(calls.pop(), [900102, 100]);
        track.render(tier.node, 2);
        action.click();
        assert.deepEqual(calls.pop(), ["RECHARGE_DAYS_LOW", 3, "PRIMARY"]);
        page.selectKind("RECHARGE_DAYS_HIGH");
        assert.equal(banner.spriteFrame, highBanner);
        assert.match(threshold.value(), /14\.99/);
        for (const [index, text] of [[0, ja ? "送付済み" : "已补发"], [1, ja ? "受取済み" : "已领取"],
            [14, ja ? "未達成" : "未达标"]] as const) {
            track.render(tier.node, index);
            assert.equal(label.value(), text);
            assert.equal(dot.active, false);
            assert.equal(action.native.interactable, false);
            action.click();
        }
        assert.match(days.value(), /15/);
        assert.equal(calls.length, 0);
        track.render(tier.node, 2);
        assert.equal(label.value(), ja ? "受け取る" : "领取");
        assert.match(paid.value(), /30.*14\.99/);
        assert.equal(dot.active, true);
        track.inspect();
        assert.deepEqual(calls.pop(), [900001, 660000]);
        lifecycle.onDisable();
        action.click();
        assert.equal(calls.length, 0);
        lifecycle.onEnable();
        action.click();
        assert.deepEqual(calls, [["RECHARGE_DAYS_HIGH", 3, "PRIMARY"]]);
        model.reset();
        GlobalEvent.instance.emit(RetentionEvent.Changed, undefined);
        assert.equal(calendar.count(), 0);
        assert.equal(track.count(), 0);
        sign.runClose();
        page.runClose();
        publish(0);
        recharge.click();
        assert.equal(calls.length, 1);
        assert.equal(progress.value(), first);
        (action.ui as unknown as Life).onDestroy();
        Object.assign(action.ui, { listeners: null });
        lifecycle.onDisable();
    } finally {
        sign.runDispose();
        page.runDispose();
        controller.claim = original;
        model.reset();
    }
}

async function check(): Promise<void> {
    const path = "client/assets/bundles/module/commerce/prefabs/";
    const sign = JSON.parse(readFileSync(path + "RetentionSignInView.prefab", "utf8"));
    const grid = sign.find(row => row.cellPrefab);
    assert.equal(grid.columns, 5);
    assert.equal(grid.layoutType, 2);
    assert.equal(grid.cellPrefab.__uuid__, JSON.parse(readFileSync(path + "RetentionSignInCell.prefab.meta", "utf8")).uuid);
    await verify("zh-Hans");
    await verify("ja");
    console.log("PASS: retention calendar 5 columns / 31 days, primary/bonus, two 15-tier tracks, four states, shop, item details, disposal (zh-Hans/ja)");
}
check().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
