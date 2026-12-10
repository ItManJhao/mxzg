/** 进阶预览读取战令状态，真实订单由通用 CommerceController 管理。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import type { HeroPassDialogArgs, HeroPassRewardData } from "../data/HeroPassData";
import { HeroPassController } from "../HeroPassController";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";
import { HeroPassEvent } from "../utils/HeroPassEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-pass-premium",
    prefab: "bundles/module/commerce/prefabs/HeroPassPremiumView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("HeroPassPremiumView")
export class HeroPassPremiumView extends BaseView<HeroPassDialogArgs> {
    @property(Node) private panel!: Node;
    @property(Node) private closeButton!: Node;
    @property(Node) private buyButton!: Node;
    @property(I18nText) private buyCaption!: I18nText;
    @property(RewardStrip) private activationRewards!: RewardStrip;
    @property(RewardStrip) private previewRewards!: RewardStrip;

    public onOpen(): void {
        this.bindPanelScale(this.panel.getComponent(UITransform)!, 0.96, 0.9);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.buyButton, () => HeroPassController.instance.buyPremium());
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(HeroPassEvent.Changed, refresh);
        this.onEvent(CommerceEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        CommerceController.instance.ensureQuote();
        this.render();
    }

    /** 价格与实际奖励同时来自本期报价，已进阶仍能查看奖励预览。 */
    private render(): void {
        const pass = HeroPassController.instance;
        const state = pass.model.availableAt(pass.nowMs);
        if (!state) {
            this.close();
            return;
        }
        const i18n = GlobalI18n.instance;
        const commerce = CommerceController.instance;
        this.buyCaption.langKey = "";
        const price = CommerceDisplayUtils.formatPrice(state.premiumCurrency, state.premiumPriceMinor, i18n.locale);
        this.buyCaption.node.getComponent(Label)!.string = state.premiumUnlocked
            ? i18n.t("commerce.heroPass.premiumActive") : i18n.t("commerce.heroPass.buyPremium", price);
        this.buyButton.getComponent(Button)!.interactable = !state.premiumUnlocked && commerce.canUseQuote
            && !CommerceModel.instance.snapshot.sandboxOrder && !commerce.isOrderPending(state.premiumProductId);
        this.activationRewards.configure(state.premiumImmediateRewards, this.inspect);
        this.previewRewards.configure(state.premiumPreviewRewards, this.inspect);
    }

    private readonly inspect = ({ itemId, quantity }: HeroPassRewardData): void => {
        this.args!.openItemInfo(this, itemId, quantity);
    };
}
