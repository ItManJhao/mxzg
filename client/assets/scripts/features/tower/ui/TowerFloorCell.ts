/** 幻境之塔楼层格：渲染当前进度、右侧楼层标识与操作提示，点击走 SuperContent。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TowerFloorData } from "../data/TowerModelData";
import type { TowerFloorStatus } from "../data/TowerViewData";
import { _decorator, Button, Color, Component, Label, Node, Sprite, SpriteFrame } from "cc";

const { ccclass, property } = _decorator;

/** 当前层标题醒目，已达和未达标题分别以普通金色、暗色表示。 */
const CURRENT_TITLE = new Color(255, 255, 255);
const REACHED_TITLE = new Color(215, 189, 144);
const LOCKED_TITLE = new Color(143, 126, 112);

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
    public render(floor: TowerFloorData, status: TowerFloorStatus, enabled: boolean, price: number): void {
        this.background!.spriteFrame = status === "locked" ? this.lockedFloor : this.reachedFloor;
        this.floorTitle!.color = status === "current" ? CURRENT_TITLE : status === "locked" ? LOCKED_TITLE : REACHED_TITLE;
        this.floorLabel!.string = GlobalI18n.instance.t("progressUi.floor", floor.floor);
        this.statusLabel!.string = status === "locked" ? GlobalI18n.instance.t("tower.locked") : status === "current"
            ? GlobalI18n.instance.t("tower.power", LocalizedNumberUtils.formatCompact(floor.recommendedPower)) : GlobalI18n.instance.t("progressUi.floorCleared");
        this.actionArtwork!.active = status === "sweep" || status === "current";
        this.inspectHint!.active = status === "locked" || status === "passed";
        this.actionLabel!.string = status === "sweep" && price > 0 ? GlobalI18n.instance.t("tower.sweepPrice", LocalizedNumberUtils.formatCompact(price))
            : status === "sweep" ? GlobalI18n.instance.t("tower.sweep") : GlobalI18n.instance.t("progressUi.challenge");
        this.actionButton!.interactable = enabled;
    }
}
