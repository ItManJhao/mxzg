/** 产物与战利品预览格。通过背包目录取得品质框、图标及物品说明，数量取配置或领奖回执。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RuinsReward } from "../data/RuinsData";

const { ccclass, property } = _decorator;

@ccclass("RuinsItemSlot")
export class RuinsItemSlot extends Component {
    @property(Node) private frame!: Node;
    @property(Node) private icon!: Node;
    @property(I18nText) private amount!: I18nText;
    private reward?: RuinsReward;

    /** 入口产物使用零数量语义，实际奖励才标注数量。 */
    public show(reward?: RuinsReward, locked = false): void {
        this.reward = reward;
        this.node.active = !!reward;
        if (!reward) {
            return;
        }
        const face = BagItemCatalog.face(reward.itemId, reward.quantity);
        GlobalRes.setSprite(this.frame, face.frame);
        GlobalRes.setSprite(this.icon, [face.icon, face.fallback]);
        this.frame.getComponent(Sprite)!.grayscale = locked;
        this.icon.getComponent(Sprite)!.grayscale = locked;
        this.amount.node.active = reward.quantity > 0;
        this.amount.setKey("ruins.qty", reward.quantity);
    }

    /** 说明模式不开放背包消耗操作。 */
    public inspect(owner: BaseView): void {
        if (!this.reward) {
            return;
        }
        const { itemId, quantity } = this.reward;
        const face = BagItemCatalog.face(itemId, quantity);
        void GlobalUI.instance.openChild(owner, BagInfoView, {
            source: "description",
            face: quantity ? face : { ...face, typeLine: GlobalI18n.instance.t("ruins.preview") },
        }).catch(() => { /* 公共窗口管理器负责提示。 */ });
    }
}
