/** 公会客户端回归，覆盖大厅入口、历史双语、搜索保留、独立布阵恢复、区服赛程与页面销毁。 */
import type { TextInputOpenArgs } from "../assets/scripts/features/common/data/CommonViewData";
import type { GuildChange } from "../assets/scripts/features/guild/data/GuildControllerData";
import type { GuildHistoryEntry, GuildHistoryState, GuildState } from "../assets/scripts/features/guild/data/GuildModelData";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, ScrollView } from "cc";
import { GuildController } from "../assets/scripts/features/guild/GuildController";
import { GuildDungeonController } from "../assets/scripts/features/guild/GuildDungeonController";
import { GuildDungeonModel } from "../assets/scripts/features/guild/GuildDungeonModel";
import { GuildModel } from "../assets/scripts/features/guild/GuildModel";
import { GuildHistoryUtils } from "../assets/scripts/features/guild/utils/GuildHistoryUtils";
import { GuildEvent } from "../assets/scripts/features/guild/utils/GuildEvent";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GuildWorldBossController } from "../assets/scripts/features/guild/GuildWorldBossController";
import { GuildWorldBossModel } from "../assets/scripts/features/guild/GuildWorldBossModel";
import { GuildApprovalCell } from "../assets/scripts/features/guild/ui/GuildApprovalCell";
import { GuildCreateView } from "../assets/scripts/features/guild/ui/GuildCreateView";
import { GuildListCell } from "../assets/scripts/features/guild/ui/GuildListCell";
import { GuildMemberCell } from "../assets/scripts/features/guild/ui/GuildMemberCell";
import { TextInputView } from "../assets/scripts/features/common/ui/TextInputView";
import { GuildView } from "../assets/scripts/features/guild/ui/GuildView";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import type { FormationSaveRequest } from "../assets/scripts/features/hero/data/FormationData";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import {
    Protocol, type AuthenticatedGameProtocol, type GuildDungeonState, type GuildWorldBossSchedule,
} from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter, type IProtocolReceiver } from "../assets/scripts/game/protocol/ProtocolRouter";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

interface Request {
    readonly name: AuthenticatedGameProtocol;
    readonly body: unknown;
    readonly receive: (frame: GameFrame) => void;
}

const requests: Request[] = [];
const fixture = {
    /** 由测试手动交付下一条真实目录回包。 */
    async deliver(name: AuthenticatedGameProtocol, body: unknown, receive: Request["receive"]): Promise<void> {
        requests.push({ name, body, receive });
    },
    /** 模拟账号层校验请求 ID 后向生产路由交付。 */
    send(owner: IProtocolReceiver, name: AuthenticatedGameProtocol, body: unknown): void {
        requests.push({ name, body, receive: frame => ProtocolRouter.instance.dispatch(owner, frame) });
    },
};
const state: GuildState = {
    levelRequired: 18,
    createCostDiamonds: 100,
    nameLimit: 64,
    members: [],
    applications: [],
    guilds: [{ id: "featured", name: "星火", memberCount: 1, capacity: 15,
        level: 1, experience: 0, nextLevelExperience: 750 }],
    page: 1,
    hasMore: false,
    appliedGuildIds: [],
    rejoinAtSeconds: 0,
};

/** 核对请求名称和入参后交付本次业务返回。 */
function accept(
    index: number, name: AuthenticatedGameProtocol, body: unknown, snapshot: GuildState | GuildHistoryState | GuildWorldBossSchedule,
): void {
    const request = requests[index];
    assert.ok(request);
    assert.equal(request.name, name);
    assert.deepEqual(request.body, body);
    request.receive({ version: 1, kind: "response", name, ok: true, body: snapshot });
}

