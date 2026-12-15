/** 模拟交错到达的福利请求与推送，核对订阅、跨日、原单重放和统一奖励队列。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { RetentionController } from "../assets/scripts/features/commerce/RetentionController";
import { RetentionModel } from "../assets/scripts/features/commerce/RetentionModel";
import type { RetentionModuleState, RetentionStatusState, RetentionTierState } from "../assets/scripts/features/commerce/data/RetentionData";
import { RetentionEvent } from "../assets/scripts/features/commerce/utils/RetentionEvent";
import { MailDisplayUtils } from "../assets/scripts/features/mail/utils/MailDisplayUtils";
import { RewardBinding } from "../assets/scripts/features/reward/RewardBinding";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

interface Delivery {
    name: string;
    body: { requestId: string; kind: number; slot: number; periodKey: string; tierIndex: number };
    reply(body: unknown): void;
    fail(error: Error): void;
}

class Rewards extends RewardBinding {
    public get progress() {
        return this.model.snapshot;
    }
}

const roleId = "retention-role";
const date = "2026-12-31";
const nextResetAtSeconds = Date.parse("2027-01-01T00:00:00+08:00") / 1000;
const rewards = [{ itemId: 900001, quantity: 100 }];

function activity(periodKey: string, state: RetentionTierState, extra: Partial<RetentionModuleState> = {}): RetentionModuleState {
    return {
        periodKey, visible: true, redDot: state === "CLAIMABLE", progress: 1, requiredLevel: 6, completed: false,
        tiers: [{ state, tierIndex: 1, rewards }], ...extra,
    };
}

const initial: RetentionStatusState = {
    roleId, revision: 4_294_967_297, serverDate: date, nextResetAtSeconds, paidMinor: 0,
    sevenDayLogin: activity("LOGIN", "CLAIMABLE", {
        requiredLevel: 7, progress: 7,
        tiers: Array.from({ length: 7 }, (_, i) => ({ tierIndex: i + 1, rewards, state: i === 0 ? "CLAIMABLE" : "CLAIMED" })),
    }),
    monthlySignIn: activity(date, "CLAIMABLE", { signedToday: 0, progress: 0 }),
    rechargeDaysLow: activity("1", "LOCKED", { thresholdMinor: 99, progress: 0 }),
    rechargeDaysHigh: activity("2", "LOCKED", { thresholdMinor: 1499, progress: 0, requiredLevel: 13 }),
};

/** 按 V99 补信顺序传递轮次和天数，通过真实语言包与信箱展示入口核对两个轨道。 */
async function verifyMail(): Promise<void> {
    const templateParams = ["3", "7"];
    const expected = [
        ["zh-Hans", 990000901, "积天豪礼补发", "第3轮第7天的积天豪礼未领取，奖励已随信补发。"],
        ["zh-Hans", 990000911, "积天累充补发", "第3轮第7天的积天累充奖励未领取，奖励已随信补发。"],
        ["ja", 990000901, "チャージ日数特典のお届け", "第3回の7日目のチャージ日数特典（未受取分）をお届けします。"],
        ["ja", 990000911, "累計チャージ日数特典のお届け", "第3回の7日目の累計チャージ日数特典（未受取分）をお届けします。"],
    ] as const;
    for (const locale of ["zh-Hans", "ja"]) {
        await installUiLocale(locale);
        for (const [, titleLangId, title, body] of expected.filter(row => row[0] === locale)) {
            const id = String(titleLangId);
            assert.equal(MailDisplayUtils.title({ id, title: "", titleLangId, templateParams, createdAt: 0,
                read: false, claimed: false, hasAttachments: true }), title);
            assert.equal(MailDisplayUtils.content({ id, content: "", contentLangId: titleLangId + 1,
                templateParams, attachments: [] }), body);
        }
    }
}

