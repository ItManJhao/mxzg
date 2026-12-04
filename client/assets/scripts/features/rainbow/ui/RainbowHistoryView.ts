/**
 * 彩虹圣殿当前神位的历史弹窗。从控制器读取真实记录，
 * SuperScroll 管理滚动与回收，窗口关闭时拒绝迟到展示。
 */
import type { RainbowHistoryArgs } from "../data/RainbowViewData";
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { RainbowHistory } from "../../../game/protocol/Protocol";
import { RainbowController } from "../RainbowController";
import { RainbowHistoryCell } from "./RainbowHistoryCell";
import { RainbowPresentationUtils } from "../utils/RainbowPresentationUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "rainbow-history", prefab: "bundles/module/rainbow/prefabs/RainbowHistoryView",
    layer: UILayer.Popup, hostId: "remake-modal", cache: false, allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RainbowHistoryView")
export class RainbowHistoryView extends BaseView<RainbowHistoryArgs> {
    /** 记录窗口静态主体。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭记录而不变更下方神位。 */
    @property(Button) private closeButton: Button | null = null;
    /** 虚拟化旧挑战记录。 */
    @property(SuperScroll) private entries: SuperScroll | null = null;
    /** 列表为空时显示本地化说明。 */
    @property(UIStateSwitch) private entriesState!: UIStateSwitch;
    /** 关闭后不再处理已在途的历史返回。 */
    private openForHistory = false;

    /** 绑定本次窗口和关页生命周期，按当前神位请求历史记录。 */
    public onOpen(args?: RainbowHistoryArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.entries) {
            throw new Error("彩虹圣殿挑战记录绑定不完整");
        }
        this.openForHistory = true;
        this.entries.validateBindings();
        this.onClick(this.closeButton, () => this.close());
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => RainbowPresentationUtils.fitPanel(this.node, this.panel!)));
        RainbowController.instance.loadHistory(args.seatId, history => this.paint(history));
    }

    /** 关闭后停止显示网络返回，持久记录仍归模块。 */
    public onClose(): void {
        this.openForHistory = false;
    }

    /** 显示当前神位的冻结记录或空态，记录点击只播放相应场次。 */
    private paint(history: RainbowHistory): void {
        if (!this.openForHistory || this.args?.seatId !== history.seatId) {
            return;
        }
        this.entriesState.setState(history.records.length ? "list" : "empty");
        this.entries!.list.setData(history.records, (node, row) => {
            node.getComponent(RainbowHistoryCell)!.render(row, () => {
                if (this.openForHistory && !RainbowController.instance.busy) {
                    this.args?.replay(row.battleId, () => this.openForHistory);
                }
            });
        });
    }
}