/** 真实认证路由上验证重复打开、关窗重连、退会和换号后的迟到回包。 */
function checkHistoryRequests(): void {
    const controller = new GuildController();
    const model = GuildModel.instance;
    const member = { ...state, guild: state.guilds[0] };
    const start = requests.length;
    const history = { entries: [] };
    controller.configure(fixture as unknown as AccountOperations, new AccountModel());
    controller.initialize();
    try {
        controller.onNotify(Protocol.GUILD_LIST, member);
        controller.setFeatureVisible("history", true);
        controller.setFeatureVisible("history", true);
        assert.equal(requests.length, start + 1);
        assert.equal(controller.historyBusy, true);
        accept(start, Protocol.GUILD_HISTORY, {}, history);
        assert.equal(controller.historyBusy, false);
        assert.deepEqual(model.history, history);
        controller.setFeatureVisible("history", false);
        controller.refreshRoleState(true, false);
        assert.equal(requests.length, start + 1, "已关闭的窗口不参与重连补查");
        controller.setFeatureVisible("history", true);
        let invalidated = false;
        const stop = GlobalEvent.instance.on(GuildEvent.Updated, controller, () => {
            invalidated = !model.snapshot?.guild && model.history === null;
        });
        controller.refreshRoleState(false, true);
        stop();
        assert(invalidated, "会籍失效时立即通知已打开的窗口，不等待公会名单回包");
        assert.equal(model.history, null, "退会时清除旧公会历史");
        controller.onNotify(Protocol.GUILD_LIST, { ...member, guild: { ...member.guild, id: "another" } });
        controller.setFeatureVisible("history", true);
        accept(start + 1, Protocol.GUILD_HISTORY, {}, history);
        assert.equal(model.history, null, "旧公会回包不能覆盖当前公会");
        assert.equal(controller.historyBusy, true, "旧公会回包不能释放新请求");
        controller.resetSession();
        accept(start + 2, Protocol.GUILD_HISTORY, {}, history);
        assert.equal(model.history, null, "换号后忽略旧角色回包");
        assert.equal(controller.historyBusy, false);
    } finally {
        controller.dispose();
    }
}

/** 真实双语包切换后重绘同一份历史，跨年午夜按上海日期分组，同日以序号为准。 */
async function checkHistoryRows(): Promise<void> {
    const midnight = Date.parse("2026-01-01T00:00:00+08:00") / 1000;
    const actor = { actorName: "Kai", actorPosition: 2, occurredAtSeconds: midnight } as const;
    const entries: GuildHistoryEntry[] = [
        { ...actor, seq: 6, eventKind: "LEAVE", actorPosition: 1, occurredAtSeconds: midnight - 1 },
        { ...actor, seq: 1, eventKind: "DONATE", actorPosition: 0, referenceId: 1, occurredAtSeconds: midnight + 1 },
        { ...actor, seq: 2, eventKind: "DUNGEON_KILL", referenceId: 10204004 },
        { ...actor, seq: 3, eventKind: "DEMOTE_DEPUTY", targetName: "Aoi" },
        { ...actor, seq: 4, eventKind: "PROMOTE_DEPUTY", targetName: "Aoi" },
        { ...actor, seq: 5, eventKind: "APPROVE_JOIN", targetName: "Aoi" },
    ];
    const lines = () => GuildHistoryUtils.rows(entries).map(row => row.date || row.text);
    const donations = () => GuildHistoryUtils.rows([2, 3].map(referenceId => ({
        ...actor, eventKind: "DONATE" as const, seq: referenceId, referenceId,
    }))).slice(1).map(row => row.text);
    assert.deepEqual(donations(), ["会长「Kai」进行了一次豪迈捐献", "会长「Kai」进行了一次无私捐献"]);
    assert.deepEqual(GuildHistoryUtils.rows([]), []);
    assert.deepEqual(lines(), [
        "1-1", "会长「Kai」批准了「Aoi」的入会申请", "会长「Kai」任命「Aoi」为副会长",
        "会长「Kai」解除了「Aoi」的副会长职务", "会长「Kai」击败了副本首领「缇芮」",
        "成员「Kai」进行了一次日常捐献", "12-31", "副会长「Kai」退出了公会",
    ]);
    assert.equal(entries[0].seq, 6, "展示层不重排模型");
    const named = GuildHistoryUtils.rows([{ ...actor, seq: 1, eventKind: "APPROVE_JOIN",
        actorName: "<b>%s&\n", targetName: "[1]\u202e" }]);
    assert.equal(named[1].text, "会长「<b>%s&\\u000a」批准了「[1]\\u202e」的入会申请");
    await installUiLocale("ja");
    assert.deepEqual(donations(), ["ギルド長の「Kai」が豪華寄付をしました", "ギルド長の「Kai」が特別寄付をしました"]);
    assert.deepEqual(lines(), [
        "1-1", "ギルド長の「Kai」が「Aoi」の加入申請を承認しました", "ギルド長の「Kai」が「Aoi」を副ギルド長に任命しました",
        "ギルド長の「Kai」が「Aoi」を副ギルド長から解任しました", "ギルド長の「Kai」がダンジョンボス「ゼーレ」を倒しました",
        "メンバーの「Kai」が通常寄付をしました", "12-31", "副ギルド長の「Kai」がギルドを脱退しました",
    ]);
    await installUiLocale();
}

