/** 庇护所本轮商店。发现的新商品和召商券追加的商品按货架序号共同限购。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterShopCell } from "./ShelterShopCell";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { AccountModel } from "../../account/AccountModel";
import type { ShelterOffer } from "../data/ShelterData";
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-shop",
    prefab: "bundles/module/shelter/prefabs/ShelterShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterShopView")
export class ShelterShopView extends ShelterDialog<{ account: AccountModel }> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private shelf!: SuperScroll;
    @property(UIButton) private summon!: UIButton;
    @property(I18nText) private wallet!: I18nText;
    @property(I18nText) private tickets!: I18nText;
    @property(Node) private empty!: Node;

    public onOpen(): void {
        this.onClick(this.summon.node, () => this.controller.useItem(901604));
        this.onEvent(ShelterEvent.Settled, receipt => {
            if (receipt.operation === "USE_ITEM") {
                GlobalUI.instance.toast(GlobalI18n.instance.t("shelter.added"));
            }
        });
        this.ownListener(this.args!.account.subscribe(() => this.balance()));
        this.showPanel(this.panel, this.closeButton, () => this.render());
    }

    private balance(): void {
        this.wallet.setKey("shelter.wallet", this.args!.account.snapshot.role?.diamonds ?? 0);
    }

    /** 刷新仅使用回包的售罄标记，弹出统一发奖反馈时不提前消费。 */
    private render(): void {
        this.balance();
        const count = this.state.inventory.find(row => row.itemId === 901604)!.quantity;
        this.tickets.setKey("shelter.tickets", count);
        this.summon.setDisabled(!count || this.controller.busy);
        this.empty.active = !this.state.shop.length;
        this.shelf.list.setData(this.state.shop, (node: Node, item: ShelterOffer) => {
            node.getComponent(ShelterShopCell)!.show(item, this.controller.busy, () => this.buy(item), () => {
                const face = BagItemCatalog.face(item.reward.itemId, item.reward.quantity);
                void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face }).catch(() => {});
            });
        });
    }

    /** 确认文案直接显示实扣，折扣不参与二次换算。 */
    private buy(item: ShelterOffer): void {
        const t = GlobalI18n.instance;
        const face = BagItemCatalog.face(item.reward.itemId, item.reward.quantity);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: t.t("shelter.shop"),
            message: t.t("shelter.confirmBuy", item.cost, face.title, item.reward.quantity),
            onConfirm: () => this.controller.shopBuy(item.shopIndex),
        }).catch(() => {});
    }
}
