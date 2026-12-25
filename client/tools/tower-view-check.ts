/** 检查幻境塔入口热区、楼层详情与双语战报。认证和战场替身只模拟交付时序。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { AudioSource, Button, Label, Node, Sprite, sys, UITransform } from "cc";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { TowerController } from "../assets/scripts/features/tower/TowerController";
import { TowerModel } from "../assets/scripts/features/tower/TowerModel";
import { TowerEvent } from "../assets/scripts/features/tower/utils/TowerEvent";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { HeroCatalog } from "../assets/scripts/features/hero/utils/HeroCatalog";
import type { TowerFloorData, TowerMilestone, TowerReportSummary, TowerReward, TowerState } from "../assets/scripts/features/tower/data/TowerModelData";
import { TowerFloorDetailView } from "../assets/scripts/features/tower/ui/TowerFloorDetailView";
import { TowerMilestoneView } from "../assets/scripts/features/tower/ui/TowerMilestoneView";
import { TowerReportView } from "../assets/scripts/features/tower/ui/TowerReportView";
import { TowerReportCell } from "../assets/scripts/features/tower/ui/TowerReportCell";
import { TowerView } from "../assets/scripts/features/tower/ui/TowerView";
import { RankingDetailView } from "../assets/scripts/features/ranking/ui/RankingDetailView";
import { installUiLocale } from "./LocalizedUiFixture";

type Point = { readonly x: number; readonly y: number };
type Size = { readonly width: number; readonly height: number };
type Rect = { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };
type Ref = { readonly __id__: number };

type Entry = {
    readonly __type__: string;
    readonly _name?: string;
    readonly node?: Ref;
    readonly _children?: Ref[];
    readonly _components?: Ref[];
    readonly _content?: Ref;
    readonly _parent?: Ref;
    readonly data?: Ref;
    readonly panel?: Ref;
    readonly milestoneButton?: Ref;
    readonly rankButton?: Ref;
    readonly floors?: Ref;
    readonly backButton?: Ref;
    readonly _contentSize?: Size;
    readonly _anchorPoint?: Point;
    readonly _lpos?: Point;
    readonly _lscale?: Point;
    readonly _enabled?: boolean;
    readonly _active?: boolean;
    readonly _interactable?: boolean;
    readonly _spriteFrame?: { readonly __uuid__: string };
    readonly _enableOutline?: boolean;
    readonly _overflow?: number;
    readonly langKey?: string;
    readonly shrink?: boolean;
    readonly layoutType?: number;
    readonly virtual?: boolean;
    readonly overrideCellSize?: boolean;
    readonly explicitCellSize?: Size;
    readonly paddingLeft?: number;
    readonly paddingTop?: number;
    readonly spacingY?: number;
};

/** 通过实际组件引用定位 UITransform，坐标均在等比缩放前的面板空间计算。 */
function transform(serialized: Entry[], node: Entry): Entry {
    return node._components!.map(ref => serialized[ref.__id__]).find(entry => entry.__type__ === "cc.UITransform")!;
}

function box(serialized: Entry[], node: Entry, ancestor: Entry): Rect {
    const ui = transform(serialized, node);
    let left = -ui._anchorPoint!.x * ui._contentSize!.width;
    let right = left + ui._contentSize!.width;
    let bottom = -ui._anchorPoint!.y * ui._contentSize!.height;
    let top = bottom + ui._contentSize!.height;
    for (let child = node; child !== ancestor; child = serialized[child._parent!.__id__]) {
        assert(child._active, `热区节点未激活 ${child._name}`);
        left = child._lpos!.x + left * child._lscale!.x;
        right = child._lpos!.x + right * child._lscale!.x;
        bottom = child._lpos!.y + bottom * child._lscale!.y;
        top = child._lpos!.y + top * child._lscale!.y;
    }
    return { left, right, bottom, top };
}

function contains(rect: Rect, x: number, y: number): boolean {
    return x >= rect.left && x <= rect.right && y >= rect.bottom && y <= rect.top;
}