/** 用未入会角色验证阶段边界、未开服等待及恢复鉴权后的区服赛程隔离。 */
function checkWorldBossCitySchedule(): void {
    const controller = new GuildWorldBossController();
    const model = GuildWorldBossModel.instance;
    const clock = GlobalClock.instance;
    const protocol = Protocol.GUILD_WORLD_BOSS_SCHEDULE;
    const initialRequests = requests.length;
    const roundStartSeconds = 1_800_028_800;
    const roundEndSeconds = roundStartSeconds + 86_400;
    const forecast: GuildWorldBossSchedule = {
        roundStartSeconds,
        roundEndSeconds,
        stage: "FORECAST",
        nextStageTime: roundStartSeconds + 28_800,
        eligible: true,
        eligibleAtSeconds: roundStartSeconds,
    };
    const notYetOpen: GuildWorldBossSchedule = {
        ...forecast,
        stage: "CHALLENGE",
        nextStageTime: roundStartSeconds + 50_400,
        eligible: false,
        eligibleAtSeconds: roundEndSeconds,
    };
    controller.configure(fixture as unknown as AccountOperations);
    controller.initialize();
    try {
        assert.equal(GuildModel.instance.snapshot?.guild, undefined, "主城赛程无需会籍");
        clock.invalidate();
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests, "时钟校准前不请求");

        clock.synchronize((roundStartSeconds + 10) * 1_000);
        controller.refreshCitySchedule();
        clock.synchronize((roundStartSeconds + 60) * 1_000);
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 1, "请求在途时合并重复刷新");
        accept(initialRequests, protocol, {}, forecast);
        assert.deepEqual(model.schedule, forecast);
        clock.synchronize((forecast.nextStageTime - 30) * 1_000);
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 1, "快照在阶段内有效");

        clock.synchronize(forecast.nextStageTime * 1_000);
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 2, "跨阶段后向服务器补读");
        controller.resetCitySchedule();
        assert.equal(model.schedule, null, "恢复鉴权时清除上一连接的赛程");
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 3, "重连后立即读取一次");
        accept(initialRequests + 1, protocol, {}, {
            ...notYetOpen, eligible: true, eligibleAtSeconds: roundStartSeconds,
        });
        assert.equal(model.schedule, null, "旧连接的迟到回包不能恢复已清空的赛程");
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 3, "迟到回包也不能解除新请求的在途状态");
        accept(initialRequests + 2, protocol, {}, notYetOpen);
        assert.deepEqual(model.schedule, notYetOpen);

        clock.synchronize(notYetOpen.nextStageTime * 1_000);
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 3, "活动开放前的阶段切换不触发查询");
        clock.synchronize(notYetOpen.eligibleAtSeconds * 1_000);
        controller.refreshCitySchedule();
        assert.equal(requests.length, initialRequests + 4, "到开放日后重新读取赛程");
        const opened = {
            ...forecast,
            roundStartSeconds: roundEndSeconds,
            roundEndSeconds: roundEndSeconds + 86_400,
            nextStageTime: roundEndSeconds + 28_800,
            eligibleAtSeconds: roundEndSeconds,
        };
        accept(initialRequests + 3, protocol, {}, opened);
        assert.deepEqual(model.schedule, opened);
    } finally {
        controller.dispose();
        clock.invalidate();
    }
}

