/** 成长礼包回归。按真实规则组装报价，覆核认证通道、按钮分流和断线重放。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Node } from "cc";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { GrowthGiftController } from "../assets/scripts/features/commerce/GrowthGiftController";
import { GrowthGiftModel } from "../assets/scripts/features/commerce/GrowthGiftModel";
import { GrowthGiftPage } from "../assets/scripts/features/commerce/ui/GrowthGiftPage";
import type { GrowthGiftState, GrowthGiftItem } from "../assets/scripts/features/commerce/data/GrowthGiftData";
import { GrowthGiftUtils } from "../assets/scripts/features/commerce/utils/GrowthGiftUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

interface Rule {
    tierId: number;
    needRecharge: number;
    showNeedRecharge: number;
    packCost: number;
    gemPack: GrowthGiftItem[];
    dailyRewards: GrowthGiftItem[];
}

const rules: Rule[] = JSON.parse(readFileSync("backend/src/main/resources/gameplay/growth-gift-rules.json", "utf8")).tiers;
const controller = GrowthGiftController.instance;
const model = GrowthGiftModel.instance;

function quote(totalRecharge: number, supremeCardActive = false, dailyClaimed = false, purchased = 0): GrowthGiftState {
    const current = rules.filter(t => t.needRecharge <= totalRecharge).at(-1)!;
    return {
        roleId: "growth", totalRecharge, supremeCardActive, dailyClaimed,
        currentTierId: current.tierId, nextTierNeedRecharge: rules[current.tierId + 1]?.needRecharge ?? 0,
        dailyRewards: current.dailyRewards,
        tiers: rules.slice(1).map(t => ({
            ...t, costDiamonds: t.packCost, rewards: t.gemPack, visible: totalRecharge >= t.showNeedRecharge,
            unlocked: totalRecharge >= t.needRecharge, purchased: t.tierId === purchased,
        })),
    };
}

function checkTiers(): void {
    assert.deepEqual([0, 99, 499, 1500, 1500000].map(GrowthGiftUtils.money), ["¥0", "¥0.99", "¥4.99", "¥15", "¥15000"]);
    for (const [amount, count] of [[0, 14], [149999, 14], [150000, 16], [499999, 16], [500000, 19]]) {
        assert.equal(GrowthGiftUtils.visibleTiers(quote(amount).tiers).length, count);
    }
    const tiers = quote(1500000).tiers.map(t => ({ ...t, purchased: [3, 5].includes(t.tierId) })).reverse();
    assert.deepEqual(GrowthGiftUtils.visibleTiers(tiers).map(t => t.tierId),
        [1, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 3, 5]);
    assert.equal(tiers[0].tierId, 19, "不修改模型顺序");
}

interface Delivery {
    name: string;
    body: { tierId?: number; requestId: string };
    reply(value: unknown): void;
    fail(error: unknown): void;
}

const sent: Delivery[] = [];
const operations: Pick<AccountOperations, "deliver"> = {
    async deliver(name, body, receive, fail) {
        sent.push({ name, body: body as Delivery["body"], fail,
            reply: value => receive({ version: 1, kind: "response", name, body: value, ok: true }) });
    },
};

function take(name: string = Protocol.GROWTH_GIFT_STATUS): Delivery {
    const call = sent.shift();
    assert(call, "缺少认证请求 " + name);
    assert.equal(call.name, name);
    return call;
}

function checkSession(): void {
    controller.configure(operations);
    controller.initialize();
    controller.sync();
    take().reply(quote(14400, true));
    assert(model.canClaimDaily);
    assert(controller.dailyClaim());
    assert(!controller.dailyClaim() && !controller.buy(1), "购买与日奖共用一条通道");
    const daily = take(Protocol.GROWTH_GIFT_DAILY_CLAIM);
    daily.fail(new SocketFailure("TIMEOUT"));
    controller.sync();
    const retry = take(Protocol.GROWTH_GIFT_DAILY_CLAIM);
    assert.deepEqual(retry.body, daily.body);
    retry.reply({ requestId: daily.body.requestId, state: quote(14400, true, true),
        get actual() { throw new Error("不从回执重复弹奖"); } });
    assert(!model.canClaimDaily);
    take().reply(quote(15000, true, true));
    assert.equal(model.state!.currentTierId, 8);
    assert(!controller.dailyClaim(), "同日升档不能再领");
    assert(controller.buy(1));
    const buy = take(Protocol.GROWTH_GIFT_BUY);
    assert.equal(buy.body.tierId, 1);
    assert(buy.body.requestId && buy.body.requestId !== daily.body.requestId);
    buy.fail(new SocketFailure("INTERNAL_ERROR"));
    controller.pause();
    controller.sync();
    const replay = take(Protocol.GROWTH_GIFT_BUY);
    assert.deepEqual(replay.body, buy.body);
    buy.reply({ requestId: buy.body.requestId, state: quote(0) });
    assert.equal(model.state!.totalRecharge, 15000, "旧连接回包作废");
    replay.reply({ requestId: replay.body.requestId, state: quote(15000, true, true, 1),
        get actual() { throw new Error("购买回执不应读取 actual"); } });
    take().reply(quote(15000, true, false, 1));
    assert(model.canClaimDaily && !controller.buy(1));
    assert(controller.buy(2));
    const late = take(Protocol.GROWTH_GIFT_BUY);
    controller.resetSession();
    assert.equal(model.state, null);
    controller.sync();
    take().reply(quote(0));
    late.reply({ requestId: late.body.requestId, state: quote(15000, true, false, 2) });
    assert.equal(model.state!.totalRecharge, 0);
    assert(!controller.buy(1) && !model.canClaimDaily);
    assert.equal(sent.length, 0);
}

/** 通过真实页面的确认回调区分跳转和提交，换签后迟到状态不能重绘。 */
function checkPage(): void {
    const page = new Node().addComponent(GrowthGiftPage);
    const label = () => ({ node: new Node(), key: "", setKey(key: string) { this.key = key; } });
    const dailyLabel = label(), rule = label(), next = label(), dailyDot = new Node();
    const account = { snapshot: { role: { diamonds: 60 } } };
    const list = { node: new Node(), clear() {}, setData() {} };
    const action = { node: new Node(), setDisabled() {} };
    Object.assign(page, {
        banner: new Node(), total: label(), rank: label(), next, rule, dailyLabel, dailyDot,
        dailyAction: action, dailyRewards: { configure() {}, clear() {} }, status: label(), scroll: { list },
    });
    let target = "";
    const ui = GlobalUI.instance;
    const original = { openChild: ui.openChild, isOpen: ui.isOpen, toast: ui.toast };
    const tips: string[] = [];
    ui.toast = text => tips.push(text);
    const confirms: { message: string; onConfirm(): void }[] = [];
    ui.isOpen = () => false;
    ui.openChild = (async (_owner, _view, args) => {
        confirms.push(args);
    }) as typeof ui.openChild;
    try {
        page.runOpen({
            account, openItemInfo() {}, openRechargeShop: () => { target = "recharge"; },
            openSupremeMonthCard: () => { target = "card"; },
        } as Parameters<GrowthGiftPage["runOpen"]>[0]);
        page["onEnable"]();
        assert.equal(dailyLabel.key, "commerce.growthGift.activate");
        page["onDaily"]();
        assert.equal(target, "");
        confirms.shift()!.onConfirm();
        assert.equal(target, "card");
        page["onTier"](model.state!.tiers[0]);
        assert.equal(target, "recharge");
        target = "";
        controller.refresh();
        take().reply(quote(14400, true));
        assert(dailyDot.active && model.canClaimDaily);
        page["onTier"](model.state!.tiers[0]);
        const insufficient = confirms.shift()!;
        assert(insufficient.message.includes("178"));
        assert.equal(sent.length, 0);
        insufficient.onConfirm();
        assert.equal(target, "recharge");
        page["onDaily"]();
        const daily = take(Protocol.GROWTH_GIFT_DAILY_CLAIM);
        daily.reply({ requestId: daily.body.requestId, state: quote(14400, true, true) });
        controller.refresh();
        take().reply(quote(15000, true, true));
        assert(!dailyDot.active && !model.canClaimDaily);
        assert.equal(rule.key, "commerce.growthGift.tomorrow");
        assert.equal(dailyLabel.key, "commerce.growthGift.claimed");
        page["onDaily"]();
        account.snapshot.role.diamonds = 280;
        page["onTier"](model.state!.tiers[0]);
        assert.equal(sent.length, 0);
        account.snapshot.role.diamonds = 60;
        confirms.shift()!.onConfirm();
        assert.equal(sent.length, 0, "确认时余额已变，不发无效请求");
        assert(confirms.shift()!.message.includes("178"));
        account.snapshot.role.diamonds = 280;
        page["onTier"](model.state!.tiers[0]);
        controller.refresh();
        confirms.shift()!.onConfirm();
        assert.equal(tips.length, 1, "确认时正在刷新，提示重试，不排队扣钻");
        take().reply(quote(15000, true, true));
        assert.equal(sent.length, 0);
        page["onTier"](model.state!.tiers[0]);
        const buy = confirms.shift()!;
        buy.onConfirm();
        buy.onConfirm();
        const order = take(Protocol.GROWTH_GIFT_BUY);
        assert.equal(order.body.tierId, 1);
        assert.equal(sent.length, 0);
        order.reply({ requestId: order.body.requestId, state: quote(15000, true, true, 1) });
        page["onTier"](model.state!.tiers[0]);
        assert.equal(confirms.length, 0);
        controller.refresh();
        take().reply(quote(1500000));
        assert.equal(next.key, "commerce.growthGift.max");
        controller.refresh();
        page["onDisable"]();
        page.runClose();
        take().reply(quote(0));
        assert.equal(next.key, "commerce.growthGift.max");
    } finally {
        Object.assign(ui, original);
    }
}

