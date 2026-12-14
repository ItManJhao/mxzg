/** 冒险日记的连接恢复、跨日回执及左轨状态投影回归。 */
import { strict as assert } from "node:assert";
import { Color, Node } from "cc";
import { AdventureDiaryAction } from "../assets/scripts/features/commerce/ui/AdventureDiaryAction";
import { AdventureDiaryController } from "../assets/scripts/features/commerce/AdventureDiaryController";
import type { AdventureDiaryState, AdventureDiaryTaskData } from "../assets/scripts/features/commerce/data/AdventureDiaryData";
import { AdventureDiaryDisplayUtils } from "../assets/scripts/features/commerce/utils/AdventureDiaryDisplayUtils";
import { HeroPassDisplayUtils } from "../assets/scripts/features/commerce/utils/HeroPassDisplayUtils";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

interface Delivery {
    readonly name: AuthenticatedGameProtocol;
    readonly body: unknown;
    reply(body: unknown): void;
    fail(error: Error): void;
}

async function run(): Promise<void> {
    const node = new Node("DiaryAction");
    const skin = node.addComponent(AdventureDiaryAction) as unknown as Record<"claimOutline" | "goOutline" | "mutedText", Color>;
    for (const value of [skin.claimOutline, skin.goOutline, skin.mutedText]) {
        assert(value instanceof Color, "Creator 原地反序列化颜色需要运行时默认实例");
    }
    node.destroy();
    const diary = AdventureDiaryController.instance;
    const clock = GlobalClock.instance;
    const pending: Delivery[] = [];
    const notices: RewardNotice[] = [];
    const starts = Date.UTC(2033, 0, 8);
    const midnight = starts + 86_400_000;
    const end = starts + 7 * 86_400_000;
    const task: AdventureDiaryTaskData = { taskId: 1, periodKey: "D-2033-01-08", kind: "LOGIN",
        target: 0, goal: 1, progress: 1, xp: 10, claimed: false };
    const state: AdventureDiaryState = {
        roleId: "diary-role", active: true, unlocked: true, unlockLevel: 13, roundId: 1, totalRounds: 8,
        dayIndex: 1, startsAtMs: starts, endsAtMs: end, dayEndsAtMs: midnight, level: 0, maxLevel: 8, xp: 0,
        nextLevelXp: 30, currency: "CNY", accruedMinor: 0, hasClaimableTask: true, hasClaimableLevel: false,
        hasClaimableRecharge: false, tasks: [task], levelTiers: [], rechargeTiers: [],
    };
    const take = (name: AuthenticatedGameProtocol): Delivery => {
        const request = pending.shift();
        assert(request && request.name === name, name);
        return request;
    };
    const pushed = (status: AdventureDiaryState) => ProtocolRouter.instance.dispatch(diary, {
        version: 1, kind: "event", name: Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED, body: { roleId: status.roleId, status },
    });
    diary.configure({
        async deliver(name, body, receive, fail) {
            pending.push({ name, body, reply: value => receive({ version: 1, kind: "response", name, body: value, ok: true }), fail });
        },
    }, { restore: notice => { notices.push(notice); } });
    diary.initialize();
    try {
        clock.synchronize(starts - 60_000);
        diary.sync();
        take(Protocol.COMMERCE_ADVENTURE_DIARY_STATUS).reply({ ...state, active: false, unlocked: false, nextStartsAtMs: starts });
        assert.equal(diary.model.availableAt(diary.nowMs), undefined);
        assert.equal(diary.model.nextRefreshAt(), starts);

        clock.synchronize(starts + 1_000);
        diary.refresh();
        const stale = take(Protocol.COMMERCE_ADVENTURE_DIARY_STATUS);
        pushed(state);
        stale.reply({ ...state, unlocked: false });
        assert.equal(diary.model.snapshot, state, "较早的查询回包不能覆盖更新推送");
        assert.equal(diary.model.hasClaimableAt(diary.nowMs), true);
        pushed({ ...state, tasks: [{ ...task, taskId: 4, claimed: true }, { ...task, taskId: 3, progress: 0 },
            { ...task, taskId: 2 }, task] });
        assert.deepEqual(diary.model.tasksAt(diary.nowMs).map(row => row.taskId), [1, 2, 3, 4]);

        assert.equal(diary.claimTask(task), true);
        const claim = take(Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM);
        assert.deepEqual({ ...(claim.body as object), requestId: undefined },
            { roundId: 1, kind: "TASK", key: 1, periodKey: task.periodKey, requestId: undefined });
        assert.equal(diary.claimTask(task), false, "连点不可覆盖正在发送的原命令");
        claim.fail(new SocketFailure("DISCONNECTED"));
        clock.synchronize(midnight);
        assert.deepEqual(diary.model.tasksAt(diary.nowMs), []);
        assert.equal(diary.model.hasClaimableAt(diary.nowMs), false);
        diary.sync();
        const replay = take(Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM);
        assert.deepEqual(replay.body, claim.body, "重连跨日仍重发原请求号与原日键");
        const next = { ...state, dayIndex: 2, dayEndsAtMs: midnight + 86_400_000, xp: 10,
            hasClaimableTask: false, hasClaimableLevel: true, hasClaimableRecharge: true, tasks: [] };
        pushed(next);
        replay.reply({ receiptId: "frozen", roleId: state.roleId, grantedXp: 10, status: state });
        assert.equal(diary.model.snapshot, next, "冻结回执不能倒退状态");
        take(Protocol.COMMERCE_ADVENTURE_DIARY_STATUS).reply(next);

        const notice = { receiptId: "reward" } as RewardNotice;
        for (const kind of ["LEVEL", "RECHARGE"] as const) {
            assert.equal(kind === "LEVEL" ? diary.claimLevel(1) : diary.claimRecharge(1), true);
            const reward = take(Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM);
            assert.equal((reward.body as { kind: string }).kind, kind);
            assert.equal(Object.hasOwn(reward.body as object, "periodKey"), false);
            reward.reply({ notice, status: next });
            take(Protocol.COMMERCE_ADVENTURE_DIARY_STATUS).reply(next);
        }
        assert.deepEqual(notices, [notice, notice]);

        clock.synchronize(end);
        assert.equal(diary.model.availableAt(diary.nowMs), undefined);
        diary.refresh();
        const oldRole = take(Protocol.COMMERCE_ADVENTURE_DIARY_STATUS);
        diary.resetSession();
        oldRole.reply(state);
        assert.equal(diary.model.snapshot, undefined);

        const getHero = { ...task, kind: "GET_HERO", target: 5 } as const;
        const { key, values } = AdventureDiaryDisplayUtils.taskCopy(getHero);
        await installUiLocale("zh-Hans");
        assert.equal(GlobalI18n.instance.t(key, ...values), "获得 5★ 英雄 1 名");
        await installUiLocale("ja");
        assert.equal(GlobalI18n.instance.t(key, ...values), "★5の英雄を1体獲得する");
        const prophecy = { ...task, kind: "PROPHECY", taskId: 7 } as const;
        const diaryTitle = AdventureDiaryDisplayUtils.taskCopy(prophecy);
        const oldDiary = AdventureDiaryDisplayUtils.taskCopy({ ...task, kind: "SUMMON", target: 3 });
        for (const [locale, title, legacyDiary, legacyPass, achievement] of [
            ["zh-Hans", "先知召唤 1 次", "高级召唤 1 次", "召唤英雄 1 次", "先知召唤5次"],
            ["ja", "先知召喚を1回行う", "高級召喚を1回行う", "英雄を 1 回召喚する", "先知召喚5回"],
        ]) {
            await installUiLocale(locale);
            assert.equal(GlobalI18n.instance.t(diaryTitle.key, ...diaryTitle.values), title);
            assert.equal(HeroPassDisplayUtils.description({ ...prophecy, taskId: 32 }), title);
            assert.equal(GlobalI18n.instance.t(oldDiary.key, ...oldDiary.values), legacyDiary);
            assert.equal(HeroPassDisplayUtils.description({ ...task, kind: "SUMMON" }), legacyPass);
            assert.equal(GlobalI18n.instance.t("quest.task.110400"), achievement);
        }
        console.log("PASS adventure diary opening, day rollover, fixed claim replay, ownership reset and dual language");
    } finally {
        diary.dispose();
        clock.invalidate();
    }
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
