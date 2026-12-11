/** 邮件、好友和聊天使用实际 Prefab 的状态配置与四语资产，离线验证显示和操作边界。 */
import { FriendView } from "../assets/scripts/features/friend/ui/FriendView";
import { MailView } from "../assets/scripts/features/mail/ui/MailView";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node } from "cc";
import { installUiLocale } from "./LocalizedUiFixture";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../assets/scripts/kernel/framework/ui/UITabGroup";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { MailDetailView } from "../assets/scripts/features/mail/ui/MailDetailView";
import { MailModel } from "../assets/scripts/features/mail/MailModel";
import { FriendSearchView } from "../assets/scripts/features/friend/ui/FriendSearchView";
import { FriendModel } from "../assets/scripts/features/friend/FriendModel";
import { FriendController } from "../assets/scripts/features/friend/FriendController";
import type { FriendEntry } from "../assets/scripts/features/friend/data/FriendData";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import type { RewardStripItemData } from "../assets/scripts/features/common/data/CommonComponentData";
import { ChatWorldCell } from "../assets/scripts/features/chat/ui/ChatWorldCell";
import { ChatWorldView } from "../assets/scripts/features/chat/ui/ChatWorldView";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

type Ref = { __id__: number };

/** 从实际宿主配置恢复节点共享关系，核对状态选择后的活动节点。 */
function prefabState(module: string, page: string, property: string): UIStateSwitch {
    const raw = prefab(module, page);
    const owner = raw.find(component => component[property]);
    const serialized = raw[owner[property].__id__];
    const nodes = new Map<number, Node>();
    const state = new Node("State").addComponent(UIStateSwitch);
    state.configure(serialized.states.map((item: { state: string; nodes: Ref[] }) => ({
        state: item.state,
        nodes: item.nodes.map(({ __id__ }) => {
            if (!nodes.has(__id__)) {
                nodes.set(__id__, new Node(raw[__id__]._name));
            }
            return nodes.get(__id__)!;
        }),
    })), serialized.initialState);
    return state;
}

function prefab(module: string, page: string) {
    return JSON.parse(readFileSync("client/assets/bundles/module/" + module + "/prefabs/" + page + ".prefab", "utf8"));
}

/** 邮件、好友及聊天按钮保证文字框处于实际底图内缘，同时保留超长缩字。 */
function checkCaptionInsets(): string[] {
    const targets = [
        ["mail", "MailView", "DeleteReadButton", "ButtonLabel"],
        ["mail", "MailView", "ClaimAllButton", "ButtonLabel"],
        ["friend", "FriendView", "RemoveModeButton", "RemoveModeButtonLabel"],
        ["chat", "ChatWorldView", "CrossServerTab", "Label"],
        ["chat", "ChatWorldView", "MessageInput", "Text"],
        ["chat", "ChatWorldView", "MessageInput", "Placeholder"],
    ];
    const keys: string[] = [];
    for (const [module, view, parentName, captionName] of targets) {
        const data = prefab(module, view);
        const parent = data.find(node => node.__type__ === "cc.Node" && node._name === parentName);
        const caption = parent._children.map(({ __id__ }: Ref) => data[__id__]).find(node => node._name === captionName);
        const components = (node: typeof parent) => node._components.map(({ __id__ }: Ref) => data[__id__]);
        const button = components(parent).find(c => c.__type__ === "cc.UITransform");
        const text = components(caption).find(c => c.__type__ === "cc.UITransform");
        const label = components(caption).find(c => c.__type__ === "cc.Label");
        const buttonLeft = -button._anchorPoint.x * button._contentSize.width;
        const textLeft = caption._lpos.x - text._anchorPoint.x * text._contentSize.width;
        assert(textLeft - buttonLeft >= 14 && buttonLeft + button._contentSize.width - textLeft - text._contentSize.width >= 14,
            parentName + "/" + captionName + " 两侧留白至少 14 像素");
        assert.equal(label._overflow, 2);
        assert.equal(label._enableWrapText, false);
        if (parentName === "CrossServerTab") {
            assert(text._contentSize.height >= label._lineHeight, "跨服标签保持单行和足够行高");
            for (const name of ["Unread", "ChannelLock"]) {
                const mark = parent._children.map(({ __id__ }: Ref) => data[__id__]).find(node => node._name === name);
                const markBox = components(mark).find(c => c.__type__ === "cc.UITransform");
                assert(textLeft + text._contentSize.width <= mark._lpos.x - markBox._anchorPoint.x * markBox._contentSize.width,
                    "跨服标签避开 " + name);
            }
        }
        const localized = components(caption).find(c => c.langKey);
        if (localized) {
            assert.equal(localized.shrink, true);
            keys.push(localized.langKey);
        }
    }
    return keys;
}

