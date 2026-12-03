/** 验证祈福池客户端的入口、回执、断线重放、会话与商店销毁清理。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Button, Node } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BagItemView } from "../assets/scripts/features/bag/ui/BagItemView";
import { BlessingPoolController } from "../assets/scripts/features/blessingpool/BlessingPoolController";
import { BlessingPoolModel } from "../assets/scripts/features/blessingpool/BlessingPoolModel";
import { BLESSING_CLOVER, BLESSING_NORMAL_POOL, BLESSING_ADVANCED_POOL } from "../assets/scripts/features/blessingpool/data/BlessingPoolData";
import type {
    BlessingDrawReceipt, BlessingPoolState, BlessingPoolType, BlessingShopState,
} from "../assets/scripts/features/blessingpool/data/BlessingPoolData";
import { BlessingShopCell } from "../assets/scripts/features/blessingpool/ui/BlessingShopCell";
import { BlessingRewardView } from "../assets/scripts/features/blessingpool/ui/BlessingRewardView";
import { BlessingShopView } from "../assets/scripts/features/blessingpool/ui/BlessingShopView";
import { BlessingPoolEvent } from "../assets/scripts/features/blessingpool/utils/BlessingPoolEvent";
import { CityMapLayoutUtils } from "../assets/scripts/features/city/utils/CityMapLayoutUtils";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const ROLE_ID = "role-blessing";

interface Pending {
    readonly name: GameFrame["name"];
    readonly body: { requestId: string } & Record<string, unknown>;
    readonly reply: (body: unknown) => void;
    readonly reject: (failure: SocketFailure) => void;
}

class Fixture {
    public readonly account = new AccountModel();
    public readonly controller = new BlessingPoolController();
    public readonly rewards: RewardNotice[] = [];
    public refreshCount = 0;
    private revision = 0;
    private readonly requests: Pending[] = [];

    /** 模拟账号通道信封，测试决定状态和回执的交付顺序。 */
    public constructor() {
        const operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> = {
            refreshSnapshot: async () => { this.refreshCount++; },
            deliver: async (name, request, received, failed) => {
                this.requests.push({
                    name,
                    body: request as Pending["body"],
                    reply: body => {
                        const frame = { version: 1, kind: "response", name, body, ok: true } as const;
                        try {
                            MainSocketOptionsUtils.validateResponse(frame, this.account.snapshot.role!.id);
                            received(frame);
                        } catch (error) {
                            failed(error);
                        }
                    },
                    reject: failed,
                });
            },
        };
        this.setRole(9);
        this.controller.configure(operations, this.account, notice => this.rewards.push(notice), () => this.revision);
        this.controller.initialize();
    }

    public setRole(level: number, id = ROLE_ID): void {
        this.account.replace({ busy: false, error: "", role: { id, nickname: "祈福验证", level, diamonds: 100, gold: 100 } });
    }

    public assets(revision: number): void {
        this.revision = revision;
        this.controller.observeAssets(revision);
    }

    public next(name: GameFrame["name"]): Pending {
        const pending = this.requests.shift();
        assert.ok(pending, "缺少请求 " + name);
        assert.equal(pending.name, name);
        return pending;
    }

    public expectIdle(): void {
        assert.equal(this.requests.length, 0);
    }
}

function board(poolType: BlessingPoolType, changes: Partial<BlessingPoolState> = {}): BlessingPoolState {
    return {
        poolType, poolVersion: 1, nextFreeAt: 100, luckyValue: 0, claimedLuckyIds: [],
        slots: [{ slotIndex: 1, rowIdx: 1, itemId: 900001, quantity: 300, weight: 1, gainLimit: 1, drawnCount: 0, rare: true }],
        luckyRewards: [{ rewardId: poolType === BLESSING_NORMAL_POOL ? 1 : 6, threshold: 100, items: [] }],
        ...changes,
    };
}

function shelf(shelfVersion: number, bought = 0): BlessingShopState {
    return {
        roleId: ROLE_ID, shelfVersion, nextRefreshAt: 200, currencyItemId: BLESSING_CLOVER, refreshCost: 50,
        products: [{ productId: 1, itemId: 900001, quantity: 300, price: 20, bought, limit: 1 }],
    };
}

