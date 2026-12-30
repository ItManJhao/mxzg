/** 浮空岛结算只认服务器回执中的本次伤害、最佳伤害和实发战令。 */
import { _decorator, Button, Node } from "cc";
import { FLOATING_ISLANDS_RULES } from "../../../game/config/FloatingIslandsRules.generated";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { FloatingIslandsChallengeReceipt } from "../data/FloatingIslandsData";
import { FloatingIslandsDialog } from "./FloatingIslandsDialog";

const { ccclass, property } = _decorator;

interface ResultArgs {
    receipt: FloatingIslandsChallengeReceipt;
    dismiss: () => void;
    replay: () => void;
}

@UIRegistry.view({
    id: "floating-result",
    prefab: "bundles/module/floating/prefabs/FloatingIslandsResultView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("FloatingIslandsResultView")
export class FloatingIslandsResultView extends FloatingIslandsDialog<ResultArgs> {
    @property(I18nText) private damage!: I18nText;
    @property(I18nText) private best!: I18nText;
    @property(Node) private icon!: Node;
    @property(I18nText) private reward!: I18nText;
    @property(I18nText) private notice!: I18nText;
    @property(Button) private replay!: Button;
    @property(Button) private back!: Button;

    /** 返回确认消费结果，重播后仍回到本份回执。 */
    public onOpen({ receipt, replay, dismiss }: ResultArgs): void {
        const done = () => {
            this.close();
            dismiss();
        };
        this.showPanel(undefined, done);
        this.onClick(this.back, done);
        this.onClick(this.replay, () => {
            this.close();
            replay();
        });
        this.damage.setKey("floating.value", receipt.damage);
        this.best.setKey("floating.value", receipt.bestDamage);
        const token = receipt.rewards[0];
        GlobalRes.setSprite(this.icon, GameAssetPathUtils.item(token.itemId));
        this.reward.setKey("floating.tokens", token.quantity);
        this.notice.setKey("floating.notice", FLOATING_ISLANDS_RULES.endHour);
    }
}
