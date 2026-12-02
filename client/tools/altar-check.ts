/** 祭坛离线回归，加载当前策划表并通过真实模块路由模拟库存、货架和断线回执。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { AltarController } from "../assets/scripts/features/altar/AltarController";
import { AltarModel } from "../assets/scripts/features/altar/AltarModel";
import { ALTAR_CURRENCY_ITEM_ID, ALTAR_REBORN_LEAF_ITEM_ID } from "../assets/scripts/features/altar/data/AltarData";
import type { AltarItemData, AltarShopState } from "../assets/scripts/features/altar/data/AltarData";
import { AltarEvent } from "../assets/scripts/features/altar/utils/AltarEvent";
import { AltarPreviewUtils } from "../assets/scripts/features/altar/utils/AltarPreviewUtils";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import type { OwnedHeroData } from "../assets/scripts/features/hero/data/HeroSnapshotData";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { VipModel } from "../assets/scripts/features/vip/VipModel";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const ROLE_ID = "role-altar";

interface Pending {
    readonly name: GameFrame["name"];
    readonly body: unknown;
    readonly reply: (data: unknown) => void;
    readonly reject: (error: Error) => void;
}

/** 认证连接替身，测试自行决定合法回包和失败的交付时刻。 */
class Fixture {
    public readonly controller = new AltarController();
    public readonly rewards: RewardNotice[] = [];
    public readonly account = new AccountModel();
    public snapshotRefreshes = 0;
    private revision = 0;
    private readonly requests: Pending[] = [];

    public constructor() {
        const operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> = {
            refreshSnapshot: async () => { this.snapshotRefreshes++; },
            deliver: (name, body, received, failed) => new Promise<void>(resolve => {
                this.requests.push({
                    name,
                    body,
                    reply: data => {
                        try {
                            received({ version: 1, kind: "response", name, body: data, ok: true });
                        } catch (error) {
                            failed(error);
                        }
                        resolve();
                    },
                    reject: error => {
                        failed(error);
                        resolve();
                    },
                });
            }),
        };
        this.setRole(30);
        this.controller.configure(operations, this.account, reward => this.rewards.push(reward), () => this.revision);
        this.controller.initialize();
    }

