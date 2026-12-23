/** 使用真实配置及引擎替身检查契约任务、VIP 权益和关闭清理，无需登录或写入角色。 */
import type { VipBenefitDisplay, VipTaskDisplay } from "../assets/scripts/features/vip/data/VipViewData";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { mock } from "node:test";
import { Button, Label, Mask, Node, Prefab, RichText, Sprite, UITransform } from "cc";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { RewardStrip } from "../assets/scripts/features/common/ui/RewardStrip";
import { installUiLocale } from "./LocalizedUiFixture";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { VipController } from "../assets/scripts/features/vip/VipController";
import { VipModel } from "../assets/scripts/features/vip/VipModel";
import { VipBenefitCell } from "../assets/scripts/features/vip/ui/VipBenefitCell";
import { VipBenefitsView } from "../assets/scripts/features/vip/ui/VipBenefitsView";
import { VipTaskCell } from "../assets/scripts/features/vip/ui/VipTaskCell";
import { VipView } from "../assets/scripts/features/vip/ui/VipView";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { RedDotFixture } from "./RedDotFixture";
import { VipEvent } from "../assets/scripts/features/vip/utils/VipEvent";

/** 隔离窗口的内容节点，保留真实开关与复用事件，只拦截引擎滚动布局。 */
function scrollFixture<T>(root: Node) {
    const scroll = root.addComponent(SuperScroll);
    const content = new Node("Content");
    const list = content.addComponent(SuperContent);
    let data: readonly T[] = [];
    content.parent = root;
    scroll.content = content;
    scroll.toStart = () => {};
    list.setData = rows => { data = rows as readonly T[]; };
    return { scroll, content, data: () => data };
}

/** 用真实公共状态组件恢复 Prefab 上的状态表。 */
function stateFixture(states: Record<string, Node[]>): UIStateSwitch {
    const state = new Node().addComponent(UIStateSwitch);
    state.configure(Object.entries(states).map(([key, nodes]) => ({ state: key, nodes })));
    return state;
}

/** 用真实事件方法构造最小任务页和复用行，数据与操作走生产接口。 */
function taskFixture() {
    const root = new Node("VipPage");
    const page = root.addComponent(VipView);
    const list = scrollFixture<VipTaskDisplay>(root);
    const bindings = {
        panel: root.addComponent(UITransform),
        levelLabel: new Node().addComponent(Label),
        progressLabel: new Node().addComponent(Label),
        progressFill: new Node().addComponent(Sprite),
        statusLabel: new Node().addComponent(Label),
        portraitUnlock: new Node().addComponent(Label),
        portraitArtwork: new Node("PortraitArtwork"),
        skillIcon: new Node("SkillIcon"),
        skillArtwork: new Node("SkillArtwork"),
        portraitSlots: Array.from({ length: 5 }, () => new Node()),
        previousPortrait: new Node().addComponent(Button),
        nextPortrait: new Node().addComponent(Button),
        benefitsButton: new Node().addComponent(Button),
        fetterPowerButton: new Node().addComponent(Button),
        privilegeHint: new Node().addComponent(Label),
        privilegeBadge: new Node("PrivilegeBadge"),
        backButton: new Node().addComponent(Button),
        taskPanel: new Node(),
        tasks: list.scroll,
    };
    bindings.panel.width = 640;
    bindings.panel.height = 1100;
    bindings.portraitArtwork.addComponent(Label);
    bindings.skillArtwork.addComponent(Label);
    const portraitArtwork = bindings.portraitArtwork.addComponent(I18nText);
    const skillArtwork = bindings.skillArtwork.addComponent(I18nText);
    Reflect.get(portraitArtwork, "onLoad").call(portraitArtwork);
    Reflect.get(skillArtwork, "onLoad").call(skillArtwork);
    Object.assign(page, bindings, {
        portraitArtwork, skillArtwork,
        portraitSelection: stateFixture(Object.fromEntries(bindings.portraitSlots.map((slot, index) =>
            [String(10101 + index * 100), [slot]]))),
        portraitNavigation: stateFixture({ first: [bindings.nextPortrait.node],
            middle: [bindings.previousPortrait.node, bindings.nextPortrait.node], last: [bindings.previousPortrait.node] }),
        taskState: stateFixture({ tasks: [bindings.taskPanel], status: [bindings.statusLabel.node] }),
        privilegeState: stateFixture({ preview: [bindings.privilegeBadge, bindings.privilegeHint.node], hidden: [] }),
    });
    return { page, bindings, list, portraitArtwork, skillArtwork };
}