/** 切页或应用回到后台时，Creator 可先销毁子按钮再销毁列表格。 */
function checkCellTeardown(): void {
    const approval = new GuildApprovalCell() as any;
    const approve = new Node("Approve");
    const reject = new Node("Reject");
    approval._approve = approve.addComponent(Button);
    approval._reject = reject.addComponent(Button);
    let decisions = 0;
    let otherListeners = 0;
    reject.on(Button.EventType.CLICK, () => { otherListeners++; });
    approval.onLoad();
    approval.decide = () => { decisions++; };
    reject.emit(Button.EventType.CLICK);
    assert.equal(decisions, 1, "清理前审批按钮能处理本行操作");
    approve.destroy();
    approval._approve.node = null;
    assert.doesNotThrow(() => approval.onDestroy());
    assert.equal(approval.decide, null, "销毁后释放原申请回调");
    approval.decide = () => { decisions++; };
    reject.emit(Button.EventType.CLICK);
    assert.equal(decisions, 1, "存活按钮上的公会监听也须解除");
    assert.equal(otherListeners, 2, "清理仅解除本格监听");
    assert.doesNotThrow(() => approval.onDestroy());

    const directory = new GuildListCell() as any;
    const action = new Node("Join");
    directory._action = action.addComponent(Button);
    directory.onLoad();
    directory.row = { action: () => { decisions++; } };
    action.destroy();
    directory._action.node = null;
    assert.doesNotThrow(() => directory.onDestroy());
    assert.equal(directory.row, null, "切页后释放旧目录格的加入操作");
}

/** 校验大厅真实 EXP、审批入口及公会副本的静态按钮绑定。 */
function checkApprovalEntry(): void {
    const objects = JSON.parse(readFileSync("client/assets/bundles/module/guild/prefabs/GuildView.prefab", "utf8"));
    const viewBinding = objects.find((row: any) => row._applicationDotAnchor);
    assert(viewBinding);
    const anchor = objects[viewBinding._applicationDotAnchor.__id__];
    const button = objects[viewBinding._applications.__id__];
    const dungeonButton = objects[viewBinding._dungeon.__id__];
    assert.equal(dungeonButton.__type__, "cc.Button");
    assert.deepEqual(dungeonButton._target, dungeonButton.node);
    assert.equal(objects[dungeonButton.node.__id__]._name, "DungeonEntry");
    assert.equal(anchor._active, true);
    assert.equal(anchor._parent.__id__, button.node.__id__);
    assert.equal(anchor._lpos.x, 75);
    assert.equal(anchor._lpos.y, 20);
    const transforms = anchor._components.map((ref: any) => objects[ref.__id__]);
    assert.deepEqual(transforms.map((row: any) => row.__type__), ["cc.UITransform"]);
    assert.equal(transforms[0]._contentSize.width, 25);
    assert.equal(transforms[0]._contentSize.height, 25);
    const view = new GuildView();
    const name = new Node().addComponent(Label);
    const guildLevel = new Node().addComponent(Label);
    const experience = new Node().addComponent(Label);
    const applications = new Node().addComponent(Button);
    const role = { id: "leader" };
    Object.assign(view, {
        args: { account: { snapshot: { role } } },
        _guildName: name,
        _guildLevel: guildLevel,
        _experience: experience,
        _leader: new Node().addComponent(Label),
        _memberCount: new Node().addComponent(Label),
        _notice: new Node().addComponent(Label),
        _noticeScroll: new Node().addComponent(ScrollView),
        _applications: applications,
        _editNotice: new Node().addComponent(Button),
    });
    const guild = state.guilds[0];
    const snapshot = {
        ...state,
        guild,
        members: [{ id: "leader", nickname: "会长", level: 20, leader: true }],
        applications: [{ id: "requester", nickname: "申请人", level: 20, leader: false }],
    };
    const render = Reflect.get(view, "renderHall").bind(view);
    render(guild, snapshot);
    assert.equal(guildLevel.string, "等级：Lv1");
    assert.equal(experience.string, "EXP：0/750");
    assert.equal(applications.node.active, true);
    render(guild, { ...snapshot, applications: [] });
    assert.equal(applications.node.active, true, "没有待处理申请仍保留会长入口");
    role.id = "member";
    render(guild, snapshot);
    assert.equal(applications.node.active, false);
    role.id = "leader";
    render(guild, snapshot);
    assert.equal(name.string, guild.name);
    assert.equal(applications.node.active, true);
}