    public setRole(level: number, id = ROLE_ID): void {
        this.account.replace({ busy: false, error: "", role: { id, nickname: "祭坛验收", level, gold: 1, diamonds: 1 } });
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

    public checkEmpty(): void {
        assert.equal(this.requests.length, 0);
    }
}

function hero(id: string, star: number, overrides: Partial<OwnedHeroData> = {}): OwnedHeroData {
    return { id, star, templateId: 10105019, locked: false, deployed: false, level: 1, stage: 0, ...overrides };
}

function shelf(shelfVersion: number, bought = 0, blockedHeroIds: readonly string[] = [], roleId = ROLE_ID): AltarShopState {
    return { roleId, shelfVersion, currencyItemId: ALTAR_CURRENCY_ITEM_ID, refreshCost: 4500,
        products: [{ productId: 1, itemId: 20105019, quantity: 50, price: 9000, bought, limit: 1 }],
        blockedHeroIds };
}

function amount(rows: readonly AltarItemData[], itemId: number): number {
    return rows.find(row => row.itemId === itemId)?.quantity ?? 0;
}

function notice(requestId: string, assetRevision: number): RewardNotice {
    return { roleId: ROLE_ID, schemaVersion: 1, mode: "POPUP", requestId, receiptId: requestId,
        assetRevision, items: [{ itemId: ALTAR_CURRENCY_ITEM_ID, credited: 53 }] };
}

/** 以已知配置常量覆盖各养成区间、高星材料和整批 VIP 舍入。 */
function checkRules(): void {
    const low = [hero("left", 4), hero("right", 4)];
    const previews = [0, 12, 13].map(level => AltarPreviewUtils.sacrifice(low, level));
    assert.deepEqual(previews.map(rows => amount(rows, ALTAR_CURRENCY_ITEM_ID)), [50, 55, 60]);
    assert.deepEqual(previews.map(rows => amount(rows, 900102)), [60, 60, 60]);
    assert.deepEqual(previews.map(rows => amount(rows, 900101)), [3000, 3000, 3000]);

    const high = AltarPreviewUtils.sacrifice([hero("grown", 14, { level: 3, stage: 1 })], 12);
    assert.deepEqual(Object.fromEntries(high.map(row => [row.itemId, row.quantity])), {
        900001: 10113, 900101: 825027, 900102: 189550, 900801: 45650,
        901902: 20, 901903: 40, 902054: 10,
    });

    const seven = AltarPreviewUtils.reborn(hero("seven", 7, { templateId: 10205019 }));
    const eight = AltarPreviewUtils.reborn(hero("eight", 8, { templateId: 10505020, level: 2, stage: 1 }));
    assert.ok(seven && eight);
    assert.deepEqual(seven.cost, [{ itemId: ALTAR_REBORN_LEAF_ITEM_ID, quantity: 10 }]);
    assert.deepEqual(eight.cost, [{ itemId: ALTAR_REBORN_LEAF_ITEM_ID, quantity: 30 }]);
    assert.deepEqual(eight.shards, [{ itemId: 20505020, quantity: 100 }, { itemId: 20505000, quantity: 800 }]);
    assert.equal(amount(seven.rewards, 900102), 1000);
    assert.equal(amount(eight.rewards, 900102), 3050);
    assert.equal(amount(eight.rewards, 900001), 10053);
    assert.equal(amount(eight.rewards, 900101), 12);
    assert.equal(amount(eight.rewards, 20005000), 50);
    assert.equal(AltarPreviewUtils.reborn(hero("old", 6)), null);
    assert.equal(AltarPreviewUtils.reborn(hero("missing", 7, { templateId: 10405021 })), null);
}

/** 当前属性的稳定顺序、占用排除和最后一名英雄保留。 */
function checkSelection(): void {
    const heroes = [hero("later", 4, { level: 7 }), hero("manual", 2, { locked: true }),
        hero("occupied", 4), hero("earlier", 4, { level: 3 }), hero("main", 5, { deployed: true }),
        hero("water", 8, { templateId: 10205019 }), hero("fire", 7), hero("old", 6)];
    const fire = AltarPreviewUtils.candidates(heroes, ["occupied"], 1);
    assert.deepEqual(fire.map(row => row.hero.id), ["manual", "occupied", "earlier", "later", "main", "old", "fire"]);
    assert.deepEqual(AltarPreviewUtils.autoSelect(fire, heroes.length), ["earlier", "later", "old", "fire"]);
    const all = AltarPreviewUtils.candidates(heroes, [], 0);
    assert.deepEqual(AltarPreviewUtils.rebornCandidates(all).map(row => row.hero.id), ["fire", "water"]);
    const ids = AltarPreviewUtils.autoSelect(AltarPreviewUtils.candidates(
        Array.from({ length: 13 }, (_, index) => hero(String(index), 1)), [], 0), 13);
    assert.equal(ids.length, 10);
    assert.deepEqual(AltarPreviewUtils.autoSelect(fire, 1), []);
    assert.deepEqual(AltarPreviewUtils.toggleSelection(["earlier"], "later", 2), ["earlier"]);
    assert.deepEqual(AltarPreviewUtils.toggleSelection(["earlier"], "earlier", 2), []);
    assert.deepEqual(AltarPreviewUtils.selectElement(1, 1, ids), { element: 1, heroIds: ids });
    assert.deepEqual(AltarPreviewUtils.selectElement(1, 2, ids), { element: 2, heroIds: [] });
}

/** 真实商店操作只更新货架，购买与刷新沿用快照库存和报价版本。 */
function checkShop(fixture: Fixture, toasts: string[]): void {
    const controller = fixture.controller;
    fixture.setRole(19);
    controller.setVisible(true);
    fixture.checkEmpty();
    fixture.setRole(20);
    controller.reloadVisible();
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));

    BagModel.instance.replaceAll([{ itemId: ALTAR_CURRENCY_ITEM_ID, quantity: 14000 }]);
    assert.equal(controller.balance(ALTAR_CURRENCY_ITEM_ID), 14000);
    assert.equal(controller.buy(0, 1), false);
    assert.deepEqual(toasts.splice(0), ["祭坛货架已更新，请重新选择"]);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));
    assert.equal(controller.buy(1, 1), true);
    fixture.next(Protocol.ALTAR_SHOP_BUY).reject(new SocketFailure("ALTAR_STALE_SHELF", "祭坛货架已更新，请重新选择"));
    assert.deepEqual(toasts.splice(0), ["祭坛货架已更新，请重新选择"]);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));

    assert.equal(controller.buy(1, 1, 2), false);
    assert.equal(controller.buy(1, 1), true);
    assert.equal(controller.buy(1, 1), false);
    const buy = fixture.next(Protocol.ALTAR_SHOP_BUY);
    const buyBody = buy.body as { requestId: string };
    const reward = notice(buyBody.requestId, 2);
    assert.deepEqual(buy.body, { requestId: buyBody.requestId, shelfVersion: 1, productId: 1, count: 1 });
    buy.reply({ ...reward, state: shelf(1, 1), rewardNotice: reward });
    assert.equal(controller.busy, true);
    assert.equal(controller.refresh(1), false);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0);
    assert.deepEqual(fixture.rewards, []);
    fixture.assets(1);
    assert.equal(controller.busy, true);
    fixture.assets(2);
    assert.equal(controller.busy, false);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 1);
    assert.equal(controller.buy(1, 1), false);
    assert.equal(controller.balance(ALTAR_CURRENCY_ITEM_ID), 14000);
    assert.deepEqual(fixture.rewards, [reward]);

    assert.equal(controller.refresh(1), true);
    const refresh = fixture.next(Protocol.ALTAR_SHOP_REFRESH);
    const refreshBody = refresh.body as { requestId: string };
    assert.deepEqual(refresh.body, { requestId: refreshBody.requestId, shelfVersion: 1 });
    fixture.assets(3);
    refresh.reply({ roleId: ROLE_ID, requestId: refreshBody.requestId, receiptId: refreshBody.requestId,
        assetRevision: 3, state: shelf(2) });
    assert.equal(AltarModel.instance.snapshot?.shelfVersion, 2);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0);
    assert.equal(fixture.rewards.length, 1);

    controller.setVisible(false);
    controller.reloadVisible();
    fixture.checkEmpty();
    controller.setVisible(true);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(2));
    assert.equal(controller.buy(2, 1), true);
    const interruptedBuy = fixture.next(Protocol.ALTAR_SHOP_BUY);
    controller.setVisible(false);
    interruptedBuy.reject(new SocketFailure("TIMEOUT"));
    controller.setVisible(true);
    const retry = fixture.next(Protocol.ALTAR_SHOP_BUY);
    assert.deepEqual(retry.body, interruptedBuy.body);
    fixture.assets(4);
    retry.reply({ roleId: ROLE_ID, ...(retry.body as { requestId: string }), receiptId: "shop-replay",
        assetRevision: 4, state: shelf(2, 1) });
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0, "历史回执不可覆盖当前货架");
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(3));
    assert.equal(AltarModel.instance.snapshot?.shelfVersion, 3);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0);
    fixture.checkEmpty();
}