function draw(request: Pending, revision: number, pool: BlessingPoolState): BlessingDrawReceipt {
    const requestId = request.body.requestId;
    return { roleId: ROLE_ID, requestId, assetRevision: revision, firstHitSlot: 1, drawCount: 1, pool,
        rewardNotice: { roleId: ROLE_ID, requestId, assetRevision: revision, schemaVersion: 1,
            mode: "POPUP", receiptId: requestId, items: [{ itemId: BLESSING_CLOVER, credited: 10 }] } };
}

/** 主城建筑和 VIP 的同一路由应用配置等级门槛。 */
function checkEntry(fixture: Fixture): void {
    const opened: string[] = [];
    const messages: string[] = [];
    const navigation = new HomeFeatureNavigation({
        keepOnly: () => undefined,
        back: () => true,
        openById: async id => { opened.push(id); },
    }, {
        account: fixture.account,
        authorized: () => true,
        current: () => "remake-home",
        notice: message => { messages.push(message); },
    });
    try {
        assert.deepEqual(CityMapLayoutUtils.cityAtomRoute("main_blessingpool"), { panel: "main_blessingpool", via: "open" });
        assert.equal(navigation.open("main_blessingpool"), true);
        assert.equal(opened.length, 0);
        assert.match(messages[0], /10/);
        fixture.setRole(10);
        assert.equal(navigation.open("main_blessingpool"), true);
        assert.deepEqual(opened, ["blessing-pool"]);
    } finally {
        navigation.dispose();
        fixture.setRole(9);
    }
}

/** 入口预读按开放等级，冷却到点及两池未领的幸运档都能点亮红点。 */
function checkAttention(fixture: Fixture): void {
    const controller = fixture.controller;
    const model = BlessingPoolModel.instance;
    const normal = board(BLESSING_NORMAL_POOL);
    const dots = new ApplicationRedDots(fixture.account);
    const building = GameRedDotKey.BLESSING_POOL;
    const clock = GlobalClock.instance;
    try {
        clock.synchronize(99_000);
        dots.setReady(true);
        controller.setHomeReady(true);
        fixture.expectIdle();
        assert.equal(GlobalRedDot.instance.isVisible(building), false);
        fixture.setRole(10);
        controller.refreshAccess(9);
        fixture.next(Protocol.BLESSING_STATE).reply({ roleId: ROLE_ID, pools: [normal] });
        assert.equal(model.pool(BLESSING_ADVANCED_POOL), undefined);
        assert.equal(GlobalRedDot.instance.isVisible(building), false);
        assert.equal(model.hasAttention(99), false);
        clock.synchronize(100_000);
        dots.refreshSnapshot();
        assert.equal(GlobalRedDot.instance.isVisible(building), true);
        clock.synchronize(99_000);
        fixture.setRole(30);
        controller.refreshAccess(29);
        fixture.next(Protocol.BLESSING_STATE).reply({
            roleId: ROLE_ID, pools: [normal, board(BLESSING_ADVANCED_POOL, { luckyValue: 100 })],
        });
        assert.equal(model.hasAttention(null), true);
        assert.equal(GlobalRedDot.instance.isVisible(building), true);
        controller.setPoolVisible(true);
        fixture.next(Protocol.BLESSING_STATE).reply({
            roleId: ROLE_ID, pools: [normal, board(BLESSING_ADVANCED_POOL, { luckyValue: 100, claimedLuckyIds: [6] })],
        });
        assert.equal(GlobalRedDot.instance.isVisible(building), false);
        assert.equal(model.hasAttention(99), false);
    } finally {
        dots.dispose();
        clock.invalidate();
    }
}

