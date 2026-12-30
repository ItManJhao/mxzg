/** 时空魔塔本服排行。榜外的本人展示真实名次，赛季切换时等待控制器补读新榜。 */
import { _decorator } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { TimeTowerRankEntry } from "../data/TimeTowerData";
import { TimeTowerEvent } from "../utils/TimeTowerEvent";
import { TimeTowerDialog } from "./TimeTowerDialog";
import { TimeTowerRankCell } from "./TimeTowerRankCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "timetower-rank",
    prefab: "bundles/module/timetower/prefabs/TimeTowerRankView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TimeTowerRankView")
export class TimeTowerRankView extends TimeTowerDialog<void> {
    @property(SuperScroll) private board!: SuperScroll;
    @property(TimeTowerRankCell) private own!: TimeTowerRankCell;
    @property(I18nText) private empty!: I18nText;
    @property(I18nText) private date!: I18nText;
    @property(I18nText) private total!: I18nText;

    /** 每次进入读取所看赛季，服务端的榜单顺序不再二次排序。 */
    public onOpen(): void {
        this.onEvent(TimeTowerEvent.RankFailed, this.close);
        this.bindScroll<TimeTowerRankEntry>(this.board,
            (node, entry) => node.getComponent(TimeTowerRankCell)!.show(entry));
        this.controller.loadRank();
        this.showPanel(() => {
            const day = this.controller.state?.seasonWeek;
            this.date.setKey("timetower.rankTop", day ?? "");
            const rank = this.controller.rank;
            const ready = !!rank && rank.seasonWeek === day;
            this.own.node.active = ready;
            this.board.node.active = ready;
            this.total.node.active = ready;
            this.empty.node.active = !ready || !rank.entries.length;
            this.empty.setKey(ready ? "timetower.empty" : "timetower.loading");
            if (ready) {
                this.total.setKey("timetower.rankSum", rank.own.currentLayer);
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