/** 检查实际奖励按钮与列表第三层同一水平线，再用页面已登记的点击入口验证开窗类型。 */
function checkMilestoneHitArea(): void {
    const directory = "client/assets/bundles/module/tower/prefabs/";
    const rows: Entry[] = JSON.parse(readFileSync(directory + "TowerView.prefab", "utf8"));
    const cellRows: Entry[] = JSON.parse(readFileSync(directory + "TowerFloorCell.prefab", "utf8"));
    const viewBinding = rows.find(entry => entry.milestoneButton && entry.floors)!;
    const panel = rows[rows[viewBinding.panel!.__id__].node!.__id__];
    const buttonBinding = rows[viewBinding.milestoneButton!.__id__];
    const milestone = rows[buttonBinding.node!.__id__];
    const scrollBinding = rows[viewBinding.floors!.__id__];
    const scroll = rows[scrollBinding.node!.__id__];
    const content = rows[scrollBinding._content!.__id__];
    const mask = rows[content._parent!.__id__];
    const layout = content._components!.map(ref => rows[ref.__id__]).find(entry => entry.layoutType !== undefined)!;
    const cell = cellRows[cellRows[0].data!.__id__];
    const cellTransform = transform(cellRows, cell);
    const rowSize = layout.overrideCellSize ? layout.explicitCellSize! : cellTransform._contentSize!;
    const back = rows[rows[viewBinding.backButton!.__id__].node!.__id__];
    const smith: Entry[] = JSON.parse(readFileSync("client/assets/bundles/module/smith/prefabs/SmithView.prefab", "utf8"));
    const smithBack = smith[smith[smith.find(entry => entry.backButton)!.backButton!.__id__].node!.__id__];
    const sprite = (file: Entry[], owner: Entry) => owner._components!.map(ref => file[ref.__id__])
        .find(entry => entry.__type__ === "cc.Sprite");
    const backCaption = back._children!.map(ref => rows[ref.__id__]).find(entry => entry._name === "BackCaption")!;
    const captionComponents = backCaption._components!.map(ref => rows[ref.__id__]);
    assert.equal(sprite(rows, back)?._spriteFrame?.__uuid__, sprite(smith, smithBack)?._spriteFrame?.__uuid__);
    assert(backCaption._active && captionComponents.some(row => row.langKey === "shop.back" && row.shrink));
    assert(captionComponents.some(row => row.__type__ === "cc.Label" && row._enableOutline && row._overflow === Label.Overflow.SHRINK));
    assert((transform(rows, back)._contentSize!.width - transform(rows, backCaption)._contentSize!.width) / 2
        - Math.abs(backCaption._lpos!.x) >= 14);

    assert.equal(buttonBinding._interactable, true);
    assert(mask._components!.some(ref => rows[ref.__id__].__type__ === "cc.Mask" && rows[ref.__id__]._enabled));
    assert(cell._components!.some(ref => cellRows[ref.__id__].__type__ === "cc.Button"));
    assert.equal(layout.layoutType, 0, "按单列从高到低排列");
    assert.equal(layout.virtual, true, "全塔使用可见格子池");
    const buttonRect = box(rows, milestone, panel);
    const boardRect = box(rows, rows[milestone._parent!.__id__], panel);
    const scrollRect = box(rows, scroll, panel);
    const rankNode = rows[rows[viewBinding.rankButton!.__id__].node!.__id__];
    const rankRect = box(rows, rankNode, panel);
    assert.equal(rankNode._name, "RankButton");
    assert(rankRect.top < boardRect.bottom && rankRect.right < scrollRect.left);
    assert(rows[rankNode._children![0].__id__]._components!.some(ref =>
        rows[ref.__id__].langKey === "tower.ranking" && rows[ref.__id__].shrink));
    const maskRect = box(rows, mask, panel);
    const contentRect = box(rows, content, panel);

    // 五层样例中第三层正好与按钮同高，保留原生列表从上向下的行起点和 Prefab 间距。
    const thirdTop = contentRect.top - layout.paddingTop! - 2 * (rowSize.height + layout.spacingY!);
    const thirdLeft = contentRect.left + layout.paddingLeft!;
    const third = { left: thirdLeft, right: thirdLeft + rowSize.width, top: thirdTop, bottom: thirdTop - rowSize.height };
    assert(third.top >= buttonRect.top && third.bottom <= buttonRect.bottom, "第三层应覆盖按钮的纵向位置");

    const page = new Node("Tower").addComponent(TowerView);
    const contentNode = new Node("Content");
    const makeButton = () => new Node().addComponent(Button);
    const makeLabel = () => new Node().addComponent(Label);
    const makeAudio = () => new Node().addComponent(AudioSource);
    const button = makeButton();
    const rankButton = makeButton();
    const backButton = makeButton();
    const floor: TowerFloorData = { floor: 3, recommendedPower: 1, enemies: [], firstRewards: [], sweepRewards: [] };
    const state: TowerState = {
        minimumLevel: 1, highestCleared: 1, maxFloor: 5, energy: 1, maxEnergy: 1, nextEnergyAtSeconds: 0,
        rechargeSeconds: 60, sweeps: 0, sweepLimit: 1, nextSweepCostDiamonds: 0, sweepResetAtSeconds: 0,
        formationVersion: 1, formationId: 1, slots: [], floors: [floor], milestones: [],
    };
    const opened: unknown[] = [];
    const originalOpen = GlobalUI.instance.openChild;
    const originalVisible = TowerController.instance.setVisible;
    const originalState = TowerModel.instance.state;
    Object.assign(page, {
        panel: new Node().addComponent(UITransform), battleHost: new Node(), battleBackground: new Node(),
        backButton, rulesButton: makeButton(), refreshButton: makeButton(), formationButton: makeButton(),
        rankButton, milestoneButton: button, milestoneLabel: makeLabel(), energyLabel: makeLabel(), progressLabel: makeLabel(),
        floorRewardsTitle: makeLabel(), milestoneTitle: makeLabel(),
        floors: { validateBindings: () => {}, list: { node: contentNode } },
        lobbyMusic: makeAudio(), battleMusic: makeAudio(), render: () => {}, schedule: () => {}, unschedule: () => {},
        rewardButtons: Array.from({ length: 5 }, makeButton),
        rewardFrames: Array.from({ length: 5 }, () => new Node()),
        rewardIcons: Array.from({ length: 5 }, () => new Node()),
        rewardQuantities: Array.from({ length: 5 }, makeLabel),
    });
    Object.assign(GlobalUI.instance, { openChild: async (_view, child, args) => {
        opened.push(child === RankingDetailView ? [child, args] : child);
    } });
    Object.assign(TowerController.instance, { setVisible: () => {} });
    TowerModel.instance.state = state;
    try {
        page.runOpen();
        rankButton.node.emit(Button.EventType.CLICK, rankButton);
        assert.deepEqual(opened.pop(), [RankingDetailView, { kind: "TOWER" }]);
        contentNode.emit(SuperContent.SELECT_ITEM, 1, 4);
        assert.equal(opened.pop(), TowerFloorDetailView, "最高已通关层仍能从详情进入战报");
        const click = (x: number, y: number) => {
            if ([scrollRect, maskRect, contentRect, third].every(rect => contains(rect, x, y))) {
                contentNode.emit(SuperContent.SELECT_ITEM, 3, 2);
            } else if (contains(buttonRect, x, y)) {
                button.node.emit(Button.EventType.CLICK, button);
            }
        };
        const middleX = (buttonRect.left + buttonRect.right) / 2;
        const middleY = (buttonRect.bottom + buttonRect.top) / 2;
        const buttonSamples = [[middleX, middleY], [buttonRect.left + 1, middleY], [buttonRect.right - 1, middleY],
            [middleX, buttonRect.top - 1], [middleX, buttonRect.bottom + 1]];
        for (const [x, y] of buttonSamples) {
            click(x, y);
            assert.equal(opened.pop(), TowerMilestoneView, `奖励热区 (${x}, ${y}) 被第三层拦截`);
            assert.equal(opened.length, 0, "一次点击只打开一个窗口");
        }
        for (const x of [third.left + 1, (third.left + third.right) / 2, third.right - 1]) {
            click(x, middleY);
            assert.equal(opened.pop(), TowerFloorDetailView, "右侧第三层仍打开自身详情");
            assert.equal(opened.length, 0, "右侧点击不能打开另一个窗口");
        }
        assert(scrollRect.left >= boardRect.right + 8, "奖励栏与楼层滚动输入之间应有明确横向间距");
        assert.equal(maskRect.left, scrollRect.left);
        assert.equal(contentRect.left, scrollRect.left);
        assert.equal(third.left, scrollRect.left);
        assert.equal(third.right, scrollRect.right);
        const artwork = cell._children!.map(ref => cellRows[ref.__id__]).find(entry => entry._name === "FloorArtwork")!;
        assert(sprite(cellRows, artwork) && !sprite(cellRows, cell), "底图与楼层输入节点各自独立");
        assert(!artwork._components!.some(ref => cellRows[ref.__id__].__type__ === "cc.Button"));
        assert.equal((third.left + third.right) / 2 + artwork._lpos!.x, 0, "保留楼层原图的面板中心锚点");
    } finally {
        page.runClose();
        Object.assign(GlobalUI.instance, { openChild: originalOpen });
        Object.assign(TowerController.instance, { setVisible: originalVisible });
        TowerModel.instance.state = originalState;
    }
}