/** 任务卡的少量引擎引用，模拟 Prefab 完成字段恢复后的 onLoad 时点。 */
function taskCell(withReminder = true) {
    const node = new Node("TaskCell");
    const cell = new VipTaskCell();
    const reminderAnchor = withReminder ? new Node("ClaimReminderAnchor") : null;
    if (reminderAnchor) {
        reminderAnchor.parent = node;
        reminderAnchor.addComponent(UITransform).setContentSize(18, 18);
    }
    const bindings = {
        node,
        title: new Node().addComponent(RichText),
        rewards: new Node().addComponent(RewardStrip),
        actionButton: new Node().addComponent(Button),
        actionText: new Node().addComponent(Label),
        status: new Node().addComponent(Label),
        reminderAnchor,
    };
    const actionControl = bindings.actionButton.node.addComponent(UIButton);
    actionControl.throttleMs = 0;
    Reflect.get(actionControl, "onLoad").call(actionControl);
    Reflect.get(actionControl, "onEnable").call(actionControl);
    const reward = { items: [] as readonly { itemId: number; quantity: number }[], open: undefined as (() => void) | undefined };
    bindings.rewards.configure = (items, click) => {
        reward.items = items;
        reward.open = click ? () => click(items[0]) : undefined;
    };
    Object.assign(cell, bindings, {
        actionState: stateFixture({ action: [bindings.actionButton.node], status: [bindings.status.node], quiet: [] }),
    });
    Reflect.get(cell, "onLoad").call(cell);
    return { cell, bindings, actionControl, reward };
}

/** 核对卡片纯文字断言，具体颜色另由原任务标签检查。 */
function plain(text: string): string {
    return text.replace(/<[^>]*>/g, "");
}