/** 遣散和重生禁止非法草稿；掉线后按原命令重传，关窗及换号各自清理应有状态。 */
function checkRecovery(fixture: Fixture, toasts: readonly string[]): void {
    const controller = fixture.controller;
    HeroRosterModel.instance.replace({ status: "ready", error: "",
        heroes: [hero("sacrifice", 4), hero("reborn", 7), hero("blocked", 8)] });
    VipModel.instance.update({ level: 12, tasks: [] });
    controller.reloadVisible();
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(3, 0, ["blocked"]));
    assert.equal(controller.rebornCandidates().find(row => row.hero.id === "blocked")?.blocked, true);
    assert.equal(controller.reborn("reborn"), false, "20 级只能遣散和打开商店");
    fixture.setRole(30);
    assert.equal(controller.sacrifice(["blocked"]), false);
    assert.equal(controller.sacrifice(["sacrifice", "sacrifice"]), false);
    assert.equal(controller.sacrifice(Array.from({ length: 11 }, () => "sacrifice")), false);
    assert.equal(amount(controller.previewSacrifice(["sacrifice"]), ALTAR_CURRENCY_ITEM_ID), 27);
    const results: string[] = [];
    const stopSacrifice = GlobalEvent.instance.on(AltarEvent.Sacrificed, fixture, result => results.push(result.receiptId));
    const stopReborn = GlobalEvent.instance.on(AltarEvent.Reborn, fixture, result => results.push(result.receiptId));
    try {
        assert.equal(controller.sacrifice(["sacrifice"]), true);
        const first = fixture.next(Protocol.ALTAR_SACRIFICE);
        const sacrificeBody = first.body as { requestId: string };
        assert.match(sacrificeBody.requestId, /^[a-f0-9-]{36}$/);
        assert.equal(controller.sacrificeRequestId, sacrificeBody.requestId);
        assert.deepEqual(first.body, { requestId: sacrificeBody.requestId, heroIds: ["sacrifice"] });
        first.reject(new SocketFailure("DISCONNECTED", "祭坛断线"));
        assert.equal(controller.busy, true);
        assert.equal(controller.reborn("reborn"), false);
        assert.deepEqual(toasts, ["祭坛断线"]);
        controller.setVisible(false);
        controller.reloadVisible();
        const retry = fixture.next(Protocol.ALTAR_SACRIFICE);
        assert.deepEqual(retry.body, first.body);
        const reward = notice(sacrificeBody.requestId, 5);
        retry.reply({ ...reward, sacrificedCount: 1, rewardNotice: reward });
        assert.equal(controller.busy, true);
        assert.deepEqual(results, []);
        fixture.assets(5);
        assert.deepEqual(results, [reward.receiptId]);
        assert.equal(controller.busy, false);
        assert.deepEqual(fixture.rewards.slice(1), [reward]);
        fixture.checkEmpty();

        controller.setVisible(true);
        fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(3));
        assert.equal(controller.reborn("reborn"), true);
        const reborn = fixture.next(Protocol.ALTAR_REBORN);
        const rebornBody = reborn.body as { requestId: string };
        const lateReward = notice(rebornBody.requestId, 5);
        controller.resetSession();
        fixture.setRole(30, "new-role");
        reborn.reply({ ...lateReward, rewardNotice: lateReward });
        assert.equal(controller.busy, false);
        assert.equal(controller.protectionReady, false);
        assert.equal(AltarModel.instance.snapshot, null);
        assert.deepEqual(results, [reward.receiptId]);
        assert.deepEqual(fixture.rewards.slice(1), [reward]);
        controller.reloadVisible();
        fixture.checkEmpty();

        controller.setVisible(true);
        fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1, 0, [], "new-role"));
        assert.equal(AltarModel.instance.snapshot?.roleId, "new-role");
        assert.equal(AltarModel.instance.snapshot?.shelfVersion, 1);
        assert.equal(controller.busy, false);
        fixture.checkEmpty();
    } finally {
        stopSacrifice();
        stopReborn();
    }
}

