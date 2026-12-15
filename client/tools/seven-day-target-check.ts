/** 用业务交付入口交错回包和推送，核对七日目标的资格、计时、重放、价格和奖励去重。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { SevenDayTargetController } from "../assets/scripts/features/commerce/SevenDayTargetController";
import type { SevenDayTargetState, SevenDayTargetTaskData } from "../assets/scripts/features/commerce/data/SevenDayTargetData";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { RewardBinding } from "../assets/scripts/features/reward/RewardBinding";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { checkSevenDayTargetView } from "./seven-day-target-view-check";

interface Delivery {
    name: string;
    body: { requestId: string; roundId: number; targetKind: number; targetId: number;
        expectedDiamondCost: number; rulesVersion: string };
    reply(body: unknown): void;
    fail(error: Error): void;
}

class Rewards extends RewardBinding {
    public get progress() {
        return this.model.snapshot;
    }
}

const roleId = "seven-target";
const day = 86_400;
const start = Date.parse("2026-12-08T00:00:00+08:00") / 1000;
const rewards = [{ itemId: 900001, quantity: 100 }];
const login: SevenDayTargetTaskData = {
    taskId: 1, day: 1, tab: 1, tabTitleKey: 1, kind: 1, descKey: 2, progress: 1, target: 1,
    diamondCost: 0, state: "CLAIMABLE", rewards, jumpType: 0, jumpArg: "", metric: "LOGIN", condition: 0,
};
const paid = { ...login, taskId: 16, kind: 2, tab: 4, diamondCost: 150 };
const locked = { ...paid, taskId: 17, state: "LOCKED" as const };
const box = { boxId: 1, requiredScore: 20, rewards, state: "LOCKED" as const };
const initial: SevenDayTargetState = {
    roleId, active: true, visible: true, requiredLevel: 13, rulesVersion: "v1", roundId: 1,
    currentDay: 1, startsAtSeconds: start, endsAtSeconds: start + 7 * day, nextStartsAtSeconds: start + 21 * day,
    revision: 4_294_967_297, score: 19, maxScore: 100, redDot: true, tasks: [login, paid, locked], boxes: [box],
    dayRedDots: [true, false, false, false, false, false, false], icons: Array(7).fill(900001),
};

function verifySession(): void {
    const { TargetKind } = mxzg.game.SevenDayTargetClaimRequest;
    const status = Protocol.SEVEN_DAY_TARGET_STATUS;
    const claim = Protocol.SEVEN_DAY_TARGET_CLAIM;
    const controller = SevenDayTargetController.instance;
    const model = controller.model;
    const dots = new ApplicationRedDots(new AccountModel());
    const lit = () => GlobalRedDot.instance.isVisible(GameRedDotKey.SEVEN_DAY_TARGET);
    const binding = new Rewards({ currentRole: null, requireRoleOwner: id => assert.equal(id, roleId) });
    const pending: Delivery[] = [];
    const take = (expected: string) => {
        const request = pending.shift();
        assert(request && request.name === expected, expected);
        return request;
    };
    const push = (state: SevenDayTargetState) => ProtocolRouter.instance.dispatch(controller, {
        version: 1, kind: "event", name: Protocol.SEVEN_DAY_TARGET_CHANGED, body: state,
    });
    const receipt = (request: Delivery, state: SevenDayTargetState, receiptId: string) => ({
        roleId, status: state, requestId: request.body.requestId, receiptId, assetRevision: 100,
        actual: { roleId, items: [{ itemId: 900001, credited: 100 }], bonuses: [] },
    });

    const clock = GlobalClock.instance;
    const realClock = clock.nowSeconds;
    const realSet = globalThis.setTimeout;
    const realClear = globalThis.clearTimeout;
    const realToast = GlobalUI.instance.toast;
    const tips: string[] = [];
    GlobalUI.instance.toast = message => { tips.push(message); };
    let now = start + day - 30;
    clock.nowSeconds = () => now;
    let id = 0;
    const timers = new Map<number, { run: () => void; delay: number }>();
    globalThis.setTimeout = ((run: () => void, delay: number) => {
        timers.set(++id, { run, delay });
        return id;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((timer: number) => timers.delete(timer)) as typeof clearTimeout;
    const fire = (delay: number) => {
        assert.equal(timers.size, 1);
        const [timer, callback] = Array.from(timers.entries())[0];
        assert.equal(callback.delay, delay);
        timers.delete(timer);
        callback.run();
    };
    controller.configure({
        async deliver(name, body, receive, fail) {
            pending.push({ name, body: body as Delivery["body"], fail,
                reply: value => receive({ version: 1, kind: "response", name, body: value, ok: true }) });
        },
    }, binding);
    controller.initialize();
    try {
        dots.setReady(true);
        controller.sync();
        take(status).fail(new SocketFailure("BUSY"));
        fire(500);
        take(status).reply({ ...initial, revision: 1, visible: false, redDot: false });
        assert(!model.availableAt(now) && !lit() && !controller.claimTask(login), "未解锁不展示、不领取");
        controller.refresh();
        const older = take(status);
        push(initial);
        assert(controller.busy && lit(), "升级推送点亮红点，不得抢占在途查询");
        older.reply({ ...initial, revision: 2, visible: false });
        push({ ...initial, roleId: "other", revision: initial.revision + 1 });
        push({ ...initial, redDot: false });
        assert.equal(model.snapshot, initial, "异角色、低版本及相同版本不能覆盖");
        assert(!controller.claimTask(locked) && !controller.claimBox(box));
        assert(controller.claimTask(login));
        assert(!controller.claimTask(login) && !controller.claimTask(paid), "单通道防连点");
        const first = take(claim);
        assert(first.body.requestId);
        assert.deepEqual(first.body, { requestId: first.body.requestId, roundId: 1, targetKind: TargetKind.TASK,
            targetId: 1, expectedDiamondCost: 0, rulesVersion: "v1" });
        const chest = { ...box, state: "CLAIMABLE" as const };
        const scored = { ...initial, score: 20, revision: initial.revision + 1, boxes: [chest],
            tasks: [{ ...login, state: "CLAIMED" as const }, paid, locked], dayRedDots: Array(7).fill(false) };
        push(scored);
        binding.controller.receive({ version: 1, kind: "event", name: Protocol.REWARD_GRANTED,
            body: { schemaVersion: 1, roleId, mode: "POPUP", receiptId: "login", assetRevision: 100,
                items: [{ itemId: 900001, credited: 100 }] } });
        first.reply(receipt(first, initial, "login"));
        assert.equal(model.snapshot, scored, "较旧的领奖回执不回退积分");
        assert.equal(binding.progress.pending.length, 1, "奖励推送与回执去重");
        assert(lit() && !controller.claimTask(login) && !controller.claimTask(scored.tasks[0]));
        assert(controller.claimTask(paid));
        const offer = take(claim);
        assert.notEqual(offer.body.requestId, first.body.requestId);
        assert.equal(offer.body.expectedDiamondCost, 150);
        assert.equal(offer.body.targetId, paid.taskId);
        offer.fail(new SocketFailure("SEVEN_DAY_TARGET_PRICE_CHANGED", "价格变动"));
        assert.deepEqual(tips, ["价格变动"]);
        const latest = { ...scored, rulesVersion: "v2", revision: scored.revision + 1,
            tasks: [{ ...paid, diamondCost: 200 }] };
        take(status).reply(latest);
        assert(!controller.claimTask(paid), "旧价格点击不自动改价重试");

        now = start + day;
        fire(30_000);
        const midnight = take(status);
        controller.refresh();
        controller.refresh();
        const tomorrow = { ...latest, revision: latest.revision + 1, currentDay: 2 };
        midnight.reply(tomorrow);
        take(status).reply(tomorrow);
        assert.equal(pending.length, 0, "支付与升级交错期间合并补读");
        assert(controller.claimBox(chest));
        const reward = take(claim);
        assert.deepEqual(reward.body, { requestId: reward.body.requestId, roundId: 1, targetKind: TargetKind.BOX,
            targetId: chest.boxId, expectedDiamondCost: 0, rulesVersion: "v2" });
        reward.fail(new SocketFailure("DISCONNECTED"));
        assert(controller.busy && !controller.claimBox(chest));
        assert.equal(timers.size, 0);
        now = initial.endsAtSeconds;
        controller.sync();
        const replay = take(claim);
        assert.equal(replay.body, reward.body, "跨轮断线重放同一命令");
        const rest = { ...initial, active: false, visible: false, roundId: 0, currentDay: 0, revision: 0,
            startsAtSeconds: 0, endsAtSeconds: 0, redDot: false, tasks: [], boxes: [] };
        push(rest);
        replay.reply(receipt(reward, tomorrow, "box"));
        assert.equal(model.snapshot, rest);
        assert.equal(binding.progress.acceptedCount, 2);
        take(status).reply(rest);
        push({ ...tomorrow, revision: tomorrow.revision + 10 });
        assert.equal(model.snapshot, rest, "休整期不接受过期推送");
        assert(!lit() && !controller.claimBox(chest));
        now = initial.nextStartsAtSeconds;
        fire(14 * day * 1000);
        const round2 = { ...initial, startsAtSeconds: now, endsAtSeconds: now + 7 * day, roundId: 2,
            currentDay: 1, revision: 1, redDot: false, tasks: [paid] };
        take(status).reply(round2);
        push(tomorrow);
        push(rest);
        assert.equal(model.snapshot, round2, "第一轮、第一轮休整态均不能撤下第二轮");
        assert(!lit(), "正钻巨惠无需入口红点");
        now = round2.endsAtSeconds - 10;
        push({ ...round2, currentDay: 7, revision: 2, redDot: true, tasks: [login] });
        assert(lit());
        now += 10;
        fire(10_000);
        const late = take(status);
        assert(!lit() && !model.availableAt(now), "到期瞬间不等查询返回就撤下入口");
        controller.resetSession();
        assert(!controller.busy && !lit());
        controller.sync();
        late.reply(round2);
        assert.equal(model.snapshot, undefined, "换号后丢弃上个角色的迟到回包");
        const ended = { ...rest, roleId: "other", nextStartsAtSeconds: 0 };
        take(status).reply(ended);
        push({ ...rest, roleId: "other" });
        push({ ...round2, roleId: "other", roundId: 8 });
        assert.equal(model.snapshot, ended, "末轮结束不接受过期活动和休整推送");
        assert.equal(timers.size, 0, "末轮结束不再轮询");

        controller.resetSession();
        controller.sync();
        now = start;
        take(status).reply(initial);
        assert(lit() && controller.claimTask(paid));
        take(claim).fail(new SocketFailure("DISCONNECTED"));
        assert(controller.busy);
        controller.resetSession();
        assert(!lit() && !controller.busy && !model.snapshot);
        controller.sync();
        take(status).reply(ended);
        assert.equal(pending.length, 0, "换号撤销原角色的待重放命令");
    } finally {
        controller.dispose();
        dots.dispose();
        binding.dispose();
        clock.nowSeconds = realClock;
        globalThis.setTimeout = realSet;
        globalThis.clearTimeout = realClear;
        GlobalUI.instance.toast = realToast;
    }
}

async function run(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    }
    verifySession();
    await checkSevenDayTargetView();
    console.log("PASS seven-day-target quotes, replay, rewards, red dots, calendar, reset, views, routes and locales");
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