/** 保存已存在的独立阵容时服务端可沿用版本，断线后仍应确认同一请求。 */
function checkDungeonFormationRecovery(): void {
    const controller = new GuildDungeonController();
    const dungeon = GuildDungeonModel.instance;
    const guild = GuildModel.instance;
    const previousGuild = guild.snapshot;
    const originalToast = GlobalUI.instance.toast;
    const queued: { request: Request; fail: (error: unknown) => void }[] = [];
    const operations: Pick<AccountOperations, "deliver"> = {
        async deliver(name, body, receive, fail): Promise<void> {
            queued.push({ request: { name, body, receive }, fail });
        },
    };
    const snapshot: GuildDungeonState = {
        guildId: "featured", version: 7, resetAtSeconds: 1_800_000_000,
        boss: { id: 1, templateId: 10204004, level: 10, star: 1, hp: 80, maxHp: 100 },
        usedAttempts: 0, remainingAttempts: 2, challengeOpen: true,
        remainingFreeAttempts: 2, purchasedAttempts: 0, remainingPurchases: 4, nextPurchaseDiamonds: 20,
        stages: [{ id: 1, templateId: 10204004, level: 10, star: 1, status: "CURRENT" }],
        battleRewards: [], killRewards: [], topDamage: [], rankRewards: [],
        formation: { version: 2, formationId: 1, slots: [{ position: 1, heroId: "same-hero" }] },
    };
    GlobalUI.instance.toast = () => {};
    try {
        guild.replace({ ...state, guild: state.guilds[0] });
        GlobalClock.instance.synchronize((snapshot.resetAtSeconds - 60) * 1000);
        controller.configure(operations as AccountOperations);
        controller.initialize();
        controller.setVisible(snapshot.guildId);
        const read = queued.shift()!.request;
        assert.equal(read.name, Protocol.GUILD_DUNGEON_INFO);
        read.receive({ version: 1, kind: "response", ok: true, name: read.name, body: snapshot });
        const saved: boolean[] = [];
        controller.saveFormation({ expectedVersion: 2, formationId: 1, slots: snapshot.formation.slots },
            success => saved.push(success));
        const first = queued.shift()!;
        assert.equal(first.request.name, Protocol.GUILD_DUNGEON_FORMATION_SAVE);
        first.fail(new SocketFailure("DISCONNECTED", "网络已断开"));
        assert.equal(controller.needsRetry, true);
        controller.refreshVisible();
        const retry = queued.shift()!.request;
        assert.deepEqual(retry.body, first.request.body);
        assert.deepEqual(saved, []);
        retry.receive({ version: 1, kind: "response", ok: true, name: retry.name, body: {
            requestId: (retry.body as FormationSaveRequest).requestId,
            formation: snapshot.formation,
        } });
        assert.deepEqual(saved, [true]);
        assert.equal(controller.busy, false);
        assert.equal(dungeon.state?.formation.version, 2);
        assert.equal(dungeon.state?.boss.hp, 80);
        assert.equal(queued.length, 0);
    } finally {
        controller.dispose();
        guild.replace(previousGuild);
        GlobalClock.instance.invalidate();
        GlobalUI.instance.toast = originalToast;
    }
}

/** 复用成员卡时恢复真实战力与职务，回收后丢弃旧成员的任免回调。 */
function checkMemberCell(): void {
    const cell = new GuildMemberCell() as any;
    const power = new Node().addComponent(Label);
    const highlight = new Node();
    const position = new Node().addComponent(Label);
    const deputyNode = new Node("DeputyButton");
    const deputyButton = deputyNode.addComponent(Button);
    const deputyLabel = new Node("DeputyLabel").addComponent(Label);
    let changes = 0;
    Object.assign(cell, { _level: new Node().addComponent(Label), _nameLabel: new Node().addComponent(Label),
        _position: position, _power: power, _selfHighlight: highlight, _face: new Node(), _border: new Node(),
        _deputyButton: deputyButton, _deputyLabel: deputyLabel });
    cell.onLoad();
    const member = { id: "member", nickname: "成员", level: 18, leader: false };
    cell.render({ ...member, power: 0 }, true, false, null);
    assert.equal(power.string, "战斗力：0");
    assert.equal(highlight.active, true);
    assert.equal(position.string, "职位：成员");
    assert.equal(deputyNode.active, false);
    cell.render({ ...member, leader: true, power: 12345 }, false, false, null);
    assert.equal(power.string, "战斗力：1.2万");
    assert.equal(highlight.active, false, "黄色表示本人，不表示会长");
    assert.equal(position.string, "职位：会长");
    cell.render({ ...member, deputy: true }, false, false, () => { changes++; });
    assert.equal(power.node.active, false);
    assert.equal(power.string, "");
    assert.equal(position.string, "职位：副会长");
    assert.equal(deputyNode.active, true);
    assert.equal(deputyLabel.string, "降为成员");
    deputyNode.emit(Button.EventType.CLICK);
    assert.equal(changes, 1);
    cell.onDisable();
    deputyNode.emit(Button.EventType.CLICK);
    assert.equal(changes, 1, "回收格子后不能提交上一名成员的任免");
    cell.render(member, false, true, () => { changes++; });
    assert.equal(deputyLabel.string, "升为副会长");
    assert.equal(deputyButton.interactable, false);
    deputyNode.emit(Button.EventType.CLICK);
    assert.equal(changes, 1, "等待任免回包期间忽略迟到点击");
    deputyNode.destroy();
    deputyButton.node = null;
    assert.doesNotThrow(() => cell.onDestroy());
}

