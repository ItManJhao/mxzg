/** 幻境之塔楼层格：渲染当前进度、右侧楼层标识与操作提示，点击走 SuperContent。 */
import { _decorator, Button, Color, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { UiKitUtils } from "../../../framework/ui/UiKitUtils";
import type { TowerFloor } from "../TowerModel";

const { ccclass, property } = _decorator;

/** 当前层标题醒目，已达和未达标题分别以普通金色、暗色表示。 */
const CURRENT_TITLE = new Color(255, 255, 255);
const REACHED_TITLE = new Color(215, 189, 144);
const LOCKED_TITLE = new Color(143, 126, 112);

/** 每层与当前进度的关系，由窗口按服务器层数计算。 */
export type TowerFloorStatus = "locked" | "passed" | "sweep" | "current";

@ccclass("TowerFloorCell")
export class TowerFloorCell extends Component {
    /** 显示本卡对应层数。 */
    @property(Label) private floorLabel: Label | null = null;
    /** 展示当前层的挑战、通关或锁定状态。 */
    @property(Label) private statusLabel: Label | null = null;
    /** 整层均可点击检查，忙时取消该格选择。 */
    @property(Button) private actionButton: Button | null = null;
    /** 高亮挑战或扫荡时才显示的底板。 */
    @property(Node) private actionArtwork: Node | null = null;
    /** 展示已通关或未解锁楼层仍可查看详情。 */
    @property(Node) private inspectHint: Node | null = null;
    /** 按按钮当前用途展示。 */
    @property(Label) private actionLabel: Label | null = null;
    /** 原关卡底图，随锁定状态交换。 */
    @property(Sprite) private background: Sprite | null = null;
    /** 楼层标题牌跟随解锁状态变色。 */
    @property(Sprite) private floorTitle: Sprite | null = null;
    /** 旧版未到达层的暗色地板。 */
    @property(SpriteFrame) private lockedFloor: SpriteFrame | null = null;
    /** 旧版可挑战及已通过的彩色地板。 */
    @property(SpriteFrame) private reachedFloor: SpriteFrame | null = null;
    /** 格子复用时刷新标题、状态与操作，楼层点击由父页的列表事件处理。 */
    public render(floor: TowerFloor, status: TowerFloorStatus, enabled: boolean, price: number): void {
        this.background!.spriteFrame = status === "locked" ? this.lockedFloor : this.reachedFloor;
        this.floorTitle!.color = status === "current" ? CURRENT_TITLE : status === "locked" ? LOCKED_TITLE : REACHED_TITLE;
        this.floorLabel!.string = `第 ${floor.floor} 层`;
        this.statusLabel!.string = status === "locked" ? "未解锁" : status === "current"
            ? `推荐战力 ${UiKitUtils.formatAmount(floor.recommendedPower)}` : "已通关";
        this.actionArtwork!.active = status === "sweep" || status === "current";
        this.inspectHint!.active = status === "locked" || status === "passed";
        this.actionLabel!.string = status === "sweep" && price > 0 ? `扫荡 · ${price}钻`
            : status === "sweep" ? "扫荡" : "挑战";
        this.actionButton!.interactable = enabled;
    }
}
