/** 羁绊之心熔炼。幻化窗与背包共用，页面只保留选择份数，扣发与余额以资产推送为准。 */
import { _decorator, Button, Label, UITransform } from "cc";
import { GODDESS_FASHION_RULES } from "../../../game/config/GoddessFashionRules.generated";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GoddessFashionController } from "../GoddessFashionController";
import { GoddessFashionEvent } from "../utils/GoddessFashionEvent";
import { GoddessFashionUtils } from "../utils/GoddessFashionUtils";

const { ccclass, property } = _decorator;
const { recipe } = GODDESS_FASHION_RULES;

@UIRegistry.view({
    id: "goddess-fashion-smelt",
    prefab: "bundles/module/goddess/prefabs/GoddessFashionSmeltView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GoddessFashionSmeltView")
export class GoddessFashionSmeltView extends BaseView<void> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private decrease!: Button;
    @property(Button) private increase!: Button;
    @property(Button) private maximum!: Button;
    @property(I18nText) private recipe!: I18nText;
    @property(I18nText) private hearts!: I18nText;
    @property(I18nText) private spirit!: I18nText;
    @property(Label) private quantity!: Label;
    @property(I18nText) private preview!: I18nText;
    @property(UIButton) private confirmButton!: UIButton;
    @property(I18nText) private confirmText!: I18nText;

    private readonly controller = GoddessFashionController.instance;
    private count = 1;
    private requestId?: string;

    /** 当次完成后退出，回到打开此窗的幻化页或背包。 */
    public onOpen(): void {
        this.requestId = undefined;
        this.bindPanelScale(this.panel, 0.96, 0.9);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.decrease, () => this.choose(this.count - 1));
        this.onClick(this.increase, () => this.choose(this.count + 1));
        this.onClick(this.maximum, () => this.choose(this.limit));
        this.onClick(this.confirmButton.node, this.confirm);
        this.onEvent(GoddessFashionEvent.UPDATED, this.render);
        this.onEvent(GoddessFashionEvent.SETTLED, id => {
            if (id === this.requestId) {
                this.close();
            }
        });
        this.controller.refresh();
        this.recipe.setKey("goddess.fashion.recipe", recipe.rewardQuantity);
        this.render();
    }

    private get limit(): number {
        return GoddessFashionUtils.smeltLimit(this.controller.hearts);
    }

    private choose(count: number): void {
        this.count = count;
        this.render();
    }

    /** 余额变化后立即重新夹紧份数。零库存显示零份与购买入口，绝不发送零份请求。 */
    private render(): void {
        const available = this.limit;
        this.count = Math.min(available, Math.max(1, this.count));
        this.quantity.string = String(this.count);
        this.decrease.interactable = this.count > 1;
        this.increase.interactable = this.maximum.interactable = this.count < available;
        this.hearts.setKey("goddess.fashion.held", this.controller.hearts.toLocaleString("en-US"));
        this.spirit.setKey("goddess.fashion.held", this.controller.spirit.toLocaleString("en-US"));
        if (available) {
            this.preview.setKey("goddess.fashion.preview", this.count * recipe.costQuantity, this.count * recipe.rewardQuantity);
        } else {
            this.preview.setKey("socket.failure.GODDESS_FASHION_HEART_LACK");
        }
        this.confirmText.setKey(available ? "goddess.fashion.confirm" : "goddess.fashion.market");
        this.confirmButton.setDisabled(this.controller.busy);
    }

    private confirm(): void {
        if (this.limit) {
            this.requestId = this.controller.smelt(this.count);
        } else {
            this.close();
            GlobalEvent.instance.emit(GoddessFashionEvent.STALL, undefined);
        }
    }
}