/** 确认三个字段打开同一子窗，OK 只回填草稿，查找和建会各自显式发起。 */
async function checkTextDrafts(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const owner = new Node("Guild").addComponent(GuildView);
    const form = new Node("Create").addComponent(GuildCreateView);
    const nameLabel = new Node().addComponent(Label);
    const descriptionLabel = new Node().addComponent(Label);
    const query = new Node().addComponent(Label);
    const controller = GuildController.instance;
    const ui = GlobalUI.instance;
    const opened: TextInputOpenArgs[] = [];
    const creates: Array<Extract<GuildChange, { action: "CREATE" }>> = [];
    const searches: Array<[string, number]> = [];
    const originals = {
        child: ui.openChild,
        sprite: GlobalRes.setSprite,
        change: controller.change,
        list: controller.list,
    };
    GuildModel.instance.replace(state);
    const account = new AccountModel();
    account.replace({ busy: false, error: "", role: { id: "editor", nickname: "冒险者", level: 18, gold: 0, diamonds: 492 } });
    form.configure(owner, account);
    Object.assign(form, {
        _nameLabel: nameLabel, _descriptionLabel: descriptionLabel, _editName: new Node().addComponent(Button),
        _editDescription: new Node().addComponent(Button), _cost: new Node().addComponent(Label),
        _confirm: new Node().addComponent(Button), _badge: { node: new Node() },
    });
    Object.assign(owner, { _query: query, _searchPanel: new Node(), _searchList: new Node().addComponent(ScrollView) });
    ui.openChild = ((source: GuildView, view: typeof TextInputView, args: TextInputOpenArgs) => {
        assert.equal(source, owner);
        assert.equal(view, TextInputView);
        opened.push(args);
        return Promise.resolve();
    }) as typeof ui.openChild;
    GlobalRes.setSprite = () => {};
    controller.change = command => {
        assert(command.action === "CREATE");
        creates.push(command);
    };
    controller.list = (queryText, page) => { searches.push([queryText, page]); };
    try {
        Reflect.get(form, "render").call(form);
        assert.equal(nameLabel.string, "请输入公会名称");
        assert.match(descriptionLabel.string, /欢迎各位冒险家/);
        Reflect.get(form, "editText").call(form, "name");
        assert.equal(opened[0].initialValue, "");
        assert.equal(opened[0].maxLength, 64);
        opened[0].onConfirm(" 远征小队 ");
        assert.equal(nameLabel.string, "远征小队");
        assert.equal(creates.length, 0);
        Reflect.get(form, "submit").call(form);
        assert.equal(creates[0].description, "", "未编辑的默认宣言仅用于展示");

        Reflect.get(form, "editText").call(form, "description");
        assert.equal(opened[1].initialValue, descriptionLabel.string);
        assert.equal(opened[1].maxLength, 301);
        assert.equal(creates.length, 1);
        opened[1].onConfirm("一起闯关");
        assert.equal(descriptionLabel.string, "一起闯关");
        assert.equal(creates.length, 1, "确认宣言不会触发创建");
        Reflect.get(form, "submit").call(form);
        assert.equal(creates[1].description, "一起闯关");

        Reflect.get(owner, "editQuery").call(owner);
        assert.equal(opened[2].maxLength, 64);
        opened[2].onConfirm(" 星火 ");
        assert.equal(query.string, "星火");
        assert.deepEqual(searches, []);
        Reflect.get(owner, "search").call(owner);
        assert.deepEqual(searches, [["星火", 1]]);

        Reflect.get(owner, "editQuery").call(owner);
        assert.equal(opened[3].initialValue, "星火");
        (Reflect.get(owner, "_searchPanel") as Node).destroy();
        opened[3].onConfirm("迟到内容");
        assert.equal(query.string, "星火");
    } finally {
        ui.openChild = originals.child;
        GlobalRes.setSprite = originals.sprite;
        controller.change = originals.change;
        controller.list = originals.list;
        GuildModel.instance.replace(null);
    }
}

