/** 首通、扫荡和结算各自持有固定奖格，物品详情沿用背包的只读说明。 */
import { _decorator, Component, Node } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { HadesReward } from "../data/HadesData";

const { ccclass, property } = _decorator;

@ccclass("HadesItemSlot")
export class HadesItemSlot extends Component {
    @property(Node) private frame!: Node;
    @property(Node) private icon!: Node;
    @property(I18nText) private amount!: I18nText;

    private reward?: HadesReward;

    /** 未占用的格子隐藏，展示数量按同源表或服务端实发值。 */
    public show(reward?: HadesReward): void {
        this.reward = reward;
        this.node.active = !!reward;
        if (reward) {
            const face = BagItemCatalog.face(reward.itemId, reward.quantity);
            GlobalRes.setSprite(this.frame, face.frame);
            GlobalRes.setSprite(this.icon, [face.icon, face.fallback]);
            this.amount.setKey("hades.value", reward.quantity);
        }
    }

    /** 预览只打开说明，不传入任何可消耗的物品实例。 */
    public inspect(owner: BaseView): void {
        if (this.reward) {
            const { itemId, quantity } = this.reward;
            void GlobalUI.instance.openChild(owner, BagInfoView, {
                source: "description", face: BagItemCatalog.face(itemId, quantity),
            }).catch(() => { /* 开窗失败由公共入口提示。 */ });
        }
    }
}