const button = () => new Node().addComponent(Button);
const label = () => new Node().addComponent(Label);
const sprite = () => {
    const icon = new Node().addComponent(Sprite);
    icon.node.parent = new Node();
    return icon;
};

/** 每个离屏层逐一对照后端生效表，焦点层使用与静态表有意不同的回包。 */
function checkFloorCatalog(): void {
    const rules = JSON.parse(readFileSync("backend/src/main/resources/gameplay/tower-rules.json", "utf8"));
    assert.equal(rules.floors.length, 1300);
    assert.equal(rules.milestones.length, 118);
    const model = TowerModel.instance;
    for (const row of rules.floors) {
        const floor = model.floorPreview(row.floor);
        assert.deepEqual(floor.firstRewards, row.firstRewards);
        assert.deepEqual(floor.sweepRewards, row.sweepRewards);
        assert.deepEqual(floor.recommendedPower, row.recommendedPower);
        assert.deepEqual(floor.enemies, row.enemies.map(({ position, template, level, star }) =>
            ({ position, templateId: template, level, star })));
        assert(floor.firstRewards.length <= 3 && floor.sweepRewards.length <= 3);
    }
    const override = { ...model.floorPreview(71), recommendedPower: 987654321 };
    model.state = { floors: [override] } as TowerState;
    assert.equal(model.floorPreview(71), override);
    model.reset();
    assert.equal(model.floorPreview(71).recommendedPower, rules.floors[70].recommendedPower);
}

