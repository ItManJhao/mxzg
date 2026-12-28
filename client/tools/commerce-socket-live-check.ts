/** 商业化真实二进制验收。隔离服务用随机身份，个人服只允许专用验收号。 */
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { GameProtocolCodecUtils, GAME_SOCKET_PROTOCOL } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import type { GameFrame } from "../assets/scripts/kernel/network/GlobalSocket";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

interface TestSnapshot {
    revision: number;
    role: { id: string; serverId: string; diamonds: number; level: number };
    inventory: { itemId: number; quantity: number }[];
    godEquipment?: { items: { instanceId: string; templateId: number; slot: number; star: number }[] };
    vip?: { level: number };
}
interface Catalog {
    catalogVersion: string;
    products: { productId: string; category: string; baseDiamonds: number; firstBonusDiamonds: number;
        firstBonusAvailable: boolean; priceMinor: number; rechargeCredit: number; currency: string; minLevel: number }[];
    totalRecharge: number;
    sandboxEnabled: boolean;
}
interface Order { orderId: string; status: string }
interface Created { order: Order; sandboxToken: string }
interface Receipt {
    orderId: string; receiptId: string; roleId: string; serverId: string; productId: string;
    category?: string;
    actualBaseDiamonds: number; actualBonusDiamonds: number; rechargeCredit: number;
    totalRecharge: number; assetRevision: number; notice?: RewardNotice;
}
interface Orders { orders: Order[]; receipts: Receipt[]; totalRecharge: number; nextCursor?: string }
type Intent = { productId: string; catalogVersion: string; requestId: string };
type Result = { order: Order; receipt?: Receipt };
interface FirstRechargeStatus {
    roleId: string;
    serverId: string;
    unlocked: boolean;
    completed: boolean;
    totalRecharge: number;
    tiers: { tierId: number; qualifiedOn: string; days: { day: number; status: string }[] }[];
}
interface RewardNotice {
    receiptId: string;
    roleId: string;
    requestId: string;
    assetRevision: number;
    mode: string;
    items: { itemId: number; credited: number }[];
}
interface FirstRechargeReceipt {
    requestId: string;
    receiptId: string;
    roleId: string;
    serverId: string;
    tierId: number;
    claimedDays: number[];
    assetRevision: number;
    rewardNotice: RewardNotice;
}
interface MonthCardStatus {
    roleId: string;
    serverId: string;
    open: boolean;
    cards: { cardType: number; cycleCredit: number; active: boolean; startsOn: string; endsOnExclusive: string;
        claimedDays: number; claimableDays: number; todayClaimed: boolean }[];
}
interface MonthCardReceipt {
    requestId: string;
    receiptId: string;
    roleId: string;
    serverId: string;
    cardType: number;
    claimedDaysDelta: number;
    assetVersion: number;
    rewards: RewardNotice;
}

interface DailyPurchase {
    roleId: string;
    unlocked: boolean;
    periodKey: string;
    accruedMinor: number;
    hasClaimable: boolean;
    tiers: { tierId: number; requiredMinor: number; claimable: boolean; claimed: boolean }[];
}
interface PacksStatus {
    roleId: string;
    periods: {
        periodType: string;
        periodKey: string;
        offers: { skuId: number; productId: string; priceMinor: number; remaining: number; appearLevel: number;
            unlocked: boolean; rewards: { itemId: number; quantity: number }[] }[];
        freeGift?: { available: boolean; claimed: boolean };
    }[];
}
interface PackClaim {
    receiptId: string;
    roleId: string;
    notice: RewardNotice;
    status: DailyPurchase | PacksStatus;
}
interface RandomBoxReceipt {
    receiptId: string;
    roleId: string;
    notice: RewardNotice;
    rewards: RewardNotice["items"];
}

interface PrivilegeStatus {
    roleId: string;
    serverId: string;
    catalogVersion: string;
    open: boolean;
    hasClaimableReward: boolean;
    items: { giftId: number; active: boolean; levelMet: boolean; endsAtSeconds: number; claimedDays: number; claimable: boolean }[];
}
interface PrivilegeReceipt {
    giftId: number;
    assetRevision: number;
    diamondCost?: number;
    rewards: RewardNotice;
}
interface QuickBattle {
    unlocked: boolean;
    usedCount: number;
    maxCount: number;
    resetAt: number;
    costDiamonds: number;
}
interface Tavern {
    assetRevision: number;
    tasks: { stars: number }[];
}

class Peer {
    private readonly wire: WebSocket;
    private readonly opened: Promise<void>;
    private readonly pending = new Map<string, (frame: GameFrame) => void>();
    private connectionId: string | undefined;
    readonly receipts: Receipt[] = [];
    readonly rewardNotices: RewardNotice[] = [];
    firstRechargeChanges = 0;
    monthCardChanges = 0;
    privilegeChanges = 0;
    dailyPurchaseChanges = 0;
    packsChanges = 0;
    state!: TestSnapshot;

