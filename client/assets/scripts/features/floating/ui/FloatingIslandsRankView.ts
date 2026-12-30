/** 浮空岛本服排行。榜外的本人展示真实名次，场次切换时等待控制器补读新榜。 */
import { _decorator } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { FloatingIslandsRankEntry } from "../data/FloatingIslandsData";
import { FloatingIslandsEvent } from "../utils/FloatingIslandsEvent";
import { FloatingIslandsDialog } from "./FloatingIslandsDialog";
import { FloatingIslandsRankCell } from "./FloatingIslandsRankCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "floating-rank",
    prefab: "bundles/module/floating/prefabs/FloatingIslandsRankView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("FloatingIslandsRankView")
export class FloatingIslandsRankView extends FloatingIslandsDialog<void> {
    @property(SuperScroll) private board!: SuperScroll;
    @property(FloatingIslandsRankCell) private own!: FloatingIslandsRankCell;
    @property(I18nText) private empty!: I18nText;
    @property(I18nText) private date!: I18nText;
    @property(I18nText) private total!: I18nText;

    /** 每次进入读取所看场次，服务端的榜单顺序不再二次排序。 */
    public onOpen(): void {
        this.onEvent(FloatingIslandsEvent.RankFailed, this.close);
        this.bindScroll<FloatingIslandsRankEntry>(this.board,
            (node, entry) => node.getComponent(FloatingIslandsRankCell)!.show(entry));
        this.controller.loadRank();
        this.showPanel(() => {
            const day = this.controller.state?.sessionDay;
            this.date.setKey("floating.rankTop", day ?? "");
            const rank = this.controller.rank;
            const ready = !!rank && rank.sessionDay === day;
            this.own.node.active = ready;
            this.board.node.active = ready;
            this.total.node.active = ready;
            this.empty.node.active = !ready || !rank.entries.length;
            this.empty.setKey(ready ? "floating.empty" : "floating.loading");
            if (ready) {
                this.total.setKey("floating.rankSum", rank.serverTotalDamage);
                this.own.show(rank.own);
                this.board.list.setData(rank.entries);
            }
        });
    }

    /** 关闭后不再重试排行榜。 */
    public onClose(): void {
        this.controller.cancelRank();
    }
}
