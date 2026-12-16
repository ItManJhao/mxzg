/** 强化维度、资源与展开后的来源共用图文行。复用时只替换当前跳转动作。 */
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { AdviceTextData } from "../data/HeroAdviceData";

const { ccclass, property } = _decorator;

@ccclass("AdviceActionCell")
export class AdviceActionCell extends Component {
    @property(Sprite) private icon!: Sprite;
    @property(Label) private title!: Label;
    @property(Label) private description!: Label;
    @property(Node) private meter!: Node;
    @property(Sprite) private fill!: Sprite;
    @property(Label) private score!: Label;
    @property(Button) private button!: Button;
    @property(I18nText) private caption!: I18nText;
    @property(Node) private toggleFace!: Node;

    private action?: () => void;
    private unbind?: () => void;

    protected onLoad(): void {
        this.unbind = UIButton.bind(this.button.node, () => this.action?.());
    }

    protected onDestroy(): void {
        this.unbind?.();
    }

    /** 来源行沿用所属资源图标，只有评分行显示进度条。 */
    public render(row: AdviceTextData, icon: string, caption: string, action: () => void,
        value?: { text: string; ratio: number }): void {
        this.action = action;
        this.title.string = GlobalI18n.instance.t(row.title_lang);
        this.description.string = GlobalI18n.instance.t(row.description_lang);
        this.caption.setKey(caption);
        this.toggleFace.active = caption !== "advice.go";
        GlobalRes.setSprite(this.icon.node, icon);
        this.meter.active = !!value;
        if (value) {
            this.fill.fillRange = value.ratio;
            this.score.string = value.text;
        }
    }
}