/** 已确认的回执只补查统一快照；换号时撤销准备中的旧身份补查。 */
async function checkMissingSnapshot(fixture: Fixture): Promise<void> {
    const controller = fixture.controller;
    controller.resetSession();
    fixture.setRole(30);
    fixture.assets(0);
    controller.setVisible(true);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));

    const refresh = (version: number, revision: number) => {
        assert.equal(controller.refresh(version), true);
        const pending = fixture.next(Protocol.ALTAR_SHOP_REFRESH);
        const { requestId } = pending.body as { requestId: string };
        pending.reply({ roleId: ROLE_ID, requestId, receiptId: requestId, assetRevision: revision,
            state: shelf(version + 1) });
    };
    refresh(1, 1);
    assert.equal(controller.busy, true);
    controller.resetSession();
    fixture.setRole(30, "different-role");
    fixture.assets(0);
    assert.equal(controller.busy, false);
    assert.equal(AltarModel.instance.snapshot, null);
    fixture.setRole(30);
    controller.setVisible(true);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));
    refresh(1, 2);
    await wait(1300);
    assert.equal(fixture.snapshotRefreshes, 1, "只补查本次交易的快照，不重放已经成功的命令");
    fixture.checkEmpty();
    fixture.assets(2);
    assert.equal(controller.busy, false);
    assert.equal(AltarModel.instance.snapshot?.shelfVersion, 2);
}

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    checkRules();
    checkSelection();
    const toasts: string[] = [];
    const toast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = message => { toasts.push(message); };
    const fixture = new Fixture();
    try {
        checkShop(fixture, toasts);
        checkRecovery(fixture, toasts);
        await checkMissingSnapshot(fixture);
    } finally {
        fixture.controller.dispose();
        GlobalUI.instance.toast = toast;
        BagModel.instance.reset();
        HeroRosterModel.instance.reset();
        VipModel.instance.reset();
    }
    console.log("祭坛 5 组离线检查通过：返还、选人、商店、连接恢复、已提交资产补查。");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