    constructor(private readonly endpoint: string) {
        this.wire = new WebSocket(endpoint, GAME_SOCKET_PROTOCOL);
        this.wire.binaryType = "arraybuffer";
        this.opened = new Promise((resolve, reject) => {
            this.wire.addEventListener("open", () => {
                if (this.wire.protocol === GAME_SOCKET_PROTOCOL) {
                    resolve();
                } else {
                    reject(new Error("Unexpected WebSocket subprotocol"));
                }
            }, { once: true });
            this.wire.addEventListener("error", () => reject(new Error("WebSocket connection failed")), { once: true });
        });
        this.wire.addEventListener("message", event => {
            const frame = GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(event.data));
            if (frame.kind === "response" && frame.id) {
                this.pending.get(frame.id)?.(frame);
            } else if (frame.name === Protocol.STATE_CHANGED) {
                this.state = frame.body as TestSnapshot;
            } else if (frame.name === Protocol.COMMERCE_ORDER_FULFILLED) {
                this.receipts.push(frame.body as Receipt);
            } else if (frame.name === Protocol.COMMERCE_FIRST_RECHARGE_CHANGED) {
                assert.deepEqual(frame.body, {});
                this.firstRechargeChanges++;
            } else if (frame.name === Protocol.COMMERCE_MONTH_CARD_CHANGED) {
                assert.deepEqual(frame.body, {});
                this.monthCardChanges++;
            } else if (frame.name === Protocol.COMMERCE_PRIVILEGE_CHANGED) {
                this.privilegeChanges++;
            } else if (frame.name === Protocol.COMMERCE_DAILY_PURCHASE_CHANGED
                || frame.name === Protocol.COMMERCE_PACKS_CHANGED) {
                const changed = frame.body as { roleId: string; status: { roleId: string } };
                assert.equal(changed.roleId, this.state.role.id);
                assert.equal(changed.status.roleId, changed.roleId);
                if (frame.name === Protocol.COMMERCE_DAILY_PURCHASE_CHANGED) {
                    this.dailyPurchaseChanges++;
                } else {
                    this.packsChanges++;
                }
            } else if (frame.name === Protocol.REWARD_GRANTED) {
                this.rewardNotices.push(frame.body as RewardNotice);
            }
        });
    }

    /** 通过真实目录证明本次读写的目标及协议。 */
    async login(account: string, serverId: string): Promise<void> {
        const directory = await this.request<{ items: { id: string; enabled: boolean; socketUrl?: string }[] }>(Protocol.SERVERS_LIST);
        const server = directory.items.find(row => row.id === serverId);
        assert(server?.enabled);
        assert.equal(server.socketUrl ?? this.endpoint, this.endpoint);
        console.log(JSON.stringify({ stage: "servers.list", id: server.id, enabled: server.enabled, endpoint: this.endpoint }));
        const session = await this.request<{ connectionId: string; initial: TestSnapshot }>(
            Protocol.SESSION_LOGIN, { account, serverId, clientInstanceId: randomUUID() });
        this.connectionId = session.connectionId;
        this.state = session.initial;
        assert.equal(this.state.role.serverId, serverId);
    }

    /** 写入真实生成协议字节并核对成功或确定性拒绝。 */
    async request<T>(name: string, body: object = {}, expectedError?: string): Promise<T> {
        await this.opened;
        const id = randomUUID();
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            const frame = await new Promise<GameFrame>((resolve, reject) => {
                timeout = setTimeout(() => reject(new Error("Timed out " + name)), 5000);
                this.pending.set(id, resolve);
                this.wire.send(GameProtocolCodecUtils.encodeGameFrame({
                    version: 1, kind: "request", name, id, connectionId: this.connectionId, body,
                }));
            });
            assert.equal(frame.name, name);
            if (expectedError) {
                assert.equal(frame.ok, false, `Expected ${expectedError}`);
                assert.equal(frame.error?.code, expectedError);
                assert.equal(frame.body, null);
            } else {
                assert.equal(frame.ok, true, frame.error?.code);
            }
            return frame.body as T;
        } finally {
            clearTimeout(timeout);
            this.pending.delete(id);
        }
    }

    close(): void {
        this.wire.close();
    }
}

async function waitForCommit(committed: () => boolean): Promise<void> {
    for (let retry = 0; retry < 200; retry++) {
        if (committed()) {
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 15));
    }
    assert.fail("Missing committed commerce snapshot or event");
}

interface Checkpoint { intent: Intent; receipt: Receipt; diamonds: number }

async function newOrders(peer: Peer): Promise<Checkpoint> {
    const catalog = await peer.request<Catalog>("commerce.catalog");
    assert(catalog.sandboxEnabled);
    assert.equal(peer.state.role.level, 1);
    const products = catalog.products.filter(row => row.category === "RECHARGE_DIAMOND");
    const quantities = [60, 180, 300, 680, 1280, 3280, 6480];
    assert.deepEqual(products.map(row => row.productId), quantities.map((_, index) => "recharge_gem_" + (index + 1)));
    assert.deepEqual(products.map(row => row.baseDiamonds), quantities);
    assert.deepEqual(products.map(row => row.firstBonusDiamonds), quantities);
    assert.deepEqual(products.map(row => row.priceMinor), quantities.map(value => value * 10));
    assert.deepEqual(products.map(row => row.rechargeCredit), quantities.map(value => value * 10));
    assert(products.every(row => row.currency === "CNY" && row.minLevel === 1));
    const product = products.find(row => row.firstBonusAvailable);
    assert(product, "Use a dedicated fixture with one unpurchased tier");
    const vip = peer.state.vip;
    const makeIntent = () => ({ productId: product.productId, catalogVersion: catalog.catalogVersion, requestId: randomUUID() });
    const intent = makeIntent();
    const created = await peer.request<Created>("commerce.order.create", intent);
    assert.equal(created.order.status, "PENDING");
    assert(created.sandboxToken);
    assert.deepEqual(await peer.request<Created>("commerce.order.create", intent), created);

    const confirm = (order: Created, outcome: string) => peer.request<Result>("commerce.sandbox.confirm", {
        orderId: order.order.orderId, sandboxToken: order.sandboxToken, outcome,
    });
    async function buy(order: Created, bonus: number, total: number): Promise<Receipt> {
        const before = peer.state;
        const response = await confirm(order, "SUCCESS");
        const receipt = response.receipt;
        assert(receipt);
        assert.equal(response.order.status, "FULFILLED");
        assert.equal(receipt.orderId, order.order.orderId);
        assert.equal(receipt.roleId, before.role.id);
        assert.equal(receipt.serverId, before.role.serverId);
        assert.equal(receipt.productId, product.productId);
        assert.equal(receipt.actualBaseDiamonds, product.baseDiamonds);
        assert.equal(receipt.actualBonusDiamonds, bonus);
        assert.equal(receipt.rechargeCredit, product.rechargeCredit);
        assert.equal(receipt.totalRecharge, total);
        assert.equal(receipt.assetRevision, before.revision + 1);
        await waitForCommit(() => peer.state.revision === receipt.assetRevision
            && peer.receipts.some(x => x.receiptId === receipt.receiptId));
        assert.equal(peer.state.role.diamonds, before.role.diamonds + product.baseDiamonds + bonus);
        assert.deepEqual(peer.state.vip, vip);
        assert.deepEqual(await confirm(order, "SUCCESS"), response);
        assert.equal(peer.receipts.filter(row => row.receiptId === receipt.receiptId).length, 1);
        return receipt;
    }
    const firstTotal = catalog.totalRecharge + product.rechargeCredit;
    const receipt = await buy(created, product.firstBonusDiamonds, firstTotal);
    const repeat = await peer.request<Created>("commerce.order.create", makeIntent());
    await buy(repeat, 0, firstTotal + product.rechargeCredit);
    const revision = peer.state.revision;
    for (const outcome of ["FAILED", "CANCELLED"]) {
        const order = await peer.request<Created>("commerce.order.create", makeIntent());
        const terminal = await confirm(order, outcome);
        assert.equal(terminal.order.status, outcome);
        assert.equal(terminal.receipt, undefined);
        assert.deepEqual(await confirm(order, outcome), terminal);
    }
    assert.equal(peer.state.revision, revision);
    const page = await peer.request<Orders>("commerce.order.sync", { limit: 2 });
    assert.equal(page.totalRecharge, firstTotal + product.rechargeCredit);
    assert.equal(page.orders.length, 2);
    assert(page.nextCursor);
    const next = await peer.request<Orders>("commerce.order.sync", { limit: 2, cursor: page.nextCursor });
    assert.equal(next.orders.length, 2);
    assert(next.orders.every(row => !page.orders.some(previous => previous.orderId === row.orderId)));
    console.log(JSON.stringify({ stage: "sandbox", server: peer.state.role.serverId, catalogProducts: 7,
        firstBase: receipt.actualBaseDiamonds, firstBonus: receipt.actualBonusDiamonds, repeatBonus: 0,
        deltaRecharge: product.rechargeCredit * 2, terminalOutcomes: 2, receipts: peer.receipts.length }));
    return { intent, receipt, diamonds: peer.state.role.diamonds };
}

