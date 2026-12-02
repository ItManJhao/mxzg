/** 原竞技场战报弹窗。列表来自当前已认证竞技场状态，重播只读取冻结结果。 */
import type { ArenaHistoryData } from "../data/ArenaModelData";
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ArenaController } from "../ArenaController";
import { ArenaModel } from "../ArenaModel";
import { ArenaEntryCell } from "./ArenaEntryCell";
import { ArenaEvent } from "../utils/ArenaEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "arena-history",
    prefab: "bundles/module/arena/prefabs/ArenaHistoryView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ArenaHistoryView")
export class ArenaHistoryView extends BaseView {
    /** 旧色卡整体随视口缩放。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭记录并回到竞技场。 */
    @property(Button) private closeButton: Button | null = null;
    /** 重用竞技场列表项，数据只取真实场次。 */
    @property(SuperScroll) private entries: SuperScroll | null = null;

    /** 当前窗口绑定返回键、视口与最新战报索引。 */
    public onOpen(): void {
        this.entries!.validateBindings();
        const closeNode = this.closeButton!.node;
        this.onClick(closeNode, this.close);
        this.onEvent(ArenaEvent.Updated, this.paint);
        this.bindPanelScale(this.panel!);
        this.paint();
    }

    /** 历史行选择后关闭此窗，保持下方竞技场负责播放。 */
    private paint(): void {
        const records = ArenaModel.instance.state?.history ?? [];
        this.entries!.list.setData<ArenaHistoryData>(records, (node, record) => {
            node.getComponent(ArenaEntryCell)!.render(record, !ArenaController.instance.busy, () => {
                if (!ArenaController.instance.busy) {
                    this.close();
                    ArenaController.instance.replay(record);
                }
            });
        });
    }
}