/** 验证女神预览、特权公告、等级任务、领取以及服务端快照驱动的红点。 */
async function checkTasks(): Promise<void> {
    const fixture = taskFixture();
    const { page, bindings, list, portraitArtwork, skillArtwork } = fixture;
    const { cell, bindings: taskBindings, actionControl, reward } = taskCell();
    const missing = taskCell(false);
    const restoreRedDot = RedDotFixture.stubLoad();
    const jumps: string[] = [];
    const claims: number[] = [];
    const shown: Array<{ owner: object; view: object }> = [];

    const portraits: string[] = [];
    const artwork = new Map<Node, unknown>();
    const originalOpen = GlobalUI.instance.openChild;
    const originalSpine = BattleSpineService.instance.mountNamedSpine;
    const originalClaim = VipController.instance.claim;
    let busy = false;
    const busyGetter = mock.getter(VipController.instance, "busy", () => busy);
    const originalSprite = GlobalRes.setSprite;
    const account = new AccountModel();
    const applicationDots = new ApplicationRedDots(account);
    GlobalUI.instance.openChild = async (owner, view) => {
        shown.push({ owner, view });
        return null!;
    };
    BattleSpineService.instance.mountNamedSpine = (_host, name, clip) => {
        assert.equal(clip, "stand");
        portraits.push(name);
    };
    VipController.instance.claim = id => { claims.push(id); };
    GlobalRes.setSprite = (node, source) => {
        if (node) {
            artwork.set(node, source);
        }
    };
    list.content.parent = page.node;
    Object.defineProperty(portraitArtwork, "enabledInHierarchy", { value: true });
    Object.defineProperty(skillArtwork, "enabledInHierarchy", { value: true });
    Reflect.get(portraitArtwork, "onEnable").call(portraitArtwork);
    Reflect.get(skillArtwork, "onEnable").call(skillArtwork);
    try {
        VipModel.instance.update({ level: 0, tasks: [
            { id: 100100, target: 3, progress: 3, claimed: false },
            { id: 100200, target: 5, progress: 2, claimed: false },
            { id: 100300, target: 1, progress: 1, claimed: true },
            { id: 100400, target: 2, claimed: false },
        ] });
        page.runOpen({ openFeature: id => { jumps.push(id); return true; } });
        assert.equal(bindings.levelLabel.string, "VIP 0");
        assert.equal(bindings.taskPanel.active, true);
        assert.equal(bindings.progressFill.fillRange, 0.25);
        assert.equal(bindings.progressLabel.string, "1/4");
        assert.equal(bindings.portraitUnlock.string, "VIP 1 解锁");
        assert.equal(bindings.portraitArtwork.getComponent(Label)!.string, GlobalI18n.instance.t("vip.portrait.10101"));
        assert.equal(artwork.get(bindings.skillIcon), "icons/skill/fetters_skill_200010001");
        assert.equal(bindings.skillArtwork.getComponent(Label)!.string, GlobalI18n.instance.t("vip.skillArtwork.10101"));
        assert.equal(bindings.privilegeHint.string, "预览：解锁2倍战斗速度");
        assert.equal(bindings.privilegeBadge.active, true);
        assert.deepEqual(portraits, ["10101"]);
        bindings.nextPortrait.node.emit(Button.EventType.CLICK);
        assert.equal(bindings.portraitUnlock.string, "VIP 6 解锁");
        assert.equal(bindings.portraitArtwork.getComponent(Label)!.string, GlobalI18n.instance.t("vip.portrait.10201"));
        assert.equal(artwork.get(bindings.skillIcon), "icons/skill/fetters_skill_200020001");
        assert.equal(bindings.skillArtwork.getComponent(Label)!.string, GlobalI18n.instance.t("vip.skillArtwork.10201"));
        assert.deepEqual(portraits, ["10101", "10201"]);

        const cards = list.data();
        assert.equal(cards.length, 4);
        assert.match(plain(cards[0].description), /通关主线3关.*3\/3/);
        assert.match(cards[0].description, /<color=#159400>3<\/color>/);
        assert.deepEqual(cards[0].reward, { itemId: 900002, quantity: 20 });
        assert.equal(cards[2].status, "已领取");
        assert.equal(cards[3].status, "玩法尚未接入");
        assert(!cards[3].description.includes("0/2"));
        assert.equal(cards[3].actionText, "");

        const cellNode = taskBindings.node;
        cellNode.getComponent = () => cell;
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, cards[0]);
        assert.deepEqual(reward.items, [cards[0].reward]);
        assert.equal(typeof reward.open, "function");
        await Promise.resolve();
        const anchor = taskBindings.reminderAnchor!;
        const dot = anchor.getChildByName("RedDot")!;
        assert.equal(dot.active, true);
        assert.equal((dot.getComponent(UITransform) as UITransform).width, 18);
        Reflect.get(cell, "onDisable").call(cell);
        assert.equal(dot.active, false, "任务格离开视口后隐藏提醒");
        Reflect.get(cell, "onEnable").call(cell);
        assert.equal(anchor.getChildByName("RedDot"), dot, "同一个任务格复用原红点实例");
        assert.equal(dot.active, true);
        actionControl.throttleMs = 300;
        taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        assert.deepEqual(claims, [100100], "重复点击被节流");
        actionControl.throttleMs = 0;
        busy = true;
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, cards[0]);
        assert.equal(taskBindings.actionButton.interactable, false);
        busy = false;
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, cards[1]);
        taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        assert.deepEqual(jumps, ["battle"]);
        assert.equal(dot.active, false);
        missing.bindings.node.getComponent = () => missing.cell;
        list.content.emit(SuperContent.RENDER_ITEM, missing.bindings.node, cards[0]);
        missing.bindings.actionButton.node.emit(Button.EventType.CLICK);
        assert.deepEqual(claims, [100100, 100100], "缺少辅助红点时仍可绑定当前领奖操作");
        bindings.benefitsButton.node.emit(Button.EventType.CLICK);
        assert.deepEqual(shown, [{ owner: page, view: VipBenefitsView }]);
        bindings.fetterPowerButton.node.emit(Button.EventType.CLICK);
        assert.deepEqual(jumps, ["battle", "main_fetter"], "VIP0 可打开女神只读总览");
        assert.equal(shown.length, 1);

        const role = { id: "vip-tier", nickname: "契约任务测试", level: 24, gold: 0, diamonds: 0 };
        account.replace({ busy: false, error: "", role });
        const unfinished = [
            { id: 100900, target: 70, progress: 69, claimed: false },
            { id: 101000, target: 25, progress: 24, claimed: false },
            { id: 101100, target: 1, progress: 0, claimed: false },
            { id: 101200, target: 3, progress: 2, claimed: false },
        ];
        VipController.instance.onNotify(Protocol.STATE_CHANGED, { revision: 1, vip: { level: 2, tasks: unfinished } });
        applicationDots.setReady(true);
        assert.equal(bindings.levelLabel.string, "VIP 2");
        assert.equal(bindings.progressLabel.string, "0/4");
        const vipTwoCards = list.data();
        assert.deepEqual(vipTwoCards.map(card => card.destination), ["battle", "battle", "gold-dungeon", "main_summon"]);
        assert.match(plain(vipTwoCards[2].description), /参与1次日常副本.*0\/1/);
        assert.match(plain(vipTwoCards[3].description), /获得3个5星英雄.*2\/3/);
        for (const card of vipTwoCards.slice(2)) {
            assert.equal(card.actionText, "前 往");
            list.content.emit(SuperContent.RENDER_ITEM, cellNode, card);
            taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        }
        assert.deepEqual(jumps, ["battle", "main_fetter", "gold-dungeon", "main_summon"]);
        assert(!GlobalRedDot.instance.isVisible(GameRedDotKey.VIP), "全部尚未达标时底栏 VIP 不亮");

        const complete = unfinished.map(task => ({ ...task, progress: task.target }));
        account.replace({ busy: false, error: "", role: { ...role, level: 25 } });
        VipController.instance.onNotify(Protocol.STATE_CHANGED, { revision: 2, vip: { level: 2, tasks: complete } });
        applicationDots.refreshSnapshot();
        assert(GlobalRedDot.instance.isVisible(GameRedDotKey.VIP), "服务端同步达标后点亮底栏 VIP");
        for (const card of list.data()) {
            assert.equal(card.actionText, "领取");
            assert.deepEqual(card.reward, { itemId: 900002, quantity: 30 });
            list.content.emit(SuperContent.RENDER_ITEM, cellNode, card);
            taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        }
        assert.deepEqual(claims.slice(2), complete.map(task => task.id));
        assert.equal(dot.active, true);
        const firstClaimed = [{ ...complete[0], claimed: true }, ...complete.slice(1)];
        VipController.instance.onNotify(Protocol.STATE_CHANGED, { revision: 3, vip: { level: 2, tasks: firstClaimed } });
        applicationDots.refreshSnapshot();
        assert.equal(list.data()[0].status, "已领取");
        assert.equal(bindings.progressLabel.string, "1/4");
        assert(GlobalRedDot.instance.isVisible(GameRedDotKey.VIP), "其他任务依然可领取时底栏 VIP 保持亮起");

        const nextTier = [
            { id: 101300, target: 100, progress: 99, claimed: false },
            { id: 101400, target: 10, progress: 9, claimed: false },
            { id: 101500, target: 5, progress: 4, claimed: false },
            { id: 101600, target: 30, progress: 29, claimed: false },
        ];
        VipController.instance.onNotify(Protocol.SESSION_AUTHENTICATE, {
            initial: { revision: 6, vip: { level: 3, tasks: nextTier } },
        });
        applicationDots.refreshSnapshot(true);
        assert.equal(bindings.levelLabel.string, "VIP 3");
        assert.equal(bindings.progressLabel.string, "0/4");
        const vipThreeCards = list.data();
        assert(vipThreeCards.every(card => !card.claimable && card.actionText === "前 往"));
        assert.deepEqual(vipThreeCards.map(card => card.destination), ["battle", "main_summon", "battle", "tower"]);
        assert.match(vipThreeCards[2].description, /快速作战.*4\/5/);
        assert.match(vipThreeCards[3].description, /29\/30/);
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, list.data()[0]);
        assert.equal(dot.active, false, "升档后复用的任务格不保留上一档红点");
        assert(!GlobalRedDot.instance.isVisible(GameRedDotKey.VIP), "恢复 VIP3 后底栏不保留上一档红点");

        const vipFourReady = nextTier.map(task => ({ ...task, progress: task.target }));
        VipController.instance.onNotify(Protocol.STATE_CHANGED, { revision: 7, vip: { level: 3, tasks: vipFourReady } });
        applicationDots.refreshSnapshot();
        assert(GlobalRedDot.instance.isVisible(GameRedDotKey.VIP));
        assert(list.data().every(card => card.claimable && card.reward.itemId === 900002 && card.reward.quantity === 40));
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, list.data()[3]);
        taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        assert.equal(claims.at(-1), 101600);

        VipController.instance.onNotify(Protocol.STATE_CHANGED, {
            revision: 8, vip: { level: 4, tasks: [{ id: 101700, target: 110, claimed: false }] },
        });
        applicationDots.refreshSnapshot();
        assert.equal(bindings.levelLabel.string, "VIP 4");
        assert(!GlobalRedDot.instance.isVisible(GameRedDotKey.VIP));

        VipController.instance.onNotify(Protocol.STATE_CHANGED, {
            revision: 9, vip: { level: 6, tasks: [{ id: 102800, target: 5, progress: 3, claimed: false }] },
        });
        const altar = list.data()[0];
        assert.equal(altar.destination, "main_altar");
        assert.equal(altar.actionText, "前 往");
        assert.deepEqual(altar.reward, { itemId: 900002, quantity: 50 });
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, altar);
        taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        assert.equal(jumps.at(-1), "main_altar");

        VipModel.instance.update({ level: 8, tasks: [{ id: 103600, target: 2, progress: 1, claimed: false }] });
        GlobalEvent.instance.emit(VipEvent.Updated, undefined);
        const prophecy = list.data()[0];
        assert.equal(prophecy.destination, "main_prophet_tree");
        assert.equal(prophecy.actionText, "前 往");
        assert.match(prophecy.description, /先知召唤/);
        assert.deepEqual(prophecy.reward, { itemId: 900002, quantity: 50 });
        list.content.emit(SuperContent.RENDER_ITEM, cellNode, prophecy);
        taskBindings.actionButton.node.emit(Button.EventType.CLICK);
        assert.equal(jumps.at(-1), "main_prophet_tree");

        const wishTasks = [{ level: 7, id: 103000, target: 10 }, { level: 12, id: 105000, target: 40 }];
        for (const { level, id, target } of wishTasks) {
            VipModel.instance.update({ level, tasks: [{ id, target, progress: 3, claimed: false }] });
            GlobalEvent.instance.emit(VipEvent.Updated, undefined);
            const wish = list.data()[0];
            assert.equal(wish.destination, "main_blessingpool");
            assert.equal(wish.actionText, "前 往");
            list.content.emit(SuperContent.RENDER_ITEM, cellNode, wish);
            taskBindings.actionButton.node.emit(Button.EventType.CLICK);
            assert.equal(jumps.at(-1), "main_blessingpool");
        }

        VipModel.instance.update({ level: 13, tasks: [] });
        GlobalEvent.instance.emit(VipEvent.Updated, undefined);
        assert.equal(bindings.taskPanel.active, false);
        assert.equal(bindings.statusLabel.string, "契约已全部解锁");
        assert.equal(bindings.portraitUnlock.string, "VIP 6 已解锁");
        assert.equal(bindings.privilegeBadge.active, false);
        page.runDispose();
        bindings.nextPortrait.node.emit(Button.EventType.CLICK);
        assert.deepEqual(portraits, ["10101", "10201"], "切页后旧按钮不再加载预览");
        taskBindings.actionButton.node.destroy();
        Reflect.get(cell, "onDestroy").call(cell);
        assert.equal(anchor.children.length, 0, "任务格销毁后不保留红点实例");
    } finally {
        applicationDots.dispose();
        restoreRedDot();
        Reflect.get(missing.cell, "onDestroy").call(missing.cell);
        page.runDispose();
        VipModel.instance.reset();
        GlobalUI.instance.openChild = originalOpen;
        BattleSpineService.instance.mountNamedSpine = originalSpine;
        VipController.instance.claim = originalClaim;
        busyGetter.mock.restore();
        Reflect.get(portraitArtwork, "onDestroy").call(portraitArtwork);
        Reflect.get(skillArtwork, "onDestroy").call(skillArtwork);
        GlobalRes.setSprite = originalSprite;
    }
}

