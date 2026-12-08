/** 验证基金使用服务端状态、同一幂等请求重放及换号清理。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { FundController } from "../assets/scripts/features/commerce/FundController";
import { FundModel } from "../assets/scripts/features/commerce/FundModel";
import type { FundClaimReceipt, FundState, MonthFundProductId } from "../assets/scripts/features/commerce/data/FundData";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { SocketFailure, type GameFrame } from "../assets/scripts/kernel/network/GlobalSocket";

function state(now: number, transition = 0): FundState {
    return {
        roleId: "fund-client-check", serverId: "test", serverTimeMs: now, nextTransitionAtMs: transition,
        growth: {
            open: true, productId: "growth_fund", priceMinor: 6800, purchased: true, purchasePending: false, redDot: true,
            tiers: Array.from({ length: 18 }, (_, index) => ({
                tierId: index + 1, level: (index + 1) * 10, rewards: [{ itemId: 900002, quantity: 736 }],
                claimed: false, claimable: index === 0,
            })),
        },
        month: {
            open: true, cycleId: 2, windowStartsAtMs: now, windowEndsAtMs: now + 345_600_000,
            settlesAtMs: 0, cooldownEndsAtMs: 0, purchaseOpen: true, passActive: true, redDot: true,
            products: (["month_fund_21", "month_fund_22"] as const).map((productId: MonthFundProductId, index) => ({
                productId, priceMinor: index ? 32800 : 12800, purchased: true, purchasePending: false, expiresAtMs: 0,
                claimedDays: 0, claimableDays: 1, pendingSettlementDays: 0, redDot: true,
                days: Array.from({ length: 31 }, (_, day) => ({ day, rewards: [{ itemId: 900002, quantity: 400 }] })),
            })),
        },
    };
}

const { COMMERCE_FUND_STATUS: STATUS, COMMERCE_FUND_CLAIM: CLAIM, COMMERCE_FUND_CHANGED: CHANGED } = Protocol;
const controller = FundController.instance;
const notice = { roleId: "fund-client-check", receiptId: "original", assetRevision: 4 } as RewardNotice;
type Delivery = Parameters<AccountOperations["deliver"]>;
const requests: Delivery[] = [];
const rewards: RewardNotice[] = [];
const operations = {
    deliver(...request: Delivery) {
        requests.push(request);
        return Promise.resolve(true);
    },
} as Pick<AccountOperations, "deliver">;
const start = 1_792_000_000_000;
GlobalClock.instance.synchronize(start);
controller.configure(operations, { restore: received => { rewards.push(received); } });
controller.initialize();

function respond(request: Delivery, body: FundState | FundClaimReceipt): void {
    request[2]({ version: 1, kind: "response", name: request[0], ok: true, body } as GameFrame);
}

function next(name: string): Delivery {
    const request = requests.shift();
    assert(request);
    assert.equal(request[0], name);
    return request;
}

async function verify(): Promise<void> {
    controller.sync();
    respond(next(STATUS), state(start));
    assert.equal(controller.model.state?.growth.tiers.length, 18);
    assert.equal(controller.model.monthProduct("month_fund_22")?.days.length, 31);

    assert(controller.claimGrowth(1));
    const growth = next(CLAIM);
    const intent = growth[1] as { requestId: string };
    assert.equal(controller.claimGrowth(1), false);
    growth[3]?.(new SocketFailure("DISCONNECTED"));
    controller.sync();
    const replay = next(CLAIM);
    assert.equal(replay[1], growth[1]);
    respond(replay, { requestId: intent.requestId, rewards: notice, state: state(start) } as FundClaimReceipt);
    const statusAfterReplay = next(STATUS);
    const newer = state(start + 50);
    const firstTier = newer.growth.tiers[0];
    const updated = { ...newer, growth: { ...newer.growth, redDot: false,
        tiers: [{ ...firstTier, claimed: true, claimable: false }, ...newer.growth.tiers.slice(1)] } };
    respond(statusAfterReplay, updated);
    assert.deepEqual(rewards, [notice]);
    assert.equal(controller.model.state?.growth.redDot, false);
    assert.equal(controller.claimGrowth(1), false);
    FundModel.instance.replace(state(start));
    assert.equal(controller.model.state?.growth.redDot, false);

    assert(controller.claimMonth("month_fund_22"));
    const month = next(CLAIM);
    assert.deepEqual(month[1], { productId: "month_fund_22", cycleId: 2,
        requestId: (month[1] as { requestId: string }).requestId });
    const monthlyNotice = { ...notice, receiptId: "month" };
    const monthView = { ...updated, month: { ...updated.month,
        products: updated.month.products.map(product => product.productId === "month_fund_22"
            ? { ...product, claimableDays: 0, claimedDays: 1, redDot: false } : product) } };
    controller.onNotify(CHANGED, {});
    respond(month, { rewards: monthlyNotice, state: monthView } as FundClaimReceipt);
    respond(next(STATUS), monthView);
    assert.equal(controller.model.monthProduct("month_fund_22")?.claimableDays, 0);
    assert.deepEqual(rewards, [notice, monthlyNotice]);

    controller.refresh();
    const timed = next(STATUS);
    const timeSample = controller.serverTimeMs;
    respond(timed, state(timeSample, timeSample + 5));
    await new Promise(resolve => setTimeout(resolve, 30));
    const elapsed = next(STATUS);
    controller.resetSession();
    respond(elapsed, state(timeSample + 300));
    assert.equal(controller.model.state, undefined);
    assert.equal(controller.busy, false);
    assert.equal(controller.claimMonth("month_fund_21"), false);
    assert.equal(requests.length, 0);
    controller.dispose();

    const preview = readFileSync("client/assets/bundles/module/commerce/prefabs/MonthFundPreviewView.prefab", "utf8");
    assert.match(preview, /"columns":\s*4/);
    console.log("PASS: fund drafts and roles isolated; authoritative claim flags, replay, timetable, and reward receipts");
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