/** 推送可先于回执，停轮等待统一资产，关闭后由通用奖励窗接管。 */
function checkRewards(fixture: Fixture): void {
    const controller = fixture.controller;
    const model = BlessingPoolModel.instance;
    const seen: string[] = [];
    let result: BlessingDrawReceipt | undefined;
    const stopDraw = GlobalEvent.instance.on(BlessingPoolEvent.Drawn, controller, receipt => {
        seen.push("draw");
        result = receipt;
    });
    const stopUpdate = GlobalEvent.instance.on(BlessingPoolEvent.Updated, controller, () => { seen.push("update"); });
    try {
        assert.equal(controller.draw(BLESSING_NORMAL_POOL, 1), true);
        assert.equal(controller.draw(BLESSING_NORMAL_POOL, 1), false);
        const request = fixture.next(Protocol.BLESSING_DRAW);
        assert.equal(request.body.poolVersion, 1);
        const next = draw(request, 2, board(BLESSING_NORMAL_POOL, { poolVersion: 2, luckyValue: 10 }));
        assert.equal(controller.interceptDrawReward(next.rewardNotice), true);
        request.reply(next);
        fixture.assets(1);
        assert.equal(result, undefined);
        assert.equal(model.pool(BLESSING_NORMAL_POOL)?.luckyValue, 0);
        assert.equal(controller.busy, true);
        seen.length = 0;
        fixture.assets(2);
        assert.deepEqual(seen, ["draw", "update"]);
        assert.equal(result, next);
        assert.equal(model.pool(BLESSING_NORMAL_POOL)?.luckyValue, 10);
        assert.equal(controller.interceptDrawReward(next.rewardNotice), true);
        controller.finishDraw(next.rewardNotice);
        controller.setPoolVisible(false);
        assert.deepEqual(fixture.rewards, []);

        controller.setPoolVisible(true);
        fixture.next(Protocol.BLESSING_STATE).reply({ roleId: ROLE_ID, pools: [next.pool] });
        assert.equal(controller.draw(BLESSING_NORMAL_POOL, 1), true);
        const staleWindow = fixture.next(Protocol.BLESSING_DRAW);
        controller.setPoolVisible(false);
        controller.setPoolVisible(true);
        const late = draw(staleWindow, 3, board(BLESSING_NORMAL_POOL, { poolVersion: 3, luckyValue: 20 }));
        staleWindow.reply(late);
        fixture.assets(3);
        fixture.next(Protocol.BLESSING_STATE).reply({ roleId: ROLE_ID, pools: [late.pool] });
        assert.equal(result, next);
        assert.deepEqual(fixture.rewards, [late.rewardNotice]);
        assert.equal(controller.interceptDrawReward(late.rewardNotice), true);
    } finally {
        stopDraw();
        stopUpdate();
    }
}

/** 幸运领取直接使用档位编号；旧货架重读，重放保留原购买报价并随后读取新货架。 */
function checkWrites(fixture: Fixture): void {
    const controller = fixture.controller;
    assert.equal(controller.claimLucky(1), true);
    const claim = fixture.next(Protocol.BLESSING_LUCKY_CLAIM);
    assert.deepEqual(claim.body, { requestId: claim.body.requestId, rewardId: 1 });
    claim.reply({ roleId: ROLE_ID, requestId: claim.body.requestId, assetRevision: 4,
        pool: board(BLESSING_NORMAL_POOL, { poolVersion: 4, luckyValue: 100, claimedLuckyIds: [1] }) });
    fixture.assets(4);
    assert.deepEqual(BlessingPoolModel.instance.pool(BLESSING_NORMAL_POOL)?.claimedLuckyIds, [1]);

    controller.setShopVisible(true);
    fixture.next(Protocol.BLESSING_SHOP_LIST).reply(shelf(1));
    BagModel.instance.replaceAll([{ itemId: BLESSING_CLOVER, quantity: 100 }]);
    assert.equal(controller.balance(BLESSING_CLOVER), 100);
    assert.equal(controller.buy(1, 1), true);
    const stale = fixture.next(Protocol.BLESSING_SHOP_BUY);
    stale.reject(new SocketFailure("BLESSING_STALE_SHELF", "货架已更新"));
    fixture.next(Protocol.BLESSING_SHOP_LIST).reply(shelf(2));

    assert.equal(controller.buy(2, 1), true);
    const first = fixture.next(Protocol.BLESSING_SHOP_BUY);
    first.reject(new SocketFailure("DISCONNECTED"));
    assert.equal(controller.refreshShop(2), false);
    controller.resume();
    const replay = fixture.next(Protocol.BLESSING_SHOP_BUY);
    assert.deepEqual(replay.body, first.body);
    assert.equal(replay.body.count, 1);
    replay.reply({ roleId: ROLE_ID, requestId: replay.body.requestId, assetRevision: 5, state: shelf(2, 1) });
    fixture.assets(5);
    fixture.next(Protocol.BLESSING_SHOP_LIST).reply(shelf(3));
    fixture.next(Protocol.BLESSING_STATE).reply({ roleId: ROLE_ID, pools: [board(BLESSING_NORMAL_POOL)] });
    assert.equal(BlessingPoolModel.instance.shop?.shelfVersion, 3);
    fixture.expectIdle();
}

