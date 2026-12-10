/** 商业化壳内的限时礼包原皮子页，按当前有效报价展示奖励、余量和倒计时。 */
import { _decorator, Label, Node, Rect, Size, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { PriceButton } from "../../common/ui/PriceButton";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { TriggerGiftOffer } from "../data/TriggerGiftData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";

const { ccclass, property } = _decorator;

type TriggerGiftPanelArgs = {
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
};

@ccclass("TriggerGiftPanel")
export class TriggerGiftPanel extends BaseView<TriggerGiftPanelArgs> {
    @property(Node) private artCanvas!: Node;
    @property(Node) private backdrop!: Node;
    @property(Sprite) private background!: Sprite;
    @property([Sprite]) private backgroundEdges: Sprite[] = [];
    @property([SpriteFrame]) private backgrounds: SpriteFrame[] = [];
    @property(Node) private starHero!: Node;
    @property(Node) private progressHero!: Node;
    @property([Node]) private headings: Node[] = [];
    @property(Label) private stock!: Label;
    @property(CountdownLabel) private countdown!: CountdownLabel;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(PriceButton) private price!: PriceButton;

    private readonly edgeFrames = [new SpriteFrame(), new SpriteFrame()];
    private edgeSource: SpriteFrame | null = null;
    private edgesVertical = true;
    private offer: TriggerGiftOffer | null = null;
    private pending = false;
    private buy?: () => void;

    /** 商业化壳管理页面显隐，本页只维护显示期语言更新。 */
    public onOpen(): void {
        this.ownListener(GlobalI18n.instance.subscribe(() => {
            this.updateText();
            if (this.offer) {
                this.updateRewards(this.offer);
            }
        }));
    }

    /** 延展原画边缘到壳的内容遮罩，前景保持按原尺寸居中。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        const art = this.artCanvas.getComponent(UITransform)!;
        const scale = Math.min(width / art.width, height / art.height);
        this.artCanvas.setScale(scale, scale, 1);
        const fitWidth = art.width * scale;
        const fitHeight = art.height * scale;
        this.backdrop.getComponent(UITransform)!.setContentSize(width, height);
        this.background.node.getComponent(UITransform)!.setContentSize(fitWidth, fitHeight);

        const vertical = width / art.width <= height / art.height;
        const margin = vertical ? (height - fitHeight) / 2 : (width - fitWidth) / 2;
        this.backgroundEdges.forEach((edge, index) => {
            edge.node.active = margin > 0;
            const center = (index === 0 ? 1 : -1) * ((vertical ? fitHeight : fitWidth) + margin) / 2;
            edge.node.setPosition(vertical ? 0 : -center, vertical ? center : 0, 0);
            edge.node.getComponent(UITransform)!.setContentSize(
                vertical ? width : margin + 1, vertical ? margin + 1 : height,
            );
        });
        this.updateEdgeFrames(vertical);
    }

    /** 报价由壳选定，复用现有奖励条和订单防重逻辑。 */
    public render(offer: TriggerGiftOffer | null, pending: boolean, buy: () => void): void {
        const previous = this.offer;
        this.offer = offer;
        this.pending = pending;
        this.buy = buy;
        this.artCanvas.active = offer !== null;
        this.backdrop.active = offer !== null;
        if (!offer) {
            this.countdown.stop();
            return;
        }
        this.background.spriteFrame = this.backgrounds[offer.tabGroup - 200];
        this.updateEdgeFrames(this.edgesVertical);
        this.starHero.active = offer.tabGroup === 200;
        this.progressHero.active = offer.tabGroup === 201 || offer.tabGroup === 202;
        this.headings.forEach((heading, index) => { heading.active = index === offer.tabGroup - 200; });
        this.updateText();
        if (previous !== offer) {
            this.updateRewards(offer);
        }
        this.countdown.startUntil(Math.ceil(offer.expiresAtMs / 1000), { prefixKey: "commerce.triggerGift.time" });
    }

    /** 清除显示期的回调和报价，关壳后不会保留上一个角色的购买动作。 */
    public onClose(): void {
        if (this.countdown?.isValid) {
            this.countdown.stop();
        }
        this.offer = null;
        this.buy = undefined;
    }

    /** 释放按页复用的边缘精灵帧，贴图仍归原 Prefab 资源管理。 */
    public dispose(): void {
        this.backgroundEdges.forEach((edge, index) => {
            if (edge.isValid) {
                edge.spriteFrame = null;
            }
            this.edgeFrames[index].destroy();
        });
    }

    /** 上下镜像延展原画的星光边缘，横屏只延展侧边色带。 */
    private updateEdgeFrames(vertical: boolean): void {
        const source = this.background.spriteFrame!;
        if (source === this.edgeSource && vertical === this.edgesVertical) {
            return;
        }
        this.edgeSource = source;
        this.edgesVertical = vertical;
        const { x, y, width, height } = source.rect;
        const edgeWidth = vertical ? width : 1;
        const edgeHeight = vertical ? 64 : height;
        this.backgroundEdges.forEach((edge, index) => {
            const offsetX = !vertical && index === 1 ? width - edgeWidth : 0;
            const offsetY = vertical && index === 1 ? height - edgeHeight : 0;
            const frame = this.edgeFrames[index];
            edge.spriteFrame = null;
            frame.packable = false;
            frame.reset({
                texture: source.texture,
                rect: new Rect(x + offsetX, y + offsetY, edgeWidth, edgeHeight),
                originalSize: new Size(edgeWidth, edgeHeight),
                isFlipUv: vertical,
            });
            edge.spriteFrame = frame;
        });
    }

    private updateText(): void {
        const offer = this.offer;
        if (!offer) {
            return;
        }
        const i18n = GlobalI18n.instance;
        this.stock.string = i18n.t("commerce.triggerGift.stock", offer.remaining);
        this.price.configure({ kind: "realMoney", disabled: this.pending,
            price: CommerceDisplayUtils.formatPrice(offer.currency, offer.priceMinor, i18n.locale) }, this.buy);
    }

    private updateRewards(offer: TriggerGiftOffer): void {
        this.rewards.configure(offer.rewards,
            ({ itemId, quantity }) => this.args!.openItemInfo(this, itemId, quantity), this.paintReward);
    }

    /** 数字可按语种缩写，物品详情仍使用完整数量和当前父页。 */
    private readonly paintReward = (node: Node, item: RewardStripItemData | null): void => {
        const view = node.getComponent(BagItemView)!;
        view.show(item, false, item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined);
        if (item) {
            view.count!.string = LocalizedNumberUtils.formatCompact(item.quantity);
        }
    };
}