/** 只有五层焦点回包时仍可浏览完整目录，跨缺档和封顶都由权威进度驱动。 */
function checkFullTower(): void {
    const model = TowerModel.instance;
    const milestones: TowerMilestone[] =
        JSON.parse(readFileSync("backend/src/main/resources/gameplay/tower-rules.json", "utf8")).milestones;
    const page = new Node().addComponent(TowerView);
    const content = new Node();
    content.parent = new Node();
    content.parent.addComponent(UITransform);
    const titles = { floorRewardsTitle: label(), milestoneTitle: label() };
    const focused: number[] = [];
    const lists: number[][] = [];
    let shown: readonly TowerReward[] = [];
    const list = {
        node: content, setData: (rows: number[]) => lists.push(rows), refreshVisible() {},
        centeredOffset(index: number) { focused.push(index); return { x: 0, y: 0 }; },
    };
    Object.assign(page, {
        panel: new Node().addComponent(UITransform), battleHost: new Node(), battleBackground: new Node(),
        backButton: button(), rulesButton: button(), refreshButton: button(), formationButton: button(),
        rankButton: button(), milestoneButton: button(), milestoneLabel: label(), energyLabel: label(), progressLabel: label(),
        ...titles, floors: { list, content, validateBindings() {}, restorePosition() {} },
        lobbyMusic: new Node().addComponent(AudioSource), battleMusic: new Node().addComponent(AudioSource),
        schedule() {}, unschedule() {}, rewardButtons: Array.from({ length: 5 }, button),
        rewardFrames: Array.from({ length: 5 }, () => new Node()), rewardIcons: Array.from({ length: 5 }, () => new Node()),
        rewardQuantities: Array.from({ length: 5 }, label), milestoneRewards: { configure() {} },
        floorRewards: { configure(rows: readonly TowerReward[]) { shown = rows; } },
    });
    const progress = (highestCleared: number) => {
        const current = Math.min(highestCleared + 1, 1300);
        model.state = {
            highestCleared, maxFloor: 1300, energy: 1, maxEnergy: 1, sweeps: 0, sweepLimit: 1,
            floors: [current - 2, current - 1, current, current + 1, current + 2]
                .filter(floor => floor <= 1300).map(floor => model.floorPreview(floor)),
            milestones: milestones.map(row => ({ ...row, claimed: row.floor <= highestCleared })),
        } as TowerState;
        GlobalEvent.instance.emit(TowerEvent.Updated, undefined);
    };
    const t = GlobalI18n.instance;
    const checkMilestoneFocus = (expectedFloor: number) => {
        const dialog = new Node().addComponent(TowerMilestoneView);
        const list = { node: new Node(), setData: (rows: TowerMilestone[]) => assert.equal(rows.length, 118) };
        let target = 0;
        Object.assign(dialog, {
            panel: new Node().addComponent(UITransform), progressLabel: label(), closeButton: button(),
            milestones: { list, validateBindings() {}, centerItem: (index: number) => { target = milestones[index].floor; } },
        });
        dialog.runOpen();
        assert.equal(target, expectedFloor);
        dialog.runClose();
    };
    try {
        progress(70);
        page.runOpen();
        assert.deepEqual(lists, [Array.from({ length: 1300 }, (_, i) => 1300 - i)]);
        assert.deepEqual(shown, model.floorPreview(71).firstRewards);
        progress(300);
        checkMilestoneFocus(310);
        assert.equal(titles.milestoneTitle.string, t.t("tower.milestoneFloor", 310));
        progress(330);
        assert.equal(titles.milestoneTitle.string, t.t("tower.milestoneFloor", 340));
        progress(1299);
        assert.equal(titles.floorRewardsTitle.string, t.t("tower.challengeFloorRewards", 1300));
        progress(1300);
        checkMilestoneFocus(1300);
        assert.equal(titles.floorRewardsTitle.string, t.t("tower.sweepFloorRewards", 1300));
        assert.equal(titles.milestoneTitle.string, t.t("tower.milestonesDone"));
        assert.deepEqual(shown, model.floorPreview(1300).sweepRewards);
        assert.deepEqual(focused, [1300 - 71, 1300 - 301, 1300 - 331, 0]);
        assert.equal(lists.length, 1, "刷新进度只更新可见格子");
    } finally {
        page.runClose();
        model.reset();
    }
}