/** 主窗口区分首包、收到空快照与有效数据，好友四个空页签保持各自文案。 */
function emptyLists(): void {
    const mail = new MailView();
    const inbox = prefabState("mail", "MailView", "inboxState");
    const rows = { list: { setData() {} } };
    Object.assign(mail, { list: rows, inboxState: inbox, deleteReadButton: new Button(), claimAllButton: new Button() });
    mail["paint"]();
    assert.equal(inbox.currentState, "loading");
    MailModel.instance.update({ entries: [] });
    mail["paint"]();
    assert.equal(inbox.currentState, "empty");
    MailModel.instance.reset();

    const friends = new FriendView();
    const state = prefabState("friend", "FriendView", "listState");
    const text = new Label();
    const button = () => new Node("Button").addComponent(Button);
    Object.assign(friends, { rows, listState: state, emptyLabel: text, count: new Label(), friendship: new Label(),
        friendshipBar: new Node(), dots: [{ setVisible() {} }, { setVisible() {} }], removeButton: button(),
        removeLabel: new Label(), searchButton: button(), bulkButton: button(), bulkLabel: new Label() });
    FriendModel.instance.setState({ resetAt: 0, sendLimit: 0, sentToday: 0, friendship: 0,
        friendLimit: 20, blockLimit: 10, friends: [], gifts: [], applications: [], blocked: [] });
    for (const tab of ["friends", "gifts", "applications", "blocked"] as const) {
        friends["tab"] = tab;
        friends["render"]();
        assert.equal(state.currentState, "empty");
        assert.equal(text.string, GlobalI18n.instance.t("friend.empty." + tab));
    }
    FriendModel.instance.setState(null);
}

/** 模拟同一封邮件读取、领取和删除状态；回包原文及模板参数经过正式展示入口。 */
function mailStates(): void {
    const state = prefabState("mail", "MailDetailView", "actionState");
    const model = MailModel.instance;
    const entry = { id: "mail-fixture", title: "公告 [1] <A>", createdAt: 0, read: true, claimed: false, hasAttachments: true };
    const detail = { id: entry.id, content: "原文 %s / Alice", attachments: [{ itemId: 905322, quantity: 2 }] };
    const subject = new Label();
    const body = new Label();
    let rewards: readonly RewardStripItemData[] = [];
    const view = new MailDetailView();
    Object.assign(view, { currentId: entry.id, subject, body, age: new Label(), actionState: state,
        bodyScroll: { scrollToTop() {} }, envelope: {}, envelopes: [], claimButton: new Button(), deleteButton: new Button(),
        attachments: { configure(items: RewardStripItemData[]) { rewards = items; } } });
    try {
        model.update({ entries: [entry] });
        view["paint"]();
        assert.equal(state.currentState, "loading");
        model.update({ entries: [entry] }, detail);
        view["paint"]();
        assert.equal(subject.string, entry.title);
        assert.equal(body.string, detail.content);
        assert.equal(state.currentState, "claimable");
        assert.deepEqual(rewards, [{ itemId: 905322, quantity: 2, muted: false, badgeKey: undefined }]);
        model.update({ entries: [{ ...entry, claimed: true, titleLangId: 72014, templateParams: ["7"] }] },
            { ...detail, contentLangId: 75618, templateParams: ["7"] });
        view["paint"]();
        assert.equal(subject.string, GlobalI18n.instance.t(72014, "7"));
        assert.equal(body.string, GlobalI18n.instance.t(75618, "7"));
        assert.equal(state.currentState, "claimed");
        assert.deepEqual(rewards, [{ itemId: 905322, quantity: 2, muted: true, badgeKey: "mail.claimed" }]);
        const claimed = state.states.find(item => item.state === "claimed")!;
        assert.deepEqual(claimed.nodes.filter(node => node.active).map(node => node.name), ["DeleteButton", "AttachmentScroll"]);
        model.update({ entries: [{ ...entry, hasAttachments: false, claimed: true }] }, { ...detail, attachments: [] });
        view["paint"]();
        assert.equal(state.currentState, "deletable");
        assert.equal(rewards.length, 0);
        view.onClose();
    } finally {
        model.reset();
    }
}

