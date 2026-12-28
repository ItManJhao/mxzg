/** 开放券的背包专窗。数量和预估返还为窗口草稿，实际返还仅由控制器按回执提示。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroFashionEvent } from "../utils/HeroFashionEvent";
import { HeroFashionUtils } from "../utils/HeroFashionUtils";
import { HeroFashionDialog } from "./HeroFashionDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-fashion-voucher",
    prefab: "bundles/module/fashion/prefabs/HeroFashionVoucherView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroFashionVoucherView")
export class HeroFashionVoucherView extends HeroFashionDialog<{ itemId: number }> {
    @property(Node) private stage!: Node;
    @property(Node) private face!: Node;
    @property(Button) private minus!: Button;
    @property(Button) private plus!: Button;
    @property(Button) private all!: Button;
    @property(UIButton) private activateButton!: UIButton;
    @property(UIButton) private recycle!: UIButton;
    @property(I18nText) private titleText!: I18nText;
    @property(I18nText) private owner!: I18nText;
    @property(I18nText) private stock!: I18nText;
    @property(I18nText) private amount!: I18nText;
    @property(I18nText) private refund!: I18nText;
    @property(I18nText) private activateText!: I18nText;
    private count = 1;

    /** 激活只发送背包当前点击的物品 ID。 */
    public onOpen({ itemId }: { itemId: number }): void {
        const { fashion, ticket } = HeroFashionUtils.ticket(itemId)!;
        this.preview(this.stage, this.face, fashion.fashionId);
        this.onClick(this.minus, () => this.select(this.count - 1));
        this.onClick(this.plus, () => this.select(this.count + 1));
        this.onClick(this.all, () => this.select(BagModel.instance.quantity(itemId)));
        this.onClick(this.activateButton.node, () => this.activate(itemId));
        this.onClick(this.recycle.node, () => {
            const quantity = this.count;
            const i18n = GlobalI18n.instance;
            const name = i18n.t(ticket.seconds ? "fashion.trial" : "fashion.forever");
            const message = i18n.t("fashion.confirm", i18n.t(fashion.nameKey), name, quantity, quantity * ticket.fragments);
            this.confirm("fashion.recycle", message, () => this.controller.decompose(itemId, quantity));
        });
        this.onEvent(HeroFashionEvent.SETTLED, receipt => {
            if (receipt.fashionId === fashion.fashionId) {
                this.close();
            }
        });
        this.show(() => {
            const stock = BagModel.instance.quantity(itemId);
            if (!stock) {
                this.close();
                return;
            }
            this.titleText.setKey(String(fashion.nameKey));
            this.owner.setKey("fashion.owner", HeroCatalog.find(fashion.templateId)!.name);
            this.stock.setKey(ticket.seconds ? "fashion.trialStock" : "fashion.foreverStock", stock);
            this.select(this.count);
            const replace = !ticket.seconds && this.controller.model.find(fashion.fashionId)?.endTimeSeconds;
            this.activateText.setKey(replace ? "fashion.convert" : ticket.seconds ? "fashion.activateTrial" : "fashion.activatePermanent");
            this.activateButton.setDisabled(!this.controller.model.state || this.controller.busy);
            this.recycle.setDisabled(this.controller.busy);
        });
    }

    /** 库存变化也需同步裁剪草稿。 */
    private select(value: number): void {
        const itemId = this.args!.itemId;
        const { ticket } = HeroFashionUtils.ticket(itemId)!;
        const stock = BagModel.instance.quantity(itemId);
        this.count = Math.max(1, Math.min(value, stock));
        this.amount.setKey("fashion.amount", this.count);
        this.refund.setKey("fashion.return", this.count * ticket.fragments);
    }
}