/** 已通关、最高已通关、当前和未解锁层共用战报入口，原挑战和扫荡保持互斥。 */
function checkReportEntry(): void {
    const state = { highestCleared: 2, energy: 1 } as TowerState;
    TowerModel.instance.state = state;
    const opened: unknown[] = [];
    const original = GlobalUI.instance.openChild;
    Object.assign(GlobalUI.instance, { openChild: async (_view, child, args) => opened.push([child, args]) });
    try {
        for (const floor of [1, 2, 3, 70, 71, 1300]) {
            const detail = new Node().addComponent(TowerFloorDetailView);
            const challengeButton = button(), reportButton = button();
            let action = "", caption = "";
            Object.assign(detail, {
                panel: new Node().addComponent(UITransform), closeButton: button(), reportButton, challengeButton,
                challengeCaption: { setKey: (key: string) => { caption = key; } },
                titleLabel: label(), statusLabel: label(), powerLabel: label(), rewards: { configure() {} },
                enemyLabels: Array.from({ length: 6 }, label), enemyIcons: Array.from({ length: 6 }, sprite),
                close: () => detail.runClose(),
            });
            detail.runOpen({
                floor: { floor: 4, recommendedPower: 1, firstRewards: [], sweepRewards: [], enemies: [] },
                canChallenge: () => false, challenge: () => {}, sweep: () => {},
            });
            detail.runOpen({
                floor: { floor, recommendedPower: 1, firstRewards: [], sweepRewards: [], enemies: [] },
                canChallenge: () => floor === 3, challenge: () => { action = "challenge"; }, sweep: () => { action = "sweep"; },
            });
            assert.equal(challengeButton.interactable, floor === 2 || floor === 3);
            assert.equal(caption, floor === 2 ? "tower.sweep" : "progressUi.challenge");
            assert.ok(reportButton.interactable);
            reportButton.node.emit(Button.EventType.CLICK);
            assert.deepEqual(opened.pop(), [TowerReportView, { floor }]);
            challengeButton.node.emit(Button.EventType.CLICK);
            assert.equal(action, floor === 2 ? "sweep" : floor === 3 ? "challenge" : "");
            detail.runClose();
            reportButton.node.emit(Button.EventType.CLICK);
            assert.equal(opened.length, 0);
        }
    } finally {
        GlobalUI.instance.openChild = original;
        TowerModel.instance.reset();
    }
}

