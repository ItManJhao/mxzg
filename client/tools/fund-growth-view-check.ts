/** 离线验证成长基金子页的档位、真实报价文案和切页收起行为。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite, Tween, Widget } from "cc";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { FundController } from "../assets/scripts/features/commerce/FundController";
import { FundModel } from "../assets/scripts/features/commerce/FundModel";
import type {
    FundState, GrowthFundState, GrowthFundTierState,
} from "../assets/scripts/features/commerce/data/FundData";
import { GrowthFundTierCell } from "../assets/scripts/features/commerce/ui/GrowthFundTierCell";
import { GrowthFundView } from "../assets/scripts/features/commerce/ui/GrowthFundView";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { FundEvent } from "../assets/scripts/features/commerce/utils/FundEvent";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { installUiLocale } from "./LocalizedUiFixture";

const model = FundModel.instance;
const fund = FundController.instance;
const commerce = CommerceController.instance;
const frame = () => new Promise<void>(resolve => setImmediate(resolve));

/** 用引擎测试替身接通真实 UIButton 的点击和禁用行为。 */
function button(name: string) {
    const node = new Node(name);
    const native = node.addComponent(Button);
    const ui = node.addComponent(UIButton);
    ui.throttleMs = 0;
    ui.grayTargets = [node.addComponent(Sprite)];
    (ui as unknown as { onEnable(): void }).onEnable();
    return { native, ui, click: () => node.emit(Button.EventType.CLICK) };
}

function label(name: string): Label {
    return new Node(name).addComponent(Label);
}

function createView() {
    const view = new Node("GrowthFundView").addComponent(GrowthFundView);
    const board = new Node("RewardsBoard").addComponent(Widget);
    const purchase = button("PurchaseButton");
    const purchaseBar = new Node("PurchaseBar");
    const purchaseCaption = label("PurchaseCaption");
    const loading = new Node("LoadingLabel");
    const content = new Node("content");
    let rows: readonly GrowthFundTierState[] = [];
    let focused = -1;
    Object.assign(view, {
        boardAlignment: board, purchaseBar, purchaseButton: purchase.ui, purchaseLabel: purchaseCaption, loadingLabel: loading,
        scroll: {
            list: { node: content, setData: (value: readonly GrowthFundTierState[]) => { rows = value; } },
            toStart: () => { focused = 0; },
            centerItem: (index: number) => { focused = index; },
        },
    });
    return { view, board, purchase, purchaseBar, purchaseCaption, loading, content, rows: () => rows, focus: () => focused };
}

function createRow() {
    const node = new Node("GrowthFundTierCell");
    const cell = node.addComponent(GrowthFundTierCell);
    const baseLabel = label("DiamondBaseQuantity");
    const bonusLabel = label("DiamondBonusQuantity");
    const actionLabel = label("TierActionCaption");
    const action = button("TierAction");
    const base = button("DiamondBase");
    const bonus = button("DiamondBonus");
    const redDot = new Node("TierClaimRedDot");
    Object.assign(cell, { levelLabel: label("TierLevel"), baseLabel, bonusLabel, actionLabel, redDot,
        actionButton: action.ui, baseReward: base.ui, bonusReward: bonus.ui });
    const lifecycle = cell as unknown as { onEnable(): void; onDisable(): void };
    lifecycle.onEnable();
    return { node, action, base, bonus, baseLabel, bonusLabel, actionLabel, redDot, lifecycle };
}

