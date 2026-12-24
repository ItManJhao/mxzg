/** 月度基金实页夹具。使用线上奖励表、已打包语种和可控的基金快照验证显示与按钮。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite } from "cc";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { FundController } from "../assets/scripts/features/commerce/FundController";
import { FundModel } from "../assets/scripts/features/commerce/FundModel";
import type { FundRewardData, FundState, MonthFundDayData, MonthFundProductState } from "../assets/scripts/features/commerce/data/FundData";
import { MonthFundPreviewCell } from "../assets/scripts/features/commerce/ui/MonthFundPreviewCell";
import { MonthFundPreviewView } from "../assets/scripts/features/commerce/ui/MonthFundPreviewView";
import { MonthFundView } from "../assets/scripts/features/commerce/ui/MonthFundView";
import { FundEvent } from "../assets/scripts/features/commerce/utils/FundEvent";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { installUiLocale } from "./LocalizedUiFixture";

const NOW = 1_792_000_000_000;
const HOUR = 3_600_000;
const model = FundModel.instance;
const controller = FundController.instance;
const commerce = CommerceController.instance;
const ui = GlobalUI.instance;
const raw = JSON.parse(readFileSync("backend/src/main/resources/gameplay/fund-rules.json", "utf8")) as {
    monthProducts: Pick<MonthFundProductState, "productId" | "days">[];
};
let mutatedAt = NOW;
const states = raw.monthProducts.map((product, index): MonthFundProductState => ({
    ...product, priceMinor: index ? 32800 : 12800, purchased: false, purchasePending: false,
    expiresAtMs: 0, claimedDays: 0, claimableDays: 0, pendingSettlementDays: 0, redDot: false,
}));
const start: FundState = {
    roleId: "fund-month-preview", serverId: "test", serverTimeMs: NOW, nextTransitionAtMs: 0,
    growth: { open: true, productId: "growth_fund", priceMinor: 6800, purchased: false, purchasePending: false,
        redDot: false, tiers: [] },
    month: { open: true, cycleId: 4, windowStartsAtMs: NOW, windowEndsAtMs: NOW + 2 * HOUR, settlesAtMs: 0,
        cooldownEndsAtMs: 0, purchaseOpen: true, passActive: false, redDot: false, products: states },
};

function push(values: Partial<FundState["month"]> = {}): void {
    model.replace({ ...start, serverTimeMs: ++mutatedAt, month: { ...start.month, ...values } });
    GlobalEvent.instance.emit(FundEvent.Changed, undefined);
}

function verifyOfferBadgeClearance(): void {
    type PrefabObject = {
        _name: string;
        __type__: string;
        _lpos: { y: number };
        _components: { __id__: number }[];
        _contentSize: { height: number };
        _anchorPoint: { y: number };
    };
    const prefab: PrefabObject[] = JSON.parse(
        readFileSync("client/assets/bundles/module/commerce/prefabs/MonthFundView.prefab", "utf8"),
    );
    const node = (name: string) => prefab.find(entry => entry.__type__ === "cc.Node" && entry._name === name)!;
    const transform = (entry: PrefabObject) => entry._components.map(ref => prefab[ref.__id__])
        .find(component => component.__type__ === "cc.UITransform")!;
    const countdown = node("ServerCountdown");
    const badge = node("ValueBadge");
    const countdownTransform = transform(countdown);
    const badgeTransform = transform(badge);
    const countdownBottom = countdown._lpos.y - countdownTransform._contentSize.height * countdownTransform._anchorPoint.y;
    const badgeTop = node("FundActionButton")._lpos.y + badge._lpos.y
        + badgeTransform._contentSize.height * (1 - badgeTransform._anchorPoint.y);
    const gap = countdownBottom - badgeTop;
    assert(gap >= 6 && gap <= 8, `月度基金倒计时与超值标之间的间距应为 6–8，实际为 ${gap}`);
}

function verifyPreview(): void {
    assert.equal(UIRegistry.viewSpecOf(MonthFundPreviewView)?.hostId, "remake-modal", "月度基金奖励预览应覆盖底栏");
    const preview = new Node("MonthFundPreviewView").addComponent(MonthFundPreviewView);
    const content = new Node("content");
    const closeButton = new Node("CloseButton").addComponent(Button);
    const cell = new Node("MonthFundPreviewCell").addComponent(MonthFundPreviewCell);
    const shown = new Map<number, string>();
    const inspected: number[][] = [];
    let startCount = 0;
    let days: readonly MonthFundDayData[] = [];
    cell.render = (day, status) => { shown.set(day.day, status); };
    Object.assign(preview, {
        bindPanelScale() {},
        closeButton,
        scroll: {
            toStart() { startCount += 1; },
            list: {
                node: content,
                setData(items: readonly MonthFundDayData[]) {
                    days = items;
                    shown.clear();
                    items.forEach((item, index) => content.emit(SuperContent.RENDER_ITEM, cell.node, item, index));
                },
            },
        },
    });
    const standard = { ...states[0], purchased: true, claimedDays: 1, claimableDays: 1, redDot: true };
    push({ products: [standard, states[1]] });
    preview.runOpen({ productId: standard.productId, openItemInfo: (_owner, itemId, quantity) => inspected.push([itemId, quantity]) });
    assert.deepEqual(days.map(day => day.day), Array.from({ length: 30 }, (_, index) => index + 1));
    assert.equal(shown.get(1), "claimed");
    assert.equal(shown.get(2), "claimable");
    assert.equal(shown.get(3), "locked");
    content.emit(SuperContent.SELECT_ITEM, days[1], 1);
    assert.deepEqual(inspected, [[900102, 500]]);
    push({ products: [{ ...standard, claimableDays: 0, pendingSettlementDays: 29 }, states[1]] });
    assert.equal(shown.get(2), "settlement");
    push({ purchaseOpen: false, settlesAtMs: NOW, products: [{ ...standard, claimableDays: 0 }, states[1]] });
    assert.equal(shown.get(1), "claimed");
    assert.equal(shown.get(2), "settled");
    assert.equal(startCount, 1);
    preview.runClose();
    content.emit(SuperContent.SELECT_ITEM, days[1], 1);
    assert.equal(inspected.length, 1);
}

async function verify(): Promise<void> {
    await installUiLocale();
    const i18n = GlobalI18n.instance;
    const key = (name: string, ...args: (string | number)[]) => i18n.t("commerce.fund.month." + name, ...args);
    GlobalClock.instance.synchronize(NOW);
    const root = new Node("MonthFundView");
    const view = root.addComponent(MonthFundView);
    const buttonNode = new Node("FundActionButton");
    const button = buttonNode.addComponent(Button);
    const actionButton = buttonNode.addComponent(UIButton);
    actionButton.playSound = false;
    actionButton.throttleMs = 0;
    actionButton.grayTargets = [buttonNode.addComponent(Sprite)];
    actionButton["onEnable"]();
    const labels = {
        actionLabel: new Node().addComponent(Label),
        countdownLabel: new Node().addComponent(Label),
        detailLabel: new Node().addComponent(Label),
    };
    const previewButton = new Node("PreviewButton").addComponent(Button);
    const actionRedDot = new Node("ActionRedDot");
    const valueBadge = new Node("ValueBadge");
    const standardArt = new Node("StandardTheme");
    const premiumArt = new Node("PremiumTheme");
    const selected: string[] = [];
    const orders: string[] = [];
    const claims: string[] = [];
    let totals: readonly FundRewardData[] = [];
    const originalBuy = controller.buy;
    const originalClaim = controller.claimMonth;
    const originalPreview = ui.openChild;
    let quoteReady = false;
    let previewProduct = "";
    Object.defineProperty(commerce, "canUseQuote", { configurable: true, get: () => quoteReady });
    controller.buy = product => { orders.push(product); return true; };
    controller.claimMonth = product => { claims.push(product); return true; };
    ui.openChild = (_owner, ctor, args) => {
        assert.equal(ctor, MonthFundPreviewView);
        previewProduct = (args as { productId: string }).productId;
        return Promise.resolve(view) as ReturnType<typeof ui.openChild>;
    };
    Object.assign(view, {
        ...labels, actionButton, previewButton, actionRedDot, valueBadge, standardArt, premiumArt,
        schedule() {}, unschedule() {},
        totalRewards: { configure: (items: FundRewardData[]) => { totals = items; }, clear: () => { totals = []; } },
    });
    try {
        push();
        view.runOpen({ owner: new BaseView(), onGoSupreme: () => selected.push("month-card-supreme"), openItemInfo() {} });
        assert(standardArt.active && !premiumArt.active);
        assert.equal(totals.length, 7);
        assert.equal(totals[0].quantity, 6560);
        assert.equal(labels.actionLabel.string, key("activatePass"));
        assert(labels.countdownLabel.string.startsWith("购买截止"));
        buttonNode.emit(Button.EventType.CLICK);
        assert.deepEqual(selected, ["month-card-supreme"]);
        assert.deepEqual(orders, []);

        view.selectProduct("month_fund_22");
        assert(premiumArt.active && !standardArt.active);
        assert.equal(totals[0].quantity, 24560);
        previewButton.node.emit(Button.EventType.CLICK);
        assert.equal(previewProduct, "month_fund_22");
        push({ passActive: true });
        assert.equal(button.interactable, false);
        quoteReady = true;
        push({ passActive: true });
        assert(button.interactable && valueBadge.active);
        buttonNode.emit(Button.EventType.CLICK);
        assert.deepEqual(orders, ["month_fund_22"]);

        const premium = { ...states[1], purchased: true, claimableDays: 2, redDot: true };
        push({ passActive: true, products: [states[0], premium] });
        assert.equal(labels.actionLabel.string, key("claim", 2));
        assert(actionRedDot.active);
        buttonNode.emit(Button.EventType.CLICK);
        assert.deepEqual(claims, ["month_fund_22"]);
        push({ products: [states[0], { ...premium, claimedDays: 2, claimableDays: 0, redDot: false }] });
        assert.equal(labels.actionLabel.string, key("tomorrow"));
        assert(!actionRedDot.active && !button.interactable);
        push({ purchaseOpen: false, products: [states[0], { ...premium, claimedDays: 2, claimableDays: 0, redDot: false, pendingSettlementDays: 28 }] });
        assert.equal(labels.actionLabel.string, key("settlement"));
        assert(labels.detailLabel.string.includes("28"));
        push({ purchaseOpen: false, settlesAtMs: NOW, products: [states[0],
            { ...premium, claimedDays: 2, claimableDays: 0, redDot: false }] });
        assert.equal(labels.actionLabel.string, key("settled"));
        assert.equal(labels.detailLabel.string, key("progress", 2, 30));

        view.selectProduct("month_fund_21");
        push({ purchaseOpen: false, settlesAtMs: NOW + 4 * HOUR });
        assert(labels.countdownLabel.string.startsWith("本轮结算剩余"));
        push({ purchaseOpen: false, cooldownEndsAtMs: NOW + 40 * HOUR });
        assert(labels.countdownLabel.string.startsWith("下轮开启"));
        assert(!button.interactable);

        view.runClose();
        buttonNode.emit(Button.EventType.CLICK);
        assert.equal(orders.length, 1);
        assert.equal(totals.length, 0);
        verifyOfferBadgeClearance();
        verifyPreview();
    } finally {
        view.runDispose();
        Reflect.deleteProperty(commerce, "canUseQuote");
        controller.buy = originalBuy;
        controller.claimMonth = originalClaim;
        ui.openChild = originalPreview;
        model.reset();
        actionButton["onDestroy"]();
    }
    console.log("PASS: monthly fund totals, managed preview, supreme route, quote gate, bulk claim, mail and cooldown");
}
void verify().catch(error => { console.error(error); process.exitCode = 1; });