/** 让同一复用行先后绑定两个槽位，完整走点击、过期刷新、只读回放及关窗取消。 */
async function checkReports(locale: string): Promise<void> {
    await installUiLocale(locale);
    checkFullTower();
    const ja = locale === "ja";
    const floor = ja ? 1300 : 71;
    const messages = ["TOWER_FLOOR", "TOWER_REPORT_SLOT", "TOWER_REPORT_NOT_FOUND",
        "TOWER_REPORT_EXPIRED", "TOWER_REPORT_TOO_LARGE"].map(code => MainSocketOptionsUtils.formatFailure(code));
    assert.ok(messages.every(Boolean) && new Set(messages).size === messages.length);
    if (!ja) {
        assert.equal(messages[3], "战报已更新，已为你刷新");
    }
    const controller = TowerController.instance;
    const model = TowerModel.instance;
    const requests: { name: string; body: unknown; reply(data: unknown): void; fail(error: unknown): void }[] = [];
    const operations = {
        async deliver(name, body, accept, fail) {
            requests.push({ name, body, fail, reply: data => accept({ version: 1, kind: "response", ok: true, name, body: data }) });
        },
    } as AccountOperations;
    const next = (protocol: string, body: unknown) => {
        const request = requests.shift()!;
        assert.equal(request.name, protocol);
        assert.deepEqual(request.body, body);
        return request;
    };
    const hero = { templateId: 10105011, position: 1, level: 88, star: 5 };
    const lowest: TowerReportSummary = {
        slot: "LOWEST_POWER", reportId: "first", roleName: "旅人", avatarId: 1, avatarFrameId: 0,
        combatPower: 12345, heroes: [hero],
    };
    const self: TowerReportSummary = { ...lowest, slot: "SELF_RECENT", heroes: [hero, { ...hero, position: 2 }] };
    const content = new Node();
    const panel = new Node().addComponent(UITransform);
    const battleHost = new Node(), emptyLabel = label();
    const page = new Node().addComponent(TowerReportView);
    let rows: readonly TowerReportSummary[] = [];
    Object.assign(page, {
        panel, battleHost, emptyLabel, closeButton: button(), close: () => page.runClose(),
        reports: { list: { node: content, setData: (items: readonly TowerReportSummary[]) => { rows = items; } } },
    });
    const cell = new TowerReportCell();
    const replayButton = button(), lowestRibbon = new Node(), selfRibbon = new Node();
    const slotLabel = label(), powerLabel = label(), nameLabel = label();
    const heroIcons = Array.from({ length: 6 }, sprite);
    const heroLevels = Array.from({ length: 6 }, label), heroStars = Array.from({ length: 6 }, label);
    Object.assign(cell, {
        replayButton, lowestRibbon, selfRibbon, slotLabel, powerLabel, nameLabel,
        avatar: sprite(), avatarFrame: sprite(), heroIcons, heroLevels, heroStars,
    });
    cell["onLoad"]();
    const render = (index: number) => content.emit(SuperContent.RENDER_ITEM, { getComponent: () => cell }, rows[index], index);
    const click = () => replayButton.node.emit(Button.EventType.CLICK);
    const original = { open: ComicBattleStage.open, encode: BattleReplayUtils.encodeVerified,
        setSprite: GlobalRes.setSprite, find: HeroCatalog.find, toast: GlobalUI.instance.toast, child: GlobalUI.instance.openChild };
    const toasts: string[] = [];
    const plays: Parameters<typeof ComicBattleStage.open>[] = [];
    const replay = { scenario: "tower:" + floor }, bytes = new Uint8Array([1, 2, 3]);
    let results = 0, stopped = 0, rewards = 0;
    GlobalRes.setSprite = () => {};
    HeroCatalog.find = templateId => ({ templateId, name: "英雄", icon: "icon/" + templateId, elem: 1 });
    BattleReplayUtils.encodeVerified = data => { assert.equal(data, replay); return bytes; };
    ComicBattleStage.open = async (...args) => { plays.push(args); return () => { stopped++; }; };
    Object.assign(GlobalUI.instance, { toast: (message: string) => toasts.push(message), openChild: async () => { results++; } });
    controller.configure(operations, { restoreActual: () => { rewards++; } });
    controller.initialize();
    try {
        checkReportEntry();
        page.runOpen({ floor });
        const stale = next(Protocol.TOWER_REPORTS, { floor });
        page.runClose();
        page.runOpen({ floor });
        stale.reply({ floor, entries: [] });
        assert.equal(model.reports, null);
        assert.ok(!emptyLabel.node.active);
        next(Protocol.TOWER_REPORTS, { floor }).reply({ floor, entries: [self, lowest] });
        assert.deepEqual(rows, [self, lowest]);
        render(0);
        assert.equal(slotLabel.string, ja ? "自分の直近" : "本人最近");
        assert.ok(selfRibbon.active && !lowestRibbon.active && heroIcons[1].node.parent!.active);
        render(1);
        assert.equal(slotLabel.string, ja ? "最低戦力" : "最低战力");
        assert.ok(!selfRibbon.active && lowestRibbon.active && !heroIcons[1].node.parent!.active);
        assert.equal(nameLabel.string, "旅人");
        assert.equal(powerLabel.string, ja ? "戦力 1.2万" : "战力 1.2万");
        assert.equal(heroLevels[0].string, "Lv.88");
        assert.equal(heroStars[0].string, GlobalI18n.instance.t("hero.growth.stars", 5));
        click();
        click();
        const expired = new SocketFailure("TOWER_REPORT_EXPIRED", messages[3]);
        next(Protocol.TOWER_REPORT, { floor, slot: lowest.slot, reportId: lowest.reportId }).fail(expired);
        assert.deepEqual(toasts, [messages[3]]);
        const replacement = { ...lowest, reportId: "second" };
        next(Protocol.TOWER_REPORTS, { floor }).reply({ floor, entries: [replacement, self] });
        assert.deepEqual(rows, [replacement, self]);
        assert.equal(plays.length, 0);
        assert.equal(requests.length, 0);
        render(1);
        click();
        const selected = { floor, slot: self.slot, reportId: self.reportId };
        next(Protocol.TOWER_REPORT, selected).reply({ ...selected, replay });
        await Promise.resolve();
        assert.equal(plays.length, 1);
        assert.equal(plays[0][0], battleHost);
        assert.equal(plays[0][1], bytes);
        assert.ok(battleHost.active && !panel.node.active);
        click();
        await plays[0][2].complete!(true);
        assert.ok(!battleHost.active && panel.node.active);
        assert.equal(stopped, 1);
        assert.equal(results + rewards + requests.length, 0);
        assert.equal(model.takeBattle(), null);
        click();
        next(Protocol.TOWER_REPORT, selected).reply({ ...selected, replay });
        assert.equal(plays.length, 2);
        page.runOpen({ floor: 70 });
        await plays[1][2].complete!(true);
        assert.ok(!battleHost.active && panel.node.active && !rows.length);
        assert.equal(stopped, 2);
        assert.equal(GlobalEvent.instance.targetListenerCount(page), 2, "同一弹窗重复打开只绑定一次");
        const oldFloor = next(Protocol.TOWER_REPORTS, { floor: 70 });
        page.runOpen({ floor });
        oldFloor.reply({ floor: 70, entries: [lowest] });
        assert.equal(rows.length, 0);
        next(Protocol.TOWER_REPORTS, { floor }).reply({ floor, entries: [self] });
        render(0);
        click();
        const late = next(Protocol.TOWER_REPORT, selected);
        page.runClose();
        assert.equal(GlobalEvent.instance.targetListenerCount(page), 0);
        page.runOpen({ floor: 70 });
        late.fail(expired);
        assert.equal(toasts.length, 1);
        next(Protocol.TOWER_REPORTS, { floor: 70 }).reply({ floor: 70, entries: [] });
        assert.ok(emptyLabel.node.active && !rows.length);
        page.runOpen({ floor });
        next(Protocol.TOWER_REPORTS, { floor }).reply({ floor, entries: [self] });
        render(0);
        click();
        const lateReplay = next(Protocol.TOWER_REPORT, selected);
        page.runClose();
        lateReplay.reply({ ...selected, replay });
        assert.equal(plays.length, 2, "关窗后不交付旧回放");
        page.runOpen({ floor: 2 });
        const oldAccount = next(Protocol.TOWER_REPORTS, { floor: 2 });
        controller.resetSession();
        oldAccount.reply({ floor: 2, entries: [self] });
        assert.equal(model.reports, null);
        assert.equal(model.reportReplay, null);
        assert.equal(requests.length, 0);
    } finally {
        page.runClose();
        replayButton.node.destroy();
        cell["onDestroy"]();
        controller.dispose();
        ComicBattleStage.open = original.open;
        BattleReplayUtils.encodeVerified = original.encode;
        GlobalRes.setSprite = original.setSprite;
        HeroCatalog.find = original.find;
        GlobalUI.instance.openChild = original.child;
        GlobalUI.instance.toast = original.toast;
    }
}

async function main(): Promise<void> {
    const storage = sys.localStorage;
    Object.assign(sys, { localStorage: { getItem: () => null } });
    try {
        checkFloorCatalog();
        checkMilestoneHitArea();
        await checkReports("zh-Hans");
        await checkReports("ja");
    } finally {
        Object.assign(sys, { localStorage: storage });
    }
    console.log("PASS 幻境塔全 1300 层与焦点覆盖、118 档缺档跳转及封顶、排行、双语双槽和空态、战报过期刷新、只读回放、关窗及换号隔离");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