/** 新连接或服务重启后读同一持久回执，并重放原请求和可信测试凭证。 */
async function replay(peer: Peer, checkpoint: Checkpoint): Promise<void> {
    const { intent, receipt, diamonds } = checkpoint;
    const revision = peer.state.revision;
    const orders = await peer.request<Orders>("commerce.order.sync", { orderId: receipt.orderId });
    assert.deepEqual(orders.receipts, [receipt]);
    assert.equal(orders.orders[0].status, "FULFILLED");
    const order = await peer.request<Created>("commerce.order.create", intent);
    assert.equal(order.order.orderId, receipt.orderId);
    const result = await peer.request<Result>("commerce.sandbox.confirm", {
        orderId: receipt.orderId, sandboxToken: order.sandboxToken, outcome: "SUCCESS",
    });
    assert.deepEqual(result.receipt, receipt);
    assert.equal(peer.state.role.diamonds, diamonds);
    assert.equal(peer.state.revision, revision);
    assert.equal(peer.receipts.length, 0);
    console.log(JSON.stringify({ stage: "persisted-replay", receiptStable: true, walletStable: true, revisionStable: true }));
}

/** 用独立角色走一次 ¥6 支付、提交后通知和首充 Day 1 实发。 */
async function firstRecharge(peer: Peer): Promise<FirstRechargeReceipt> {
    const status = () => peer.request<FirstRechargeStatus>(Protocol.COMMERCE_FIRST_RECHARGE_STATUS);
    const claim = Protocol.COMMERCE_FIRST_RECHARGE_CLAIM;
    const { id: roleId, serverId, level } = peer.state.role;
    const locked = await status();
    assert.equal(level, 1);
    assert.equal(locked.totalRecharge, 0, "First recharge requires a fresh test role");
    assert.equal(locked.roleId, roleId);
    assert.equal(locked.serverId, serverId);
    assert.equal(locked.unlocked, true);
    assert.equal(locked.completed, false);
    assert.equal(locked.tiers[0].days[0].status, "LOCKED");
    const requestId = randomUUID();
    await peer.request(claim, {}, "FIRST_RECHARGE_INVALID_REQUEST");
    await peer.request(claim, { tierId: 4294967297, requestId }, "FIRST_RECHARGE_INVALID_REQUEST");
    await peer.request(claim, { tierId: 1, requestId }, "FIRST_RECHARGE_NOT_QUALIFIED");

    const catalog = await peer.request<Catalog>(Protocol.COMMERCE_CATALOG);
    assert(catalog.sandboxEnabled);
    const product = catalog.products.find(row => row.productId === "recharge_gem_1");
    assert(product?.firstBonusAvailable);
    assert.equal(product.priceMinor, 600);
    const beforePayment = peer.state;
    const order = await peer.request<Created>(Protocol.COMMERCE_ORDER_CREATE, {
        productId: product.productId, catalogVersion: catalog.catalogVersion, requestId: randomUUID(),
    });
    const paid = await peer.request<Result>(Protocol.COMMERCE_SANDBOX_CONFIRM, {
        orderId: order.order.orderId, sandboxToken: order.sandboxToken, outcome: "SUCCESS",
    });
    assert.equal(paid.order.status, "FULFILLED");
    assert.equal(paid.receipt?.assetRevision, beforePayment.revision + 1);
    await waitForCommit(() => peer.state.revision === beforePayment.revision + 1 && peer.firstRechargeChanges === 1);
    const qualified = await status();
    assert.equal(qualified.totalRecharge, 600);
    assert.match(qualified.tiers[0].qualifiedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(qualified.tiers[0].days[0].status, "CLAIMABLE");
    assert.equal(qualified.tiers[1].days[0].status, "LOCKED");

    const beforeClaim = peer.state;
    const receipt = await peer.request<FirstRechargeReceipt>(claim, { tierId: 1, requestId });
    assert.equal(receipt.roleId, roleId);
    assert.equal(receipt.serverId, serverId);
    assert.equal(receipt.tierId, 1);
    assert.equal(receipt.requestId, requestId);
    assert.deepEqual(receipt.claimedDays, [1]);
    assert.equal(receipt.assetRevision, beforeClaim.revision + 1);
    assert.equal(receipt.rewardNotice.mode, "POPUP");
    assert.equal(receipt.rewardNotice.requestId, requestId);
    assert.equal(receipt.rewardNotice.receiptId, receipt.receiptId);
    assert.equal(receipt.rewardNotice.assetRevision, receipt.assetRevision);
    assert.deepEqual(receipt.rewardNotice.items, [{ itemId: 20205021, credited: 50 }, { itemId: 900202, credited: 1 }]);
    const notice = () => peer.rewardNotices.filter(item => item.receiptId === receipt.receiptId);
    await waitForCommit(() => peer.state.revision === receipt.assetRevision && peer.firstRechargeChanges === 2 && notice().length === 1);
    assert.deepEqual(notice(), [receipt.rewardNotice]);
    for (const { itemId, credited } of receipt.rewardNotice.items) {
        assert.equal(inventoryQuantity(peer.state, itemId) - inventoryQuantity(beforeClaim, itemId), credited);
    }
    assert.deepEqual(peer.state.vip, beforePayment.vip);
    assert.deepEqual(await peer.request<FirstRechargeReceipt>(claim, { tierId: 1, requestId }), receipt);
    await peer.request(claim, { tierId: 2, requestId }, "FIRST_RECHARGE_REQUEST_CONFLICT");
    await peer.request(claim, { tierId: 1, requestId: randomUUID() }, "FIRST_RECHARGE_NOTHING_CLAIMABLE");
    assert.equal((await status()).tiers[0].days[0].status, "CLAIMED");
    assert.equal(peer.state.revision, receipt.assetRevision);
    assert.equal(peer.firstRechargeChanges, 2);
    assert.equal(notice().length, 1);
    console.log(JSON.stringify({ stage: "first-recharge-claim", role: roleId, receiptId: receipt.receiptId,
        totalRecharge: qualified.totalRecharge, claimedDays: receipt.claimedDays, items: receipt.rewardNotice.items,
        assetRevision: receipt.assetRevision, changed: peer.firstRechargeChanges, rewardPushes: notice().length }));
    return receipt;
}

/** 核对已领取道具使用快照中的真实库存，缺少道具按零件计。 */
function inventoryQuantity(snapshot: TestSnapshot, itemId: number): number {
    return snapshot.inventory.find(item => item.itemId === itemId)?.quantity ?? 0;
}

/** 重新登录后重放持久回执，核对背包和资产版本没有第二次更新。 */
async function replayFirstRecharge(peer: Peer, receipt: FirstRechargeReceipt, committed: TestSnapshot): Promise<void> {
    const before = peer.state;
    assert.equal(before.role.id, receipt.roleId);
    assert(before.revision >= receipt.assetRevision);
    for (const { itemId } of receipt.rewardNotice.items) {
        assert.equal(inventoryQuantity(before, itemId), inventoryQuantity(committed, itemId));
    }
    assert.deepEqual(await peer.request<FirstRechargeReceipt>(Protocol.COMMERCE_FIRST_RECHARGE_CLAIM,
        { tierId: receipt.tierId, requestId: receipt.requestId }), receipt);
    const status = await peer.request<FirstRechargeStatus>(Protocol.COMMERCE_FIRST_RECHARGE_STATUS);
    assert.equal(status.tiers[0].days[0].status, "CLAIMED");
    assert.equal(peer.state.revision, before.revision);
    assert.deepEqual(peer.state.inventory, before.inventory);
    assert.equal(peer.firstRechargeChanges, 0);
    assert.equal(peer.rewardNotices.filter(notice => notice.receiptId === receipt.receiptId).length, 0);
    console.log(JSON.stringify({ stage: "first-recharge-persisted-replay", receiptId: receipt.receiptId,
        assetRevision: receipt.assetRevision, reconnectRevision: before.revision, inventoryStable: true }));
}

/** 在隔离服走支付、双月卡进度和 Day 1 发奖，最后重新登录校验持久回执。 */
async function monthCard(peer: Peer, account: string, endpoint: string, server: string): Promise<void> {
    const status = () => peer.request<MonthCardStatus>(Protocol.COMMERCE_MONTH_CARD_STATUS);
    const claim = Protocol.COMMERCE_MONTH_CARD_CLAIM;
    const requestId = randomUUID();
    const intent = { cardType: 1, requestId };
    const { id: roleId, serverId, level } = peer.state.role;
    const initial = await status();
    assert.equal(level, 1);
    assert.equal(initial.open, true);
    assert.equal(initial.roleId, roleId);
    assert.equal(initial.serverId, serverId);
    assert.deepEqual(initial.cards.map(card => [card.cardType, card.active, card.cycleCredit]), [[1, false, 0], [2, false, 0]]);
    await peer.request(claim, { cardType: 4_294_967_297, requestId }, "MONTH_CARD_INVALID_REQUEST");
    await peer.request(claim, intent, "MONTH_CARD_NOT_ACTIVE");

    const catalog = await peer.request<Catalog>(Protocol.COMMERCE_CATALOG);
    const product = catalog.products.find(row => row.priceMinor === 3000);
    assert(catalog.sandboxEnabled && product?.firstBonusAvailable);
    const order = await peer.request<Created>(Protocol.COMMERCE_ORDER_CREATE, {
        productId: product.productId, catalogVersion: catalog.catalogVersion, requestId: randomUUID(),
    });
    const pay = { orderId: order.order.orderId, sandboxToken: order.sandboxToken, outcome: "SUCCESS" };
    const payment = await peer.request<Result>(Protocol.COMMERCE_SANDBOX_CONFIRM, pay);
    assert.equal(payment.order.status, "FULFILLED");
    assert(payment.receipt);
    await waitForCommit(() => peer.state.revision === payment.receipt!.assetRevision && peer.monthCardChanges === 1);
    assert.deepEqual(await peer.request<Result>(Protocol.COMMERCE_SANDBOX_CONFIRM, pay), payment);
    const [glory, supreme] = (await status()).cards;
    assert.equal(glory.active, true);
    assert.match(glory.startsOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(Date.parse(glory.endsOnExclusive) - Date.parse(glory.startsOn), 30 * 86400000);
    assert.equal(glory.claimableDays, 1);
    assert.equal(supreme.active, false);
    assert.equal(supreme.cycleCredit, 3000);

    const before = peer.state;
    const receipt = await peer.request<MonthCardReceipt>(claim, intent);
    assert.equal(receipt.roleId, roleId);
    assert.equal(receipt.serverId, serverId);
    assert.equal(receipt.cardType, 1);
    assert.equal(receipt.requestId, requestId);
    assert.equal(receipt.claimedDaysDelta, 1);
    assert.equal(receipt.assetVersion, before.revision + 1);
    assert.equal(receipt.rewards.roleId, roleId);
    assert.equal(receipt.rewards.requestId, requestId);
    assert.equal(receipt.rewards.receiptId, receipt.receiptId);
    assert.equal(receipt.rewards.assetRevision, receipt.assetVersion);
    assert.deepEqual(receipt.rewards.items, [{ itemId: 900002, credited: 120 }]);
    await waitForCommit(() => peer.state.revision === receipt.assetVersion && peer.monthCardChanges === 2);
    const diamonds = peer.state.role.diamonds;
    assert.equal(diamonds, before.role.diamonds + 120);
    assert.deepEqual(await peer.request<MonthCardReceipt>(claim, intent), receipt);
    await peer.request(claim, { cardType: 1, requestId: randomUUID() }, "MONTH_CARD_NOTHING_CLAIMABLE");
    await peer.request(claim, { cardType: 2, requestId }, "MONTH_CARD_REQUEST_CONFLICT");
    const claimed = (await status()).cards[0];
    assert.equal(claimed.claimedDays, 1);
    assert.equal(claimed.claimableDays, 0);
    assert.equal(claimed.todayClaimed, true);
    assert.equal(peer.state.revision, receipt.assetVersion);
    assert.equal(peer.monthCardChanges, 2);

    peer.close();
    const reconnect = new Peer(endpoint);
    try {
        await reconnect.login(account, server);
        assert.equal(reconnect.state.role.id, roleId);
        const revision = reconnect.state.revision;
        assert.deepEqual(await reconnect.request<MonthCardReceipt>(claim, intent), receipt);
        assert.equal(reconnect.state.role.diamonds, diamonds);
        assert.equal(reconnect.state.revision, revision);
        assert.equal(reconnect.monthCardChanges, 0);
        console.log("PASS month-card-persisted-replay: TS claim, payment and claim notifications, diamonds, asset version");
    } finally {
        reconnect.close();
    }
}

async function cashPrivilege(peer: Peer, giftId: number, diamonds: number, credit: number): Promise<Receipt> {
    const catalog = await peer.request<Catalog>(Protocol.COMMERCE_CATALOG);
    assert(catalog.sandboxEnabled);
    const productId = "privilege_gift_" + giftId;
    const offer = catalog.products.find(row => row.productId === productId);
    assert(offer);
    assert.equal(offer.category, "PRIVILEGE_GIFT");
    assert.equal(offer.priceMinor, credit);
    const intent = { productId, catalogVersion: catalog.catalogVersion, requestId: randomUUID() };
    const created = await peer.request<Created>(Protocol.COMMERCE_ORDER_CREATE, intent);
    assert.equal(created.order.status, "PENDING");
    assert.deepEqual(await peer.request(Protocol.COMMERCE_ORDER_CREATE, intent), created);
    const before = peer.state;
    const changes = peer.privilegeChanges;
    const result = await peer.request<Result>(Protocol.COMMERCE_SANDBOX_CONFIRM, {
        orderId: created.order.orderId, sandboxToken: created.sandboxToken, outcome: "SUCCESS",
    });
    const receipt = result.receipt;
    assert(receipt);
    assert.equal(receipt.productId, productId);
    assert.equal(receipt.category, "PRIVILEGE_GIFT");
    assert.equal(receipt.actualBaseDiamonds, diamonds);
    assert.equal(receipt.actualBonusDiamonds, 0);
    assert.equal(receipt.totalRecharge, catalog.totalRecharge + credit);
    assert.equal(receipt.assetRevision, before.revision + 1);
    await waitForCommit(() => peer.state.revision === receipt.assetRevision && peer.privilegeChanges > changes);
    assert.equal(peer.state.role.diamonds, before.role.diamonds + diamonds);
    assert.deepEqual(peer.state.vip, before.vip);
    return receipt;
}

async function privilegePurchases(peer: Peer, quoteOnly: boolean): Promise<void> {
    const status = () => peer.request<PrivilegeStatus>(Protocol.COMMERCE_PRIVILEGE_STATUS);
    const quick = () => peer.request<QuickBattle>(Protocol.CHAPTER_QUICK_BATTLE_INFO);
    const claimQuick = (quote: QuickBattle) => peer.request<{ state: QuickBattle; notice: RewardNotice }>(
        Protocol.CHAPTER_QUICK_BATTLE_CLAIM, {
            requestId: randomUUID(), resetAt: quote.resetAt, usedCount: quote.usedCount, maxDiamondCost: quote.costDiamonds,
        });
    const first = await status();
    assert(first.open);
    assert.equal(first.roleId, peer.state.role.id);
    assert.equal(first.serverId, peer.state.role.serverId);
    assert.deepEqual(first.items.map(item => item.giftId), [100200, 100900, 100210, 100610, 100700, 100800]);
    assert(first.items.every(item => !item.active));
    await peer.request(Protocol.COMMERCE_PRIVILEGE_BUY, { giftId: 100620, requestId: randomUUID(),
        catalogVersion: first.catalogVersion }, "PRIVILEGE_UNAVAILABLE");
    const ordinary = await quick();
    assert.equal(ordinary.maxCount, 4);
    assert.equal(ordinary.usedCount, 0);
    assert.equal(ordinary.costDiamonds, 0);
    let baselineXp = 0;
    let baselineRoleXp = 0;
    if (quoteOnly) {
        await peer.request(Protocol.CHAPTER_QUICK_BATTLE_CLAIM, {
            requestId: randomUUID(), resetAt: ordinary.resetAt, usedCount: ordinary.usedCount,
            maxDiamondCost: ordinary.costDiamonds,
        }, "QUICK_BATTLE_INPUT_UNAVAILABLE");
    } else {
        const original = await claimQuick(ordinary);
        baselineXp = original.notice.items.find(row => row.itemId === 900101)?.credited ?? 0;
        baselineRoleXp = original.notice.items.find(row => row.itemId === 900003)?.credited ?? 0;
        assert(baselineXp > 0);
        await waitForCommit(() => peer.state.revision === original.notice.assetRevision);
    }
    const experience = await cashPrivilege(peer, 100610, 300, 3000);
    const firstRecharge = await peer.request<FirstRechargeStatus>(Protocol.COMMERCE_FIRST_RECHARGE_STATUS);
    assert.equal(firstRecharge.totalRecharge, experience.totalRecharge);
    assert(firstRecharge.tiers[0].qualifiedOn);
    const cards = await peer.request<MonthCardStatus>(Protocol.COMMERCE_MONTH_CARD_STATUS);
    assert(cards.cards[0].active);
    assert.equal(cards.cards[1].cycleCredit, 3000);
    const speed = await cashPrivilege(peer, 100200, 680, 6800);
    let quote = await quick();
    assert.equal(quote.maxCount, 11);
    let boostedXp = 0;
    let boostedRoleXp = 0;
    for (const usedCount of quoteOnly ? [] : [1, 2]) {
        assert.equal(quote.usedCount, usedCount);
        assert.equal(quote.costDiamonds, 0);
        const wallet = peer.state.role.diamonds;
        const claim = await claimQuick(quote);
        assert.equal(claim.state.usedCount, usedCount + 1);
        boostedXp = claim.notice.items.find(row => row.itemId === 900101)?.credited ?? 0;
        boostedRoleXp = claim.notice.items.find(row => row.itemId === 900003)?.credited ?? 0;
        // 掉落也可能含经验。线验检查实发明显增长，精确 5000bp 由隔离 Java 规则取证。
        assert(boostedXp > baselineXp * 1.3 && boostedXp < baselineXp * 1.7);
        if (baselineRoleXp > 0) {
            assert(boostedRoleXp > baselineRoleXp * 1.3 && boostedRoleXp < baselineRoleXp * 1.7);
        }
        await waitForCommit(() => peer.state.revision === claim.notice.assetRevision);
        const droppedDiamonds = claim.notice.items.find(row => row.itemId === 900002)?.credited ?? 0;
        assert.equal(peer.state.role.diamonds, wallet + droppedDiamonds);
        quote = claim.state;
    }
    assert.equal(quote.costDiamonds, quoteOnly ? 0 : 50);
    for (const [giftId, cost] of [[100700, 980], [100800, 1980]]) {
        const intent = { giftId, requestId: randomUUID(), catalogVersion: first.catalogVersion };
        const diamonds = peer.state.role.diamonds;
        const result = await peer.request<PrivilegeReceipt>(Protocol.COMMERCE_PRIVILEGE_BUY, intent);
        assert.equal(result.giftId, giftId);
        assert.equal(result.diamondCost, cost);
        await waitForCommit(() => peer.state.revision === result.assetRevision);
        assert.equal(peer.state.role.diamonds, diamonds - cost);
        assert.deepEqual(await peer.request(Protocol.COMMERCE_PRIVILEGE_BUY, intent), result);
    }
    assert.equal((await peer.request<Catalog>(Protocol.COMMERCE_CATALOG)).totalRecharge, speed.totalRecharge);
    let tavern = await peer.request<Tavern>(Protocol.TAVERN_DISPATCH_LIST);
    for (let refresh = 1; refresh <= 3; refresh++) {
        tavern = (await peer.request<{ state: Tavern }>(Protocol.TAVERN_DISPATCH_REFRESH, {
            requestId: randomUUID(), expectedRevision: tavern.assetRevision,
        })).state;
        if (refresh === 1 || refresh === 3) assert(tavern.tasks.some(task => task.stars === 4));
        if (refresh === 3) assert(tavern.tasks.some(task => task.stars === 5));
    }
    const owned = await status();
    assert.equal(owned.hasClaimableReward, false);
    assert.equal(owned.items.find(row => row.giftId === 100610)?.endsAtSeconds, 0);
    assert.equal(owned.items.filter(row => row.active).length, 4);
    console.log(JSON.stringify({ stage: "privilege-purchases", server: peer.state.role.serverId, controlledQuickSlots: 11,
        ordinaryQuickSlots: 4, ...(quoteOnly ? { quickRewardBlocked: "QUICK_BATTLE_INPUT_UNAVAILABLE" }
            : { freeQuickClaims: 3, fourthPrice: quote.costDiamonds, baselineXp, boostedXp, baselineRoleXp, boostedRoleXp }),
        tavernFirst: 4, tavernThird: 5, totalRecharge: speed.totalRecharge }));
}

async function godEquipmentPrivilege(peer: Peer, endpoint: string, account: string, server: string): Promise<void> {
    await peer.request<PrivilegeStatus>(Protocol.COMMERCE_PRIVILEGE_STATUS);
    const before = peer.state.godEquipment?.items.length ?? 0;
    await cashPrivilege(peer, 100210, 0, 3000);
    assert.equal(peer.state.godEquipment?.items.length ?? 0, before);
    const unread = await peer.request<PrivilegeStatus>(Protocol.COMMERCE_PRIVILEGE_STATUS);
    assert(unread.hasClaimableReward);
    assert(unread.items.find(item => item.giftId === 100210)?.claimable);
    const intent = { giftId: 100210, requestId: randomUUID() };
    const receipt = await peer.request<PrivilegeReceipt>(Protocol.COMMERCE_PRIVILEGE_CLAIM, intent);
    assert(receipt.rewards.items.some(row => row.itemId === 901815 && row.credited === 3));
    assert(receipt.rewards.items.some(row => row.itemId === 901814 && row.credited === 1));
    await waitForCommit(() => peer.state.revision === receipt.assetRevision);
    const equipment = peer.state.godEquipment?.items;
    assert.equal(equipment?.length, before + 1);
    assert(equipment?.some(item => item.templateId > 0 && item.instanceId));
    assert.deepEqual(await peer.request(Protocol.COMMERCE_PRIVILEGE_CLAIM, intent), receipt);
    const done = await peer.request<PrivilegeStatus>(Protocol.COMMERCE_PRIVILEGE_STATUS);
    assert.equal(done.hasClaimableReward, false);
    assert.equal(done.items.find(item => item.giftId === 100210)?.claimedDays, 1);
    peer.close();
    const reconnect = new Peer(endpoint);
    try {
        await reconnect.login(account, server);
        assert.deepEqual(await reconnect.request(Protocol.COMMERCE_PRIVILEGE_CLAIM, intent), receipt);
        assert.deepEqual(reconnect.state.godEquipment?.items, equipment);
    } finally {
        reconnect.close();
    }
    console.log("PASS privilege-persisted-replay: entitled god equipment instance, same receipt after fresh login");
}

/** 确认专用账号的等级与零充值状态，保留日首充、免费礼和所有礼包的验收额度。 */
async function cleanPackRole(peer: Peer, level: number): Promise<void> {
    const orders = await peer.request<Orders>(Protocol.COMMERCE_ORDER_SYNC);
    assert.equal(orders.totalRecharge, 0);
    assert.equal(orders.orders.length, 0);
    const daily = await peer.request<DailyPurchase>(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
    const packs = await peer.request<PacksStatus>(Protocol.COMMERCE_PACKS_STATUS);
    assert.equal(daily.accruedMinor, 0);
    assert(daily.tiers.every(row => !row.claimed));
    assert(packs.periods.find(row => row.periodType === "DAILY")?.freeGift?.available);
    if (peer.state.role.level !== level) {
        await peer.request(Protocol.GM_LEVEL_SET, { requestId: randomUUID(), level });
        await waitForCommit(() => peer.state.role.level === level);
    }
    assert.equal(peer.state.role.level, level);
}

/** 通过真实下单、开箱、两种领取与新连接复查持久结果。 */
async function limitedPacks(peer: Peer, account: string, endpoint: string, server: string): Promise<void> {
    await cleanPackRole(peer, 10);
    const roleId = peer.state.role.id;
    const catalog = await peer.request<Catalog>(Protocol.COMMERCE_CATALOG);
    assert(catalog.sandboxEnabled);
    const dailyBefore = await peer.request<DailyPurchase>(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
    const packsBefore = await peer.request<PacksStatus>(Protocol.COMMERCE_PACKS_STATUS);
    await peer.request<FirstRechargeStatus>(Protocol.COMMERCE_FIRST_RECHARGE_STATUS);
    const monthBefore = await peer.request<MonthCardStatus>(Protocol.COMMERCE_MONTH_CARD_STATUS);
    assert.equal(dailyBefore.unlocked, true);
    assert.deepEqual(dailyBefore.tiers.map(row => row.requiredMinor), [600, 3000, 6800]);
    assert.deepEqual(packsBefore.periods.map(row => row.periodType), ["DAILY", "WEEKLY", "MONTHLY"]);
    const shelf = packsBefore.periods.find(row => row.periodType === "DAILY");
    const offer = shelf?.offers.find(row => row.skuId === 33);
    assert(shelf && offer);
    assert.equal(offer.priceMinor, 1200);
    assert.equal(offer.remaining, 1);
    assert.deepEqual(offer.rewards.find(row => row.itemId === 905211), { itemId: 905211, quantity: 1 });

    const intent = { productId: offer.productId, catalogVersion: catalog.catalogVersion, requestId: randomUUID() };
    const order = await peer.request<Created>(Protocol.COMMERCE_ORDER_CREATE, intent);
    assert.equal(order.order.status, "PENDING");
    assert.deepEqual(await peer.request<Created>(Protocol.COMMERCE_ORDER_CREATE, intent), order);
    const proof = { orderId: order.order.orderId, sandboxToken: order.sandboxToken, outcome: "SUCCESS" };
    const purchaseBefore = peer.state;
    const paid = await peer.request<Result>(Protocol.COMMERCE_SANDBOX_CONFIRM, proof);
    const receipt = paid.receipt;
    assert(receipt);
    assert.equal(paid.order.status, "FULFILLED");
    assert.equal(receipt.roleId, roleId);
    assert.equal(receipt.category, "LIMITED_PACK");
    assert.equal(receipt.rechargeCredit, 1200);
    assert.equal(receipt.totalRecharge, 1200);
    assert.equal(receipt.actualBaseDiamonds, 0);
    assert.equal(receipt.actualBonusDiamonds, 0);
    assert.equal(receipt.assetRevision, purchaseBefore.revision + 1);
    assert(receipt.notice?.items.some(row => row.itemId === 905211 && row.credited === 1));
    assert.equal(receipt.notice.receiptId, receipt.receiptId);
    await waitForCommit(() => peer.state.revision === receipt.assetRevision
        && peer.receipts.some(row => row.receiptId === receipt.receiptId)
        && peer.rewardNotices.some(row => row.receiptId === receipt.receiptId)
        && peer.dailyPurchaseChanges > 0 && peer.packsChanges > 0);
    assert.equal(peer.state.role.diamonds, purchaseBefore.role.diamonds + 240);
    assert.equal(inventoryQuantity(peer.state, 905211), inventoryQuantity(purchaseBefore, 905211) + 1);
    assert.deepEqual(await peer.request<Result>(Protocol.COMMERCE_SANDBOX_CONFIRM, proof), paid);

    const openedFrom = peer.state;
    const use = { itemId: 905211, count: 1, requestId: randomUUID() };
    const opened = await peer.request<RandomBoxReceipt>(Protocol.BAG_RANDOM_BOX_USE, use);
    assert.equal(opened.roleId, roleId);
    assert.equal(opened.notice.receiptId, opened.receiptId);
    assert.deepEqual(opened.rewards, opened.notice.items);
    assert.equal(opened.rewards.length, 1);
    const won = opened.rewards[0];
    assert((won.itemId === 901802 && [1, 2, 3].includes(won.credited))
        || (won.itemId === 20005000 && won.credited === 5));
    await waitForCommit(() => peer.state.revision === openedFrom.revision + 1
        && peer.rewardNotices.some(row => row.receiptId === opened.receiptId));
    assert.equal(inventoryQuantity(peer.state, 905211), inventoryQuantity(openedFrom, 905211) - 1);
    assert.equal(inventoryQuantity(peer.state, won.itemId), inventoryQuantity(openedFrom, won.itemId) + won.credited);
    assert.deepEqual(await peer.request<RandomBoxReceipt>(Protocol.BAG_RANDOM_BOX_USE, use), opened);

    const status = await peer.request<DailyPurchase>(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
    assert.equal(status.accruedMinor, 1200);
    assert.equal(status.hasClaimable, true);
    assert.deepEqual(status.tiers.map(row => row.claimable), [true, false, false]);
    const claim = { periodKey: status.periodKey, tierId: status.tiers[0].tierId, requestId: randomUUID() };
    const dailyReceipt = await peer.request<PackClaim>(Protocol.COMMERCE_DAILY_PURCHASE_CLAIM, claim);
    assert.equal(dailyReceipt.roleId, roleId);
    assert(dailyReceipt.notice.items.some(row => row.itemId === 900002 && row.credited === 60));
    assert.deepEqual(await peer.request<PackClaim>(Protocol.COMMERCE_DAILY_PURCHASE_CLAIM, claim), dailyReceipt);
    const freeRequest = { periodKey: shelf.periodKey, requestId: randomUUID() };
    const free = await peer.request<PackClaim>(Protocol.COMMERCE_PACKS_CLAIM_FREE, freeRequest);
    assert.equal(free.roleId, roleId);
    assert.deepEqual(free.notice.items, [{ itemId: 900701, credited: 1 }]);
    assert.deepEqual(await peer.request<PackClaim>(Protocol.COMMERCE_PACKS_CLAIM_FREE, freeRequest), free);
    await waitForCommit(() => peer.state.revision === free.notice.assetRevision
        && peer.rewardNotices.some(row => row.receiptId === free.receiptId));
    const finalSnapshot = peer.state;
    peer.close();

    const reconnect = new Peer(endpoint);
    try {
        await reconnect.login(account, server);
        assert.equal(reconnect.state.role.id, roleId);
        assert(reconnect.state.revision >= finalSnapshot.revision);
        const reconnectRevision = reconnect.state.revision;
        assert.equal(reconnect.state.role.diamonds, finalSnapshot.role.diamonds);
        for (const itemId of [905211, won.itemId, 900701]) {
            assert.equal(inventoryQuantity(reconnect.state, itemId), inventoryQuantity(finalSnapshot, itemId));
        }
        const synced = await reconnect.request<Orders>(Protocol.COMMERCE_ORDER_SYNC, { orderId: receipt.orderId });
        assert.equal(synced.totalRecharge, 1200);
        assert.deepEqual(synced.receipts, [receipt]);
        assert.deepEqual(await reconnect.request<PackClaim>(Protocol.COMMERCE_DAILY_PURCHASE_CLAIM, claim), dailyReceipt);
        assert.deepEqual(await reconnect.request<PackClaim>(Protocol.COMMERCE_PACKS_CLAIM_FREE, freeRequest), free);
        assert.deepEqual(await reconnect.request<RandomBoxReceipt>(Protocol.BAG_RANDOM_BOX_USE, use), opened);
        const first = await reconnect.request<FirstRechargeStatus>(Protocol.COMMERCE_FIRST_RECHARGE_STATUS);
        assert.equal(first.totalRecharge, 1200);
        assert(first.tiers.some(row => Boolean(row.qualifiedOn)));
        const month = await reconnect.request<MonthCardStatus>(Protocol.COMMERCE_MONTH_CARD_STATUS);
        assert.deepEqual(month.cards.map(row => row.cycleCredit),
            monthBefore.cards.map(row => row.cycleCredit + 1200));
        const newShelf = await reconnect.request<PacksStatus>(Protocol.COMMERCE_PACKS_STATUS, { periodType: "DAILY" });
        assert.equal(newShelf.periods.length, 1);
        assert.equal(newShelf.periods[0].offers.find(row => row.skuId === 33)?.remaining, 0);
        assert.equal(newShelf.periods[0].freeGift?.claimed, true);
        assert.equal(reconnect.state.revision, reconnectRevision);
        console.log(JSON.stringify({ run: "packs-persisted-replay", account, server, roleId, period: shelf.periodKey,
            payment: { orderId: receipt.orderId, totalRecharge: 1200, rewardDiamonds: 240 }, opened: won,
            dailyReceipt: dailyReceipt.receiptId, freeReceipt: free.receiptId, assetRevision: finalSnapshot.revision }));
    } finally {
        reconnect.close();
    }
}

async function run(): Promise<void> {
    const [mode, arg, runId] = process.argv.slice(2);
    let endpoint = "wss://192.168.0.33:18083/api/v1/game/socket";
    let account = "commerce_verify_01";
    let server = "dev-hao";
    const first = mode === "first-recharge-isolated" || mode === "first-recharge-dev";
    const month = mode === "month-card-isolated";
    const packs = mode === "packs-isolated" || mode === "packs-dev";
    const preparePacks = mode === "packs-dev-fixtures";
    const quoteOnly = mode === "privilege-dev-quote";
    const privilegeDev = mode === "privilege-dev" || quoteOnly;
    const privilege = mode === "privilege-isolated" || privilegeDev;
    if (mode === "isolated" || mode === "first-recharge-isolated" || month
        || mode === "privilege-isolated" || mode === "packs-isolated") {
        assert(/^[1-9][0-9]{3,4}$/.test(arg) && Number(arg) > 20000 && Number(arg) < 65536);
        assert(runId && /^[a-f0-9-]{36}$/.test(runId));
        const host = "http://127.0.0.1:" + arg;
        const response = await fetch(host + "/api/v1/socket-test-identity", { signal: AbortSignal.timeout(5000) });
        assert(response.ok);
        assert.deepEqual(await response.json(), { kind: "mxzg-owned-socket-it", run: runId });
        endpoint = host.replace("http:", "ws:") + "/api/v1/game/socket";
        const accountPrefix = month ? "month_card_it_" : first ? "first_recharge_it_" : "commerce_it_";
        account = accountPrefix + randomUUID().slice(0, 8);
        if (privilege) account = "privilege_it_" + runId.slice(0, 8);
        if (packs) account = "packs_it_" + runId.slice(0, 8);
        server = "local-1";
    } else if (mode === "packs-dev" || preparePacks) {
        assert(arg === undefined || (!preparePacks && /^packs_smoke_\d{2}$/.test(arg)));
        account = arg ?? "packs_smoke_01";
    } else if (mode === "first-recharge-dev") {
        assert.equal(arg, undefined);
        account = "first_recharge_verify_01";
    } else if (privilegeDev) {
        assert.equal(arg, undefined);
        account = "privilege_verify_01";
    } else {
        assert(mode === "dev-write" || mode === "dev-replay",
            "Use isolated, dev-write, dev-replay, first-recharge-isolated, first-recharge-dev or month-card-isolated");
    }
    if (preparePacks) {
        for (const level of [10, 100]) {
            const fixture = new Peer(endpoint);
            const fixtureAccount = "packs_ui_lv" + level;
            try {
                await fixture.login(fixtureAccount, server);
                await cleanPackRole(fixture, level);
                const daily = await fixture.request<DailyPurchase>(Protocol.COMMERCE_DAILY_PURCHASE_STATUS);
                const packs = await fixture.request<PacksStatus>(Protocol.COMMERCE_PACKS_STATUS);
                const offers = packs.periods.flatMap(period => period.offers);
                assert(daily.unlocked);
                assert(offers.length > 0 && offers.every(offer => offer.unlocked === (offer.appearLevel <= level)));
                console.log(JSON.stringify({ account: fixtureAccount, roleId: fixture.state.role.id, level,
                    totalRecharge: 0, dailyClaimed: 0, freeClaimed: false, availableOffers: offers.length,
                    unlockedOffers: offers.filter(offer => offer.unlocked).length }));
            } finally {
                fixture.close();
            }
        }
        return;
    }
    const checkpointPath = "client/temp/commerce-live/checkpoint.json";
    const peer = new Peer(endpoint);
    try {
        await peer.login(account, server);
        if (packs) {
            await limitedPacks(peer, account, endpoint, server);
            return;
        }
        if (privilege) {
            if (privilegeDev) {
                await peer.request("gm.level.set", { requestId: randomUUID(), level: 20 });
                await peer.request(Protocol.GM_GRANT, { requestId: randomUUID(), kind: "item", configId: 900002, quantity: 5000 });
                await waitForCommit(() => peer.state.role.level === 20 && peer.state.role.diamonds >= 5000);
            }
            await privilegePurchases(peer, quoteOnly);
            // 神装阶段独立建连，避免把两个连续场景挤进同一秒的帧限额。
            peer.close();
            const god = new Peer(endpoint);
            const godAccount = privilegeDev ? "privilege_lv70_01" : account;
            try {
                await god.login(godAccount, server);
                if (privilegeDev) {
                    await god.request("gm.level.set", { requestId: randomUUID(), level: 70 });
                    await waitForCommit(() => god.state.role.level === 70);
                }
                await godEquipmentPrivilege(god, endpoint, godAccount, server);
            } finally {
                god.close();
            }
            return;
        }
        if (month) {
            await monthCard(peer, account, endpoint, server);
            return;
        }
        if (first) {
            const receipt = await firstRecharge(peer);
            const committed = peer.state;
            peer.close();
            const reconnect = new Peer(endpoint);
            try {
                await reconnect.login(account, server);
                await replayFirstRecharge(reconnect, receipt, committed);
            } finally {
                reconnect.close();
            }
            return;
        }
        if (mode === "dev-replay") {
            await replay(peer, JSON.parse(readFileSync(checkpointPath, "utf8")) as Checkpoint);
            return;
        }
        const checkpoint = await newOrders(peer);
        peer.close();
        const reconnect = new Peer(endpoint);
        try {
            await reconnect.login(account, server);
            await replay(reconnect, checkpoint);
        } finally {
            reconnect.close();
        }
        if (mode === "dev-write") {
            writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2) + "\n");
        }
    } finally {
        peer.close();
    }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
