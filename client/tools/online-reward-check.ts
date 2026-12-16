/**
 * 在线奖励离线回归，check-project.mjs --suite online-reward 运行。
 * 模拟认证通道与服务器时间，领取、重放和显示期状态由实际业务模块处理。
 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite, UITransform } from "cc";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { MonthCardModel } from "../assets/scripts/features/commerce/MonthCardModel";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { OnlineRewardController } from "../assets/scripts/features/onlinereward/OnlineRewardController";
import type { OnlineRewardState, OnlineRewardTierData, OnlineRewardTrack } from "../assets/scripts/features/onlinereward/data/OnlineRewardData";
import { OnlineRewardEntry } from "../assets/scripts/features/onlinereward/ui/OnlineRewardEntry";
import { OnlineRewardCell } from "../assets/scripts/features/onlinereward/ui/OnlineRewardCell";
import { OnlineRewardView } from "../assets/scripts/features/onlinereward/ui/OnlineRewardView";
import { OnlineRewardUtils } from "../assets/scripts/features/onlinereward/utils/OnlineRewardUtils";
import { RewardBinding } from "../assets/scripts/features/reward/RewardBinding";
import { RewardView } from "../assets/scripts/features/reward/ui/RewardView";
import { AccountComposition } from "../assets/scripts/game/app/AccountComposition";
import { ApplicationModules } from "../assets/scripts/game/app/ApplicationModules";
import { DevelopmentPreview } from "../assets/scripts/game/app/DevelopmentPreview";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { readFixture } from "./CommonPanelFixture";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

interface Delivery {
    name: string;
    body: { requestId: string; tierId: number; track: OnlineRewardTrack };
    reply(value: unknown): void;
    fail(error: Error): void;
}

const controller = OnlineRewardController.instance;
const model = controller.model;
const requests: Delivery[] = [];
const tips: string[] = [];
const operations: Pick<AccountOperations, "deliver"> = {
    async deliver(name, body, receive, fail) {
        requests.push({ name, body: body as Delivery["body"], fail,
            reply: value => receive({ version: 1, kind: "response", name, body: value, ok: true }) });
    },
};
const rules: Omit<OnlineRewardTierData, "normalClaimed" | "doubleClaimed">[] = JSON.parse(
    readFileSync("backend/src/main/resources/gameplay/online-reward-rules.json", "utf8"),
).tiers;
let now = 1_800_000_000;

/** 使用非默认价格，以便发现硬编码的引导文案。 */
function cards(honor: boolean, supreme: boolean) {
    return { roleId: "online-role", serverId: "test", open: true, nextResetAtEpochMillis: 0,
        cards: [honor, supreme].map((active, index) => ({
            cardType: index + 1, thresholdCredit: index ? 9800 : 3700, cycleCredit: 0, active,
            startsOn: "", endsOnExclusive: "", durationDays: 30, dailyDiamonds: index ? 380 : 120,
            claimedDays: 0, claimableDays: 0, todayClaimed: false, pendingSettlementDays: 0,
        })) };
}

/** 按真实 12 档和指定已领集合构造 319 快照，支持跳领。 */
function status(onlineSeconds: number, normal: number[] = [], hasActiveMonthCard = false, doubled: number[] = []): OnlineRewardState {
    return {
        roleId: "online-role", serverTimeSeconds: now, onlineSeconds,
        completed: normal.length === rules.length, hasActiveMonthCard,
        tiers: rules.map(tier => ({ ...tier,
            normalClaimed: normal.includes(tier.tierId), doubleClaimed: doubled.includes(tier.tierId) })),
    };
}

function take(name: string): Delivery {
    const request = requests.shift();
    assert(request, "缺少认证操作 " + name);
    assert.equal(request.name, name);
    return request;
}

function sync(state: OnlineRewardState): void {
    controller.sync();
    take(Protocol.ONLINE_REWARD_STATUS).reply(state);
}

function push(state: OnlineRewardState): void {
    ProtocolRouter.instance.dispatch(controller, {
        version: 1, kind: "event", name: Protocol.ONLINE_REWARD_CHANGED, body: state,
    });
}

