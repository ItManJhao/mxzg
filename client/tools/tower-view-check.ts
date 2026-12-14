/** 从塔页和楼层格 Prefab 读取热区，模拟同一高度的奖励按钮与第三层卡片点击。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { AudioSource, Button, Label, Node, UITransform } from "cc";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { TowerController } from "../assets/scripts/features/tower/TowerController";
import { TowerModel } from "../assets/scripts/features/tower/TowerModel";
import type { TowerFloorData, TowerState } from "../assets/scripts/features/tower/data/TowerModelData";
import { TowerFloorDetailView } from "../assets/scripts/features/tower/ui/TowerFloorDetailView";
import { TowerMilestoneView } from "../assets/scripts/features/tower/ui/TowerMilestoneView";
import { TowerView } from "../assets/scripts/features/tower/ui/TowerView";
import { RankingDetailView } from "../assets/scripts/features/ranking/ui/RankingDetailView";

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
        const click = (x: number, y: number) => {
            if ([scrollRect, maskRect, contentRect, third].every(rect => contains(rect, x, y))) {
                contentNode.emit(SuperContent.SELECT_ITEM, floor, 2);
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

checkMilestoneHitArea();
console.log("PASS 幻境之塔奖励按钮中心和四边、右侧第三层点击互不拦截");
