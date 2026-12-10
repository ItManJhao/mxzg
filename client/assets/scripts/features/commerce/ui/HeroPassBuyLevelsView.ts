/** 购买等级的本地预览。只用当前钻石和等级限定步进，扣钻与结果由服务器裁决。 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { HeroPassDialogArgs, HeroPassRewardData, HeroPassState } from "../data/HeroPassData";
import { HeroPassController } from "../HeroPassController";
import { HeroPassDisplayUtils as Display } from "../utils/HeroPassDisplayUtils";
import { HeroPassEvent } from "../utils/HeroPassEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-pass-buy-levels",
    prefab: "bundles/module/commerce/prefabs/HeroPassBuyLevelsView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("HeroPassBuyLevelsView")
export class HeroPassBuyLevelsView extends BaseView<HeroPassDialogArgs> {
    @property(Node) private panel!: Node;
    @property(Node) private closeButton!: Node;
    @property(Node) private minusButton!: Node;
    @property(Node) private plusButton!: Node;
    @property(Node) private maxButton!: Node;
    @property(Node) private buyButton!: Node;
    @property(RewardStrip) private basicRewards!: RewardStrip;
    @property(RewardStrip) private premiumRewards!: RewardStrip;
    @property(Label) private basicHeading!: Label;
    @property(Label) private premiumHeading!: Label;
    @property(Label) private levelSummary!: Label;
    @property(Label) private price!: Label;
    @property(Sprite) private levelFill!: Sprite;
    @property(Node) private levelThumb!: Node;
    private levels = 1;

    public onOpen(): void {
        this.bindPanelScale(this.panel.getComponent(UITransform)!, 0.96, 0.9);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.minusButton, () => this.step(this.levels - 1));
        this.onClick(this.plusButton, () => this.step(this.levels + 1));
        this.onClick(this.maxButton, () => this.step(this.affordable(HeroPassController.instance.model.snapshot!)));
        this.onClick(this.buyButton, () => HeroPassController.instance.buyLevels(this.levels));
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(HeroPassEvent.Changed, refresh);
        this.onEvent(HeroPassEvent.LevelsBought, this.close);
        this.ownListener(this.args!.account.subscribe(refresh));
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.render();
    }

    private step(levels: number): void {
        this.levels = levels;
        this.render();
    }

    private affordable(state: HeroPassState): number {
        const diamonds = this.args!.account.snapshot.role?.diamonds ?? 0;
        return Math.min(state.maxLevel - state.level, Math.floor(diamonds / state.diamondPerLevel));
    }

    /** 合并新解锁档位的预览，可达上限和钻石不足分别显示。 */
    private render(): void {
        const pass = HeroPassController.instance;
        const state = pass.model.availableAt(pass.nowMs);
        if (!state) {
            this.close();
            return;
        }
        const i18n = GlobalI18n.instance;
        const max = this.affordable(state);
        const remaining = state.maxLevel - state.level;
        this.levels = remaining === 0 ? 0 : Math.max(1, Math.min(this.levels, max));
        const target = state.level + this.levels;
        const rows = state.tiers.slice(state.level, target);
        const free = Display.combine(rows.reduce<HeroPassRewardData[]>((items, tier) => items.concat(tier.freeRewards), []));
        const premium = Display.combine(rows.reduce<HeroPassRewardData[]>((items, tier) => items.concat(tier.premiumRewards), []));
        this.basicRewards.configure(free, this.inspect);
        this.premiumRewards.configure(premium, this.inspect);
        this.basicHeading.string = i18n.t("commerce.heroPass.buyBasicPreview", target, free.length);
        this.premiumHeading.string = i18n.t(state.premiumUnlocked
            ? "commerce.heroPass.buyPremiumPreviewActive" : "commerce.heroPass.buyPremiumPreview", premium.length);
        this.levelSummary.string = i18n.t("commerce.heroPass.buyLevelSummary", this.levels, target);
        const price = this.levels * state.diamondPerLevel;
        this.price.string = i18n.t(remaining === 0 ? "commerce.heroPass.maxReached"
            : max === 0 ? "commerce.heroPass.insufficient" : "commerce.heroPass.diamondCost", price);
        const ratio = max === 0 ? 0 : this.levels / max;
        this.levelFill.fillRange = ratio;
        this.levelThumb.setPosition(-140 + 190 * ratio, this.levelThumb.position.y);
        this.minusButton.getComponent(Button)!.interactable = this.levels > 1 && !pass.busy;
        this.plusButton.getComponent(Button)!.interactable = this.levels < max && !pass.busy;
        this.maxButton.getComponent(Button)!.interactable = this.levels < max && !pass.busy;
        this.buyButton.getComponent(Button)!.interactable = this.levels > 0 && this.levels <= max && !pass.busy;
    }

    private readonly inspect = ({ itemId, quantity }: HeroPassRewardData): void => {
        this.args!.openItemInfo(this, itemId, quantity);
    };
}