function claim(tierId: number, track: OnlineRewardTrack): Delivery {
    assert(controller.claim(tierId, track), "应允许领取 " + tierId + " 轨道 " + track);
    const request = take(Protocol.ONLINE_REWARD_CLAIM);
    assert.match(request.body.requestId, /^[\da-f-]{36}$/);
    assert.deepEqual(request.body, { tierId, track, requestId: request.body.requestId });
    return request;
}

/** 业务回执带本次实际到账量，展示只由独立 reward.granted 触发。 */
function receipt(request: Delivery, state: OnlineRewardState, bonusMailQueued = false) {
    const tier = state.tiers.find(row => row.tierId === request.body.tierId)!;
    const { rewardItemId: itemId, rewardCount: credited } = tier;
    const actual = { roleId: state.roleId, items: [{ itemId, requested: credited, credited, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: itemId === 900001 ? credited : 0,
            diamondsBefore: 0, diamondsAfter: itemId === 900002 ? credited : 0 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    return { ...request.body, roleId: state.roleId, assetRevision: 8, actual, bonusMailQueued, state };
}

/** 主线是否发光和弹窗是否继续倒计时相互独立，普通档必须严格超过门槛。 */
function checkCountdown(): void {
    const initial = status(60);
    assert.equal(OnlineRewardUtils.action(initial.tiers[0], 60, false), "waiting");
    assert.equal(OnlineRewardUtils.claimable(initial, 60), false);
    assert.equal(OnlineRewardUtils.remaining(initial, 60), 1);
    assert.equal(OnlineRewardUtils.action(initial.tiers[0], 61, false), "normal");
    assert.equal(OnlineRewardUtils.claimable(initial, 61), true);
    assert.equal(OnlineRewardUtils.remaining(initial, 61), 60, "首档已达标未领，继续计算第二档");
    assert.equal(OnlineRewardUtils.remaining(initial, 14241), null, "全部达标时隐藏下次奖励");
    assert.equal(OnlineRewardUtils.formatTime(3661), "01:01:01");

    const both = [100100, 100200];
    const withoutCard = status(121, both);
    assert.equal(OnlineRewardUtils.action(withoutCard.tiers[0], 121, false), "guide");
    assert.equal(OnlineRewardUtils.action(withoutCard.tiers[1], 121, true), "claimed");
    assert.equal(OnlineRewardUtils.claimable(withoutCard, 121), false, "无月卡的引导格不点亮入口");
    const active = status(121, both, true);
    assert.equal(OnlineRewardUtils.action(active.tiers[0], 121, true), "double");
    assert.equal(OnlineRewardUtils.claimable(active, 121), true, "仅月卡二领也点亮入口");
    assert.equal(OnlineRewardUtils.remaining(active, 121), 60);
    assert.equal(OnlineRewardUtils.action(status(121, both, true, [100100]).tiers[0], 121, true), "claimed");
}

/** 断网暂停本地推算，重连跳过离线时间，后端采样损失的零头以新状态为准。 */
function checkClock(): void {
    sync(status(60));
    assert(!controller.claim(100100, 1));
    now += 1;
    assert.equal(model.onlineSeconds, 61);
    controller.pause();
    now += 600;
    assert.equal(model.onlineSeconds, 61);
    assert(!controller.claim(100100, 1));
    controller.sync();
    assert.equal(model.onlineSeconds, 61, "恢复后等待权威采样");
    take(Protocol.ONLINE_REWARD_STATUS).reply(status(59));
    assert.equal(model.onlineSeconds, 59);
    now += 2;
    assert.equal(model.onlineSeconds, 61);
    assert.equal(requests.length, 0);
}

/** 走实际应用装配，检查登录与推送路由，以及最后一张月卡到期后的单次校时。 */
async function checkApplication(): Promise<void> {
    const account = await AccountComposition.create("ws://127.0.0.1:18080/api/v1/game/socket");
    const preview = new DevelopmentPreview(null, null, () => true);
    const modules = new ApplicationModules(account, preview, () => false, () => {}, () => {}, () => false);
    const publish = (honor: boolean, supreme: boolean) => {
        MonthCardModel.instance.replace(cards(honor, supreme));
        GlobalEvent.instance.emit(CommerceEvent.MonthCardUpdated, undefined);
    };
    try {
        controller.configure(operations);
        const role = { id: "online-role", serverId: "test", nickname: "测试", level: 1, gold: 0, diamonds: 0 };
        account.model.replace({ busy: false, role, error: "" });
        account.controller.onInitialized!({ version: 1, kind: "response", name: "session.login", ok: true,
            body: { initial: { revision: 1, role, inventory: [], heroes: [] } } });
        const initial = take(Protocol.ONLINE_REWARD_STATUS);
        const inactive = status(61, [100100]);
        initial.reply(inactive);
        account.socket.onPush!({ version: 1, kind: "event", name: Protocol.ONLINE_REWARD_CHANGED,
            body: status(61, [100100], true) });
        assert(model.state!.hasActiveMonthCard);
        publish(true, true);
        publish(false, true);
        assert.equal(requests.length, 0, "仍有有效月卡，不必重新校准");
        publish(false, false);
        publish(false, false);
        take(Protocol.ONLINE_REWARD_STATUS).reply(inactive);
        assert(!model.state!.hasActiveMonthCard);
        assert.equal(requests.length, 0, "双卡全部到期只查一次");
        account.socket.onDisconnected!("offline");
        now += 60;
        assert.equal(model.onlineSeconds, 61);
    } finally {
        preview.dispose();
        modules.dispose();
        account.controller.dispose();
    }
    assert.equal(model.state, null, "玩法随场景销毁清空");
}

/** 先领金币，后领钻石。业务回执和独立发奖推送到达时都不能自行提高资产版本。 */
async function checkGrants(): Promise<void> {
    const rewards = new RewardBinding({ currentRole: null, requireRoleOwner: role => assert.equal(role, "online-role") });
    const opened: unknown[] = [];
    const open = GlobalUI.instance.open;
    GlobalUI.instance.open = (async (ctor, args: { onClosed(): void }) => {
        opened.push(ctor);
        args.onClosed();
    }) as typeof open;
    try {
        rewards.setReady(true);
        sync(status(121));
        const second = claim(100200, 1);
        assert(!controller.claim(100200, 1) && !controller.claim(100100, 1), "禁止同格和跨格连点");
        assert.equal(requests.length, 0);
        const after = status(121, [100200]);
        second.reply(receipt(second, after));
        assert.deepEqual(model.state, after, "第二档跳领不消耗第一档");
        assert(!controller.claim(100200, 1));
        const notice = { schemaVersion: 1, roleId: after.roleId, mode: "POPUP", receiptId: second.body.requestId,
            assetRevision: 8, items: [{ itemId: 900001, credited: 50000 }] };
        const grant = () => rewards.controller.receive({ version: 1, kind: "event", name: Protocol.REWARD_GRANTED, body: notice });
        grant();
        assert.equal(opened.length, 0, "统一资产快照尚未到达");
        rewards.controller.observeRevision(8);
        await new Promise(resolve => setImmediate(resolve));
        grant();
        assert.deepEqual(opened, [RewardView], "同一发奖通知只展示一次");

        const first = claim(100100, 1);
        assert.notEqual(first.body.requestId, second.body.requestId);
        first.reply(receipt(first, status(121, [100100, 100200])));
        assert(!controller.claim(100100, 2), "无卡不得发出二领");
        push(status(121, [100100, 100200], true));
        const extra = claim(100100, 2);
        extra.reply(receipt(extra, status(121, [100100, 100200], true, [100100])));
        assert(!controller.claim(100100, 2), "二领完成不再发请求");
        assert.deepEqual(opened, [RewardView], "未收到新推送，claim.actual 不得弹奖");
        assert.equal(requests.length, 0);
    } finally {
        rewards.dispose();
        GlobalUI.instance.open = open;
    }
}

/** 同秒收到新月卡推送和历史回执时，不能按时间戳或回包到达顺序回滚资格。 */
function checkReplay(): void {
    sync(status(121));
    const original = claim(100100, 1);
    const frozen = receipt(original, status(121, [100100]));
    original.fail(new SocketFailure("DISCONNECTED"));
    assert(controller.busy && !controller.claim(100100, 1));
    controller.sync();
    const replay = take(Protocol.ONLINE_REWARD_CLAIM);
    assert.deepEqual(replay.body, original.body, "请求编号、档位、轨道必须原样重放");
    const current = status(121, [100100], true);
    push(current);
    replay.reply(frozen);
    assert.deepEqual(model.state, current, "冻结回执不能覆盖 changed");
    take(Protocol.ONLINE_REWARD_STATUS).reply(current);
    const extra = claim(100100, 2);
    const expired = status(121, [100100], false, [100100]);
    push(expired);
    extra.reply(receipt(extra, status(121, [100100], true, [100100])));
    assert.deepEqual(model.state, expired, "即便首次请求，也不能回滚同期月卡到期推送");
    take(Protocol.ONLINE_REWARD_STATUS).reply(expired);
    assert.equal(requests.length, 0, "冲突后只补查一次");

    const pending = claim(100200, 1);
    controller.pause();
    controller.sync();
    const resumed = take(Protocol.ONLINE_REWARD_CLAIM);
    assert.deepEqual(resumed.body, pending.body);
    pending.fail(new SocketFailure("DISCONNECTED"));
    const latest = status(121, [100100, 100200], false, [100100]);
    resumed.reply(receipt(resumed, latest));
    take(Protocol.ONLINE_REWARD_STATUS).reply(latest);
    assert.deepEqual(model.state, latest, "旧连接迟到失败不能打断新连接的重放和补查");
}

/** 末档可能已在断线前提交，重放遇到 BUSY 时仍需原编号取回补信提示，查询不能替代这笔回执。 */
function checkBusyReplay(): void {
    const realSet = globalThis.setTimeout;
    const realClear = globalThis.clearTimeout;
    const timers = new Map<number, { run: () => void; delay: number }>();
    let sequence = 0;
    globalThis.setTimeout = ((run: () => void, delay: number) => {
        timers.set(++sequence, { run, delay });
        return sequence;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: number) => timers.delete(id)) as typeof clearTimeout;
    const all = rules.map(tier => tier.tierId);
    const interruptLastClaim = () => {
        sync(status(14241, all.slice(0, -1), true, [100100]));
        const original = claim(101200, 1);
        original.fail(new SocketFailure("DISCONNECTED"));
        controller.sync();
        const replay = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.deepEqual(replay.body, original.body);
        replay.fail(new SocketFailure("BUSY"));
        assert(controller.busy && !controller.claim(101200, 1), "重放遇忙必须保留未决领取");
        assert.equal(requests.length, 0, "不能绕过退避发送查询或新命令");
        assert.equal(tips.length, 0, "尚未取得原回执，不提示领奖失败");
        assert.equal(timers.size, 1);
        return original;
    };
    const fireRetry = (original: Delivery) => {
        const [id, retry] = Array.from(timers)[0];
        assert.equal(retry.delay, 500);
        timers.delete(id);
        retry.run();
        const resumed = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.deepEqual(resumed.body, original.body, "繁忙后继续重放原档位、轨道与请求编号");
        return resumed;
    };
    try {
        const completed = status(14241, all, true, [100100]);
        const resumed = fireRetry(interruptLastClaim());
        resumed.reply(receipt(resumed, completed, true));
        assert(model.state!.completed, "末档已确认，补查返回前即可关闭弹窗和入口");
        take(Protocol.ONLINE_REWARD_STATUS).reply(completed);
        assert(model.state!.completed && !controller.busy);
        assert.match(tips.shift()!, GlobalI18n.instance.locale === "ja" ? /メール/ : /邮件/);
        assert.equal(tips.length, 0, "补信只提示一次");
        assert.equal(timers.size, 0);
        assert.equal(requests.length, 0);

        controller.resetSession();
        const pending = interruptLastClaim();
        fireRetry(pending).fail(new SocketFailure("BUSY", "server busy"));
        assert.equal(timers.size, 0, "持续忙时不得无限自动重放");
        assert.equal(requests.length, 0);
        const hint = GlobalI18n.instance.t("onlineReward.retryOriginal");
        assert.notEqual(hint, "onlineReward.retryOriginal");
        assert.deepEqual(tips.splice(0), [hint], "提示重试原领取，避免透传服务端未翻译的 BUSY 文案");
        assert(!controller.claim(100500, 2), "未确认末档期间不能改领其他档");
        assert.equal(requests.length, 0, "另点可领格不得触发原请求重放");
        assert.deepEqual(tips.splice(0), [hint], "只提示一次先处理原领取");
        const manual = claim(101200, 1);
        assert.deepEqual(manual.body, pending.body, "手动重试保留原请求号");
        manual.fail(new SocketFailure("DISCONNECTED"));
        controller.sync();
        const restored = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.deepEqual(restored.body, pending.body, "再次鉴权仍优先恢复原领取");
        controller.resetSession();
        restored.reply(receipt(restored, completed, true));
        assert.equal(tips.length, 0, "切角后不能提示旧角色的补信");

        interruptLastClaim();
        controller.resetSession();
        assert.equal(timers.size, 0, "换号撤销待重放的计时任务");
    } finally {
        controller.resetSession();
        globalThis.setTimeout = realSet;
        globalThis.clearTimeout = realClear;
    }
}

/** 满员允许整理后重试，切角时原角色的查询与领取均不得再交付。 */
function checkSession(): void {
    const hero = status(491);
    sync(hero);
    const first = claim(100400, 1);
    const message = GlobalI18n.instance.t("socket.failure.ONLINE_REWARD_HERO_FULL");
    assert.match(message, GlobalI18n.instance.locale === "ja" ? /英雄.*整理.*ください/ : /英雄.*已满.*整理/);
    first.fail(new SocketFailure("ONLINE_REWARD_HERO_FULL", message));
    assert.deepEqual(tips.splice(0), [message]);
    take(Protocol.ONLINE_REWARD_STATUS).reply(hero);
    assert(!model.state!.tiers[3].normalClaimed);
    const retry = claim(100400, 1);
    assert.notEqual(retry.body.requestId, first.body.requestId, "明确失败后重试使用新编号");
    controller.resetSession();
    assert.equal(model.state, null);
    assert.equal(controller.busy, false);
    controller.sync();
    const late = take(Protocol.ONLINE_REWARD_STATUS);
    controller.resetSession();
    const other = { ...status(0), roleId: "other" };
    sync(other);
    retry.reply(receipt(retry, status(491, [100400])));
    late.reply(hero);
    assert.deepEqual(model.state, other);
    assert.equal(requests.length, 0);
}

/** 模拟 Creator 的定时调度，关页后必须撤销对应任务。 */
function scheduleFor(component: object) {
    const timers = new Set<() => void>();
    Object.assign(component, {
        schedule(run: () => void, seconds: number) {
            assert.equal(seconds, 1);
            timers.add(run);
        },
        unschedule(run: () => void) { timers.delete(run); },
    });
    return timers;
}

function caption() {
    const node = new Node();
    const label = node.addComponent(Label);
    return { text: node.addComponent(I18nText), label };
}

/** 主线显示期接收校时，达到首档门槛自动切换文案，关页和完成后无持续计时。 */
function checkEntry(ja: boolean): void {
    controller.resetSession();
    const entry = new Node().addComponent(OnlineRewardEntry);
    const label = caption();
    const glow = new Node();
    const button = new Node().addComponent(Button);
    Object.assign(entry, { glow, button, caption: label.text, icon: new Node().addComponent(Sprite) });
    const timers = scheduleFor(entry);
    entry["onEnable"]();
    assert(!button.node.active, "未同步到角色状态前隐藏入口");
    sync(status(60));
    entry["onDisable"]();
    assert.equal(timers.size, 0);
    entry["onEnable"]();
    take(Protocol.ONLINE_REWARD_STATUS).reply(status(60));
    assert(button.node.active && !glow.active);
    assert.equal(label.label.string, "00:00:01");
    assert.equal(timers.size, 1);
    now += 1;
    timers.forEach(tick => tick());
    assert(glow.active);
    assert.equal(label.label.string, ja ? "受取可能" : "可领取");
    push(status(61, [100100]));
    assert(!glow.active);
    push(status(61, [100100], true));
    assert(glow.active, "持卡推送立即更新二领");
    push(status(14241, rules.map(row => row.tierId), true));
    assert(!button.node.active, "普通档完成即隐藏入口，即便还有未补领月卡奖励");
    assert.equal(timers.size, 0);
    entry["onDisable"]();
    controller.resetSession();
    sync(status(60));
    assert(!button.node.active, "旧主线已退订，新会话不能再唤醒入口");
    assert.equal(timers.size, 0);
}

function makeCell() {
    const node = new Node();
    const cell = node.addComponent(OnlineRewardCell);
    const button = node.addComponent(Button);
    const title = caption();
    const heroBadge = new Node(), glow = new Node(), shade = new Node();
    const amount = new Node().addComponent(Label);
    Object.assign(cell, { button, glow, shade, amount, heroBadge, caption: title.text,
        frame: new Node().addComponent(Sprite), icon: new Node().addComponent(Sprite) });
    return { cell, button, glow, shade, amount, heroBadge, label: title.label, click: () => node.emit(Button.EventType.CLICK) };
}

/** 展开原生嵌套后核对面板、关闭按钮和 12 个格位，不依赖导出时的对象编号。 */
function checkPrefabs(): void {
    const root = "client/assets/bundles/module/";
    const rows = readFixture(root + "onlinereward/prefabs/OnlineRewardView.prefab");
    const at = (ref: { __id__: number }) => rows[ref.__id__];
    const template = readFixture(root + "common/prefabs/CommonPanel2.prefab.meta").uuid;
    const panel = at(at(rows[0].data)._prefab).nestedPrefabInstanceRoots.map(at).find(node => at(node._prefab).asset.__uuid__ === template);
    const view = rows.find(row => row.cells);
    assert.equal(at(at(view.panel).node), panel);
    assert.equal(at(view.closeButton).__type__, "cc.Button");
    assert(rows.some(row => row.langKey === "onlineReward.title"));
    const cells = view.cells.map(at);
    assert.equal(cells.length, 12);
    const positions = cells.map(cell => {
        assert.equal(at(cell.button).__type__, "cc.Button");
        assert.equal(at(cell.button).node.__id__, cell.node.__id__);
        return at(cell.node)._lpos;
    });
    assert.equal(new Set(positions.map(pos => pos.x)).size, 4);
    assert.equal(new Set(positions.map(pos => pos.y)).size, 3);
    assert.equal(new Set(positions.map(pos => [pos.x, pos.y].join(","))).size, 12);
    const chapter = readFixture(root + "battle/prefabs/MainChapterView.prefab");
    const entry = chapter[chapter.find(row => row.onlineReward).onlineReward.__id__];
    assert.equal(chapter[entry.button.__id__].__type__, "cc.Button");
    assert.notEqual(entry.node.__id__, chapter[entry.button.__id__].node.__id__, "隐藏按钮时保留入口组件的事件订阅");
}

/** 使用真实格子绑定模拟关窗、换卡和补信，只有素材加载及 Creator 调度交给离线夹具。 */
function checkPanel(ja: boolean): void {
    const view = new Node().addComponent(OnlineRewardView);
    const panel = new Node().addComponent(UITransform);
    panel.setContentSize(540, 640);
    const offer = caption(), countdown = caption();
    const monthCard = new Node().addComponent(Button), closeButton = new Node().addComponent(Button);
    const cells = Array.from({ length: 12 }, makeCell);
    const timers = scheduleFor(view);
    Object.assign(view, { panel, closeButton, monthCard, offer: offer.text, countdown: countdown.text,
        cells: cells.map(row => row.cell) });
    const steps: string[] = [];
    const open = () => view.runOpen({ openMonthCard: () => steps.push("month-card") });
    const realClose = GlobalUI.instance.close;
    GlobalUI.instance.close = target => {
        assert.equal(target, view);
        steps.push("close");
        view.runClose();
        return true;
    };
    MonthCardModel.instance.replace(cards(false, false));
    try {
        sync(status(60));
        open();
        assert.deepEqual(cells.flatMap((row, index) => row.heroBadge.active ? [index + 1] : []), [4, 8]);
        assert(!cells[3].amount.node.active && !cells[7].amount.node.active);
        assert.equal(cells[1].amount.string, "5万");
        assert.match(offer.label.string, /37/);
        assert.equal(countdown.label.string, (ja ? "次の報酬：" : "下次奖励：") + "00:00:01");
        cells[0].click();
        assert.match(tips.shift()!, /00:00:01/);
        assert.equal(requests.length, 0);

        now += 61;
        timers.forEach(tick => tick());
        assert(cells[1].glow.active && cells[0].glow.active);
        cells[1].click();
        const second = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.equal(second.body.tierId, 100200);
        closeButton.node.emit(Button.EventType.CLICK);
        assert.equal(timers.size, 0);
        second.reply(receipt(second, status(121, [100200])));
        assert(model.state!.tiers[1].normalClaimed && !cells[1].shade.active, "业务收回执，已关页面不重绘");
        cells[0].click();
        assert.equal(requests.length, 0, "关窗必须撤销点击监听");

        open();
        assert(cells[1].shade.active && !cells[1].button.interactable && cells[0].glow.active);
        cells[0].click();
        const first = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.equal(first.body.track, 1);
        first.reply(receipt(first, status(121, [100100, 100200])));
        cells[0].click();
        assert.equal(tips.shift(), offer.label.string, "无卡引导沿用动态价格");
        assert.equal(requests.length, 0);
        monthCard.node.emit(Button.EventType.CLICK);
        assert.deepEqual(steps.splice(0), ["close", "close", "month-card"], "先关弹窗再打开荣耀月卡");

        open();
        push(status(121, [100100, 100200], true));
        assert.equal(cells[0].label.string, ja ? "追加受取" : "月卡双倍");
        cells[0].click();
        const extra = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.equal(extra.body.track, 2);
        extra.reply(receipt(extra, status(121, [100100, 100200], true, [100100])));
        assert(cells[0].shade.active && !cells[0].button.interactable);
        const all = rules.map(tier => tier.tierId);
        const before = status(14241, all.slice(0, -1), true, [100100]);
        push(before);
        assert(!countdown.text.node.active);
        cells[11].click();
        const last = take(Protocol.ONLINE_REWARD_CLAIM);
        assert.equal(last.body.tierId, 101200);
        last.reply(receipt(last, status(14241, all, true, [100100]), true));
        assert.deepEqual(steps, ["close"]);
        assert.equal(timers.size, 0);
        assert.match(tips.shift()!, ja ? /メール/ : /邮件/);
        push(before);
        assert(model.state!.completed && !controller.claim(100500, 2), "完成后迟到推送不得重新开放");
        assert.equal(tips.length, 0);
        assert.equal(requests.length, 0);
    } finally {
        view.runDispose();
        GlobalUI.instance.close = realClose;
        MonthCardModel.instance.reset();
    }
}

async function run(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    const realClock = GlobalClock.instance.nowSeconds;
    const realToast = GlobalUI.instance.toast;
    const realSprite = GlobalRes.setSprite;
    GlobalRes.setSprite = () => {};
    GlobalClock.instance.nowSeconds = () => now;
    GlobalUI.instance.toast = message => { tips.push(message); };
    try {
        checkPrefabs();
        checkCountdown();
        await checkApplication();
        controller.configure(operations);
        controller.initialize();
        checkClock();
        await checkGrants();
        checkReplay();
        for (const locale of ["zh-Hans", "ja"]) {
            if (GlobalI18n.instance.locale !== locale) {
                await installUiLocale(locale);
            }
            controller.resetSession();
            checkBusyReplay();
            checkSession();
            checkEntry(locale === "ja");
            checkPanel(locale === "ja");
        }
    } finally {
        controller.dispose();
        GlobalRes.setSprite = realSprite;
        GlobalClock.instance.nowSeconds = realClock;
        GlobalUI.instance.toast = realToast;
    }
    console.log("在线奖励双语主线和 12 格、61 秒门槛、跳领二领、发奖与补信、离线重放、关窗换号通过");
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
