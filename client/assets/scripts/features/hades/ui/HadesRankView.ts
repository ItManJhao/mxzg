/** 分域本服前百排行。列表使用服务端顺序，固定本人行不参与虚拟滚动。 */
import { _decorator, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { HadesRankEntry } from "../data/HadesData";
import { HadesEvent } from "../utils/HadesEvent";
import { HadesDialog } from "./HadesDialog";
import { HadesRankCell } from "./HadesRankCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hades-rank",
    prefab: "bundles/module/hades/prefabs/HadesRankView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HadesRankView")
export class HadesRankView extends HadesDialog<number> {
    @property(SuperScroll) private board!: SuperScroll;
    @property(HadesRankCell) private own!: HadesRankCell;
    @property(I18nText) private empty!: I18nText;
    @property(I18nText) private domainTitle!: I18nText;

    /** 不在新域的读取期间复用另一域的名次。 */
    public onOpen(domain: number): void {
        this.domainTitle.setKey("hades.top", GlobalI18n.instance.t("hades.domain" + domain));
        this.onEvent(HadesEvent.RankFailed, failedDomain => {
            if (failedDomain === domain) {
                this.close();
            }
        });
        this.controller.loadRank(domain);
        this.showPanel(() => {
            const rank = this.controller.rank;
            const current = rank?.domain === domain;
            this.own.node.active = current;
            this.board.node.active = current;
            this.empty.node.active = !current || !rank.entries.length;
            this.empty.setKey(current ? "hades.empty" : "hades.loading");
            if (current) {
                this.own.show(rank.own);
                this.board.list.setData(rank.entries, (node: Node, entry: HadesRankEntry) =>
                    node.getComponent(HadesRankCell)!.show(entry));
            }
        });
    }

    /** 离开榜单后不再重试，迟到的错误不会打断后续操作。 */
    public onClose(): void {
        this.controller.cancelRank();
    }
}