/** 任务卡红点对齐正式服的领取按钮右上角，图像仍由公共预制体提供。 */
function checkTaskRedDotAnchor(): void {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/vip/prefabs/VipTaskCell.prefab", "utf8"));
    const owner = rows.find((row: Record<string, unknown>) => row.reminderAnchor);
    const anchor = rows[owner.reminderAnchor.__id__];
    assert.equal(anchor._name, "ClaimReminderAnchor");
    assert.equal(anchor._active, true);
    assert.deepEqual([anchor._lpos.x, anchor._lpos.y], [120, 10]);
    assert.equal(anchor._components.length, 1);
    const ui = rows[anchor._components[0].__id__];
    assert.equal(ui.__type__, "cc.UITransform");
    assert.deepEqual([ui._contentSize.width, ui._contentSize.height], [26, 26]);
}

/** 直接检查卡片预制体的两个富文本行与奖励图标之间的垂直边距。 */
function checkTaskLayout(): void {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/vip/prefabs/VipTaskCell.prefab", "utf8"));
    const title = rows.find(row => row._name === "Title");
    const reward = rows.find(row => row._name === "RewardPreview");
    const rich = title._components.map(ref => rows[ref.__id__]).find(row => row.__type__ === "cc.RichText");
    const rewardSize = reward._components.map(ref => rows[ref.__id__]).find(row => row.__type__ === "cc.UITransform");
    const titleBottom = title._lpos.y - rich._lineHeight * (2 + 0.26);
    const iconTop = reward._lpos.y + rewardSize._contentSize.height * reward._lscale.y / 2;
    assert(titleBottom - iconTop >= 6, "英日文换成两行后标题与奖励仍需留出至少 6px");
}