/** 核对无字底图与可随语种更新的单行文字分别挂载，保留原按钮与点击区域。 */
function checkLocalizedArt(): void {
    const pages: Record<string, Record<string, string>> = {
        GuildView: {
            MemberButton: "guild.member",
            EntrySkill: "guild.technology",
            EntryShop: "guild.entryShop",
            DungeonEntry: "guild.dungeon",
            EntryDonate: "guild.donate",
            EntryBoss: "guild.entryWorldBoss",
            EntryRank: "guild.entryRanking",
            EntryGvg: "guild.war",
        },
        GuildRankingView: { OwnRankRibbon: "guild.ownRankCaption" },
        GuildDungeonView: {
            RankRewardsButton: "guild.dungeonRankRewardsEntry",
            RankingDetailsButton: "guild.dungeonRankingDetailsEntry",
        },
        GuildWorldBossView: {
            HistoryButton: "guild.worldBossHistoryEntry",
            RewardsButton: "guild.worldBossRewardsEntry",
        },
        GuildWarView: { ChestButton: "guild.warChest" },
    };
    for (const [page, keys] of Object.entries(pages)) {
        const objects = JSON.parse(readFileSync(`client/assets/bundles/module/guild/prefabs/${page}.prefab`, "utf8"));
        for (const [name, key] of Object.entries(keys)) {
            const art = objects.find((entry: any) => entry.__type__ === "cc.Node" && entry._name === name);
            const components = art._components.map((ref: any) => objects[ref.__id__]);
            assert(components.some((entry: any) => entry.__type__ === "cc.Sprite" && entry._spriteFrame), key);
            assert(!components.some((entry: any) => entry.pathTemplate || entry.__type__ === "cc.Label"), key);
            if (name !== "OwnRankRibbon") {
                const button = components.find((entry: any) => entry.__type__ === "cc.Button");
                assert.deepEqual(button._target, button.node, key);
            }
            const labelNode = art._children.map((ref: any) => objects[ref.__id__]).find((child: any) =>
                child._components.some((ref: any) => objects[ref.__id__].langKey === key));
            assert(labelNode, key);
            const children = labelNode._components.map((ref: any) => objects[ref.__id__]);
            const label = children.find((entry: any) => entry.__type__ === "cc.Label");
            assert.equal(label._overflow, 2, key);
            assert.equal(label._enableWrapText, false, key);
            assert.equal(label._enableOutline, true, key);
            assert.equal(children.find((entry: any) => entry.langKey === key).shrink, true, key);
        }
    }
}

/** 保留捐献文字与进度条、科技属性与下一图标之间的安全间距。 */
function checkGuildLayout(): void {
    function edge(page: string): (name: string) => { left: number; right: number } {
        const objects = JSON.parse(readFileSync(`client/assets/bundles/module/guild/prefabs/${page}.prefab`, "utf8"));
        return name => {
            const node = objects.find((entry: any) => entry.__type__ === "cc.Node" && entry._name === name);
            const size = node._components.map((ref: any) => objects[ref.__id__])
                .find((entry: any) => entry.__type__ === "cc.UITransform")._contentSize;
            return { left: node._lpos.x - size.width / 2, right: node._lpos.x + size.width / 2 };
        };
    }
    const donation = edge("GuildDonationView");
    assert(donation("DailyProgressBackdrop").left - donation("DailyTotalText").right >= 10);
    const tech = edge("GuildTechnologyView");
    for (const index of [1, 2, 4, 5]) {
        assert(tech(`BonusIcon${index + 1}`).left - tech(`BonusLabel${index}`).right >= 10);
    }
}