/** 跨零点的冻结回执不覆盖新一天。即使区服连续繁忙，也要在当天恢复领取。 */
function checkMidnight(): void {
    const clock = GlobalClock.instance;
    const original = { setTimeout, clearTimeout, nowSeconds: clock.nowSeconds };
    const timers = new Map<number, { run: () => void; delay: number }>();
    let now = Date.parse("2026-12-17T23:59:59+08:00") / 1000;
    let id = 0;
    const fire = (delay: number) => {
        const next = Array.from(timers).find(([, task]) => task.delay === delay);
        assert(next, "缺少定时任务 " + delay);
        timers.delete(next[0]);
        next[1].run();
    };
    clock.nowSeconds = () => now;
    globalThis.setTimeout = ((run: () => void, delay: number) => {
        timers.set(++id, { run, delay });
        return id;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((key: number) => timers.delete(key)) as typeof clearTimeout;
    try {
        controller.refresh();
        take().reply(quote(14400, true));
        assert(controller.dailyClaim());
        const claim = take(Protocol.GROWTH_GIFT_DAILY_CLAIM);
        now++;
        claim.reply({ requestId: claim.body.requestId, state: quote(14400, true, true) });
        fire(1000);
        take().fail(new SocketFailure("BUSY"));
        fire(500);
        take().fail(new SocketFailure("BUSY"));
        fire(1000);
        take().reply(quote(14400, true));
        assert(model.canClaimDaily);
        controller.resetSession();
        assert.equal(timers.size, 0);
    } finally {
        clock.nowSeconds = original.nowSeconds;
        globalThis.setTimeout = original.setTimeout;
        globalThis.clearTimeout = original.clearTimeout;
    }
}

installUiLocale().then(() => {
    try {
        checkTiers();
        checkSession();
        checkPage();
        checkMidnight();
        console.log("成长礼包通过：14/16/19 档、分金额、已购沉底、日奖红点、月卡确认与补钻、同日升档、原单重放与换号清理");
    } finally {
        controller.dispose();
    }
});