/** 从 Prefab 的绑定查找热区，避免回归只用不受遮挡的测试按钮。 */
function checkBenefitsPlacement(): void {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/vip/prefabs/VipView.prefab", "utf8"));
    const owner = rows.find(row => row.benefitsButton && row.fetterPowerButton);
    const button = rows[owner.benefitsButton.__id__];
    const perks = rows[button.node.__id__];
    const panel = rows[perks._parent.__id__];
    const skill = rows.find(row => row._name === "SkillBanner");
    const power = rows[rows[owner.fetterPowerButton.__id__].node.__id__];
    const caption = rows[power._children[0].__id__];
    const transform = node => node._components.map(ref => rows[ref.__id__]).find(row => row.__type__ === "cc.UITransform");
    assert.equal(panel._children.at(-1).__id__, button.node.__id__);
    assert(perks._lpos.y + transform(perks)._contentSize.height / 2
        < skill._lpos.y - transform(skill)._contentSize.height / 2, "权益按钮和技能底板无交集");
    assert.equal(button._interactable, true);
    assert((transform(power)._contentSize.width - transform(caption)._contentSize.width) / 2
        - Math.abs(caption._lpos.x) >= 14);
    const captionLabel = caption._components.map(ref => rows[ref.__id__]).find(row => row.__type__ === "cc.Label");
    assert.equal(captionLabel._overflow, Label.Overflow.SHRINK);
}