checkLocalizedArt();
checkGuildLayout();
checkCellTeardown();
checkApprovalEntry();
checkDungeonFormationRecovery();
checkMemberCell();
const controller = GuildController.instance;
const account = new AccountModel();
controller.configure(fixture as unknown as AccountOperations, account);
controller.initialize();
try {
    controller.setVisible(true);
    accept(0, Protocol.GUILD_LIST, { query: "", page: 1 }, state);
    controller.list(" 星火 ", 1);
    accept(1, Protocol.GUILD_LIST, { query: "星火", page: 1 }, state);
    controller.change({ action: "APPLY", guildId: "featured" });
    controller.change({ action: "APPLY", guildId: "featured" });
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    const applied = { ...state, guilds: [], appliedGuildIds: ["featured"] };
    accept(2, Protocol.GUILD_CHANGE, { action: "APPLY", guildId: "featured" }, applied);
    assert.deepEqual(GuildModel.instance.snapshot?.guilds, state.guilds, "申请回包不应把目录切回默认搜索");
    assert.deepEqual(GuildModel.instance.snapshot?.appliedGuildIds, ["featured"]);
    accept(3, Protocol.GUILD_LIST, { query: "星火", page: 1 }, { ...applied, guilds: state.guilds });
    assert.equal(requests.length, 4, "多次变化合并成一份搜索请求");
    // 旧查询仍在途时离开公会，前台鉴权和迟到回包都无需替已关闭的页面再请求。
    controller.list("近卫", 1);
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    controller.setVisible(false);
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    controller.refreshRoleState(true, false);
    accept(4, Protocol.GUILD_LIST, { query: "近卫", page: 1 }, { ...state, guilds: [] });
    assert.equal(requests.length, 5, "关闭后的实时通知、鉴权刷新和迟到回包不再读取目录");
    controller.setVisible(true);
    accept(5, Protocol.GUILD_LIST, { query: "", page: 1 }, state);
    assert.deepEqual(GuildModel.instance.snapshot?.guilds, state.guilds, "再次进入时读取最新的推荐目录");
    controller.resetSession();
    assert.equal(GuildModel.instance.snapshot, null, "换号后清理旧公会资料");

    // 新会话先确认角色公会身份，准备底栏前保持静默。
    const guild = state.guilds[0];
    const role = { id: "leader", nickname: "会长", level: 20, gold: 0, diamonds: 0, guildName: guild.name };
    account.replace({ busy: false, role, error: "" });
    controller.refreshRoleState(false, true);
    assert.equal(requests.length, 6);
    controller.setHomeReady(true);
    controller.setHomeReady(true);
    assert.equal(requests.length, 7, "主城首次就绪只读取一次当前公会");
    const guildQuery = { query: "", page: 1 };
    const memberState = {
        ...state,
        guild,
        guilds: [],
        members: [{ id: role.id, nickname: role.nickname, level: role.level, leader: true }],
    };
    const pendingState = {
        ...memberState,
        applications: [{ id: "requester", nickname: "申请人", level: 20, leader: false }],
    };
    const dots = GlobalRedDot.instance;
    accept(6, Protocol.GUILD_LIST, guildQuery, memberState);
    assert.equal(dots.isVisible(GameRedDotKey.GUILD), false);
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    accept(7, Protocol.GUILD_LIST, guildQuery, pendingState);
    assert.equal(dots.isVisible(GameRedDotKey.GUILD), true, "大厅关闭时仍汇总新申请到公会底栏");
    controller.refreshRoleState(true, false);
    accept(8, Protocol.GUILD_LIST, guildQuery, memberState);
    assert.equal(dots.isVisible(GameRedDotKey.GUILD), false, "重连后用最新名单熄灭红点");
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    account.replace({ busy: false, role: { ...role, guildName: "" }, error: "" });
    controller.refreshRoleState(false, true);
    controller.onNotify(Protocol.GUILD_UPDATED, {});
    accept(9, Protocol.GUILD_LIST, guildQuery, pendingState);
    assert.equal(dots.isVisible(GameRedDotKey.GUILD), false, "离开公会后旧名单不恢复提醒");
    assert.equal(requests.length, 10, "未入会时不会后台读取目录");
    controller.resetSession();
    assert.equal(GuildModel.instance.snapshot, null);
} finally {
    controller.dispose();
}

checkWorldBossCitySchedule();
checkHistoryRequests();
void checkHistoryRows().then(checkTextDrafts).then(() => {
    console.log("公会客户端历史双语、输入草稿、搜索、申请互斥、区服赛程及生命周期回归通过");
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
