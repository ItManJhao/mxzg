/** 商业化页签显示图标、选中态与独立的权威红点，由壳创建。 */
import { _decorator, Color, Component, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { PromotionTabData } from "../data/PromotionData";

const { ccclass, property } = _decorator;
const INACTIVE_ICON = new Color(198, 190, 181);
const INACTIVE_TITLE = new Color(221, 212, 196);

@ccclass("PromotionTabCell")
export class PromotionTabCell extends Component {
    @property(UIButton) private button!: UIButton;
    @property(Sprite) private icon!: Sprite;
    /** 月度基金礼盒的中心高度，由页签预制体定义。 */
    @property private monthFundIconY = 25;
    @property(I18nText) private title!: I18nText;
    @property(Node) private selection!: Node;
    @property(Node) private redDot!: Node;

    private release?: () => void;

    /** 由壳在节点激活前配置。页签换组时销毁并解除订阅。 */
    public bind(tab: PromotionTabData, icon: SpriteFrame | string, select: () => void): void {
        const iconNode = this.icon.node;
        if (typeof icon === "string") {
            void GlobalRes.getSpriteFrame(iconNode, icon).then(frame => {
                if (iconNode.isValid) {
                    this.setIcon(frame);
                }
            }).catch(() => {});
        } else {
            this.setIcon(icon);
        }
        if (tab.page === "month-fund") {
            const { x, z } = iconNode.position;
            iconNode.setPosition(x, this.monthFundIconY, z);
        }
        this.title.langKey = tab.label;
        const dot = this.redDot;
        const stopDot = tab.redDot && GlobalRedDot.instance.watch(tab.redDot, visible => {
            if (dot.isValid) {
                dot.active = visible;
            }
        });
        const stopClick = this.button.onClick(select);
        this.release = () => {
            stopClick();
            if (stopDot) {
                stopDot();
            }
        };
    }

    private setIcon(frame: SpriteFrame): void {
        this.icon.spriteFrame = frame;
        const size = frame.originalSize;
        const scale = Math.min(76 / size.width, 76 / size.height);
        this.icon.node.getComponent(UITransform)!.setContentSize(size.width * scale, size.height * scale);
    }

    /** 高亮页签放大时仍留在滚动槽内，未选中图标和标题压暗。 */
    public setSelected(selected: boolean): void {
        this.selection.active = selected;
        const scale = selected ? 1.06 : 1;
        this.node.setScale(scale, scale, 1);
        this.icon.color = selected ? Color.WHITE : INACTIVE_ICON;
        this.title.node.getComponent(Label)!.color = selected ? Color.WHITE : INACTIVE_TITLE;
    }

    /** 同步撤销离开分组的监听，引擎后续析构可安全重复调用。 */
    public unbindTab(): void {
        this.release?.();
        this.release = undefined;
    }

    protected onDestroy(): void {
        this.unbindTab();
    }
}