async function run(): Promise<void> {
    await verifyMail();
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    }
    const { Kind, Slot } = mxzg.game.RetentionClaimRequest;
    const model = RetentionModel.instance;
    const controller = RetentionController.instance;
    const binding = new Rewards({ currentRole: null, requireRoleOwner: id => assert.equal(id, roleId) });
    const pending: Delivery[] = [];
    const take = (expected: string) => {
        const request = pending.shift();
        assert(request && request.name === expected, expected);
        return request;
    };
    const push = (state: RetentionStatusState) => ProtocolRouter.instance.dispatch(controller, {
        version: 1, kind: "event", name: Protocol.RETENTION_CHANGED, body: state,
    });
    const receipt = (request: Delivery, status: RetentionStatusState, receiptId: string) => ({
        roleId, status, requestId: request.body.requestId, receiptId, assetRevision: 100,
        actual: { roleId, items: [{ itemId: 900001, credited: 100 }], bonuses: [] },
    });

    const clock = GlobalClock.instance;
    const realClock = clock.nowSeconds;
    const realSet = globalThis.setTimeout;
    const realClear = globalThis.clearTimeout;
    const realToast = GlobalUI.instance.toast;
    const tips: string[] = [];
    GlobalUI.instance.toast = message => { tips.push(message); };
    let now = nextResetAtSeconds - 30;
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
        const entry = Array.from(timers.entries())[0];
        assert.equal(entry[1].delay, delay);
        timers.delete(entry[0]);
        entry[1].run();
    };
    const changes: Array<RetentionStatusState | undefined> = [];
    const stop = GlobalEvent.instance.on(RetentionEvent.Changed, () => changes.push(model.state));
    controller.configure({
        async deliver(name, body, receive, fail) {
            pending.push({ name, body: body as Delivery["body"], fail,
                reply: value => receive({ version: 1, kind: "response", name, body: value, ok: true }) });
        },
    }, binding);
    controller.initialize();
    try {
        controller.sync();
        take(Protocol.RETENTION_STATUS).fail(new SocketFailure("BUSY"));
        fire(500);
        take(Protocol.RETENTION_STATUS).fail(new SocketFailure("BUSY"));
        assert.equal(timers.size, 0, "繁忙只补读一次");
        controller.refresh();
        take(Protocol.RETENTION_STATUS).fail(new SocketFailure("RETENTION_PERIOD_CHANGED"));
        assert.equal(timers.size, 0, "区服调钟保护期间不得轮询");
        controller.refresh();
        const stale = take(Protocol.RETENTION_STATUS);
        push(initial);
        assert(controller.busy, "推送不能抢占在途请求");
        stale.reply({ ...initial, revision: 1 });
        assert.equal(model.state, initial);
        push({ ...initial, roleId: "other", revision: initial.revision + 2 });
        push({ ...initial, paidMinor: 8800 });
        assert.equal(model.state, initial, "不同角色或相同版本不替换");
        assert.equal(controller.claim("SEVEN_DAY_LOGIN", 7), false);
        assert.equal(controller.claim("SEVEN_DAY_LOGIN", 1), true, "进度七天仍可补领未领日");
        assert.equal(controller.claim("SEVEN_DAY_LOGIN", 1), false, "连点不得覆盖原指令");
        const login = take(Protocol.RETENTION_CLAIM);
        assert.deepEqual(login.body, { requestId: login.body.requestId, kind: Kind.SEVEN_DAY_LOGIN,
            periodKey: "LOGIN", tierIndex: 1, slot: Slot.PRIMARY });
        const completed = { ...initial, revision: initial.revision + 1,
            sevenDayLogin: { ...initial.sevenDayLogin, visible: false, redDot: false, completed: true,
                tiers: initial.sevenDayLogin.tiers.map(t => ({ ...t, state: "CLAIMED" as const })) } };
        push(completed);
        assert.equal(model.state?.sevenDayLogin.visible, false);
        binding.controller.receive({ version: 1, kind: "event", name: Protocol.REWARD_GRANTED,
            body: { schemaVersion: 1, roleId, mode: "POPUP", receiptId: "login", assetRevision: 100,
                items: [{ itemId: 900001, credited: 100 }] } });
        login.reply(receipt(login, completed, "login"));
        assert.equal(binding.progress.pending.length, 1, "奖励推送与恢复按同一回执去重");

        assert(controller.claim("MONTHLY_SIGN_IN", 1));
        const primary = take(Protocol.RETENTION_CLAIM);
        assert.equal(primary.body.slot, Slot.PRIMARY);
        const signed = { ...completed, revision: completed.revision + 1,
            monthlySignIn: activity(date, "CLAIMED", { signedToday: 1 }) };
        primary.reply(receipt(primary, signed, "primary"));
        assert.equal(controller.claim("MONTHLY_SIGN_IN", 1, "BONUS"), false);
        assert.equal(controller.claim("RECHARGE_DAYS_LOW", 1), false);
        controller.refresh();
        controller.refresh();
        controller.refresh();
        const paid: RetentionStatusState = { ...signed, revision: signed.revision + 1, paidMinor: 1800,
            monthlySignIn: activity(date, "CLAIMED", { signedToday: 1, redDot: true,
                tiers: [{ tierIndex: 1, state: "CLAIMED", bonusState: "CLAIMABLE", rewards }] }),
            rechargeDaysLow: activity("1", "CLAIMABLE", { thresholdMinor: 99 }),
            rechargeDaysHigh: activity("2", "CLAIMABLE", { thresholdMinor: 1499, requiredLevel: 13 }) };
        push(paid);
        take(Protocol.RETENTION_STATUS).reply(signed);
        take(Protocol.RETENTION_STATUS).reply(paid);
        assert.equal(pending.length, 0, "连续升级或付款通知最多保留一次补读");
        assert(controller.claim("MONTHLY_SIGN_IN", 1, "BONUS"));
        const bonus = take(Protocol.RETENTION_CLAIM);
        assert.equal(bonus.body.kind, Kind.MONTHLY_SIGN_IN);
        assert.equal(bonus.body.slot, Slot.BONUS);
        assert.equal(bonus.body.periodKey, date);
        const twice = { ...paid, revision: paid.revision + 1, monthlySignIn: activity(date, "CLAIMED", { signedToday: 2 }) };
        bonus.reply(receipt(bonus, twice, "bonus"));
        assert.equal(model.state?.monthlySignIn.progress, 1);
        assert.equal(controller.claim("MONTHLY_SIGN_IN", 1, "BONUS"), false);
        assert(controller.claim("RECHARGE_DAYS_LOW", 1));
        const low = take(Protocol.RETENTION_CLAIM);
        assert.equal(low.body.kind, Kind.RECHARGE_DAYS_LOW);
        assert.equal(low.body.periodKey, "1");
        low.fail(new SocketFailure("RETENTION_ALREADY_CLAIMED", "已领取"));
        assert.deepEqual(tips, ["已领取"]);
        const mailed = { ...twice, revision: twice.revision + 1, rechargeDaysLow: activity("1", "MAILED") };
        take(Protocol.RETENTION_STATUS).reply(mailed);
        assert.equal(controller.claim("RECHARGE_DAYS_LOW", 1), false, "补信后禁止重复领取");
        assert(controller.claim("RECHARGE_DAYS_HIGH", 1));
        const high = take(Protocol.RETENTION_CLAIM);
        assert.equal(high.body.kind, Kind.RECHARGE_DAYS_HIGH);
        assert.equal(high.body.periodKey, "2");
        high.fail(new SocketFailure("DISCONNECTED"));
        assert(controller.busy);
        now = nextResetAtSeconds;
        controller.sync();
        const replay = take(Protocol.RETENTION_CLAIM);
        assert.equal(replay.body, high.body, "断线跨月重发同一原始命令");
        const january = { ...initial, revision: mailed.revision + 2, serverDate: "2027-01-01",
            sevenDayLogin: completed.sevenDayLogin, monthlySignIn: activity("2027-01-01", "CLAIMABLE"),
            nextResetAtSeconds: now + 86_400 };
        push(january);
        replay.reply(receipt(high, mailed, "high"));
        assert.equal(model.state, january, "冻结回执不得回退月份与余额");
        assert.equal(binding.progress.acceptedCount, 4);
        take(Protocol.RETENTION_STATUS).reply(january);
        fire(86_400_000);
        const late = take(Protocol.RETENTION_STATUS);
        controller.resetSession();
        assert.equal(changes[changes.length - 1], undefined, "换号重绘应撤销旧角色全部福利");
        assert.equal(controller.busy, false);
        controller.sync();
        late.reply(january);
        assert.equal(model.state, undefined);
        const hidden = activity("LOGIN", "LOCKED", { visible: false, requiredLevel: 7 });
        const other = { ...initial, roleId: "other", revision: 1, sevenDayLogin: hidden };
        take(Protocol.RETENTION_STATUS).reply(other);
        assert.equal(model.state, other);
        assert.equal(controller.claim("SEVEN_DAY_LOGIN", 1), false);
        assert.equal(timers.size, 1);
        controller.resetSession();
        assert.equal(timers.size, 0);
        assert.equal(pending.length, 0);
        console.log("PASS retention single-flight, bonus, mailed, V99 zh-Hans/ja, replay, reset, role, reward and revision isolation");
    } finally {
        stop();
        controller.dispose();
        binding.dispose();
        clock.nowSeconds = realClock;
        globalThis.setTimeout = realSet;
        globalThis.clearTimeout = realClear;
        GlobalUI.instance.toast = realToast;
    }
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