/** 读取实机 Prefab 几何，按 SuperContent 实际排位校验两行权益在固定遮罩内。 */
async function checkBenefitListClearance(): Promise<void> {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/vip/prefabs/VipBenefitsView.prefab", "utf8"));
    const cellRows = JSON.parse(readFileSync("client/assets/bundles/module/vip/prefabs/VipBenefitCell.prefab", "utf8"));
    const spec = (data, name) => data.find(row => row.__type__ === "cc.Node" && row._name === name);
    const component = (data, row, matches) => row._components.map(ref => data[ref.__id__]).find(matches);
    const transform = (data, row) => component(data, row, value => value.__type__ === "cc.UITransform");
    const mount = (data, row, parent?: Node): Node => {
        const node = new Node(row._name);
        const ui = node.addComponent(UITransform);
        const { _contentSize: size, _anchorPoint: anchor } = transform(data, row);
        ui.setContentSize(size.width, size.height);
        ui.setAnchorPoint(anchor.x, anchor.y);
        node.setPosition(row._lpos.x, row._lpos.y, row._lpos.z);
        node.setScale(row._lscale.x, row._lscale.y, row._lscale.z);
        if (parent) {
            node.parent = parent;
        }
        return node;
    };
    const top = (node: Node, height = node.getComponent(UITransform)!.height): number => {
        const ui = node.getComponent(UITransform)!;
        let y = (1 - ui.anchorY) * height;
        for (let current: Node | null = node; current; current = current.parent) {
            y = y * current.scale.y + current.position.y;
        }
        return y;
    };

    const ribbon = mount(rows, spec(rows, "TierRibbon"));
    const clip = mount(rows, spec(rows, "BenefitMotionMask"));
    const storedMask = component(rows, spec(rows, "BenefitMotionMask"), value => value.__type__ === "cc.Mask");
    assert.equal(storedMask._enabled, true, "翻页遮罩保持启用");
    const scrollNode = mount(rows, spec(rows, "Scroll"), clip);
    const view = mount(rows, spec(rows, "view"), scrollNode);
    view.addComponent(Mask);
    const contentSpec = spec(rows, "content");
    const content = mount(rows, contentSpec, view);
    const clipHeight = clip.getComponent(UITransform)!.height;
    assert(top(ribbon) - ribbon.getComponent(UITransform)!.height - top(clip) >= 14, "裁剪区离彩带至少 14px");
    assert.equal(top(clip) - clipHeight, -300, "保留底部裁剪位置");
    assert.equal(scrollNode.getComponent(UITransform)!.height, clipHeight);
    assert.equal(view.getComponent(UITransform)!.height, clipHeight);
    assert.equal(top(content), top(view), "列表初始上缘与滚动视口对齐");

    const specList = component(rows, contentSpec, value => value.cellPrefab);
    const list = content.addComponent(SuperContent);
    list.layoutType = specList.layoutType;
    list.virtual = specList.virtual;
    list.paddingTop = specList.paddingTop;
    list.paddingBottom = specList.paddingBottom;
    list.spacingY = specList.spacingY;
    list.overrideCellSize = specList.overrideCellSize;
    list.explicitCellSize.width = specList.explicitCellSize.width;
    list.explicitCellSize.height = specList.explicitCellSize.height;

    const rowSpec = spec(cellRows, "VipBenefitCell");
    const textSpec = spec(cellRows, "Text");
    const rich = component(cellRows, textSpec, value => value.__type__ === "cc.RichText");
    const makeCell = (): Node => {
        const cell = mount(cellRows, rowSpec);
        mount(cellRows, textSpec, cell).addComponent(RichText);
        return cell;
    };
    list.cellPrefab = Object.assign(new Prefab(), { data: makeCell(), _instantiate: makeCell });
    const scroll = scrollNode.addComponent(SuperScroll);
    scroll.content = content;
    scroll.onEnable();

    await installUiLocale("en");
    const firstBenefit = GlobalI18n.instance.t(989999001);
    assert.equal(plain(firstBenefit), "Unlock Goddess of Bond Mechanical Era·Nicole");
    list.setData([firstBenefit, firstBenefit], (cell, text) => {
        cell.getChildByName("Text")!.getComponent(RichText)!.string = text;
    });
    scroll.toStart();

    const cells = content.children.filter(cell => cell.active);
    assert.equal(cells.length, 2);
    const firstText = cells[0].getChildByName("Text")!;
    const secondText = cells[1].getChildByName("Text")!;
    // Creator 3.8.8 的 RichText 重排按行数与基线补偿更新 UITransform 高度。
    const twoLineHeight = (2 + 0.26) * rich._lineHeight;
    const clearance = Math.min(top(clip), top(view)) - top(firstText, twoLineHeight);
    assert(clearance >= 12, `英语首行两行文字应在遮罩上界下 ≥12px，实得 ${clearance.toFixed(2)}px`);
    assert(top(firstText, twoLineHeight) - twoLineHeight - top(secondText, twoLineHeight) >= 6,
        "相邻两行长译文的富文本边界至少间隔 6px");
    clip.destroy();
    ribbon.destroy();
}