/** 查询在途、推荐为空、关键词无结果及旧回包晚到均使用真实控制器和同一行列表。 */
async function friendSearch(): Promise<void> {
    const controller = FriendController.instance;
    const state = prefabState("friend", "FriendSearchView", "listState");
    let rows: readonly FriendEntry[] = [];
    const view = new FriendSearchView();
    Object.assign(view, { listState: state, count: new Label(),
        rows: { list: { setData(entries: FriendEntry[]) { rows = entries; } } } });
    const pending = new Map<string, (entries: FriendEntry[]) => void>();
    controller.configure({ deliver: (name, body, receive) => new Promise<void>(resolve => {
        if (name === Protocol.FRIEND_SEARCH) {
            const query = (body as { query: string }).query;
            pending.set(query, entries => {
                receive({ version: 1, kind: "response", name, ok: true, body: { query, entries } });
                resolve();
            });
        } else {
            resolve();
        }
    }) } as AccountOperations, () => {});
    controller.initialize();
    controller.setHomeReady(true);
    try {
        const player = { roleId: "raw-player", name: "夢 & Rina" } as FriendEntry;
        controller.search("");
        view["render"]();
        assert.equal(state.currentState, "loading");
        pending.get("")!([]);
        await Promise.resolve();
        view["render"]();
        assert.equal(state.currentState, "emptyRecommend");
        controller.search("old");
        controller.search("new");
        pending.get("new")!([]);
        pending.get("old")!([player]);
        await Promise.resolve();
        view["render"]();
        assert.equal(state.currentState, "emptySearch");
        assert.equal(rows.length, 0);
        controller.search(player.name);
        pending.get(player.name)!([player]);
        await Promise.resolve();
        view["render"]();
        assert.equal(state.currentState, "list");
        assert.equal(rows[0].name, player.name);
        controller.search("after-close");
        controller.closeSearch();
        pending.get("after-close")!([player]);
        await Promise.resolve();
        assert.equal(FriendModel.instance.searchResult, null);
    } finally {
        controller.dispose();
    }
}

/** 检查真实页签序列和等级规则，确认被锁入口只提示一次并保留原频道。 */
function chatTabs(): void {
    const raw = prefab("chat", "ChatWorldView");
    const serialized = raw.find(component => Array.isArray(component.tabs));
    const group = new Node("Channels").addComponent(UITabGroup);
    const tabs = serialized.tabs.map((item: { key: string; lockNode: Ref | null }) => {
        const node = new Node(item.key);
        const button = node.addComponent(Button);
        node.addComponent(UIButton)["onEnable"]();
        return { key: item.key, button, lockNode: item.lockNode ? new Node(raw[item.lockNode.__id__]._name) : null };
    });
    group.configure(tabs, "world");
    group["onEnable"]();
    const view = new ChatWorldView();
    Object.assign(view, { tabs: group, args: { account: { snapshot: { role: { level: 10 } } } } });
    const store = ProjectConfigStore.instance;
    const previous = store.getConfig;
    try {
        store.getConfig = ((_table, key) => ({ level: key === "main_chat_cross_share" ? 20 : 1 })) as typeof previous;
        view["refreshLocks"]();
        const cross = tabs.find(tab => tab.key === "cross")!;
        assert.ok(cross.lockNode.active);
        let locked = 0;
        let changed = 0;
        group.onLockedClick = () => { locked++; };
        group.onChange(() => { changed++; });
        cross.button.node.emit(Button.EventType.CLICK);
        assert.equal(locked, 1);
        assert.equal(group.selectedKey, "world");
        assert.equal(changed, 0);
        tabs.find(tab => tab.key === "private")!.button.node.emit(Button.EventType.CLICK);
        assert.equal(group.selectedKey, "private");
        assert.equal(changed, 1);
        assert.equal(ChatWorldCell.messageText("<外语&player>#2#"), '&lt;外语&amp;player&gt;<img src="emoji2" width=25 height=25/>');
    } finally {
        store.getConfig = previous;
        group["onDisable"]();
    }
}

/** 按四种实际语言包复验相同邮件、好友搜索和锁定频道。 */
export async function checkSocialUi(): Promise<void> {
    const keys = checkCaptionInsets();
    for (const [locale, title] of [["zh-Hans", "邮件"], ["zh-Hant", "郵件"], ["en", "Mail"], ["ja", "メール"]]) {
        await installUiLocale(locale);
        assert.equal(GlobalI18n.instance.t("mail.title"), title);
        if (locale === "ja") {
            assert.equal(GlobalI18n.instance.t("chat.cross"), "クロス");
            assert.equal(GlobalI18n.instance.t("chat.global"), "全サバ");
        }
        for (const key of keys) {
            assert(GlobalI18n.instance.text(key), locale + " 缺少 " + key);
        }
        emptyLists();
        mailStates();
    }
    await friendSearch();
    chatTabs();
    await installUiLocale();
    console.log("PASS 邮件四语原文、模板和附件状态，好友搜索状态与迟到回包，聊天锁定页签及玩家原文");
}