/** 延迟补查走统一资产入口，换号后旧发送及已安排回执都不能写入新角色 Model。 */
async function checkIdentity(fixture: Fixture): Promise<void> {
    const controller = fixture.controller;
    assert.equal(controller.refreshShop(3), true);
    const refresh = fixture.next(Protocol.BLESSING_SHOP_REFRESH);
    refresh.reply({ roleId: ROLE_ID, requestId: refresh.body.requestId, assetRevision: 6, state: shelf(4) });
    await wait(1300);
    assert.equal(fixture.refreshCount, 1);
    fixture.expectIdle();
    fixture.assets(6);
    assert.equal(BlessingPoolModel.instance.shop?.shelfVersion, 4);

    assert.equal(controller.refreshPool(BLESSING_NORMAL_POOL), true);
    const old = fixture.next(Protocol.BLESSING_REFRESH);
    controller.resetSession();
    fixture.setRole(10, "next-role");
    old.reply({ roleId: ROLE_ID, requestId: old.body.requestId, assetRevision: 7, pool: board(BLESSING_NORMAL_POOL) });
    fixture.assets(7);
    assert.equal(controller.busy, false);
    assert.equal(BlessingPoolModel.instance.state, null);
    assert.equal(BlessingPoolModel.instance.shop, null);
    fixture.expectIdle();
}

/** Creator 销毁商品格前可能先释放子节点的组件，清理只能依赖仍有效的按钮节点。 */
function checkShopCellDestruction(): void {
    const itemNode = new Node("Item");
    const itemButtonNode = new Node("Details");
    itemButtonNode.parent = itemNode;
    itemNode.addComponent(BagItemView).button = itemButtonNode.addComponent(Button);
    const purchaseNode = new Node("Purchase");
    const cell = new BlessingShopCell();
    cell.itemNode = itemNode;
    cell.purchase = purchaseNode.addComponent(Button);
    cell["onLoad"]();

    const cleared: Node[] = [];
    itemButtonNode.targetOff = () => assert.fail("已销毁的详情按钮不能解绑");
    purchaseNode.targetOff = target => {
        assert.equal(target, cell);
        cleared.push(purchaseNode);
    };
    itemNode.destroy();
    itemNode.getComponent = () => { throw new TypeError("Cannot read properties of null (reading 'length')"); };
    assert.doesNotThrow(() => cell["onDestroy"]());
    assert.deepEqual(cleared, [purchaseNode], "销毁详情节点后仍应解绑有效的购买按钮");

    const secondItemNode = new Node("Item");
    const secondItemButton = secondItemNode.addComponent(Button);
    secondItemNode.addComponent(BagItemView).button = secondItemButton;
    const secondPurchaseNode = new Node("Purchase");
    const secondCell = new BlessingShopCell();
    secondCell.itemNode = secondItemNode;
    secondCell.purchase = secondPurchaseNode.addComponent(Button);
    secondCell["onLoad"]();
    secondPurchaseNode.isValid = false;
    secondPurchaseNode.targetOff = () => assert.fail("已销毁的购买按钮不能解绑");
    secondItemNode.targetOff = target => {
        assert.equal(target, secondCell);
        cleared.push(secondItemNode);
    };
    assert.doesNotThrow(() => secondCell["onDestroy"]());
    assert.deepEqual(cleared, [purchaseNode, secondItemNode]);

    const scroll = new SuperScroll();
    const content = new Node("Content");
    scroll.content = content;
    content.destroy();
    content.getComponent = () => { throw new TypeError("已销毁的列表内容不能查找组件"); };
    const shop = new BlessingShopView();
    shop.products = scroll;
    shop.unschedule = () => undefined;
    const reward = new BlessingRewardView();
    reward.rewards = scroll;
    assert.doesNotThrow(() => shop.onClose());
    assert.doesNotThrow(() => reward.onClose());
}

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    const toast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = () => undefined;
    const fixture = new Fixture();
    try {
        checkEntry(fixture);
        checkAttention(fixture);
        checkRewards(fixture);
        checkWrites(fixture);
        checkShopCellDestruction();
        await checkIdentity(fixture);
    } finally {
        fixture.controller.dispose();
        BagModel.instance.reset();
        GlobalUI.instance.toast = toast;
    }
    console.log("祈福池 6 组检查通过：入口、红点、停轮及奖励、商店重放、商品格销毁、资产补查与换号。");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