function benefitsFixture() {
    const root = new Node("VipBenefits");
    const popup = root.addComponent(VipBenefitsView);
    const panel = new Node("Panel");
    panel.parent = root;
    const scroll = new Node("Scroll");
    scroll.parent = panel;
    scroll.addComponent(UITransform).setContentSize(478, 534);
    const list = scrollFixture<VipBenefitDisplay>(scroll);
    const bindings = { panel: panel.addComponent(UITransform), currentLabel: new Node().addComponent(Label),
        levelLabel: new Node().addComponent(Label), previous: new Node().addComponent(Button),
        next: new Node().addComponent(Button), closeButton: new Node().addComponent(Button), benefitList: list.scroll };
    bindings.panel.setContentSize(640, 840);
    Object.assign(popup, bindings, {
        tierNavigation: stateFixture({ first: [bindings.next.node], middle: [bindings.previous.node, bindings.next.node],
            last: [bindings.previous.node], single: [] }),
    });
    return { popup, bindings, list, scroll };
}

/** 经真实子窗管理器打开与关闭，覆盖原生按钮桥接和 VIP 0 的状态。 */
async function checkBenefitsButton(): Promise<void> {
    const ui = GlobalUI.instance;
    const nav = { current: "test-vip", openChild: () => {}, back: () => false };
    const host = new Node("VipHost");
    host.addComponent(UITransform).setContentSize(640, 1280);
    const { page, bindings } = taskFixture();
    const attach = (button: Button) => {
        const enhanced = button.node.addComponent(UIButton);
        Reflect.get(enhanced, "onLoad").call(enhanced);
        Reflect.get(enhanced, "onEnable").call(enhanced);
    };
    const seen: ReturnType<typeof benefitsFixture>[] = [];
    const spec = UIRegistry.viewSpecOf(VipBenefitsView)!;
    UIRegistry.registerView(VipBenefitsView, { ...spec, load: async () => Object.assign(new Prefab(), {
        _instantiate: () => {
            const value = benefitsFixture();
            seen.push(value);
            attach(value.bindings.closeButton);
            return value.popup.node;
        },
    }) });
    const releaseHost = ui.setResidentHost("remake-modal", () => host);
    const spine = BattleSpineService.instance.mountNamedSpine;
    BattleSpineService.instance.mountNamedSpine = () => {};
    ui.install(nav, { showToast: text => assert.fail(text) });
    attach(bindings.benefitsButton);
    VipModel.instance.update({ level: 0, tasks: [] });
    try {
        page.runOpen();
        assert.equal(bindings.benefitsButton.interactable, true);
        bindings.benefitsButton.node.emit(Button.EventType.CLICK);
        bindings.benefitsButton.node.emit(Button.EventType.CLICK);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.equal(seen.length, 1);
        const { popup, bindings: popupBindings } = seen[0];
        assert.equal(ui.ownsChild(page, popup), true);
        assert.equal(popupBindings.levelLabel.string, "VIP1");
        assert.equal(ui.snapshot().modalActive, 1);
        popupBindings.closeButton.node.emit(Button.EventType.CLICK);
        assert.equal(ui.isOpen(popup), false);
        assert.equal(ui.snapshot().modalActive, 0);
    } finally {
        page.runDispose();
        ui.uninstall(nav);
        releaseHost();
        host.destroy();
        VipModel.instance.reset();
        BattleSpineService.instance.mountNamedSpine = spine;
        UIRegistry.registerView(VipBenefitsView, spec);
    }
}

