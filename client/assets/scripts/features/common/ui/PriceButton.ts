/** 公共四态价格按钮，只接收外部状态并交回点击意图。 */
import { _decorator, Color, Component, Label, Node, Sprite } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { PriceButtonData } from "../data/CommonComponentData";

const { ccclass, property } = _decorator;

@ccclass("PriceButton")
export class PriceButton extends Component {
    @property(UIButton) private button!: UIButton;
    @property(UIStateSwitch) private stateSwitch!: UIStateSwitch;
    @property([Node]) private sections: Node[] = [];
    @property(Label) private currentPrice!: Label;
    @property(Label) private originalPrice!: Label;
    @property(Node) private discountNode!: Node;
    @property(Label) private discount!: Label;
    @property(Sprite) private currencyIcon: Sprite | null = null;
    @property(Label) private currencyAmount!: Label;
    @property(Label) private freeLabel: Label | null = null;
    @property(I18nText) private freeTranslation: I18nText | null = null;
    @property(Label) private doneLabel: Label | null = null;
    @property(I18nText) private doneTranslation: I18nText | null = null;
    @property(Node) private redDotAnchor!: Node;
    @property(Color) private insufficientColor = new Color(255, 116, 107);

    private data: PriceButtonData = { kind: "free" };
    private click?: () => void;
    private normalColor!: Color;
    private dot?: RedDotBinding;
    private explicitDot = false;
    private stops: (() => void)[] = [];

    /** 替换呈现和点击意图，金额不足时保留调用方自己的点击处理。 */
    public configure(data: PriceButtonData, onClick?: () => void): void {
        this.data = data;
        this.click = onClick;
        this.explicitDot = false;
        if (this.normalColor) {
            this.render();
            this.refreshDot();
        }
    }

    /** 给没有红点树路径的领取按钮注入已计算的提示状态。 */
    public showRedDot(visible: boolean): void {
        this.explicitDot = visible;
        this.refreshDot();
    }

    protected onLoad(): void {
        const color = this.currencyAmount.color;
        this.normalColor = new Color(color.r, color.g, color.b, color.a);
        if (this.sections.length) {
            this.stateSwitch.configure(["realMoney", "currency", "free", "done"].map((state, index) => ({
                state,
                nodes: [this.sections[index]],
            })));
        }
    }

    protected onEnable(): void {
        this.stops = [
            this.button.onClick(() => {
                if (this.data.kind !== "done" && !this.data.disabled) {
                    this.click?.();
                }
            }),
            GlobalI18n.instance.subscribe(() => this.renderText()),
        ];
        this.render();
        this.refreshDot();
    }

    protected onDisable(): void {
        for (const stop of this.stops?.splice(0) ?? []) {
            stop();
        }
        this.dot?.dispose();
        this.dot = undefined;
    }

    protected onDestroy(): void {
        this.onDisable();
        GlobalRes.setSprite(this.currencyIcon?.node ?? null, null);
        this.click = undefined;
    }

    private render(): void {
        const data = this.data;
        this.stateSwitch.setState(data.kind);
        this.button.setDisabled(data.kind === "done" || !!data.disabled);
        if (data.kind === "realMoney") {
            this.currentPrice.string = data.price;
            this.originalPrice.string = data.originalPrice ?? "";
            this.originalPrice.node.active = !!data.originalPrice;
            this.discount.string = data.discount ?? "";
            this.discountNode.active = !!data.discount;
        }
        if (data.kind === "currency") {
            this.currencyAmount.string = data.amountText ?? String(data.amount);
            this.currencyAmount.color = data.affordable ? this.normalColor : this.insufficientColor;
            if (this.currencyIcon) {
                const face = BagItemCatalog.face(data.itemId, data.amount);
                GlobalRes.setSprite(this.currencyIcon.node, [face.icon, face.fallback]);
            }
        } else {
            GlobalRes.setSprite(this.currencyIcon?.node ?? null, null);
        }
        this.renderText();
    }

    private renderText(): void {
        const data = this.data;
        if (data.kind === "free") {
            const key = data.textKey ?? "commonUi.free";
            if (this.freeTranslation) this.freeTranslation.langKey = String(key);
            if (this.freeLabel) this.freeLabel.string = GlobalI18n.instance.t(key);
        } else if (data.kind === "done") {
            const key = data.textKey ?? "commonUi.done";
            if (this.doneTranslation) this.doneTranslation.langKey = String(key);
            if (this.doneLabel) this.doneLabel.string = GlobalI18n.instance.t(key);
        }
    }

    /** 只有当前免费态拥有红点；换态或隐藏时释放旧订阅和实例。 */
    private refreshDot(): void {
        const data = this.data;
        if (data.kind !== "free" || !this.enabledInHierarchy || !this.redDotAnchor?.isValid) {
            this.dot?.dispose();
            this.dot = undefined;
            return;
        }
        if (data.redDotPath || this.explicitDot || this.dot) {
            this.dot ??= RedDotBinding.atAnchor(this.redDotAnchor);
            if (data.redDotPath) {
                this.dot.bindPath(data.redDotPath);
            } else {
                this.dot.setVisible(this.explicitDot);
            }
        }
    }
}