/** 以 V104 的服务端配置构造快照，独立核对原版各区间的两个数字。 */
async function verify(): Promise<void> {
    await installUiLocale();
    const config = JSON.parse(readFileSync("backend/src/main/resources/gameplay/fund-rules.json", "utf8")) as {
        growthTiers: Array<Pick<GrowthFundTierState, "tierId" | "level" | "rewards">>;
    };
    const tiers = config.growthTiers.map(tier => ({ ...tier, claimed: false, claimable: false }));
    let serverTimeMs = 1700000000000;
    let growth: GrowthFundState = {
        open: false, productId: "growth_fund", priceMinor: 6800, purchased: false, purchasePending: false, redDot: false, tiers,
    };
    const month: FundState["month"] = {
        open: false, cycleId: 0, windowStartsAtMs: 0, windowEndsAtMs: 0, settlesAtMs: 0, cooldownEndsAtMs: 0,
        purchaseOpen: false, passActive: false, redDot: false, products: [],
    };
    const publish = async (change: Partial<GrowthFundState> = {}) => {
        growth = { ...growth, ...change };
        model.replace({ serverId: "local", roleId: "growth-view-check", serverTimeMs: ++serverTimeMs,
            nextTransitionAtMs: 0, growth, month });
        GlobalEvent.instance.emit(FundEvent.Changed, undefined);
        await frame();
    };

    const fixture = createView();
    const row = createRow();
    const draw = (tier: GrowthFundTierState, index: number) => {
        fixture.content.emit(SuperContent.RENDER_ITEM, row.node, tier, index);
    };
    const opened: Array<[number, number]> = [];
    const bought: string[] = [];
    const claimed: number[] = [];
    const toasts: string[] = [];
    let localPending = false;
    const originalStop = Tween.stopAllByTarget;
    const originalBuy = fund.buy;
    const originalClaim = fund.claimGrowth;
    const originalPending = fund.isOrderPending;
    const originalToast = GlobalUI.instance.toast;
    // 这里只测缓存页收到激活结果后的尺寸，Creator 实机负责验证可见页的动画。
    Tween.stopAllByTarget = () => {};
    fund.buy = productId => { bought.push(productId); return true; };
    fund.claimGrowth = tierId => { claimed.push(tierId); return true; };
    fund.isOrderPending = productId => productId === "growth_fund" && localPending;
    GlobalUI.instance.toast = message => { toasts.push(message); };

    try {
        fixture.view.runOpen({ openItemInfo: (id, quantity) => { opened.push([id, quantity]); } });
        assert.equal(fixture.loading.active, true);
        assert.equal(fixture.purchaseBar.active, false);

        await publish();
        assert.equal(fixture.loading.active, false);
        assert.equal(fixture.purchaseBar.active, true);
        assert.equal(fixture.purchaseCaption.string, "Lv.6 解锁");
        assert.equal(fixture.purchase.native.interactable, false);
        assert.equal(fixture.rows().length, 18);
        assert.equal(fixture.focus(), 0);

        await publish({ open: true });
        assert.equal(fixture.purchaseCaption.string, "¥68 购买");
        assert.equal(fixture.purchase.native.interactable, false);
        fixture.purchase.click();
        assert.deepEqual(bought, []);

        Object.assign(commerce, { quoteReady: true });
        GlobalEvent.instance.emit(CommerceEvent.Updated, undefined);
        await frame();
        assert.equal(fixture.purchase.native.interactable, true);
        fixture.purchase.click();
        assert.deepEqual(bought, ["growth_fund"]);

        localPending = true;
        GlobalEvent.instance.emit(CommerceEvent.Updated, undefined);
        await frame();
        assert.equal(fixture.purchaseCaption.string, "待支付");
        assert.equal(fixture.purchase.native.interactable, false);
        localPending = false;
        await publish({ purchasePending: true });
        assert.equal(fixture.purchaseCaption.string, "待支付");

        let total = 0;
        const base = [118, 888, 1588];
        const extraBase = [1688, 1788, 1888];
        const extraBonus = [718, 818, 918];
        fixture.rows().forEach((tier, index) => {
            draw(tier, index);
            const raw = index < 15 ? base[Math.floor(index / 5)] : extraBase[index - 15];
            const extra = index < 15 ? 618 : extraBonus[index - 15];
            assert.equal(row.baseLabel.string, "×" + raw);
            assert.equal(row.bonusLabel.string, "×" + extra);
            total += raw + extra;
        });
        assert.equal(total, 30058);
        draw(tiers[0], 0);
        row.action.click();
        assert.deepEqual(toasts, ["请先购买成长基金"]);
        row.base.click();
        row.bonus.click();
        assert.deepEqual(opened, [[900002, 118], [900002, 618]]);
        const beforeActivation = fixture.board.bottom;

        fixture.view.node.active = false;
        const claimable = { ...tiers[0], claimable: true };
        await publish({ purchased: true, purchasePending: false, redDot: true, tiers: [claimable].concat(tiers.slice(1)) });
        assert.equal(fixture.purchaseBar.active, false);
        assert(fixture.board.bottom < beforeActivation);
        fixture.view.node.active = true;
        fixture.view.onSelected();
        assert.equal(fixture.focus(), 0);
        draw(claimable, 0);
        assert.equal(row.action.native.interactable, true);
        assert.equal(row.redDot.active, true);
        row.action.click();
        assert.deepEqual(claimed, [1]);

        await publish({ redDot: false, tiers: [{ ...tiers[0], claimed: true }].concat(tiers.slice(1)) });
        const rows = fixture.rows();
        assert.equal(rows[0].tierId, 2);
        assert.equal(rows[17].tierId, 1);
        draw(rows[0], 0);
        assert.equal(row.actionLabel.string, "未达成");
        draw(rows[17], 17);
        assert.equal(row.actionLabel.string, "已领取");
        assert.equal(row.action.native.interactable, false);
        assert.equal(row.redDot.active, false);
        row.lifecycle.onDisable();
        row.bonus.click();
        assert.equal(opened.length, 2);
        row.lifecycle.onEnable();
        row.bonus.click();
        assert.deepEqual(opened[2], [900002, 618]);
    } finally {
        fixture.view.runDispose();
        Tween.stopAllByTarget = originalStop;
        fund.buy = originalBuy;
        fund.claimGrowth = originalClaim;
        fund.isOrderPending = originalPending;
        GlobalUI.instance.toast = originalToast;
        Object.assign(commerce, { quoteReady: false });
        model.reset();
    }
    console.log("PASS: growth fund 18 legacy splits, quote gate, pending, activation, claim order and recycled items");
}

verify().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
