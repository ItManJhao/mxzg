/** 本服遗迹总星榜。前五十名复用虚拟列表，本人行独立保留服务端给出的真实名次。 */
import { _decorator, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import type { RankingEntry } from "../../ranking/data/RankingData";
import { RuinsRankCell } from "./RuinsRankCell";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsDialog } from "./RuinsDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "ruins-rank",
    prefab: "bundles/module/ruins/prefabs/RuinsRankView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RuinsRankView")
export class RuinsRankView extends RuinsDialog {
    @property(SuperScroll) private board!: SuperScroll;
    @property(RuinsRankCell) private own!: RuinsRankCell;
    @property(I18nText) private empty!: I18nText;

    /** 首次进入及重开都补读本服榜单。 */
    public onOpen(): void {
        this.showPanel(() => {
            const rank = this.controller.rank;
            this.empty.node.active = !rank?.entries.length;
            this.empty.setKey(rank ? "ruins.noRank" : "ruins.loading");
            this.own.node.active = !!rank;
            if (rank) {
                this.own.show(rank.own);
                this.board.list.setData(rank.entries, (node: Node, entry: RankingEntry) =>
                    node.getComponent(RuinsRankCell)!.show(entry));
            }
        });
        this.controller.loadRank();
    }
}
