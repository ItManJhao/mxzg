/** 月度基金报酬日格。复用背包道具框，按页传入的领取状态更换日期副标。 */
import { _decorator, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { MonthFundDayData } from "../data/FundData";

const { ccclass, property } = _decorator;
type DayStatus = "claimed" | "claimable" | "settlement" | "settled" | "locked";

@ccclass("MonthFundPreviewCell")
export class MonthFundPreviewCell extends Component {
    @property(BagItemView) private reward!: BagItemView;
    @property(Label) private dayLabel!: Label;
    @property(Label) private statusLabel!: Label;
    @property(Node) private availableGlow!: Node;

    /** 复用格重新绑定日期、权威状态及该日唯一配置奖励。 */
    public render(day: MonthFundDayData, status: DayStatus): void {
        const reward = day.rewards[0];
        this.reward.show(reward ?? null, false, reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : undefined, false);
        this.availableGlow.active = status === "claimable";
        const i18n = GlobalI18n.instance;
        this.dayLabel.string = i18n.t("commerce.fund.month.previewDay", day.day);
        this.statusLabel.string = i18n.t(status === "settled" ? "commerce.fund.month.settled" : "commerce.fund.month.day." + status);
    }
}
