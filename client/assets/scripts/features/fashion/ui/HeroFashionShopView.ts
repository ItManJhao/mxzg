/** 永久皮肤商店。双入口共用开店校验，商品与赠品取同源表，预占、禁购和沙盒权限取角色状态。 */
import { _decorator, Node } from "cc";
import { HERO_FASHION_RULES } from "../../../game/config/HeroFashionRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { CommerceSandboxView } from "../../commerce/ui/CommerceSandboxView";
import { CommerceEvent } from "../../commerce/utils/CommerceEvent";
import { CommerceDisplayUtils } from "../../commerce/utils/CommerceDisplayUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroFashionController } from "../HeroFashionController";
import { HeroFashionUtils } from "../utils/HeroFashionUtils";
import { HeroFashionDialog } from "./HeroFashionDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-fashion-shop",
    prefab: "bundles/module/fashion/prefabs/HeroFashionShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroFashionShopView")
export class HeroFashionShopView extends HeroFashionDialog<void> {
    @property([Node]) private stages: Node[] = [];
    @property([Node]) private faces: Node[] = [];
    @property([I18nText]) private names: I18nText[] = [];
    @property([I18nText]) private heroes: I18nText[] = [];
    @property([I18nText]) private gifts: I18nText[] = [];
    @property([I18nText]) private prices: I18nText[] = [];
    @property([I18nText]) private captions: I18nText[] = [];
    @property([UIButton]) private buy: UIButton[] = [];
    @property(I18nText) private notice!: I18nText;

    /** 门槛状态每次取新，发起页负责在关闭时取消导航。 */
    public static request(parent: BaseView): void {
        HeroFashionController.instance.checkShop(() => {
            void GlobalUI.instance.openChild(parent, HeroFashionShopView).catch(() => {});
        });
    }

    /** 继续未完成订单时沿用冻结的建单号与目录版本。 */
    public onOpen(): void {
        HERO_FASHION_RULES.shops.forEach((row, index) => {
            this.preview(this.stages[index], this.faces[index], row.fashionId, true);
            this.onClick(this.buy[index].node, () => this.controller.buy(row.productId));
        });
        this.onEvent(CommerceEvent.SandboxReady, () => CommerceSandboxView.openFashion(this));
        this.show(() => this.render(), true);
    }

    private render(): void {
        const shop = this.controller.model.state?.shop;
        const locale = GlobalI18n.instance.locale;
        this.notice.setKey(shop?.sandboxEnabled ? "fashion.sandbox" : "fashion.disabled");
        HERO_FASHION_RULES.shops.forEach((row, index) => {
            const fashion = HeroFashionUtils.definition(row.fashionId)!;
            this.names[index].setKey(String(fashion.nameKey));
            this.heroes[index].setKey("fashion.owner", HeroCatalog.find(fashion.templateId)!.name);
            this.gifts[index].setKey("fashion.gift", row.diamonds.toLocaleString("en-US"));
            const price = CommerceDisplayUtils.formatPrice("CNY", row.priceCents, locale);
            this.prices[index].setKey("fashion.price", price);
            const pending = this.controller.pending(row.productId);
            const blocked = !pending && shop?.blockedFashionIds.includes(row.fashionId);
            this.captions[index].setKey(blocked ? "fashion.blocked" : pending ? "fashion.resume" : "fashion.purchase");
            this.buy[index].setDisabled(!this.controller.canBuy || !!blocked);
        });
    }
}
