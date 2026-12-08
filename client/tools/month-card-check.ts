/** 双月卡状态、展示、认证重放、红点与奖励去重的离线端到端夹具。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { Button, Label, Node, Sprite, UITransform } from "cc";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { MonthCardController } from "../assets/scripts/features/commerce/MonthCardController";
import { MonthCardModel } from "../assets/scripts/features/commerce/MonthCardModel";
import type { MonthCardState, MonthCardStatusData } from "../assets/scripts/features/commerce/data/MonthCardData";
import { MonthCardView } from "../assets/scripts/features/commerce/ui/MonthCardView";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { RewardController } from "../assets/scripts/features/reward/RewardController";
import { RewardModel } from "../assets/scripts/features/reward/RewardModel";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

interface Delivery {
    readonly name: AuthenticatedGameProtocol;
    readonly body: unknown;
    readonly reply: (data: unknown) => void;
    readonly fail: (error: Error) => void;
}

function makeView() {
    const root = new Node("MonthCardView");
    const view = root.addComponent(MonthCardView);
    const viewport = root.addComponent(UITransform);
    const artworkViewport = new Node("ArtworkViewport").addComponent(UITransform);
    const starfields = new Node("Starfields").addComponent(UITransform);
    starfields.setContentSize(640, 1015);
    const cardDetails = new Node("CardDetails").addComponent(UITransform);
    cardDetails.setContentSize(640, 920);
    const cardSupport = new Node("CardSupport");
    const stateSwitch = (...states: string[]) => {
        const component = new UIStateSwitch();
        component.configure(states.map(state => ({ state, nodes: [] })));
        return component;
    };
    const cardStyles = stateSwitch("1", "2");
    const cardStatus = stateSwitch("inactive", "active");
    const actionStates = stateSwitch("recharge", "claim", "waiting");
    const action = new Node();
    const button = action.addComponent(Button);
    const actionButton = action.addComponent(UIButton);
    actionButton.playSound = false;
    actionButton.throttleMs = 0;
    actionButton.grayTargets = [action.addComponent(Sprite)];
    actionButton["onEnable"]();
    const labels = Object.fromEntries(["progressLabel", "activeLabel", "claimableLabel",
        "settlementLabel", "dailyLabel", "totalLabel"].map(key => [key, new Node().addComponent(Label)]));
    const progressFill = new Node().addComponent(Sprite);
    const navigation: string[] = [];
    const details: number[][] = [];
    let clickReward = () => {};
    Object.assign(view, {
        artworkViewport, starfields, cardDetails, cardSupport, cardStyles, cardStatus, actionStates, actionButton, progressFill,
        ...labels,
        rewardStrip: {
            configure(items: { itemId: number; quantity: number }[], click: (item: typeof items[number]) => void) {
                clickReward = () => click(items[0]);
            },
        },
    });
    return { cardStyles, cardStatus, actionStates, button, labels, progressFill, navigation, details,
        viewport, artworkViewport, starfields, cardDetails, cardSupport,
        resize: (width: number, height: number) => view.setContentSize(width, height),
        select: (type: 1 | 2) => view.selectCard(type),
        open: (type: 1 | 2) => {
            view.selectCard(type);
            view.runOpen({ openRechargeShop: () => navigation.push("shop"),
                openItemInfo: (_owner, id, quantity) => details.push([id, quantity]) });
        },
        close: () => view.runClose(),
        click: () => action.emit(Button.EventType.CLICK),
        clickReward: () => clickReward(),
        destroy() {
            actionButton["onDestroy"]();
            view.onDestroy();
        },
    };
}

function card(cardType: number, values: Partial<MonthCardStatusData> = {}): MonthCardStatusData {
    return { cardType, thresholdCredit: cardType === 1 ? 3000 : 9800, cycleCredit: 0,
        active: false, startsOn: "", endsOnExclusive: "", durationDays: 30, dailyDiamonds: cardType === 1 ? 120 : 380,
        claimedDays: 0, claimableDays: 0, todayClaimed: false, pendingSettlementDays: 0, ...values };
}

async function run(): Promise<void> {
    await installUiLocale();
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const controller = MonthCardController.instance;
    const model = MonthCardModel.instance;
    const requests: Delivery[] = [];
    const queue = new RewardModel();
    const rewards = new RewardController(queue, { requireRoleOwner: owner => assert.equal(owner, "month-role") });
    rewards.initialize();
    controller.configure({
        async deliver(name, body, received, failed) {
            requests.push({ name, body,
                reply: data => received({ version: 1, kind: "response", name, body: data, ok: true }),
                fail: failed });
        },
    }, { restore: notice => { rewards.restore(notice); } });

    const take = (name: AuthenticatedGameProtocol): Delivery => {
        const request = requests.shift();
        assert(request, "缺少预期认证操作 " + name);
        assert.equal(request.name, name);
        return request;
    };
    const takeStatus = () => take(Protocol.COMMERCE_MONTH_CARD_STATUS);
    const changed = () => ProtocolRouter.instance.dispatch(controller, {
        version: 1, kind: "event", name: Protocol.COMMERCE_MONTH_CARD_CHANGED, body: {},
    });
    const dots = new ApplicationRedDots(new AccountModel());
    dots.setReady(true);
    const dotVisible = () => GlobalRedDot.instance.isVisible(GameRedDotKey.MONTH_CARD);
    const cardDots = () => [GameRedDotKey.MONTH_CARD_HONOR, GameRedDotKey.MONTH_CARD_SUPREME]
        .map(key => GlobalRedDot.instance.isVisible(key));
    const realSetTimeout = globalThis.setTimeout;
    const realClearTimeout = globalThis.clearTimeout;
    const clock = GlobalClock.instance;
    const realNowSeconds = clock.nowSeconds;
    let nowSeconds = 1_800_000_000;
    let timerId = 0;
    const timers = new Map<number, { run: () => void; delay: number }>();
    clock.nowSeconds = () => nowSeconds;
    globalThis.setTimeout = ((callback: () => void, delay: number) => {
        timers.set(++timerId, { run: callback, delay });
        return timerId;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: number) => timers.delete(id)) as typeof clearTimeout;
    const fire = (delay: number) => {
        const entry = Array.from(timers).find(([, timer]) => timer.delay === delay);
        assert(entry, "没有预期计时 " + delay);
        timers.delete(entry[0]);
        entry[1].run();
    };
    const empty: MonthCardState = {
        roleId: "month-role", serverId: "dev-hao", open: true, nextResetAtEpochMillis: 0,
        cards: [card(1), card(2)],
    };
    const activated = { active: true, startsOn: "2027-01-15", endsOnExclusive: "2027-02-14", claimableDays: 1 };
    const honor: MonthCardState = { ...empty, nextResetAtEpochMillis: (nowSeconds + 30) * 1000,
        cards: [card(1, { ...activated, cycleCredit: 3000 }), card(2, { cycleCredit: 3000 })] };
    const claimed = card(1, { ...honor.cards[0], claimableDays: 0, claimedDays: 1, todayClaimed: true });
    const both: MonthCardState = { ...honor, cards: [claimed, card(2, { ...activated, cycleCredit: 9800 })] };
    const catchup: MonthCardState = { ...both, cards: [claimed, { ...both.cards[1], claimableDays: 3, pendingSettlementDays: 2 }] };
    const view = makeView();
    controller.initialize();
    try {
        controller.sync();
        takeStatus().fail(new SocketFailure("BUSY"));
        fire(500);
        const initial = takeStatus();
        changed();
        changed();
        assert.equal(requests.length, 0, "查询在途只合并一个刷新");
        initial.reply(empty);
        takeStatus().reply(empty);
        assert.equal(dotVisible(), false);
        assert.equal(requests.length, 0);

        view.resize(640, 1150);
        assert.deepEqual(view.viewport.contentSize, { width: 640, height: 1150 });
        assert.deepEqual(view.artworkViewport.contentSize, { width: 640, height: 1164 });
        assert.equal(view.starfields.node.scale.x, 1164 / 1015);
        const artworkCenter = view.artworkViewport.node.position.y;
        assert.equal(artworkCenter + view.starfields.node.position.y, 575, "星光上沿仍与安全区对齐");
        assert.equal(artworkCenter - view.artworkViewport.height / 2, -589, "星光底图向下延伸 14 个设计像素");
        view.resize(640, 993);
        assert.equal(view.cardDetails.node.scale.x, 1, "长屏三段布局填满主体");
        view.resize(640, 620);
        assert.equal(view.cardDetails.node.scale.x, 620 / 920, "短屏整体缩放，领奖按钮保留在宿主内");
        view.open(1);
        assert.equal(view.cardStyles.currentState, "1");
        assert.equal(view.actionStates.currentState, "recharge");
        assert.match(view.labels.progressLabel.string, /¥0.*¥30/);
        view.select(2);
        assert.equal(view.cardStyles.currentState, "2");
        assert.match(view.labels.totalLabel.string, /11,400/);
        await installUiLocale("ja");
        assert.match(view.labels.dailyLabel.string, /毎日.*380/);
        assert.match(view.labels.totalLabel.string, /30日間.*11,400/);
        await installUiLocale();
        assert.match(view.labels.progressLabel.string, /¥0.*¥98/);
        view.clickReward();
        assert.deepEqual(view.details, [[900002, 380]]);
        view.click();
        assert.deepEqual(view.navigation, ["shop"]);
        assert.equal(view.cardSupport.active, true, "前往充值交给促销壳切组");

        changed();
        takeStatus().reply(honor);
        assert.equal(dotVisible(), true);
        view.select(1);
        assert.equal(view.cardStyles.currentState, "1");
        assert.equal(view.cardStatus.currentState, "active");
        assert.equal(view.actionStates.currentState, "claim");
        assert.match(view.labels.activeLabel.string, /30.*2027-02-14/);
        assert.deepEqual(cardDots(), [true, false]);
        view.select(2);
        assert.equal(view.progressFill.fillRange, 3000 / 9800);
        assert.match(view.labels.progressLabel.string, /¥30.*¥98/);
        changed();
        takeStatus().reply(both);
        assert.equal(view.cardStyles.currentState, "2", "推送更新保留促销壳选中的页签");
        assert.deepEqual(cardDots(), [false, true]);
        view.close();
        assert.equal(model.defaultCard()?.cardType, 2, "福利入口优先选择可领卡");
        view.open(2);
        assert.equal(view.cardStyles.currentState, "2");
        view.select(1);
        assert.equal(view.actionStates.currentState, "waiting");
        assert.equal(view.button.interactable, false);

        nowSeconds += 86_430;
        fire(30_000);
        takeStatus().fail(new SocketFailure("BUSY"));
        fire(500);
        takeStatus().fail(new SocketFailure("BUSY"));
        assert(Array.from(timers.values()).some(timer => timer.delay === 2_000), "跨日补查受限时保留后续调度");
        view.close();
        view.open(1);
        takeStatus().reply({ ...both, cards: [claimed, { ...both.cards[1], claimedDays: 1, claimableDays: 0 }] });
        assert.equal(view.cardStyles.currentState, "1");
        assert.equal(view.button.interactable, false);
        fire(2_000);
        takeStatus().reply({ ...catchup, nextResetAtEpochMillis: 0 });
        assert.equal(model.defaultCard()?.cardType, 2, "跨日补读后，福利入口优先选中新一天可领的卡");
        assert.equal(view.cardStyles.currentState, "1", "更新资格时保留壳指定的月卡");
        view.select(2);
        assert.match(view.labels.claimableLabel.string, /3.*1,140/);
        assert(view.labels.settlementLabel.node.active);
        assert.match(view.labels.settlementLabel.string, /邮箱腾位/);

        view.click();
        view.click();
        const original = take(Protocol.COMMERCE_MONTH_CARD_CLAIM);
        const body = original.body as { cardType: number; requestId: string };
        assert.equal(body.cardType, 2);
        assert.match(body.requestId, /^[\da-f-]{36}$/);
        assert.equal(requests.length, 0);
        original.fail(new SocketFailure("DISCONNECTED"));
        assert.equal(view.button.interactable, false);
        controller.sync();
        const replay = take(Protocol.COMMERCE_MONTH_CARD_CLAIM);
        assert.deepEqual(replay.body, original.body);
        const notice: RewardNotice = { schemaVersion: 1, roleId: "month-role", requestId: body.requestId,
            receiptId: "3b2aa723-6fe1-4e4f-8ac4-d38c30e56e7e", assetRevision: 7, mode: "POPUP",
            items: [{ itemId: 900002, credited: 1140 }] };
        replay.reply({ ...body, receiptId: notice.receiptId, roleId: notice.roleId, serverId: "dev-hao",
            claimedDaysDelta: 3, rewards: notice, assetVersion: notice.assetRevision });
        assert.equal(queue.snapshot.acceptedCount, 1, "断线丢推送时原回执仍可恢复一次展示");
        rewards.receive({ version: 1, kind: "event", name: Protocol.REWARD_GRANTED, body: notice });
        assert.equal(queue.snapshot.acceptedCount, 1, "推送与原回执同编号只展示一次");

        const lastStatus = takeStatus();
        const waiting = { ...both, nextResetAtEpochMillis: 0, cards: [claimed,
            card(2, { ...catchup.cards[1], claimableDays: 0, claimedDays: 3, pendingSettlementDays: 0, todayClaimed: true })] };
        lastStatus.reply(waiting);
        assert.equal(dotVisible(), false);
        assert.equal(view.actionStates.currentState, "waiting");
        assert(!view.labels.claimableLabel.node.active && !view.labels.settlementLabel.node.active);

        const previousSelection = view.cardStyles.currentState;
        view.destroy();
        changed();
        takeStatus().reply(honor);
        assert.equal(view.cardStyles.currentState, previousSelection, "子组件先销毁后仍安全退订");
        assert.equal(controller.claim(1), true);
        const oldRequest = take(Protocol.COMMERCE_MONTH_CARD_CLAIM);
        assert.notDeepEqual(oldRequest.body, original.body);
        controller.resetSession();
        assert.equal(model.snapshot, null);
        assert.equal(dotVisible(), false);
        assert.equal(controller.busy, false);
        assert.equal(timers.size, 0);
        oldRequest.reply({ rewards: { ...notice, receiptId: "3b2aa723-6fe1-4e4f-8ac4-d38c30e56e7f" } });
        assert.equal(queue.snapshot.acceptedCount, 1, "换号后的迟到领奖不能入队");
        assert.equal(requests.length, 0);
    } finally {
        view.close();
        controller.dispose();
        rewards.dispose();
        dots.dispose();
        clock.nowSeconds = realNowSeconds;
        globalThis.setTimeout = realSetTimeout;
        globalThis.clearTimeout = realClearTimeout;
    }
    console.log("双月卡：优先选卡、商城、跨日、批领重放与回执去重、红点、待补信、换号与销毁通过");
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