/** 核对权益翻页、富文本、时长和百分比参数，以及满级和关闭清理。 */
function checkBenefits(): void {
    const { popup, bindings, list, scroll } = benefitsFixture();
    VipModel.instance.update({ level: 0, tasks: [] });
    try {
        popup.runOpen();
        assert.equal(bindings.currentLabel.string, "下一级");
        assert.equal(bindings.levelLabel.string, "VIP1");
        assert.equal(bindings.previous.node.active, false);
        assert.equal(bindings.next.node.active, true);
        assert.deepEqual(list.data().map(row => plain(row.text)), [
            "解锁羁绊女神机械纪元·妮可", "战斗2倍速度解锁", "市场刷新次数上限 +5", "英雄背包数量上限 +25",
        ]);
        assert.deepEqual(list.data().map(row => row.groupSeparator), [false, true, false, false]);
        assert.match(list.data()[2].text, /<color=#0d9963> \+5<\/color>/);
        const row = new Node("BenefitRow").addComponent(VipBenefitCell);
        const text = new Node().addComponent(RichText);
        const groupSeparator = new Node("GroupSeparator");
        Object.assign(row, { text, separatorState: stateFixture({ separator: [groupSeparator], normal: [] }) });
        list.content.emit(SuperContent.RENDER_ITEM, row.node, list.data()[1]);
        assert.equal(groupSeparator.active, true);
        assert.equal(text.string, "<color=#0d9963>战斗2倍速度解锁</color>");

        bindings.next.node.emit(Button.EventType.CLICK);
        assert.equal(bindings.levelLabel.string, "VIP2");
        assert.equal(scroll.position.x, -478);
        bindings.next.node.emit(Button.EventType.CLICK);
        assert.equal(bindings.levelLabel.string, "VIP2", "过渡期间连续点击不会跳档");
        popup.update(0.5);
        assert.equal(scroll.position.x, 0);
        const duration = list.data().find(item => /额外挂机时间/.test(item.text));
        assert.match(duration?.text ?? "", /1小时/);
        list.content.emit(SuperContent.RENDER_ITEM, row.node, duration);
        assert.equal(text.string, duration?.text);
        assert.equal(groupSeparator.active, false, "复用到数值行时清掉旧分隔线");
        bindings.previous.node.emit(Button.EventType.CLICK);
        assert.equal(scroll.position.x, 478);
        popup.runClose();
        bindings.next.node.emit(Button.EventType.CLICK);
        assert.equal(bindings.levelLabel.string, "VIP1", "关窗后原按钮不再操作页面");
        VipModel.instance.update({ level: 13, tasks: [] });
        popup.runOpen();
        assert.equal(scroll.position.x, 0);
        assert.equal(bindings.currentLabel.string, "已满级");
        assert.equal(bindings.levelLabel.string, "VIP13");
        assert.equal(bindings.next.node.active, false);
        assert(list.data().some(item => plain(item.text) === "金币挂机收益 +20%"));
        assert(list.data().some(item => plain(item.text) === "额外挂机时间收益 +12小时"));
        bindings.previous.node.emit(Button.EventType.CLICK);
        assert.equal(bindings.levelLabel.string, "VIP12");
        assert.equal(bindings.currentLabel.string, "已满级");
    } finally {
        popup.runDispose();
        VipModel.instance.reset();
    }
}

/** 各语言包的五位女神名称、技能与解锁状态独立于艺术图。 */
async function checkArtworkLocales(): Promise<void> {
    const { page, bindings, portraitArtwork, skillArtwork } = taskFixture();
    const setSprite = GlobalRes.setSprite;
    const mount = BattleSpineService.instance.mountNamedSpine;
    GlobalRes.setSprite = () => {};
    BattleSpineService.instance.mountNamedSpine = () => {};
    Reflect.get(portraitArtwork, "onEnable").call(portraitArtwork);
    Reflect.get(skillArtwork, "onEnable").call(skillArtwork);
    try {
        VipModel.instance.update({ level: 0, tasks: [] });
        for (const [locale, unlockCaption] of [["zh-Hans", "VIP 1 解锁"], ["zh-Hant", "VIP 1 解鎖"],
            ["en", "Unlocks at VIP 1"], ["ja", "VIP 1 で解放"]]) {
            await installUiLocale(locale);
            page.runOpen();
            assert.equal(bindings.portraitUnlock.string, unlockCaption);
            for (const id of [10101, 10201, 10301, 10401, 10501]) {
                const title = "vip.portrait." + id;
                const skill = "vip.skillArtwork." + id;
                const localize = GlobalI18n.instance;
                const name = bindings.portraitArtwork.getComponent(Label)!.string;
                const effect = bindings.skillArtwork.getComponent(Label)!.string;
                assert.equal(name, localize.t(title));
                assert.equal(effect, localize.t(skill));
                assert.notEqual(name, title);
                assert.notEqual(effect, skill);
                if (locale === "ja" && id === 10101) {
                    assert.equal(name, "メカ紀元・ニケ");
                    assert.equal(effect, "絶対領域 致命出血");
                }
                if (id < 10501) {
                    bindings.nextPortrait.node.emit(Button.EventType.CLICK);
                }
            }
            assert.equal(bindings.nextPortrait.node.active, false);
            assert.equal(bindings.portraitSlots[4].active, true);
            page.runClose();
        }
    } finally {
        page.runDispose();
        Reflect.get(portraitArtwork, "onDestroy").call(portraitArtwork);
        Reflect.get(skillArtwork, "onDestroy").call(skillArtwork);
        VipModel.instance.reset();
        GlobalRes.setSprite = setSprite;
        BattleSpineService.instance.mountNamedSpine = mount;
    }
}

/** 以同一数据包加载条件和权益，再分别验证任务和权益两条界面路径。 */
async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    await checkBenefitListClearance();
    await installUiLocale();
    checkTaskRedDotAnchor();
    checkTaskLayout();
    checkBenefitsPlacement();
    await checkTasks();
    await checkBenefitsButton();
    checkBenefits();
    await checkArtworkLocales();
    console.log("VIP 界面通过任务领取、前往、VIP4 恢复与红点、权益翻页、关闭和四语五张名牌回退检查");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
