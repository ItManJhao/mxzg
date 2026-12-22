/** 独立的本服庇护所排行榜。名次与个人行完全按服务器排序，不重算或并入主城五榜。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { ShelterModel } from "../ShelterModel";
import { ShelterRankCell } from "./ShelterRankCell";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import type { RankingEntry } from "../../ranking/data/RankingData";
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-rank",
    prefab: "bundles/module/shelter/prefabs/ShelterRankView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterRankView")
export class ShelterRankView extends ShelterDialog {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private board!: SuperScroll;
    @property(ShelterRankCell) private own!: ShelterRankCell;
    @property(I18nText) private empty!: I18nText;

    public onOpen(): void {
        this.showPanel(this.panel, this.closeButton, () => this.render());
        this.controller.loadRank();
    }

    private render(): void {
        const rank = ShelterModel.instance.rank;
        this.empty.node.active = !rank?.entries.length;
        this.empty.setKey(rank ? "shelter.noRank" : "shelter.loading");
        this.own.node.active = !!rank;
        if (rank) {
            this.own.show(rank.own);
            this.board.list.setData(rank.entries, (node: Node, row: RankingEntry) =>
                node.getComponent(ShelterRankCell)!.show(row));
        }
    }
}
